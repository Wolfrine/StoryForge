import {randomUUID} from 'node:crypto'
import {collection,creative,plan} from './interpret.mjs'
import {studio} from './runtime.mjs'
import {settings,preflight,run} from './providers.mjs'

const library=await collection().catch(e=>{console.error('Reference catalogue unavailable',e.code||e.name);return []})
console.log('Verified museum references',library.length)
const root=studio(),db=root.firestore
const col=n=>root.collection(n)
const safe=(name,id)=>{
 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id))throw Error('Invalid reference')
 return col(name).doc(id)
}
const status=col('admin').doc('providers')
const profile=Object.fromEntries(Object.entries(settings).map(([k,v])=>[k,v.provider+' · '+v.model]))
const publish=online=>status.set({...profile,lastSeen:Date.now(),online},{merge:true})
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
  const key=image?'images':'notes', used=ledger.get(key)||0
  if(used+count>(image?10:25)){
    t.update(ref,{status:'failed',error:'Daily studio limit reached. Try tomorrow.'});return
  }
  const competition=j.competitionId?(await t.get(safe('competitions',j.competitionId))).data():null
  if(j.competitionId&&!competition){
    t.update(ref,{status:'failed',error:'The class brief is unavailable. Please select a class again.'});return
  }
  // Allocate with the existing quota transaction. A retry keeps its visual plan.
  const recent=ledger.get('recent')||[]
  const studies=j.studies||[]
  if(creative(j)&&!studies.length){
    for(let i=0;i<count;i++){
      const study=plan(j,competition,library,recent,ref.id+'-'+i)
      studies.push(study)
      recent.push({form:study.form,method:study.method,ids:study.ids})
    }
  }
  t.set(usage,{[key]:used+count,recent:recent.slice(-7)},{merge:true})
  t.update(ref,{studies,status:'running',lease,leaseUntil:Date.now()+360000,attempts:(j.attempts||0)+1,error:''})
  return {...j,count,studies,competition}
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
    .map(p=>[p.prompt,(p.englishReply||p.reply)?.slice(0,1500)])
  for(let index=0;index<job.count;index++){
   const id=ref.id+'-'+index
   const result=col('receipts').doc(id)
   const next=await db.runTransaction(async t=>{
    if(!await own(t))return 'stop'
    if((await t.get(result)).exists)return 'skip'
    t.update(ref,{leaseUntil:Date.now()+360000})
    return 'run'
   })
   if(next==='stop')return
   if(next==='skip')continue
   const study=job.studies[index]
   const refs=(study?.ids||[]).map(id=>library.find(r=>r.id===id)).filter(Boolean)
   const output=await run({job,source,inspiration,competition,preferences,history,index,study,refs})
   const saved=await db.runTransaction(async t=>{
    if(!await own(t))return false
    if(output.bytes){
     t.create(col('assets').doc(id),{bytes:output.bytes,created:Date.now()})
     t.create(col('works').doc(id),{asset:id,thumb:output.thumb,title:output.reply||'Design '+(index+1),
       created:Date.now(),jobId:ref.id,parentId:job.workId||'',competitionId:job.competitionId||'',favorite:false,portfolio:false,notes:''})
    }
    t.create(result,{...output.receipt,jobId:ref.id,inspiration})
    if(!output.bytes)t.set(status,{lastReasonModel:output.receipt.model},{merge:true})
    const patch={completed:index+1,reply:output.bytes?'':output.reply}
    if(study){
      patch['research.'+id]={idea:output.idea||'',sources:refs.map(({title,creator,url})=>({title,creator,url}))}
    }
    t.update(ref,patch)
    return true
   })
   if(!saved)return
   console.log(JSON.stringify({id,model:output.receipt.model,sha256:output.receipt.sha256,references:refs.length}))
  }
  await db.runTransaction(async t=>{if(await own(t))t.update(ref,{status:'done',finished:Date.now()})})
 }catch(e){
  console.error('Job failed',ref.id,e.code||e.name, e.message?.match(/^(Native turn failed|Expected exactly one native image|Provider disabled|Missing original|Original not found)$/)?.[0]||'')
  await db.runTransaction(async t=>{if(await own(t))t.update(ref,{status:'failed',error:e.message==='Response language'?'An English reply was unavailable. Please try again.':'The studio could not complete this request. Please try again.'})})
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
