import {createRun} from '../src/chase-run.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {drive,PROFILES,LENGTH,HAIRPIN,U_TURN,LAST_HAIRPIN,selectCourse,pose,curvature,route,roadBend} from '../src/drive.js'
import {layout,pencilSide} from '../src/gimmicks.js'
import {HZ} from '../src/handling.js'
import {tune} from '../src/machines.js'
import {stickValue} from '../src/stick.js'
import {createRace,place} from '../src/race.js'
import {control,radioControl} from './line.js'

function start(count,index=0,level=0){
  return drive(true,tune(index,level),{field:createRace(count,PROFILES[level])})
}

test('やさしいでは各車種・各台数で最後尾から表彰台を狙える。無操作では最下位',()=>{
  for(const count of [4,6,8])for(const id of [0,1,2]){
    const tick=drive(true,tune(id,0),{field:createRace(count,PROFILES[0],2,0)})
    let p=tick(0)
    assert.equal(p.rank,count)
    assert.equal(p.laps,2)
    let firstLapRank
    assert.equal(p.rivals.length,count-1)
    for(let n=1;n<800&&!p.finished;n++){
      const {dx,brake}=control(p,tune(id,0))
      p=tick(n/5,stickValue(dx),brake,true)
      if(p.s>=LENGTH && firstLapRank===undefined){
        assert.equal(p.finished,false)
        assert.equal(p.rivals.length,count-1)
        firstLapRank=p.rank
      }
    }
    assert.ok(p.finished && p.rank<=3 && p.hits===0)
    assert.equal(p.s,LENGTH*2)
    if(count===8 && id===1)assert.ok(firstLapRank>p.rank,'2周目にも追い抜きの機会がある')
    assert.deepEqual(tick(180),p)
    const idle=drive(true,tune(id,0),{field:createRace(count,PROFILES[0],2,0)})(180)
    assert.ok(idle.finished && idle.rank===count)
  }
})

test('同じ刻みは同着。ゴール前に消えた完走車も先着者として数える',()=>{
  const racers=[101,103,103,105].map(finishStep=>({finished:true,finishStep,s:LENGTH}))
  assert.equal(place({s:LENGTH-1},racers),5)
  assert.equal(place(racers[1],racers),2)
  assert.equal(place(racers[3],racers),4)
  assert.equal(place(racers[0],racers),1)
  assert.throws(()=>createRace(7,PROFILES[0]))
})

test('全車の結果は個別に観測した通過時刻と一致し、同着と自車の完走画面を保つ',()=>{
  const make=()=>createRace(8,PROFILES[2],1,2)
  const watch=make(), field=make()
  assert.deepEqual(field.results(),[])
  // 先頭がゴールする刻みを測り、同じレースの自車をその刻みでゴールさせる。
  let step=0
  do{
    watch.advance(0,0,0)
    step++
    assert.ok(step<60*HZ)
  }while(watch.snapshot().rivals.length===7)
  for(let n=1;n<step;n++)field.advance(0,0,0)
  const finish=field.advance(LENGTH,0,0)
  const before=field.snapshot(), player={...finish}
  const results=field.results()
  assert.deepEqual(results[0],{id:0,rank:1,time:step/HZ})
  assert.equal(results[1].rank,1)
  assert.equal(results[1].time,step/HZ)
  assert.equal(results[2].rank,3)
  assert.deepEqual(field.snapshot(),before)
  assert.deepEqual(finish,player)
  assert.deepEqual(field.results(),results)

  // 別のレースでは最後まで1刻みずつ進め、コースから消えた車の時刻を記録する。
  const replay=make()
  for(let n=1;n<step;n++)replay.advance(0,0,0)
  const expected=[]
  let active=[0,...replay.snapshot().rivals.map(c=>c.id)]
  for(let n=step;n<60*HZ && active.length;n++){
    replay.advance(LENGTH,0,0)
    const remaining=replay.snapshot().rivals.map(c=>c.id)
    const rank=expected.length+1
    for(const id of active)if(!remaining.includes(id))expected.push({id,rank,time:n/HZ})
    active=remaining
  }
  assert.equal(results.length,8)
  assert.deepEqual(results,expected)
})

test('8台・3速度でフレームの途中に制動しても30/60/120Hzの順位と時刻が一致',()=>{
  for(const level of [0,1,2]){
    function run(rate){
      const tick=start(8,1,level)
      let p=tick(0)
      const frames=[]
      for(let i=0;i<1300&&!p.finished;i++){
        const {dx,brake}=radioControl(p,tune(1,level))
        const x=stickValue(dx)
        tick(i/10+.005,x,brake,true)
        for(let j=1;j<=rate/10;j++)p=tick(i/10+j/rate,x,brake,true)
        frames.push([p.rank,p.s,p.speed,p.time])
      }
      assert.ok(p.finished)
      return frames
    }
    const expected=run(30)
    assert.deepEqual(run(60),expected)
    assert.deepEqual(run(120),expected)
  }
})

