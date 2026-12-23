import {trackPreview} from './drive.js'
import {MACHINES} from './machines.js'
import {stages} from './tour.js'
import './atlas.css'

const stories=[
  {place:'夕暮れの書斎',english:'STONE BRIDGE',colors:['#813d27','#ff9363','#ffd397'],
    forward:'石橋を抜けて右へ。時計前で減速し、長い直線へ立ち上がろう。',
    reverse:'定規の先で左へ切り返し。石橋をくぐったらマグを右回り。',
    guide:'黄金のテープと水色のジャンプ台で加速。鉛筆と散らばった積み木は後続車にも残る。'},
  {place:'真昼の海岸',english:'CAPE BREEZE',colors:['#124896','#1fbbe2','#abfff3'],
    forward:'松林を抜けて岬へ。最初の折り返しで内側を狙い、出口で加速。',
    reverse:'海辺の直線から連続カーブへ。切り返す前に車体を中央に戻そう。',
    guide:'水色の水たまりは減速し、少しの間曲がりにくくなる。濡れた路面を避けてジャンプ台へ。'},
  {place:'夜のプレイルーム',english:'STAR CITY',colors:['#211460','#8c4df4','#e1b5ff'],
    forward:'直線で抜き、街の奥の折り返しでドリフトしよう。',
    reverse:'序盤からゲートが続く。光のバーが短くなったら、反対側への移動を先読み。',
    guide:'緑の矢印で急加速、赤の×で35%減速。光のバーが尽きると左右が入れ替わる。'}
]
const cup='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 2h12v2h5v3q0 6-6 6-1 2-4 3v3h5v3H6v-3h5v-3q-3-1-4-3-6 0-6-6V4h5zm0 4H3q0 5 3.6 5zM18 6l-.6 5Q21 11 21 6z"/></svg>'
const lock='<svg viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M6 10V7a6 6 0 0 1 12 0v3h2v12H4V10zm3 0h6V7a3 3 0 0 0-6 0zm2 4v5h2v-5z"/></svg>'

// 実際の3Dコースの専用カメラで撮影。試走用の単体HTMLにも内包する。
import bridge from './tour/bridge.webp?inline'
import cape from './tour/cape.webp?inline'
import town from './tour/town.webp?inline'
const scenes=[bridge,cape,town]

function plot(svg,points){
  const xs=points.map(p=>p.x),zs=points.map(p=>p.z)
  const x=Math.min(...xs)-18,z=Math.min(...zs)-18
  svg.setAttribute('viewBox',[x,z,Math.max(...xs)-x+18,Math.max(...zs)-z+18].join(' '))
  const path='M'+points.map(p=>p.x.toFixed(1)+' '+p.z.toFixed(1)).join('L')
  svg.innerHTML='<path d="'+path+'" stroke="#07111f" stroke-width="13" fill="none"/><path d="'+path+'" stroke="var(--tone)" stroke-width="7" fill="none"/>'
  for(const f of [.11,.42,.75]){
    const p=points[Math.floor(points.length*f)]
    svg.insertAdjacentHTML('beforeend','<path d="M0-10L9 7 0 4-9 7Z" fill="white" stroke="#09243e" stroke-width="2" transform="translate('+p.x+' '+p.z+') rotate('+(-p.yaw*180/Math.PI)+')"/>')
  }
  svg.insertAdjacentHTML('beforeend','<g transform="translate('+points[0].x+' '+points[0].z+')"><circle r="9" fill="#ffca56" stroke="#081c30" stroke-width="3"/><path stroke="white" stroke-width="2.5" d="M0 0V-23h15v10H0"/><path fill="white" d="M0-23h7v5H0zm7 5h8v5H7z"/></g>')
}

export function createAtlas(el,tour,confirm,cancel,settings){
  let index=0,rev=false,guide=false,race=true
  const tiles=stages.map((title,i)=>{
    const tile=document.createElement('button')
    tile.id='stage'+i
    tile.style.setProperty('--tint',stories[i].colors[2])
    tile.innerHTML='<img alt="" src="'+scenes[i]+'">'+'<small>0'+(i+1)+'　'+stories[i].english+'</small><strong>'+title+'</strong><span></span>'
    tile.onclick=()=>{index=i;guide=false;render()}
    el('stageList').append(tile)
    return tile
  })
  function render(){
    const open=tour.unlocked(index),story=stories[index],won=tour.car(index+3)
    el('atlas').style.setProperty('--tone',story.colors[2])
    el('trophies').innerHTML=cup+' '+tour.wins+' / 3'
    tiles.forEach((tile,i)=>{
      const rank=tour.best(i)
      tile.setAttribute('aria-pressed',i===index)
      tile.querySelector('span').innerHTML=!tour.unlocked(i)?lock+' 前のコースで3位以内':rank===1?cup+' 優勝':rank?'最高 '+rank+'位':'挑戦可能'
    })
    const fixed=settings(index)
    const selected=fixed??rev
    el('normalCourse').disabled=fixed!==null
    el('reverseCourse').disabled=fixed!==null
    el('vista').src=scenes[index]
    el('vista').style.objectPosition=index===1?'center 18%':'center 43%'
    el('sceneName').textContent='0'+(index+1)+'   /   '+story.english
    el('normalCourse').setAttribute('aria-pressed',!selected)
    el('reverseCourse').setAttribute('aria-pressed',selected)
    el('atlasName').textContent=stages[index]
    const {points,length,bends}=trackPreview(index,selected)
    plot(el('layout'),points)
    el('trackStats').textContent=story.place+'　/　'+Math.round(length)+' m　/　'+bends+' カーブ'
    el('forwardTips').hidden=selected||guide
    el('reverseTips').hidden=!selected||guide
    el('forwardTips').textContent=story.forward
    el('reverseTips').textContent=story.reverse
    el('itemGuide').hidden=!guide
    el('itemGuide').textContent=race?story.guide:'単独走行とゴースト対戦では、金色のテープだけが出現。テープの上を通ると加速。'
    el('toggleGuide').textContent=guide?'走り方を見る':'仕掛けを見る'
    const prize=MACHINES[index+3]
    el('prize').style.color=prize.color
    el('prize').innerHTML=cup+(won?'獲得済み　':'優勝で獲得　')+prize.id
    const goal=!open?'「'+stages[index-1]+'」で3位以内':tour.wins===3?'全コース優勝！':index<2&&!tour.unlocked(index+1)?'3位以内で「'+stages[index+1]+'」解放':won?'優勝達成':'1位を狙おう'
    el('tourGoal').textContent=race||!open?goal:'解放・報酬はレースで獲得'
    el('closeAtlas').disabled=!open
    el('closeAtlas').textContent=open?'スタート':'未解放'
    el('saveStatus').textContent=tour.saved?'この端末に最高順位を保存':'保存不可・今回のみ有効'
  }
  el('normalCourse').onclick=()=>{rev=false;render()}
  el('reverseCourse').onclick=()=>{rev=true;render()}
  el('toggleGuide').onclick=()=>{guide=!guide;render()}
  el('closeAtlas').onclick=()=>{if(tour.unlocked(index))confirm(index,settings(index)??rev)}
  el('leaveAtlas').onclick=cancel
  return (stage,reverse,isRace)=>{index=stage;rev=reverse;race=isRace;guide=false;render()}
}
