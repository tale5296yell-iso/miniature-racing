import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { createMachine } from '../src/fleet.js'
import { MACHINES, tune } from '../src/machines.js'
import { PROFILES } from '../src/drive.js'

test('6車種の性能指数は全排気量に反映し、どの2台にも得意・不得意がある', () => {
  assert.deepEqual(MACHINES.map(m=>m.id), ['MICA','PIP','VANTA','AMBER','REEF','NOVA'])
  for (const [i,car] of MACHINES.entries()) {
    for (const other of MACHINES) {
      if (other !== car) assert.ok(car.v.some((n,j)=>n>other.v[j]), car.id+' / '+other.id)
    }
    for (const [level,p] of PROFILES.entries()) {
      const profile = tune(i,level)
      for (const [j,key] of ['max','acceleration','grip','brake'].entries()) {
        assert.equal(profile[key], p[key]*(car.v[j]/100))
      }
    }
  }
})

for (const [index,{id:name}] of MACHINES.entries()) {
  test(name + 'は前輪で操舵し、4輪の接地と制動灯を画質にかかわらず保つ', () => {
    const car = createMachine(index)
    assert.ok(car.name.includes(name))
    assert.deepEqual(car.userData.pipes, [[.46,.21,1.86],[.54,.259,1.67],[.628,.43,2.06]][index%3])
    const radius = index%3 ? .39 : .4
    const body = car.children.find(part => part.pivot)
    const wheels = car.children.filter(part => part !== body)
    assert.equal(wheels.length, 4)
    assert.equal(wheels.filter(w => w.position.z < 0).length, 2)
    assert.equal(body.pivot.y, radius)
    const meshes = []
    car.traverse(obj => { if (obj.isMesh) meshes.push(obj) })
    assert.ok(meshes.length <= 20)
    const resources = meshes.map(m => [m.geometry,m.material])
    const coats = meshes.filter(m => m.material.clearcoat).map(m => [m.material,m.material.clearcoat])
    assert.ok(coats.length >= 1)
    const lamps = meshes.filter(m => m.material.emissive.r > 0)
      .map(m => [m,m.material.emissiveIntensity])
    for (const film of [false,true,false,true]) {
      car.userData.quality(film)
      for (const [material,value] of coats) assert.equal(material.clearcoat, film ? value : 0)
      car.userData.update(2*radius, .5, true, 1)
      const stops = lamps.filter(([m,idle]) => m.material.emissiveIntensity > idle)
      assert.equal(stops.length, 1)
      assert.ok(new Box3().setFromObject(stops[0][0]).min.z > 1)
      assert.equal(body.rotation.z, .02)
      for (const wheel of wheels) {
        assert.equal(wheel.rotation.x, -2)
        assert.equal(wheel.rotation.y, wheel.position.z < 0 ? -.14 : 0)
        assert.equal(wheel.position.y, radius)
        assert.equal(wheel.rotation.order, 'YXZ')
      }
      car.userData.update(0, 0, false)
      for (const [m,idle] of lamps) assert.equal(m.material.emissiveIntensity, idle)
      assert.equal(body.rotation.z, 0)
      for (const wheel of wheels) {
        assert.ok(Math.abs(new Box3().setFromObject(wheel).min.y) < 1e-6)
      }
      const current = []
      car.traverse(obj => { if (obj.isMesh) current.push(obj) })
      assert.equal(current.length, resources.length)
      for (const [i,m] of current.entries()) {
        assert.equal(m.geometry, resources[i][0])
        assert.equal(m.material, resources[i][1])
      }
    }
  })
}
