import { ethers } from "../ethers-5.6.esm.min.js"
import { setupQuiz } from "./quiz.js"
import { certificateStatus, revocationReasons } from "./certificate.js"
import { abi, contractAddress } from "../constants.js"
import { delt_abi, delt_contractAddress } from "../delt_constants.js"

const connectButton = document.getElementById("connectButton")
const addCourseButton = document.getElementById("addCourseButton")
const showCoursesButton = document.getElementById("showCoursesButton")
const myAddedCoursesButton = document.getElementById("myAddedCoursesButton")
const myEnrolledCoursesButton = document.getElementById("myEnrolledCoursesButton")

const addToPoolButton = document.getElementById("addToPoolButton")
const showPoolButton = document.getElementById("showPoolButton")
const eventLog = document.getElementById("eventLog")

connectButton.onclick = connect
addCourseButton.onclick = addCourse
addToPoolButton.onclick = increaseMatchingPool
showPoolButton.onclick = showMatchingPool
showCoursesButton.onclick = displayCourses
myAddedCoursesButton.onclick = showMyAddedCourses
myEnrolledCoursesButton.onclick = showMyEnrolledCourses


const localChain = "0x7a69"
const wallet = window.ethereum
const addresses = document.getElementById("walletAddress")
// An already running demo server has the previous static file allowlist.
const rewards = import("./rewards.js").then(module => {
  module.setupFunding(offersContract, addresses)
  return module
}).catch(() => {
  document.getElementById("rewardMessage").textContent = "Restart the web server to load rewards."
  return null
})
const walletStatus = document.getElementById("walletStatus")
let revision = 0
const resetQuiz = setupQuiz(() => {
  if (!addresses.value) throw new Error("Connect your wallet on Hardhat Local first.")
  return new ethers.Contract(contractAddress, abi, localProvider().getSigner(addresses.value))
})
function clearResults() {
  resetQuiz()
  if (document.getElementById("fundRewards").onclick)
    document.getElementById("rewardMessage").textContent = ""
  for (const id of ["courseList", "myAddedCourses", "myCertificates", "myCourses", "pendingOffers", "sentOffers", "issuedCertificates", "eventLog"])
    document.getElementById(id)?.replaceChildren()
}
function resetWallet() {
  revision++
  clearResults()
  addresses.replaceChildren()
  addresses.hidden = true
  walletStatus.textContent = ""
  connectButton.textContent = "Connect Wallet"
}
addresses.onchange = () => {
  revision++
  clearResults()
  refreshOffers()
}
async function syncWallet() {
  resetWallet()
  const current = revision
  try {
    const accounts = await wallet.request({ method: "eth_accounts" })
    if (!accounts.length || current !== revision) return
    await checkDeployment()
    if (current !== revision) return
    for (const address of accounts) {
      const account = ethers.utils.getAddress(address)
      addresses.add(new Option(account, account))
    }
    addresses.hidden = false
    walletStatus.textContent = "Hardhat Local (31337)"
    connectButton.textContent = "Switch account"
    refreshOffers()
  } catch (error) {
    if (current === revision) walletStatus.textContent = error.message
  }
}
wallet?.on?.("chainChanged", syncWallet)
wallet?.on?.("accountsChanged", syncWallet)
wallet?.on?.("disconnect", resetWallet)
if (wallet) syncWallet()
async function checkDeployment() {
  if (await wallet.request({ method: "eth_chainId" }) !== localChain)
    throw new Error("Select Hardhat Local (31337) in MetaMask.")
  const code = await wallet.request({
    method: "eth_getCode", params: [contractAddress, "latest"]
  })
  if (!code || code === "0x")
    throw new Error("DeLP is missing. Check the RPC URL http://127.0.0.1:8545.")
}

function localProvider() {
  const current = revision
  const account = addresses.value
  if (!account) {
    alert("Connect your wallet on Hardhat Local first.")
    throw new Error("No connected account")
  }
  return new ethers.providers.Web3Provider({
    async request({ method, params }) {
      if (method === "eth_sendTransaction") {
        try {
          await checkDeployment()
          const permitted = await wallet.request({ method: "eth_accounts" })
          if (current !== revision || addresses.value !== account ||
              ethers.utils.getAddress(params[0].from) !== account ||
              !permitted.some(a => ethers.utils.getAddress(a) === account))
            throw new Error("Account changed. Reload the course list and try again.")
        } catch (error) {
          syncWallet()
          alert(error.message)
          throw error
        }
        params = [{ ...params[0], chainId: localChain }]
      }
      return wallet.request({ method, params })
    }
  }, 31337)
}

async function connect() {
  if (!wallet) return alert("Please install MetaMask.")
  connectButton.disabled = true
  try {
    if (addresses.value) {
      await wallet.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] })
    } else {
      await wallet.request({ method: "eth_requestAccounts" })
    }
    if (await wallet.request({ method: "eth_chainId" }) !== localChain) {
      await wallet.request({
        method: "wallet_switchEthereumChain", params: [{ chainId: localChain }]
      })
    }
    await syncWallet()
  } catch (error) {
    await syncWallet()
    alert(error.code === 4902 ? "Add Hardhat Local (31337) at http://127.0.0.1:8545 in MetaMask." : error.message)
  } finally {
    connectButton.disabled = false
  }
}

