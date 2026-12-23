import {compactStatic} from './scenery.js'
import {createProps} from './props.js'
import {createRivals} from './rival-view.js'
import { createCarShadow } from './car-shadow.js'
import { buildLens } from './lens.js'
import * as T from 'three'
import { route, LENGTH, pose, chase, REVERSE_START } from './drive.js'
import { createDriftEffects } from './drift-effects.js'
import { prepareGrid } from './grid-prep.js'
import { createSkids } from './skid.js'
import { createMachine } from './fleet.js'
import { MACHINES } from './machines.js'
import { createTourWorld } from './tour-world.js'
import { createGhost } from './ghost.js'
import { createRoad } from './road.js'
import { createWorld } from './world.js'

// 夕窓、天井の細長い反射、反対側の青い光。外部の環境画像を使わない。
export function studio(renderer, high, stage = 0) {
  const w = high ? 512 : 256, h = w / 2
  const data = new Uint16Array(w * h * 4)
  for (let j = 0; j < h; j++) {
    const v = (j + .5) / h
    for (let i = 0; i < w; i++) {
      const u = (i + .5) / w
      const side = v > .52 && v < .78
      const window = side && u > .04 && u < .32 && (!high || (u * 21) % 1 > .065)
      const strip = (v > .78 && v < .82 && u < .65) || (side && u > .9 && u < .95)
      const glow = (stage ? 0 : 24) * Math.exp(-1000 * ((u-.21)**2 + (v-.56)**2))
      const values = window ? [4.5, 3.2, 2.1] : strip ? [2, 2.5, 3] :
        v > .5 ? [.38,.45,.56] : [.14,.09,.07]
      // 車体の曲面に映す周囲の明暗。広い空と、通り沿いの窓では光の幅が違う。
      if(stage===1){
        const sky=Math.min(1,Math.max(0,(v-.46)*4))
        const cloud=Math.exp(-(((v-.585+.015*Math.sin(83*u))*19)**2)/2)
        const horizon=Math.exp(-Math.abs(v-.505)*50)
        const tree=(u>.46&&u<.92&&v>.45&&v<.6+.047*Math.sin(u*51))?.14:1
        const bright=Math.exp(-Math.abs(u-.40)*85-Math.abs(v-.68)*90)*80
        values[0]=(.13+.58*sky+cloud*.42+horizon*2.3)*tree+bright
        values[1]=(.21+1.12*sky+cloud*.44+horizon*2.1)*tree+bright
        values[2]=(.22+1.35*sky+cloud*.37+horizon*2.1)*tree+bright*.9
      }
      if(stage===2){
        const x=u*39,y=v*19
        const frame=v>.51 && v<.78+.062*Math.sin(39*u) && x%1<.68 && y%1<.56
        const lamps=[[1.1,4.9,8.6],[9,3.1,.8],[6.2,1.1,4.5],[5,2.1,1.05]]
        const color=lamps[Math.floor(x/3)%4]
        const strip=v>.78&&v<.8&&u*5%1<.67
        const strength=strip ? 1.8 : frame ? Math.pow(.57+.43*Math.cos(88*Math.floor(x)+7*Math.floor(y)),2) : .0
        for(let n=0;n<3;n++) values[n]=[.068,.092,.23][n]+strength*color[n]
      }
      const k = 4 * (j*w+i)
      data[k] = T.DataUtils.toHalfFloat(values[0] + glow)
      data[k+1] = T.DataUtils.toHalfFloat(values[1] + glow * .6)
      data[k+2] = T.DataUtils.toHalfFloat(values[2] + glow * .25)
      data[k+3] = 15360
    }
  }
  const tex = new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.needsUpdate = true
  const generator = new T.PMREMGenerator(renderer)
  const env = generator.fromEquirectangular(tex)
  tex.dispose()
  generator.dispose()
  return env.texture
}

// コースの切り替えで、共有された材質・テクスチャも一度ずつ解放する。
function release(root) {
  const resources = new Set()
  root.traverse(object => {
    if (object.isInstancedMesh) resources.add(object)
    if (object.geometry) resources.add(object.geometry)
    if (!object.material) return
    for (const material of [object.material].flat()) {
      if (resources.has(material)) continue
      resources.add(material)
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value)
    }
  })
  root.removeFromParent()
  for (const resource of resources) resource.dispose()
}

// 世界の位置は順走を基準に固定する。石橋の逆走は異なる発進位置を持つ。
function forward(s,side=0) {
  if (!route.reverse) return pose(s,side)
  const p = pose(REVERSE_START - s,-side)
  return {...p,yaw:p.yaw-Math.PI}
}

