import {tourProgress,stages} from './tour.js'
import {createAtlas} from './atlas.js'
import {setupOrientation} from './orientation.js'
import {setupInstall} from './install.js'
import {createPresentation} from './presentation.js'
import {countdown} from './start.js'
import {parade} from './parade.js'
import {TAPE_STEPS} from './gimmicks.js'
import {HZ} from './handling.js'
import {createItemHud} from './item-hud.js'
import './home.css'
import {createMap,drawLayout} from './minimap.js'
import { createRace } from './race.js'
import { createGarage } from './garage.js'
import { MACHINES, tune } from './machines.js'
import { drive, stats, LENGTH, LAP_CHOICES, DEFAULT_LAPS, PROFILES, route, selectCourse, REVERSE_START } from './drive.js'
import { setupStick } from './stick.js'
import { createAudio } from './audio.js'
import { sceneView } from './scene.js'
import { createRun } from './chase-run.js'

const el = id => document.getElementById(id)
const canvas = el('view')
const updateItemHud=createItemHud(el('run'))
const presentation=createPresentation()
let raceClock, field, resultRows, finishView, gridPosition
let updateMap
const notice = el('notice')
const inputs = new Map()
const results = []
const origin = drive(false)(0, 0, false)
let state = 'loading', high = true, manual = false
let view, tick, last, frame, dimensions, intervals
let direction = 0, braking = false, analog = false
let useStick = true
const stick = setupStick(el, (value,cancelled) => input('stick',value,cancelled))

const profileButtons = ['original','sport','technical']
// 速度表示は全設定で前のロングコース版の最速を基準にする。
const relativeSpeed = speed => (speed/10.6).toFixed(2) + '倍'
let level=0, machine=0, profile=tune(0,0)
const tour=tourProgress()
const garage=createGarage(el('garage'),i=>{
  if(!tour.car(i))return
  machine=i
  view.selectCar(i)
  selectProfile(level)
  showMenu()
},()=>showMenu(),tour.car)
el('choose').onclick=()=>{
  tour.refresh()
  screen('garage')
  garage.open(machine)
}

