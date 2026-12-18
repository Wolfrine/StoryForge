// The same brass instrument appears in the masthead, on the cover and on the map.
// All illustration and marks are drawn locally. No web fonts or network images.
const turn = Math.PI * 2

function path(c, points, fill, stroke) {
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  if (fill) { c.closePath(); c.fillStyle = fill; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.stroke() }
}

function circle(c, x, y, r, fill, stroke, begin = 0, end = turn) {
  c.beginPath(); c.arc(x, y, r, begin, end)
  if (fill) { c.fillStyle = fill; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.stroke() }
}

function wash(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color); g.addColorStop(1, 'transparent')
  circle(c, x, y, r, g)
}

function sky(c, y, height, stops) {
  const g = c.createLinearGradient(0, y, 0, y + height)
  stops.forEach(([k, value]) => g.addColorStop(k, value))
  c.fillStyle = g; c.fillRect(0, y, 1000, height)
}

function star(c, x, y, r, color) {
  path(c, [x, y - r, x + r * .13, y - r * .13, x + r * .72, y,
    x + r * .13, y + r * .13, x, y + r, x - r * .13, y + r * .13,
    x - r * .72, y, x - r * .13, y - r * .13], color)
}

function dial(c, x, y, r, count, color) {
  c.save(); c.translate(x, y)
  for (let i = 0; i < count; i++) {
    const major = i % (count / 4) === 0
    path(c, [0, r * (major ? .89 : .96), 0, r * (major ? 1.09 : 1.005)], null, color)
    c.rotate(turn / count)
  }
  c.restore()
}

function moon(c, rand) {
  const x = 517, y = 222
  wash(c, x, y, 269, '#b6cdd88a')
  wash(c, x, y, 151, '#ffda9577')
  c.lineWidth = .8
  for (const r of [130, 137, 176]) circle(c, x, y, r, null, '#edc38c93')
  dial(c, x, y, 137, 96, '#ffd498be')
  for (let i = 0; i < 12; i++) {
    const a = i * turn / 12
    star(c, x + Math.cos(a) * 176, y + Math.sin(a) * 176, i % 3 ? 4 : 11, '#ffdda7')
  }
  // Etched crescent, inlay picked out with fine horizontal strokes.
  const g = c.createLinearGradient(0, y - 115, 0, y + 115)
  g.addColorStop(0, '#f3d7a4'); g.addColorStop(1, '#ffdfa032')
  circle(c, x, y, 112, g, '#fff2cf')
  c.save()
  c.beginPath(); c.arc(x, y, 112, 0, turn); c.clip()
  for (let i = 0; i < 2100; i++) {
    const px = x - 115 + rand() * 230, py = y - 115 + rand() * 230
    c.fillStyle = i % 2 ? '#f5e1ac39' : '#814c3926'
    c.fillRect(px, py, 2 + rand() * 29, .3 + rand())
  }
  const shade = c.createLinearGradient(0, y - 110, 0, y + 98)
  shade.addColorStop(0, '#213243'); shade.addColorStop(1, '#487183')
  circle(c, x + 27, y - 14, 105, shade, '#f4ddad90')
  for (let i = 0; i < 105; i++) circle(c, x - 100 + rand() * 210, y - 100 + rand() * 210, rand() * .95, '#fff7d78f')
  c.restore()
  star(c, x + 49, y - 43, 16, '#fff1c9')
  wash(c, x + 49, y - 43, 31, '#fffedf60')
}

function ridge(c, rand, points, color, rim, light, jagged) {
  const profile = [points[0]]
  function section([a, b], [x, y], amount) {
    if (x - a <= 3) return profile.push([x, y])
    const mid = [(a + x) / 2, (b + y) / 2 + (rand() - .5) * amount]
    section([a,b], mid, amount * .58)
    section(mid, [x,y], amount * .58)
  }
  points.slice(1).forEach((p, i) => section(points[i], p, jagged))
  c.lineWidth = .9
  path(c, [...profile.flat(), 1001, 800, 0, 800], color, rim)
  for (let i = 1; i < profile.length; i++) {
    const [x,y] = profile[i], [px,py] = profile[i-1]
    const face = x < 517 ? y >= py : y < py
    const distance = (x < 517 ? 1 : -1) * rand() * 68
    if (face && rand() > .37) path(c, [px,py, x,y, x + distance, y + rand() * 123], light)
    if (rand() > .75) path(c,[px,py + 3, x + distance * .74, y + rand() * 141],null,light)
  }
}

