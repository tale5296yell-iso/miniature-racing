import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, ShaderLib } from 'three'
import {createMica} from '../src/mica.js'
import {createPip} from '../src/swift.js'
import {createVanta} from '../src/vanta.js'
import {createRivals} from '../src/rival-view.js'
import {createRace} from '../src/race.js'
import {drive,PROFILES,pose} from '../src/drive.js'

function compile(material) {
  const shader={...ShaderLib.standard,uniforms:{}}
  material.onBeforeCompile(shader)
  assert.match(shader.fragmentShader,/vTyre.w/)
  return shader
}

test('3車種の前後輪で、加速と停止に合わせて溝の見え方が変わる',()=>{
  for(const make of [createMica,createPip,createVanta]){
    const car=make()
    const wheels=car.children.filter(o=>!o.pivot)
    const rubber=wheels.map(w=>w.children.find(m=>m.material.customProgramCacheKey()==='tyres-v9'))
    assert.equal(rubber.length,4)
    assert.ok(rubber.every(m=>m.material===rubber[0].material))
    const {uniforms}=compile(rubber[0].material)
    for (const [speed,blur] of [[0,0],[8,.5],[24,1],[0,0]]) {
      car.userData.update(.5,0,false,0,speed)
      assert.equal(uniforms.wheelBlur.value,blur)
      assert.equal(wheels[0].rotation.x,-.5/uniforms.wheelRadius.value)
    }
  }
})

test('ライバルの車輪は同一メッシュの前後2軸。遠景とフェンダーは回さない',()=>{
  const scene=new Scene()
  const render=createRivals(scene)
  const player={s:235,side:0}
  const update=(s,distance)=>render(player,[{s,id:1,side:3,distance,speed:22}])
  update(235,0)
  const group=scene.children[0]
  assert.equal(group.children.length,3)
  const body=group.children[0]
  const shader=compile(body.material)
  assert.match(shader.vertexShader,/gl_Position.z = max/)
  assert.match(shader.vertexShader,/spin \* local/)
  const {wheelSpin,wheelRadius}=shader.uniforms
  const near=body.geometry
  const axes=new Set(near.attributes.wheelAxle.array)
  assert.deepEqual([...axes].map(a=>+a.toFixed(2)),[0,-1.14,1.2])
  const quarter=wheelRadius.value*Math.PI/2
  update(235,quarter)
  assert.ok(Math.abs(wheelSpin.value.x)<1e-12)
  assert.equal(wheelSpin.value.y,-1)
  update(275,quarter*2)
  assert.ok(body.geometry.attributes.wheelAxle.array.every(z=>!z))
  update(240,quarter*3)
  assert.equal(body.geometry,near)
  assert.equal(wheelSpin.value.y,1)
})

test('ライバルの回転距離は移動に追従し描画間隔や再戦でずれない',()=>{
  function run(rate) {
    const tick=drive(true,PROFILES[0],{field:createRace(8,PROFILES[0])})
    let rivals=tick(0).rivals
    assert.ok(rivals.every(c=>c.distance===0))
    for(let i=1;i<=rate*8;i++){
      const next=tick(i/rate).rivals
      if(rate===120)next.forEach((c,j)=>{
        const last=rivals[j],p=pose(c.s,c.side),q=pose(last.s,last.side)
        assert.ok(Math.abs(c.distance-last.distance-Math.hypot(p.x-q.x,p.z-q.z))<1e-10)
      })
      rivals=next
    }
    return rivals.map(c=>c.distance)
  }
  const expected=run(120)
  assert.deepEqual(run(30),expected)
  assert.deepEqual(run(60),expected)
})