async function addCourse() {

  console.log("Adding new course ...")
  // Retrieve values from the input fields
  const contentHash = document.getElementById("contentHash").value;
  const registrationFee = document.getElementById("registrationFee").value;
  const certificateMetadata = document.getElementById("certificateMetadata").value;

  const title = document.getElementById('title').value.trim()
  const description = document.getElementById('description').value.trim()
  // Validate the input data
  if (!contentHash || !registrationFee || !certificateMetadata) {
    alert("Please fill in all the required fields.");
    return;
  }
  if (isNaN(registrationFee) || parseFloat(registrationFee) <= 0) {
    alert("Registration fee must be a positive number.");
    return;
  }
  // Check if MetaMask is installed
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider()
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);
    try {

      const fee = ethers.utils.parseEther(registrationFee)

      const transactionResponse = await contract.addCourse(
        contentHash,
        fee,
        certificateMetadata
      );
      const receipt = await transactionResponse.wait()
      const added = receipt.events.find(e => e.event === 'CourseAdded')
      eventLog.textContent = 'Published course #' + added.args.courseId
      localStorage.setItem('delp.course.' + receipt.transactionHash, JSON.stringify({title,description}))
      document.getElementById('addCourseForm').reset()

    }
    catch (error) {
      console.error(error);
      alert("Failed to add a course. Please check the input values.");
    }
  }
  else {
    addCourseButton.innerHTML = "Please install MetaMask"
  }
}

// Function to display the list of courses
function escapeText(value) {
  const span = document.createElement('span')
  span.textContent = value
  return span.innerHTML
}
// Prerequisites of a course, with their names and whether the student completed them.
async function readPrerequisites(contract, courseId, student) {
  const ids = (await contract.getPrerequisites(courseId)).map(Number)
  return Promise.all(ids.map(async id => ({
    name: "Course #" + id + " · " + (await contract.courses(id)).certificateMetadata,
    completed: student ? await contract.hasCompletedCourse(student, id) : undefined
  })))
}

