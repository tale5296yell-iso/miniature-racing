import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { facadeKit } from './town-fronts.js'
import { LENGTH } from './drive.js'

const {PI,cos,sin} = Math
const glow = (color,level=2) => new T.Color(color).multiplyScalar(level)

function canvasTexture(width,height,draw) {
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  draw(canvas.getContext('2d'))
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.anisotropy=4
  return map
}


// 木口のかすれと揺れる繊維。彩色した積み木と無垢の机で共有する。
function timber(ctx,random,size) {
  ctx.fillStyle='#e9dcd3'
  ctx.fillRect(0,0,size,size)
  for(let j=0;j<size*6;j++){
    const x=random()*size*1.4-size*.4,y=random()*size
    ctx.strokeStyle=random()<.5?'#fff9e45c':'#6c34281c'
    ctx.lineWidth=.35+random()*1.6
    const end=x+random()*size*.53
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.bezierCurveTo(x+16,y+3,end-16,y-4,end,y+1)
    ctx.stroke()
  }
}

function wash(ctx,x,y,r,tint) {
  const g=ctx.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,tint)
  g.addColorStop(1,tint.slice(0,7)+'00')
  ctx.fillStyle=g
  ctx.fillRect(x-r,y-r,2*r,2*r)
}

// 歩道は細い走路の外縁から敷く。レース時は広い走路が内側のタイルを覆う。
function sidewalk(pose,add,random) {
  const paving=canvasTexture(512,256,c=>{
    c.fillStyle='#262439'
    c.fillRect(0,0,512,256)
    for(let row=0;row<8;row++)for(let j=-1;j<8;j++){
      const x=j*64+32*(row%2), y=row*32
      c.fillStyle=['#867f88','#88818b','#978886','#8a848e','#958987'][Math.floor(random()*5)]
      c.fillRect(x+1,y+1,63,31)
      c.fillStyle='#fbe8d464'
      c.fillRect(x+1,y+1,62,1)
      c.fillRect(x+1,y+1,1,31)
    }
    for(let j=0;j<7500;j++){
      c.fillStyle=random()>.5?'#fff3d831':'#23163847'
      c.fillRect(random()*512,random()*256,1.5,1.5)
    }
    c.fillStyle='#2c2239a1'
    c.fillRect(0,0,49,256)
    c.fillStyle='#efd19a'
    c.fillRect(49,0,4,256)
    c.fillRect(312,0,5,256)
  })
  const geo=new T.BufferGeometry(),coords=[],uv=[],indices=[]
  const n=Math.ceil(LENGTH/1.25),cycles=Math.round(LENGTH/4.5)
  for(const side of [-1,1]){
    for(let i=0;i<=n;i++){
      const j=coords.length/3
      for(const offset of [5.95,14.95]){
        const p=pose(LENGTH*i/n,offset*side)
        coords.push(p.x,-.074,p.z)
        uv.push(offset===5.95?0:1,cycles*i/n)
      }
      if(i<n) {
        if(side>0) indices.push(j,j+1,j+2,j+2,j+1,j+3)
        else indices.push(j,j+2,j+1,j+2,j+3,j+1)
      }
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  add(geo,new T.MeshStandardMaterial({map:paving,roughness:.54})).receiveShadow=true
}

export function town({pose,add,batch,random,box,lit,pole,light}) {
  const wood=canvasTexture(512,512,ctx=>{
    ctx.fillStyle='#b76f4d'
    ctx.fillRect(0,0,512,512)
    for(let j=0;j<2300;j++){
      ctx.fillStyle=random()<.5?'#ffb88227':'#54253426'
      ctx.fillRect(random()*512-60,random()*512,6+random()*170,1)
    }
    for(let i=0;i<4;i++){
      ctx.fillStyle='#5d3528'
      ctx.fillRect(0,i*128,512,2)
    }
  })
  wood.repeat.set(12,14)
  const desk=add(new T.PlaneGeometry(460,440),new T.MeshStandardMaterial({map:wood,roughness:.38}),68,-.1,-65)
  desk.rotation.x=-PI/2
  desk.receiveShadow=true
  const grain=canvasTexture(256,256,c=>timber(c,random,256))
  const paint=new T.MeshStandardMaterial({map:grain,bumpMap:grain,bumpScale:.015,roughness:.38})
  const block=batch(new RoundedBoxGeometry(1,1,1,1,.052),paint)
  const {floors:floorsKit,blades}=facadeKit(batch,random,canvasTexture,wash)
  const roof=batch(new T.ConeGeometry(1,1,16),paint)
  const gold=glow(0xffc955,2.5), cyan=glow(0x44eeff), pink=glow(0xff4e9b)
  const colors=[0x966356,0x576987,0xc59a77,0x45777a,0x656581,0x85625b]
  const pick=()=>colors[Math.floor(random()*colors.length)]
  const starOutline=new T.Shape(Array.from({length:10},(_,i)=>{
    const a=i*PI/5,r=i%2 ? .51 : 1
    return new T.Vector2(r*sin(a),r*cos(a))
  }))
  const star=batch(new T.ExtrudeGeometry(starOutline,{depth:.24,bevelEnabled:false}),light,false)
  // 窓の外の遠景を四方で共有。奥の層は夜空に溶け込ませる。
  const skyline=canvasTexture(2048,512,c=>{
    const sky=c.createLinearGradient(0,0,0,512)
    sky.addColorStop(0,'#040923')
    sky.addColorStop(.58,'#19376c')
    sky.addColorStop(1,'#ba7163')
    c.fillStyle=sky
    c.fillRect(0,0,2048,512)
    for(let i=0;i<550;i++) {
      c.fillStyle='#d9e6ffad'
      c.fillRect(random()*2048,random()*355,1.6,1.6)
    }
    for(let i=0;i<12;i++)wash(c,random()*2048,300+random()*212,175,'#ee775829')
    for(let layer=0;layer<3;layer++) {
      for(let x=0;x<2048;){
        const w=20+random()*50,y=139+layer*92+random()*184
        c.fillStyle=['#223661','#12244a','#0a1531'][layer]
        c.fillRect(x,y,w,512-y)
        c.fillRect(x+w*.25,y-10,w*.52,14)
        if(random()>.6){
          c.fillRect(x+w*.5,y-40,2,37)
          c.fillStyle='#ff6140'
          c.fillRect(x+w*.5,y-42,2,3)
          wash(c,x+w*.5,y-41,12,'#fa322760')
        }
        for(let v=y+4;v<512;v+=8)for(let u=x+2;u<x+w-5;u+=6){
          if(random()<.67)continue
          c.fillStyle=['#6987bd','#da945f','#7799bd','#fed595'][Math.floor(random()*4)]
          c.fillRect(u,v,4,3)
        }
        x+=w+random()*12
      }
    }
  })
  const view=batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:skyline,fog:false}),false)
  // 卓上の奥には窓枠と低い本棚、手前に星のモビール。
  for(let side=0;side<4;side++){
    const a=PI/2*side, c=cos(a),s=sin(a)
    function wall(part,x,y,z,w,h,d,color) {
      part(68+x*c+z*s,y,-65-x*s+z*c,w,h,d,color,a)
    }
    view(68+197*s,49,-65+197*c,395,100,1,0xb6bdd7,a+PI)
    for(let x=-195;x<=195;x+=65)wall(box,x,48,195,.92,100,1.4,0x24304b)
    wall(box,0,51,195,395,1,2,0x24304b)
    if(side%2) {
      for(let i=-23;i<24;i++) {
        const h=10+random()*10
        wall(box,i*8,h/2,187,7.7,h,18,pick())
        wall(box,i*8,4,177.8,7.7,.45,.6,0xffce81)
      }
    }
  }
  for(let i=0;i<85;i++){
    const x=random()*360-110,z=random()*340-240,y=12+random()*21,r=.24+random()*.65
    pole(x,y+25,z,.018,50,.018,0xb48b69)
    star(x,y,z,r,r,r,[gold,cyan,gold,pink,gold][i%5],random()*PI,random()-.5)
  }

  // 光を落とす範囲は先に焼き付け、トンネルの数だけ照明を増やさない。
  const glowMap=canvasTexture(128,128,ctx=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'#ffffff')
    g.addColorStop(.46,'#ffffff55')
    g.addColorStop(1,'#ffffff00')
    ctx.fillStyle=g
    ctx.fillRect(0,0,128,128)
  })
  const reflected=batch(new T.PlaneGeometry().rotateX(-PI/2),new T.MeshBasicMaterial({
    map:glowMap,transparent:true,opacity:.127,depthWrite:false,blending:T.AdditiveBlending
  }),false)

  const flat=new T.PlaneGeometry().rotateX(-PI/2)
  const shade=batch(flat,new T.MeshBasicMaterial({
    map:glowMap,transparent:true,opacity:.82,depthWrite:false
  }),false)
  const halo=batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:glowMap,transparent:true,opacity:.27,depthWrite:false,
    side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending
  }),false)
  const bulb=batch(new T.SphereGeometry(1,10,6),light,false)
  const trim=batch(new T.BoxGeometry(),paint,false)
  const stripe=canvasTexture(128,64,c=>{
    c.fillStyle='#fff3c6'
    c.fillRect(0,0,128,64)
    c.fillStyle='#ed5446'
    for(let x=0;x<128;x+=16)c.fillRect(x,0,8,64)
    c.fillStyle='#36132b62'
    c.fillRect(0,54,128,10)
  })
  const canopy=batch(new T.BoxGeometry().rotateX(.25),new T.MeshStandardMaterial({map:stripe}))
  // 透過した葉群を枝ごとに交差させ、異なる方向からも樹冠の隙間を残す。
  const leaves=canvasTexture(256,256,c=>{
    for(let k=0;k<90;k++) {
      const a=random()*2*PI,r=Math.sqrt(random())*92
      const x=128+cos(a)*r,y=128+sin(a)*r
      for(let j=0;j<28;j++){
        const b=random()*2*PI,d=random()*26
        c.fillStyle=['#235540','#3a7650','#7cb35d','#92bf63','#448b52'][Math.floor(random()*5)]
        c.beginPath()
        c.ellipse(x+cos(b)*d,y+sin(b)*d,7,3.7,b,0,2*PI)
        c.fill()
      }
    }
    c.globalCompositeOperation='source-atop'
    const shade=c.createLinearGradient(0,0,0,256)
    shade.addColorStop(0,'#ffef8e36')
    shade.addColorStop(1,'#001226c4')
    c.fillStyle=shade
    c.fillRect(0,0,256,256)
  })
  const spray=batch(new T.PlaneGeometry(),new T.MeshLambertMaterial({
    map:leaves,alphaTest:.42,side:T.DoubleSide,emissiveMap:leaves,emissive:0x70777c
  }))
  const garden=batch(new T.CylinderGeometry(.83,1,1,12),paint)
  function tree(x,z,yaw) {
    shade(x,-.04,z,7,1,7,0x100e21,yaw)
    garden(x,.28,z,1,.73,1,0x773c30)
    pole(x,.63,z,.94,.16,.94,0xc38254)
    const h=2.4+random()*1.5
    pole(x,h/2+.52,z,.18,h,.18,0x664332)
    for(let i=0;i<14;i++){
      const a=i*2.4+yaw,d=1.24-i*.067,y=h-.54+i*.16+random()*.53
      const w=1.62+random()*.98
      const dx=cos(a)*d,dz=-sin(a)*d
      if(i<8)pole(x+dx*.5,h-.98+i*.13,z+dz*.5,.065,1.75,.065,0x583b31,a,-.69)
      for(let j=0;j<2;j++)spray(x+dx,y,z+dz,w,w*.96,1,0xffffff,a+j*PI/2,random()-.5)
    }
    for(let i=0;i<7;i++){
      const a=i*2*PI/7
      spray(x+cos(a)*.4,.84,z+sin(a)*.4,1.32,1,1,0xddffbc,a)
    }
  }
  // 正面は道路側に向ける。商店の庇と庇の照明は一階だけ立体で作る。
  const lastShop=new Map()
  function building(x,z,yaw,w,floors,kind,near) {
    const h=w*.65,top=h*floors,color=pick(),shop=near&&random()<.63
    let style=Math.floor(random()*4)
    if(shop) {
      if(style===lastShop.get(near))style=(style+1)%4
      lastShop.set(near,style)
    }
    shade(x,-.04,z,w*2.45,1,w*2.45,0x020510,yaw)
    const dx=sin(yaw),dz=cos(yaw)
    const front=(part,offset,y,width,height,depth,tint,u=0,turn=0)=>
      part(x+dx*w*offset+u*dz,y,z+dz*w*offset-u*dx,width,height,depth,tint,yaw+turn)
    const facade=4+Math.floor(random()*5)
    for(let level=0;level<floors;level++){
      const y=h*(level+.5)
      const draw=floorsKit[shop&&!level?style:level%2?facade:4+Math.floor(random()*5)]
      if(near&&level&&kind!==1){
        front(trim,.541,y-h*.38,w*.89,.13,.11*w,0x645b65)
        if(kind===2){
          for(const dy of [.22,.8])front(trim,.593,y-h*.38+dy,w*.88,.05,.05,0x262531)
          for(let j=-3;j<=3;j++)front(trim,.593,y-h*.38+.41,.045,.84,.045,0x262531,j*w*.145)
        }
      }
      draw(x,y-.1,z,w,h,w,level===0&&shop?0x526283:color,yaw)
    }
    trim(x,.14,z,w*1.05,.36,w*1.05,0x3c354b,yaw)
    trim(x,h-.08,z,w*1.065,.16,w*1.065,0xefbc82,yaw)
    if(shop) {
      if(kind!==0) {
        const u=-.433*w
        front(trim,.621,h+.36,.16,3.1,.85,0x191f29,u)
        for(const sign of [-1,1]){
          front(blades[style],.621,h+.36,.83,3.05,1,0xffffff,u+.085*sign,sign*PI/2)
          front(halo,.621,h+.36,2.2,4.6,1,style===3?0x59acff:0xff7332,u+.09*sign,sign*PI/2)
        }
      }
      for(const u of [-.44,-.1,.1,.44])front(trim,.514,h*.31,.087,h*.49,.16,0xb58660,u*w)
      if(style!==3) canopy(x+dx*w*.565,h*.608,z+dz*w*.565,.9*w,.26,.19*w,0xffffff,yaw)
      else front(trim,.565,h*.61,w*.9,.22,w*.19,0x465576)
      front(lit,.64,h*.56,.84*w,.046,.05,glow(0xffc482,1.3))
      front(reflected,.64,-.024,1.6*w,1,1.65*w,glow(style===3?0x66dbff:0xffa055,1.7))
      front(halo,.517,h*.45,1.6*w,h*1.6,1,style===3?0x519aff:0xff9244)
    }
    if(kind===0) {
      trim(x,top,z,w*1.08,.27,w*1.08,0xd8995a,yaw)
      roof(x,top+w*.46,z,w*.72,w*.92,w*.72,0xa24b4c)
      pole(x,top+w*.91,z,.22,.52,.22,0xf2b375)
      star(x,top+w*.99,z,.78,.78,.78,gold,yaw)
    } else if(kind===1) {
      for(const i of [-1,1])for(const j of [-1,1]) {
        pole(x+w*.23*(i*cos(yaw)+j*sin(yaw)),top+.17,z+w*.23*(j*cos(yaw)-i*sin(yaw)),
          w*.158,.62,w*.158,color)
      }
    } else {
      trim(x,top+.09,z,w*1.085,.37,w*1.085,0x384764,yaw)
      trim(x,top+.31,z,w*.95,.16,w*.95,0xda9c71,yaw)
      pole(x,top+1.84,z,.09,3,.09,0xc9b694)
      bulb(x,top+3.3,z,.21,.21,.21,glow(0xff4535,2.7))
    }
  }
  const occupied=[]
  const tunnel=s=>(s>8&&s<36)||(s>292&&s<340)||(s>926&&s<979)
  const centerline=Array.from({length:Math.ceil(LENGTH/2)},(_,i)=>pose(2*i))
  function clear(p,margin,spacing) {
    return !occupied.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<spacing**2)
      && !centerline.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<margin**2)
  }
  for(let s=3;s<LENGTH;s+=7.65){
    if(tunnel(s)) continue
    for(const side of [-1,1]){
      const p=pose(s,side*(16.3+random()*1.2))
      if (!clear(p,15.95,6.75)) continue
      occupied.push(p)
      if (random()<.19) {
        tree(p.x,p.z,p.yaw)
      } else {
        const floors=1+Math.floor(random()*2.7+(sin(s*.03)+1)*.86)
        building(p.x,p.z,p.yaw-side*PI/2,5.15+random()*1.14,floors,Math.floor(random()*3),side)
      }
    }
  }
  // 通りの奥に第二列の街並み。別の区間や折り返しの内側にはみ出す区画は除く。
  for(let s=0;s<LENGTH;s+=13)for(const side of [-1,1]){
    const p=pose(s,side*(28+random()*5))
    if(!clear(p,19,9.6) || p.x>238 || p.x<-100 || p.z<-246 || p.z>112) continue
    occupied.push(p)
    building(p.x,p.z,p.yaw,6.1+random()*1.65,3+Math.floor(random()*6),Math.floor(random()*3))
  }
  // 灯具は真鍮の縁を重ね、電球と路肩への投光を別の面で描画。
  for(let i=0;i<Math.floor(LENGTH/12.5);i++){
    const side=i%2?1:-1,s=5+i*12.5
    if(tunnel(s)) continue
    const p=pose(s,side*12.82)
    if(centerline.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<11.9**2)) continue
    const {x,z,yaw}=p
    shade(x,-.04,z,3.6,1,3.6,0x0d0d1e)
    pole(x,.33,z,.33,.8,.33,0x38354a)
    pole(x,2.1,z,.092,3.1,.092,0x443954)
    pole(x,.8,z,.23,.2,.23,0xc58b56)
    pole(x,3.57,z,.33,.21,.33,0xe4ac62)
    bulb(x,3.94,z,.34,.4,.34,glow(0xffdc93,4))
    pole(x,4.29,z,.42,.11,.42,0x433d52)
    roof(x,4.5,z,.43,.4,.43,0x876244)
    halo(x,3.92,z,3.87,3.87,1,glow(0xffa652,1.7),yaw)
    halo(x,3.92,z,3.45,3.45,1,0xffb665,yaw+PI/2)
    halo(x,3.93,z,1.63,1.63,1,glow(0xffcd73,3.3),yaw)
    halo(x,3.93,z,1.63,1.63,1,glow(0xffcd73,2.1),yaw+PI/2)
    reflected(x,.018,z,10,1,9,glow(0xffab55,1.8),yaw)
    reflected(x,.019,z,5,1,5,glow(0xffd388,1.45),yaw)
  }
  sidewalk(pose,add,random)
  const logo=canvasTexture(512,128,ctx=>{
    ctx.fillStyle='#182139'
    ctx.fillRect(0,0,512,128)
    ctx.fillStyle='#fff6b1'
    ctx.strokeStyle='#de9b5c'
    ctx.lineWidth=5
    ctx.strokeRect(6,6,500,116)
    ctx.font='italic 900 74px sans-serif'
    ctx.textAlign='center'
    ctx.fillText('ISO  RACING',256,91,454)
  })
  const board=new T.MeshBasicMaterial({map:logo})
  const bracket=batch(new T.BoxGeometry(.24,1.414,1).rotateZ(PI/4),paint)
  const rivet=batch(new T.SphereGeometry(1,8,4),new T.MeshStandardMaterial({
    color:0xffc181,roughness:.32,metalness:.5
  }),false)
  // ゲートとの重なりを避けた直線に、くぐれる星形の玩具トンネルを組み立てる。
  for(const [start,count] of [[16,4],[300,7],[936,9]]){
    for(let i=0;i<count;i++){
      const s=start+i*4
      const accent=i%2 ? cyan : pink
      for(const side of [-1,1]){
        const p=pose(s,side*13.5),q=pose(s,side*12.12)
        for(let level=0;level<3;level++) {
          block(p.x,level*2.29+1.06,p.z,2.7,2.29,3.99,[0x344763,0x566277,0x637188][level],p.yaw)
        }
        trim(p.x,.29,p.z,2.95,.62,4,0x30324a,p.yaw)
        trim(p.x,6.44,p.z,3.13,.39,4,0xe9ac63,p.yaw)
        trim(q.x,3.5,q.z,.19,6.6,.53,0x2c2940,q.yaw)
        lit(q.x,3.5,q.z,.26,6.23,.14,accent,q.yaw)
        const brace=pose(s,side*11.19)
        bracket(brace.x,5.78,brace.z,1.54,1.54,.48,0x717685,q.yaw+side*PI/2-PI/2)
        const edge=pose(s,side*11.93)
        for(const y of [.62,2.47,4.66,6.43]){
          trim(edge.x,y,edge.z,.27,.13,3.95,0x282e44,q.yaw)
        }
        for(const y of [1.25,3.51,5.65]) {
          const stud=pose(s-1.37,side*12.13)
          rivet(stud.x,y,stud.z,.12,.13,.13,0xffefca,q.yaw)
        }
        halo(edge.x,3.5,edge.z,2.96,8,1,accent,q.yaw+PI/2)
        // 壁の継ぎ目と点検蓋、天井の配管。継ぎ目ごとに照明の反射を落とす。
        const panel=pose(s+1.14,side*12.1)
        trim(panel.x,3.53,panel.z,.12,1.85,1.23,0x202738,q.yaw)
        const grille=pose(s+1.14,side*12.03)
        for(let j=0;j<7;j++)trim(grille.x,2.9+j*.2,grille.z,.08,.06,1,0x728099,q.yaw)
        const pipe=pose(s,side*8.3)
        trim(pipe.x,6.48,pipe.z,.48,.27,4,0x2d3240,q.yaw)
        lit(pipe.x,6.32,pipe.z,.23,.055,2.97,glow(0xccefff,1.9),q.yaw)
        lit(edge.x,.86,edge.z,.09,.042,3.69,accent,q.yaw)
        halo(edge.x,3.42,edge.z,.82,9.4,1,accent,q.yaw+PI/2)
        const at=pose(s,side*6.65)
        reflected(at.x,.015,at.z,12,1,5.4,accent,q.yaw)
      }
      const p=pose(s)
      block(p.x,7.53,p.z,29.5,1.55,3.99,0x355175,p.yaw)
      trim(p.x,8.29,p.z,29.84,.19,3.99,0xd6a067,p.yaw)
      trim(p.x,6.73,p.z,24.32,.25,.63,0x24203a,p.yaw)
      lit(p.x,6.59,p.z,24.32,.11,.2,accent,p.yaw)
    }
    for(const sign of [1,-1]){
      const end=sign===1 ? start-2.1 : start+count*4-1.9
      const p=pose(end)
      add(new T.PlaneGeometry(10,2.5),board,p.x,8.08,p.z).rotation.y=p.yaw+(sign===1?0:PI)
      for(const side of [-1,1]) {
        const q=pose(end+sign*1.9,side*13.5)
        roof(q.x,10.51,q.z,2.68,4.35,2.68,0xd75044)
        bulb(q.x,12.66,q.z,.27,.27,.27,gold)
        for(let j=0;j<3;j++){
          const t=pose(end,side*(6.5+j*2.32))
          star(t.x,7.56,t.z,.67,.67,.67,gold,t.yaw)
          halo(t.x,7.56,t.z,2.6,2.6,1,0xff9a34,t.yaw)
        }
      }
    }
  }
}
