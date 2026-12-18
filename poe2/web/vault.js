// An approved read is cached only for this Firebase user on this device. The key cannot be
// exported and never leaves the browser. Sign-out removes both it and all encrypted content.
export const vaultLifetime=7*86400000
const dbName='lumio-exile-ledger-v1'
let opening, writes=Promise.resolve(), generation=0
const encoder=new TextEncoder()
async function disk(op){
  const db=await (opening??=new Promise((resolve,reject)=>{
    const request=indexedDB.open(dbName,1)
    request.onupgradeneeded=()=>request.result.createObjectStore('private')
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  }))
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('private','readwrite'),result=op(tx.objectStore('private'))
    tx.oncomplete=()=>resolve(result?.result)
    tx.onabort=()=>reject(tx.error)
    tx.onerror=()=>reject(tx.error)
  })
}
const enqueue=fn=>writes=writes.catch(()=>{}).then(fn)
export function clearVault(){
  generation++
  return enqueue(()=>disk(store=>store.clear()))
}
export function restore(uid){
  return enqueue(async()=>{
    const record=await disk(store=>store.get('sealed'))
    if(!record)return null
    if(!Number.isSafeInteger(record.validatedAt)||Date.now()-record.validatedAt>=vaultLifetime||Date.now()<record.validatedAt-60000){
      await disk(store=>store.clear())
      return null
    }
    const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:encoder.encode(uid+'/'+record.validatedAt)},record.key,record.data)
    const cached=JSON.parse(new TextDecoder().decode(data))
    if(cached.validatedAt!==record.validatedAt)return null
    return cached
  })
}
export function persist(uid,cache){
  const expected=generation
  const plaintext=encoder.encode(JSON.stringify(cache))
  const validatedAt=cache.validatedAt
  return enqueue(async()=>{
    if(!uid||expected!==generation||!validatedAt)return
    const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(uid+'/'+validatedAt)},key,plaintext)
    if(expected!==generation)return
    await disk(store=>store.put({iv,data,key,validatedAt},'sealed'))
    return expected===generation
  })
}
