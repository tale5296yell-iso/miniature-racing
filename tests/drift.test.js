import test from 'node:test'
import assert from 'node:assert/strict'
import { drive, PROFILES, LAST_HAIRPIN, pose } from '../src/drive.js'
import { settle, createDrift, HZ } from '../src/handling.js'
import { stickValue } from '../src/stick.js'
import { control, radioControl } from './line.js'

const deg=Math.PI/180
test('直線壁に対する姿勢の復元は指定時刻で角度が1割。符号が反転しない',()=>{
  for(const duration of [.55,.75])for(const angle of [-55,-8,8,55]){
    let p=angle*deg, rate=0
    for(let i=0;i<duration*HZ;i++){
      const previous=p
      ;[p,rate]=settle(p,rate,0,duration)
      assert.ok(previous*p>=0 && Math.abs(p)<Math.abs(previous))
    }
    assert.ok(Math.abs(p/(angle*deg)-.1)<.001)
  }
})
test('速度が壁に沿っても車体とカメラは急に回らない。手放しで現行、A、Bの順に戻る',()=>{
  for(const profile of PROFILES){
    const angles=[]
    for(const wallTime of [0,.55,.75]){
      const f=drive(true,profile,{wallTime})
      let p=f(0),old
      for(let i=1;i<300&&!p.hits;i++) {old=p;p=f(i/HZ)}
      assert.equal(p.hits,1)
      const world=(x,yaw)=>yaw-pose(x.s).yaw
      if(wallTime){
        assert.ok(Math.abs(p.heading)<1e-6)
        assert.ok(Math.abs(world(p,p.heading+p.slip)-world(old,old.heading+old.slip))<.03)
        assert.ok(Math.abs(world(p,p.cameraHeading)-world(old,old.cameraHeading))<.03)
      }
      const later=f(p.time+.2)
      angles.push(Math.abs(later.heading+later.slip))
      assert.equal(later.hits,1)
    }
    assert.ok(angles[0]<deg && angles[1]>10*deg && angles[2]>angles[1])
  }
})
test('浅くこすった直後は視点が車体より先に戻りすぎない。左右と3速度で確認',()=>{
  for(const profile of PROFILES)for(const wallTime of [.55,.75])for(const input of [0,.1,.3]){
    const tick=drive(true,profile,{wallTime})
    let p=tick(0)
    for(let i=1;i<=330&&!p.hits;i++) p=tick(i/HZ,input,false,true)
    assert.equal(p.hits,1)
    assert.equal(Math.sign(p.side),input===.3 ? 1 : -1)
    const hit=p
    let peak=0, gap=0
    for(let i=1;i<=42;i++){
      const prev=p
      p=tick(hit.time+i/HZ)
      const road=pose(p.s).yaw-pose(prev.s).yaw
      peak=Math.max(peak,Math.abs(p.cameraHeading-prev.cameraHeading-road)*HZ)
      gap=Math.max(gap,Math.abs(p.cameraHeading-p.heading-p.slip))
    }
    assert.ok(peak<65*deg)
    assert.ok(gap<(wallTime===.55 ? 1 : 2.5)*deg)
  }
})

test('石橋で左壁からすぐ切り返すときは視点の追従を遅らせない',()=>{
  for(const profile of PROFILES)for(const wallTime of [.55,.75]){
    const tick=drive(true,profile,{wallTime})
    let hit=tick(0)
    for(let i=1;i<=240&&!hit.hits;i++) hit=tick(i/HZ)
    assert.equal(hit.hits,1)
    for(let i=1;i<=42;i++){
      const p=tick(hit.time+i/HZ,1,false,true)
      assert.ok(Math.abs(p.heading+p.slip-p.cameraHeading)<4*deg)
    }
  }
})

test('石橋の浅い接触と次の深い接触でv2の減速量と再加速を保つ',()=>{
  const tick=drive(true)
  assert.ok(Math.abs(tick(1.65).speed-20.58936)<.00001)
  assert.equal(tick(1.85).speed,PROFILES[0].max)
  // 壁を沿う距離で到着時刻は変わるので、次の衝突の瞬間を起点にする。
  let hit=tick(3.9)
  for(let i=1;i<=60 && hit.hits<2;i++) hit=tick(3.9+i/HZ)
  assert.equal(hit.hits,2)
  assert.equal(hit.speed,PROFILES[0].max*.58)
  assert.equal(tick(hit.time+.17).speed,hit.speed)
  assert.ok(tick(hit.time+.19).speed>hit.speed)
  assert.equal(tick(hit.time+.65).speed,PROFILES[0].max)
})

