// Scope the release to this sub-app. Reuse every unrelated live object byte-for-byte, including
// StoryForge's original release receipt. Only the navigation denylist in its worker must change.
import {join,resolve} from 'node:path'
import {existsSync,readFileSync,mkdirSync,readdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {execFileSync} from 'node:child_process'
import {read,save,atomic,sha,home,project,fail} from './runtime.mjs'
import {signedClient} from './account.mjs'
const platform='lumio-forge'
const versionApi='https://firebasehosting.googleapis.com/v1beta1/'
const readMeta=async client=>{
  const get=async path=>(await client.request({url:versionApi+path,timeout:18000})).data
  const {releases:[{version}]}=await get('sites/lumio-forge/releases?pageSize=1')
  const files=[]
  let page
  do{
    const data=await get(version.name+'/files?status=ACTIVE&pageSize=1000'+(page?'&pageToken='+encodeURIComponent(page):''))
    files.push(...data.files)
    page=data.nextPageToken
  }while(page)
  return {version:await get(version.name),files}
}
const stamp=()=>execFileSync('git',['rev-parse','HEAD'],{cwd:project,windowsHide:true,encoding:'utf8'}).trim()
const git=(...args)=>execFileSync('git',args,{cwd:project,windowsHide:true,encoding:'utf8'}).trim()
async function stage(){
  const stage=process.env.EXILE_STAGE, reports=process.env.EXILE_REPORTS
  if(![stage,reports].every(p=>/^H:[\\/]/i.test(p)))throw fail('H_OUTPUTS_REQUIRED')
  const dir=join(stage,'dist'),pin=read(join(home,'destinations.json'))
  const {client}=await signedClient(platform,pin.ownerHash)
  const active=await readMeta(client)
  const version=active.version.name
  const baseline=read(join(reports,'hosting-before.json'))
  const shaBefore=read(join(reports,'root-sha256.json'))
  const cfg=read(join(project,'../firebase.json')).hosting
  const ref=stamp()
  if(process.argv.includes('--check')){
    const recorded=read(join(stage,'source.json'))
    if(ref!==recorded.commit||version!==recorded.source)throw fail('ACTIVE_VERSION_CHANGED')
    if(git('branch','--show-current')!=='main'||git('ls-remote','origin','refs/heads/main').split(/\s/)[0]!==ref)throw fail('NOT_PUBLISHED_MAIN')
    if(git('status','--porcelain','--','.','../firebase.json','../package.json','../vite.config.ts'))throw fail('UNCOMMITTED_CHANGES')
    console.log('Verified live parent and published main',ref)
    return
  }
  if(existsSync(dir))throw fail('USE_EMPTY_RELEASE_DIRECTORY')
  if(!baseline||!shaBefore||JSON.stringify(active.version.config)!==JSON.stringify(baseline.version.config)&&
      version!==read(join(reports,'last-verified-hosting.json'))?.name)throw fail('REVIEW_HOSTING_CONFIG')
  mkdirSync(dir,{recursive:true})
  const retained={}
  const parentFiles=active.files.filter(f=>!f.path.startsWith('/__/')&&!f.path.startsWith('/poe2/'))
  if(parentFiles.length!==Object.keys(shaBefore).length)throw fail('UNEXPECTED_HOST_FILES')
  for(const f of parentFiles){
    if(!shaBefore[f.path]||!/^\/[a-zA-Z0-9./_-]+$/.test(f.path)||f.path.includes('..'))throw fail('UNRECOGNISED_HOST_FILE')
    const r=await fetch('https://lumio-forge.web.app'+f.path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)})
    if(!r.ok)throw fail('HOST_READ_FAILED')
    let bytes=Buffer.from(await r.arrayBuffer())
    // Firebase records the gzipped content hash. Source releases may have been built on Linux or Windows.
    const z=gzipSync(bytes,{level:9})
    if(![0,3,10,255].some(os=>{z[9]=os;return sha(z)===f.hash}))throw fail('HOST_HASH_MISMATCH')
    if(f.path==='/sw.js'){
      const old=String.raw`denylist:[/^\/__/]`
      const next=String.raw`denylist:[/^\/__/,/^\/poe2(?:\/|$)/]`
      const original=bytes.toString().replace(next,old)
      if(sha(original)!==shaBefore[f.path]||!original.includes(old))throw fail('CHECK_PARENT_SW')
      bytes=Buffer.from(original.replace(old,next))
    }else if(sha(bytes)!==shaBefore[f.path])throw fail('SIBLING_CHANGED')
    retained[f.path]=sha(bytes)
    atomic(join(dir,f.path),bytes)
  }
  process.env.EXILE_OUTPUT=join(dir,'poe2')
  await import('../build.mjs')
  const files=readdirSync(join(dir,'poe2'),{recursive:true,withFileTypes:true}).filter(f=>f.isFile())
  const app={}
  for(const f of files){
    const file=resolve(f.parentPath,f.name)
    const bytes=readFileSync(file)
    if(!f.name.endsWith('.png')&&[pin.pwa,pin.chat,...(read(join(home,'state','index.json'))?.roster||[]).map(r=>r.name)].some(s=>bytes.includes(s)))throw fail('PRIVATE_DATA_IN_BUNDLE')
    app[file.slice(dir.length).replace(/\\/g,'/')]=sha(bytes)
  }
  const shell=sha(JSON.stringify(app))
  save(join(dir,'poe2/release.json'),{commit:ref,shell})
  app['/poe2/release.json']=sha(readFileSync(join(dir,'poe2/release.json')))
  save(join(stage,'firebase.json'),{hosting:{...cfg,site:platform,public:'dist'}})
  save(join(stage,'source.json'),{source:version,commit:ref,shell,app,retained})
  console.log('Protected host files',Object.keys(retained).length,'ledger files',Object.keys(app).length,'shell',shell)
}
stage().catch(e=>{console.error(e.code||e.name);process.exitCode=1})
