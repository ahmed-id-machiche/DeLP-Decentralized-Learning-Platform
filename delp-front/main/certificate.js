import qrcode from './qrcode.mjs'

export function certificateLink(page,event){
  const url=new URL(page)
  url.search=''
  url.hash=''
  url.searchParams.set('certificate',event.args.tokenId.toString())
  url.searchParams.set('tx',event.transactionHash)
  return url.href
}

export function qrImage(url){
  const qr=qrcode(0,'M')
  qr.addData(url)
  qr.make()
  return qr.createDataURL(4)
}

export async function checkCertificate(chain,page){
  const params=new URL(page).searchParams
  const id=params.get('certificate')
  const tx=params.get('tx')
  if(!/^(0|[1-9]\d{0,77})$/.test(id) || BigInt(id)>=2n**256n ||
     !/^0x[0-9a-f]{64}$/i.test(tx)) return {message:'Invalid certificate link.'}

  // Pin the issue and ownership checks to the same chain snapshot.
  const block=await chain.provider.getBlockNumber()
  const topic='0x'+BigInt(id).toString(16).padStart(64,'0')
  const issues=await chain.queryFilter(chain.filters.CertificateIssued(topic),0,block)
  const event=issues.find(ev=>ev.transactionHash.toLowerCase()===tx.toLowerCase())
  if(!event) return {message:'No matching certificate issuance on this network.'}
  const transfers=await chain.queryFilter(chain.filters.Transfer(null,null,topic),event.blockNumber,block)
  if(transfers.some(ev=>/^0x0{40}$/.test(ev.args.to)))
    return {message:'Certificate burned. Ownership is no longer valid.'}
  const owner=await chain.ownerOf(id,{blockTag:block})
  if(owner.toLowerCase()!==event.args.student.toLowerCase())
    return {message:'Current owner does not match the original recipient.'}
  return {event,message:'Hardhat Local · Checked at block '+block}
}
