import { PROFILES } from './drive.js'

export const MACHINES=[
 {id:'MICA',kana:'マイカ',type:'万能型',color:'#5aebd9',tag:'狙ったラインを、素直に走る。',v:[100,100,100,100]},
 {id:'PIP',kana:'ピップ',type:'加速・旋回型',color:'#ffda4a',tag:'小さく曲がり、出口で飛び出す。',v:[98,118,105,99]},
 {id:'VANTA',kana:'ヴァンタ',type:'最高速型',color:'#ff795f',tag:'手前で減速。長い直線で抜く。',v:[102,89,95,103]},
 {id:'AMBER',kana:'アンバー',type:'加速・制動型',color:'#ffad56',tag:'深く止めて、一気に立ち上がる。',v:[99,112,97,116]},
 {id:'REEF',kana:'リーフ',type:'旋回型',color:'#65bbff',tag:'切り返しを、鋭くインへ。',v:[98,94,112,96]},
 {id:'NOVA',kana:'ノヴァ',type:'高速巡航型',color:'#c8a1ff',tag:'速さを保ち、長い弧を描く。',v:[101,85,104,92]}
]

// 速度設定の基準値に別々に掛ける。速度差で旋回性能が二重に変わるのを防ぐ。
export function tune(machine,level) {
  const p=PROFILES[level]
  const [top,acc,grip,brake]=MACHINES[machine].v.map(n=>n/100)
  return {...p,max:p.max*top,acceleration:p.acceleration*acc,grip:p.grip*grip,brake:p.brake*brake}
}
