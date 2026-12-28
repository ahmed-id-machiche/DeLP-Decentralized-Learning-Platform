// const { network } = require("hardhat")
// const { verify } = require("../utils/verify")

const quizSignerAddress = require("../scripts/quiz-signer")

module.exports = async ({ getNamedAccounts, deployments }) => {
  const { deploy, execute, read, log } = deployments
  const { deployer } = await getNamedAccounts()
  const quizSigner = quizSignerAddress()
  await deploy("DeLT", {
    contract: "DeLT",
    from: deployer,
    log: true,
  })

  const delt = await deployments.get("DeLT")
  const courseManagement = await deploy("CourseManagement", {
    from: deployer,
    args: [delt.address],
    log: true,
  })

  if (await read("CourseManagement", "quizSigner") !== quizSigner) {
    await execute("CourseManagement", { from: deployer, log: true }, "setQuizSigner", quizSigner)
  }

  log("Contracts deployed")

  // if (network.name == "sepolia") {
  //   await verify(delt.address, [])
  //   await verify(courseManagement.address, [delt.address])
  // }
}
