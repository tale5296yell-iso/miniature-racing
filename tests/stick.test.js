import test from 'node:test'
import assert from 'node:assert/strict'
import { gamePoint, stickValue, steeringAt } from '../src/stick.js'

test('縦向き固定と反転でも指の移動量を同じ向きに変換する', () => {
  for (const x of [0,120,168,390,780]) {
    const y = 251
    assert.deepEqual(gamePoint(x,y,780,360,true),{x,y})
    assert.deepEqual(gamePoint(360-y,x,360,780,false),{x,y})
    assert.deepEqual(gamePoint(y,780-x,360,780,true),{x,y})
  }
})

test('中立、半分、最大、大きく行き過ぎてからの復帰', () => {
  assert.deepEqual([-96,-48,-26,-4,0,4,26,48,96,0].map(stickValue),
    [-1,-1,-.4125,0,0,0,.4125,1,1,0])
  for (let i=5;i<=48;i++) assert.ok(stickValue(i)>stickValue(i-1))
})

test('以前の操作域の感度を保ち、左端から開始しても右へ切る感度と中立は変わらない', () => {
  for (const start of [0,2,5,8,10,25,48,59,60,100,389]) {
    for (let dx=Math.max(-start,start>=60 ? -60 : -4); dx<=60; dx++) {
      assert.equal(steeringAt(start+dx,start),stickValue(dx))
    }
  }
})

test('左端の短い距離で中立から左最大まで調整し、元の位置で直進に戻せる', () => {
  for (const start of [8,12,25,42,50,59]) {
    let before=0
    for(let dx=0; dx<=start; dx++) {
      const value=steeringAt(start-dx,start)
      assert.ok(value<=before && value>=-1)
      before=value
    }
    assert.equal(before,-1)
    assert.equal(steeringAt(start,start),0)
  }
  assert.equal(steeringAt(13,25),-.4125)
  assert.equal(steeringAt(5,25),-1)
})
