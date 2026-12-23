import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'
export function buildLens(renderer) {
 const gl = renderer.getContext()
 // 半精度の描画面を使えない端末では、初めから軽量側に切り替える。
 if (!renderer.extensions.has('EXT_color_buffer_float') &&
     !renderer.extensions.has('EXT_color_buffer_half_float')) return null
 const counts = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)
 const samples = Array.from(counts || []).find(n => n <= 4) || 0
 const target = new T.WebGLRenderTarget(1,1,{
   type:T.HalfFloatType, samples, depthTexture:new T.DepthTexture(1,1)
 })
 // 濡れた街路は水平方向の反射面として扱う。下側の仮想カメラで窓や自車まで描画。
 const mirror=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true})
 const reflected=new T.PerspectiveCamera()
 const clipping=[new T.Plane(new T.Vector3(0,1,0),-.055)]
 const resolution = new T.Vector2()
 const sun=new T.Vector3()
 const planes=new T.Vector2()
 const material=new T.ShaderMaterial({
   depthTest:false,depthWrite:false,
   uniforms:{reverseView:{value:mirror.texture},heading:{value:0},eye:{value:new T.Vector3()},mood:{value:0},road:{value:new T.Vector3()},planes:{value:planes},scale:{value:resolution},picture:{value:target.texture},zBuffer:{value:target.depthTexture},sunPos:{value:sun}},
   vertexShader:'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:`
   varying vec2 coord;
   uniform sampler2D picture,zBuffer,reverseView;
   uniform float heading; uniform vec3 eye;
   uniform vec3 sunPos,road;
   uniform float mood;
   uniform vec2 scale,planes;
   float depth(vec2 p){float d=texture2D(zBuffer,p).r;return planes.x*planes.y/mix(planes.y,planes.x,d);}
   float grain(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
   float hash12(vec2 p){
     vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
     q+=dot(q,q.yzx+33.33);
     return fract((q.x+q.y)*q.z);
   }
   float islandNoise(vec2 p){
     vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
     return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),
                mix(hash12(i+vec2(0,1)),hash12(i+1.),f.x),f.y);
   }
   vec3 wetStone(vec2 uv,float z,vec3 base) {
     float slope=(uv.y-.5)*road.z;
     vec2 local=vec2((uv.x-.5)*road.z*scale.x/scale.y,-road.y-slope*road.x)*z;
     float a=cos(heading), b=sin(heading);
     vec2 xz=eye.xz+mat2(a,-b,b,a)*local;
     float cracks=islandNoise(xz*vec2(2.,7.));
     float island=.55*islandNoise(xz*.59)+.29*islandNoise(xz*1.62)+.1*cracks+.06*islandNoise(xz*13.);
     float puddle=smoothstep(.42,.64,island);
     float grit=islandNoise(xz*35.)-.5;
     vec2 warp=vec2(grit,(cracks-.5)*.81+grit*.84)*vec2(.003,.018)*(1.1-puddle);
     vec2 p=vec2(uv.x,1.-uv.y)+warp;
     float level=max(0.,mix(2.15,.38,puddle)+.55*grit+log2(.56/.7));
     vec3 reflected=textureLod(reverseView,p,level).rgb*.32;
     for(int i=1;i<=3;i++){
       vec2 shift=vec2(0.,float(i*i)*.0028*(1.2-puddle));
       float w=i==1?.18:i==2?.105:.055;
       reflected+=w*(textureLod(reverseView,p+shift,level+.48).rgb+textureLod(reverseView,p-shift,level+.48).rgb);
     }
     float fresnel=pow(1.-min(1.,eye.y/z),4.);
     float wet=(.12+fresnel*.19)*(.66+.84*puddle+grit*.42);
     float shadow=smoothstep(.001,.036,dot(base,vec3(.27,.61,.12)));
     return base*(1.-.32*puddle)+min(reflected,vec3(6.))*wet*mix(.42,1.,shadow);
   }
   // 画面全体を元の解像度で合成する。遠景で効果が消える陰影の深度参照は省く。
   const int taps=16;
   void main(){
     vec2 uv=coord;
     float z=depth(uv);
     float noise=grain(gl_FragCoord.xy);
     vec3 raw=texture2D(picture,uv).rgb;
     float phi=noise*6.283;
     vec2 rot=vec2(cos(phi),sin(phi));
     float ao=0.;
     vec3 bloom=vec3(0.);
     vec3 soft=vec3(0.);
     float sum=0.;
     float blur=.1+(mood==1.?1.05:mood==2.?1.75:2.45)*smoothstep(33.,122.,z);
     for(int i=0;i<taps;i++){
       float f=(float(i)+.5)/float(taps);
       rot=mat2(-.73737,-.67549,.67549,-.73737)*rot;
       vec2 d=rot*sqrt(f)/scale;
       // 対向するサンプルの傾斜を相殺し、平面の黒ずみを抑える。
       if(z<89.) {
         vec2 a=d*(2.+min(48.,615./z))*sqrt(f);
         float za=depth(uv+a),zb=depth(uv-a);
         vec2 dist=(z-vec2(za,zb))/z;
         vec2 slope=dist*100./(length(a*scale)+.3);
         vec2 fade=1.-smoothstep(vec2(.02),vec2(.26),abs(dist));
         ao+=dot(clamp(slope*3.,-1.,1.)*fade,vec2(.5));
       }
       vec2 delta=d*blur;
       if (blur > .18) {
         float weight=smoothstep(-.49,-.26,(depth(uv+delta)-z)/z);
         soft+=texture2D(picture,uv+delta).rgb*weight;
         sum+=weight;
       }
       vec3 l=texture2D(picture,uv+d*24.*f).rgb;
       bloom+=max(l-vec3(.73,.67,.64),vec3(0.));
     }
     vec3 col=mix(raw,soft/max(sum,.1),smoothstep(.18,1.2,blur));
     float shade=clamp(ao/float(taps)-.012,0.,.37)*(1.-smoothstep(51.,89.,z));
     col*=1.-vec3(1.95,1.84,1.68)*shade;
     // 近い車体と標識の輪郭を保ちながら発光体と道路の粗い反射を重ねる。
     if(mood==2. && road.z>0. && z<78.){
       float height=abs(((uv.y-.5)*road.z*road.y-road.x)*z+eye.y);
       if(height<.032){
         float wet=(1.-smoothstep(.012,.032,height))*(1.-smoothstep(46.,78.,z));
         col=mix(col,wetStone(uv,z,col),wet);
       }
     }
     col+=min(bloom/float(taps),vec3(1.3))*(mood==2.?.254:.155);
     vec2 r=(uv-sunPos.xy)*vec2(scale.x/scale.y,1.);
     float rad=length(r);
     float glow=1.05*exp(-rad*17.)+.19*exp(-rad*5.)+.09*exp(-abs(r.y)*65.-abs(r.x)*6.);
     col+=vec3(1.,.51,.185)*glow*sunPos.z*(.27+.73*smoothstep(7.,28.,z));
     if(mood==0.) {
       // 窓からの光は実際の深度に沿って遮る。
       if(sunPos.z>.5 && rad<.94){
         float visibility=0.;
         for(int i=0;i<12;i++){
           vec2 pt=mix(uv,sunPos.xy,(float(i)+noise)*.068);
           visibility+=smoothstep(46.,94.,depth(clamp(pt,vec2(0.),vec2(1.))));
         }
         col+=vec3(1.,.61,.27)*.022*visibility*exp(-rad*4.6)*smoothstep(3.,29.,z);
       }
       col+=vec3(.03,.016,.011)*smoothstep(36.,88.,z);
       col*=vec3(1.025,.98,.93);
     } else if(mood==1.) {
       float l=dot(col,vec3(.2126,.7152,.0722));
       col=mix(vec3(l),col,.865)*vec3(1.03,1.,.97);
       col=mix(col,vec3(.59,.73,.89),.115*smoothstep(36.,155.,z));
       col+=vec3(.003,.009,.015)*exp(-l*8.);
     } else {
       col=col*vec3(.96,.98,1.)+vec3(.005,.008,.015)*smoothstep(12.,90.,z);
     }
     col=pow(max(col,vec3(.0001)),vec3(1.035,1.043,1.05));
     col+=vec3(.001,.002,.006);
     col*=1.-.57*dot(uv-.5,uv-.5);
     gl_FragColor=vec4(col,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
     gl_FragColor.rgb+=(noise-.5)*.005;
   }`
 })
 const quad=new FullScreenQuad(material)
 function reflect(scene,camera,y,water) {
   reflected.copy(camera)
   reflected.position.y=2*y-camera.position.y
   reflected.rotation.x=-camera.rotation.x
   reflected.near=1
   reflected.updateProjectionMatrix()
   // 混ざった反射は元の大きさを保つよう、参照するミップ段も合わせる。
   const factor=water ? .47 : .56
   mirror.setSize(Math.ceil(resolution.x*factor),Math.ceil(resolution.y*factor))
   clipping[0].constant=-y-.055
   const original=renderer.clippingPlanes
   try {
     if(water)water.visible=false
     renderer.clippingPlanes=clipping
     renderer.setRenderTarget(mirror)
     renderer.render(scene,reflected)
   } finally {
     if(water)water.visible=true
     renderer.clippingPlanes=original
     renderer.setRenderTarget(null)
   }
 }
 function draw(scene,camera,water){
   planes.set(camera.near,camera.far)
   renderer.getDrawingBufferSize(resolution)
   target.setSize(resolution.x,resolution.y)
   if(water){
     reflect(scene,camera,water.position.y,water)
     water.material.uniforms.reflectedSky.value=mirror.texture
     water.material.uniforms.reflectSize.value.copy(resolution)
   }
   renderer.setRenderTarget(target)
   renderer.render(scene,camera)
   sun.set(-42,7.15,-94).project(camera).multiplyScalar(.5).addScalar(.5)
   sun.z = !scene.userData.stage && sun.z < 1 && sun.z > 0 ? 1 : 0
   material.uniforms.mood.value=scene.userData.stage
   const tilt=-camera.rotation.x
   const night=scene.userData.stage===2 && !camera.view?.enabled
   if(night) {
     material.uniforms.eye.value.copy(camera.position)
     material.uniforms.heading.value=camera.rotation.y
     reflect(scene,camera,0)
   }
   material.uniforms.road.value.set(Math.sin(tilt),Math.cos(tilt),night ? 2/camera.projectionMatrix.elements[5] : 0)
   renderer.setRenderTarget(null)
   quad.render(renderer)
 }
 return {draw,release:()=>{target.dispose();mirror.dispose()}}
}
