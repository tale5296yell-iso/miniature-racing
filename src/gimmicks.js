import {tourLayout,passesGate,GATE_LOSS,onWater} from './traps.js'
import {blockMotion,pencilMotion} from './inertia.js'
import {HZ} from './handling.js'

export const RAMP_HEIGHT=.65
export const TAPE_STEPS=Math.round(.8*HZ)
export const TAPE_GAIN=.12
// 最高速に対する倍率で全排気量に適用。加速中もブレーキや壁の制約を優先する。
const gateGain=1.30
// 0.20秒は加速を2割まで抑え、続く0.25秒で通常の加速に戻す。
const recovery=Math.round(.45*HZ),release=Math.round(.25*HZ)
const flight=Math.round(.82*HZ)
const pad=(s,side,width,length)=>({s,side,width,length})

// 表示用と判定用に同じ配置を使う。位置は走行方向から見た左右。
export function layout(reverse,race,stage=0,length) {
  if(stage)return tourLayout(reverse,race,stage,length)
  const sign=reverse ? 1 : -1
  const tape=pad(reverse?493:270,sign*(race?4.25:2.95),race?4.6:3.1,9)
  return {
    tapes:race?[tape,pad(reverse?414:852,-sign*3.6,5,9)]:[tape],
    ramps:race?[pad(reverse?110:187,-3,5,6),pad(reverse?516:739,3,5,6)]:[],
    blocks:race?[pad(reverse?239:413,-3.5,4,2),pad(reverse?865:776,2.8,4,2)]:[],
    pencils:race?(reverse?[612,762]:[94,673]).map(s=>({s,radius:.56,length:6.4})):[],
  }
}
// 2本の往復に異なる周期と位相を使い、同じ周でも横切るタイミングをずらす。
// 道幅22の中央から左右6.4まで転がり、折り返しでも柵との間を車が通れる。
export function pencilSide(time,index=0){
  return index===0 ? -6.4*Math.sin((time-4)*2*Math.PI/6.8) : 6.4*Math.sin((time-.8)*2*Math.PI/6)
}
const over=(m,s,side)=>Math.abs(s-m.s)<=m.length/2 && Math.abs(side-m.side)<=m.width/2
// 鉛筆のある直線を、道の右方向 x と進行方向 z で測る。
// 車と鉛筆の4つの軸について、両者の投影が重なる時刻の共通区間を調べる。
// 1刻み中の車体は現在の向きとし、鉛筆も前回位置から移動させる。
function sweptContact(x0,z0,x,z,yaw,w,h) {
  const c=Math.cos(yaw),s=Math.sin(yaw)
  let enter=0,exit=1
  function overlap(a,b){
    const offset=x0*a+z0*b
    const delta=(x-x0)*a+(z-z0)*b
    const limit=w*Math.abs(a)+h*Math.abs(b)+Math.abs(c*a-s*b)+2*Math.abs(s*a+c*b)
    if(Math.abs(delta)<1e-9)return Math.abs(offset)<=limit
    const t1=(-limit-offset)/delta,t2=(limit-offset)/delta
    enter=Math.max(enter,Math.min(t1,t2))
    exit=Math.min(exit,Math.max(t1,t2))
    return enter<=exit
  }
  return overlap(1,0) && overlap(0,1) && overlap(c,-s) && overlap(s,c)
}

// 描画の -Z は道の進行方向。物体の向きに合わせて車の相対軌跡を回す。
function hitsMovingObject(start,from,s,side,yaw,mark,old,p,w,h) {
  const a=Math.cos(p.yaw),b=Math.sin(p.yaw)
  const dx=from-old.x,dz=start-mark.s+old.z
  const x=side-p.x,z=s-mark.s+p.z
  return sweptContact(a*dx+b*dz,a*dz-b*dx,a*x+b*z,a*z-b*x,yaw+p.yaw,w,h)
}

// 最初の衝撃から全車の同じ周で共通の軌道を再現。減速の履歴は車ごとに持つ。

