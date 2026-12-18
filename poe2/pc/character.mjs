import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {sha,atomic,save,read,home,fail} from './runtime.mjs'
import {dataDir,hash,list} from './source.mjs'
import {calculate} from './engine.mjs'

const currentTree='1_0'
const legacyTrees=['0_5','0_4','0_3','0_2','0_1']
const clean=s=>String(s??'').replace(/\^x[0-9a-f]{6}|\^\d/ig,'').replace(/\[(?:[^\[\]|]*\|)?([^\[\]]+)\]/g,'$1').trim()
const num=n=>Number.isFinite(n)?Math.round(n*1000)/1000:null
const sortById=(a,b)=>a.id-b.id
const same=(a,b)=>hash(a)===hash(b)
export const pack=v=>JSON.parse(JSON.stringify(v))
// Analytics is downstream of import. The dispatch hook must not turn an
// unchanged character into a new equipment revision.
const importer=readFileSync(new URL('model.lua',import.meta.url),'utf8')
  .replace(/    if args\.analysis then\r?\n[^\n]+\n    end\r?\n/,'')
  // The Lab-only quality correction never executes in the import path.
  .replace(/      main\.defaultItemQuality=util\.new\('Item',change\.text\)\.quality or 0\r?\n/,'')
export const modelVersion=sha(importer).slice(0,12)+'-3'
export const snapshotPath=(id,rev)=>join(dataDir,'builds',id,rev+'.json')
export function loadBuild(id,revision){
  if(!/^[0-9a-f]{24}$/.test(id)||!/^[a-f0-9]{32}$/.test(revision))throw fail('BAD_CHARACTER')
  const saved=read(snapshotPath(id,revision))
  if(!saved||id!==saved.snapshot?.id||revision!==saved.snapshot?.revision) throw fail('BUILD_UNAVAILABLE')
  const xml=readFileSync(snapshotPath(id,revision).replace(/\.json$/,'.xml'),'utf8')
  if(!xml||sha(xml)!==saved.xmlHash)throw fail('COPY_CHANGED')
  // Early confirmed copies stored this native value in the assumptions line.
  const set=saved.snapshot.assumptions[0].match(/weapon set (\d+)/i)
  if(set&&!saved.snapshot.weaponSet)saved.snapshot.weaponSet=Number(set[1])
  return {...saved,xml}
}
export async function atlas(tree){
  if(![currentTree,...legacyTrees].includes(tree))throw fail('NO_TREE')
  const dest=join(home,'atlas',modelVersion,tree+'.json')
  let cat=read(dest)
  if(!cat) {
    const raw=await calculate('catalog',{tree})
    if(raw.tree!==tree||!raw.nodes?.length||!raw.gems?.length)throw fail('NO_TREE')
    cat={tree,nodes:raw.nodes.map(n=>({...n,name:clean(n.name),stats:list(n.stats).map(clean),links:list(n.links).map(Number)})),gems:raw.gems}
    save(dest,cat)
  }
  return cat
}
export function statsFor(o){
  const s=o.stats
  return {life:num(s.Life),mana:num(s.Mana),es:num(s.EnergyShield),spirit:num(s.Spirit),freeSpirit:num(s.SpiritUnreserved),
    armour:num(s.Armour),evasion:num(s.Evasion),fire:num(s.FireResist),cold:num(s.ColdResist),
    lightning:num(s.LightningResist),chaos:num(s.ChaosResist),dps:num(s.CombinedDPS??s.TotalDPS),
    mainSkill:o.mainSkill||'No active skill',crit:num(s.CritChance),block:num(s.BlockChance),speed:num(s.Speed),
    hit:num(s.AverageHit),hitChance:num(s.HitChance),effectiveHP:num(s.TotalEHP),dot:num(s.TotalDotDPS)}
}
function gear(o){
  return list(o.items).map(item=>({
    slot:item.slot,name:item.name||item.base,base:item.base,rarity:item.rarity,type:item.type,
    ...(item.active==null?{}:{active:item.active}),level:item.itemLevel,quality:item.quality,
    mods:[...list(item.enchants),...list(item.implicits),...list(item.runes),...list(item.explicits)].map(clean),
    text:(item.text||'').split(/\r?\n/).filter(x=>!/^(Unique ID|Source|Creator|Note):/i.test(x)).join('\n'),
    unsupported:list(item.unsupported).map(clean)
  }))
}
function gems(o){
  return list(o.skills).map(g=>{
    const [primary,...other]=list(g.gems)
    const item=g.source?.startsWith('Item:')
    return {name:primary?.name||list(g.activeSkills)[0]||g.displayLabel||'Unmodelled skill',level:primary?.level||1,
      quality:primary?.quality||0,group:g.group,enabled:g.enabled!==false&&primary?.enabled!==false,
      main:g.main,source:item?g.source.replace(/^Item:\d+:/,''):g.source,granted:!!item,slot:g.slot,
      supports:other.map(s=>({name:s.name,level:s.level||1,quality:s.quality||0,enabled:s.enabled!==false,triggered:!s.support}))}
  })
}
function treeDetails(o){
  return list(o.nodes).map(n=>({id:n.id,name:clean(n.name),stats:list(n.stats).map(clean),set:n.set||0})).sort(sortById)
}
function warnings(o,items){
  const result=list(o.notices).map(clean)
  if(o.treeVersion!==currentTree)result.push('Historical '+o.treeVersion.replace('_','.')+' tree. Current PoB gem and item rules may differ from legacy gameplay.')
  for(const item of items) if(item.unsupported.length)result.push(item.name+' · PoB does not fully model '+item.unsupported.join(', ')+'.')
  if(o.warnings>list(o.notices).length)result.push('Additional warnings in PoB. Check viability before committing.')
  return result
}
function assumptions(o){
  const s=statsFor(o)
  return [
    'PoB Community PoE2 0.26.0 · tree '+o.treeVersion.replace('_','.')+' · weapon set '+o.weaponSet+'.',
    s.mainSkill+' · '+(o.stats.CombinedDPS!=null?'combined DPS':'total DPS')+' for the selected group against PoB’s default target. Buffs and skill uptime use imported defaults. No combat log.',
    'Estimated '+o.act+' · '+o.penalty+'% elemental resistance penalty. PoB infers progress from level and allocations. Only source-confirmed rewards are included.',
    'GGG does not report the active rotation or all quest choices. Item-granted and swap skills are listed separately.'
  ]
}
const ascendancyMaps=new Map()
function verifyClass(c,tree,base,ascendancy){
  if(c.class===base&&!ascendancy)return
  if(c.class===ascendancy&&ascendancy)return
  if(![currentTree,...legacyTrees].includes(tree))throw fail('NO_TREE')
  if(!ascendancyMaps.has(tree)){
    const source=readFileSync(join(home,'engine','TreeData',tree,'tree.lua'),'utf8')
    const entries=source.matchAll(/internalId="([^"]+)",\s*name="([^"]+)"/g)
    ascendancyMaps.set(tree,new Map([...entries].map(m=>[m[1],m[2]])))
  }
  if(!ascendancy||ascendancyMaps.get(tree).get(c.class)!==ascendancy)throw fail('IDENTITY_CHANGED')
}
function validateSource(c,o){
  verifyClass(c,o.treeVersion,o.class,o.ascendancy)
  if(o.level!==c.level||!o.class||!o.xml?.includes('<PathOfBuilding2')||!Number.isFinite(o.stats?.Life))throw fail('MODEL_INVALID')
  if(o.name!==c.name)throw fail('IDENTITY_CHANGED')
  const ids=new Set(list(o.nodes).map(n=>n.id))
  const flags=list(o.questFlags)
  for(const id of list(c.passives.hashes)){
    if(!ids.has(id)&&!(id===34570&&flags.includes(34570)&&list(o.quests).some(q=>q.includes('+10% to Cold Resistance'))))throw fail('IMPORT_PASSIVE')
  }
  for(const [id,choice] of Object.entries(c.passives.skill_overrides||{})){
    const actual=list(o.nodes).find(n=>n.id===Number(id))
    if(!actual||clean(actual.name)!==clean(choice.name))throw fail('IMPORT_CHOICE')
  }
  for(const group of list(c.passives.specialisations))for(const id of list(group))if(!ids.has(id))throw fail('IMPORT_SPECIALISATION')
  const expected=[...list(c.equipment),...list(c.jewels)].filter(it=>it.inventoryId!=='Chakra')
  if(list(o.items).length!==expected.length)throw fail('IMPORT_ITEM')
  return validateSkills(c,o)
}
// PoB CalcSetup regenerates default attacks at the highest level allowed by
// character level. A buckler Parry and a dual-sword Parry share a display name.
function bucklerGrant(c,skill,g){
  if(g.source!=='Default Attack'||g.gems[0]?.id!=='Metadata/Items/Gem/SkillGemParry')return false
  const slot=({'Weapon 2':'Offhand','Weapon 2 Swap':'Offhand2'})[g.slot]
  return !!slot&&list(c.equipment).some(item=>item.inventoryId===slot&&
    /(?:Buckler|Targe)$/.test(item.baseType)&&list(item.grantedSkills).some(grant=>
      list(grant.values).some(value=>value[0]===skill.baseType)))
}
function parryLevel(level){
  const data=readFileSync(join(home,'engine','Data','Skills','other.lua'),'utf8')
  const levels=data.split('skills["ParryPlayer"] = {')[1]?.split('levels = {')[1]?.split('\n\t}')[0]
  const entries=[...(levels||'').matchAll(/\[(\d+)\] = \{[^\n]*?levelRequirement = (\d+),/g)]
  return entries.reduce((best,[,rank,required])=>Number(required)<=level?Math.max(best,Number(rank)):best,0)
}
function validateSkills(c,o){
  const remaining=[...list(o.skills)],grants=[]
  for(const skill of list(c.skills)){
    const expected=[skill,...list(skill.socketedItems)]
    const buckler=skill.baseType==='Parry'&&skill.gemSkill?.endsWith('/HuntressBucklerParry.png')
    const lvl=s=>parseInt(list(s.properties).find(p=>p.name==='Level')?.values?.[0]?.[0],10)
    const match=remaining.findIndex(g=>list(g.gems).length===expected.length&&expected.every((s,i)=>{
      const gem=g.gems[i]
      if(!gem||gem.error||gem.calculationStatus||![s.baseType,s.typeLine].some(v=>v&&clean(v)===clean(gem.name)))return false
      if(i===0&&buckler){
        if(!bucklerGrant(c,skill,g)||!(lvl(s)>0))return false
        return lvl(s)===gem.level||lvl(s)===1&&gem.level===parryLevel(c.level)
      }
      return !Number.isFinite(lvl(s))||lvl(s)===gem.level
    }))
    if(match<0)throw fail('IMPORT_SKILL')
    const [group]=remaining.splice(match,1)
    if(buckler)grants.push({group:group.group,slot:group.slot,level:lvl(skill),modelLevel:group.gems[0].level})
  }
  return grants
}
export function suggest(c){
  const result=[],s=c.stats, skills=c.skills, main=skills.find(g=>g.main)||skills.find(g=>g.name===s.mainSkill)
  const add=(title,detail)=>result.push({title,detail})
  if(s.freeSpirit<0)add('Resolve the Spirit deficit first','PoB shows '+s.freeSpirit+' unreserved Spirit. Review persistent effects and active weapon set before trusting the damage comparison.')
  const [weak,value]=['fire','cold','lightning'].map(k=>[k,s[k]]).filter(([,v])=>v!=null).sort((a,b)=>a[1]-b[1])[0]||[]
  const slot=c.items.filter(i=>['Ring 1','Ring 2','Belt','Boots','Helmet'].includes(i.slot))
    .sort((a,b)=>a.mods.length-b.mods.length)[0]
  const open=['Ring 1','Ring 2','Amulet','Helmet','Belt'].find(k=>!c.items.some(i=>i.slot===k))
  if(value<75&&weak&&open)add('Fill '+open+' for '+weak+' resistance',open+' is empty. Look for life and '+weak+' resistance on the next drop. Your baseline is '+value+'% '+weak+' and '+s.life+' Life.')
  else if(value<75&&weak&&slot)add('Lift '+weak+' resistance from '+value+'%',slot.name+' has '+(slot.mods.length||'no')+' listed modifier'+(slot.mods.length===1?'':'s')+'. Try a drop with '+weak+' resistance in the '+slot.slot+' slot in the Lab. Check life and the other resistances before swapping.')
  if(main?.granted)add('Keep access to '+main.name,main.source+' grants your selected skill. Check the lost skills in Build Lab before changing '+main.slot+' and keep a socketed alternative ready.')
  const socketed=skills.filter(k=>!k.source&&k.enabled).sort((a,b)=>b.supports.length-a.supports.length)
  const candidate=socketed[0]
  if(candidate)add('Test '+candidate.name+' on the next pack', 'Level '+candidate.level+' · '+(candidate.supports.length?candidate.supports.map(g=>g.name).join(' + '):'no linked supports')+'. Compare clear speed and mana use before spending currency on another link.')
  if(s.life!=null)add('Check the defensive trade-off','Use '+s.life+' Life and '+s.es+' Energy Shield as your baseline. Compare the next armour drop with your current '+(c.items.find(i=>i.slot==='Body Armour')?.name||'chest item')+' before equipping.')
  return result.slice(0,4)
}
export function proposedPlan(c){
  const advice=suggest(c),main=c.stats.mainSkill
  const steps=advice.slice(0,3).map(({title,detail})=>({
    text:(detail.length>175?title:detail).slice(0,240),done:false
  }))
  return {goal:((advice[0]?.title||'Review defences')+' and check '+main+' on the next pack.').slice(0,360),
    steps,suggested:true,at:0,revision:c.revision}
}
async function importCompatible(c,preferred){
  // The API does not provide a tree version. A prior exact match can be reused for the same allocation.
  const options=[...new Set([preferred,currentTree,...(c.league==='Early Access'?legacyTrees:[])].filter(Boolean))]
  let last
  for(const tree of options){
    try{
      if(tree!==currentTree){
        const cat=await atlas(tree), ids=new Set(cat.nodes.map(n=>n.id))
        if(list(c.passives.hashes).some(n=>!ids.has(n)&&n!==34570))continue
      }
      const o=await calculate('model',{tree,character:c})
      o.grants=validateSource(c,o)
      return o
    }catch(e){
      if(!['IMPORT_PASSIVE','IMPORT_CHOICE','IMPORT_SPECIALISATION'].includes(e.code))throw e
      last=e
    }
  }
  throw last||fail('NO_TREE')
}
export async function confirm(record,previous){
  const {id,character:c,at}=record
  const revision=sha(modelVersion+record.revision).slice(0,32)
  const file=snapshotPath(id,revision)
  if(existsSync(file)){
    const old=loadBuild(id,revision)
    if(old.sourceHash!==record.revision)throw fail('COPY_CHANGED')
    verifyClass(c,old.snapshot.treeVersion,old.snapshot.baseClass,old.snapshot.class===old.snapshot.baseClass?null:old.snapshot.class)
    return {...old.snapshot,experience:c.experience,checkedAt:at}
  }
  const preferred=previous&&same(previous.sourcePassives,c.passives)?previous.snapshot.treeVersion:null
  const o=await importCompatible(c,preferred)
  const items=gear(o),skills=gems(o),allocations=treeDetails(o)
  const restored=await calculate('lab',{xml:o.xml,tree:o.treeVersion})
  if(!same(statsFor(restored),statsFor(o))||!same(treeDetails(restored),allocations)
    ||!same(list(o.quests),list(restored.quests))||restored.penalty!==o.penalty||
    !same(gear(restored).map(i=>[i.slot,i.name,i.mods]),items.map(i=>[i.slot,i.name,i.mods]))||
    !same(gems(restored).map(g=>[g.name,g.level,g.supports]),skills.map(g=>[g.name,g.level,g.supports])))throw fail('SAVE_MISMATCH')
  if(o.grants.length&&!same(o.grants,validateSkills(c,restored)))throw fail('SAVE_MISMATCH')
  const cat=await atlas(o.treeVersion)
  const ids=new Set(allocations.map(n=>n.id))
  const adjacent=cat.nodes.filter(n=>!ids.has(n.id)&&n.type!=='start'&&n.links.some(id=>ids.has(id)))
    .map(({id,name,stats})=>({id,name,stats})).slice(0,150)
  const result={id,revision,checkedAt:at,at,name:c.name,level:c.level,league:c.league,class:o.ascendancy||o.class,baseClass:o.class,
    experience:c.experience,treeVersion:o.treeVersion,weaponSet:o.weaponSet,items,skills,passives:allocations.map(n=>n.id),allocations,adjacent,stats:statsFor(o),
    quests:list(o.quests),questFlags:list(o.questFlags),penalty:o.penalty,assumptions:assumptions(o),warnings:warnings(restored,items),
    verified:{equipment:list(c.equipment).length,jewels:list(c.jewels).length,skills:list(c.skills).length,
      links:list(c.skills).reduce((n,s)=>n+list(s.socketedItems).length,0),passives:allocations.length,sourceHashes:list(c.passives.hashes).length}}
  for(const grant of o.grants){
    const skill=skills.find(s=>s.group===grant.group)
    Object.assign(skill,grant,{granted:true})
    if(grant.level!==grant.modelLevel)result.warnings.push(grant.slot+' buckler Parry is level '+grant.level+' in the import. PoB models this default attack at level '+grant.modelLevel+' based on character level.')
  }
  result.recommendations=suggest(result)
  const snapshot=pack(result)
  atomic(file.replace(/\.json$/,'.xml'),o.xml)
  save(file,{snapshot,sourceHash:record.revision,sourcePassives:c.passives,xmlHash:sha(o.xml)})
  return loadBuild(id,revision).snapshot
}
