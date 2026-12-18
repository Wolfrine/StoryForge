import {initializeApp} from 'firebase/app'
import {getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut} from 'firebase/auth'
import {initializeFirestore,memoryLocalCache,doc,getDocFromServer,onSnapshot,setDoc,serverTimestamp} from 'firebase/firestore'

export async function connect(observer){
  // Shared Firebase project, isolated app name and memory-only Firestore. No sibling sign-outs.
  const key='exile-ledger-public-config-v1'
  let config
  try{config=JSON.parse(localStorage.getItem(key))}catch{}
  if(!config){
    const response=await fetch('/__/firebase/init.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)})
    if(!response.ok)throw Error('Cannot load public configuration')
    const {apiKey,projectId,authDomain,appId}=await response.json()
    config={apiKey,projectId,authDomain,appId}
    if(apiKey&&projectId==='lumio-forge'&&authDomain==='lumio-forge.firebaseapp.com')try{localStorage.setItem(key,JSON.stringify(config))}catch{}
  }
  if(!config.apiKey||config.projectId!=='lumio-forge'||config.authDomain!=='lumio-forge.firebaseapp.com')throw Error('Unexpected host')
  const app=initializeApp(config,'exile-ledger')
  const auth=getAuth(app)
  const redirect=location.hostname===config.authDomain
  const provider=new GoogleAuthProvider()
  const db=initializeFirestore(app,{localCache:memoryLocalCache()})
  const address=(uid,path='')=>doc(db,'exileLedger',uid,...(path?path.split('/'):[]))
  let redirectProblem
  if(redirect&&navigator.onLine&&sessionStorage.getItem('exile-signing-in')){
    try{await getRedirectResult(auth)}catch{redirectProblem='Sign-in did not finish. Try again.'}
    sessionStorage.removeItem('exile-signing-in')
  }
  onAuthStateChanged(auth,user=>observer(user?.uid??null,redirectProblem))
  return {
    login(){
      if(redirect){
        sessionStorage.setItem('exile-signing-in','yes')
        return signInWithRedirect(auth,provider)
      }
      return signInWithPopup(auth,provider)
    },
    isSignedIn:uid=>auth.currentUser?.uid===uid,
    logout:()=>signOut(auth),
    listen(uid,path,fn,error){
      return onSnapshot(address(uid,path),{includeMetadataChanges:true},s=>{
        if(!s.metadata.hasPendingWrites)fn(s.data(),s.metadata.fromCache)
      },error)
    },
    async get(uid,path){
      const snap=await getDocFromServer(address(uid,path))
      return snap.exists()?snap.data():null
    },
    create(uid,id,body){
      return setDoc(address(uid,'commands/'+id),{...body,requestedAt:serverTimestamp()})
    }
  }
}
