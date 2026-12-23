// 車の塗膜とガラスにだけ、室内の窓と天井の細い反射を加える。
// カメラや車の動きで変化する反射方向を使い、毎フレームの環境マップ再描画を避ける。
import { Vector3 } from 'three'
import { pose, route } from './drive.js'

const reflection = /* glsl */`
  vec3 ray=normalize(reflect(-geometryViewDir,normal)*mat3(viewMatrix));
  float edge=1.-clamp(dot(normal,geometryViewDir),0.,1.);
  float fresnel=.045+.955*pow(edge,4.);
  float light=1.-.85*cover;
  // 前方の夕窓には縦桟。反対側はやや青い細長い天井灯。
  float paneX=ray.x+.005*(worldPoint.x+6.);
  float paneY=ray.y+.0018*worldPoint.z;
  float windowMask=smoothstep(.26,.52,-ray.z)*
    (1.-smoothstep(.55,.72,abs(paneX+.34)))*
    (1.-smoothstep(.18,.29,abs(paneY-.32)));
  float bar=abs(fract((paneX+.12)*3.8)-.5);
  float glow=pow(max(0.,dot(ray,normalize(vec3(-.51,.32,-.82)))),48.);
  float strip=(1.-smoothstep(.018,.085,abs(ray.y-.72+.22*ray.x)))*smoothstep(-.35,.2,ray.x);
  float rim=(1.-smoothstep(.025,.14,abs(ray.y-.36)))*smoothstep(.3,.82,abs(ray.x));
  vec3 roomLight=vec3(1.,.64,.32)*(windowMask*(1.6+5.8*smoothstep(.012,.075,bar))+14.*glow)
    +vec3(.66,.88,1.)*(strip*5.+rim*3.);
  if(sceneKind==1.){
    float skyband=1.-smoothstep(.03,.19,abs(ray.y-.28+.18*ray.z));
    roomLight=vec3(.7,1.,1.16)*(strip*3.8+rim*2.+skyband*2.);
    roomLight+=vec3(1.,.95,.85)*22.*pow(max(0.,dot(ray,normalize(vec3(71.,60.,-48.)))),60.);
  }else if(sceneKind==2.){
    float arc=ray.x+.013*worldPoint.x+.022*worldPoint.z;
    float screen=smoothstep(.33,.5,sin(arc*26.))*smoothstep(.14,.22,ray.y);
    roomLight=mix(vec3(.22,1.25,1.7),vec3(1.6,.55,.17),step(.0,sin(arc*5.2)))*(4.*screen+rim+strip*2.);
  }
  outgoingLight+=light*fresnel*roomLight;
`

const finish = /* glsl */`
  // 上面には天井の光を回し、腰から下は塗装の深い色を残す。
  float height=smoothstep(.3,.92,localPoint.y);
  vec3 lacquer=mix(vec3(.65,.71,.76),vec3(1.08,1.12,1.12),height);
  float pearl=smoothstep(.02,.24,diffuseColor.g-diffuseColor.r);
  outgoingLight*=mix(vec3(.99,.92,.83),lacquer,pearl);
  outgoingLight+=light*pearl*vec3(.008,.17,.21)*edge*height;
  // 光沢の中心でも塗膜の色を少し残し、天井の白帯が夕日に溶けないようにする。
  float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
  outgoingLight*=1./(1.+.29*max(0.,peak-1.1));
  outgoingLight.r*=1.-.32*pearl*smoothstep(.6,2.2,peak);
  // ウイング直下の遮蔽。
  float wing=1.-smoothstep(.52,.72,abs(localPoint.x));
  float occlusion=wing*exp(-dot((localPoint.yz-vec2(.826,1.704))*vec2(9.,6.),
                                 (localPoint.yz-vec2(.826,1.704))*vec2(9.,6.)));
  outgoingLight*=1.-.49*occlusion;
`

const glazing = /* glsl */`
  float h=smoothstep(.95,1.26,localPoint.y);
  vec3 sky=mix(vec3(.003,.007,.012),vec3(.045,.082,.13),h);
  // 弧を描くリアガラスに左右のピラーと空のグラデーションが映る。
  float streak=ray.x+.003*worldPoint.x+.15*ray.y;
  float pane=1.-smoothstep(.02,.115,abs(streak+.29));
  float ceiling=1.-smoothstep(.01,.08,abs(streak-.33));
  float band=1.-smoothstep(.01,.19,abs(ray.z+.28));
  outgoingLight=outgoingLight*.46+sky*(.5+.5*light)+light*(
    vec3(.38,.225,.11)*pane+vec3(.09,.12,.16)*ceiling+vec3(.027,.036,.046)*band);
`

export function carFinish() {
  const bridge=pose(29.5)
  const axis=new Vector3(-Math.sin(bridge.yaw),0,-Math.cos(bridge.yaw))
  const center=new Vector3(bridge.x,0,bridge.z)
  const high={value:1}
  function apply(material,kind) {
    const extra=kind==='paint' ? finish : glazing
    material.customProgramCacheKey=()=> 'finish-v5-'+kind
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{bridgeAxis:{value:axis},bridgeCenter:{value:center},sceneKind:{get value(){return route.stage}},fullFinish:high})
      const points='varying vec3 localPoint; varying vec3 worldPoint;\n'
      shader.vertexShader=points+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        localPoint=position;
        worldPoint=(modelMatrix*vec4(position,1.)).xyz;
      `)
      shader.fragmentShader=points+`
        uniform vec3 bridgeAxis, bridgeCenter;
        uniform float fullFinish,sceneKind;
      `+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 delta=worldPoint-bridgeCenter;
        float cover=(1.-smoothstep(2.,4.55,abs(dot(delta,bridgeAxis))))*
          (1.-smoothstep(7.,9.,abs(dot(delta.xz,vec2(-bridgeAxis.z,bridgeAxis.x)))));
        if(sceneKind!=0.) cover=0.;
        outgoingLight*=mix(vec3(1.),vec3(.49,.61,.76),cover);
        if (fullFinish>.5) {
          ${reflection}
          ${extra}
        }
        #include <opaque_fragment>
      `)
    }
  }
  return {apply,quality:enabled=>{high.value=enabled?1:0}}
}
