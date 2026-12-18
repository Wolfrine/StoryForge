import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {read,save,fail,wait} from './runtime.mjs'
import {discover,download,dataDir} from './source.mjs'
import {confirm,atlas,loadBuild,modelVersion,pack,proposedPlan,suggest} from './character.mjs'
import {differences,issue,planValue,idOk,revisionOk} from '../shared.mjs'
import {analyse,summary} from './analyse.mjs'
import {simulate} from './lab.mjs'
import {spend,event,printable} from './cloud.mjs'

export const statePath=join(dataDir,'index.json')
const activity=join(dataDir,'operation.json')
const catalogs=join(dataDir,'sent-catalogs.json')
const stamp=()=>Date.now()
const short=()=>randomUUID().replace(/-/g,'')
export const readIndex=()=>read(statePath,{schema:1,roster:[],refresh:{state:'idle'},plans:{},events:[],pc:{state:'unknown'}})
const rowFor=(s,updatedAt)=>({id:s.id,name:s.name,class:s.class,baseClass:s.baseClass,league:s.league,level:s.level,
  experience:s.experience,treeVersion:s.treeVersion,revision:s.revision,checkedAt:s.checkedAt,updatedAt})
const incoming=c=>({name:c.name,class:c.class,level:c.level,league:c.league})
const snapshotFor=row=>row?.revision?{...loadBuild(row.id,row.revision).snapshot,experience:row.experience,checkedAt:row.checkedAt}:null
export class Ledger {
  constructor(mirrors){
    this.mirrors=mirrors
    this.index=readIndex()
    this.ready=Promise.resolve()
    this.jobs=new Set()
  }
  serial(fn){
    const current=this.ready.then(fn)
    this.ready=current.catch(e=>event('request-failed',{error:printable(e)}))
    return current
  }
  async commit(docs=[],pwaOnly=[]){
    this.index.pc={state:'online',at:stamp(),watcher:this.watcher||'unknown',
      ...(this.watcherError?{watcherError:this.watcherError}:{}),...(this.playStartedAt?{playStartedAt:this.playStartedAt}:{})}
    const index=pack(this.index)
    // Write a journal before the current pointer, so an interrupted upload is replayable.
    save(activity,{index,docs,pwaOnly})
    save(statePath,index)
    const write=this.mirrors.publish(index,docs,pwaOnly)
    const status=await write
    save(activity,null)
    return status
  }
  async recover(){
    const journal=read(activity)
    if(journal){
      this.index=journal.index
      await this.commit(journal.docs,journal.pwaOnly)
    }
    if(['pending','running'].includes(this.index.refresh.state)&&!read(join(dataDir,'play.json'))?.due){
      this.index.refresh={...this.index.refresh,state:'error',finishedAt:stamp(),message:issue('INTERRUPTED')}
    }
    // Bring existing verified copies forward when the projection changes. Never re-import or
    // change a build to refresh a recommendation or to expose model metadata.
    const docs=[]
    const version=3
    for(const row of this.index.roster){
      if(!row.revision)continue
      try{
        const c=snapshotFor(row)
        const plan=this.index.plans[row.id]
        if(!plan||plan.suggested&&!plan.at&&this.index.presentation!==version)this.index.plans[row.id]=proposedPlan(c)
        if(this.index.presentation!==version){
          c.recommendations=suggest(c)
          const last=this.index.events.find(ev=>ev.results.some(r=>r.id===row.id&&r.revision===row.revision))
          const latest={...c,source:last?.source||'initial',session:last?.session||null,run:last?.id}
          docs.push(['characters/'+row.id,latest])
        }
      }catch{event('copy-unavailable',{characterId:row.id})}
    }
    this.index.presentation=version
    await this.commit(docs)
  }
  // Keep source confirmation and optional optimisation independent. A bad
  // price response or unsupported skill must never roll back the game read.
  async analyseRoster(){
    const docs=[]
    for(const row of this.index.roster){
      if(!row.revision||row.error||row.missing)continue
      try{
        const c=snapshotFor(row)
        const a=await analyse(c)
        if(row.analysisAt===a.at&&row.priceAt===a.market.at&&row.priceStale===a.market.stale&&
          row.analysisRevision===row.revision&&!row.analysisError)continue
        const last=this.index.events.find(ev=>ev.results.some(r=>r.id===row.id&&r.revision===row.revision))
        const doc=pack({...c,analysis:a,source:last?.source||'initial',session:last?.session||null,run:last?.id})
        const overrides=new Map(a.passiveOverrides.map(entry=>[entry.id,entry]))
        for(const node of doc.adjacent||[])if(overrides.has(node.id))Object.assign(node,overrides.get(node.id))
        if(Buffer.byteLength(JSON.stringify(doc))>820000)throw fail('TOO_LARGE')
        docs.push(['characters/'+row.id,doc])
        Object.assign(row,{analysisAt:a.at,analysisRevision:row.revision,priceAt:a.market.at,priceStale:a.market.stale,summary:summary(doc)})
        delete row.analysisError
        event('insights',{characterId:row.id,tests:a.tests,incomplete:a.incomplete,market:a.market.at})
      }catch(e){
        row.analysisError=printable(e)
        event('insights-unavailable',{characterId:row.id,code:row.analysisError})
      }
    }
    await this.commit(docs)
  }
  queueAnalysis(){
    if(this.analysisQueued)return
    this.analysisQueued=true
    this.serial(async()=>{
      this.analysisQueued=false
      await this.analyseRoster()
    }).catch(e=>event('insights-delivery-failed',{code:printable(e)}))
  }
  async markWaiting(source,session,notBefore){
    const r=this.index.refresh
    this.index.refresh={source,state:'pending',requestedAt:session.endedAt,notBefore,
      lastSuccessAt:r.lastSuccessAt,message:'Game closed. Waiting for the server to store the session.'}
    await this.commit()
  }
  async refresh(source,session=null,requestedAt=stamp()){
    const previous=structuredClone(this.index)
    try{return await this.performRefresh(source,session,requestedAt)}
    catch(e){
      const code=printable(e)
      const last=this.index.refresh
      this.index=previous
      this.index.refresh={id:last.id,source,state:'error',code,requestedAt,startedAt:last.startedAt,
        finishedAt:stamp(),lastSuccessAt:previous.refresh.lastSuccessAt,message:issue(code)}
      event('refresh-error',{code,source,run:last.id})
      try{await this.commit()}catch{event('refresh-error-unpublished',{code})}
      return this.index.refresh
    }
  }
  async performRefresh(source,session,requestedAt){
    if(!['initial','manual','chat','session','simulated'].includes(source))throw fail('INVALID_REQUEST')
    const old=this.index.refresh
    const run=short(),startedAt=stamp()
    const refresh={id:run,source,state:'running',requestedAt,startedAt,lastSuccessAt:old.lastSuccessAt,
      message:'Checking the linked PoE2 account and all leagues.'}
    this.index.refresh=refresh
    event('refresh-start',{run,source,requestedAt})
    await this.commit()
    const progress=async({waiting,resumeAt})=>{
      Object.assign(refresh,{notBefore:resumeAt,message:waiting==='RATE_LIMITED'?'Respecting GGG’s rate limit. The current request will resume.':'Waiting to retry the source request.'})
      await this.commit()
    }
    let refs
    try{
      spend('rosterReads',1,42)
      refs=await discover(progress)
    }catch(e){
      const code=printable(e)
      Object.assign(refresh,{finishedAt:stamp(),state:'error',code,message:issue(code)})
      if(e.retryAt)refresh.notBefore=e.retryAt
      else delete refresh.notBefore
      await this.commit()
      event('roster-failure',{run,code})
      return refresh
    }
    const before=new Map(this.index.roster.map(c=>[c.id,c]))
    const rows=[], docs=[], pwaOnly=[], results=[], sent=read(catalogs,[])
    const trees=new Set(), changes=[]
    let previousCall=0,found=0,changed=0,created=0,stop,reconciled
    refresh.total=refs.length
    refresh.message='Reading '+refs.length+' characters and verifying their saved PoB builds.'
    delete refresh.notBefore
    await this.commit()
    for(const ref of refs){
      const prev=before.get(ref.id)
      before.delete(ref.id)
      try{
        if(stop)throw stop
        if(previousCall)await wait(Math.max(0,previousCall+3500-stamp()))
        previousCall=stamp()
        spend('characterReads',1,640)
        let record=await download(ref,progress)
        const changedIdentity=()=>['class','league','level','name'].some(k=>ref[k]!==record.character[k])
        if(changedIdentity()){
          // A roster and detail fetched either side of a delayed save can disagree.
          await progress({waiting:'SOURCE_MISMATCH',resumeAt:stamp()+25000})
          await wait(25000)
          if(!reconciled){
            spend('rosterReads',1,42)
            const latest=await discover(progress)
            reconciled=new Map(latest.map(c=>[c.id,c]))
            for(const c of latest)if(!refs.some(r=>r.id===c.id))refs.push(c)
            for(const r of refs)if(reconciled.has(r.id))Object.assign(r,reconciled.get(r.id))
            refresh.total=refs.length
          }
          if(!reconciled.has(ref.id))throw fail('SOURCE_MISMATCH')
          if(changedIdentity()){
            spend('characterReads',1,640)
            previousCall=stamp()
            record=await download(ref,progress)
            if(changedIdentity())throw fail('SOURCE_MISMATCH')
          }
        }
        const prior=prev?.revision?loadBuild(prev.id,prev.revision):null
        const s=await confirm(record,prior)
        const isNew=!prev?.revision,different=prev?.revision!==s.revision
        const xpChanged=prev&&prev.experience!==s.experience
        const row=rowFor(s,different?s.checkedAt:prev.updatedAt)
        row.summary=summary(s)
        if(!different&&!xpChanged&&prev?.analysisRevision===row.revision){
          for(const key of ['analysisAt','analysisRevision','priceAt','priceStale','summary','analysisError'])if(prev[key]!=null)row[key]=prev[key]
        }
        const plan=this.index.plans[s.id]
        if(!plan||different&&plan.suggested)this.index.plans[s.id]=proposedPlan(s)
        s.recommendations=suggest(s)
        const result={id:ref.id,revision:s.revision,at:s.checkedAt,experience:s.experience,level:s.level,
          previous:prev?.revision||null,outcome:isNew?'first':different?'changed':xpChanged?'experience':'unchanged'}
        if(prev?.experience!=null&&s.experience!=null)result.experienceDelta=s.experience-prev.experience
        trees.add(s.treeVersion)
        if(different||xpChanged){
          const delta=differences(snapshotFor(prev),s)
          docs.push(['characters/'+s.id,{...s,source,session,run}])
          if(different)docs.push(['characters/'+s.id+'/versions/'+s.revision,{...s,source,session,run}])
          if(delta){
            const comparison={id:s.id,at:s.checkedAt,run,source,...delta}
            docs.push(['comparisons/'+s.id,comparison])
            changes.push(comparison)
          }
          if(isNew)created++
          else if(different)changed++
        }
        rows.push(row);results.push(result);found++
        event('source-confirmed',{run,characterId:ref.id,at:s.checkedAt,revision:s.revision,outcome:result.outcome,counts:s.verified})
      }catch(e){
        const code=printable(e)
        if(['RATE_LIMITED','NOT_SIGNED_IN','NO_ACCOUNT','WRONG_ACCOUNT','BUSY_LIMIT','POB_OFFLINE'].includes(code))stop=e
        const row=prev||{id:ref.id,...incoming(ref)}
        rows.push({...row,missing:false,error:issue(code),code,attemptedAt:stamp()})
        results.push({id:ref.id,at:stamp(),outcome:'error',code,previous:row.revision||null})
        event('character-retained',{run,characterId:ref.id,code})
      }
    }
    for(const prev of before.values()){
      rows.push({...prev,missing:true,code:'MISSING',error:issue('MISSING')})
      results.push({id:prev.id,at:stamp(),outcome:'missing',previous:prev.revision||null})
    }
    for(const tree of trees){
      const key=tree+'-'+modelVersion
      if(!sent.includes(key)){
        const cat=await atlas(tree)
        pwaOnly.push(['catalog/'+key,{tree,data:JSON.stringify(cat)}])
        sent.push(key)
      }
    }
    const finishedAt=stamp()
    // A first disappearance needs attention. Repeat absences stay explicitly
    // marked and retained, but do not freeze freshness of the current roster.
    const newlyMissing=[...before.values()].some(row=>!row.missing)
    const state=found===refs.length&&!newlyMissing?'complete':found?'partial':'error'
    const first=created?' · '+created+' first reads':''
    const missing=before.size?' · '+before.size+' absent from source':''
    Object.assign(refresh,{state,count:found,created,changed,missing:before.size,finishedAt,
      message:found+' of '+refs.length+' characters verified'+first+' · '+changed+' builds changed'+missing+'.'+
        (state==='complete'&&!before.size?'':' Last confirmed copies retained.')})
    if(stop?.retryAt)refresh.notBefore=stop.retryAt
    else delete refresh.notBefore
    if(state==='complete')refresh.lastSuccessAt=finishedAt
    const entry={id:run,source,startedAt,finishedAt,session,results,state}
    const history={...entry,changes}
    docs.push(['sessions/'+run,history])
    save(join(dataDir,'history',run+'.json'),history)
    this.index.roster=rows
    this.index.catalogVersion=modelVersion
    this.index.events=[entry,...this.index.events].slice(0,32)
    while(this.index.events.length>1&&Buffer.byteLength(JSON.stringify(this.index))>760000)this.index.events.pop()
    this.index.ownerVerifiedAt=startedAt
    const status=await this.commit(docs,pwaOnly)
    if(status.pwa)save(catalogs,sent)
    if(found)this.queueAnalysis()
    event('refresh-finished',{run,source,finishedAt,state,count:found,created,changed,delivery:status})
    return refresh
  }
  async respond(req,result,more=[]){
    const {id,at,channel,value}=req
    const body=pack({kind:value.kind,requestedAt:at,characterId:idOk(value.characterId)?value.characterId:undefined,
      finishedAt:stamp(),...result})
    if(!['refresh','plan','simulate'].includes(body.kind))body.kind='invalid'
    save(join(dataDir,'receipts',channel,id+'.json'),body)
    if(more.length)await this.mirrors.queue(more)
    await this.mirrors.queue([['commands/'+id,body]],[channel])
    return body
  }
  request(req){
    const {id,at,channel,value}=req
    const handle=channel+'_'+id
    if(this.jobs.has(handle))return
    this.jobs.add(handle)
    const reusable=read(join(dataDir,'receipts',channel,id+'.json'))
    const run=this.serial(async()=>{
      if(reusable){await this.mirrors.queue([['commands/'+id,reusable]],[channel]);return}
      const {kind,characterId,revision}=value
      const current=this.index.roster.find(r=>r.id===characterId)
      try{
        if(at>stamp()+60000||stamp()-at>7*86400000)throw fail('QUEUE_EXPIRED')
        spend('requests',1,120)
        if(kind==='refresh'){
          const recent=this.index.refresh
          const overlaps=recent.startedAt&&at<=recent.finishedAt+1200
          const reuse=Boolean(overlaps||recent.state==='complete'&&recent.finishedAt>=at-25000||(recent.state==='partial'||recent.state==='error')&&recent.notBefore>stamp())
          const report=reuse?recent:await this.refresh(channel==='chat'?'chat':'manual',null,at)
          return await this.respond(req,{state:report.state,refresh:report,coalesced:reuse})
        }
        if(!idOk(characterId)||!current?.revision)throw fail('INVALID_REQUEST')
        if(kind==='plan'){
          const plan=planValue(value.plan)
          if(!plan)throw fail('BAD_PLAN')
          const saved=this.index.plans[characterId]
          if(saved?.request===handle)return await this.respond(req,{state:'complete',plan:saved})
          if((saved?.at||0)!==value.base)throw fail('PLAN_CONFLICT')
          if(value.proposal&&saved&&!saved.suggested)throw fail('PLAN_CONFLICT')
          const next={...plan,at:stamp(),request:handle,...(value.proposal===true&&channel==='chat'?{suggested:true,revision:current.revision}:{})}
          this.index.plans[characterId]=next
          await this.commit()
          return await this.respond(req,{state:'complete',plan:next})
        }
        if(kind==='simulate'&&revisionOk(revision)){
          spend('experiments',1,72)
          const result=await simulate(current,revision,value.change)
          this.index.labAt={...this.index.labAt,[characterId]:result.at}
          await this.commit([['simulations/'+characterId,result]])
          return await this.respond(req,{state:'complete',result})
        }
        throw fail('INVALID_REQUEST')
      }catch(e){
        const code=printable(e)
        event('command-error',{channel,code})
        return await this.respond(req,{state:'error',code,message:issue(code)})
      }
    })
    run.finally(()=>this.jobs.delete(handle)).catch(()=>{})
    return run
  }
}