async function displayCourses() {
  if (typeof window.ethereum === "undefined") {
    alert("Please install MetaMask");
    return;
  }

  const provider = localProvider();
  const signer = provider.getSigner(addresses.value);
  const contract = new ethers.Contract(contractAddress, abi, signer);
  const delt_contract = new ethers.Contract(delt_contractAddress, delt_abi, signer);

  const courseListDiv = document.getElementById("courseList");

  // Clear the previous content
  courseListDiv.innerHTML = "";

  const coursesCount = await contract.getCoursesCount()

  for (let courseId = 0; courseId < coursesCount; courseId++) {
    const courseData = await contract.courses(courseId)

    const courseDiv = document.createElement("div");
    courseDiv.innerHTML = `
          <p>Course ID: ${courseId}</p>
          <p>Course Creator: ${courseData.creator}</p>
          <p>Certificate: ${escapeText(courseData.certificateMetadata)}</p>
          <p>Registration Fee: ${ethers.utils.formatEther(courseData.registrationBaseFee)} DeLT</p>
          <p>Content Hash on IPFS: ${escapeText(courseData.encryptedContentHash)}</p>
      `;

      const features = await rewards
      if (features) {
        const summary = document.createElement("p")
        summary.textContent = await features.courseSummary(contract, courseId)
        courseDiv.append(summary)
      }
      const enrollButton = document.createElement("button");
    enrollButton.textContent = "Enroll in course";

    const getCertificateButton = document.createElement("button");
    getCertificateButton.textContent = "Get certificate";

    // Create an input box for the student to enter the token amount
    const tokenAmountInput = document.createElement("input");
    tokenAmountInput.type = "number";
    tokenAmountInput.value = ethers.utils.formatEther(courseData.registrationBaseFee)
    tokenAmountInput.setAttribute('aria-label','Enrollment amount in DeLT')
    const status = Number(await contract.studentStatus(await signer.getAddress(), courseId))
    const prerequisiteBox = document.createElement("div")
    let missing = []
    function showEnrollment(value) {
      enrollButton.textContent = ['Enroll in course', 'Enrolled', 'Passed', 'Certified'][value]
      enrollButton.disabled = !courseData.active || value !== 0 || missing.length > 0
      tokenAmountInput.hidden = value !== 0
    }
    // Returns a message when a missing prerequisite blocks a new enrollment.
    async function checkPrerequisites(value) {
      const prerequisites = await readPrerequisites(contract, courseId, await signer.getAddress())
      missing = prerequisites.filter(p => !p.completed)
      const message = missing.length && value === 0 ?
        "You cannot enroll yet. Complete first: " + missing.map(p => p.name).join(", ") + "." : ""
      const lines = prerequisites.map(p => [p.name + " · " + (p.completed ? "✓ Completed" : "✕ Missing"), p.completed ? "pass" : "revoked"])
      if (lines.length) lines.unshift(["Prerequisites", ""])
      if (message) lines.push([message, "revoked"])
      prerequisiteBox.replaceChildren(...lines.map(([line, style]) => {
        const p = document.createElement("p")
        p.textContent = line
        p.className = style
        return p
      }))
      showEnrollment(value)
      return message
    }
    await checkPrerequisites(status)
    tokenAmountInput.placeholder = "You can pay more than course fee for contributing in matching pool";

    enrollButton.addEventListener("click", async () => {
      if (courseData.active) {
        // Get the token amount entered by the student
        const tokenAmount = tokenAmountInput.value;
        if (isNaN(tokenAmount)) {
          alert(`Please enter a valid token amount greater than or equal to ${courseData.registrationBaseFee}.`);
        }
        try {
          // Check again before MetaMask opens, because the list may be out of date.
          const blocked = await checkPrerequisites(0)
          if (blocked) {
            eventLog.textContent = blocked
            return
          }
          const parsedTokenAmount = ethers.utils.parseEther(tokenAmount)
          // An earlier approval can still be valid after a failed enrollment.
          const allowance = await delt_contract.allowance(await signer.getAddress(), contractAddress)
          if (allowance.lt(parsedTokenAmount)) {
            const approval = await delt_contract.approve(contractAddress, parsedTokenAmount)
            await approval.wait()
          }
          // Enroll in class
          const transactionResponse = await contract.enrollInCourse(courseId, parsedTokenAmount);
          await transactionResponse.wait();
          eventLog.textContent = 'Enrolled in course #' + courseId
          showEnrollment(1)
        } catch (error) {
          alert(`Contract Error: ${error.data?.message || error.message}`)
          console.error(error);
          // alert("Failed to enroll in the course.");
        }
      } else {
        eventLog.textContent = "This course is not currently active."
      }
    })

    getCertificateButton.addEventListener("click", async () => {
      try {
        const offer = await contract.certificateOffers(await signer.getAddress(), courseId)
        if (offer !== 1) {
          eventLog.textContent = offer === 2 ? 'You already accepted this certificate.' :
            offer === 3 ? 'You declined this certificate. Ask your teacher for a new offer.' :
            'Your teacher has not offered this certificate yet.'
          return
        }
        const transactionResponse = await contract.getCertificate(courseId);
        await transactionResponse.wait();

        eventLog.textContent = 'Certificate accepted and issued for course #' + courseId
        showEnrollment(3)
        refreshOffers()
      } catch (error) {
        alert(`Contract Error: ${error.data?.message || error.message}`)
        console.error(error);
        // alert("Failed to enroll in the course.");
      }
    })

    courseDiv.appendChild(prerequisiteBox);
    courseDiv.appendChild(getCertificateButton);
    courseDiv.appendChild(tokenAmountInput);
    courseDiv.appendChild(enrollButton);
    courseListDiv.appendChild(courseDiv);
  }
}

async function showMyAddedCourses() {
  if (typeof window.ethereum === "undefined") return;
  const provider = localProvider();
  const signer = provider.getSigner(addresses.value);
  const userAddress = (await signer.getAddress()).toLowerCase();
  const contract = new ethers.Contract(contractAddress, abi, signer);

  const container = document.getElementById("myAddedCourses");
  const current = revision
  container.innerHTML = "";

  const coursesCount = await contract.getCoursesCount();
  for (let courseId = 0; courseId < coursesCount; courseId++) {
    const courseData = await contract.courses(courseId);
    if (courseData.creator.toLowerCase() !== userAddress) continue;
    const courseDiv = document.createElement("div");
    courseDiv.innerHTML = `
      <p>Course ID: ${courseId}</p>
      <p>Registration Base Fee: ${ethers.utils.formatEther(courseData.registrationBaseFee)} DeLT</p>
      <p>Content Hash: ${escapeText(courseData.encryptedContentHash)}</p>
      <p>Certificate Metadata: ${escapeText(courseData.certificateMetadata)}</p>
    `;
    courseDiv.append(await prerequisiteEditor(contract, courseId), document.createElement("hr"))
    if (current !== revision) return
    container.appendChild(courseDiv);
  }
  if (!container.children.length) {
    container.innerHTML = "<p>No courses added by this account yet.</p>";
  }
}

const MAX_PREREQUISITES = 5

