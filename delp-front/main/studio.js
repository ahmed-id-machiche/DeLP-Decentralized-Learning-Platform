import { ethers } from '../ethers-5.6.esm.min.js'
const rewards = import('./rewards.js').catch(() => null)
import { certificateLink, qrImage, checkCertificate, certificateStatus } from './certificate.js'
import { abi, contractAddress } from '../constants.js'
import { delt_abi, delt_contractAddress } from '../delt_constants.js'

const tracks = [
  ['Wallet essentials', 'Beginner', 'Sign messages, pay gas and choose the right network.', [
    ['Your public address', 'A classmate wants to send you test ETH. Your public address identifies the destination. Your recovery phrase gives control of the wallet and must stay private.', 'What should you share?', ['Recovery phrase','Public address','Private key'],1],
    ['Gas and tokens', 'On this network, ETH pays for transaction execution. DeLT pays the registration fee. An approval lets the course contract spend the specified amount of DeLT.', 'You have DeLT but no ETH. What is missing?', ['Gas funds','A certificate','A second approval'],0],
    ['Network selection','A wallet can show the same address on multiple networks. Each chain keeps separate balances and contract state. This classroom uses Hardhat chain 31337.', 'Where will local test funds appear?', ['Ethereum mainnet','Every network','Hardhat Local'],2]
  ]],
  ['Smart contracts', 'Intermediate', 'Follow a course from registration to certification.', [
    ['Read or write?', 'Looking up the number of courses reads existing state. Registering creates a new record and requires a signed transaction. Wait for its receipt before reporting success.', 'Which action changes state?', ['Viewing a fee','Enrolling','Checking an owner'],1],
    ['Access control','The CourseManagement contract checks the caller when recording a pass. Only the course creator can mark an enrolled learner as passed. Hiding a button alone cannot enforce that rule.', 'What enforces permission?', ['The contract','The browser tab','The CSS'],0],
    ['Proof of completion','A passed learner can claim a non-transferable certificate. An issuance event records its history. A burn can remove the token later, so a verifier should also read its current owner.', 'Which check detects a burned token?', ['Finding the original event','Reading the title','Checking current ownership'],2]
  ]],
  ['Quadratic funding', 'Intermediate', 'Explore how community support shapes matching funds.', [
    ['The matching pool','A shared pool supplements direct payments to projects. Suppose a pool holds 120 DeLT. The sum of matching allocations cannot exceed the pool.', 'How much is available for matching?', ['120 DeLT','Unlimited','240 DeLT'],0],
    ['Quadratic weights','DeLP multiplies the contribution count by the integer square root of the base amount, then squares the result. With equal base amounts, three contributions give weight 9 while one gives weight 1.', 'What weight comes from four contributions at base 1?', ['4','8','16'],2],
    ['Proportional allocation','Divide each weight by the sum of all weights. Projects with weights 9 and 1 receive 90% and 10% of the pool before integer rounding.', 'How much does the smaller project get from 120 DeLT?', ['10 DeLT','12 DeLT','60 DeLT'],1]
  ]]
]
const $ = id => document.getElementById(id)
function add(parent,tag,text,cls) {
  const el = document.createElement(tag)
  if (text != null) el.textContent = text
  if (cls) el.className = cls
  parent.append(el)
  return el
}
function action(parent,label,click,cls) {
  const b = add(parent,'button',label,cls)
  b.onclick = click
  return b
}
const paths = [
  '<path d="M32 40L96 15L163 42L99 70Z" fill="#ffe1ae"/><path d="M32 40V92L99 121V70Z" fill="#fff6dc"/><path d="M99 70L163 42V93L99 121Z" fill="#f87a46"/><path d="M52 32L117 60V82L135 74V53L70 25Z" fill="#253251"/><path d="M46 77L78 91M46 85L65 94"/>',
  [44,22,0].map((y,i)=>'<path transform="translate(0 '+y+')" d="M30 39L100 10L170 39V48L100 78L30 48Z M30 39L100 69L170 39M100 69V78" fill="'+['#536ed6','#96adff','#f6f6ff'][i]+'"/>').join('')+'<path d="M85 32L69 39L85 47M115 32L131 39L115 47M108 26L92 53"/>',
  [0,1,2].map(i=>'<g transform="translate('+(26+i*46)+' '+(79-i*24)+')"><path d="M0 10L21 0L42 10V'+(27+i*24)+'L21 '+(37+i*24)+'L0 '+(27+i*24)+'Z" fill="#fbffe2"/><path d="M21 20L42 10V'+(27+i*24)+'L21 '+(37+i*24)+'Z" fill="#3da98d"/><path d="M0 10L21 20"/></g>').join('')+'<path d="M30 61L94 17H73M94 17L88 37"/>'
]
function art(i) {
  return '<svg viewBox="0 0 200 136" aria-hidden="true" stroke="#192645" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.5" fill="none"><ellipse cx="100" cy="94" rx="87" ry="34" stroke-dasharray="3 6" stroke-width="1"/>'+paths[i]+'<path d="M20 20V32M14 26H26M178 70V84M171 77H185"/></svg>'
}

