import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { route, LENGTH as FINISH, RACE_EXTRA } from './drive.js';
import { gridSide } from './race.js';

const START = 0;

const WIDTH = 12;

// 直線は両端を結ぶだけにし、石橋の陰影と曲線部分だけ細かく刻む。
const details = new WeakMap();
function samples() {
  if (!details.has(route)) {
    details.set(route,route.stage ? route.bends : [...route.bends, {s:route.bridge - 5, end:route.bridge + 5}].sort((a,b)=>a.s-b.s));
  }
  return details.get(route);
}
function sampleRoad(from, to) {
  const stations = [from];
  for (const part of samples()) {
    if (part.end <= from || part.s >= to) continue;
    const start = Math.max(stations.at(-1), part.s);
    if (start > stations.at(-1)) stations.push(start);
    const finish = Math.min(to, part.end);
    const steps = Math.ceil((finish - start) / (route.stage ? .65 : .4));
    for (let i = 1; i <= steps; i++) stations.push(THREE.MathUtils.lerp(start, finish, i / steps));
  }
  if (stations.at(-1) < to) stations.push(to);
  return stations;
}

// 細かな砂粒と粗い色むら。画質の比較で模様が変わらないようにする。
function grain(rock = false) {
  let seed = 734;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const size = rock ? 512 : 1024;
  const data = new Uint8ClampedArray(size * size * 4);
  const noise = n => {
    const values = Float32Array.from({length:n*n}, rand);
    const at = (x,y) => values[(y % n) * n + x % n];
    return (u,v) => {
      const x = Math.floor(u*n), y = Math.floor(v*n);
      const f = u*n-x, g = v*n-y;
      return ((1-f)*at(x,y)+f*at(x+1,y))*(1-g)+((1-f)*at(x,y+1)+f*at(x+1,y+1))*g;
    };
  };
  const a=noise(9), b=noise(27), c=noise(81), d=noise(243);
  for(let y=0; y<size; y++) {
    const v=y/size, angle=v*Math.PI*2;
    const offset=0.36*Math.sin(angle)+0.15*Math.cos(angle*2);
    for(let x=0; x<size; x++) {
      const u=x/size, t=(y*size+x)*4;
      const n=a(u,v)*.34+b(u,v)*.26+c(u,v)*.23+d(u,v)*.17;
      const pit=rand();
      let value, moss=0;
      if (rock) {
        value=181+(n-.5)*445+(rand()-.5)*89-(pit<.07?95:0);
        moss=THREE.MathUtils.smoothstep(a(u,v)*.6+b(u,v)*.4,.61,.87);
      } else {
        const lane=(u-.5)*WIDTH;
        const dist=Math.abs(Math.abs(lane-offset)-.81);
        const drag=Math.max(0,1-dist*5.7)*(.48+.52*Math.sin(angle+.7))
          *(.74+.26*Math.cos(dist*193));
        const pass=Math.max(0,1-Math.abs(Math.abs(lane+.61-.14*Math.cos(angle))-.79)*6.5);
        const chips=Math.pow(Math.max(0,c(u,v)*.69+d(u,v)*.31-.42),2);
        value=(150+(n-.5)*168+(rand()-.5)*119+(pit<.11?-86:pit>.91?82:0)+185*chips)*(1-.36*drag-.15*pass);
      }
      data[t]=value*(1-.4*moss); data[t+1]=value*(1-.23*moss);
      data[t+2]=value*(1-.67*moss); data[t+3]=255;
    }
  }
  const map = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// 同じ材質の固定部品は頂点に色を持たせて一度で描く。
function batch(parent, options, castShadow = true) {
  const parts = [];
  function add(geometry, color) {
    // 路面と柵の帯は隣の面と頂点を共有したままにする。
    if (color !== undefined) {
      if (geometry.index) geometry = geometry.toNonIndexed();
      const rgb = new THREE.Color(color);
      const values = new Float32Array(geometry.attributes.position.count * 3);
      for (let i = 0; i < values.length; i += 3) rgb.toArray(values, i);
      geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
    }
    parts.push(geometry);
  }
  function finish(placements, limit = Infinity) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, ...options });
    const geometry = mergeGeometries(parts);
    // 支柱など走路順の部品だけを短い区間へ分ける。材質と形状は全区間で共有。
    if (!placements) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      parent.add(mesh);
    } else {
      for (let start = 0; start < placements.length; start += limit) {
        const n = Math.min(limit, placements.length - start);
        const mesh = new THREE.InstancedMesh(geometry, material, n);
        for (let i = 0; i < n; i++) mesh.setMatrixAt(i, placements[start + i]);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        parent.add(mesh);
      }
    }
    return material;
  }
  return { add, finish };
}

