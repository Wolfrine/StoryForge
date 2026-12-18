import {planValue,commandOk,idOk,revisionOk} from '../shared.mjs'

export function blank(){
  return {index:null,selected:null,builds:{},trees:{},pending:{},results:{},validatedAt:null}
}
export function selectedRow(cache) {
  const rows=cache.index?.roster||[]
  return rows.find(r=>r.id===cache.selected)||rows.find(r=>r.revision)||rows[0]
}
export const cacheKey=(id,rev)=>id+'/'+rev
export const eventRows=(cache,id)=>(cache.index?.events||[]).flatMap(e=>{
  const result=e.results.find(r=>r.id===id)
  return result?.revision?[{result,source:e.source,session:e.session,run:e.id}]:[]
})
export function compose(cache){
  const index=cache.index||{},row=selectedRow(cache),id=row?.id
  const current=cache.builds[cacheKey(id,row?.revision)]
  const entries=eventRows(cache,id)
  const history=entries.flatMap(({result,source,session,run})=>{
    const build=cache.builds[cacheKey(id,result.revision)]
    return build?[{...build,experience:result.experience,source,session,run,at:result.at,checkedAt:result.at}]:[]
  })
  const previous=Object.values(cache.builds).filter(s=>s.id===id).sort((a,b)=>b.checkedAt-a.checkedAt)[0]
  const character=current?{...current,...(history.find(x=>x.revision===current.revision)||{}),
    checkedAt:row.checkedAt,experience:row.experience,at:row.checkedAt}:(history[0]||previous||null)
  const tree=cache.trees[(character?.treeVersion||row?.treeVersion)+'-'+index.catalogVersion]
  const plans={...index.plans}
  let simulation=cache.results[id], refresh=index.refresh||{state:'idle'}
  for(const p of Object.values(cache.pending)){
    const pendingMessage=p.sent?'Queued. Waiting for confirmation from the PC.':'Sending to the private queue. Delivery is not confirmed.'
    if(p.kind==='refresh'&&!['running','pending'].includes(refresh.state))refresh={...refresh,state:'pending',source:'manual',requestedAt:p.at,message:pendingMessage}
    if(p.kind==='simulate'&&p.characterId===id)simulation={state:'pending',at:p.at,revision:p.revision,characterId:id,message:pendingMessage}
    if(p.kind==='plan')plans[p.characterId]={...p.plan,pending:true}
  }
  const nodes=tree?.nodes
  return {roster:index.roster||[],refresh,pc:index.pc||{state:'unknown'},plans,history,selected:id,character,
    tree:nodes?tree:null,labOptions:{gems:current?tree?.gems||[]:[]},recommendations:character?.recommendations||[],simulation}
}
export function needed(cache){
  const row=selectedRow(cache),index=cache.index
  if(!row||!revisionOk(row.revision))return []
  const {id,revision,treeVersion}=row
  const treeId=treeVersion+'-'+index.catalogVersion
  const tasks=[]
  const revisions=[...new Set([revision,...eventRows(cache,id).map(e=>e.result.revision)])].slice(0,16)
  for(const rev of revisions){
    const key=cacheKey(id,rev)
    const saved=cache.builds[key]?.analysis
    const update=rev===revision&&row.analysisRevision===revision&&row.analysisAt&&
      (saved?.at!==row.analysisAt||saved?.market?.at!==row.priceAt||saved?.market?.stale!==row.priceStale)
    if(!cache.builds[key]||update)tasks.push({section:'builds',key,stamp:update?row.analysisAt+'-'+row.priceAt:'',path:'characters/'+id+(rev===revision?'':'/versions/'+rev)})
  }
  if(index.labAt?.[id]&&(!cache.results[id]||index.labAt[id]>cache.results[id].at))
    tasks.push({section:'results',key:id,path:'simulations/'+id})
  if(!cache.trees[treeId])tasks.splice(1,0,{section:'trees',key:treeId,path:'catalog/'+treeId})
  return tasks
}
export function reconcile(cache,data,verifiedAt){
  if(data?.schema!==1||!Array.isArray(data.roster)||data.roster.some(r=>!idOk(r.id)||(r.revision&&!revisionOk(r.revision))))throw Error('Unsupported ledger')
  if(cache.index?.presentation!==data.presentation&&cache.index?.presentation!=null)cache.builds={}
  cache.index=data
  cache.validatedAt=verifiedAt
  cache.selected=selectedRow(cache)?.id
  const retained=new Set(data.roster.map(r=>cacheKey(r.id,r.revision)))
  for(const event of data.events)for(const r of event.results)if(r.revision)retained.add(cacheKey(r.id,r.revision))
  for(const r of data.roster)if(!cache.builds[cacheKey(r.id,r.revision)]){
    const previous=Object.values(cache.builds).filter(s=>s.id===r.id).sort((a,b)=>b.checkedAt-a.checkedAt)[0]
    if(previous)retained.add(cacheKey(r.id,previous.revision))
  }
  for(const key of Object.keys(cache.builds))if(!retained.has(key))delete cache.builds[key]
  for(const key of Object.keys(cache.trees))if(!key.endsWith('-'+data.catalogVersion))delete cache.trees[key]
}
export function receive(cache,task,raw){
  if(task.section==='results'){
    if(!raw||raw.characterId!==task.key)throw Error('Missing experiment')
    cache.results[task.key]=raw
  }else if(task.section==='trees'){
    const tree=JSON.parse(raw.data)
    if(!task.key.startsWith(tree.tree+'-')||!tree.nodes?.length)throw Error('Tree unavailable')
    cache.trees[task.key]=tree
  }else{
    if(!raw||cacheKey(raw.id,raw.revision)!==task.key)throw Error('Build is unavailable')
    if(!raw.weaponSet){
      const set=raw.assumptions[0]?.match(/weapon set (\d+)/i)
      if(set)raw.weaponSet=Number(set[1])
    }
    cache.builds[task.key]=raw
  }
}
// The command builder is shared with local delivery diagnostics. Owner and transport are supplied
// by the channel, never by character data. Only the consumer can confirm completion.
export function command(cache,kind,details){
  const row=selectedRow(cache)
  if((kind!=='refresh'&&!idOk(row?.id))||!['refresh','simulate','plan'].includes(kind))throw Error('Select a character.')
  if(Object.values(cache.pending).some(p=>p.kind===kind&&(kind==='refresh'||p.characterId===row.id)))throw Error('An earlier request is waiting for the PC.')
  const body={state:'pending',kind}
  if(kind!=='refresh'){
    if(!revisionOk(row.revision))throw Error('This character has no verified build.')
    body.characterId=row.id
    if(kind==='plan'){
      const plan=planValue(details)
      if(!plan)throw Error('Check the plan length and step text.')
      body.plan=plan;body.base=cache.index.plans[row.id]?.at||0
    }else{
      if(row.missing||!cache.builds[cacheKey(row.id,row.revision)])throw Error('Reload the latest verified build before simulating.')
      body.revision=row.revision;body.change=details
    }
  }
  return {id:crypto.randomUUID(),body}
}
export function receipt(cache,id,value){
  if(!commandOk(id)||!cache.pending[id]||value?.state==='pending')return
  const pending=cache.pending[id]
  if(!['complete','partial','error'].includes(value?.state))return
  delete cache.pending[id]
  if(pending.kind==='simulate')cache.results[pending.characterId]=value.result||
    {state:'error',at:Date.now(),revision:pending.revision,characterId:pending.characterId,message:value.message||'Calculation failed.'}
  if(pending.kind==='plan'&&value.plan&&value.plan.at>=(cache.index.plans[pending.characterId]?.at||0))cache.index.plans[pending.characterId]=value.plan
  return value.state
}
