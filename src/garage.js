import * as T from 'three'
import { studio } from './scene.js'
import { createMachine } from './fleet.js'
import { MACHINES } from './machines.js'
import { stages } from './tour.js'
import page from './garage.html?raw'
import css from './garage.css?inline'

const labels = ['最高速', '加速', '旋回', '制動']
const strengths = ['安定', '立ち上がり', '直線', '急減速', '切り返し', '高速カーブ']
const lock = '<svg class="lock" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="9" width="12" height="9" rx="2"/><path d="M6.5 9V6a3.5 3.5 0 0 1 7 0v3M10 12v3"/></svg>'
const condition = i => stages[i-3] + 'で優勝すると解放'
const initialAngle = -.94

export function createGarage(host, onChoose, onCancel, canUse = index => index < 3) {
  const root = host.attachShadow({mode:'open'})
  root.innerHTML = `<style>${css}</style>${page}`
  const $ = id => root.getElementById(id)
  const panel = root.querySelector('main')
  const canvas = $('model')
  const choices = $('choices')
  const overlay = $('overlay')
  let current = 0, angle = initialAngle, drag = null
  let active = false, draw, frame = null

  function select(i) {
    current = i
    const car = MACHINES[i]
    panel.style.setProperty('--a', car.color)
    $('idx').textContent = 'NO. 0' + (i+1)
    $('type').textContent = car.type
    $('name').textContent = car.id
    $('kana').textContent = car.kana
    $('tagline').textContent = car.tag
    $('confirm').disabled = !canUse(i)
    $('condition').textContent = $('confirm').disabled ? condition(i) : ''
    $('stats').innerHTML = car.v.map((n,j) =>
      `<div class="metric"><span>${labels[j]}</span><div class="bar"><b style="width:${n/1.5}%"></b></div><strong>${n}</strong></div>`
    ).join('')
    for (const [k,b] of [...choices.children].entries()) {
      b.setAttribute('aria-pressed', i===k)
      headers[k].setAttribute('aria-pressed', i===k)
    }
    if (canvas.hidden) fallback()
    else repaint()
  }
  MACHINES.forEach((car,i) => {
    const button = document.createElement('button')
    button.className = 'pick'
    button.style.setProperty('--paint', car.color)
    button.innerHTML = `<img hidden alt="">${lock}<span>${car.id}</span>`
    button.onclick = () => select(i)
    choices.append(button)
  })
  $('confirm').onclick = () => {
    if (active && canUse(current)) onChoose(current)
  }
  $('cancel').onclick = () => onCancel()

  // 比較表を親の回転・反転に追従させるため、同じ画面内で重ねる。
  $('details').innerHTML = '<thead><tr><th>指数</th>' + MACHINES.map((car,i) =>
    `<th><button data-id="${i}" style="color:${car.color}">${lock}${car.id}</button></th>`
  ).join('') + '</tr></thead><tbody>' + [...labels,'得意'].map((key,j) =>
    `<tr><th>${key}</th>` + MACHINES.map((car,i) =>
      `<td${j<labels.length && car.v[j]===Math.max(...MACHINES.map(c=>c.v[j])) ? ' class="best"' : ''}>${car.v[j] ?? strengths[i]}</td>`
    ).join('') + '</tr>'
  ).join('') + '</tbody>'
  function compare(show) {
    drag = null
    overlay.hidden = !show
    panel.inert = show
    $(show ? 'close' : 'compare').focus({preventScroll:true})
  }
  $('compare').onclick = () => compare(true)
  $('close').onclick = () => compare(false)
  const headers = overlay.querySelectorAll('[data-id]')
  for (const button of headers) {
    button.onclick = () => {
      select(Number(button.dataset.id))
      compare(false)
    }
  }
  function escape(e) {
    if (e.key !== 'Escape' || e.repeat) return
    if (overlay.hidden) onCancel()
    else compare(false)
  }

  function horizontal(e) {
    const body = document.body.classList
    if (body.contains('inverted')) return -e.clientX
    if (!body.contains('sideways')) return e.clientX
    return body.contains('reverse') ? -e.clientY : e.clientY
  }
  canvas.onpointerdown = e => {
    if (drag || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    drag = {id:e.pointerId, x:horizontal(e), angle}
  }
  canvas.onpointermove = e => {
    if (drag?.id !== e.pointerId) return
    angle = drag.angle + (horizontal(e)-drag.x)*Math.PI*2/canvas.clientWidth
    repaint()
  }
  canvas.onlostpointercapture = e => {
    if (drag?.id === e.pointerId) drag = null
  }
  canvas.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return
    e.preventDefault()
    angle += e.key==='ArrowLeft' ? -.32 : .32
    repaint()
  }
  $('reset').onclick = () => {
    drag = null
    angle = initialAngle
    repaint()
  }

  // 描画不可でも比較・決定・キャンセルは継続できる。
  function fallback() {
    canvas.hidden = $('reset').hidden = $('hint').hidden = true
    $('fallback').hidden = false
    const img = $('fallback').firstChild
    const src = choices.children[current].firstChild.src
    img.hidden = !src
    if (src) img.src = src
  }
  canvas.addEventListener('webglcontextlost', fallback)
  function repaint() {
    if (!active || frame !== null || canvas.hidden) return
    frame = requestAnimationFrame(() => {
      frame = null
      if (!active || canvas.hidden) return
      try {
        draw(current,angle)
      } catch (error) {
        console.warn(error)
        fallback()
      }
    })
  }
  const observer = new ResizeObserver(repaint)
  return {
    cancelDrag(){drag=null},
    open(index) {
      if (!draw && !canvas.hidden) {
        try {
          room($('room'))
          draw = setup(canvas, choices)
        } catch (error) {
          console.warn(error)
          fallback()
        }
      }
      active = true
      let count = 0
      MACHINES.forEach((car,i) => {
        const ready = canUse(i)
        if (ready) count++
        for (const b of [choices.children[i], headers[i]]) {
          b.classList.toggle('locked', !ready)
          b.setAttribute('aria-label', ready ? car.id : car.id + '　未獲得　' + condition(i))
        }
      })
      $('count').textContent = '所持 ' + count + ' / ' + MACHINES.length
      angle = initialAngle
      select(index)
      choices.children[index].focus({preventScroll:true})
      observer.observe(canvas)
      window.addEventListener('keydown', escape)
    },
    close() {
      active = false
      drag = null
      overlay.hidden = true
      panel.inert = false
      observer.disconnect()
      window.removeEventListener('keydown', escape)
      if (frame !== null) cancelAnimationFrame(frame)
      frame = null
    }
  }
}