function spire(c, rand, x, y, w, h, tint, flag) {
  const t = y - h, s = w / 2, left = x - s, right = x + s
  const peak = t - w * (1.15 + rand() * .8)
  c.fillStyle = tint; c.fillRect(left, t, w, h)
  c.fillStyle = '#060d1952'; c.fillRect(x, t, s, h)
  path(c, [x,peak, right+3,t, left-3,t], tint)
  path(c, [x,peak, left-3,t, x-2,t], '#9cbec224')
  path(c, [left-1,t+2,left,y], null, '#9dbfc347')
  path(c, [x,peak+1,x,peak-13], null, tint)
  if (flag) path(c,[x,peak-13,x-17,peak-16,x-29,peak-10,x-20,peak-10,x-31,peak-3,x-13,peak-7,x,peak-5], '#903c32')
  for (const offset of [0, 7, h * .68]) {
    c.fillStyle = tint; c.fillRect(left-2, t+offset, w+4, 3)
    c.fillStyle = '#86b5c34d'; c.fillRect(left-2, t+offset, w*.7, .8)
  }
  for (let row=t+15; row < y-4; row+=15) {
    for (let col=left+4; col < right-2; col+=6) {
      const lit = rand() > .69
      if (lit) wash(c,col+1,row+2,9,'#ffaa434f')
      path(c,[col,row,col+1,row-2,col+2,row,col+2,row+5,col,row+5],lit ? '#f9cd8b' : '#060c1794')
    }
  }
}

function fortress(c, rand) {
  const back = '#223848', stone = '#122230', dark = '#0b1620'
  // Bridge to the cliffs, with lancet openings looking out onto the mist.
  for (let i=0; i<8; i++) {
    const a=575+i*43, y=438-i*1.45
    path(c, [a,y,a+44,y-1.5,a+44,550,a+38,550,a+37,y+36,a+34,y+27,
      a+29,y+19,a+22,y+14,a+15,y+19,a+10,y+27,a+7,y+36,a+6,550,a,550], '#1b3041')
    path(c,[a,y,a+43,y-1.45],null,'#d9c697b0')
    if (i%2) spire(c,rand,a,y,12,18,back)
  }
  for (let i=0; i<16; i++) {
    const x=363+i*20
    spire(c,rand,x,471,12+rand()*12,32+rand()*81+90*Math.max(0,1-Math.abs(510-x)/120),back)
  }
  spire(c,rand,508,415,38,145,stone,true)
  spire(c,rand,474,419,23,107,stone)
  spire(c,rand,545,423,25,93,stone)
  for (let i=0; i<10; i++) spire(c,rand,404+i*22,465,14+rand()*14,45+rand()*49,stone)
  path(c,[453,463,453,386,498,336,540,386,540,461],dark)
  path(c,[453,388,498,336,540,386],null,'#8eafbc91')
  for (let i=-3; i<=3; i++) {
    const x=497+i*7,y=370+Math.abs(i)*6
    path(c,[x,y,x+2,y-4,x+4,y,x+4,413,x,413],'#daa673')
    wash(c,x+2,y+12,15,'#fea64735')
  }
  spire(c,rand,451,456,18,82,dark)
  spire(c,rand,543,456,18,82,dark,true)
  spire(c,rand,427,478,31,66,dark)
  spire(c,rand,594,468,28,68,dark)
  path(c,[378,435,632,424,637,487,374,487],dark)
  for (let x=382; x<629; x+=12) {
    const y=432-(x-378)*.045
    c.fillStyle=dark; c.fillRect(x,y-5,7,12)
    if (rand() > .55) { c.fillStyle='#e8b680'; c.fillRect(x,y+12,2,4) }
  }
  path(c,[487,475,487,445,492,437,500,430,508,437,513,445,513,475],'#ffe3a0')
  wash(c,500,451,56,'#fdb96799')
  path(c,[491,475,493,446,500,436,507,446,509,475],'#fffbdb')
}

