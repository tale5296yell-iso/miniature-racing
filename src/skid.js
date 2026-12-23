import * as T from 'three'
import { pose, TRACK_SAMPLES } from './drive.js'

// 後輪2本分を一つのメッシュにまとめて再利用。路面の上で距離に応じて消す。
export function createSkids() {
  const geo = new T.BufferGeometry()
  const xyz = new T.BufferAttribute(new Float32Array(TRACK_SAMPLES*4*3),3)
  const rgba = new T.BufferAttribute(new Float32Array(TRACK_SAMPLES*4*4),4)
  geo.setAttribute('position',xyz.setUsage(T.DynamicDrawUsage))
  geo.setAttribute('color',rgba.setUsage(T.DynamicDrawUsage))
  const indices = []
  for (let i=0;i<TRACK_SAMPLES-1;i++) {
    for (const j of [4*i,4*i+2]) indices.push(j,j+4,j+1,j+1,j+4,j+5)
  }
  geo.setIndex(indices)
  const mesh = new T.Mesh(geo,new T.MeshBasicMaterial({
    color:0x1e1721, transparent:true, vertexColors:true, depthWrite:false, side:T.DoubleSide
  }))
  mesh.frustumCulled = false
  mesh.material.forceSinglePass = true
  function update(tracks,distance) {
    mesh.visible = tracks.length>1
    if (!mesh.visible) return
    let j=0
    for (const p of tracks) {
      const center = pose(p.s,p.side)
      const yaw = center.yaw-p.heading-p.slip
      const sin = Math.sin(yaw), cos = Math.cos(yaw)
      const age = distance-p.distance
      const alpha = .63*T.MathUtils.smoothstep(Math.abs(p.slip),.02,.19)
        *(1-T.MathUtils.smoothstep(age,.35,2.9))
      for (const x of [-.97,-.74,.74,.97]) {
        xyz.setXYZ(j,center.x+cos*x+sin*1.24,.012,center.z-sin*x+cos*1.24)
        rgba.setXYZW(j++,1,1,1,alpha)
      }
    }
    xyz.needsUpdate = rgba.needsUpdate = true
    geo.setDrawRange(0,(tracks.length-1)*12)
  }
  return {mesh,update}
}
