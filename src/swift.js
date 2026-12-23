import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { parts, assemble } from './machine-parts.js'

// PIP 02 — ショートホイールベースのラリー仕様
export function createPip(reef = false) {
  const car = new T.Group()
  car.name = reef ? 'REEF 05' : 'PIP 02'
  const PI = Math.PI
  const shell = parts()
  const part = shell.add
  const material = (color, roughness=.35, metalness=.25, coat=0, emissive=0) =>
    new T.MeshPhysicalMaterial({color, roughness, metalness, clearcoat:coat,
      clearcoatRoughness:.105, emissive, side:T.DoubleSide})
  const paint = material(reef ? 0x0073ed : 0xffd209,.255,reef ? .42 : .29,1)
  const ink = material(reef ? 0x03142c : 0x14181c,.24,.33,1)
  const glass = material(0x172834,.12,.43,1)
  const trim = material(0x202127,.46,.23)
  const tire = material(0x262629,.72,0)
  const hole = material(0x090a0d,.68,0)
  const white = material(0xfff8e8,.28,.32,.57)
  const chrome = material(0xe6e8e9,.19,.88)
  const red = material(0xc50814,.19,.24,1,0x910207)
  const light = material(0xffede5,.14,.29,1,0xffccc0)
  const fog = material(reef ? 0xcefcff : 0xffeaaa,.2,.32,1,reef ? 0x5bd5ff : 0xffb548)
  const stop = material(0xff2a09,.13,.17,1,0xff1001)
  function box(m,x,y,z,a,b,c,r=.02,rx=0,ry=0,rz=0) {
    part(m,new RoundedBoxGeometry(a,b,c,2,r),x,y,z,rx,ry,rz)
  }
  function disk(m,x,y,z,r,h,side=false) {
    part(m,new T.CylinderGeometry(r,r,h,40),x,y,z,side ? 0: PI/2,0,side ? PI/2:0)
  }
  function ring(m,x,y,z,r,t) {
    part(m,new T.TorusGeometry(r,t,8,48),x,y,z)
  }
  function sheet(m,rows,closed=false,striped=false) {
    const n=rows[0].length, g=new T.BufferGeometry(),idx=[]
    for(let j=1;j<rows.length;j++) for(let i=0;i<n-(closed?0:1);i++) {
      const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n
      idx.push(a,b,a+n,a+n,b,b+n)
    }
    g.setAttribute('position',new T.Float32BufferAttribute(rows.flat(2),3))
    g.setIndex(idx)
    g.computeVertexNormals()
    if(!striped) return part(m,g)
    // ボンネットの非対称ラインは、塗り分けても法線を連続させる。
    const line=[],base=[],p=g.attributes.position
    for(let i=0;i<idx.length;i+=3) {
      const tri=idx.slice(i,i+3), x=tri.reduce((v,k)=>v+p.getX(k)/3,0)
      ;((x>.095 && x<.304 || x>.342 && x<.385) && p.getZ(tri[0])<0 ? line:base).push(...tri)
    }
    part(reef ? white : ink,g.clone().setIndex(line))
    part(m,g.setIndex(base))
  }
  function body(m,sections,stripe=false) {
    const rows=sections.map(([y,w,f,b,r])=>{
      const row=[],e=w-r
      for (const s of [1,-1]) {
        const z=s===1?b:f
        for(const x of [-e,-.385,-.342,-.304,-.095,0,.095,.304,.342,.385,e])
          row.push([s*x,y,z-s*.075*x*x])
        for(let i=1;i<=8;i++){
          const a=PI*i/16
          row.push([s*(e+r*Math.sin(a)),y,z-s*(.075*e*e+r*(1-Math.cos(a)))])
        }
        for(let i=0;i<8;i++){
          const a=PI*i/16
          row.push([s*(e+r*Math.cos(a)),y,(s>0?f:b)+s*(.075*e*e+r*(1-Math.sin(a)))])
        }
      }
      return row
    })
    const [y,w,f,b]=sections.at(-1)
    const mid=(f+b)/2
    rows.push(rows.at(-1).map(([x])=>[x,y,mid]))
    sheet(m,rows,true,stripe)
  }
  body(paint,[
    [.235,.745,-1.49,1.51,.135],[.29,.805,-1.55,1.56,.15],
    [.41,.827,-1.584,1.6,.155],[.7,.827,-1.592,1.601,.16],
    [.803,.824,-1.581,1.596,.17],[.88,.802,-1.539,1.566,.18],
    [.941,.738,-1.437,1.506,.195],[.969,.672,-1.287,1.41,.203],
    [.983,.593,-.945,1.257,.169]
  ],true)
  body(paint,[[.926,.792,-.979,1.497,.168],[.982,.784,-.925,1.472,.16],
    [1.452,.668,-.457,1.262,.15],[1.49,.633,-.401,1.209,.13]])
  body(reef ? white : ink,[[1.441,.66,-.454,1.256,.14],[1.464,.695,-.475,1.279,.162],
    [1.505,.69,-.461,1.26,.19],[1.546,.62,-.396,1.203,.2],
    [1.572,.537,-.274,1.095,.147],[1.58,.48,-.12,.914,.085]])
  // 曲面ガラス。窓とゴム枠に同じ投影を使う。
  function windowPane(fn) {
    for(const d of [0,1]) {
      const rows=[]
      for(const v of [0,.025,.075,.15,.5,.85,.925,.975,1]){
        const edge=Math.min(v,1-v)
        const k=1-(edge===0?.095:edge<.04?.038:edge<.1?.009:0)
        const row=[]
        for(let i=-10;i<=10;i++) row.push(fn(i*.1*k*(1-d*.039),.04*d+v*(1-.08*d),.008+.005*d))
        rows.push(row)
      }
      sheet(d?glass:ink,rows)
    }
  }
  for (const s of [-1,1]) {
    windowPane((u,v,d)=>{
      const y=1.003+v*.435,x=s*u*(.618-.101*v)
      const z=s===1?1.472-.447*(y-.982):-.925+.996*(y-.982)
      return [x,y,z+s*(d-.075*x*x+.016*(1-u*u))]
    })
    for(const rear of [false,true]) windowPane((u,v,d)=>{
      const y=1.006+v*.431
      const start=rear?.446:-.717+.431*v, end=rear?1.238-.213*v:.445
      return [s*(.784-.247*(y-.982)+d+.008*(1-u*u)),y,(start+end-s*u*(end-start))/2]
    })
    box(ink,.828*s,.824,.304,.032,.05,.19)
    box(chrome,.847*s,.831,.308,.017,.023,.129,.008)
    box(ink,.829*s,.294,0,.112,.121,1.32,.035)
    box(paint,.881*s,.296,0,.015,.029,1.167,.007)
    box(trim,.815*s,1.044,-.561,.204,.055,.066,.022,0,0,s*.31)
    box(reef ? white : ink,.93*s,1.099,-.544,.221,.148,.167,.068)
    box(chrome,.931*s,1.1,-.468,.159,.091,.025,.012)
    // ゼッケンはベクター形状を左右とも正立させる。
    disk(ink,.83*s,.623,.009,.247,.009,true)
    disk(white,.836*s,.623,.009,.237,.008,true)
    for(const digit of [0,reef ? 5 : 2]) {
      const path=new T.Shape()
      if(digit===0) {
        path.absellipse(0,0,.073,.116,0,2*PI)
        const center=new T.Path()
        center.absellipse(0,0,.026,.073,0,2*PI,true)
        path.holes.push(center)
      } else if (digit===5) {
        path.moveTo(.064,.11)
        path.lineTo(-.059,.11);path.lineTo(-.068,-.01);path.lineTo(-.022,-.01)
        path.bezierCurveTo(.045,.033,.034,-.117,-.025,-.052)
        path.lineTo(-.072,-.052)
        path.bezierCurveTo(-.046,-.172,.104,-.107,.063,-.002)
        path.quadraticCurveTo(.049,.048,-.015,.034)
        path.lineTo(-.012,.066);path.lineTo(.064,.066);path.closePath()
      } else {
        path.moveTo(-.067,.046)
        path.bezierCurveTo(-.064,.145,.078,.138,.068,.047)
        path.bezierCurveTo(.068,.004,.007,-.04,-.006,-.066)
        path.lineTo(.064,-.066);path.lineTo(.064,-.11);path.lineTo(-.072,-.11)
        path.lineTo(-.072,-.073);path.lineTo(.008,.026)
        path.bezierCurveTo(.045,.083,-.017,.09,-.022,.046);path.closePath()
      }
      const geo=new T.ShapeGeometry(path)
      geo.applyMatrix4(new T.Matrix4().makeShear(0,0,.105,0,0,0))
      part(ink,geo,.841*s,.623,s*(digit?-.078:.087),0,s*PI/2)
    }
    for (const z of [-1.032,1.041]) {
      // フェンダーとタイヤは別々に断面を回転。アーチの裏に暗いインナーを入れる。
      const arch=[[.786,.454],[.808,.498],[.861,.507],[.944,.491],[1.008,.46],
        [1.027,.429],[1.019,.415],[.983,.41],[.796,.41]]
      sheet(trim,Array.from({length:45},(_,i)=>{
        const a=-s*(i/44-.5)*3.68
        return arch.map(([x,r])=>[x*s,.39+r*Math.cos(a),z+r*Math.sin(a)])
      }),true)
      disk(hole,.834*s,.426,z,.39,.025,true)
    }
    // ヘッドライトと補助灯
    for(const aux of [true,false]) {
      const x=s*(aux?.195:.59),y=aux?.565:.689,z=aux?-1.681:-1.604,r=aux?.128:.159
      disk(ink,x,y,z+.052,r,.124)
      ring(aux?chrome:ink,x,y,z-.009,r*.87,.018)
      disk(aux?fog:light,x,y,z-.009,r*.745,.026)
      ring(chrome,x,y,z-.023,r*.665,.005)
    }
    box(trim,.68*s,.411,-1.57,.149,.054,.056)
    box(fog,.68*s,.411,-1.6,.117,.036,.025)
    // 縦型テールと後方のマッドフラップ
    box(ink,.625*s,.697,1.55,.216,.431,.119,.059,.091,-s*.087)
    box(red,.625*s,.697,1.588,.174,.385,.078,.037,.091,-s*.087)
    for(let i=0;i<3;i++)
      box(stop,.625*s,.759+.039*i,1.625-.004*i,.123,.021,.018,.008)
    box(white,.625*s,.686,1.63,.129,.047,.019,.009)
    box(stop,.625*s,.589,1.635,.12,.05,.02,.01)
    box(trim,.849*s,.356,1.457,.27,.075,.037,.016,.09)
    box(ink,.518*s,1.447,1.319,.091,.096,.228,.029)
    disk(chrome,.54*s,.259,1.575,.081,.149)
    disk(hole,.54*s,.259,1.652,.061,.013)
  }
  if (reef) {
    // 白いルーフに横一列のラリー灯。後ろから見える大型の翼端板。
    box(ink,0,1.536,-.405,1.037,.081,.115,.03)
    for (const x of [-.375,-.125,.125,.375]) {
      disk(ink,x,1.656,-.388,.12,.136)
      ring(chrome,x,1.656,-.459,.098,.012)
      disk(fog,x,1.656,-.459,.089,.022)
    }
    for (const s of [-1,1]) {
      box(white,.684*s,1.531,1.348,.056,.186,.42,.025,-.22)
      box(paint,.714*s,1.566,1.352,.011,.036,.368,.005,-.22)
    }
    box(white,0,1.545,1.336,1.37,.047,.338,.02,-.16)
  }
  box(ink,0,.575,-1.574,.847,.35,.096,.047)
  for(let i=0;i<6;i++) box(trim,0,.45+i*.049,-1.627,.759,.015,.018,.006)
  box(trim,0,.304,-1.554,1.565,.135,.19,.061)
  box(hole,0,.24,-1.57,1.61,.057,.193,.024)
  box(trim,0,.352,1.544,1.589,.172,.197,.056)
  box(ink,0,.275,1.512,1.536,.135,.191,.051)
  box(ink,0,1.506,1.315,1.406,.074,.294,.036,-.097)
  box(paint,0,1.51,1.453,1.358,.046,.042,.02,-.097)
  box(stop,0,1.463,1.439,.512,.031,.032,.013)
  box(ink,0,1.058,1.466,.542,.028,.032,.012,.1,0,.046)
  box(ink,0,.879,1.574,.33,.052,.046)
  box(ink,0,.641,1.61,.59,.22,.041,.018)
  box(white,0,.641,1.634,.558,.185,.014,.006)
  if (reef) {
    // リアプレートは水色の縁にゼッケンと同じ05を打つ。
    for (const [i,segments] of ['abcdef','afgcd'].entries()) {
      const x = i ? .076 : -.076
      for (const [name,dx,dy] of [['a',0,.056],['b',.039,.028],['c',.039,-.028],['d',0,-.056],['e',-.039,-.028],['f',-.039,.028],['g',0,0]]) {
        if (segments.includes(name)) box(ink,x+dx,.641+dy,1.644,dx?.023:.094,dx?.059:.022,.009,.004)
      }
    }
    for(const s of [-1,1]) box(paint,.22*s,.641,1.644,.057,.162,.009,.004)
  } else {
    for(const x of [-.126,.102]){
      box(ink,x-.036,.641,1.644,.032,.121,.009,.004)
      box(ink,x+.008,.688,1.644,.081,.027,.009,.004)
      box(ink,x+.008,.634,1.644,.081,.027,.009,.004)
      box(ink,x+.035,.661,1.644,.029,.063,.009,.004)
    }
    box(ink,-.014,.641,1.644,.032,.121,.009,.004)
  }
  const alloy = new T.MeshStandardMaterial({vertexColors:true,roughness:.28,metalness:.32})
  const wheel = parts(alloy)
  const profile=[[.003,-.13],[.315,-.129],[.37,-.116],[.39,-.087],[.39,-.047],
    [.379,-.042],[.379,-.033],[.39,-.03],[.39,.03],[.379,.033],[.379,.042],
    [.39,.048],[.39,.085],[.382,.119],[.357,.143],[.317,.157],[.262,.15],
    [.239,.125],[.238,.093],[.003,.093]]
  wheel.add(tire,new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),48),0,0,0,0,0,-PI/2)
  const rim=(m,x,r,t)=>wheel.add(m,new T.TorusGeometry(r,t,8,48),x,0,0,0,PI/2)
  const hub=(m,x,r,h,y=0,z=0)=>wheel.add(m,new T.CylinderGeometry(r,r,h,32),x,y,z,0,0,PI/2)
  rim(trim,.155,.314,.004)
  rim(white,.149,.246,.018)
  rim(white,.136,.224,.013)
  hub(chrome,.098,.196,.008)
  hub(ink,.105,.148,.012)
  for(let i=0;i<10;i++){
    const a=i*PI/5
    wheel.add(white,new RoundedBoxGeometry(.036,.168,.044,1,.01),.144,.147*Math.cos(a),.147*Math.sin(a),a)
  }
  hub(white,.151,.103,.043)
  hub(ink,.176,.049,.013)
  hub(paint,.183,.025,.005)
  for(let i=0;i<5;i++){
    const a=2*i*PI/5
    hub(chrome,.175,.012,.014,.073*Math.cos(a),.073*Math.sin(a))
  }
  return assemble(car,shell,wheel,[[-1.032,.855],[1.041,.855]],stop,reef ? 0x62caff : 0xffde52)
}
