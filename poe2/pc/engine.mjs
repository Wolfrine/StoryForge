import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {ai,home,fail} from './runtime.mjs'
const {Engine}=await import(pathToFileURL(join(ai,'src/engine/engine.mjs')))
export async function calculate(op,args={}){
  if(!['catalog','model','lab'].includes(op))throw fail('INVALID_OPERATION')
  // A fresh child gets only a disposable build and the static PoB runtime (no user settings or build files).
  const instance=new Engine({dir:join(home,'engine')})
  let timer
  try {
    const old=process.env.EXILE_ENGINE
    process.env.EXILE_ENGINE='isolated'
    let boot
    try{boot=instance.start()}finally{
      if(old===undefined)delete process.env.EXILE_ENGINE
      else process.env.EXILE_ENGINE=old
    }
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{reject(fail('ENGINE_TIMEOUT'));instance.child?.kill()},85000)})
    await Promise.race([boot,timeout])
    return await Promise.race([instance.call('exile.'+op,args),timeout])
  }finally{clearTimeout(timer);instance.stop()}
}
