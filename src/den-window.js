import * as THREE from 'three'

const { sin, cos, exp, PI } = Math
const { lerp, smoothstep } = THREE.MathUtils

// 夕映えを遠景、空気遠近の山、住宅地、手前の枝に分ける。
export function eveningWindow({ add, room, trim, pattern, glowPlane, bulb }) {
  let seed = 90712
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
  const source = Float32Array.from({length:65536}, random)
  function mist(x,y) {
    const i=Math.floor(x), j=Math.floor(y)
    const get=(a,b)=>source[(a&255)+(b&255)*256]
    const u=smoothstep(x-i,0,1),v=smoothstep(y-j,0,1)
    return lerp(lerp(get(i,j),get(i+1,j),u),lerp(get(i,j+1),get(i+1,j+1),u),v)
  }
  const sky = pattern(1440,624,(u,v)=>{
    const x=u*96-102, y=v*42+1
    const radius=Math.hypot(x+42,y-7.15)
    const haze=exp(-radius/9)
    const ridge = 2.3 + 3.2*mist(x*.064,2) + .98*mist(x*.56,1) + .35*mist(x*2.1,3)
    if(y<ridge) {
      const near=y<2.2+3.8*mist(x*.09,7)+.75*mist(x*.73,5)
      const f = (near?.47:.87) + .14*mist(.55*x+.85*y,12)+.1*mist(1.5*x,y)
      return [173*f+haze*132,105*f+haze*89,124*f+haze*51]
    }
    // 上空は薄い巻雲。低い雲ほど下面の光を暖かくする。
    const drift = y+.08*x+.58*mist(x*.21,y*.35)
    const cloud = .50*mist(x*.069,drift*.36)+.26*mist(x*.19,drift*.9)+
      .15*mist(x*.62,drift*2.4)+.09*mist(x*1.64,drift*6)
    const t=smoothstep(y,8,36)
    const disc = smoothstep(1.58-radius,0,.18)
    const glow = 107*haze + 235*disc + 115*exp(-radius/2.3)
    const shade=smoothstep(cloud,.45,.76)*(1-.9*haze)
    const silver=smoothstep(cloud,.32,.5)*(1-smoothstep(cloud,.49,.65))
    return [278-t*199+glow-57*shade+62*silver,
      171-t*41+glow+33*sin(v*PI)-74*shade+33*silver,
      85+t*116+.84*glow+23*sin(v*PI)-39*shade+15*silver]
  })
  sky.wrapS = sky.wrapT = THREE.ClampToEdgeWrapping
  add(new THREE.PlaneGeometry(96,42), new THREE.MeshBasicMaterial({
    map:sky,toneMapped:false,fog:false
  }), -54,22,-94)
  // 日没直前の家並みと、バラバラに明かりのついた窓。
  for(let x=-102; x<-6;) {
    const h=1.1+random()**2*3.5, w=1+random()*2.2
    trim(x+w/2,1+h/2,-93.86,w+.03,h,.14,random()<.5?0x574759:0x453947)
    for(let j=.35;j<w;j+=.59) {
      if(random()<.42) bulb(x+j,1+h-.32,-93.75,.11,.15,.07,0xffc569)
    }
    x+=w
  }
  // ガラス越しの庭木。枝は細く分かれ、葉の間から空の光が抜ける。
  const vertices=[], colors=[], indices=[]
  function quad(x,y,w,h,a,color) {
    const idx=vertices.length/3
    for (const [u,v] of [[-w,-h],[w,-h],[w,h],[-w,h]]) {
      vertices.push(x+u*cos(a)-v*sin(a),y+v*cos(a)+u*sin(a),-93.58)
      colors.push(...color)
    }
    indices.push(idx,idx+1,idx+2,idx,idx+2,idx+3)
  }
  function twig(x,y,l,a,order) {
    const dx=l*cos(a),dy=l*sin(a)
    quad(x+dx*.5,y+dy*.5,l*.55,l*.046,a,new THREE.Color(0x322129))
    x+=dx
    y+=dy
    if(order){
      for(const side of [-1,0,1]) {
        twig(x,y,l*(.59+random()*.29),a+side*.59+random()*.58-.29,order-1)
      }
    } else {
      const light=.6+random()*.82
      for(let j=0;j<37;j++) {
        const t=j*2.4,r=random()*1.54
        const tint=new THREE.Color(j%4===0?0x947333:0x494228)
        quad(x+r*cos(t),y+r*sin(t)*.8,.1+random()*.31,.14,t,
          tint.multiplyScalar(light*(.43+random())))
      }
    }
  }
  for(const [x,l,a] of [[-99,9,1.07],[-89,6,1.35],[-75,5,1.9],[-14,8,2.1],[-5,9,1.95]]) {
    twig(x,-1,l,a,4)
  }
  const foliage = new THREE.BufferGeometry()
  foliage.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  foliage.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  foliage.setIndex(indices)
  add(foliage,new THREE.MeshBasicMaterial({vertexColors:true,fog:false}),0,0,0)
  glowPlane(-42,7.15,-93.4,36,36,1,0xff8b39)
  glowPlane(-42,7.15,-93.4,10,10,1,0xffda81)

  // 布を束ねる高さでひだの間隔を狭め、裾はわずかに広げる。
  const cloth = new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,fog:false})
  room(-54,45,-88,126,.68,.68,0x5a301b)
  for(const side of [-1,1]) {
    const curtain = new THREE.PlaneGeometry(1,1,96,25)
    const pos = curtain.attributes.position
    const tints = []
    for(let i=0;i<pos.count;i++) {
      const u=pos.getX(i)+.5, v=pos.getY(i)+.5
      const pleat=u*PI*13+.6*sin(u*22+v*3)+.42*sin(u*41)
      const tie=exp(-((v-.34)**2)*28)
      const h=44*v+.6*cos(pleat)*(1-v)
      const x=57-u*(22+2*v-10*tie)
      const z=2*sin(pleat)+.86*sin(pleat*2)
      const facing=.1+.72*smoothstep(z,-2,2.6)+.13*cos(pleat)
      const trans=smoothstep(52-x,0,13)
      const f=facing*(.65+.32*v)+.48*trans+.3*exp(-(1-u)*60)
      const color=new THREE.Color(0xfac08a).multiplyScalar(f*f)
      color.lerp(new THREE.Color(0x401e29),.35*(1-trans))
      tints.push(...color)
      pos.setXYZ(i,-54+side*x,h,-88+z*(1-.7*tie))
    }
    curtain.setAttribute('color',new THREE.Float32BufferAttribute(tints,3))
    add(curtain,cloth,0,0,0)
    room(-54+side*51,15,-86.7,13,1.4,.68,0x985228)
    for(const y of [14.44,15.56]) trim(-54+side*51,y,-86.31,13,.15,.12,0xffcd7c)
  }
}