function room(el) {
 const c = el.getContext('2d')
 el.width=1600;el.height=780
 const box=(x,y,w,h,f)=>{c.fillStyle=f;c.fillRect(x,y,w,h)}
 const glow=(x,y,r,col)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,'transparent');box(x-r,y-r,2*r,2*r,g)}
 const grad=(a,b,...colors)=>{let g=c.createLinearGradient(0,a,0,b);colors.forEach((q,i)=>g.addColorStop(i/(colors.length-1),q));return g}
 box(0,0,1600,780,'#151d24')
 c.save()
 c.filter='blur(13px)'
 box(-35,-50,1770,650,grad(0,500,'#363139','#442d21','#1a1b1e'))
 box(-36,-30,790,434,grad(0,350,'#685667','#fbac65','#ffdb8f','#b35c32'))
 for(let i=0;i<4;i++)box(40+i*218,-15,26,405,'#382722')
 box(-30,244,755,22,'#834429')
 box(-25,358,855,74,'#4a2e23')
 box(707,-30,160,408,'#252024')
 for(let n=0;n<6;n++)box(800+n*48,100+(n%3)*32,43,300,['#592920','#654529','#1e2829'][n%3])
 for(let i=0;i<3;i++)box(540,260+i*40,260,33,['#35251b','#ab6738','#50251b'][i])
 c.beginPath();c.ellipse(27,345,84,133,-.2,0,7);c.fillStyle='#ac3d0d';c.fill()
 c.lineWidth=25;c.strokeStyle='#ae521b';c.beginPath();c.arc(108,337,52,0,6.29);c.stroke()
 box(-35,407,1750,400,grad(400,735,'#c58348','#905532','#563523','#1a171c'))
 c.filter='none'
 let seed=21;const rnd=()=>((seed=seed*16807%2147483647)/2147483647)
 for(let i=0;i<350;i++)box(rnd()*1350-200,428+330*rnd(),rnd()*375,1+rnd()*2,rnd()<.4?'#220d0712':'#e4ab6612')
 for(let i=0;i<28;i++){const x=rnd()*1010,y=120+rnd()*261,r=5+16*rnd();glow(x,y,r*2.4,'#ffa85f65');c.fillStyle='#ffdb9448';c.beginPath();c.arc(x,y,r,0,6.3);c.fill()}
 glow(220,215,235,'#ffb451cd');glow(221,207,119,'#fff2bcf0')
 c.restore()
}

