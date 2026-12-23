import test from 'node:test'
import assert from 'node:assert/strict'
import {createCar} from '../src/car.js'
import {createCarShadow} from '../src/car-shadow.js'

test('塗装と窓の反射は車ごとに画質を往復でき、制動灯も独立する', () => {
  const car=createCar()
  const meshes=[]
  car.traverse(obj=>{if(obj.isMesh)meshes.push(obj)})
  // 4輪×2、ボディ一式は5材質。装飾ごとの描画を増やさない。
  assert.equal(meshes.length,13)
  const materials=meshes.map(m=>m.material)
  const paint=materials.find(m=>m.isMeshPhysicalMaterial)
  const lamp=materials.find(m=>m.emissiveIntensity<1)
  const idle=lamp.emissiveIntensity
  const uniforms=materials.filter(m=>m.customProgramCacheKey().startsWith('finish-v5-')).map(m=>{
    const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <opaque_fragment>'}
    m.onBeforeCompile(shader)
    return shader.uniforms.fullFinish
  })
  assert.equal(uniforms.length,2)
  for(const enabled of [true,false,true]){
    car.userData.quality(enabled)
    assert.equal(paint.clearcoat,Number(enabled))
    for(const u of uniforms)assert.equal(u.value,Number(enabled))
    car.userData.update(32,.6,true,.2)
    assert.ok(lamp.emissiveIntensity>idle)
    car.userData.update(38,0,false)
    assert.equal(lamp.emissiveIntensity,idle)
  }
})

test('車が旋回しても路面の影は夕日と反対方向。橋下では接地影だけ残す',()=>{
  const plane=createCarShadow()
  const {ray,sun,contact,brake}=plane.material.uniforms
  assert.equal(plane.material.depthWrite,false)
  assert.equal(plane.material.premultipliedAlpha,true)
  for(let i=0;i<72;i++){
    const a=i*Math.PI/36
    const c=Math.cos(a),s=Math.sin(a)
    plane.userData.update(a,0,true,true)
    const {x,y}=ray.value
    assert.ok(Math.abs(x*c+y*s-66/60)<1e-10)
    assert.ok(Math.abs(-x*s+y*c-81/60)<1e-10)
    assert.ok(sun.value>0 && brake.value)
    plane.userData.update(a,1,false,true)
    assert.equal(sun.value,0)
    assert.ok(contact.value>0 && !brake.value)
    plane.userData.update(a,0,true,false)
    assert.ok(contact.value>0 && !brake.value)
  }
})
