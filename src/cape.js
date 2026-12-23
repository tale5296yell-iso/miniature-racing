import * as T from 'three'
import { LENGTH } from './drive.js'
import { seaGrid, seaVertex } from './sea-grid.js'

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

// 曲線の内側でも折り返さないように路肩の幅を最小半径より狭くする。
function beach({pose,add,random}) {
  const position=[],color=[],uv=[],indices=[]
  const steps=Math.ceil(LENGTH/1.1)
  const rows=[-15.5,-14,-12,-9,-6,6,9,12,14,15.5]
  for(let i=0;i<=steps;i++) {
    const s=i/steps*LENGTH
    for(let j=0;j<rows.length;j++) {
      const d=rows[j], p=pose(s,d)
      const edge=Math.abs(d)
      const y=edge===15.5 ? -2.5 : edge===14 ? -.54-random()*.63 : -.105-random()*.04
      position.push(p.x,y,p.z)
      color.push(...new T.Color(edge>=14 ? 0xb59670 : edge===6 ? 0xc4ae7d : 0x97a35a).multiplyScalar(.8+random()*.25).toArray())
      uv.push(d/9,s/9)
      const a=i*rows.length+j,b=a+rows.length
      if(i<steps && j<rows.length-1) indices.push(a,a+1,b,b,a+1,b+1)
    }
  }
  const geo=new T.BufferGeometry()
  for(const [key,values,n] of [['position',position,3],['uv',uv,2],['color',color,3]]) {
    geo.setAttribute(key,new T.Float32BufferAttribute(values,n))
  }
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const map=canvasTexture(256,256,ctx=>{
    ctx.fillStyle='#fff'
    ctx.fillRect(0,0,256,256)
    for(let i=0;i<12000;i++){
      ctx.fillStyle=random()<.7?'#d9c8a6':'#997965'
      ctx.fillRect(random()*256,random()*256,1+random(),1+random()*2)
    }
  })
  add(geo,new T.MeshLambertMaterial({map,vertexColors:true})).receiveShadow=true
}

// 周期的な濃淡を一度だけ生成し、空、さざ波、岩肌に異なる縮尺で使う。
function turbulence(random) {
  const field=new Float32Array(256*256)
  for(let size=8;size<=256;size*=2){
    const grid=Float32Array.from({length:size*size},()=>random()-.5)
    const step=256/size
    const strength=(8/size)**.62
    for(let y=0;y<256;y++){
      const a=(y/step|0)*size,b=(a+size)%grid.length
      let v=(y%step)/step
      v*=v*(3-2*v)
      for(let x=0;x<256;x++){
        const i=x/step|0,j=(i+1)%size
        let u=(x%step)/step
        u*=u*(3-2*u)
        field[y*256+x]+=strength*((grid[a+i]*(1-u)+grid[a+j]*u)*(1-v)
          +(grid[b+i]*(1-u)+grid[b+j]*u)*v)
      }
    }
  }
  return (x,y)=>field[((y&255)<<8)+(x&255)]
}

