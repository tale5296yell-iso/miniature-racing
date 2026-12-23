import {districts} from './scenery.js'
import { deciduous } from './den-foliage.js'
import { eveningWindow } from './den-window.js'
import * as THREE from 'three'
import { LENGTH, RACE_EXTRA, HAIRPIN, U_TURN, LAST_HAIRPIN } from './drive.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { hangGallery } from './gallery.js'
import { decorate } from './decor.js'

const { sin, cos, exp, PI } = Math
const { smoothstep, lerp } = THREE.MathUtils
const deskY = -0.45
// 地表の波の最長周期20πで、端点の位相を合わせる。
const terrainRate = Math.round(LENGTH / (20 * PI)) * (20 * PI) / LENGTH

// 木目や芝の細かな濃淡は小さい繰り返し模様で描く。
function pattern(width, height, sample) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const [r, g, b] = sample(i / width, j / height)
      pixels.set([r, g, b, 255], 4 * (j * width + i))
    }
  }
  const texture = new THREE.DataTexture(new Uint8Array(pixels.buffer), width, height)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

function meshData(position, colors, indices, uv) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function terrain(side, s, d) {
  const hill = exp(-(((s - 29.5) / 7.5) ** 2))
  // ゴール直前はマグを囲む芝を低くして、始点と同じ幅と高さでつなぐ。
  const join = 1 - smoothstep(s, LENGTH - 15, LENGTH)
  const verge = smoothstep(s, side < 0 ? 6 : 13, side < 0 ? 15 : 20) * join
  const shelf = side < 0 ? 2.8 * smoothstep(s, 64, 78) * (1 - smoothstep(s, 104, 116)) : 0
  const outer = 5.15 - shelf + 0.19 * sin(s * 1.6) * join + verge * (5 + 0.65 * sin(s * 0.44) + 9 * hill)
  // 時計と石橋直後の右旋回で、内側の芝が円弧の中心を越えると面が裏返る。
  // 芝の基準位置（2）とレース用の拡幅を差し引き、少し余白を残す。
  const inset = 2 + RACE_EXTRA + .3
  const pinch = side > 0
    ? smoothstep(s, HAIRPIN - 14, HAIRPIN - 4) * (1 - smoothstep(s, HAIRPIN + 23, HAIRPIN + 34))
    : smoothstep(s, LAST_HAIRPIN - 18, LAST_HAIRPIN - 4)
  const firstTurn = side > 0 ? smoothstep(s, 49, 55) * (1 - smoothstep(s, 84, 89)) : 0
  const limit = side > 0 ? 12.5 - inset : 6.5
  const vergeWidth = lerp(outer, Math.min(outer, 17 - inset), firstTurn)
  const width = lerp(vergeWidth, Math.min(vergeWidth, limit), pinch)
  const t = s * terrainRate
  const rise = (0.86 + 0.26 * sin(t * 0.7 + side) + 4.73 * hill) * smoothstep(d, 4.75, 11.7)
  const ripple = 0.047 * sin(t * 3 + d * 2) + 0.065 * cos(t + d * 4) + 0.14 * sin(t * 1.1 + side * d) + 0.034 * cos(t * 5.1 - d * 3)
  const y = -0.04 + (rise + ripple * smoothstep(d, 4.25, 6)) * smoothstep(width - d, 0, 3.5 + 2.5 * hill)
  return { width, y: y - 0.42 * smoothstep(d, width - 0.66, width) }
}

// 位置成分だけ交換する。標準→レース→標準を繰り返しても丸め誤差を蓄積しない。
function swapPositions(attribute, alternate, stride, offset) {
  const data = attribute.array
  for (let i = 0, j = offset; i < alternate.length; i += 2, j += stride) {
    const x = data[j], z = data[j + 2]
    data[j] = alternate[i]
    data[j + 2] = alternate[i + 1]
    alternate[i] = x
    alternate[i + 1] = z
  }
  attribute.needsUpdate = true
}

function ground(pose, random, from, to, rows, swaps, material) {
  const vertices = [], colors = [], indices = [], uv = []
  const cols = 31
  const wide = new Float32Array(4 * (rows + 1) * (cols + 1))
  for (const side of [-1, 1]) {
    for (let i = 0; i <= rows; i++) {
      const s = lerp(from, to, i / rows)
      const { width } = terrain(side, s, 4)
      for (let j = 0; j <= cols; j++) {
        const d = lerp(3.92, width, j / cols)
        const { y } = terrain(side, s, d)
        const { x, z, yaw } = pose(s, side * d)
        const v = vertices.length / 3
        wide[2*v] = x + side * cos(yaw) * RACE_EXTRA
        wide[2*v+1] = z - side * sin(yaw) * RACE_EXTRA
        vertices.push(x, y, z)
        uv.push(x / 4, z / 4)
        const green = 0.45 + 0.24 * sin(x * 2.4 + z) + 0.13 * sin(3 * z) + 0.16 * random()
        const color = new THREE.Color(0xc1a45f).lerp(new THREE.Color(0x737d43), green)
        color.lerp(new THREE.Color(0x806043), 1 - smoothstep(d, 4.1, 4.55))
        color.multiplyScalar((0.74 + 0.52 * random()) * (0.5 + 0.5 * smoothstep(d, 4, 4.9)))
        colors.push(...color)
        if (i && j) {
          const a = v - cols - 2, b = v - cols - 1
          if (side > 0) indices.push(a, b, v, a, v, v - 1)
          else indices.push(a, v, b, a, v - 1, v)
        }
      }
    }
  }
  const surface = meshData(vertices, colors, indices, uv)
  surface.name = 'verge'
  swaps.push(() => {
    swapPositions(surface.attributes.position, wide, 3, 0)
    surface.boundingSphere = null
  })
  if (material) return new THREE.Mesh(surface, material)
  // 植毛の粒と、混ざり合う黄土・緑の斑を別の縮尺で作る。
  const map = pattern(384, 384, (u, v) => {
    const a = u * 2 * PI, b = v * 2 * PI
    const mat = sin(9 * a + 3 * cos(b * 5)) * sin(7 * b + 3 * sin(a * 5))
    const grain = sin(23 * a + b * 12) * sin(33 * b + 4 * cos(a * 16))
    const c = 132 + random() * 155 + 32 * mat + 35 * grain
    return [c + 23 * mat, c, c - 17 * mat]
  })
  map.anisotropy = 4
  return new THREE.Mesh(surface,
    new THREE.MeshLambertMaterial({ map, vertexColors: true }))
}

