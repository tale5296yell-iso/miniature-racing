import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import { parts, assemble, label } from './machine-parts.js'

export function createVanta(nova = false) {
  const car = new T.Group()
  car.name = nova ? '06 • NOVA' : '03 • VANTA'
  const mat = (color,metalness=.35,roughness=.32,extra={}) =>
    new T.MeshPhysicalMaterial({color,metalness,roughness,...extra})
  const paint = mat(nova ? 0x7824e6 : 0xf52a14,.43,.245,{clearcoat:1,clearcoatRoughness:.115})
  const glass = mat(0x0b1724,.42,.135,{clearcoat:1,clearcoatRoughness:.09})
  const carbon = mat(0x232631,.5,.36), dark=mat(0x080910,.13,.55)
  const accent = mat(nova ? 0x29eafa : 0xffb74c,nova ? .49 : .78,.22), steel=mat(0xbac3c9,.81,.21)
  const tire = mat(0x242529,0,.68)
  const led = mat(0xff1006,.1,.18,{emissive:0xff0701,emissiveIntensity:2.8})
  const white = mat(0xccefff,.2,.15,{emissive:0xbadaff,emissiveIntensity:1.6})
  const shell = parts()
  const add = shell.add
  const V = T.Vector3, pi = Math.PI
  const box=(m,w,h,l,r,...p)=>add(m,new RoundedBoxGeometry(w,h,l,2,r),...p)
  const oval=(m,w,h,l,...p)=>add(m,new T.SphereGeometry(1,24,12).scale(w,h,l),...p)
  const curve=pts=>new T.CatmullRomCurve3(pts.map(p=>new V(...p)))
  const tube=(m,r,pts,n=24)=>add(m,new T.TubeGeometry(curve(pts),n,r,7,false))
  function skin(m,n,k,fn,flip=false){
    const vertices=[],idx=[]
    for(let i=0;i<=n;i++)for(let j=0;j<=k;j++){
      vertices.push(...fn(i/n,j/k))
      if(i<n&&j<k){
        const a=i*(k+1)+j,b=a+k+1
        idx.push(a,b,a+1,a+1,b,b+1)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    g.setIndex(flip?idx.reverse():idx)
    g.computeVertexNormals()
    add(m,g)
  }
  const decal = (w,h,draw) => mat(0xffffff,.22,.33,{map:label(w,h,draw),alphaTest:.42})
  const number=decal(512,512,c=>{
    c.fillStyle='#fff9e9';c.beginPath();c.arc(256,256,250,0,2*pi);c.fill()
    c.strokeStyle='#191921';c.lineWidth=9;c.stroke()
    c.textAlign='center';c.fillStyle='#10101b';c.font='italic 1000 318px Arial'
    c.translate(238,363);c.scale(1,1.07);c.fillText(nova ? '06' : '03',0,0)
  })
  const grille=decal(1536,192,c=>{
    c.fillStyle='#08090d';c.fillRect(0,0,1536,192)
    c.strokeStyle='#45434a';c.lineWidth=2
    c.beginPath()
    for(let i=0;i<67;i++)for(let j=0;j<13;j++){
      for(let a=0;a<=6;a++){
        const x=24*i+16*Math.cos(pi*a/3),y=(j+(i%2)*.5)*27.71+16*Math.sin(pi*a/3)
        if(a)c.lineTo(x,y);else c.moveTo(x,y)
      }
    }
    c.stroke()
  })
  const word=decal(1024,128,c=>{
    c.fillStyle='#fff6dc';c.font='italic 1000 138px Arial';c.textAlign='center'
    const text = nova ? 'NOVA' : 'VANTA'
    for(let i=0;i<text.length;i++)c.fillText(text[i],515+(i-(text.length-1)/2)*200,114)
  })

  // 左右のフェンダーの山と、中央の低い天面に沿って断面を補間。
  const stations=[
    [-2,.816,.408,.425],[-1.95,.91,.47,.505],[-1.75,.989,.55,.675],
    [-1.54,1.013,.585,.822],[-1.24,1.019,.628,.878],[-1,1.006,.658,.834],
    [-.66,.953,.68,.733],[-.32,.934,.704,.718],[.14,.929,.716,.745],
    [.55,.976,.734,.787],[.94,1.048,.749,.864],[1.22,1.058,.76,.907],
    [1.55,1.05,.77,.875],[1.84,1.028,.777,.818],[1.955,.966,.77,.792],[1.99,.906,.747,.762]
  ]
  const section=z=>{
    let i=0
    while(i<stations.length-2 && stations[i+1][0]<z)i++
    const a=stations[i],b=stations[i+1],p=stations[Math.max(0,i-1)],q=stations[Math.min(i+2,stations.length-1)]
    const d=b[0]-a[0],t=(z-a[0])/d
    return a.map((v,k)=>v+(b[k]-v)*t*t*(3-2*t)+d*t*(1-t)*((1-t)*(b[k]-p[k])/(b[0]-p[0])-t*(q[k]-v)/(q[0]-a[0])))
  }
  const axles=[-1.225,1.235]
  const arch=z=>{
    const d=Math.min(...axles.map(a=>Math.abs(z-a)))
    // リア両端を切り上げ、後方視点でもタイヤの接地面が見えるようにする。
    if(d>.422)return z>1.65 ? .465 : .17
    return .39+Math.sqrt(Math.max(0,.422**2-d*d))
  }
  function slice(z){
    const [,w,c,h]=section(z), a=arch(z), b=Math.min(.096,(h-a)*.46)
    const t=Math.min(.046,(h-a)*.22)
    return curve([[0,c,z],[.32*w,c-.009,z],[.54*w,c-.022,z],[.748*w,h-.012,z],
      [.836*w,h,z],[.934*w,h-.011,z],[w-.013,h-b*.62,z],[w,h-b,z],
      [w,(h-b+a)*.5,z],[w-t,a+.016,z],[w-t-.018,a,z],[.58,a,z]])
  }
  for(const s of [-1,1]){
    let row
    skin(paint,200,33,(u,v)=>{
      if(v===0)row=slice(-2+3.99*u)
      const p=row.getPoint(v)
      return [s*p.x,p.y,p.z]
    },s<0)
    for(const z of [-2,1.99]){
      const contour=slice(z).getPoints(33).slice(0,31)
      const shape=new T.Shape(contour.map(p=>new T.Vector2(p.x,p.y)))
      shape.lineTo(0,.17);shape.closePath()
      add(paint,new T.ShapeGeometry(shape),0,0,z,0,s<0?pi:0)
      paint.side=T.DoubleSide
    }
    box(carbon,.203,.102,1.56,.029,s*.868,.166,0)
    tube(accent,.009,[[s*.968,.17,-.734],[s*.972,.173,-.34],[s*.974,.176,.375],[s*.969,.183,.744]])
    // ドアのゼッケンとエアインテーク。
    const flank=(z,y,offset)=>[s*(section(z)[1]+offset),y,z]
    const g=new T.PlaneGeometry(.389,.389,20,8),pos=g.attributes.position
    for(let i=0;i<pos.count;i++)pos.setXYZ(i,...flank(-.226-s*pos.getX(i),.461+pos.getY(i),.007))
    g.computeVertexNormals();add(number,g)
    skin(dark,24,6,(u,v)=>flank(.074+.665*u-.095*v*u,.277+u*(.048+.342*v),.008),s>0)
    tube(paint,.023,[[s*.94,.282,.072],[s*.962,.409,.298],[s*1.015,.644,.65],[s*1.04,.712,.866]])
    tube(carbon,.017,[[s*.631,.733,-.526],[s*.827,.826,-.43],[s*.954,.851,-.42]])
    oval(paint,.103,.052,.071,s*.954,.866,-.426)
    oval(glass,.095,.037,.013,s*.954,.867,-.377)
  }
  box(dark,1.31,.264,3.76,.07,0,.27,0)
  box(carbon,1.87,.068,.495,.032,0,.155,-1.815)
  box(dark,1.58,.161,.051,.025,0,.282,-2)
  box(grille,1.49,.121,.014,.006,0,.284,-2.026)
  for(const s of [-1,1]){
    box(paint,.063,.206,.091,.022,s*.5,.267,-2.006,0,0,s*.41)
    const intake=(u,v)=>{
      const z=-1.586+.299*v+.085*u
      const p=slice(z).getPoint((.267+u*(.69+.37*v))/11)
      return [p.x*s,p.y+.006,p.z]
    }
    skin(carbon,14,15,intake,s>0)
    for(const d of [.23,.52,.81])tube(dark,.011,Array.from({length:6},(_,i)=>intake(.054+i*.178,d)))
    tube(accent,.011,[[0,.478,-1.956],[s*.038,.524,-1.889],[s*.066,.54,-1.846]])
    const lens=(u,v,lift)=>{
      const z=-1.953+.306*v+.064*u
      const p=slice(z).getPoint((2.22+2.69*u+.48*v)/11)
      return [p.x*s,p.y+lift,p.z]
    }
    skin(glass,24,22,(u,v)=>lens(.5+(u-.5)*(.84+.16*Math.pow(Math.sin(pi*v),.34)),v,.009),s>0)
    for(const d of [.22,.44])tube(white,.012,Array.from({length:10},(_,i)=>lens(.107+i*.089,d,.023)))
    for(let i=0;i<4;i++){
      const z=-1.31+i*.065
      box(carbon,.201,.016,.039,.008,s*.838,section(z)[3]+.002,z,.085)
    }
    tube(accent,.008,[[s*.442,.479,-1.923],[s*.468,.564,-1.55],[s*.498,.628,-1.11],[s*.574,.688,-.705]])
  }
  // 前面・側面のガラスからエンジンカバーまでを同じ曲面でつなぐ。
  const pod=curve([[0,.58,-1.34],[.44,.71,-1.18],[.643,.903,-.725],[.683,1.151,-.222],[.676,1.19,.105],[.632,1.148,.486],[.547,.99,.842],[.467,.838,1.226],[.37,.712,1.544]])
  function bubble(u,v){
    const {x,y,z}=pod.getPoint(u), a=(v-.5)*pi
    return [x*Math.sin(a),.612+(y-.612)*Math.cos(a)**.72,z]
  }
  skin(glass,80,38,bubble)
  skin(paint,16,24,(u,v)=>{const [x,y,z]=bubble(.415+.217*u,.3+.4*v);return [x,y+.006,z]})
  for(const s of [-1,1]){
    const edge=(u,v)=>bubble(u,.5+s*v)
    tube(paint,.025,[edge(.16,.316),edge(.279,.263),edge(.415,.2),edge(.537,.2),edge(.632,.2),edge(.716,.292),edge(.81,.325)])
    tube(paint,.031,[edge(.632,0),edge(.632,.147),edge(.632,.221),edge(.643,.34),edge(.683,.459)])
    tube(paint,.047,[edge(.637,.284),edge(.724,.302),[s*.619,.851,1.01],[s*.693,.801,1.369],[s*.778,.801,1.748]])
    box(carbon,.043,.49,.128,.016,s*.477,.934,1.687,-.52)
    box(carbon,.042,.209,.405,.02,s*.992,1.095,1.815,-.126)
    box(paint,.048,.039,.402,.016,s*.992,1.165,1.801,-.126)
  }
  for(let i=0;i<7;i++){
    const u=.687+i*.037
    tube(carbon,.023,[.181,.281,.405,.5,.595,.719,.819].map(v=>bubble(u,v)))
  }
  if (nova) {
    // ルーフからウイングへつなぐ背びれ。ライトブルーの稜線を後方にも見せる。
    const fin = new T.Shape()
    fin.moveTo(.24,1.11)
    fin.quadraticCurveTo(.73,1.52,1.69,1.17)
    fin.lineTo(1.69,.74);fin.lineTo(.24,.74);fin.closePath()
    add(paint,new T.ExtrudeGeometry(fin,{depth:.047,bevelThickness:.008,bevelSize:.009,bevelSegments:2}),.0235,0,0,0,-pi/2)
    tube(accent,.017,Array.from({length:13},(_,i)=>{
      const a=i/12,b=1-a
      return [0,1.11*b*b+3.04*a*b+1.17*a*a,.24*b*b+1.46*a*b+1.69*a*a]
    }))
    for (const s of [-1,1]) {
      box(accent,.024,.03,1.407,.011,s*.972,.217,0)
      box(paint,.057,.36,.422,.024,s*.994,1.113,1.815,-.19)
      box(accent,.065,.028,.397,.012,s*.994,1.287,1.851,-.19)
      box(accent,.042,.017,.222,.008,s*.774,1.177,1.807,-.16,0,s*.09)
    }
    box(accent,1.407,.029,.022,.01,0,.167,2.005)
  }
  box(carbon,1.977,.068,.314,.033,0,1.133,1.823,-.16)
  box(accent,1.944,.012,.02,.005,0,1.18,1.973,-.16)
  add(word,new T.PlaneGeometry(.812,.114),0,1.172,1.818,-pi/2-.16)
  box(carbon,1.826,.228,.101,.05,0,.543,1.961)
  box(grille,1.458,.21,.022,.01,0,.434,2.009)
  box(glass,1.76,.107,.054,.026,0,.609,2.004)
  box(led,1.692,.044,.026,.013,0,.61,2.034)
  box(carbon,1.464,.185,.32,.048,0,.249,1.882)
  for(let i=-3;i<=3;i++)box(dark,.03,.168,.412,.011,.219*i,.211,1.827,-.12,i*.023)
  for(const s of [-1,1]){
    const x=s*.628
    add(steel,new T.TorusGeometry(.08,.016,10,32),x,.43,2.038)
    add(dark,new T.CircleGeometry(.08,32),x,.43,2.03)
    box(led,.078,.078,.022,.01,s*.788,.61,2.034)
    for(const z of axles){
      const outer=z>0?1.046:1.011
      // キャリパーはスポークと一緒に回さない。
      box(paint,.043,.193,.065,.022,s*(outer-.04),.39,z+.171)
    }
  }
  const wheel = parts(new T.MeshStandardMaterial({vertexColors:true,metalness:.78,roughness:.22}))
  const edge = .1645
  const lathe=(m,points)=>wheel.add(m,new T.LatheGeometry(points.map(a=>new T.Vector2(...a)),56),edge,0,0,0,0,-pi/2)
  lathe(tire,[[.001,-.329],[.351,-.329],[.381,-.31],[.39,-.263],[.39,-.078],[.385,-.038],[.368,-.013],[.334,0],[.281,-.003],[.264,-.016],[.26,-.084],[.001,-.084]])
  lathe(accent,[[.248,-.077],[.277,-.016],[.274,-.001],[.259,.002],[.25,-.008],[.24,-.059]])
  const disc=(m,r,d,t)=>wheel.add(m,new T.CylinderGeometry(r,r,t,36),edge+d,0,0,0,0,pi/2)
  disc(carbon,.249,-.068,.017)
  disc(steel,.19,-.056,.013)
  for(let i=0;i<7;i++){
    const a=i*pi*2/7
    const blade=(r,b,d)=>[edge+d,r*Math.cos(a+b),r*Math.sin(a+b)]
    for(const dir of [-1,1]){
      const path=curve([blade(.047,0,-.008),blade(.14,.065*dir,-.003),blade(.255,.19*dir,-.015)])
      wheel.add(accent,new T.TubeGeometry(path,7,.0147,7,false))
    }
  }
  disc(accent,.072,-.006,.042)
  disc(dark,.047,.016,.015)
  disc(accent,.031,.025,.012)
  return assemble(car,shell,wheel,[[axles[0],1.011-edge],[axles[1],1.046-edge]],led,nova ? 0x52e6ff : 0xff703f)
}
