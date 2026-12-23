import * as T from 'three'

function panel(c,color,x,y,w,h) {
  c.fillStyle=color
  c.fillRect(x,y,w,h)
}

function ramp(c,y,h,...colors) {
  const g=c.createLinearGradient(0,y,0,y+h)
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}

// 窓にかかるブラインドの高さ、点灯状態、カーテンの折り目を部屋ごとに変える。
function upper(c,wall,random,wash,variant) {
  const count=variant%2 ? 3:4
  const pitch=222/count,w=pitch*(variant===6?.84:.69),h=variant===4?98:133
  const y=120-h/2
  for(let i=0;i<count;i++) {
    const x=17+(i+.5)*pitch-w/2
    const a=random()
    const light=a<.43 ? null:a<.56?'#77c2e2':a<.73?'#e49145':'#ffd384'
    panel(wall,'#33263b88',x-7,y-7,w+14,h+25)
    panel(wall,'#dfc4aa',x-5,y-7,w+10,h+15)
    panel(wall,'#101520',x-3,y-3,w+6,h+6)
    panel(wall,'#fee4c9',x-8,y+h+5,w+16,5)
    if(light)wash(c,x+w/2,120,105,light+'32')
    const glass=light ? ramp(c,y,h,'#422631',light,light,'#73412f') :
      ramp(c,y,h,'#1a2944','#26375c','#070d1d')
    panel(c,glass,x,y,w,h)
    const shade=12+random()*56
    for(let k=0;k<shade;k+=6)panel(c,'#120f21a1',x,y+k,w,4)
    for(let j=0;j<4;j++)panel(c,'#130d2380',x+j*3,y,2,h)
    for(let j=0;j<6;j++)panel(c,'#0b0b1c98',x+random()*(w-8),y+h,8,-random()*34)
    panel(c,'#110e18',x,y+h*.32,w,5)
    if(count===3)panel(c,'#111421',x+w*.62,y,3,h)
    panel(c,'#839ecf45',x,y+h*.32+5,w,2)
  }
}

const names=['CAFÉ','BOOKS','BAKERY','HOTEL']
const inks=['#ffe4af','#fff1d1','#fe8961','#93f8ff']

// 陳列棚の手前にペンダントライトとカウンター。ガラス戸には照り返しを重ねる。
function shop(c,wall,random,wash,style,front) {
  const cool=style===3
  const ink=inks[style],tint=cool?'#5ecaff':'#ffab4d'
  panel(wall,'#241927',10,13,236,215)
  panel(wall,'#8a745f',11,14,234,63)
  panel(wall,'#070f1b',13,16,230,58)
  wash(c,130,112,146,tint+'47')
  if(front) {
    c.fillStyle=ink
    c.font=style===2 ? 'italic bold 42px serif':'bold 40px sans-serif'
    c.textAlign='center'
    c.fillText(names[style],128,59,189)
    for(const x of [23,229])panel(c,ink,x,41,4,9)
  } else {
    for(let i=0;i<4;i++) {
      panel(c,tint,19+i*55,27,48,33)
      for(let j=0;j<4;j++)panel(c,'#33182ea0',19+i*55,29+j*8,48,3)
    }
  }
  panel(c,ramp(c,91,123,'#211425',tint,'#452135'),16,91,224,123)
  for(let i=0;i<3;i++){
    const y=133+i*24
    for(let x=25;x<225;x+=6){
      const height=6+random()*16
      panel(c,['#342131','#f1c37a','#963b2c','#162033','#935230'][Math.floor(random()*5)],x,y-height,5,height)
    }
    panel(c,'#27121d',20,y,216,4)
    panel(c,tint,20,y+4,216,2)
  }
  for(const x of [44,125,209]){
    panel(c,'#130e1a',x,91,2,26)
    panel(c,'#271724',x-9,114,20,8)
    panel(c,'#fff6dc',x-8,122,18,5)
    wash(c,x,127,40,ink+'ce')
  }
  panel(c,ramp(c,166,45,ink,tint,'#35171c'),17,166,222,47)
  panel(c,'#231c21',17,166,222,4)
  for(let j=0;j<14;j++)panel(c,'#2517278e',20+j*16,174,3,38)
  panel(c,'#130e1cde',101,118,54,97)
  panel(c,'#efcca5',107,154,3,26)
  panel(c,'#1c1b26',14,136,225,4)
  for(const x of [16,59,99,151,194,236]){
    panel(c,'#191421',x,88,5,131)
    panel(c,'#d3b699',x,93,1,115)
  }
  for(const x of [25,84,164]){
    c.fillStyle='#c5e9ff35'
    c.beginPath()
    c.moveTo(x+21,91)
    c.lineTo(x+39,91)
    c.lineTo(x+18,210)
    c.lineTo(x,210)
    c.fill()
  }
}

export function facadeKit(batch,random,canvasTexture,wash) {
  const building=new T.BoxGeometry()
  const {uv}=building.attributes
  for(let i=0;i<uv.count;i++){
    const face=Math.floor(i*6/uv.count)
    if(face===2 || face===3) uv.setXY(i,.01,.44)
    else uv.setX(i,(uv.getX(i)+(face>=4?1:0))*.5)
  }
  const floors=Array.from({length:9},(_,variant)=>{
    const map=canvasTexture(512,256,c=>{
      panel(c,'#86787a',0,0,512,256)
      const scale=variant%2 ? 12:20
      for(let y=0;y<256;y+=scale)for(let x=-scale*2;x<512;x+=scale*2) {
        const left=x+y%(scale*2)
        panel(c,['#dec9ba','#ccb8b1','#bca39f','#dbc4b9'][Math.floor(random()*4)],left,y,scale*2-1,scale-1)
      }
      panel(c,ramp(c,0,256,'#151120da','#19132227','#10092209','#130e1a30','#171629de'),0,0,512,256)
      for(let i=0;i<2;i++) {
        panel(c,'#fae5d0',i*256,232,256,5)
        panel(c,'#1a1424',i*256,237,256,11)
        for(const x of [2,242])panel(c,'#eed9c4a3',x+i*256,6,10,224)
      }
    })
    const wall=map.image.getContext('2d')
    const emissiveMap=canvasTexture(512,256,c=>{
      panel(c,'black',0,0,512,256)
      for(let face=0;face<2;face++) {
        if(variant<4)shop(c,wall,random,wash,variant,face===1)
        else upper(c,wall,random,wash,variant)
        c.translate(256,0)
        wall.translate(256,0)
      }
    })
    return batch(building,new T.MeshStandardMaterial({
      map,roughness:.62,emissiveMap,emissive:0xffffff,emissiveIntensity:variant<4?1.62:1.04
    }))
  })

  const blades=names.map((name,i)=>{
    const map=canvasTexture(64,256,c=>{
      panel(c,'#060f1a',0,0,64,256)
      panel(c,inks[i],4,4,56,248)
      panel(c,'#150f1c',6,6,52,244)
      c.fillStyle=inks[i]
      c.font='bold 33px sans-serif'
      c.textAlign='center'
      for(let j=0;j<name.length;j++)c.fillText(name[j],32,140+36*(j-(name.length-1)/2))
    })
    return batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map}),false)
  })
  return {floors,blades}
}
