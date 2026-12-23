import {createTilt} from './tilt.js'

// センサーは端末の自然な向きが基準。OSが画面を回した分は重ねて回さない。
export function setupOrientation(flip, changed) {
  const tilt=createTilt()
  const classes=document.body.classList
  const orientation=window.screen.orientation
  let manual=false, lastSide=null, timer
  function reset(){
    clearTimeout(timer)
    timer=undefined
    tilt.reset()
  }
  function layout(){
    const portrait=innerHeight>innerWidth
    if(portrait!==classes.contains('sideways')){
      manual=false
      lastSide=null
      classes.remove('inverted')
      reset()
    }
    classes.toggle('sideways',portrait)
    flip.hidden=!portrait
    document.body.style.setProperty('--wide',Math.max(innerWidth,innerHeight)+'px')
    document.body.style.setProperty('--short',Math.min(innerWidth,innerHeight)+'px')
  }
  function rotate(side){
    if(side===null || document.hidden)return
    if(manual && (lastSide===null || lastSide===side)){
      lastSide=side
      return
    }
    manual=false
    lastSide=side
    const angle=orientation?.angle ?? window.orientation ?? 0
    if(classes.contains('sideways')){
      const reverse=side!==(Math.abs(angle)===180)
      if(reverse===classes.contains('reverse'))return
      classes.toggle('reverse',reverse)
    }else{
      // 横向きに固定されたスマホ。横長が標準の端末はOSに任せる。
      if(![90,270,-90].includes(angle))return
      const inverted=side!==(angle!==90)
      if(inverted===classes.contains('inverted'))return
      classes.toggle('inverted',inverted)
    }
    changed(false)
  }
  flip.onclick=()=>{
    manual=true
    classes.toggle('reverse')
    changed(false)
  }
  function refresh(){
    reset()
    manual=false
    lastSide=null
    classes.remove('inverted')
    layout()
    changed(true)
  }
  if(orientation?.addEventListener)orientation.addEventListener('change',refresh)
  else window.addEventListener('orientationchange',refresh)
  window.addEventListener('resize',()=>{
    layout()
    changed(true)
  })
  document.addEventListener('visibilitychange',reset)
  window.addEventListener('deviceorientation',({gamma,beta})=>{
    if(document.hidden)return
    const side=tilt.read(gamma,beta,performance.now())
    clearTimeout(timer)
    // 静止すると通知が止まる機種でも、最後の傾きを一度だけ確定する。
    if(side===null && Number.isFinite(gamma) && Number.isFinite(beta)){
      timer=setTimeout(()=>rotate(tilt.read(gamma,beta,performance.now())),215)
    }else rotate(side)
  })
  layout()
  return layout
}
