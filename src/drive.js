import {DASH_LIMIT} from './start.js'
import {createItems,layout} from './gimmicks.js'
import { HZ, createDrift, settle, slideStep } from './handling.js'
// 最高速の最小半径は20。減速すると小さく回れる。3段階で指の感覚をそろえる。
function profile(name,max) {
  return {name,max,acceleration:max/1.1,brake:max*.72,grip:max*max/20,turn:8}
}
export const PROFILES = [profile('50cc',22),profile('100cc',25),profile('150cc',28)]
export const MAX_SPEED = PROFILES[0].max
export const EDGE = 4.5
export const RACE_EXTRA = 5
export const TRACK_SAMPLES = 24
const DT = 1 / HZ
const WHEELBASE = 2.38
const LOCK = .28
const clamp = (v,limit) => Math.max(-limit,Math.min(limit,v))

// 道の中心線。右旋回を正とし、Three.js の Y 軸回転だけ符号を逆にする。
function at(part, s) {
  const d = s - part.s
  const a = part.angle
  const k = part.k
  const b = a + d * k
  return {
    x: part.x + (k ? (Math.cos(a) - Math.cos(b))/k : d * Math.sin(a)),
    z: part.z - (k ? (Math.sin(b) - Math.sin(a))/k : d * Math.cos(a)),
    angle:b, s
  }
}
function pathBuilder() {
  const sections=[]
  function tail() { return at(sections.at(-1),sections.at(-1).end) }
  function segment(length,k=0) {
    const prev = sections.at(-1)
    const start = prev ? at(prev,prev.end) : {s:0,x:0,z:0,angle:0}
    sections.push({...start,k,end:start.s+length})
  }
  function arc(radius, angle) {
    segment(Math.abs(radius * angle), Math.sign(angle)/radius)
  }
  function wave(radius,angle) {
    arc(radius,angle)
    arc(radius,-2*angle)
    arc(radius,angle)
  }
  return {sections,segment,arc,wave,tail}
}

const {sections,segment,arc,tail}=pathBuilder()
segment(4)
arc(22/.45,.45)
segment(8)
arc(22/.45,-.45)
arc(17,Math.PI/2)
segment(18)
arc(18,Math.PI/2)
arc(23,-.51)
arc(23,1.02)
arc(23,-.51)
// 時計の手前でブレーキを合わせ、長い直線に向けて立ち上がる。
segment(60)
export const HAIRPIN = tail().s
arc(12.5,Math.PI/2)
export const STRAIGHT = tail().s
segment(tail().x+59)
arc(21,Math.PI/2)
segment(tail().z-4)
export const U_TURN = tail().s
arc(18,-Math.PI)
segment(35)
arc(25,Math.PI)
// 本棚の切り返しからラジオ、窓際へ。曲率と接線を保って次の直線をつなぐ。
arc(28,-.48)
arc(28,.96)
arc(28,-.48)
segment(tail().z+28)
export const RADIO = tail().s
arc(24,Math.PI/2)
segment(-53-tail().x)
arc(21,Math.PI/2)
segment(15-tail().z)
export const LAST_HAIRPIN = tail().s
arc(16,-Math.PI)
segment(tail().z)

// 岬の先端を大きく回り、折り返して海沿いの直線へ。
function cape() {
  const {sections,segment,arc,wave,tail}=pathBuilder()
  segment(58)
  wave(40,-.49)
  arc(32,Math.PI/2)
  segment(40)
  arc(33,Math.PI)
  segment(17)
  arc(16,-Math.PI)
  segment(118)
  arc(26,Math.PI/2)
  wave(34,.65)
  segment(36)
  arc(28,Math.PI/2)
  wave(26,-.57)
  arc(22,Math.PI/2)
  segment(60)
  arc(18,-Math.PI)
  segment(75)
  arc(22,Math.PI/2)
  segment(tail().x-22)
  arc(22,Math.PI/2)
  segment(tail().z)
  return sections
}

