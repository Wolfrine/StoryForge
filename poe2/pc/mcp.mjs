// Optional on-demand local MCP for trusted stdio clients under the pinned Windows account.
// Android and ChatGPT web use the existing authenticated PTI Apps connection directly.
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {z} from 'zod'
import {randomUUID} from 'node:crypto'
import {connect} from './account.mjs'
import {fail} from './runtime.mjs'
import {differences,issue,planValue} from '../shared.mjs'

const {root,db}=await connect('chat')
const server=new McpServer({name:'exile-ledger',version:'1.0.0'})
const id=z.string().regex(/^[a-f0-9]{24}$/)
const revision=z.string().regex(/^[a-f0-9]{32}$/)
const request=z.string().regex(/^[A-Za-z0-9_-]{12,80}$/)
const pair={characterId:id}
let reads=0,writes=0
async function get(path){
  if(++reads>600)throw fail('BUSY_LIMIT')
  const doc=await(path?db.doc(root.path+'/'+path):root).get()
  if(!doc.exists)throw fail('BUILD_UNAVAILABLE')
  return doc.data()
}
async function member(characterId){
  const data=await get()
  const row=data.roster.find(c=>c.id===characterId)
  if(!row)throw fail('INVALID_REQUEST')
  return {data,row}
}
function tool(name,description,schema,fn,write=false){
  server.registerTool('exile_'+name,{description,inputSchema:schema,annotations:{
    readOnlyHint:!write,destructiveHint:false,idempotentHint:!write,openWorldHint:write
  }},async input=>{
    try{
      const result=await fn(input)
      return {content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result}
    }catch(e){
      return {isError:true,content:[{type:'text',text:issue(e.code)}]}
    }
  })
}
async function queue(kind,params){
  const id=randomUUID()
  if(++writes>42)throw fail('BUSY_LIMIT')
  await root.collection('commands').doc(id).create({kind,state:'pending',...params})
  return {requestId:id,state:'pending',message:'Queued for the owner PC. Check exile_result for confirmation.'}
}
tool('roster','All confirmed and retained PoE2 characters across leagues. Distinguish exact names and current identities.',{},async()=>{
  const {roster,refresh,pc}=await get();return {roster,refresh,pc}
})
tool('freshness','Last complete read, current attempt, per-character errors, pending state and last PC contact. Times are Unix ms.',{},async()=>{
  const {roster,refresh,pc}=await get()
  return {refresh,pc,characters:roster.map(({id,name,error,checkedAt,updatedAt,missing})=>({id,name,error,checkedAt,updatedAt,missing}))}
})
tool('character','Gear, modifiers, skills and supports, tree, defence, damage assumptions, adjacent choices, and recommendations. Use roster IDs.',pair,async({characterId})=>{
  const {row,data}=await member(characterId)
  return {row,character:await get('characters/'+row.id),plan:data.plans[row.id]}
})
tool('insights','Power, limitations, tested changes, gear and the last check for one verified character.',pair,async({characterId})=>{
  const {row,data}=await member(characterId)
  const c=await get('characters/'+row.id)
  return {row,analysis:c.revision===row.revision?c.analysis||null:null,checks:data.events.flatMap(e=>e.results.filter(x=>x.id===row.id).map(x=>({...x,source:e.source}))).slice(0,2)}
})
tool('history','Recent successful and partial reads for a character, newest first. Distinguish manual, real and simulated sessions.',pair,async({characterId})=>{
  const {data,row}=await member(characterId)
  return {name:row.name,events:data.events.flatMap(({results,...event})=>results.filter(r=>r.id===row.id).map(r=>({...event,...r,runId:event.id})))}
})
tool('compare','Compare two specific successful session reads by runId, including XP, gear, passives, skill links and statistics.',{...pair,before:revision,after:revision},async({characterId,before,after})=>{
  const {row}=await member(characterId)
  const load=async run=>{
    const entry=await get('sessions/'+run)
    const r=entry.results.find(c=>c.id===row.id)
    if(!r?.revision||!revision.safeParse(r.revision).success)throw fail('INVALID_REQUEST')
    return {...await get('characters/'+row.id+'/versions/'+r.revision),at:r.at,experience:r.experience}
  }
  const [a,b]=await Promise.all([load(before),load(after)])
  return {name:row.name,before:a.at,after:b.at,changes:differences(a,b),assumptions:[a.assumptions,b.assumptions]}
})
tool('plans','Personalised next-run plans. A suggested plan remains a proposal until saved.',{},async()=>({plans:(await get()).plans}))
tool('refresh_all','Request one full live roster refresh only when requested. An acknowledgement is not a completed import.',{},async()=>queue('refresh',{}),true)
tool('save_plan','Save an ordered goal and priorities. Supply the current plan at value as base, or 0 if absent.',{
  ...pair,base:z.number().int().nonnegative(),goal:z.string().max(360),
  steps:z.array(z.object({text:z.string().min(1).max(240),done:z.boolean()})).max(12)
},async({characterId,base,...input})=>{
  const {data}=await member(characterId)
  if((data.plans[characterId]?.at||0)!==base)throw fail('PLAN_CONFLICT')
  const plan=planValue(input)
  if(!plan)throw fail('BAD_PLAN')
  return queue('plan',{characterId,base,plan})
},true)
tool('simulate','Ask PoB on the owner PC to evaluate one isolated item, socketed skill (zero-based index), or adjacent passive change. Never applies it.',{
  ...pair,revision,change:z.discriminatedUnion('kind',[
    z.object({kind:z.literal('item'),slot:z.string().max(50),text:z.string().min(1).max(12000)}),
    z.object({kind:z.literal('skill'),index:z.number().int().nonnegative(),gem:z.string().min(1).max(100)}),
    z.object({kind:z.literal('passive'),node:z.number().int().nonnegative(),remove:z.boolean()})
  ])
},async input=>{
  const {row}=await member(input.characterId)
  if(row.revision!==input.revision||row.missing)throw fail('STALE_BUILD')
  return queue('simulate',input)
},true)
tool('result','Read the private owner PC receipt for one previously submitted request.',{requestId:request},async({requestId})=>{
  const d=await get('commands/'+requestId)
  return d.state==='pending'?{kind:d.kind,state:d.state}:d
})
process.stdin.once('end',()=>void db.terminate())
await server.connect(new StdioServerTransport())
