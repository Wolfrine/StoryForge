// Single additive release. Never replace the shared project's active policy with a stale local file.
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {home,project,sha,atomic,read,save,fail} from './runtime.mjs'
import {signedClient} from './account.mjs'
async function publish(){
  const dir=process.env.EXILE_REPORTS
  if(!/^H:[\\/]/i.test(dir))throw fail('H_REPORTS_REQUIRED')
  const pin=read(join(home,'destinations.json'))
  const {client}=await signedClient('lumio-forge',pin.ownerHash)
  const api=async(path,method='GET',data)=>(await client.request({url:'https://firebaserules.googleapis.com/v1/'+path,method,data,timeout:25000})).data
  const name='projects/lumio-forge/releases/cloud.firestore'
  const current=await api(name)
  const {source}=await api(current.rulesetName)
  if(source.files.length!==1)throw fail('UNKNOWN_RULE_LAYOUT')
  const file=source.files[0], before=file.content
  const bytes=readFileSync(join(project,'exile.rules'),'utf8').replace('__PINNED_OWNER_UID__',pin.pwa)
  const marker='    match /{document=**} {'
  const previous=before.match(/    \/\/ BEGIN EXILE LEDGER 1[\s\S]*?    \/\/ END EXILE LEDGER 1\r?\n/)
  const base=previous?before.replace(previous[0],''):before
  if(base.includes('exileLedger')||base.split(marker).length!==2||!/^[a-zA-Z0-9_-]{12,120}$/.test(pin.pwa))throw fail('UNEXPECTED_RULE_SCOPE')
  const content=base.replace(marker,bytes+marker)
  if(content.replace(bytes,'')!==base)throw fail('UNEXPECTED_RULE_DELTA')
  console.log('unrelated policy digest',sha(base),'active',sha(before),'target',sha(content))
  if(content===before){console.log('Live owner gate verified');return}
  if(process.env.EXILE_BASELINE!==sha(before))throw fail('BASELINE_CHANGED')
  atomic(join(dir,'policy-before-'+sha(before).slice(0,12)+'.rules'),before)
  save(join(dir,'policy-before-'+sha(before).slice(0,12)+'.json'),{name,rulesetName:current.rulesetName})
  atomic(join(dir,'target.rules'),content)
  if(!process.argv.includes('--publish'))return
  const candidate=await api('projects/lumio-forge/rulesets','POST',{source:{files:[{name:file.name,content}]}})
  if(!candidate.name||(await api(name)).rulesetName!==current.rulesetName)throw fail('RELEASE_CHANGED')
  await api(name,'PATCH',{release:{name,rulesetName:candidate.name},updateMask:'rulesetName'})
  const live=await api(name)
  if(live.rulesetName!==candidate.name||(await api(live.rulesetName)).source.files[0].content!==content)throw fail('RELEASE_MISMATCH')
  save(join(dir,'policy-confirmed.json'),{name,previous:current.rulesetName,rulesetName:candidate.name,at:Date.now(),hash:sha(content),unchanged:sha(base)})
  console.log('Applied and re-read private Exile Ledger rules')
}
publish().catch(e=>{
  console.error(e.code||e.response?.status||'RULES_ERROR')
  for(const detail of e.response?.data?.error?.details||[])for(const issue of detail.issues||[])console.error(issue.sourcePosition?.line,issue.description?.slice(0,120))
  process.exitCode=1
})
