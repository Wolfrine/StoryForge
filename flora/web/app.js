import * as api from './studio.js'
import {
  createIcons, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Camera,
  Check, ChevronDown, ChevronRight, CircleUserRound, Download, Expand, Flower2,
  Heart, ImagePlus, Images, Leaf, LockKeyhole, LogOut, MessageCircle, Mic, Pencil,
  Plus, Ruler, Send, Share2, Square, Trophy, X
} from 'lucide'

const icons = { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Camera,
  Check, ChevronDown, ChevronRight, CircleUserRound, Download, Expand, Flower2,
  Heart, ImagePlus, Images, Leaf, LockKeyhole, LogOut, MessageCircle, Mic, Pencil,
  Plus, Ruler, Send, Share2, Square, Trophy, X }
const $ = selector => document.querySelector(selector)
const root = $('#atelier')
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]))
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`
const item = (list, id) => list?.find(row => row.id === id)
const thumb = url => /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url) ? esc(url) : ''
const short = (text, n = 76) => text?.length > n ? text.slice(0, n).trim() + '…' : text
const date = ms => ms ? new Date(ms).toLocaleDateString('en-GB', {day:'numeric',month:'short',year:'numeric'}) : ''
const option = (value, text, current) => `<option value="${esc(value)}" ${current === value ? 'selected' : ''}>${esc(text)}</option>`
const button = (action, label, glyph, cls = 'line', id = '') =>
  `<button type="button" data-do="${action}" data-id="${esc(id)}" class="${cls}">${glyph ? icon(glyph) : ''}${esc(label)}</button>`
const circle = (action, label, glyph, id = '', cls = '') =>
  `<button type="button" class="circle ${cls}" data-do="${action}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${icon(glyph)}</button>`
const wordmark = `<span class="wordmark">${icon('Flower2')}<span>Flora <i>Atelier</i></span></span>`
const hero = `<img class="hero" src="hero.webp" alt="Sculptural botanical still life">`
const pages = { home:['Studio','Flower2'], gallery:['Gallery','Images'], competitions:['Competitions','Trophy'], portfolio:['Portfolio','BookOpen'] }
const labels = {reason:'Discuss an idea', generate:'Create concepts', edit:'Refine this design', critique:'Critique a photo', build:'Construction plan'}
const inFlight = job => job.status === 'queued' || job.status === 'running'
const workName = w => w.title || (w.portfolio ? 'Portfolio piece' : 'Untitled study')
const comp = id => item(data.competitions, id)
const work = id => item(data.works, id)
const job = id => item(data.jobs, id)
const thread = id => data.jobs.filter(j => (j.threadId || j.id) === id)
let data = {}, route = {page:'home'}, drafts = {}, pending = false, mic, toastTimer, fullImage
let lang = 'en-IN'
const viewer = $('#viewer')
viewer.addEventListener('close', () => viewer.querySelector('img').removeAttribute('src'))
viewer.addEventListener('click', e => { if (e.target === viewer) viewer.close() })

function notify(message, error = false) {
  clearTimeout(toastTimer)
  $('#notice').textContent = message
  $('#notice').classList.toggle('problem', error)
  toastTimer = setTimeout(() => { $('#notice').textContent = '' }, error ? 8000 : 3600)
}

function welcome() {
  return `<main class="cover">
    <figure>${hero}</figure>
    <section>
      <div class="coverMark">${icon('Flower2')} <span>Private studio</span></div>
      <div class="intro">
        <h1>Flora <i>Atelier</i></h1>
        <p>Explore a floral idea, refine its form and plan how to bring it to life.</p>
        <button data-do="login" class="primary forward">Continue with Google ${icon('ArrowRight')}</button>
        <div class="quiet">${icon('LockKeyhole')} Access by invitation only</div>
        ${data.local ? button('preview','Open local studio', 'ArrowUpRight', 'text') : ''}
        ${data.error ? `<p role="alert" class="error">${esc(data.error)}</p>` : ''}
      </div>
    </section>
  </main>`
}

function header() {
  const active = ({work:work(route.id)?.portfolio ? 'portfolio' : 'gallery',
    competition:'competitions', rules:'competitions', upload:'portfolio', compose:'home'})[route.page] || route.page
  return `<header>
    <button data-do="home" aria-label="Flora Atelier home">${wordmark}</button>
    <nav aria-label="Studio navigation">${Object.entries(pages).map(([key,[text,glyph]]) =>
      `<button type="button" data-do="${key}" ${active === key ? 'aria-current="page"' : ''}>${icon(glyph)}${text}</button>`).join('')}</nav>
    ${circle('settings','Studio settings','CircleUserRound')}
  </header>
  ${data.local ? '<aside class="local">Local workspace · AI unavailable</aside>' : ''}
  ${data.error ? `<aside class="error" role="alert">${esc(data.error)}</aside>` : ''}`
}

