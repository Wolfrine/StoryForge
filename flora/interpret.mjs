import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {runtime} from './runtime.mjs'

// Cleveland Museum of Art accession records reviewed for visual relevance.
// Emergency fallback only, never the discovery universe.
const reviewed=new Set([
  93160,115635,146148,105793,137316,144631,93945,100880,104637,112481,163634,117780,
  127889,148039,161699,173164,294203,444766,108042,148317,164834,131673,134072,148698,
  173181,120225,540491,131335,149958,152419,132015,147906,148774,153663,126086,145426,
  152490,152495,159739,124335,126686,128861,687266,106968,140338,144648,130496,150710,
  160880,543409,142478,143751,148696,152438,123364,132048,679368,86399,152550,79573,
  86106,95097,140309,151970,100953,103244,103360,122732,153597,108957,109590,142659,
  152825,157083,143477,103266,160136,171408,157548,711648,135333,149612,156897,159285,
  399967,143602,146712,149097,150986,170140,359246,142640,143776,149955,161326,
  114506,115067,120461,130391,132840,132875,133041,136510,139893,140096,142728,142731,
  142732,142734,142737,144595,154136,154193,155385,155624,157153,522611,678537,679346,680130
])
const dir=join(runtime,'discovery')
const digest=b=>createHash('sha256').update(b).digest('hex')
export async function collection(){
  const rows=JSON.parse(await readFile(join(dir,'candidates.json'),'utf8'))
  const images=[]
  for(const row of rows){
    if(!reviewed.has(row.id)||row.license!=='CC0'||!/^[a-f0-9]{64}$/.test(row.hash)||
       !/^https:\/\/www\.clevelandart\.org\/art\/[\w.-]+$/.test(row.url))continue
    try{
      const bytes=await readFile(join(dir,row.hash+'.webp'))
      if(digest(bytes)===row.hash)images.push({...row,group:row.group==='botanical'?'plant':row.group,bytes})
    }catch(e){if(e.code!=='ENOENT')throw e}
  }
  return images
}
