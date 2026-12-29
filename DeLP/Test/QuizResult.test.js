const { ethers, network } = require('hardhat')
const { expect } = require('chai')
const { signResult } = require('../../delp-front/quiz-server')

describe('Mandatory quiz result', function () {
  let owner, teacher, student, other, signer, token, course, base
  const random = () => ethers.hexlify(ethers.randomBytes(32))
  const now = async () => (await ethers.provider.getBlock('latest')).timestamp
  const status = async () => Number(await course.studentStatus(student.address, 0))
  const sign = (result, key = signer, contract = course) => signResult(key, contract.connect(ethers.provider), result)
  const send = async (result, signature, from = student) =>
    course.connect(from).recordQuizResult(result, signature ?? await sign(result))

  async function enroll(who, id) {
    await token.transfer(who.address, 1)
    await token.connect(who).approve(course.target, 1)
    await course.connect(who).enrollInCourse(id, 1)
  }

  async function expectNotRecorded() {
    expect(await course.quizPassed(student.address, 0)).to.equal(false)
    await expect(course.connect(teacher).updatePassedCourses(0, student.address))
      .to.be.revertedWith('Student has not passed the quiz')
    expect(await status()).to.equal(1)
  }

  beforeEach(async function () {
    [owner, teacher, student, other] = await ethers.getSigners()
    signer = ethers.Wallet.createRandom()
    token = await ethers.deployContract('DeLT')
    course = await ethers.deployContract('CourseManagement', [token.target])
    await course.setQuizSigner(signer.address)
    await course.connect(teacher).addCourse('hash', 1, 'metadata')
    await course.connect(teacher).addCourse('hash', 1, 'metadata')
    await enroll(student, 0)
    base = { student: student.address, courseId: 0, version: random(), attempt: random(), score: 75, expiration: await now() + 900 }
  })

  it('lets only the owner change the signer', async function () {
    await expect(course.connect(teacher).setQuizSigner(teacher.address)).to.be.revertedWith('Ownable: caller is not the owner')
    await expect(course.setQuizSigner(ethers.ZeroAddress)).to.be.revertedWith('Invalid quiz signer')
    const next = ethers.Wallet.createRandom()
    await expect(course.setQuizSigner(next.address)).to.emit(course, 'QuizSignerUpdated').withArgs(next.address)
    await expect(send(base)).to.be.revertedWith('Invalid quiz signature')
    await send(base, await sign(base, next))
  })

  it('blocks Mark course as passed without a quiz result', expectNotRecorded)

  it('accepts 75%, then allows Passed and a certificate', async function () {
    await expect(send(base)).to.emit(course, 'QuizPassed')
      .withArgs(0, student.address, base.attempt, base.version, 75)
    expect(await status()).to.equal(1)
    await expect(course.connect(student).updatePassedCourses(0, student.address)).to.be.revertedWith('Invalid course creator')
    await course.connect(teacher).updatePassedCourses(0, student.address)
    expect(await status()).to.equal(2)
    await expect(course.connect(teacher).issueCertificate(0, student.address)).to.emit(course, 'CertificateOffered')
    await expect(course.connect(student).acceptCertificate(0)).to.emit(course, 'CertificateIssued')
    expect(await status()).to.equal(3)
  })

  it('refuses 50%, 69% and more than 100% even when correctly signed', async function () {
    for (const score of [50, 69, 101])
      await expect(send({ ...base, score })).to.be.revertedWith('Score must be between 70 and 100')
    await expectNotRecorded()
  })

  it('accepts the 70% and 100% limits', async function () {
    for (const score of [70, 100]) await send({ ...base, score, attempt: random() })
  })

  it('refuses a wrong signer, contract or chain', async function () {
    await expect(send(base, await sign(base, teacher))).to.be.revertedWith('Invalid quiz signature')
    const copy = await ethers.deployContract('CourseManagement', [token.target])
    await expect(send(base, await sign(base, signer, copy))).to.be.revertedWith('Invalid quiz signature')
    const otherChain = { target: course.target, runner: { provider: { getNetwork: async () => ({ chainId: 1n }) } } }
    await expect(send(base, await signResult(signer, otherChain, base))).to.be.revertedWith('Invalid quiz signature')
    await expectNotRecorded()
  })

  it('refuses any field changed after signing', async function () {
    const signature = await sign(base)
    for (const edit of [{ score: 100 }, { version: random() }, { attempt: random() }, { expiration: base.expiration + 1 }])
      await expect(send({ ...base, ...edit }, signature)).to.be.revertedWith('Invalid quiz signature')
  })

  it('refuses a result that belongs to another student', async function () {
    await enroll(other, 0)
    const signature = await sign(base)
    await expect(send(base, signature, other)).to.be.revertedWith('Result belongs to another student')
    await expect(send({ ...base, student: other.address }, signature, other)).to.be.revertedWith('Invalid quiz signature')
  })

  it('refuses a result from another course', async function () {
    await enroll(student, 1)
    await expect(send({ ...base, courseId: 1 }, await sign(base))).to.be.revertedWith('Invalid quiz signature')
    await send(base)
    await expect(course.connect(teacher).updatePassedCourses(1, student.address)).to.be.revertedWith('Student has not passed the quiz')
  })

  it('refuses a student who is not enrolled', async function () {
    await expect(send({ ...base, student: other.address }, undefined, other)).to.be.revertedWith('Student status must be enrolled')
  })

  it('refuses an expired result', async function () {
    const signature = await sign(base)
    await network.provider.send('evm_setNextBlockTimestamp', [base.expiration + 1])
    await expect(send(base, signature)).to.be.revertedWith('Quiz result expired')
    await expectNotRecorded()
  })

  it('refuses an attempt that was already used', async function () {
    await send(base)
    await expect(send(base)).to.be.revertedWith('Quiz attempt already used')
    await expect(send({ ...base, score: 100 })).to.be.revertedWith('Quiz attempt already used')
  })

  it('keeps every deployed contract under the 24,576 byte limit', async function () {
    for (const name of ['DeLT', 'CourseManagement', 'CourseQuiz', 'QuizIntegrity']) {
      const { deployedBytecode } = await require('hardhat').artifacts.readArtifact(name)
      const size = (deployedBytecode.length - 2) / 2
      console.log(`      ${name}: ${size} bytes`)
      expect(size).to.be.lessThan(24576)
    }
  })
})
