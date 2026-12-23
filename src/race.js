import {greenSide} from './traps.js'
import {createItems,layout,pencilSide,obstacleLanes} from './gimmicks.js'
import {HZ} from './handling.js'
import {route,LENGTH,LAP_CHOICES,DEFAULT_LAPS,autoSpeed,roadBend,pose,EDGE,RACE_EXTRA} from './drive.js'

const dt=1/HZ
const constrain=(x,d)=>Math.max(-d,Math.min(x,d))
const outside=EDGE+RACE_EXTRA-.85
const lane=outside/3
const lanes=[-3,-2,-1,0,1,2,3].map(i=>i*lane)
export function gridSide(row) {
  return row%2 ? outside-.65 : lane+.55
}
const width=2.14
const length=4.45
// 順位は累積距離、近接判定だけは前後半周以内の符号付き距離を使う。
const gap=d=>d-LENGTH*Math.round(d/LENGTH)

// 到着した刻みは固定する。同じ刻みでラインを越えた車は同順位。
export function place(player,cars){
  let rank=1
  for(const c of cars){
    if(player.finished ? c.finished && c.finishStep<player.finishStep : c.finished || c.s>player.s)rank++
  }
  return rank
}

// 進路上の車との距離を見て、横に空きがあるときだけ抜きに行く。
function pickLane(car,all,marks,difficulty,time) {
  const s=car.s%LENGTH
  const expert=difficulty===2
  const ahead=mark=>mark.s>s && mark.s-s<(expert ? 47 : 38)
  // 通過中に転がってくる範囲を予測し、中央を横切っても左右両方に逃げられるようにする。
  const lap=Math.floor(car.s/LENGTH)
  const index=marks.pencils.findIndex(ahead)
  let left=Infinity,right=-Infinity
  if(index>=0){
    const distance=marks.pencils[index].s-s
    const eta=time+distance/Math.max(10,car.speed)
    const window=expert ? .23 : .14
    const start=pencilSide(Math.max(time,eta-window),index)
    const end=pencilSide(eta+window,index)
    const fallen=obstacleLanes(marks,lap,marks.pencils[index],eta)
    left=fallen ? fallen.left-1.2 : Math.min(start,end)-1.8
    right=fallen ? fallen.right+1.2 : Math.max(start,end)+1.8
  }
  // 標準では得意な車だけが積極的に仕掛けを使い、手ごわいでは全車が狙う。
  const attack=car.s>(expert ? 15 : 32) && (expert || (difficulty===1 && car.id%2===0))
  const bend=attack ? roadBend(car.s+(expert ? 18 : 15)) : 0
  // 先に障害物を読み、加速床へ寄るのは少し待つ。早く寄るとカーブで大回りになる。
  const pad=mark=>mark.s>s && mark.s-s<(expert ? 32 : 38)
  const boost=attack && (marks.tapes.find(pad) ?? marks.ramps.find(pad))
  const block=difficulty && marks.blocks.find(ahead)
  const scattered=block && obstacleLanes(marks,lap,block,time+(block.s-s)/Math.max(10,car.speed))
  const pool=marks.pools?.find(ahead)
  const gate=marks.signals?.find(ahead)
  const green=gate && greenSide(gate,time+(expert?(gate.s-s)/Math.max(10,car.speed):0))
  let best=-Infinity
  for(const lane of lanes) {
    const shift=lane-car.side
    let cost=Math.abs(shift)*.47+Math.abs(lane-car.home)*.15
    if(pool && Math.abs(lane-pool.side)<pool.width/2+.3)cost+=[1,5,10][difficulty]
    if(gate && green*lane<1)cost+=[1,6,11][difficulty]
    if(lane>=left && lane<=right)cost+=expert ? 12 : difficulty ? 6 : 2
    if(boost)cost+=Math.abs(lane-boost.side)
    else if(bend)cost+=Math.abs(lane-(expert ? 5.5 : 4.5)*Math.sign(bend))*.8
    if(block && (scattered ? lane>scattered.left-1.2 && lane<scattered.right+1.2 : Math.abs(lane-block.side)<block.width/2+1.2))cost+=expert ? 9 : 5
    for(const o of all) {
      if(o===car||o.finished)continue
      const d=gap(o.s-car.s)
      // 周回遅れの車には早めに進路を決め、1秒以内に追いつく車の前を横切らない。
      const closing=car.speed-o.speed
      const look=Math.max(19,closing*1.6)
      if(d>look || d < -Math.max(12,-closing*1.2))continue
      const between=(o.side-lane)*(o.side-car.side)<=0
      const blocked=Math.abs(lane-o.side)<width+.55
      // 並走中に目の前を横切らない。外へ逃げるラインも候補に残す。
      if(Math.abs(d)<9 && (between||blocked))cost+=60
      else if(d<0 && (blocked||between) && -d < -closing*1.2+6)cost+=12
      else if(d>0 && (blocked || (between && d<closing)))cost+=(look-d)*.66
    }
    if(-cost>best){best=-cost;car.target=lane}
  }
}

