import { paintArt } from './art.js'
import { Atlas, graphFor } from './atlas.js'
import { itemSlots } from '../shared.mjs'

// Everything in API payloads (including item names and modifiers) is text.
// Only this module's template literal results can contribute markup.
const fragment=Symbol('ledger')
const html=(strings,...values)=>({[fragment]:strings.reduce((s,p,i)=>s+p+(i<values.length?markup(values[i]):''),'')})
function markup(value) {
  if(value==null||value===false)return ''
  if(Array.isArray(value))return value.map(markup).join('')
  if(value[fragment]!==undefined)return value[fragment]
  return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
}
const icon=(name,size=20)=>html`<canvas data-icon="${name}" width="${size}" height="${size}" class="mark m${size}" aria-hidden="true"></canvas>`

const list=x=>Array.isArray(x)?x:[]
const selected=flag=>flag?html` selected`:''
const disabled=flag=>flag?html` disabled`:''
const present=x=>x!==null&&x!==undefined&&x!==''
const finite=x=>present(x)&&Number.isFinite(Number(x))
const isoTime=x=>new Date(Number(x)).toISOString()
const fullTime=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'Asia/Kolkata'})
const briefTime=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Kolkata'})
const fmt=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2})
const number=x=>finite(x)?fmt.format(Number(x)):'—'
const stamp=(t,full=false)=>finite(t)&&t>0&&t<8640000000000000?html`<time datetime="${isoTime(t)}">${(full?fullTime:briefTime).format(new Date(Number(t)))} IST</time>`:'Unconfirmed'
const source=s=>s?.session?.simulated||s?.source==='simulated'?'Simulated session':s?.session?.recovered?'Recovered session':({
  initial:'Initial import',session:'After play',manual:'Manual refresh',chat:'Chat request',mcp:'Chat request',pwa:'Manual refresh',scheduled:'Scheduled refresh'
}[s?.source] || (s?.session?.endedAt?'After play':'Roster check'))
const duration=s=>{
  const v=s?.session
  if(v?.recovered||!v?.startedAt||!v?.endedAt||v.endedAt<=v.startedAt)return ''
  if(v.endedAt-v.startedAt<60000)return 'Under a minute'
  const minutes=Math.max(1,Math.round((v.endedAt-v.startedAt)/60000))
  return minutes<60?minutes+' min':Math.floor(minutes/60)+' h '+(minutes%60)+' min'
}
const button=(action,label,mark,kind='ghost',key='',locked=false)=>html`<button type="button" class="btn ${kind}" data-action="${action}" data-key="${key}"${disabled(locked)}>${mark?icon(mark):''}${label}</button>`
const square=(action,label,mark,key='',locked=false)=>html`<button type="button" class="square" title="${label}" aria-label="${label}" data-action="${action}" data-key="${key}"${disabled(locked)}>${icon(mark)}</button>`
const hint=(text,cls='')=>html`<p class="hint ${cls}">${text}</p>`
const rule=(small,title,after)=>html`<div class="section-head"><div>${small?html`<p class="kicker">${small}</p>`:''}<h2>${title}</h2></div>${after}</div>`
const notice=(text,tone='info')=>html`<div class="notice ${tone}" role="status">${icon(tone==='success'?'check':tone==='warn'?'warning':'sessions')}<div>${text}</div></div>`
const statsInfo={
  level:['Level'],experience:['Experience'],dps:['DPS'],hit:['Average hit'],hitChance:['Hit chance','%'],dot:['Damage over time','/s'],
  life:['Life'],mana:['Mana'],es:['Energy shield'],spirit:['Spirit'],freeSpirit:['Unreserved Spirit'],armour:['Armour'],evasion:['Evasion'],effectiveHP:['Effective HP'],
  fire:['Fire','%'],cold:['Cold','%'],lightning:['Lightning','%'],chaos:['Chaos','%'],block:['Block','%'],crit:['Crit chance','%'],speed:['Skill rate','/s']
}
const formatStat=(k,v)=>finite(v)?number(v)+(statsInfo[k]?.[1]||''):'—'
const signed=v=>v>0?'+'+number(v):number(v)
const delta=(k,a,b)=>{
  if(!finite(a)||!finite(b))return '—'
  const d=Math.round((b-a)*100)/100
  if(!d)return '±0'
  return html`<span class="${d>0?'gain':'loss'}">${signed(d)}${statsInfo[k]?.[1]==='%'?' pp':statsInfo[k]?.[1]}</span>`
}
const profile=s=>[s?.level?'Lv. '+s.level:'',s?.class].filter(Boolean).join(' · ')
const qualify=s=>[profile(s),s?.league].filter(Boolean).join(' · ')
const treeVersion=c=>c.treeVersion?'Tree '+String(c.treeVersion).replaceAll('_','.'):''
const planPending=v=>!!v.state.plans?.[v.id]?.pending
const planQueuedMessage='Plan queued. Waiting for the PC to confirm.'
const suggestedPlan=v=>!!v.state.plans?.[v.id]?.suggested
const pendingTag=v=>planPending(v)?html`<span class="pending-sync">Pending sync</span>`:suggestedPlan(v)?html`<span class="pending-sync suggestion">Suggested</span>`:''
const headings={overview:'Overview',equipment:'Gear',skills:'Skills',tree:'Passive tree',sessions:'History',plan:'Next run',lab:'Build Lab'}
const buildPages=['equipment','skills','tree']
const views=new WeakMap()
const selectedItem=(v,id=v.id)=>list(v.state.roster).find(row=>row.id===id)
const staleBuild=v=>{
  const row=selectedItem(v)
  return !!v.c&&(!row||row.missing||!row.revision||row.revision!==v.c.revision)
}
const planCopy=p=>({goal:p?.goal||'',steps:list(p?.steps).map(t=>({text:t.text||'',done:!!t.done}))})
const canonicalPlan=p=>JSON.stringify(planCopy(p))
const netDown=s=>s.offline||s.online===false
const blocked=s=>!!s.busy||netDown(s)
const running=s=>['pending','running'].includes(s.refresh?.state)
const pendingLab=s=>['pending','running'].includes(s.simulation?.state)&&(!s.simulation.characterId||s.simulation.characterId===s.selected)
function refreshDetail(s) {
  const r=s.refresh||{}
  if(r.state==='pending'&&r.notBefore>Date.now())return html`${r.message||(r.source==='session'||r.source==='simulated'?'Waiting for the game server to save.':'The request is queued.')} ${!netDown(s)&&s.pc?.state!=='offline'?html`Earliest check · ${stamp(r.notBefore)}.`:''}`
  if(r.message)return r.message
  return r.state==='pending'?'Waiting for the PC to pick up this request.':''
}
const statusText=s=>({
  pending:'Refresh queued',running:'Checking roster',partial:'Partial refresh',error:'Refresh failed',
  complete:'Roster checked',idle:'Ready'
}[s.refresh?.state]||'Waiting for data')
const statusColor=s=>netDown(s)||['unavailable','closed'].includes(s.pc?.watcher)||['partial','error'].includes(s.refresh?.state)?'warn':running(s)?'pending':s.refresh?.lastSuccessAt||s.refresh?.state==='complete'?'ok':''
const refreshButton=(s,style='primary')=>button('refresh',running(s)?s.refresh.state==='pending'?'Queued':'Checking…':'Refresh all','refresh',style,'',blocked(s)||running(s))
const characterLabel=c=>html`<span class="roster-level">${c.level??'—'}</span><span class="identity"><strong>${c.name}</strong><span>${[c.class,c.league].filter(Boolean).join(' · ')}</span></span>`
const brand=()=>html`<span class="brand">${icon('seal',44)}<span><span class="imprint">Lumio Forge</span><strong>Exile Ledger</strong></span></span>`
const term=(k,v)=>html`<div><dt>${k}</dt><dd>${v}</dd></div>`
const iconRow=(title,text,mark)=>html`<div class="feature">${icon(mark,24)}<div><strong>${title}</strong>${hint(text)}</div></div>`

function accountTools(s) {
  return html`<div class="actions">
    ${s.installable?button('install','Install app','install','quiet'):''}
    ${s.updateReady?button('update','Update app','refresh','quiet','',!!s.busy):''}
  </div>`
}

function cover(v) {
  const s=v.state, loading=s.phase==='loading',failed=s.phase==='error'
  return html`<main class="cover">
    <div class="cover-sky" aria-hidden="true"></div>
    <div class="cover-content">
      <div class="cover-brand">${icon('seal',54)}<span class="imprint">Lumio Forge</span></div>
      <div class="inscription">
        <p class="kicker">Path of Exile 2</p>
        <h1>Exile Ledger</h1>
        <div class="engraving" aria-hidden="true"><span></span></div>
        ${loading?html`<p class="intro" role="status">Opening your ledger…</p>`:
          failed?html`<p class="intro">Your ledger couldn’t open.</p>`:
          html`<p class="intro">See what changed after play. Try a different build and plan your next run.</p>`}
        ${s.error?notice(s.error,'warn'):''}
        ${!loading?html`<div class="cover-actions">
          ${failed?button('retry','Try again','refresh','primary large','',!!s.busy):button('signIn',s.busy?'Signing in…':'Sign in with Google','lock','primary large','',blocked(s))}
          ${failed?button('signOut','Sign out','exit','ghost','',!!s.busy):''}
        </div>`:''}
        ${!loading?hint(netDown(s)?'Connect to the internet to sign in.':'Private access for the owner only.'):''}
      </div>
      <div class="cover-footer">${accountTools(s)}<div class="byline">
        <span>Read-only game companion</span>
        <button type="button" class="privacy-link" data-action="help" aria-haspopup="dialog">Help &amp; privacy ${icon('next',16)}</button>
      </div></div>
    </div>
  </main>${v.modal==='help'?modal(v):''}`
}

