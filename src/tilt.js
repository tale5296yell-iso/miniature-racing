const rad = Math.PI/180
const stableMs = 200
const minAlignment = Math.cos(15*rad)

// 縦固定のスマホを横に持ったときの body.reverse。判断できない間は向きを変えない。
export function createTilt() {
  let anchor, lastTime

  function reset() {
    anchor = null
  }

  function read(gamma, beta, timeMs) {
    if (!Number.isFinite(gamma) || !Number.isFinite(beta) || !Number.isFinite(timeMs)
        || Math.abs(gamma)>90 || Math.abs(beta)>180) {
      reset()
      return null
    }

    // DeviceOrientation の Z-X′-Y″ 回転で、重力を端末の右・上・手前の軸に射影。
    // 横に90度を越すと gamma の符号が変わっても cos(beta) も反転する。
    const cosBeta = Math.cos(beta*rad)
    const x = Math.sin(gamma*rad)*cosBeta
    const y = -Math.sin(beta*rad)
    const z = -Math.cos(gamma*rad)*cosBeta
    if (Math.abs(x)<.45 || Math.abs(x)<1.4*Math.abs(y)) {
      reset()
      return null
    }

    // 通知の中断や、候補を決めた時から15度を超える動きがあれば測り直す。
    if (!anchor || timeMs<lastTime || timeMs-lastTime>300
        || x*anchor.x+y*anchor.y+z*anchor.z < minAlignment) {
      anchor = {x,y,z,timeMs}
    }
    lastTime = timeMs
    // 右辺が下なら CSS の −90度、左辺が下なら +90度でゲームの下辺を合わせる。
    return timeMs-anchor.timeMs >= stableMs ? x>0 : null
  }

  return {read,reset}
}
