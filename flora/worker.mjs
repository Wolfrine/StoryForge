import {randomUUID} from 'node:crypto'
import {collection} from './interpret.mjs'
import {creative,develop,assess} from './creative.mjs'
import {load,studio} from './runtime.mjs'
import {settings,preflight,run} from './providers.mjs'

const library=await collection().catch(e=>{console.error('Reference catalogue unavailable',e.code||e.name);return []})
console.log('Live visual discovery. Offline references',library.length)
const sharp=load('sharp')
function cap(key){
 const v=process.env['FLORA_DAILY_'+key]
 if(v===undefined||v==='')return null
 if(!/^\d{1,9}$/.test(v))throw Error('Invalid owner usage setting')
 return Number(v)
}
const limits={images:cap('IMAGES'),notes:cap('NOTES')}
const review=process.env.FLORA_VISUAL_REVIEW!=='off'
console.log('Owner limits',limits,'visual review',review)
const root=studio(),db=root.firestore
const col=n=>root.collection(n)
const safe=(name,id)=>{
 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id))throw Error('Invalid reference')
 return col(name).doc(id)
}
const status=col('admin').doc('providers')
const profile=Object.fromEntries(Object.entries(settings).map(([k,v])=>[k,v.provider+' · '+v.model]))
const publish=online=>status.set({...profile,limits,review,lastSeen:Date.now(),online},{merge:true})
const rows=async q=>(await q.get()).docs.map(s=>s.data())
const active=j=>j?.status==='running'&&j.leaseUntil>Date.now()
async function processJob(ref){
 const lease=randomUUID()
 const job=await db.runTransaction(async t=>{
  const j=(await t.get(ref)).data()
  if(!j||!(j.status==='queued'||(j.status==='running'&&!active(j))))return
  if((j.attempts||0)>=3){t.update(ref,{status:'failed',error:'Attempt limit reached. Please start a new request.'});return}
  const image=['generate','edit'].includes(j.kind)
  const count=image?Math.max(1,Math.min(5,Math.floor(j.count)||1)):1
  const usage=col('usage').doc(new Date().toISOString().slice(0,10))
  const ledger=await t.get(usage)
  const remaining=count-(j.completed||0)
  const discovery=creative({...j,count})&&remaining>0
  const charges={images:image?remaining:0,notes:(image?0:remaining)+(discovery?2:0)+(image&&discovery&&review?1:0)}
  const totals={}
  for(const key of Object.keys(charges)){
    totals[key]=(ledger.get(key)||0)+charges[key]
    if(charges[key]&&limits[key]!==null&&totals[key]>limits[key]){
      t.update(ref,{status:'failed',error:'The studio owner’s daily '+(key==='images'?'image':'text')+' allowance has been reached.'});return
    }
  }
  const competition=j.competitionId?(await t.get(safe('competitions',j.competitionId))).data():null
  if(j.competitionId&&!competition){
    t.update(ref,{status:'failed',error:'The class brief is unavailable. Please select a class again.'});return
  }
  const recent=ledger.get('recent')||[]
  t.set(usage,totals,{merge:true})
  t.update(ref,{status:'running',phase:discovery?'Finding visual inspiration':'',lease,leaseUntil:Date.now()+360000,attempts:(j.attempts||0)+1,error:''})
  return {...j,count,competition,usage,recent,discovery,remaining,image}
 })
 if(!job)return
 const own=async t=>{
  const j=(await t.get(ref)).data()
  return active(j)&&j.lease===lease
 }
 try{
  const work=job.workId?(await safe('works',job.workId).get()).data():null
  const asset=job.asset||work?.asset
  const source=asset?(await safe('assets',asset).get()).get('bytes'):null
  if(asset&&!source)throw Error('Original not found')
  // Resolve only the chosen photograph. Never include the portfolio library or captions.
  const inspiration=job.kind==='generate' && !!asset && (await col('works').where('asset','==',asset).where('portfolio','==',true).limit(1).get()).size>0
  const competition=job.competition
  const preferences=(await rows(col('preferences').orderBy('created','desc').limit(12))).map(p=>String(p.text).slice(0,500))
  const history=(await rows(col('jobs').where('threadId','==',job.threadId).limit(80)))
    .filter(p=>p.status==='done'&&p.created<job.created).sort((a,b)=>a.created-b.created).slice(-6)
    .map(p=>[p.prompt,(p.englishReply||p.reply)?.slice(0,1500),
      Object.values(p.research||{}).map(r=>r.review).filter(Boolean).join(' ').slice(0,1200)])
  const renew=async phase=>db.runTransaction(async t=>{
    if(!await own(t))throw Error('Stopped')
    t.update(ref,{phase,leaseUntil:Date.now()+360000})
  })
  const ctx={job,source,inspiration,competition,preferences,history}
  const reason=async(instruction,refs,photo=null)=>{
    await renew(refs.length?'Studying the images':'Exploring ideas')
    return run({instruction,job:{kind:'reason'},source:photo,refs})
  }
  const batch=job.discovery?await develop({...ctx,job:{...job,count:job.remaining}},library,job.recent,ref.id,reason):null
  const finished=[]
  for(let index=0;index<job.count;index++){
   const id=ref.id+'-'+index
   const result=col('receipts').doc(id)
   const next=await db.runTransaction(async t=>{
    if(!await own(t))return 'stop'
    if((await t.get(result)).exists)return 'skip'
    t.update(ref,{phase:job.image?'Creating design '+(index+1)+' of '+job.count:'Preparing advice',leaseUntil:Date.now()+360000})
    return 'run'
   })
   if(next==='stop')return
   if(next==='skip')continue
   const study=batch?.studies[index-(job.completed||0)]
   const refs=study?.refs||[]
   const output=await run({...ctx,index,study,refs})
   const sources=await Promise.all(refs.map(async({title,creator,url,site,bytes,offline})=>({
    title,creator,url,site,offline:!!offline,preview:'data:image/webp;base64,'+(await sharp(bytes).resize(104,104,{fit:'inside'}).webp({quality:54}).toBuffer()).toString('base64')
   })))
   const saved=await db.runTransaction(async t=>{
    if(!await own(t))return false
    if(study){
      const recent=(await t.get(job.usage)).get('recent')||[]
      recent.push({concept:study.concept,ids:refs.map(r=>r.id)})
      t.set(job.usage,{recent:recent.slice(-10)},{merge:true})
      output.receipt.discovery=batch.evidence
      output.receipt.translation=study.transfer
      output.receipt.structure=study.structure
    }
    if(output.bytes){
     t.create(col('assets').doc(id),{bytes:output.bytes,created:Date.now()})
     t.create(col('works').doc(id),{asset:id,thumb:output.thumb,title:output.reply||'Design '+(index+1),
       created:Date.now(),jobId:ref.id,parentId:job.workId||'',competitionId:job.competitionId||'',favorite:false,portfolio:false,notes:''})
    }
    t.create(result,{...output.receipt,jobId:ref.id,inspiration})
    if(!output.bytes)t.set(status,{lastReasonModel:output.receipt.model},{merge:true})
    const patch={completed:index+1,reply:output.bytes?'':output.reply}
    if(study){
      patch['research.'+id]={idea:output.idea||study.transfer,sources,term:study.term}
    }
    t.update(ref,patch)
    return true
   })
   if(!saved)return
   if(output.bytes&&study)finished.push({id,bytes:output.bytes})
   console.log(JSON.stringify({id,model:output.receipt.model,sha256:output.receipt.sha256,references:refs.length}))
  }
  const final={status:'done',phase:''}
  if(review&&finished.length){
   try{
    const verdict=await assess(ctx,finished.map(r=>r.bytes),reason)
    final.reviewReceipt=verdict.receipt
    finished.forEach(({id},i)=>{final['research.'+id+'.review']=verdict.reviews[i]})
   }catch(e){
    if(e.message==='Stopped')return
    final.reviewUnavailable=true
    console.error('Review unavailable',e.name)
   }
  }
  final.finished=Date.now()
  await db.runTransaction(async t=>{if(await own(t))t.update(ref,final)})
 }catch(e){
  const messages={
    'Response language':'An English reply was unavailable. Please try again.',
    'Provider limit':'The AI provider has reached its usage limit. Try again when access returns.',
    'Provider unavailable':'The AI provider is temporarily unavailable. Please try later.',
    'Incomplete study':'The visual research did not yield distinct plans. Please try again.',
    'Research unavailable':'Visual references are unavailable at the moment.'
  }
  console.error('Job failed',ref.id,e.code||e.name,Object.hasOwn(messages,e.message)?e.message:'', e.message?.match(/^(Native turn failed|Expected exactly one native image|Provider disabled|Missing original|Original not found)$/)?.[0]||'')
  await db.runTransaction(async t=>{if(await own(t))t.update(ref,{status:'failed',error:messages[e.message]||'The studio could not complete this request. Please try again.'})})
 }
}
preflight()
if(process.argv[2]==='once'){
 await processJob(safe('jobs',process.argv[3]))
 await db.terminate()
}else if(process.argv[2]==='listen'){
 // Keep one watch while the desktop session is open. The SDK handles transient reconnects.
 // A terminal listener error exits to the bounded, local supervisor.
 let busy=false,stopping=false,timer,queue=[],ready=false,closing=false
 const finish=async()=>{
  if(closing)return
  closing=true
  const deadline=setTimeout(()=>process.exit(1),15000)
  try{await publish(false);await db.terminate()}finally{clearTimeout(deadline)}
 }
 const stop=(error)=>{
  if(error){
   process.exitCode=1
   console.error('Watch interrupted',error.code||error.name)
  }
  stopping=true
  clearTimeout(timer)
  unsubscribe()
  if(!busy)return finish()
 }
 async function drain(){
  if(busy||stopping)return
  busy=true
  try{
   if(!ready){
    await publish(true)
    ready=true
    console.log('Listening',new Date().toISOString())
   }
   while(queue.length&&!stopping){
    const snap=queue.shift()
    await processJob(snap.ref)
    if(!stopping)await publish(true)
   }
  }finally{busy=false;if(stopping)await finish()}
 }
 const unsubscribe=col('jobs').where('status','in',['queued','running']).onSnapshot(snapshot=>{
  clearTimeout(timer)
  const pending=snapshot.docs.sort((a,b)=>a.get('created')-b.get('created'))
  const refresh=()=>{
   if(stopping)return
   queue=pending.filter(s=>!active(s.data()))
   const expiry=Math.min(...pending.filter(s=>active(s.data())).map(s=>s.get('leaseUntil')))
   if(isFinite(expiry))timer=setTimeout(refresh,Math.max(100,expiry-Date.now()+200))
   drain().catch(stop)
  }
  refresh()
 },stop)
 process.once('SIGINT',()=>stop())
 process.once('SIGTERM',()=>stop())
}else throw Error('Use listen or once <job-id>')
