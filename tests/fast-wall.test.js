import test from 'node:test'
import assert from 'node:assert/strict'
import {drive,pose,PROFILES,selectCourse} from '../src/drive.js'
import {HZ} from '../src/handling.js'
import {createRace} from '../src/race.js'

const profile=PROFILES[2]

// 静止から実際に加速して接触させ、車体の向きと横移動を固定刻みで追う。
function contact(reverse,start,input,{race=false,dash=false,drift=false}={}){
  selectCourse(reverse)
  // ダッシュの検査は先行車に当たる前に壁へ到達する「やさしい」を使う。
  const field=race ? createRace(4,profile,1,dash ? 0 : 1) : undefined
  const tick=drive(true,profile,{field})
  let hit=tick(start/HZ),before
  if(dash)tick.dash()
  for(let i=start+1;i<=4*HZ && !hit.hits;i++){
    before=hit
    hit=tick(i/HZ,input,drift,true)
  }
  assert.equal(hit.hits,1)
  assert.equal(Math.sign(hit.side),Math.sign(input))
  return {tick,hit,before}
}

function follow({tick,hit},input){
  let p=hit,away=0,turn=0
  for(let i=1;i<=.4*HZ;i++){
    const old=p
    p=tick(hit.time+i/HZ,input,false,true)
    assert.equal(p.hits,1)
    assert.ok(p.s>old.s && p.distance>old.distance)
    away=Math.max(away,Math.sign(hit.side)*(hit.side-p.side))
    const road=pose(p.s).yaw-pose(old.s).yaw
    turn=Math.max(turn,Math.abs(p.heading+p.slip-old.heading-old.slip-road)*HZ)
  }
  return {away,turn}
}

test('150ccで内壁を浅くこすっても中央まで跳ねない。手放し・継続・逆舵を順逆で確認',()=>{
  for(const [reverse,start,input,race] of [[false,80,.2,false],[true,140,-.05,false],[false,103,.31,true]]){
    for(const exit of [0,input,-Math.sign(input)]){
      const run=contact(reverse,start,input,{race})
      assert.equal(run.before.speed,profile.max)
      assert.ok(run.hit.speed>profile.max*.95)
      const {away}=follow(run,exit)
      if(exit*input<0)assert.ok(away>4)
      else assert.ok(away<.8)
    }
  }
})

test('150ccのダッシュ中に深く当たると回頭は緩やかに、減速は一度だけ。手放しで再加速',()=>{
  for(const reverse of [false,true])for(const exit of [0,-1]){
    const run=contact(reverse,37,-1,{race:true,dash:true})
    const {before,hit,tick}=run
    assert.ok(before.dashTime>=0 && hit.dashTime<0)
    assert.equal(before.speed,profile.max*1.16)
    assert.ok(Math.abs(hit.speed-before.speed*.58)<1e-8)
    const {turn,away}=follow(run,exit)
    assert.ok(turn<1.9 && away<.2)
    if(!exit)assert.equal(tick(hit.time+.7).speed,profile.max)
  }
})

test('150ccで横滑り中に壁に当たっても車体が急旋回せず、ドリフト加速は失効',()=>{
  for(const reverse of [false,true]){
    const input=reverse ? -1 : 1
    const run=contact(reverse,HZ,input,{drift:true})
    assert.ok(run.before.drifting && Math.abs(run.before.slip)>.15)
    assert.ok(!run.hit.drifting && !run.hit.ready)
    assert.equal(run.hit.speed,run.before.speed*.75)
    const {turn,away}=follow(run,0)
    assert.ok(turn<2.2 && away<.2)
    const exit=run.tick(run.hit.time+.7)
    assert.equal(exit.boosts,0)
    assert.equal(exit.speed,profile.max)
  }
})
