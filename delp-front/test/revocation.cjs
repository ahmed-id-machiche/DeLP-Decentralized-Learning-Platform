const assert = require('node:assert/strict')
const test = require('node:test')
const {certificateLink,checkCertificate,certificateStatus,revocationReasons} = require('../main/certificate.js')

test('An old QR link shows a revocation, also after a burn', async ()=>{
  process.chdir(require('node:path').resolve(__dirname,'../../DeLP'))
  process.env.HARDHAT_NETWORK='hardhat'
  const hre=require('../../DeLP/node_modules/hardhat')
  const [,student]=await hre.ethers.getSigners()
  const token=await hre.ethers.deployContract('DeLT')
  const course=await hre.ethers.deployContract('CourseManagement',[token.target])
  await require('./demo.cjs')(hre.ethers.provider)
  global.window=globalThis
  const {ethers}=require('../ethers-5.6.esm.min.js')
  const {abi,contractAddress}=require('../constants.js')
  const chain=new ethers.Contract(contractAddress,abi,new ethers.providers.Web3Provider(hre.network.provider))
  const settle=()=>new Promise(resolve=>setTimeout(resolve,350))
  const [valid,revoked]=await course.queryFilter(course.filters.CertificateIssued())
  const page='http://127.0.0.1:8080/main/main.html'
  const link=certificateLink(page,valid)

  // The list shown on the website must match the contract enum, without its NONE entry.
  const enumSize=[...require('node:fs').readFileSync('contracts/CourseManagement.sol','utf8')
    .match(/enum RevocationReason \{([^}]*)\}/)[1].matchAll(/[A-Z_]+/g)].length
  assert.equal(revocationReasons.length,enumSize)

  assert.equal((await checkCertificate(chain,link)).status.state,'Valid')
  assert.match((await checkCertificate(chain,certificateLink(page,revoked))).status.text,/^Revoked on .* Reason: Incorrect certificate details$/)

  await (await course.revokeCertificate(valid.args.tokenId,1)).wait()
  await settle()
  const after=await checkCertificate(chain,link)
  assert.match(after.message,/revoked/)
  assert.match(after.status.text,/^Revoked on \d.* Reason: Issued by mistake$/)

  await (await course.connect(student).burn(valid.args.tokenId)).wait()
  await settle()
  const burned=await checkCertificate(chain,link)
  assert.equal(burned.status.state,'Revoked')
  assert.match(burned.status.text,/Issued by mistake · Token burned by the student$/)

  await (await course.issueCertificate(0,student.address)).wait()
  await (await course.connect(student).acceptCertificate(0)).wait()
  await settle()
  const fresh=(await course.queryFilter(course.filters.CertificateIssued())).at(-1)
  assert.equal((await checkCertificate(chain,certificateLink(page,fresh))).status.state,'Valid')
  assert.equal((await certificateStatus(chain,valid.args.tokenId)).state,'Revoked')
})