// Creator page: current prerequisites of one course, with a list to change them.
async function prerequisiteEditor(contract, courseId) {
  const box = document.createElement("div")
  const summary = document.createElement("p")
  const selected = (await contract.getPrerequisites(courseId)).map(Number)
  const show = names => { summary.textContent = "Prerequisites: " + (names.join(", ") || "none") }
  show((await readPrerequisites(contract, courseId)).map(p => p.name))
  box.append(summary)
  if (!courseId) return box // The first course has no earlier course to require.

  const details = document.createElement("details")
  const title = document.createElement("summary")
  title.textContent = "Edit prerequisites"
  details.append(title)
  const choices = []
  for (let id = 0; id < courseId; id++) {
    const label = document.createElement("label")
    label.className = "choice"
    const input = document.createElement("input")
    input.type = "checkbox"
    input.checked = selected.includes(id)
    const name = "Course #" + id + " · " + (await contract.courses(id)).certificateMetadata
    label.append(input, name)
    details.append(label)
    choices.push({ id, name, input })
  }
  const save = document.createElement("button")
  save.textContent = "Save prerequisites"
  save.onclick = async () => {
    const chosen = choices.filter(c => c.input.checked)
    if (chosen.length > MAX_PREREQUISITES)
      return eventLog.textContent = "Choose at most " + MAX_PREREQUISITES + " prerequisites."
    const current = revision
    save.disabled = true
    try {
      const transaction = await contract.setPrerequisites(courseId, chosen.map(c => c.id))
      await transaction.wait()
      if (current !== revision) return
      show(chosen.map(c => c.name))
      eventLog.textContent = "Prerequisites saved for course #" + courseId
    } catch (error) {
      console.error(error)
      if (current === revision) eventLog.textContent = error.code === 4001 ?
        "Cancelled in the wallet. Prerequisites were not changed." : "Prerequisites not saved: " + (error.reason || error.message)
    } finally {
      save.disabled = false
    }
  }
  details.append(save)
  box.append(details)
  return box
}

async function showMyEnrolledCourses() {
  const current = revision
  if (typeof window.ethereum === "undefined") return;
  const provider = localProvider();
  const signer = provider.getSigner(addresses.value);
  const userAddress = await signer.getAddress();
  const contract = new ethers.Contract(contractAddress, abi, signer);

  const container = document.getElementById("myCourses");
  container.innerHTML = "";

  const statusLabels = ["NULL", "ENROLLED", "PASSED", "CERTIFIED"];
  const coursesCount = await contract.getCoursesCount();
  for (let courseId = 0; courseId < coursesCount; courseId++) {
    const status = await contract.studentStatus(userAddress, courseId);
    if (Number(status) === 0) continue;
    const courseData = await contract.courses(courseId);
    const courseDiv = document.createElement("div");
    courseDiv.innerHTML = `
      <p>Course ID: ${courseId}</p>
      <p>Course Creator: ${courseData.creator}</p>
      <p>Status: ${statusLabels[Number(status)] ?? status}</p>
      <p>Content Hash: ${escapeText(courseData.encryptedContentHash)}</p>
      <p>Certificate Metadata: ${escapeText(courseData.certificateMetadata)}</p>
      <hr>
    `;
    const features = await rewards
    if (features) courseDiv.append(await features.studentRewards(contract, courseId, userAddress))
    if (current !== revision) return
    container.appendChild(courseDiv);
  }
  if (!container.children.length) {
    container.innerHTML = "<p>No enrolled courses for this account yet.</p>";
  }
}

async function increaseMatchingPool() {

  console.log("Increasing matching pool ...")
  // Retrieve values from the input fields
  const tokenAmount = document.getElementById("tokenAmount").value;

  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider()
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);
    const delt_contract = new ethers.Contract(delt_contractAddress, delt_abi, signer);
    try {
      const amountToPool = ethers.utils.parseEther(tokenAmount)

      // Approve the contract to spend tokens
      const approvalTransaction = await delt_contract.approve(contractAddress, amountToPool);

      // Wait for approval transaction to be mined
      await approvalTransaction.wait();

      const transactionResponse = await contract.increaseMatchingPool(
        amountToPool
      );
      await listenForTransactionMine(transactionResponse, provider)
      console.log("Done!")
      // await transactionResponse.wait();

      // Add an event listener for the "MatchingPoolIncreased" event
      contract.on("MatchingPoolIncreased", (funderAddress, addedAmount) => {
        // Display the event in the web page
        const tokenAmount = ethers.utils.formatEther(addedAmount)
        eventLog.textContent = `Event Log: Address: ${funderAddress} increased matching pool with amount: ${tokenAmount} DeLT`;

      })

      // Clear input fields
      document.getElementById("tokenAmount").value = "";

    }
    catch (error) {
      console.error(error);
      alert("Failed to increase matching pool. Please check the input values.");
    }
  }
  else {
    addCourseButton.innerHTML = "Please install MetaMask"
  }
}

// This function will show current matching pool balance (contract balance)
async function showMatchingPool() {

  console.log("Fetching matching pool balance ...")
  // Retrieve values from the input fields

  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider()
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    try {

      const matchingPool = await contract.matchingPool()
      eventLog.textContent = `Matching pool balance: ${ethers.utils.formatEther(matchingPool)} DeLT`;

    }
    catch (error) {
      console.error(error);
      alert("Failed to increase matching pool. Please check the input values.");
    }
  }
  else {
    addCourseButton.innerHTML = "Please install MetaMask"
  }
}


function listenForTransactionMine(transactionResponse, provider) {
  console.log(`Mining ${transactionResponse.hash}`)
  return new Promise((resolve, reject) => {
    try {
      provider.once(transactionResponse.hash, (transactionReceipt) => {
        console.log(
          `Completed with ${transactionReceipt.confirmations} confirmations. `
        )
        resolve()
      })
    } catch (error) {
      reject(error)
    }
  })
}

