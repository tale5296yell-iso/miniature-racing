import test from 'node:test'
import assert from 'node:assert/strict'
import { Raycaster, Vector3 } from 'three'
import { createRoad } from '../src/road.js'
import { EDGE, HAIRPIN, U_TURN, LAST_HAIRPIN, LENGTH, pose, RACE_EXTRA } from '../src/drive.js'

test('単独とレースを切り替えても、石橋・急カーブ・ゴールの柵が走れる幅と揃う', () => {
  const road = createRoad(pose)
  for (const wide of [false, true, false]) {
    road.userData.setWide(wide)
    road.updateMatrixWorld(true)
    const meshes = []
    road.traverseVisible(o => { if (o.isMesh) meshes.push(o) })
    // 白線と市松模様を避け、周回の継ぎ目の前後で舗装が重複・欠落していないことを確かめる。
    for (const s of [LENGTH - .93, LENGTH + .93]) {
      const p = pose(s, 1.67)
      const ray = new Raycaster(new Vector3(p.x, 2, p.z), new Vector3(0, -1, 0))
      const floor = ray.intersectObjects(meshes, false)
      assert.equal(floor.length, 1)
      assert.ok(Math.abs(floor[0].point.y) < 1e-6)
    }
    // スタート時に画面の上端にゲートの下辺が帯状に映り込まない。
    const top = 49 * Math.PI / 360 - .13
    const ray = new Raycaster(new Vector3(0, 2.69, 7.5), new Vector3(0, Math.sin(top), -Math.cos(top)), 0, 10)
    assert.equal(ray.intersectObjects(meshes, false).length, 0)
    const limit = EDGE + (wide ? RACE_EXTRA : 0)
    for (const s of [29.5, HAIRPIN + 10, U_TURN + 10, LAST_HAIRPIN + 10, LENGTH - .1, LENGTH, LENGTH + .1]) {
      const p = pose(s)
      for (const side of [-1, 1]) {
        // 中心から左右に光線を飛ばし、最初の障害物（柵や支柱）までの距離を測る。
        const direction = new Vector3(side * Math.cos(p.yaw), 0, -side * Math.sin(p.yaw))
        const ray = new Raycaster(new Vector3(p.x, .52, p.z), direction)
        const [hit] = ray.intersectObjects(meshes, false)
        assert.ok(hit && hit.distance > limit + 1.7 && hit.distance < limit + 2, String(s))
      }
    }
  }
})
