const { ethers } = require('hardhat')
const { expect } = require('chai')
const { signResult } = require('../../delp-front/quiz-server')

describe('Course prerequisites', function () {
  const LAST = 6 // Courses 0 to 6, so the last one can have more than 5 earlier courses
  let teacher, otherTeacher, student, signer, token, course
  const as = who => course.connect(who)
  const status = async id => Number(await course.studentStatus(student.address, id))
  const set = (id, list, who = teacher) => as(who).setPrerequisites(id, list)
  const list = async id => (await course.getPrerequisites(id)).map(Number)
  const enroll = (id, amount = 1) => as(student).enrollInCourse(id, amount)
  const refused = async (id = LAST) => {
    await expect(enroll(id)).to.be.revertedWith('Prerequisite not completed')
    expect(await status(id)).to.equal(0)
  }

  async function pass(id) {
    await enroll(id)
    await expect(as(teacher).updatePassedCourses(id, student.address)).to.be.revertedWith('Student has not passed the quiz')
    const random = () => ethers.hexlify(ethers.randomBytes(32))
    const { timestamp } = await ethers.provider.getBlock('latest')
    const result = { student: student.address, courseId: id, version: random(), attempt: random(), score: 75, expiration: timestamp + 900 }
    await as(student).recordQuizResult(result, await signResult(signer, as(ethers.provider), result))
    await as(teacher).updatePassedCourses(id, student.address)
  }

  async function certify(id) {
    await as(teacher).issueCertificate(id, student.address)
    await as(student).acceptCertificate(id)
    return (await course.getAddressToCertificates(student.address)).at(-1)
  }

  beforeEach(async function () {
    let owner
    [owner, teacher, otherTeacher, student] = await ethers.getSigners()
    signer = ethers.Wallet.createRandom()
    token = await ethers.deployContract('DeLT')
    course = await ethers.deployContract('CourseManagement', [token.target])
    await course.setQuizSigner(signer.address)
    for (let id = 0; id <= LAST; id++) await as(teacher).addCourse('hash', 1, 'metadata')
    await token.transfer(student.address, 100)
    await token.connect(student).approve(course.target, 100)
  })

  it('lets only the course creator set, replace and clear them', async function () {
    await expect(set(LAST, [0], otherTeacher)).to.be.revertedWith('Invalid course creator')
    await expect(set(LAST, [0], student)).to.be.revertedWith('Invalid course creator')
    await expect(set(LAST + 1, [0])).to.be.revertedWith('Invalid course creator')
    await expect(set(LAST, [2, 0])).to.emit(course, 'PrerequisitesUpdated').withArgs(LAST, [2, 0])
    expect(await list(LAST)).to.deep.equal([2, 0])
    await set(LAST, [1])
    expect(await list(LAST)).to.deep.equal([1])
    await set(LAST, [])
    expect(await list(LAST)).to.deep.equal([])
    await enroll(LAST)
  })

  it('accepts 5 and refuses 6', async function () {
    await set(LAST, [0, 1, 2, 3, 4])
    await expect(set(LAST, [0, 1, 2, 3, 4, 5])).to.be.revertedWith('Too many prerequisites')
    expect(await list(LAST)).to.have.lengthOf(5)
  })

  it('refuses the course itself, later, missing and duplicate courses', async function () {
    for (const id of [3, 4, LAST + 1, ethers.MaxUint256])
      await expect(set(3, [0, id])).to.be.revertedWith('Prerequisite must be an earlier course')
    await expect(set(0, [0])).to.be.revertedWith('Prerequisite must be an earlier course')
    await expect(set(LAST, [1, 2, 1])).to.be.revertedWith('Duplicate prerequisite')
    expect(await list(3)).to.deep.equal([])
  })

  it('keeps addCourse and courses without prerequisites as before', async function () {
    expect(course.interface.getFunction('addCourse').format()).to.equal('addCourse(string,uint256,string)')
    await expect(enroll(0)).to.emit(course, 'CourseEnrolled').withArgs(0, student.address)
    expect(await status(0)).to.equal(1)
  })

  it('refuses before any payment when a prerequisite is not started or only enrolled', async function () {
    await set(LAST, [0])
    const unchanged = async before => {
      expect(await token.balanceOf(student.address)).to.equal(before)
      expect(await token.allowance(student.address, course.target)).to.equal(before)
      expect(await course.matchingPool()).to.equal(0)
    }
    await expect(enroll(LAST, 10)).to.be.revertedWith('Prerequisite not completed')
    await unchanged(100)
    await enroll(0)
    await expect(enroll(LAST, 10)).to.be.revertedWith('Prerequisite not completed')
    await unchanged(99)
    await token.connect(student).approve(course.target, 0)
    await refused() // Reported before the missing token approval
  })

  it('accepts Passed and Certified, and needs every prerequisite', async function () {
    await set(LAST, [0, 1])
    await pass(0)
    await refused()
    await pass(1)
    await certify(1)
    expect([await status(0), await status(1)]).to.deep.equal([2, 3])
    await enroll(LAST)
    expect(await status(LAST)).to.equal(1)
  })

  it('does not count a revoked certificate until a new one is accepted', async function () {
    await set(LAST, [0])
    await pass(0)
    const first = await certify(0)
    expect(await course.hasCompletedCourse(student.address, 0)).to.equal(true)
    await as(teacher).revokeCertificate(first, 1)
    expect(await status(0)).to.equal(2) // Passed, but the certificate must be replaced
    expect(await course.hasCompletedCourse(student.address, 0)).to.equal(false)
    await refused()
    await as(teacher).issueCertificate(0, student.address)
    await refused()
    await as(student).declineCertificate(0)
    await refused()
    const second = await certify(0)
    expect(await course.hasCompletedCourse(student.address, 0)).to.equal(true)
    await as(teacher).revokeCertificate(second, 1)
    await refused()
    await certify(0)
    await enroll(LAST)
    expect(await status(LAST)).to.equal(1)
  })

  it('keeps existing enrollments when prerequisites change or a certificate is revoked', async function () {
    await enroll(LAST)
    await set(LAST, [0])
    expect(await status(LAST)).to.equal(1)

    await pass(1)
    const id = await certify(1)
    await set(5, [1])
    await enroll(5)
    await as(teacher).revokeCertificate(id, 1)
    await set(5, [1, 2])
    expect(await status(5)).to.equal(1)
    await expect(enroll(5)).to.be.revertedWith('Student is already enrolled')
  })
})
