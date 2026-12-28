const {ethers, network} = require('hardhat')
const fs = require('node:fs')
const path = require('node:path')
const {contractAddress} = require('../../delp-front/constants.js')

async function main() {
  if (network.name !== 'localhost' || (await ethers.provider.getNetwork()).chainId !== 31337n)
    throw Error('Use --network localhost on Hardhat Local.')
  if (await ethers.provider.getCode(contractAddress) === '0x') throw Error('Deploy CourseManagement first.')
  const file = path.join(__dirname,'../.cache/quiz-integrity.json')
  if (fs.existsSync(file)) {
    const {address} = JSON.parse(fs.readFileSync(file))
    const current = await ethers.getContractAt('QuizIntegrity',address)
    if (await current.courses().catch(()=>null) === contractAddress)
      return console.log('QuizIntegrity already deployed at',address)
  }
  const registry = await ethers.deployContract('QuizIntegrity',[contractAddress])
  await registry.waitForDeployment()
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file, JSON.stringify({address:registry.target}))
  console.log('QuizIntegrity deployed at',registry.target)
}
main().catch(error=>{console.error(error);process.exitCode=1})