let wallTime = .55, drift = true, preferSmoke = true
// 完走した直前の手動走行だけをこのページ内で引き継ぐ。
let previous=null, recording=null, rival=null
let homeMode='race', difficulty=1
const best = new Map(), runs=new Map()
const recordKey=()=>[route.stage,machine,level,route.reverse,wallTime,drift].join('/')
function canChallenge() {
  return previous?.key===recordKey()
}
function offerChallenge() {
  const race=homeMode==='race', ghost=homeMode==='ghost'
  const restore=ghost && previous && !canChallenge()
  el('fieldOptions').hidden=!race
  el('recordInfo').hidden=race
  if(race) return
  const fastest=best.get(recordKey())
  el('recordTitle').textContent=ghost
    ? previous ? '前走　'+previous.time.toFixed(3)+' 秒　'+MACHINES[previous.machine].id+' '+PROFILES[previous.level].name+' '+(previous.reverse?'逆走':'順走') : 'まず1周、タイムを記録しよう'
    : fastest ? 'この条件のベスト　'+fastest.toFixed(3)+' 秒' : '単独で1周のベストタイムを狙おう'
  el('recordNote').textContent=restore ? '前の走りと条件をそろえて対戦できます。'
    : (ghost && previous ? '金色のゴーストが前の走りを再現。' : '完走後は自分の走りと対戦可能。')+'記録は再読み込みで消えます。'
}
function selection(ids,action) {
  ids.forEach((id,i)=>el(id).onclick=()=>{
    ids.forEach(option=>el(option).setAttribute('aria-pressed',option===id))
    action(i)
  })
}
selection(['raceMode','timeMode','ghostMode'],i=>{
  homeMode=['race','time','ghost'][i]
  offerChallenge()
})
selection(['easy','normal','hard'],i=>{ difficulty=i })
function setCourse(reverse,stage=route.stage) {
  if(!tour.unlocked(stage))return
  selectCourse(reverse,stage)
  previous=runs.get(stage)??null
  updateMap=createMap(el('map'))
  drawLayout(el('trackIcon'))
  el('direction').textContent=reverse?'逆走':'順走'
  el('venue').textContent=stages[stage]
  offerChallenge()
}
// プレビュー中はステージや前走記録を変更しない。決定した時だけ反映して発進。
const atlas=createAtlas(el,tour,(i,rev)=>{
  if(state!=='atlas'||!tour.unlocked(i))return
  setCourse(rev,i)
  const ghost=homeMode==='ghost' && !!previous
  if(ghost && !canChallenge())restoreRun()
  run(true,ghost,homeMode==='race')
},()=>showMenu(),i=>{
  const race=homeMode==='race',ghost=homeMode==='ghost'
  const replay=ghost && runs.get(i)
  const car=replay ? replay.machine : machine
  const speed=replay ? replay.level : level
  el('raceModeLabel').textContent=race?'レース　・　'+['やさしい','標準','手ごわい'][difficulty]
    : !ghost?'タイムアタック':replay?'前走の条件で対戦　'+replay.time.toFixed(3)+' 秒':'過去の自分　・　最初の1周を記録'
  el('raceInfo').textContent=MACHINES[car].id+'　/　'+PROFILES[speed].name+(race?'　/　'+grid+'台　'+laps+'周':'　/　1周')
  return replay ? replay.reverse : null
})
function openAtlas(stage=route.stage){
  tour.refresh()
  atlas(stage,stage===route.stage && route.reverse,homeMode==='race')
  screen('atlas')
}
function difference(delta) {
  if (Math.abs(delta)<.005) return '同タイム'
  return Math.abs(delta).toFixed(2)+'秒'+(delta<0 ? '先行' : '遅れ')
}
let grid=6, racing=false, laps=DEFAULT_LAPS
selection(LAP_CHOICES.map(n=>'laps'+n),i=>{
  laps=LAP_CHOICES[i]
})
const counts=[4,6,8]
for(const n of counts) el('grid'+n).onclick=()=>{
  grid=n
  for(const size of counts) el('grid'+size).setAttribute('aria-pressed',size===grid)
}
const walls = {wallLegacy:0,wallA:.55,wallB:.75}
for (const id of Object.keys(walls)) {
  el(id).onclick = () => {
    wallTime = walls[id]
    offerChallenge()
    for (const option of Object.keys(walls)) el(option).setAttribute('aria-pressed',String(id===option))
  }
}
function restoreRun(){
  machine=previous.machine
  view.selectCar(machine)
  drift=previous.drift
  applyDrift()
  const id=Object.keys(walls).find(key=>walls[key]===previous.wallTime)
  el(id).click()
  selectProfile(previous.level)
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let preferLines = true, lines = false, sound = false, audioFailed = false
const audio = createAudio(() => {
  audioFailed = true
  setSound(false)
})

function selectProfile(index) {
  level=index
  profile=tune(machine,level)
  el('machine').textContent=MACHINES[machine].id
  el('choose').style.setProperty('--paint',MACHINES[machine].color)
  offerChallenge()
  profileButtons.forEach((id,i) => el(id).setAttribute('aria-pressed',String(i===index)))
}
profileButtons.forEach((id,i) => { el(id).onclick = () => selectProfile(i) })

function setSound(enabled) {
  sound = enabled
  if (!sound) audio.stop()
  el('sound').setAttribute('aria-pressed',String(enabled))
  el('sound').textContent = audioFailed ? '音 再試行' : enabled ? '音 オン' : '音 オフ'
  el('mute').hidden = !enabled
}
el('sound').onclick = () => {
  audioFailed = false
  setSound(!sound)
}
el('mute').onclick = () => setSound(false)

function smokeEnabled() {
  return preferSmoke && drift && !reduced.matches
}
function applyDrift() {
  el('drift').textContent = drift ? 'ドリフト オン' : 'ドリフト オフ'
  el('drift').setAttribute('aria-pressed',String(drift))
  el('driftHelp').hidden = !drift
  el('smoke').disabled = reduced.matches || !drift
  el('smoke').textContent = reduced.matches ? '煙 制限中' : smokeEnabled() ? '煙 オン' : '煙 オフ'
  el('smoke').setAttribute('aria-pressed',String(smokeEnabled()))
}
el('drift').onclick = () => {
  drift = !drift
  offerChallenge()
  applyDrift()
}
el('smoke').onclick = () => {
  preferSmoke = !preferSmoke
  applyDrift()
}

function applyLines() {
  lines = preferLines && !reduced.matches
  el('lines').disabled = reduced.matches
  el('lines').setAttribute('aria-pressed',String(lines))
  el('lines').textContent = reduced.matches ? '流線 制限中' : lines ? '流線 オン' : '流線 オフ'
  el('streaks').hidden = !lines
}
el('lines').onclick = () => {
  preferLines = !preferLines
  applyLines()
}
reduced.addEventListener('change', applyLines)
reduced.addEventListener('change', applyDrift)

// 画面の端だけに流し、路面・ボタンの表示とタッチ判定から切り離す。
for (let side of [-1,1]) {
  for (let i=0;i<7;i++) {
    const streak = document.createElement('i')
    const row = (i*3+(side===1 ? 1 : 0))%7
    streak.style.top = (19+row*9)+'%'
    streak.style[side===1?'right':'left'] = '0'
    streak.style.setProperty('--dx',side*15+'vmax')
    streak.style.setProperty('--angle',-side*(row-2)*5+'deg')
    streak.style.animationDelay = (-.08*i-.015*side)+'s'
    el('streaks').append(streak)
  }
}

function selectMode(enabled) {
  useStick = enabled
  el('buttonsMode').setAttribute('aria-pressed',String(!enabled))
  el('stickMode').setAttribute('aria-pressed',String(enabled))
  el('steerHelp').textContent = enabled ? '左半分で左右にスライド' : '左右ボタンを押して曲がる'
  el('entryHelp').textContent = enabled ? '約2/3以上切って' : '片側を押しながら'
}
el('buttonsMode').onclick = () => selectMode(false)
el('stickMode').onclick = () => selectMode(true)
el('swap').onclick = () => {
  selectProfile((level+1)%PROFILES.length)
  showMenu()
}

function screen(next) {
  presentation.reset()
  finishView=gridPosition=null
  el('summary').classList.toggle('cinematic',next==='summary')
  if (state === 'run') {
    if (manual && next !== 'summary') tick.cancel()
    audio.stop()
  }
  if (state==='garage') garage.close()
  state = next
  for (const id of ['menu','atlas','settings','garage','run','summary']) el(id).hidden = id !== next
  notice.hidden = !['loading','error'].includes(next)
  cancelAnimationFrame(frame)
  stick.reset()
  inputs.clear()
  indicate()
}

function fail(message) {
  screen('error')
  notice.textContent = message + '。再読み込みして予備走からお試しください。'
}
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault()
  fail('描画が中断されたため試走を無効にしました')
})