function sky(kit,noise) {
  const {add}=kit
  const w=4096,h=432
  // 周期ノイズを補間して低い雲の連なりと、その手前で陽に照らされた積雲を重ねる。
  const smooth=T.MathUtils.smoothstep
  function field(x,y){
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j
    return (noise(i,j)*(1-u)+noise(i+1,j)*u)*(1-v)
      +(noise(i,j+1)*(1-u)+noise(i+1,j+1)*u)*v
  }
  const map=canvasTexture(w,h,ctx=>{
    const img=ctx.createImageData(w,h)
    const data=img.data
    const cloud=new Float32Array(w*300)
    for(let y=0;y<300;y++)for(let x=0;x<w;x++){
      const d=field(x*.5,y*.62)
      const n=field(x*.25+3*d,y*.31+9*d)
      const billow=field(x+5*d,y+4*d)
      const detail=noise(x*2,y*2)*.065+noise(x*4,y*4)*.026
      cloud[x+w*y]=n+.38*d+.16*billow+detail
          -.15-Math.abs(y-97)*.0023-Math.max(0,65-y)*.009
    }
    for(let x=0;x<w;x++){
      const a=x*2*PI/w
      const glare=Math.max(0,.83*sin(a)-.56*cos(a))**6
      const hill=.28*sin(a*7+1)+.18*sin(a*13)+field(x/4,45)*.43+noise(x,33)*.13
      const far=.27*sin(a*6)+.14*sin(a*23)+field(x/2,18)*.33+noise(x,84)*.11
      const middle=12+23*sin(10*a)+11*cos(a*31)+18*field(x/2,71)+noise(x,118)*6
      const sunSide=cos(a)*.83+sin(a)*.56
      for(let y=0;y<h;y++){
        const i=((h-1-y)*w+x)*4
        const blue=1-Math.exp(-y/142)
        const streak=Math.max(0,field(x*.25,y*1.7)+noise(x,y*4)*.22)*smooth(y,96,240)
        const light=glare*42+streak*77
        let r=228-blue*199+light,g=235-blue*128+light*.74,b=239-blue*57+light*.63
        if(y<300){
          const bank=field(x*.5,y*1.15)+.46*noise(x,y*2)+.12*noise(x*2,y*4)
            -.05-Math.abs(y-57)*.009
          const wash=smooth(bank,-.24,.21)*.84
          const grey=52*(1-smooth(y,23,82))+bank*14
          r+=(255-grey-r)*wash
          g+=(255-.85*grey-g)*wash
          b+=(255-.64*grey-b)*wash
          const n=cloud[x+w*y]
          const alpha=smooth(n,-.115,.073)*(1-smooth(y,210,297))
          if(alpha>0){
            // 陰影は雲頂までの厚みと、光の方向をたどった複数の距離で決める。
            let occlusion=0
            for(const k of [4,13,30,61]){
              const t=cloud[((x+Math.round(sunSide*k))&4095)+w*(y+k)]||0
              occlusion+=smooth(t-.16*n,-.12,.31)
            }
            const shade=21*occlusion+33*(1-smooth(y,54,127))+n*26
            r+=(276-shade-r)*alpha
            g+=(274-.86*shade-g)*alpha
            b+=(269-.64*shade-b)*alpha
          }
        }
        if(y<12+far*78){
          const haze=Math.max(0,29-y)*.75+field(x*.53+y*.27,y*.35)*22+noise(x,y)*8
          r=139+light+haze;g=166+light+haze;b=189+light+haze
        }
        if(y<middle){
          const ridge=field(x*.55+y*.54,y*.39)*34+noise(x,y)*17
          r=105+ridge+light;g=143+ridge+light;b=168+ridge+light
        }
        if(y<5+hill*78) {
          const ridge=field(x*.62+y*.52,y*.4)*53+noise(x,y*2)*29+noise(x*3,y*4)*16
          const haze=1-smooth(y,7,21)
          r=53+ridge+haze*57+light
          g=93+ridge+haze*43+light
          b=98+ridge*.57+haze*47+light
          if(y<10+noise(x,35)*3) {
            r+=41;g+=30;b+=18
          }
        }
        data[i]=r; data[i+1]=g; data[i+2]=b; data[i+3]=255
      }
    }
    ctx.putImageData(img,0,0)
  })
  map.wrapT=T.ClampToEdgeWrapping
  const dome=add(new T.CylinderGeometry(340,340,226,128,1,true),
    new T.MeshBasicMaterial({map,side:T.BackSide,fog:false}))
  return dome
}