function heading(title, tag, action = '', back = true) {
  return `<div class="heading"><div>
    ${back ? button('back','Back','ArrowLeft','text back') : ''}
    ${tag ? `<div class="tag">${esc(tag)}</div>` : ''}
    <h1>${esc(title)}</h1></div>${action}</div>`
}
function linkRow(action, title, caption, id, glyph = '') {
  return `<button class="row" data-do="${action}" data-id="${esc(id)}">
    ${glyph ? icon(glyph) : ''}<span><strong>${esc(title)}</strong>
    ${caption ? `<small>${esc(caption)}</small>` : ''}</span>${icon('ChevronRight')}</button>`
}
const sizes = c => [c.height,c.width,c.depth].map(n => n || '–').join(' × ') + ' cm'
const classes = list => list.map(c => linkRow('competition', c.title, sizes(c), c.id, 'Trophy')).join('')
const personal = () => data.works.filter(w => w.portfolio)
const concepts = () => data.works.filter(w => !w.portfolio)
const statusText = {done:'Finished', queued:'Queued', running:'In progress', cancelled:'Cancelled', failed:'Needs attention'}
function studies(list) {
  const ids = new Set()
  return list.filter(j => {
    const id = j.threadId || j.id
    if (ids.has(id)) return false
    ids.add(id)
    return true
  })
}
const studyRows = list => list.map(j =>
  linkRow('thread', short(j.prompt || labels[j.kind]), [statusText[j.status], date(j.created)].filter(Boolean).join(' · '), j.threadId || j.id,
    j.kind === 'generate' || j.kind === 'edit' ? 'Images' : 'MessageCircle')).join('')
const section = (title, more, children) => `<section class="chapter">
  <div class="between"><h2>${esc(title)}</h2>${more}</div>${children}</section>`
function home() {
  const all = studies(data.jobs).sort((a,b) => Number(inFlight(b)) - Number(inFlight(a)))
  const recent = concepts().slice(0,4)
  return `<main>
    <section class="feature">
      <figure>${hero}</figure>
      <div class="begin">
        <div class="tag">Your studio</div>
        <h1>What would you like to <i>create?</i></h1>
        <button class="primary forward" data-do="generate">New design ${icon('ArrowRight')}</button>
        <div class="ways">
          ${button('reason','Discuss an idea','MessageCircle','text')}
          ${button('critique','Critique a photo','Camera','text')}
        </div>
      </div>
    </section>
    ${all.length ? section('Continue a study',button('history','All studies','ArrowUpRight','text'),studyRows(all.slice(0,3))) : ''}
    ${recent.length ? section('Recent designs',button('gallery','Gallery','ArrowUpRight','text'),grid(recent)) : ''}
    ${data.competitions.length ? section('Competitions',button('competitions','View all','ArrowUpRight','text'),classes(data.competitions.slice(0,2)))
      : section('Work with a brief','',linkRow('rules','Add a competition','Keep class rules and dimensions with your designs.','','Ruler'))}
  </main>`
}

const favorite = w => circle('favorite',w.favorite ? 'Remove from shortlist' : 'Add to shortlist','Heart',w.id,'heart' + (w.favorite ? ' liked':''))
function grid(list) {
  return `<div class="grid">${list.map(w => `<article>
    <button class="tile" data-do="work" data-id="${esc(w.id)}">
      <img src="${thumb(w.thumb)}" loading="lazy" alt="">
      <strong>${esc(workName(w))}</strong>
      <small>${esc(comp(w.competitionId)?.title || date(w.created))}</small>
    </button>${favorite(w)}</article>`).join('')}</div>`
}
const empty = (title, note, action, glyph='Leaf') => `<div class="empty">${icon(glyph)}<h2>${esc(title)}</h2><p>${esc(note)}</p>${action}</div>`
const start = () => button('generate','New design','Plus','primary')
const filters = [['gallery','Designs'],['shortlist','Shortlist'],['history','Studies']]
function gallery() {
  const list = route.filter === 'shortlist' ? data.works.filter(w => w.favorite) : concepts()
  return `<main>${heading('Gallery','',start(),false)}
    <div class="tabs">${filters.map(([key,label]) => `<button data-do="${key}" aria-pressed="${key === (route.filter || 'gallery')}">${label}</button>`).join('')}</div>
    ${route.filter === 'history' ? (studyRows(studies(data.jobs)) || empty('Start a study','Find every conversation here, including work in progress.',button('reason','Discuss an idea','MessageCircle'),'MessageCircle'))
      : list.length ? grid(list) : route.filter === 'shortlist'
        ? empty('Keep your favourites close','Tap the heart on any design or portfolio piece to add it here.',button('gallery','View designs','Images'),'Heart')
        : empty('Your first design','Create a concept from a feeling, a material, or a sketch.',button('generate','Create a concept','Pencil'),'Images')}
  </main>`
}
function portfolio() {
  return `<main>${heading('Portfolio','',button('upload','Add work','Plus','primary'),false)}
    <p class="sub">Photographs of your own work, private to the studio.</p>
    ${personal().length ? grid(personal()) : empty('Begin your collection','Save a finished piece and note how it was made.',button('upload','Choose a photograph','ImagePlus'),'BookOpen')}</main>`
}

const draft = () => drafts[route.key] ||= {}
const val = (name, fallback='') => draft()[name] ?? fallback
const save = label => `<button class="primary" type="submit">${icon('Check')}${esc(label)}</button>`
const field = (name,label,content='',required=false,max=120) => `<label>${esc(label)}
  <input name="${name}" value="${esc(val(name,content))}" maxlength="${max}" ${required ? 'required' : ''}></label>`