const key = 'delp.study.v1'
const state = JSON.parse(localStorage.getItem(key) || 'null') || {done:[],saved:[],notes:{},scores:[],last:0}
const save = () => localStorage.setItem(key,JSON.stringify(state))
const completed = i => tracks[i][3].filter((_,j)=>state.done.includes(i*3+j)).length
function render() {
  $('count').textContent = state.done.length+' / 9'
  $('meter').value = state.done.length
  $('xp').textContent = state.done.length*10+' XP'
  $('resume').textContent = state.done.length===9 ? 'Review lessons →' : state.done.length ? 'Continue learning →' : 'Start learning →'
  $('grid').replaceChildren()
  tracks.forEach(([name,level,desc,lessons],i)=>{
    if ($('scope').value==='saved' && !state.saved.includes(i)) return
    if ($('scope').value==='open' && completed(i)===3) return
    if (!tracks[i].flat(3).join(' ').toLowerCase().includes($('search').value.trim().toLowerCase())) return
    const card = add($('grid'),'article')
    const cover = add(card,'div',null,'cover tone'+i)
    cover.innerHTML = art(i)
    const saved = state.saved.includes(i)
    const star = action(cover,saved?'★':'☆',()=>{
      state.saved = saved ? state.saved.filter(n=>n!==i) : [...state.saved,i]
      save()
      render()
    },'star')
    star.setAttribute('aria-label',(saved?'Unsave ':'Save ')+name)
    star.setAttribute('aria-pressed',saved)
    const info = add(card,'div',null,'info')
    add(info,'small',level+'   ·   3 lessons')
    add(info,'h3',name)
    add(info,'p',desc)
    const n = completed(i)
    action(info,(n===3?'Review':n?'Continue':'Start track')+'  →',()=>lesson(i*3+Math.max(0,lessons.findIndex((_,j)=>!state.done.includes(3*i+j)))),'link')
    add(info,'span',n===3?'✓ Complete':n+' / 3','fraction')
  })
  if (!$('grid').children.length) add($('grid'),'p','No matching tracks. Try another search or filter.')
  $('history').textContent = state.scores.length ? 'Last quiz results • '+state.scores.slice(-5).reverse().join('  /  ') : 'Take a quiz to start your score history.'
  $('badges').textContent = tracks.filter((_,i)=>completed(i)===3).map(t=>'★ '+t[0]).join('    ') || 'Finish a track to earn your first badge.'
}
function lesson(id) {
  state.last=id
  save()
  const i=Math.floor(id/3), j=id%3
  const [title,body,prompt,options,correct]=tracks[i][3][j]
  const box=$('reader')
  box.replaceChildren()
  action(box,'Close',()=>box.close(),'secondary right')
  add(box,'small',tracks[i][0]+' · '+(j+1)+' / 3')
  add(box,'h2',title)
  add(box,'p',body)
  add(box,'h3',prompt)
  const answer=add(box,'div')
  const feedback=add(box,'p',null,'feedback')
  feedback.role='status'
  const label=add(box,'label','My notes · saved in this browser')
  const notes=add(label,'textarea')
  notes.value=state.notes[id] || ''
  notes.oninput=()=>{state.notes[id]=notes.value;save()}
  const footer=add(box,'div',null,'row')
  if(j) action(footer,'← Previous',()=>lesson(id-1),'secondary')
  const next=action(footer,j===2?'Finish track ✓':'Next lesson →',()=>{
    if(j===2) box.close()
    else lesson(id+1)
  })
  next.disabled=!state.done.includes(id)
  if(!next.disabled) feedback.textContent='✓ Lesson complete'
  options.forEach((option,k)=>action(answer,option,ev=>{
    if(k!==correct) {
      feedback.textContent='Try again. Read the example above for a clue.'
      ev.currentTarget.disabled=true
      return
    }
    feedback.textContent=next.disabled?'Correct! +10 XP':'Correct! Already completed.'
    if(next.disabled) state.done.push(id)
    next.disabled=false
    state.last=Array.from({length:9},(_,n)=>n).find(n=>!state.done.includes(n)) ?? 0
    save()
    render()
  },'option'))
  if(!box.open) box.showModal()
  box.scrollTop=0
}
$('search').oninput=$('scope').onchange=render
$('resume').onclick=()=>lesson(state.last)
$('download').onclick=()=>{
  const lines=tracks.flatMap(([name,,,lessons],i)=>[name,...lessons.map(([title],j)=>{
    const id=i*3+j
    return (state.done.includes(id)?'[x] ':'[ ] ')+title+'\n'+(state.notes[id]||'')
  })])
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([lines.join('\n\n')+'\n\n'+$('history').textContent],{type:'text/plain'}))
  link.download='DeLP-study-notes.txt'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
