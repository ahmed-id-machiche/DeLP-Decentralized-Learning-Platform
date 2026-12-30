import { ethers } from '../ethers-5.6.esm.min.js'
import { delt_abi, delt_contractAddress } from '../delt_constants.js'

function summary({ratingCount, ratingTotal, rewardPool}) {
  const count = Number(ratingCount)
  const score = count ? (Number(ratingTotal) / count).toFixed(1) + ' / 5 · ' +
    count + (count === 1 ? ' rating' : ' ratings') : 'No ratings yet'
  return score + ' · Reward pool ' + ethers.utils.formatEther(rewardPool) + ' DeLT'
}

export async function courseSummary(contract, id, options = {}) {
  try {
    return summary(await contract.courseStats(id, options))
  } catch {
    return 'Rewards and ratings unavailable. Check the contract deployment.'
  }
}

function failure(error) {
  return error?.data?.message || error?.reason || error?.message || 'Transaction failed.'
}

export function setupFunding(getContract, accounts) {
  const button = document.getElementById('fundRewards')
  const message = document.getElementById('rewardMessage')
  button.disabled = false
  button.onclick = async () => {
    const account = accounts.value
    const id = document.getElementById('rewardCourse').value
    const units = document.getElementById('rewardAmount').value
    if (!account) return message.textContent = 'Connect your wallet first.'
    if (!/^\d+$/.test(id) || !/^[1-9]\d*$/.test(units))
      return message.textContent = 'Enter a course ID and a positive whole number of DeLT.'
    button.disabled = true
    const report = text => { if (account === accounts.value) message.textContent = text }
    try {
      const course = getContract()
      if ((await course.getCoursesCount()).lte(id)) return report('Course does not exist.')
      try {
        await course.REWARD_AMOUNT()
      } catch {
        return report('Cannot read rewards. Check the network and redeploy the updated contract.')
      }
      const token = new ethers.Contract(delt_contractAddress, delt_abi, course.signer)
      const amount = ethers.utils.parseEther(units)
      if ((await token.balanceOf(account)).lt(amount)) return report('Insufficient DeLT balance.')
      if ((await token.allowance(account, course.address)).lt(amount)) {
        report('Approve ' + units + ' DeLT for course #' + id + ', then confirm funding.')
        await (await token.approve(course.address, amount)).wait()
      }
      report('Confirm funding for course #' + id + '.')
      await (await course.fundRewards(id, amount)).wait()
      report('Funded course #' + id + '. ' + await courseSummary(course, id))
    } catch (error) {
      report(failure(error))
    } finally {
      button.disabled = false
    }
  }
}

export async function studentRewards(course, id, student) {
  const panel = document.createElement('section')
  panel.className = 'entry'
  const message = document.createElement('p')
  message.setAttribute('role', 'status')
  function action(label, send, success) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = async () => {
      const controls = panel.querySelectorAll('button, select')
      controls.forEach(control => { control.disabled = true })
      message.textContent = 'Confirm in your wallet.'
      try {
        await (await send()).wait()
        await refresh()
        message.textContent = success
      } catch (error) {
        message.textContent = failure(error)
      } finally {
        controls.forEach(control => { control.disabled = false })
      }
    }
    panel.append(button)
  }
  async function refresh() {
    const [stats, valid, claimed, rating] = await Promise.all([
      course.courseStats(id), course.hasValidCertificate(id, student),
      course.rewardClaimed(id, student), course.ratings(id, student)
    ])
    const details = document.createElement('p')
    details.textContent = summary(stats)
    panel.replaceChildren(details)
    if (claimed) details.textContent += ' · Reward claimed'
    if (rating) details.textContent += ' · Your rating ' + rating + '/5'
    if (!valid) details.textContent += ' · A valid certificate is required to claim or rate.'
    if (valid && !claimed) {
      if (stats.rewardPool.isZero()) details.textContent += ' · Awaiting funding'
      else action('Claim 1 DeLT', () => course.claimReward(id), 'Received 1 DeLT.')
    }
    if (valid && !rating) {
      const stars = document.createElement('select')
      stars.setAttribute('aria-label', 'Rating for course #' + id)
      stars.add(new Option('Choose a rating', ''))
      for (let i = 1; i <= 5; i++) stars.add(new Option('★'.repeat(i) + ' (' + i + '/5)', i))
      panel.append(stars)
      action('Publish permanent rating', () => {
        if (!stars.value) throw new Error('Choose a rating first.')
        return course.rateCourse(id, Number(stars.value))
      }, 'Rating published.')
    }
    panel.append(message)
  }
  try {
    await refresh()
  } catch {
    panel.textContent = 'Rewards and ratings unavailable. Check the contract deployment.'
  }
  return panel
}