function navItem(v,key,label=headings[key],group=false) {
  const current=group?buildPages.includes(v.page):v.page===key
  return html`<button type="button" data-action="page" data-key="${key}" class="nav-entry"${current?html` aria-current="page"`:''}>${icon(key,22)}<span>${label}</span></button>`
}

function portrait(c){
  const type=String(c.class)+' '+String(c.baseClass)
  const name=/stormweaver/i.test(type)?'ice':/sorceress/i.test(type)?'fire':/warrior/i.test(type)?'iron':/monk/i.test(type)?'monk':/druid/i.test(type)?'wild':'exile'
  return html`<span class="portrait face-${name}" aria-hidden="true"></span>`
}
function party(v,small=false){
  const rows=list(v.state.roster)
  return html`<div class="party" role="group" aria-label="Characters" data-scroll="party-${small}">
    ${rows.map(c=>html`<button type="button" data-action="character" data-key="${c.id}" aria-label="${c.name}, ${qualify(c)}" title="${qualify(c)}" aria-pressed="${v.id===c.id}">
      ${portrait(c)}<span><strong>${c.name}</strong><small>${profile(c)}</small></span>
      ${c.error||c.missing?icon('warning',16):''}
    </button>`)}
  </div>`
}
function sidebar(v) {
  const s=v.state
  return html`<aside class="rail">
    <button class="wordmark" data-action="page" data-key="overview">${brand()}</button>
    <button class="party-label kicker" data-action="modal" data-key="roster">Characters · ${list(s.roster).length} ${icon('next',16)}</button>
    ${party(v)}
    <div class="rail-foot">
      <button type="button" class="rail-status" data-action="modal" data-key="status">
        <span class="status-dot ${statusColor(s)}"></span><span>${netDown(s)?'Offline copy':running(s)?statusText(s):'Last checked'}<small>${stamp(selectedItem(v)?.checkedAt||s.refresh?.lastSuccessAt)}</small></span>
      </button>
      ${button('modal','Account & app','person','ghost','account')}
    </div>
  </aside>`
}
function mobileNav(v) {
  return html`<nav class="dock" aria-label="Ledger">
    ${navItem(v,'overview','Home')}${navItem(v,buildPages.includes(v.page)?v.page:'equipment','Build',true)}
    ${navItem(v,'sessions','History')}${navItem(v,'plan','Plan')}${navItem(v,'lab','Lab')}
  </nav>`
}

function top(v) {
  const s=v.state
  return html`<header class="mast">
    <div class="mobile-brand"><button data-action="page" data-key="overview">${brand()}</button>
      <div class="actions">${refreshButton(s,'link')}${square('modal','Account and app','more','account')}</div>
    </div>
    <div class="pocket">${party(v,true)}</div>
    <div class="mast-row">
      <nav class="chapters" aria-label="Ledger">${[['overview','Overview'],['equipment','Gear'],['skills','Skills'],['tree','Passives'],['sessions','History'],['plan','Next run'],['lab','Build Lab']].map(([key,label])=>navItem(v,key,label))}</nav>
      ${refreshButton(s,'outline')}
    </div>
  </header>`
}
function messages(v) {
  const s=v.state,row=selectedItem(v),r=s.refresh
  return html`<section class="alerts" aria-label="Ledger updates">
    ${s.error?html`<div class="notice warn" role="alert">${icon('warning')}<div>${s.error}</div>${square('dismissError','Dismiss error','close')}</div>`:''}
    ${s.updateReady?notice(html`An update is ready. Save any drafts before reloading. ${button('update','Update','refresh','link','',!!s.busy)}`):''}
    ${netDown(s)?notice(html`Showing the last copy saved on this device. ${button('retry','Reconnect','refresh','link','',!!s.busy)}`,'warn'):''}
    ${s.pc?.watcher==='unavailable'?notice(html`Automatic session detection was unavailable at the last PC check. Use Refresh all after play. ${button('modal','Details','next','link','status')}`,'warn'):''}
    ${r&&(running(s)||['error','partial'].includes(r.state))?notice(html`<strong>${statusText(s)}.</strong> ${refreshDetail(s)} ${button('modal','Details','next','link','status')}`,running(s)?'info':'warn'):''}
    ${v.showReceipt&&r?.state==='complete'&&!netDown(s)?html`<div class="notice success" role="status">${icon('check')}
      <div>${source(r)} · ${stamp(r.finishedAt||r.lastSuccessAt,true)}<br>
        ${r.message||'The roster check finished.'} ${button('modal','Details','next','link','status')}
      </div>${square('clear-receipt','Dismiss refresh result','close')}
    </div>`:''}
    ${row?.missing||row?.error?notice(html`${row.missing?'This character was missing from the latest roster. ':''}${row.error} ${v.c&&!staleBuild(v)?'Showing the last confirmed build.':''}`,'warn'):''}
    ${v.feedback?notice(v.feedback,v.failure?'warn':'success'):''}
  </section>`
}

function summary(v) {
  const c=v.c,d=c.stats||{}
  return html`<section class="profile">
    <div class="vista"><p class="kicker">${profile(c)}</p>
    <h1 id="ledger-heading" tabindex="-1">${c.name}</h1><p>${c.league}</p></div>
    <div class="numbers">
      <button data-action="page" data-key="skills"><span>${d.mainSkill||'Main skill'}</span><strong>${number(d.dps)} <small>DPS</small></strong></button>
      <dl class="vitals">${['life','mana','es'].map(k=>statsRow(d,k))}</dl>
    </div>
  </section>`
}
function statsRow(stats,k) {
  return html`<div class="stat stat-${k}"><dt>${statsInfo[k][0]}</dt><dd class="${k==='freeSpirit'&&stats?.[k]<0?'loss':''}">${formatStat(k,stats?.[k])}</dd></div>`
}
const spiritWarning=stats=>finite(stats?.freeSpirit)&&stats.freeSpirit<0?notice('Reservations exceed available Spirit by '+number(-stats.freeSpirit)+'. Check active reservations in PoB before relying on these estimates.','warn'):''
function defences(c) {
  const d=c.stats||{}
  return html`<section class="panel guard">
    ${rule('','Resistances',icon('shield',22))}
    <dl class="resists">${['fire','cold','lightning','chaos'].map(k=>html`<div class="resist r-${k}">
      <dt>${statsInfo[k][0]}</dt><dd class="${Number(d[k])<0?'loss':''}">${formatStat(k,d[k])}</dd>
      <dd class="track" aria-hidden="true"><progress value="${finite(d[k])?Math.max(0,Number(d[k])):0}" max="100"></progress></dd>
    </div>`)}</dl>
    ${button('page','Inspect gear','arrow','link','equipment')}
  </section>`
}
function fullStats(c){
  const d=c.stats||{}
  const group=(name,keys)=>html`<div><h3>${name}</h3><dl class="rows stat-rows">${keys.filter(k=>finite(d[k])).map(k=>statsRow(d,k))}</dl></div>`
  return html`<details data-keep="stats" class="breakdown"><summary>All stats &amp; PoB calculations</summary>
    <div class="stat-pair">${group('Defences',['spirit','freeSpirit','armour','evasion','block','effectiveHP'])}
      ${group(d.mainSkill||'Damage',['dps','crit','speed','hit','hitChance','dot'])}</div>
    ${list(c.quests).length?html`<h3>Quest rewards</h3>${lines(c.quests)}`:''}
    <h3>Calculation assumptions</h3>${lines(c.assumptions,'Damage is a PoB estimate.')}
  </details>`
}
function lines(values,empty,cls='lines') {
  return list(values).length?html`<ul class="${cls}">${values.map(t=>html`<li>${t}</li>`)}</ul>`:empty?hint(empty):''
}

const readTime=s=>Math.max(Number(s.at)||0,Number(s.checkedAt)||0)
const readKey=s=>readTime(s)+'|'+(s.revision||'')
function historyOf(v) {
  const snapshots=[v.c,...list(v.state.history)].filter(s=>s&&(!s.id||s.id===v.id))
  const seen=new Set()
  return snapshots.filter(s=>{
    const id=readKey(s)
    if(seen.has(id))return false
    seen.add(id);return true
  }).sort((a,b)=>readTime(b)-readTime(a))
}
const slotItem=item=>item?.name||item?.base||'Empty'
const skillTitle=g=>g?.name||'Unnamed skill'
const skillLevel=g=>finite(g?.level)?'Lv. '+g.level:''
const quality=g=>finite(g?.quality)&&Number(g.quality)!==0?number(g.quality)+'% quality':''
const weaponSet=n=>Number(n)>0?'Weapon set '+n:''
const choiceSet=n=>!present(n?.set)?'':weaponSet(n.set)||'Shared'
const gemTraits=g=>[g.slot,weaponSet(g.weaponSet),quality(g),g.triggered?'Triggered':'',g.enabled===false?'Disabled':''].filter(Boolean).join(' · ')
const skillLine=g=>[skillTitle(g),skillLevel(g),gemTraits(g),g.main?'Main skill':'',g.source].filter(Boolean).join(' · ')
const skillKey=g=>[g.name,g.level,g.quality,g.slot,g.weaponSet,g.source,!!g.main,!!g.granted,g.enabled!==false,!!g.triggered]
const allocationMap=s=>new Map(list(s.allocations).map(n=>[Number(n.id),n]))
const allocationKey=n=>JSON.stringify([n.name,n.stats,n.set])