test('両設定とも押し付けると鼻先が壁を向く。逆に切ると待たずに反応',()=>{
  for(const wallTime of [.55,.75])for(const profile of PROFILES)for(const side of [-1,1]){
    const f=drive(true,profile,{wallTime})
    const p=f(2.1,side)
    assert.ok((p.heading+p.slip)*side>5*deg && (p.heading+p.slip)*side<13*deg)
    const next=f(2.1+1/HZ,-side)
    assert.ok(next.steer*side<0)
    const exit=f(2.55,-side)
    assert.ok((p.side-exit.side)*side>1)
  }
})

test('開始は速度補正前の入力、20刻みの保持、ブレーキ先行は9刻みまで',()=>{
  for(const profile of PROFILES) for(const analog of [false,true]){
    for (const ahead of [0,9,10]) {
      const f=drive(true,profile)
      f(1.1)
      f(1.1+ahead/HZ,0,true,analog)
      const dir=analog ? stickValue(32) : 1
      assert.equal(f(1.1+(ahead+19)/HZ,dir,true,analog).drifting,false)
      assert.equal(f(1.1+(ahead+20)/HZ,dir,true,analog).drifting,ahead<=9)
    }
    for(const [start,demand,expected] of [[.78,1,false],[.8,1,true],[1.1,stickValue(31),false]]){
      const f=drive(true,profile)
      f(start)
      assert.equal(f(start+.2,demand,true,analog).drifting,expected)
    }
  }
})

test('短い制動・直線での連打・左右交互入力・ドリフトオフで加速を与えない',()=>{
  for(const mode of ['tap','straight','alternate','off']){
    const f=drive(true,PROFILES[0],{drift:mode!=='off'})
    f(1.1)
    for(let i=1;i<=240;i++){
      const sign=i%24<12 ? 1 : -1
      const p=f(1.1+i/HZ,mode==='straight'?0:mode==='alternate'?sign:1,mode==='off'||mode==='alternate'||i%18<10,true)
      assert.ok(!p.drifting && !p.ready && !p.boost && !p.boosts && !p.puffs.length)
    }
  }
})
test('同じ操舵で進路が変わる。切り戻すと後輪が収まり、直進中に車体だけが戻る',()=>{
  const f=drive(true), straight=drive(true,PROFILES[0],{drift:false})
  const counter=drive(true)
  for(const tick of [f,straight,counter]) tick(1.1)
  const p=f(1.8,1,true,true), q=straight(1.8,1,true,true)
  counter(1.65,1,true,true)
  const r=counter(1.8,-1,true,true)
  assert.ok(p.drifting && p.slip>12*deg && p.slip<=28*deg)
  assert.ok(Math.abs(p.heading-q.heading)>.01 && Math.abs(p.side-q.side)>.05)
  assert.ok(Math.abs(r.slip)<p.slip && !r.ready)
  assert.ok(p.puffs.length>0 && p.tracks.length>1)
  const exit=f(2)
  assert.equal(exit.hits,0)
  assert.ok(Math.abs(exit.slip)<.14*p.slip)
  assert.ok(Math.abs(pose(p.s).yaw-p.heading-pose(exit.s).yaw+exit.heading)<1e-8)
  assert.equal(f(2.4).puffs.length,0)
})

function charged(){
  const d=createDrift(true)
  d.pedal(true,true)
  for(let i=0;i<61;i++){
    d.before(1,.3)
    d.after(.012,.3)
    if(i<60)assert.equal(d.state().ready,false)
  }
  assert.ok(d.state().ready)
  return d
}
test('横滑り時間と進行方向の旋回角がともに必要。反対向きの滑りや直進で失効',()=>{
  for(const [turn,slip] of [[.012,.13],[.005,.3]]){
    const d=createDrift(true)
    d.pedal(true,true)
    for(let i=0;i<80;i++){d.before(1,slip);d.after(turn,slip)}
    assert.equal(d.state().ready,false)
  }
  const d=charged()
  d.after(-.01,.25)
  assert.ok(d.state().ready)
  d.after(-.01,-.01)
  assert.ok(!d.state().ready)
  const idle=charged()
  for(let i=0;i<18;i++)idle.after(0,.18)
  assert.ok(!idle.state().ready)
})
test('加速待ち・滑走中・加速中の取消、同刻の再制動、待機切れを区別する',()=>{
  for(const cancel of ['before','waiting','brake','timeout','boost']){
    const d=charged()
    if(cancel==='before')d.cancel()
    d.pedal(false,false)
    if(cancel==='brake'){
      d.pedal(true,true)
      d.pedal(false,false)
    }
    if(cancel==='waiting')d.cancel()
    if(cancel==='timeout')for(let i=0;i<30;i++)d.before(0,.28)
    if(cancel==='boost'){
      d.before(0,.10)
      d.after(0,.10)
      assert.ok(d.boosting)
      d.cancel()
    }
    d.before(0,0)
    assert.equal(d.boosting,false)
    assert.equal(d.state().boosts,cancel==='boost'?1:0)
  }
})
test('壁に当たると成立済みの加速も失効し、押したままでは再開しない',()=>{
  const f=drive(true)
  f(1.1)
  assert.ok(f(1.9,1,true,true).ready)
  const impact=f(2.3,1,true,true)
  assert.ok(impact.hits && !impact.ready && !impact.drifting)
  assert.equal(f(3).boosts,0)
})