function showMenu(message='') {
  if (!view || state === 'error') return
  orient()
  screen('menu')
  tour.refresh()
  el('tourCount').textContent='ISO TOUR　0'+(route.stage+1)+' / 03　'+(tour.saved?'優勝 '+tour.wins+'/3':'保存不可')
  offerChallenge()
  recording=rival=tick=null
  dimensions = view.resize()
  el('size').textContent = message || dimensions + '　/　単独・自動は1周'
  view.render({...origin,home:true,s:route.reverse ? REVERSE_START-10 : 10})
}
function setQuality(value) {
  high = value
  el('high').setAttribute('aria-pressed',String(high))
  el('low').setAttribute('aria-pressed',String(!high))
  view.quality(high)
  if(state!=='settings') showMenu()
}

function showResults(position) {
  const self=MACHINES[machine].id
  resultRows=field ? field.results().map(row=>({...row,name:row.id?'CPU '+row.id:self}))
    : [{id:0,rank:1,name:self,time:position.time}]
  if(rival) {
    const delta=position.time-rival.time
    resultRows[0].rank=delta>0?2:1
    resultRows.push({id:1,rank:delta<0?2:1,name:'前の自分',time:rival.time})
    resultRows.sort((a,b)=>a.time-b.time)
  }
  el('summary').classList.add('arriving')
  finishView=position
  const begin=performance.now()
  function coast(now){
    if(state!=='summary')return
    const elapsed=Math.max(0,(now-begin)/1000)
    if(elapsed>=.9)el('summary').classList.remove('arriving')
    if(el('summary').classList.contains('cinematic')) presentation.finish(elapsed,resultRows)
    if(elapsed>0){
      finishView=parade(position,Math.min(14,elapsed))
      view.render(finishView)
    }
    if(elapsed<14)frame=requestAnimationFrame(coast)
  }
  coast(begin)
}
el('runDetails').onclick=()=>{
  el('summary').classList.remove('cinematic')
  presentation.reset()
  el('summary').scrollTop=0
}
el('standings').onclick=()=>{
  el('summary').classList.add('cinematic')
  presentation.finish(1,resultRows)
}

