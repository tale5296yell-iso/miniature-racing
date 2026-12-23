import {tyreFinish} from './tyres.js'
import { carFinish } from './finish.js'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const halfStripe = 0.18
const tireRadius = 0.4

// 下から上へ並べた輪郭を閉じた帯でつなぐ。隣り合う面は頂点と法線を共有する。
function loft(rings) {
  const n = rings[0].length
  const indices = []
  for (let row = 1; row < rings.length; row++) {
    for (let i = 0; i < n; i++) {
      const a = (row - 1) * n + i
      const b = (row - 1) * n + (i + 1) % n
      indices.push(a, b, a + n, a + n, b, b + n)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(rings.flat(2), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// 高さ、半幅、後端と前端、角丸半径。前後とも中央ほど少し張り出す。
// 最上段は角丸を小さくし、同じ高さで前後を合わせて天面を閉じる。
function shell(sections) {
  const rings = sections.map(([y, w, back, front, r]) => {
    const ring = []
    for (const sign of [1, -1]) {
      const z = sign === 1 ? back : front
      const face = x => z - sign * 0.09 * x * x
      const edge = w - r
      for (const x of [-halfStripe, halfStripe, (edge + halfStripe) / 2, edge]) {
        ring.push([sign * x, y, face(x)])
      }
      for (let i = 1; i <= 6; i++) {
        const t = Math.PI * i / 12
        ring.push([sign * (edge + r * Math.sin(t)), y, face(edge) - sign * r * (1 - Math.cos(t))])
      }
      const far = (sign === 1 ? front : back) + sign * (0.09 * edge ** 2 + r)
      for (let i = 0; i <= 6; i++) {
        const t = Math.PI * i / 12
        ring.push([sign * (edge + r * Math.cos(t)), y, far - sign * r * Math.sin(t)])
      }
      ring.push([sign * (edge + halfStripe) / 2, y, far - sign * r])
    }
    return ring
  })
  const top = rings.at(-1)
  rings.push(top.map(([x, y]) => [x, y, 0]))
  return loft(rings)
}

// 窓の各段は隅だけを丸め、黒いゴム枠とガラスの面を別々に張る。
function pane(point, inset) {
  const rings = []
  for (const v of [0, 0.055, 0.14, 0.86, 0.945, 1]) {
    const trim = Math.min(v, 1 - v)
    const width = 1 - inset - (trim === 0 ? 0.09 : trim < 0.1 ? 0.02 : 0)
    const row = []
    for (let i = -6; i <= 6; i++) {
      row.push(point(width * i / 6, inset + v * (1 - 2 * inset)))
    }
    rings.push(row)
  }
  // 窓は両端をつながない。
  const geometry = new THREE.PlaneGeometry(1, 1, 12, rings.length - 1)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(rings.reverse().flat(2), 3))
  geometry.computeVertexNormals()
  return geometry
}

function wheel(amber) {
  const rubber = new THREE.MeshStandardMaterial({ color: 0x41434a, roughness: 0.58 })
  const alloy = new THREE.MeshStandardMaterial({ color: amber ? 0xffbc70 : 0xafa99d, roughness: 0.29, metalness: 0.78 })
  const wheel = new THREE.Group()
  // 断面を回転して肩の丸み、トレッドの溝、ホイールのくぼみを付ける。
  const section = [
    [0.001, -0.16], [0.32, -0.16], [0.37, -0.15], [0.394, -0.125],
    [0.4, -0.08], [0.4, -0.073], [0.392, -0.071], [0.392, -0.063], [0.4, -0.061],
    [0.4, 0.061], [0.392, 0.063], [0.392, 0.071], [0.4, 0.073], [0.4, 0.08],
    [0.394, 0.125], [0.37, 0.155], [0.32, 0.17], [0.26, 0.166], [0.24, 0.148],
    [0.24, 0.115], [0.001, 0.115],
  ]
  const tire = new THREE.LatheGeometry(section.map(([r, x]) => new THREE.Vector2(r, x)), 40)
  wheel.add(new THREE.Mesh(tire.rotateZ(-Math.PI / 2), rubber))
  const rim = new THREE.TorusGeometry(0.237, 0.016, 8, 32).rotateY(Math.PI / 2).translate(0.151, 0, 0)
  const count = amber ? 12 : 5
  const spokes = Array.from({ length: count }, (_, i) =>
    new THREE.BoxGeometry(0.035, 0.232, amber ? .025 : .058).translate(0.14, 0.114, 0).rotateX(i * 2 * Math.PI / count))
  const hub = new THREE.CylinderGeometry(0.071, 0.071, 0.045, 16).rotateZ(Math.PI / 2).translate(0.145, 0, 0)
  wheel.add(new THREE.Mesh(mergeGeometries([rim, hub, ...spokes]), alloy))
  return wheel
}

export function createCar(amber = false) {
  const paint = amber ? 0xff7708 : 0x00b4c2
  const stripe = amber ? 0x291922 : 0xfff9ef
  const car = new THREE.Group()
  const enamel = new THREE.MeshPhysicalMaterial({
    vertexColors:true, metalness:.49, roughness:.29, clearcoat:1, clearcoatRoughness:.115,
  })
  const trim = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.33 })
  const glass = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.32, roughness: 0.125 })
  const lamp = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.125, emissive: 0xd90d01, emissiveIntensity: 0.61 })

  const metal = new THREE.MeshStandardMaterial({vertexColors:true,metalness:.78,roughness:.24})
  const coating = carFinish()
  coating.apply(enamel,'paint')
  coating.apply(glass,'glass')
  car.userData.quality = enabled => {
    coating.quality(enabled)
    enamel.clearcoat=enabled ? 1 : 0
    enamel.needsUpdate=true
  }

  // 静止パーツは材質ごとにまとめる。帯の境界でだけ塗り分けて法線を連続させる。
  const batches = new Map()
  function add(material, geometry, tint, striped = false) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.deleteAttribute('uv')
    const position = g.getAttribute('position')
    const colors = new Float32Array(3 * position.count)
    const color = new THREE.Color(tint)
    const ivory = new THREE.Color(stripe)
    for (let i = 0; i < position.count; i += 3) {
      const white = striped && [i, i + 1, i + 2].every(j => Math.abs(position.getX(j)) <= halfStripe + 0.0001)
      for (let j = i; j < i + 3; j++) (white ? ivory : color).toArray(colors, 3 * j)
    }
    // ウイング下に落ちる短い陰を塗装と帯の両方に加える。
    if (striped) {
      for (let i = 0; i < position.count; i++) {
        const y = position.getY(i), z = position.getZ(i)
        if (z < 1.3 || y < 0.7) continue
        const edge = THREE.MathUtils.smoothstep(Math.abs(position.getX(i)), 0.54, 0.72)
        const shade = 1 - 0.52 * (1 - edge) * Math.exp(-(((z - 1.67) / 0.15) ** 2 + ((y - 0.876) / 0.12) ** 2))
        for (let c = 0; c < 3; c++) colors[i * 3 + c] *= shade
      }
    }
    // レンズの奥から来る光は中央を明るく、縁では細い赤に抑える。
    if (material === lamp) {
      const normal = g.getAttribute('normal')
      for (let i = 0; i < position.count; i++) {
        const factor = Math.max(0, normal.getZ(i)) ** 9
        colors[i * 3] = factor * 2
        colors[i * 3 + 1] = factor ** 2 * 0.18
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (!batches.has(material)) batches.set(material, [])
    batches.get(material).push(g)
  }

  add(enamel, shell([
    [0.242, 0.65, 1.58, -1.65, 0.16],
    [0.326, 0.73, 1.72, -1.77, 0.14],
    [0.47, 0.802, 1.797, -1.838, 0.12],
    [0.65, 0.825, 1.80, -1.877916, 0.115],
    [0.734, 0.818, 1.786, -1.85, 0.13],
    [0.811, 0.79, 1.754, -1.799, 0.15],
    [0.859, 0.746, 1.691, -1.718, 0.174],
    [0.881, 0.67, 1.568, -1.56, 0.2],
    [0.886, 0.45, 1.3, -1.3, 0.15],
  ]), paint, true)
  add(enamel, shell([
    [0.828, 0.759, 1.184, -1.26, 0.12],
    [0.901, 0.74, 1.122, -1.15, 0.117],
    [1.264, 0.642, 0.717, -0.612, 0.117],
    [1.325, 0.621, 0.675, -0.527, 0.121],
    [1.373, 0.592, 0.592, -0.45, 0.13],
    [1.404, 0.546, 0.513, -0.374, 0.14],
    [1.428, 0.456, 0.44, -0.27, 0.141],
    [1.44, 0.32, 0.32, -0.16, 0.081],
  ]), paint, true)

  const black = 0x10141b
  for (const sign of [-1, 1]) {
    for (const frame of [true, false]) {
      const inset = frame ? 0 : 0.042
      const depth = frame ? 0.01 : 0.015
      const addPane = panel => add(frame ? trim : glass, pane(panel, inset), frame ? black : 0x141c29)
      addPane((u, v) => {
        const x = sign * u * (0.56 - 0.086 * v)
        const y = 0.966 + v * 0.28
        const z = sign > 0 ? 1.122 - 1.116 * (y - 0.901) : -1.15 + 1.482 * (y - 0.901)
        return [x, y, z + sign * (depth - 0.09 * x * x + (frame ? 0 : 0.016 * (1 - u ** 4) + 0.014 * (1 - u*u) + 0.014 * v*(1-v)))]
      })
      addPane((u, v) => {
        const y = 0.943 + v * 0.317
        const x = sign * (0.74 - (y - 0.901) * 0.27 + depth)
        return [x, y, -0.04 + v * 0.053 - sign * u * (0.9 - 0.41 * v)]
      })
    }
  }

  const wheels = []
  const prototype = wheel(amber)
  const roll = tyreFinish(prototype.children[0].material,tireRadius,amber ? 0xffbc70 : 0x64fff0)
  for (const side of [-1, 1]) {
    for (const z of [-1.14, 1.24]) {
      // フェンダーの断面を車軸の周りに掃引する。
      const section = [[0.714, 0.47], [0.74, 0.527], [0.795, 0.543], [0.87, 0.53],
        [0.93, 0.498], [0.971, 0.449], [0.986, 0.416], [0.965, 0.407], [0.71, 0.407]]
      const fender = loft(Array.from({ length: 33 }, (_, i) => {
        const angle = -side * (i / 32 - 0.5) * 3.24
        const bevel = Math.max(0, Math.abs(angle) - 0.64) ** 3
        return section.map(([x, r]) => [
          (x - 0.275 * bevel - (z < 0 ? 0.066 : 0)) * side,
          tireRadius + r * Math.cos(angle), z + r * Math.sin(angle),
        ])
      }))
      add(enamel, fender, paint)
      const part = prototype.clone()
      part.position.set(side * (z < 0 ? 0.786 : 0.855), tireRadius, z)
      part.scale.x = side
      car.add(part)
      wheels.push(part)
    }
    // 後部バンパー下の排気口。光の起点もこの中心に合わせる。
    add(metal, new THREE.TorusGeometry(.076,.015,8,32).translate(.46*side,.214,1.837), 0xd4d3d0)
    add(trim,new THREE.CylinderGeometry(.096,.096,.21,24).rotateX(Math.PI/2).translate(.46*side,.214,1.709),0x292932)
    add(trim, new THREE.CircleGeometry(.076,16).translate(.46*side,.214,1.82), black)
    for (const offset of [0.48, 0.668]) {
      const x = offset * side
      const z = 1.8 - 0.09 * x * x
      const ring = new THREE.TorusGeometry(0.083, 0.012, 8, 32)
      add(metal,new THREE.TorusGeometry(.073,.004,6,32).translate(x,.652,z+.024),0xc9a687)
      add(trim, ring.translate(x, 0.652, z + 0.008), black)
      const lens = new THREE.SphereGeometry(0.077, 24, 14).scale(1, 1, 0.55)
      add(lamp, lens.translate(x, 0.652, z + 0.006), 0xff1a0b)
      add(metal, new THREE.SphereGeometry(0.011, 8, 6).translate(x - 0.029, 0.694, z + 0.038), 0xfff7ee)
    }
    const support = new RoundedBoxGeometry(0.086, 0.154, 0.159, 2, 0.032)
    add(enamel, support.translate(0.49 * side, 0.925, 1.559), amber ? stripe : 0x005867)
  }
  // ウイングの帯をボディからつなぎ、後縁の細い反射を残す。
  const wing = new RoundedBoxGeometry(amber ? 1.64 : 1.25,.093,.26,3,.04)
  add(enamel, wing.rotateX(.08).translate(0,.971,1.589), paint)
  const wingStripe = new RoundedBoxGeometry(.36,.096,.263,3,.04)
  add(enamel,wingStripe.rotateX(.08).translate(0,.971,1.589),stripe)
  const bumper = new RoundedBoxGeometry(1.552, 0.222, 0.228, 2, 0.066)
  const p = bumper.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    p.setZ(i, p.getZ(i) - 0.58 * Math.max(0, Math.abs(x) - 0.71))
    p.setY(i,p.getY(i)+.026*x*x)
  }
  bumper.computeVertexNormals()
  add(trim,bumper.translate(0,.395,1.761),0x46434a)
  // 下端のディフューザーと排気口、中央の小さなエンブレム。
  add(trim,new RoundedBoxGeometry(.76,.112,.17,2,.035).translate(0,.239,1.762),0x191e24)
  for (const x of [-.31,-.145,.145,.31]) {
    add(metal,new RoundedBoxGeometry(.022,.09,.13,1,.009).translate(x,.212,1.806),0x666973)
  }
  for (const side of [-1,1]) {
    add(metal,new RoundedBoxGeometry(.25,.018,.018,1,.007).translate(side*.554,.46,1.872),0xababac)
    add(metal,new RoundedBoxGeometry(.104,.031,.026,1,.009).rotateZ(side*.42).translate(.045*side,.63,1.803),0xe2d2b7)
  }
  add(trim, new RoundedBoxGeometry(1.39, 0.12, 3.38, 1, 0.052).translate(0, 0.25, 0), black)
  // 車軸の高さを中心に車体だけを傾け、タイヤと接地影は路面に残す。
  const body = new THREE.Group()
  body.pivot = new THREE.Vector3(0, tireRadius, 0)
  car.add(body)
  for (const [material, parts] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material)
    mesh.receiveShadow = true
    body.add(mesh)
  }

  car.userData.update = (distance, steer, braking, lean = 0, speed = 0) => {
    roll(speed)
    lamp.emissiveIntensity = braking ? 2.6 : .61
    // 物理計算で得た実舵角を使う。滑りを抑える逆舵も操作に従う。
    body.rotation.z = THREE.MathUtils.clamp(lean * 0.1, -0.02, 0.02)
    const frontYaw = -0.28 * steer
    for (const part of wheels) {
      part.rotation.set(-distance / tireRadius, part.position.z < 0 ? frontYaw : 0, 0, 'YXZ')
    }
  }
  return car
}
