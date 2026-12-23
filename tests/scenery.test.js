import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {addScenery, districts, compactStatic} from '../src/scenery.js'

const part=x=>({x,y:0,z:0,w:1,h:1,d:1,color:0x13578a,yaw:.02,tilt:0})
const material=new T.MeshStandardMaterial()

test('静的区画で部品を重複・欠落させない。透過物の順番と小さなバッチは維持する',()=>{
  const geometry=new T.IcosahedronGeometry(1,4)
  const parts=Array.from({length:256},(_,i)=>part(i-128))
  const batch={geometry,parts,material}
  const cells=Array.from(districts(batch))
  assert.equal(cells.length,4)
  assert.deepEqual(cells.flat(),parts)
  assert.deepEqual([...districts({...batch,material:new T.MeshBasicMaterial({transparent:true})})],[parts])
  assert.deepEqual([...districts({...batch,parts:parts.slice(0,5)})],[parts.slice(0,5)])
})

test('岩は区画ごとに一方の精度だけを描き、切替境界で明滅せず、固定影の生成時は詳細形状に戻す',()=>{
  const geometry=new T.IcosahedronGeometry(1,4),distant=new T.IcosahedronGeometry(1,2)
  const root=new T.Group(),camera=new T.PerspectiveCamera()
  let seen
  root.userData.follow=(cam,time)=>{seen=[cam,time]}
  addScenery(root,[{geometry,distant,material,parts:[part(0),part(3),part(120)],cast:true}])
  const check=(x,baking,shapes)=>{
    camera.position.x=x
    root.userData.follow(camera,15,baking)
    assert.deepEqual(seen,[camera,15])
    const active=root.children.filter(c=>c.visible)
    assert.deepEqual(active.map(m=>m.geometry===geometry),shapes)
    assert.deepEqual(active.map(m=>m.count),[2,1])
    assert.ok(active.every(m=>m.castShadow))
  }
  check(0,false,[true,false])
  check(34,false,[true,false])
  check(41,false,[true,true])
  check(34,false,[true,true])
  check(0,false,[true,false])
  check(120,false,[false,true])
  check(120,true,[true,true])
  for(let i=0;i<4;i+=2) {
    const [a,b]=root.children.slice(i,i+2)
    assert.deepEqual(a.instanceMatrix.array,b.instanceMatrix.array)
    assert.deepEqual(a.instanceColor.array,b.instanceColor.array)
  }
})

test('鏡像と通常画面の切替で行列と色がそろい、影は全数に戻る',()=>{
  const mesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,4),material,5)
  for(let i=0;i<5;i++){
    mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(10*i,0,0))
    mesh.setColorAt(i,new T.Color(i,1,1))
  }
  const shadowMap={needsUpdate:false}
  compactStatic(mesh,shadowMap)
  const camera=new T.OrthographicCamera(-6,6,6,-6,.1,40)
  function draw(x,expected){
    camera.position.set(x,0,10)
    camera.updateMatrixWorld()
    const frustum=new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    assert.ok(mesh.intersectsFrustum(frustum))
    assert.equal(mesh.count,expected.length)
    expected.forEach((id,i)=>{
      assert.equal(mesh.instanceMatrix.array[16*i+12],10*id)
      assert.equal(mesh.instanceColor.getX(i),id)
    })
  }
  draw(35,[3,4])
  const version=mesh.instanceMatrix.version
  draw(35,[3,4])
  assert.equal(mesh.instanceMatrix.version,version)
  draw(10,[1])
  draw(35,[3,4])
  shadowMap.needsUpdate=true
  draw(35,[0,1,2,3,4])
  shadowMap.needsUpdate=false
  draw(0,[0])
})
