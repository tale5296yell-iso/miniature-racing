import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Vector3 } from 'three'
import { pose, RACE_EXTRA, LENGTH } from '../src/drive.js'
import { createWorld } from '../src/world.js'

test('道幅を戻しても草地と植生はずれず、隣の区間や机上の小物が走路に入らない', () => {
  const world = createWorld(pose, false)
  const point = new Vector3(), matrix = new Matrix4()
  // 一周を1刻みで調べる。各頂点に対して近い区間だけを照合する。
  const samples = Array.from({length: Math.ceil(LENGTH)}, (_, i) => pose(i))
  const nearby = new Map()
  const cell = (x, z) => Math.floor(x / 10) + 100 * Math.floor(z / 10)
  samples.forEach(({x, z}, k) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const key = cell(x, z) + a + 100 * b
      if (!nearby.has(key)) nearby.set(key, [])
      nearby.get(key).push(k)
    }
  })
  function scan(wide) {
    world.userData.setWide(wide)
    world.updateMatrixWorld()
    const distance = samples.map(() => Infinity)
    world.traverse(mesh => {
      if (!mesh.isMesh) return
      const attr = mesh.geometry.attributes.position
      for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
        if (mesh.isInstancedMesh) {
          mesh.getMatrixAt(i, matrix)
          matrix.premultiply(mesh.matrixWorld)
        } else matrix.copy(mesh.matrixWorld)
        for (let j = 0; j < attr.count; j++) {
          point.fromBufferAttribute(attr,j).applyMatrix4(matrix)
          if (point.y < 0 || point.y > 3) continue
          for (const k of nearby.get(cell(point.x, point.z)) ?? []) {
            const dx = point.x - samples[k].x, dz = point.z - samples[k].z
            distance[k] = Math.min(distance[k], dx*dx + dz*dz)
          }
        }
      }
    })
    const edge = 6 + (wide ? RACE_EXTRA : 0)
    distance.forEach((d, i) => {
      assert.ok(d >= edge ** 2 && d < (edge + 1) ** 2, `道幅の半分${edge}、位置${i}、最短距離${Math.sqrt(d)}`)
    })
    return distance
  }
  const solo = scan(false)
  scan(true)
  assert.deepEqual(scan(false), solo)
})
