// Use the owner's existing application-default client. Nothing here reads, exports, persists or
// transfers a browser identity, PoB sign-in or OAuth credential. Only public account IDs are pinned.
import {join} from 'node:path'
import {dep,home,read,save,sha,fail} from './runtime.mjs'
const {GoogleAuth}=dep('google-auth-library')
const {Firestore}=dep('@google-cloud/firestore')
const identities=join(home,'destinations.json')
const projects={pwa:'lumio-forge',chat:'pti-app-2ab59'}
const scopes=['https://www.googleapis.com/auth/cloud-platform','https://www.googleapis.com/auth/userinfo.email']
export async function signedClient(projectId,emailHash){
  if(!Object.values(projects).includes(projectId))throw fail('CONFIG_REQUIRED')
  const auth=new GoogleAuth({projectId,scopes})
  const client=await auth.getClient()
  client.quotaProjectId=undefined
  const {data:user}=await client.request({url:'https://www.googleapis.com/oauth2/v2/userinfo',timeout:12500})
  if(!user?.verified_email||sha(user.email.toLowerCase())!==emailHash)throw fail('OWNER_MISMATCH')
  client.quotaProjectId=projectId
  return {client,auth}
}
export async function provision(email){
  const ownerHash=sha(email.toLowerCase())
  const dest={ownerHash}
  const previous=read(identities)
  for(const [key,project] of Object.entries(projects)){
    const {client}=await signedClient(project,ownerHash)
    const {data}=await client.request({method:'POST',timeout:12500,
      url:'https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:lookup?fields=users(localId,email,emailVerified,disabled,providerUserInfo(providerId))',data:{email:[email]}})
    const [user]=data.users||[]
    if(data.users?.length!==1||user.email!==email||user.disabled||!user.emailVerified||
      !user.providerUserInfo?.some(p=>p.providerId==='google.com')||!/^[A-Za-z0-9_-]{12,120}$/.test(user.localId))throw fail('OWNER_MISMATCH')
    dest[key]=user.localId
    if(previous&&(previous.ownerHash!==ownerHash||previous[key]!==dest[key]))throw fail('DESTINATION_CHANGED')
  }
  save(identities,dest)
  return dest
}
export async function connect(key){
  const pin=read(identities), projectId=projects[key]
  if(!pin?.[key]||!projectId)throw fail('CONFIG_REQUIRED')
  const {auth}=await signedClient(projectId,pin.ownerHash)
  const db=new Firestore({projectId,auth,databaseId:'(default)',maxIdleChannels:1})
  const path=key==='pwa'?'exileLedger/'+pin.pwa:'users/'+pin.chat+'/trackerData/workspace/exileLedger/v1'
  return {key,db,root:db.doc(path)}
}
