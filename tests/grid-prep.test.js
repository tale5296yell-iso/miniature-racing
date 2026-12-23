import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { prepareGrid } from '../src/grid-prep.js'
import { createSkids } from '../src/skid.js'
import { createDriftEffects } from '../src/drift-effects.js'

test('発進前の準備は画面外で本番の形状と材質を使い、元の表示・影・透明物の順序を保つ',()=>{
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(49,2,4.5,390)
  const props = new T.Group(), skids = createSkids(), effects = createDriftEffects()
  skids.update([],0)
  effects.update({time:0},new T.Group(),camera,true)
  const ramp = new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
  ramp.visible = false
  ramp.receiveShadow = ramp.castShadow = true
  const blocks = new T.InstancedMesh(ramp.geometry,ramp.material,14)
  props.add(ramp,ramp.clone(),blocks)
  const roots = [props,skids.mesh,effects.smoke,effects.lights]
  scene.add(...roots)
  const cleanup = prepareGrid(scene,camera,props,skids,effects)
  const samples = scene.children.at(-1)
  assert.equal(samples.children.length,5)
  scene.updateMatrixWorld()
  for (const source of [ramp,blocks,skids.mesh,effects.smoke,effects.lights]) {
    const copy = samples.children.find(m=>m.material===source.material && m.isInstancedMesh===source.isInstancedMesh)
    assert.notEqual(copy,source)
    assert.equal(copy.geometry,source.geometry)
    assert.equal(copy.receiveShadow,source.receiveShadow)
    assert.ok(copy.visible && !copy.frustumCulled && !copy.castShadow)
    assert.ok(copy.getWorldPosition(new T.Vector3()).y>camera.far)
    assert.ok(copy.boundingSphere && !source.geometry.boundingSphere)
  }
  const sample = samples.children.find(m=>m.isInstancedMesh)
  assert.equal(sample.count,1)
  let disposed = false
  sample.addEventListener('dispose',()=>{disposed=true})
  cleanup()
  assert.ok(disposed)
  assert.deepEqual(scene.children,roots)
  assert.equal(blocks.count,14)
  assert.ok(ramp.castShadow && ramp.frustumCulled)
  assert.ok([ramp,skids.mesh,effects.smoke,effects.lights].every(m=>!m.visible))
})
