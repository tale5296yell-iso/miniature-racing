import test from 'node:test'
import assert from 'node:assert/strict'
import { RACE_EXTRA } from '../src/drive.js'
import { blockMotion, pencilMotion } from '../src/inertia.js'
import { layout } from '../src/gimmicks.js'

const {radius,length} = layout(false,true).pencils[0]
const rail = 6.3+RACE_EXTRA
const hit = {x:5.5,speed:28,angle:0,offset:-.4}
const pencil = (t,change={}) => pencilMotion({...hit,...change},t,radius,length,rail)

test('鉛筆は衝突時点から連続して前へ滑り、当たった側と逆へ転がって減速する',()=>{
  const a = pencil(0), b = pencil(.15), c = pencil(.30), d = pencil(.45)
  assert.equal(a.x,hit.x)
  assert.ok(a.z===0 && !a.lift && !a.yaw)
  assert.ok(b.x>a.x && b.z<a.z && c.x>b.x && c.z<b.z)
  assert.ok(c.x-b.x<b.x-a.x && b.z-c.z<a.z-b.z)
  assert.ok(d.x-c.x<c.x-b.x && c.z-d.z<b.z-c.z)
  assert.ok(pencil(.15,{offset:.4}).x<a.x)
  assert.ok(pencil(.15,{angle:.3}).x>b.x)
  assert.ok(pencil(.15,{speed:15}).z>b.z)
  assert.deepEqual(pencil(.6),pencil(1))
})

test('高速でも鉛筆の浮きは半径の半分以下、両端をガードレール内に収める',()=>{
  for (const speed of [16,28,36]) for (const angle of [-.7,0,.7]) {
    for (const offset of [-1,1]) for (let step=0;step<90;step++) {
      const p = pencil(step/120,{speed,angle,offset,x:7.4})
      assert.ok(p.lift>=0 && p.lift<radius*.5)
      assert.ok(Math.abs(p.x)+length/2*Math.abs(Math.sin(p.yaw))+radius<rail+1e-8)
      if (step>32) assert.equal(p.lift,0)
    }
  }
})

test('積み木は元の二段から崩れ、着地後の移動と回転が収まる',()=>{
  for (let i=0;i<14;i++) {
    assert.deepEqual(blockMotion(hit,0,i),blockMotion(null,0,i))
    for (let step=0;step<86;step++) {
      const p = blockMotion(hit,step/120,i)
      assert.ok(p.y>=.5*(Math.abs(Math.cos(p.tilt))+Math.abs(Math.sin(p.tilt))))
      assert.ok(p.y<2)
    }
    assert.deepEqual(blockMotion(hit,.6,i),blockMotion(hit,1,i))
  }
  const center = blockMotion(hit,.2,5)
  assert.ok(center.x>0 && center.z<0)
  assert.ok(blockMotion({...hit,offset:.4},.2,5).x<0)
  assert.ok(blockMotion({...hit,speed:12},.2,5).z>center.z)
  assert.ok(blockMotion({...hit,angle:.4},.2,5).x>center.x)
})
