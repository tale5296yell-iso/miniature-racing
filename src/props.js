import {greenSide,GATE_PERIOD} from './traps.js'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LENGTH, pose, route } from './drive.js'
import { layout, RAMP_HEIGHT } from './gimmicks.js'
import { blockMotion } from './inertia.js'

const ink = '#182038'
const paper = '#fffcdf'
const gold = ['#fff276','#ffae00','#dc5705']

function canvas(width, height) {
  const el = document.createElement('canvas')
  el.width = width
  el.height = height
  return el.getContext('2d')
}

function texture(ctx) {
  const map = new T.CanvasTexture(ctx.canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// 路面と浮いたメダルには同じ絵を印刷する。
function badge() {
  const ctx = canvas(256,256)
  const [light,color,shade] = gold
  const enamel = ctx.createLinearGradient(0,8,0,248)
  enamel.addColorStop(0,light)
  enamel.addColorStop(.48,color)
  enamel.addColorStop(1,shade)
  ctx.fillStyle = ink
  ctx.fillRect(0,0,256,256)
  for (const [radius,fill] of [[122,paper],[113,enamel]]) {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.arc(128,128,radius,0,Math.PI*2)
    ctx.fill()
  }
  ctx.lineJoin = ctx.lineCap = 'round'
  function mark(path,fill) {
    const shape = new Path2D(path)
    ctx.fillStyle = fill
    ctx.fill(shape)
    ctx.lineWidth = 10
    ctx.strokeStyle = ink
    ctx.stroke(shape)
  }
  // 双葉の巻き鍵。
  mark('M113 112H143V172H167V196H89V172H113Z',paper)
  for (const x of [88,168]) {
    mark(`M${x-39} 94a39 39 0 1 0 78 0a39 39 0 1 0 -78 0`,paper)
    mark(`M${x-14} 94a14 14 0 1 0 28 0a14 14 0 1 0 -28 0`,color)
  }
  return ctx
}

function label(face) {
  const ctx = canvas(256,512)
  const [light,color,shade] = gold
  const foil = ctx.createLinearGradient(0,0,256,0)
  foil.addColorStop(0,shade)
  foil.addColorStop(.12,color)
  foil.addColorStop(.45,light)
  foil.addColorStop(.8,color)
  foil.addColorStop(1,shade)
  for (const [inset,fill] of [[0,ink],[5,paper],[12,foil]]) {
    ctx.beginPath()
    ctx.roundRect(inset,inset,256-inset*2,512-inset*2,32-inset)
    ctx.fillStyle = fill
    ctx.fill()
  }
  const arrow = new Path2D('M22 54L128 0L234 54V99L128 45L22 99Z')
  for (const y of [24,310,384]) {
    ctx.save()
    ctx.translate(0,y)
    ctx.lineWidth = 9
    ctx.strokeStyle = ink
    ctx.stroke(arrow)
    ctx.fillStyle = paper
    ctx.fill(arrow)
    ctx.restore()
  }
  const height = 194
  const center = 218
  ctx.beginPath()
  ctx.ellipse(128,center,105,height/2,0,0,Math.PI*2)
  ctx.clip()
  ctx.drawImage(face.canvas,23,center-height/2,210,height)
  return texture(ctx)
}

function tape(surface,icon) {
  const pad = new T.Mesh(new T.PlaneGeometry(1,1,1,20),surface)
  const group = new T.Group()
  group.add(pad,icon)
  function place({s,side,width,length}) {
    // カーブでも判定の左右端・前後端に合わせる。
    const {position,uv} = pad.geometry.attributes
    for (let i=0;i<uv.count;i++) {
      const p = pose(s+(uv.getY(i)-.5)*length,side+(uv.getX(i)-.5)*width)
      position.setXYZ(i,p.x,.011,p.z)
    }
    position.needsUpdate = true
    pad.geometry.computeBoundingSphere()
    const p = pose(s,side)
    icon.position.set(p.x,1.6,p.z)
  }
  function update(gap,{time=0},yaw) {
    // 通過時に前を隠さないよう、手前でメダルを縮め、路面のテープは残す。
    icon.visible = gap>3
    if (!icon.visible) return
    icon.scale.setScalar(T.MathUtils.smoothstep(gap,3,12))
    icon.position.y = 1.66+.13*Math.sin(time*4)
    icon.rotation.set(-.1,yaw+.24*Math.sin(time*3),0,'YXZ')
  }
  return {group,place,update}
}

// 厚紙の上面に飛び出す向き、側面に折り目を印刷する。
function rampPrint() {
  const ctx = canvas(512,512)
  ctx.fillStyle = '#073747'
  ctx.fillRect(0,0,512,512)
  ctx.fillStyle = paper
  ctx.fillRect(5,5,502,438)
  const field = ctx.createLinearGradient(0,0,0,448)
  field.addColorStop(0,'#39ffe0')
  field.addColorStop(.58,'#00bcb7')
  field.addColorStop(1,'#007a91')
  ctx.fillStyle = field
  ctx.fillRect(14,14,484,420)
  for (const x of [32,480]) {
    ctx.fillStyle = '#064958'
    ctx.fillRect(x-18,14,36,420)
    ctx.fillStyle = '#ffdf44'
    for (let y=28;y<420;y+=52) {
      ctx.fill(new Path2D(`M${x-18} ${y+14}l36 -14v26l-36 14Z`))
    }
  }
  ctx.lineJoin = 'round'
  ctx.lineWidth = 12
  ctx.strokeStyle = '#03364c'
  ctx.fillStyle = paper
  for (const path of [
    'M256 32L430 189H334V248L256 202L178 248V189H82Z',
    'M118 310L256 237L394 310V391L256 318L118 391Z'
  ]) {
    const arrow = new Path2D(path)
    ctx.stroke(arrow)
    ctx.fill(arrow)
  }
  ctx.fillStyle = '#f5c484'
  ctx.fillRect(0,448,512,64)
  ctx.fillStyle = '#935533'
  ctx.fillRect(0,453,512,4)
  ctx.fillRect(0,497,512,15)
  for (let x=0;x<512;x+=23) ctx.fillRect(x,475,13,3)
  return texture(ctx)
}

function paperRamp(map) {
  const box = new T.BoxGeometry(1,1,1,1,1,16)
  const {position,uv,normal} = box.attributes
  const local = position.clone()
  for (let i=0;i<uv.count;i++) {
    if (normal.getY(i)>0) uv.setY(i,.125+.875*uv.getY(i))
    else uv.setY(i,.125*uv.getY(i))
  }
  const group = new T.Mesh(box,new T.MeshStandardMaterial({
    map,roughness:.78,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.32
  }))
  group.receiveShadow = true
  function place({s,side,width,length}) {
    // 曲線でも乗り口と踏み切りを車の判定に合わせる。底面は路面の下に隠す。
    for (let i=0;i<local.count;i++) {
      const z = local.getZ(i)
      const p = pose(s-length*z,side+width*local.getX(i))
      const y = local.getY(i)>0 ? RAMP_HEIGHT*(.5-z) : -.01
      position.setXYZ(i,p.x,y,p.z)
    }
    position.needsUpdate = true
    box.computeVertexNormals()
    box.computeBoundingSphere()
  }
  return {group,place}
}

// 一つの積み木の側面に四色の文字を刷り、向きを変えて並べる。
function toyBlock() {
  const ctx = canvas(512,128)
  for (const [i,color] of ['#ed2550','#1573ef','#ff9800','#15b46e'].entries()) {
    ctx.fillStyle = color
    ctx.fillRect(0,0,128,128)
    ctx.fillStyle = '#ffdfa0'
    ctx.beginPath()
    ctx.roundRect(16,16,96,96,9)
    ctx.fill()
    ctx.fillStyle = '#fff5d6'
    ctx.fillRect(21,21,86,86)
    ctx.fillStyle = color
    ctx.font = '900 90px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('ABCD'[i],64,96,80)
    ctx.translate(128,0)
  }
  const box = new RoundedBoxGeometry(.99,.99,.99,1,.065)
  const {uv} = box.attributes
  // 箱の面の順は +X, -X, +Y, -Y, +Z, -Z。印刷の端に余白を取る。
  const prints = [1,3,2,0,0,2]
  for (let i=0;i<uv.count;i++) {
    const face = Math.floor(i/(uv.count/6))
    uv.setX(i,(prints[face]+.04+.92*uv.getX(i))/4)
  }
  const map = texture(ctx)
  return new T.Mesh(box,new T.MeshStandardMaterial({
    map,roughness:.42,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.32
  }))
}

function spark() {
  const points = Array.from({length:10},(_,i)=>{
    const a = i*Math.PI/5, radius = i%2 ? .45 : 1
    return new T.Vector2(Math.sin(a)*radius,Math.cos(a)*radius)
  })
  return new T.Mesh(new T.ShapeGeometry(new T.Shape(points)),
    new T.MeshBasicMaterial({side:T.DoubleSide}))
}

function blockPile(index,block,star,shadow) {
  const group = new T.Group()
  const cubes = new T.InstancedMesh(block.geometry,block.material,14)
  const sparks = new T.InstancedMesh(star.geometry,star.material,12)
  const shadows = new T.InstancedMesh(shadow.geometry,shadow.material,cubes.count)
  // 衝突後だけ積み木ごとの影を一括描画する。
  cubes.frustumCulled = sparks.frustumCulled = shadows.frustumCulled = false
  cubes.receiveShadow = true
  group.add(cubes,sparks,shadow,shadows)
  const piece = new T.Object3D()
  for (let i=0;i<sparks.count;i++) {
    sparks.setColorAt(i,new T.Color([0xffe02d,0xffffcc,0xff9b28][i%3]).multiplyScalar(2))
  }
  function place({s,side,width,length}) {
    const p = pose(s,side)
    group.position.set(p.x,0,p.z)
    group.rotation.y = p.yaw
    group.scale.set(width/4,1,length/2)
    shadow.scale.set(9.6,1,3.2)
  }
  let stacked = false
  function update(gap,{items}) {
    const age = items.broken[index]
    if (age===null && stacked) return
    stacked = age===null
    shadow.visible = stacked
    const t = age ?? 0
    sparks.visible = !stacked && t<.24
    shadows.visible = !stacked
    for (let i=0;i<cubes.count;i++) {
      const p = blockMotion(items.impacts[index],t,i)
      piece.position.set(p.x,p.y,p.z)
      piece.rotation.set(0,p.yaw,-p.tilt,'YXZ')
      piece.scale.setScalar(1)
      piece.updateMatrix()
      cubes.setMatrixAt(i,piece.matrix)
      if (!stacked) {
        piece.position.y = .012
        piece.rotation.z = 0
        const size = 1/(1+.33*(p.y-.5))
        piece.scale.set(2.4*size,1,1.55*size)
        piece.updateMatrix()
        shadows.setMatrixAt(i,piece.matrix)
      }
    }
    cubes.instanceMatrix.needsUpdate = true
    if (shadows.visible) shadows.instanceMatrix.needsUpdate = true
    if (!sparks.visible) return
    for (let i=0;i<sparks.count;i++) {
      const angle = i*Math.PI*2/sparks.count
      const r = .5+8*t
      piece.position.set(r*Math.cos(angle),1+t*(5-10*t)+.38*r*Math.sin(angle),1-11*t)
      piece.rotation.set(0,0,angle+8*t)
      piece.scale.setScalar((.12+.03*(i%3))*(1-T.MathUtils.smoothstep(t,.06,.24)))
      piece.updateMatrix()
      sparks.setMatrixAt(i,piece.matrix)
    }
    sparks.instanceMatrix.needsUpdate = true
  }
  return {group,place,update}
}

function contactShadow() {
  const ctx = canvas(128,256)
  ctx.shadowColor = '#130e1c'
  ctx.shadowBlur = 16
  ctx.fillStyle = '#130e1c'
  ctx.fillRect(38,57,52,166)
  const shadow = new T.Mesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map:texture(ctx),transparent:true,depthWrite:false,opacity:.62}))
  shadow.position.y = .01
  return shadow
}

