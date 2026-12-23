import { LENGTH, curvature, pose, HAIRPIN, U_TURN, LAST_HAIRPIN } from '../src/drive.js'
import { stickValue } from '../src/stick.js'

const choices = [-48,-36,-20,0,20,36,48]

// 0.2秒ごとに、14先の道の中央を通る円弧に最も近い指の位置を7段階から選ぶ。
export function control(p,profile) {
  const car = pose(p.s,p.side)
  const target = pose(p.s+14)
  const x = target.x-car.x, z = target.z-car.z
  const yaw = car.yaw-p.heading
  const lateral = x*Math.cos(yaw)-z*Math.sin(yaw)
  const turn = 2*lateral/(x*x+z*z)
  const demand = turn/curvature(p.speed,1,profile)
  const error = dx => Math.abs(stickValue(dx)-demand)
  const dx = choices.reduce((a,b) => error(a)<error(b) ? a : b)
  // 急カーブの手前から制動し、出口の少し前で離す。
  const s=p.s%LENGTH
  const brake = (s>=HAIRPIN-15 && s<HAIRPIN+16) ||
                (s>=U_TURN-15 && s<U_TURN+51) ||
                (s>=LAST_HAIRPIN-15 && s<LAST_HAIRPIN+45)
  return {dx,brake}
}

// マグ前までは同一入力。直前で左に切りながらブレーキを押し、出口で離す。
export function radioControl(p,profile) {
  const input=control(p,profile)
  const distance=p.s%LENGTH-LAST_HAIRPIN
  if (distance<-20) return input
  const brake=distance>=-4 && distance<40
  return {brake,dx:brake && distance<6 ? -48 : input.dx}
}
