import test from 'node:test'
import assert from 'node:assert/strict'
import {drive,PROFILES,selectCourse,pose} from '../src/drive.js'
import {createRace} from '../src/race.js'
import {startGate} from '../src/start.js'
import {parade} from '../src/parade.js'

test('ブレーキの長押しとGOでの解放を要求し、取り消しや連打では成功しない',()=>{
  for(const [down,up,cancel,expected] of [
    [-1,-.151,false,false],[-.8,-.15,false,true],[-.25,0,false,true],[-.2,0,false,false],
    [-1,0,true,false],[-.4,.32,false,true],[-.5,.321,false,false],[0,.27,false,false]
  ]){
    const gate=startGate()
    gate.pedal(true,down)
    assert.equal(gate.pedal(false,up,cancel),expected)
    assert.equal(gate.success,expected)
    assert.ok(!gate.pedal(false,.31))
  }
})
test('発進加速はレース限定。1秒で終わり、スタート後には再発動しない',()=>{
  const b=PROFILES[0]
  const field=()=>createRace(6,b,1)
  const a=drive(true,b,{field:field()}),normal=drive(true,b,{field:field()})
  a.dash()
  assert.ok(a(.6).s>normal(.6).s+3)
  assert.equal(a(1).dashTime,-1)
  a.dash()
  assert.equal(a(1.1).dashTime,-1)
  const solo=drive(true,b)
  solo.dash()
  assert.deepEqual(solo(.8),drive(true,b)(.8))
})
test('ゴールから連続して自走し、計測済みの順位とタイムは変えない',()=>{
  for(const reverse of [true,false]){
    selectCourse(reverse)
    const p=drive(true,PROFILES[0],{field:createRace(6,PROFILES[0],1)})(100)
    const before=structuredClone(p)
    const line=pose(p.s,p.side),start=parade(p,0),q=pose(start.s,start.side)
    assert.ok(Math.hypot(line.x-q.x,line.z-q.z)<.00001)
    assert.ok(parade(p,5).distance>parade(p,1).distance)
    assert.deepEqual(before,p)
  }
})