function finish(position) {
  screen('summary')
  el('challenge').hidden = !manual || racing
  el('again').classList.toggle('primary',!manual || racing)
  el('again').textContent=racing ? '同じ条件で再戦' : manual ? '単独で再走' : 'もう一度'
  el('verdict').hidden=!manual
  const reward=el('tourResult')
  reward.hidden=!racing
  if(racing){
    const stage=route.stage
    const earned=tour.finish(stage,position.rank)
    const next=stage<2&&tour.unlocked(stage+1)
    const label=earned.won ? MACHINES[3+stage].id+' 獲得！' :
      earned.opened ? '次のコース解放！' : earned.complete ? '全コース優勝済み' :
      !tour.car(stage+3) ? '優勝で '+MACHINES[3+stage].id : '優勝済み'
    const action=earned.opened ? (earned.won?'解放　':'')+stages[stage+1] : earned.won ? '新しい車を見る' :
      next ? '次のコースへ' : 'コース選択へ'
    reward.replaceChildren(...[label,action+' ›'].map((line,i)=>{
      const node=document.createElement(i?'span':'b')
      node.textContent=line
      return node
    }))
    if(!tour.saved)reward.append('今回のみ有効')
    reward.onclick=()=>{
      if(earned.won&&!earned.opened){
        screen('garage')
        garage.open(stage+3)
      }else openAtlas(next?stage+1:stage)
    }
  }
  if (racing) {
    el('verdict').textContent=position.rank+'位 ／ '+position.total+'台　'+(position.rank===1?'優勝！':position.rank<=3?'表彰台！':'次は3位以内を狙おう')
  } else if (manual) {
    const delta=rival ? position.time-rival.time : 0
    const result=delta===0 ? '引き分け' : Math.abs(delta).toFixed(3)+'秒差で'+(delta<0 ? '勝利' : '敗北')
    el('verdict').textContent=rival
      ? '前走 '+rival.time.toFixed(3)+'秒　／　'+result
      : '今回の走りを記録しました。金色のゴーストに挑戦しよう'
    const key=recordKey()
    best.set(key,Math.min(best.get(key)??Infinity,position.time))
    previous={key,reverse:route.reverse,machine,level,wallTime,drift,time:position.time,path:recording}
    runs.set(route.stage,previous)
  }
  const { fps, p95, worst, slow } = stats(intervals)
  const method = useStick ? 'スティック' : 'ボタン'
  const label = (high ? 'C 質感' : '軽量') + '・' + (manual ? '手動 ' + method : '自動')
  el('swap').hidden = false
  el('swap').textContent = '次は' + PROFILES[(level+1)%PROFILES.length].name
  const style = !drift ? '通常' : smokeEnabled() ? '滑走・煙あり' : '滑走・煙なし'
  const settings = '0'+(route.stage+1)+' '+(route.reverse?'逆 ':'順 ')+(racing ? position.rank+'位/'+grid+'台 '+laps+'周 '+['易','標準','難'][difficulty]+' ' : '')+MACHINES[machine].id+' '+profile.name + '・' + (manual ? method : '自動') + '・' + (high ? 'C' : '軽') + (manual ? '・'+style : '')
  const wall = !manual ? '—' : wallTime ? wallTime+'秒' : '現行'
  const effects = [audioFailed ? '音 再生不可' : sound ? '音 オン' : '音 オフ', lines ? '流線 オン' : '流線 オフ']
  const boosts = manual && drift ? position.boosts+'回' : '—'
  const elapsed=position.time.toFixed(manual ? 3 : 2)
  results.unshift([settings,wall,elapsed+'秒',position.hits+'回',boosts,fps.toFixed(1),p95.toFixed(1)+' ms',worst.toFixed(1)+' ms',slow+'回'])
  results.length = Math.min(results.length,5)
  el('finish').textContent = 'ゴール　' + elapsed + ' 秒'
  el('hits').textContent = (racing?'壁接触 ':'接触 ') + position.hits + ' 回'
  el('boosts').hidden = !manual || !drift
  el('boosts').textContent = '加速 ' + boosts
  const counts=position.items.counts
  el('itemScore').hidden=!manual
  el('itemScore').textContent='テープ '+counts.tape+'回'+(racing?'　ジャンプ '+counts.jump+'回　積み木 '+counts.crash+'回　鉛筆 '+counts.hit+'回　車接触 '+position.contacts+'回':'')
  if(racing && route.stage)el('itemScore').textContent='テープ '+counts.tape+'回　ジャンプ '+counts.jump+'回　'+
    (route.stage===1?'水たまり '+(counts.splash||0)+'回':'ゲート成功 '+(counts.pulse||0)+'/'+((counts.pulse||0)+(counts.miss||0))+'回　積み木 '+counts.crash+'回')+'　車接触 '+position.contacts+'回'
  el('score').textContent = MACHINES[machine].id+'　'+dimensions + '　' + profile.name + '　' + label + '　' + effects.join('　')
  const sector=({s,end})=>(recording.timeAt(end)-recording.timeAt(s)).toFixed(3)+'秒'
  if(racing) {
    el('split').replaceChildren(...position.lapTimes.map((seconds,index)=>{
      const label=document.createElement('span')
      const bestLap=position.lapTimes.length>1 && seconds===Math.min(...position.lapTimes)
      label.textContent=(index+1)+'周目 '+seconds.toFixed(3)+'秒'
      if(bestLap){label.className='bestLap';label.title='最速ラップ'}
      return label
    }))
  } else {
    el('split').textContent=recording?'直線 '+sector(route.straight)+(route.stage?'　折り返し ':'　マグの折り返し ')+sector(route.mug):''
  }
  el('history').replaceChildren(...results.map(row => {
    const tr = document.createElement('tr')
    for (const value of row) tr.insertCell().textContent = value
    return tr
  }))
  showResults(position)
}

