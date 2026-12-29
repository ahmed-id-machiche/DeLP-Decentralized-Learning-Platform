import {integrityAbi, proofText, matches} from './integrity.js'

export function message(key, action, payload) {
  return 'DeLP local quiz | ' + action + '\nCourse: ' + key + '\n' + JSON.stringify(payload)
}

async function api(action, id, payload, signature) {
  const response = await fetch('/quiz', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,id,payload,signature})
  })
  if (response.status === 404) throw Error('Start the updated servec.js and open http://127.0.0.1:8080.')
  const data = await response.json()
  if (!response.ok) throw Error(data.error)
  return data
}

function add(parent, tag, text = '', className = '') {
  const el = document.createElement(tag)
  el.textContent = text
  el.className = className
  parent.append(el)
  return el
}

export function setupQuiz(getContract) {
  const byId = id => document.getElementById(id)
  const input = byId('quizId'), body = byId('quizBody'), notice = byId('quizNotice')
  const receipt = byId('quizReceipt'), status = byId('receiptStatus')
  receipt.oninput = () => { status.textContent = '' }
  byId('clearReceipt').onclick = () => { receipt.value = ''; receipt.oninput() }
  byId('saveReceipt').onclick = () => {
    if (!receipt.value.trim()) return status.textContent = 'Enter a receipt first.'
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([receipt.value],{type:'application/json'}))
    link.download = 'delp-quiz-'+Date.now()+'.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
  byId('verifyReceipt').onclick = async () => {
    const raw = receipt.value
    let proof
    try {
      proof = JSON.parse(raw)
      proofText(proof)
    } catch { return status.textContent = 'Invalid receipt. Paste the full JSON from your download.' }
    status.textContent = 'Checking Hardhat Local…'
    try {
      const {ethers} = await import('../ethers-5.6.esm.min.js')
      const {address} = await api('registry')
      const provider = new ethers.providers.JsonRpcProvider({url:'http://127.0.0.1:8545',skipFetchSetup:true},31337)
      const registry = new ethers.Contract(address,integrityAbi,provider)
      const ok = address === proof.registry && await matches(registry,proof,ethers.utils.id)
      if (raw === receipt.value) status.textContent = ok ?
        'Match. These answers match the on-chain record for course #'+proof.courseId+' and '+proof.student+'.' :
        'Mismatch. The receipt was changed or this attempt is missing from the local blockchain.'
    } catch {
      if (raw === receipt.value) status.textContent = 'Check unavailable. Confirm the local server and QuizIntegrity deployment.'
    }
  }
  let generation = 0
  function reset(clearPrivate = true) {
    if (clearPrivate) byId('clearReceipt').onclick()
    generation++
    body.inert = false
    body.replaceChildren()
    notice.textContent = 'Open a course as its creator to publish or review results. Enrolled students can take the quiz.'
  }
  reset()
  input.oninput = () => reset(false)
  byId('quizOpen').onclick = () => open(false)
  byId('practice').onclick = () => open(true)

  async function open(practice) {
    reset(false)
    const current = generation
    const valid = () => generation === current
    const id = input.valueAsNumber
    if (!practice && !input.reportValidity()) return
    async function run(work) {
      if (!valid() || body.inert) return
      body.inert = true
      notice.textContent = 'Loading...'
      try {
        await work()
      } catch (e) {
        if (valid()) notice.textContent = e.code === 4001 ? 'Signature cancelled. Try again.' : e.reason || e.message
      } finally {
        if (valid()) body.inert = false
      }
    }
    await run(async () => {
      const contract = practice ? null : getContract()
      const account = await contract?.signer.getAddress()
      const data = await api(practice ? 'practice' : 'open',id)
      if (!valid()) return
      async function signed(action,payload) {
        notice.textContent = 'Confirm the quiz message in MetaMask. No gas required.'
        const signature = await contract.signer.signMessage(message(data.key,action,payload))
        if (!valid()) throw Error('Wallet changed.')
        return api(action,id,payload,signature)
      }
      const recordedText = '✓ Quiz result recorded on-chain. Your teacher can now mark the course as passed.'
      function claimBox() {
        const box = add(body,'fieldset')
        const state = add(box,'p','Not recorded on-chain yet. Your teacher cannot mark you as passed until you record this result.')
        const button = add(box,'button','Record result on-chain')
        button.onclick = () => run(async () => {
          const {result,signature} = await api('claim',id,account)
          if (!valid()) return
          notice.textContent = 'Confirm the quiz result transaction in MetaMask.'
          const tx = await contract.recordQuizResult(result,signature)
          if (valid()) notice.textContent = 'Waiting for confirmation…'
          await tx.wait()
          if (!valid()) return
          button.remove()
          state.textContent = recordedText
          state.className = 'pass'
          notice.textContent = 'Course #' + id + ' | Result recorded on-chain'
        })
      }
      const teacher = !practice && data.creator === account
      notice.textContent = practice ? 'Practice only. Your score will not be saved.' :
        'Course #' + id + ' | ' + (teacher ? 'Course creator' : 'Student') + ' | Results saved until the server stops.'
      if (teacher && !data.published) {
        add(body,'h3','Build your quiz')
        add(body,'p','Edit the sample or publish it as is. Select the correct answer for each question. The passing score is 70%. Publishing locks the quiz for this server session.')
        const form = add(body,'form')
        const list = add(form,'div')
        function question(row) {
          const box = add(list,'fieldset')
          add(box,'legend','Question')
          row.slice(0,4).forEach((value,i) => {
            const label = add(box,'label',i ? 'Option ' + 'ABC'[i-1] : 'Question text')
            const field = add(label,'input')
            field.required = true
            field.maxLength = 250
            field.value = value
          })
          const select = add(add(box,'label','Correct answer '),'select')
          for (const letter of 'ABC') select.add(new Option(letter))
          select.selectedIndex = row[4] ?? 0
          const remove = add(box,'button','Remove','secondary')
          remove.type = 'button'
          remove.onclick = () => box.remove()
        }
        data.questions.forEach((row,i) => question([...row,data.defaults[i]]))
        const more = add(form,'button','Add question','secondary')
        more.type = 'button'
        more.onclick = () => {
          if (list.children.length < 20) question(['','','',''])
          else notice.textContent = 'Maximum 20 questions.'
        }
        add(form,'button','Publish quiz')
        form.onsubmit = event => {
          event.preventDefault()
          const rows = [...list.children].map(box => [
            ...[...box.querySelectorAll('input')].map(el => el.value.trim()),
            box.querySelector('select').selectedIndex
          ])
          if (!rows.length) return notice.textContent = 'Add a question first.'
          run(async () => {
            await signed('publish',rows)
            if (valid()) {
              body.inert = false
              await open(false)
            }
          })
        }
        return
      }
      if (teacher) {
        add(body,'h3','Quiz published | ' + data.questions.length + ' questions')
        add(body,'p','Best score per student. Click Open course quiz to refresh. A score of 70% qualifies for approval once the student records it on-chain.')
        if (!data.results.length) add(body,'p','Waiting for the first submission.')
        for (const result of data.results) {
          const box = add(body,'fieldset')
          add(box,'strong',result.account)
          add(box,'p',result.score + '% | ' + (result.passed ? 'Passed quiz' : 'Retry needed'))
          if (!result.passed) continue
          const status = Number(await contract.studentStatus(result.account,id))
          if (!valid()) return
          if (status !== 1) {
            add(box,'p',status === 3 ? 'Certified' : status === 2 ? 'Pass recorded on-chain' : 'Not enrolled')
            continue
          }
          const recorded = await contract.quizPassed(result.account,id)
          if (!valid()) return
          if (!recorded) {
            add(box,'p','Waiting for the student to record this result on-chain.')
            continue
          }
          const approve = add(box,'button','Record pass on-chain')
          approve.onclick = () => run(async () => {
            notice.textContent = 'Confirm the course pass in MetaMask.'
            const tx = await contract.updatePassedCourses(id,result.account)
            await tx.wait()
            if (!valid()) return
            approve.remove()
            add(box,'p','Pass recorded on-chain')
            byId('studentAddress').value = result.account
            byId('courseId').value = id
            notice.textContent = 'Pass confirmed. The Course Creator tab is ready to issue the certificate.'
          })
        }
        return
      }
      if (!practice) {
        const status = Number(await contract.studentStatus(account,id))
        const recorded = await contract.quizPassed(account,id)
        if (!valid()) return
        if (status === 1 && recorded) return add(body,'p',recordedText,'pass')
        if (!data.published) return add(body,'p','The teacher has not published this quiz yet.')
        if (status !== 1) return add(body,'p',status ? 'You already passed this course.' : 'Enroll in this course in the Student tab first.')
        const best = data.results.find(r => r.account === account)
        if (best) add(body,'p','Best score: ' + best.score + '%')
        if (best?.passed) {
          claimBox()
          add(body,'button','Retake quiz','secondary').onclick = take
          return
        }
      }
      function take() {
        body.replaceChildren()
        add(body,'h3',data.questions.length + ' questions | 70% to pass')
        if (!practice) add(body,'p','Sign your answers, then confirm one Hardhat transaction per attempt. Your answers go to the grader. Only a salted hash and public identifiers go on-chain. Save your private receipt below before another attempt.')
        const form = add(body,'form')
        data.questions.forEach(([prompt,...choices],i) => {
          const box = add(form,'fieldset')
          add(box,'legend',(i+1) + '. ' + prompt)
          choices.forEach((choice,j) => {
            const label = add(box,'label','','choice')
            const radio = add(label,'input')
            Object.assign(radio,{type:'radio',name:'q'+i,value:String(j),required:true})
            label.append(choice)
          })
        })
        add(form,'button',practice ? 'Check answers' : 'Sign and submit')
        form.onsubmit = event => {
          event.preventDefault()
          const answers = [...new FormData(form).values()].map(Number)
          run(async () => {
            let result
            if (practice) result = await api('check',id,answers)
            else {
              if (!data.registry) throw Error('Deploy QuizIntegrity and restart the quiz server.')
              const {ethers} = await import('../ethers-5.6.esm.min.js')
              const registry = new ethers.Contract(data.registry,integrityAbi,contract.signer)
              if (await registry.courses() !== contract.address) throw Error('Wrong course deployment.')
              const random = () => ethers.utils.hexlify(ethers.utils.randomBytes(32))
              const proof = {student:account,courseId:id,registry:data.registry,version:data.version,
                attempt:random(),salt:random(),answers}
              const digest = ethers.utils.id(proofText(proof))
              if (!valid()) return
              notice.textContent = 'Sign your quiz submission in MetaMask.'
              const signature = await contract.signer.signMessage(message(data.key,'submit',proof))
              if (!valid()) return
              notice.textContent = 'Confirm the submission proof transaction in MetaMask.'
              const tx = await registry.record(id,proof.attempt,digest)
              if (valid()) {
                receipt.value = JSON.stringify(proof,null,2)
                receipt.oninput()
                notice.textContent = 'Waiting for confirmation…'
              }
              await tx.wait()
              if (!valid()) return
              notice.textContent = 'Proof recorded. Checking answers…'
              result = await api('submit',id,proof,signature)
            }
            if (!valid()) return
            window.dispatchEvent(new CustomEvent('quizScore',{detail:(practice?'Practice':'Course #'+id)+' '+result.score+'%'}))
            body.replaceChildren()
            notice.textContent = practice ? 'Practice result' : 'Course #' + id + ' | Submission received'
            add(body,'h2',result.score + '% | ' + (result.passed ? 'Quiz passed' : 'Try again'),result.passed ? 'pass' : '')
            add(body,'p',result.correct + ' of ' + result.total + ' correct. ' +
              (result.passed && !practice ? 'Record this result on-chain to finish.' : 'You need 70% to pass.'))
            if (result.passed && !practice) claimBox()
            add(body,'button','Retake quiz').onclick = () => open(practice)
            if (!practice) add(body,'p','Proof recorded. Download your private receipt below.')
          })
        }
      }
      take()
    })
  }
  return reset
}
