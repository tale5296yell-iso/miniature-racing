// 衝突時の速度から位置を直接求める。描画間隔や、後続の車が見始めた時刻には依存しない。
const gravity = 46

// 一定の摩擦で減速し、停止したらその位置に留まる。
function slide(t, duration) {
  const u = Math.min(1,t/duration)
  return duration*u*(1-u*.5)
}

// 重力で落下し、最初の着地だけ小さく跳ねる。
function bounce(t, speed, height=0) {
  const landingSpeed = Math.sqrt(speed*speed+2*gravity*height)
  const after = t-(speed+landingSpeed)/gravity
  if (after<0) return Math.max(0,height+t*(speed-.5*gravity*t))
  return Math.max(0,after*(.23*landingSpeed-.5*gravity*after))
}

// +X が右、-Z がコースの進行方向。芯を押した側から離れる方向に転がす。
export function pencilMotion(hit,t,radius,length,rail) {
  const speed = Math.min(hit.speed,36)
  const lateral = Math.sin(hit.angle)
  const side = Math.sign(-hit.offset) || Math.sign(lateral) || 1
  const roll = side*speed*(.31+.055*Math.min(1,Math.abs(hit.offset))) + speed*lateral*.13
  const dx = roll*slide(t,.57)
  const yaw = Math.sign(roll)*Math.min(.32,Math.abs(roll)*.031)*slide(t,.42)/.21
  // 鉛筆の両端まで含めて柵の内側に収める。
  const limit = rail-radius-.5*length*Math.abs(Math.sin(yaw))
  const x = Math.max(-limit,Math.min(limit,hit.x+dx))
  const forward = speed*(.65+.24*Math.cos(hit.angle))
  return {x,z:-forward*slide(t,.45),yaw,lift:bounce(t,.13*speed)}
}

// 二列、下段4個・上段3個。直撃した積み木ほど強く押し出される。
export function blockMotion(hit,t,i) {
  const row = i%7, top = row>=4, back = i>=7
  const x = top ? row-5 : row-1.5
  const z = back ? -.5 : .5
  const yaw = -(row+Number(back)+2*Number(top))%4*Math.PI/2
  if (!hit || t===0) return {x,y:top?1.5:.5,z,yaw,tilt:0}
  const lateral = Math.sin(hit.angle)
  const d = x-hit.offset
  const side = Math.sign(d) || (back ? 1 : -1)
  const speed = Math.min(hit.speed,36)*Math.max(.25,1-.19*Math.max(0,Math.abs(d)-1))
  const spread = side*(.34+.035*Math.abs(x)+(top ? .06 : 0))+.16*lateral
  const push = (.74+.12*Math.cos(hit.angle))*(back?1:.92)
  const travel = speed*slide(t,top ? .57 : .39)
  const tilt = side*Math.PI/2*slide(t,.42)/.21*(speed>=15 ? 1 : 0)
  const contact = .5*(Math.abs(Math.cos(tilt))+Math.abs(Math.sin(tilt)))
  const height = bounce(t,speed*((top ? .10 : .06)+.012*(i%3)),top ? 1 : 0)
  return {
    x:x+spread*travel, z:z-push*travel,
    y:contact+height, yaw:yaw+side*travel*.17, tilt
  }
}
