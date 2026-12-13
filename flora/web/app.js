import * as api from './studio.js'
import {
  createIcons, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Camera,
  Check, ChevronDown, ChevronRight, CircleUserRound, Download, Expand, Flower2,
  Heart, ImagePlus, Images, Leaf, LockKeyhole, LogOut, MessageCircle, Mic, Pencil, SlidersHorizontal,
  Plus, Ruler, Share2, Square, Trophy, X
} from 'lucide'

const icons = { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Camera,
  Check, ChevronDown, ChevronRight, CircleUserRound, Download, Expand, Flower2,
  Heart, ImagePlus, Images, Leaf, LockKeyhole, LogOut, MessageCircle, Mic, Pencil, SlidersHorizontal,
  Plus, Ruler, Share2, Square, Trophy, X }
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
const labels = {reason:'Discuss an idea', generate:'New design', edit:'Refine this design', critique:'Review a photo', build:'Construction plan'}
const inFlight = job => job.status === 'queued' || job.status === 'running'
const workName = w => (!hindi(w.title) && w.title) || (w.portfolio ? 'Portfolio piece' : 'Untitled study')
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
    ${circle('settings','Preferences and account','CircleUserRound')}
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
const statusText = {done:'Finished', queued:'Waiting to start', running:'In progress', cancelled:'Cancelled', failed:'Needs attention'}
function studies(list) {
  const ids = new Set()
  return list.filter(j => {
    const id = j.threadId || j.id
    if (ids.has(id)) return false
    ids.add(id)
    return true
  })
}
const outputs = j => j ? concepts().filter(w => w.jobId === j.id).reverse() : []
const hindi = text => /\p{Script=Devanagari}/u.test(text)
const message = j => j.englishPrompt || (hindi(j.prompt) ? labels[j.kind] : j.prompt)
const answer = j => j.englishReply || (hindi(j.reply) ? 'Ask again for this advice in English.' : j.reply)
function studyRows(list) {
  return list.map(j => {
    const picture = outputs(j)[0] || work(j.workId)
    const caption = comp(j.competitionId)?.title
    const title = picture ? workName(picture) : short(message(j) || labels[j.kind],64)
    const status = j.status !== 'done' ? statusText[j.status] :
      outputs(j).length ? 'Design saved' : 'Advice saved'
    return `<button type="button" class="row resume" data-do="thread" data-id="${esc(j.threadId || j.id)}">
      ${picture ? `<img alt="" src="${thumb(picture.thumb)}">` : icon(j.asset?'Camera':'MessageCircle')}
      <span><strong>${esc(title)}</strong><small>${esc([status,caption,date(j.created)].filter(Boolean).join(' · '))}</small></span>${icon('ChevronRight')}</button>`
  }).join('')
}
const section = (title, more, children) => `<section class="chapter">
  <div class="between"><h2>${esc(title)}</h2>${more}</div>${children}</section>`
function home() {
  const all = studies(data.jobs).sort((a,b) => Number(inFlight(b)) - Number(inFlight(a)))
  return `<main class="studio">
    <section class="feature">
      <figure>${hero}</figure>
      <h1>What would you like to <i>create?</i></h1>
      ${composer()}
    </section>
    ${all.length ? section('Continue working',button('history','See all','ArrowUpRight','text'),studyRows(all.slice(0,3))) : ''}
    ${data.competitions.length ? section('Design for a competition','',classes(data.competitions.slice(0,2))) : ''}
    ${personal().length ? section('From your portfolio',button('portfolio','View all','ArrowUpRight','text'),grid(personal().slice(0,4))) : ''}
  </main>`
}

