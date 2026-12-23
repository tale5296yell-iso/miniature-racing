import * as THREE from 'three'

// 棚板や縁は室内の描画に混ぜる。帆、旗、星のような薄い飾りもまとめて一度で描く。
export function decorate({ room, trim, add }) {
  const points = [], colors = []
  function triangle(a, b, c, color) {
    const rgb = new THREE.Color(color)
    points.push(...a, ...b, ...c)
    colors.push(...rgb, ...rgb, ...rgb)
  }

  // 夕窓の隣。引き出しの上に、窓の灯りが一つずつ違う木の家を並べる。
  for (const [x, w, h, color, lit] of [
    [52, 6, 5, 0x42827a, 0b1001],
    [59.5, 6.8, 7.8, 0xc65937, 0b1011],
    [68, 7, 5.8, 0xe1ac54, 0b0110],
    [75, 5, 4.5, 0x488094, 0b1100],
  ]) {
    const top = 14.1 + h
    trim(x, 14.1 + h / 2, -86, w, h, 5, color)
    room(x + w * .29, top + 1.5, -87, .95, 3, 1, 0x914735)
    triangle([x - w/2, top, -83.5], [x, top + w * .42, -83.5], [x + w/2, top, -83.5], color)
    for (const side of [-1, 1]) {
      room(x + side * w * .25, top + w * .21, -86, w * .79, .55, 5.7,
        0x423643, 0, -side * .7)
      for (let j = 0; j < 2; j++) {
        const on = lit & (1 << (j * 2 + (side > 0 ? 1 : 0)))
        trim(x + side * w * .22, top - h * (.25 + j * .44), -83.45,
          w * .18, 1.35, .16, on ? 0xffda89 : 0x442c32)
      }
    }
  }

  // 時計の外側。二か所でたるませた紐に、折り目のある三角旗を掛ける。
  const flags = [0xde7148, 0x53a4a3, 0xffc366, 0x7488ae, 0xe7aa7d]
  for (const start of [-16, 38]) {
    const height = i => 23 - 6 * Math.sin(i * Math.PI / 9)
    for (let i = 0; i < 9; i++) {
      const y = height(i), rise = height(i + 1) - y
      const z = start + 6 * i + 3
      trim(98.45, y + rise/2, z, Math.hypot(6, rise) + .05, .19, .2,
        0xbf8761, -Math.PI / 2, Math.atan2(rise, 6))
      const fold = [98.1, y + rise/2, z], tip = [97.5, y + rise/2 - 5, z - .35]
      const cloth = new THREE.Color(flags[(i + (start > 0 ? 2 : 0)) % flags.length])
      triangle([98.45, y + rise * .09, z - 2.46], fold, tip, cloth)
      triangle(fold, [98.45, y + rise * .91, z + 2.46], tip, cloth.multiplyScalar(.68))
      trim(98, y, z - 3, .8, .8, .8, 0xffdb91, 0, Math.PI / 4)
    }
  }

  // 額の間の飾り棚。二枚の帆を少し膨らませ、手前の帆は紅白の縞にする。
  room(-30, 8.5, 101.5, 35, 1.2, 9, 0x965338)
  trim(-30, 8.85, 96.92, 35, .19, .25, 0xf1af6f)
  for (const x of [-42, -18]) room(x, 6.3, 104, .94, 3.5, 4, 0x664134)
  room(-30, 9.55, 101, 18, 1, 4.7, 0x522838)
  trim(-30, 11.5, 101, 22, 3, 4.7, 0x214e60)
  trim(-30, 12.96, 101, 28, .45, 4.9, 0xffbc66)
  for (const side of [-1, 1]) {
    triangle([-30 + side*11, 10, 98.65], [-30 + side*11, 13, 98.65],
      [-30 + side*14, 13, 98.65], 0x214e60)
    room(-30 + side * 12.5, 11.5, 101, 4.2, .16, 4.7, 0x214e60, 0, side * Math.PI / 4)
  }
  for (let x = -38; x <= -22; x += 4) trim(x, 11.5, 98.56, 1, 1, .2, 0xf6d29a)
  room(-29, 22, 101, .46, 18, .46, 0x996139)
  room(-30, 14, 101, 27, .27, .4, 0xac6436)
  for (const side of [-1, 1]) {
    const dx = side === -1 ? -15 : 13
    trim(-29 + dx/2, 21, 101.1, Math.hypot(dx, 16), .13, .13, 0xbda47a,
      0, Math.atan2(-16, dx))
  }
  triangle([-29, 31, 101], [-29, 28.6, 101], [-34, 29.3, 101], 0xf05b36)
  triangle([-30, 28, 101], [-43, 14, 101], [-34, 14, 99], 0xf6d197)
  triangle([-30, 28, 101], [-34, 14, 99], [-30, 14, 101], 0xffedbf)
  for (let i = 0; i < 5; i++) {
    const edge = j => [-28 + 2.3*j, 26 - 2.4*j, 101]
    const hem = j => [-28, 26 - 2.4*j, 101 - Math.sin(j * Math.PI / 5)]
    const color = i % 2 ? 0xcd4a39 : 0xf9e6bb
    triangle(hem(i), hem(i+1), edge(i+1), color)
    if (i) triangle(hem(i), edge(i+1), edge(i), color)
  }

  // ラジオの奥。糸で結んだ北斗七星と、周囲の小さな星。
  const stars = [[-176,21], [-164,26], [-152,25], [-141,19], [-136,10], [-118,11], [-115,22]]
  for (let i = 0; i < stars.length; i++) {
    const [x, y] = stars[i], [a, b] = stars[i+1] ?? stars[3]
    trim((x+a)/2, (y+b)/2, -95.1, Math.hypot(a-x, b-y), .22, .22,
      0xb48369, 0, Math.atan2(b-y, a-x))
  }
  for (const [x, y, r = 2] of [...stars, [-185,30,1], [-158,15,1.1], [-129,27,.9],
    [-109,15,1], [-103,25,1.3], [-149,32,.85]]) {
    for (const side of [-1, 1]) {
      triangle([x-.34*r,y,-94.72], [x+.34*r,y,-94.72], [x,y+side*r,-94.72], 0xffdb9b)
      triangle([x,y-.29*r,-94.72], [x,y+.29*r,-94.72], [x+side*.8*r,y,-94.72], 0xffdb9b)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  add(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, fog: false,
  }), 0, 0, 0)

  // 文庫棚の木口に象嵌と真鍮の名札を付ける。本の並びには触れない。
  for (const [x, z] of [[94, -48], [-204, 18]]) {
    const sign = Math.sign(x)
    room(x, 30.8, z, 9.6, 1.6, 56.5, 0x98572f)
    for (const y of [0, 10, 20, 30]) {
      const front = x - sign * (y === 30 ? 4.8 : 4.5)
      trim(front - sign * .06, y + .21, z, .15, .15, 54, 0xce8d57)
      if (!y) continue
      const center = z + sign * (y - 20)
      trim(front - sign * .16, y, center, .32, 1.65, 7, 0xcf9651)
      trim(front - sign * .35, y, center, .1, 1.05, 5, 0x623831)
      for (let i = 1; i <= y / 10; i++) {
        trim(front - sign * .43, y, center + .7 * (i - .5 - y / 20), .09, .75, .25, 0xffde96)
      }
    }
  }
}