const withdrawalEnabledStatus = document.getElementById("withdrawalEnabledStatus");
const withdrawFundsButton = document.getElementById("withdrawFundsButton");
const updateMatchingFundsButton = document.getElementById("updateMatchingFundsButton");
const toggleWithdrawFundsButton = document.getElementById("toggleWithdrawFundsButton");
const resetContributionsButton = document.getElementById("resetContributionsButton");
// const eventLog = document.getElementById("eventLog");

// Event listener for the Toggle Withdrawal button
toggleWithdrawFundsButton.addEventListener("click", async () => {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider()
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);
    try {
      // Call the toggleWithdrawFunds function on the contract
      const transactionResponse = await contract.toggleWithdrawFunds();
      await transactionResponse.wait();
      console.log("Toggle Withdrawal function completed!");

    } catch (error) {
      alert(error.data?.message || error.message)
      console.error(error);
      // alert("Failed to toggle withdrawal. Please check the contract or try again.");
    }
  } else {
    toggleWithdrawFundsButton.innerHTML = "Please install MetaMask"
  }

});

// Event listener for the Reset Contributions button
resetContributionsButton.addEventListener("click", async () => {
  const provider = localProvider()
  const signer = provider.getSigner(addresses.value);
  const contract = new ethers.Contract(contractAddress, abi, signer);
  try {
    alert("You are reseting the contributions!")
    // Call the resetContributions function on the contract
    const transactionResponse = await contract.resetContributions();
    await transactionResponse.wait();
    console.log("Reset Contributions function completed!");

  } catch (error) {
    alert(error.data?.message || error.message)
    console.error(error);
    alert("Failed to reset contributions.");
  }
});

// Event listener for the Update Matching Funds button
updateMatchingFundsButton.addEventListener("click", async () => {
  const provider = localProvider()
  const signer = provider.getSigner(addresses.value);
  const contract = new ethers.Contract(contractAddress, abi, signer);
  try {
    // Call the updateMatchingFunds function on the contract
    const transactionResponse = await contract.updateMatchingFunds();
    await transactionResponse.wait();
    console.log("Update Matching Funds function completed!");

  } catch (error) {
    alert(error.data?.message || error.message)
    console.error(error);
    alert("Failed to update matching funds.");
  }
});

// Event listener for the Withdraw Funds button
withdrawFundsButton.addEventListener("click", async () => {
  if (!addresses.value) {
    eventLog.textContent = "Connect the owner wallet first."
    return
  }
  const provider = localProvider()
  const signer = provider.getSigner(addresses.value);
  const contract = new ethers.Contract(contractAddress, abi, signer);

  try {
    // The contract also holds course rewards, which belong to separate pools.
    const amountToWithdraw = await contract.matchingPool();
    if (amountToWithdraw.isZero()) {
      eventLog.textContent = "The matching pool is empty."
      return
    }

    // Call the withdrawFunds function on the contract
    const transactionResponse = await contract.withdrawFunds(amountToWithdraw);
    await transactionResponse.wait();
    eventLog.textContent = "Withdrew " + ethers.utils.formatEther(amountToWithdraw) + " DeLT from the matching pool."

  } catch (error) {
    alert(error.data?.message || error.message)
    console.error(error);
    alert("Failed to withdraw funds.");
  }
});



// Event listener for the "Withdraw Matching Fund" button
const withdrawMatchingFundButton = document.getElementById('withdrawMatchingFundButton');
withdrawMatchingFundButton.addEventListener('click', withdrawMatchingFund);

// Event listener for the "Withdraw Matching Fund" button
const showMatchingFundButton = document.getElementById('showMatchingFundButton');
showMatchingFundButton.addEventListener('click', showMatchingFund);


// Function to withdraw matching funds
async function withdrawMatchingFund() {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider();
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    // Retrieve the project ID entered by the user
    const projectIdInput = document.getElementById("projectId");
    const projectId = projectIdInput.value;

    try {
      // Call the contract's withdrawMatchingFund function with the projectId
      const transactionResponse = await contract.withdrawMatchingFund(projectId);

      // Wait for the transaction to be confirmed
      await transactionResponse.wait();

      contract.on("MatchingFundWithdrawn", (projectId, creator) => {
        // This code will execute when the "MatchingFundWithdrawn" event is emitted
        eventLog.textContent = `MatchingFundWithdrawn Event: Project ID ${projectId}, Withdrawn by ${creator}`
      })

      // Update withdrawal status after successful withdrawal
      displayWithdrawalStatus();
      console.log('Matching funds withdrawn successfully');
    } catch (error) {
      alert(error.data?.message || error.message)
      console.error(error);
      alert('Failed to withdraw matching funds for the project.');
    }
  } else {
    console.log('Please install MetaMask');
  }
}

