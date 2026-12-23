// すべて走行の固定刻みで更新。描画回数やタイマーには依存させない。
export const HZ = 120
const DT=1/HZ, DEG=Math.PI/180
const clamp=(x,max)=>Math.max(-max,Math.min(x,max))

// 目標までの誤差を t90 秒で約1割にする臨界減衰の解析解。
export function settle(angle,rate,target,t90) {
  const w=3.89/t90, x=angle-target
  const v=rate+w*x, decay=Math.exp(-w*DT)
  return [target+(x+v*DT)*decay,(rate-w*v*DT)*decay]
}

// 単位質量、前後各1輪。右を正とし、横滑り角は車体方位から速度方位を引いた値。
// 横力と回頭モーメントを別々に積分し、舵の効きと滑りを両立させる。
export function slideStep(speed,steer,grip,kinematicRate,slip,spin,loose,dir,demand) {
  const along=speed*Math.cos(slip)
  const lateral=-speed*Math.sin(slip)
  const frontAngle=.28*steer-Math.atan2(lateral+1.14*spin,along)
  const rearAngle=-Math.atan2(lateral-1.24*spin,along)
  const front=grip*(1.24/2.38)*clamp(frontAngle*20,1+.14*loose)*Math.cos(.28*steer)
  const rear=grip*(1.14/2.38)*clamp(rearAngle*18,1-.23*loose)
  const yawMoment=1.14*front-1.24*rear
  // 速度設定を変えても同程度の荷重移動を感じられるよう回転慣性を正規化。
  const inertia=.37*(grip/24.2)
  const inward=Math.max(0,dir*demand)
  const forceRate=(front+rear)*Math.cos(slip)/Math.max(1,speed)
  const rate=kinematicRate+(forceRate-kinematicRate)*loose*.36*inward
  // 切り戻しではタイヤのグリップを回復させ、逆舵では収束を早める。
  const recover=dir*demand<0 ? 2 : 1
  const torque=yawMoment/inertia*loose*inward
  const restore=36+90*(1-inward)
  const yawAccel=torque-restore*slip*recover-10*(spin-rate)*recover
  spin=clamp(spin+yawAccel*DT,4)
  const angle=clamp(slip+(spin-rate)*DT,28*DEG)
  if(Math.abs(angle)>=28*DEG) spin=rate
  return {angle,spin,rate}
}

export function createDrift(enabled) {
  let pressed=false, lead=-1, count=0, candidate=0
  let dir=0, sliding=0, turned=0, straight=0, pending=0
  const boostSteps=84
  let ready=-1, boost=-1, boosts=0, gripLoss=0

  function clearSlide() {
    lead=-1
    count=candidate=dir=sliding=turned=straight=0
    ready=-1
  }
  function cancel() {
    clearSlide()
    pending=0
    boost=-1
    gripLoss=0
  }
  // pointerup のみを契機にする。取消時は pressed を保持して再発動を防ぐ。
  function pedal(down,canStart) {
    if (!enabled || pressed===down) return
    pressed=down
    if (down) {
      pending=0
      boost=-1
      lead=canStart ? 0 : -1
    } else {
      if (ready>=0) pending=30
      clearSlide()
    }
  }
  function before(input,slip) {
    if (boost>=0 && ++boost>=boostSteps) boost=-1
    if (pending>0) {
      if (Math.abs(slip)<=10*DEG) {
        boost=0
        pending=0
      } else pending--
    }
    if (lead>=0) {
      const sign=Math.abs(input)>=.55 ? Math.sign(input) : 0
      if (candidate && candidate!==sign) clearSlide()
      else if (sign) {
        candidate=sign
        if (++count>=20) {
          dir=sign
          lead=-1
        }
      } else if (++lead>9) lead=-1
    }
    gripLoss=dir ? Math.min(1,gripLoss+1/10) : Math.max(0,gripLoss-1/24)
  }
  function after(delta,slip) {
    // 同じ刻みで壁に当たり取り消した加速は、結果に含めない。
    if (boost===0) {
      boosts++
    }
    if (!dir) return
    if (ready>=0) ready++
    const angle=slip*dir
    const bend=dir*delta
    straight=bend<=.05*DT ? straight+1 : 0
    if (straight>=18 || angle<-.5*DEG) {
      clearSlide()
      return
    }
    if (angle>=8*DEG && bend>0) {
      sliding++
      turned+=bend
      if (ready<0 && sliding>=42 && turned>=25*DEG) ready=0
    }
  }
  return {
    cancel, pedal, before, after,
    get direction(){return dir},
    get loose(){return gripLoss},
    get boosting(){return boost>=0},
    state(){
      return {drifting:!!dir,ready:ready>=0,boost:boost>=0,boosts,
        boostDuration:boostSteps*DT,readyTime:ready<0 ? -1 : ready*DT, boostTime:boost<0 ? -1 : boost*DT}
    }
  }
}