window.addEventListener('quizScore',e=>{
  state.scores=[...state.scores.slice(-4),e.detail]
  save()
  render()
})
render()

const rpc = new ethers.providers.JsonRpcProvider({url:'http://127.0.0.1:8545',skipFetchSetup:true},31337)
const chain = new ethers.Contract(contractAddress,abi,rpc)
const token = new ethers.Contract(delt_contractAddress,delt_abi,rpc)
const format = value => ethers.utils.formatEther(value).replace(/\.0$/,'')
const shorten = a => a.slice(0,6)+'…'+a.slice(-4)
let catalog=[]
function listCourses() {
  const list=$('publicCourses')
  list.replaceChildren()
  const term=$('courseFilter').value.trim().toLowerCase()
  for (const c of catalog) {
    if(![c.id,c.title,c.description,c.creator,c.fee,c.metadata].join(' ').toLowerCase().includes(term)) continue
    const row=add(list,'article',null,'entry')
    add(row,'small','#'+c.id+' · '+(c.active?'Open':'Closed')+' · '+c.fee+' DeLT')
    add(row,'h3',c.title)
    add(row,'p',c.description)
    add(row,'p','Creator '+c.creator)
    add(row,'p',c.students+' enrolled · '+c.passed+' passed · '+c.issued+' certificates issued')
    if(c.summary) add(row,'p',c.summary)
    action(row,'Course quiz →',()=>{
      $('quizId').value=c.id
      openTab(null,'Quiz')
      $('quizOpen').click()
    },'secondary')
    if(c.active) action(row,'View in Student →',()=>{
      openTab(null,'Student')
      if($('walletAddress').value) $('showCoursesButton').click()
      else $('eventLog').textContent='Connect your wallet to enroll.'
    })
  }
  if(!list.children.length) add(list,'p',catalog.length?'No matching courses.':'No courses yet. Publish the first one in Creator.')
}
$('courseFilter').oninput=listCourses
async function refresh(){
  $('refresh').disabled=true
  $('chainStatus').textContent='Reading Hardhat…'
  try {
    const block=await rpc.getBlockNumber()
    const [created,enrolled,passed,issued,pool]=await Promise.all([
      ...['CourseAdded','CourseEnrolled','CoursePassed','CertificateIssued'].map(name=>chain.queryFilter(chain.filters[name](),0,block)),
      chain.matchingPool({blockTag:block})
    ])
    const features=await rewards
    catalog=await Promise.all(created.map(async event=>{
      const id=event.args.courseId.toString()
      const [c,summary]=await Promise.all([chain.courses(id,{blockTag:block}),features?.courseSummary(chain,id,{blockTag:block})])
      const details=JSON.parse(localStorage.getItem('delp.course.'+event.transactionHash)||'{}')
      const total=events=>events.filter(e=>e.args.courseId.eq(id)).length
      return {id,title:details.title||'Course '+id,description:details.description||c.certificateMetadata,
        creator:c.creator,metadata:c.certificateMetadata,fee:format(c.registrationBaseFee),active:c.active,
        summary,students:total(enrolled),passed:total(passed),issued:total(issued)}
    }))
    $('stats').replaceChildren()
    for(const [name,n] of [['Courses',created.length],['Enrollments',enrolled.length],['Passed',passed.length],['Issued',issued.length],['Pool · DeLT',format(pool)]]) {
      const stat=add($('stats'),'div')
      add(stat,'small',name)
      add(stat,'h2',n)
    }
    listCourses()
    $('chainStatus').textContent='Hardhat · 31337 · Block '+block
  } catch (error) {
    console.error(error)
    $('chainStatus').textContent='Unavailable. Check Hardhat at 127.0.0.1:8545 and refresh.'
    catalog=[]
    $('stats').replaceChildren()
    $('publicCourses').replaceChildren()
  } finally { $('refresh').disabled=false }
}
$('refresh').onclick=refresh
window.addEventListener('tabchange',e=>{if(e.detail==='Explorer') refresh()})
async function verifyLink(){
  const result=$('certificateResult')
  $('certificateCheck').hidden=false
  $('recheck').disabled=true
  result.textContent='Checking Hardhat Local…'
  try {
    const check=await checkCertificate(chain,window.location.href)
    result.textContent=check.message
    if(check.event) showCertificate(result,check.event,check.status)
  } catch {
    result.textContent='Verification unavailable. Check the local blockchain and retry.'
  } finally { $('recheck').disabled=false }
}
$('recheck').onclick=verifyLink
if(new URL(window.location.href).searchParams.has('certificate')) verifyLink()

