import {route} from './drive.js'
import * as T from 'three'

export function createCarShadow() {
  const uniforms = {
    ray: { value: new T.Vector2(1.1, 1.35) },
    sun: { value: 0 },
    contact: { value: 0 },
    brake: { value: false },
  }
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, premultipliedAlpha: true,
    vertexShader: `
      uniform vec2 ray;
      varying vec2 p;
      void main() {
        // 車体の座標系のまま光が届く側だけ広げ、反射用に後方を残す。
        p = position.xz;
        p += sign(p) * max(vec2(0.), sign(p) * ray * 1.4 - vec2(.35, .48));
        if (p.y > 0.) p.y = max(p.y, 3.45);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, 0., p.y, 1.);
      }
    `,
    fragmentShader: `
      uniform vec2 ray;
      uniform float sun, contact;
      uniform bool brake;
      varying vec2 p;

      float roundedBox(vec2 point, vec2 halfSize, float radius) {
        vec2 d = abs(point) - halfSize + radius;
        return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - radius;
      }

      // 角丸の断面を上下端から地面へ投影。光線に平行な二辺で外接矩形の角を落とす。
      float silhouette(vec2 point, vec2 halfSize, float low, float high, float radius) {
        vec2 mid = point - ray * (.5 * (low + high));
        vec2 span = halfSize + abs(ray) * (.5 * (high - low));
        vec2 side = normalize(vec2(ray.y, -ray.x));
        float edge = abs(dot(mid, side)) - dot(halfSize - radius, abs(side)) - radius;
        return max(roundedBox(mid, span, radius), edge);
      }

      void main() {
        float body = silhouette(p, vec2(.84, 1.81), .22, .73, .21);
        float roof = silhouette(p - vec2(0., .05), vec2(.64, .68), .78, 1.35, .23);
        float wing = roundedBox(p - ray * .97 - vec2(0., 1.59), vec2(.61, .14), .09);
        float shadow = max(1. - smoothstep(-.13, .19, body),
                           1. - smoothstep(-.23, .29, min(roof, wing)));

        // 前後でトレッドが違う。左右は対称なので近い一輪だけを調べる。
        vec2 axle = p.y < 0. ? vec2(.786, -1.14) : vec2(.855, 1.24);
        vec2 tire = vec2(abs(p.x), p.y) - axle;
        float rubber = roundedBox(tire, vec2(.17, .235), .105);
        float floorPan = roundedBox(p, vec2(.82, 1.78), .23);
        float light = 1. - sun * shadow;
        light *= 1. - contact * (1. - smoothstep(-.23, .46, floorPan));
        light *= smoothstep(-.13, .21, rubber);

        // 乗算する影と加算する制動灯の光を一度の合成で描く。C画質では線形色。
        vec3 reflection = vec3(0.);
        if (brake) {
          vec2 d = (vec2(abs(p.x), p.y) - vec2(.57, 2.24)) / vec2(.41, .94);
          reflection = vec3(.042, .002, .0003) * (1. - smoothstep(0., 1., length(d)));
        }
        gl_FragColor = vec4(reflection, 1. - light);
      }
    `,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(3, 4.8).rotateX(-Math.PI / 2), material)
  mesh.position.y = .017
  mesh.renderOrder = -1
  mesh.userData.update = (yaw, shade, braking, film) => {
    // 太陽 (-66, 60, -81) からの光が高さ1だけ下がる間の移動を車の向きに逆回転。
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const x=route.stage===1?-71:66,z=route.stage===1?48:81
    uniforms.ray.value.set((x*c-z*s)/60,(x*s+z*c)/60)
    uniforms.sun.value = (film ? .54 : .34) * (1 - shade)
    uniforms.contact.value = (film ? .84 : .65) * (1 - .22 * shade)
    uniforms.brake.value = film && braking
  }
  return mesh
}