test('密集しても横に割り込まず、先着車に塞がれずにゴールできる',()=>{
  for(let k=0;k<12;k++){
    const tick=start(8,k%3,k%3)
    let p=tick(0)
    for(let step=1;step<20000&&!p.finished;step++){
      const s=p.s
      p=tick(step/120,Math.sin(step*.0062*k),k===0,true)
      assert.ok(p.s>=s && p.rank>=1 && p.rank<=8)
      const cars=[p,...p.rivals]
      for(let i=1;i<cars.length;i++)for(let j=0;j<i;j++){
        const gap=Math.abs(cars[i].s-cars[j].s)%LENGTH
        assert.ok(Math.min(gap,LENGTH-gap)>=4.45-1e-7 ||
          Math.abs(cars[i].side-cars[j].side)>=2.14-1e-7)
      }
    }
    assert.ok(p.finished)
  }
})

test('周回線で遅れた車を追い抜く際、同じ場所に重ならず順位は累積距離で決める',()=>{
  const field=createRace(8,PROFILES[0])
  assert.equal(field.finish,LENGTH*2)
  let close=false, passed=false
  // 周回線上に自車を置き、後方から1周してくる隊列に進路を選ばせる。
  for(let i=1;i<=120*60;i++){
    const player=field.advance(0,0,0)
    const {rank,rivals}=field.snapshot()
    assert.equal(rank,8)
    for(const c of rivals) {
      const d=Math.abs(c.s-LENGTH)
      if(d>=4.45)continue
      close=true
      if(c.s>LENGTH)passed=true
      assert.ok(Math.abs(c.side-player.side)>=2.14)
    }
  }
  assert.ok(close && passed)
  assert.equal(place({s:LENGTH+1},[{s:LENGTH-1},{s:2}]),1)
  assert.equal(place({s:LENGTH-1},[{s:LENGTH+1},{s:2}]),2)
})

test('周回数に応じてゴールを切り替え、範囲外の設定を拒否する',()=>{
  const field=createRace(4,PROFILES[0],1)
  assert.equal(field.finish,LENGTH)
  const result=drive(true,PROFILES[0],{field})(80)
  assert.ok(result.finished && result.laps===1 && result.s===LENGTH)
  for(const laps of [0,-1,1.5,4,6,null,NaN,"3"])assert.throws(()=>createRace(4,PROFILES[0],laps),RangeError)
})

test('ライバルの強さは省略時に標準、範囲外は拒否する',()=>{
  const base=PROFILES[0]
  const a=createRace(6,base), b=createRace(6,base,2,1)
  for(let i=0;i<600;i++){
    a.advance(0,0,0)
    b.advance(0,0,0)
  }
  assert.deepEqual(a.snapshot(),b.snapshot())
  for(const value of [-1,1.5,3,'1',null,NaN]){
    assert.throws(()=>createRace(6,base,2,value),RangeError)
  }
})

test('順逆の全台数・全排気量で、やさしい・標準は強化し、各難度で2周3秒以上の差を保つ',t=>{
  t.after(()=>selectCourse(false))
  // v19で各排気量の先頭CPUが記録した2周最速（順逆・4/6/8台の最小値）。
  const previousBest=[[97.1,85.6,76.5],[89.1,78.3,69.8]]
  for(const reverse of [false,true])for(const count of [4,6,8])for(const [speed,base] of PROFILES.entries()){
    selectCourse(reverse)
    const arrival=[0,1,2].map(difficulty=>{
      const field=createRace(count,base,2,difficulty)
      for(let n=1;n<=120*120;n++){
        // 自車は発進線で静止。コースと相手の走りだけを比較する。
        field.advance(0,0,0)
        if(n%12===0 && field.snapshot().rivals.length<count-1)return n/120
      }
      assert.fail('2周してもライバルがゴールしない')
    })
    for(const [level,times] of previousBest.entries()){
      assert.ok(arrival[level]<=times[speed]-1.5,`${reverse} ${count}台 ${base.name} 難度${level} ${arrival}`)
    }
    if(base===PROFILES[2])assert.ok(arrival[2]<68)
    assert.ok(arrival[0]>arrival[1]+3 && arrival[1]>arrival[2]+3,`${reverse} ${count}台 ${base.name} ${arrival}`)
  }
})

