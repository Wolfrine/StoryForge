// Coordinates and adjacency come from the same tree version as the snapshot.
// All map operations also have buttons or the adjacent searchable list.
const limit = (x,a,b) => Math.min(b,Math.max(a,x))
const radius = n => /keystone|start/i.test(n.type) ? 9 : /notable|socket/i.test(n.type) ? 6.5 : 4
const arc = Math.PI * 2

export function graphFor(tree, ids) {
  const allocated = new Set(ids.map(Number))
  const byId = new Map(), links = [], plotted = []
  for(const raw of tree?.nodes || []) {
    const id=Number(raw.id)
    if(!Number.isInteger(id)) continue
    const node={id, x:raw.x, y:raw.y, name:raw.name || 'Passive '+id, type:raw.type || '',
      stats: Array.isArray(raw.stats) ? raw.stats : [], links:new Set(), allocated:allocated.has(id)}
    node.plotted=Number.isFinite(node.x) && Number.isFinite(node.y)
    byId.set(id,node)
    if(node.plotted) plotted.push(node)
  }
  const distances=[]
  for(const raw of tree?.nodes || []) {
    const a=byId.get(Number(raw.id))
    if(!a) continue
    for(const id of raw.links||[]) {
      const b=byId.get(Number(id))
      if(!b||a===b||a.links.has(b.id)) continue
      a.links.add(b.id);b.links.add(a.id)
      if(!a.plotted||!b.plotted) continue
      links.push([a,b])
      const length=Math.hypot(a.x-b.x,a.y-b.y)
      if(length>0)distances.push(length)
    }
  }
  // Keep unfamiliar IDs visible in the list instead of manufacturing locations.
  for(const id of allocated) if(!byId.has(id)) byId.set(id,{id,name:'Unknown passive '+id,allocated:true,stats:[],links:new Set(),plotted:false,type:''})
  const nodes=[...byId.values()]
  for(const node of nodes) node.adjacent=!node.allocated && [...node.links].some(id=>allocated.has(id))
  const rank=n=>n.allocated?0:n.adjacent?1:2
  nodes.sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name)||a.id-b.id)
  distances.sort((a,b)=>a-b)
  return {nodes,byId,links,allocated,plotted,unit:distances[Math.floor(distances.length/2)]||1}
}

function fitBounds(nodes,w,h,pad) {
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(const n of nodes) {
    left=Math.min(left,n.x); top=Math.min(top,n.y)
    right=Math.max(right,n.x); bottom=Math.max(bottom,n.y)
  }
  return {x:(left+right)/2,y:(top+bottom)/2,scale:Math.min(w/(right-left+pad),h/(bottom-top+pad))}
}

function textLabel(c,text,x,y,w,h,size,selected,rects) {
  c.font='600 12px system-ui,sans-serif'
  const cap=Math.max(12,Math.floor((w-52)/8))
  const label=text.length>cap?text.slice(0,cap-1)+'…':text
  const width=Math.ceil(c.measureText(label).width)+16, height=23
  const px=limit(x-width/2,5,w-width-5), py=y>size+34?y-size-31:y+size+7
  if(py<4||py+height>h-4) return
  if(rects.some(([a,b,r,d])=>!(px+width+5<a||px-5>r||py+height+5<b||py-5>d))) return
  rects.push([px,py,px+width,py+height])
  c.fillStyle=selected?'#20453f':'#181b24f2'
  c.strokeStyle=selected?'#68ddd0':'#826843'
  c.lineWidth=1
  c.fillRect(px,py,width,height); c.strokeRect(px+.5,py+.5,width,height)
  c.fillStyle=selected?'#e2fffa':'#ffe5b3'
  c.fillText(label,px+8,py+16)
}

