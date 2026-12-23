import {tyreFinish} from './tyres.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { route, LENGTH, pose } from './drive.js'
import { createCarShadow } from './car-shadow.js'

// 車体色、帯、屋根の高さ、後ろ窓の上端、二本帯、ウイングの高さ。
const liveries = [
  [0x326cff,0xfff5cb,1.28,.58,true,1.12],
  [0xff6330,0x231c33,1.46,.89,false,.94],
  [0x97dd28,0x173a39,1.34,.68,true,1.06],
  [0xd93389,0xffead8,1.47,.87,true,.95],
  [0x8147dc,0xffc341,1.24,.54,false,1.14],
  [0x40d5b0,0x19253a,1.43,.84,true,.95],
  [0xffedcd,0xe02b35,1.3,.63,false,1.08],
]
export const paints = liveries.map(([paint])=>"#"+paint.toString(16).padStart(6,"0"))
const dark = 0x192130, alloy = 0xdce0e0
const { smoothstep } = T.MathUtils

// 角を丸めた水平の輪郭をつなぐ。帯と窓の境界も法線だけは隣の面と共有する。
function shell([paint,stripe,height,back,twin],detail) {
  const steps = detail ? 5 : 1
  const points = [], indices = [], colors = []
  const tint = new T.Color()
  let previous
  function ring(y,width,rear,front,radius,glass=false) {
    const row = []
    for (const sign of [1,-1]) {
      const z = sign > 0 ? rear : front
      const end = sign > 0 ? front : rear
      for (const x of [-.22,-.05,.05,.22]) row.push([sign*x,y,z])
      for (let i=0;i<=steps;i++) {
        const a = i*Math.PI/(2*steps)
        row.push([sign*(width-radius+radius*Math.sin(a)),y,z-sign*radius*(1-Math.cos(a))])
      }
      for (let i=0;i<=steps;i++) {
        const a = i*Math.PI/(2*steps)
        row.push([sign*(width-radius+radius*Math.cos(a)),y,end+sign*radius*(1-Math.sin(a))])
      }
    }
    join(row,glass)
  }
  function join(row,glass) {
    const base = points.length/3, n = row.length
    for (let i=0;i<n;i++) {
      points.push(...row[i])
      if (!previous) continue
      const a = base-n+i, b = base-n+(i+1)%n
      indices.push(a,b,a+n,a+n,b,b+n)
      const edge = i%(n/2)
      const window = glass && (edge<=3 || edge===4+steps || edge===n/2-1)
      const band = !glass && edge<3 && (!twin || edge!==1)
      for (const top of [false,false,true,true,false,true]) {
        tint.set(window ? (top ? 0x405e79 : 0x0b172a) : band ? stripe : paint)
        colors.push(tint.r,tint.g,tint.b)
      }
    }
    previous = row
  }
  ring(.22,.78,1.71,-1.7,.19)
  ring(.39,.87,1.8,-1.8,.19)
  ring(.71,.89,1.8,-1.8,.18)
  if (detail) ring(.81,.85,1.75,-1.73,.19)
  ring(.865,.79,1.58,-1.51,.2)
  ring(.89,.76,1.21,-1.08,.17)
  ring(height-.1,.64,back,-.53,.18,true)
  if (detail) ring(height-.033,.6,back-.064,-.45,.17)
  ring(height,.51,back-.16,-.35,.15)
  join(previous.map(([x,y])=>[x,y,.1]))
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const result = g.toNonIndexed()
  result.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return result
}

