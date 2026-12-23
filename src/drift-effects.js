import * as T from 'three'
import { pose } from './drive.js'

// 煙の縁には大小のうねりを持たせ、光は中心だけが強い円形にする。
function particleMap(smoke) {
  const n = 96, pixels = new Uint8Array(n*n*4)
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const u=(2*x+1)/n-1, v=(2*y+1)/n-1
    const r=Math.hypot(u,v)
    const cloud=.12*Math.sin(7*u+5*v)*Math.sin(8*v)+.06*Math.cos(13*u-12*v)
    const alpha = smoke ? 1-T.MathUtils.smoothstep(r+cloud,.02,.98) : (1-Math.min(1,r))**3
    const i=(y*n+x)*4
    pixels[i]=pixels[i+1]=pixels[i+2]=255
    pixels[i+3]=Math.round(255*alpha)
  }
  const map = new T.DataTexture(pixels,n,n)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// カメラに正対する四角形を、煙と発光の各1描画にまとめる。
function batch(count, additive) {
  const geo = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(12*count),3)
  const color = new T.BufferAttribute(new Float32Array(16*count),4)
  const uv=[], faces=[]
  for (let j=0;j<count*4;j+=4) {
    uv.push(0,0,1,0,1,1,0,1)
    faces.push(j,j+1,j+2,j,j+2,j+3)
  }
  geo.setIndex(faces)
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setAttribute('position',pos.setUsage(T.DynamicDrawUsage))
  geo.setAttribute('color',color.setUsage(T.DynamicDrawUsage))
  const mesh = new T.Mesh(geo,new T.MeshBasicMaterial({
    map:particleMap(!additive),vertexColors:true,transparent:true,depthWrite:false,
    blending:additive ? T.AdditiveBlending : T.NormalBlending
  }))
  mesh.frustumCulled=false
  mesh.renderOrder=additive ? 3 : 2
  let i=0
  const right=new T.Vector3(), up=new T.Vector3()
  function begin(camera) {
    right.set(1,0,0).applyQuaternion(camera.quaternion)
    up.set(0,1,0).applyQuaternion(camera.quaternion)
    i=0
  }
  function add(x,y,z,width,height,angle,r,g,b,alpha) {
    const cos=Math.cos(angle), sin=Math.sin(angle)
    for (let j=0;j<4;j++) {
      const u=(j===0 || j===3 ? -1 : 1)*width/2, v=(j<2 ? -1 : 1)*height/2
      const a=u*cos-v*sin, bUp=v*cos+u*sin
      pos.setXYZ(i,x+a*right.x+bUp*up.x,y+a*right.y+bUp*up.y,z+a*right.z+bUp*up.z)
      color.setXYZW(i++,r,g,b,alpha)
    }
  }
  function end() {
    mesh.visible=i>0
    if (!i) return
    geo.setDrawRange(0,i/4*6)
    pos.needsUpdate=color.needsUpdate=true
  }
  return {mesh,begin,add,end}
}

export function createDriftEffects() {
  const smoke=batch(24,false), lights=batch(24,true)
  const forward = new T.Vector3()
  const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  function update(state,car,camera,high) {
    const {time, puffs=[], ready, readyTime, boost, boostTime}=state
    smoke.begin(camera)
    forward.set(0,0,-1).applyQuaternion(camera.quaternion)
    // 発生した位置は車体と切り離す。既に出た煙はドリフト終了後も消えるまで残る。
    if (state.smoke!==false && !reduce?.matches) for (let j=puffs.length-1;j>=Math.max(0,puffs.length-12);j--) {
      const f=puffs[j], age=time-f.time, seed=Math.round(f.time*120)
      if (age<0 || age>=.45 || (!high && (seed & 1))) continue
      const amount=T.MathUtils.smoothstep(Math.abs(f.slip),.03,.35)
      const alpha=amount*(1-T.MathUtils.smoothstep(age,0,.45))*.56
      const center=pose(f.s,f.side)
      const yaw=center.yaw-f.heading-f.slip, c=Math.cos(yaw), s=Math.sin(yaw)
      for (const sign of [-1,1]) {
        const wave=Math.sin(seed*3.7+sign)
        const size=(.52+amount*.34+age*5.3)*(1+.09*wave)
        const x=sign*(.92+age*(3.2+wave))
        // 路面とカメラの手前で煙の下端が直線状に切れないよう、地面から浮かせて薄くする。
        const px=center.x+c*x+s*1.24, py=size*.36, pz=center.z-s*x+c*1.24
        const depth=(px-camera.position.x)*forward.x+(py-camera.position.y)*forward.y+
          (pz-camera.position.z)*forward.z
        smoke.add(px,py,pz,size,size*.78,wave*.65+age*sign*2,.88,.87,.84,
          alpha*T.MathUtils.smoothstep(depth,camera.near,camera.near+.55))
      }
    }
    smoke.end()

    lights.begin(camera)
    const c=Math.cos(car.rotation.y), s=Math.sin(car.rotation.y)
    for (const sign of [-1,1]) {
      if (ready && !boost && readyTime>=0) {
        // 金色の短い光の後も、離すまで小さな光点を残す。
        const x=car.position.x+c*sign*1.07+s*1.54
        const z=car.position.z-s*sign*1.07+c*1.54
        const flash=reduce?.matches ? 0 : 1-T.MathUtils.smoothstep(readyTime,.04,.37)
        const size=.66+flash*.55
        lights.add(x,car.position.y+.34,z,size,size,0,2.4,1.1,.045,.75)
        lights.add(x,car.position.y+.34,z,.31,.3,0,4,3,1,.96)
        if (flash>0) for (let j=0;j<5;j++) {
          const angle=-.38+j*.39
          const d=(.15+readyTime*2.1)*(1+.18*Math.cos(4*j))
          lights.add(x+sign*d*Math.cos(angle),car.position.y+.34+d*Math.sin(angle),z,
            .44,.09,angle*sign,3.7,2.3,.32,flash)
        }
      }
      if (boost && boostTime>=0) {
        const [pipe,height,end]=car.userData.pipes
        // 排気口を起点に細くなる光の列。車の後ろ方向へ伸ばす。
        const pulse=reduce?.matches ? .65 : 1+.12*Math.sin(boostTime*41+sign)
        const length=pulse*(1-T.MathUtils.smoothstep(boostTime,(state.boostDuration??.7)-.2,state.boostDuration??.7))
        for (let j=0;j<9;j++) {
          const u=j/8, back=end+u*length
          const x=car.position.x+c*sign*pipe+s*back
          const z=car.position.z-s*sign*pipe+c*back
          const width=(.51-.32*u)*length
          lights.add(x,car.position.y+height,z,width,width,0,2.2,.95-.66*u,.22-.2*u,.74-.44*u)
        }
      }
    }
    lights.end()
  }
  return {smoke:smoke.mesh,lights:lights.mesh,update}
}
