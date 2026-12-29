const { verifyMessage, id:hash, randomBytes, hexlify } = require('../DeLP/node_modules/ethers')
const { matches } = require('./main/integrity.js')
const { message } = require('./main/quiz.js')

const sample = [
  ['What does MetaMask let you do?', 'Mine blocks', 'Sign transactions', 'Compile Solidity', 1],
  ['Which language is used for the DeLP smart contracts?', 'Solidity', 'CSS', 'SQL', 0],
  ['Which token standard does DeLT use?', 'ERC-721', 'ERC-1155', 'ERC-20', 2],
  ['What makes a certificate soulbound?', 'It expires daily', 'It cannot be transferred', 'It hides the owner', 1]
]

function validate(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 20 ||
      rows.some(row => !Array.isArray(row) || row.length !== 5 ||
        ![0,1,2].includes(row[4]) ||
        row.slice(0,4).some(s => typeof s !== 'string' || !s.trim() || s.length > 250) ||
        new Set(row.slice(1,4).map(s => s.trim().toLowerCase())).size !== 3))
    throw Error('Enter a question and three different choices for each item.')
}

function grade(rows, answers) {
  if (!Array.isArray(answers) || rows.length !== answers.length ||
      answers.some(a => ![0,1,2].includes(a))) throw Error('Answer every question.')
  const correct = rows.filter((row,i) => row[4] === answers[i]).length
  const score = 100 * correct / rows.length
  return { correct, total: rows.length, score: Math.round(score), passed: score >= 70 }
}

// Must match QUIZ_RESULT_TYPEHASH in CourseManagement.sol.
const quizResultTypes = {QuizResult:[
  {name:'student',type:'address'}, {name:'courseId',type:'uint256'},
  {name:'version',type:'bytes32'}, {name:'attempt',type:'bytes32'},
  {name:'score',type:'uint256'}, {name:'expiration',type:'uint256'}
]}

async function signResult(signer, contract, result) {
  const {chainId} = await contract.runner.provider.getNetwork()
  return signer.signTypedData({name:'DeLP Quiz',version:'1',chainId,verifyingContract:contract.target},
    quizResultTypes, result)
}

function quizHandler(contract, registry, signer) {
  const courses = new Map()
  async function handle({action, id, payload, signature}) {
    const questions = rows => rows.map(row => row.slice(0,4))
    if (action === 'practice') return {questions: questions(sample)}
    if (action === 'check') return grade(sample, payload)
    if (action === 'registry') {
      if (!registry) throw Error('Deploy QuizIntegrity and restart the quiz server.')
      return {address:registry.target}
    }
    if (!Number.isSafeInteger(id) || id < 0) throw Error('Invalid course ID.')
    const course = await contract.courses(id)
    if (!course.active) throw Error('Course missing or inactive. Check the course ID.')
    const chain = await contract.runner.getBlock(0)
    const key = [chain.hash,contract.target,id,course.creator].join('/')
    const quiz = courses.get(key)
    if (action === 'open') {
      return { key, creator: course.creator, questions: questions(quiz?.rows || sample),
        registry:registry?.target, version:quiz?.version,
        defaults: quiz ? undefined : sample.map(row => row[4]), published: !!quiz, results: quiz ? [...quiz.results.values()] : [] }
    }
    if (action === 'claim') {
      // Stored results already passed the QuizIntegrity check and were graded here.
      // Only the named student can use the signature, so this needs no wallet message.
      const best = quiz?.results.get(payload)
      if (!best?.passed) throw Error('No passed quiz for this student.')
      if (!signer) throw Error('Set QUIZ_SIGNER_PRIVATE_KEY in DeLP/.env and restart the quiz server.')
      if (await contract.quizSigner() !== signer.address)
        throw Error('This server is not the authorized quiz signer. Redeploy the contracts with the same DeLP/.env.')
      const {timestamp} = await contract.runner.getBlock('latest')
      const result = {student:payload, courseId:id, version:quiz.version, attempt:best.attempt, score:best.score,
        expiration:Math.max(timestamp,Math.floor(Date.now()/1000)) + 900}
      return {result, signature:await signResult(signer,contract,result)}
    }
    const account = verifyMessage(message(key, action, payload), signature)
    if (action === 'publish') {
      if (account !== course.creator) throw Error('Only the course creator can publish.')
      if (quiz) throw Error('Quiz already published. Reopen it.')
      validate(payload)
      courses.set(key, {rows:payload, version:hexlify(randomBytes(32)), results:new Map()})
      return {published:true}
    }
    if (action !== 'submit' || !quiz) throw Error('Reopen the quiz first.')
    if (Number(await contract.studentStatus(account,id)) !== 1)
      throw Error('Only currently enrolled students can submit.')
    if (!registry) throw Error('Deploy QuizIntegrity and restart the quiz server.')
    if (payload?.student !== account || payload.courseId !== id || payload.registry !== registry.target ||
        payload.version !== quiz.version || !await matches(registry,payload,hash))
      throw Error('No matching submission proof. Reopen the quiz and try again.')
    const result = grade(quiz.rows,payload.answers)
    if (!quiz.results.has(account) || result.correct > quiz.results.get(account).correct)
      quiz.results.set(account,{account,...result,attempt:payload.attempt})
    return result
  }
  return async (req,res) => {
    res.setHeader('Content-Type','application/json')
    res.setHeader('Cache-Control','no-store')
    try {
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
        throw Error('Expected JSON POST.')
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 64000) throw Error('Quiz too large.')
      }
      res.end(JSON.stringify(await handle(JSON.parse(body))))
    } catch (error) {
      res.statusCode = 400
      res.end(JSON.stringify({error: error.code ? 'Check Hardhat Local and your wallet signature.' : error.message}))
    }
  }
}
module.exports = {quizHandler, signResult}