// 街区を縫って走り、奥の二重の折り返しから中央の大通りに出る。
function town() {
  const {sections,segment,arc,wave,tail}=pathBuilder()
  segment(55)
  arc(22,-Math.PI/2)
  segment(38)
  arc(27,Math.PI)
  wave(24,.58)
  segment(102)
  arc(22,-Math.PI/2)
  segment(30)
  arc(24,Math.PI/2)
  wave(28,.58)
  arc(20,Math.PI/2)
  segment(105)
  arc(16,Math.PI)
  segment(43)
  arc(21,-Math.PI)
  wave(27,-.54)
  segment(120)
  arc(25,Math.PI/2)
  segment(19)
  arc(23,Math.PI/2)
  wave(26,.62)
  segment(9)
  arc(18,-Math.PI)
  segment(90)
  arc(tail().x/2,Math.PI)
  segment(tail().z)
  return sections
}

export const LAP_CHOICES = [1,2,3,5]
export const DEFAULT_LAPS = 2
// 石橋だけ逆走は定規前の直線から発進する。路面の座標系を走行方向に揃え、
// 操舵、車間、ゴースト、地図はどちらも同じ累積距離で扱う。
function course(sections,stage,reverse) {
  const length=sections.at(-1).end
  const reverseStart=stage===0 ? 334 : 0
  const parts=reverse ? sections.map(p=>{
    const end=at(p,p.end)
    const wrap=p.s>=reverseStart ? length : 0
    return {...end,s:reverseStart-p.end+wrap,end:reverseStart-p.s+wrap,
      k:-p.k,angle:end.angle+Math.PI-(wrap?2*Math.PI:0)}
  }).reverse() : sections
  // 発進位置をまたぐ直線を分割し、最大周回分と前後1周ずつの余白を生成。
  const spin=reverse ? -2*Math.PI : 2*Math.PI
  const lap=parts.flatMap(p=>{
    if (p.s>=0) return p
    return [{...at(p,0),end:p.end,k:0},{...p,s:p.s+length,end:length,angle:p.angle+spin}]
  }).sort((a,b)=>a.s-b.s)
  const segments=Array.from({length:Math.max(...LAP_CHOICES)+2},(_,i)=>i-1).flatMap(i=>lap.map(p=>({
    ...p,s:p.s+i*length,end:p.end+i*length,angle:p.angle+i*spin
  })))
  const bends=lap.filter(p=>p.k)
  const corners=bends.filter(p=>Math.abs(p.k)>1/19 && ((p.end-p.s)*Math.abs(p.k)>2 || Math.abs(p.k)>1/14))
  // 単独の計測区間は進行方向ごとに最長の直線と半径16の折り返し（石橋はマグ前）。
  const straight=lap.filter(p=>!p.k).reduce((a,b)=>a.end-a.s>b.end-b.s ? a : b)
  const mug=corners.find(p=>Math.abs(p.k)===1/16)
  const bridge=stage===0 ? (reverse ? reverseStart-29.5 : 29.5) : (straight.s+straight.end)/2
  return {segments,bends,corners,straight,mug,bridge,reverse,stage,length,reverseStart}
}
const courses=[sections,cape(),town()].map((path,stage)=>[course(path,stage,false),course(path,stage,true)])
export let route=courses[0][0]
export let LENGTH=route.length
export let REVERSE_START=route.reverseStart
export function selectCourse(reverse,stage=0) {
  route=courses[stage][Number(reverse)]
  LENGTH=route.length
  REVERSE_START=route.reverseStart
}

// 未開放コースの下見でも、現在の走路と計測距離は変更しない。
export function trackPreview(stage,reverse=false) {
  const {length,segments,bends}=courses[stage][Number(reverse)]
  const points=Array.from({length:Math.ceil(length/2)+1},(_,i)=>{
    const s=Math.min(i*2,length)
    const {x,z,angle}=at(section(s,segments),s)
    return {x,z,yaw:-angle}
  })
  return {length,points,bends:bends.length}
}
export const roadBend=s=>section(s).k
function section(s,circuit=route.segments) {
  let lo=0,hi=circuit.length-1
  while(lo<hi) {
    const mid=(lo+hi)>>1
    if(s<circuit[mid].end) hi=mid
    else lo=mid+1
  }
  return circuit[lo]
}
export function pose(s, offset=0) {
  const {x,z,angle} = at(section(s),s)
  return {x:x+offset*Math.cos(angle),z:z+offset*Math.sin(angle),yaw:-angle}
}

