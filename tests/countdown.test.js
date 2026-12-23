import test from 'node:test'
import assert from 'node:assert/strict'
import {countdown} from '../src/start.js'
import {drive,PROFILES} from '../src/drive.js'
import {createRace} from '../src/race.js'

test('初回描画と途中のコマが遅れても各数字を1秒以上表示し、GO!から実時間で走る',()=>{
  const clock=countdown()
  assert.equal(clock.seconds(5000),null)
  for(const [ms,number] of [[8000,3],[8999,3],[12345,2],[13344,2],[14345,1],[15344,1]]){
    assert.equal(clock.frame(ms),-number)
    assert.equal(clock.seconds(ms+5000),null)
  }
  assert.equal(clock.frame(19000),0)
  assert.equal(clock.seconds(19075),.075)
  assert.equal(clock.frame(26000),7)
  assert.equal(countdown().frame(29000),-3)
})

test('発進が遅れても実際のGO!との時差で長押しと解放を判定する',()=>{
  for(const [down,up,cancel,expected] of [
    [2500,3000,false,false],[3700,3849,false,false],[3600,3850,false,true],
    [3751,4000,false,false],[3750,4000,false,true],[3750,4010,true,false],
    [3800,4320,false,true],[3800,4321,false,false],[4000,4300,false,false]
  ]){
    let dash=0
    const clock=countdown(()=>dash++)
    for(const ms of [0,1000,2000])clock.frame(ms)
    clock.pedal(true,down)
    if(up<=4000)clock.pedal(false,up,cancel)
    assert.equal(dash,0)
    assert.equal(clock.frame(4000),0)
    if(up>4000)clock.pedal(false,up,cancel)
    clock.frame(5000)
    assert.equal(clock.success,expected)
    assert.equal(dash,Number(expected))
  }
})

test('入力時刻までの走行だけでは全車の描画用データを取得せず、次の描画で同じ状態になる',()=>{
  const profile=PROFILES[0]
  const race=()=>createRace(8,profile,1)
  const field=race(), snapshot=field.snapshot
  let calls=0
  field.snapshot=()=>{calls++;return snapshot()}
  const tick=drive(true,profile,{field})
  const other=drive(true,profile,{field:race()})
  for(const args of [[.35,1],[.55,-1,true],[.61,.2,false,true],[1.2,-.3]]){
    tick.advanceTo(...args)
    other(...args)
  }
  assert.equal(calls,0)
  assert.deepEqual(tick(1.5),other(1.5))
  assert.equal(calls,1)
})
