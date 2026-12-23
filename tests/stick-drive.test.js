import test from 'node:test'
import assert from 'node:assert/strict'
import { drive, curvature, MAX_SPEED, PROFILES, LAST_HAIRPIN } from '../src/drive.js'
import { stickValue } from '../src/stick.js'
import { control } from './line.js'

function close(a,b) {
  assert.ok(Math.abs(a-b)<1e-8, a + ' ≠ ' + b)
}

test('通常旋回の減速中もスティックで現在の速度に対する曲率を調整できる', () => {
  for (const demand of [-1,-.75,-.5,0,.5,.75,1]) {
    const tick = drive(true)
    tick(1.1)
    const p = tick(1.3,demand,false,true)
    assert.equal(p.hits,0)
    if(demand)assert.ok(p.speed<MAX_SPEED)
    else assert.equal(p.speed,MAX_SPEED)
    close(curvature(p.speed,p.steer),curvature(p.speed,1)*demand)
    close(tick(p.time+1/120,0,false,true).steer,0)
  }
})

test('スティックを半分に保ったまま制動・再加速すると現速度に応じて前輪角が変わる', () => {
  for (const demand of [-.4125,.4125]) {
    const tick = drive(true)
    tick(1.1,.2,false,true)
    const fast = tick(1.3,demand,false,true)
    const slow = tick(1.7,demand,true,true)
    const recovering = tick(1.85,demand,false,true)
    for (const p of [fast,slow,recovering]) {
      assert.equal(p.hits,0)
      close(curvature(p.speed,p.steer),curvature(p.speed,1)*demand)
    }
    assert.ok(slow.speed<recovering.speed && recovering.speed<fast.speed)
    assert.ok(Math.abs(slow.steer)>Math.abs(recovering.steer))
    assert.ok(Math.abs(recovering.steer)>Math.abs(fast.steer))
  }
})

test('ボタン・キーは最大まで切れ、離した次の刻みで中立に戻る。自動走行は手動指示を無視する', () => {
  const tick = drive(true)
  tick(1.1)
  close(tick(1.3,1).steer,1)
  close(tick(1.3+1/120,0,true).steer,0)
  close(tick(1.5,-1,true).steer,-1)
  close(tick(1.5+1/120).steer,0)
  assert.deepEqual(drive()(35,-1,true,true),drive()(35))
})

function replay(hz,profile) {
  const tick = drive(true,profile)
  const samples = []
  let p = tick(0), input
  for (let i=0;i<60*hz;i++) {
    if (i%(hz/5)===0) input=control(p,profile)
    p=tick((i+1)/hz,stickValue(input.dx),input.brake,true)
    if (p.finished) return [...samples,p]
    if ((i+1)%(hz/30)===0) samples.push(p)
  }
  assert.fail(profile.name+' で完走できなかった。最終位置 '+p.s)
}

test('全設定でスティックとブレーキだけで無接触完走し、30、60、120Hzで途中経過も一致する', () => {
  for (const profile of PROFILES) {
    const reference = replay(120,profile)
    assert.equal(reference.at(-1).hits,0,profile.name)
    assert.deepEqual(replay(60,profile),reference)
    assert.deepEqual(replay(30,profile),reference)
  }
})

test('マグ前の左折り返しで同じ操舵のまま制動を省くと外壁に当たる', () => {
  const exit = LAST_HAIRPIN+16*Math.PI
  for (const profile of PROFILES) {
    const normal = drive(true,profile)
    const fast = drive(true,profile)
    let p = normal(0), q = fast(0)
    for (let i=1;i<=60*5 && p.s<exit;i++) {
      const {dx,brake} = control(p,profile)
      const direction = stickValue(dx)
      // マグ手前の直線までは同一入力。以降も指の位置と変更時刻はそろえる。
      const skip = p.s>=LAST_HAIRPIN-30
      p=normal(i/5,direction,brake,true)
      if (!q.hits) q=fast(i/5,direction,brake && !skip,true)
      if (!skip) assert.deepEqual(q,p)
    }
    assert.ok(p.s>=exit && p.hits===0,profile.name)
    assert.ok(q.hits>0 && q.s>LAST_HAIRPIN && q.s<exit && q.side>0,profile.name)
  }
})
