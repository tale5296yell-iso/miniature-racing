import test from 'node:test'
import { control } from './line.js'
import { stickValue } from '../src/stick.js'
import assert from 'node:assert/strict'
import { drive, EDGE, pose, chase, stats, LENGTH, MAX_SPEED, PROFILES, curvature } from '../src/drive.js'

function close(a,b) {
  assert.ok(Math.abs(a-b) < 1e-8, a + ' ≠ ' + b)
}
test('各設定で自動は横加速度の限界を守り、46秒以内に一度だけゴールする', () => {
  for (const profile of PROFILES) {
    const tick = drive(false,profile)
    let p = tick(0)
    assert.equal(p.speed,0)
    assert.equal(tick(1.11).speed,profile.max)
    for (let i=134; i<=120*46 && !p.finished; i++) {
      p=tick(i/120)
      const k = Math.abs((pose(p.s).yaw-pose(p.s+.001).yaw)/.001)
      assert.ok(p.speed**2*k <= profile.grip+1e-6)
      assert.equal(p.hits,0)
      assert.equal(p.finished,p.s===LENGTH)
    }
    assert.ok(p.finished && p.time>LENGTH/profile.max && p.time<=46)
    assert.deepEqual(tick(115),p)
  }
})
test('同じ操作なら30、60、120Hzで同じ車の向きと位置になる', () => {
  function trip(hz) {
    const tick = drive(true)
    let car
    for (let i=1;i<=hz*3;i++) {
      car=tick(i/hz,i<=hz/2 ? 1 : i<=hz ? -1 : 0,i>hz&&i<=1.5*hz)
    }
    return car
  }
  assert.deepEqual(trip(30),trip(60))
  assert.deepEqual(trip(60),trip(120))
})
test('同時押しで減速し、離すとその場で中立に戻り再加速する', () => {
  const tick = drive(true)
  assert.equal(tick(1.1).speed,MAX_SPEED)
  const p=tick(1.15,-1,true)
  assert.ok(p.speed<MAX_SPEED && p.steer<0 && p.braking)
  assert.equal(tick(1.16).steer,0)
  assert.equal(tick(1.3).speed,MAX_SPEED)
})

test('無操作では最初の左壁まで世界座標で直進し、壁に触れても進み続ける', () => {
  for (const profile of PROFILES) {
    const tick=drive(true,profile)
    let p=tick(0)
    for(let i=1;i<=120*2;i++) {
      p=tick(i/120)
      if (p.hits) break
      const car=pose(p.s,p.side)
      close(car.yaw-p.heading,0)
      close(car.x,0)
      close(car.z,-p.distance)
    }
    assert.ok(p.s>22 && p.s<25 && p.side<0 && p.hits===1)
    const slide=tick(p.time+.2)
    assert.ok(slide.s>p.s+3 && slide.distance>p.distance+3 && slide.speed>0)
  }
})

test('カーブで離した瞬間の向きで直進する。制動中も中央や道路の向きへ補正しない', () => {
  for (const profile of PROFILES) for (const brake of [false,true]) {
    const tick=drive(true,profile)
    const from=tick(1.25,.26,false,true)
    const start=pose(from.s,from.side), yaw=start.yaw-from.heading
    assert.ok(Math.abs(yaw)>.15 && Math.abs(from.heading)>.02)
    for(let i=1;i<=35;i++) {
      const p=tick(1.25+i/120,0,brake,true)
      const car=pose(p.s,p.side)
      assert.equal(p.hits,0)
      close(p.steer,0)
      close(car.yaw-p.heading,yaw)
      close(car.x,start.x-(p.distance-from.distance)*Math.sin(yaw))
      close(car.z,start.z-(p.distance-from.distance)*Math.cos(yaw))
    }
  }
})

