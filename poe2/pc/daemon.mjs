import {join} from 'node:path'
import {writeFileSync,unlinkSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
import {ai,read,save,fail,wait} from './runtime.mjs'
import {dataDir} from './source.mjs'
import {Mirrors,keys,event,printable} from './cloud.mjs'
import {Ledger} from './ledger.mjs'
import {Sessions} from './session.mjs'

const lock=join(dataDir,'owner-process.json')
const flag=randomUUID()
function acquire(){
  try{writeFileSync(lock,JSON.stringify({pid:process.pid,flag}),{flag:'wx'})}
  catch(e){
    if(e.code!=='EEXIST')throw e
    const owner=read(lock)
    if(!Number.isSafeInteger(owner?.pid)||owner.pid<1)return false
    try{process.kill(owner.pid,0);return false}catch(e){if(e.code!=='ESRCH')return false}
    if(read(lock)?.flag!==owner.flag)return false
    unlinkSync(lock)
    writeFileSync(lock,JSON.stringify({pid:process.pid,flag}),{flag:'wx'})
  }
  process.on('exit',()=>{try{if(read(lock)?.flag===flag)unlinkSync(lock)}catch{}})
  return true
}
async function run(){
  let claimed=acquire()
  // PoB AI can replace its service while the old child is flushing its final outbox.
  for(const ms of [1200,2500,5000,7000,7500]){if(claimed)break;await wait(ms);claimed=acquire()}
  if(!claimed)return
  const verify=process.argv.includes('--verify-session-end')
  if(!verify&&!process.connected)throw fail('START_WITH_POB')
  const {CharacterSync}=await import(pathToFileURL(join(ai,'src/service/character-sync.mjs')))
  const old=new CharacterSync({autoStart:false})
  if(old.config().enabled)await old.configure({enabled:false})
  if(old.config().enabled)throw fail('LEGACY_ACTIVE')
  old.close()
  const mirrors=new Mirrors(), ledger=new Ledger(mirrors)
  const sessions=new Sessions(ledger,report=>{
    if(verify&&report.source==='simulated'){
      console.log('SIMULATED EXIT',report.state,report.count,report.finishedAt)
      void shutdown()
    }
  })
  let ending=false
  async function shutdown(){
    if(ending)return
    ending=true
    const watchdog=setTimeout(()=>process.exit(0),22000)
    sessions.close()
    try{
      await ledger.ready
      event('worker-closed')
      ledger.index.pc={state:'offline',at:Date.now(),watcher:'closed'}
      save(join(dataDir,'index.json'),ledger.index)
      await mirrors.publish(ledger.index)
      await mirrors.close()
    }finally{clearTimeout(watchdog);process.exit(0)}
  }
  process.once('disconnect',shutdown)
  process.once('SIGTERM',shutdown)
  process.once('SIGINT',shutdown)
  process.on('unhandledRejection',e=>event('worker-issue',{code:printable(e)}))
  event('worker-start',{legacyEnabled:false,mode:verify?'verification':'linked'})
  await Promise.all(keys.map(k=>mirrors.flush(k)))
  await ledger.recover()
  sessions.observe()
  if(verify){
    const ok=await Promise.race([sessions.idle,wait(12000).then(()=>false)])
    if(!ok||sessions.play.active||sessions.play.due){
      console.log('Real game or pending activity present, skipping simulated exit.')
      return await shutdown()
    }
    sessions.start(Date.now(),true)
    sessions.end(Date.now())
  }else{
    await ledger.serial(()=>ledger.commit())
    await Promise.all(keys.map(k=>mirrors.watch(k,req=>sessions.request(req))))
    ledger.queueAnalysis()
    event('worker-ready',{watcher:ledger.watcher})
  }
}
run().catch(e=>{event('worker-unavailable',{code:printable(e)});process.exit(1)})
