import {Color, Vector2, MathUtils} from 'three'

// 車軸を原点とした座標で、接地面に斜め溝、外周に回転の目印を描く。
// 高速では繰り返す溝を均し、周期の長い反射と帯を残して逆回転や点滅を抑える。
const pattern = /* glsl */`
  if (vTyre.w > .5) {
    float r = length(vTyre.yz);
    if (r > .64) {
      float shoulder = abs(vTyre.x);
      float turn = atan(vTyre.y, vTyre.z) / 6.2831853;
      float lane = abs(fract(turn * 13. + shoulder * .56) - .5);
      float groove = (1. - smoothstep(.045,.17,lane)) * (1. - wheelBlur);
      float lip = smoothstep(.10,.18,lane)*(1.-smoothstep(.18,.29,lane))*(1.-wheelBlur);
      float rubber = smoothstep(.88,.96,r);
      float sweep = .5 + .5 * vTyre.z / r;
      float gleam = pow(sweep,4.);
      // 細かな溝が見分けられない速度でも、斜めに横切る幅広い反射を残す。
      float streak = .5 + .5 * cos(6.2831853*turn + shoulder*.95);
      float sheen = smoothstep(.78,1.,streak);
      vec3 base = vec3(.037,.041,.052);
      base *= 1. + rubber * (.65*lip - .85*groove + .35*gleam + 1.22*wheelBlur*sheen);
      float band = smoothstep(.69,.73,r)*(1.-smoothstep(.80,.84,r));
      float arc = smoothstep(.87-.48*wheelBlur,.94,sweep);
      float paint = band*(.15 + .84*arc);
      // 非対称な肩のマークは真後ろからも見える。加速につれ流れる短い帯に変わる。
      float mark = smoothstep(.51,.69,shoulder) * smoothstep(.82,.89,r);
      float trail = smoothstep(.95-.27*wheelBlur,.997,sweep);
      paint += mark * trail * mix(.78,.33,wheelBlur);
      diffuseColor.rgb = mix(base, wheelPaint, paint);
      // フェンダーの影でも路面からの照り返しでゴムの模様を読めるようにする。
      totalEmissiveRadiance += .46 * base + .15 * paint * wheelPaint;
    }
  }
`

// ライバルの車輪はボディと同一メッシュ。車軸のある頂点だけを回し、
// フェンダーや車体に影響を与えず、描画命令も増やさない。
const rotate = /* glsl */`
  if (wheelAxle != 0.) {
    vec2 center = vec2(wheelRadius, wheelAxle);
    vec2 local = position.yz - center;
    mat2 spin = mat2(wheelSpin.x,wheelSpin.y,-wheelSpin.y,wheelSpin.x);
    transformed.yz = center + spin * local;
    vTyre = vec4((abs(position.x)-.847)/.17,local/wheelRadius,1.);
  } else vTyre = vec4(0.);
`

export function tyreFinish(material, radius, accent, rival=false) {
  const blur={value:0}
  const spin=new Vector2(1,0)
  const paint=new Color(accent)
  const previous=material.onBeforeCompile
  material.customProgramCacheKey=()=>rival ? 'race-wheels-v9' : 'tyres-v9'
  material.onBeforeCompile=(shader,renderer)=>{
    previous.call(material,shader,renderer)
    Object.assign(shader.uniforms,{
      wheelPaint:{value:paint}, wheelRadius:{value:radius}, wheelBlur:blur, wheelSpin:{value:spin},
    })
    const axis=rival ? 'attribute float wheelAxle; uniform vec2 wheelSpin;' : ''
    shader.vertexShader='varying vec4 vTyre; uniform float wheelRadius; '+axis+'\n'+shader.vertexShader
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n'+(rival ? rotate : 'vTyre=vec4(position.x/.155,position.yz/wheelRadius,1.);'))
    if (rival) shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      if (wheelAxle != 0.) objectNormal.yz = mat2(wheelSpin.x,wheelSpin.y,-wheelSpin.y,wheelSpin.x)*objectNormal.yz;
    `)
    shader.fragmentShader='varying vec4 vTyre; uniform vec3 wheelPaint; uniform float wheelBlur;\n'+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+pattern)
  }
  return (speed,distance)=>{
    blur.value=MathUtils.smoothstep(speed,3,13)
    if (rival) {
      const angle=-distance/radius
      spin.set(Math.cos(angle),Math.sin(angle))
    }
  }
}
