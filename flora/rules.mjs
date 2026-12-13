// Patch the live multi-app policy in memory. Never publish a copy of private sibling rules.
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {load,projectId} from './runtime.mjs'
const {GoogleAuth}=load('google-auth-library')
const client=await new GoogleAuth({scopes:['https://www.googleapis.com/auth/cloud-platform']}).getClient()
const request=async(path,data,method='GET')=>{
 try{
  return (await client.request({url:'https://firebaserules.googleapis.com/v1/'+path,method,data,
    headers:{'x-goog-user-project':projectId}})).data
 }catch(e){throw Error('Rules request failed '+e.code+' '+e.response?.data?.error?.status)}
}
const base='projects/'+projectId,release=base+'/releases/cloud.firestore'
const current=async()=>(await request(release)).rulesetName
const prior=await current()
const {source}=await request(prior)
if(source.files.length!==1)throw Error('Inspect multi-file policy first')
const file=source.files[0], before=file.content
const hash=s=>createHash('sha256').update(s).digest('hex')
console.log('Previous',prior,hash(before))
const fragment=(await readFile(new URL('./atelier.rules',import.meta.url),'utf8')).replaceAll('\r','').trimEnd()
const marker='    match /{document=**} {'
const without=before.replace(/    \/\/ Flora Atelier v1[\s\S]*?    \/\/ End Flora Atelier v1\n\n/,'')
if(without.includes('match /flora/')||without.split(marker).length!==2)throw Error('Inspect existing policy')
const content=without.replace(marker,()=>fragment+'\n\n'+marker)
if(before===content){console.log('Already live');process.exit(0)}
if(process.argv[2]!==hash(before))throw Error('Inspect live policy and pass exact SHA-256')
const next=await request(base+'/rulesets',{source:{files:[{name:file.name,content}]}},'POST')
if(await current()!==prior)throw Error('Concurrent release, stopped')
await request(release,{release:{name:release,rulesetName:next.name},updateMask:'rulesetName'},'PATCH')
const installed=await current()
if(installed!==next.name||(await request(installed)).source.files[0].content!==content)throw Error('Verify release')
console.log('Verified',installed,hash(content))