function pencilBody() {
  // 単位半径、単位長さ。先端が手前（+Z）。軸・芯・金具などはまとめて描く。
  const parts = []
  function band(from,to,r1,r2,color,segments=24) {
    const g = new T.CylinderGeometry(r2,r1,to-from,segments)
      .rotateX(Math.PI/2).translate(0,0,(from+to)/2).toNonIndexed()
    if (segments===6) g.computeVertexNormals()
    const rgb = new T.Color(color)
    const data = new Float32Array(g.attributes.position.count*3)
    for (let i=0;i<data.length;i+=3) rgb.toArray(data,i)
    g.setAttribute('color',new T.BufferAttribute(data,3))
    parts.push(g)
  }
  band(-.5,-.485,.68,.81,0xff7899)
  band(-.485,-.4,.81,.81,0xff577e)
  band(-.4,-.29,.855,.855,0xa5b7ce)
  for (const z of [-.395,-.376,-.323,-.304]) band(z,z+.009,.866,.866,0xf9faff)
  band(-.29,-.264,1,1,0x23283a,6)
  band(-.264,.29,1,1,0xffc107,6)
  band(.29,.445,1,.27,0xffd49b,6)
  band(.445,.5,.27,.035,0x202535,6)
  const body = new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({
    vertexColors:true, roughness:.36, metalness:.16
  }))
  body.receiveShadow = true
  return body
}