test('手ごわいでは最高速型でも従来の中央走行だけでは勝てない',()=>{
  const profile=PROFILES[0]
  for(const machine of [0,2]){
    const car=tune(machine,0)
    const field=createRace(8,profile,2,2)
    const tick=drive(true,car,{field})
    let p=tick(0)
    for(let n=1;n<=750&&!p.finished;n++){
      const {dx}=control(p,car)
      const s=p.s%LENGTH
      const brake=(s>=HAIRPIN-3 && s<HAIRPIN+12) ||
        (s>=U_TURN-3 && s<U_TURN+42) || (s>=LAST_HAIRPIN-3 && s<LAST_HAIRPIN+34)
      p=tick(n/5,stickValue(dx),brake,true)
    }
    assert.ok(p.finished && p.hits===0)
    const results=field.results()
    assert.deepEqual(results.find(c=>c.id===0),{id:0,rank:p.rank,time:p.time})
    assert.ok(results[0].time<p.time-3)
    assert.ok(p.rank>1)
    assert.deepEqual(tick(200),p)
  }
})

test('1・2・3・5周の通過時刻が独立に計測した軌跡と一致し、最後の周でだけ完走する',()=>{
  for(const laps of [1,2,3,5]){
    const field=createRace(6,PROFILES[0],laps)
    const path=createRun()
    const tick=drive(true,PROFILES[0],{field,record:path.record})
    path.record(tick(0))
    const mid=tick(32)
    assert.ok(!mid.finished)
    const result=tick(350)
    assert.ok(result.finished)
    assert.equal(result.s,LENGTH*laps)
    assert.equal(result.lapTimes.length,laps)
    assert.deepEqual(mid.lapTimes,[])
    let sum=0
    for(const [i,duration] of result.lapTimes.entries()){
      assert.ok(duration>0)
      sum+=duration
      assert.ok(Math.abs(sum-path.timeAt((i+1)*LENGTH))<1e-8)
    }
    assert.ok(Math.abs(sum-result.time)<1e-8)
  }
})

// コース探索で得た操作例。実車と同じ入力で、カーブの内側を狙いつつ
// 短い切り返しは浅く抜ける。ブレーキは左の折り返しで使う。
function attackLine(level,count,laps,lookAhead,entry,release,apex=8){
  selectCourse(false)
  const marks=layout(false,true)
  const car=tune(2,level)
  const field=createRace(count,PROFILES[level],laps,2)
  const tick=drive(true,car,{field})
  tick.dash()
  let p=tick(0)
  for(let n=1;n<=laps*550&&!p.finished;n++){
    const s=(p.s+lookAhead)%LENGTH
    let offset=Math.sign(roadBend(p.s+lookAhead))*apex
    if(s<56)offset=s<26?1:-2
    if((s>128 && s<176) || (s>611 && s<665))offset=4
    for(const pad of [...marks.tapes,...marks.ramps])if(Math.abs(pad.s-s)<16)offset=pad.side
    for(const block of marks.blocks)if(Math.abs(block.s-s)<14)offset=-Math.sign(block.side)*3.5
    for(const [i,pen] of marks.pencils.entries()){
      const eta=p.time+(pen.s-p.s%LENGTH)/Math.max(1,p.speed)
      if(Math.abs(pen.s-s)<15)offset=pencilSide(eta,i)<2?6.5:-2
    }
    const target=pose(p.s+lookAhead,offset)
    const here=pose(p.s,p.side),a=here.yaw-p.heading
    const dx=target.x-here.x,dz=target.z-here.z
    const turn=2*(dx*Math.cos(a)-dz*Math.sin(a))/((dx*dx+dz*dz)*curvature(p.speed,1,car))
    const brake=route.bends.some(c=>c.k<-.052 && p.s%LENGTH>=c.s+entry && p.s%LENGTH<c.end-release)
    p=tick(n/10,Math.max(-1,Math.min(1,turn)),brake,true)
  }
  assert.ok(p.finished && !p.hits && p.boosts>0 && p.items.counts.tape && p.items.counts.jump)
  assert.equal(p.rank,1)
  return field.results().find(r=>r.id!==0).time-p.time
}

test('手ごわい8台もダッシュとドリフト、内側のライン、加速床を組み合わせれば抜ける',()=>{
  attackLine(0,8,2,22,3,13,7.5)
})

test('手ごわい6台で順走3周。全排気量で速い操作例の1〜2秒後に先頭CPUが着く',()=>{
  for(const [level,look,entry,release] of [[0,21,3,13],[1,22,3,13],[2,20,1,14]]){
    const gap=attackLine(level,6,3,look,entry,release)
    assert.ok(gap>=1 && gap<=2,PROFILES[level].name+' '+gap+'秒差')
  }
})