export function sceneView(canvas) {
  const gl = canvas.getContext('webgl2', { antialias:true, alpha:false })
  if (!gl) throw new Error('WebGL 2 を使用できません')
  const renderer = new T.WebGLRenderer({ canvas, context:gl, antialias:true })
  renderer.toneMapping = T.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  // 画面下端の路面は奥行き約4.63、縁石の頂部は約4.52。そこまで残し、手前の標識や枝は除く。
  const hero = new T.PerspectiveCamera(31,1,.4,390)
  const camera = new T.PerspectiveCamera(49,1,4.5,390)
  const lens = buildLens(renderer)
  let film = false
  const envs = new Map()
  const sun = new T.DirectionalLight(0xffdcaa,3.45)
  sun.castShadow = true
  sun.shadow.bias = -.00013
  sun.shadow.normalBias = .048
  const sky = new T.HemisphereLight(0xc3dcff,0xb39989,1.02)
  const cars = MACHINES.map((_,index)=>{
    const model=createMachine(index)
    model.visible=index===0
    model.traverse(o=>{o.castShadow=false})
    return model
  })
  let car=cars[0]
  function selectCar(index) {
    car.visible=false
    car=cars[index]
    car.visible=true
    car.add(contact)
  }
  const skids = createSkids()
  const updateRivals = createRivals(scene)
  const updateGhost = createGhost(scene)
  const effects = createDriftEffects()
  scene.add(skids.mesh,effects.smoke,effects.lights)
  const props=createProps()
  scene.add(props)
  let road,world,highQuality=true
  const contact = createCarShadow()
  car.add(contact)
  const surfaces = new Set()
  for (const model of cars) model.traverse(child => {
    if (child.material?.isMeshStandardMaterial) surfaces.add(child.material)
  })
  scene.add(sun,sun.target,sky,...cars)
  const rim = new T.DirectionalLight(0xffd7b0,.39)
  rim.position.set(-6,4,6)
  scene.add(rim)
  function stageLighting(stage) {
    const night = stage===2, coast = stage===1
    scene.userData.stage=stage
    scene.background = new T.Color([0xffca97,0xb3edff,0x151a46][stage])
    scene.fog = new T.FogExp2([0xf4ae70,0x94c4e5,0x201938][stage],night ? .010 : coast ? .0039 : .0049)
    sky.color.set([0xc3dcff,0xbbeaff,0x888eff][stage])
    sky.groundColor.set([0xb39989,0xffddaf,0xff996a][stage])
    sky.intensity=night ? .78 : coast ? .93 : .84
    rim.color.set(night ? 0xff649a : coast ? 0xcbf5ff : 0xffd7b0)
    rim.intensity=night ? .78 : .29
    sun.color.set([0xffd39a,0xfff7e9,0x9ebaff][stage])
    sun.intensity=night ? 1.23 : coast ? 3.68 : 3.93
    // 車の疑似影と向きを合わせたまま、各コースを囲む平行投影の範囲だけ切り替える。
    sun.target.position.set(...[[-50,0,0],[96,0,-22],[70,0,-65]][stage])
    sun.position.set(coast ? 71 : -66,60,coast ? -48 : -81).multiplyScalar(stage ? 2.3 : 1.8).add(sun.target.position)
    Object.assign(sun.shadow.camera,stage
      ? {left:-235,right:235,bottom:-120,top:135,near:20,far:560}
      : {left:-145,right:165,bottom:-65,top:67,near:75,far:340})
    sun.shadow.camera.updateProjectionMatrix()
    renderer.toneMappingExposure = night ? 1.14 : 1.06
    scene.environmentIntensity = night ? .29 : coast ? .35 : .31
  }
  function rebuild() {
    if (road) {
      release(road)
      release(world)
    }
    stageLighting(route.stage)
    road = createRoad(pose)
    world = route.stage ? createTourWorld(forward) : createWorld(forward,lens!==null)
    world.userData.setQuality?.(highQuality)
    scene.add(road,world)
    world.traverse(mesh=>{
      if(route.stage || mesh.userData.fixedScenery)compactStatic(mesh,renderer.shadowMap)
    })
    if(envs.size) reflect(highQuality)
  }
  rebuild()
  function reflect(high) {
    const key=route.stage*2+Number(high)
    if(!envs.has(key)) envs.set(key,lens ? studio(renderer,high,route.stage) : null)
    scene.environment=envs.get(key)
    for(const material of surfaces) material.envMap=scene.environment
  }
  function quality(high) {
    highQuality = high
    film = high && lens !== null
    if (!film) lens?.release()
    sun.shadow.radius = film ? 2.1 : 1
    // 環境マップの事前描画にも半精度の描画面が必要。
    reflect(high)
    for(const model of cars) model.userData.quality(film)
    world.userData.setQuality?.(high)
    const pixels = Math.min(renderer.capabilities.maxTextureSize,film?4096:1024)
    sun.shadow.mapSize.set(pixels,pixels)
    sun.shadow.map?.dispose()
    sun.shadow.map = null
    renderer.shadowMap.needsUpdate = true
  }
  function resize() {
    const aspect = canvas.clientWidth / canvas.clientHeight
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    const height = Math.min(720, Math.round(2048/aspect))
    renderer.setSize(Math.round(height * aspect),height,false)
    return gl.drawingBufferWidth + ' × ' + gl.drawingBufferHeight
  }
  const prepared = new Set()
  let wide = false, activeRoute = route
  function render(position) {
    if (wide !== Boolean(position.total) || activeRoute!==route) {
      if (activeRoute.stage!==route.stage) rebuild()
      activeRoute=route
      wide = Boolean(position.total)
      road.userData.setWide(wide)
      road.traverse(mesh=>compactStatic(mesh,renderer.shadowMap))
      world.userData.setWide?.(wide)
      renderer.shadowMap.needsUpdate = true
    }
    if (position.home && route.stage) {
      const view = route.stage===1 ? -67 : 252
      position={...position,s:route.reverse ? -view : view}
    }
    const {s,side,steer,heading=0,cameraHeading=heading,braking=false,
      speed=0,distance=s,slip=0,tracks=[],drifting=false} = position
    const p = pose(s,side)
    const lift=position.items?.lift??0
    car.position.set(p.x,lift,p.z)
    contact.position.y=.017-lift
    const behind = chase(s,side,cameraHeading)
    const yaw=p.yaw+(route.reverse ? Math.PI : 0)+(route.stage===1 ? .55 : 0)
    car.rotation.y = position.home ? yaw-2.24 : p.yaw - heading - slip
    updateGhost(position,position.ghost)
    updateRivals(position,position.rivals)
    // 壁に沿う時の姿勢差を、コーナリングの傾きに二重に加えない。
    const lean = drifting ? slip : steer*Math.min(1,speed/16)*.24
    car.userData.update(distance,steer,braking,lean,speed)
    skids.update(tracks,distance)
    const shade = route.stage ? 0 : 1 - T.MathUtils.smoothstep(Math.abs(s % LENGTH - route.bridge),1.4,3.5)
    for (const material of surfaces) material.envMapIntensity = (film ? .74 : .5) * (1 - .68*shade)
    contact.userData.update(car.rotation.y,shade,braking,film)
    if(lift){
      contact.material.uniforms.contact.value/=1+lift*1.7
      contact.material.uniforms.sun.value/=1+lift*.6
    }
    camera.position.set(behind.x,2.69+.37*lift,behind.z)
    camera.rotation.set(-.13,behind.yaw,0,'YXZ')
    if(position.coasting){
      const pan=position.coasting
      camera.position.y+=.62*pan
      camera.rotation.x-=.065*pan
    }
    props.userData.update(position)
    effects.update(position,car,camera,film)
    // ホームだけ投影の中心を左にずらし、走行中の画角と追従位置を保つ。
    if(position.home) {
      const z=Math.max(8.8,19.6/camera.aspect)
      hero.position.set(p.x+z*Math.sin(yaw),.7+z*.2,p.z+z*Math.cos(yaw))
      hero.rotation.set(route.stage ? -.132 : -.16,yaw,0,'YXZ')
      const w=canvas.width,h=canvas.height
      hero.setViewOffset(w,h,.262*w,0,w,h)
    }
    const active=position.home ? hero : camera
    world.userData.follow?.(active,position.time,renderer.shadowMap.needsUpdate)
    if (!position.home && position.items && position.time === 0) {
      const key = route.stage * 4 + Number(film) * 2 + Number(wide)
      if (!prepared.has(key)) {
        const cleanup = prepareGrid(scene,camera,props,skids,effects)
        try {
          draw(active)
          prepared.add(key)
        } finally {
          cleanup()
        }
        return
      }
    }
    draw(active)
  }
  function draw(active) {
    if (film) lens.draw(scene,active,world.userData.sea)
    else {
      world.userData.sea?.material.uniforms.reflectSize.value.set(0,0)
      renderer.render(scene,active)
    }
  }
  return {selectCar,quality,resize,render, supportsFilm:lens !== null}
}