// 横断面をコースに沿ってつなぐ。トンネル内では白線や縁石も一緒に暗くする。
function strip(pose, profile, from = START, to = FINISH) {
  const positions = [], colors = [], uv = [], index = [];
  const n = profile.length;
  const grainScale = Math.round(FINISH / 12) / FINISH;
  const stations = sampleRoad(from, to);
  const count = stations.length - 1;
  for (let i = 0; i <= count; i++) {
    const s = stations[i];
    for (let k = 0; k < n; k++) {
      const [x, y, color] = profile[k];
      const p = pose(s, x);
      const edge = Math.abs(s - route.bridge + (route.reverse ? -.5 : .5) - x * 0.12);
      const light = route.stage ? 1 : 0.32 + 0.68 * THREE.MathUtils.smoothstep(edge, 1.6, 3.1);
      positions.push(p.x, y, p.z);
      colors.push(...new THREE.Color(color).multiplyScalar(light).toArray());
      uv.push(x / WIDTH + .5, s * grainScale);
      const a = i * n + k;
      if (i < count && k < n - 1) index.push(a, a + 1, a + n, a + n, a + 1, a + n + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function pavement(root, pose, map, extra) {
  const night = route.stage === 2;
  const curbCount = Math.round(FINISH / 4) * 2;
  const asphalt = batch(root, { map, bumpMap: map, bumpScale: 0.035, roughness: night ? 0.33 : 0.72 }, false);
  const half = [[0.6, 0x45485a], [0.72, 0x50515f], [0.9, 0x525160],
    [1.0, 0x585767], [5.35 + extra, 0x545565], [5.69 + extra, 0x54525a], [WIDTH / 2 + extra, 0x55545a]];
  for (const stop of half) {
    if (route.stage === 1) stop[1] = new THREE.Color(stop[1]).multiplyScalar(1.2);
    if (night) stop[1] = new THREE.Color(stop[1]).multiply(new THREE.Color(.62, .79, 1.26));
  }
  const surface = half.flatMap(([x, color]) => [[-x, 0, color], [x, 0, color]]);
  asphalt.add(strip(pose, surface.sort((a, b) => a[0] - b[0])));
  for (const side of [-1, 1]) {
    // 白線と縁石の太さは変えず、左右に移す。
    const across = (profile) => (side === 1 ? profile : profile.reverse())
      .map(([x, y, c]) => [side * (x + extra), y, c]);
    asphalt.add(strip(pose, across([[5.34, 0.009, 0xfff9ee], [5.48, 0.009, 0xfff9ee]])));
    // 高速時にも赤白の区切りが読み取れるよう、縁石を長くして切り替わりを抑える。
    const length = FINISH / curbCount;
    for (let i = 0; i < curbCount; i++) {
      const s = i * length;
      const paint = night
        ? new THREE.Color(i % 2 ? 0x11d6ff : 0xffac51).multiplyScalar(1.85)
        : i % 2 ? 0xff5040 : 0xfff7ea;
      const curb = [[5.55, 0.003, paint], [5.6, 0.044, paint],
        [5.96, 0.064, paint], [6, 0.024, paint], [6, -0.15, 0x625e55]];
      asphalt.add(strip(pose, across(curb), s + 0.006, s + length - 0.006));
    }
  }
  // 急カーブの手前。横帯が車に近づき、間隔が狭くなる。
  for (const {s:corner} of route.corners) {
    [21, 16, 11.5, 8, 5, 2.75].forEach((distance, index) => {
      const s = corner - distance;
      const inner = 4.45 + extra - index * 0.38;
      const outer = 5.26 + extra;
      for (const side of [-1, 1]) {
        const span = side < 0 ? [-outer, -inner] : [inner, outer];
        asphalt.add(strip(pose, span.map(x => [x, 0.008, 0xffad27]), s, s + 0.44));
      }
    });
  }

  // 発進位置の前と後ろに白いコの字を引く。単独走行では中央だけ。
  function grid(s, x) {
    function line(left, right, from, to) {
      const span = [left, right].map(dx => [x + dx, .012, 0xfff8da]);
      asphalt.add(strip(pose, span, s + from, s + to));
    }
    for (const sign of [-1, 1]) {
      const y = sign * 2.4;
      line(-1.33, 1.33, y - .071, y + .071);
      const inset = y - sign * .77;
      for (const side of [-1, 1]) {
        line(side * 1.265 - .065, side * 1.265 + .065, Math.min(inset, y) + .071, Math.max(inset, y) - .071);
      }
    }
  }
  grid(0, 0);
  if (extra) for (let i = 0; i < 7; i++) {
    const row = Math.floor(i / 2) + 1;
    const lane = gridSide(row - 1) * (i % 2 ? 1 : -1);
    grid(6.8 * row, lane);
  }

  // 中央の市松模様をゴール判定の位置に揃える。
  const columns = 12 + Math.round(extra / .43);
  for (let row = -1; row <= 1; row++) {
    const center = FINISH + row * 0.43;
    for (let col = -columns; col < columns; col++) {
      const color = (row + col) % 2 ? 0xfffdf4 : 0x181927;
      const tile = [col, col + 1].map(i => [i * 0.43, 0.008, color]);
      asphalt.add(strip(pose, tile, center - 0.215, center + 0.215));
    }
  }
  const asphaltMaterial=asphalt.finish();
  // コースの距離から溝とゴムの擦れを生成。周回境界をまたいで滑らかにつなぐ。
  const perimeter=Math.round(FINISH/12);
  asphaltMaterial.customProgramCacheKey=()=> 'tarmac/'+perimeter+'/'+extra;
  asphaltMaterial.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float along=vMapUv.y * ${(2*Math.PI/perimeter).toFixed(9)};
      float lateral=(vMapUv.x-.5)*12.;
      vec2 fleck=texture2D(map,vMapUv*vec2(2.,3.)+.3).rg;
      float waves=.50*sin(along*17.)+.27*sin(along*29.);
      float zone=abs(lateral-waves*1.25-.36);
      float r=abs(zone-.815);
      float r2=abs(abs(lateral+1.9+.56*sin(along*13.))-.80);
      float rubber=(1.-smoothstep(.06,.136,r))*(.5+.50*sin(along*23.))*(.78+.21*sin(133.*r));
      rubber+=.65*(1.-smoothstep(.065,.145,r2))*(.5+.5*cos(along*26.));
      float dist=${(5.48+extra).toFixed(2)}-abs(lateral);
      float seam=abs(abs(lateral)-3.36);
      float occlusion=(1.-smoothstep(0.,1.45,dist))*.24;
      diffuseColor.rgb*=max(.12,1.-rubber*.39-occlusion-.36*(1.-smoothstep(.003,.021,seam)));
      float coarse=texture2D(map,vMapUv*vec2(.45,.5)+vec2(.22,.17)).g;
      float groove=abs(abs(lateral+.16*sin(along*11.))-.79);
      float patchiness=smoothstep(.27,.69,coarse);
      float fine=texture2D(map,vMapUv*vec2(5.,6.)).r;
      float streaks=(1.-smoothstep(.075,.255,groove))*(.5+.46*cos(lateral*103.));
      diffuseColor.rgb*=(.49+.73*fleck.r+.20*fine)*(.72+.39*patchiness-.22*streaks);
      diffuseColor.rgb*=mix(vec3(1.06,1.04,1.),vec3(.86,.91,1.),smoothstep(1.7,8.,abs(lateral)));
      float abrasion=smoothstep(.43,.63,fleck.r)*smoothstep(.8,1.32,dot(vColor.rgb,vec3(.9)));
      diffuseColor.rgb*=1.-.35*abrasion;
    `);
  };
}

function place(object, pose, s, x) {
  const p = pose(s, x);
  object.position.set(p.x, 0, p.z);
  object.rotation.y = p.yaw;
}

function placement(pose, s, x, turn) {
  const p = pose(s, x);
  return new THREE.Matrix4().makeRotationY(p.yaw + turn).setPosition(p.x, 0, p.z);
}

function barriers(root, pose, extra) {
  const postCount = Math.round(FINISH / 2.5);
  const metal = { metalness: 0.59, roughness: 0.32 };
  const steel = batch(root, { ...metal, side: THREE.DoubleSide });
  const posts = [];
  for (const side of [-1, 1]) {
    // 折り返した上下の縁と中央のくぼみで、金属の横長のハイライトを作る。
    const profile = [[6.49, 0.27, 0x736e69], [6.37, 0.3, 0xbdb6ac],
      [6.36, 0.38, 0xd7d4cb], [6.43, 0.46, 0x595956], [6.43, 0.52, 0x98948e],
      [6.36, 0.61, 0xe1dcd2], [6.37, 0.67, 0xf7f4ec], [6.50, 0.69, 0xf4f0e4]];
    if (side === -1) profile.reverse();
    steel.add(strip(pose, profile.map(([x, y, c]) => [(x + extra) * side, y, c])));
    for (let i = 0; i < postCount; i++) {
      const s = i * FINISH / postCount;
      posts.push(placement(pose, s, (6.54 + extra) * side, side < 0 ? Math.PI : 0));
    }
  }
  steel.finish();
  const post = batch(root, metal);
  post.add(new THREE.BoxGeometry(0.18, 1, 0.19).translate(0, 0.31, 0), 0xa4a09a);
  post.add(new THREE.BoxGeometry(0.22, 0.055, 0.24).translate(0, 0.82, 0), 0xd2cabe);
  post.add(new THREE.BoxGeometry(.07,.59,.146).translate(-.205,.524,0),0xaaa7a1);
  if (!route.stage) for (const y of [.39,.625]) {
    post.add(new THREE.CylinderGeometry(.048,.048,.021,12).rotateZ(Math.PI/2)
      .translate(-.245,y,0),0x433f3c);
    post.add(new THREE.CylinderGeometry(.033,.033,.031,6).rotateZ(Math.PI/2)
      .translate(-.27,y,0),0xd5d1ce);
  }
  post.finish(posts, route.stage ? Infinity : 24);
}

// 断面を押し出し、角を面取りする。原点は厚みの中心。
function slab(points, depth, bevel) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelSegments: 1, bevelSize: bevel,
    bevelThickness: bevel, bevelOffset: -bevel,
  }).translate(0, 0, -depth / 2);
}

function signs(root, pose, extra) {
  // 進路の外側から少し手前を向ける。急カーブと折り返しは赤地に白矢印。
  for (const direction of [1, -1]) for (const caution of [false, true]) {
    const points = [];
    for (const {s, end, k} of route.bends) {
      if (Math.sign(k) !== direction || caution !== route.corners.some(p=>p.s===s)) continue;
      // 曲率の変わる境目には余白を取り、切り返しで反対向きの矢印が重ならないようにする。
      const count = Math.max(1, Math.round((end - s) / (caution ? 6 : 7.5)));
      for (let i = 0; i < count; i++) points.push(s + (end - s) * (i + .5) / count);
    }
    if (!points.length) continue;
    const positions = points.map(s => placement(pose, s, -(6.85 + extra) * direction, 0.23 * direction));
    const board = batch(root, { roughness: 0.32, metalness:.13 });
    const enamel = batch(root, {
      roughness:.32, emissive: caution ? 0xff2416 : 0xff9400, emissiveIntensity:.16,
    });
    const outline = [[-0.83, -0.57], [0.83, -0.57], [0.91, -0.49], [0.91, 0.49],
      [0.83, 0.57], [-0.83, 0.57], [-0.91, 0.49], [-0.91, -0.49]];
    board.add(slab(outline, 0.08, 0.04).translate(0, 1.7, 0), caution ? 0xfff6dc : 0xeeb351);
    board.add(slab(outline, .02, .005).scale(.977,.966,1).translate(0,1.7,.087),0x794310);
    enamel.add(slab(outline,.015,.007).scale(.956,.933,1).translate(0,1.7,.105),caution ? 0xda291c : 0xffc115);
    enamel.finish(positions);
    for (const side of [-1, 1]) {
      board.add(new THREE.BoxGeometry(0.11, 2.13, 0.12).translate(side * 0.52, 0.92, -0.14), 0xaea79b);
      const arrow = [[-0.33, -0.44], [0, -0.44], [0.34, 0], [0, 0.44], [-0.33, 0.44], [0, 0]];
      const shape = arrow.map(([x, y]) => [direction * x, y]);
      board.add(slab(shape, 0.015, 0).translate(side * 0.355, 1.7, 0.125),
        caution ? 0xfffdf9 : 0x191715);
      for (const y of [1.26, 2.14]) {
        board.add(new THREE.IcosahedronGeometry(0.048,route.stage ? 0 : 1).translate(side * 0.78, y, 0.12), 0xb6aaa1);
      }
    }
    board.finish(positions);
  }
}

// 減速開始の目印。進行方向に向かって帯を3本、2本、1本と減らす。
function brakeMarkers(boards, pose, extra, local) {
  for (const {s:start,k} of route.corners) {
    const turn = Math.sign(k);
    for (let n = 1; n <= 3; n++) {
      const at = placement(pose, start - 10 * n, -(6.92 + extra) * turn, .2 * turn).premultiply(local);
      function box(w, h, d, y, z, color, roll = 0) {
        const geo = new THREE.BoxGeometry(w, h, d);
        boards.add(geo.rotateZ(roll).translate(0, y, z).applyMatrix4(at), color);
      }
      box(.12, 1.6, .12, .65, -.095, 0x927965);
      box(1.04, 1.68, .11, 1.86, 0, 0xfffbed);
      box(.95, 1.59, .025, 1.86, .063, 0x142538);
      box(.95, .24, .025, 2.53, .09, 0xff351c);
      for (let i = 0; i < n; i++) {
        box(.76, .19, .025, 1.36 + i * .36, .09, 0xfff5cd, -.34 * turn);
      }
    }
  }
}

// 周回共通の計時ゲート。発進時には上端に退き、橋を隠さない高さにする。
function timingGate(root, pose, extra) {
  const gate = new THREE.Group();
  place(gate, pose, START, 0);
  gate.position.y = .4;
  root.add(gate);
  const paint = batch(gate, { roughness: .32, metalness: .27 });
  const teal = [0x10635f,0x1677b4,0x7648ce][route.stage], gold = 0xf6b560, white = 0xfff9ee, dark = 0x182232;
  function box(x, y, z, width, height, depth, color) {
    paint.add(new THREE.BoxGeometry(width, height, depth).translate(x, y, z), color);
  }

  const half = 7.5 + extra;
  for (const side of [-1, 1]) {
    const x = side * (half - .46);
    box(x, 2.84, 0, .56, 5.98, .72, teal);
    box(x, .07, 0, .7, 1.22, 1.22, dark);
    box(x, 2.53, .38, .15, 3.65, .08, gold);
    for (const y of [.84, 1.23, 4.51]) box(x, y, 0, .6, .19, .85, white);
    paint.add(new THREE.BoxGeometry(1.65, .24, .4).rotateZ(-side * Math.PI / 4)
      .translate(side * (half - 1.14), 4.7, 0), dark);
  }
  const outline = [[-half,5.15], [.18-half,4.97], [half-.18,4.97], [half,5.15],
    [half,6.35], [half-.18,6.53], [.18-half,6.53], [-half,6.35]];
  paint.add(slab(outline, .78, .06), teal);
  for (const y of [5.09, 6.41]) box(0, y, .457, 2 * half - .5, .055, .035, gold);
  for (const side of [-1, 1]) {
    for (let row = -1; row <= 1; row++) {
      for (let col = 0; col < 11 + Math.round(extra / .38); col++) {
        box(side * (3.14 + col * .38), 5.75 + row * .38, .46, .38, .38, .04,
          (col + row) % 2 ? dark : white);
      }
    }
  }

  box(0, 5.75, .48, 5.33, 1.11, .15, dark);
  for (let i = -2; i <= 2; i++) {
    const lens = (r,z,color) => paint.add(new THREE.CylinderGeometry(r,r,.09,16)
      .rotateX(Math.PI/2).translate(i * 1.01,5.75,z),color);
    lens(.43,.59,gold);
    lens(.39,.66,0x05101f);
    // 日陰でも点灯が分かるよう発進灯の中心だけ高輝度にする。
    lens(.33,.74,new THREE.Color(0x17ff96).multiplyScalar(3));
    lens(.23,.82,new THREE.Color(0x95ffcb).multiplyScalar(8));
    box(i * 1.01, 6.2, .77, .97, .075, .46, dark);
  }
  // 距離標もゲートと同じ塗装。座標を揃え一度の描画にまとめる。
  gate.updateMatrix();
  brakeMarkers(paint, pose, extra, gate.matrix.clone().invert());
  paint.finish();
}

function bridge(root, pose, map) {
  const group = new THREE.Group();
  place(group, pose, route.bridge, 0);
  root.add(group);
  map.repeat.set(.46,.46);
  const stone = batch(group, { map, bumpMap: map, bumpScale: 0.052, roughness: 0.89 });
  const iron = batch(group, { metalness: 0.45, roughness: 0.46 });
  const palette = [0xb2a18d, 0xc1ac93, 0xd3bfa9, 0xbda993, 0xbaad9d, 0xcebea8, 0xbca897];
  let seed = 783;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const segmentCount = 35;
  function arch(i, rim = 0) {
    const a = i * Math.PI / segmentCount;
    return [(9 + rim) * Math.cos(a), 1 + (4.2 + rim) * Math.sin(a)];
  }

  // 裏の目地は輪石の内側と同一面にならないように少し引っ込める。
  const wall = [[12.5, 6.22], [12.5, -0.4], [9.04, -0.4]];
  for (let i = 0; i <= segmentCount; i++) wall.push(arch(i, 0.04));
  wall.push([-9.04, -0.4], [-12.5, -0.4], [-12.5, 6.22]);
  stone.add(slab(wall, 3.38, 0), 0x64564d);

  // 外周に合わせて各段の端の石を台形に切る。長い縦目地は半段ずらす。
  const edge = (y) => 9.74 * Math.sqrt(1 - THREE.MathUtils.clamp((y - 1) / 4.94, 0, 1) ** 2);
  for (let row = 0; row < 15; row++) {
    const y = row * 0.44 - 0.38;
    const top = y + 0.404;
    for (const side of [-1, 1]) {
      let a = edge(y), b = edge(top);
      let x = a + 0.83 + (row % 2) * 0.54;
      for (let col = 0; a < 12.5; col++) {
        if (x >= 12.05) x = 12.5;
        const points = [[a, y+.038], [a+.047,y], [x-.05,y+.012], [x, y+.06],
           [x,top-.044], [x-.056,top], [b+.05,top-.013], [b,top-.055]];
        const tint = (row * 17 + col * 5 + side + 1) % palette.length;
        stone.add(slab(points.map(([u, v]) => [side * u, v]), 3.49 + 0.018 * tint, 0.03), palette[tint]);
        a = b = x + 0.03;
        x += .65 + rand()*.54;
      }
    }
  }

  // 輪石は正面から裏面まで一体。中央の要石は少し手前に出す。
  for (let i = 0; i < segmentCount; i++) {
    const key = i === Math.floor(segmentCount / 2);
    const a = i + 0.025, b = i + 0.975;
    const rim = key ? 0.93 : 0.81;
    stone.add(slab([arch(a), arch(b), arch(b, rim), arch(a, rim)], key ? 4.01 : 3.74+.112*rand(), 0.053),
      key ? 0xffe1bc : [0xe8d3b6, 0xd4bc9c, 0xe6c9ab, 0xdec6ae][i % 4]);
  }
  for (const side of [-1, 1]) {
    for (const base of [-0.31, 0.35]) {
      stone.add(new THREE.BoxGeometry(0.81, 0.625, 3.82).translate(side * 9.405, base + 0.32, 0), 0xc7b49c);
    }
  }

  // 笠石と端柱、細い二段の鉄柵。
  for (let i = -10; i <= 10; i++) {
    const cap = slab([[-0.58, 0], [0.58, 0], [0.58, 0.32], [-0.58, 0.32]], 4, 0.035);
    stone.add(cap.translate(i * 1.19, 6.22, 0), i % 2 ? 0xe6ceb1 : 0xd5c0a3);
  }
  for (const z of [-1.64, 1.64]) {
    for (const x of [-10.4, 10.4]) {
      stone.add(new THREE.BoxGeometry(1, 6.7, 0.65).translate(x, 3.05, z), 0x766457);
      for (let i = 0; i < 14; i++) {
        const pillar = slab([[-0.52, 0], [0.52, 0], [0.52, 0.515], [-0.52, 0.515]], 0.78, 0.028);
        stone.add(pillar.translate(x, -0.36 + 0.55 * i, z), palette[(i * 3) % palette.length]);
      }
      for (const y of [6.37, 7.43]) {
        stone.add(new THREE.BoxGeometry(1.32, 0.29, 1.05).translate(x, y, z), 0xe3cbae);
      }
    }
    for (const y of [6.76, 7.25]) {
      iron.add(new THREE.CylinderGeometry(0.048, 0.048, 20.5, 8).rotateZ(Math.PI / 2)
        .translate(0, y, z), 0x574e49);
    }
    for (let i = -9; i <= 9; i++) {
      const r = i % 2 ? 0.034 : 0.067;
      const x = i * 1.05;
      iron.add(new THREE.CylinderGeometry(r, r, 0.82, 8).translate(x, 6.91, z), 0x423c39);
      if (!(i % 2)) {
        iron.add(new THREE.IcosahedronGeometry(0.115, 1).translate(x, 7.37, z), 0x60554a);
        iron.add(new THREE.CylinderGeometry(0.09, 0.15, 0.17, 8).translate(x, 6.64, z), 0x53473d);
      }
    }
  }
  const stoneMaterial=stone.finish();
  stoneMaterial.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float grit = texture2D(map,vMapUv*3.71).g;
      float sediment = texture2D(map,vMapUv*vec2(.62,4.45)).g;
      float drip = texture2D(map,vMapUv*vec2(2.85,.35)).g;
      float damp = smoothstep(.53,.84,1.-.61*drip-.39*grit);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.38,.59,.28),damp);
      diffuseColor.rgb*=(.44+.66*grit+.4*sediment);
    `);
  };
  // 石の内側と裏面に回り込む光を抑える。
  const {position,normal,color} = group.children[0].geometry.attributes;
  for(let i=0;i<position.count;i++){
    const z=Math.abs(position.getZ(i));
    const f=(.69+.31*THREE.MathUtils.smoothstep(position.getY(i),.1,1.22))*(.31+.69*THREE.MathUtils.smoothstep(z,1.38,1.94))*(.83+.17*Math.abs(normal.getZ(i)))*
      (1-.24*THREE.MathUtils.smoothstep(position.getY(i),5.6,6.21)*(z<1.86));
    color.setXYZ(i,color.getX(i)*f,color.getY(i)*f,color.getZ(i)*f);
  }
  iron.finish();
  const moss=batch(group,{roughness:1});
  for(let j=0;j<72;j++){
    const ledge=j<36;
    const angle=.15+rand()*2.81;
    const x=ledge?rand()*22-11:9.83*Math.cos(angle);
    const y=ledge?6.53:1+5.03*Math.sin(angle);
    const z=ledge?1.99:1.85;
    const length=.12+rand()*.68;
    for(let k=0;k<27;k++){
      const u=rand()-.5, v=rand();
      const w=(.034+rand()*.085)*(1-.58*Math.abs(u));
      const drop=rand()>.81?rand()*.42:0;
      const tint=[0x62652d,0x949349,0x889234,0x545523,0xb4b050][Math.floor(rand()*5)];
      moss.add(new THREE.IcosahedronGeometry(w).scale(1.28,.76+drop*2,1)
        .translate(x+u*length,y+v*.115-drop,z+rand()*.071),tint);
    }
  }
  moss.finish();
  // 蔓の先へ向かって小さくなる葉と、笠石の上に飾った古い真鍮の灯り。
  const leaves=batch(group,{side:THREE.DoubleSide,roughness:.78});
  const lantern=batch(group,{roughness:.51,metalness:.38});
  const bulbs=batch(group,{emissive:0xff9c44,emissiveIntensity:2.7},false);
  for(const dir of [-1,1]){
    for(const x of [-10.4,-4.2,4.2,10.4]){
      const y=Math.abs(x)>8?7.61:7.37,z=dir*1.64;
      lantern.add(new THREE.CylinderGeometry(.118,.24,.37,8).translate(x,y+.08,z),0x554537);
      bulbs.add(new THREE.CylinderGeometry(.191,.144,.46,8).translate(x,y+.48,z),0xffdda6);
      lantern.add(new THREE.CylinderGeometry(.065,.31,.195,8).translate(x,y+.8,z),0x473831);
      lantern.add(new THREE.SphereGeometry(.066,10,6).translate(x,y+.92,z),0xc69b4d);
      for(let k=0;k<5;k++){
        const a=k*Math.PI*.4;
        lantern.add(new THREE.CylinderGeometry(.016,.016,.47,5).translate(x+.17*Math.sin(a),y+.48,z+.17*Math.cos(a)),0x584935);
      }
    }
    for(let j=0;j<24;j++){
      const x=(j%2?1:-1)*(2.7+rand()*8.91);
      const length=.39+rand()**2*1.82;
      for(let i=0;i<4;i++){
        const a=rand()*6.28,drop=length*(.4+rand()*.6);
        for(let h=0;h<drop;h+=.069){
          const y=6.55-h;
          const r=(.082+rand()*.078)*(1-.58*h/drop);
          const u=x+i*.14+Math.sin(h*6+a)*.12+(rand()-.5)*.19;
          const g=new THREE.CircleGeometry(r,6).scale(.91,1.56,1);
          g.attributes.position.setZ(0,.047);
          g.computeVertexNormals()
          g.rotateZ((rand()-.5)*2.2).rotateX((rand()-.35)*.95).rotateY(rand()*1.1-.55)
          leaves.add(g.translate(u,y,dir*(2.067+rand()*.078)),[0x37471a,0x7b962e,0x9aaf43,0x566b1d,0x4a601f][Math.floor(rand()*5)]);
        }
      }
    }
  }
  leaves.finish(); lantern.finish(); bulbs.finish();
  return group;
}

export function createRoad(pose) {
  const root = new THREE.Group();
  const map = grain();
  const arch = !route.stage && bridge(root, pose, grain(true));
  // 粒のテクスチャと石橋は共有。路面は幅ごとに一度だけ作り、再戦でも再利用する。
  function course(extra) {
    const group = new THREE.Group();
    pavement(group, pose, map, extra);
    barriers(group, pose, extra);
    signs(group, pose, extra);
    timingGate(group, pose, extra);
    root.add(group);
    return group;
  }
  const routes = new Map([[route,[course(0)]]]);
  let current = routes.get(route)[0];
  root.userData.setWide = wide => {
    if (!routes.has(route)) routes.set(route,[]);
    const variants = routes.get(route);
    current.visible = false;
    current = variants[Number(wide)] ??= course(wide ? RACE_EXTRA : 0);
    current.visible = true;
    // アーチの半径9と道路の端の差を単独走行時と揃える。
    if (arch) arch.scale.x = wide ? (9 + RACE_EXTRA) / 9 : 1;
  };
  return root;
}
