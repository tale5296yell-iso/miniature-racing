import test from 'node:test'
import assert from 'node:assert/strict'
import { pose, chase, EDGE, RACE_EXTRA, route, selectCourse } from '../src/drive.js'
import { createWorld } from '../src/world.js'

test('拡幅時も内側の芝がカーブの中心を越えて裏返らない', () => {
  const world = createWorld(pose, false)
  const verges = world.children.filter(mesh => mesh.geometry?.name === 'verge')
  assert.ok(verges.length > 0)
  for (const wide of [true, false]) {
    world.userData.setWide(wide)
    for (const { geometry } of verges) {
      const p = geometry.attributes.position
      const indices = geometry.index.array
      // 法線は初期化時の値なので、道幅変更後の実座標から三角形の向きを求める。
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i+1], c = indices[i+2]
        const y = (p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))
          - (p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a))
        assert.ok(y > 0)
      }
    }
  }
})

test('レースの左右両端で車体を振っても、石橋の開口に車体から追走カメラまでが収まる', t => {
  t.after(() => selectCourse(false))
  for (const reverse of [false, true]) {
    selectCourse(reverse)
    const mid = pose(route.bridge)
    const sin = Math.sin(mid.yaw), cos = Math.cos(mid.yaw)
    const limit = EDGE + RACE_EXTRA
    for (const side of [-limit, limit]) for (const heading of [-.32, 0, .32]) {
      for (let d = -3; d <= 11; d += .1) {
        const s = route.bridge + d
        const car = pose(s, side), camera = chase(s, side, heading)
        for (let i = 0; i <= 20; i++) {
          const f = i / 20
          const x = car.x + (camera.x - car.x)*f - mid.x
          const z = car.z + (camera.z - car.z)*f - mid.z
          if (Math.abs(x*sin + z*cos) > 2.05) continue
          // 路面から高さ1の車体中心と高さ2.69のカメラを結ぶ。楕円の内側に余裕を保つ。
          const opening = (9 + RACE_EXTRA) * Math.sqrt(1 - (1.69*f / 4.2)**2)
          assert.ok(Math.abs(x*cos - z*sin) < opening - .3)
        }
      }
    }
  }
})