const area = (name,label,content='',hint='',max=2000) => `<label>${esc(label)}
  <textarea name="${name}" maxlength="${max}" rows="4" placeholder="${esc(hint)}">${esc(val(name,content))}</textarea></label>`
function briefSelect(id) {
  return data.competitions.length ? `<label>Competition
    <select name="competitionId">${option('', 'No competition', val('competitionId',id))}
    ${data.competitions.map(c => option(c.id,c.title,val('competitionId',id))).join('')}</select></label>` : ''
}
const briefNote = 'Check the full rulebook and biosecurity requirements separately.'
function competitions() {
  return `<main class="narrow">${heading('Competitions','',button('rules','Add class','Plus','primary'),false)}
    <p class="sub">Choose a class to review the brief and develop a design.</p>
    ${classes(data.competitions) || empty('Bring your class sheet','Record the dimensions, judging angles and materials alongside your own direction.',button('rules','Add a class','Plus'),'Trophy')}</main>`
}
function competition() {
  const c = comp(route.id)
  if (!c) return unavailable()
  const linked = data.works.filter(w => w.competitionId === c.id)
  const jobs = studies(data.jobs.filter(j => j.competitionId === c.id))
  return `<main class="narrow">${heading(c.title,'Competition brief', button('rules','Edit brief','Pencil','line', c.id))}
    <div class="measurements">${['height','width','depth'].map(name => `<div><small>${name}</small><span>${esc(c[name] || '–')} <i>cm</i></span></div>`).join('')}</div>
    <section class="copy"><h2>Class sheet</h2><p>${esc(c.rules || 'No constraints recorded yet.')}</p><small>${briefNote}</small></section>
    <section class="copy"><h2>Creative direction</h2><p>${esc(c.direction || 'Open to exploration.')}</p></section>
    <div class="actions">${button('generate','Design for this class','Plus','primary',c.id)}
      ${button('reason','Discuss the brief','MessageCircle','line',c.id)}</div>
    ${section('Linked work', '', linked.length ? grid(linked) : '<p>Link an existing piece from its details in Gallery or Portfolio.</p>')}
    ${jobs.length ? section('Studies','',studyRows(jobs)) : ''}</main>`
}
function rules() {
  const c = comp(route.id) || {}
  return `<main class="narrow">${heading(c.id ? 'Edit brief' : 'Add a class','Competitions')}
    <form data-form="rules">
      ${field('title','Competition and class',c.title,true,180)}
      <fieldset><legend>Dimensions in cm</legend>
        <div class="dims">${['height','width','depth'].map(name =>
          `<label>${name}<input type="number" name="${name}" min="0.1" step="any" max="10000" inputmode="decimal" value="${esc(val(name,c[name] || ''))}"></label>`).join('')}</div></fieldset>
      ${area('rules','Class sheet constraints', c.rules, 'Staging, judging angles, permitted materials…',5000)}
      <small>${briefNote}</small>
      ${area('direction','Creative direction · your preferences', c.direction, 'Form, mood, foliage or colour ideas…',2500)}
      ${save('Save brief')}
    </form></main>`
}

function picker() {
  return draft().url ? `<div class="attached"><img src="${esc(draft().url)}" alt="Selected photograph">
    <span>${esc(draft().file?.name)}</span>${circle('detach','Remove attachment','X')}</div>`
    : `<label class="picker">${icon('ImagePlus')} ${route.page === 'upload' ? 'Choose a photograph' : 'Add a photo or sketch'}
      <input type="file" accept="image/jpeg,image/png,image/webp"></label>`
}
function workForm(w) {
  return `<form data-form="work">
    ${w ? '' : picker() + '<small>JPEG, PNG or WebP up to 20 MB</small>'}
    ${field('title','Title',w?.title, true)}
    ${briefSelect(w?.competitionId)}
    ${area('notes',!w || w.portfolio ? 'Source, caption and notes' : 'Studio notes',w?.notes,'Materials, mechanics and what you learned…',5000)}
    ${save(w ? 'Save details' : 'Save to portfolio')}</form>`
}
function upload() {
  return `<main class="narrow">${heading('Add a piece','Portfolio') + workForm()}</main>`
}
function unavailable() {
  return `<main class="narrow">${empty('This item is unavailable','Return to the studio to find your recent work.',button('home','Studio','ArrowLeft'))}</main>`
}
function versionStrip(w) {
  const branch = [w]
  const seen = new Set([w.id])
  let original = work(w.parentId)
  while (original && !seen.has(original.id)) {
    seen.add(original.id)
    branch.unshift(original)
    original = work(original.parentId)
  }
  branch.push(...data.works.filter(child => child.parentId === w.id && !seen.has(child.id)).reverse())
  return branch.length > 1 ? `<div class="versions">${branch.map(v =>
    `<button data-do="work" data-id="${esc(v.id)}" aria-current="${v.id===w.id}" aria-label="${esc(workName(v))}">
      <img src="${thumb(v.thumb)}" alt=""><span>${v.id === w.id ? 'Selected' : v.parentId === w.id ? 'Variation' : 'Earlier'}</span></button>`).join('')}</div>` : ''
}
function detail() {
  const w = work(route.id)
  if (!w) return unavailable()
  const source = job(w.jobId)
  const linked = comp(w.competitionId)
  const size = fullImage?.asset === w.asset ? fullImage.url : ''
  return `<main>
    ${button('back','Back','ArrowLeft','text back')}
    <div class="spread">
      <section class="plate">
        <button data-do="expand" class="photo" aria-label="View full image">
          <img src="${size || thumb(w.thumb)}" alt="${esc(workName(w))}"><span>${icon('Expand')}</span></button>
        ${favorite(w)}
        ${versionStrip(w)}
        <div class="between">
          <div data-image-state>${size ? exportButtons() : '<small>Loading full image…</small>'}</div>
          <small>${esc(date(w.created))}</small>
        </div>
      </section>
      <section>
        ${heading(workName(w),w.portfolio ? 'Portfolio' : 'Concept design','',false)}
        ${linked ? linkRow('competition',linked.title,sizes(linked),linked.id,'Trophy') : ''}
        <div class="actions">
          ${button('edit','Edit image','Pencil','primary',w.id)}
          ${button('vary','Variation','Images','line',w.id)}
        </div>
        ${w.portfolio ? linkRow('inspire','Use as inspiration','Start a new design from this photograph',w.id,'Leaf') : ''}
        ${linkRow('build','How to build it','Materials, technique and support',w.id,'Ruler')}
        ${linkRow('review','Ask for a critique','Balance, space and feasibility',w.id,'MessageCircle')}
        ${source ? linkRow('thread','Open study',short(source.prompt),source.threadId || source.id,'BookOpen') : ''}
        ${w.notes ? `<section class="copy"><h2>${w.portfolio ? 'Source, caption and notes' : 'Studio notes'}</h2><p dir="auto">${esc(w.notes)}</p></section>` : ''}
        <details><summary>${icon('Pencil')} Edit details and class link ${icon('ChevronDown')}</summary>${workForm(w)}</details>
        ${preferenceForm()}
      </section>
    </div></main>`
}
const exportButtons = () => `<div class="actions">
  ${button('download','Save image','Download','text')}
  ${navigator.share ? button('share','Share','Share2','text') : ''}</div>`
