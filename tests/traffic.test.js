import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {createRivals,paints} from '../src/rival-view.js'
import {tune} from '../src/machines.js'
import {mapBox,markers} from '../src/minimap.js'
import {drive,EDGE,pose,PROFILES,RACE_EXTRA} from '../src/drive.js'
import {createRace} from '../src/race.js'

test('並走から追い越しまで車体もランプも透明にならず、視野の後方で片付ける',()=>{
  const scene=new Scene()
  const render=createRivals(scene)
  const player={s:255,side:0}
  for (const gap of [2,0,-.5,-1,-2,-3,-4,-5,-6]) {
    render(player,[{id:2,s:player.s+gap,side:-2.4}])
    assert.equal(scene.children.length,1)
    const root=scene.children[0]
    assert.ok(root.visible)
    for(const mesh of root.children.slice(0,2)) {
      assert.equal(mesh.material.opacity,1)
      assert.equal(mesh.frustumCulled,false)
    }
  }
  render(player,[{id:2,s:240,side:-2.4}])
  assert.equal(scene.children[0].visible,false)
  render(player,[{id:2,s:254,side:-2.4}])
  assert.ok(scene.children[0].visible)
  render(player,undefined)
  assert.equal(scene.children[0].visible,false)
})

test('全台数で地図上の自車は実座標に固定。離れた相手は実座標、集団は色ごとに分かれる',()=>{
  for (const count of [4,6,8]) {
    const tick=drive(true,PROFILES[0],{field:createRace(count,PROFILES[0])})
    for(const time of [0,1,8,15,25,33,40,60]){
      const player=tick(time)
      const points=markers(player)
      assert.deepEqual(points[0],pose(player.s,player.side))
      assert.equal(points.length,1+player.rivals.length)
      if(time===0)assert.equal(points.length,count)
      for(let i=1;i<points.length;i++) {
        const c=player.rivals[i-1]
        assert.match(paints[c.id-1],/^#[0-9a-f]{6}$/)
        const actual=pose(c.s,c.side)
        const p=points[i]
        assert.ok(Math.hypot(actual.x-p.x,actual.z-p.z)<21)
        for(const q of points.slice(0,i))assert.ok(Math.hypot(q.x-p.x,q.z-p.z)>7)
      }
    }
  }
  const [a,b]=markers({s:100,side:1,rivals:[{s:285,side:-4}]})
  assert.deepEqual(a,pose(100,1))
  assert.deepEqual(b,pose(285,-4))
})

test('左右どちらもレースだけ以前の柵を越えて走れる',()=>{
  for(const sign of [-1,1])for(const count of [0,4,6,8]) {
    const field=count ? createRace(count,PROFILES[0]) : null
    const tick=drive(true,PROFILES[0],{field})
    let p=tick(0), far=0
    for(let i=1;i<600;i++){
      p=tick(i/120,sign,false,true)
      far=Math.max(far,sign*p.side)
      assert.ok(Math.abs(p.side)<=EDGE+(count ? RACE_EXTRA : 0)+1e-6)
    }
    assert.ok(far>(count?7:4))
  }
})

test('8台が外壁際に密集しても、枠の内側に丸の縁まで収まる',()=>{
  const field=createRace(8,PROFILES[1])
  const tick=drive(true,tune(2,1),{field})
  for(let i=1;i<=600;i++) {
    const player=tick(i/12,Math.sin((i+5)*.5),i%21<5,true)
    for(const {x,z} of markers(player).slice(1)) {
      assert.ok(x>=mapBox.left+6 && x<=mapBox.right-6)
      assert.ok(z>=mapBox.top+6 && z<=mapBox.bottom-6)
    }
    if(player.finished) break
  }
})