async function showMatchingFund() {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider();
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    // Retrieve the project ID entered by the user
    const projectIdInput = document.getElementById("projectId");
    const projectId = projectIdInput.value;

    try {
      // Call the contract's withdrawMatchingFund function with the projectId
      const project = await contract.projects(projectId);
      const matchingFund = ethers.utils.formatUnits(project.matchingFund, "ether");

      // const matchingFund = await ethers.utils.parseEther(project.matchingFund)
      console.log(matchingFund)
      document.getElementById("matchingFundAmount").innerHTML = `Matching fund amount is: ${matchingFund} DeLT`

    } catch (error) {
      // alert(error.data?.message || error.message)
      console.error(error);
      alert('Failed to show matching funds of the project.');
    }
  } else {
    console.log('Please install MetaMask');
  }
}


// Function to retrieve Withdrawal Enabled status from the contract
async function getWithdrawalEnabledStatus() {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider();
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    try {
      const isEnabled = await contract.withdrawalEnabled()
      console.log(isEnabled)
      if (isEnabled) {
        document.getElementById("withdrawalEnabledStatus").textContent = "Withdrawal Enabled: Yes"
      }
      else {
        document.getElementById("withdrawalEnabledStatus").textContent = "Withdrawal Enabled: No"
      }
    } catch (error) {
      console.error(error);
      alert('Failed to retrieve Withdrawal Enabled status.');
    }
  } else {
    console.log('Please install MetaMask');
  }
}

// Function to retrieve Withdrawal Deadline from the contract
async function getWithdrawalDeadline() {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider();
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    try {
      // const deadline = await contract.withdrawalDeadline();
      const startTime = await contract.withdrawalStartTime();
      if (startTime == 0) {

        document.getElementById("withdrawalDeadlineStatus").textContent = "Withdrawal Deadline: Not set"
      } else {
        document.getElementById("withdrawalDeadlineStatus").textContent = "Withdrawal Deadline: 7 days"
      }

    } catch (error) {
      console.error(error);
      alert('Failed to retrieve Withdrawal Deadline.');
    }
  } else {
    console.log('Please install MetaMask');
  }
}

// Function to retrieve Pending Withdrawals from the contract
async function getPendingWithdrawals() {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider();
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    try {
      const pending = await contract.pendingWithdrawals();
      document.getElementById("pendingWithdrawalsStatus").textContent = `Pending Withdrawals: ${pending}`;
    } catch (error) {
      console.error(error);
      alert('Failed to retrieve Pending Withdrawals.');
    }
  } else {
    console.log('Please install MetaMask');
  }
}

// Attach click event listeners to the buttons
document.getElementById("withdrawalEnabledButton").addEventListener("click", getWithdrawalEnabledStatus);
document.getElementById("withdrawalDeadlineButton").addEventListener("click", getWithdrawalDeadline);
document.getElementById("pendingWithdrawalsButton").addEventListener("click", getPendingWithdrawals);


// Function to display the student's certificates when clicking the "My certificates" button
async function showMyCertificates() {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider();
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    try {
      const studentAddress = await signer.getAddress();
      const studentCertificates = await contract.getAddressToCertificates(studentAddress);

      // Clear the previous certificates
      const myCertificatesDiv = document.getElementById("myCertificates");
      myCertificatesDiv.innerHTML = '';

      if (studentCertificates.length === 0) {
        myCertificatesDiv.textContent = "You don't have any certificates yet.";
      } else {
        const certificatesList = document.createElement('ul');
        certificatesList.className = "certificates-list";

        for (const tokenId of studentCertificates) {
          const tokenMetadata = await contract.tokensMetadata(tokenId);

          const certificateItem = document.createElement('li');
          certificateItem.textContent = `Token ID: ${tokenId}, Metadata: ${tokenMetadata}`;
          const { state, text } = await certificateStatus(contract, tokenId)
          const status = document.createElement('p')
          status.textContent = text
          status.className = state === 'Valid' ? 'pass' : 'revoked'
          certificateItem.append(status)
          certificatesList.appendChild(certificateItem);
        }

        myCertificatesDiv.appendChild(certificatesList);
      }
    } catch (error) {
      console.error(error);
      alert('Failed to retrieve certificates.');
    }
  } else {
    console.log('Please install MetaMask');
  }
}

// Attach a click event listener to the "myCertificatesButton"
document.getElementById("myCertificatesButton").addEventListener("click", showMyCertificates);

// The last label is for a revoked certificate without a new offer.
const offerLabels = ["No offer", "Pending", "Accepted", "Declined", "Certificate revoked, no new offer"]

function offersContract() {
  return new ethers.Contract(contractAddress, abi, localProvider().getSigner(addresses.value))
}

function offerRow(lines) {
  const row = document.createElement("div")
  row.className = "entry"
  for (const line of lines) {
    const p = document.createElement("p")
    p.textContent = line
    row.append(p)
  }
  return row
}