// 枝先の輪郭が揃いすぎないよう、下向きに垂れた小枝の段を重ねる。
function pine(random, twigs = 5) {
  const vertices = [], colors = [], indices = []
  for (let layer = 0; layer < 13; layer++) {
    const y = 0.223 + layer * 0.062
    const radius = (.257 - layer*.0185) * (1+.09*sin(layer*2.4))
    const count = 14 - Math.floor(layer * 0.67)
    for (let i = 0; i < count; i++) {
      const angle = (i + random() * 0.45) * 2 * PI / count + layer * 1.3
      const r = radius * (0.67 + 0.48 * random())
      const tipY = y - r * (0.08 + 0.43 * random())
      const v = vertices.length / 3
      const light = new THREE.Color(0x95ab62).multiplyScalar((.46 + random()*.8)*(.74 + .72*y))
      const dark = new THREE.Color(0x2b301e)
      function point(a, length, height, color) {
        vertices.push(cos(a) * length, height, sin(a) * length)
        colors.push(...color)
      }
      point(angle, 0, y + 0.128, dark)
      point(angle - 4.5 / count, r * 0.72, y - 0.035, dark)
      point(angle, r, tipY, light)
      point(angle + 4.5 / count, r * 0.72, y - 0.035, dark)
      point(angle, r * 0.68, y + 0.021, light)
      indices.push(v, v + 4, v + 1, v, v + 3, v + 4,
        v + 1, v + 4, v + 2, v + 2, v + 4, v + 3)
      // 枝を挟んで明るい若葉と暗い葉裏を交互にのぞかせる。
      for (let k = 0; k < twigs; k++) {
        const base = vertices.length / 3
        const side = k % 2 ? 1 : -1
        const f = 0.45 + k * 0.103
        const height = lerp(y + 0.095, tipY, f)
        const edge = angle + side * (1.5 + random() * 4) / count
        const tint = light.clone().multiplyScalar(0.62 + random() * 1.26)
        point(angle, r * (f - 0.23), height + 0.052, dark)
        point(edge, r * (f + 0.06), height + 0.023, tint)
        point(edge + side * 0.1, r * (f + 0.22), height - random() * 0.064, tint)
        point(angle, r * (f + 0.1), height - 0.038, dark)
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
      }
    }
  }
  return meshData(vertices, colors, indices)
}

function grasses() {
  const vertices = [], colors = [], indices = []
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4, x = cos(a), z = sin(a)
    const v = vertices.length / 3
    vertices.push(x * 0.25 - z * 0.13, -0.1, z * 0.25 + x * 0.13,
      x * 0.25 + z * 0.13, -0.1, z * 0.25 - x * 0.13, x * 0.69, 0.6 + i * 0.1, z * 0.69)
    colors.push(0.23, 0.23, 0.15, 0.32, 0.31, 0.26, 1, 1, 1)
    indices.push(v, v + 1, v + 2)
  }
  return meshData(vertices, colors, indices)
}

// 同じ架空メーカーの印を、下地に合わせた色で刷る。文字も二本線も1つのメッシュ。
function isoPrints() {
  const positions = [], colors = [], indices = []
  function stamp(surface, height, ink, accent) {
    // 水平に細かく割り、マグの曲面でも長い横線が釉薬の内側に潜らないようにする。
    function bar(x, y, w, h, color = ink, bevel = 0) {
      const rgb = new THREE.Color(color)
      const steps = Math.ceil(w * height / .24)
      for (let j = 0; j <= steps; j++) {
        const dx = w*j/steps
        const trim = Math.max(0, bevel - Math.min(dx,w-dx))
        const i = positions.length / 3
        for(const dy of [y + trim, y + h - trim]) {
          positions.push(...surface((x + dx - 1.5 + .22*(dy-.5)) * height, (dy-.5) * height))
          colors.push(rgb.r, rgb.g, rgb.b)
        }
        if(j) indices.push(i-2, i, i-1, i, i+1, i-1)
      }
    }
    bar(0,0,.13,1,accent)
    bar(.22,0,.19,1,accent)
    bar(.53,0,.31,1)
    // S
    bar(.96,.76,.97,.24,ink,.04)
    bar(.96,.62,.29,.14)
    bar(.96,.38,.97,.24)
    bar(1.64,.24,.29,.14)
    bar(.96,0,.97,.24,ink,.04)
    // O
    bar(2.05,.76,.95,.24,ink,.075)
    bar(2.05,.24,.28,.52)
    bar(2.72,.24,.28,.52)
    bar(2.05,0,.95,.24,ink,.075)
  }
  return { stamp, geometry: () => meshData(positions, colors, indices) }
}

