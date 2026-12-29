const hre = require("hardhat");
const quizSignerAddress = require("./quiz-signer");

async function main() {
  const quizSigner = quizSignerAddress()
  const delt = await hre.ethers.deployContract("DeLT")
  console.log(`DeLT deployed at ${delt.target}`)

  const courseManagement = await hre.ethers.deployContract("CourseManagement", [delt.target])
  console.log(`CourseManagement deployed at ${courseManagement.target}`)

  await (await courseManagement.setQuizSigner(quizSigner)).wait()
  console.log(`Quiz signer set to ${quizSigner}`)
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
