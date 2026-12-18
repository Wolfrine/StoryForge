import {watch,existsSync,statSync} from 'node:fs'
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
// Observe only metadata notifications in PoE2's own log directory. No log reads, key hooks, game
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
    this.ledger.watcher='unavailable'
    this.onProbe(false)
    // A saved grace period is not a live timer until an idle probe has re-armed it.
    // Failed detection must never hold subsequent manual and chat commands indefinitely.
    const interrupted=this.play.due&&!this.timer?this.play.due:null
    if(interrupted){
      this.play={}
      save(playFile,this.play)
    }
    event(reason,{interrupted:!!interrupted})
    this.ledger.serial(async()=>{
      const r=this.ledger.index.refresh
      if(interrupted&&['pending','running'].includes(r.state)){
        this.ledger.index.refresh={source:r.source,state:'error',code:'INTERRUPTED',
          requestedAt:interrupted.endedAt,lastSuccessAt:r.lastSuccessAt,finishedAt:Date.now(),
          message:issue('INTERRUPTED')}
      }
      await this.ledger.commit()
    }).catch(()=>{})
    if(interrupted)this.release()
  }
  observe(){
    const folder=join(this.game,'logs')
    if(!existsSync(join(this.game,'PathOfExileSteam.exe'))||!existsSync(folder)){
      return this.unavailable('game-install-unavailable')
    }
    try{
      this.watcher=watch(folder,{persistent:true},(_,file)=>{
        if(file&&!/^Client(?:\.txt|.*\.log)$/i.test(file))return
        if(this.child||this.probeTimer||this.closed)return
        this.probeTimer=setTimeout(()=>{this.probeTimer=null;this.probe()},400)
      })
    }catch{return this.unavailable('session-watcher-error')}
    this.watcher.on('error',()=>{
      if(this.closed)return
      this.watcher?.close();this.watcher=null
      this.unavailable('session-watcher-error')
    })
    this.ledger.watcher='armed'
    event('watcher-armed')
    this.probe(true)
  }
  probe(initial=false){
    if(this.child||this.closed)return
    let child
    try{
      child=this.child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',join(project,'pc','wait-game.ps1'),'-GameDirectory',this.game],
        {stdio:['ignore','pipe','ignore'],windowsHide:true,cwd:this.game})
    }catch{return this.unavailable('game-probe-failed')}
    const output=createInterface({input:child.stdout})
    let seen=false,ended=false
    output.on('line',line=>{
      if(this.closed)return
      const part=/^(START|STOP) (\d{13})$/.exec(line)
      if(!part)return
      if(part[1]==='START'){this.onProbe(false);seen=true;this.start(Number(part[2]))}
      else if(seen){ended=true;this.end(Number(part[2]))}
    })
    child.once('error',()=>{if(!this.closed)this.unavailable('game-probe-failed')})
    child.once('close',code=>{
      this.child=null
      if(this.closed)return
      if(code||code===null||seen&&!ended){
        if(this.ledger.watcher!=='unavailable')this.unavailable('game-probe-failed')
        return
      }
      if(this.watcher&&this.ledger.watcher==='unavailable'){
        this.ledger.watcher='armed'
        this.ledger.serial(()=>this.ledger.commit()).catch(()=>{})
      }
      if(initial&&!seen){
        event('watcher-idle')
        this.onProbe(true)
        if(this.play.due){
          const last=this.ledger.index.events[0]
          if(last?.session?.endedAt===this.play.due.endedAt){
            this.play={};save(playFile,this.play);this.release()
          }else this.schedule()
        }else if(this.play.active&&!this.play.active.simulated)this.end(Date.now(),true)
        else if(!this.play.active){
          // A whole play session may have happened while the helper was closed.
          // Only infer possible activity from metadata, never read chat logs.
          const last=this.ledger.index.refresh
          const stamp=statSync(join(this.game,'logs','Client.txt'),{throwIfNoEntry:false})?.mtimeMs
          if(stamp&&stamp<=Date.now()&&last.lastSuccessAt&&stamp>Math.max(last.lastSuccessAt,last.startedAt||0)){
            const due={endedAt:Math.floor(stamp),recovered:true,estimated:true,simulated:false}
            this.play={due};save(playFile,this.play)
            this.schedule()
          }
        }
      }
    })
  }
  request(req){
    if(this.play.due&&req.value.kind==='refresh'){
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
    this.play={active:{startedAt:previous&&!previous.simulated&&!simulated?Math.min(previous.startedAt,startedAt):startedAt,simulated}}
    save(playFile,this.play)
    event('play-start',{startedAt,simulated})
    if(!simulated)this.release()
    if(previous&&!simulated)this.ledger.serial(async()=>{
      if(this.ledger.index.refresh.state==='pending'){
        this.ledger.index.refresh.message='Play resumed. Waiting for the next exit.'
        delete this.ledger.index.refresh.notBefore
        await this.ledger.commit()
      }
    }).catch(()=>{})
  }
  end(endedAt,recovered=false){
    if(!this.play.active)return
    const due={...this.play.active,endedAt,recovered}
    this.play={due}
    save(playFile,this.play)
    event('play-stop',due)
    this.schedule()
  }
  schedule(){
    clearTimeout(this.timer)
    const {due}=this.play, at=due.endedAt+SAVE_GRACE
    const source=due.simulated?'simulated':'session'
    this.ledger.serial(()=>this.ledger.markWaiting(source,due,at)).catch(()=>{})
    this.timer=setTimeout(()=>{
      this.ledger.serial(async()=>{
        if(this.closed||this.play.due!==due)return
        const report=await this.ledger.refresh(source,due,due.endedAt)
        if(this.play.due===due){this.play={};save(playFile,this.play)}
        event('session-processed',{run:report.id,state:report.state,simulated:due.simulated})
        this.release(report)
        this.onReady(report)
      }).catch(()=>{
        if(this.play.due===due){
          this.play={}
          save(playFile,this.play)
        }
        event('session-failed',{source})
        this.release()
      })
    },Math.max(0,at-Date.now()))
  }
  close(){
    this.closed=true;this.watcher?.close();this.child?.kill()
    clearTimeout(this.probeTimer);clearTimeout(this.timer)
  }
}
