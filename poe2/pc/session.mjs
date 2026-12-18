import {watch,existsSync,statSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {project,read,save,fail} from './runtime.mjs'
import {dataDir} from './source.mjs'
import {event} from './cloud.mjs'
import {issue} from '../shared.mjs'
const playFile=join(dataDir,'play.json')
const defaultGame='H:/SteamLibrary/steamapps/common/Path of Exile 2'
export const SAVE_GRACE=90000
// Observe PoE2 client timestamps and Steam's PoE2 LastPlayed. No log reads, key hooks, game
// commands, process tracing subscription, in-game automation or system scheduler. A direct process
// wait coalesces the Steam wrapper and the actual client.
export class Sessions {
  constructor(ledger,onReady=()=>{}){
    this.ledger=ledger;this.onReady=onReady
    this.game=process.env.EXILE_GAME||defaultGame
    this.play=read(playFile,{})
    this.deferred=new Map()
    this.idle=new Promise(resolve=>this.onProbe=resolve)
  }
  unavailable(reason){
    if(this.closed)return
    this.ledger.watcher='unavailable'
    this.ledger.watcherError=reason
    this.onProbe(false)
    event(reason,{pending:!!this.play.due})
    // Keep the durable exit for the next signal or restart. Do not strand manual requests.
    this.ledger.serial(async()=>{
      const r=this.ledger.index.refresh
      if(this.play.due&&r.state==='pending'){
        this.ledger.index.refresh={...r,state:'error',code:'INTERRUPTED',
          finishedAt:Date.now(),message:issue('INTERRUPTED')}
      }
      await this.ledger.commit()
    }).catch(()=>event('watcher-error-unpublished'))
    this.release()
  }
  observe(){
    const folder=join(this.game,'logs')
    this.steam=join(this.game,'../..')
    this.manifest='appmanifest_2694490.acf'
    this.watchers=new Set()
    if(!existsSync(join(this.game,'PathOfExileSteam.exe'))||!existsSync(folder)){
      return this.unavailable('game-install-unavailable')
    }
    const listen=(dir,accept)=>{
      try{
        const w=watch(dir,(_,file)=>{
          if(this.closed||file&&!accept(file))return
          this.signal()
        })
        this.watchers.add(w)
        w.on('error',()=>{
          w.close();this.watchers.delete(w)
          this.unavailable('session-watcher-error')
        })
      }catch{this.unavailable('session-watcher-error')}
    }
    listen(folder,file=>/^(?:Latest)?Client(?:\.txt|.*\.log)$/i.test(file))
    // Steam replaces the manifest. Watch the directory so the subscription survives renames.
    listen(this.steam,file=>file.toLowerCase()===this.manifest)
    this.probe()
  }
  signal(){
    if(this.child){this.dirty=true;return}
    if(!this.probeTimer)this.probeTimer=setTimeout(()=>this.probe(),500)
  }
  evidence(){
    const folder=join(this.game,'logs')
    const log=Math.max(...['Client.txt','LatestClient.txt'].map(name=>
      Math.floor(statSync(join(folder,name),{throwIfNoEntry:false})?.mtimeMs||0)))
    const text=readFileSync(join(this.steam,this.manifest),'utf8')
    const steam=Number(/"LastPlayed"\s+"(\d+)"/i.exec(text)?.[1])*1000
    if(!Number.isSafeInteger(steam)||Math.max(log,steam)>Date.now()+1000)throw fail('INVALID_STEAM_TIME')
    // Steam stores whole seconds. Prefer its timestamp when the client closed in that second.
    return steam&&steam+999>=log?{endedAt:steam,signal:'steam-last-played'}:{endedAt:log,signal:'client-mtime'}
  }
  failed(reason){
    this.unavailable(reason)
    if(!this.closed&&!this.retried){
      this.retried=true
      this.retry=setTimeout(()=>this.probe(),5000)
    }
  }
  probe(){
    clearTimeout(this.probeTimer);this.probeTimer=null
    if(this.closed)return
    if(this.child){this.dirty=true;return}
    this.dirty=false
    let child
    try{
      child=this.child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',join(project,'pc','wait-game.ps1'),'-GameDirectory',this.game],
        {stdio:['ignore','pipe','ignore'],windowsHide:true,cwd:this.game})
    }catch{return this.failed('game-probe-failed')}
    const output=createInterface({input:child.stdout})
    const timeout=setTimeout(()=>child.kill(),20000)
    let seen=false,ended=0,idle=false,failed=false
    output.on('line',line=>{
      if(this.closed)return
      if(line==='IDLE'){idle=true;return}
      const part=/^(START|STOP) (\d{13})$/.exec(line)
      if(!part)return
      if(part[1]==='START'){
        clearTimeout(timeout);this.onProbe(false);seen=true
        this.arm()
        this.start(Number(part[2]))
      }else if(seen)ended=Number(part[2])
    })
    child.once('error',()=>{failed=true})
    child.once('close',code=>{
      clearTimeout(timeout)
      this.child=null
      if(this.closed)return
      if(failed||code!==0||!idle||seen&&!ended)return this.failed('game-probe-failed')
      try{
        this.onIdle(ended)
      }catch{return this.failed('session-evidence-failed')}
      if(this.dirty)this.signal()
    })
  }
  arm(){
    if(this.watchers.size===2&&this.ledger.watcher!=='armed'){
      this.ledger.watcher='armed'
      delete this.ledger.watcherError
      event('watcher-armed',{signals:['steam-manifest','client-metadata']})
      this.ledger.serial(()=>this.ledger.commit()).catch(()=>event('watcher-status-unpublished'))
    }
  }
  onIdle(ended){
    const marker=this.evidence()
    const last=this.ledger.index.events[0]
    const initial=!this.initialized
    this.initialized=true
    this.retried=false;clearTimeout(this.retry)
    this.arm()
    if(initial)event('watcher-idle')
    if(this.play.due&&last?.session?.endedAt===this.play.due.endedAt){
      this.play={};save(playFile,this.play);this.release()
    }
    if(this.play.active&&!this.play.active.simulated)this.end(ended||Date.now(),!ended)
    const due=this.play.due
    const since=last?.startedAt||this.ledger.index.refresh.lastSuccessAt||0
    // An empty process list is normal on a late close notification. Check for a
    // missed exit on every such signal, including the final pre-read probe.
    if(!due?.simulated&&since&&marker.endedAt>Math.max(since,due?.endedAt||0,due?.steamAt||0)){
      // Steam may finish bookkeeping a few seconds after a directly observed stop.
      // Preserve that observation and extend the deadline without creating a second run.
      const sameStop=due&&!due.recovered&&marker.signal==='steam-last-played'&&marker.endedAt-due.endedAt<10000
      const recovered=sameStop?{...due,detectedAt:Date.now(),steamAt:marker.endedAt}:
        {...marker,recovered:true,estimated:true,simulated:false,detectedAt:Date.now()}
      this.play={due:recovered};save(playFile,this.play)
      event(sameStop?'steam-exit-confirmed':'play-recovered',recovered)
      this.schedule()
    }else if(due&&!this.timer&&!this.processing){
      if(Date.now()<this.deadline(due))this.schedule()
      else if(!this.dirty)this.processExit(due)
    }
    this.onProbe(true)
  }
  request(req){
    if(this.play.due&&this.ledger.watcher!=='unavailable'&&req.value.kind==='refresh'){
      this.deferred.set(req.channel+'_'+req.id,req)
      return
    }
    return this.ledger.request(req)
  }
  release(report){
    for(const req of this.deferred.values()){
      if(report)this.ledger.respond(req,{state:report.state,refresh:report,coalesced:true}).catch(()=>event('command-pending'))
      else this.ledger.request(req)
    }
    this.deferred.clear()
  }
  start(startedAt,simulated=false){
    if(simulated&&(this.play.active||this.play.due||this.child))throw fail('BUSY')
    if(!simulated&&this.play.active?.simulated)this.play={}
    clearTimeout(this.timer);this.timer=null
    const previous=this.play.due||this.play.active
    this.play={active:{startedAt:previous&&!previous.simulated&&!simulated?Math.min(previous.startedAt??startedAt,startedAt):startedAt,simulated}}
    save(playFile,this.play)
    if(!simulated)this.ledger.playStartedAt=this.play.active.startedAt
    event('play-start',{startedAt,simulated})
    if(!simulated)this.release()
    if(!simulated)this.ledger.serial(async()=>{
      if(this.ledger.index.refresh.state==='pending'){
        this.ledger.index.refresh.message='Play resumed. Waiting for the next exit.'
        delete this.ledger.index.refresh.notBefore
      }
      await this.ledger.commit()
    }).catch(()=>{})
  }
  end(endedAt,recovered=false){
    if(!this.play.active)return
    const due={...this.play.active,endedAt,recovered}
    this.play={due}
    save(playFile,this.play)
    delete this.ledger.playStartedAt
    event('play-stop',due)
    this.schedule()
  }
  deadline(due){
    return Math.max(due.endedAt,due.detectedAt||0)+SAVE_GRACE
  }
  schedule(){
    clearTimeout(this.timer)
    const {due}=this.play, at=this.deadline(due)
    const source=due.simulated?'simulated':'session'
    this.ledger.serial(()=>this.ledger.markWaiting(source,due,at)).catch(()=>event('waiting-unpublished'))
    event('save-grace',{source,notBefore:at})
    this.timer=setTimeout(()=>{
      this.timer=null
      if(!this.closed&&this.play.due===due)this.probe()
    },Math.max(0,at-Date.now()))
  }
  processExit(due){
    const source=due.simulated?'simulated':'session'
    this.processing=true
    this.ledger.serial(async()=>{
      if(this.closed||this.play.due!==due)return
      if(this.child||this.probeTimer){this.dirty=true;return}
      event('exit-confirmed-idle',{source,notBefore:this.deadline(due)})
      const report=await this.ledger.refresh(source,due,due.endedAt)
      if(this.play.due===due){this.play={};save(playFile,this.play)}
      event('session-processed',{run:report.id,state:report.state,simulated:due.simulated})
      this.release(report)
      this.onReady(report)
    }).catch(()=>this.unavailable('session-failed')).finally(()=>{this.processing=false})
  }
  close(){
    this.closed=true
    for(const w of this.watchers||[])w.close()
    this.child?.kill()
    clearTimeout(this.retry);clearTimeout(this.probeTimer);clearTimeout(this.timer)
  }
}