function grouped(before,after,key,compare) {
  const old=list(before), fresh=list(after),pool=new Set(old)
  const added=[]
  for(const b of fresh) {
    const a=old.find(x=>pool.has(x)&&key(x)===key(b)&&compare(x)===compare(b))
    if(a)pool.delete(a)
    else added.push(b)
  }
  const updates=added.map(b=>{
    const a=old.find(x=>pool.has(x)&&key(x)===key(b))
    if(a)pool.delete(a)
    return [a,b]
  })
  return updates.concat([...pool].map(a=>[a,null]))
}
function changes(a,b) {
  const items=grouped(a.items,b.items,i=>i.slot,i=>JSON.stringify([i.name,i.base,i.rarity,i.quality,i.level,i.active,i.mods,i.text]))
  const skills=grouped(a.skills,b.skills,skillTitle,g=>JSON.stringify([skillKey(g),list(g.supports).map(skillKey)]))
  const before=new Set(list(a.passives).map(Number)), after=new Set(list(b.passives).map(Number))
  const plus=[...after].filter(id=>!before.has(id)), minus=[...before].filter(id=>!after.has(id))
  const oldNodes=allocationMap(a),newNodes=allocationMap(b)
  const revised=[...after].filter(id=>before.has(id)&&oldNodes.has(id)&&newNodes.has(id)&&allocationKey(oldNodes.get(id))!==allocationKey(newNodes.get(id)))
  const switched=present(a.weaponSet)&&present(b.weaponSet)&&a.weaponSet!==b.weaponSet
  const quests=JSON.stringify(list(a.quests))!==JSON.stringify(list(b.quests))
  return {items,skills,plus,minus,revised,oldNodes,newNodes,switched,quests}
}
function smallDelta(a,b,d=changes(a,b)) {
  const level=finite(a.level)&&finite(b.level)?b.level-a.level:0
  const xp=finite(a.experience)&&finite(b.experience)?b.experience-a.experience:null
  const sameRevision=a.revision&&a.revision===b.revision
  return [
    level?signed(level)+' level'+(Math.abs(level)===1?'':'s'):'',
    xp?signed(xp)+' XP':'',
    d.switched?'Weapon set '+a.weaponSet+' → '+b.weaponSet:'',
    a.treeVersion&&b.treeVersion&&a.treeVersion!==b.treeVersion?'Tree version changed':'',
    d.items.length?d.items.length+' gear change'+(d.items.length===1?'':'s'):'',
    d.skills.length?d.skills.length+' skill change'+(d.skills.length===1?'':'s'):'',
    d.plus.length?'+'+d.plus.length+' passive'+(d.plus.length===1?'':'s'):'',
    d.minus.length?'−'+d.minus.length+' passive'+(d.minus.length===1?'':'s'):'',
    d.revised.length?d.revised.length+' passive update'+(d.revised.length===1?'':'s'):'',
    d.quests?'Quest rewards changed':''
  ].filter(Boolean).join(' · ')||(sameRevision?xp===0?'Same build revision and XP':'Same build revision':'Build revision changed · review details')
}
const differs=(a,b)=>a.revision!==b.revision||a.experience!==b.experience||a.level!==b.level
function lastChange(snaps){
  return snaps.findIndex((s,i)=>snaps[i+1]&&differs(s,snaps[i+1]))
}
function sessionPeek(v) {
  const snaps=historyOf(v),i=lastChange(snaps)
  return html`<button class="recap" data-action="history">
    ${icon('sessions',22)}<span>${i<0?snaps.length>1?'No changes across '+snaps.length+' checks':'First snapshot saved':html`<strong>Last change · ${stamp(readTime(snaps[i]))}</strong> ${smallDelta(snaps[i+1],snaps[i])}`}</span>
    <b>History</b>${icon('next',16)}
  </button>`
}
// Offer a direct comparison only when a step names exactly one equipped item.
function stepText(v,text){
  if(!text)return 'Untitled step'
  const matches=list(v.c.items).flatMap((item,index)=>{
    const name=slotItem(item)
    const start=text.toLowerCase().indexOf(name.toLowerCase())
    return start>=0&&name.length>4&&canReplaceItem(item)?[{index,name,start}]:[]
  })
  if(matches.length!==1)return text
  const {index,name,start}=matches[0]
  return html`${text.slice(0,start)}<button class="jump" title="Compare in Build Lab" data-action="try-item" data-key="${index}">${text.slice(start,start+name.length)}</button>${text.slice(start+name.length)}`
}
function priority(v) {
  const d=v.draft,p=d.plan,steps=p.steps,done=steps.filter(t=>t.done).length
  const first=steps.findIndex(t=>!t.done),rec=list(v.state.recommendations)[0]
  const dirty=canonicalPlan(p)!==d.savedPlan||!!d.newStep||d.planConflict
  const step=(t,i)=>html`<li class="${t.done?'finished':''}">
    <button type="button" aria-label="${t.done?'Reopen':'Complete'} step ${i+1}" aria-pressed="${t.done}" data-action="quick-step" data-key="${i}"${disabled(blocked(v.state)||d.saving||planPending(v))}>${t.done?icon('check',16):i+1}</button>
    <span>${stepText(v,t.text)}</span></li>`
  return html`<section class="panel mission">
    <div class="rowhead"><p class="kicker">Next run ${dirty?' · Draft':pendingTag(v)}</p>${button('page',steps.length||p.goal?'Edit plan':'Plan run','arrow','link','plan')}</div>
    <h2>${p.goal||(steps.length?first<0?'All steps complete':'Your priorities':rec?.title||'Choose a goal')}</h2>
    ${!steps.length&&!p.goal&&rec?hint(rec.detail):''}
    ${first>=0?html`<ol class="checklist">${step(steps[first],first)}</ol>`:''}
    <div class="mission-actions">
    ${steps.length>1||done?html`<details data-keep="other-steps"><summary>${done} / ${steps.length} done</summary>
      <ol class="checklist">${steps.map((t,i)=>i===first?'':step(t,i))}</ol></details>`:''}
    ${dirty&&!d.quick?button('page','Review unsaved edits','plan','link','plan'):suggestedPlan(v)?button('save-plan','Save plan','check','outline','',blocked(v.state)||d.saving||planPending(v)):''}
    </div>
  </section>`
}
function overview(v) {
  const c=v.c
  return html`${summary(v)}
    <button class="phone-time" data-action="modal" data-key="status"><span class="status-dot ${statusColor(v.state)}"></span>Checked ${stamp(selectedItem(v)?.checkedAt||c.checkedAt)} ${icon('next',16)}</button>
    <div class="focus-grid">${priority(v)}${defences(c)}</div>
    ${sessionPeek(v)}${spiritWarning(c.stats)}
    ${list(c.warnings).length?notice(lines(c.warnings),'warn'):''}
    ${fullStats(c)}`
}
function titleBlock(v,subtitle) {
  return html`<div class="page-title">
    <div><p class="kicker">${v.c.name} · ${profile(v.c)}</p><h1 id="ledger-heading" tabindex="-1">${headings[v.page]}</h1>
      ${subtitle?hint(subtitle):''}

    </div>${buildPages.includes(v.page)?html`<div class="tabs build-tabs" role="group" aria-label="Build sections">${buildPages.map(p=>navItem(v,p,p==='tree'?'Tree':headings[p]))}</div>`:''}
  </div>`
}
const rarity=i=>['normal','magic','rare','unique','relic','gem'].includes(String(i?.rarity).toLowerCase())?String(i.rarity).toLowerCase():'normal'