const debris=new WeakMap()
function pencilAt(mark,index,time,hit){
  return hit && time>=hit.at
    ? pencilMotion(hit,time-hit.at,mark.radius,mark.length,11.3)
    : {x:pencilSide(time,index),z:0,yaw:0,lift:0}
}

// 進路を選ぶCPUも、弾かれた後は実際に残る位置を避ける。
export function obstacleLanes(course,lap,mark,time) {
  const state=debris.get(course)
  const index=course.pencils.indexOf(mark)
  if(index>=0){
    const hit=state?.knocked[lap]?.[index]
    if(!hit)return null
    const p=pencilAt(mark,index,time,hit)
    const reach=mark.radius+mark.length/2*Math.abs(Math.sin(p.yaw))
    return {left:p.x-reach,right:p.x+reach}
  }
  const hit=state?.broken[lap]?.[course.blocks.indexOf(mark)]
  if(!hit)return null
  let left=Infinity,right=-Infinity
  for(let i=0;i<14;i++){
    const x=mark.side+blockMotion(hit,Math.max(0,time-hit.at),i).x
    left=Math.min(left,x-.5)
    right=Math.max(right,x+.5)
  }
  return {left,right}
}

export function createItems(course,length,race) {
  const {tapes,ramps,blocks,pencils,pools=[],signals=[]}=course
  if(!debris.has(course))debris.set(course,{broken:[],knocked:[]})
  const {broken,knocked}=debris.get(course)
  let previousStep=-1,previousSide=0,previousS=0,previousLap=-1
  const taken=new Map()
  let event=null,remaining=0,wind=0,warningIndex=-1,lap=0
  let wet=0,charged=false
  let drag=0,jump=0,lift=0,climbing=null
  const counts={tape:0,jump:0,crash:0,hit:0}
  function signal(name) {
    event=name
    remaining=name==='tape'||name==='pulse'?TAPE_STEPS:HZ
    counts[name]=(counts[name]??0)+1
  }
  function advance(distance,side,speed,step,yaw=0){
    if(drag)drag--
    if(remaining && --remaining===0)event=null
    if(wind)wind--
    lap=Math.floor(distance/length)
    const s=distance-lap*length
    for(const tape of tapes)if(taken.get(tape)!==lap && over(tape,s,side)){
      taken.set(tape,lap)
      charged=false
      wind=TAPE_STEPS
      signal('tape')
    }
    if(!race)return speed
    if(jump)jump--
    if(!jump){
      for(const ramp of ramps)if(taken.get(ramp)!==lap && over(ramp,s,side)){
        climbing=ramp
        taken.set(ramp,lap)
      }
      if(climbing){
        const progress=(s-climbing.s)/climbing.length+.5
        lift=RAMP_HEIGHT*Math.min(1,progress)
        if(progress>=1){
          climbing=null
          jump=flight
          signal('jump')
        }
      }else lift=0
    }
    if(jump){
      const t=1-jump/flight
      lift=RAMP_HEIGHT*(1-t)+8*t*(1-t)
    }
    if(wet)wet--
    for(const pool of pools)if(!jump && taken.get(pool)!==lap && onWater(pool,s,side)){
      taken.set(pool,lap)
      wet=Math.round(.55*HZ)
      drag=recovery
      speed*=.82
      signal('splash')
    }
    for(const mark of signals)if(taken.get(mark)!==lap && s>=mark.s && s<mark.s+mark.length){
      taken.set(mark,lap)
      if(passesGate(mark,step/HZ,side)){
        wind=TAPE_STEPS
        charged=true
        signal('pulse')
      }else{
        wind=0
        speed*=1-GATE_LOSS
        drag=recovery
        signal('miss')
      }
    }
    const continuous=previousLap===lap && previousStep+1===step
    const start=continuous?previousS:s, from=continuous?previousSide:side
    const time=step/HZ, before=continuous?(step-1)/HZ:time
    for(let i=0;i<blocks.length;i++){
      const m=blocks[i]
      if(taken.get(m)===lap || lift>1.5 || s<m.s-4 || start>m.s+14)continue
      const hit=broken[lap]?.[i]
      if(!hit || hit.at===time){
        if(Math.abs(s-m.s)>=m.length/2+2 || Math.abs(side-m.side)>=m.width/2+1)continue
        broken[lap]??=[]
        broken[lap][i]??={at:time,x:m.side,speed,angle:yaw,offset:side-m.side}
      }else{
        // 判定は元の山の範囲ではなく、散った各個の位置に置く。
        let contact=false
        for(let j=0;j<14;j++){
          const p=blockMotion(hit,time-hit.at,j)
          if(lift>p.y+.5 || Math.abs(side-m.side-p.x)>4)continue
          const old=blockMotion(hit,Math.max(0,before-hit.at),j)
          const half=.5*(Math.abs(Math.sin(p.tilt))+Math.abs(Math.cos(p.tilt)))
          if(hitsMovingObject(start,from-m.side,s,side-m.side,yaw,m,old,p,half,.5)){
            contact=true
            break
          }
        }
        if(!contact)continue
      }
      taken.set(m,lap)
      drag=recovery
      signal('crash')
      // 散った1個を踏む衝撃は、山への直撃より軽くする。
      speed*=hit && hit.at<time ? .80 : .62
    }
    warningIndex=-1
    for(let i=0;i<pencils.length;i++){
      const pencil=pencils[i]
      if(taken.get(pencil)===lap)continue
      const ahead=pencil.s-s,hit=knocked[lap]?.[i]
      const bound=pencil.length/2+Math.sqrt(5)
      if(ahead>=48 || start-pencil.s>bound+(hit?8:0))continue
      const p=pencilAt(pencil,i,time,hit)
      if(ahead-p.z>0 && ahead-p.z<48)warningIndex=i
      if(ahead-p.z>bound || lift>2*pencil.radius+p.lift)continue
      const old=continuous?pencilAt(pencil,i,before,hit):p
      if(hitsMovingObject(start,from,s,side,yaw,pencil,old,p,pencil.radius,pencil.length/2)){
        knocked[lap]??=[]
        knocked[lap][i]??={at:time,x:p.x,speed,angle:yaw,offset:side-p.x}
        taken.set(pencil,lap)
        warningIndex=-1
        drag=recovery
        signal('hit')
        speed*=.68
      }
    }
    previousStep=step
    previousS=s
    previousSide=side
    previousLap=lap
    return speed
  }
  return {
    advance,
    get penalty(){return Math.min(1,drag/release)},
    get wet(){return wet>0},
    get airborne(){return jump>0},
    get gain(){return jump?1.2:wind?(charged?gateGain:1+TAPE_GAIN):1},
    snapshot(time){
      const positions=pencils.map((mark,i)=>pencilAt(mark,i,time,knocked[lap]?.[i]))
      const pencilSides=positions.map(p=>p.x)
      const warning=warningIndex>=0
      const pencilDirection=warning ? Math.sign(pencilAt(pencils[warningIndex],warningIndex,
        time+1/HZ,knocked[lap]?.[warningIndex]).x-pencilSides[warningIndex]) : 0
      return {event,warning,pencilDirection,pencilSides,positions,tape:wind>0,tapeTime:(TAPE_STEPS-wind)/HZ,
        lift,jumping:jump>0,jumpTime:(flight-jump)/HZ,jumpDuration:flight/HZ,
        knocked:pencils.map((_,i)=>{
          const hit=knocked[lap]?.[i]
          return hit && hit.at<=time ? {...hit} : null
        }),
        impacts:blocks.map((_,i)=>{
          const hit=broken[lap]?.[i]
          return hit && hit.at<=time ? {...hit} : null
        }),
        broken:blocks.map((_,i)=>{
          const at=broken[lap]?.[i]?.at
          return at==null || at>time ? null : time-at
        }),
        counts:{...counts}}
    }
  }
}