function pencilModel(body,shadow,index) {
  const group = new T.Group()
  group.add(body,shadow)
  let radius,length,s
  function place(site) {
    s=site.s
    radius=site.radius
    length=site.length
    body.scale.set(radius,radius,length)
  }
  function update(gap,{items}) {
    const {x,z,yaw,lift}=items.positions[index]
    const p=pose(s-z)
    group.position.set(p.x,0,p.z)
    group.rotation.y=p.yaw
    // 接地中は六角形の一辺ごとに60度回転。衝突後は進行方向の慣性と横転を分ける。
    const steps = -x/radius
    const height = radius*Math.cos((steps-Math.round(steps))*Math.PI/3)
    body.position.set(x,height+lift,0)
    body.rotation.set(0,yaw,steps*Math.PI/3,'YXZ')
    shadow.rotation.y = yaw
    shadow.position.set(x,.01,0)
    shadow.scale.set(4.4*radius/(1+lift),1,1.25*length)
  }
  return {group,place,update}
}

// 薄い水の膜と、風で伸びた白い波紋。輪郭が判定用の楕円に沿う。
function waterMap(){
  const c=canvas(256,256)
  c.translate(128,128)
  const g=c.createLinearGradient(0,-125,0,125)
  g.addColorStop(0,'#cbf6ff')
  g.addColorStop(.3,'#4298bd')
  g.addColorStop(.72,'#245789')
  g.addColorStop(1,'#6de4dd')
  c.fillStyle=g
  c.beginPath()
  for(let i=0;i<=120;i++){
    const a=i*Math.PI/60,r=121+3*Math.sin(7*a)+2*Math.cos(11*a)
    c.lineTo(r*Math.cos(a),r*Math.sin(a))
  }
  c.closePath()
  c.fill()
  c.lineWidth=4
  c.strokeStyle='#b5eeffac'
  c.stroke()
  c.clip()
  for(let i=0;i<50;i++){
    c.fillStyle=i%3?'#a1f4ff88':'#ffffffbb'
    c.fillRect(Math.sin(i*3.5)*116-12,i*47%240-120,9+i*13%40,1+i%3)
  }
  for(const [x,y,r] of [[-30,49,46],[52,-40,28],[-63,-58,16]]){
    c.strokeStyle='#d3ffff98'
    for(const size of [r,r*.6]){
      c.beginPath()
      c.ellipse(x,y,size,size*.44,0,.1,5.4)
      c.stroke()
    }
  }
  return texture(c)
}

