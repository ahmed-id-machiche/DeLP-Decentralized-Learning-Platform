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
  let generation = 0
  function reset() {
    generation++
    body.inert = false
    body.replaceChildren()
    notice.textContent = 'Open a course as its creator to publish or review results. Enrolled students can take the quiz.'
  }
  reset()
  input.oninput = reset
  byId('quizOpen').onclick = () => open(false)
  byId('practice').onclick = () => open(true)

  async function open(practice) {
    reset()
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
        add(body,'p','Best score per student. Click Open course quiz to refresh. A score of 70% qualifies for approval.')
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
        if (!data.published) return add(body,'p','The teacher has not published this quiz yet.')
        const status = Number(await contract.studentStatus(account,id))
        if (!valid()) return
        if (status !== 1) return add(body,'p',status ? 'You already passed this course.' : 'Enroll in this course in the Student tab first.')
        const best = data.results.find(r => r.account === account)
        if (best) add(body,'p','Best score: ' + best.score + '%')
      }
      function take() {
        body.replaceChildren()
        add(body,'h3',data.questions.length + ' questions | 70% to pass')
        if (!practice) add(body,'p','Your wallet address and best score will be visible to users of this local server.')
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
            const result = practice ? await api('check',id,answers) : await signed('submit',answers)
            if (!valid()) return
            window.dispatchEvent(new CustomEvent('quizScore',{detail:(practice?'Practice':'Course #'+id)+' '+result.score+'%'}))
            body.replaceChildren()
            notice.textContent = practice ? 'Practice result' : 'Course #' + id + ' | Submission received'
            add(body,'h2',result.score + '% | ' + (result.passed ? 'Quiz passed' : 'Try again'),result.passed ? 'pass' : '')
            add(body,'p',result.correct + ' of ' + result.total + ' correct. ' +
              (result.passed && !practice ? 'Your teacher can now record your pass on-chain.' : 'You need 70% to pass.'))
            add(body,'button','Retake quiz').onclick = () => open(practice)
          })
        }
      }
      take()
    })
  }
  return reset
}
