import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {ai,sha,wait,fail,home,read,save} from './runtime.mjs'

const run=promisify(execFile)
export const dataDir=join(home,'state')
export const list=v=>Array.isArray(v)?v:(v && typeof v==='object'?Object.values(v):[])
export function canonical(v) {
  if(Array.isArray(v)) return v.map(canonical)
  if(v && typeof v==='object') return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]))
  return v
}
export const hash=v=>sha(JSON.stringify(canonical(v)))
async function command(action,args=[]) {
  let stdout
  try {
    ;({stdout}=await run(join(ai,'runtime/node/node.exe'),[join(ai,'bin/pob.mjs'),'exile',action,'--target','live',...args],
      {cwd:ai,windowsHide:true,timeout:action==='roster'?128000:73000,maxBuffer:10*1024*1024}))
  }catch(e){stdout=e.stdout}
  let json
  try{json=JSON.parse(stdout)}catch{throw fail('POB_OFFLINE')}
  if(!json?.ok){
    const {code,details}=json?.error||{}
    const error=fail(/^[A-Z_]{2,50}$/.test(code)?code:'POB_OFFLINE')
    if(code==='RATE_LIMITED') error.retryAt=Number(details?.retryAt)*1000
    throw error
  }
  return json.result
}
export const keyFor=id=>sha('poe2:'+id).slice(0,24)
export const sourceFile=id=>join(dataDir,'source',id+'.json')
export function versionOf(c){
  const {experience,...v}=c
  return hash(v)
}
// No background retries. A request owns at most two extra attempts, obeying PoB's limit clock.
const backoff=join(dataDir,"server-limit.json")
async function limited(fn,progress){
  const next=read(backoff)?.retryAt||0
  if(next>Date.now()){
    if(next-Date.now()>185000)throw Object.assign(fail("RATE_LIMITED"),{retryAt:next})
    await progress({waiting:"RATE_LIMITED",resumeAt:next})
    await wait(Math.max(1,next-Date.now()))
  }
  for(let attempt=0;;attempt++){
    try{return await fn()}
    catch(e){
      const delay=e.code==='RATE_LIMITED'?Math.max(3500,(e.retryAt||Date.now()+120000)-Date.now()+2500):
        ['TIMEOUT','SOURCE_UNAVAILABLE'].includes(e.code)?15000*(attempt+1):0
      if(e.code==='RATE_LIMITED'){
        e.retryAt=Date.now()+delay
        save(backoff,{retryAt:e.retryAt})
      }
      if(!delay||delay>185000||attempt>=2)throw e
      await progress({waiting:e.code,resumeAt:Date.now()+delay})
      await wait(delay)
    }
  }
}
export async function discover(progress=async()=>{}){
  const result=await limited(()=>command('roster'),progress)
  const chars=list(result?.characters)
  if(result?.ownerVerified!==true||!chars.length||new Set(chars.map(c=>c.id)).size!==chars.length)throw fail('ROSTER_MISSING')
  return chars.map(({id,...c})=>({...c,id:keyFor(id),sourceId:id}))
}
export async function download(ref,progress=async()=>{}){
  const {sourceId,id,name}=ref
  const c=await limited(()=>command('snapshot',['--name',name,'--id',sourceId]),progress)
  if(!c||c.name!==name||c.level<1||!c.league||!c.class||!c.passives?.hashes||!c.equipment||!c.skills||!c.jewels)throw fail('INCOMPLETE_CHARACTER')
  const record={id,at:Date.now(),revision:versionOf(c),character:c}
  save(sourceFile(id),record)
  return record
}
export function cached(ref) {
  const cached=read(sourceFile(ref.id))
  if(!cached||cached.character.name!==ref.name||cached.revision!==versionOf(cached.character)) throw fail('SOURCE_MISMATCH')
  return cached
}
