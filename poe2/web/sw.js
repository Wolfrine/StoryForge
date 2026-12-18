// Exact public assets only. Never cache auth, Firebase data, commands or links from the ledger.
const prefix='lumio-exile-shell-'
const version=prefix+'__VERSION__'
const files=__FILES__
const origin=self.location.origin, base='/poe2/'
const urls=new Set(files.map(f=>base+f))
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(version)
  await Promise.all(files.map(async file=>{
    const path=base+file
    const response=await fetch(path,{cache:'no-store',credentials:'omit',redirect:'error'})
    if(!response.ok||response.type!=='basic'||(file!=='index.html'&&response.headers.get('content-type')?.includes('text/html')))throw Error('Incomplete Exile Ledger release')
    await cache.put(path,response)
  }))
  if(!self.registration.active)await self.skipWaiting()
})()))
self.addEventListener('message',e=>{
  if(e.data?.type==='activate-exile-update'&&e.source?.url?.startsWith(origin+base))e.waitUntil(self.skipWaiting())
})
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==version)await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url)
  if(r.method!=='GET'||u.origin!==origin||!u.pathname.startsWith(base)||r.headers.has('authorization'))return
  const path=r.mode==='navigate'?base+'index.html':u.pathname
  if(!urls.has(path))return
  e.respondWith((async()=>{
    const cache=await caches.open(version)
    const cached=await cache.match(path)
    if(cached)return cached
    return fetch(path,{cache:'no-store',credentials:'omit',redirect:'error'})
  })())
})