function showDirection(s) {
  const warning = el('warning')
  const corner = route.corners.find(c => s>=c.s-profile.max*1.18 && s<c.s+3)
  if (!corner) {
    if (!warning.hidden) warning.hidden = true
    return
  }
  const right=corner.k>0
  const message=(right?'右':'左')+(Math.abs(corner.k)>1/14?'急カーブ':'折り返し')+'　減速'
  if (el('bend').textContent !== message) {
    el('bend').textContent = message
    warning.classList.toggle('rightTurn',right)
  }
  if (warning.hidden) warning.hidden = false
}

function render(position) {
  const { time, s, speed } = position
  updateItemHud(position)
  el('run').classList.toggle('cornering',!!position.cornering)
  // 加速音と排気の光だけ共通化。テープはドリフト成功回数に含めない。
  if(!position.boost && (position.padActive || position.dashTime>=0)){
    const jump=position.items.jumping
    const boostTime=position.dashTime>=0 ? position.dashTime : jump ? position.items.jumpTime : position.items.tapeTime
    const boostDuration=position.dashTime>=0 ? 1 : jump ? position.items.jumpDuration : TAPE_STEPS/HZ
    position={...position,boost:true,boostTime,boostDuration}
  }
  const phase = position.boost ? 'boost' : position.ready ? 'ready' : position.drifting ? 'slide' : 'off'
  if (el('run').dataset.drift !== phase) el('run').dataset.drift = phase
  const minutes = Math.floor(time / 60)
  const seconds = Math.floor(time * 10) % 600 / 10
  const clock = minutes + ':' + seconds.toFixed(1).padStart(4,'0')
  const rate = relativeSpeed(speed)
  if (el('time').textContent !== clock) el('time').textContent = clock
  if (el('speed').textContent !== rate) {
    el('speed').textContent = rate
    el('throttle').style.transform = 'scaleX(' + Math.min(1,speed/profile.max) + ')'
  }
  el('progress').value = s
  if (racing) {
    updateMap(position)
    const current=Math.min(position.lapTimes.length+1,laps)
    const final=current===laps
    const lap=el('lap')
    const label=current+'/'+laps+' 周'
    if(lap.textContent!==label) lap.textContent=label
    lap.classList.toggle('last',final)
    const banner=el('lapBanner')
    const show=current>1 && !position.finished && s<(current-1)*LENGTH+24
    if(show) {
      const text=(final?'最終ラップ':current+'周目')+'　'+position.lapTimes.at(-1).toFixed(2)+'秒'
      if(banner.textContent!==text) banner.textContent=text
    }
    banner.hidden=!show
    const rank=position.rank+'位 / '+position.total
    if(el('rank').textContent!==rank) el('rank').textContent=rank
    el('rank').classList.toggle('podium',position.rank<=3)
  }
  showDirection(s%LENGTH)
  if (sound) audio.update(position,profile)
  if (lines) {
    const amount = position.boost ? .93 : Math.min(.55,Math.max(0,(speed-13)*.037))
    const opacity = amount.toFixed(2)
    if (el('streaks').style.opacity !== opacity) el('streaks').style.opacity = opacity
  }
  if (rival) {
    const delta=time-rival.path.timeAt(s)
    const text=difference(delta)
    if (el('delta').textContent!==text) el('delta').textContent=text
    el('gap').classList.toggle('ahead',delta<-.005)
  }
  view.render({...position,smoke:manual && smokeEnabled(),ghost:rival?.path.at(time)})
}