export function createWorld(pose,reflections=true) {
  const group = new THREE.Group()
  let seed = 45021
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function add(geo, mat, x, y, z, cast = false) {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = cast
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }

  // 同じ形をまとめて描画し、軽量設定では末尾の細部だけを省く。
  const batches = []
  const swaps = []
  function batch(geometry, material, cast = false, detail = false) {
    const instances = []
    const entry = { geometry, material, instances, cast, detail }
    batches.push(entry)
    return (x, y, z, w, h, d, color, yaw = 0, tilt = 0, shift) => {
      instances.push({ x, y, z, w, h, d, color, yaw, tilt, shift })
    }
  }
  // 片側4から6への拡幅。芝の起伏と色の変化を保ち、地面と植生を一緒に外へ移す。
  const vergePose = (s, offset) => pose(s, offset + Math.sign(offset) * 2)
  function planting(s, offset) {
    const { x, z, yaw } = vergePose(s, offset)
    const delta = Math.sign(offset) * RACE_EXTRA
    return { x, z, shift: { x: delta * cos(yaw), z: -delta * sin(yaw) } }
  }
  const land = ground(vergePose, random, 0, 82, 356, swaps)
  land.receiveShadow = true
  group.add(land)
  const matte = new THREE.MeshLambertMaterial()
  const twoSided = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true })
  const fir = pine(random)
  const forest = batch(fir, twoSided, true)
  const beyondBridge = batch(fir, twoSided, true)
  const trunk = batch(new THREE.CylinderGeometry(0.52, 1, 1, 7), matte)
  // 石を崩す際に同じ位置の頂点へ同じ変位を与え、面の継ぎ目を閉じたままにする。
  const rock = new THREE.IcosahedronGeometry(1,1)
  const rockPos = rock.attributes.position
  const rockTints = []
  for (let i=0; i<rockPos.count; i++) {
    const x=rockPos.getX(i), y=rockPos.getY(i), z=rockPos.getZ(i)
    const n=sin(x*4+y*7+z*2)*cos(y*6-z*2)
    rockPos.setXYZ(i,x*(1+.21*n),y*(1-.12*n)+x*.12,z*(1+.21*n))
    const tone=(.47+.57*smoothstep(y,-.4,.56))*(1+.27*n)
    rockTints.push(tone,tone*(1-.06*n),tone*.95)
  }
  rock.setAttribute('color',new THREE.Float32BufferAttribute(rockTints,3))
  rock.computeVertexNormals()
  const stone = batch(rock,new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.94 }), true)
  const pebbles = new THREE.IcosahedronGeometry(1)
  const grass = grasses()
  const flower = batch(new THREE.OctahedronGeometry(1), matte)
  const shrubs = batch(new THREE.IcosahedronGeometry(1), matte, true)
  const pick = list => list[Math.floor(random() * list.length)]

  const { wood:bark, canopy, leaves } = deciduous()
  const crown = batch(canopy, leaves, true)
  const limb = batch(bark, new THREE.MeshLambertMaterial({side:THREE.DoubleSide}), true)
  function broadleaf(x,y,z,w,h,color,a,shift={x:0,z:0}) {
    limb(x,y,z,w,h,w,0x63412d,a,0,shift)
    crown(x,y,z,w,h,w,color,a,0,shift)
  }
  function woodland(side, s, d, h, tree = forest) {
    // 折り返し内側の高い木は次の標識と出口を隠すため背を低くする。
    if ((side > 0 && s > HAIRPIN - 10 && s < HAIRPIN + 26) ||
        (side < 0 && ((s > U_TURN - 7 && s < U_TURN + 63) || s > LAST_HAIRPIN - 8))) h *= .5
    const { x, z, shift } = planting(s, side * d)
    const { y } = terrain(side, s, d)
    const tint = pick([0xbfb781, 0x9f9878, 0xd8c980, 0x939766])
    if (d>5.45 && sin(s*1.8)<.52) {
      const color = sin(s*2.2) > .74 ? 0xff9237 : sin(s) < -.55 ? 0xb9bd48 : 0x82af68
      broadleaf(x,y,z,Math.min((d-4.18)*1.25,h*.87),h*1.18,color,s,shift)
      return
    }
    tree(x,y,z,h,h,h,tint,s,0,shift)
    trunk(x, y + h * 0.13, z, h * 0.033, h * 0.34, h * 0.033, 0x654327, 0, 0, shift)
  }
  woodland(-1, 12.3, 7.3, 2.15)
  woodland(-1, 14.8, 7.5, 2.97)
  woodland(1, 19.4, 7.6, 3.18)
  woodland(1, 22.5, 8.1, 2.4)
  for (let i = 0; i < 38; i++) {
    woodland(i % 2 ? 1 : -1, 33 + random() * 45, 5.9 + random() * 2.2, 1.2 + 3 * random(), beyondBridge)
  }
  // 石の足元を小石で埋め、斜面に背の低い花の群れを作る。
  for (const [side, s, d, r] of [[-1, 11.4, 6.58, 0.51], [1, 16.9, 6.53, 0.63],
    [-1, 23.8, 7.7, 0.55], [1, 24.8, 8.2, 0.58]]) {
    for (let j = 0; j < 11; j++) {
      const distance = d + r * sin(j * 2.4) * 1.22
      const along = s + r * (j ? cos(j * 2.4) * 1.34 : 0)
      const { x, z, shift } = planting(along, side * distance)
      const { y } = terrain(side, along, distance)
      const size = r * (j ? 0.11 + random() * 0.37 : 1)
      stone(x, y - size * 0.08, z, size * 1.35, size, size * 1.14,
        pick([0x958072, 0xa59c8d, 0xccc0b6]), j, size, shift)
    }
  }
  for (let i = 0; i < 230; i++) {
    const side = i % 2 ? 1 : -1
    const s = 10 + random() ** 1.48 * 56
    const d = 5.14 + random() * (terrain(side, s, 5).width - 6.15)
    if (d < 5.1 || d > terrain(side, s, 5).width - 0.5 || Math.abs(s - 29.5) < 2) continue
    const { x, z, shift } = planting(s, side * d)
    const { y } = terrain(side, s, d)
    const r = 0.15 + random() * 0.41
    if (i % 3 === 0) {
      stone(x, y, z, r * 1.4, r, r * 1.1, pick([0xada391, 0x918373, 0xbfb0a3]), i, r, shift)
      continue
    }
    for (let j = 0; j < 13; j++) {
      const dx = (random() - 0.5) * r * 1.45, dz = (random() - 0.5) * r * 1.45
      const size = (0.2 + random() * 0.27) * r
      const top = y + 0.4 * r - (dx * dx + dz * dz) / (2 * r)
      shrubs(x + dx, top, z + dz, size, size, size, pick([0x454b1b, 0x727531, 0x919433, 0x525a21]), j, 0, shift)
      if (i % 4 && j % 3) flower(x + dx, top + size, z + dz,
        0.049, 0.038, 0.049, pick([0xffd337, 0xffbb25, 0xffed9a, 0xfff7de]), 0, 0, shift)
    }
  }
  // 草と砂利は区間ごとにまとめ、視界外の区間を一括で省けるようにする。
  function verge(from, to, count) {
    const chunks = Array.from({ length: Math.ceil((to - from) / 23) }, () => ({
      gravel: batch(pebbles, matte, false, true),
      tuft: batch(grass, twoSided, false, true),
    }))
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1
      const s = lerp(from, to, random())
      const { gravel, tuft } = chunks[Math.floor((s - from) / 23)]
      const { width } = terrain(side, s, 4)
      const d = 4.28 + random() ** 1.16 * (width - 4.54)
      const { x, z, shift } = planting(s, side * d)
      const { y } = terrain(side, s, d)
      const h = (0.08 + random() * 0.19) * (0.9 + 0.3 * sin(s * 3 + d * 6))
      tuft(x, y - 0.018, z, h, h, h, pick([0xae974e, 0xc9b25a, 0xb6ba65, 0xe0c97b, 0x72803a]), i, 0, shift)
      if (i % 5 === 0) {
        const { x, z, shift } = planting(s, side * (4.15 + random() * 0.43))
        gravel(x, -0.031, z, h * 0.29, h * 0.24, h * 0.25, pick([0xa89369, 0x765643, 0xc4a77d]), i, 0, shift)
      }
    }
  }
  verge(0, 59, 22200)
  const needles = pine(random, 1)
  for (let start = 59; start < LENGTH; start += 34) {
    const end = Math.min(LENGTH, start + 34)
    const trees = batch(needles, twoSided, true)
    verge(start, end, Math.round((end - start) * (start < 230 ? 180 : 127)))
    const accent = pick([0xfbab39, 0xffdc7c, 0xfff3c1, 0xe99557])
    for (let i = 0; i < 33; i++) {
      const side = i % 2 ? 1 : -1
      const s = lerp(start, end, random())
      const width = terrain(side, s, 5).width
      const d = Math.min(width - .24, lerp(5.6, Math.max(5.6, width - 1.12), random()))
      if (i < 9 && s > 78 && s < LENGTH - 12) {
        woodland(side, s, d, 1.8 + 2.45 * random(), trees)
        continue
      }
      const { x, z, shift } = planting(s, side * d)
      const { y } = terrain(side, s, d)
      const r = 0.22 + random() * 0.42
      if (i % 3 === 0) {
        stone(x, y, z, r * 1.3, r, r, pick([0x998771, 0xbba693, 0xb6ad9b]), s, r, shift)
        continue
      }
      for (let j = 0; j < 6; j++) {
        const size = r * (0.36 + random() * 0.31)
        const a = x + cos(j * 2.4) * r * 0.61
        const b = z + sin(j * 2.4) * r * 0.61
        shrubs(a, y + 0.09, b, size, size, size, pick([0x626622, 0x859234, 0x45592c]), j, 0, shift)
        flower(a, y + size + 0.09, b, 0.071, 0.057, 0.075, accent, 0, 0, shift)
      }
    }
  }
  for (let start = 82; start < LENGTH; start += 45) {
    const strip = ground(vergePose, random, start, Math.min(LENGTH, start + 45), start < 230 ? 90 : 62, swaps, land.material)
    strip.receiveShadow = true
    group.add(strip)
  }

  // 天板の板ごとに導管の密度や色をずらす。大きい明暗は頂点に焼き込み、
  // 木目を繰り返しても窓枠の影や壁際の陰は繰り返さない。
  seed = 4165017969
  const wood = pattern(512, 512, (u, v) => {
    const plank = Math.floor(v*3), t = v*3 - plank
    const x = u*2*PI + plank*2.7
    const knots = exp(-8*(sin(x)**2 + (t-.65)**2))
    const ring = t*33 + 1.2*sin(x + t*4) + knots*3.4 + .27*sin(2*x+9*t)
    const pore = sin(14*ring + .9*sin(x*4+t*44))
    const level = (.87 + .055*plank + .043*sin(ring) + .038*sin(ring*2.14)
      - .095*Math.max(0,pore)**6 - .11*knots + .12*random())
      * (.64 + .36*smoothstep(Math.min(t,1-t),0,.013))
    return [204*level, 139*level, 87*level]
  })
  wood.repeat.set(7, 8)
  wood.anisotropy = 4
  const desk = new THREE.PlaneGeometry(320, 212, 160, 106)
  const wash = []
  for (let i=0; i<desk.attributes.position.count; i++) {
    const x = desk.attributes.position.getX(i)-56, z = 6-desk.attributes.position.getY(i)
    const edge = smoothstep(Math.min(x+211,99-x,z+96,106-z),0,24)
    const ray = x - .81*(z+93)
    const panes = smoothstep(ray,-100,-91)*(1-smoothstep(ray,-17,-7))
    const sun = panes*(.64+.36*smoothstep(Math.abs(sin((ray+96)*PI/20)),0,.6))
    const spill = exp(-((x+98)**2+(z-6)**2)/97)
    const base = .32 + .27*edge
    wash.push(base + .55*sun + .9*spill,base+.36*sun+.51*spill,base+.17*sun+.15*spill)
  }
  desk.setAttribute('color', new THREE.Float32BufferAttribute(wash,3))
  add(desk, new THREE.MeshStandardMaterial({ map: wood, bumpMap: wood, bumpScale: .019,
    vertexColors: true, roughness: .39 }), -56, deskY, 6).rotation.x = -PI / 2

  // 縁から内側へ折り返し、厚みのある釉薬の反射をつくる。
  // 釉薬に落ちる窓の細長いハイライトを映す。
  const ceramicSky = reflections ? pattern(1024,512,(u,v)=>{
    const a = Math.abs(u-0.5)
    const light = v > 0.525 && v < 0.78 && (a < 0.052 || a > 0.29 && a < 0.354)
    const pane = light && (u * 46 % 1 > 0.08) && Math.abs(v-0.67)>0.004
    const strip = v > .78 && v < .802 || v>.45 && v<.47
    return pane ? [255,230,189] : strip ? [158,145,127] : [42,32,28]
  }) : null
  if (ceramicSky) ceramicSky.mapping = THREE.EquirectangularReflectionMapping
  const glaze = new THREE.MeshPhysicalMaterial({
    color: 0xffae09, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.055,
    envMap: ceramicSky, envMapIntensity: 3.2,
  })
  const cup = pose(5.7, -12.3 - RACE_EXTRA)
  const profile = [[0, 0], [2.92, 0], [3.12, 0.05], [3.24, 0.24], [3.31,0.62], [3.45,2.35], [3.53, 4.07],
    [3.52, 4.16], [3.46, 4.21], [3.38, 4.22], [3.32, 4.15], [3.05, 0.32], [0, 0.32]]
  const body = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 96)
  const tones = []
  for (let i = 0; i < body.attributes.position.count; i++) {
    const y = body.attributes.position.getY(i)
    const level = 0.3 + smoothstep(y, 0, 3.8) * 0.69
    const rim = 1.6 * smoothstep(y, 4, 4.2)
    tones.push(0.72 + level * 0.63 + rim, level + rim, level + rim)
  }
  body.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3))
  const print = isoPrints()
  print.stamp((x,y) => {
    const angle = .10 + x / 3.45
    const level = 2.36 + y
    const a = level < profile[5][1] ? 4 : 5
    const [r0,y0] = profile[a], [r1,y1] = profile[a+1]
    const radius = lerp(r0, r1, (level-y0)/(y1-y0)) + .023
    return [cup.x + radius*sin(angle), deskY+level, cup.z + radius*cos(angle)]
  }, 1.56, 0x132334, 0xfff3df)
  const ceramic = glaze.clone()
  ceramic.vertexColors = true
  add(body, ceramic, cup.x, deskY, cup.z, true)
  const gold = new THREE.MeshStandardMaterial({ color: 0xffcc64, roughness: 0.23, metalness: 0.65 })
  for (const [r,y,w] of [[3.54,4.07,0.021],[3.53,3.99,0.012],[3.29,0.45,0.019]]) {
    add(new THREE.TorusGeometry(r,w,8,160),gold,cup.x,deskY+y,cup.z).rotation.x=PI/2
  }
  const handle = new THREE.CubicBezierCurve3(
    new THREE.Vector3(3.21, 3.21, 0), new THREE.Vector3(5.36, 4.32, 0),
    new THREE.Vector3(5.64, 1.38, 0), new THREE.Vector3(3.06, 0.76, 0))
  add(new THREE.TubeGeometry(handle, 40, 0.27, 16), glaze, cup.x, deskY, cup.z, true)

  // 足元の狭い範囲では、机に届く環境光も減る。
  const shade = pattern(128, 128, (u, v) => [
    0, 173 * (1 - smoothstep(Math.hypot(u - 0.5, v - 0.5), .21, .495)), 0,
  ])
  const shadowMat = new THREE.MeshBasicMaterial({
    alphaMap: shade, color: 0x361610, transparent: true, depthWrite: false,
  })
  const basePlane = new THREE.PlaneGeometry().rotateX(-PI/2)
  const contact = batch(basePlane,shadowMat)
  const halo = batch(basePlane,new THREE.MeshBasicMaterial({
    alphaMap: shade, color: 0x431b15, transparent: true, depthWrite: false, opacity:.52,
  }))
  const softBase = (x,z,w,d=w,yaw=0) => {
    contact(x,deskY+.008,z,w,1,d,0xffffff,yaw)
    halo(x+.8,deskY+.006,z+.95,w*1.48,1,d*1.38,0x7f7570,yaw)
  }
  softBase(cup.x,cup.z,8.6)
  softBase(78,74,11,6,PI+.43)
  softBase(-151,-74,38,14)
  softBase(-98,6,12)
  softBase(-4,82,134,2.6)

  const sheets = Array.from({length:122}, () => .74 + random()*.29)
  const pages = pattern(128, 256, (u, v) => {
    const level = (sheets[Math.floor(v*122)] + 0.06 * sin(v * PI * 53) + random() * 0.052)
      * (0.64 + 0.36 * smoothstep(Math.min(v, 1 - v), 0, 0.17))
    return [244 * level, 211 * level, 171 * level]
  })
  const paper = new THREE.MeshStandardMaterial({ map: pages, bumpMap:pages, bumpScale:0.014, emissive: 0x573015, emissiveMap: pages })
  const hide = pattern(1024,64,()=>{
    const f = 175 + random()*80
    return [f,f,f]
  })
  const leather = new THREE.MeshPhysicalMaterial({ map:hide, roughness: 0.39, bumpMap: hide,
    bumpScale: 0.019, clearcoat: 0.29, clearcoatRoughness: 0.25 })
  const gilding = batch(new THREE.BoxGeometry(), gold)
  const covers = batch(new RoundedBoxGeometry(9.6, 0.2, 10.4, 2, 0.08), leather, true)
  const spine = batch(new RoundedBoxGeometry(0.26, 1.57, 10.4, 2, 0.11), leather, true)
  function book(x, y, z, yaw, color) {
    if (y < 1) softBase(x,z,14.8,15.4,yaw)
    const width = 9.6, depth = 10.4
    const block = new RoundedBoxGeometry(width - 0.24, 1.26, depth - 0.32, 1, 0.07)
    add(block, paper, x, y, z, true).rotation.y = yaw
    for (const side of [-1, 1]) covers(x, y + side * 0.72, z, 1, 1, 1, color, yaw)
    for (const side of [-1,1]) {
      gilding(x - 4.802*cos(yaw), y + side*.72, z+4.802*sin(yaw), .012,.015,10.19,0xffcd69,yaw)
      gilding(x + 5.202*sin(yaw), y + side*.72, z+5.202*cos(yaw), 9.39,.015,.012,0xffcd69,yaw)
    }
    spine(x + 4.73 * cos(yaw), y, z - 4.73 * sin(yaw), 1, 1, 1, color, yaw)
  }
  book(14.22 + RACE_EXTRA, deskY + 0.82, -6.9, -0.052, 0xcd3421)
  book(14.61 + RACE_EXTRA, deskY + 2.46, -7.2, -0.17, 0x12777c)

  // 室内の奥は影の計算対象から外す。
  const room = batch(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ fog: false }))
  // 長い直線で遠くの壁の向こうが見えないよう、天井と廻り縁まで閉じる。
  room(-56, 65, 5, 314, 2, 206, 0xc89674)
  for (const x of [-210, 98]) room(x, 63, 5, 2.1, 2.1, 202, 0x904c2b)
  for (const z of [-94.5, 105]) room(-56, 63, z, 310, 2.1, 2.1, 0x904c2b)
  // 壁の継ぎ目が不自然に明るくならないよう、窓・ランプの反射光と隅の陰を合成。
  const wall = (x,y,z,yaw,width,map) => {
    add(new THREE.PlaneGeometry(width,98), new THREE.MeshBasicMaterial({map,fog:false}),
      x,y,z).rotation.y = yaw
  }
  const plaster = pattern(1024,384,(u,v)=>{
    const x = 320*u-216, y = 98*v-29
    const glow = exp(-Math.max(0,Math.abs(x+54)-42)*.07) * exp(-Math.abs(y-12)*.021)
    const lamp = exp(-((x-39)**2+(y-22)**2)*.006)
    const corner = smoothstep(Math.min(x+211,99-x,y+6,64-y),0,24)
    const f = .57 + .16*corner + glow*.31 + lamp*.56 + random()*.058
    return [161*f+glow*61+lamp*52,129*f+glow*22+lamp*26,127*f-lamp*9]
  })
  wall(-56,20,-95.5,0,320,plaster)
  const frame = 0x97532d
  const trim = batch(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({fog:false}))
  // 旗の紐の小電球。発光面、壁の照り返し、ガラスのにじみだけで表現する。
  const bulb = batch(new THREE.SphereGeometry(1,10,6), new THREE.MeshBasicMaterial({
    color:new THREE.Color(3.5,2.2,.9), fog:false, toneMapped:false
  }))
  const bloom = pattern(96,96,(u,v)=>{
    const r = Math.hypot(u-.5,v-.5)
    return [0,255*(exp(-r*10)-.0067),0]
  })
  const glowPlane = batch(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
    alphaMap:bloom, transparent:true, blending:THREE.AdditiveBlending,
    fog:false, depthWrite:false
  }))
  for (let i=0; i<=18; i++) {
    const y = 23 - 6 * Math.abs(sin(i*PI/9)), z = -16 + i*6
    bulb(97.8,y,z,.49,.53,.49,0xffebbd)
    glowPlane(97.59,y,z,9,9,1,0xffa850,-PI/2)
  }
  const litWall = pattern(768,384,(u,v)=>{
    const z = 202*u-95, y = 98*v-29
    const corner = smoothstep(Math.min(z+95,106-z,64-y,y+3),0,23)
    const ray = z*.71 - y*.49
    const patch = smoothstep(ray,-9,-3)*(1-smoothstep(ray,55,62))
      *smoothstep(y+z*.16,6,12)*(1-smoothstep(y+z*.16,36,42))
    const stripe = smoothstep(Math.abs(sin((ray+3)*PI/15)),.04,.39)
      *smoothstep(Math.abs(y+z*.16-24),.05,1.9)
    const i = Math.max(0,Math.min(18,Math.round((z+16)/6)))
    const d = (z+16-6*i)**2+(y-23+6*Math.abs(sin(i*PI/9)))**2
    const glow = 1.3*exp(-d*.34) + .48*exp(-d*.047)
    const f = .5+.27*corner + random()*.048
    const light = patch*(.26+.74*stripe)
    return [144*f+101*light+113*glow,114*f+65*light+59*glow,113*f+27*light+21*glow]
  })
  wall(99,20,5.5,-PI/2,202,litWall)
  const sideWall = pattern(768,320,(u,v)=>{
    const y = 98*v-29
    const edge = smoothstep(Math.min(u*200,(1-u)*200,y+4,64-y),0,23)
    const f = .44+.28*edge+random()*.05
    const light = (.6+.4*cos(u*PI*8))*exp(-((y-19)**2)*.0027)
    return [142*f+71*light,114*f+39*light,115*f+21*light]
  })
  wall(-211,20,6,PI/2,204,sideWall)
  wall(-56,20,106,PI,310,sideWall)
  // 羽目板の縁。濃い見切りの上に細い照りを入れ、凹凸を読ませる。
  const walnut = wood.clone()
  walnut.repeat.set(5,1)
  const panel = batch(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial({map:walnut,fog:false}))
  for (const [x,sign] of [[99,-1],[-211,1]]) {
    panel(x+sign*.3,4,5,.58,10,201,0x927464)
    room(x+sign*.66,9.35,5,1.35,.72,201,0x915536)
    trim(x+sign*1.34,9.51,5,.09,.17,201,0xd28b50)
    trim(x+sign*.65,8.86,5,.1,.37,201,0x46281e)
    for (let z=-94;z<98;z+=16) {
      room(x+sign*.74,4,z,.44,9.2,.9,0x965d38)
      trim(x+sign*.63,8,z+8,.08,.14,14,0x4b2318)
      for (const dz of [1,15]) trim(x+sign*.63,4,z+dz,.09,8,.13,0xb57241)
    }
  }

  eveningWindow({add,room,trim,pattern,glowPlane,bulb})
  const mullions=[-102,-81,-59,-37,-18,-6]
  for(const x of mullions) {
    room(x,22,-93,1.06,43,1.36,frame)
    trim(x,22,-92.16,.84,43,.43,0x693824)
    trim(x-.46,22,-92.04,.12,43,.21,0xd48b54)
    trim(x+.46,22,-92.04,.12,43,.2,0x512918)
  }
  for(const y of [1,23,43]){
    room(-54,y,-92.98,97,1.1,1.5,frame)
    trim(-54,y,-91.79,97,.7,.5,0x85492d)
    trim(-54,y+.5,-91.58,97,.13,.21,0xfbb271)
    trim(-54,y-.5,-91.58,97,.14,.21,0x48221a)
  }
  trim(-54,1.54,-89.56,99,.18,.52,0xe8a371)
  trim(-54,.06,-89.52,99,.21,.51,0x613123)
  room(-54,.78,-92,99,1.6,5.2,0xc28860)

  // 引き出しの前板と取っ手を、拡幅した道の柵・標識よりも奥に置く。
  room(52, 5, -89, 59, 16, 9.4, 0x704128)
  room(52, 13.5, -89, 60, 1.2, 11, 0xaa6540)
  const oak = wood.clone()
  oak.repeat.set(1,1)
  const drawer = new THREE.MeshStandardMaterial({map:oak,color:0xf4c1a2,roughness:.48,fog:false})
  for (let i = 0; i < 3; i++) {
    const x = 33 + 19 * i
    add(new RoundedBoxGeometry(18.35,10.7,.8,2,.22),
      drawer,x,7.3,-84)
    for (const side of [-1,1]) {
      room(x+side*8.44,7.3,-83.51,.28,9.7,.25,0xb0724d)
      room(x,7.3+side*4.77,-83.51,16.9,.21,.24,0xbb794e)
    }
    for (const offset of [-1.8,1.8]) {
      room(x+offset,10.6,-82.95,.31,.31,.62,0x9d5e28)
    }
    gilding(x,10.58,-82.58,4.33,.28,.24,0xffcb7c)
    trim(x,10.93,-82.98,4.62,.08,.04,0xcf8245)
    room(x, 10.6, -83.4, 4.8, 0.83, 0.64, 0x462319)
  }
  add(new THREE.CylinderGeometry(0.74, 2.71, 7, 24),
    new THREE.MeshStandardMaterial({ color: 0x9b5530, roughness: 0.45, fog: false }), 39, 17.59, -87.5)
  const linen = pattern(384,128,(u,v)=>{
    const brightness=.67+.22*sin(v*PI)+.2*(1-v)+random()*.055+.026*cos(u*PI*112)
    return [289*brightness,217*brightness,143*brightness]
  })
  add(new THREE.CylinderGeometry(4.3, 6.35, 7, 48,true),
    new THREE.MeshBasicMaterial({ map:linen, side:THREE.DoubleSide, fog:false }), 39,24,-87.5)
  for (const [y,r] of [[20.5,6.35],[27.5,4.3]]) {
    add(new THREE.TorusGeometry(r,.096,6,48),gold,39,y,-87.5).rotation.x=PI/2
  }
  bulb(39,22.7,-87.5,1.34,1.72,1.34,0xffecd1)
  glowPlane(39,22,-80.8,33,31,1,0xab5621)

  const leaf = new THREE.SphereGeometry(1, 8, 6)
  const points = leaf.attributes.position
  const veins = []
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i)
    const rib = exp(-Math.abs(x)*19)
    const edge = .2*Math.abs(x)
    const green = .79 + .31*y + edge + .31*rib
    veins.push(green,green,green*.84)
    points.setX(i, x * (1 + .51*y))
    points.setY(i, y - .23*Math.max(y,0)**2 + .22*Math.abs(x))
    points.setZ(i, points.getZ(i) * 0.28 - Math.abs(x) - 0.78 * y ** 2)
  }
  leaf.setAttribute('color',new THREE.Float32BufferAttribute(veins,3))
  leaf.computeVertexNormals()
  const plant = batch(leaf,
    new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.4, fog:false }))
  const branch = batch(new THREE.CylinderGeometry(0.13, 0.27, 1, 6),
    new THREE.MeshLambertMaterial({ fog: false }))
  function houseplant(x, z) {
    softBase(x,z,7.3)
    add(new THREE.TorusGeometry(3.89,.24,7,36),gold,x,4.52,z).rotation.x=PI/2
    add(new THREE.CylinderGeometry(3.95, 2.53, 5, 32),
      new THREE.MeshLambertMaterial({ color: 0x9a5834, fog: false }), x, 2.05, z)
    for (let i = 0; i < 11; i++) {
      const yaw = i * 2.4
      const length = 8 + i * 1.42
      const tilt = 0.15 + random() * 0.52
      const dx = -sin(tilt) * cos(yaw), dz = sin(tilt) * sin(yaw)
      branch(x + dx * length / 2, 4 + cos(tilt) * length / 2, z + dz * length / 2,
        1, length, 1, 0x59411a, yaw, tilt)
      broadleaf(x+dx*length*.48,4+cos(tilt)*length*.48,z+dz*length*.48,
        7.7,length*.62,i%2?0xb3b95e:0x709a5b,yaw)
      for (let j = 0; j < 14; j++) {
        const t = length * (0.55 + 0.45 * random())
        const angle = j * 2.4 + yaw
        plant(x + dx * t + cos(angle) * 1.12, 4 + cos(tilt) * t - .78,
          z + dz * t - sin(angle) * 1.12, .64, 1.07, .45,
          pick([0x8da342, 0x526e20, 0x415931, 0xa8aa36]), angle+PI/2, .65*sin(j*1.3))
      }
    }
  }
  houseplant(5, -84)

  // 奥の直線からは文庫棚、切り返しでは額と机上の文具が目に入る。
  const bindings = [0x794639, 0x385158, 0x6e805a, 0xb67339, 0x344261, 0x8d3433, 0xd2a671]
  for (const x of [-204, 94]) {
    const sign = Math.sign(x)
    const center = x > 0 ? -48 : 18
    room(x, 15, center, 7.2, 32, 54, 0x593423)
    for (let row = 0; row < 3; row++) {
      const base = row * 10
      room(x, base, center, 9, 0.83, 56, 0x9a5634)
      let z = center - 26
      while (z < center + 23) {
        const w = 1.3 + random() * 1.8, h = 6.1 + 3 * random()
        const spineX = x - (4.22 + .17*cos(7*z))*sign
        room(spineX + .925*sign, base + (h+.8)/2, z+w/2, 1.85,h,w,pick(bindings))
        for (const dy of [1,1.29,h-.63]) {
          trim(spineX-.03*sign,base+dy,z+w/2,.06,.097,w*.92,0xd29a57)
        }
        if (w>1.85) {
          trim(spineX-.04*sign,base+h*.69,z+w/2,.07,1.6,w*.84,0x482f2a)
          for (const dy of [-.56,.56]) trim(spineX-.09*sign,base+h*.69+dy,z+w/2,.06,.086,w*.77,0xf2c380)
          trim(spineX-.1*sign,base+h*.69,z+w/2,.06,.36,w*.16,0xe1aa51)
        }
        z += w + 0.14
      }
    }
    for (const z of [center - 27, center + 27]) room(x, 15, z, 9, 32, 1, 0x8a4f30)
  }
  room(-56, 1.9, 105, 310, 4.8, 1.6, 0x8a573e)
  trim(-56, 4.4, 104, 310, .3, .8, 0xd1905b)
  hangGallery(add, room, trim)

  // 色鉛筆を六角柱と削った芯で組み立てる。
  const shaft = batch(new THREE.CylinderGeometry(1, 1, 1, 6), matte, true)
  const tip = batch(new THREE.CylinderGeometry(.24, 1, 1, 6), matte)
  const pencilColors = [0xcc302a, 0xe99126, 0xf5c434, 0x398675, 0x266399, 0x6e466a]
  const tin = new THREE.MeshStandardMaterial({color:0x246b69, metalness:.36, roughness:.3})
  function pencils(x, z) {
    softBase(x,z,8.6)
    add(new THREE.CylinderGeometry(3.5, 3.2, 7, 40), tin, x, deskY + 3.5, z, true)
    for (const y of [0.24,6.88]) {
      add(new THREE.TorusGeometry(3.2 + y * .043,.1,8,48), gold, x, deskY + y, z).rotation.x = PI / 2
    }
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4
      const color = pencilColors[i % pencilColors.length]
      const h = 12 + 4 * random(), tilt = .08 + .25 * random()
      const part = (draw, along, width, height, tint) => {
        const r = (along - 2.7) * sin(tilt) + (i % 3) * .68
        draw(x - cos(a) * r, deskY + along * cos(tilt), z + sin(a) * r,
          width, height, width, tint, a, tilt)
      }
      part(shaft, h / 2, .47, h, color)
      part(tip, h + .65, .47, 1.3, 0xe1b178)
      part(tip, h + 1.49, .12, .38, color)
    }
  }
  pencils(85 + RACE_EXTRA, -33)
  book(47, deskY + .82, -12, 0.21, 0x315462)
  book(46.7, deskY + 2.46, -11.8, -0.09, 0x98522a)
  book(47.1, deskY + 4.1, -12.2, 0.03, 0x607344)

  // 文具を直線の奥と折り返しの内側に置く。
  pencils(-51, 31)
  pencils(-142, 34)
  houseplant(-18, -61)
  houseplant(-94, 79)
  houseplant(-183, -73)
  for (const [x,z,n] of [[12,41,3],[-58,-13,2],[-140,-8,4],[-191,52,3]]) {
    for (let i = 0; i < n; i++) {
      book(x + .3 * sin(i), deskY + .82 + i * 1.64, z, .2 * cos(i * 2), bindings[(i+n)%bindings.length])
    }
  }

  // 直線の外側に立てた黄木の定規。目盛りは部屋の飾りとまとめて描く。
  // 進行方向に数字を増やし、ひと目でブレーキ位置を覚えられるようにする。
  room(-4, deskY + 2.5, 82, 95, 5, .82, 0xe4ae58)
  trim(-4, 4.5, 81.58, 95, .1, .06, 0xffe799)
  trim(-4, .45, 81.58, 95, .18, .06, 0x9f4624)
  for (const x of [43, -51]) room(x, deskY + 2.5, 82, 1, 5.03, .92, 0x85542b)
  print.stamp((x,y) => [37.6 - x, 1.84+y, 81.54], 1.45, 0x492412, 0xad281f)
  const digits = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
  for (let i = 0; i <= 90; i++) {
    const x = 41 - i
    const h = i % 10 === 0 ? 1.6 : i % 5 === 0 ? 1.12 : .56
    const ink = i % 10 === 0 ? 0x972922 : 0x533326
    trim(x, 4.31 - h / 2, 81.58, .1, h, .05, ink)
    if (i % 10) continue
    for (const stroke of digits[i / 10]) {
      const flat = 'adg'.includes(stroke)
      const dx = flat ? 0 : 'bc'.includes(stroke) ? -.41 : .41
      const dy = stroke === 'g' ? 0 : ('abf'.includes(stroke) ? 1 : -1) * (flat ? .74 : .37)
      trim(x + dx, 1.7 + dy, 81.58, flat ? .94 : .15, flat ? .15 : .79, .05, ink)
    }
  }

  // 最初の折り返しの緑の卓上灯。光源を増やさず、笠の内側に琥珀色の光を描く。
  const lampX = -98, lampZ = 6
  function lampPart(section, material) {
    const points = section.map(([r, h]) => new THREE.Vector2(r, h))
    add(new THREE.LatheGeometry(points, 48), material, lampX, deskY, lampZ, true)
  }
  lampPart([[0,0],[4.8,0],[4.8,.3],[4.6,.55],[3,.95],[2,1.1],[1,1.65],[0,1.65]], tin)
  lampPart([[.89,1.5],[.89,2],[.56,2.5],[.43,3],[.43,12],[0,12]], gold)
  lampPart([[6.6,9.1],[6.6,9.5],[5.3,12.5],[4.9,13],[4.2,13.35],[.8,13.35],[.7,13.85],[0,13.85]], tin)
  lampPart([[.43,10.1],[6.6,9.1]], new THREE.MeshBasicMaterial({ color:0xffdf9c, toneMapped:false }))
  for (const [r,y] of [[4.75,.39],[6.59,9.21],[.72,13.63]]) {
    add(new THREE.TorusGeometry(r,.1,6,48), gold, lampX, deskY + y, lampZ).rotation.x = PI / 2
  }

  // 後半の高速直線の目印。ラジオの横桟と目盛りを奥の家具と同じ描画にまとめる。
  const radioX = -151, radioZ = -74
  add(new RoundedBoxGeometry(28,15,9,3,1.4), new THREE.MeshStandardMaterial({
    color:0xae442a, roughness:.33, metalness:.16,
  }), radioX, deskY + 7.5, radioZ, true)
  const front = radioZ + 4.5
  room(radioX, 7.1, front, 25, 11.6, .3, 0xffc377)
  room(radioX - 5.8, 7.1, front + .22, 12.4, 10.6, .2, 0x462720)
  for (let i=0; i<11; i++) {
    room(radioX-5.8, 2.4 + .94*i, front+.49, 12.4, .45, .4, 0xffdb94)
  }
  room(radioX+6.4, 9.25, front+.22, 10.9, 6.3, .25, 0x532e1d)
  trim(radioX+6.4, 9.25, front+.38, 10.3, 5.8, .08, 0x194442)
  for (let i=0; i<39; i++) {
    const x = radioX + 1.84 + .24*i
    const h = i%5 === 0 ? 1.3 : .62
    for(const y of [7.55,10.24]) trim(x, y, front+.46, .063, h, .07, 0xffc777)
  }
  trim(radioX+8,9.25,front+.52,.16,5.8,.1,0xff4b28)
  // 放送局の目盛りを隠さないよう、スピーカー側に真鍮の銘板を重ねる。
  room(radioX-5.8, 7.1, front+.78, 8.4, 3.4, .21, 0xf0c67b)
  room(radioX-5.8, 7.1, front+.91, 8, 3, .09, 0x162e31)
  print.stamp((x,y) => [radioX-5.8+x, 7.1+y, front+.99], 2.1, 0xffe5a3, 0xff9461)
  const inkDial = new THREE.MeshLambertMaterial({ color:0x492316 })
  for (const dx of [3.4,9.4]) {
    for (const [r,depth,material] of [[1.95,.5,inkDial],[1.65,.84,gold],[1.32,1.21,tin]]) {
      add(new THREE.CylinderGeometry(r,r,depth,32),material,radioX+dx,3.79,front+depth/2,true).rotation.x = PI/2
    }
    trim(radioX+dx,4.49,front+1.23,.14,.94,.02,0xffdc8b)
  }

  // 急カーブの外側に真鍮の縁の置き時計を据える。
  const clock = new THREE.Group()
  clock.position.set(78, deskY + 5, 74)
  clock.rotation.y = PI + .43
  group.add(clock)
  function clockPart(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    clock.add(mesh)
    return mesh
  }
  const casePaint = new THREE.MeshStandardMaterial({color:0x9f3227, roughness:.29})
  clockPart(new THREE.CylinderGeometry(4.8,4.8,3.2,64),casePaint,0,0,0).rotation.x=PI / 2
  clockPart(new THREE.TorusGeometry(4.49,.26,12,64),gold,0,0,1.6)
  clockPart(new THREE.CircleGeometry(4.42,64),
    new THREE.MeshLambertMaterial({color:0xffe3ad}),0,0,1.65)
  clockPart(new RoundedBoxGeometry(7.7,1,3.45,2,.24),casePaint,0,-4.5,0)
  const ink = new THREE.MeshStandardMaterial({color:0x35211c})
  const marks = new THREE.InstancedMesh(new THREE.BoxGeometry(), ink, 60)
  const marker = new THREE.Object3D()
  for (let i = 0; i < marks.count; i++) {
    const a = 2 * PI * i / marks.count
    marker.position.set(-sin(a) * 3.71, cos(a) * 3.71, 1.71)
    marker.rotation.z = a
    marker.scale.set(i % 5 ? .055 : .18, i % 5 ? .21 : .69, .09)
    marker.updateMatrix()
    marks.setMatrixAt(i, marker.matrix)
  }
  clock.add(marks)
  for (const [a,l,w,z,mat] of [[1.05,2.31,.26,1.82,ink],[-1.05,3.21,.18,1.92,ink],[2.6,3.4,.08,2.04,casePaint]]) {
    clockPart(new THREE.BoxGeometry(w,l,.09),mat,-sin(a)*l/2,cos(a)*l/2,z).rotation.z=a
  }
  clockPart(new THREE.SphereGeometry(.27,16,8),gold,0,0,2.06)

  print.stamp((x,y) => {
    const a = clock.rotation.y
    return [clock.position.x + x*cos(a) + 1.68*sin(a), clock.position.y + y + 1.9,
      clock.position.z - x*sin(a) + 1.68*cos(a)]
  }, .7, 0x482616, 0x9f3227)
  decorate({room,trim,add})
  const marksMesh = add(print.geometry(), new THREE.MeshLambertMaterial({vertexColors:true}), 0,0,0)
  marksMesh.name = 'ISO'
  let density = 1
  const details = []
  const helper = new THREE.Object3D()
  // 芝生など密度を距離で変える区間は、元の順番と境界を保つ。
  for (const { geometry, material, instances: all, cast, detail } of batches) {
    const cells = detail ? [all] : districts({geometry, material, parts: all})
    for (const instances of cells) {
      const mesh = new THREE.InstancedMesh(geometry, material, instances.length)
      mesh.castShadow = cast
      mesh.receiveShadow = material.fog
      const wide = instances[0]?.shift && new Float32Array(instances.length * 2)
      instances.forEach(({ x, y, z, w, h, d, color, yaw, tilt, shift }, i) => {
        if (wide) {
          wide[2*i] = x + shift.x
          wide[2*i+1] = z + shift.z
        }
        helper.position.set(x, y, z)
        helper.rotation.set(0, yaw, tilt)
        helper.scale.set(w, h, d)
        helper.updateMatrix()
        mesh.setMatrixAt(i, helper.matrix)
        mesh.setColorAt(i, new THREE.Color(color))
      })
      if (!wide && !detail) mesh.userData.fixedScenery=true
      if (wide) swaps.push(() => {
        swapPositions(mesh.instanceMatrix, wide, 16, 12)
        // 草の密度を下げているときも、区間全体から視錐台判定用の球を作る。
        mesh.count = mesh.instanceMatrix.count
        mesh.computeBoundingSphere()
      })
      if (detail) {
        mesh.computeBoundingSphere()
        // 遠くで画素より細くなる草と砂利を段階的に減らす。影を落とす木には適用しない。
        mesh.onBeforeRender = (_, __, camera) => {
          const distance = camera.position.distanceTo(mesh.boundingSphere.center) - mesh.boundingSphere.radius
          mesh.count = Math.floor(mesh.instanceMatrix.count * density * (1 - smoothstep(distance, 11, 36)))
        }
        details.push(mesh)
      }
      group.add(mesh)
    }
  }
  let wideMode = false
  group.userData.setWide = wide => {
    if (wideMode === wide) return
    for (const swap of swaps) swap()
    wideMode = wide
  }
  group.userData.setQuality = high => {
    density = high ? 1 : 0.24
    for (const mesh of details) mesh.count = Math.floor(mesh.instanceMatrix.count * density)
  }
  return group
}
