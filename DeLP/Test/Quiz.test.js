const { ethers } = require('hardhat')
const assert = require('node:assert/strict')
const http = require('node:http')
const { quizHandler } = require('../../delp-front/quiz-server')
const { message } = require('../../delp-front/main/quiz.js')

describe('DeLP quiz', function () {
  it('checks the creator, enrollment, signatures, retries and on-chain approval', async function () {
    const [teacher, student] = await ethers.getSigners()
    const token = await ethers.deployContract('DeLT')
    const course = await ethers.deployContract('CourseManagement',[await token.getAddress()])
    await course.addCourse('ipfs',1,'certificate')
    const server = http.createServer(quizHandler(course.connect(ethers.provider)))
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
      await token.transfer(student.address,1)
      await token.connect(student).approve(await course.getAddress(),1)
      await course.connect(student).enrollInCourse(0,1)
      assert.equal((await request('submit',[0,1,2,1],student)).passed,false)
      assert.equal((await request('submit',[1,0,2,0],student)).score,75)
      assert.equal((await request('submit',answers,student)).passed,true)
      const results = (await request('open')).results
      assert.equal(results.length,1)
      assert.equal(results[0].score,100)
      await course.updatePassedCourses(0,results[0].account)
      assert.equal(await course.studentStatus(student.address,0),2n)
    } finally {
      server.close()
    }
  })
})