function draw() {
  if (state !== 'run') return
  // 負荷の高い処理の前に採られたフレーム時刻を使わず、入力と同じ時計で測る。
  const now=performance.now()
  const seconds=raceClock.frame(now)
  presentation.count(seconds,braking,raceClock.success,racing)
  if(sound)audio.signal(seconds)
  if(seconds<=0){
    // GO! も静止中のグリッドに重ね、最初の走行描画で合図を遅らせない。
    if(seconds===0)last=now
    frame=requestAnimationFrame(draw)
    return
  }
  gridPosition=null
  // 計測対象は発進以降の描画のみ。
  if(now>last)intervals.push(now-last)
  last=now
  const position=tick(seconds,direction,braking,analog)
  render(position)
  if (position.finished) finish(position)
  else frame = requestAnimationFrame(draw)
}

function run(withSteering,challenge=false,race=false) {
  if (!['summary','menu','settings','atlas'].includes(state)) return
  if (challenge && !canChallenge()) return
  screen('run')
  dimensions=view.resize()
  manual = withSteering
  racing = race
  el('rank').hidden=!racing
  el('lap').hidden=!racing
  el('lapBanner').hidden=true
  el('run').classList.toggle('raceOn',racing)
  rival=challenge ? previous : null
  recording=manual && !racing ? createRun() : null
  recording?.record(origin)
  el('gap').hidden=!rival
  if (sound) audio.start()
  el('pad').hidden = !manual
  el('pad').classList.toggle('floating',manual && useStick)
  stick.prepare(manual && useStick)
  el('mode').textContent = profile.name + (racing ? '　レース' : rival ? '　対戦' : manual ? '　手動' : '　自動')
  el('progress').max = racing ? laps*LENGTH : LENGTH
  el('streaks').style.setProperty('--pace',(8.4/profile.max)+'s')
  field=racing ? createRace(grid,PROFILES[level],laps,difficulty) : null
  tick=drive(manual,profile,{wallTime,drift,record:recording?.record,field})
  raceClock=countdown(tick.dash)
  intervals = []
  gridPosition=tick(0,0,false)
  render(gridPosition)
  // グリッドと「3」を描く機会を1回確保してからカウントの時計を動かす。
  frame=requestAnimationFrame(()=>{
    presentation.count(-3,braking,false,racing)
    frame=requestAnimationFrame(draw)
  })
}

// 指やキーを個別に保持して、片方を離しても残る操作は継続する。
function indicate() {
  const held = new Set(inputs.values())
  analog = inputs.has('stick') && !held.has('left') && !held.has('right')
  direction = analog ? inputs.get('stick') : Number(held.has('right')) - Number(held.has('left'))
  braking = held.has('brake')
  el('left').classList.toggle('pressed',direction < 0)
  el('right').classList.toggle('pressed',direction > 0)
  el('brake').classList.toggle('pressed',braking)
}

function input(key, action, cancelled=false) {
  if (state !== 'run' || !manual || inputs.get(key) === action) return
  // 通常の指離し後にもキャプチャ喪失が届く。既に離した指は取り消さない。
  if (action == null && !inputs.has(key)) return
  // 入力時刻まで旧状態で走らせる。ゴールの判定と描画は次のフレームに揃える。
  const now=performance.now()
  const seconds=raceClock.seconds(now)
  if (seconds !== null) tick.advanceTo(seconds, direction, braking, analog)
  const previous = braking
  if (action != null) inputs.set(key,action)
  else inputs.delete(key)
  indicate()
  if (cancelled) tick.cancel()
  // 同じ描画・計算刻み内での解放と再制動も順番どおりに伝える。
  if(previous!==braking){
    if(racing)raceClock.pedal(braking,now,cancelled)
    if(seconds!==null)tick.pedal(braking)
  }
}