function landscape(canvas) {
  // A fixed-size plate is reused across account and character views.
  canvas.width = 1600; canvas.height = 1280
  const c = canvas.getContext('2d')
  if (!c) return
  c.scale(1.6,1.6)
  let seed = 1991331
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  sky(c,0,800,[[0,'#0b1020'],[.3,'#1e3f53'],[.47,'#618894'],[.58,'#dcaf81'],[.87,'#152c38'],[1,'#090d14']])
  for (let i=0; i<1000; i++) {
    const x=rand()*1000,y=rand()*365
    if (i%41===0) star(c,x,y,2+rand()*5,'#ffedcbaf')
    else circle(c,x,y,rand()*1.1,'#dae3e58b')
  }
  moon(c,rand)
  ridge(c,rand,[[0,190],[150,338],[207,295],[239,348],[287,276],[457,434],[618,404],[766,269],[830,356],[1000,217]],'#557684','#8fadb3','#e0ece742',42)
  sky(c,300,200,[[0,'#a8b9bd00'],[.8,'#d2c7b2b0'],[1,'#e8ba8e91']])
  ridge(c,rand,[[0,216],[73,302],[112,234],[196,357],[223,391],[251,363],[335,419],[437,484],[660,440],[775,345],[822,380],[953,214],[1000,261]],'#304e62','#88a1ae','#bbe6ee3b',58)
  sky(c,374,178,[[0,'#8fb7bc00'],[.8,'#94b6bcbf'],[1,'#acbfbe90']])
  fortress(c,rand)
  ridge(c,rand,[[0,521],[265,549],[344,490],[385,462],[483,469],[514,469],[621,450],[668,510],[768,514],[850,428],[1000,390]],'#152734','#192c3a','#56808c45',18)
  // A narrow switchback of torchlight leads from the gate to the water.
  c.lineWidth = 1.5
  path(c,[500,468,506,478,469,494,541,506,474,524,490,540],null,'#e6bc7fd4')
  sky(c,491,101,[[0,'#80a6ad00'],[.82,'#82a5b0c8'],[1,'#82a5b07f']])
  sky(c,572,228,[[0,'#446875'],[.52,'#132a39'],[1,'#090f1b']])
  for (let i=0; i<1300; i++) {
    const y=572+rand()*200, x=500+(rand()-.5)*(65+y-540)
    c.fillStyle=rand()>.25 ? '#edbf812d' : '#ebd9ae63'; c.fillRect(x,y,rand()*23,rand()*.9)
    c.fillStyle='#bae2ee25'; c.fillRect(rand()*1000,y,rand()*80,rand()*.9)
  }
  ridge(c,rand,[[0,307],[108,409],[210,530],[328,598],[382,611],[444,817],[552,832],[656,645],[769,543],[834,478],[931,329],[1000,298]],'#0c1926','#47616d','#7da2a82c',46)
  for (let i=0; i<150; i++) {
    const side = i%2===0 ? 1 : -1
    const u=rand(), x=500+side*(148+u*350), y=723-320*u+rand()*80
    const h=(.3+rand())*(37+u*150)
    const tint=rand()>.4 ? '#09121d' : '#0a1623'
    for(let j=1;j<=12;j++) {
      const w=h*j*.013,top=y-h+h*j*.062
      path(c,[x,top-h*.1,x-w,top+h*.11,x,top+h*.05,x+w,top+h*.09],tint)
    }
    c.fillStyle=tint;c.fillRect(x-1,y-h*.55,2,h*.55)
  }
  sky(c,580,220,[[0,'#0d101700'],[1,'#0d1017']])
  for(let i=0;i<32000;i++) {
    c.fillStyle=i%2?'#e9d7a90d':'#0308110c'; c.fillRect(rand()*1000,rand()*800,rand()*2,rand()*1.6)
  }
}