function itemInfo(item,compact=false) {
  if(!item)return hint('Empty slot')
  const mods=list(item.mods)
  return html`<div class="item-info rarity-${rarity(item)}">
    <strong class="item-name">${slotItem(item)}</strong>
    ${hint([item.base!==item.name?item.base:'',item.rarity].filter(Boolean).join(' · '))}
    ${itemTraits(item)?hint(itemTraits(item)):''}
    ${mods.length?lines(mods,null,'mods'):item.text?html`<pre class="item-text">${item.text}</pre>`:hint('No modifiers recorded.')}
    ${!compact&&mods.length&&item.text?html`<details><summary>Original item text</summary><pre class="item-text">${item.text}</pre></details>`:''}
  </div>`
}
const itemTraits=i=>[finite(i.level)?'Item level '+i.level:'',quality(i),i.active===false?'Inactive':i.active===true?'Active':''].filter(Boolean).join(' · ')
const granted=(skill,item)=>skill?.granted&&skill.source&&[item.name,item.base].filter(Boolean).some(s=>String(skill.source).toLowerCase()===String(s).toLowerCase())
const canReplaceItem=item=>!!item?.slot&&!/^Jewel /i.test(item.slot)
const canReplaceSkill=g=>!!g&&!g.source&&!g.granted
function equipment(v) {
  const items=list(v.c.items),skills=list(v.c.skills)
  return html`${titleBlock(v,[items.length+' items',weaponSet(v.c.weaponSet)].filter(Boolean).join(' · '))}
    ${items.length?html`<div class="armory">
      <label class="find-gear">${icon('search')}<input type="search" aria-label="Search equipment" placeholder="Find a slot, item or modifier" data-input="gear" value="${v.draft.gear||''}"></label>
      <p class="no-match hint" role="status">No matching gear. Try a slot or stat.</p>
      ${items.map((item,i)=>{
        const grants=skills.filter(g=>granted(g,item))
        return html`<article class="piece item rarity-${rarity(item)}">
          <div><p class="kicker">${item.slot}${item.active===false?' · Inactive':''}</p><strong class="item-name">${slotItem(item)}</strong>
            <small>${[item.base!==item.name?item.base:'',item.rarity].filter(Boolean).join(' · ')}</small></div>
          <div>${lines(item.mods,item.text?'':'No modifiers recorded.','mods')}
            <details data-keep="slot-${i}"${!list(item.mods).length?html` open`:''}><summary>Item details</summary>
              ${hint(itemTraits(item))}${grants.length?lines(grants.map(skillLine)):''}
              ${item.text?html`<pre class="item-text">${item.text}</pre>`:''}</details></div>
          ${canReplaceItem(item)?button('try-item','Compare','lab','outline',i):hint('View only')}
        </article>`
      })}
    </div>`:notice('No equipment recorded.')}`
}
function filterGear(root,q){
  const words=(q||'').toLowerCase().trim().split(/\s+/)
  for(const row of root.querySelectorAll('.piece')){
    const text=row.textContent.toLowerCase()
    row.hidden=!words.every(word=>text.includes(word))
  }
}
function supports(g) {
  return list(g.supports).length?html`<ul class="supports">${g.supports.map(t=>html`<li><span class="socket"></span><span>${skillTitle(t)}${gemTraits(t)?html`<small class="support-info ${t.triggered?'triggered':''}">${gemTraits(t)}</small>`:''}</span><small>${skillLevel(t)}</small></li>`)}</ul>`:
    hint('No linked supports')
}
function skills(v){
  const groups=list(v.c.skills),main=v.c.stats?.mainSkill
  const rank=g=>(g.main??(g.name===main))?0:list(g.supports).length?1:g.source?3:2
  const sorted=groups.map((g,i)=>({g,i})).sort((a,b)=>rank(a.g)-rank(b.g))
  return html`${titleBlock(v,groups.length+' skills · '+groups.reduce((n,g)=>n+list(g.supports).length,0)+' supports')}
    <div class="spells">${sorted.map(({g,i})=>{
      const slot=g.granted?list(v.c.items).findIndex(item=>granted(g,item)):-1
      return html`<article class="spell ${rank(g)===0?'chosen':''}">
        <div><p class="kicker">${[!rank(g)?'Main skill':'',g.granted?'Granted':g.source?'Built-in':'',skillLevel(g)].filter(Boolean).join(' · ')||'Skill'}</p>
        <h2>${skillTitle(g)}</h2><small>${[gemTraits(g),g.source].filter(Boolean).join(' · ')}</small></div>
        <div>${list(g.supports).length?supports(g):''}</div>
        ${canReplaceSkill(g)?button('try-skill','Compare','lab','outline',i):slot>=0&&canReplaceItem(v.c.items[slot])?button('try-item','Compare item','lab','outline',slot):''}
      </article>`
    })}</div>${groups.length?'':notice('No skills recorded.')}`
}
function treeModel(v) {
  const key=[v.id,v.c?.revision,v.c?.treeVersion,list(v.c?.passives).join(',')].join('|')
  if(v.graphKey!==key||v.graphSource!==v.state.tree) {
    v.graphKey=key;v.graphSource=v.state.tree
    v.graph=graphFor(v.state.tree,list(v.c?.passives))
    // Keep catalogue coordinates, edges and types. The imported choice is character-specific.
    for(const entry of list(v.c?.allocations)){
      const node=v.graph.byId.get(Number(entry.id))
      if(!node?.allocated)continue
      node.name=entry.name||node.name
      if(Array.isArray(entry.stats))node.stats=entry.stats
      node.set=entry.set
    }
  }
  return v.graph
}
const trialNode=n=>n?.plotted&&!/start/i.test(n.type)&&(n.allocated||n.adjacent)
function nodeList(v,lab) {
  const d=v.draft, g=treeModel(v),query=d.query.trim().toLocaleLowerCase()
  const found=g.nodes.filter(n=>{
    if(lab&&!trialNode(n))return false
    if(d.filter==='taken'&&!n.allocated||d.filter==='next'&&!n.adjacent)return false
    return !query||String(n.id)===query||[n.name,choiceSet(n),...n.stats].join(' ').toLocaleLowerCase().includes(query)
  })
  return html`<p class="small results-count" aria-live="polite">${found.length} ${found.length===1?'match':'matches'}</p>
    <div class="node-list" data-scroll="nodes">
      ${found.slice(0,d.limit).map(n=>html`<button type="button" class="node-row" aria-pressed="${n.id===d.node}" data-action="node" data-key="${n.id}">
        <span class="point ${n.allocated?'allocated':n.adjacent?'adjacent':''}"></span>
        <span><strong>${n.name}</strong><span class="small">${n.allocated?'Allocated':n.adjacent?'Adjacent':'Unallocated'}${weaponSet(n.set)?' · '+weaponSet(n.set):''} · #${n.id}</span>
          ${query&&n.stats.some(x=>String(x).toLowerCase().includes(query))?html`<span class="small match-stat">${n.stats.find(x=>String(x).toLowerCase().includes(query))}</span>`:''}
        </span>
        ${icon('next',16)}
      </button>`)}
      ${found.length>d.limit?button('more-nodes','Show more','plus','ghost'):''}
      ${!found.length?hint('Try a different name, stat or filter.'):''}
    </div>`
}
function nodeInfo(v,lab) {
  const d=v.draft,g=treeModel(v),n=g.byId.get(d.node)
  if(!n)return hint('Select a node on the map or from the list.')
  const canTry=trialNode(n)
  return html`<div class="node-info" aria-live="polite">
    <p class="kicker">${n.allocated?'Allocated':n.adjacent?'Adjacent':'Unallocated'}${choiceSet(n)?' · '+choiceSet(n):''} · #${n.id}</p>
    <h3>${n.name}</h3>
    ${lines(n.stats,n.plotted?'No additional stats listed.':'This ID is absent from the map.')}
    ${lab?hint(canTry?(n.allocated?'Try removing this passive.':'Try allocating this passive.'):'Choose an allocated or directly adjacent node.'):
      canTry?button('try-passive',n.allocated?'Try removing in Lab':'Try adding in Lab','lab','link',n.id):
      hint(n.allocated?'This node stays in place.':'Only adjacent nodes can be added in Build Lab.')}
  </div>`
}
function atlasPanel(v,lab=false) {
  const g=treeModel(v),d=v.draft
  if(!g.byId.has(d.node))d.node=(g.nodes.find(n=>n.allocated&&/notable|keystone/i.test(n.type))||g.nodes.find(trialNode)||g.nodes.find(n=>n.allocated)||g.nodes[0])?.id
  return html`<section class="atlas ${lab?'lab-atlas':''}">
    <div class="map-column">
      ${g.plotted.length?html`<div class="map">
        <canvas data-atlas tabindex="0" aria-label="Passive tree. Pan with arrows, zoom with plus or minus, reset with Home. Searchable list follows."></canvas>
        <div class="map-controls">
          ${square('zoom','Zoom in','plus','in')}${square('zoom','Zoom out','minus','out')}
          ${square('zoom','Centre on allocated nodes','locate','fit')}
          ${button('zoom','Full tree','','ghost','all')}
        </div>
      </div>
      <div class="map-key"><span><i class="point allocated"></i>Allocated</span><span><i class="point adjacent"></i>Adjacent</span><span><i class="point"></i>Other</span></div>`:hint('Map unavailable. Recorded node IDs are listed below.')}
      ${nodeInfo(v,lab)}
    </div>
    <div class="node-browser">
      <label class="search">${icon('search')}<input aria-label="Find passive by name, ID or stat" data-input="query" type="search" placeholder="Name, ID or stat" value="${d.query}" autocomplete="off"></label>
      <div class="tabs" role="group" aria-label="Passive filter">
        ${[['all',lab?'Eligible':'All'],['taken','Allocated'],['next','Adjacent']].map(([k,name])=>html`<button type="button" data-action="filter" data-key="${k}" aria-pressed="${d.filter===k}">${name}</button>`)}
      </div>
      <div data-node-results>${nodeList(v,lab)}</div>
    </div>
  </section>`
}
function tree(v) {
  return html`${titleBlock(v,html`${treeVersion(v.c)?treeVersion(v.c)+' · ':''}${treeModel(v).allocated.size} nodes recorded. Drag to pan, pinch to zoom or use the controls.`)}${atlasPanel(v)}`
}

