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
const source=s=>s?.session?.simulated||s?.source==='simulated'?'Simulated session':s?.session?.estimated?'Possible missed session':s?.session?.recovered?'Recovered session':({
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
const headings={overview:'Overview',equipment:'Gear',skills:'Skills',tree:'Passive tree',sessions:'History',lab:'Compare'}
const views=new WeakMap()
const selectedItem=(v,id=v.id)=>list(v.state.roster).find(row=>row.id===id)
const staleBuild=v=>{
  const row=selectedItem(v)
  return !!v.c&&(!row||row.missing||!row.revision||row.revision!==v.c.revision)
}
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
          html`<p class="intro">Find your hardest hit, what limits it and which upgrade makes a difference.</p>`}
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

function navItem(v,key,label=headings[key]) {
  const current=v.page===key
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
    ${navItem(v,'overview','Home')}${navItem(v,'equipment','Gear')}${navItem(v,'skills','Skills')}${navItem(v,'tree','Tree')}${navItem(v,'lab','Compare')}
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
      <nav class="chapters" aria-label="Ledger">${[['overview','Overview'],['equipment','Gear'],['skills','Skills'],['tree','Passives'],['sessions','History'],['lab','Compare']].map(([key,label])=>navItem(v,key,label))}</nav>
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

function statsRow(stats,k) {
  return html`<div class="stat stat-${k}"><dt>${statsInfo[k][0]}</dt><dd class="${k==='freeSpirit'&&stats?.[k]<0?'loss':''}">${formatStat(k,stats?.[k])}</dd></div>`
}
const spiritWarning=stats=>finite(stats?.freeSpirit)&&stats.freeSpirit<0?notice('Reservations exceed available Spirit by '+number(-stats.freeSpirit)+'. Check active reservations in PoB before relying on these estimates.','warn'):''
function fullStats(c){
  const a=analysisFor(c),d={...c.stats,hit:a?.base?.hit??c.stats.hit}
  const group=(name,keys)=>html`<div><h3>${name}</h3><dl class="rows stat-rows">${keys.filter(k=>finite(d[k])).map(k=>statsRow(d,k))}</dl></div>`
  return html`<details data-keep="stats" class="breakdown"><summary>All stats &amp; PoB calculations</summary>
    <div class="stat-pair">${group('Defences',['life','es','mana','spirit','freeSpirit','armour','evasion','block','effectiveHP','fire','cold','lightning','chaos'])}
      ${group(d.mainSkill||'Damage',['dps','crit','speed','hit','hitChance','dot'])}</div>
    ${list(c.quests).length?html`<h3>Quest rewards</h3>${lines(c.quests)}`:''}
    <h3>Calculation assumptions</h3>${lines([...list(c.assumptions),...list(a?.assumptions)],'Damage is a PoB estimate.')}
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
const analysisFor=c=>c?.analysis?.revision===c?.revision&&c?.analysis?.skill===c?.stats?.mainSkill?c?.analysis:null
const mainGroup=c=>list(c.skills).find(x=>x.main)||list(c.skills).find(x=>x.name===c.stats.mainSkill)
const metricName=a=>a?.metric==='dps'?'DPS':'hit'
const gainText=(value,suffix='%')=>finite(value)?signed(value)+suffix:'—'
const positive=(value,label='')=>html`<strong class="${value>0?'gain':value<0?'loss':'neutral'}">${gainText(value)}${label}</strong>`
const choiceName=x=>x?.points?x.name+' · '+x.points+' pt'+(x.points>1?'s':''):x?.replaces?x.replaces+' → '+x.name:x?.slot?x.name:'Link '+x.name
function amount(p){
  if(!p?.amount)return 'Price unavailable'
  const val=p.ex>0&&p.amount<1&&p.unit==='divine'?'≈ '+number(p.ex)+' Exalted':(p.amount<.01?p.amount.toPrecision(2):number(p.amount))+' '+p.unit
  return val+' · '+number(p.count)+' listings'+(p.variants>1?' · variants differ':'')
}
function question(id,heading,answer,reading,body){
  return html`<details class="question" data-keep="question-${id}">
    <summary><span class="q-index" aria-hidden="true">0${id}</span><span class="q-main"><strong>${heading}</strong>
    <span class="q-answer">${answer}</span></span>${reading?html`<span class="q-result">${reading}</span>`:''}</summary>
    <div class="evidence">${body}</div>
  </details>`
}
const labelValue=(name,detail,value)=>html`<div class="measure"><div><strong>${name}</strong>${detail?html`<small>${detail}</small>`:''}</div><span>${value}</span></div>`
const cap=(text)=>html`<h3 class="evidence-title">${text}</h3>`
const labelOf=x=>x.slot?x.slot+' · '+x.line:x.name
const struck=(m)=>m&&finite(m.hit)?number(m.hit)+' hit':finite(m?.dps)?number(m.dps)+' DPS':'No hit estimate'
const hitRange=(lo,hi)=>finite(lo)&&hi>0?number(lo)+' – '+number(hi):'—'
function hero(v,a){
  const c=v.c,d=c.stats,m=a?.base||d
  const stat=(label,val)=>html`<div><dt>${label}</dt><dd>${val}</dd></div>`
  return html`<header class="panorama">
    <div class="hero-copy"><p class="kicker">${profile(c)}</p>
      <h1 id="ledger-heading" tabindex="-1">${c.name}</h1>
      <p>${c.league}</p></div>
    <div class="hit-readout"><p>${d.mainSkill}${a?.target?html`<small>${String(a.target).replace('Guardian/Pinnacle Boss','Pinnacle boss')}</small>`:''}</p>
      <dl>${stat(m.hand?'Hit · '+(m.hand==='Main hand'?'main':'off'):'Avg. hit',number(m.hit))}${stat('Crit',formatStat('crit',m.crit))}${stat('DPS',number(m.dps))}</dl>
    </div>
  </header>`
}
function power(v,a,effects){
  const c=v.c,g=mainGroup(c),m=a?.base||c.stats
  const winner=effects.filter(x=>x.loss>0).sort((x,y)=>y.loss-x.loss)[0]
  const causes=winner?html`${labelOf(winner)}`:g?.granted?g.name+' comes from '+g.source:g?.supports?.length?g.name+' with '+g.supports.map(x=>x.name).join(' and '):'PoB selected '+c.stats.mainSkill
  const elements=Object.entries(m.types||{}).sort((x,y)=>y[1]-x[1])
  const total=elements.reduce((n,x)=>n+x[1],0)
  return question(1,'Where is my power coming from?',causes,winner?html`${positive(-winner.loss)} <small>without it</small>`:null,html`
    ${elements.length?html`<div class="mix">${elements.map(([type,val])=>html`<i class="type-${type}" style="flex:${Number(val)||0}"></i>`)}</div>
    <div class="mix-labels">${elements.map(([type,val])=>html`<span>${type} · ${number(val/total*100)}%</span>`)}</div>`:''}
    ${a?html`<div class="facts">
      ${labelValue('Saved target',a.target||a.targetLabel||'PoB default configuration',struck(m))}
      ${labelValue('Normal hit',hitRange(m.min,m.max),number(m.normal))}
      ${m.crit>0?labelValue('Critical hit',hitRange(m.critMin,m.critMax),number(m.critical)):''}
      ${a.boss?labelValue('Standard boss',a.boss.max>0?'Normal hit '+hitRange(a.boss.min,a.boss.max):'PoB target preset',struck(a.boss)):''}
      ${finite(m.chance)?labelValue('Hit chance',m.hand||'Selected skill',number(m.chance)+'%'):''}
    </div>`:''}
    ${a?.boss?.critMax>0&&a.boss.crit>0?hint('Against a standard boss, a critical hit ranges from '+hitRange(a.boss.critMin,a.boss.critMax)+' at '+number(a.boss.crit)+'% critical chance.'):''}
    ${hint('PoB estimates a single hit against its configured target. Enemy life, overlapping hits and phases can change a kill.')}
    ${effects.some(x=>x.loss>0)?html`${cap('What you lose by removing one effect')}
      ${effects.filter(x=>x.loss>0).sort((x,y)=>y.loss-x.loss).slice(0,8).map(x=>labelValue(x.line,x.slot||'Support',positive(-x.loss,' '+metricName(a))))}
      ${hint('Each change starts from the equipped build. These percentages overlap.')}`:''}
    ${list(a?.skills).length?html`${cap('Damage by skill')}
      ${a.skills.map(s=>labelValue(s.name,s.result.hit!=null?number(s.result.hit)+' average hit':'Hit unavailable',number(s.result.dps)+' DPS'))}`:''}
    ${button('page','See skills & supports','skills','link','skills')}
    ${fullStats(c)}
  `)
}
function constraints(v,a,effects){
  const c=v.c,g=mainGroup(c),warn=[...new Set([...list(c.warnings),...list(a?.warnings)])]
  const zero=effects.filter(x=>x.loss===0&&x.without?.dps!=null&&a?.base?.dps===x.without.dps&&/damage|attack|spell|accuracy|cast speed|crit|penetrat/i.test(x.line))
  const critLock=c.stats.crit===0&&g?.supports?.some(x=>x.enabled!==false&&x.name==='Controlled Destruction')
  const loss=effects.filter(x=>x.loss<0).sort((x,y)=>x.loss-y.loss)[0]
  const risks=g?.granted?'Replacing '+g.slot+' can remove '+g.name+'.':''
  const chance=a?.base?.chance??c.stats.hitChance
  const first=c.stats.freeSpirit<0?'Spirit shortfall of '+number(-c.stats.freeSpirit)+'. Check reservations.':
    chance>0&&chance<90?'Only '+number(chance)+'% chance to hit. Check accuracy against '+(a?.target||'this target')+'.':
    critLock?'Controlled Destruction prevents critical hits.':
    loss?'Removing '+loss.line+' raises '+metricName(a)+' by '+number(-loss.loss)+'%.':
    zero.length?zero[0].line+' adds no measured damage to '+c.stats.mainSkill+'.':
    warn[0]||risks||(!a?'Only imported requirements are available.':'No blocking issue reported for '+c.stats.mainSkill+'.')
  const flagged=warn.filter(x=>x!==first&&!x.includes('grants '+g?.name)&&!(critLock&&x.includes('Controlled Destruction')))
  const rewards=[...new Set([...list(c.quests),...list(a?.questStats)])]
  return question(2,'What’s holding me back?',first,null,html`
    ${risks?hint(risks):''}
    ${flagged.length?lines(flagged):''}
    ${zero.length?html`${cap('No measured hit or DPS gain')}
      ${zero.map(x=>labelValue(x.line,x.slot||'Support','0%'))}
      ${hint('These can still affect survivability, utility, other skills or conditions outside the model.')}`:''}
    ${cap('Requirements & defences')}
    ${labelValue('Free Spirit','After reservations',number(c.stats.freeSpirit))}
    ${labelValue('Elemental resistance','Fire / Cold / Lightning',['fire','cold','lightning'].map(k=>formatStat(k,c.stats[k])).join(' / '))}
    ${labelValue('Life / Shield / Mana','Current build',[c.stats.life,c.stats.es,c.stats.mana].map(number).join(' / '))}
    ${cap('Permanent rewards')}
    ${lines(rewards,'No rewards confirmed in this import.')}
    ${hint('Only granted bonuses visible in the character import can be confirmed.')}
    ${button('page','Inspect equipment','equipment','link','equipment')}
  `)
}
function costs(x,a){
  const lost=[]
  const m=x.after
  for(const [k,label] of [['life','life'],['es','shield'],['fire','fire resist'],['cold','cold resist'],['lightning','lightning resist'],['spirit','free Spirit'],['dps','DPS']]){
    if(finite(m?.[k])&&finite(a?.base[k])&&m[k]<a.base[k]-.01)lost.push(signed(m[k]-a.base[k])+' '+label)
  }
  if(finite(m?.chance)&&m.chance<a?.base?.chance)lost.unshift(signed(m.chance-a.base.chance)+' pp hit chance')
  if(m?.cost>a?.base?.cost)lost.push('+'+number(m.cost-a.base.cost)+' mana cost')
  return lost.length?' · '+lost.slice(0,3).join(', '):''
}
function upgrades(v,a){
  const paths=list(a?.paths),supports=list(a?.supports),uniques=list(a?.uniques)
  const best=[...paths,...supports,...uniques].sort((x,y)=>y.gain-x.gain)[0]
  const skill=a?.skill||v.c.stats.mainSkill, metric=metricName(a)
  const find=a?.base?.block?'Resolve '+a.base.block.toLowerCase()+' before ranking upgrades.':best?choiceName(best)+(best.slot?' · '+best.slot:''):!a?'Waiting for a verified PoB comparison.':'No verified increase among the changes checked.'
  const gain=best&&!a?.base?.block?positive(best.gain,' '+metric):null
  const row=(x,detail)=>labelValue(x.name,detail+costs(x,a),positive(x.gain))
  return question(3,'What gives me the biggest damage increase?',find,gain,html`
    ${a?.base?.block?hint('PoB reports a resource or attribute shortfall. Only candidates passing the model’s requirements are ranked.'):''}
    ${best?html`${labelValue(skill+' · '+metric,'Best tested single change',number(a.base[a.metric])+' → '+number(best.after[a.metric]))}`:''}
    ${paths.length?html`${cap('Passives by gain per point')}
      ${paths.slice(0,5).map(x=>html`<div class="path-choice">${row(x,number(x.perPoint)+'% per point · '+list(x.route).map(p=>p.name).join(' → '))}
      ${button('route','Show on tree','tree','link',x.id)}</div>`)}`:''}
    ${supports.length?html`${cap('Support alternatives')}
      ${supports.slice(0,5).map(x=>row(x,x.replaces?'Replace '+x.replaces:'Requires an open support socket'))}`:''}
    ${uniques.length?html`${cap('Equipment by damage')}
      ${uniques.slice(0,3).map(x=>row(x,x.slot+' · '+amount(x.price)))}`:''}
    ${a?hint(number(a.tests)+' PoB calculations · '+metric+' change for '+skill+(a.target?' against '+a.target:'')+'. Check access to the gem tier, points, sockets and attributes.'):hint('The PC calculates this list from the saved build.')}
    ${button('page','Compare another change','lab','link','lab')}
  `)
}
function shopping(v,a,effects){
  const gear=list(a?.uniques),craft=list(a?.craft)
  const pick=gear.find(x=>x.name===a?.bestValue)||gear.find(x=>x.price)||gear[0]
  const keep=effects.filter(x=>x.slot&&x.loss>0).sort((x,y)=>y.loss-x.loss)[0]
  const g=mainGroup(v.c),market=a?.market
  const old=market?.stale||Date.now()-(market?.at||0)>7200000
  const first=a?.base?.block==='Insufficient Spirit'?'Review Spirit costs before spending currency.':pick?pick.name+' · '+(pick.price?amount(pick.price).split(' · ')[0]+(old?' (older price)':''):pick.slot):craft.length?craft[0].slot+' · '+craft[0].name:keep?'Look for '+keep.line+' on '+keep.slot:g?.granted?'Keep a source of '+g.name+' when swapping '+g.slot+'.':'Compare a drop against '+v.c.stats.mainSkill+'.'
  return question(4,'What should I look for, buy or craft?',first,pick?positive(pick.gain,' '+metricName(a)):null,html`
    ${gear.length?html`${cap(a.bestValue?'Unique upgrades · best value first':'Unique upgrades')}
      ${[pick,...gear.filter(x=>x!==pick)].slice(0,6).map(x=>labelValue(x.name,x.slot+' · '+amount(x.price)+costs(x,a),positive(x.gain)))}
      ${hint('PoB uses a modelled roll. Prices vary by roll and availability. Gains are separate, even for two ring slots.')}`:''}
    ${market?.at?html`<p class="small">poe.ninja · ${v.c.league} · ${old?'Older prices · ':''}${stamp(market.at)}</p>`:hint('No verified unique price feed for this snapshot.')}
    ${market?.rate?.exPerDiv?hint(html`GGG exchange · 1 Divine ≈ ${number(market.rate.exPerDiv)} Exalted · ${stamp(market.rate.hour)}`):''}
    ${craft.length?html`${cap('Modifiers worth looking for')}
      ${craft.slice(0,6).map(x=>labelValue(x.name,x.slot+' · '+x.affix+' · item level '+x.level+'+'+costs(x,a),positive(x.gain)))}
      ${hint('One hypothetical high roll at a time. Check open affixes and conflicting modifiers before spending currency.')}`:''}
    ${hint('Copy an item in game and paste it here to compare. Your backpack and stash stay private.')}
    ${button('page','Compare an item','lab','outline','lab')}
  `)
}
function latest(v){
  const snapshots=historyOf(v).filter(x=>!x.session?.simulated&&x.source!=='simulated')
  const end=snapshots[0]
  const after=snapshots.findIndex(x=>x.source==='session'&&!x.session?.estimated)
  const prev=after>=0?snapshots[after+1]:snapshots[1]
  const current=after>=0?snapshots[after]:end
  const changed=prev&&current&&differs(prev,current)
  const answer=prev?changed?smallDelta(prev,current):after>=0?'No build or XP changes in the last session.':'No changes since the previous check.':'First confirmed build. Waiting for another check.'
  const comparable=prev&&current&&prev.stats.mainSkill===current.stats.mainSkill&&prev.stats.hit>0&&finite(current.stats.hit)
  return question(5,'What changed since I last played?',answer,comparable&&changed&&current.stats.hit!==prev.stats.hit?positive((current.stats.hit/prev.stats.hit-1)*100,' hit'):null,html`
    ${current?hint(html`${source(current)} · ${stamp(readTime(current))}`):''}
    ${prev?hint(html`Compared with ${stamp(readTime(prev))} · ${source(prev)}`):''}
    ${changed?html`${labelValue('Selected skill',prev.stats.mainSkill,current.stats.mainSkill)}
      ${comparable?labelValue('Average hit',number(prev.stats.hit)+' → '+number(current.stats.hit),delta('hit',prev.stats.hit,current.stats.hit)):''}
      ${changes(prev,current).items.map(([a,b])=>labelValue((a||b).slot,slotItem(a),slotItem(b)))}`:''}
    ${after<0?hint('No confirmed game exit in this history. This compares roster checks.'):''}
    ${after>0&&end&&differs(current,end)?hint('A newer manual check found more changes. Open history to compare.'):''}
    ${button('history','Compare saved builds','sessions','link')}
  `)
}
function overview(v) {
  const a=analysisFor(v.c),row=selectedItem(v)
  const effects=[...list(a?.links),...list(a?.lines)].filter(x=>x.line&&finite(x.loss))
  return html`${hero(v,a)}
    ${a&&row?.analysisError?notice('The last recalculation failed. Showing the previous verified analysis for this build.','warn'):''}
    ${!a&&row?.analysisError?notice('PoB could not verify all comparisons for this character. Showing the saved build.','warn'):''}
    <section class="questions" aria-label="Character analysis">
      ${power(v,a,effects)}${constraints(v,a,effects)}${upgrades(v,a)}${shopping(v,a,effects)}${latest(v)}
    </section>
    <div class="footnotes">
      <button data-action="modal" data-key="status"><i class="status-dot ${statusColor(v.state)}"></i>${stamp(row?.checkedAt||v.c.checkedAt)} · ${a?number(a.tests)+' calculations':'Saved build'}</button>
      ${button('modal','Compare roster','person','link','roster')}
      ${button('copy','Copy for ChatGPT','copy','link','discussion')}
    </div>
    ${v.draft.prompt?html`<label>Discussion prompt<textarea readonly rows="5" data-input="prompt">${v.draft.prompt}</textarea></label>`:''}
    ${list(a?.incomplete).length?hint('Some comparisons were skipped · '+a.incomplete.join(', ')):''}
  `
}
function titleBlock(v,subtitle) {
  return html`<div class="page-title">
    <div><p class="kicker">${v.c.name} · ${profile(v.c)}</p><h1 id="ledger-heading" tabindex="-1">${headings[v.page]}</h1>
      ${subtitle?hint(subtitle):''}

    </div>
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
function equipmentLines(c,item){
  const a=analysisFor(c)
  if(!a||!list(item.mods).length)return lines(item.mods,item.text?'':'No modifiers recorded.','mods')
  const normalize=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'')
  return html`<ul class="mods annotated">${item.mods.map(line=>{
    const effect=list(a.lines).find(x=>x.slot===item.slot&&normalize(x.line)===normalize(line))
    const grant=list(c.skills).find(g=>g.granted&&g.slot===item.slot&&line.includes(g.name))
    return html`<li>${line}${grant?html`<small>Grants ${grant.name}</small>`:effect&&finite(effect.loss)?
      html`<small class="${effect.loss?'':'quiet'}">${effect.loss?'Without this · '+gainText(-effect.loss)+' '+metricName(a):
        finite(effect.without?.dps)&&effect.without.dps!==a.base.dps?'Affects DPS, same hit':'No measured '+metricName(a)+' change'}</small>`:''}</li>`
  })}</ul>`
}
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
          <div>${equipmentLines(v.c,item)}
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
function skillMeasure(c,g){
  const m=list(analysisFor(c)?.skills).find(s=>s.group===g.group)?.result
  return m?html`<p class="skill-numbers">${struck(m)}${finite(m.hit)&&finite(m.dps)?' · '+number(m.dps)+' DPS':''}</p>`:''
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
        <h2>${skillTitle(g)}</h2>${skillMeasure(v.c,g)}<small>${[gemTraits(g),g.source].filter(Boolean).join(' · ')}</small></div>
        <div>${list(g.supports).length?supports(g):''}</div>
        ${canReplaceSkill(g)?button('try-skill','Compare','lab','outline',i):slot>=0&&canReplaceItem(v.c.items[slot])?button('try-item','Compare item','lab','outline',slot):''}
      </article>`
    })}</div>${groups.length?'':notice('No skills recorded.')}`
}
function treeModel(v) {
  const analysis=analysisFor(v.c)
  const key=[v.id,v.c?.revision,v.c?.treeVersion,analysis?.at,list(v.c?.passives).join(',')].join('|')
  if(v.graphKey!==key||v.graphSource!==v.state.tree) {
    v.graphKey=key;v.graphSource=v.state.tree
    v.graph=graphFor(v.state.tree,list(v.c?.passives))
    // Keep the shared atlas immutable. A class can replace an entire starting
    // branch. Older reports only include the matching names along ranked paths.
    const overrides=list(analysis?.passiveOverrides)
    for(const entry of overrides){
      const node=v.graph.byId.get(Number(entry.id))
      if(node&&!node.allocated){node.name=entry.name;node.stats=list(entry.stats)}
    }
    if(!analysis?.passiveOverrides)for(const path of list(analysis?.paths))for(const entry of list(path.route)){
      const node=v.graph.byId.get(Number(entry.id))
      if(node&&!node.allocated&&entry.name&&node.name!==entry.name){node.name=entry.name;node.stats=[]}
    }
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
  const a=analysisFor(v.c), path=list(a?.paths).find(x=>x.id===n.id)
  return html`<div class="node-info" aria-live="polite">
    <p class="kicker">${n.allocated?'Allocated':n.adjacent?'Adjacent':'Unallocated'}${choiceSet(n)?' · '+choiceSet(n):''} · #${n.id}</p>
    <h3>${n.name}</h3>
    ${path?html`<p class="route-note">${positive(path.gain,' '+metricName(a))} · ${path.points} pt · ${list(path.route).map(p=>p.name).join(' → ')}</p>`:''}
    ${lines(n.stats,n.plotted?'No additional stats listed.':'This ID is absent from the map.')}
    ${lab?hint(canTry?(n.allocated?'Try removing this passive.':'Try allocating this passive.'):'Choose an allocated or directly adjacent node.'):
      canTry?button('try-passive',n.allocated?'Compare removal':'Compare addition','lab','link',n.id):
      hint(n.allocated?'This node stays in place.':'Only adjacent nodes can be added in Compare.')}
  </div>`
}
function atlasPanel(v,lab=false) {
  const g=treeModel(v),d=v.draft
  if(!g.byId.has(d.node)&&!lab&&g.byId.has(d.camera.focus))d.node=d.camera.focus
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

function compareStats(a={},b={},eligible=true) {
  a=a||{};b=b||{}
  const skillsMatch=a.mainSkill===b.mainSkill&&eligible
  const keys=Object.keys(statsInfo).filter(k=>finite(a[k])||finite(b[k])).filter(k=>skillsMatch||!['hit','dps','speed','dot','crit','hitChance'].includes(k))
  return html`<div class="stat-table">
    ${(a.mainSkill||b.mainSkill)?hint(a.mainSkill===b.mainSkill?'Main skill · '+(a.mainSkill||'Unknown'):'Main skill changed from '+(a.mainSkill||'none')+' to '+(b.mainSkill||'none')+'. Damage changes are hidden because the skills differ.'):''}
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
      ${hint('Paste directly on Home for automatic comparison when the slot is clear. Choose a slot here for rings or swaps.')}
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
      ${sim.comparable===false||sim.before?.mainSkill!==sim.after?.mainSkill?notice('This change breaks the selected skill comparison. Review skill grants before swapping.','warn'):''}
      ${compareStats(sim.before,sim.after,sim.comparable!==false)}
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
      ${hint(staleBuild(v)?'A current build is required. Refresh all to check for updates.':netDown(s)?'Reconnect to request a simulation.':'The PC runs this calculation when available. Results are estimates.')}
      <details data-keep="source"><summary>Build used</summary>${hint(html`${stamp(v.c.at)} · ${treeVersion(v.c)} · ${String(v.c.revision||'').slice(0,10)}`)}</details>
    </section>
    ${labResult(v)}`
}

function roster(v) {
  const s=v.state,rows=list(s.roster)
  return html`<h2 id="dialog-title">Characters</h2>
    ${hint(rows.length+' characters · PoB estimates for each selected skill')}
    <div class="roster-list">
      ${rows.map(row=>html`<button class="roster-entry" type="button" data-action="character" data-key="${row.id}" aria-pressed="${row.id===v.id}">
        ${characterLabel(row)}
        ${row.id===v.id?icon('check'):icon('next',16)}
        ${row.summary?html`<span class="row-stamp roster-metric">${row.summary.skill} · ${struck(row.summary)} · ${formatStat('crit',row.summary.crit)} crit
        ${row.summary.best?html`<small>${row.summary.best.name} · ${positive(row.summary.best.gain,' '+row.summary.best.metric)}</small>`:''}</span>`:''}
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
    ${iconRow('While the PC sleeps','Review the last confirmed builds and comparisons. Live requests wait for Exile Ledger on the PC. Refreshing your roster also needs signed-in PoB2.','refresh')}
    ${iconRow('Install on Android','In Chrome, open the menu and select Install app or Add to Home screen. Open Exile Ledger from its icon.','install')}
    ${iconRow('Read-only access','Compare runs on copies. Your saved builds and game stay untouched.','shield')}`
}
function account(v) {
  const s=v.state
  return html`<h2 id="dialog-title">Account & app</h2>
    ${button('modal','Sync details','refresh','link','status')}
    ${iconRow('Private ledger','Comparisons use a copy. Your character and saved PoB builds stay untouched.','lock')}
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
const sections={overview,equipment,skills,tree,sessions,lab}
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
          ${stale?notice(html`<strong>Older copy.</strong> Showing the last imported build from ${stamp(v.c.at)}. Comparisons are paused. ${button('retry','Reload','refresh','link','',!!s.busy)}`,'warn'):''}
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

function blankDraft() {
  return {
    query:'',filter:'all',limit:45,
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
    const graph=treeModel(v),routes=list(analysisFor(v.c)?.paths)
    graph.route=list(routes.find(x=>x.id===v.draft.node)?.route).map(p=>p.id)
    v.map=new Atlas(map,graph,v.draft.camera,v.draft.node,id=>pickNode(v,id,false))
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
  const d=v.draft,value=node.value
  const field=node.getAttribute('data-input')
  if(field==='gear'){d.gear=value;filterGear(v.root,value)}
  else if(field==='query'){
    d.query=value;d.limit=45
    updateResultList(v)
  }else if(field==='gem'||field==='item')d[field]=value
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
async function copyPrompt(v,kind) {
  const c=v.c, d=v.draft
  const context='Use PTI Apps. Get my connected uid from pti_health, then firestore_get_document users/{uid}/trackerData/workspace/exileLedger/v1 for the companion index and commands. '
  const text=context+(kind==='refresh'
    ?'Request one Refresh all for every league using guide.tools.changes and guide.tools.refresh. Reuse any pending roster request. Report confirmed or queued status and last success in IST. Do not poll.'
    :'Review my latest confirmed '+[c.name,c.class,c.league].join(', ')+' build and session changes. Read characters/{id}.analysis. Explain power sources, bottlenecks, biggest tested single-hit gain, what to buy or craft and what changed. Separate boss estimates, market age, resource tradeoffs and unverified assumptions.')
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
    case 'copy':return copyPrompt(v,key)
    case 'route':d.node=i;d.camera.focus=i;return navigate(v,'tree')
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
function inferSlot(text,c){
  const kind=text.match(/^Item Class:\s*([^\r\n]+)/im)?.[1]||''
  const known=c.items.find(i=>i.base&&text.split(/\r?\n/).slice(0,5).includes(i.base))
  if(known&&!/Swap|Ring|Jewel|Flask|Charm/.test(known.slot))return known.slot
  return [/^Helmets?$/i,/^Body Armours?$/i,/^Gloves$/i,/^Boots$/i,/^Amulets?$/i,/^Belts?$/i,
    /shields?|quivers?|foc(i|us)|buckler/i,/maces?|quarterstaves|staves|staff|wand|spear|crossbow|bow|sword|axe|flail|dagger|talisman|sceptre/i]
    .map((re,i)=>re.test(kind)?['Helmet','Body Armour','Gloves','Boots','Amulet','Belt','Weapon 2','Weapon 1'][i]:null).find(Boolean)
}
// Respond exclusively to the owner's actual Paste action in this app.
function pasteItem(v,e){
  if(!e.isTrusted||v.modal||!v.c||!['overview','equipment','lab'].includes(v.page)||v.state.phase!=='ready')return
  const field=e.target.closest('textarea,input,select,[contenteditable]')
  if(field&&field.dataset.input!=='item')return
  const value=e.clipboardData?.getData('text/plain')?.trim()
  if(!value||!/^Rarity:\s*(?:Normal|Magic|Rare|Unique|Relic)\s*$/im.test(value)||value.length>12000)return
  e.preventDefault()
  const item=value.split(/\r?\n/).filter(s=>!/^Unique ID:/i.test(s)).join('\n')
  const guessed=inferSlot(item,v.c)
  const d=v.draft
  d.kind='item';d.item=item
  if(guessed&&!field)d.slot=guessed
  else if(!d.slot&&guessed)d.slot=guessed
  navigate(v,'lab')
  if(!field&&guessed&&!pendingLab(v.state)&&!blocked(v.state)&&!staleBuild(v))void simulate(v).catch(()=>report(v,'Could not submit this item. Try Compare again.'))
  else v.root.querySelector('[data-input="slot"]')?.focus()
}
function init(root) {
  const v={root,state:{},page:'overview',drafts:new Map()}
  document.addEventListener('paste',e=>pasteItem(v,e))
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
    Object.assign(v,{id:null,page:'overview',modal:helpOpen?'help':null,draft:null,c:null,graph:null,graphSource:null,graphKey:null,feedback:'',beforeModal:helpOpen?v.beforeModal:null,showReceipt:false,wasRunning:false})
    v.drafts.clear()
    paint(v,!!prior);return
  }
  v.id=state.selected||list(state.roster)[0]?.id||''
  v.c=state.character?.id===v.id?state.character:null
  if(prior!==v.id){v.modal=null;v.feedback='';v.beforeModal=null}
  if(state.refresh?.state!=='complete')v.showReceipt=false
  else if(v.wasRunning)v.showReceipt=true
  v.wasRunning=running(state)
  if(!v.drafts.has(v.id))v.drafts.set(v.id,blankDraft())
  v.draft=v.drafts.get(v.id)
  paint(v,prior!==v.id)
}
