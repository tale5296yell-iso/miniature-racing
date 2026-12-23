// 長辺を x 軸としたゲーム面。回転後も、本人から見た右が正。
export function gamePoint(clientX, clientY, width, height, reversed, inverted=false) {
  if(inverted)return {x:width-clientX,y:height-clientY}
  if (width >= height) return { x:clientX, y:clientY }
  return reversed ? { x:height-clientY, y:clientX } : { x:clientY, y:width-clientX }
}

export function stickValue(dx) {
  const u = Math.min(1,Math.max(0,(Math.abs(dx)-4)/44))
  return u === 0 ? 0 : Math.sign(dx)*(.65*u + .35*u*u)
}

// 起点から左端までの8割で切り切れるよう、左の可動幅だけを短縮する。
// 指を置いた位置と中立の遊びは固定。極端な端でも小さな揺れでは曲げない。
export function steeringAt(x, start) {
  const dx = x-start
  if (dx >= -4 || start >= 60) return stickValue(dx)
  const reach = Math.max(8,start*.8)
  return stickValue(-4+(dx+4)*44/(reach-4))
}

export function setupStick(el, onChange) {
  const zone = el('stick')
  const gauge = el('stickGauge')
  const knob = el('stickKnob')
  const origin = el('stickOrigin')
  let finger, x0, scale, top, height, right, reversed, inverted, gaugeLeft

  function reset() {
    finger = null
    gauge.toggleAttribute('hidden',true)
    knob.hidden = origin.hidden = true
  }

  function prepare(enabled) {
    zone.hidden = !enabled
    if (!enabled) return
    const width = Math.max(innerWidth,innerHeight)
    height = Math.min(innerWidth,innerHeight)
    inverted = document.body.classList.contains('inverted')
    reversed = document.body.classList.contains('reverse')
    scale = Math.min(width/780,height/360)
    // 上部のメーターを除き、左半分の下端まで受け付ける。目盛りだけ内側に収める。
    const hud = document.querySelector('.hud')
    gaugeLeft = hud.offsetLeft + 69*scale
    top = Math.max(60*scale,hud.offsetTop + hud.offsetHeight + 4)
    right = width/2 - height*.25
    zone.style.setProperty('--unit',scale+'px')
  }

  function move(x) {
    // 最大幅を超えても基準点はずらさない。表示は車に重ならない位置まで。
    const value = steeringAt(x/scale,x0/scale)
    const end = 69+48*value
    gauge.dataset.value = String(value)
    el('stickLine').setAttribute('x2',end)
    el('stickDot').setAttribute('cx',end)
    knob.style.left = Math.max(0,Math.min(right,x))+'px'
    onChange(value)
  }

  const point = e => gamePoint(e.clientX,e.clientY,innerWidth,innerHeight,reversed,inverted)
  zone.onpointerdown = e => {
    if (e.button !== 0 || finger !== null) return
    const {x,y} = point(e)
    if (y < top) return
    zone.setPointerCapture(e.pointerId)
    finger = e.pointerId
    x0 = x
    const y0 = Math.min(y,height-30*scale)
    const center = Math.min(right-69*scale,Math.max(gaugeLeft,x0))
    gauge.style.left = center+'px'
    gauge.style.top = Math.max(top+14*scale,y0-54*scale)+'px'
    origin.style.left = Math.min(right,x0)+'px'
    origin.style.top = knob.style.top = y0+'px'
    gauge.toggleAttribute('hidden',false)
    knob.hidden = origin.hidden = false
    move(x)
  }
  zone.onpointermove = e => {
    if (finger === e.pointerId) move(point(e).x)
  }
  zone.onlostpointercapture = zone.onpointerup = zone.onpointercancel = e => {
    if (finger !== e.pointerId) return
    reset()
    onChange(null, e.type !== 'pointerup')
  }
  zone.oncontextmenu = e => e.preventDefault()
  return {prepare,reset}
}
