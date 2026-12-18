// Small wire contract shared by the PWA, desktop and private PTI Apps MCP.
export const itemSlots=items=>[...new Set([...items.filter(i=>i.slot&&!/^Jewel /i.test(i.slot)).map(i=>i.slot),'Helmet','Body Armour','Gloves','Boots','Ring 1','Ring 2','Amulet','Belt','Weapon 1','Weapon 2','Weapon 1 Swap','Weapon 2 Swap'])]
export const idOk=v=>typeof v==='string'&&/^[a-f0-9]{24}$/.test(v)
export const revisionOk=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)
export const commandOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(v)
export function planValue(plan){
  if(!plan||typeof plan.goal!=='string'||plan.goal.length>360||!Array.isArray(plan.steps)||plan.steps.length>12)return null
  if(plan.steps.some(s=>typeof s?.text!=='string'||!s.text.trim()||s.text.length>240||typeof s.done!=='boolean'))return null
  return {goal:plan.goal.trim(),steps:plan.steps.map(s=>({text:s.text.trim(),done:s.done}))}
}
const issues={
  RATE_LIMITED:'GGG asked PoB to wait. Retry after the limit expires.',
  WRONG_ACCOUNT:'The PoB account differs from the linked owner. Check the account in PoB.',
  NOT_SIGNED_IN:'Sign back in to Path of Exile inside PoB2.',
  NO_ACCOUNT:'Open a signed-in build in PoB2 to refresh.',
  POB_OFFLINE:'Open PoB2 and PoB AI on the PC with a signed-in build.',
  UNKNOWN_COMMAND:'The PC adapter needs to be checked after a PoB AI update.',
  UNKNOWN_OP:'Reopen PoB2 and PoB AI to load the companion adapter.',
  SOURCE_UNAVAILABLE:'GGG did not return a usable response. The last confirmed data is retained.',
  TIMEOUT:'PoB timed out. Try again when the PC and game servers are reachable.',
  ROSTER_MISSING:'No verified PoE2 roster was returned. Previous builds are still available.',
  SOURCE_MISMATCH:'The roster and character response differed. Run Refresh all again.',
  IDENTITY_CHANGED:'The selected identity changed during the read. Run Refresh all again.',
  INCOMPLETE_CHARACTER:'GGG returned incomplete character data. Last good build retained.',
  IMPORT_PASSIVE:'A passive could not be verified against a compatible PoB tree.',
  IMPORT_CHOICE:'One passive choice does not match the linked character.',
  IMPORT_SPECIALISATION:'A weapon-set passive could not be verified.',
  IMPORT_ITEM:'PoB could not confirm every piece of equipment.',
  IMPORT_SKILL:'A skill or linked gem did not match the character.',
  IMPORT_REWARD:'PoB could not model a verified quest reward.',
  SAVE_MISMATCH:'The reopened PoB copy failed verification. Last good build retained.',
  NO_TREE:'No compatible tree was found. Check the PoB release on the PC.',
  MODEL_INVALID:'PoB did not return a complete calculation.',
  ENGINE_TIMEOUT:'PoB took too long. Try again after the PC is available.',
  NO_PATH:'Choose an unallocated node directly linked to your tree.',
  BAD_NODE:'Choose an adjacent passive or an allocated end node.',
  DEPENDANTS:'Refunding this node would disconnect other passives. Pick a branch tip.',
  BAD_SLOT:'This item cannot be equipped in that slot.',
  BAD_ITEM:'Paste a complete English PoB item, including rarity and base. Keep unique IDs and notes out.',
  BAD_SKILL:'Choose a different socketed skill from the PoB catalogue.',
  NOT_FOUND:'That item, skill or tree node was not recognised by the installed PoB.',
  NOT_ALLOWED:'PoB does not allow this change on this build.',
  STALE_BUILD:'The build changed. Review the current character and submit again.',
  COPY_CHANGED:'Saved copy differs from the verified calculation. Open the PC companion to check it.',
  PLAN_CONFLICT:'A newer plan was saved. Review the current steps before updating.',
  BAD_PLAN:'Enter a goal of up to 360 characters and up to 12 steps of 240 characters each.',
  BUSY_LIMIT:'The daily safety limit has been reached. Existing data is still available.',
  QUEUE_EXPIRED:'This request waited too long. Review the latest build and submit again.',
  NETWORK:'Cloud confirmation is unavailable. Local data is retained.',
  INTERRUPTED:'The PC closed before the request finished. Refresh again.',
  INVALID_REQUEST:'That request was not valid for the current build.',
  MISSING:'Absent from the latest roster. Last confirmed data kept.'
}
export function issue(code){
  return Object.hasOwn(issues,code)?issues[code]:'The PC could not confirm this request. Last good data kept.'
}
export function differences(before,after){
  if(!before||!after)return null
  const stats={}
  for(const [k,v] of Object.entries(after.stats))if(typeof v==='number'&&typeof before.stats[k]==='number'&&v!==before.stats[k])stats[k]=[before.stats[k],v]
  const keyed=(rows,key,fn)=>Object.fromEntries(rows.map(r=>[key(r),fn(r)]))
  function delta(a,b){
    return [...new Set([...Object.keys(a),...Object.keys(b)])].sort()
      .filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k])).map(k=>({key:k,from:a[k]??null,to:b[k]??null}))
  }
  const equipment=c=>keyed(c.items,i=>i.slot,i=>({name:i.name,base:i.base,mods:i.mods,quality:i.quality??0}))
  const skills=c=>keyed(c.skills,s=>s.name+' · '+(s.slot||'socketed'),s=>({level:s.level,supports:s.supports,enabled:s.enabled,quality:s.quality}))
  const nodes=c=>keyed(c.allocations,s=>s.id,s=>({name:s.name,stats:s.stats,set:s.set}))
  return {stats,from:before.revision,to:after.revision,level:[before.level,after.level],
    experience:[before.experience??null,after.experience??null],main:[before.stats.mainSkill,after.stats.mainSkill],
    equipment:delta(equipment(before),equipment(after)),skills:delta(skills(before),skills(after)),
    passives:delta(nodes(before),nodes(after)),quests:[before.quests.join(', '),after.quests.join(', ')]}
}