for (const id of ['left','right','brake']) {
  const button = el(id)
  button.onpointerdown = event => {
    if (event.button !== 0) return
    if (id === 'brake' && [...inputs].some(([key,value]) => typeof key === 'number' && value === id)) return
    button.setPointerCapture(event.pointerId)
    input(event.pointerId,id)
  }
  button.onpointermove = event => {
    if (id === 'brake' || !inputs.has(event.pointerId)) return
    const target = document.elementFromPoint(event.clientX,event.clientY)
    if (target?.id === 'left' || target?.id === 'right') input(event.pointerId,target.id)
  }
  button.onpointerup = event => input(event.pointerId)
  button.onlostpointercapture = button.onpointercancel = event => input(event.pointerId,null,true)
  button.oncontextmenu = event => event.preventDefault()
}

const controls = new Map([['ArrowLeft','left'],['ArrowRight','right'],[' ','brake']])
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ['run','atlas','settings'].includes(state)) showMenu()
  if (state !== 'run' || !manual || !controls.has(e.key)) return
  e.preventDefault()
  if (!e.repeat) input(e.key,controls.get(e.key))
})
window.addEventListener('keyup', e => {
  if (inputs.has(e.key)) input(e.key)
})
window.addEventListener('pagehide', () => {
  if (state === 'run') showMenu('中断したため再試走してください')
})
function releaseControls(){
  if (state !== 'run' || !manual) return
  const now=performance.now()
  const seconds=raceClock.seconds(now)
  if (seconds !== null) tick.advanceTo(seconds, direction, braking, analog)
  tick.cancel()
  if (braking) tick.pedal(false)
  if(racing)raceClock.pedal(false,now,true)
  stick.reset()
  inputs.clear()
  indicate()
}
window.addEventListener('blur', () => {
  if (sound && state === 'run') setSound(false)
  releaseControls()
})
// 画面とタッチの座標を一緒に更新する。周回・時刻・順位は維持する。
const orient=setupOrientation(el('flip'),resized=>{
  if(!view || state==='error')return
  if(state==='run'){
    releaseControls()
    if(resized){
      dimensions=view.resize()
      // 発進までは通常の描画ループが背景を描かないため、寸法変更時に復元する。
      if(gridPosition)render(gridPosition)
    }
    stick.prepare(manual && useStick)
  }else if(state==='garage'){
    garage.cancelDrag()
  }else if(resized){
    if(state==='menu')showMenu()
    if(state==='summary'){
      view.resize()
      if(finishView)view.render(finishView)
    }
    if(state==='settings')el('size').textContent=view.resize()+'　/　単独・自動は1周'
  }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'run') showMenu('中断したため再試走してください')
})
setupInstall(el)
const fullApp=matchMedia('(display-mode: fullscreen)')
function updateFullscreen(){
  el('expand').hidden = !document.fullscreenEnabled || (fullApp.matches && !document.fullscreenElement)
  el('expand').textContent = document.fullscreenElement?'元に戻す':'全画面'
}
fullApp.addEventListener('change',updateFullscreen)
updateFullscreen()
el('expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch { el('size').textContent = '全画面に切り替えられません' }
}
document.onfullscreenchange = updateFullscreen
el('auto').onclick = () => run(false)
el('challenge').onclick = () => run(true,true)
el('options').onclick=()=>screen('settings')
el('closeOptions').onclick=()=>showMenu()
el('race').onclick = () => openAtlas()
el('again').onclick = () => run(manual,false,racing)
el('stop').onclick = el('back').onclick = () => showMenu()
el('high').onclick = () => setQuality(true)
el('low').onclick = () => setQuality(false)
screen('loading')
try {
  setCourse(false)
  selectProfile(0)
  selectMode(true)
  applyLines()
  applyDrift()
  view = sceneView(canvas)
  el('high').disabled = !view.supportsFilm
  setQuality(view.supportsFilm)
  if (!view.supportsFilm) el('size').textContent = 'この端末では軽量設定で走行できます'
} catch (error) {
  console.error(error)
  fail('3D を初期化できません')
}