// コースの中心線に沿った距離と横位置で競う。全車を同じ120Hzで進める。
export function createRace(count,base,laps=DEFAULT_LAPS,difficulty=1){
  if(![4,6,8].includes(count))throw new RangeError('台数')
  if(!LAP_CHOICES.includes(laps))throw new RangeError('周回数')
  if(![0,1,2].includes(difficulty))throw new RangeError('ライバルの強さ')
  const finish=LENGTH*laps
  const expert=difficulty===2
  // 進路を選び直す間隔は0.2、0.15、0.1秒。排気量が小さくても出口加速の距離をほぼそろえる。
  const decisionSteps=[24,18,12][difficulty]
  const exitBoost=[1,1.12,1.18][difficulty]
  const exitSteps=Math.round(.7*HZ*28/base.max)
  // 手ごわいの順走では内外の距離差を全て反映。逆走は連続カーブで内側を取り続ける
  // CPUが有利すぎるため、ラインによる差を少し抑える。順位やプレイヤーの速さには依存しない。
  const lineWeight=[.35,route.reverse ? .61 : .81,route.reverse ? .75 : 1][difficulty]
  const cornerAdjustment=[-.015,.015,.022][difficulty]
  // 台数で変わるスタート位置の差を、走る距離に応じて均す。
  const gridPenalty=(count-4)*4.4/finish
  const lateralLimit=[4.8,6.4,8][difficulty]
  const player={id:0,s:0,side:0,speed:0,finished:false}
  const cars=Array.from({length:count-1},(_,i)=>{
    const home=(i%2===0 ? -1 : 1)*gridSide(Math.floor(i/2))
    const s=(Math.floor(i/2)+1)*6.8
    // 隣の列と得意区間をずらし、スタート順とゴール順を固定しない。
    const normal=[.905,.955,.925,.948,.892,.919,.881][i]
    // やさしいは先頭を中心に速くし、後続は基本操作でも追い抜ける余地を残す。
    // 手ごわいでも車両の最高速と旋回限界を超えない。順位による補正はしない。
    const hard=normal+(normal>.94 ? .077 : .069)
    const pace=[.858+(normal-.881)*1.25,normal+.05,hard][difficulty]
    const corner=Math.min(1,.967+.009*((i+1)%4)+cornerAdjustment)
    return {id:i+1,s,distance:0,side:home,home,target:home,heading:0,speed:0,exitUntil:0,arc:0,braking:false,finished:false,pace,corner}
  })
  const centers=cars.map(c=>pose(c.s,c.side))
  const all=[player,...cars]
  const marks=layout(route.reverse,true,route.stage,LENGTH)
  const items=all.map(()=>createItems(marks,LENGTH,true))
  let step=0, lastCrossing=0
  const lapTimes=[]
  const order=all.slice()
  // 同じ相手とこすり続けた時間を記録し、離れるまでは重ねて減速させない。
  const touch=new Int32Array(count*count).fill(-HZ)
  const impact=new Int32Array(count).fill(-HZ)
  let contacts=0
  function collide(a,b,sideways){
    const pair=Math.min(a.id,b.id)*count+Math.max(a.id,b.id)
    const fresh=step-touch[pair]>HZ*.35
    touch[pair]=step
    if(!fresh)return
    function slow(car,loss){
      // 連鎖衝突も一度だけ。前の車に合わせて既に落ちた分は二重に引かない。
      if(step-impact[car.id]<HZ*.65 || car.speed<1)return
      impact[car.id]=step
      car.speed*=1-loss
      if(!car.id)contacts++
    }
    if(sideways){
      const sign=Math.sign(b.lateral-a.lateral)
      const lateral=(car,dir)=>Math.max(0,(car.side-car.lateral)*dir*HZ)
      // 相手に横から当てられた側にも、軽い衝撃だけ返す。
      const intoA=lateral(a,sign),intoB=lateral(b,-sign)
      slow(a,intoA>0 ? .06+.03*Math.min(1,intoA/5) : .03)
      slow(b,intoB>0 ? .06+.03*Math.min(1,intoB/5) : .03)
    }else{
      // 追突は後続のみ。速度差が大きいときは前車に速度を合わせる方を優先。
      slow(b,.09+.03*Math.min(1,Math.max(0,b.speed-a.speed)/6))
    }
  }
  function advance(s,side,speed,bodyAngle=0) {
    step++
    for(const c of all)if(!c.finished){c.prev=c.s;c.lateral=c.side}
    if(!player.finished){
      // 加速だけ短く抑える。ブレーキや別の衝撃による減速は妨げない。
      if(step-impact[0]<=HZ*.2 && speed>player.speed)speed=player.speed+(speed-player.speed)*.25
      Object.assign(player,{s,side,speed})
    }
    for(const c of cars){
      if(c.finished)continue
      if((step+7*c.id)%decisionSteps===1)pickLane(c,all,marks,difficulty,step*dt)
      // 先行型と追い上げ型。プレイヤーの順位で速度を上げ下げしない。
      const surge=(c.id%2 ? -.012 : .018)*Math.cos(Math.PI*c.s/finish)
      const pace=c.pace-gridPenalty+surge+.028*Math.sin(c.s*.032+2*c.id)
      const bend=roadBend(c.s)
      // 大きく曲がり切った直後の直線だけ、ドリフト出口相当の加速を得る。
      // 途中でぶつかった場合は溜めた旋回量と加速を破棄。仕掛けとは重ねない。
      if(exitBoost>1){
        if(items[c.id].penalty || step-impact[c.id]<=HZ*.2){
          c.arc=0
          c.exitUntil=0
        }else if(!bend){
          if(Math.abs(c.arc)>.8)c.exitUntil=step+exitSteps
          c.arc=0
        }else if(c.arc*bend<0)c.arc=0
      }
      const boost=Math.max(items[c.id].gain,step<c.exitUntil ? exitBoost : 1)
      const aim=Math.min(base.max*pace,autoSpeed(c.s,base)*c.corner)*boost
      c.braking=c.speed>aim+.07
      const gain=Math.min(step-impact[c.id]<=HZ*.2 ? .25 : 1,1-.8*items[c.id].penalty)
      c.speed+=constrain(aim-c.speed,(c.speed>aim?base.brake:base.acceleration*(.82+.04*(c.id%5))*(boost>1 ? 1.8 : 1)*gain)*dt)
      const lateral=constrain((c.target-c.side)*2.6,Math.min(items[c.id].wet?lateralLimit*.72:lateralLimit,c.speed*(expert ? .32 : .25)))
      c.side+=lateral*dt
      // 横移動分を差し引き、実際の進路から中心線上の進行量へ換算する。
      c.s+=Math.sqrt(Math.max(0,c.speed*c.speed-lateral*lateral))*dt/(1-lineWeight*c.side*bend)
      if(exitBoost>1 && !items[c.id].penalty)c.arc+=bend*(c.s-c.prev)
    }
    // コース上で最も広い車間を切れ目にすると、周回線をまたぐ車列も
    // 物理的な先頭から処理できる。順位用の走行距離は動かさない。
    order.sort((a,b)=>b.prev%LENGTH-a.prev%LENGTH||a.id-b.id)
    let first=0,space=0
    for(let i=0;i<count;i++){
      const interval=order[(i+count-1)%count].prev%LENGTH-order[i].prev%LENGTH+(i===0?LENGTH:0)
      if(interval>space){first=i;space=interval}
    }
    // 並走中の割り込みは横方向だけ受け止め、追突時は後続の進行を抑える。
    // 3台以上が横並びの時は1台の横移動を戻すと、隣の車にも影響する。
    // 戻すのは各車一度だけ。前後の詰まりは先頭から順に解消する。
    for(let pass=0;pass<count;pass++){
      let recheck=false
      for(let i=1;i<order.length;i++){
        const back=order[(first+i)%count]
        if(back.finished)continue
        for(let j=0;j<i;j++){
          const front=order[(first+j)%count]
          if(front.finished || Math.abs(front.side-back.side)>=width)continue
          const distance=gap(front.s-back.s)
          if(Math.abs(distance)>=length-1e-9)continue
          const sideways=Math.abs(front.lateral-back.lateral)>=width
          collide(front,back,sideways)
          if(sideways){
            front.side=front.lateral
            back.side=back.lateral
            recheck=true
          }else{
            back.s=Math.max(back.prev,back.s+distance-length)
            back.speed=Math.min(back.speed,front.speed)
            back.braking=true
          }
        }
      }
      if(!recheck)break
    }
    for(const c of cars){
      if(c.finished)continue
      // 進路変更と内外周の差、接触で進めなかった分も車輪の回転に反映する。
      const old=centers[c.id-1], center=pose(c.s,c.side)
      c.distance+=Math.hypot(center.x-old.x,center.z-old.z)
      centers[c.id-1]=center
      const angle=Math.atan2((c.side-c.lateral)*HZ,Math.max(5,c.speed))
      c.heading+=constrain(angle-c.heading,1.4*dt)
    }
    for(const c of all){
      if(c.finished)continue
      c.speed=items[c.id].advance(c.s,c.side,c.speed,step,c.id?c.heading:bodyAngle)
      if(c.s>=finish){
        c.s=finish
        c.finished=true
        c.finishStep=step
      }
    }
    // レースは軌跡全体を保存せず、走行ステップの間で周回線を通過した時刻だけ残す。
    const line=(lapTimes.length+1)*LENGTH
    if(player.prev<line && player.s>=line){
      const crossing=player.finished ? step/HZ : (step-1+(line-player.prev)/(player.s-player.prev))/HZ
      lapTimes.push(crossing-lastCrossing)
      lastCrossing=crossing
    }
    return player
  }
  let atFinish
  function snapshot(){
    if(atFinish)return structuredClone(atFinish)
    return {contacts,contactTime:Math.max(0,.55-(step-impact[0])/HZ),rank:place(player,cars),total:count,laps,lapTimes:lapTimes.slice(),rivals:cars.filter(c=>!c.finished).map(c=>({...c,items:items[c.id].snapshot(step/HZ)}))}
  }
  function results(){
    if(!player.finished)return []
    // 表示は自車のゴール時点で止め、未完走の車だけ同じ時計で走らせる。
    atFinish??=snapshot()
    while(cars.some(c=>!c.finished))advance()
    return all.slice().sort((a,b)=>a.finishStep-b.finishStep).map(c=>({
      id:c.id,rank:place(c,all),time:c.finishStep/HZ
    }))
  }
  return {advance,snapshot,results,finish,playerItems:items[0]}
}
