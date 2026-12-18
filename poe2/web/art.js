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

function dial(c, x, y, r, count, color) {
  c.save(); c.translate(x, y)
  for (let i = 0; i < count; i++) {
    const major = i % (count / 4) === 0
    path(c, [0, r * (major ? .89 : .96), 0, r * (major ? 1.09 : 1.005)], null, color)
    c.rotate(turn / count)
  }
  c.restore()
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

export function paintArt(root) {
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