export class Atlas {
  constructor(canvas,graph,camera,selected,onPick) {
    this.canvas=canvas; this.g=graph;this.camera=camera;this.selected=selected;this.onPick=onPick
    this.pointers=new Map()
    this.sub=new AbortController()
    this.observer=new ResizeObserver(()=>this.resize())
    this.observer.observe(canvas)
    const opts={signal:this.sub.signal}
    const at=e=>{const b=canvas.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top}}
    const gesture=()=>{
      const [a,b]=[...this.pointers.values()]
      if(!a) return null
      if(!b) return a
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(3,Math.hypot(a.x-b.x,a.y-b.y))}
    }
    canvas.addEventListener('pointerdown',e=>{
      if(e.button!==0)return
      const pos=at(e)
      if(!this.pointers.size) this.tap=pos
      else this.tap=null
      this.pointers.set(e.pointerId,pos)
      canvas.setPointerCapture(e.pointerId)
      this.last=gesture()
    },opts)
    canvas.addEventListener('pointermove',e=>{
      if(!this.pointers.has(e.pointerId))return
      const pos=at(e)
      this.pointers.set(e.pointerId,pos)
      const p=gesture(), q=this.last
      if(this.tap && Math.hypot(this.tap.x-pos.x,this.tap.y-pos.y)<5)return
      this.tap=null
      this.pan(q.x-p.x,q.y-p.y)
      if(q.d&&p.d)this.zoom(p.d/q.d,p.x,p.y)
      this.last=p
    },opts)
    const release=e=>{
      if(!this.pointers.delete(e.pointerId))return
      if(this.tap&&e.type==='pointerup')this.pick(at(e))
      this.tap=null;this.last=gesture()
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,release,opts)
    canvas.addEventListener('keydown',e=>{
      const dir={ArrowLeft:[-52,0],ArrowRight:[52,0],ArrowUp:[0,-52],ArrowDown:[0,52]}[e.key]
      if(dir)this.pan(...dir)
      else if(e.key==='+'||e.key==='=')this.zoom(1.4)
      else if(e.key==='-')this.zoom(1/1.4)
      else if(e.key==='Home')this.reset()
      else if(e.key==='Enter'||e.key===' ')this.pick({x:this.w/2,y:this.h/2})
      else return
      e.preventDefault()
    },opts)
    canvas.addEventListener('wheel',e=>{
      if(!e.altKey)return
      const p=at(e)
      this.zoom(e.deltaY>0?1/1.22:1.22,p.x,p.y)
      e.preventDefault()
    },{...opts,passive:false})
    this.resize()
  }
  resize(){
    const w=this.canvas.clientWidth, h=this.canvas.clientHeight
    if(!w||!h||!this.g.plotted.length)return
    const dpi=Math.min(window.devicePixelRatio||1,2.5)
    this.w=w;this.h=h;this.dpi=dpi
    this.canvas.width=Math.round(w*dpi);this.canvas.height=Math.round(h*dpi)
    this.full=fitBounds(this.g.plotted,w,h,2*this.g.unit)
    this.min=this.full.scale*.8;this.max=Math.max(this.min,142/this.g.unit)
    if(!this.camera.scale)this.reset()
    else {
      this.camera.scale=limit(this.camera.scale,this.min,this.max)
      if(this.camera.focus!==undefined){this.focus(this.camera.focus); delete this.camera.focus}
      this.draw()
    }
  }
  reset(all=false) {
    const local=this.g.plotted.filter(n=>n.allocated)
    if(!all&&local.length) Object.assign(this.camera,fitBounds(local,this.w,this.h,this.g.unit*4))
    else Object.assign(this.camera,this.full)
    this.camera.scale=limit(this.camera.scale,this.min,this.max)
    if(this.camera.focus!==undefined){this.focus(this.camera.focus); delete this.camera.focus}
    this.draw()
  }
  pan(x,y){
    const a=this.camera
    a.x+=x/a.scale;a.y+=y/a.scale
    this.draw()
  }
  zoom(factor,x=this.w/2,y=this.h/2) {
    const a=this.camera, scale=limit(a.scale*factor,this.min,this.max)
    a.x+=(x-this.w/2)*(1/a.scale-1/scale)
    a.y+=(y-this.h/2)*(1/a.scale-1/scale)
    a.scale=scale
    this.draw()
  }
  focus(id){
    const n=this.g.byId.get(id)
    if(!n?.plotted)return
    Object.assign(this.camera,{x:n.x,y:n.y,scale:limit(Math.max(this.camera.scale||0,48/this.g.unit),this.min,this.max)})
    this.draw()
  }
  pick(p){
    let distance=24,node
    for(const n of this.g.plotted) {
      const d=Math.hypot(n.px-p.x,n.py-p.y)
      if(d<distance){node=n;distance=d}
    }
    if(node)this.onPick(node.id)
  }
  draw() {
    if(this.raf)return
    this.raf=requestAnimationFrame(()=>{
      this.raf=0
      const c=this.canvas.getContext('2d')
      if(!c||!this.w)return
      const {w,h,camera:a,g}=this
      c.setTransform(this.dpi,0,0,this.dpi,0,0)
      c.clearRect(0,0,w,h)
      const ratio=limit(a.scale*g.unit/24,.2,1.5)
      const visible=[]
      for(const n of g.plotted) {
        n.px=(n.x-a.x)*a.scale+w/2
        n.py=(n.y-a.y)*a.scale+h/2
        if(n.px>-16&&n.px<w+16&&n.py>-16&&n.py<h+16)visible.push(n)
      }
      const selected=g.byId.get(this.selected)
      if(selected?.plotted){
        const glow=c.createRadialGradient(selected.px,selected.py,0,selected.px,selected.py,115)
        glow.addColorStop(0,'#5de3cb31');glow.addColorStop(1,'#5de3cb00')
        c.fillStyle=glow;c.fillRect(0,0,w,h)
      }
      for(let pass=0;pass<3;pass++){
        c.strokeStyle=['#465161','#a28b62','#e9bd71'][pass]
        c.lineWidth=[.72,1.35,2.3][pass]
        c.beginPath()
        for(const [n,b] of g.links) {
          if(Number(n.allocated)+Number(b.allocated)!==pass)continue
          if(Math.max(n.px,b.px)<0||Math.max(n.py,b.py)<0||Math.min(n.px,b.px)>w||Math.min(n.py,b.py)>h) continue
          c.moveTo(n.px,n.py);c.lineTo(b.px,b.py)
        }
        c.stroke()
      }
      const route=(g.route||[]).map(id=>g.byId.get(id)).filter(n=>n?.plotted)
      const approach=route[0]&&[...route[0].links].map(id=>g.byId.get(id)).find(n=>n?.allocated&&n.plotted)
      if(approach)route.unshift(approach)
      if(route.length>1){
        c.save();c.beginPath();c.lineWidth=3;c.strokeStyle='#81dfcb'
        c.moveTo(route[0].px,route[0].py)
        for(let j=1;j<route.length;j++){
          if(route[j-1].links.has(route[j].id))c.lineTo(route[j].px,route[j].py)
          else c.moveTo(route[j].px,route[j].py)
        }
        c.stroke();c.restore()
      }
      const candidates=[]
      for(const n of visible) {
        const chosen=n.id===this.selected
        const r=Math.max(n.allocated?2.65:1,radius(n)*ratio), x=n.px, y=n.py
        if(chosen||n.allocated||r>6)candidates.push(n)
        c.fillStyle=n.allocated?'#f1c87e':route.includes(n)?'#81dfcb':n.adjacent?'#4c3e2a':'#171e2b'
        c.strokeStyle=chosen?'#9affeb':n.allocated?'#ffe7b9':n.adjacent?'#efc276':'#717d90'
        c.lineWidth=chosen?2:n.allocated?1.6:1
        c.beginPath()
        if(radius(n)>6.5){c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.closePath()}
        else c.arc(x,y,r,0,arc)
        c.fill();c.stroke()
        if(r>=4.7){
          c.beginPath();c.arc(x,y,r*.48,0,arc)
          c.lineWidth=1;c.strokeStyle=n.allocated?'#805420':n.adjacent?'#e4b664':'#8691a1';c.stroke()
        }
        if(chosen) {
          c.strokeStyle='#68ddd0';c.lineWidth=1.8
          c.beginPath();c.arc(x,y,r+5,0,arc);c.stroke()
        }
      }
      const rects=[]
      const rank=n=>n.id===this.selected?0:n.allocated?1:2
      candidates.sort((l,r)=>rank(l)-rank(r)||radius(r)-radius(l))
      for(const n of candidates){
        if(rects.length>=Math.ceil(w/160))break
        if(n.id!==this.selected&&ratio<.78)break
        if(n.px<1||n.px>w||n.py<1||n.py>h)continue
        textLabel(c,n.name,n.px,n.py,w,h,radius(n)*ratio,n.id===this.selected,rects)
      }
    })
  }
  destroy(){this.observer.disconnect();this.sub.abort();cancelAnimationFrame(this.raf)}
}
