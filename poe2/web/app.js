import {render} from './view.js'
import {persist,restore,clearVault,vaultLifetime} from './vault.js'
import {blank,compose,reconcile,receive,needed,command,receipt,cacheKey} from './read-model.mjs'

if(location.pathname==='/poe2')history.replaceState(history.state,'','/poe2/')
const root=document.getElementById('app')
const supportsHost=['lumio-forge.web.app','lumio-forge.firebaseapp.com'].includes(location.hostname)
const flags={standalone:matchMedia('(display-mode: standalone)').matches||!!navigator.standalone,phase:'loading',online:navigator.onLine,offline:false,installable:false,updateReady:false,busy:null,error:null}
let cache=blank(), uid=null, channel, listenIndex, persistTimer, authEpoch=0, readEpoch=0, registration, promptInstall, updating
let hiddenTimer, readTimer, expiryTimer
const pendingListeners=new Map(), sending=new Set()
const buildsLoading=new Map()
const notices='BroadcastChannel' in window?new BroadcastChannel('lumio-exile-signed-out'):null

function paint(patch={}){
  Object.assign(flags,patch)
  render(root,{...flags,...compose(cache)},actions)
}
function sealedStatus(copy){
  const rows=copy.index.roster
  const count=rows.filter(r=>r.revision&&copy.builds[cacheKey(r.id,r.revision)]&&copy.trees[r.treeVersion+'-'+copy.index.catalogVersion]).length
  return {sealedAt:copy.validatedAt,sealedUntil:copy.validatedAt+vaultLifetime,sealedBuilds:count+' of '+rows.length}
}
function armExpiry(){
  clearTimeout(expiryTimer)
  if(!uid||!cache.validatedAt)return
  expiryTimer=setTimeout(()=>{
    if(!expired())armExpiry()
  },Math.max(50,cache.validatedAt+vaultLifetime-Date.now()+1))
}
function later(){
  clearTimeout(persistTimer)
  if(!uid||!cache.validatedAt)return
  const epoch=authEpoch
  persistTimer=setTimeout(async()=>{
    if(epoch!==authEpoch||!uid||!cache.index)return
    const sealed=sealedStatus(cache)
    try{
      const written=await persist(uid,cache)
      if(written&&epoch===authEpoch&&uid&&(flags.sealedAt!==sealed.sealedAt||flags.sealedBuilds!==sealed.sealedBuilds))paint(sealed)
    }catch{
      if(epoch===authEpoch)paint({error:'This browser could not update the encrypted offline copy. Reconnect and check device storage.'})
    }
  },230)
}
function disconnect(){
  ++readEpoch
  listenIndex?.();listenIndex=null
  for(const unsubscribe of pendingListeners.values())unsubscribe()
  pendingListeners.clear()
  buildsLoading.clear()
  clearTimeout(hiddenTimer);clearTimeout(readTimer)
}
function lock(phase='signedOut',error=null){
  ++authEpoch
  disconnect()
  clearTimeout(persistTimer);clearTimeout(expiryTimer)
  uid=null;cache=blank()
  paint({phase,error,busy:null,offline:false,sealedAt:null,sealedUntil:null,sealedBuilds:null})
}
async function logout(broadcast){
  lock()
  if(broadcast)notices?.postMessage('signed-out')
  const [disk,auth]=await Promise.allSettled([clearVault(),channel?.logout()])
  if(disk.status==='rejected'||auth.status==='rejected'){
    paint({phase:'error',error:'Local sign-out could not finish. Close other Ledger windows and sign out again.'})
  }
}
if(notices)notices.onmessage=e=>{if(e.data==='signed-out')void logout(false)}
function problem(error){
  if(error.code==='permission-denied'||error.code==='unauthenticated'){
    lock('error','This Google account cannot open the private ledger. Sign out and choose the owner account.')
    void clearVault().catch(()=>{})
  }else if(cache.index){
    paint({offline:true,error:'Live confirmation is unavailable. Showing the last verified copy.'})
  }else paint({phase:'error',error:'The ledger is unavailable. Reconnect or sign in again.'})
}
function monitor(id){
  if(!uid||!channel||pendingListeners.has(id)||!listenIndex)return
  const epoch=readEpoch
  const stop=channel.listen(uid,'commands/'+id,(doc,cached)=>{
    if(cached||epoch!==readEpoch)return
    const p=cache.pending[id]
    if(!p)return
    if(!doc){
      if(!sending.has(id)&&!p.sent){
        delete cache.pending[id]
        stop();pendingListeners.delete(id)
        paint({error:'No delivery receipt was found. Submit the request again.'});later()
      }
      return
    }
    p.sent=true
    if(receipt(cache,id,doc)){
      stop();pendingListeners.delete(id)
      if(doc.state==='error')flags.error=doc.message||doc.refresh?.message||'The request could not finish.'
    }
    paint();later()
  },e=>{if(epoch===readEpoch)problem(e)})
  pendingListeners.set(id,stop)
}
async function loadTask(task,epoch){
  const label=task.section+'/'+task.key+'/'+(task.stamp||'')
  if(buildsLoading.has(label))return buildsLoading.get(label)
  const promise=channel.get(uid,task.path).then(data=>{
    if(epoch!==readEpoch)return
    if(task.section==='builds'&&cache.builds[task.key]?.analysis?.at>(data?.analysis?.at||0))return
    receive(cache,task,data)
    if(task.section==='trees'||task.key===cache.selected||task.key.startsWith(cache.selected+'/'))paint()
    later()
  }).finally(()=>{if(epoch===readEpoch)buildsLoading.delete(label)})
  buildsLoading.set(label,promise)
  return promise
}
async function hydrate(){
  const epoch=readEpoch
  if(!uid||!cache.index||!listenIndex||flags.offline)return
  const selected=cache.selected
  const tasks=needed(cache)
  try{
    if(tasks[0])await loadTask(tasks[0],epoch)
    for(const task of tasks.slice(1)){
      if(epoch!==readEpoch||selected!==cache.selected)return
      await loadTask(task,epoch)
    }
    if(epoch!==readEpoch||selected!==cache.selected||flags.offline)return
    // Warm just the newest verified builds for quick switching and disconnected use.
    for(const row of cache.index.roster.slice(0,24)){
      if(epoch!==readEpoch||selected!==cache.selected||document.hidden||flags.offline)return
      if(row.id===selected||!row.revision)continue
      const other={...cache,selected:row.id}
      for(const task of needed(other).filter(t=>t.section==='trees'||t.key.endsWith('/'+row.revision))){
        if(epoch!==readEpoch||selected!==cache.selected)return
        await loadTask(task,epoch)
      }
    }
  }catch(e){
    if(epoch!==readEpoch)return
    if(e.code==='permission-denied'||e.code==='unauthenticated')return problem(e)
    paint({error:'Some details are unavailable. Reconnect to retrieve the rest of this build.'})
  }
}
function listen(){
  if(!uid||!channel||!navigator.onLine)return
  disconnect()
  const epoch=readEpoch
  readTimer=setTimeout(()=>{if(epoch===readEpoch)problem({})},16000)
  listenIndex=channel.listen(uid,'',(data,fromCache)=>{
    if(epoch!==readEpoch)return
    if(fromCache){if(cache.index)paint({offline:true});return}
    clearTimeout(readTimer)
    if(!data){problem({});return}
    try{reconcile(cache,data,Date.now())}catch{return problem({})}
    armExpiry()
    const reset=flags.phase!=='ready'||flags.offline
    paint({phase:'ready',offline:false,online:true,...(reset?{error:null}:{})})
    later()
    for(const id of Object.keys(cache.pending))monitor(id)
    void hydrate()
  },e=>{if(epoch===readEpoch)problem(e)})
}
async function onAccount(id,issue){
  lock(id?'loading':'signedOut',issue||null)
  if(!id){await clearVault().catch(()=>{});return}
  uid=id
  const epoch=authEpoch
  const stored=await restore(uid).catch(()=>null)
  if(epoch!==authEpoch)return
  if(stored?.index?.schema===1){
    cache=stored
    armExpiry()
    paint({phase:'ready',offline:true,...sealedStatus(stored)})
  }
  if(!navigator.onLine){
    if(!cache.index)paint({phase:'error',offline:true,error:'Open online once to verify your account and save a private copy on this device.'})
    return
  }
  listen()
}
async function boot(){
  paint({phase:'loading',error:null})
  if(!supportsHost){paint({phase:'signedOut'});return}
  try{
    const {connect}=await import('./channel.js')
    channel=await connect(onAccount)
  }catch{paint({phase:'error',error:'Could not open the sign-in service. Check your connection and retry.'})}
}
async function submit(kind,details){
  if(!uid||flags.offline||!flags.online||!listenIndex||flags.busy){paint({error:'Reconnect to send a request.'});return false}
  const epoch=authEpoch
  let request
  try{request=command(cache,kind,details)}catch(e){paint({error:e.message});return false}
  const {id,body}=request
  const pending=cache.pending[id]={...body,at:Date.now(),sent:false}
  paint({busy:kind,error:null})
  later()
  sending.add(id)
  const slow=setTimeout(()=>{
    if(epoch===authEpoch&&cache.pending[id]){
      paint({busy:null,error:'Delivery is unconfirmed. The request remains on this device until the connection returns.'})
      monitor(id)
    }
  },12000)
  try{
    await channel.create(uid,id,body)
    if(epoch!==authEpoch)return false
    pending.sent=true
    monitor(id)
    paint({busy:null})
    later()
    return true
  }catch{
    if(epoch!==authEpoch)return false
    delete cache.pending[id]
    pendingListeners.get(id)?.();pendingListeners.delete(id)
    paint({busy:null,error:'Could not send the request. Check your connection and owner sign-in.'})
    later()
    return false
  }finally{sending.delete(id);clearTimeout(slow)}
}
const actions={
  async signIn(){
    if(!channel){paint({error:'Use the live Lumio Forge site to sign in.'});return}
    try{
      paint({busy:'signin',error:null})
      await channel.login()
    }catch(e){
      const closed=e?.code==='auth/popup-closed-by-user'
      paint({busy:null,error:closed?'Sign-in was cancelled.':'Sign-in could not finish. Allow the Google sign-in window and try again.'})
    }
  },
  signOut:()=>logout(true),
  async install(){
    if(!promptInstall)return
    const prompt=promptInstall;promptInstall=null
    try{await prompt.prompt();await prompt.userChoice}finally{paint({installable:false})}
  },
  async update(){
    if(!registration?.waiting)return
    updating=true;registration.waiting.postMessage({type:'activate-exile-update'})
  },
  async select(id){
    if(!cache.index?.roster?.some(r=>r.id===id))return
    cache.selected=id
    paint({error:null});later()
    if(flags.offline&&!compose(cache).character){paint({error:'This build is not available on this device yet. Reconnect to open it.'});return}
    await hydrate()
  },
  refresh:()=>submit('refresh'),
  savePlan:plan=>submit('plan',plan),
  simulate:change=>submit('simulate',change),
  async dismissError(){paint({error:null})},
  async retry(){
    if(!navigator.onLine){paint({error:'The device still appears to be offline.'});return}
    paint({online:true,error:null})
    if(uid)listen()
    else if(channel)await logout(false)
    else await boot()
  }
}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptInstall=e;paint({installable:true})})
addEventListener('appinstalled',()=>{promptInstall=null;paint({installable:false})})
function expired(){
  if(!uid||!cache.validatedAt||Date.now()-cache.validatedAt<vaultLifetime&&Date.now()>=cache.validatedAt-60000)return false
  const current=uid
  lock('error','Your offline copy has expired. Reconnect to verify the account.')
  const epoch=authEpoch
  void clearVault().catch(()=>{}).then(()=>{
    if(epoch!==authEpoch||uid||!channel?.isSignedIn(current))return
    uid=current
    if(navigator.onLine)listen()
  })
  return true
}
addEventListener('offline',()=>{disconnect();if(!expired())paint({online:false,offline:!!cache.index})})
addEventListener('online',()=>{paint({online:true});if(uid)listen();else if(!channel)void boot()})
document.addEventListener('visibilitychange',()=>{
  clearTimeout(hiddenTimer)
  if(document.hidden)hiddenTimer=setTimeout(()=>{disconnect();flags.offline=!!cache.index},30000)
  else{
    if(expired())return
    if(uid&&!listenIndex){paint();listen()}
    if(registration&&navigator.onLine)void registration.update().catch(()=>{})
  }
})
addEventListener('pageshow',e=>{if(e.persisted&&!expired()&&uid)listen()})
if('serviceWorker' in navigator&&supportsHost){
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(updating)return location.reload()
    if(navigator.serviceWorker.controller?.scriptURL===new URL('/poe2/sw.js',location.origin).href)paint({shellReady:true})
  })
  navigator.serviceWorker.register('/poe2/sw.js',{scope:'/poe2/',updateViaCache:'none'}).then(reg=>{
    registration=reg
    navigator.serviceWorker.ready.then(active=>{
      if(active.scope===new URL('/poe2/',location.origin).href&&active.active)paint({shellReady:true})
    })
    const found=()=>{if(reg.waiting&&reg.active)paint({updateReady:true})}
    found()
    const follow=()=>reg.installing?.addEventListener('statechange',found)
    follow();reg.addEventListener('updatefound',follow)
  }).catch(()=>paint({error:'Offline launch is unavailable. Check browser storage and reload.'}))
}
void boot()
