import {cape} from './cape.js'
import {town} from './town.js'
import * as T from 'three'
import {addScenery} from './scenery.js'
import { route } from './drive.js'

export function createTourWorld(pose) {
  const root = new T.Group(), batches = []
  const paint = new T.MeshStandardMaterial({roughness:.52})
  const light = new T.MeshBasicMaterial()
  let seed = 1907
  const random = () => ((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  function add(geometry,material,x=0,y=0,z=0) {
    const mesh = new T.Mesh(geometry,material)
    mesh.position.set(x,y,z)
    root.add(mesh)
    return mesh
  }
  function batch(geometry,material=paint,cast=true,distant=null) {
    const parts = []
    batches.push({geometry,material,cast,parts,distant})
    return (x,y,z,w,h,d,color,yaw=0,tilt=0) => {
      parts.push({x,y,z,w,h,d,color,yaw,tilt})
    }
  }
  const box = batch(new T.BoxGeometry())
  const lit = batch(new T.BoxGeometry(),light,false)
  const pole = batch(new T.CylinderGeometry(1,1,1,route.stage===2 ? 10 : 24))
  const ball = batch(new T.SphereGeometry(1,12,8))
  const kit = {pose,add,batch,random,box,lit,pole,ball,light}
  if (route.stage===1) cape(kit)
  else town(kit)
  addScenery(root,batches)
  return root
}