function compareStats(a={},b={}) {
  a=a||{};b=b||{}
  const keys=Object.keys(statsInfo).filter(k=>finite(a[k])||finite(b[k]))
  return html`<div class="stat-table">
    ${(a.mainSkill||b.mainSkill)?hint(a.mainSkill===b.mainSkill?'Main skill · '+(a.mainSkill||'Unknown'):'Main skill changed from '+(a.mainSkill||'none')+' to '+(b.mainSkill||'none')+'. Compare DPS with care.'):''}
    ${keys.length?html`<table>
      <caption class="sr">Stat changes</caption>
      <thead><tr><th scope="col">Stat</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th></tr></thead>
      <tbody>${keys.map(k=>html`<tr><th scope="row">${statsInfo[k][0]}</th>
        <td>${formatStat(k,a[k])}</td><td>${formatStat(k,b[k])}</td><td>${delta(k,a[k],b[k])}</td></tr>`)}</tbody>
    </table><p class="small">pp = percentage points. A dash means no value was recorded.</p>`:hint('No calculated stats available for this comparison.')}
  </div>`
}
function beforeAfter(before,after) {
  return html`<div class="before-after"><div><p class="kicker">Before</p>${before}</div><div><p class="kicker">After</p>${after}</div></div>`
}
function skillDetail(g) {
  return g?html`<strong>${skillLine(g)}</strong>${supports(g)}`:hint('Absent')
}
function allocationDetail(node) {
  return html`<strong>${node.name||'Passive '+node.id}</strong>
    ${choiceSet(node)?hint(choiceSet(node)):''}${lines(node.stats)}`
}
function compareSnapshots(v,a,b) {
  const d=changes(a,b)
  const nodeName=(node,id)=>[node?.name||'Passive '+id,weaponSet(node?.set)].filter(Boolean).join(' · ')
  return html`<div class="comparison">
    <h3>${smallDelta(a,b,d)}</h3>
    ${a.treeVersion&&b.treeVersion&&a.treeVersion!==b.treeVersion?hint(treeVersion(a)+' → '+treeVersion(b)):''}
    ${finite(a.experience)||finite(b.experience)?html`<dl class="rows xp-compare">
      ${term('XP before',number(a.experience))}${term('XP after',number(b.experience))}${term('XP change',delta('experience',a.experience,b.experience))}
    </dl>`:''}
    ${compareStats({...a.stats,level:a.level},{...b.stats,level:b.level})}
    ${d.items.length?html`<h3>Equipment</h3>${d.items.map(([l,r])=>html`<details>
      <summary>${(l||r).slot} · ${!l?'Equipped':!r?'Removed':slotItem(l)===slotItem(r)?'Item details changed':'Replaced'}</summary>
      ${beforeAfter(itemInfo(l),itemInfo(r))}
    </details>`)}`:''}
    ${d.skills.length?html`<h3>Skills and supports</h3>${d.skills.map(([l,r])=>html`<details>
      <summary>${skillTitle(l||r)} · ${!l?'Added':!r?'Removed':'Changed'}</summary>${beforeAfter(skillDetail(l),skillDetail(r))}
    </details>`)}`:''}
    ${d.plus.length||d.minus.length||d.revised.length?html`<h3>Passives</h3>
      ${lines([
        ...d.plus.map(id=>html`<span class="gain">+ ${nodeName(d.newNodes.get(id),id)}</span> · #${id}`),
        ...d.minus.map(id=>html`<span class="loss">− ${nodeName(d.oldNodes.get(id),id)}</span> · #${id}`)
      ])}
      ${d.revised.map(id=>html`<details><summary>${nodeName(d.oldNodes.get(id),id)} → ${nodeName(d.newNodes.get(id),id)} · #${id}</summary>
        ${beforeAfter(allocationDetail(d.oldNodes.get(id)),allocationDetail(d.newNodes.get(id)))}
      </details>`)}`:''}
    ${d.quests?html`<details><summary>Quest rewards</summary>${beforeAfter(lines(a.quests,'None recorded'),lines(b.quests,'None recorded'))}</details>`:''}
    <details><summary>Calculation assumptions</summary>${beforeAfter(lines(a.assumptions,'Unavailable'),lines(b.assumptions,'Unavailable'))}</details>
  </div>`
}
function sessions(v) {
  const snaps=historyOf(v),d=v.draft
  const at=Math.max(0,lastChange(snaps))
  const a=snaps.find(s=>readKey(s)===d.before)||snaps[at+1],b=snaps.find(s=>readKey(s)===d.after)||snaps[at]
  const select=(which,title,current)=>html`<label>${title}<select data-input="${which}">
    ${snaps.map(s=>html`<option value="${readKey(s)}"${selected(s===current)}>${readTime(s)?fullTime.format(readTime(s))+' IST':'Undated'} · ${source(s)} · Lv. ${s.level??'—'}</option>`)}
  </select></label>`
  return html`${titleBlock(v,'Checks cover all characters, including those you didn’t play.')}
    <div class="log-grid">
      <section class="panel" id="compare">
        ${rule('Snapshots','Before and after',icon('compare',24))}
        ${a?html`<div class="compare-fields">${select('before','Before',a)}${select('after','After',b)}</div>
          ${a===b?hint('Choose two different snapshots.'):
            readTime(a)>readTime(b)?html`${hint('The first date is later.')}${button('flip','Swap dates','compare','outline')}`:
            !differs(a,b)?hint('Build and experience are unchanged between these checks.'):compareSnapshots(v,a,b)}`:
          html`${hint('Your first build is saved. A second snapshot unlocks gear, skill, passive and stat changes.')}
            ${button('page','View current build','arrow','link','overview')}`}
      </section>
      <section class="panel timeline">
        ${rule('History',snaps.length+' snapshot'+(snaps.length===1?'':'s'))}
        <details data-keep="archive"><summary>All checks</summary><ol>${snaps.map((s,i)=>html`<li>
          <p class="kicker">${source(s)}</p>
          <strong>${stamp(readTime(s),true)}</strong>
          ${s.at&&readTime(s)-s.at>60000?hint(html`Build data from ${stamp(s.at)}`):''}
          ${s.session?.recovered?hint('Recovered after a restart. The end time and play duration are unknown.'):s.session?.endedAt?hint(html`Session ended ${stamp(s.session.endedAt)} ${duration(s)?' · '+duration(s):''}`):''}
          <p>${snaps[i+1]?smallDelta(snaps[i+1],s):profile(s)+(finite(s.experience)?' · '+number(s.experience)+' XP':'')}</p>
          ${snaps[i+1]?button('review','Compare with prior','compare','link',i):''}
        </li>`)}</ol></details>
      </section>
    </div>`
}

function recommendations(v) {
  const recs=list(v.state.recommendations)
  return html`<section class="panel advice">
    ${rule('','Suggestions',icon('locate',24))}
    ${recs.length?recs.map((r,i)=>{
      const added=v.draft.plan.steps.some(t=>t.text===r.title)
      return html`<article>
        <details data-keep="rec-${i}"><summary>${r.title}</summary>${hint(r.detail)}</details>
        ${button('add-rec',added?'In your plan':'Add to plan',added?'check':'plus','link',i,added||v.draft.plan.steps.length>=12)}
      </article>`
    }):hint('No recommendations yet. Choose your own goal or discuss the build in ChatGPT.')}
  </section>`
}
function planPage(v) {
  const d=v.draft,p=d.plan,s=v.state
  const changed=canonicalPlan(p)!==d.savedPlan
  return html`${titleBlock(v,'')}
    <div class="plan-grid">
      <section class="panel planner">
        <div class="rowhead"><h2>Goal ${pendingTag(v)}</h2>
        ${button('save-plan',s.busy?'Working…':planPending(v)?'Pending sync':'Save plan','check','primary','',blocked(s)||d.saving||planPending(v))}</div>
        ${d.planConflict?notice('The saved plan changed elsewhere. Reload it or save this version deliberately.','warn'):''}
        <label><span class="sr">Goal</span><textarea data-input="goal" rows="2" maxlength="360" autocomplete="off" spellcheck="false" placeholder="What would make this run a success?">${p.goal}</textarea></label>
        <h3>Priorities</h3>
        <ol class="task-list">${p.steps.map((t,i)=>html`<li class="task ${t.done?'done':''}">
          <button class="task-check" type="button" aria-label="${t.done?'Mark unfinished':'Complete'} step ${i+1}" data-action="toggle" data-key="${i}" aria-pressed="${t.done}">${t.done?icon('check'):i+1}</button>
          <textarea rows="2" aria-label="Priority ${i+1}" data-input="step" data-key="${i}" autocomplete="off" spellcheck="false" maxlength="240" required>${t.text}</textarea>
          <div class="task-controls">${square('earlier','Move step '+(i+1)+' up','up',i,i===0)}${square('later','Move step '+(i+1)+' down','down',i,i===p.steps.length-1)}${square('remove-step','Remove step '+(i+1),'trash',i)}</div>
        </li>`)}</ol>
        ${p.steps.length>=12?hint('Your plan has 12 steps. Remove a step to add another.'):html`<form data-add-step class="add-step">
          <input aria-label="New step" type="text" data-input="new-step" value="${d.newStep}" autocomplete="off" spellcheck="false" maxlength="240" required placeholder="Add a step">
          ${button('add-step','Add','plus','outline')}
        </form>`}
        <div class="plan-actions">
          ${button('save-plan',s.busy?'Working…':planPending(v)?'Pending sync':suggestedPlan(v)?'Save as my plan':'Save plan','check','primary','',blocked(s)||d.saving||planPending(v))}
          ${button('reset-plan',d.planConflict?'Reload plan':'Discard edits','undo','ghost','',d.saving)}
        </div>
        <p class="hint" data-plan-status>${netDown(s)?'Drafts stay in memory. Reconnect to save.':changed||d.newStep?'Unsaved changes':planPending(v)?'Waiting for the PC to confirm these changes.':suggestedPlan(v)?'These suggestions follow your build. Save a personal plan to keep them.':'Showing your saved plan.'}</p>
      </section>
      ${recommendations(v)}
      <section class="panel chat">
        ${rule('ChatGPT · PTI Apps','Take it to ChatGPT')}
        ${hint('Copy a prompt for your private ChatGPT connection. Paste it into a chat with PTI Apps enabled.')}
        <div class="prompt-actions">
          ${button('copy','Copy discussion prompt','copy','outline','discussion')}
          ${button('copy','Copy Refresh all prompt','refresh','outline','refresh')}
        </div>
        ${d.prompt?html`<label>Prompt<textarea readonly rows="6" data-input="prompt">${d.prompt}</textarea></label>`:''}
      </section>
    </div>`
}