const favorite = w => circle('favorite',w.favorite ? 'Remove from shortlist' : 'Add to shortlist','Heart',w.id,'heart' + (w.favorite ? ' liked':''))
function grid(list) {
  return `<div class="grid">${list.map(w => `<article>
    <button class="tile" data-do="work" data-id="${esc(w.id)}">
      <img src="${thumb(w.thumb)}" loading="lazy" alt="">
      <strong>${esc(workName(w))}</strong>
      <small>${esc(comp(w.competitionId)?.title || (w.portfolio ? '' : date(w.created)))}</small>
    </button>${favorite(w)}</article>`).join('')}</div>`
}
const empty = (title, note, action, glyph='Leaf') => `<div class="empty">${icon(glyph)}<h2>${esc(title)}</h2><p>${esc(note)}</p>${action}</div>`
const start = () => button('generate','New design','Plus','primary')
const filters = [['gallery','Designs'],['shortlist','Shortlist'],['history','Conversations']]
function gallery() {
  const list = route.filter === 'shortlist' ? data.works.filter(w => w.favorite) : concepts()
  return `<main>${heading('Gallery','',start(),false)}
    <div class="tabs">${filters.map(([key,label]) => `<button data-do="${key}" aria-pressed="${key === (route.filter || 'gallery')}">${label}</button>`).join('')}</div>
    ${route.filter === 'history' ? (studyRows(studies(data.jobs)) || empty('Start a conversation','Find every conversation here, including work in progress.',button('reason','Start an idea','MessageCircle'),'MessageCircle'))
      : list.length ? grid(list) : route.filter === 'shortlist'
        ? empty('Your shortlist','Tap the heart on any design or portfolio piece to add it here.',button('gallery','View designs','Images'),'Heart')
        : empty('Your first design','Create a concept from a feeling, a material, or a sketch.',button('generate','Create a concept','Pencil'),'Images')}
  </main>`
}
function portfolio() {
  const artist = data.artist
  const attribution = artist?.name && artist?.club
    ? `<strong>${esc(artist.name)}</strong> · Member of the ${esc(artist.club)}`
    : 'Choose a piece to inspire a new design. Your photographs stay private.'
  return `<main>${heading('Portfolio','',button('upload','Add work','Plus','primary'),false)}
    <p class="sub">${attribution}</p>
    ${personal().length ? grid(personal()) : empty('Begin your collection','Save a finished piece and note how it was made.',button('upload','Choose a photograph','ImagePlus'),'BookOpen')}</main>`
}

const draft = () => drafts[route.key] ||= {}
const val = (name, fallback='') => draft()[name] ?? fallback
const save = label => `<button class="primary" type="submit">${icon('Check')}${esc(label)}</button>`
const field = (name,label,content='',required=false,max=120) => `<label>${esc(label)}
  <input name="${name}" value="${esc(val(name,content))}" maxlength="${max}" ${required ? 'required' : ''}></label>`
const area = (name,label,content='',hint='',max=2000) => `<label>${esc(label)}
  <textarea name="${name}" maxlength="${max}" rows="4" placeholder="${esc(hint)}">${esc(val(name,content))}</textarea></label>`