function preferenceForm() {
  return `<details><summary>${icon('Leaf')} Remember a preference ${icon('ChevronDown')}</summary>
    <form data-form="preference">
      <small>Save only the feedback you want to guide future ideas. Review it in studio settings.</small>
      ${area('text','What should the studio remember?','','For example, leave a clear opening in dense foliage.',500)}
      ${save('Save preference')}
    </form></details>`
}
function settings() {
  const p = data.providers || {}
  return `<main class="narrow">${heading('Studio settings','')}
    <div class="between account"><strong>${esc(data.user.email)}</strong>${button('logout','Sign out','LogOut','text')}</div>
    ${section('Creative preferences','',data.preferences.map(pref =>
      `<div class="between rule"><p>${esc(pref.text)}</p>${circle('forget','Forget preference','X',pref.id)}</div>`).join('') ||
      '<p>Only feedback you explicitly save will guide future ideas.</p>')}
    ${preferenceForm()}
    ${data.user.admin ? `<section class="chapter">
      <h2>Studio access</h2>
      <p>Only invite a verified Google account. Members can see and edit all studio work.</p>
      ${data.members.map(m => `<div class="between rule"><span>${esc(m.email)}</span>
        ${m.admin ? '<small>Admin</small>' : button('revoke','Revoke','X','text',m.email)}</div>`).join('')}
      <form data-form="invite"><label>Google account email<input required name="email" autocomplete="off" type="email" value="${esc(val('email'))}"></label>
        ${save('Grant access')}</form>
    </section><section class="chapter"><h2>AI providers</h2>
      ${[['Reasoning','reason'],['Image creation','generate'],['Image editing','edit']].map(([label,key]) =>
        `<div class="between rule"><span>${label}</span><strong>${esc(p[key] || 'Unconfigured')}</strong></div>`).join('')}
      <p>Last worker activity · ${p.lastSeen ? esc(new Date(p.lastSeen).toLocaleString()) : 'Unknown'}</p>
      ${p.lastReasonModel ? '<small>Last reasoning model · ' + esc(p.lastReasonModel) + '</small>' : ''}
      <small>${p.lastSeen && p.online === false ? 'The worker reported a stop at that time.' : 'Current availability is unknown.'} Requests wait in the queue until a worker connects.</small>
    </section>` : ''}
  </main>`
}