function labItem(v) {
  const items=list(v.c.items),d=v.draft,slots=itemSlots(items)
  if(!slots.includes(d.slot))d.slot=slots[0]
  const item=items.find(i=>i.slot===d.slot)
  const skills=item?list(v.c.skills).filter(s=>granted(s,item)):[]
  return html`<div class="trial-fields">
    <div>
      <label>Equipment slot<select data-input="slot">${slots.map(s=>html`<option value="${s}"${selected(s===d.slot)}>${s}${items.some(i=>i.slot===s)?'':' · Empty'}</option>`)}</select></label>
      ${items.some(i=>!canReplaceItem(i))?hint('Socketed jewels stay in Equipment.'):''}
      <label>Candidate item<textarea data-input="item" rows="8" maxlength="12000" placeholder="Paste the copied item text from PoE2 or PoB" spellcheck="false" autocomplete="off">${d.item}</textarea></label>
      ${hint('Use the full text, including rarity, item type and modifiers.')}
    </div>
    <section class="incumbent"><p class="kicker">Equipped now</p>${itemInfo(item,true)}
      ${skills.length?notice('Granted skills at risk · '+skills.map(skillTitle).join(', '),'warn'):''}
    </section>
  </div>`
}
function labSkill(v) {
  const groups=list(v.c.skills), d=v.draft, gems=list(v.state.labOptions?.gems)
  if(!canReplaceSkill(groups[d.skill]))d.skill=groups.findIndex(canReplaceSkill)
  const g=groups[d.skill]
  if(!g)return hint('No replaceable skill gems found. Try the granting item for an equipment skill.')
  return html`<div class="trial-fields">
    <div>
      <label>Replace skill<select data-input="skill">${groups.map((group,i)=>canReplaceSkill(group)?html`<option value="${i}"${selected(i===d.skill)}>${skillLine(group)}</option>`:'')}</select></label>
      ${hint('Only equipped gems can be replaced. For a granted skill, try the granting item.')}
      <label>New skill<input data-input="gem" list="gem-options" value="${d.gem}" type="text" maxlength="100" autocomplete="off" placeholder="Search by exact skill name"></label>
      <datalist id="gem-options">${gems.map(name=>html`<option value="${name}"></option>`)}</datalist>
      ${hint(gems.length?'Choose a skill from the PoB list.':'Enter an exact PoB skill name.')}
    </div>
    <section class="incumbent"><p class="kicker">Current group</p>${skillDetail(g)}</section>
  </div>`
}
function labResult(v) {
  const s=v.state,sim=s.simulation,d=v.draft
  if(!sim||(sim.characterId&&sim.characterId!==v.id)||d.dismissed===simKey(sim))return ''
  const complete=sim.state==='complete',stale=sim.revision&&v.c.revision&&sim.revision!==v.c.revision
  return html`<section class="panel trial-result" id="trial-result" aria-live="polite">
    ${rule('Isolated copy',complete?'Experiment results':sim.state==='error'?'Experiment failed':sim.state==='running'?'Calculating in PoB':'Waiting for the PC',square('hide-result','Hide experiment','close'))}
    ${d.lastExperiment?html`<p class="delta-head">${d.lastExperiment}</p>`:''}
    ${sim.at?hint(html`${stamp(sim.at,true)} · ${sim.revision?'Build '+String(sim.revision).slice(0,10):'Snapshot time unavailable'}`):''}
    ${stale?notice('This result uses an earlier build. Run again to compare with the current snapshot.','warn'):''}
    ${sim.message?notice(sim.message,sim.state==='error'?'warn':'info'):''}
    ${pendingLab(s)&&!sim.message?hint('Queued. The PC must be available to finish this calculation.'):''}
    ${complete?html`
      ${list(sim.lostSkills).length?notice(html`<strong>Lost skills</strong>${lines(sim.lostSkills)}`,'warn'):''}
      ${list(sim.gainedSkills).length?notice(html`<strong>New skills</strong>${lines(sim.gainedSkills)}`,'success'):''}
      ${spiritWarning(sim.after)}
      ${compareStats(sim.before,sim.after)}
      <h3>Calculation assumptions</h3>${lines(sim.assumptions,'No assumptions reported.')}
    `:''}
  </section>`
}
const simKey=sim=>sim?[sim.at,sim.revision,sim.state,sim.id].join('|'):''
function lab(v) {
  const s=v.state,d=v.draft
  const fields=d.kind==='item'?labItem(v):d.kind==='skill'?labSkill(v):atlasPanel(v,true)
  const eligible=d.kind==='item'?itemSlots(list(v.c.items)).includes(d.slot):d.kind==='skill'?list(v.c.skills).some(canReplaceSkill):trialNode(treeModel(v).byId.get(d.node))
  const pending=pendingLab(s)
  const label=d.simulating?'Submitting…':pending?s.simulation.state==='running'?'Calculating…':'Waiting for PC':'Compare in PoB'
  return html`${titleBlock(v,'Preview one change without affecting your character.')}
    <section class="panel experiment">
      ${pending?notice(s.simulation.state==='running'?'The PC is calculating this experiment. Results will appear below.':'An experiment is queued. Wait for the PC to finish before submitting another.'):''}
      <div class="tabs" role="group" aria-label="Experiment type">
        ${[['item','Item'],['skill','Skill'],['passive','Passive']].map(([kind,label])=>html`<button type="button" data-action="kind" data-key="${kind}" aria-pressed="${d.kind===kind}">${label}</button>`)}
      </div>

      ${fields}
      <div class="trial-actions">
        ${button('simulate',label,'lab','primary','',blocked(s)||pending||d.simulating||!v.c.revision||!eligible||staleBuild(v))}
        ${button('discard','Discard experiment','undo','ghost','',pending||d.simulating)}
      </div>
      ${hint(staleBuild(v)?'Build Lab needs a current, confirmed roster entry. Refresh all to check for updates.':netDown(s)?'Reconnect to request a simulation.':'The PC runs this calculation when available. Results are estimates.')}
      <details data-keep="source"><summary>Build used</summary>${hint(html`${stamp(v.c.at)} · ${treeVersion(v.c)} · ${String(v.c.revision||'').slice(0,10)}`)}</details>
    </section>
    ${labResult(v)}`
}

function roster(v) {
  const s=v.state,rows=list(s.roster)
  return html`<h2 id="dialog-title">Characters</h2>
    ${hint(rows.length+' recorded · all leagues')}
    <div class="roster-list">
      ${rows.map(row=>html`<button class="roster-entry" type="button" data-action="character" data-key="${row.id}" aria-pressed="${row.id===v.id}">
        ${characterLabel(row)}
        ${row.id===v.id?icon('check'):icon('next',16)}
        <span class="row-stamp ${row.error||row.missing?'warn-text':''}">${row.missing?'Missing · ':row.error?'Check failed · ':''}Checked ${stamp(row.checkedAt)}</span>
      </button>`)}
    </div>
    ${refreshButton(s,'outline')}`
}
function status(v) {
  const s=v.state,r=s.refresh||{},row=selectedItem(v)
  const age=Date.now()-s.pc?.at
  const pc=s.pc?.state==='offline'?'Unavailable':!netDown(s)&&age>=0&&age<60000&&s.pc?.state==='online'?'Recent contact':'Not confirmed'
  const watcher=s.pc?.watcher
  return html`<h2 id="dialog-title">Refresh all</h2>
    ${watcher==='armed'?hint('At last contact, the PC was set to check all leagues once after play, allowing time for the server to save.'):notice(watcher==='unavailable'?'Automatic session detection is unavailable. Use Refresh all after play.':watcher==='closed'?'The PC companion closed. Reopen it before play or request Refresh all.':'Automatic session detection is unconfirmed. Use Refresh all for a manual check.','warn')}
    <div class="status-hero"><span class="status-dot ${statusColor(s)}"></span><strong>${statusText(s)}</strong></div>
    ${refreshDetail(s)?hint(refreshDetail(s)):''}
    <dl class="rows">
      ${term('This device',netDown(s)?'Offline':'Online')}
      ${term('PC connection',pc)}
      ${term('Session detection at last contact',({armed:'Enabled',closed:'Stopped',unavailable:'Unavailable'})[watcher]||'Unconfirmed')}
      ${s.pc?.at?term('PC last seen',stamp(s.pc.at,true)):''}
      ${r.requestedAt?term('Requested',stamp(r.requestedAt,true)):''}
      ${r.source?term('Trigger',source(r)):''}
      ${r.finishedAt?term('Last attempt',stamp(r.finishedAt,true)):''}
      ${term('Last full success',stamp(r.lastSuccessAt,true))}
      ${term('Characters recorded',list(s.roster).length)}
    </dl>
    ${row?html`<h3>${row.name}</h3><dl class="rows">
      ${term('Last checked',stamp(row.checkedAt||v.c?.checkedAt,true))}
      ${row.updatedAt?term('Data updated',stamp(row.updatedAt,true)):''}
      ${v.c?.at?term('Snapshot shown',stamp(v.c.at,true)):''}
    </dl>`:''}
    ${list(s.roster).filter(item=>item.missing||item.error).map(item=>notice(item.name+' · '+(item.error||'Missing from latest roster'),'warn'))}
    ${hint('Refresh all checks every league. Requests wait for the PC companion and signed-in PoB2. The last confirmed data stays available while the PC sleeps.')}
    ${refreshButton(s)}`
}
function help() {
  return html`<h2 id="dialog-title">Help &amp; privacy</h2>
    ${iconRow('Private on this device','Only the verified owner can open this ledger. The encrypted offline copy is available for up to seven days after online verification. Sign out to clear the local copy and unsaved drafts.','lock')}
    ${iconRow('While the PC sleeps','Read the last confirmed builds and plans. Live requests wait for Exile Ledger on the PC. Refreshing your roster also needs signed-in PoB2.','refresh')}
    ${iconRow('Install on Android','In Chrome, open the menu and select Install app or Add to Home screen. Open Exile Ledger from its icon.','install')}
    ${iconRow('Read-only access','Build Lab runs on copies. Your saved builds and game stay untouched.','shield')}`
}
function account(v) {
  const s=v.state
  return html`<h2 id="dialog-title">Account & app</h2>
    ${button('modal','Sync details','refresh','link','status')}
    ${iconRow('Private ledger','Your saved build is separate from every Lab experiment.','lock')}
    ${s.standalone?iconRow('Installed app','This window is running in standalone mode.','install'):iconRow('Install on Android','Open the browser menu and choose Install app or Add to Home screen.','install')}
    <dl class="rows">
      ${term('Offline launch',s.shellReady?'Ready':'Unconfirmed')}
      ${term('Encrypted copy',s.sealedAt?stamp(s.sealedAt,true):'Not confirmed')}
      ${s.sealedBuilds?term('Builds with offline trees',s.sealedBuilds):''}
      ${s.sealedUntil?term('Offline access until',stamp(s.sealedUntil,true)):''}
    </dl>
    ${accountTools(s)}
    <hr>
    ${hint('Sign out to clear this view and any unsaved drafts on this device.')}
    ${button('signOut','Sign out','exit','outline','',!!s.busy)}`
}
function modal(v) {
  if(!v.modal)return ''
  return html`<dialog class="sheet" aria-labelledby="dialog-title">
    <div class="sheet-scroll" data-scroll="sheet">
      <div class="sheet-top"><p class="kicker">Exile Ledger</p>${square('close','Close dialog','close')}</div>
      ${({roster,status,account,help})[v.modal](v)}
    </div>
  </dialog>`
}
const sections={overview,equipment,skills,tree,sessions,plan:planPage,lab}
function workspace(v) {
  const s=v.state,row=selectedItem(v)
  const stale=staleBuild(v)
  return html`<a href="#ledger-heading" class="skip" data-action="skip">Skip to main content</a>
    <div class="ledger">
      ${sidebar(v)}
      <div class="desk">
        ${top(v)}
        <main class="spread">
          ${messages(v)}
          ${stale?notice(html`<strong>Older copy.</strong> Showing the last imported build from ${stamp(v.c.at)}. Build Lab is paused. ${button('retry','Reload','refresh','link','',!!s.busy)}`,'warn'):''}
          ${v.c?sections[v.page](v):html`<section class="panel empty">
            ${icon('seal',54)}<h1 id="ledger-heading" tabindex="-1">${row?row.name:'Your roster'}</h1>
            ${hint(row?(s.busy?'Loading confirmed details…':'No confirmed build is available on this device.'):'No characters recorded yet. Refresh all to request the first import.')}
            ${row?button('retry','Reload details','refresh','outline','',blocked(s)):''}
            ${refreshButton(s)}
          </section>`}

        </main>
      </div>
      ${mobileNav(v)}
    </div>
    ${modal(v)}`
}