function pool(map){
  const group=new T.Mesh(new T.PlaneGeometry(1,1,1,16),new T.MeshBasicMaterial({map,transparent:true,opacity:.79,depthWrite:false}))
  return {group,place({s,side,width,length}){
    const {uv,position}=group.geometry.attributes
    for(let i=0;i<uv.count;i++){
      const p=pose(s+(uv.getY(i)-.5)*length,side+(uv.getX(i)-.5)*width)
      position.setXYZ(i,p.x,.035,p.z)
    }
    position.needsUpdate=true
    group.geometry.computeBoundingSphere()
  }}
}

// 車庫の電光掲示板。矢印と×を切り替え、交代が近い時は下の残り時間を短くする。
function signMap(pass){
  const c=canvas(384,128)
  c.fillStyle=pass?'#06433e':'#591532'
  c.fillRect(0,0,384,128)
  c.strokeStyle=pass?'#54ffe2':'#ff636c'
  c.lineWidth=10
  c.strokeRect(6,6,372,116)
  c.strokeStyle=pass?'#b8fff2':'#ffd2c7'
  c.lineWidth=16
  for(const x of [84,192,300]){
    c.beginPath()
    if(pass){
      for(const y of [35,68]){
        c.moveTo(x-40,y+28);c.lineTo(x,y);c.lineTo(x+40,y+28)
      }
    }else{
      c.moveTo(x-32,32);c.lineTo(x+32,96);c.moveTo(x+32,32);c.lineTo(x-32,96)
    }
    c.stroke()
  }
  return texture(c)
}
function signalGate(mats){
  const group=new T.Group(),dark=new T.MeshStandardMaterial({color:0x393252,metalness:.4})
  const box=(x,y,w,h,d,mat)=>{
    const part=new T.Mesh(new T.BoxGeometry(w,h,d),mat)
    part.position.set(x,y,0)
    group.add(part)
    return part
  }
  box(0,7.2,23,3,.9,dark)
  const lanes=[-1,1].map(side=>{
    box(11*side,3,.58,6,.82,dark)
    const sign=box(side*5.35,7.2,10.3,2.65,.98,mats[0])
    const bar=box(side*5.35,5.53,10.3,.22,.92,mats[2])
    const floor=box(side*5.28,.035,10.35,.045,3.6,mats[0])
    floor.position.z=1.3
    const strip=box(side*10.95,2.7,.75,5.4,.86,mats[2])
    return {sign,bar,floor,strip,side}
  })
  let mark
  return {group,place(site){
    mark=site
    const p=pose(mark.s)
    group.position.set(p.x,0,p.z)
    group.rotation.y=p.yaw
  },update(gap,{time=0}){
    const green=greenSide(mark,time)
    for(const {sign,bar,floor,strip,side} of lanes){
      const index=side===green?0:1
      sign.material=floor.material=mats[index]
      bar.material=strip.material=mats[2+index]
      bar.scale.x=1-((time+mark.phase)/GATE_PERIOD)%1
    }
  }}
}