// 海岸線からの距離を等深線として記録する。岩礁と灯台の周囲も浅瀬になる。
function ocean({add,pose},noise,reefs) {
  const coast=canvasTexture(1024,1024,ctx=>{
    ctx.fillStyle='#000'
    ctx.fillRect(0,0,1024,1024)
    ctx.scale(2,-2)
    ctx.translate(160,-234)
    ctx.lineJoin='round'
    const line=new Path2D()
    for(let s=0;s<LENGTH;s+=2){
      const p=pose(s)
      line.lineTo(p.x,p.z)
    }
    line.closePath()
    for(let i=32;i>=0;i--){
      const value=255-i*7
      ctx.strokeStyle=ctx.fillStyle='rgb('+value+','+value+','+value+')'
      const d=.35*i+.013*i*i
      ctx.lineWidth=30+d*2
      ctx.stroke(line)
      for(const [x,z,r] of reefs){
        ctx.beginPath()
        ctx.arc(x,z,r+d,0,PI*2)
        ctx.fill()
      }
    }
  })
  coast.wrapS=coast.wrapT=T.ClampToEdgeWrapping
  coast.colorSpace=T.NoColorSpace
  const waves=canvasTexture(256,256,ctx=>{
    const img=ctx.createImageData(256,256),data=img.data
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
      const i=(y*256+x)*4
      data[i]=128+(noise(x+2,y)-noise(x-2,y))*490
      data[i+1]=128+(noise(x,y+2)-noise(x,y-2))*490
      data[i+2]=128+noise(x,y)*200
      data[i+3]=255
    }
    ctx.putImageData(img,0,0)
  })
  waves.colorSpace=T.NoColorSpace
  const time={value:0}
  const water=new T.ShaderMaterial({
    uniforms:{coast:{value:coast},waves:{value:waves},time,
      reflectedSky:{value:null},reflectSize:{value:new T.Vector2()}},

    vertexShader:`
      varying vec3 p;
      varying vec2 swell;
      uniform float time;
      void main(){
        ${seaVertex}
        vec3 phase=vec3(.61*p.x+.397*p.z,-.365*p.x+.75*p.z,.18*p.x+.16*p.z)+time*vec3(1.45,1.83,.95);
        p.y+=dot(sin(phase),vec3(.071,.045,.117));
        swell=vec2(dot(cos(phase),vec3(.0433,-.0164,.0211)),dot(cos(phase),vec3(.0282,.0338,.0187)));

        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 p;
      uniform sampler2D coast, waves, reflectedSky;
      uniform vec2 reflectSize;
      varying vec2 swell;
      uniform float time;
      void main(){
        vec3 eye=normalize(cameraPosition-p);
        float dist=length(cameraPosition-p);
        vec2 uv=p.xz*vec2(.033,.057);
        vec3 a=texture2D(waves,uv+vec2(time*.004,0.)).rgb-.5;
        vec3 b=texture2D(waves,uv.yx*2.47+vec2(0.,time*.009)).grb-.5;
        vec3 c=texture2D(waves,uv*6.3+a.xy*.02-time*.018).rgb-.5;
        float shore=texture2D(coast,(p.xz+vec2(160.,278.))/512.).r;
        float depth=shore+a.z*.16+b.z*.09;
        vec3 n=normalize(vec3((a.xy+b.xy*.76+c.xy*.53)*.298-swell*.72,1.).xzy);
        vec3 refl=reflect(-eye,n);
        float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),4.);
        float shoal=smoothstep(.32,1.,depth);
        vec3 rgb=mix(vec3(.009,.085,.209),vec3(.017,.53,.51),shoal);
        rgb*=.98+.54*a.z+.42*b.z+.58*n.z;
        rgb=mix(rgb,vec3(.23,.53,.79)-refl.y*.39,.48*fresnel);
        if(reflectSize.x>0.){
          // 波に反射した灯台や岩の輪郭を、岸からの距離・視線と波の勾配で崩す。
          vec2 uvMirror=gl_FragCoord.xy/reflectSize;
          uvMirror.y=1.-uvMirror.y;
          vec2 shift=n.xz*vec2(.052,.127);
          vec2 sampleAt=uvMirror+shift;
          vec3 scenery=textureLod(reflectedSky,sampleAt,1.35+log2(.47/.7)).rgb;
          float rim=smoothstep(.0,.06,min(min(sampleAt.x,1.-sampleAt.x),min(sampleAt.y,1.-sampleAt.y)));
          float influence=rim*(1.-smoothstep(85.,225.,dist))*(.165+.47*fresnel);
          rgb=mix(rgb,min(vec3(1.18),scenery)*vec3(.75,.91,1.),influence);
        }
        float sun=max(0.,dot(refl,normalize(vec3(71.,60.,-48.))));
        rgb+=vec3(1.,.98,.87)*(.4*pow(sun,23.)+7.*pow(sun,390.));
        float crest=sin(shore*65.+time*1.7+1.8*a.z+.89*b.z);
        float foam=smoothstep(.78,1.12,depth+c.z*.31+.064*crest);
        foam+=.6*smoothstep(.75,1.2,crest+.65*c.z)*smoothstep(.62,.85,depth);
        float sparkle=max(0.,n.z*.91-n.x*.45+.23*c.z);
        rgb+=vec3(1.,.97,.9)*smoothstep(.162,.218,sparkle)*(1.-smoothstep(65.,160.,dist))*2.45;
        rgb=mix(rgb,vec3(.84,.94,.96),min(1.,foam));
        rgb=mix(rgb,vec3(.137,.293,.46),smoothstep(64.,345.,dist));
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  // scene.release は材質が直接持つテクスチャも解放する。
  water.waves=waves
  water.coast=coast
  // 波長の短い波は法線で、うねりは起伏のあるメッシュで描く。
  const sea=add(seaGrid(),water,95,-1.65,-22)
  sea.parent.userData.sea=sea
  // 海面は頂点シェーダー内でカメラを追う。
  sea.frustumCulled=false
  sea.renderOrder=1
  return time
}

// 輪郭の透けた枝を立体的に交差させる。遠くではミップマップで葉をまとめる。
function foliage({random},grass=false) {
  const map=canvasTexture(384,256,ctx=>{
    function blade(x,y,r,a,c){
      ctx.fillStyle=c
      ctx.beginPath()
      ctx.moveTo(x-r*.057,y)
      ctx.lineTo(x+sin(a)*r,y-cos(a)*r)
      ctx.lineTo(x+r*.057,y)
      ctx.fill()
    }
    if(grass){
      for(let j=0;j<360;j++){
        const x=42+random()*300
        const r=32+random()**2*193
        const a=random()*1.3-.65
        const c=['#b0c35c','#e7e49d','#64813d','#8ca64b'][j%4]
        blade(x,257,r,a,c)
        if(j%9===0){
          ctx.fillStyle='#fffbe8'
          ctx.beginPath()
          ctx.arc(x+sin(a)*r,257-cos(a)*r,3+random()*6,0,2*PI)
          ctx.fill()
        }
      }
    }else {
      // 葉の間から小枝と空が透ける、重なりの異なる枝先を描く。
      const shoots=[]
      function branch(x,y,angle,length,level) {
        const tx=x+sin(angle)*length,ty=y-cos(angle)*length
        ctx.lineWidth=level*.69
        ctx.strokeStyle=level===3?'#47392566':'#332923bd'
        ctx.beginPath()
        ctx.moveTo(x,y)
        ctx.lineTo(tx,ty)
        ctx.stroke()
        if(level===1){
          shoots.push([tx,ty,angle,random()])
          return
        }
        for(let j=0;j<5;j++){
          const a=angle*.69+(j-2)*.49+random()*.46-.23
          branch(tx,ty,a,length*(.45+.24*random()),level-1)
        }
      }
      for(let j=0;j<10;j++){
        branch(150+((j*59)%79),193+j%4*9,(j-4.5)*.308,72+random()*18,3)
      }
      shoots.sort((a,b)=>b[1]-a[1])
      for(const [x,y,angle,lit] of shoots){
        const sun=1-y/246
        const c=new T.Color(0x233829).lerp(new T.Color(0xbcd175),Math.max(0,sun*sun*(.2+lit)))
        for(let j=0;j<52;j++){
          const a=angle+(random()-.5)*3.7
          const dx=x+random()*15-7,dy=y+random()*12-6
          const r=6+random()*16
          blade(dx,dy,r,a,c.clone().multiplyScalar(.42+random()**3*2.8).getStyle())
        }
      }
    }
  })
  const positions=[],uv=[],index=[]
  for(let i=0;i<3;i++){
    const a=i*PI/3,u=cos(a),v=sin(a),j=i*4
    positions.push(-u,-1,-v,u,-1,v,-u,1,-v,u,1,v)
    uv.push(0,0,1,0,0,1,1,1)
    index.push(j,j+1,j+2,j+2,j+1,j+3)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  // 全方向で葉束が同じ明るさになるよう、平面法線に依存させない。
  return {geo,mat:new T.MeshBasicMaterial({map,alphaTest:grass ? .42 : .4,side:T.DoubleSide})}
}

function rocks({batch,random},noise) {
  const map=canvasTexture(256,256,ctx=>{
    const img=ctx.createImageData(256,256)
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
      const i=(y*256+x)*4
      const n=noise(x,y)
      const ridge=noise(x,y*3)*.42+n*.66+noise(x*5,y*8)*.103
      const crack=Math.max(0,1-11*Math.abs(ridge+.044))
      const g=219+n*77+noise(x*4,y*4)*87+random()*68-25-crack*141
      img.data[i]=g+9; img.data[i+1]=g; img.data[i+2]=g-17
      img.data[i+3]=255
    }
    ctx.putImageData(img,0,0)
  })
  const mat=new T.MeshPhongMaterial({map,bumpMap:map,bumpScale:.073,shininess:3,specular:0x111111,vertexColors:true})
  return batch(rockGeometry(4),mat,true,rockGeometry(2))
}

// 近景は従来の500面、遠景は同じ変形と配色で180面。
function rockGeometry(detail) {
  const stone=new T.IcosahedronGeometry(1,detail)
  const pos=stone.attributes.position,col=[]
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    const r=1+.146*sin(7*x+5*y)*cos(9*z)+.052*sin(21*y+33*z)
    const t=(.4+.6*T.MathUtils.smoothstep(y,-.57,.64))*(.95+.23*sin(8*y+3*x))
    col.push(t,t,t)
    pos.setXYZ(i,r*x+.23*y,Math.min(.87,y*r)-.11*x,z*r)
  }
  stone.setAttribute('color',new T.Float32BufferAttribute(col,3))
  stone.computeVertexNormals()
  // 欠けた稜は残し、同じ頂点を共有する面どうしで光をなじませる。
  const shared=new Map(),n=stone.attributes.normal
  const keys=[]
  for(let i=0;i<pos.count;i++){
    const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(x=>Math.round(x*1e4)).join(',')
    keys.push(key)
    if(!shared.has(key)) shared.set(key,new T.Vector3())
    shared.get(key).add(new T.Vector3().fromBufferAttribute(n,i))
  }
  for(let i=0;i<pos.count;i++){
    const v=new T.Vector3().fromBufferAttribute(n,i).lerp(shared.get(keys[i]).normalize(),.78).normalize()
    n.setXYZ(i,v.x,v.y,v.z)
  }
  return stone
}

export function cape(kit) {
  const {pose,add,batch,random,box,lit,pole,ball}=kit
  beach(kit)
  const noise=turbulence(random)
  const dome=sky(kit,noise)
  const reefs=[[-36,-100,11],[240,84,11],[-29,-55,3.6],[-26,-62,1.8],
    [56,-195,5],[20,148,4],[235,5,6],[-47,12,5],[144,53,4]]
  const clock=ocean(kit,noise,reefs)
  dome.parent.userData.follow=(camera,t)=>{
    dome.position.set(camera.position.x,105+camera.position.y,camera.position.z)
    clock.value=t ?? performance.now()*.001
  }
  const stone=rocks(kit,noise)
  const rock=()=>[0xe2ceb6,0xd7c4b4,0xb7ab9f,0xfbe1c8][Math.floor(random()*4)]
  const canopy=foliage(kit),grass=foliage(kit,true)
  const leaves=batch(canopy.geo,canopy.mat)
  const blades=batch(grass.geo,grass.mat,false)
  const bark=canvasTexture(128,128,ctx=>{
    ctx.fillStyle='#c09976'
    ctx.fillRect(0,0,128,128)
    for(let i=0;i<1400;i++){
      ctx.fillStyle=random()<.45?'#74534588':'#ffe0aa77'
      ctx.fillRect(random()*128,random()*128,1+random()*2,random()*16)
    }
  })
  let seed=71207
  const jitter=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
  const wood=batch(new T.CylinderGeometry(.54,1,1,7),new T.MeshLambertMaterial({map:bark}))
  function pine(x,y,z,h) {
    const twist=random()*PI*2
    const lean=h*(.15+.125*cos(3*twist))
    const tx=lean*cos(twist),tz=-lean*sin(twist)
    const spread=.8+.42*random(), barkColor=0x766960
    wood(x+tx*.18,y+h*.21,z+tz*.18,h*.036,h*.52,h*.036,barkColor,twist,-.83*lean/h)
    wood(x+tx*.68,y+h*.655,z+tz*.68,h*.022,h*.51,h*.022,barkColor,twist,-1.17*lean/h)
    for(let j=0;j<13;j++) {
      const angle=twist+j*2.4+random()*.6
      const r=h*(.36-.027*j)*spread*(.62+random()*.57)
      const height=y+h*(.5+.039*j+random()*.07)
      const u=r*cos(angle),v=-r*sin(angle)
      const bx=x+tx*(.44+.046*j),bz=z+tz*(.44+.046*j)
      wood(bx+u*.19,height-r*.37,bz+v*.19,h*.013,r*.56,h*.013,barkColor,angle,-.82)
      wood(bx+u*.69,height-r*.128,bz+v*.69,h*.009,r*.72,h*.009,barkColor,angle,-1.24)
      const exposure=(.9+.23*cos(angle-.63))*(.72+j*.052)
      if (j%2===0) {
        const t=(.5+jitter()*.2)*r
        leaves(bx+t*cos(angle),height-r*.114,bz-t*sin(angle),h*.106,h*.078,h*.12,0xc7d2ae,angle+.38,jitter()*.64)
      }
      for(let k=0;k<4;k++){
        const a=angle+1.57*k
        const scale=h*(.093+random()*.087)
        const tint=new T.Color(0xfafee7).multiplyScalar((.7+random()*.72)*exposure)
        leaves(bx+u+cos(a)*scale*.51,height+scale*(.14+random()*.44),bz+v+sin(a)*scale*.51,
          scale,scale*(.48+random()*.32),scale,tint,a,random()*.88-.37)
      }
    }
  }
  for(const [x,z,r] of reefs.slice(2)){
    for(let i=0;i<9;i++){
      stone(x+r*(random()-.5),-1.62,z+r*(random()-.5),r*.48,r*random()*.84,r*.5,rock(),random()*PI)
    }
  }
  const coastPath=Array.from({length:Math.ceil(LENGTH/2)},(_,i)=>pose(i*2))
  for(let s=0;s<LENGTH;s+=2+random()*1.8) {
    for(const side of [-1,1]) {
      const forest=side===1 ? sin(.023*s)>-.76 : s>145 && s<1000 && sin(.032*s)>.62
      const p=pose(s,side*(14.1+random()*.8))
      const h=forest ? 1.8+1.6*sin(s*.103)+random()*1.84 : random()*.66
      stone(p.x,-1.08,p.z,1.86,h+1.55,2.85,rock(),p.yaw+.45*random()-.225,random()*.48-.24)
      if(forest && random()>.49) pine(p.x,h-1.28,p.z,4.8+random()*8.7)
      if(forest || random()<.37) for(let i=0;i<4;i++){
        const k=pose(s+random()*2,side*(12.6+random()*.57))
        const r=.65+random()*.72
        leaves(k.x,random()*.45,k.z,r,.43+r*.5,r,random()<.5 ? 0xffeb94 : 0xc4ffc7,k.yaw)
      }
      if(forest) {
        // 岬を横から見た時の層理。追加した岩が折り返しの走路へはみ出さない位置を選ぶ。
        const outside=pose(s,side*(15.4+jitter()*1.24))
        if(!coastPath.some(e=>(e.x-outside.x)**2+(e.z-outside.z)**2<14.6**2)){
          const k=.48+jitter()*1.31
          stone(outside.x,-1.53,outside.z,1.4,h*k+.54,1.45,0x988f7c,p.yaw+2.8*jitter(),jitter()-.5)
          for(let l=0;l<3;l++){
            const q=pose(s+jitter()*1.4,side*(16.3+jitter()))
            if(coastPath.some(e=>(e.x-q.x)**2+(e.z-q.z)**2<14.6**2))continue
            const d=.56+1.2*jitter()
            stone(q.x,-1.68,q.z,d*.85,d*.83,d,0xb3a998,p.yaw+jitter()*2.5,jitter()-.5)
          }
          leaves(outside.x,h*k-.76,outside.z,1.53,k*.9,1.53,0xb4b983,p.yaw)
        }
        leaves(p.x,h-.07,p.z,2.16,1.17,2.16,0xedffaa,p.yaw)
        const ledge=pose(s+1.2,side*13.22)
        stone(ledge.x,-.31,ledge.z,1.03,1.04+h*.37,1.72,rock(),p.yaw,-side*.21)
      }
      for(let j=0;j<3;j++){
        const q=pose(s+random()*3,side*(12.18+random()*.36))
        const r=.22+random()*.29
        blades(q.x,r-.18,q.z,.69,r,.69,0xfffecc,random()*PI)
      }
    }
  }
  // タイムアタックでは狭い道のすぐ脇にも草を植える。レース時は路面から隠す。
  const verge=new T.InstancedMesh(grass.geo,grass.mat,Math.ceil(LENGTH)*2)
  const transform=new T.Object3D()
  for(let i=0;i<verge.count;i++){
    const p=pose(i*.5,(i%2 ? 1 : -1)*(7.38+random()*2.52))
    const r=.19+random()*.26
    transform.position.set(p.x,r-.16,p.z)
    transform.scale.set(.86,r,.86)
    transform.rotation.y=random()*PI
    transform.updateMatrix()
    verge.setMatrixAt(i,transform.matrix)
  }
  dome.parent.add(verge)
  dome.parent.userData.setWide=wide=>{verge.visible=!wide}
  const cone=batch(new T.CylinderGeometry(.06,1,1,24))
  // 塩害でくすんだ漆喰、軒下の錆と雨だれ。
  const plaster=canvasTexture(384,320,ctx=>{
    const img=ctx.createImageData(384,320)
    for(let y=0;y<320;y++) for(let x=0;x<384;x++){
      const k=4*(y*384+x)
      const streak=noise(x*2,y*.19)
      const grime=(.58+streak)*Math.exp(-y*.023)*132+Math.max(0,y-275)*.83
      const light=246+noise(x*2,y*2)*17+streak*28
      img.data[k]=light-grime*.76
      img.data[k+1]=light-grime*.95
      img.data[k+2]=light-grime
      img.data[k+3]=255
    }
    ctx.putImageData(img,0,0)
  })
  const tower=batch(new T.CylinderGeometry(1.96,3,13,36),
    new T.MeshStandardMaterial({map:plaster,roughness:.87,bumpMap:plaster,bumpScale:.035}))
  function lighthouse(x,z) {
    for(let i=0;i<28;i++){
      const a=i*PI/14
      const radius=5.3+random()*2.1
      stone(x+radius*cos(a),-1.25,z+radius*sin(a),3.6,3.9+random()*1.75,3.6,rock(),a,.32*sin(8*a))
      const edge=8.3+1.45*cos(5*a)+random()*.83
      stone(x+edge*cos(a),-1.38,z+edge*sin(a),2.4,1.1+random()*2.58,2.8,rock(),a,.46)
      const r=1.23+random()*1.45
      leaves(x+5*cos(a),2.98,z+5*sin(a),r,r*.66,r,0xdffa8e,a)
    }
    pole(x,.68,z,5.8,5,5.8,0x917060)
    pole(x,3.13,z,5.7,.4,5.7,0x779232)
    pole(x,3.64,z,3.31,.68,3.31,0xb5ad9e)
    pole(x,4.09,z,3.14,.24,3.14,0xf8e8cf)
    tower(x,9.83,z,1,1,1,0xfffaee)
    for(let i=0;i<3;i++){
      const r=2.81-i*.33
      for(let j=0;j<4;j++){
        const a=j*PI/2+i*.67
        box(x+r*sin(a),5.84+i*4.1,z+r*cos(a),.44,1.13,.19,0x203548,a)
        box(x+(r+.075)*sin(a),5.2+i*4.1,z+(r+.075)*cos(a),.68,.14,.28,0xb7afa1,a)
      }
    }
    box(x,5.24,z+2.88,1.41,2.24,.31,0x56271d)
    box(x,6.43,z+2.92,1.75,.19,.74,0x736a57)
    box(x,4.12,z+3.4,1.9,.38,.98,0xbcab91)
    pole(x,15.47,z,2.21,.51,2.21,0x9e3b29)
    pole(x,15.89,z,2.61,.38,2.61,0xfdf0da)
    pole(x,16.22,z,3.08,.34,3.08,0xbc2715)
    pole(x,17.97,z,1.76,2.9,1.76,0x13283a)
    for(let i=0;i<12;i++){
      const a=i*PI/6
      pole(x+2.81*sin(a),17,z+2.81*cos(a),.055,1.32,.055,0x142d44)
      box(x+1.71*sin(a),18,z+1.71*cos(a),.74,2.13,.2,0x31414d,a)
      lit(x+1.83*sin(a),18.14,z+1.83*cos(a),.65,1.23,.04,glow(0xffdf97,.84+.72*cos(3*a)),a)
      box(x+2.25*sin(a),15.7,z+2.25*cos(a),.22,.74,.89,0x6a4d42,a)
      for(const h of [17,17.6]){
        box(x+2.74*sin(a),h,z+2.74*cos(a),1.53,.086,.086,0x1d3348,a)
      }
    }
    pole(x,19.37,z,2.32,.32,2.32,0x94231d)
    cone(x,20.6,z,2.68,2.46,2.68,0xf72920)
    ball(x,21.9,z,.29,.29,.29,0xe4b055)
    pole(x,22.5,z,.065,1.47,.065,0x483932)
  }
  lighthouse(-36,-100)
  lighthouse(240,84)
  const flag=canvasTexture(512,160,ctx=>{
    ctx.fillStyle='#fff1be'
    ctx.fillRect(0,0,512,160)
    ctx.fillStyle='#165e93'
    ctx.font='italic 900 116px sans-serif'
    ctx.textAlign='center'
    ctx.fillText('ISO',256,125)
    ctx.fillStyle='#ef4531'
    ctx.fillRect(0,0,50,160)
    ctx.fillRect(462,0,50,160)
  })
  const banner=new T.MeshLambertMaterial({map:flag})
  for(const s of [82,212,491,675,953]){
    for(const side of [-1,1]){
      const p=pose(s,side*12.62)
      pole(p.x,2.47,p.z,.055,5.3,.055,0x555963)
      const q=pose(s-1.48,side*12.62)
      const sign=add(new T.PlaneGeometry(2.96,.94),banner,q.x,4.61,q.z)
      sign.rotation.y=q.yaw-side*PI/2
    }
  }
  // ヨットは両面の帆と、舷側の塗り分けで遠方からも読み取れる形にする。
  const canvas=new T.BufferGeometry()
  const cloth=[],triangles=[]
  for(let i=0;i<=10;i++){
    const u=i/10,billow=.16*sin(PI*u)
    cloth.push(u,0,billow, u,1-u,billow*(1-u))
    if(i<10) triangles.push(2*i,2*i+2,2*i+1,2*i+1,2*i+2,2*i+3)
  }
  canvas.setAttribute('position',new T.Float32BufferAttribute(cloth,3))
  canvas.setIndex(triangles)
  canvas.computeVertexNormals()
  const sailMark=canvasTexture(384,768,c=>{
    c.fillStyle='#fff8ec'; c.fillRect(0,0,384,768)
    for(let row=0;row<13;row++){
      const g=c.createLinearGradient(0,row*60,0,row*60+60)
      g.addColorStop(0,'#c6b9aa');g.addColorStop(.05,'#ece4db');g.addColorStop(.56,'#fffaf3');g.addColorStop(1,'#eee7dd')
      c.fillStyle=g;c.fillRect(0,60*row,384,60)
    }
    c.fillStyle='#4d5458'; c.font='bold 44px sans-serif';c.fillText('ISO',11,300);c.fillText('07',13,348)
    c.fillStyle='#365867';c.fillRect(0,614,384,17);c.fillRect(0,644,384,6)
  })
  const uv=[]
  for(let j=0;j<=10;j++)uv.push(j/10,0,j/10,1-j/10)
  canvas.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const sail=batch(canvas,new T.MeshLambertMaterial({map:sailMark,side:T.DoubleSide}),false)
  const rig=batch(new T.CylinderGeometry(.021,.021,1,5),new T.MeshLambertMaterial({color:0x41443f}),false)
  for(const [x,z,a] of [[-54,-54,.35],[-28,65,0],[104,-216,1.4],[249,-69,-.8],[144,151,-.2],[-126,8,.9]]) {
    for(const s of [-1,1]){
      rig(x+2.66*s*cos(a),5.42,z-2.66*s*sin(a),1,12.66,1,0xfff8ef,a,s*.436)
      for(let j=-3;j<4;j++){
        const r=j*1.19
        const t=s*1.31
        pole(x+r*cos(a)+t*sin(a),-.13,z-r*sin(a)+t*cos(a),.032,.79,.032,0xc4d2da)
        if(Math.abs(j)<3) box(x+r*cos(a)+s*1.133*sin(a),-.16,z-r*sin(a)+s*1.133*cos(a),.54,.24,.03,0x202f31,a)
      }
      box(x+s*1.31*sin(a),.258,z+s*1.31*cos(a),7.28,.04,.04,0xc1cfd4,a)
    }
    ball(x,-1.26,z,6.2,1.2,1.65,0x17405b,a)
    ball(x,-.85,z,6.2,.48,1.66,0xfffee3,a)
    box(x,-.19,z,4.22,.58,2.25,0xece8d8,a)
    box(x,.14,z,3.23,.36,1.65,0x36475f,a)
    box(x,.39,z,3.6,.12,1.86,0xfffff3,a)
    pole(x,5.58,z,.097,13.46,.097,0x42362f)
    box(x+2.42*cos(a),.69,z-2.42*sin(a),5.22,.13,.11,0x63584c,a)
    box(x+.61*cos(a),11.86,z-.61*sin(a),1.22,.54,.08,0xe73b25,a)
    sail(x,.69,z,5,11,5,0xfff9ef,a)
    sail(x,.69,z,4.4,9.2,4.4,0xf86d33,a+PI+.27)
  }
}
