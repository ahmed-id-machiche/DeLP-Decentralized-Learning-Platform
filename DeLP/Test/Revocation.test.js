const { ethers } = require('hardhat')
const { expect } = require('chai')
const { signResult } = require('../../delp-front/quiz-server')

describe('Certificate revocation', function () {
  const MISTAKE = 1n, DETAILS = 2n
  let teacher, student, other, otherTeacher, signer, course, id
  const as = who => course.connect(who)
  const status = async () => Number(await course.studentStatus(student.address, 0))
  const revoke = (token = id, reason = MISTAKE, who = teacher) => as(who).revokeCertificate(token, reason)
  const tokens = () => course.getAddressToCertificates(student.address)

  beforeEach(async function () {
    let owner
    [owner, teacher, student, other, otherTeacher] = await ethers.getSigners()
    signer = ethers.Wallet.createRandom()
    const token = await ethers.deployContract('DeLT')
    course = await ethers.deployContract('CourseManagement', [token.target])
    await course.setQuizSigner(signer.address)
    await as(teacher).addCourse('hash', 1, 'metadata')
    await as(otherTeacher).addCourse('hash', 1, 'metadata')
    await token.transfer(student.address, 1)
    await token.connect(student).approve(course.target, 1)
    await as(student).enrollInCourse(0, 1)
    const random = () => ethers.hexlify(ethers.randomBytes(32))
    const { timestamp } = await ethers.provider.getBlock('latest')
    const result = { student: student.address, courseId: 0, version: random(), attempt: random(), score: 75, expiration: timestamp + 900 }
    await as(student).recordQuizResult(result, await signResult(signer, as(ethers.provider), result))
    await as(teacher).updatePassedCourses(0, student.address)
    await as(teacher).issueCertificate(0, student.address)
    await as(student).acceptCertificate(0);
    [id] = await tokens()
  })

  it('starts as valid', async function () {
    const record = await course.certificateRecords(id)
    expect(record.student).to.equal(student.address)
    expect(record.courseId).to.equal(0)
    expect(record.revokedAt).to.equal(0)
    expect(record.reason).to.equal(0)
  })

  it('stores the date and reason, emits an event and keeps the token', async function () {
    const tx = await revoke(id, DETAILS)
    const { timestamp } = await ethers.provider.getBlock(tx.blockNumber)
    await expect(tx).to.emit(course, 'CertificateRevoked').withArgs(id, 0, student.address, DETAILS, timestamp)
    await expect(tx).not.to.emit(course, 'Transfer')
    const record = await course.certificateRecords(id)
    expect(record.revokedAt).to.equal(timestamp)
    expect(record.reason).to.equal(DETAILS)
    expect(await course.ownerOf(id)).to.equal(student.address)
    expect(await course.tokensMetadata(id)).to.equal('metadata')
    expect(await course.queryFilter(course.filters.CertificateIssued(id))).to.have.lengthOf(1)
  })

  it('lets only the creator of that course revoke', async function () {
    const owner = (await ethers.getSigners())[0]
    for (const who of [student, other, otherTeacher, owner])
      await expect(revoke(id, MISTAKE, who)).to.be.revertedWith('Invalid course creator')
    expect((await course.certificateRecords(id)).revokedAt).to.equal(0)
    expect(await status()).to.equal(3)
  })

  it('refuses a second revocation and keeps the first reason', async function () {
    await revoke()
    const before = await course.certificateRecords(id)
    await expect(revoke(id, DETAILS)).to.be.revertedWith('Certificate already revoked')
    expect(await course.certificateRecords(id)).to.deep.equal(before)
  })

  it('refuses an unknown certificate, a missing reason and an unlisted reason', async function () {
    await expect(revoke(id + 1n)).to.be.revertedWith('Unknown certificate')
    await expect(revoke(id, 0n)).to.be.revertedWith('Revocation reason required')
    const data = course.interface.encodeFunctionData('revokeCertificate', [id, 1n]).slice(0, -2) + '06'
    await expect(teacher.sendTransaction({ to: course.target, data })).to.be.reverted
    expect((await course.certificateRecords(id)).revokedAt).to.equal(0)
  })

  it('keeps the revocation after the student burns the token', async function () {
    await revoke(id, DETAILS)
    const before = await course.certificateRecords(id)
    await as(student).burn(id)
    await expect(course.ownerOf(id)).to.be.revertedWith('ERC721: invalid token ID')
    expect(await course.certificateRecords(id)).to.deep.equal(before)
    await expect(revoke()).to.be.revertedWith('Certificate already revoked')
  })

  it('can revoke a certificate the student already burned', async function () {
    await as(student).burn(id)
    await expect(revoke()).to.emit(course, 'CertificateRevoked')
    expect(await status()).to.equal(2)
  })

  for (const method of ['acceptCertificate', 'getCertificate']) {
    it(`needs a new offer and ${method} after a revocation, and the old one stays revoked`, async function () {
      await revoke()
      const old = await course.certificateRecords(id)
      expect(await status()).to.equal(2)
      expect(await course.certificateOffers(student.address, 0)).to.equal(0)
      await expect(as(student)[method](0)).to.be.revertedWith('No pending certificate offer')

      await as(teacher).issueCertificate(0, student.address)
      expect(await tokens()).to.have.lengthOf(1)
      await as(student).declineCertificate(0)
      await expect(as(student)[method](0)).to.be.revertedWith('No pending certificate offer')
      await as(teacher).issueCertificate(0, student.address)
      await as(student)[method](0)

      const [first, second] = await tokens()
      expect(first).to.equal(id)
      expect(second).not.to.equal(id)
      expect(await status()).to.equal(3)
      expect(await course.certificateRecords(id)).to.deep.equal(old)
      expect((await course.certificateRecords(second)).revokedAt).to.equal(0)
      await expect(revoke()).to.be.revertedWith('Certificate already revoked')
      expect(await status()).to.equal(3)
      await revoke(second, DETAILS)
      expect((await course.certificateRecords(second)).reason).to.equal(DETAILS)
    })
  }
})
