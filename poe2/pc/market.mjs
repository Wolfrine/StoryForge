// This worker is the sole proxy. Only public league IDs and market categories
// leave the machine. Never submit a character, item, profile or search query.
import {join} from 'node:path'
import {read,save,sha,wait} from './runtime.mjs'
import {dataDir} from './source.mjs'
const root='https://poe.ninja/poe2/api/economy/'
const hour=3600000, memory=new Map()
const contact='LumioForge-ExileLedger/2.0 (+https://lumio-forge.firebaseapp.com/poe2/)'
async function cached(key,url,transform){
  const file=join(dataDir,'prices',sha(key)+'.json')
  const prev=read(file)
  if(prev?.at>Date.now()-hour)return prev
  try{
    const headers={'User-Agent':contact,'Accept':'application/json'}
    if(prev?.etag)headers['If-None-Match']=prev.etag
    const r=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(9500)})
    if(r.status!==304&&!r.ok)throw Error('Market unavailable')
    const data=r.status===304?prev.data:transform(await r.json())
    if(!data)throw Error('Empty market')
    const row={at:Date.now(),etag:r.headers.get('etag')||prev?.etag,data}
    save(file,row)
    return row
  }catch{return prev?.at>Date.now()-24*hour?{...prev,stale:true}:null}
}
function shared(key,fn){
  const x=memory.get(key)
  if(x?.until>Date.now())return x.promise
  const promise=fn().catch(()=>null)
  memory.set(key,{promise,until:Date.now()+15*60000})
  return promise
}
export function prices(league){
  return shared('public/'+league,async()=>{
    const leagues=await shared('leagues',()=>cached('leagues',root+'leagues',v=>Array.isArray(v)&&v.length?v.map(x=>x.id):null))
    if(!leagues?.data.includes(league))return null
    const stamp=(Math.floor(Date.now()/hour)-2)*3600
    const exchange=await shared('currency',()=>cached('currency','https://web.poecdn.com/api/currency-exchange/poe2/'+stamp,d=>{
      const rates=[]
      const divine='Metadata/Items/Currency/CurrencyModValues'
      const exalt='Metadata/Items/Currency/CurrencyAddModToRare'
      for(const {volume_traded:v,league} of d.markets||[])if(v?.[divine]>0&&v[exalt]>0)
        rates.push({league,exPerDiv:v[exalt]/v[divine],hour:stamp*1000})
      return rates.length?rates:null
    }))
    const items=[],times=[],categories=[]
    let stale=false
    for(const kind of ['UniqueAccessories','UniqueArmours','UniqueWeapons']){
      const q=new URLSearchParams({league,type:kind})
      const row=await cached('prices/'+q,root+'stash/current/item/overview?'+q,d=>{
        if(!Array.isArray(d.lines)||!d.lines.length||!d.core?.primary)return null
        return d.lines.filter(v=>v?.name&&!v.corrupted&&v.listingCount>0&&v.primaryValue>0).map(v=>({
          name:v.name,base:v.baseType,amount:v.primaryValue,unit:d.core.primary,count:v.listingCount,variant:v.variant,
          level:v.levelRequired,slug:/^[a-z0-9-]+$/.test(v.detailsId)?v.detailsId:null
        }))
      })
      if(row){times.push(row.at);categories.push(kind);items.push(...row.data);stale ||= !!row.stale}
      await wait(220)
    }
    return {items,at:times.length?Math.min(...times):null,categories,stale,rate:exchange?.data.find(x=>x.league===league)}
  })
}
export function priceOf(item,market,level){
  const hits=market?.items.filter(p=>p.name===item.name&&p.base===item.base&&(!(p.level>0)||p.level<=level))||[]
  if(!hits.length)return
  const p=hits.sort((a,b)=>b.count-a.count)[0]
  const rate=market.rate?.exPerDiv
  return {amount:p.amount,unit:p.unit,count:p.count,variant:p.variant,variants:hits.length,
    ex:p.unit==='exalted'?p.amount:p.unit==='divine'&&rate?Number((p.amount*rate).toFixed(3)):null}
}
