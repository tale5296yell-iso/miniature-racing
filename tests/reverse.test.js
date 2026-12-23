import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { Raycaster, Vector3 } from 'three'
import { drive, EDGE, LENGTH, pose, PROFILES, RACE_EXTRA, REVERSE_START,
  curvature, roadBend, route, selectCourse } from '../src/drive.js'
import { createRace } from '../src/race.js'
import { layout } from '../src/gimmicks.js'
import { createRoad } from '../src/road.js'
import { stickValue } from '../src/stick.js'
import { control } from './line.js'

afterEach(() => selectCourse(false))

test('逆走の中心線・両端・石橋は順走と重なり、向きと曲率は反転する', () => {
  const bridge = route.bridge
  const offsets = [0, EDGE, -EDGE, EDGE + RACE_EXTRA, -EDGE - RACE_EXTRA]
  // 区間境界では進行方向によって曲率が変わるので各区間の中で比べる。
  const samples = route.segments.filter(p => p.s >= 0 && p.s < LENGTH).map(p => {
    const s = (p.s + p.end) / 2
    return { s, k: roadBend(s), points: offsets.map(side => pose(s, side)) }
  })
  selectCourse(true)
  assert.equal(route.bridge, REVERSE_START - bridge)
  for (const { s, k, points } of samples) {
    const reverse = (REVERSE_START - s + LENGTH) % LENGTH
    for (const d of [reverse, reverse + LENGTH]) {
      assert.ok(roadBend(d) === -k)
      points.forEach((p, i) => {
        const q = pose(d, -offsets[i])
        assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 1e-8, String(s))
        assert.ok(Math.abs(Math.cos(p.yaw - q.yaw) + 1) < 1e-10)
      })
    }
  }
  // 逆走の発進線と順走の旧発進線の両方で、向きが一回転飛ばない。
  for (const s of [0, REVERSE_START, LENGTH, LENGTH + REVERSE_START, 2 * LENGTH]) {
    const a = pose(s - .1), b = pose(s + .1)
    assert.ok(Math.abs(a.yaw - b.yaw) < 1e-8)
    assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - .2) < 1e-8)
  }
})

test('同じ路面で正逆と道幅を切り替えても、ゲートは発進線にだけ立ち、柵は走行幅に合う', () => {
  const road = createRoad(pose)
  const starts = [pose(0), pose(REVERSE_START)]
  for (const [reverse, wide] of [[true, true], [true, false], [false, false], [true, true]]) {
    selectCourse(reverse)
    road.userData.setWide(wide)
    road.updateMatrixWorld(true)
    const meshes = []
    road.traverseVisible(o => { if (o.isMesh) meshes.push(o) })
    starts.forEach(({ x, z }, i) => {
      const ray = new Raycaster(new Vector3(x, 2, z), new Vector3(0, 1, 0), 0, 6)
      assert.equal(ray.intersectObjects(meshes, false).length > 0, i === Number(reverse))
    })
    const limit = EDGE + (wide ? RACE_EXTRA : 0)
    for (const s of [0, route.bridge, route.corners[0].s + 10]) {
      const { x, z, yaw } = pose(s)
      for (const side of [-1, 1]) {
        const direction = new Vector3(side * Math.cos(yaw), 0, -side * Math.sin(yaw))
        const ray = new Raycaster(new Vector3(x, .52, z), direction)
        const [hit] = ray.intersectObjects(meshes, false)
        assert.ok(hit && hit.distance > limit + 1.7 && hit.distance < limit + 2, String(s))
      }
    }
  }
})

test('逆走8台で強さに応じて集団のペースが上がり、手動操舵でも2周を走れる', () => {
  selectCourse(true)
  const base = PROFILES[0]
  const progress = [0, 1, 2].map(difficulty => {
    const tick = drive(true, base, { field: createRace(8, base, 2, difficulty) })
    let p = tick(0), distance
    for (let n = 1; n <= 750 && !p.finished; n++) {
      const { dx } = control(p, base)
      const s = p.s % LENGTH
      const brake = route.corners.some(c => s >= c.s - 8 && s < c.end - 5)
      p = tick(n / 5, stickValue(dx), brake, true)
      // 発進から同じ時間に、周回線をまたぐ集団の累積距離を比べる。
      if (n === 230) {
        assert.equal(p.rivals.length, 7)
        distance = p.rivals.reduce((sum, car) => sum + car.s, 0)
      }
    }
    assert.equal(p.s, 2 * LENGTH)
    assert.ok(p.finished && p.hits === 0)
    if(difficulty===0)assert.ok(p.rank<=3)
    if(difficulty===2)assert.ok(p.rank>3)
    return distance
  })
  assert.ok(progress[0] < progress[1] && progress[1] < progress[2])
})

test('単独の直線はカーブを含まず、折り返しは両方向ともマグの前で測る', () => {
  for(const reverse of [false,true]) {
    selectCourse(reverse)
    const {straight,mug}=route
    assert.ok(Math.abs(straight.end-straight.s-(reverse?89:112.714))<.001)
    for(let s=straight.s+.001;s<straight.end;s+=.1) assert.equal(Math.abs(roadBend(s)),0)
    assert.equal(roadBend(mug.s+.01),(reverse?1:-1)/16)
    assert.ok(Math.abs(mug.end-mug.s-16*Math.PI)<.001)
  }
})

test('順逆とも5周目まで道の位置・カーブ・進行方向と一周後の先読みが繰り返す',()=>{
  for(const reverse of [false,true]){
    selectCourse(reverse)
    for(let s=.125;s<LENGTH+15;s+=3){
      const p=pose(s,3)
      for(let i=1;i<5;i++){
        const d=s+i*LENGTH
        const q=pose(d,3)
        assert.ok(Math.hypot(q.x-p.x,q.z-p.z)<1e-8)
        assert.ok(Math.abs(q.yaw-p.yaw-(reverse?1:-1)*i*2*Math.PI)<1e-8)
        assert.equal(roadBend(d),roadBend(s))
      }
    }
  }
})

test('逆走でドリフト加速中にゼンマイテープを踏んでも弱い倍率で上書きしない',()=>{
  selectCourse(true)
  const profile=PROFILES[2], field=createRace(4,profile,1,0)
  const tick=drive(true,profile,{field}), {tapes}=layout(true,true)
  // 発進直後の混戦を避け、他車に触れずテープを踏む。
  const delay=.05
  let p=tick(delay),overlap=0
  for(let i=1;i<=169;i++){
    const s=p.s+14, offset=tapes.find(t=>Math.abs(t.s-s)<16)?.side ?? 0
    const car=pose(p.s,p.side), target=pose(s,offset), yaw=car.yaw-p.heading
    const x=target.x-car.x,z=target.z-car.z
    const turn=2*(x*Math.cos(yaw)-z*Math.sin(yaw))/(x*x+z*z)/curvature(p.speed,1,profile)
    const brake=route.bends.some(c=>Math.abs(c.k)>=.039 && c.end-c.s>15 && p.s>=c.s-4 && p.s<c.end-4)
    p=tick(delay+i/10,Math.max(-1,Math.min(1,turn)),brake,true)
    if(p.boost && p.items.tape){
      assert.equal(p.speed,profile.max*1.18)
      overlap++
    }
  }
  assert.ok(overlap>0 && p.contacts===0 && p.hits===0)
})