function setup(canvas, choices) {
 const r=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true})
 r.toneMapping=T.NeutralToneMapping;r.toneMappingExposure=.92
 const scene=new T.Scene()
 if(r.extensions.has('EXT_color_buffer_float')||r.extensions.has('EXT_color_buffer_half_float'))scene.environment=studio(r,true)
 scene.environmentIntensity=.49
 scene.add(new T.HemisphereLight(0xfff5ea,0xffd0a1,.72))
 const light=(c,n,x,y,z)=>{const l=new T.DirectionalLight(c,n);l.position.set(x,y,z);scene.add(l);return l}
 const sun=light(0xffd199,3.25,-5,5,-3)
 light(0xe9faff,1.85,4,4,5)
 light(0xcceaff,1.2,1,1,-4)
 r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap
 sun.castShadow=true;sun.shadow.mapSize.set(1024,1024)
 Object.assign(sun.shadow.camera,{left:-3,right:3,bottom:-3,top:3,near:.1,far:18})
 sun.shadow.camera.updateProjectionMatrix()
 sun.shadow.normalBias=.014;sun.shadow.bias=-.00016;sun.shadow.radius=2.7
 const camera=new T.PerspectiveCamera(25,2,.05,60)
 // 縮小画像を撮った後は表示する1台だけを保持。共有する4輪の資源も一度だけ解放する。
 let model, selected
 function renderCar(i,a){
  if (selected !== i) {
    if (model) {
      scene.remove(model)
      const resources = new Set()
      model.traverse(o=>{
        if (!o.isMesh) return
        resources.add(o.geometry)
        resources.add(o.material)
        if (o.material.map) resources.add(o.material.map)
      })
      for (const resource of resources) resource.dispose()
    }
    model = createMachine(i)
    model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}})
    scene.add(model)
    selected = i
  }
  model.rotation.y = a
  r.render(scene,camera)
 }
 // 角度をそろえて比較できる車種サムネイル
 camera.aspect=1.68;camera.updateProjectionMatrix()
 r.setSize(168,100,false)
 camera.position.set(0,2.15,7.2);camera.lookAt(0,.72,0)
 for(let i=MACHINES.length-1;i>=0;i--){
  renderCar(i,-2.24)
  const el=choices.children[i].firstChild
  el.src=canvas.toDataURL();el.hidden=false
 }
 const add=(g,m,y)=>{const o=new T.Mesh(g,m);o.position.y=y;scene.add(o);return o}
 const disc=(size,h,y,color,metalness,roughness)=>{
  const obj=add(new T.CylinderGeometry(size,size,h,144),new T.MeshStandardMaterial({color,metalness,roughness}),y)
  obj.receiveShadow=true;return obj
 }
 disc(2.64,.15,-.105,0x1f2629,.72,.35)
 disc(2.63,.04,-.026,0x7b8589,.82,.32)
 disc(2.60,.016,-.009,0x1a212b,.22,.64)
 const ring=add(new T.TorusGeometry(2.64,.015,8,160).rotateX(-Math.PI/2),new T.MeshBasicMaterial({toneMapped:false}),-.07)
 add(new T.RingGeometry(2.404,2.414,160).rotateX(-Math.PI/2),new T.MeshStandardMaterial({color:0xb3b9bb,roughness:.42,metalness:.61}),0)
 const tick=[]
 for(let i=0;i<120;i++){
  const h=i%5===0?.078:.032
  const a=i*Math.PI/60
  for(const b of [2.48,2.48+h])tick.push(Math.cos(a)*b,.001,b*Math.sin(a))
 }
 const geom=new T.BufferGeometry()
 geom.setAttribute('position',new T.Float32BufferAttribute(tick,3))
 scene.add(new T.LineSegments(geom,new T.LineBasicMaterial({color:0xbac2c5,transparent:true,opacity:.65})))
 const ao=document.createElement('canvas');ao.width=ao.height=128
 const ctx=ao.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64)
 g.addColorStop(0,'#000f');g.addColorStop(.65,'#000b');g.addColorStop(1,'#0000')
 ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
 const shade=add(new T.PlaneGeometry(2.96,4.92).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:new T.CanvasTexture(ao),transparent:true,depthWrite:false}),.003)

 let width, height, ratio
 return (index,angle) => {
   const w = canvas.clientWidth, h = canvas.clientHeight
   if (!w || !h) return
   const dpr = Math.min(2.25, devicePixelRatio*1.45, 1770/w)
   if (width!==w || height!==h || ratio!==dpr) {
     width = w
     height = h
     ratio = dpr
     r.setSize(w*dpr,h*dpr,false)
     camera.aspect = w/h
     camera.updateProjectionMatrix()
     const z = Math.max(7.95,13.5/camera.aspect)
     camera.position.set(0,.43+.244*z,z)
     camera.lookAt(0,.43,0)
   }
   ring.material.color.set(MACHINES[index].color)
   shade.rotation.y = angle
   renderCar(index,angle)
 }
}