function model(livery,detail) {
  const [paint,stripe,,,,wing] = livery
  const parts = [shell(livery,detail)]
  function add(color,g,x,y,z,axle=0) {
    g.translate(x,y,z)
    const part = g.index ? g.toNonIndexed() : g
    part.deleteAttribute('uv')
    const tint = new T.Color(color)
    const rgb = new Float32Array(part.attributes.position.count*3)
    for (let i=0;i<rgb.length;i+=3) tint.toArray(rgb,i)
    part.setAttribute('color',new T.BufferAttribute(rgb,3))
    part.setAttribute('wheelAxle',new T.BufferAttribute(new Float32Array(part.attributes.position.count).fill(axle),1))
    parts.push(part)
  }
  parts[0].setAttribute('wheelAxle',new T.BufferAttribute(new Float32Array(parts[0].attributes.position.count),1))
  const box = (color,w,h,d,x,y,z) => add(color,new T.BoxGeometry(w,h,d),x,y,z)
  box(dark,1.55,.245,.12,0,.59,1.756)
  box(dark,1.56,.13,.19,0,.295,1.706)
  box(wing>1 ? dark : paint,1.65,.072,.24,0,wing,1.54)
  if (detail) {
    box(alloy,.34,.135,.02,0,.565,1.82)
    box(dark,.215,.045,.012,0,.57,1.834)
    box(dark,1.19,.19,.11,0,.488,-1.76)
    box(stripe,1.55,.034,.05,0,wing+.025,1.65)
  }
  for (const side of [-1,1]) {
    for (const z of [-1.14,1.2]) {
      const tire = new T.CylinderGeometry(.393,.393,.34,detail ? 24 : 8)
      add(0x282932,tire.rotateZ(Math.PI/2),.847*side,.393,z,detail ? z : 0)
      if (!detail) continue
      const disc = (r,color,x) => add(color,new T.CircleGeometry(r,24).rotateY(side*Math.PI/2),x*side,.393,z,z)
      disc(.257,alloy,1.019)
      disc(.207,dark,1.021)
      disc(.083,stripe,1.025)
      for (let i=0;i<3;i++) {
        add(alloy,new T.BoxGeometry(.004,.43,.042).rotateX(i*Math.PI/3),side*1.023,.393,z,z)
      }
      const arch = new T.CylinderGeometry(.465,.465,.17,detail ? 16 : 6,1,true,0,Math.PI)
      add(paint,arch.rotateZ(Math.PI/2),side*.934,.393,z)
    }
    if (!detail) continue
    box(stripe,.034,.08,1.5,side*.875,.413,.025)
    box(paint,.19,.105,.143,side*.818,.956,-.72)
    box(alloy,.12,.065,.01,side*.841,.958,-.644)
    box(0xfff3c7,.34,.128,.06,side*.572,.636,-1.784)
    box(dark,.08,wing-.8,.104,side*.48,(wing+.8)/2,1.54)
    if (wing>1) box(paint,.036,.16,.29,side*.82,wing,1.54)
    add(alloy,new T.CylinderGeometry(.081,.081,.21,16).rotateX(Math.PI/2),side*.53,.289,1.77)
    add(0x0b0d17,new T.CircleGeometry(.058,16),side*.53,.289,1.88)
  }
  return mergeGeometries(parts)
}

function build(scene,livery) {
  const root = new T.Group()
  const near = model(livery,true), far = model(livery,false)
  const body = new T.Mesh(near,new T.MeshStandardMaterial({
    vertexColors:true,roughness:.285,metalness:.32,transparent:true,
  }))
  body.receiveShadow = true
  const bulbs = []
  for (const side of [-1,1]) {
    if (livery[4]) {
      for (const x of [.455,.656]) bulbs.push(new T.CircleGeometry(.087,14).translate(side*x,.59,1.824))
    } else {
      bulbs.push(new T.BoxGeometry(.386,.127,.035).translate(side*.55,.59,1.824))
    }
  }
  const lights = new T.Mesh(mergeGeometries(bulbs),new T.MeshBasicMaterial({transparent:true}))
  // 背景の近クリップ(4.5)は保ち、車だけ奥行き1まで描く。画角・投影位置は不変。
  // 手前の深度を狭い範囲に圧縮し、ボンネットが画面下から抜ける前の断面を防ぐ。
  for (const mesh of [body,lights]) {
    mesh.frustumCulled = false
    mesh.material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        gl_Position.z = max(gl_Position.z, -.98 * gl_Position.w - .02);
      `)
    }
  }
  const roll = tyreFinish(body.material,.393,livery[0],true)
  const shadow = createCarShadow()
  root.add(body,lights,shadow)
  root.visible = false
  scene.add(root)
  return {root,body,near,far,lights,shadow,roll}
}

export function createRivals(scene) {
  const cars = []
  return function update(player,rivals) {
    for (const car of cars) if (car) car.root.visible = false
    if (!rivals?.length) return
    const p = pose(player.s,player.side)
    const yaw = p.yaw - (player.cameraHeading ?? player.heading ?? 0)
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    for (const rival of rivals) {
      const {id,s,side,heading=0,braking} = rival
      const g = pose(s,side)
      const dx = g.x-p.x, dz = g.z-p.z
      const distance = Math.hypot(dx,dz)
      const ahead = -dx*sin-dz*cos
      // 車の中心がカメラの後方まで抜けるのを待つ。遠景だけを徐々に省く。
      if (distance>=130 || ahead < -10) continue
      const opacity = 1-smoothstep(distance,100,130)
      const car = cars[id] ??= build(scene,liveries[id-1])
      const {root,body,near,far,lights,shadow} = car
      root.visible = true
      const lift=rival.items?.lift??0
      root.position.set(g.x,lift,g.z)
      shadow.position.y=.017-lift
      root.rotation.y = g.yaw-heading
      body.geometry = distance<32 ? near : far
      if (body.geometry===near) car.roll(rival.speed ?? 0,rival.distance ?? s)
      body.material.opacity = lights.material.opacity = opacity
      if (braking) lights.material.color.setRGB(4,.075,.012)
      else lights.material.color.setRGB(.6,.008,.005)
      shadow.visible = distance<55 && opacity>.3
      if (shadow.visible) {
        const shade = route.stage ? 0 : 1-smoothstep(Math.abs(s % LENGTH - route.bridge),1.4,3.5)
        shadow.userData.update(root.rotation.y,shade,braking,false)
        const scale = opacity*(1-smoothstep(distance,36,55))
        shadow.material.uniforms.sun.value *= scale
        shadow.material.uniforms.contact.value *= scale
      }
    }
  }
}
