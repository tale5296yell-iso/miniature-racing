import {LENGTH, route, pose, STRAIGHT, U_TURN, RADIO, trackPreview} from './drive.js'
import {paints} from './rival-view.js'

// 順逆で描き始めが変わるので、走路ごとに一度だけ地図と範囲を求める。
const maps=new WeakMap()
function currentMap() {
  if(!maps.has(route)){
    const {points}=trackPreview(route.stage,route.reverse)
    const xs=points.map(p=>p.x), zs=points.map(p=>p.z)
    maps.set(route,{
      points,left:Math.min(...xs)-26,right:Math.max(...xs)+26,
      top:Math.min(...zs)-26,bottom:Math.max(...zs)+26,
    })
  }
  return maps.get(route)
}
export const mapBox={
  get left(){return currentMap().left},
  get right(){return currentMap().right},
  get top(){return currentMap().top},
  get bottom(){return currentMap().bottom},
}

// 実際の道と同じ座標で固定表示。密集時に限り、小さい点が矢印や他の点に
// 埋もれないように押し分ける。自車の位置と走行判定は一切動かさない。
export function markers(player) {
  const points = [player,...player.rivals].map(c => pose(c.s,c.side))
  for (let pass=0;pass<5;pass++) {
    for (let i=1;i<points.length;i++) {
      const b = points[i]
      for (let j=0;j<i;j++) {
        const a = points[j]
        const dx=b.x-a.x, dz=b.z-a.z
        const min=j===0 ? 15 : 10
        const d2=dx*dx+dz*dz
        if (d2>=min*min) continue
        const d=Math.sqrt(d2)
        const push=(min-d)/(j===0 ? 1 : 2)
        const x=d ? dx/d*push : push, z=d ? dz/d*push : 0
        b.x+=x
        b.z+=z
        if (j!==0) { a.x-=x; a.z-=z }
      }
    }
  }
  // 密集で押し出された点も外周線まで枠内に残す。
  const {left,top,right,bottom}=currentMap()
  for(let i=1;i<points.length;i++){
    const p=points[i]
    p.x=Math.max(left+7,Math.min(right-7,p.x))
    p.z=Math.max(top+7,Math.min(bottom-7,p.z))
  }
  return points
}

export function createMap(svg) {
  svg.replaceChildren()
  const {points:path,left,top,right,bottom}=currentMap()
  const add=(tag,attrs)=>{
    const node=document.createElementNS(svg.namespaceURI,tag)
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value)
    svg.append(node)
    return node
  }
  svg.setAttribute('viewBox',[left,top,right-left,bottom-top].join(' '))
  svg.style.setProperty('--mapAspect',(right-left)/(bottom-top))
  const route={d:'M'+path.map(p=>p.x.toFixed(2)+' '+p.z.toFixed(2)).join('L'),fill:'none','stroke-linecap':'round','stroke-linejoin':'round'}
  add('path',{...route,stroke:'#0a101d','stroke-width':11})
  add('path',{...route,stroke:'#cbd3df','stroke-width':6})
  const trace=add('path',{...route,stroke:'#42ebd1','stroke-width':5,pathLength:LENGTH})
  const end=path.at(-1)
  const flag=add('g',{transform:'translate('+end.x+' '+end.z+')'})
  flag.innerHTML='<path d="M-3 1h-17v-12h17z" fill="white"/><path d="M-3 3v-17" stroke="white" stroke-width="2"/><path d="M-20-11h6v6h-6zm6 6h6v6h-6zm6-6h5v6h-5z" fill="#121624"/>'
  const dots=paints.map(fill=>add('circle',{r:5,fill,stroke:'#10131e','stroke-width':1.7}))
  const arrow=add('g',{'stroke-linejoin':'round'})
  arrow.innerHTML='<path d="M0-12L9 9 0 6-9 9Z" stroke="#071728" stroke-width="6"/><path d="M0-12L9 9 0 6-9 9Z" fill="#00ffdf" stroke="white" stroke-width="2.4"/>'
  return player=>{
    const [p,...others]=markers(player)
    const degrees=(player.heading-p.yaw)*180/Math.PI
    arrow.setAttribute('transform',`translate(${p.x} ${p.z}) rotate(${degrees})`)
    trace.setAttribute('stroke-dasharray',(player.s%LENGTH)+' '+LENGTH)
    // 完走で途中の番号が抜けても車体色を維持する。
    let active=0
    player.rivals.forEach(({id},i)=>{
      const {x,z}=others[i]
      dots[id-1].setAttribute('transform',`translate(${x} ${z})`)
      active|=1<<(id-1)
    })
    dots.forEach((dot,i)=>{
      const display=active&(1<<i) ? '' : 'none'
      if(dot.style.display!==display)dot.style.display=display
    })
  }
}

// 実際の中心線から区間図を生成。数字はガイドの順、矢印は走行方向。
export function drawLayout(svg) {
  svg.replaceChildren()
  const {left,right,top,bottom}=mapBox
  svg.setAttribute('viewBox',[left,top,right-left,bottom-top].join(' '))
  const stops=route.stage ? [0,LENGTH/3,LENGTH*2/3,LENGTH] :
    route.reverse ? [0,334,650,LENGTH] : [0,STRAIGHT+110,RADIO,LENGTH]
  const numbers=route.reverse ? [116,463,810] : [29.5,U_TURN,RADIO+105]
  const arrows=route.reverse ? [280,553,708] : [154,565,865]
  const colors=['#5fead8','#ffcb6b','#ff8b71']
  for(const [i,color] of colors.entries()) {
    const start=stops[i],end=stops[i+1]
    const points=[]
    for(let s=start;s<end+1;s++) {
      const {x,z}=pose(Math.min(s,end))
      points.push(x.toFixed(1)+' '+z.toFixed(1))
    }
    const {x,z}=pose(route.stage ? start+(end-start)*.35 : numbers[i])
    const arrow=pose(route.stage ? start+(end-start)*.75 : arrows[i])
    svg.insertAdjacentHTML('beforeend',
      '<path fill="none" d="M'+points.join('L')+'" stroke="'+color+'" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>'+
      '<g transform="translate('+x+' '+z+')"><circle r="11" fill="'+color+'" stroke="#102630" stroke-width="2"/>'+
      '<text text-anchor="middle" y="4.5" font-size="13" font-weight="900" fill="#102630">'+(i+1)+'</text></g>'+
      '<path transform="translate('+arrow.x+' '+arrow.z+') rotate('+(-arrow.yaw*180/Math.PI)+')" d="M-5 4 L0 -3 L5 4" fill="none" stroke="#122433" stroke-width="2.4"/>')
  }
  const start=pose(0)
  svg.insertAdjacentHTML('beforeend','<g transform="translate('+start.x+' '+start.z+') rotate('+(-start.yaw*180/Math.PI)+')"><path fill="#fff" d="M-6 -2h12v4H-6z"/><path fill="#172336" d="M-4 -2h2v2h-2zM0 -2h2v2H0zM-2 0h2v2h-2zM2 0h2v2H2z"/></g>')
}