// Student page: offers that wait for an answer from the connected account.
async function showPendingOffers() {
  const container = document.getElementById("pendingOffers")
  const current = revision
  try {
    const contract = offersContract()
    const student = addresses.value
    const rows = []
    const count = Number(await contract.getCoursesCount())
    for (let courseId = 0; courseId < count; courseId++) {
      if (await contract.certificateOffers(student, courseId) !== 1) continue
      const course = await contract.courses(courseId)
      const row = offerRow(["Course #" + courseId + " · " + course.certificateMetadata, "Offered by " + course.creator])
      const buttons = [["Accept", "acceptCertificate"], ["Decline", "declineCertificate"]].map(([label, method]) => {
        const button = document.createElement("button")
        button.textContent = label
        if (label === "Decline") button.className = "secondary"
        button.onclick = async () => {
          buttons.forEach(b => b.disabled = true)
          try {
            const transaction = await contract[method](courseId)
            await transaction.wait()
            if (current !== revision) return
            eventLog.textContent = label === "Accept" ? "Certificate accepted and issued for course #" + courseId :
              "Certificate declined for course #" + courseId + ". No certificate was created."
            showPendingOffers()
          } catch (error) {
            console.error(error)
            buttons.forEach(b => b.disabled = false)
            if (current === revision) eventLog.textContent = error.code === 4001 ?
              "Cancelled in the wallet. The offer is still pending." : "Offer not updated: " + (error.reason || error.message)
          }
        }
        return button
      })
      row.append(...buttons)
      rows.push(row)
    }
    if (current === revision) container.replaceChildren(...(rows.length ? rows : [offerRow(["No certificate is waiting for your answer."])]))
  } catch (error) {
    console.error(error)
    if (current === revision) container.textContent = "Could not read the certificate offers. Check your wallet and the local blockchain."
  }
}

// Creator page: latest answer for every student who received an offer.
async function showSentOffers() {
  const container = document.getElementById("sentOffers")
  const current = revision
  try {
    const contract = offersContract()
    const creator = addresses.value
    const seen = new Set()
    const rows = []
    for (const { args } of await contract.queryFilter(contract.filters.CertificateOffered(), 0)) {
      const key = args.courseId + "/" + args.student
      if (seen.has(key)) continue
      seen.add(key)
      if ((await contract.courses(args.courseId)).creator !== creator) continue
      const offer = await contract.certificateOffers(args.student, args.courseId)
      rows.push(offerRow(["Course #" + args.courseId + " · " + offerLabels[offer || 4], "Student " + args.student]))
    }
    if (current === revision) container.replaceChildren(...(rows.length ? rows : [offerRow(["No certificate offers sent yet."])]))
  } catch (error) {
    console.error(error)
    if (current === revision) container.textContent = "Could not read the certificate offers. Check your wallet and the local blockchain."
  }
}

// Creator page: every certificate issued for the connected creator's courses.
async function showIssuedCertificates() {
  const container = document.getElementById("issuedCertificates")
  const current = revision
  try {
    const contract = offersContract()
    const creator = addresses.value
    const rows = []
    for (const { args } of await contract.queryFilter(contract.filters.CertificateIssued(), 0)) {
      if ((await contract.courses(args.courseId)).creator !== creator) continue
      const { state, text } = await certificateStatus(contract, args.tokenId)
      const row = offerRow(["Course #" + args.courseId + " · Student " + args.student, "Token " + args.tokenId, text])
      row.lastChild.className = state === "Valid" ? "pass" : "revoked"
      if (state !== "Revoked") row.append(...revokeControls(contract, args, current))
      rows.push(row)
    }
    if (current === revision) container.replaceChildren(...(rows.length ? rows : [offerRow(["No certificates issued yet."])]))
  } catch (error) {
    console.error(error)
    if (current === revision) container.textContent = "Could not read the certificates. Check your wallet and the local blockchain."
  }
}

function revokeControls(contract, args, current) {
  const select = document.createElement("select")
  select.setAttribute("aria-label", "Revocation reason")
  select.add(new Option("Choose a reason", ""))
  revocationReasons.forEach((reason, i) => { if (i) select.add(new Option(reason, i)) })
  const button = document.createElement("button")
  button.textContent = "Revoke"
  button.onclick = async () => {
    if (!select.value) return eventLog.textContent = "Choose a revocation reason first."
    const reason = revocationReasons[select.value]
    if (!confirm(`Revoke the certificate for course #${args.courseId} of ${args.student}?\nReason: ${reason}\nThis cannot be undone.`)) return
    button.disabled = select.disabled = true
    try {
      const transaction = await contract.revokeCertificate(args.tokenId, select.value)
      await transaction.wait()
      if (current !== revision) return
      eventLog.textContent = "Certificate revoked for course #" + args.courseId + ". Reason: " + reason + ". You can send a new offer."
      refreshOffers()
    } catch (error) {
      console.error(error)
      button.disabled = select.disabled = false
      if (current === revision) eventLog.textContent = error.code === 4001 ?
        "Cancelled in the wallet. The certificate is still valid." : "Certificate not revoked: " + (error.reason || error.message)
    }
  }
  return [select, button]
}

document.getElementById("pendingOffersButton").onclick = showPendingOffers
document.getElementById("sentOffersButton").onclick = refreshOffers