export function createProps() {
  let water,lights
  const group = new T.Group()
  const disc = new T.CylinderGeometry(1,1,.17,32).rotateX(Math.PI/2)
  const {position,uv} = disc.attributes
  for (let i=0;i<uv.count;i++) {
    uv.setXY(i,.5+.5*position.getX(i),.5+.5*position.getY(i))
  }
  const face = badge()
  const icon = new T.Mesh(disc,new T.MeshBasicMaterial({map:texture(face)}))
  const surface = new T.MeshBasicMaterial({map:label(face),alphaTest:.5})
  const print = rampPrint(), block = toyBlock(), star = spark()
  const shadow = contactShadow(), pencil = pencilBody()
  // 同じ仕掛けの形と印刷を共有し、方向・モードが変わるときだけ置き直す。
  const models = {tapes:[],ramps:[],blocks:[],pencils:[],pools:[],signals:[]}
  const create = {
    pools:()=>pool(water??=waterMap()),
    signals:()=>signalGate(lights??=[true,false].map(pass=>new T.MeshBasicMaterial({map:signMap(pass)}))
      .concat([0x40ffe0,0xff3655].map(color=>new T.MeshBasicMaterial({color})))),
    tapes:()=>tape(surface,icon.clone()),
    ramps:()=>paperRamp(print),
    blocks:i=>blockPile(i,block,star,shadow.clone()),
    pencils:i=>pencilModel(pencil.clone(),shadow.clone(),i)
  }
  group.visible = false
  let activeRoute,wide
  const active = []
  group.userData.update = position => {
    group.visible = !position.home && !!position.items
    if (!group.visible) return
    if (activeRoute!==route || wide!==!!position.total) {
      activeRoute = route
      wide = !!position.total
      for (const model of active) model.group.visible = false
      active.length = 0
      const sites = layout(route.reverse,wide,route.stage,LENGTH)
      for (const kind of Object.keys(models)) {
        sites[kind]?.forEach((site,i)=>{
          const model = models[kind][i] ??= create[kind](i)
          if (!model.group.parent) group.add(model.group)
          model.place(site)
          model.s = site.s
          active.push(model)
        })
      }
    }
    const yaw = pose(position.s).yaw-(position.cameraHeading ?? position.heading ?? 0)
    for (const model of active) {
      const delta = model.s-position.s
      const gap = delta-Math.round(delta/LENGTH)*LENGTH
      model.group.visible = gap>-16 && gap<120
      if (model.group.visible) model.update?.(gap,position,yaw)
    }
  }
  return group
}
