import * as T from 'three'

// コース全体を一括描画すると、背後の岩や木まで通常画面と鏡像の両方に送られる。
// 同じ形状・材質のまま静的な区画へ分け、各カメラの視錐台判定に任せる。
// 下草や細かな窓など、小さなバッチは分割による描画命令の増加を避ける。
export function districts({geometry,parts,material,distant}) {
  const triangles=(geometry.index || geometry.attributes.position).count/3 * parts.length
  if(!distant && (triangles<42000 || material.transparent)) return [parts]
  const side=distant ? 32 : 64
  const cells=new Map()
  for(const p of parts){
    const key=Math.floor(p.x/side)+','+Math.floor(p.z/side)
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push(p)
  }
  return cells.values()
}

export function addScenery(root,batches) {
  const helper=new T.Object3D()
  const color=new T.Color()
  const levels=[]
  function group(geometry,material,parts,cast) {
    const mesh=new T.InstancedMesh(geometry,material,parts.length)
    mesh.castShadow=cast
    mesh.receiveShadow=!material.isMeshBasicMaterial
    parts.forEach(({x,y,z,w,h,d,color:tint,yaw,tilt},i)=>{
      helper.position.set(x,y,z)
      helper.scale.set(w,h,d)
      helper.rotation.set(0,yaw,tilt,'YXZ')
      helper.updateMatrix()
      mesh.setMatrixAt(i,helper.matrix)
      mesh.setColorAt(i,color.set(tint))
    })
    root.add(mesh)
    return mesh
  }
  for(const batch of batches){
    if(!batch.parts.length)continue
    const {geometry,material,cast,distant}=batch
    for(const parts of districts(batch)){
      const near=group(geometry,material,parts,cast)
      if(!distant)continue
      const far=group(distant,material,parts,cast)
      far.visible=false
      near.computeBoundingBox()
      far.computeBoundingBox()
      const bounds=near.boundingBox.clone().union(far.boundingBox)
      levels.push({near,far,bounds})
    }
  }
  if(!levels.length)return
  const follow=root.userData.follow
  // 静止したワールドの最寄りの面までの距離で選ぶ。通常画面と反射で同じ形状を使い、
  // 境界付近を往復したときのちらつきは切り替え距離に差をつけて抑える。
  root.userData.follow=(camera,time,bakingShadow=false)=>{
    follow?.(camera,time)
    for(const {near,far,bounds} of levels){
      // 固定影は再生成するときだけ全区画を元の形で描く。
      const visible=bakingShadow || bounds.distanceToPoint(camera.position)<(near.visible ? 91 : 82)
      near.visible=visible
      far.visible=!visible
    }
  }
}

// 配置が固定された不透明な背景だけを対象にする。色と行列を同じ順で詰め、
// 反射と通常画面それぞれの視錐台を使う。元の配置・形状・境界球は変更しない。
export function compactStatic(mesh,shadowMap){
  if(!mesh.isInstancedMesh || mesh.material.transparent || mesh.material.isShaderMaterial ||
      mesh.material.displacementMap || mesh.count<2 || mesh.userData.compacted)return
  const geo=mesh.geometry
  if((geo.index || geo.attributes.position).count*mesh.count<6000)return
  mesh.userData.compacted=true
  mesh.computeBoundingSphere()
  mesh.computeBoundingBox()
  const matrix=mesh.instanceMatrix, color=mesh.instanceColor
  const transforms=matrix.array.slice(), colors=color?.array.slice()
  const ids=new Int32Array(mesh.count), transform=new T.Matrix4()
  const parts=Array.from({length:mesh.count},(_,i)=>{
    ids[i]=i
    mesh.getMatrixAt(i,transform)
    const sphere=geo.boundingSphere.clone().applyMatrix4(transform)
    sphere.radius+=.05
    return sphere
  })
  const bounds=mesh.boundingBox.clone().expandByScalar(.05)
  const box=new T.Box3(),sphere=new T.Sphere()
  matrix.setUsage(T.DynamicDrawUsage)
  color?.setUsage(T.DynamicDrawUsage)
  mesh.intersectsFrustum=function(frustum){
    if(!frustum.intersectsObject(this) || !frustum.intersectsBox(box.copy(bounds).applyMatrix4(this.matrixWorld)))return false
    // 固定影の再描画時は、カメラ外から投影されるものも含めて元に戻す。
    const all=shadowMap.needsUpdate || shadowMap.autoUpdate
    let n=0,changed=false
    for(let i=0;i<parts.length;i++){
      if(!all && !frustum.intersectsSphere(sphere.copy(parts[i]).applyMatrix4(this.matrixWorld)))continue
      if(ids[n]!==i){
        ids[n]=i
        for(let k=0;k<16;k++)matrix.array[16*n+k]=transforms[16*i+k]
        if(color)for(let k=0;k<3;k++)color.array[3*n+k]=colors[3*i+k]
        changed=true
      }
      n++
    }
    this.count=n
    if(changed){
      matrix.needsUpdate=true
      if(color)color.needsUpdate=true
    }
    return n>0
  }
}
