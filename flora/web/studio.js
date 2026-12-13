import {initializeApp} from 'firebase/app'
import {getAuth,onAuthStateChanged,GoogleAuthProvider,signInWithPopup,signOut} from 'firebase/auth'
import {getFirestore,doc,collection,getDocFromServer,onSnapshot,Bytes,setDoc,updateDoc,deleteDoc,disableNetwork,enableNetwork,runTransaction} from 'firebase/firestore'

const local=location.hostname==='127.0.0.1'
const lists=['works','jobs','competitions','preferences']
const empty=()=>({local,user:null,providers:{},members:[],error:'',...Object.fromEntries(lists.map(k=>[k,[]]))})
let state=empty(),notify,auth,db,epoch=0,stops=[]
const emit=()=>notify({...state})
const ref=(name,id)=>doc(db,'flora','v1',name,id)
const uid=()=>crypto.randomUUID().replaceAll('-','')
const assets=new Map()
function clear(error=''){
 epoch++
 stops.splice(0).forEach(f=>f())
 state={...empty(),error}
 assets.clear()
 emit()
}
function session(user){
 clear()
 if(!user)return
 const email=user.email?.toLowerCase()
 if(!user.emailVerified||!email||email.includes('/'))return clear('Use your invited Google account.')
 const current=epoch
 const fail=()=>{if(current===epoch)clear('Access unavailable. Check your invitation and connection, then sign in again.')}
 let loaded=false
 stops.push(onSnapshot(ref('members',email),{includeMetadataChanges:true},snapshot=>{
  if(current!==epoch||snapshot.metadata.fromCache)return
  if(!snapshot.exists())return fail()
  if(loaded)return
  loaded=true
  const admin=snapshot.data().admin===true
  const pending=new Set([...lists,...admin?['members','admin']:[]])
  for(const name of pending){
   stops.push(onSnapshot(collection(db,'flora','v1',name),result=>{
    if(current!==epoch)return
    if(name==='admin')state.providers=result.docs.find(d=>d.id==='providers')?.data()||{}
    else {
     let docs=result.docs
     if(name==='preferences'){
      // Portfolio attribution is private metadata, never creative feedback.
      state.artist=docs.find(d=>d.id==='artist-profile')?.data()
      docs=docs.filter(d=>d.id!=='artist-profile')
     }
     state[name]=docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>b.created-a.created)
    }
    pending.delete(name)
    if(!pending.size){
     state.user={email,admin,uid:user.uid}
     emit()
    }
   },fail))
  }
 },fail))
}
export async function start(callback){
 notify=callback
 if(local){
  if(location.pathname.startsWith('/studio'))preview()
  else emit()
  return
 }
 const config=await (await fetch('/__/firebase/init.json')).json()
 if(config.projectId!=='lumio-forge')throw Error('Project mismatch')
 const app=initializeApp(config)
 auth=getAuth(app)
 db=getFirestore(app)
 onAuthStateChanged(auth,session)
 let timer
 document.addEventListener('visibilitychange',()=>{
  clearTimeout(timer)
  if(document.hidden)timer=setTimeout(()=>disableNetwork(db),60000)
  else enableNetwork(db)
 })
}
export async function login(){
 if(local)throw Error('Use the private site for sign-in.')
 const previous=auth.currentUser
 await signInWithPopup(auth,new GoogleAuthProvider().setCustomParameters({prompt:'select_account'}))
 if(previous?.uid===auth.currentUser?.uid&&!state.user)session(auth.currentUser)
}
export function preview(){
 if(!local)throw Error('Local only')
 state.user={email:'Local workspace',admin:false}
 emit()
}
export async function logout(){clear();if(auth)await signOut(auth)}
export function invite(address){
 const email=address.trim().toLowerCase()
 if(!state.user?.admin||!/^([^@/ ]+)@[^@/ ]+\.[^@/ ]+$/.test(email))throw Error('Check the Google email address.')
 return setDoc(ref('members',email),{email,admin:false,created:Date.now()})
}
export function revoke(email){return deleteDoc(ref('members',email))}
export async function save(name,{id,...fields}){
 const addingPhoto=!id && name==='works' && fields.portfolio
 if(!id){id=addingPhoto?'piece-'+fields.asset:uid();fields.created=Date.now()}
 if(addingPhoto&&!local){
  const target=ref(name,id)
  await runTransaction(db,async t=>{
   if((await t.get(target)).exists())throw Error('This photograph is already in the portfolio.')
   t.set(target,fields)
  })
  return id
 }
 if(local){
  const prev=state[name].find(x=>x.id===id)
  state[name]=[{...prev,...fields,id},...state[name].filter(x=>x.id!==id)]
  emit()
 }else await setDoc(ref(name,id),fields,{merge:true})
 return id
}
export async function remove(name,id){
 if(!local)return deleteDoc(ref(name,id))
 state[name]=state[name].filter(x=>x.id!==id)
 emit()
}
export async function submit(job){
 if(local)throw Error('Use the private studio for AI.')
 const id=uid()
 await setDoc(ref('jobs',id),{...job,threadId:job.threadId||id,created:Date.now(),status:'queued'})
 return id
}
export const retry=id=>updateDoc(ref('jobs',id),{status:'queued',error:''})
export const cancel=id=>updateDoc(ref('jobs',id),{status:'cancelled',error:''})
export async function upload(file,portfolio=false){
 if(!/^image\/(png|webp|jpeg)$/i.test(file.type)||file.size>20*1024*1024)throw Error('Choose a JPEG, PNG or WebP under 20 MB.')
 const current=epoch
 const photo=await createImageBitmap(file)
 const canvas=document.createElement('canvas')
 const draw=size=>{
  const scale=Math.min(1,size/Math.max(photo.width,photo.height))
  canvas.width=Math.max(1,Math.round(photo.width*scale))
  canvas.height=Math.max(1,Math.round(photo.height*scale))
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(photo,0,0,canvas.width,canvas.height)
 }
 draw(400)
 const thumb=canvas.toDataURL('image/jpeg',0.72)
 let url
 for(const size of [1800,1440,1152,900]){
  draw(size)
  url=canvas.toDataURL('image/jpeg',0.87)
  if(url.length<1220000)break
 }
 photo.close()
 if(url.length>=1220000||current!==epoch)throw Error('Please try a smaller photo.')
 let asset=uid()
 if(portfolio){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))
  asset=Array.from(bytes.slice(0,16),n=>n.toString(16).padStart(2,'0')).join('')
  if(state.works.some(w=>w.portfolio&&(w.asset===asset||w.thumb===thumb)))
   throw Error('This photograph is already in the portfolio.')
  if(!local&&(await getDocFromServer(ref('assets',asset))).exists())return {asset,thumb}
 }
 if(current!==epoch)throw Error('Please sign in again.')
 if(local)assets.set(asset,url)
 else await setDoc(ref('assets',asset),{bytes:Bytes.fromBase64String(url.split(',')[1]),created:Date.now()})
 return {asset,thumb}
}
export async function image(asset){
 if(local)return assets.get(asset)
 const current=epoch
 const snapshot=await getDocFromServer(ref('assets',asset))
 if(!snapshot.exists()||current!==epoch)throw Error('Unable to open the original.')
 const b=snapshot.get('bytes')
 return 'data:image/'+(b.toUint8Array()[0]===255?'jpeg':'webp')+';base64,'+b.toBase64()
}