test('弧長が連続し、全区間で左右の幅が一定', () => {
  for (let i=-50; i<=(LENGTH+30)*10; i++) {
    const p = pose(i/10), q = pose(i/10+.001), edge = pose(i/10,EDGE)
    close(Math.hypot(p.x-q.x,p.z-q.z),.001)
    close(Math.hypot(edge.x-p.x,edge.z-p.z),EDGE)
  }
})
test('車が左右に向いて橋を通るときもカメラが開口を外れない', () => {
  const c = pose(29.5)
  for (const side of [EDGE,-EDGE]) for (const heading of [-.32,0,.32]) {
    for (let i=200; i<=420; i++) {
      const car = pose(i/10,side), cam = chase(i/10,side,heading)
      for (let t=0; t<=1.001; t+=.05) {
        const x = car.x + (cam.x-car.x)*t - c.x
        const z = car.z + (cam.z-car.z)*t - c.z
        const along = x*Math.sin(c.yaw)+z*Math.cos(c.yaw)
        // 楕円アーチのカメラ高さでの半幅は約8.2。
        if (Math.abs(along)<2) assert.ok(Math.abs(x*Math.cos(c.yaw)-z*Math.sin(c.yaw))<8)
      }
    }
  }
})
test('遅いフレームを除外しない', () => {
  const result = stats([...Array(18).fill(16), 35, 95])
  assert.equal(result.slow,2)
  assert.equal(result.p95,35)
  assert.equal(result.worst,95)
  close(result.fps,20000/418)
})
test('33.3ミリ秒ちょうどの計測誤差を数えない', () => {
  const frames = Array.from({length:30},(_,i)=>((i+1)*333)/10-(i*333)/10)
  assert.equal(stats(frames).slow,0)
  assert.equal(stats([33.301]).slow,1)
})
test('路肩で切り返す瞬間をまたいでも横移動量が一致', () => {
  const reverse = hz => {
    const tick = drive(true)
    for(let i=1;i<4*hz;i++) tick(i/hz,i<=hz*3?1:-1)
    return tick(4,-1).side
  }
  close(reverse(30),reverse(60))
  close(reverse(60),reverse(120))
})

test('全速度で制動すれば旋回半径を約半分にできる', () => {
  for (const profile of PROFILES) {
    const tick=drive(true,profile)
    const max=tick(1.1).speed
    const tap=tick(1.3,.2,true,true).speed
    const slow=tick(1.5,.2,true,true).speed
    close(max,profile.max)
    close(tap,max*.856)
    close(slow,max*.74)
    close(1/curvature(max,1,profile),20)
    close(1/curvature(slow,1,profile),10.952)
  }
})

test('カーブ内側の路肩でも後輪が画面下に切れない距離を保つ', () => {
  for (const side of [-EDGE,0,EDGE]) {
    for (let i=0;i<=LENGTH*10;i++) {
      const car=pose(i/10,side), camera=chase(i/10,side)
      const distance=Math.hypot(camera.x-car.x,camera.z-car.z)
      assert.ok(distance>=7.5-1e-8)
      // 車体中心から半径2.2内の接地点を固定した縦画角でも収める。
      assert.ok(Math.atan2(2.7,distance-2.2)<.13+49*Math.PI/360)
    }
  }
})

test('発進直後の強い接触は一度だけ速度を7〜8割に落とし、押し続けても進み、切り返せる', () => {
  for (const profile of PROFILES) for (const dir of [-1,1]) {
    const tick=drive(true,profile)
    let p=tick(0), prev
    for (let i=1;i<150 && !p.hits;i++) {
      prev=p
      p=tick(i/120,dir)
    }
    assert.equal(p.hits,1)
    assert.equal(Math.sign(p.side),dir)
    assert.ok(p.speed>=prev.speed*.7 && p.speed<=prev.speed*.8)
    // 衝突までは斜めに進むので、実移動量とコース上の前進量を分ける。
    assert.ok(p.s-prev.s>=prev.speed*.55/120 && p.distance-prev.distance>=prev.speed*.70/120)
    const first=p
    for (let i=1;i<=60;i++) {
      prev=p
      p=tick(first.time+i/120,dir)
      assert.equal(p.hits,1)
      assert.ok(p.speed>=first.speed-1e-8 && p.distance>prev.distance && p.s>prev.s)
      const camera=chase(p.s,p.side,p.cameraHeading)
      const before=chase(prev.s,prev.side,prev.cameraHeading)
      assert.ok(Math.abs(camera.yaw-before.yaw)<.03)
    }
    assert.ok(tick(p.time+1/120,-dir).steer*dir<0)
    const exit=tick(p.time+.5,-dir)
    assert.ok(exit.s>p.s && dir*exit.side<dir*p.side-.5 && exit.hits===1)
  }
})

