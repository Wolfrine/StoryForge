import {itemSlots} from '../shared.mjs'
import {fail} from './runtime.mjs'
import {list} from './source.mjs'
import {loadBuild,statsFor,atlas} from './character.mjs'
import {calculate} from './engine.mjs'

const itemName=(o,slot)=>list(o.items).find(i=>i.slot===slot)?.name
function labels(o){
  return list(o.skills).filter(g=>g.source?.startsWith('Item:')).map(g=>({
    name:g.gems?.[0]?.name||g.displayLabel,slot:g.slot
  }))
}
function minus(a,b) {
  return a.filter(x=>!b.some(y=>y.name===x.name&&x.slot===y.slot)).map(x=>x.name+' · '+x.slot)
}
export async function simulate(row,revision,change){
  if(!row||row.missing||revision!==row.revision)throw fail('STALE_BUILD')
  const {snapshot:c,xml}=loadBuild(row.id,revision)
  const cat=await atlas(c.treeVersion)
  let trial, note
  if(change?.kind==='item'){
    const {slot,text}=change
    if(typeof slot!=='string'||typeof text!=='string'||text.length>12000||!text.trim()||
      /[\x00-\x08\x0b\x0c\x0e-\x1f]|(?:^|\n)(?:Source|Note|Creator|Unique ID):/i.test(text)||
      !itemSlots(c.items).includes(slot))throw fail('BAD_ITEM')
    trial={kind:'item',text:text.trim(),slot}
  }else if(change?.kind==='skill'){
    const {index,gem}=change, skill=c.skills[index]
    if(!Number.isInteger(index)||!skill||skill.source||!cat.gems.includes(gem)||gem===skill.name)throw fail('BAD_SKILL')
    trial={kind:'skill',group:skill.group,gem}
    note=skill.name+' → '+gem+'. Comparing the same skill group with its linked gems. Check support compatibility, level and cost.'
  }else if(change?.kind==='passive'){
    const {node,remove}=change
    const n=cat.nodes.find(n=>n.id===node)
    if(!n||typeof remove!=='boolean'||n.type==='start'||c.passives.includes(node)!==remove)throw fail('BAD_NODE')
    trial={kind:'passive',node,remove}
  }else throw fail('BAD_CHANGE')
  const {before,after}=await calculate('lab',{xml,tree:c.treeVersion,change:trial})
  const left=statsFor(before), right=statsFor(after)
  if(trial.kind==='passive'){
    const actual=list((trial.remove?before:after).nodes).find(n=>n.id===trial.node)
    if(!actual)throw fail('BAD_NODE')
    note=(trial.remove?'Remove ':'Allocate ')+actual.name+' · '+trial.node+'. PoB uses its default attribute choice where needed. A free point or refund may be required.'
  }
  if(trial.kind==='item'){
    const from=itemName(before,trial.slot)||'Empty slot', to=itemName(after,trial.slot)
    if(!to)throw fail('BAD_SLOT')
    note=trial.slot+' · '+from+' → '+to+'. PoB compares the equipped item. Check level, attributes and weapon set before use.'
  }
  const a=labels(before),b=labels(after)
  const caution=[]
  if(left.mainSkill!==right.mainSkill)caution.push('The selected skill changes from '+left.mainSkill+' to '+right.mainSkill+'. These DPS values represent different skills.')
  if(trial.kind==='item')for(const i of list(after.items))if(i.slot===trial.slot&&i.unsupported?.length)caution.push('Unsupported modifiers · '+i.unsupported.join(', '))
  if(after.treeVersion!==before.treeVersion)throw fail('NO_TREE')
  if(!Number.isFinite(right.life)||!Number.isFinite(left.life))throw fail('MODEL_INVALID')
  // Re-read the source copy and verify its digest after the disposable process exits.
  if(loadBuild(row.id,revision).xml!==xml)throw fail('COPY_CHANGED')
  const comparable=left.mainSkill===right.mainSkill&&!minus(a,b).some(x=>x.startsWith(left.mainSkill+' · '))
  return {comparable,characterId:row.id,kind:trial.kind,revision,state:'complete',at:Date.now(),before:left,after:right,
    lostSkills:minus(a,b),gainedSkills:minus(b,a),assumptions:[note,...caution,...list(after.notices),c.assumptions[0],c.assumptions[2],
      'One isolated PoB calculation. Equipped stats are estimates under the default target and imported configuration. No changes were saved to the character.']}
}