function showCertificate(parent,ev,status){
  const row=add(parent,'article',null,'entry')
  const valid=status.state==='Valid'
  add(row,'h3',(valid?'✓ Valid · Verified ownership':'✕ '+status.state)+' · Course #'+ev.args.courseId)
  add(row,'p',status.text,valid?'pass':'revoked')
  add(row,'p',(status.burned?'Issued to ':'Owner ')+ev.args.student)
  add(row,'p','Token '+ev.args.tokenId)
  add(row,'p','Issued in block '+ev.blockNumber+' · Transaction '+ev.transactionHash)
  const url=certificateLink(window.location.href,ev)
  const details=add(row,'details')
  add(details,'summary','Show verification QR code')
  details.ontoggle=()=>{
    if(!details.open || details.querySelector('img')) return
    const img=add(details,'img')
    img.alt='Verification QR code for token '+ev.args.tokenId
    img.style.maxWidth='100%'
    img.src=qrImage(url)
  }
  if(['localhost','127.0.0.1','[::1]'].includes(window.location.hostname))
    add(details,'p','Local demo only. This link works on the computer running DeLP.')
  add(row,'a','Open verification link').href=url
}
$('lookup').onsubmit=async event=>{
  event.preventDefault()
  const out=$('proof')
  const address=$('holder').value.trim()
  if(!ethers.utils.isAddress(address)) {
    out.textContent='Enter a valid Ethereum address.'
    return
  }
  $('lookupButton').disabled=true
  out.textContent='Checking current ownership…'
  try {
    const block=await rpc.getBlockNumber()
    const logs=await chain.queryFilter(chain.filters.CertificateIssued(null,address),0,block)
    const balances=await Promise.all([rpc.getBalance(address,block),token.balanceOf(address,{blockTag:block})])
    const records=await Promise.all(logs.map(async ev=>{
      const id=ev.args.tokenId
      const status=await certificateStatus(chain,id,block)
      if(status.state==='Burned') return null
      if(status.burned) return {ev,status}
      const owner=await chain.ownerOf(id,{blockTag:block})
      if(owner.toLowerCase()!==address.toLowerCase()) return null
      return {ev,status}
    }))
    out.textContent=format(balances[0])+' ETH · '+format(balances[1])+' DeLT · Block '+block
    if(!records.some(r=>r?.status.state==='Valid')) add(out,'p','No current certificates for '+shorten(address)+'.')
    for(const {ev,status} of records.filter(Boolean)) showCertificate(out,ev,status)
  } catch {out.textContent='Could not verify this wallet. Check the local blockchain and retry.'}
  finally {$('lookupButton').disabled=false}
}
function simulate(){
  const a=Number($('supportA').value), b=Number($('supportB').value)
  const share=a*a/(a*a+b*b)
  $('split').value=share
  $('allocation').textContent='A · '+a+' contributions → '+(share*100).toFixed(1)+' DeLT     /     B · '+b+' contributions → '+((1-share)*100).toFixed(1)+' DeLT'
}
$('supportA').oninput=$('supportB').oninput=simulate
simulate()
