import test from 'node:test'
import assert from 'node:assert/strict'
import { createTilt } from '../src/tilt.js'
import { gamePoint } from '../src/stick.js'

test('横持ちが200ms続いたら、下に向いた端末の辺が操作面の下になる', () => {
  for (const [gamma,edge] of [[65,360],[-65,0]]) {
    const {read} = createTilt()
    assert.equal(read(gamma,0,0),null)
    assert.equal(read(gamma,3,199),null)
    for (const t of [200,250,410,600]) {
      const reverse = read(gamma,1,t)
      assert.equal(reverse,gamma>0)
      assert.equal(gamePoint(edge,390,360,780,reverse).y,360)
    }
  }
})

test('直立をまたいで角度が折り返しても左右を取り違えない', () => {
  for (const sign of [1,-1]) {
    const {read} = createTilt()
    assert.equal(read(87*sign,0,0),null)
    assert.equal(read(90*sign,0,100),null)
    assert.equal(read(-88*sign,179,200),sign>0)
    assert.equal(read(-88*sign,-179,250),sign>0)
    assert.equal(read(89*sign,0,300),sign>0)
  }
})

test('平置き、縦持ち、斜め、不明な値の前後で安定時間を合算しない', () => {
  for (const [gamma,beta] of [[0,0],[20,0],[0,180],[80,90],[-80,-90],[65,45],
    [null,0],[60,null],[NaN,0],[70,Infinity],[91,0],[70,-181]]) {
    const {read} = createTilt()
    assert.equal(read(65,0,0),null)
    assert.equal(read(gamma,beta,200),null)
    assert.equal(read(gamma,beta,400),null)
    assert.equal(read(65,0,500),null)
    assert.equal(read(65,0,700),true)
  }
})

test('手ぶれや左右の持ち替えが止まるまで判定を保留する', () => {
  const {read} = createTilt()
  for (const [i,gamma] of [55,80,55,80,-80,80].entries()) {
    assert.equal(read(gamma,0,i*100),null)
  }
  assert.equal(read(82,1,700),true)
  assert.equal(read(-70,0,750),null)
  assert.equal(read(-70,0,950),false)
})

test('リセット、通知の途切れ、時刻の異常があれば測り直す', () => {
  const {read,reset} = createTilt()
  assert.equal(read(60,0,0),null)
  assert.equal(read(60,0,200),true)
  reset()
  for (const t of [300,1500,1400,NaN,1600]) assert.equal(read(60,0,t),null)
  assert.equal(read(60,0,1800),true)
})
