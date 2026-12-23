import test from 'node:test'
import assert from 'node:assert/strict'
import { createAudio, soundLevels } from '../src/audio.js'
import { PROFILES } from '../src/drive.js'

test('モーターは同じ速さなら同じ音程で、制動で弱まり、タイヤ音は旋回負荷で大きくなる', () => {
  const cruise = {speed:22,steer:0,braking:false}
  const reference = soundLevels(cruise,PROFILES[0])
  for (const profile of PROFILES) {
    assert.deepEqual(soundLevels(cruise,profile),reference)
    assert.ok(soundLevels({...cruise,braking:true},profile).motor<reference.motor)
    const turn = soundLevels({...cruise,steer:1},profile)
    assert.ok(turn.tire > reference.tire)
    const limit = soundLevels({speed:profile.max,steer:1},profile)
    assert.ok(limit.pitch < 330 && limit.motor <= .045 && limit.tire < .13)
    assert.deepEqual(soundLevels({...cruise,steer:-1},profile),turn)
    assert.ok(soundLevels({...cruise,speed:2.2},profile).pitch < turn.pitch)
  }
})

test('滑る音は左右の横滑りにのみ反応し、加速直後の音程と音量は時間とともに落ち着く', () => {
  for (const profile of PROFILES) {
    const p = {speed:profile.max*.74,steer:.75}
    const normal = soundLevels(p,profile)
    assert.deepEqual(soundLevels({...p,slip:.4},profile),normal)
    const slide = slip=>soundLevels({...p,drifting:true,slip},profile)
    assert.ok(normal.tire<slide(.17).tire && slide(.17).tire<slide(.37).tire)
    assert.deepEqual(slide(-.25),slide(.25))
    assert.deepEqual(slide(.38),slide(.5))
    const start = soundLevels({...p,boost:true,boostTime:0},profile)
    const end = soundLevels({...p,boost:true,boostTime:.69},profile)
    for (const key of ['pitch','motor']) assert.ok(normal[key]<end[key] && end[key]<start[key])
    assert.deepEqual(soundLevels({...p,boost:false,boostTime:-1},profile),normal)
  }
})

function mockAudio(t) {
  const initial = globalThis.AudioContext
  t.after(()=>{
    if (initial) globalThis.AudioContext = initial
    else delete globalThis.AudioContext
  })
  const created = []
  class Param {
    setTargetAtTime() {}
    setValueAtTime() {}
    linearRampToValueAtTime() {}
    exponentialRampToValueAtTime() {}
  }
  class Node {
    frequency = new Param()
    gain = new Param()
    Q = new Param()
    connect(next) { return next }
    start(at) { this.started = at }
    stop(at) { this.stopped = at }
    setPeriodicWave() {}
  }
  globalThis.AudioContext = class {
    state = 'suspended'
    currentTime = 0
    sampleRate = 32
    oscillators = []
    constructor() { created.push(this) }
    createOscillator() {
      const osc = new Node()
      this.oscillators.push(osc)
      return osc
    }
    createBufferSource() { return new Node() }
    createGain() { return new Node() }
    createBiquadFilter() { return new Node() }
    createPeriodicWave() {}
    createBuffer() { return {getChannelData:()=>new Float32Array(32)} }
    resume() { return new Promise((resolve,reject)=>{this.resolve = resolve; this.reject = reject}) }
    async close() { this.state = 'closed' }
  }
  return created
}

test('金色の合図ごとに短い音を1度だけ鳴らし、消音と再走でリセットする', async t => {
  const created = mockAudio(t)
  const audio = createAudio(()=>assert.fail('音声の開始に失敗'))
  const notify = ready => audio.update({speed:20,steer:.7,ready},PROFILES[0])
  for (let run=0;run<2;run++) {
    audio.start()
    const ctx = created[run]
    ctx.state = 'running'
    ctx.resolve()
    await Promise.resolve()
    assert.equal(ctx.oscillators.length,1)
    ctx.currentTime = 1
    notify(true)
    for (let i=0;i<60;i++) notify(true)
    assert.equal(ctx.oscillators.length,2)
    const chime = ctx.oscillators[1]
    assert.equal(chime.started,1)
    assert.ok(chime.stopped>1 && chime.stopped<1.3)
    notify(false)
    notify(true)
    assert.equal(ctx.oscillators.length,3)
    audio.stop()
    notify(false)
    notify(true)
    assert.equal(ctx.state,'closed')
    assert.equal(ctx.oscillators.length,3)
  }
})

test('音声機能のない環境、再走後の遅い開始拒否、音の中断で試走を止めない', async t => {
  const created = mockAudio(t)
  let failures = 0
  const audio = createAudio(()=>failures++)
  const mock = globalThis.AudioContext
  globalThis.AudioContext = undefined
  audio.start()
  assert.equal(failures,1)
  globalThis.AudioContext = mock
  audio.update({speed:2,steer:0},PROFILES[0])
  assert.equal(created.length,0)
  audio.start()
  audio.stop()
  assert.equal(created[0].state,'closed')
  audio.start()
  created[0].reject()
  created[1].state = 'running'
  created[1].resolve()
  await Promise.resolve()
  audio.update({speed:8,steer:1},PROFILES[2])
  assert.equal(failures,1)
  assert.equal(created[1].state,'running')
  created[1].state = 'interrupted'
  created[1].onstatechange()
  assert.equal(created[1].state,'closed')
  assert.equal(failures,2)
  audio.start()
  created[2].reject()
  await Promise.resolve()
  assert.equal(failures,3)
  assert.equal(created[2].state,'closed')
  audio.stop()
})

test('鉛筆の警告音は進入ごとに1回。予告が続く間は繰り返さない',async t=>{
  const created=mockAudio(t)
  const audio=createAudio(()=>assert.fail('音声の開始に失敗'))
  audio.start()
  const ctx=created[0]
  ctx.state='running'
  ctx.resolve()
  await Promise.resolve()
  for(const warning of [true,true,true,false,true]){
    audio.update({speed:22,steer:0,items:{warning}},PROFILES[0])
  }
  assert.equal(ctx.oscillators.length,3)
  audio.stop()
})
