import { curvature } from './drive.js'

// 音程は設定ごとの最高速の割合ではなく、コース上の速さに合わせる。
export function soundLevels({speed, steer, braking, drifting, slip=0, boost, boostTime=0}, profile) {
  const load = speed * speed * Math.abs(curvature(speed,steer,profile)) / profile.grip
  const scrub = Math.max(0,(load-.45)/.55)
  // 壁に接したときにも車体は斜めになる。後輪を滑らせたときだけ高い擦過音を足す。
  const slide = drifting ? Math.min(1,Math.abs(slip)/.38) : 0
  const surge = boost ? .55 + .45*Math.exp(-Math.max(0,boostTime)*6) : 0
  return {
    pitch: 78 + 8.5 * speed + 52*surge,
    motor: (.016 + .00096 * speed) * (braking ? .45 : 1 + .45*surge),
    tire: .0008 * speed + .102 * scrub * scrub + .13*slide,
    slide,
  }
}

// ドリフト準備で上昇音、鉛筆の予告で下降音を一度だけ鳴らす。
function chime(ctx,now,warning=false) {
  const bell = ctx.createOscillator()
  const envelope = ctx.createGain()
  bell.connect(envelope).connect(ctx.destination)
  bell.frequency.setValueAtTime(warning?640:880,now)
  bell.frequency.setValueAtTime(warning?410:1320,now+.055)
  envelope.gain.setValueAtTime(0,now)
  envelope.gain.linearRampToValueAtTime(.045,now+.008)
  envelope.gain.exponentialRampToValueAtTime(.0001,now+.23)
  bell.start(now)
  bell.stop(now+.24)
}

function voices(ctx) {
  // モーターの倍音を少し混ぜ、小さなスピーカーでも回転変化を聞き取れるようにする。
  const engine = ctx.createOscillator()
  engine.setPeriodicWave(ctx.createPeriodicWave([0,0,0,0,0],[0,1,.42,.12,.07]))
  engine.frequency.value = 76
  const motor = ctx.createGain()
  motor.gain.value = 0
  engine.connect(motor).connect(ctx.destination)

  // 走行音のうちタイヤの擦れる帯域だけを残す。毎フレームの音声生成は不要。
  const buffer = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i=0; i<samples.length; i++) samples[i] = Math.random()*2-1
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  noise.loop = true
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1350
  band.Q.value = 1.2
  const tire = ctx.createGain()
  tire.gain.value = 0
  noise.connect(band).connect(tire).connect(ctx.destination)
  engine.start()
  noise.start()

  let wasReady = false, warned=false
  return ({pitch,motor:volume,tire:rub,slide},ready,warning) => {
    const now = ctx.currentTime
    engine.frequency.setTargetAtTime(pitch,now,.045)
    motor.gain.setTargetAtTime(volume,now,.035)
    tire.gain.setTargetAtTime(rub,now,.055)
    band.frequency.setTargetAtTime(1350+460*slide,now,.04)
    band.Q.setTargetAtTime(1.2+3*slide,now,.04)
    if (ready && !wasReady) chime(ctx,now)
    if(warning && !warned) chime(ctx,now,true)
    warned=warning
    wasReady = ready
  }
}

export function createAudio(onFailure) {
  let current
  function stop() {
    const run = current
    current = null
    if (!run) return
    clearTimeout(run.timeout)
    const ctx = run.ctx
    ctx.onstatechange = null
    if (ctx.state !== 'closed') ctx.close().catch(()=>{})
  }

  function start() {
    stop()
    try {
      // 発進をタップしたときだけ開始する。再走後に前回の拒否が届いても無視する。
      const ctx = new AudioContext()
      const run = current = {ctx}
      const fail = () => {
        if (current !== run) return
        stop()
        onFailure()
      }
      run.update = voices(ctx)
      run.timeout = setTimeout(fail,3000)
      ctx.resume().then(()=>{
        if (current !== run) return
        clearTimeout(run.timeout)
        if (ctx.state !== 'running') return fail()
        ctx.onstatechange = () => { if (ctx.state !== 'running') fail() }
      }, fail)
    } catch {
      stop()
      onFailure()
    }
  }

  function update(position,profile) {
    if (current?.ctx.state === 'running') current.update(soundLevels(position,profile),position.ready,position.items?.warning)
  }
  function signal(seconds){
    const ctx=current?.ctx
    if(ctx?.state!=='running' || seconds>.25)return
    const n=Math.ceil(-seconds)
    if(current.signal===n)return
    current.signal=n
    const note=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime
    note.frequency.value=n?440:880
    gain.gain.setValueAtTime(.06,now)
    const end=now+(n ? .12 : .32)
    gain.gain.exponentialRampToValueAtTime(.0001,end)
    note.connect(gain).connect(ctx.destination)
    note.start(now)
    note.stop(end)
  }
  return {start,update,signal,stop}
}