const strokes = {
  overview:[ [3,4,10,4,12,6,14,4,21,4,21,19,14,19,12,21,10,19,3,19,3,4], [12,6,12,21], [6,8,9,8], [6,11,9,11], [15,8,18,8], [15,11,18,11] ],
  equipment:[[9,3,3,6,1.8,13,6,14,6,21,18,21,18,14,22.2,13,21,6,15,3,12,7,9,3],[6,9,6,14],[18,9,18,14],[9,12,12,15,15,12]],
  skills:[[12,2,21,9,12,22,3,9,12,2],[3,9,21,9],[12,2,8,9,12,22,16,9,12,2]],
  sessions:[[4,4,4,10,10,10],[12,7,12,13,16,15]],
  plan:[[4,6,6,8,9,4],[4,13,6,15,9,11],[4,20,6,22,9,18],[13,6,21,6],[13,13,21,13],[13,20,21,20]],
  lab:[[8,3,16,3],[10,3,10,10,4,19,5,21,19,21,20,19,14,10,14,3],[8,14,16,14]],
  tree:[[5,17,11,12,12,5],[11,12,19,16]],
  refresh:[[3,4,3,10,9,10],[21,20,21,14,15,14]],
  arrow:[[5,12,19,12],[13,6,19,12,13,18]],
  next:[[9,5,16,12,9,19]],
  down:[[5,9,12,16,19,9]],
  check:[[4,12,10,18,20,6]],
  close:[[5,5,19,19],[5,19,19,5]],
  more:[],
  plus:[[4,12,20,12],[12,4,12,20]],
  minus:[[4,12,20,12]],
  install:[[12,3,12,15],[6,9,12,15,18,9],[4,16,4,21,20,21,20,16]],
  search:[[15,15,21,21]],
  lock:[[5,10,19,10,19,21,5,21,5,10],[12,14,12,17]],
  exit:[[11,3,4,3,4,21,11,21],[9,12,21,12],[16,7,21,12,16,17]],
  locate:[[12,1,12,6],[12,18,12,23],[1,12,6,12],[18,12,23,12]],
  person:[[4,21,5,16,10,14,14,14,19,16,20,21]],
  shield:[[12,2,20,5,19,15,16,19,12,22,8,19,5,15,4,5,12,2],[12,6,12,17]],
  blade:[[5,19,8,16],[5,13,11,19],[8,16,7,13,17,3,21,3,21,7,11,17,8,16]],
  back:[[12,4,4,12,12,20],[4,12,21,12]],
  undo:[[9,4,3,10,9,16],[4,10,16,10,20,14,20,20]],
  trash:[[3,6,21,6],[6,6,7,21,17,21,18,6],[9,6,9,3,15,3,15,6],[10,10,10,17],[14,10,14,17]],
  up:[[5,15,12,8,19,15]],
  compare:[[3,7,20,7,16,3],[21,17,4,17,8,21]],
  warning:[[12,3,22,21,2,21,12,3],[12,9,12,14],[12,17,12,17.5]],
  copy:[[8,8,20,8,20,21,8,21,8,8],[4,16,4,3,15,3]]
}

function drawIcon(c, name, color) {
  c.lineWidth=1.75; c.lineCap='round'; c.lineJoin='round'
  if (name==='seal') {
    c.lineWidth=.7
    circle(c,12,12,9.5,null,'#daba7f'); circle(c,12,12,7.5,null,'#ac8555')
    dial(c,12,12,9.5,24,'#f1d6a0')
    path(c,[12,1,14,6,13.2,15,10.8,15,10,6],'#f3dfb9','#ffebbd')
    path(c,[12,2,12,15,13,14,13.7,6],'#aa7644')
    path(c,[6,13,12,15,18,13,16.5,15,13,16,13,20,11,20,11,16,7.5,15],'#efc385')
    path(c,[12,13,14,15,12,17,10,15],'#68ddd0','#2c4647')
    return
  }
  for (const line of strokes[name] || []) path(c,line,null,color)
  if (name==='tree') {
    for(const [x,y] of [[5,17],[11,12],[12,5],[19,16]]) circle(c,x,y,2.25,'#151921',color)
  } else if (name==='refresh') {
    circle(c,12,12,8.8,null,color,3.43,5.95); circle(c,12,12,8.8,null,color,.31,2.82)
  } else if (name==='sessions') circle(c,12,12,9,null,color,3.55,8.93)
  else if(name==='search') circle(c,10,10,7,null,color)
  else if(name==='person') circle(c,12,7,4,null,color)
  else if(name==='lock') circle(c,12,9,4,null,color,Math.PI,turn)
  else if(name==='more') for (const x of [5,12,19]) circle(c,x,12,1.7,color)
  else if(name==='locate') { circle(c,12,12,8,null,color); circle(c,12,12,1.2,color) }
}

let plate
export function paintArt(root) {
  for(const canvas of root.querySelectorAll('canvas[data-plate]')) {
    const c=canvas.getContext('2d')
    if(!c) continue
    if(!plate) { plate=document.createElement('canvas'); landscape(plate) }
    if(canvas.width!==plate.width || canvas.height!==plate.height) {
      canvas.width=plate.width;canvas.height=plate.height
    }
    c.drawImage(plate,0,0)
  }
  for(const canvas of root.querySelectorAll('canvas[data-icon]')) {
    const color = getComputedStyle(canvas).color
    const key=canvas.dataset.icon+color
    if(canvas.drawnAs===key) continue
    const c=canvas.getContext('2d')
    if(!c) continue
    const width=canvas.dataset.icon==='seal'?192:64
    canvas.width=canvas.height=width; c.scale(width/24,width/24)
    drawIcon(c,canvas.dataset.icon,color)
    canvas.drawnAs=key
  }
}
