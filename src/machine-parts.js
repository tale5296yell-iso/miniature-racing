import {tyreFinish} from './tyres.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// ゼッケンやグリルは生成時だけ描く。描画環境がない単体検査では形状だけを作る。
export function label(width, height, draw) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  draw(ctx)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

// 同じ動きをするパーツを材質ごとにまとめる。車輪はゴムと金属の2回で描く。
export function parts(alloy) {
  const batches = new Map()
  function add(material, g, x=0, y=0, z=0, rx=0, ry=0, rz=0) {
    if (rx) g.rotateX(rx)
    if (ry) g.rotateY(ry)
    if (rz) g.rotateZ(rz)
    if (x || y || z) g.translate(x,y,z)
    if (!material.map) g.deleteAttribute('uv')
    if (alloy && material.metalness > 0) {
      const colors = new Float32Array(g.attributes.position.count * 3)
      for (let i=0; i<colors.length; i+=3) material.color.toArray(colors,i)
      g.setAttribute('color', new T.BufferAttribute(colors,3))
      material = alloy
    }
    if (!batches.has(material)) batches.set(material, [])
    batches.get(material).push(g)
  }
  function attach(parent) {
    for (const [material,list] of batches) {
      const indexed = list.every(g => g.index)
      const geometry = mergeGeometries(indexed ? list : list.map(g => g.index ? g.toNonIndexed() : g))
      const mesh = new T.Mesh(geometry,material)
      mesh.receiveShadow = true
      parent.add(mesh)
    }
    batches.clear()
  }
  return {add, attach}
}

export function clearcoats(car, materials) {
  const coats = materials.map(m => [m, m.clearcoat])
  const quality = car.userData.quality
  car.userData.quality = film => {
    quality?.(film)
    for (const [material, thickness] of coats) {
      const value = film ? thickness : 0
      if (material.clearcoat === value) continue
      material.clearcoat = value
      material.needsUpdate = true
    }
  }
}

// PIPとVANTAは同じタイヤ半径。右輪1個分の形状と材質を4輪で共有する。
export function assemble(car, bodyParts, wheelParts, axles, lamp, accent) {
  const radius = .39
  const body = new T.Group()
  body.pivot = new T.Vector3(0,radius,0)
  bodyParts.attach(body)
  car.add(body)
  const wheel = new T.Group()
  wheelParts.attach(wheel)
  const rubber = wheel.children.find(m => m.material.metalness === 0)
  const roll = tyreFinish(rubber.material,radius,accent)
  const wheels = []
  for (const side of [-1,1]) {
    for (const [z,offset] of axles) {
      const part = wheel.clone()
      part.position.set(side*offset,radius,z)
      part.scale.x = side
      car.add(part)
      wheels.push(part)
    }
  }
  const idle = lamp.emissiveIntensity
  clearcoats(car, body.children.map(m => m.material).filter(m => m.clearcoat))
  car.userData.update = (distance, steer, braking, lean=0, speed=0) => {
    roll(speed)
    lamp.emissiveIntensity = braking ? idle * 4 : idle
    body.rotation.z = T.MathUtils.clamp(lean * .1, -.02, .02)
    for (const part of wheels) {
      part.rotation.set(-distance / radius, part.position.z < 0 ? -.28 * steer : 0, 0, 'YXZ')
    }
  }
  return car
}
