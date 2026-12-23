import * as THREE from 'three'

const { cos, sin, PI } = Math
// 小枝と葉の輪郭は一枚の透過テクスチャに焼き付け、枝の向きは立体で持たせる。
export function deciduous() {
  let seed = 49132
  const random = () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296)
  const size = 256, data = new Uint8Array(size * size * 4)
  function leaf(x,y,a,w,h,tone) {
    const c=cos(a), s=sin(a)
    for(let j=-h; j<=h; j++) {
      for(let i=-w; i<=w; i++) {
        if((i/w)**2+(j/h)**2>1) continue
        const u=Math.round(x+c*i+s*j), v=Math.round(y-s*i+c*j)
        if(u<0 || v<0 || u>=size || v>=size) continue
        const k=(v*size+u)*4
        const l=tone*(i<0?.87:1)
        data[k]=l*.9
        data[k+1]=l
        data[k+2]=l*.61
        data[k+3]=255
      }
    }
  }
  for(let k=0;k<72;k++) {
    const a=k*2.4, r=Math.sqrt(random())*93
    const x=128+r*cos(a), y=128+r*sin(a)
    for(let j=0;j<17;j++) {
      const b=j*2.4, d=23*Math.sqrt(random())
      leaf(x+d*cos(b),y+d*sin(b),a+b,3+3*random(),6+5*random(),
        (104+142*random())*(.7+.3*r/93))
    }
  }
  const map=new THREE.DataTexture(data,size,size)
  map.minFilter=THREE.LinearMipmapLinearFilter
  map.magFilter=THREE.LinearFilter
  map.generateMipmaps=true
  map.colorSpace=THREE.SRGBColorSpace
  map.needsUpdate=true
  const bark=[], positions=[], colors=[], uv=[], indices=[]
  function branch(base, vector, radius, level) {
    const end=base.clone().add(vector)
    const axis=vector.clone().normalize()
    const side=new THREE.Vector3(1,0,0).cross(axis).normalize()
    const up=side.clone().cross(axis)
    const ring=(p,a,r)=>p.clone().addScaledVector(side,cos(a)*r).addScaledVector(up,sin(a)*r)
    for(let j=0;j<5;j++) {
      const a=j*2*PI/5, b=(j+1)*2*PI/5
      const A=ring(base,a,radius), B=ring(base,b,radius)
      const C=ring(end,a,radius*.68), D=ring(end,b,radius*.68)
      bark.push(...A,...B,...C,...C,...B,...D)
    }
    if(level) {
      for(let j=0;j<(level===3?5:3);j++) {
        const a=6*random()+2.4*j
        const delta=new THREE.Vector3(cos(a),.38+random(),sin(a))
          .addScaledVector(axis,j===0?2:.53).normalize()
          .multiplyScalar((.073+level*.063)*(.76+random()*.48))
        branch(end.clone().lerp(base,.47*random()),delta,radius*.56,level-1)
      }
      return
    }
    const r=.11+.09*random()
    for(let j=0;j<5;j++) {
      const t=2.4*j, a=random()*6.28
      const v=positions.length/3
      const shade=(.46+random()*.91)*(.4+end.y)
      for(const [u,w] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
        positions.push(end.x+r*(u*cos(t)+w*sin(t)*cos(a)),end.y+r*w*sin(a),
          end.z+r*(u*sin(t)-w*cos(t)*cos(a)))
        uv.push(.5*(1+u),.5*(1+w))
        colors.push(shade,shade,shade)
      }
      indices.push(v,v+1,v+2,v,v+2,v+3)
    }
  }
  branch(new THREE.Vector3(0,-.04,0),new THREE.Vector3(.017,.395,.011),.026,3)
  const wood=new THREE.BufferGeometry(), canopy=new THREE.BufferGeometry()
  wood.setAttribute('position',new THREE.Float32BufferAttribute(bark,3))
  wood.computeVertexNormals()
  canopy.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  canopy.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  canopy.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  canopy.setIndex(indices)
  canopy.computeVertexNormals()
  const leaves = new THREE.MeshLambertMaterial({map,alphaTest:.4,side:THREE.DoubleSide,vertexColors:true})
  return {wood,canopy,leaves}
}