// 道の曲率や走行速度にかかわらず、車体から見たカメラ位置と向きを保つ。
export function chase(s,side,heading=0) {
  const car = pose(s,side)
  const yaw = car.yaw-heading
  return {x:car.x+7.5*Math.sin(yaw),z:car.z+7.5*Math.cos(yaw),yaw}
}

// 仮想の前輪を切った角度と、タイヤが路面に伝えられる横加速度の小さい方を使う。
export function curvature(speed,steer,profile=PROFILES[0]) {
  return clamp(Math.tan(LOCK*steer)/WHEELBASE, profile.grip / Math.max(.01,speed*speed))
}

// 走行した世界座標を直前の区間付近に投影する。区間をまたぐ場合だけ再計算。
// 円弧では接線・法線成分から中心角を求めるため、小刻みな直進でも角度がずれない。
function project(s,x,z) {
  let offset
  for (let i=0;i<4;i++) {
    const part=section(s)
    const p=at(part,s)
    const sin=Math.sin(p.angle), cos=Math.cos(p.angle)
    const forward=(x-p.x)*sin-(z-p.z)*cos
    offset=(x-p.x)*cos+(z-p.z)*sin
    if (Math.abs(forward)<1e-10) break
    s+=part.k ? Math.atan2(forward*part.k,1-offset*part.k)/part.k : forward
  }
  return {s,side:offset}
}

// 見本は中心線上を走り、進入前にその先の曲率に合わせて減速する。
export function autoSpeed(s,profile) {
  // 周回が進んでも先読みする区間の数を一定に保つ。
  s%=LENGTH
  let allowed=profile.max
  for (const part of route.segments) {
    if (part.s-s>profile.max*profile.max/(2*profile.brake)+profile.max*DT*2) break
    if (!part.k || part.end<=s) continue
    const gap=Math.max(0,part.s-s-profile.max*DT*2)
    allowed=Math.min(allowed,Math.sqrt(profile.grip/Math.abs(part.k)+2*profile.brake*gap))
  }
  return allowed
}