test('最高速で深く当たると一度だけ減速。向きが跳ねず、手放しなら再加速し逆舵なら離れる', () => {
  for(const profile of PROFILES) for(const dir of [-1,1]) for(const exit of [0,dir,-dir]){
    const tick=drive(true,profile)
    let p=tick(dir===1 ? 1.25 : 1.1)
    for(let i=0;i<180 && !p.hits;i++) p=tick(p.time+1/120,dir,false,true)
    assert.equal(p.hits,1)
    assert.equal(Math.sign(p.side),dir)
    const hit=p
    const retained=p.speed/profile.max
    if(dir===1) close(retained,.58)
    else assert.ok(retained>=.58 && retained<.68)
    // 0.4秒以降は、手放しでも次のカーブに再接触したり、逆舵で対岸まで届いたりする。
    for(let i=1;i<=48;i++){
      const prev=p
      p=tick(hit.time+i/120,exit,false,true)
      assert.ok(p.s>prev.s && p.distance>prev.distance)
      assert.equal(p.hits,1)
      if(i<=16) close(p.speed,hit.speed)
      if(dir===1 && i<=36 && exit!==-dir){
        const road=pose(p.s).yaw-pose(prev.s).yaw
        const cam=p.cameraHeading-prev.cameraHeading-road
        const body=p.heading+p.slip-prev.heading-prev.slip-road
        assert.ok(Math.abs(cam)*120<=2 && Math.abs(body)*120<=2.16)
      }
      if(i===1 && exit===-dir) assert.ok(p.steer*dir<0)
    }
    assert.ok(p.speed>hit.speed)
    if(exit===0) close(tick(hit.time+.7).speed,profile.max)
    if(exit===-dir) assert.ok((hit.side-p.side)*dir>1)
  }
})

test('限界速度で強く当たっても、切り返して最高速に戻れば次のドリフトを開始できる',()=>{
  const tick=drive(true,PROFILES[2])
  let hit=tick(1.25)
  for(let i=0;i<180 && !hit.hits;i++) hit=tick(hit.time+1/120,1,false,true)
  assert.equal(hit.hits,1)
  tick(hit.time+.27,-1,false,true)
  const clear=tick(hit.time+.78)
  close(clear.speed,PROFILES[2].max)
  assert.ok(Math.abs(clear.side)<.2)
  const next=tick(hit.time+1.55,1,true,true)
  assert.equal(next.hits,1)
  assert.ok(next.drifting && next.ready)
})

test('左右の浅い接触なら車速の95%以上を保ち、実際に滑って進む', () => {
  // 最初の右カーブで、緩く切れば左の外壁、少し深く切れば右の内壁に触れる。
  for(const profile of PROFILES) for (const [steer,wall] of [[.1,-1],[.3,1]]) {
    const tick=drive(true,profile)
    let p=tick(0),prev
    for(let i=1;i<=330 && !p.hits;i++){
      prev=p
      p=tick(i/120,steer,false,true)
    }
    assert.equal(p.hits,1)
    assert.equal(Math.sign(p.side),wall)
    assert.ok(p.speed>=prev.speed*.95)
    const slide=tick(p.time+.125)
    close(slide.speed,profile.max)
    assert.ok(slide.s>p.s+2 && slide.distance>p.distance+2)
  }
})

test('浅い接触では湾曲した左右の壁に沿う。切り返すと離れ、補正は続かない',()=>{
  for(const profile of PROFILES) for(const input of [.1,.4]){
    const tick=drive(true,profile)
    let hit=tick(0)
    for(let i=1;i<=330 && !hit.hits;i++) hit=tick(i/120,input,false,true)
    const sign=Math.sign(hit.side)
    assert.equal(hit.hits,1)
    assert.equal(sign,input===.1 ? -1 : 1)
    const glide=tick(hit.time+.4)
    assert.equal(glide.hits,1)
    assert.ok((hit.side-glide.side)*sign<.4)
    assert.ok(glide.s>hit.s+7)
    assert.ok(glide.speed>=profile.max*.95)
    const free=tick(hit.time+.62)
    const next=tick(hit.time+.68)
    close(pose(free.s).yaw-free.heading,pose(next.s).yaw-next.heading)
    const reverse=drive(true,profile)
    reverse(hit.time,input,false,true)
    assert.ok(reverse(hit.time+1/120,-sign,false,true).steer*sign<0)
    assert.ok((hit.side-reverse(hit.time+.4,-sign,false,true).side)*sign>1)
  }
})

