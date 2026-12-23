// 順走の座標を逆走にも使い、海岸・街の目印と仕掛けの位置をそろえる。
export function tourLayout(reverse,race,stage,length){
  const coast=stage===1
  const site=(s,side,width,size)=>({s:reverse?length-s:s,side:reverse?-side:side,width,length:size})
  const spread=race?1:.6
  const tapes=(coast?[[101,4],[419,-4],[732,3],[1100,-4]]:[[118,-4],[399,4],[612,-4],[905,4],[1210,-4],[1398,4]])
    .map(([s,x])=>site(s,x*spread,5*spread,9))
  const ramps=[],blocks=[],pencils=[],pools=[],signals=[]
  if(race){
    for(const [s,x] of coast?[[205,-3],[659,3],[968,-3]]:[[288,3],[591,-3],[923,-3],[1256,3]])ramps.push(site(s,x,5,6))
    if(coast){
      for(const [s,x] of [[49,-3],[312,3],[464,4],[587,-4],[842,2],[1019,-3],[1147,4]])pools.push(site(s,x,8,11))
    }else{
      for(const [s,x] of [[103,3],[342,-3],[421,-3],[751,3],[987,-3],[1307,3]])blocks.push(site(s,x,4,2))
      for(const [i,s] of [47,207,503,651,836,1100,1432].entries())signals.push({...site(s,0,20,1),phase:i*1.3})
    }
  }
  for(const row of [tapes,ramps,blocks,pools,signals])row.sort((a,b)=>a.s-b.s)
  return {tapes,ramps,blocks,pencils,pools,signals}
}

// 表示、通過判定、CPUの先読みは同じ周期を使う。
export const GATE_PERIOD=2.8
export const GATE_LOSS=.35
export function greenSide(mark,time){
  return Math.floor((time+mark.phase)/GATE_PERIOD)%2===0 ? -1 : 1
}
export function passesGate(mark,time,side){
  // 切替直後の0.18秒は直前の矢印を追った車も救済。
  const lane=side<0?-1:1
  return lane===greenSide(mark,time) || lane===greenSide(mark,time-.18)
}
export function onWater(m,s,side){
  return ((s-m.s)/(m.length/2))**2+((side-m.side)/(m.width/2))**2<=1
}