const defaults = {
  critique:'Critique the form, negative space, material choices and mechanics. Suggest two practical adjustments.',
  build:'How can I construct this? Give me a material list, fixing and hydration methods, and a realistic sequence of steps.'
}
const hints = {
  reason:'What would you like to explore?',
  generate:'Describe a shape, colour or material that interests you…',
  edit:'What would you change? Say what should stay as it is.',
  critique:'What would you like a second opinion on?',
  build:'Ask about a technique or a material…'
}
const choices = {
  reason:'Discuss', generate:'Concepts', edit:'Edit', critique:'Critique', build:'Build'
}
function entry(j) {
  const results = data.works.filter(w => w.jobId === j.id)
  const reference = work(j.workId)
  const linked = comp(j.competitionId)
  return `<article class="turn">
    <div class="between"><div class="tag">${esc(labels[j.kind])}</div><small>${esc(date(j.created))}</small></div>
    ${reference ? mini(reference) : j.asset ? button('reference','View reference','Images','text',j.id) : ''}
    <p class="question">${esc(j.prompt)}</p>
    ${linked ? `<small>${esc(linked.title)}</small>` : ''}
    ${results.length ? grid(results) + '<small>Open a design to refine it, plan its construction or save the image.</small>' : ''}
    ${j.reply ? `<p class="prose">${esc(j.reply).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')}</p>` : ''}
    ${inFlight(j) ? `<div class="job" role="status"><strong>${j.status === 'running' ? (j.count > 1 ? `Creating ${Math.min(j.count,(j.completed || 0) + 1)} of ${j.count}…` : 'Working on your study…') : 'Queued for the studio computer'}</strong>
      <p>You can leave and return here. Work continues when the studio computer is running the worker.</p>
      ${button('cancel','Cancel request','X','text',j.id)}</div>` : ''}
    ${j.status === 'failed' ? `<div class="job"><p class="error">${esc(j.error || 'This request could not finish.')}</p>
      ${j.attempts >= 3 ? '<small>Retry limit reached. Start a new request below.</small>' : button('retry','Try again','ArrowRight','line',j.id)}</div>` : ''}
    ${j.status === 'cancelled' ? '<small>Request cancelled</small>' : ''}
  </article>`
}
const mini = w => `<button type="button" class="mini" data-do="work" data-id="${esc(w.id)}">
  <img src="${thumb(w.thumb)}" alt="">${esc(workName(w))}${icon('ChevronRight')}</button>`

// A chosen portfolio photograph belongs only to this concept request.
function inspirationPicker(selected) {
  if (selected) return `<div class="inspiration attached">
    <img src="${thumb(selected.thumb)}" alt="">
    <div><strong>${esc(workName(selected))}</strong>
      <small>For inspiration only. We’ll ask for a fresh composition without copying this piece.</small></div>
    ${circle('detach','Remove inspiration','X')}</div>`
  if (route.inspirationId) return `<div class="inspiration attached"><span>This photograph is unavailable.</span>
    ${button('detach','Remove','X','text')}</div>`
  const works = personal()
  if (!works.length) return ''
  return `<details class="inspiration">
    <summary>${icon('BookOpen')} Choose portfolio inspiration ${icon('ChevronDown')}</summary>
    <p>Choose one photograph to inspire a new composition. Its caption stays in your portfolio.</p>
    <div class="swatches">${works.map(w => `<button type="button" data-do="choose" data-id="${esc(w.id)}">
      <img loading="lazy" src="${thumb(w.thumb)}" alt=""><span>${esc(workName(w))}</span></button>`).join('')}</div>
  </details>`
}
function priorReference(last) {
  if (!last?.asset || draft().detached || draft().file || route.workId) return ''
  // Portfolio use always requires an explicit selection, even on follow-up turns.
  return personal().some(w => w.asset === last.asset) ? '' : last.asset
}
function compose() {
  const list = route.id ? thread(route.id) : []
  const last = list[0]
  const w = work(route.workId)
  const modes = w ? ['edit','reason','critique','build'] : ['generate','reason','critique','build']
  const kind = val('kind',route.kind || 'generate')
  const creates = kind === 'generate' || kind === 'edit'
  const active = list.some(inFlight)
  const linked = val('competitionId',route.competitionId || w?.competitionId || '')
  const title = last ? 'Design study' : labels[kind]
  const selected = kind === 'generate' && route.inspirationId
  const inspiration = selected && personal().find(w => w.id === selected)
  const reference = !selected && priorReference(last)
  const prompt = val('prompt',defaults[kind] || '')
  const c = comp(linked)
  const count = val('count',1)
  const result = kind === 'edit' ? 'variation' : 'concept'
  const submitText = creates ? `Create ${count} ${result}${count === 1 ? '' : 's'}` : 'Ask the studio'
  return `<main class="narrow">
    ${heading(title,c?.title || 'Studio',last ? button('generate','New design','Plus','line') : '')}
    ${list.length ? `<section class="journal">${list.slice().reverse().map(entry).join('')}</section>` : ''}
    <form data-form="request">
      ${last ? '<h2>Continue this study</h2>' : ''}
      ${w ? mini(w) : ''}
      <div class="tabs">${modes.map(k => `<button data-do="mode" data-id="${k}" type="button" aria-pressed="${k===kind}">${choices[k]}</button>`).join('')}</div>
      <div class="writing">
        <label>${({generate:'Describe your idea',reason:'Your question or idea',edit:'What should change?',critique:'What should I look for?',build:'What do you need help with?'})[kind]}
          <textarea name="prompt" rows="4" maxlength="3500" dir="auto" placeholder="${esc(hints[kind])}">${esc(prompt)}</textarea>
        </label>
        <div class="between">
          ${w || selected ? '' : reference ? `<div class="attached">${button('reference','Same reference','Images','text',last.id)}${circle('detach','Remove reference','X')}</div>` : picker()}
          <div class="voice">
            <select aria-label="Voice input language" name="language">${option('en-IN','EN',lang)}${option('hi-IN','हिंदी',lang)}</select>
            ${circle('mic',mic ? 'Stop listening' : 'Dictate in English or Hindi',mic ? 'Square' : 'Mic','','speak')}
          </div>
        </div>
      </div>
      <small>Type in Hindi or English · हिंदी में लिखें या बोलें</small>
      ${kind === 'generate' && !draft().file && !reference ? inspirationPicker(inspiration) : ''}
      ${creates ? `<fieldset><legend>${kind === 'edit' ? 'Variations' : 'Concept images'}</legend>
        <div class="counts">${[1,2,3,4,5].map(n => `<button type="button" data-do="count" data-id="${n}" aria-pressed="${val('count',1) === n}">${n}</button>`).join('')}</div>
      </fieldset>` : ''}
      ${briefSelect(linked)}
      ${c ? `<small>${esc(sizes(c))} · This brief will guide your study.</small>` : ''}
      <button type="submit" class="primary" ${active || data.local ? 'disabled' : ''}>${icon('Send')}
        ${active ? 'Request in progress' : submitText}
      </button>
      ${data.local ? '<small>AI requests need the private studio.</small>' : ''}
    </form></main>`
}

const views = { home, gallery, portfolio, upload, competitions, competition, rules, settings, work:detail, compose }
const deepLinks = ['home','gallery','portfolio','competitions','upload','rules','settings','generate','reason','critique']
const uid = () => crypto.randomUUID()
function locationRoute() {
  const page = location.hash.slice(1)
  if (!deepLinks.includes(page)) return
  return labels[page] ? {page:'compose',kind:page} : {page}
}
// Only restore navigation identifiers after the membership check.
function remember() {
  const account = data.user?.uid
  history.replaceState({floral:route,account},'',location.pathname+location.search)
  if (!account) return
  try {
    const value = JSON.stringify({account, route})
    sessionStorage.setItem('floral-view', value)
    if (route.page === 'work' || (route.page === 'compose' && route.id)) {
      localStorage.setItem('floral-study', value)
    } else if (route.page === 'home') localStorage.removeItem('floral-study')
  } catch {}
}
function resume() {
  if (!data.user.uid) return
  try {
    for (const value of [sessionStorage.getItem('floral-view'),localStorage.getItem('floral-study')]) {
      const saved = JSON.parse(value)
      const r = saved?.route
      if (saved?.account !== data.user.uid || !r || !Object.hasOwn(views,r.page)) continue
      if (r.page === 'work' && !work(r.id)) continue
      if (r.page === 'compose' && r.id && !thread(r.id).length) continue
      return {...r,previous:false}
    }
  } catch {}
}
function visit(page, extras = {}, replace = false) {
  if (mic) mic.abort()
  if (viewer.open) viewer.close()
  route = {page,key:uid(),previous:!replace || !!route.previous,...extras}
  if (!replace) history.pushState({},'')
  remember()
  render(true)
}
function clearDraft(key) {
  if (drafts[key]?.url) URL.revokeObjectURL(drafts[key].url)
  delete drafts[key]
}
function reset() {
  if (mic) mic.abort()
  Object.keys(drafts).forEach(clearDraft)
  fullImage = null
  viewer.close()
  viewer.querySelector('img').removeAttribute('src')
  $('#notice').textContent = ''
  route = {page:'home'}
  try { sessionStorage.removeItem('floral-view'); localStorage.removeItem('floral-study') } catch {}
  history.replaceState({},'',location.pathname+location.search)
}
window.addEventListener('popstate', e => {
  if (!data.user) return
  if (mic) mic.abort()
  route = (e.state?.account === data.user.uid && e.state?.floral) || {page:'home',key:uid(), ...locationRoute()}
  remember()
  render(true)
})
function setIcons() {
  createIcons({icons,attrs:{'stroke-width':1.65}})
}
function render(moved = false) {
  const active = document.activeElement
  const focus = !moved && active?.name ? {name:active.name,start:active.selectionStart,end:active.selectionEnd} : null
  const open = moved ? [] : [...root.querySelectorAll('details')].map(d=>d.open)
  root.dataset.page = data.user ? route.page : 'welcome'
  root.innerHTML = data.user ? header() + (views[route.page] || home)() : welcome()
  setIcons()
  if (route.page !== 'work') fullImage = null
  else if (data.user && work(route.id) && !pending) loadWork()
  root.querySelectorAll('details').forEach((el,i) => { el.open = !!open[i] })
  if (focus) {
    const field = root.querySelector('[name="' + CSS.escape(focus.name) + '"]')
    field?.focus({preventScroll:true})
    if (field && focus.start !== null) field.setSelectionRange(focus.start,focus.end)
  }
  if (moved) {
    const title = root.querySelector('h1')
    if (title) { title.tabIndex = -1; title.focus({preventScroll:true}) }
    if (route.page === 'compose' && route.id) root.querySelector('.turn:last-child')?.scrollIntoView({block:'start'})
    else window.scrollTo(0,0)
  }
}

async function loadWork() {
  const w = work(route.id)
  if (!w || fullImage?.asset === w.asset) return
  const request = fullImage = {asset:w.asset}
  try {
    const url = await api.image(w.asset)
    if (request !== fullImage || !data.user || route.id !== w.id) return
    request.url = url
    $('.photo img').src = url
    $('[data-image-state]').innerHTML = exportButtons()
    setIcons()
  } catch {
    if (request !== fullImage) return
    fullImage = null
    $('[data-image-state]').innerHTML = button('reload','Retry full image','ArrowRight','text')
    setIcons()
  }
}
function expand(url,title) {
  if (!url) return notify('The full image is still loading.')
  const image = viewer.querySelector('img')
  image.src = url
  image.alt = title
  viewer.showModal()
}
async function sendImage(action) {
  const url = fullImage?.url
  const w = work(route.id)
  if (!w || !url || w.asset !== fullImage.asset) return notify('Open the full image first.')
  const [mime,encoded] = url.split(',')
  const type = mime.slice(5).split(';')[0]
  const file = new File([Uint8Array.from(atob(encoded), c=>c.charCodeAt(0))], 'Flora-Atelier.' + type.split('/')[1], {type})
  if (action === 'share') {
    try {
      if (!navigator.canShare || navigator.canShare({files:[file]})) return await navigator.share({files:[file]})
    } catch (error) {
      if (error.name === 'AbortError') return
    }
    if (data.user && w.id === route.id && confirm('Sharing is unavailable. Save this image to your device so you can share it yourself?')) return sendImage('download')
  } else {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href), 30000)
  }
}
function voiceError(reason) {
  const message = {
    'not-allowed':'Microphone access is blocked. Check the site permissions.',
    'service-not-allowed':'Your browser has disabled speech recognition.',
    'audio-capture':'The microphone is busy or unavailable.',
    'no-speech':'No speech detected. Try speaking closer to the microphone.',
    'language-not-supported':'This language is unavailable for voice input.',
    network:'The speech service could not connect.'
  }[reason] || 'Voice input is unavailable here.'
  notify(message + ' Type or use your keyboard microphone.',true)
}
function voice() {
  if (mic) return mic.stop()
  const Voice = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!Voice) return voiceError()
  if (!confirm('Your browser may send audio to its speech service. Start dictation?')) return
  const recognition = new Voice()
  recognition.lang = lang
  const key = route.key
  recognition.onresult = e => {
    if (!data.user || key !== route.key) return
    draft().prompt = [draft().prompt || '',e.results[0][0].transcript].join(' ').trim().slice(0,3500)
    $('[name="prompt"]').value = draft().prompt
  }
  recognition.onerror = e => {
    if (e.error !== 'aborted' && key === route.key) voiceError(e.error)
  }
  recognition.onend = () => {
    if (mic === recognition) {
      mic = null
      if (key === route.key) render()
    }
  }
  recognition.start()
  mic = recognition
  notify(lang === 'hi-IN' ? 'सुन रहे हैं…' : 'Listening…')
  render()
}

async function attachment(d) {
  if (d.uploaded) return d.uploaded
  if (!d.file) throw Error('Choose a photograph first.')
  notify('Saving image…')
  d.uploaded = await api.upload(d.file,route.page === 'upload')
  return d.uploaded
}
async function submit(form) {
  const d = draft()
  const key = route.key
  const fields = Object.fromEntries([...new FormData(form)].map(([k,v]) => [k,String(v).trim()]))
  if ('title' in fields && !fields.title) throw Error('Please add a title.')
  switch (form.dataset.form) {
    case 'request': {
      const kind = val('kind',route.kind)
      if (!fields.prompt) throw Error('Add a few words about your idea.')
      const inspiration = kind === 'generate' && route.inspirationId
      if (inspiration && !work(inspiration)?.portfolio) throw Error('Choose an available portfolio photograph or remove it.')
      const prior = route.id ? priorReference(thread(route.id)[0]) : ''
      let asset = inspiration ? work(inspiration).asset : work(route.workId)?.asset || prior || ''
      if (d.file) asset = (await attachment(d)).asset
      if (['critique','edit'].includes(kind) && !asset) throw Error('Choose a photograph first.')
      if (key !== route.key) return
      const id = await api.submit({
        kind,prompt:fields.prompt,asset,competitionId:fields.competitionId || '',
        workId:kind === 'generate' ? '' : route.workId || '', threadId:route.id || '',
        count:['generate','edit'].includes(kind) ? val('count',1) : 1
      })
      clearDraft(key)
      if (key === route.key) visit('compose',{id:route.id || id,kind:route.workId ? 'edit':'reason',workId:route.workId,competitionId:fields.competitionId},true)
      break
    }
    case 'rules': {
      for (const name of ['height','width','depth']) fields[name] = Number(fields[name])
      const id = await api.save('competitions',{...fields,...(route.id ? {id:route.id} : {})})
      clearDraft(key)
      if (key === route.key) visit('competition',{id},true)
      break
    }
    case 'work': {
      fields.notes = form.elements.notes.value
      const patch = route.id ? {id:route.id} : {...await attachment(d),portfolio:true,favorite:false}
      if (key !== route.key) return
      const id = await api.save('works',{...patch,...fields})
      clearDraft(key)
      notify('Saved to the studio.')
      if (key === route.key) visit('work',{id},true)
      break
    }
    case 'preference':
      if (!fields.text) throw Error('Describe the preference you want to save.')
      await api.save('preferences',{text:fields.text})
      delete d.text
      notify('Preference saved.')
      render()
      break
    case 'invite':
      if (!data.user.admin || !confirm('Grant ' + fields.email + ' access to all work in this studio?')) return
      await api.invite(fields.email)
      delete d.email
      notify('Access granted. Share the studio address privately.')
      render()
      break
  }
}

async function act(action,id) {
  const w = work(id)
  switch (action) {
    case 'login': return api.login()
    case 'preview': return api.preview()
    case 'logout':
      await api.logout()
      reset()
      return
    case 'back':
      if (route.previous && history.length > 1) return history.back()
      return visit('home',{},true)
    case 'home': case 'gallery': case 'competitions': case 'portfolio': case 'upload': case 'settings':
      return visit(action)
    case 'history': case 'shortlist': return visit('gallery',{filter:action})
    case 'competition': case 'work': case 'rules': return visit(action,{id})
    case 'generate': case 'reason': case 'critique': return visit('compose',{kind:action,competitionId:id})
    case 'inspire':
      if (w?.portfolio) return visit('compose',{kind:'generate',inspirationId:id})
      return
    case 'choose':
      if (!w?.portfolio || draft().file || route.workId) return
      route.inspirationId = id
      remember()
      render()
      return $('.inspiration .circle')?.focus({preventScroll:true})
    case 'thread': {
      const recent = thread(id)[0]
      return visit('compose',{id,kind:recent?.workId ? 'edit' : 'reason',workId:recent?.workId,competitionId:recent?.competitionId})
    }
    case 'vary': case 'edit': case 'build': case 'review': {
      if (!w) return
      const kind = action === 'review' ? 'critique' : action === 'build' ? 'build' : 'edit'
      const source = job(w.jobId)
      visit('compose',{kind,workId:id,competitionId:w.competitionId,id:source?.threadId || source?.id})
      if (action === 'vary') draft().prompt = 'Explore a different silhouette and negative space. Keep the materials and mood of this design.'
      render()
      $('form[data-form="request"]').scrollIntoView({block:'start'})
      return
    }
    case 'count': draft().count = Number(id); return render()
    case 'mode': {
      const d = draft()
      if (Object.values(defaults).includes(d.prompt) || !d.prompt) delete d.prompt
      d.kind = id
      if (id !== 'generate') delete route.inspirationId
      route.kind = id
      remember()
      return render()
    }
    case 'detach': {
      const d = draft()
      d.detached = true
      delete route.inspirationId
      remember()
      if (d.url) URL.revokeObjectURL(d.url)
      delete d.file
      delete d.url
      delete d.uploaded
      return render()
    }
    case 'mic':
      try { return voice() } catch { return voiceError() }
    case 'cancel':
      if (confirm('Cancel this request?')) await api.cancel(id)
      return
    case 'retry': return api.retry(id)
    case 'favorite':
      if (w) return api.save('works',{id,favorite:!w.favorite})
      return
    case 'expand': return expand(fullImage?.url,workName(work(route.id)))
    case 'reload': return loadWork()
    case 'reference': {
      const key = route.key
      const image = await api.image(job(id).asset)
      if (data.user && key === route.key) expand(image,'Reference image')
      return
    }
    case 'download': case 'share': return sendImage(action)
    case 'forget':
      if (confirm('Forget this preference for future studies?')) await api.remove('preferences',id)
      return
    case 'revoke':
      if (data.user.admin && confirm('Remove studio access for ' + id + '?')) await api.revoke(id)
      return
  }
}

const messages = {
  'auth/popup-blocked':'Allow pop-ups for this site to continue with Google.',
  'auth/popup-closed-by-user':'Sign-in cancelled. Your work is still private.',
  'auth/network-request-failed':'Check your internet connection and sign in again.',
  'auth/unauthorized-domain':'Google sign-in needs to be enabled for this studio address by the owner.',
  'permission-denied':'Check your studio access and try again.',
  'unavailable':'The studio is offline. Check your connection and try again.'
}
async function run(task) {
  if (pending) return
  pending = true
  root.setAttribute('aria-busy','true')
  try { await task() }
  catch (error) {
    if (error.name !== 'AbortError') notify(messages[error.code] || (error.name === 'Error' && error.message) || 'Could not finish. Please try again.',true)
  } finally {
    pending = false
    root.removeAttribute('aria-busy')
    if (data.user && route.page === 'work') loadWork()
  }
}
root.addEventListener('click', e => {
  const target = e.target.closest('[data-do]')
  if (target) run(() => act(target.dataset.do,target.dataset.id))
})
root.addEventListener('submit', e => {
  e.preventDefault()
  run(() => submit(e.target))
})
root.addEventListener('input', e => {
  const {name,value} = e.target
  if (name === 'language') lang = value
  else if (name) draft()[name] = value
})
root.addEventListener('change', e => {
  if (e.target.name === 'competitionId') return render()
  if (e.target.type !== 'file') return
  const file = e.target.files[0]
  if (!file) return
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
    e.target.value = ''
    return notify('Choose a JPEG, PNG or WebP up to 20 MB.',true)
  }
  const d = draft()
  d.file = file
  d.url = URL.createObjectURL(file)
  render()
})

function receive(next) {
  const prior = data.user?.email
  if (prior && next.user?.email !== prior) reset()
  data = next
  if (!prior && data.user) {
    route = {page:'home',key:uid(), ...(locationRoute() || resume())}
    remember()
    return render(true)
  }
  render()
}
Promise.resolve(api.start(receive)).catch(() => receive({error:'Unable to reach the studio. Check your connection and reload.'}))
