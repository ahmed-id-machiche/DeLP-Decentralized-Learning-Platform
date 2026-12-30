// With the local servers running, use Node 24 and jsdom 26.
const {JSDOM}=require('jsdom')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:8080'
async function run() {
  const html=await fetch(base).then(r=>r.text())
  const dom=new JSDOM(html,{url:base+'/main/main.html',runScripts:'outside-only'})
  const w=dom.window
  for(const k of ['window','document','localStorage','CustomEvent','Option','FormData']) global[k]=w[k]
  const request=global.fetch
  global.fetch=(path,opts)=>request(new URL(path,base),opts)
  w.fetch=global.fetch
  w.scrollTo=()=>{}
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  w.HTMLDialogElement.prototype.close=function(){this.open=false}
  const $=id=>document.getElementById(id)
  const click=name=>document.querySelector('[data-tab="'+name+'"]').click()
  for(const script of document.scripts) {
    if(script.src) assert.equal((await fetch(script.src)).status,200)
    else w.eval(script.textContent)
  }
  global.openTab=w.openTab
  await import('../main/main.js')
  await import('../main/studio.js')
  document.dispatchEvent(new w.Event('DOMContentLoaded'))
  assert.equal($('grid').children.length,3)
  $('search').value='Quadratic'
  $('search').oninput()
  assert.equal($('grid').children.length,1)
  document.querySelector('.star').click()
  $('search').value=''
  $('scope').value='saved'
  $('scope').onchange()
  assert.equal($('grid').children.length,1)
  $('resume').click()
  for (const answer of [1,0,2,1,0,2,0,2,1]) {
    const options=document.querySelectorAll('.option')
    options[(answer+1)%3].click()
    assert.equal(document.querySelector('#reader .row button:last-child').disabled,true)
    options[answer].click()
    options[answer].click()
    assert.equal(document.querySelector('#reader .row button:last-child').disabled,false)
    document.querySelector('#reader .row button:last-child').click()
    if(!$('reader').open) $('resume').click()
  }
  assert.equal($('xp').textContent,'90 XP')
  assert.equal($('badges').textContent.split('★').length,4)
  $('reader').close()
  click('FundingsPage')
  assert.equal($('split').value,0.9)
  $('supportB').value=3
  $('supportB').oninput()
  assert.equal($('split').value,0.5)
  click('Explorer')
  await $('refresh').onclick()
  assert.match($('chainStatus').textContent,/Block \d+/)
  $('holder').value='0x0000000000000000000000000000000000000001'
  await $('lookup').onsubmit({preventDefault(){}})
  assert.match($('proof').textContent,/ETH .*DeLT/)
  click('Quiz')
  $('practice').click()
  async function waitFor(check){
    for(let i=0;i<100;i++){
      if(check())return
      await new Promise(resolve=>setTimeout(resolve,25))
    }
    throw Error($('quizNotice').textContent)
  }
  await waitFor(()=>$('quizBody').querySelector('form'))
  ;[1,0,2,1].forEach((a,i)=>document.querySelector('input[name=q'+i+'][value="'+a+'"]').click())
  $('quizBody').querySelector('form button').click()
  await waitFor(()=>$('history').textContent.includes('100%'))
  console.log('Passed lessons, rewards, filters, simulation, live RPC, wallet lookup and quiz history.')
  // Simulate a certificate lifecycle on a separate, disposable in-memory chain.
  process.chdir(require('node:path').resolve(__dirname,'../../DeLP'))
  process.env.HARDHAT_NETWORK='hardhat'
  const hre=require('../../DeLP/node_modules/hardhat')
  assert.equal(hre.network.name,'hardhat')
  const [,student]=await hre.ethers.getSigners()
  const token=await hre.ethers.deployContract('DeLT')
  const course=await hre.ethers.deployContract('CourseManagement',[token.target])
  const populate=require('./demo.cjs')
  assert.equal(await populate(hre.ethers.provider),student.address)
  await assert.rejects(populate(hre.ethers.provider),/empty local catalog/)
  const [id]=await course.getAddressToCertificates(student.address)
  // Use the same ethers v5 adapter as the browser, with test wallets on this chain.
  const {ethers}=await import('../ethers-5.6.esm.min.js')
  const {abi}=await import('../constants.js')
  const {setupFunding,studentRewards}=await import('../main/rewards.js')
  const provider=new ethers.providers.Web3Provider(hre.network.provider,31337)
  const sponsor=new ethers.Contract(course.target,abi,provider.getSigner(0))
  setupFunding(()=>sponsor,{value:await sponsor.signer.getAddress()})
  $('rewardCourse').value='0'
  $('rewardAmount').value='2'
  await $('fundRewards').onclick()
  assert.match($('rewardMessage').textContent,/Funded course #0/)
  const learner=sponsor.connect(provider.getSigner(student.address))
  const revoked=await studentRewards(learner,2,student.address)
  assert.equal(revoked.querySelector('button'),null)
  const panel=await studentRewards(learner,0,student.address)
  await panel.querySelector('button').onclick()
  assert.match(panel.textContent,/Reward claimed/)
  panel.querySelector('select').value='4'
  await panel.querySelector('button').onclick()
  assert.match(panel.textContent,/Your rating 4\/5/)
  assert.equal(panel.querySelector('button'),null)
  // ethers retains the highest block it saw before switching to this test chain.
  const liveHeight=BigInt((await request(base.replace('8080','8545'),{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_blockNumber',params:[]})
  }).then(r=>r.json())).result)
  const height=BigInt(await hre.ethers.provider.getBlockNumber())
  if(liveHeight>height) await hre.network.provider.send('hardhat_mine',['0x'+(liveHeight-height).toString(16)])
  global.fetch=async (url,opts)=>{
    assert.equal(new URL(url).port,'8545')
    const {id,method,params}=JSON.parse(Buffer.from(opts.body).toString())
    const result=await hre.network.provider.send(method,params)
    return Response.json({jsonrpc:'2.0',id,result})
  }
  w.fetch=global.fetch
  await $('refresh').onclick()
  assert.match($('publicCourses').textContent,/1 enrolled .*1 passed .*1 certificates issued/)
  assert.match($('publicCourses').textContent,/4.0 \/ 5 · 1 rating · Reward pool 1.0 DeLT/)
  $('holder').value=student.address
  await $('lookup').onsubmit({preventDefault(){}})
  assert.match($('proof').textContent,/Verified/)
  await course.connect(student).burn(id)
  await new Promise(resolve=>setTimeout(resolve,350))
  await $('lookup').onsubmit({preventDefault(){}})
  assert.match($('proof').textContent,/No current certificates/)
  console.log('Passed enrollment metrics, issued and burned certificate checks.')
  w.close()
}
run().catch(e=>{console.error(e);process.exitCode=1})