// Load the offers of the open page once a wallet is connected.
function refreshOffers() {
  if (!addresses.value) return
  if (!document.getElementById("Student").hidden) showPendingOffers()
  if (!document.getElementById("CourseCreator").hidden) {
    showSentOffers()
    showIssuedCertificates()
  }
}
window.addEventListener("tabchange", refreshOffers)

async function showStudentStatus() {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider();
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    // Retrieve values from the input fields (course ID and student address)
    const courseIdInput = document.getElementById("courseId");
    const studentAddressInput = document.getElementById("studentAddress");

    const courseId = courseIdInput.value;
    const studentAddress = studentAddressInput.value;

    try {
      // Call the contract's studentStatus function to get the student's status
      const studentStatus = await contract.studentStatus(studentAddress, courseId);

        let status
      if (studentStatus == 0)
        status = "Not enrolled"
      else if (studentStatus == 1)
        status = "Enrolled"
      else if (studentStatus == 2)
        status = "Passed"
      else if (studentStatus == 3)
        status = "Certified"

      // Display the student status in the web page
      // const eventLog = document.getElementById("eventLog");
      const offer = await contract.certificateOffers(studentAddress, courseId)
      const statusText = `Student address: ${studentAddress}, Course ID: ${courseId}, Status: ` + status +
        ", Certificate offer: " + offerLabels[offer];
      eventLog.textContent = statusText;
      document.getElementById("studentStatusResult").textContent = statusText;
      console.log("Student status retrieved successfully.");
    } catch (error) {
      alert(error.data?.message || error.message)
      console.error(error);
      alert('Failed to retrieve student status.');
    }
  } else {
    console.log('Please install MetaMask');
  }
}

// Attach a click event listener to the "showStatusButton"
document.getElementById("showStatusButton").addEventListener("click", showStudentStatus);



async function updatePassedCourse() {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider();
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    // Retrieve values from the input fields (course ID and student address)
    const courseIdInput = document.getElementById("courseId");
    const studentAddressInput = document.getElementById("studentAddress");

    const courseId = courseIdInput.value;
    const studentAddress = studentAddressInput.value;

    try {
      // The contract enforces this too. Checking first gives a clear message without a transaction.
      if (Number(await contract.studentStatus(studentAddress, courseId)) === 1 &&
          !await contract.quizPassed(studentAddress, courseId)) {
        const reason = "This student has not passed the quiz yet. They must score at least 70% and record the result on-chain first."
        document.getElementById("eventLog").textContent = reason
        alert(reason)
        return
      }
      // Call the contract's updatePassedCourses function
      const transactionResponse = await contract.updatePassedCourses(courseId, studentAddress);

      // Wait for the transaction to be mined
      await transactionResponse.wait();

      // Display the event in the web page
      const eventLog = document.getElementById("eventLog");
      eventLog.textContent = `Event Log: CoursePassed - Course ID: ${courseId}, Student: ${studentAddress}`;
      console.log("Student's course status updated to PASSED successfully.");
    } catch (error) {
      alert(error.data?.message || error.message)

      console.error(error);
      alert('Failed to update the course status.');
    }
  } else {
    console.log('Please install MetaMask');
  }
}

// Attach a click event listener to the "updatePassedButton"
document.getElementById("updatePassedButton").addEventListener("click", updatePassedCourse);


async function issueCertificate() {
  if (typeof window.ethereum !== "undefined") {
    const provider = localProvider();
    const signer = provider.getSigner(addresses.value);
    const contract = new ethers.Contract(contractAddress, abi, signer);

    // Retrieve values from the input fields (course ID and student address)
    const courseIdInput = document.getElementById("courseId");
    const studentAddressInput = document.getElementById("studentAddress");

    const courseId = courseIdInput.value;
    const studentAddress = studentAddressInput.value;

    try {
      // The contract enforces these rules too. Checking first gives a clear message without a transaction.
      const status = Number(await contract.studentStatus(studentAddress, courseId))
      const offer = await contract.certificateOffers(studentAddress, courseId)
      const reason = status === 3 ? "This student already accepted the certificate." :
        status !== 2 ? "Mark the course as passed for this student first." :
        offer === 1 ? "An offer is already waiting for this student's answer." : ""
      if (reason) {
        document.getElementById("eventLog").textContent = reason
        alert(reason)
        return
      }
      // This only sends an offer. The student creates the certificate by accepting it.
      const transactionResponse = await contract.issueCertificate(courseId, studentAddress);

      // Wait for the transaction to be mined
      await transactionResponse.wait();

      // Display the event in the web page
      const eventLog = document.getElementById("eventLog");
      eventLog.textContent = `Certificate offer sent - Course ID: ${courseId}, Student: ${studentAddress}. Waiting for the student to accept.`;
      showSentOffers()
    } catch (error) {
      alert(error.data?.message || error.message)
      console.error(error);
      alert('Failed to offer the certificate.');
    }
  } else {
    console.log('Please install MetaMask');
  }
}

// Attach a click event listener to the "issueCertificateButton"
document.getElementById("issueCertificateButton").addEventListener("click", issueCertificate);
