const { ethers } = require('hardhat')
const assert = require('node:assert/strict')
const http = require('node:http')
const { quizHandler } = require('../../delp-front/quiz-server')
const { message } = require('../../delp-front/main/quiz.js')
const { proofText, matches } = require('../../delp-front/main/integrity.js')

describe('DeLP quiz', function () {
  it('checks the creator, enrollment, signatures, retries and on-chain approval', async function () {
    const [teacher, student] = await ethers.getSigners()
    const token = await ethers.deployContract('DeLT')
    const course = await ethers.deployContract('CourseManagement',[await token.getAddress()])
    await course.addCourse('ipfs',1,'certificate')
    const registry = await ethers.deployContract('QuizIntegrity',[course.target])
    const signer = ethers.Wallet.createRandom()
    const server = http.createServer(quizHandler(course.connect(ethers.provider),registry,signer))
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
    try {
      let key
      async function request(action,payload,signer) {
        const signature = signer && await signer.signMessage(message(key,action,payload))
        const response = await fetch('http://127.0.0.1:' + server.address().port, {
          method:'POST',headers:{'Content-Type':'application/json'},
          body: JSON.stringify({id:0,action,payload,signature})
        })
        return response.json()
      }
      const initial = await request('open')
      assert.ok(initial.key,JSON.stringify(initial))
      key = initial.key
      const answers = initial.defaults
      const rows = initial.questions.map((row,i) => [...row,answers[i]])
      assert.match((await request('publish',rows,student)).error,/creator/)
      assert.ok((await request('publish',rows,teacher)).published)
      assert.match((await request('submit',answers,student)).error,/enrolled/)
      const {version} = await request('open')
      const random = () => ethers.hexlify(ethers.randomBytes(32))
      const make = answers => ({student:student.address,courseId:0,registry:registry.target,
        version,attempt:random(),salt:random(),answers})
      const record = p => registry.connect(student).record(0,p.attempt,ethers.id(proofText(p)))
      await assert.rejects(record(make(answers)),/Not enrolled/)
      await token.transfer(student.address,1)
      await token.connect(student).approve(await course.getAddress(),1)
      await course.connect(student).enrollInCourse(0,1)
      const first = make([0,1,2,1])
      const submit = p => request('submit',p,student)
      assert.match((await submit(first)).error,/proof/)
      await record(first)
      await assert.rejects(record({...first,answers}),/already recorded/)
      assert.equal(await matches(registry,first,ethers.id),true)
      for (const edit of [{answers},{student:teacher.address},{courseId:1},{salt:random()},
                          {attempt:random()},{version:random()},{registry:course.target}]) {
        const changed = {...first,...edit}
        assert.equal(await matches(registry,changed,ethers.id),false)
        assert.match((await submit(changed)).error,/proof/)
      }
      assert.equal((await submit(first)).passed,false)
      assert.match((await request('claim',student.address)).error,/No passed quiz/)
      const retry = make([1,0,2,0])
      await record(retry)
      assert.equal((await submit(retry)).score,75)
      const final = make(answers)
      await record(final)
      assert.equal((await submit(final)).passed,true)
      const results = (await request('open')).results
      assert.equal(results.length,1)
      assert.equal(results[0].score,100)
      await assert.rejects(course.updatePassedCourses(0,student.address),/has not passed the quiz/)
      assert.match((await request('claim',student.address)).error,/not the authorized quiz signer/)
      await course.setQuizSigner(signer.address)
      assert.match((await request('claim',teacher.address)).error,/No passed quiz/)
      const {result,signature} = await request('claim',student.address)
      assert.equal(result.version,version)
      assert.equal(result.attempt,final.attempt)
      assert.equal(result.score,100)
      await course.connect(student).recordQuizResult(result,signature)
      await course.updatePassedCourses(0,results[0].account)
      assert.equal(await course.studentStatus(student.address,0),2n)
    } finally {
      server.close()
    }
  })
})
