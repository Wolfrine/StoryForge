import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {sha,read,save,fail} from './runtime.mjs'
import {dataDir,list} from './source.mjs'
import {loadBuild,atlas} from './character.mjs'
import {calculate} from './engine.mjs'
import {prices,priceOf} from './market.mjs'
const version=sha(readFileSync(new URL('insight.lua',import.meta.url))).slice(0,14)+'-1'
const clean=x=>String(x??'').replace(/\^x[0-9a-f]{6}|\^\d/ig,'').replace(/\[(?:[^\[\]|]*\|)?([^\[\]]+)\]/g,'$1').trim()
const round=v=>Math.round(v*1000)/1000
function classOverrides(info,tree){
  const generic=new Map(tree.nodes.map(node=>[node.id,node]))
  const overrides=[]
  for(const node of list(info)){
    const base=generic.get(node.id)
    if(!base)continue
    const name=clean(node.name), stats=list(node.stats).map(clean)
    if(name!==base.name||stats.length!==base.stats.length||stats.some((s,i)=>s!==base.stats[i]))
      overrides.push({id:node.id,name,stats})
  }
  return overrides
}
function buildReport(c,stored,market){
  const {raw:r,at,questStats}=stored
  const metric=r.base.hit>0?'hit':'dps', start=r.base[metric]
  const delta=x=>x?.[metric]!=null&&start>0?round((x[metric]/start-1)*100):null
  const compare=x=>({...x,gain:delta(x.after),perPoint:round(delta(x.after)/(x.points||1))})
  const sort=(a,b)=>b.gain-a.gain
  const ranked=a=>list(a).filter(x=>x.after&&!x.after.block&&delta(x.after)>0).map(compare).sort(sort)
  const paths=ranked(r.paths).sort((a,b)=>b.perPoint-a.perPoint||sort(a,b)).slice(0,10)
  const supports=ranked(r.supports).slice(0,10)
  const distinct=new Set()
  const craft=ranked(r.craft).filter(x=>{
    const key=x.slot+'|'+x.example
    if(distinct.has(key))return false
    distinct.add(key)
    return true
  }).slice(0,8)
  const uniques=ranked(r.uniques).map(x=>({...x,price:priceOf(x,market,c.level)}))
  const values=uniques.filter(x=>x.price?.count>=3&&x.price.amount>0&&x.price.variants===1&&x.price.unit==='divine')
    .sort((a,b)=>b.gain/b.price.amount-a.gain/a.price.amount)
  const keep=[...new Set([...uniques.slice(0,6),...values.slice(0,4)])]
  const skills=list(r.skills).map(x=>({...x,name:c.skills.find(s=>s.group===x.group)?.name||'Skill group '+x.group}))
  const effects=x=>({...x,line:clean(x.line||x.name),loss:delta(x.without)==null?null:-delta(x.without)})
  const issues=Object.keys(r.errors||{}).filter(k=>r.errors[k])
  const primary=c.skills.find(s=>s.main)||c.skills.find(s=>s.name===c.stats.mainSkill)
  const warnings=[...c.warnings]
  if(primary?.granted)warnings.push(primary.slot+' grants '+primary.name+'. Keep this skill when comparing weapons.')
  if(r.base.block)warnings.push(r.base.block)
  if(r.base.crit===0&&primary?.supports.some(x=>x.enabled&&x.name==='Controlled Destruction'))
    warnings.push('Controlled Destruction prevents critical hits on '+primary.name+'.')
  const target=({None:'Normal enemy',Boss:'Standard Boss',Pinnacle:'Guardian/Pinnacle Boss',Uber:'Uber Pinnacle Boss'})[r.target]||'Saved PoB target'
  return {version,revision:c.revision,at,metric,skill:c.stats.mainSkill,group:r.mainGroup,target,base:r.base,boss:r.boss,skills,
    links:list(r.supports).filter(x=>x.without).map(effects),lines:list(r.lines).map(effects).slice(0,180),
    paths,supports,craft,uniques:keep,bestValue:values[0]?.name,questStats,warnings:[...new Set(warnings)],
    passiveOverrides:r.passiveOverrides||[],
    tests:r.tests,counts:{items:r.uniqueChecks||0,craft:r.craftChecks||0,gems:r.gemChecks||0},incomplete:issues,errors:r.errors,
    market:{at:market?.at||null,stale:!!market?.stale,rate:market?.rate,categories:market?.categories||[]},
    assumptions:['Ranked within tested changes for the selected skill. Hit is average damage on a connecting hit. Attack estimates use the indicated hand.',
      'Baseline and gains use '+target+'. Standard Boss is a separate PoB configuration. Enemy life, phasing, overlap, buffs and actual play are unknown.',
      'A higher average hit does not guarantee a kill. Supports without a replacement require an open socket. Check support tier access and resource costs.',
      'Paths include travel. Check available points, attribute choices, socket availability and support requirements.',
      'Craft lines model a single upper roll with positive spawn weight. Confirm open affixes and mod groups. Normal bases need upgrading. Cost and roll odds are unknown.',
      'PoB unique rolls and league price estimates can differ from listings. Switching the source of the selected skill is excluded.']}
}
export async function analyse(c){
  const file=join(dataDir,'analysis',c.id,c.revision+'.json')
  const build=loadBuild(c.id,c.revision)
  let saved=read(file)
  const market=prices(c.league)
  if(saved?.version!==version||saved?.xmlHash!==build.xmlHash){
    const raw=await calculate('lab',{tree:c.treeVersion,xml:build.xml,analysis:true})
    if(!raw?.base||!Number.isFinite(raw.tests)||!raw.tests||!c.skills.some(g=>g.group===raw.mainGroup&&g.name===c.stats.mainSkill))
      throw fail('INVALID_ANALYSIS')
    if(c.stats.hit>0&&(!raw.base.hit||Math.abs(raw.base.hit-c.stats.hit)>Math.max(.01,c.stats.hit*.001)))throw fail('BASELINE_CHANGED')
    if(loadBuild(c.id,c.revision).xmlHash!==build.xmlHash)throw fail('COPY_CHANGED')
    if(!list(raw.passiveInfo).length)throw fail('MISSING_PASSIVE_INFO')
    raw.passiveOverrides=classOverrides(raw.passiveInfo,await atlas(c.treeVersion))
    delete raw.passiveInfo
    saved={version,raw,at:Date.now(),xmlHash:build.xmlHash,questStats:list(build.sourcePassives?.quest_stats).map(clean)}
    save(file,saved)
  }
  return buildReport(c,saved,await market)
}
export function summary(c){
  const a=c.analysis
  const top=[...(a?.paths||[]),...(a?.supports||[])].sort((x,y)=>y.gain-x.gain)[0]
  return {skill:c.stats.mainSkill,hit:a?.base?.hit??c.stats.hit,dps:a?.base?.dps??c.stats.dps,crit:a?.base?.crit??c.stats.crit,
    best:top?{name:top.name,gain:top.gain,metric:a.metric}:null,issues:a?.warnings?.length??c.warnings.length}
}
