// One-off operator import. Never run in response to a studio job.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {load,runtime} from './runtime.mjs'

const sharp=load('sharp')
const topics={
  botanical:['flower arrangement','flower study','vase of flowers','spring flowers','peonies','poppies','lilies','magnolia','palm','fern','morning glories','leaf'],
  plant:['irises','bamboo','lotus','orchids','reeds','chrysanthemum','grasses','plum blossoms'],
  space:['waterfall','mountains','waves','bridge','pine trees','cliffs','rapids','rocks'],
  craft:['basket','fan','lace','woven','pleated','geometric','screen','quilt'],
  light:['sunset','autumn','moonlight','sunrise','rain','snow','mist','fireworks']
}
async function read(url,max){
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!r.ok)throw Error('HTTP '+r.status)
  let size=0
  const chunks=[]
  for await(const data of r.body){
    if((size+=data.length)>max)throw Error('Too large')
    chunks.push(data)
  }
  return Buffer.concat(chunks)
}
async function search(topic){
  const url=new URL('https://openaccess-api.clevelandart.org/api/artworks/')
  url.search=new URLSearchParams({cc0:'1',has_image:'1',q:topic,limit:'80',
    fields:'id,title,share_license_status,accession_number,images,creators'})
  const {data}=JSON.parse(await read(url,3000000))
  return data.filter(d=>d.share_license_status==='CC0' && Number.isSafeInteger(d.id) &&
    d.title.toLowerCase().includes(topic) && d.title.length<100 &&
    /^[a-zA-Z0-9.-]+$/.test(d.accession_number) &&
    /^https:\/\/openaccess-cdn\.clevelandart\.org\/[\w.-]+\/[\w.-]+\.jpg$/.test(d.images?.web?.url))
}
if(process.platform==='win32'&&!/^H:/i.test(runtime))throw Error('Select the H: runtime')
const dir=join(runtime,'discovery')
await mkdir(dir,{recursive:true})
const catalog=process.argv.includes('--extend')?JSON.parse(await readFile(join(dir,'candidates.json'))):[]
const seen=new Set(catalog.map(row=>row.title+' '+row.creator))
const queue=Object.entries(topics).flatMap(([group,list])=>list.map(topic=>({group,topic})))
async function collect(){
  while(queue.length){
    const {group,topic}=queue.shift()
    if(catalog.some(a=>a.topic===topic))continue
    let count=0
    try{
      const rows=await search(topic)
      for(const d of rows.slice(0,15)){
        const creator=d.creators[0]?.description||''
        const key=d.title+' '+creator
        if(seen.has(key)||catalog.some(a=>a.id===d.id))continue
        seen.add(key)
        try{
          const image=d.images.web.url
          const bytes=await sharp(await read(image,4000000),{limitInputPixels:8000000})
            .resize(640,640,{fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer()
          const hash=createHash('sha256').update(bytes).digest('hex')
          await writeFile(join(dir,hash+'.webp'),bytes,{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e})
          catalog.push({id:d.id,group,topic,title:d.title,creator,license:'CC0',image,hash,
             url:'https://www.clevelandart.org/art/'+d.accession_number})
          if(++count===6)break
        }catch(e){console.warn(d.id,e.message)}
      }
    }catch(e){console.warn(topic,e.message)}
    console.log(topic,count)
  }
}
await Promise.all([collect(),collect(),collect()])
if(Object.keys(topics).some(k=>catalog.filter(a=>a.group===k).length<10))throw Error('Insufficient variety')
await writeFile(join(dir,'candidates.json'),JSON.stringify(catalog.sort((a,b)=>a.id-b.id),null,2))
console.log('Review candidates before adding IDs to the studio selection.')