function blankDraft(p) {
  return {
    plan:planCopy(p),savedPlan:canonicalPlan(p),newStep:'',query:'',filter:'all',limit:45,
    camera:{},kind:'item',item:'',gem:'',skill:0,slot:'',dismissed:''
  }
}
function report(v,text,isError=true) {
  v.feedback=text;v.failure=isError
  paint(v)
  if(text) v.root.querySelector('.alerts .notice:last-child')?.scrollIntoView({block:'nearest'})
}
function saveFocus(root) {
  const node=document.activeElement
  if(!node||!root.contains(node))return null
  return {
    name:node.dataset.input,op:node.dataset.action,key:node.dataset.key,atlas:node.hasAttribute('data-atlas'),
    start:node.selectionStart,end:node.selectionEnd,scroll:node.scrollTop
  }
}
function restoreFocus(root,focus) {
  if(!focus)return
  const el=[...root.querySelectorAll('[data-action],[data-input],[data-atlas]')].find(node=>
    (focus.atlas?node.hasAttribute('data-atlas'):node.dataset.input===focus.name&&node.dataset.action===focus.op&&node.dataset.key===focus.key)
    &&node.getClientRects().length>0)
  if(!el)return
  el.focus({preventScroll:true})
  if(focus.start!=null&&focus.end!=null&&el.setSelectionRange)el.setSelectionRange(focus.start,focus.end)
  el.scrollTop=focus.scroll||0
}
function resizePlanField(field) {
  if(!field.matches('.planner textarea')||CSS.supports('field-sizing','content'))return
  field.style.height='auto'
  field.style.height=Math.min(420,field.scrollHeight+3)+'px'
}
function paint(v,reset=false) {
  const {root,state:s}=v
  const ready=s.phase==='ready'
  const focus=reset?null:saveFocus(root)
  const opened=reset?[]:[...root.querySelectorAll('details[data-keep][open]')].map(d=>d.dataset.keep)
  const scrolls=new Map(reset?[]:[...root.querySelectorAll('[data-scroll]')].map(n=>[n.dataset.scroll,[n.scrollTop,n.scrollLeft]]))
  const top=window.scrollY
  const output=markup(ready?workspace(v):cover(v))
  if(!reset&&output===v.lastOutput&&!v.force)return
  v.force=false
  v.lastOutput=output
  v.map?.destroy();v.map=null
  root.querySelector('dialog[open]')?.close()
  root.innerHTML=output
  if(ready&&v.page==='equipment')filterGear(root,v.draft.gear)
  root.querySelectorAll('.planner textarea').forEach(resizePlanField)
  for(const d of root.querySelectorAll('details[data-keep]'))if(opened.includes(d.dataset.keep))d.open=true
  for(const row of root.querySelectorAll('[data-scroll]')) {
    const pos=scrolls.get(row.dataset.scroll)
    if(pos){row.scrollTop=pos[0];row.scrollLeft=pos[1]}
  }
  if(reset)for(const row of root.querySelectorAll('.party [aria-pressed=true]'))row.scrollIntoView({block:'nearest',inline:'nearest'})
  const sheet=root.querySelector('dialog')
  if(sheet){
    sheet.addEventListener('cancel',e=>{e.preventDefault();closeSheet(v)})
    sheet.addEventListener('click',e=>{if(e.target===sheet)closeSheet(v)})
    sheet.showModal()
  }
  paintArt(root)
  const map=root.querySelector('[data-atlas]')
  if(map){
    v.map=new Atlas(map,treeModel(v),v.draft.camera,v.draft.node,id=>pickNode(v,id,false))
  }
  if(!sheet||focus?.op!=='modal')restoreFocus(root,focus)
  if(reset) {
    window.scrollTo(0,0)
    root.querySelector('#ledger-heading')?.focus({preventScroll:true})
  } else if(Math.abs(window.scrollY-top)>2)window.scrollTo(0,top)
}

function navigate(v,page,push=true) {
  if(!Object.hasOwn(sections,page))return
  if(push&&page!==v.page)history.pushState({...history.state,exilePage:page},'')
  if(page==='plan')v.draft.quick=false
  v.page=page;v.modal=null;v.feedback='';v.showReceipt=false
  paint(v,true)
}
function closeSheet(v) {
  const focus=v.beforeModal
  v.modal=null;paint(v)
  restoreFocus(v.root,focus)
}
function pickNode(v,id,centre=true) {
  const g=treeModel(v),n=g.byId.get(id)
  if(!n)return
  v.draft.node=id
  if(centre)v.draft.camera.focus=id
  v.force=true
  paint(v)
  if(centre)v.root.querySelector('.node-info')?.scrollIntoView({block:'nearest'})
}
function updateResultList(v) {
  const target=v.root.querySelector('[data-node-results]')
  if(!target)return
  target.innerHTML=markup(nodeList(v,v.page==='lab'))
  paintArt(target)
  v.lastOutput=null
}
function updateText(v,node) {
  resizePlanField(node)
  const d=v.draft,value=node.value
  const field=node.getAttribute('data-input')
  if(field==='gear'){d.gear=value;filterGear(v.root,value)}
  else if(field==='goal')d.plan.goal=value
  else if(field==='step'&&d.plan.steps[node.dataset.key])d.plan.steps[node.dataset.key].text=value
  else if(field==='new-step')d.newStep=value
  else if(field==='query'){
    d.query=value;d.limit=45
    updateResultList(v)
  }else if(field==='gem'||field==='item')d[field]=value
  const status=v.root.querySelector('[data-plan-status]')
  if(status)status.textContent=netDown(v.state)?'Drafts stay in memory. Reconnect to save.':'Unsaved changes'
  v.lastOutput=null
}
function changeSelection(v,node) {
  const d=v.draft,key=node.dataset.input
  if(!['slot','skill','before','after'].includes(key))return
  d[key]=key==='skill'?Number(node.value):node.value
  if(key==='before'||key==='after') {
    const snaps=historyOf(v)
    const at=Math.max(0,lastChange(snaps))
    if(!d.before&&snaps[at+1])d.before=readKey(snaps[at+1])
    if(!d.after&&snaps[at])d.after=readKey(snaps[at])
  }
  paint(v)
}
function addStep(v) {
  const d=v.draft
  if(!d.newStep.trim())return v.root.querySelector('[data-input="new-step"]')?.focus()
  if(d.plan.steps.length>=12)return report(v,'Remove a step to make room.')
  d.plan.steps.push({text:d.newStep.trim(),done:false})
  d.newStep='';paint(v)
  v.root.querySelector('[data-input="new-step"]')?.focus()
}
async function savePlan(v) {
  const d=v.draft
  if(d.saving||blocked(v.state))return
  if(d.newStep.trim())addStep(v)
  if(!d.planConflict&&!suggestedPlan(v)&&d.savedPlan===canonicalPlan(d.plan))return report(v,planPending(v)?'Waiting for the PC to confirm the plan.':'No unsaved changes.',false)
  const copy=planCopy(d.plan)
  copy.goal=copy.goal.trim()
  for(const step of copy.steps)step.text=step.text.trim()
  if(copy.steps.some(t=>!t.text))return report(v,'Fill in or remove the empty step.')
  if(copy.steps.length>12||d.newStep.trim())return report(v,'The plan has room for 12 steps.')
  d.saving=true;v.feedback='';paint(v)
  try {
    const response=await v.actions.savePlan(copy)
    if(v.draft!==d||v.state.phase!=='ready')return
    if(response!==false&&!v.state.error){
      const confirmed=canonicalPlan(v.state.plans?.[v.id])
      if(confirmed===canonicalPlan(copy)){
        d.savedPlan=confirmed;d.planConflict=false
        v.waitingPlan=planPending(v)?confirmed:''
        report(v,planPending(v)?planQueuedMessage:'Run plan saved.',false)
      }else report(v,'Plan submitted. Waiting for confirmation.',false)
    }
  } finally {
    d.saving=false
    if(v.draft===d)paint(v)
  }
}
async function copyPrompt(v,kind) {
  const c=v.c, d=v.draft
  const context='Use PTI Apps. Get my connected uid from pti_health, then firestore_get_document users/{uid}/trackerData/workspace/exileLedger/v1 for the companion index and commands. '
  const text=context+(kind==='refresh'
    ?'Request one Refresh all for every league using guide.tools.changes and guide.tools.refresh. Reuse any pending roster request. Report confirmed or queued status and last success in IST. Do not poll.'
    :'Review my latest confirmed '+[c.name,c.class,c.league].join(', ')+' build and session changes. Recommend the next run and ask before saving a plan.')
  d.prompt=''
  try {
    await navigator.clipboard.writeText(text)
    if(d===v.draft)report(v,'Prompt copied. Paste it in ChatGPT with PTI Apps enabled.',false)
  } catch {
    if(d!==v.draft)return
    d.prompt=text;paint(v)
    const el=v.root.querySelector('[data-input="prompt"]')
    el?.focus();el?.select()
  }
}

