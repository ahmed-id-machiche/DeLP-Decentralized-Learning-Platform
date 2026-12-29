// Explicit classroom fixture. Never use a browser wallet or a public RPC.
const {ethers}=require('../../DeLP/node_modules/ethers')
const {abi,contractAddress}=require('../constants.js')
const {delt_abi,delt_contractAddress}=require('../delt_constants.js')
const assert=require('node:assert/strict')
const http=require('node:http')
const {quizHandler}=require('../quiz-server.js')
const {message}=require('../main/quiz.js')
const {proofText,integrityAbi}=require('../main/integrity.js')

// Without a running web server, grade on a private one with a throwaway signer key.
async function localServer(provider,courses,teacher){
  const {abi,bytecode}=require('../../DeLP/artifacts/contracts/QuizIntegrity.sol/QuizIntegrity.json')
  const registry=await new ethers.ContractFactory(abi,bytecode,teacher).deploy(contractAddress)
  await registry.waitForDeployment()
  const signer=ethers.Wallet.createRandom()
  await (await courses.setQuizSigner(signer.address)).wait()
  const server=http.createServer(quizHandler(courses.connect(provider),registry,signer))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  return {url:'http://127.0.0.1:'+server.address().port+'/quiz',close:()=>{server.close();server.closeAllConnections()}}
}

// Publish, take and record a real quiz the same way the website does.
async function passQuiz(url,courses,teacher,learner,id){
  const post=async (action,payload,signature)=>{
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,id,payload,signature})})
    const data=await response.json()
    if(!response.ok) throw Error(data.error)
    return data
  }
  const draft=await post('open')
  const signed=async (who,action,payload)=>post(action,payload,await who.signMessage(message(draft.key,action,payload)))
  await signed(teacher,'publish',draft.questions.map((row,i)=>[...row,draft.defaults[i]]))
  const {version,registry}=await post('open')
  const random=()=>ethers.hexlify(ethers.randomBytes(32))
  const proof={student:learner.address,courseId:id,registry,version,attempt:random(),salt:random(),answers:draft.defaults}
  await (await new ethers.Contract(registry,integrityAbi,learner).record(id,proof.attempt,ethers.id(proofText(proof)))).wait()
  assert.equal((await signed(learner,'submit',proof)).passed,true)
  const {result,signature}=await post('claim',learner.address)
  await (await courses.connect(learner).recordQuizResult(result,signature)).wait()
}

async function populate(provider,quizUrl){
  assert.equal((await provider.getNetwork()).chainId,31337n)
  assert.match(await provider.send('web3_clientVersion',[]),/HardhatNetwork/)
  const teacher=await provider.getSigner(0)
  const learner=await provider.getSigner(1)
  const courses=new ethers.Contract(contractAddress,abi,teacher)
  const token=new ethers.Contract(delt_contractAddress,delt_abi,teacher)
  assert.equal(await courses.getCoursesCount(),0n,'Demo requires an empty local catalog')
  const mine=async tx=>(await tx).wait()
  const unit=ethers.parseEther('1')
  for(const [i,title] of ['Wallet essentials','Smart contracts','Quadratic funding','Advanced DeLP'].entries()){
    await mine(courses.addCourse('demo-only-'+i,unit*BigInt(i+1),title))
  }
  await mine(courses.setPrerequisites(1,[0]))
  await mine(courses.setPrerequisites(3,[0,2]))
  await mine(token.transfer(learner.address,unit*7n))
  await mine(token.connect(learner).approve(contractAddress,unit*7n))
  await mine(courses.connect(learner).enrollInCourse(0,unit*2n))
  await assert.rejects(courses.connect(learner).enrollInCourse(1,unit*2n),/Prerequisite not completed/)
  await mine(courses.connect(learner).enrollInCourse(2,unit*3n))
  const server=quizUrl ? {url:quizUrl,close(){}} : await localServer(provider,courses,teacher)
  try {
    // Course 0 keeps a valid certificate. The one for course 2 is revoked below.
    for(const id of [0,2]){
      await passQuiz(server.url,courses,teacher,learner,id)
      await mine(courses.updatePassedCourses(id,learner.address))
      await mine(courses.issueCertificate(id,learner.address))
      await mine(courses.connect(learner).acceptCertificate(id))
    }
  } finally { server.close() }
  await mine(courses.connect(learner).enrollInCourse(1,unit*2n))
  const tokens=await courses.getAddressToCertificates(learner.address)
  await mine(courses.revokeCertificate(tokens[1],2)) // Incorrect certificate details
  // Course 3 stays closed to the learner until the certificate for course 2 is replaced.
  assert.equal(await courses.hasCompletedCourse(learner.address,0),true)
  assert.equal(await courses.hasCompletedCourse(learner.address,2),false)
  return learner.address
}
module.exports=populate
if(require.main===module) populate(new ethers.JsonRpcProvider('http://127.0.0.1:8545'),'http://127.0.0.1:8080/quiz')
  .then(address=>console.log('Verify this demonstration learner in Explorer:',address))
  .catch(error=>{console.error(error);process.exitCode=1})