function briefSelect(id,name='competitionId') {
  return data.competitions.length ? `<label>Competition
    <select name="${name}">${option('', 'No competition', val(name,id))}
    ${data.competitions.map(c => option(c.id,c.title,val(name,id))).join('')}</select></label>` : ''
}
const briefNote = 'Check the full rulebook and biosecurity requirements separately.'
function competitions() {
  return `<main class="narrow">${heading('Competitions','',button('rules','Add class','Plus','primary'),false)}
    <p class="sub">Choose a class. Its rules and dimensions will guide your design.</p>
    ${classes(data.competitions) || empty('Bring your class sheet','Record the dimensions, judging angles and materials alongside your own direction.',button('rules','Add a class','Plus'),'Trophy')}</main>`
}
function competition() {
  const c = comp(route.id)
  if (!c) return unavailable()
  const linked = data.works.filter(w => w.competitionId === c.id)
  const jobs = studies(data.jobs.filter(j => j.competitionId === c.id))
  return `<main class="narrow">${heading(c.title,'Competition brief', button('rules','Edit brief','Pencil','line', c.id))}
    <div class="measurements">${['height','width','depth'].map(name => `<div><small>${name}</small><span>${esc(c[name] || '–')} <i>cm</i></span></div>`).join('')}</div>
    <details class="brief"><summary>${icon('BookOpen')} Class rules and creative direction ${icon('ChevronDown')}</summary>
    <section class="copy"><h2>Class sheet</h2><p>${esc(c.rules || 'No constraints recorded yet.')}</p><small>${briefNote}</small></section>
    <section class="copy"><h2>Creative direction</h2><p>${esc(c.direction || 'Open to exploration.')}</p></section>
    </details>
    ${composer()}
    ${section('Linked work', '', linked.length ? grid(linked) : '<p>Link an existing piece from its details in Gallery or Portfolio.</p>')}
    ${jobs.length ? section('Conversations','',studyRows(jobs)) : ''}</main>`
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
    ${field('title',w?'Title':'Title (optional)',w?.title, !!w,200)}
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
function research(j,id) {
  const entry = j?.research?.[id]
  if (!entry) return ''
  const sources = entry.sources.filter(r => /^https:\/\/(?:www\.clevelandart\.org\/art\/[\w.-]+|www\.inaturalist\.org\/photos\/\d+|commons\.wikimedia\.org\/\?curid=\d+)$/.test(r.url))
  const term = /^[a-z]{3,20}( [a-z]{3,20})?$/.test(entry.term || '') ? entry.term : ''
  if (!entry.idea && !sources.length && !entry.review) return ''
  return `<details class="research" data-key="study-${esc(id)}">
    <summary>${icon('Leaf')}${j.kind === 'reason' ? 'Visual references' : 'Behind this design'}${icon('ChevronDown')}</summary>
    ${entry.idea ? `<p>${esc(entry.idea)}</p>` : ''}
    ${entry.review ? `<strong>Studio review</strong><p>${esc(entry.review)}</p>` :
      j.reviewUnavailable ? '<small>The visual review was unavailable.</small>' : ''}
    ${sources.length ? '<strong>Inspiration</strong>' : ''}
    ${sources.map(r => `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">
      ${thumb(r.preview) ? `<img src="${thumb(r.preview)}" alt="">` : ''}
      <span>${esc(r.title)}<small>${r.creator ? esc(r.creator) + ' · ' : ''}${esc(r.site || 'Cleveland Museum of Art')} · CC0${r.offline ? ' · Saved study' : ''}</small></span>${icon('ArrowUpRight')}</a>`).join('')}
    ${term ? `<a href="https://www.pinterest.com/search/pins/?q=${encodeURIComponent(term + ' floral art')}" target="_blank" rel="noopener noreferrer">
      <span>Explore related floral art on Pinterest</span>${icon('ArrowUpRight')}</a>` : ''}
  </details>`
}
function detail() {
  const w = work(route.id)
  if (!w) return unavailable()
  const source = job(w.jobId)
  const ctx = context()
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
        ${w.portfolio ? linkRow('inspire','Use as inspiration','Create a new design from this photograph',w.id,'Leaf') : ''}
        ${ctx.active ? linkRow('thread','View progress','Your request is saved',ctx.threadId,'BookOpen') :
          w.portfolio ? `<details><summary>${icon('Pencil')} Review or refine this photo ${icon('ChevronDown')}</summary>${composer()}</details>` : composer()}
        ${source && !ctx.active ? linkRow('thread','Conversation','See earlier requests and advice',source.threadId || source.id,'BookOpen') : ''}
        ${!w.portfolio ? research(source,w.id) : ''}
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
      <small>Save only the feedback you want to guide future ideas. Review it in Preferences and account.</small>
      ${area('text','What should the studio remember?','','For example, leave a clear opening in dense foliage.',500)}
      ${save('Save preference')}
    </form></details>`
}
function settings() {
  const p = data.providers || {}
  return `<main class="narrow">${heading('Preferences and account','')}
    <div class="between account"><strong>${esc(data.user.email)}</strong>${button('logout','Sign out','LogOut','text')}</div>
    ${section('Creative preferences','',data.preferences.map(pref =>
      `<div class="between rule"><p>${esc(pref.text)}</p>${circle('forget','Forget preference','X',pref.id)}</div>`).join('') ||
      '<p>Only feedback you explicitly save will guide future ideas.</p>')}
    ${preferenceForm()}
    ${data.user.admin ? `<details class="chapter"><summary>Administration ${icon('ChevronDown')}</summary><section class="chapter">
      <h2>Studio access</h2>
      <p>Only invite a verified Google account. Members can see and edit all studio work.</p>
      ${data.members.map(m => `<div class="between rule"><span>${esc(m.email)}</span>
        ${m.admin ? '<small>Admin</small>' : button('revoke','Revoke','X','text',m.email)}</div>`).join('')}
      <form data-form="invite"><label>Google account email<input required name="email" autocomplete="off" type="email" value="${esc(val('email'))}"></label>
        ${save('Grant access')}</form>
    </section><section class="chapter"><h2>AI providers</h2>
      ${[['Reasoning','reason'],['Image creation','generate'],['Image editing','edit']].map(([label,key]) =>
        `<div class="between rule"><span>${label}</span><strong>${esc(p[key] || 'Unconfigured')}</strong></div>`).join('')}
      ${p.limits ? `<p>Daily studio limits · Images ${esc(p.limits.images ?? 'unset')} · Text ${esc(p.limits.notes ?? 'unset')}</p>
        <small>Provider limits still apply. Visual review is ${p.review ? 'on' : 'off'}.</small>` : ''}
      <p>Last worker activity · ${p.lastSeen ? esc(new Date(p.lastSeen).toLocaleString()) : 'Unknown'}</p>
      ${p.lastReasonModel ? '<small>Last reasoning model · ' + esc(p.lastReasonModel) + '</small>' : ''}
      <small>${p.lastSeen && p.online === false ? 'The worker reported a stop at that time.' : 'Current availability is unknown.'} Requests wait in the queue until a worker connects.</small>
    </section></details>` : ''}
  </main>`
}

const defaults = {
  critique:'Critique the form, negative space, material choices and mechanics. Suggest two practical adjustments.',
  build:'How can I construct this? Give me a material list, fixing and hydration methods, and a realistic sequence of steps.'
}
const variation = 'Explore a different silhouette and negative space. Keep the materials and mood of this design.'
function entry(j,single=false) {
  const results = outputs(j)
  const reference = work(j.workId)
  const linked = comp(j.competitionId)
  return `<article class="turn">
    <small>${esc(date(j.created))}</small>
    ${single ? `<div class="result"><button class="photo" data-do="work" data-id="${esc(results[0].id)}" aria-label="Open design and versions">
      <img src="${thumb(results[0].thumb)}" alt="${esc(workName(results[0]))}"><span>${icon('Expand')}</span></button>${favorite(results[0])}</div>` : ''}
    <details class="requestNote" data-key="${esc(j.id)}"><summary>Your request ${icon('ChevronDown')}</summary>
      ${reference ? mini(reference) : j.asset ? button('reference','View reference','Images','text',j.id) : ''}
      <p class="question" dir="auto">${esc(j.englishPrompt || j.prompt)}</p>
      ${linked ? `<small>${esc(linked.title)}</small>` : ''}</details>
    ${!single && results.length ? grid(results) : ''}
    ${j.reply && j.status === 'done' ? `<p class="prose">${esc(answer(j)).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')}</p>` : ''}
    ${single ? research(j,results[0].id) : j.kind === 'reason' ? research(j,j.id+'-0') : ''}
    ${inFlight(j) ? `<div class="job" role="status"><strong>${j.status === 'running' ? j.phase ? esc(j.phase)+'…' : (j.count > 1 ? `Creating ${Math.min(j.count,(j.completed || 0) + 1)} of ${j.count}…` : 'Working on your request…') : 'Saved and waiting to start'}</strong>
      <p>You can leave this page. Come back to Studio to see the result.</p>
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
// The displayed image and the submitted asset must always resolve together.
function context() {
  const isWork = route.page === 'work'
  const explicit = work(isWork ? route.id : route.workId)
  const origin = isWork ? job(explicit?.jobId) : null
  const threadId = isWork ? origin?.threadId || origin?.id : route.page === 'compose' ? route.id : ''
  const list = threadId ? thread(threadId) : []
  const last = list[0]
  const results = outputs(last)
  const d = draft()
  const selected = personal().find(w => w.id === route.inspirationId)
  const source = isWork ? explicit : results.length === 1 ? results[0] : !results.length && (work(last?.workId) || explicit)
  const current = d.file || selected || d.detached ? null : source
  const prior = !current && !results.length && !selected && !d.file && !d.detached &&
    last?.asset && !personal().some(w => w.asset === last.asset) ? last : null
  const competitionId = val('brief',isWork ? current?.competitionId || '' : route.page === 'competition' ? route.id : last?.competitionId ?? route.competitionId ?? current?.competitionId ?? '')
  return {list,last,threadId,results,current,prior,selected,competitionId,active:list.find(inFlight)}
}
const send = (kind,text,cls='line',glyph='') =>
  `<button class="${cls}" type="submit" data-kind="${kind}" ${data.local?'disabled':''}>${glyph ? icon(glyph) : ''}${esc(text)}</button>`
function composer(ctx = context()) {
  const {last,current,prior,selected,competitionId,active} = ctx
  if (active) return ''
  const d = draft()
  const c = comp(competitionId)
  const photo = !!(d.file || prior)
  const review = route.kind === 'critique' && !current && !selected && !photo
  const count = val('count',1)
  const caption = current ? 'What would you change?' : photo ? 'What would you like help with?' :
    last ? 'Continue your idea' : 'Describe your idea'
  const hint = current ? 'Try a taller line, or ask about the mechanics…' :
    photo ? 'Ask a question or simply choose Review photo.' :
    selected ? 'What should carry through to a new design?' :
    c ? 'Add an idea or let the class brief guide the design.' :
    last ? 'Ask a follow-up or describe your next design…' :
    'A sweeping line of folded leaves with one orange bloom…'
  const primary = current ? 'edit' : photo || review ? 'critique' : 'generate'
  const create = count === 1 ? 'Create design' : 'Create '+count+' designs'
  const action = current ? count === 1 ? 'Make changes' : 'Make '+count+' variations' : photo || review ? 'Review photo' : create
  const inClass = route.page === 'competition'
  const options = d.panel === 'options'
  const speak = d.panel === 'speak'
  const fileButton = (take,label) => `<label class="picker">${icon(take?'Camera':'ImagePlus')}${label}
    <input type="file" accept="${take?'image/*':'image/jpeg,image/png,image/webp'}" ${take?'capture="environment"':''}></label>`
  return `<form data-form="request" class="composer">
    ${route.inspirationId ? inspirationPicker(selected) : ''}
    ${current && route.page !== 'work' && !ctx.results.length ? mini(current) : ''}
    ${prior ? `<div class="attached">${button('reference','View attached photo','Camera','text',prior.id)}${circle('detach','Remove photo','X')}</div>` : ''}
    ${d.file ? picker() : ''}
    ${c && !inClass ? `<div class="attached classLink">${icon('Trophy')}<div><strong>${esc(c.title)}</strong><small>${esc(sizes(c))} · Class rules included</small></div>${circle('unbrief','Remove class','X')}</div>` : ''}
    <div class="writing">
      <label>${caption}
        <textarea name="prompt" rows="3" maxlength="3500" dir="auto" placeholder="${esc(hint)}">${esc(val('prompt'))}</textarea>
      </label>
      <div class="tools">
        ${!current && !photo && !selected ? button('panel','Photo','Camera','text','photo') : ''}
        ${mic ? button('mic','Stop','Square','text listening') : button('panel','Speak','Mic','text','speak')}
        ${button('panel','Options','SlidersHorizontal','text','options')}
      </div>
      ${d.panel === 'photo' ? `<div class="choosePhoto">${fileButton(true,'Take photo')}${fileButton(false,'Choose a file')}</div>` : ''}
      ${speak ? `<div class="dictate"><small>${mic ? 'Listening in '+(lang==='hi-IN'?'Hindi':'English')+'…' : 'Choose your spoken language. Your browser may send audio to its speech service.'}</small>
        ${!mic ? button('mic','English','Mic','line','en-IN') + button('mic','Hindi','Mic','line','hi-IN') : ''}</div>` : ''}
    </div>
    ${options ? `<div class="options">
      <fieldset><legend>Number of images</legend>
        <div class="counts">${[1,2,3,4,5].map(n => `<button type="button" data-do="count" data-id="${n}" aria-pressed="${count === n}">${n}</button>`).join('')}</div>
      </fieldset>
      ${inClass ? '' : briefSelect(competitionId,'brief')}
      ${!current && !selected && !photo && !review ? inspirationPicker() : ''}
      ${button('panel','Done','Check','text','options')}
    </div>` : ''}
    <div class="submitRow">
      ${send(primary,action,'primary',primary==='critique'?'MessageCircle':current?'Pencil':'Flower2')}
      ${selected ? '' : photo || review ? send('generate',create) : send('reason','Ask for advice')}
    </div>
    ${current || photo ? `<div class="shortcuts">
      ${current ? send('vary','New variation','text','Images') + send('critique','Review design','text','MessageCircle') : send('edit','Edit photo','text','Pencil') + send('reason','Ask for advice','text','MessageCircle')}
      ${send('build','How to build it','text','Ruler')}</div>` : ''}
  </form>`
}
function compose() {
  const ctx = context()
  const {list,last,results,current,active} = ctx
  const c = comp(ctx.competitionId)
  const multiple = results.length > 1 && !active && !current
  const single = results.length === 1 && !active && current?.id === results[0].id
  const title = last ? active ? 'Work in progress' : multiple ? 'Choose a design' : single ? workName(current) :
    ({reason:'Your conversation',critique:'Photo review',build:'How to build it'})[last.kind] || 'Your design' :
    ctx.selected ? 'Inspired by your work' : c ? 'Design for this class' : labels[route.kind] || 'New design'
  return `<main class="narrow conversation">
    ${heading(title,'')}
    ${list.length>1 ? `<details class="earlier"><summary>${icon('BookOpen')} Earlier conversation ${icon('ChevronDown')}</summary>
      ${list.slice(1).reverse().map(j=>entry(j)).join('')}</details>` : ''}
    ${last ? entry(last,single) : ''}
    ${multiple ? '<p class="pickOne">Open a design to refine it or ask for advice.</p>' : composer(ctx)}
    ${single ? button('work','Versions, sharing and details','ArrowRight','text',current.id) : ''}
  </main>`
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
      if (r.page === 'compose' && r.id) {
        if (!thread(r.id).length) continue
        delete r.workId
      }
      return {...r,previous:false}
    }
  } catch {}
}
function visit(page, extras = {}, replace = false) {
  if (mic) mic.abort()
  if (viewer.open) viewer.close()
  route = {page,key:uid(),previous:!replace || !!route.previous,...extras}
  if (page === 'home') route.key = 'home'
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
  if (route.page === 'home') {
    route.key = 'home'
    route.inspirationId = drafts.home?.inspirationId
  }
  remember()
  render(true)
})
function setIcons() {
  createIcons({icons,attrs:{'stroke-width':1.65}})
}
function render(moved = false) {
  const active = document.activeElement
  const focus = !moved && active?.name ? {name:active.name,start:active.selectionStart,end:active.selectionEnd} : null
  const open = new Set(moved ? [] : [...root.querySelectorAll('details[open]')].map(d=>d.dataset.key || d.querySelector('summary').textContent))
  root.dataset.page = data.user ? route.page : 'welcome'
  root.innerHTML = data.user ? header() + (views[route.page] || home)() : welcome()
  setIcons()
  for (const trigger of root.querySelectorAll('[data-do="panel"]')) {
    trigger.setAttribute('aria-expanded',String(trigger.dataset.id === draft().panel))
  }
  if (route.page !== 'work') fullImage = null
  else if (data.user && work(route.id) && !pending) loadWork()
  root.querySelectorAll('details').forEach(el => { el.open = open.has(el.dataset.key || el.querySelector('summary').textContent) })
  if (focus) {
    const field = root.querySelector('[name="' + CSS.escape(focus.name) + '"]')
    field?.focus({preventScroll:true})
    if (field && focus.start !== null) field.setSelectionRange(focus.start,focus.end)
  }
  if (moved) {
    const title = root.querySelector('h1')
    if (title) { title.tabIndex = -1; title.focus({preventScroll:true}) }
    window.scrollTo(0,0)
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
      if (key === route.key) { draft().panel = ''; render() }
    }
  }
  recognition.start()
  mic = recognition
  notify('Listening…')
  render()
}

async function attachment(d) {
  if (d.uploaded) return d.uploaded
  if (!d.file) throw Error('Choose a photograph first.')
  notify('Saving image…')
  d.uploaded = await api.upload(d.file,route.page === 'upload')
  return d.uploaded
}
async function submit(form,submitter) {
  const d = draft()
  const key = route.key
  const fields = Object.fromEntries([...new FormData(form)].map(([k,v]) => [k,String(v).trim()]))
  if (route.page === 'upload' && !fields.title) fields.title = 'Arrangement · ' + date(Date.now())
  if ('title' in fields && !fields.title) throw Error('Please add a title.')
  switch (form.dataset.form) {
    case 'request': {
      const {active,threadId,current,selected,prior,competitionId,last} = context()
      if (active || data.local) return
      if (mic) return notify('Stop dictation before sending.')
      const choice = submitter?.dataset.kind
      if (!choice) return notify('Choose what you would like to do.')
      const kind = choice === 'vary' ? 'edit' : choice
      const creates = kind === 'generate' || kind === 'edit'
      if (route.inspirationId && !selected) throw Error('Choose another photograph or remove it.')
      const inspiration = kind === 'generate' && selected
      let asset = inspiration ? selected.asset : current?.asset || prior?.asset || ''
      if (['critique','edit'].includes(kind) && !asset && !d.file) {
        d.panel = 'photo'
        render()
        return notify('Take a photo or choose one from your device.')
      }
      const fallback = defaults[kind] || (kind === 'reason' && competitionId && !asset && !d.file && 'Suggest a design direction and practical materials for this class.') || (kind === 'generate' && (
        inspiration ? 'Create a new composition inspired by this work.' :
        d.file || prior ? 'Develop a new design from this reference.' :
        competitionId ? 'Create a design using the class brief and creative direction.' :
        last ? 'Show me a design based on our discussion.' : ''))
      const prompt = choice === 'vary' ? [variation,fields.prompt].filter(Boolean).join(' ').slice(0,3500) : fields.prompt || fallback
      if (!prompt) {
        form.elements.prompt.focus()
        return notify(kind === 'edit' ? 'Describe the change you want.' : 'Describe your idea or ask a question.')
      }
      if (d.file) asset = (await attachment(d)).asset
      if (key !== route.key) return
      const id = await api.submit({
        kind,prompt,asset,competitionId:competitionId || '',
        workId:kind === 'generate' ? '' : current?.id || '',threadId:threadId || '',
        count:creates ? val('count',1) : 1
      })
      clearDraft(key)
      if (key === route.key) {
        // Going back must never reattach an inspiration after it was sent.
        delete route.inspirationId
        remember()
        visit('compose',{id:threadId || id,competitionId},route.page === 'compose')
      }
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
    case 'home':
      if (route.page === 'home') return window.scrollTo(0,0)
      return visit('home',{key:'home',inspirationId:drafts.home?.inspirationId})
    case 'gallery': case 'competitions': case 'portfolio': case 'upload': case 'settings':
      return visit(action)
    case 'history': case 'shortlist': return visit('gallery',{filter:action})
    case 'competition': case 'work': case 'rules': return visit(action,{id})
    case 'generate': case 'reason': case 'critique': return visit('compose',{kind:action,competitionId:id})
    case 'inspire':
      if (w?.portfolio) return visit('compose',{kind:'generate',inspirationId:id})
      return
    case 'choose':
      if (!w?.portfolio || draft().file || route.workId) return
      draft().panel = ''
      route.inspirationId = id
      if (route.page === 'home') draft().inspirationId = id
      remember()
      render()
      return $('.inspiration .circle')?.focus()
    case 'thread': return visit('compose',{id})
    case 'count': draft().count = Number(id); return render()
    case 'panel': {
      if (mic) return mic.stop()
      const panel = draft().panel = draft().panel === id ? '' : id
      render()
      const target = panel ? $('.'+({speak:'dictate',options:'options',photo:'choosePhoto'})[panel]) : $('.submitRow')
      target?.scrollIntoView({block:'nearest'})
      return
    }
    case 'unbrief': draft().brief = ''; return render()
    case 'detach': {
      const d = draft()
      d.detached = true
      delete d.inspirationId
      delete route.inspirationId
      remember()
      if (d.url) URL.revokeObjectURL(d.url)
      delete d.file
      delete d.url
      delete d.uploaded
      return render()
    }
    case 'mic':
      if (id) lang = id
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
      if (confirm('Forget this preference for future designs?')) await api.remove('preferences',id)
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
    if (error.name !== 'AbortError') notify(messages[error.code] || (error.name === 'Error' && !hindi(error.message) && error.message) || 'Could not finish. Please try again.',true)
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
  run(() => submit(e.target,e.submitter))
})
root.addEventListener('input', e => {
  const {name,value} = e.target
  if (name) draft()[name] = value
})
root.addEventListener('change', e => {
  if (e.target.name === 'brief') { draft().brief = e.target.value; return render() }
  if (e.target.type !== 'file') return
  const file = e.target.files[0]
  if (!file) return
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
    e.target.value = ''
    return notify('Choose a JPEG, PNG or WebP up to 20 MB.',true)
  }
  const d = draft()
  d.panel = ''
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
    if (route.page === 'home') { route.key = 'home'; delete route.inspirationId }
    remember()
    return render(true)
  }
  render()
}
Promise.resolve(api.start(receive)).catch(() => receive({error:'Unable to reach the studio. Check your connection and reload.'}))