function radio(profile,drift,hz){
  const f=drive(true,profile,{drift})
  let p=f(0),c,entry,exit,start,peak=0,boost=0,smoke=0
  for(let i=0;i<50*hz && !p.finished;i++){
    if(i%(hz/10)===0)c=radioControl(p,profile)
    p=f((i+1)/hz,stickValue(c.dx),c.brake,true)
    if (p.s>=LAST_HAIRPIN-15)entry??=p.time
    if (p.s>=LAST_HAIRPIN+16*Math.PI+14)exit??=p.time
    if (p.boost){start??=p.time;boost++}
    smoke=Math.max(smoke,p.puffs.length)
    peak=Math.max(peak,p.speed)
  }
  assert.ok(p.finished && !p.hits)
  return {p,peak,boost,smoke,boostDuration:p.boostDuration,start,section:exit-entry}
}

test('3速度でマグ前後を無接触で短縮。加速は0.70秒、上限は118%、30/60/120Hzで同じゴール',()=>{
  for(const profile of PROFILES){
    const normal=radio(profile,false,HZ)
    const slide=radio(profile,true,HZ)
    assert.equal(slide.boostDuration, .70)
    assert.equal(slide.boost,Math.min(84,Math.round((slide.p.time-slide.start)*HZ)))
    assert.equal(slide.p.boosts,1)
    assert.equal(slide.peak,profile.max*1.18)
    assert.equal(slide.smoke,12)
    assert.ok(slide.section<normal.section)
    for (const hz of [30,60]) assert.deepEqual(radio(profile,true,hz).p,slide.p)
  }
})

test('加速待ち中にブレーキを押し直した場合と発動の刻みで接触した場合は回数を増やさない',()=>{
  for(const brake of [true,false]){
    const f=drive(true)
    f(117/HZ)
    assert.ok(f(207/HZ,1,true,true).ready)
    assert.equal(f(208/HZ,1,false,true).boost,false)
    const exit=f(219/HZ,1,brake,true)
    assert.equal(exit.boosts,0)
    assert.equal(exit.boost,false)
    if(!brake)assert.equal(exit.hits,1)
  }
})

test('通常旋回は微調整で速度を保ち、深く切るほど減速し、手を離すと回復する',()=>{
  for(const profile of PROFILES){
    const speeds=[.25,.65,1].map(input=>{
      const tick=drive(true,profile)
      tick(.9)
      const p=tick(1.30,input,false,true)
      assert.equal(p.hits,0)
      assert.equal(p.cornering,input>.25)
      if(input>.25){
        const exit=tick(1.6)
        assert.equal(exit.hits,0)
        assert.equal(exit.speed,profile.max)
        assert.equal(exit.cornering,false)
      }
      return p.speed/profile.max
    })
    assert.equal(speeds[0],1)
    assert.ok(speeds[1]<1 && speeds[1]>speeds[2])
    assert.ok(Math.abs(speeds[2]-.79)<1e-6)
  }
})

test('同じ進入から最終ヘアピンでドリフトと立ち上がり加速を決めると制動なしより速い',()=>{
  for(const profile of PROFILES){
    const run=drift=>{
      const tick=drive(true,profile)
      let p=tick(0)
      for(let i=1;!p.finished && i<=600;i++){
        const flat=!drift && p.s>LAST_HAIRPIN-20
        const {dx,brake}=flat?control(p,profile):radioControl(p,profile)
        p=tick(i/10,stickValue(dx),!flat && brake,true)
      }
      assert.ok(p.finished && !p.hits)
      assert.equal(p.boosts,drift?1:0)
      return p.time
    }
    assert.ok(run(false)-run(true)>.15)
  }
})
