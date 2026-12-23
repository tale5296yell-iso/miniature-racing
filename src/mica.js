import * as T from 'three'
import { createCar } from './car.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { parts, label, clearcoats } from './machine-parts.js'

export function createMica(amber = false) {
  const car = createCar(amber)
  car.name = amber ? 'AMBER 04' : 'MICA 01'
  // v5の車軸を支点とする車体に装飾を載せ、旋回中の窓やドアから浮かせない。
  const body = car.children.find(part => part.pivot)
  const chrome = new T.MeshStandardMaterial({color:amber ? 0xffcb78 : 0xdde3dc,metalness:.92,roughness:.2})
  const dark = new T.MeshStandardMaterial({color:0x17202a,roughness:.3,metalness:.5})
  const paint = new T.MeshPhysicalMaterial({color:amber ? 0xff7708 : 0x00b4c2,metalness:.49,roughness:.29,clearcoat:1})
  const light = new T.MeshPhysicalMaterial({
    color:0xffe6bb,clearcoat:1,metalness:.3,roughness:.2,emissive:0xffcf83,emissiveIntensity:.68,
  })
  const number = new T.MeshStandardMaterial({
    map:label(256,256,c=>{
      c.fillStyle='#fff6e3'
      c.fillRect(0,0,256,256)
      c.fillStyle='#062735'
      c.font='italic 1000 149px Arial,sans-serif'
      c.textAlign='center'
      c.fillText(amber ? '04' : '01',121,182)
    }),
    roughness:.27,
  })
  const {add, attach} = parts()
  const box = (a,b,c,r) => new RoundedBoxGeometry(a,b,c,2,r)
  add(chrome,box(1.59,.145,.23,.045),0,.356,-1.81)
  add(dark,box(1.63,.074,.238,.033),0,.343,-1.815)
  add(dark,box(.774,.24,.136,.065),0,.581,-1.86)
  for(let i=0;i<5;i++) add(chrome,box(.66,.011,.016,.005),0,.514+i*.033,-1.93)
  for(const k of [-1,1]){
    add(chrome,new T.TorusGeometry(.142,.026,12,44),.585*k,.631,-1.845)
    add(light,new T.SphereGeometry(.129,32,20).scale(1,1,.5),.585*k,.631,-1.858)
    add(number,new T.CircleGeometry(.229,48),.827*k,.568,-.065,0,k*Math.PI/2)
    add(dark,box(.15,.042,.052,.017),k*.79,.941,-.76)
    add(paint,box(.16,.105,.148,.044),k*.888,.987,-.76)
    add(chrome,box(.123,.072,.024,.011),k*.888,.989,-.691)
    add(chrome,box(.07,.056,1.76,.02),k*.76,.307,.012)
    add(chrome,box(.047,.033,.169,.016),.799*k,.787,.415)
  }
  if (amber) {
    // 真鍮の縁取りとリアガラスのルーバーを備えたクラシック仕様。
    for (const k of [-1,1]) {
      add(dark,box(.047,.159,.316,.018),.804*k,.981,1.589,.08)
      add(chrome,box(.055,.022,.313,.009),.804*k,1.057,1.596,.08)
    }
    for (let i=0;i<5;i++) {
      add(dark,box(1.11-.043*i,.027,.129,.011),0,.984+i*.064,1.078-i*.071,.26)
    }
    add(dark,box(.46,.112,.416,.045),0,.913,-1.361,-.09)
    add(chrome,box(.378,.047,.028,.012),0,.927,-1.567)
    add(dark,box(.34,.028,.02,.009),0,.925,-1.581)
    add(chrome,box(1.48,.028,.025,.009),0,.411,1.876)
  }
  attach(body)
  clearcoats(car, [paint, light])
  return car
}
