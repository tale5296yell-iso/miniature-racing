// 負の時刻はカウント中。描画の頻度によらず、指を離した時刻で判定。
export const DASH_LIMIT=.32
export function startGate() {
  let held=null, success=false
  return {
    get success(){return success},
    pedal(down,seconds,cancelled=false) {
      if(success)return false
      if(down){
        held=seconds
        return false
      }
      const armed=held!==null && held<0 && seconds-held>=.25
      held=null
      success=armed && !cancelled && seconds>=-.15 && seconds<=DASH_LIMIT
      return success
    }
  }
}

// 数字を切り替えたコマから次の1秒を測る。描画が遅れても数字を飛ばさない。
export function countdown(dash) {
  const gate=startGate(), pending=[]
  let number=3, shownAt=null
  const seconds=now=>number ? null : (now-shownAt)/1000

  function pedal(down,now,cancelled=false) {
    // GO! の実時刻が決まるまでは、早めに離した入力も時刻ごと保留する。
    if(number) pending.push([down,now,cancelled])
    else if(gate.pedal(down,seconds(now),cancelled)) dash()
  }

  function frame(now) {
    if(shownAt===null)shownAt=now
    if(number && now-shownAt>=1000) {
      shownAt=now
      number--
      if(!number){
        for(const event of pending)pedal(...event)
        pending.length=0
      }
    }
    return number ? -number : seconds(now)
  }

  return {frame,seconds,pedal,get success(){return gate.success}}
}