// 車体前後を含めた横幅の余裕。進行方向と車体の向きは別に扱う。
export function drive(manual=false,profile=PROFILES[0],{wallTime=.55,drift=true,record,field}={}) {
  const finish = field?.finish ?? LENGTH
  const items=field?.playerItems ?? createItems(layout(route.reverse,false,route.stage,LENGTH),LENGTH,false)
  let dashEnd=0
  const edge = EDGE + (field ? RACE_EXTRA : 0)
  const boundary = angle => edge - 1.25*Math.abs(Math.sin(angle))
  let s=0, side=0, heading=0, steer=0, speed=0, distance=0, hits=0, steps=0
  let cornerLoss=0
  let braking=false, wall=0, contactTime=0, separated=0, hold=0, shock=0, graze=0
  let glide=0, glideSide=0, fastHit=0
  let slip=0, spin=0, recovery=0, maxBias=0, slipRate=0, viewOffset=0, viewRate=0
  const slide=createDrift(manual && drift)
  const tracks=[], puffs=[]

  function pedal(down) {
    slide.pedal(down,!wall && (!recovery || Math.abs(slip)<.12) && speed>=profile.max*.72 && s<finish)
  }

  function advance(direction,brake,analog) {
    if (!manual) {
      const target=autoSpeed(s,profile)
      braking=target<speed-1e-8
      speed+=clamp(target-speed,(braking ? profile.brake : profile.acceleration)*DT)
      const travel=speed*DT
      distance+=travel
      s+=travel
      steer=Math.atan(WHEELBASE*section(s).k)/LOCK
      return
    }
    const demand=clamp(direction,1)*(items.wet ? .72 : 1)
    braking=brake
    pedal(brake)
    slide.before(demand,slip)
    const drag=wall && demand*wall>=0 ? Math.min(.2,Math.max(0,contactTime-.15)*.55) : 0
    const dash=steps<dashEnd && !wall
    const winding=items.gain>1 && !wall
    // 小さな修正は自由に。深く切るほど横方向の負荷が増え、通常旋回で速度を失う。
    // 押し始めと切り戻しをなだらかにし、短い連打で損失を打ち消せないようにする。
    const load=Math.max(0,(Math.abs(demand)-.35)/.65)
    const gripTurn=!brake && !slide.direction && !dash && !winding && !slide.boosting && !wall
    const loss=gripTurn ? .21*load*(2-load) : 0
    cornerLoss+=clamp(loss-cornerLoss,DT*(loss>cornerLoss ? .54 : .8))
    // テープとドリフト出口が重なる場合も、制動を優先しつつ加速は強い方だけを使う。
    const gain=Math.max(dash ? 1.16 : 1,winding ? items.gain : 1,slide.boosting ? 1.18 : 1)
    const target=(brake ? (slide.direction ? .82 : .74) : gain>1 ? gain : 1-Math.max(drag,cornerLoss))*profile.max
    const decel=slide.direction ? profile.brake*.5 : speed>profile.max && !brake ? profile.max*.6 : profile.brake
    const accel=slide.direction ? 0 : profile.acceleration*(1-.8*items.penalty)*(dash ? 2.8 : slide.boosting || winding ? 1.8 : 1)
    if (hold>0) hold--
    if (!hold || speed>target) speed+=clamp(target-speed,(speed>target ? decel : accel)*DT)
    const input=analog ? Math.atan(WHEELBASE*curvature(speed,1,profile)*demand)/LOCK : demand
    if (wall*demand<0 && wall*steer>0) steer=0
    steer=input===0 ? 0 : steer+clamp(input-steer,profile.turn*DT)
    const travel=speed*DT
    const car=pose(s,side)
    const angle=heading-car.yaw
    const oldBody=heading+slip
    const oldView=heading+viewOffset
    const kinematic=curvature(speed,steer,profile)*speed
    let rate=kinematic
    const pressing=recovery && wall && demand*wall>0 && heading*wall>=-1e-6
    if (slide.direction) recovery=0
    if (recovery) {
      // 自分で壁から切り返したら、追加の減衰を徐々に解き、次のドリフトを妨げない。
      if (demand*recovery<0) {
        shock=Math.max(0,shock+6*DT*demand*recovery)
        graze=0  // 逆舵では車体の素早い復元に合わせ、視点の遅れを残さない。
      }
      // 位置の拘束を解いた後も回転の勢いを残す。壁へ引き戻さない。
      const bias=pressing ? maxBias*demand : 0
      const duration=demand*recovery<0 ? Math.min(.32,wallTime) : wallTime+.14*shock
      ;[slip,slipRate]=settle(pressing ? oldBody : slip,slipRate,bias,duration)
      if (!wall && Math.abs(slip)<.003 && Math.abs(slipRate)<.04) {
        recovery=slip=slipRate=0
      }
      spin=kinematic+slipRate
    } else if (slide.direction) {
      const motion=slideStep(speed,steer,profile.grip,kinematic,slip,spin,slide.loose,slide.direction,demand)
      slip=motion.angle
      spin=motion.spin
      rate=motion.rate
      slipRate=spin-rate
    } else if (slip || slipRate) {
      ;[slip,slipRate]=settle(slip,slipRate,0,.20)
      if (Math.abs(slip)<.0001 && Math.abs(slipRate)<.002) slip=slipRate=0
      spin=kinematic+slipRate
    } else spin=kinematic
    if (viewOffset || viewRate) {
      // 浅い接触では、視点だけ先に戻って車が跳ねて見えないようにする。
      // 車体の基準時間に寄せ、遅めの設定でもカメラの遅れは抑える。
      const viewTime=.44+.19*shock+graze*Math.min(.17,Math.max(0,wallTime-.44))
      ;[viewOffset,viewRate]=settle(pressing ? oldView : viewOffset,viewRate,0,viewTime)
      if (Math.abs(viewOffset)<.0001 && Math.abs(viewRate)<.002) viewOffset=viewRate=0
    }
    // 内側の壁が曲がっていく時、衝突直後の接線のまま直進すると中央へ離れてしまう。
    // 浅く触れた直後だけ、接線が曲がった分を実際の進路に反映する。
    if (glide>0) {
      // 高速時は鼻先が戻っただけで壁との隙間が開く。中心が離れるまでは
      // 短く接線に沿わせ、逆舵やドリフトなら次の刻みから自分の操舵に戻す。
      const sign=Math.sign(glideSide)
      // 大きくハンドルを切るほど補助を減らす。残り0.25秒で自然な旋回へ戻す。
      const assist=fastHit*(1-demand*demand)*Math.min(1,glide/(HZ*.25))
      const clear=!wall && (!assist || sign*(glideSide-side)>=.5*assist)
      if (clear || demand*sign<0 || slide.direction) glide=0
      else {
        const ahead=s+travel/(1-side*section(s).k)
        const tangent=(car.yaw-pose(ahead).yaw)/DT
        const tight=Math.min(1,Math.max(0,sign*tangent-.65))
        // 幅を広げたレースの内壁は同じカーブでも半径が小さい。
        const follow=Math.min(.6+(field?3.4:2.4)*tight*assist,sign*tangent)*Math.min(1,glide/(HZ*.1))
        if (follow>0 && sign*rate<follow) rate=sign*follow
        glide--
      }
    }
    const requested=rate*DT
    const turn=clamp(requested,Math.max(0,Math.PI/2-.002-Math.sign(requested)*heading))
    const mid=angle+turn/2
    const point=project(s,car.x+travel*Math.sin(mid),car.z-travel*Math.cos(mid))
    const relative=angle+turn+pose(point.s).yaw
    if (pressing) {
      // 押し込み中は接線に対する角度をばねで直接解く。進路の再投影を重ねない。
      slip-=relative
      viewOffset-=relative
    }
    const limit=boundary(relative+slip)
    if (Math.abs(point.side)>=limit-1e-8) {
      const sign=Math.sign(point.side)
      const first=sign!==wall
      if (first) {
        hits++
        wall=sign
        contactTime=0
        const normal=Math.sin(sign*relative)
        const impact=Math.min(1,Math.max(0,(normal-.12)/.52))
        // 減速前の車速と入射角で一度だけ判定。低速・浅い接触では従来のまま。
        // 通常旋回で先に落ちた速度を考慮して、壁の減速を二重に掛けない。
        const loaded=brake ? 0 : cornerLoss
        const fast=Math.min(1,Math.max(0,(speed/profile.max+loaded-.82)/.18))
        const deep=Math.min(1,Math.max(0,(normal-.4)/.25))
        shock=fast*deep
        // 100cc最速車の25.5から150cc最遅車の約27.4まで連続的に効かせる。
        // ドリフト中は制動で速度が落ちても車体の回転が大きいため通常最高速を使う。
        const approach=slide.direction ? Math.max(speed,profile.max) : speed+loaded*profile.max
        fastHit=Math.min(1,Math.max(0,(approach-25.5)/1.9))
        // 壁と約23度までは全量、30度までに滑らかに従来の戻りへ。
        graze=wallTime && normal>0 ? Math.min(1,Math.max(0,(.5-normal)/.1)) : 0
        glide=Math.round(HZ*.60*graze)
        glideSide=sign*limit
        const retained=1-(.25*impact*impact+.17*shock)
        speed=Math.max(speed*retained,Math.min(.58*profile.max,.75*speed))
        hold=Math.round(HZ*(.10*impact+.08*shock))
      }
      separated=0
      contactTime+=DT
      slide.cancel()
      const along=speed*DT/(1-side*section(s).k)
      if (wallTime===0) {
        // 前版の補正速度を比較用に残す。
        s+=along
        const into=sign*(angle+turn+pose(s).yaw)
        const away=demand*sign<0 ? .14 : 0
        heading=sign*(into-Math.max(0,clamp(into+away,3.3*DT)))
        side=sign*boundary(heading+slip)
      } else {
        // 接触までは元の軌道、その後だけ接線へ。内外周で進む距離を補正。
        const gap=Math.max(0,boundary(oldBody)-side*sign)
        const over=Math.max(0,point.side*sign-limit)
        const fraction=gap>1e-8 ? gap/(gap+over) : 0
        s+=(point.s-s)*fraction+along*(1-fraction)
        const into=angle+turn+pose(s).yaw
        const redirect=sign*Math.max(0,sign*into)
        heading=into-redirect
        // 速度だけを先に曲げ、車体・視点は衝突前の角度から連続させる。
        slip+=redirect
        viewOffset+=redirect
        if (first) {
          maxBias=Math.min(Math.PI/18,Math.max(0,sign*slip))
          slipRate=clamp(spin,1.5)
        }
        recovery=sign
        const edge=boundary(heading+slip)
        side=sign*Math.min(edge,sign*side+fraction*sign*(point.side-side))
      }
    } else {
      s=point.s
      side=point.side
      heading=relative
      if (pressing) contactTime+=DT
      if (wall && ++separated>=12 && side*wall<limit-.15) {
        wall=0
        contactTime=0
      }
      slide.after(turn,slip)
    }
    if (wallTime && recovery) {
      // 押し続けたときも切り込みが積み上がらないよう回転量を制限する。
      const road=pose(s).yaw-car.yaw
      const body=oldBody+road, view=oldView+road
      const cap=wall && wall*demand>=0 ? Math.max(maxBias,wall*oldBody) : Infinity
      const next=wall ? wall*Math.min(cap,wall*(heading+slip)) : heading+slip
      // 強い接触では向きの戻りも抑える。逆舵による実際の進路変更は制限しない。
      const damping=demand*recovery<0 ? shock : Math.max(shock,fastHit*(1+.25*shock))
      slip=body+clamp(next-body,(3.2-1.05*damping)*DT)-heading
      viewOffset=view+clamp(heading+viewOffset-view,(2.8-.82*damping)*DT)-heading
      side=clamp(side,boundary(heading+slip))
    }
    const arrived=pose(s,side)
    distance+=Math.hypot(arrived.x-car.x,arrived.z-car.z)
  }

  function advanceTo(seconds,direction=0,brake=false,analog=false) {
    const end=Math.floor(seconds*HZ+1e-7)
    while (steps<end && s<finish) {
      const oldDistance=distance
      const before=field ? pose(s,side) : null
      advance(direction,brake,analog)
      if(field){
        const car=field.advance(s,side,speed,heading+slip)
        if(car.s!==s || car.side!==side){
          const corrected=pose(car.s,car.side)
          distance=oldDistance+Math.hypot(corrected.x-before.x,corrected.z-before.z)
        }
        s=car.s
        side=car.side
        speed=car.speed
      } else if(manual) speed=items.advance(s,side,speed,steps+1)
      steps++
      if (record) record({time:steps/HZ,s:Math.min(s,finish),side,heading,slip})
      const skid=!items.airborne && !!slide.direction && Math.abs(slip)>.03
      if (skid || tracks.length) {
        tracks.push({s,side,heading,slip:skid ? slip : 0,distance})
        while (tracks.length>TRACK_SAMPLES || distance-tracks[0].distance>3.2) tracks.shift()
        if (!tracks.some(p=>p.slip)) tracks.length=0
      }
      if (skid && steps%5===0) puffs.push({s,side,heading,slip,time:steps/HZ})
      while (puffs.length && steps-Math.round(puffs[0].time*HZ)>=60) puffs.shift()
    }
    s=Math.min(finish,s)
    if (s===finish) slide.cancel()
  }

  function tick(seconds,direction,brake,analog) {
    advanceTo(seconds,direction,brake,analog)
    return {...field?.snapshot(),items:items.snapshot(steps/HZ),
      cornering:cornerLoss>.04 && !wall && !braking && !slide.boosting && items.gain===1 && steps>=dashEnd,
      dashTime:steps<dashEnd && !wall && !braking ? (steps+HZ-dashEnd)/HZ : -1,
      padActive:items.gain>1 && !wall && !braking,s,side,heading,cameraHeading:heading+viewOffset,steer,speed,distance,hits,braking,slip,
      tracks:tracks.slice(),puffs:puffs.slice(),...slide.state(),time:steps/HZ,finished:s>=finish}
  }
  tick.advanceTo=advanceTo
  tick.dash=()=>{
    if(field && !dashEnd && steps<=DASH_LIMIT*HZ)dashEnd=steps+HZ
  }
  tick.pedal=pedal
  tick.cancel=slide.cancel
  return tick
}

export function stats(intervals) {
  if (!intervals.length) return null
  const sorted = [...intervals].sort((a,b) => a-b)
  return {
    fps: intervals.length * 1000 / intervals.reduce((a,b) => a+b),
    p95: sorted[Math.ceil(sorted.length * 0.95)-1],
    worst: sorted.at(-1),
    slow: intervals.filter(ms => Math.round(ms * 1000) > 33300).length
  }
}
