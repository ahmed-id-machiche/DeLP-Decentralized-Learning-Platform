// Explicit classroom fixture. Never use a browser wallet or a public RPC.
const {ethers}=require('../../DeLP/node_modules/ethers')
const {abi,contractAddress}=require('../constants.js')
const {delt_abi,delt_contractAddress}=require('../delt_constants.js')
const assert=require('node:assert/strict')

async function populate(provider){
  assert.equal((await provider.getNetwork()).chainId,31337n)
  assert.match(await provider.send('web3_clientVersion',[]),/HardhatNetwork/)
  const teacher=await provider.getSigner(0)
  const learner=await provider.getSigner(1)
  const courses=new ethers.Contract(contractAddress,abi,teacher)
  const token=new ethers.Contract(delt_contractAddress,delt_abi,teacher)
  assert.equal(await courses.getCoursesCount(),0n,'Demo requires an empty local catalog')
  const mine=async tx=>(await tx).wait()
  const unit=ethers.parseEther('1')
  for(const [i,title] of ['Wallet essentials','Smart contracts','Quadratic funding'].entries()){
    await mine(courses.addCourse('demo-only-'+i,unit*BigInt(i+1),title))
  }
  await mine(token.transfer(learner.address,unit*4n))
  await mine(token.connect(learner).approve(contractAddress,unit*4n))
  await mine(courses.connect(learner).enrollInCourse(0,unit*2n))
  await mine(courses.connect(learner).enrollInCourse(1,unit*2n))
  await mine(courses.updatePassedCourses(0,learner.address))
  await mine(courses.issueCertificate(0,learner.address))
  return learner.address
}
module.exports=populate
if(require.main===module) populate(new ethers.JsonRpcProvider('http://127.0.0.1:8545'))
  .then(address=>console.log('Verify this demonstration learner in Explorer:',address))
  .catch(error=>{console.error(error);process.exitCode=1})
