const { expect } = require('chai')
const { ethers } = require('hardhat')
const { signResult } = require('../../delp-front/quiz-server')

describe('Certificate rewards and ratings', function () {
  const unit = ethers.parseEther('1')
  let course, token, teacher, alice, bob, signer

  beforeEach(async function () {
    [teacher, alice, bob] = await ethers.getSigners()
    token = await ethers.deployContract('DeLT')
    course = await ethers.deployContract('CourseManagement', [token.target])
    signer = ethers.Wallet.createRandom()
    await course.setQuizSigner(signer.address)
    for (const title of ['Intro', 'Advanced']) await course.addCourse('hash', 1, title)
    await token.approve(course.target, 10n * unit)
  })

  async function offer(who, id = 0) {
    const student = course.connect(who)
    await token.transfer(who.address, 1)
    await token.connect(who).approve(course.target, 1)
    await student.enrollInCourse(id, 1)
    const result = {
      student: who.address, courseId: id, version: ethers.id('v1'),
      attempt: ethers.id(who.address + id), score: 75,
      expiration: (await ethers.provider.getBlock('latest')).timestamp + 900
    }
    await student.recordQuizResult(result, await signResult(signer, course.connect(ethers.provider), result))
    await course.updatePassedCourses(id, who.address)
    await course.issueCertificate(id, who.address)
    return student
  }

  async function blocked(student) {
    await expect(student.claimReward(0)).to.be.revertedWith('Valid certificate required')
    await expect(student.rateCourse(0, 5)).to.be.revertedWith('Valid certificate required')
  }

  it('checks course, amount and transfer before crediting the pool', async function () {
    await expect(course.fundRewards(2, unit)).to.be.revertedWith('Invalid Course ID')
    for (const amount of [0n, unit - 1n])
      await expect(course.fundRewards(0, amount)).to.be.revertedWith('Fund whole rewards')
    await expect(course.connect(bob).fundRewards(0, unit)).to.be.reverted
    expect((await course.courseStats(0)).rewardPool).to.equal(0)
    await expect(course.fundRewards(0, unit)).to.emit(course, 'RewardsFunded').withArgs(0, teacher.address, unit)
  })

  it('keeps matching funds and other course pools separate and allows a retry after funding', async function () {
    const student = await offer(alice)
    await student.acceptCertificate(0)
    await course.increaseMatchingPool(unit)
    await course.fundRewards(1, unit)
    await expect(student.claimReward(0)).to.be.revertedWith('Reward pool empty')
    await course.fundRewards(0, unit)
    await expect(student.claimReward(0)).to.emit(course, 'RewardClaimed').withArgs(0, alice.address, unit)
    expect(await token.balanceOf(alice.address)).to.equal(unit)
    expect((await course.courseStats(0)).rewardPool).to.equal(0)
    expect((await course.courseStats(1)).rewardPool).to.equal(unit)
    expect(await course.matchingPool()).to.equal(unit)
    expect(await token.balanceOf(course.target)).to.equal(2n * unit)
  })

  it('preserves funded rewards when the owner withdraws the matching pool', async function () {
    await course.increaseMatchingPool(unit)
    await course.fundRewards(0, 2n * unit)
    await course.withdrawFunds(await course.matchingPool())
    expect(await course.matchingPool()).to.equal(0)
    expect(await token.balanceOf(course.target)).to.equal(2n * unit)
    const student = await offer(alice)
    await student.acceptCertificate(0)
    await student.claimReward(0)
    expect(await token.balanceOf(alice.address)).to.equal(unit)
  })

  it('rejects a pending offer, a different wallet and a burned certificate', async function () {
    const student = await offer(alice)
    await blocked(student)
    await student.getCertificate(0)
    await blocked(course.connect(bob))
    await student.burn((await course.getAddressToCertificates(alice.address))[0])
    await blocked(student)
  })

  it('blocks revoked credentials and preserves both limits through reissue', async function () {
    const student = await offer(alice)
    await student.acceptCertificate(0)
    await course.fundRewards(0, 2n * unit)
    await student.claimReward(0)
    await student.rateCourse(0, 4)
    await course.revokeCertificate((await course.getAddressToCertificates(alice.address))[0], 1)
    await blocked(student)
    await course.issueCertificate(0, alice.address)
    await student.acceptCertificate(0)
    await expect(student.claimReward(0)).to.be.revertedWith('Already claimed')
    await expect(student.rateCourse(0, 1)).to.be.revertedWith('Already rated')
    expect(await course.ratings(0, alice.address)).to.equal(4)
  })

  it('aggregates only 1–5 ratings and tracks claims by course and wallet', async function () {
    for (const [who, id, stars] of [[alice, 0, 5], [bob, 0, 2], [alice, 1, 4]]) {
      const student = await offer(who, id)
      await student.acceptCertificate(id)
      for (const bad of [0, 6]) await expect(student.rateCourse(id, bad)).to.be.revertedWith('Rate from 1 to 5')
      await expect(student.rateCourse(id, stars)).to.emit(course, 'CourseRated').withArgs(id, who.address, stars)
      await course.fundRewards(id, unit)
      await student.claimReward(id)
    }
    expect(await course.courseStats(0)).to.deep.equal([0n, 7n, 2n])
    expect(await course.courseStats(1)).to.deep.equal([0n, 4n, 1n])
  })
})
