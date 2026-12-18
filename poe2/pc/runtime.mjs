import {createRequire} from 'node:module'
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
export const project=fileURLToPath(new URL('../',import.meta.url))
export const home=process.env.EXILE_HOME || 'H:/Workspace/Runtimes/LumioForge/exile'
export const pob=process.env.EXILE_POB || 'H:/Workspace/Runtimes/PoB2'
if (process.platform==='win32'&& ![home,pob].every(p=>/^H:[\\/]/i.test(p))) throw Error('Expected H: runtime')
export const ai=join(pob,'PoB AI'), community=join(pob,'Community')
export const dep=createRequire(join(home,'package.json'))
export const sha=(s,alg='sha256')=>createHash(alg).update(s).digest('hex')
export function atomic(file,content) {
  mkdirSync(dirname(file),{recursive:true})
  const temp=file+'.'+randomUUID()+'.part'
  writeFileSync(temp,content,{flag:'wx',mode:0o600})
  renameSync(temp,file)
}
export function read(file,fallback=null){return existsSync(file)?JSON.parse(readFileSync(file,'utf8')):fallback}
export function save(file,data){atomic(file,JSON.stringify(data))}
export function fail(code,detail=code) {return Object.assign(new Error(detail),{code})}
export const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
export const rootEnv={POB_AI_HOME:join(pob,'State'),POB_PATH:community}
Object.assign(process.env,rootEnv)