async function simulate(v) {
  const d=v.draft,c=v.c,s=v.state
  if(blocked(s)||pendingLab(s)||d.simulating)return
  if(staleBuild(v))return report(v,'Load the current snapshot before comparing.')
  let request,description
  if(d.kind==='item'){
    if(!itemSlots(list(c.items)).includes(d.slot)||!d.item.trim())return report(v,'Choose a slot and paste the candidate item text.')
    request={kind:'item',slot:d.slot,text:d.item.trim()}
    description='Replace '+d.slot+' · '+(d.item.trim().split(/\r?\n/)[1]||'Candidate item').slice(0,100)
  }else if(d.kind==='skill'){
    const choices=list(s.labOptions?.gems)
    const gem=choices.find(t=>t.toLowerCase()===d.gem.trim().toLowerCase())||(!choices.length&&d.gem.trim())
    const current=list(c.skills)[d.skill]
    if(!gem||!canReplaceSkill(current))return report(v,'Select a replaceable gem and an exact PoB skill name.')
    if(gem===current.name)return report(v,'Choose a different skill to compare.')
    request={kind:'skill',index:d.skill,gem}
    description=skillTitle(current)+' → '+gem
  }else{
    const n=treeModel(v).byId.get(d.node)
    if(!trialNode(n))return report(v,'Choose an allocated or directly adjacent passive.')
    request={kind:'passive',node:n.id,remove:n.allocated}
    description=(n.allocated?'Remove ':'Allocate ')+n.name+' · #'+n.id
  }
  d.lastExperiment=description;d.simulating=true;d.dismissed=simKey(s.simulation);v.feedback=''
  paint(v)
  try {
    await v.actions.simulate(request)
  }finally{
    d.simulating=false
    if(d===v.draft){
      paint(v)
      v.root.querySelector('#trial-result')?.scrollIntoView({block:'start'})
    }
  }
}

async function route(v,el) {
  const {action,key}=el.dataset
  const s=v.state,d=v.draft,i=Number(key)
  v.feedback=''
  if(['signIn','signOut','install','update','dismissError','retry'].includes(action)){
    return v.actions[action]()
  }
  if(action==='help'&&s.phase!=='ready'){
    v.beforeModal=saveFocus(v.root);v.modal='help';paint(v);return
  }
  if(action==='close')return closeSheet(v)
  if(s.phase!=='ready')return
  switch(action) {
    case 'skip':v.root.querySelector('#ledger-heading')?.focus();return
    case 'clear-receipt':v.showReceipt=false;paint(v);return
    case 'modal':
      v.beforeModal=saveFocus(v.root)
      v.modal=key;paint(v);return
    case 'refresh':
      if(v.modal)closeSheet(v)
      if(!blocked(s)&&!running(s))return v.actions.refresh()
      return
    case 'character':
      if(v.modal)closeSheet(v)
      if(key===v.id)return
      return v.actions.select(key)
    case 'history':d.before=d.after='';return navigate(v,'sessions')
    case 'quick-step':{
      if(!d.plan.steps[i]||d.saving||blocked(s)||planPending(v))return
      if(d.planConflict||d.newStep||!d.quick&&canonicalPlan(d.plan)!==d.savedPlan)return navigate(v,'plan')
      d.plan.steps[i].done=!d.plan.steps[i].done
      if(suggestedPlan(v)){d.quick=true;paint(v);return}
      return savePlan(v)
    }
    case 'page':return navigate(v,key)
    case 'zoom':
      if(key==='fit'||key==='all')v.map?.reset(key==='all')
      else v.map?.zoom(key==='in'?1.45:1/1.45)
      return
    case 'filter':d.filter=key;d.limit=45;paint(v);v.root.querySelector('.node-list')?.scrollTo(0,0);return
    case 'node':return pickNode(v,i)
    case 'more-nodes':d.limit+=45;paint(v);return
    case 'review': {
      const snaps=historyOf(v)
      if(!snaps[i+1])return
      d.before=readKey(snaps[i+1])
      d.after=readKey(snaps[i])
      paint(v);v.root.querySelector('#compare')?.scrollIntoView({block:'start'});return
    }
    case 'flip': [d.before,d.after]=[d.after,d.before];paint(v);return
    case 'add-rec': {
      const title=list(s.recommendations)[i]?.title
      if(!title||d.plan.steps.length>=12)return
      d.plan.steps.push({text:title.slice(0,240),done:false});paint(v)
      v.root.querySelector('[data-plan-status]')?.scrollIntoView({block:'nearest'});return
    }
    case 'earlier':case 'later': {
      const target=i+(action==='earlier'?-1:1),steps=d.plan.steps
      if(!steps[target]||!steps[i])return
      ;[steps[target],steps[i]]=[steps[i],steps[target]]
      paint(v)
      v.root.querySelector('[data-input="step"][data-key="'+target+'"]')?.focus()
      return
    }
    case 'toggle': d.plan.steps[i].done=!d.plan.steps[i].done;paint(v);return
    case 'remove-step':d.plan.steps.splice(i,1);paint(v);return
    case 'add-step':return addStep(v)
    case 'reset-plan': {
      const p=s.plans?.[v.id]
      Object.assign(d,{plan:planCopy(p),newStep:'',savedPlan:canonicalPlan(p),planConflict:false})
      v.force=true;paint(v);return
    }
    case 'copy':return copyPrompt(v,key)
    case 'save-plan':return savePlan(v)
    case 'try-item':d.slot=v.c.items[i].slot;d.kind='item';navigate(v,'lab');return
    case 'try-skill':d.skill=i;d.kind='skill';navigate(v,'lab');return
    case 'try-passive':d.node=i;d.camera.focus=i;d.kind='passive';navigate(v,'lab');return
    case 'kind':d.kind=key;paint(v);return
    case 'hide-result':d.dismissed=simKey(s.simulation);paint(v);return
    case 'discard':
      Object.assign(d,{item:'',slot:'',gem:'',skill:0,node:undefined,dismissed:simKey(s.simulation),lastExperiment:''})
      v.force=true;paint(v);return
    case 'simulate':return simulate(v)
  }
}
function init(root) {
  const v={root,state:{},page:'overview',drafts:new Map()}
  root.addEventListener('click',e=>{
    const el=e.target.closest('[data-action]')
    if(!el||el.disabled)return
    e.preventDefault()
    route(v,el).catch(()=>{if(!v.state.error)report(v,'That action could not finish. Please try again.')})
  })
  root.addEventListener('input',e=>{if(e.target.matches('textarea[data-input],input[data-input]'))updateText(v,e.target)})
  root.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.isComposing&&e.target.matches('input[data-input="query"]')){
      const first=root.querySelector('.node-row')
      if(first){e.preventDefault();first.click()}
    }
  })
  root.addEventListener('change',e=>{if(e.target.matches('select[data-input]'))changeSelection(v,e.target)})
  root.addEventListener('submit',e=>{if(e.target.matches('[data-add-step]')){e.preventDefault();addStep(v)}})
  window.addEventListener('popstate',e=>{
    if(v.state.phase!=='ready')return
    if(v.modal)closeSheet(v)
    navigate(v,e.state?.exilePage||'overview',false)
  })
  views.set(root,v)
  return v
}
export function render(root,state,actions) {
  const v=views.get(root)||init(root)
  const prior=v.id
  v.state=state;v.actions=actions
  if(state.phase!=='ready'){
    const helpOpen=v.modal==='help'
    Object.assign(v,{id:null,page:'overview',modal:helpOpen?'help':null,draft:null,c:null,graph:null,graphSource:null,graphKey:null,feedback:'',beforeModal:helpOpen?v.beforeModal:null,waitingPlan:'',showReceipt:false,wasRunning:false})
    v.drafts.clear()
    paint(v,!!prior);return
  }
  v.id=state.selected||list(state.roster)[0]?.id||''
  v.c=state.character?.id===v.id?state.character:null
  if(prior!==v.id){v.modal=null;v.feedback='';v.beforeModal=null;v.waitingPlan=''}
  if(state.refresh?.state!=='complete')v.showReceipt=false
  else if(v.wasRunning)v.showReceipt=true
  v.wasRunning=running(state)
  const current=state.plans?.[v.id]
  if(!v.drafts.has(v.id))v.drafts.set(v.id,blankDraft(current))
  const d=v.draft=v.drafts.get(v.id)
  const remote=canonicalPlan(current)
  if(remote!==d.savedPlan){
    if(d.savedPlan===canonicalPlan(d.plan)||remote===canonicalPlan(d.plan)){
      d.quick=false;d.savedPlan=remote;d.plan=planCopy(current);d.planConflict=false
    }else if(!d.saving)d.planConflict=true
  }
  if(v.waitingPlan&&!planPending(v)){
    if(v.feedback===planQueuedMessage)v.feedback=remote===v.waitingPlan&&!d.planConflict&&!state.error?'Run plan saved.':''
    v.waitingPlan=''
  }
  paint(v,prior!==v.id)
}