test('周回の境目でカメラと路面が連続し、レース幅でも別区間の柵が重ならない', () => {
  assert.ok(LENGTH>950 && LENGTH<952)
  for(const side of [-9,0,9])for(const s of [-.1,0,.1,29.5,LENGTH-1]) {
    const a=pose(s,side),b=pose(s+LENGTH,side)
    close(a.x,b.x)
    close(a.z,b.z)
    close(a.yaw-b.yaw,2*Math.PI)
    close(chase(s,side).x,chase(s+LENGTH,side).x)
    close(chase(s,side).z,chase(s+LENGTH,side).z)
  }
  const centers = Array.from({length:Math.ceil(LENGTH)},(_,i)=>pose(i))
  for (const [i,p] of centers.entries()) {
    for (let j=i+25; j<centers.length && j-i<LENGTH-25; j++) {
      const q=centers[j]
      assert.ok((p.x-q.x)**2+(p.z-q.z)**2>19.2**2)
    }
  }
})

test('全設定で旧最速10.6の2倍以上。静止から1.1秒で到達', () => {
  assert.equal(EDGE,4.5)
  assert.deepEqual(PROFILES.map(p=>p.max),[22,25,28])
  for (const profile of PROFILES) {
    const tick=drive(true,profile)
    assert.ok(profile.max>=2*10.6)
    close(tick(.55).speed,profile.max*.5)
    close(tick(1.1).speed,profile.max)
  }
})

test('現行モードは石橋下で左壁と平行になっても接触時間が途切れず、摩擦が一定になる', () => {
  const tick=drive(true,PROFILES[0],{wallTime:0})
  const entry=tick(2)
  const exit=tick(2.175)
  close(entry.side,-EDGE)
  close(exit.side,-EDGE)
  assert.ok(entry.speed>exit.speed)
  close(exit.speed,.8*MAX_SPEED)
  assert.equal(exit.hits,1)
})

test('左右の壁に押し付けても途中で失速や逆走をせず、自分でラインを選ぶ方が速い', () => {
  for (const profile of PROFILES) {
    const clean=drive(true,profile)
    let goal=clean(0)
    for (let n=1;n<=250 && !goal.finished;n++) {
      const {dx,brake}=control(goal,profile)
      goal=clean(n/5,stickValue(dx),brake,true)
    }
    assert.ok(goal.finished && !goal.hits)
    for (const dir of [-1,0,1]) {
      const tick=drive(true,profile)
      let p=tick(0)
      let lastHardHit=-Infinity
      for (let i=1;i<=60*120 && !p.finished;i++) {
        const prev=p
        p=tick(i/120,dir)
        assert.ok(p.speed>0 && p.s>prev.s && p.distance>prev.distance)
        assert.ok(Math.abs(p.side)<=EDGE)
        if(p.hits>prev.hits && (prev.speed>profile.max*.82 || prev.cornering)) lastHardHit=i
        // 高速衝突の直後だけ従来の下限を下回れる。0.31秒以内に復帰する。
        const floor=i-lastHardHit<37 ? .58 : .69
        if (i>150) assert.ok(p.speed>=profile.max*floor-1e-8 && p.distance-prev.distance>profile.max*.5/120)
      }
      assert.ok(p.finished && p.time>goal.time)
    }
  }
})

test('通常旋回と自動見本でドリフトの軌跡が出ない', () => {
  for (const manual of [true,false]) {
    const tick=drive(manual)
    tick(1.1)
    const p=tick(1.35,1)
    assert.equal(p.slip,0)
    assert.equal(p.tracks.length,0)
    assert.equal(p.puffs.length,0)
  }
})
