import test from 'node:test'
import assert from 'node:assert/strict'
import {MathUtils} from 'three'
import {seaGrid} from '../src/sea-grid.js'

const grid=seaGrid()
const pos=grid.attributes.position
const n=Math.sqrt(pos.count)
const axis=Array.from({length:n},(_,i)=>pos.getX(i))

// 頂点シェーダーによる列の移動を、片軸ずつ旧格子の単位で検算。
function columns(eye,center) {
  return axis.map(i=>{
    let x=i+center
    for(const [step,start,end] of [[2,42,50],[4,80,98]]){
      const offset=x-step*Math.floor(x/step)
      x-=offset*MathUtils.smoothstep(Math.abs(x-eye),start,end)
    }
    return x
  })
}

test('岬の海は両軸とも同じ格子で旧版の5分の1未満の三角形に収まる',()=>{
  assert.ok(grid.index.count/3 < 480*480*2/5)
  assert.equal(grid.index.count,6*(n-1)**2)
  for(let i=0;i<pos.count;i++){
    assert.equal(pos.getX(i),axis[i%n])
    assert.ok(-pos.getY(i)===axis[Math.floor(i/n)])
  }
})

test('カメラを動かしても手前は1.8刻み、列は逆転せず空の円筒まで届く',()=>{
  for(let eye=-2;eye<=2;eye+=.125){
    const xs=columns(eye,0)
    assert.ok((eye-xs[0])*1.8>340 && (xs.at(-1)-eye)*1.8>340)
    for(let i=1;i<n;i++) assert.ok(xs[i]>=xs[i-1] && xs[i]-xs[i-1]<=4)
    for(let i=Math.ceil(eye-42);i<=eye+42;i++) assert.ok(xs.includes(i))
  }
})

test('格子の中心を4マス移す瞬間、見える頂点の位置は変わらない',()=>{
  for(const eye of [-102,-2,2,98]){
    const visible=center=>[...new Set(columns(eye,center).filter(x=>Math.abs(x-eye)*1.8<=350))]
    assert.deepEqual(visible(eye-2),visible(eye+2))
  }
})
