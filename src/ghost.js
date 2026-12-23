import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { pose } from './drive.js'

// 自車の輪郭を少ない断面でなぞる。窓の下には天板を張らず、透けたときに色が重なるのを防ぐ。
function silhouette() {
  const gold = [1.45,.56,.055,.55], ivory = [2,1.68,.97,.86]
  const amber = [.58,.18,.028,.56], rubber = [.064,.041,.033,.62]
  const positions = [], colors = [], indices = []
  function ring(y,w,back,front,r) {
    const points = []
    for (const sign of [1,-1]) {
      const z = sign > 0 ? back : front
      const end = sign > 0 ? front : back
      for (const x of [-.18,.18]) points.push([sign*x,y,z])
      for (let i=0;i<=4;i++) {
        const a = i*Math.PI/8
        points.push([sign*(w-r+r*Math.sin(a)),y,z-sign*r*(1-Math.cos(a))])
      }
      for (let i=0;i<=4;i++) {
        const a = i*Math.PI/8
        points.push([sign*(w-r+r*Math.cos(a)),y,end+sign*r*(1-Math.sin(a))])
      }
    }
    return points
  }
  let lower = ring(.25,.7,1.68,-1.72,.19)
  function band(upper,base,top,glass=false) {
    for (let i=0;i<lower.length;i++) {
      const j = (i+1)%lower.length
      const n = positions.length/3
      const edge = i%(lower.length/2)
      const stripe = !glass && edge===0
      const pillar = glass && edge!==6 && edge>1 && edge<11
      const a = stripe ? ivory : pillar ? gold : base
      const b = stripe ? ivory : pillar ? ivory : top
      positions.push(...lower[i],...lower[j],...upper[i],...upper[j])
      colors.push(...a,...a,...b,...b)
      indices.push(n,n+1,n+2,n+2,n+1,n+3)
    }
    lower = upper
  }
  band(ring(.42,.81,1.8,-1.84,.16),amber,amber)
  band(ring(.46,.81,1.81,-1.85,.16),ivory,gold)
  band(ring(.73,.835,1.79,-1.87,.16),amber,gold)
  band(ring(.84,.77,1.72,-1.76,.17),gold,ivory)
  band(ring(.89,.74,1.15,-1.19,.15),gold,gold)
  band(ring(.95,.73,1.08,-1.09,.15),gold,ivory)
  band(ring(1.26,.65,.72,-.61,.16),[.035,.064,.11,.68],[.26,.48,.56,.59],true)
  band(ring(1.34,.62,.65,-.49,.15),gold,ivory)
  band(ring(1.43,.49,.46,-.3,.14),ivory,gold)
  band(lower.map(([x,y])=>[x,y,0]),gold,gold)
  const body = new T.BufferGeometry()
  body.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  body.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  body.setIndex(indices)

  // タイヤ・ホイール・ウイング・四灯も同じ頂点色のメッシュにまとめる。
  const parts = []
  function add(geometry,tint) {
    const count = geometry.getAttribute('position').count
    geometry.deleteAttribute('normal')
    geometry.deleteAttribute('uv')
    const color = new Float32Array(count*4)
    for (let i=0;i<count;i++) color.set(tint,i*4)
    geometry.setAttribute('color',new T.BufferAttribute(color,4))
    parts.push(geometry)
  }
  // 前輪は車体下から見える下半分だけを描き、後ろ窓への映り込みを防ぐ。
  for (const side of [-1,1]) {
    for (const z of [-1.14,1.24]) {
      const x = side*(z<0 ? .786 : .855)
      const arc = z<0 ? Math.PI : 2*Math.PI
      const tire = new T.CylinderGeometry(.4,.4,.32,20,1,false,Math.PI,arc)
      add(tire.rotateZ(Math.PI/2).translate(x,.4,z),rubber)
      const rim = new T.RingGeometry(.17,.245,20,1,Math.PI,arc)
      add(rim.rotateY(side*Math.PI/2).translate(x+side*.165,.4,z),ivory)
    }
  }
  parts.push(body)
  for (const side of [-1,1]) {
    const arch = new T.CylinderGeometry(.485,.485,.19,16,1,true,0,Math.PI)
    add(arch.rotateZ(Math.PI/2).translate(side*.889,.4,1.24),gold)
    add(new T.BoxGeometry(.08,.12,.13).translate(side*.49,.93,1.56),amber)
    for (const x of [.48,.668]) {
      add(new T.CircleGeometry(.093,16).translate(side*x,.65,1.81),[2.9,.34,.025,.94])
      add(new T.CircleGeometry(.062,16).translate(side*x,.65,1.82),[4,2.8,1.28,.98])
    }
  }
  add(new T.BoxGeometry(1.22,.085,.245).translate(0,.99,1.59),ivory)
  return mergeGeometries(parts)
}

export function createGhost(scene) {
  const material = new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false})
  const mesh = new T.Mesh(silhouette(),material)
  mesh.visible = false
  scene.add(mesh)
  return function update(player,ghost) {
    mesh.visible = false
    if (!ghost) return
    const p = pose(player.s,player.side)
    const g = pose(ghost.s,ghost.side)
    const yaw = p.yaw - (player.cameraHeading ?? player.heading)
    const dx = g.x-p.x, dz = g.z-p.z
    const across = dx*Math.cos(yaw)-dz*Math.sin(yaw)
    const ahead = -dx*Math.sin(yaw)-dz*Math.cos(yaw)
    // 自車と重なるほど薄くする。追い越した後はカメラの手前で切れる前に消す。
    const gap = Math.hypot(across/2,Math.max(0,ahead)/3.7)
    material.opacity = T.MathUtils.smoothstep(gap,.12,1) * T.MathUtils.smoothstep(ahead,-1.4,0)
    mesh.visible = material.opacity > 0
    mesh.position.set(g.x,0,g.z)
    mesh.rotation.y = g.yaw - ghost.heading - ghost.slip
  }
}
