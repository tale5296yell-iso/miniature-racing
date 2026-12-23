import test from 'node:test'
import assert from 'node:assert/strict'
import { createRun } from '../src/chase-run.js'
import { drive, LENGTH } from '../src/drive.js'
import { HZ } from '../src/handling.js'

const start={time:0,s:0,side:0,heading:0,slip:0}

test('記録のない区間には車も通過タイムも出さず、走行ごとに記録を分ける',()=>{
  const run=createRun()
  assert.equal(run.at(0),null)
  assert.equal(run.timeAt(0),null)
  const p={...start,tracks:[]}
  run.record(p)
  p.s=1
  run.at(0).s=2
  assert.deepEqual(run.at(0),start)
  assert.equal(run.timeAt(0),0)
  assert.equal(run.at(-1),null)
  assert.equal(run.timeAt(-1),null)
  assert.equal(createRun().at(0),null)
})

test('同じ時刻の位置・姿勢と同じ地点の通過タイムを前後の点から補間する',()=>{
  const run=createRun()
  run.record(start)
  run.record({time:1/HZ,s:1,side:-1,heading:-.5,slip:.25})
  run.record({time:2/HZ,s:4,side:1,heading:.25,slip:-.5})
  const time=1.5/HZ
  const p=run.at(time)
  assert.equal(p.time,time)
  assert.ok(Math.abs(p.s-2.5)<1e-12)
  assert.ok(Math.abs(p.side)<1e-12)
  assert.ok(Math.abs(p.heading+.125)<1e-12)
  assert.ok(Math.abs(p.slip+.125)<1e-12)
  assert.equal(run.timeAt(2.5),time)
  assert.equal(run.timeAt(.25),.25/HZ)
})

test('手動走行の全刻みで位置と通過タイムが一致し、ゴールした次の刻みで消える',()=>{
  const tick=drive(true)
  const run=createRun()
  let p=tick(0)
  run.record(p)
  for (let i=1;i<=60*HZ && !p.finished;i++) {
    p=tick(i/HZ)
    run.record(p)
  }
  assert.ok(p.finished)
  assert.equal(run.timeAt(LENGTH),p.time)
  assert.equal(run.at(p.time+1/HZ),null)
  assert.equal(run.timeAt(LENGTH+1),null)
  const replay=drive(true)
  for (let i=0;i/HZ<=p.time;i++) {
    const {time,s,side,heading,slip}=replay(i/HZ)
    assert.deepEqual(run.at(time),{time,s,side,heading,slip})
    assert.equal(run.timeAt(s),time)
  }
})

test('描画が間引かれても同じ走行の全刻みを記録し、ゴール位置で終える',()=>{
  const run=createRun()
  const sparse=drive(true,undefined,{record:run.record})
  run.record(sparse(0))
  sparse(1.15,.4,false,true)
  sparse(1.7,0,true,true)
  const goal=sparse(70)
  assert.equal(run.timeAt(LENGTH),goal.time)
  const reference=drive(true)
  for(let i=1;i<=Math.round(goal.time*HZ);i++){
    const t=i/HZ
    const {time,s,side,heading,slip}=reference(t,t<=1.15 ? .4 : 0,t>1.15&&t<=1.7,t<=1.7)
    assert.deepEqual(run.at(t),{time,s,side,heading,slip})
  }
})
