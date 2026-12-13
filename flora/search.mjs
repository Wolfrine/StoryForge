import {readFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {createHash} from 'node:crypto'
import {load} from './runtime.mjs'

const sharp=load('sharp')
const dictionary=new Set((await readFile(join(dirname(load.resolve('word-list')),'words.txt'),'utf8')).split(/\r?\n/))
const agent='FloraAtelier/1.0 (https://flora-atelier.web.app)'
const plain=s=>String(s||'').replace(/<[^>]*>|&\w+;/g,' ').replace(/\s+/g,' ').trim().slice(0,120)
const hash=b=>createHash('sha256').update(b).digest('hex')

// Network boundary. Never forward artist text, URLs, ids, captions, personal names,
// locations or photographs. Admit only short generic dictionary search terms.
export function publicTerm(s){
 if(typeof s!=='string'||!/^[a-z]{3,20}( [a-z]{3,20})?$/.test(s))return ''
 if(!s.split(' ').every(w=>dictionary.has(w)))return ''
 if(/\b(address|account|password|secret|email|phone|login|private|nude|naked|person|people|children|child|portrait|identity|contact|code|pin|credit|token|bank)\b/.test(s))return ''
 return s
}
async function read(url,limit,signal){
 const r=await fetch(url,{redirect:'error',headers:{'User-Agent':agent},signal:AbortSignal.any([signal,AbortSignal.timeout(8500)])})
 if(!r.ok){await r.body?.cancel();throw Error('HTTP '+r.status)}
 let length=0
 const chunks=[]
 for await(const b of r.body){
   if((length+=b.length)>limit)throw Error('Oversize')
   chunks.push(b)
 }
 return Buffer.concat(chunks)
}
const get=async(base,params,signal)=>JSON.parse(await read(base+'?'+new URLSearchParams(params),2500000,signal))
const sources={
 async plant(term,signal){
  const res=await get('https://api.inaturalist.org/v1/observations',{
    taxon_name:term,iconic_taxa:'Plantae',photos:'true',photo_license:'cc0',per_page:15,order_by:'votes'
  },signal)
  const out=[]
  for(const row of res.results){
   const pic=row.photos?.find(p=>p.license_code==='cc0'&&!p.hidden&&!p.flags?.length&&
     /^https:\/\/inaturalist-open-data\.s3\.amazonaws\.com\/photos\/\d+\/square\.(jpg|jpeg|png)$/i.test(p.url))
   if(!pic||!Number.isSafeInteger(pic.id)||row.taxon?.iconic_taxon_name!=='Plantae')continue
   out.push({id:'inat-'+pic.id,site:'iNaturalist',title:plain(row.taxon.name),creator:plain(row.user?.login),
    url:'https://www.inaturalist.org/photos/'+pic.id,image:pic.url.replace('/square.','/medium.')})
  }
  return out
 },
 async phenomenon(term,signal){
  const res=await get('https://commons.wikimedia.org/w/api.php',{
   action:'query',format:'json',generator:'search',gsrsearch:term+' haswbstatement:P275=Q6938433',
   gsrnamespace:6,gsrlimit:12,prop:'imageinfo',iiprop:'url|extmetadata|mime',
   iiextmetadatafilter:'LicenseShortName|Artist|LicenseUrl',iiurlwidth:500
  },signal)
  const out=[]
  for(const page of Object.values(res.query?.pages||{}).sort((a,b)=>a.index-b.index)){
   const info=page.imageinfo?.[0],meta=info?.extmetadata
   if(!Number.isSafeInteger(page.pageid)||meta?.LicenseShortName?.value!=='CC0'||
      !/^image\/(jpeg|png|webp)$/.test(info?.mime)||
      !/^https:\/\/(thumb|upload)\.wikimedia\.org\/wikipedia\/commons\/thumb\//.test(info.thumburl))continue
   out.push({id:'commons-'+page.pageid,site:'Wikimedia Commons',title:plain(page.title.slice(5).replace(/\.\w+$/,'')),
     creator:plain(meta.Artist?.value),url:'https://commons.wikimedia.org/?curid='+page.pageid,image:info.thumburl})
  }
  return out
 },
 async art(term,signal){
  const res=await get('https://openaccess-api.clevelandart.org/api/artworks/',{
    cc0:1,has_image:1,q:term,limit:30,fields:'id,title,share_license_status,accession_number,images,creators'
  },signal)
  return res.data.filter(d=>d.share_license_status==='CC0'&&Number.isSafeInteger(d.id)&&
   /^[\w.-]+$/.test(d.accession_number)&&/^https:\/\/openaccess-cdn\.clevelandart\.org\/[\w.-]+\/[\w.-]+\.jpg$/.test(d.images?.web?.url))
   .map(d=>({id:d.id,site:'Cleveland Museum of Art',title:plain(d.title),creator:plain(d.creators?.[0]?.description),
     url:'https://www.clevelandart.org/art/'+d.accession_number,image:d.images.web.url}))
 }
}
async function picture(row,signal){
 const bytes=await sharp(await read(row.image,4000000,signal),{limitInputPixels:10000000})
   .rotate().resize(720,720,{fit:'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer()
 return {...row,bytes,hash:hash(bytes),license:'CC0'}
}

export async function discover(queries,library,avoid,seed){
 const signal=AbortSignal.timeout(39000)
 const searches=[],seen=new Set(avoid),used=new Set()
 // Serial per service. Vary the shortlist even when two requests yield the same keywords.
 const groups=await Promise.all(Object.entries(sources).map(async([key,search])=>{
  const terms=[...new Set(queries.map(q=>publicTerm(q[key])).filter(Boolean))].slice(0,4)
  const found=[]
  for(const term of terms){
   if(signal.aborted)break
   const record={key,term,available:0,loaded:0}
   searches.push(record)
   try{
    const rows=await search(term,signal)
    record.available=rows.length
    const rank=r=>hash(seed+String(r.id))
    const top=rows.slice(0,9).sort((a,b)=>rank(a).localeCompare(rank(b)))
    // Retain the leading relevance hit as well as a sample.
    for(const row of [rows[0],...top].filter(Boolean).slice(0,6)){
     if(signal.aborted||record.loaded>=Math.max(2,Math.ceil(6/terms.length)))break
     if(seen.has(row.id)||/\b(nude|naked|erotic|porn|portrait|child|human|figure of|madonna)\b/i.test(row.title))continue
     seen.add(row.id)
     try{
      const ref=await picture({...row,term},signal)
      if(used.has(ref.hash))continue
      used.add(ref.hash)
      found.push(ref)
      record.loaded++
     }catch(e){record.imageError=e.message.startsWith('HTTP')?e.message:'Unavailable'}
    }
   }catch(e){record.error=e.message.startsWith('HTTP')?e.message:'Unavailable'}
  }
  return found
 }))
 const refs=groups.flat()
 const live=refs.length
 if(live<2*queries.length){
   const keywords=searches.flatMap(s=>s.term.split(' '))
   const rank=r=>[keywords.some(w=>r.title.toLowerCase().includes(w))?'0':'1',hash(seed+String(r.id))].join('')
   for(const r of library.filter(r=>!seen.has(r.id)).sort((a,b)=>rank(a).localeCompare(rank(b)))){
    if(refs.length>=Math.max(8,2*queries.length))break
    refs.push({...r,site:'Cleveland Museum of Art',offline:true})
   }
 }
 return {refs,searches,live}
}
