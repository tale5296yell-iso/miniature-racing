import {LENGTH, roadBend} from './drive.js'

// ゴールの計時と切り離し、通過時の車速からゆっくり流す。次の周の先頭区間を使う。
export function parade(p,elapsed) {
  const settle=Math.exp(-elapsed*2)
  const cruise=7
  const travel=cruise*elapsed+(p.speed-cruise)*(1-settle)/2
  const s=travel%LENGTH
  const steer=Math.atan(2.38*roadBend(s))/.28
  return {
    s,total:p.total,side:p.side*Math.exp(-elapsed*.68),speed:cruise+(p.speed-cruise)*settle,
    distance:p.distance+travel,steer:p.steer*settle+steer*(1-settle),
    heading:p.heading*settle,cameraHeading:p.cameraHeading*settle,slip:p.slip*settle,
    // ゴール直後に並走していた車が急に消えないよう車間を保つ。
    rivals:p.rivals?.filter(c=>p.s-c.s<12).map(c=>({
      id:c.id,s:c.s%LENGTH+travel,side:c.side,heading:c.heading*settle,
      distance:c.distance+travel,speed:cruise+(c.speed-cruise)*settle
    })),
    time:p.time+elapsed,coasting:1-Math.exp(-elapsed*.8)
  }
}
