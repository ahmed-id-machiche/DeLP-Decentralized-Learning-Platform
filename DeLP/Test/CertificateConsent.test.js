const { ethers } = require('hardhat')
const { expect } = require('chai')
const { signResult } = require('../../delp-front/quiz-server')

describe('Certificate consent', function () {
  const NONE = 0n, PENDING = 1n, ACCEPTED = 2n, DECLINED = 3n
  let teacher, student, other, signer, token, course
  const status = async (who = student) => Number(await course.studentStatus(who.address, 0))
  const offer = (who = student) => course.certificateOffers(who.address, 0)
  const issue = (who = student) => course.connect(teacher).issueCertificate(0, who.address)
  const as = who => course.connect(who)

  async function enroll(who) {
    await token.transfer(who.address, 1)
    await token.connect(who).approve(course.target, 1)
    await as(who).enrollInCourse(0, 1)
  }

  async function pass(who) {
    await enroll(who)
    const random = () => ethers.hexlify(ethers.randomBytes(32))
    const { timestamp } = await ethers.provider.getBlock('latest')
    const result = { student: who.address, courseId: 0, version: random(), attempt: random(), score: 75, expiration: timestamp + 900 }
    await as(who).recordQuizResult(result, await signResult(signer, as(ethers.provider), result))
    await as(teacher).updatePassedCourses(0, who.address)
  }

  async function expectNoCertificate(who = student) {
    expect(await course.balanceOf(who.address)).to.equal(0)
    expect(await course.getAddressToCertificates(who.address)).to.have.lengthOf(0)
    expect(await course.queryFilter(course.filters.CertificateIssued(null, who.address))).to.have.lengthOf(0)
  }

  beforeEach(async function () {
    let owner
    [owner, teacher, student, other] = await ethers.getSigners()
    signer = ethers.Wallet.createRandom()
    token = await ethers.deployContract('DeLT')
    course = await ethers.deployContract('CourseManagement', [token.target])
    await course.setQuizSigner(signer.address)
    await as(teacher).addCourse('hash', 1, 'metadata')
    await pass(student)
  })

  it('creates only a pending offer when the teacher issues', async function () {
    expect(await offer()).to.equal(NONE)
    await expect(issue()).to.emit(course, 'CertificateOffered').withArgs(0, student.address)
      .and.not.to.emit(course, 'Transfer')
    expect(await offer()).to.equal(PENDING)
    expect(await status()).to.equal(2)
    await expectNoCertificate()
    await expect(issue()).to.be.revertedWith('Certificate offer already pending')
  })

  for (const method of ['acceptCertificate', 'getCertificate']) {
    describe(method, function () {
      it('needs an offer', async function () {
        await expect(as(student)[method](0)).to.be.revertedWith('No pending certificate offer')
        await expectNoCertificate()
      })

      it('creates one certificate and refuses a second acceptance', async function () {
        await issue()
        const tx = as(student)[method](0)
        await expect(tx).to.emit(course, 'CertificateIssued')
        const [id] = await course.getAddressToCertificates(student.address)
        await expect(tx).to.emit(course, 'CertificateAccepted').withArgs(0, student.address, id)
        expect(await course.ownerOf(id)).to.equal(student.address)
        expect(await course.tokensMetadata(id)).to.equal('metadata')
        expect(await offer()).to.equal(ACCEPTED)
        expect(await status()).to.equal(3)
        for (const again of ['acceptCertificate', 'getCertificate'])
          await expect(as(student)[again](0)).to.be.revertedWith('Student status must be passed')
        await expect(as(student).declineCertificate(0)).to.be.revertedWith('No pending certificate offer')
        await expect(issue()).to.be.revertedWith('Student status must be passed')
        expect(await course.balanceOf(student.address)).to.equal(1)
      })

      it('cannot bypass a refusal, but works after a new offer', async function () {
        await issue()
        await as(student).declineCertificate(0)
        await expect(as(student)[method](0)).to.be.revertedWith('No pending certificate offer')
        await expectNoCertificate()
        await expect(issue()).to.emit(course, 'CertificateOffered')
        await expectNoCertificate()
        await as(student)[method](0)
        expect(await course.balanceOf(student.address)).to.equal(1)
      })

      it('refuses another account, even one that also passed', async function () {
        await issue()
        await expect(as(other)[method](0)).to.be.revertedWith('Student status must be passed')
        await expect(as(teacher)[method](0)).to.be.revertedWith('Student status must be passed')
        await pass(other)
        await expect(as(other)[method](0)).to.be.revertedWith('No pending certificate offer')
        expect(await offer()).to.equal(PENDING)
        await expectNoCertificate()
        await expectNoCertificate(other)
      })
    })
  }

  it('records a refusal without a certificate', async function () {
    await issue()
    await expect(as(other).declineCertificate(0)).to.be.revertedWith('No pending certificate offer')
    expect(await offer()).to.equal(PENDING)
    await expect(as(student).declineCertificate(0)).to.emit(course, 'CertificateDeclined').withArgs(0, student.address)
    expect(await offer()).to.equal(DECLINED)
    expect(await status()).to.equal(2)
    await expectNoCertificate()
    await expect(as(student).declineCertificate(0)).to.be.revertedWith('No pending certificate offer')
  })

  it('refuses an offer to a student who has not passed', async function () {
    await expect(issue(other)).to.be.revertedWith('Student status must be passed')
    await enroll(other)
    await expect(issue(other)).to.be.revertedWith('Student status must be passed')
    await expect(as(teacher).updatePassedCourses(0, other.address)).to.be.revertedWith('Student has not passed the quiz')
    expect(await offer(other)).to.equal(NONE)
  })

  it('lets only the course creator make an offer', async function () {
    await expect(as(student).issueCertificate(0, student.address)).to.be.revertedWith('Invalid course creator')
    await expect(as(other).issueCertificate(0, student.address)).to.be.revertedWith('Invalid course creator')
  })
})
