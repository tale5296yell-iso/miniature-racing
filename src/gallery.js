import * as THREE from 'three'

// 走行中に絵の細部を描き直さず、額ごとに一度だけ刷って縮小用の画像も作る。
function print(width, height, paint) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')
  function path(color, shape, line = 0) {
    if (line) {
      c.lineWidth = line
      c.strokeStyle = color
      c.stroke(new Path2D(shape))
    } else {
      c.fillStyle = color
      c.fill(new Path2D(shape))
    }
  }
  function oval(color, x, y, rx, ry = rx, angle = 0) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI)
    c.fill()
  }
  function wash(top, bottom) {
    const gradient = c.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, top)
    gradient.addColorStop(1, bottom)
    c.fillStyle = gradient
    c.fillRect(0, 0, width, height)
  }
  paint({ c, path, oval, wash })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 2
  return map
}

// チェッカーとバンクを駆ける7号車
function racer({ c, path, oval, wash }) {
  const ink = '#1e2438', white = '#fff1c8'
  wash('#ffa51b', '#ffe19a')
  path('#ef571e', 'M0 50L320 0H0 M0 143L360 30V57Z')
  path(white, 'M0 114L360 10V25Z M0 136L213 67L0 125')
  c.save()
  c.transform(1, -.27, .14, 1, 196, 44)
  for (let i = 0; i < 10; i++) for (let j = 0; j < 3; j++) {
    c.fillStyle = (i + j) % 2 ? ink : white
    c.fillRect(i * 20, j * 20, 20.5, 20.5)
  }
  c.restore()
  path(ink, 'M0 162L360 66V216H0')
  path('#525060', 'M0 171L360 77V96L0 204 M155 216L360 130V139Z')
  path(white, 'M0 210L360 110V114L44 216H0')
  path('#ff4c26', 'M226 216L360 159V180L295 216')
  c.translate(177, 125)
  c.rotate(-.18)
  oval('#111928', 0, 35, 153, 11)
  path(ink, 'M-124 6L-137 -44H-113L-95 0 M-150 -51H-97V-37H-150')
  path('#ff4225', 'M-152 -54H-95V-45H-152')
  path(ink, 'M-33 -28Q-8 -85 27 -31L40 -17H-40')
  path('#3e98ac', 'M-26 -28Q-13 -58 11 -41L-12 -24')
  oval(white, -2, -46, 6, 2, -.3)
  path('#bd2024', 'M-144 -11Q-135 -46 -58 -41L-42 -27L98 -18Q151 -16 153 14L146 26H-140')
  path('#f54020', 'M-144 -20Q-132 -48 -61 -43L-48 -28L102 -22Q146 -18 152 7H-144')
  path('#ff9b45', 'M-137 -28Q-116 -46 -61 -43L-54 -35L-120 -31 M12 -26L107 -23L132 -16Z')
  path(white, 'M-137 4H149L154 13H-137 M118 -16L140 -11L149 -2H127')
  oval(white, -9, -4, 25)
  path(ink, 'M-22 -19H6V-12L-8 13H-18L-4 -11H-22')
  for (const x of [-95, 95]) {
    oval(ink, x, 11, 36)
    oval('#101523', x, 11, 29)
    oval('#ecb45e', x, 11, 21)
    oval('#5a4250', x, 11, 16)
    for (let i = 0; i < 4; i++) oval('#ecb45e', x, 11, 19, 2, i * Math.PI / 4)
    oval(ink, x, 11, 6)
    oval(white, x - 2, 9, 2)
  }
}

// 白い波と岬の灯台
function lighthouse({ path, oval, wash }) {
  const navy = '#17375a', foam = '#fff4cb', red = '#db4325'
  wash('#17669b', '#92e5ce')
  oval('#ffcf63', 170, 69, 36)
  path(foam, 'M119 95Q124 86 144 86Q151 75 166 85Q174 80 193 90L224 91V96 M0 48L53 50L0 55')
  path(navy, 'M116 49Q125 41 135 51Q141 37 155 39Q144 42 136 58Q125 48 116 49 M158 24Q168 18 177 26Q183 17 193 22Q183 21 177 32Q167 23 158 24')
  path('#387a86', 'M0 143L87 153L166 125L184 130L224 110V168H0')
  path('#124d76', 'M0 150H224V272H0')
  path('#1ba0aa', 'M0 166L224 154V182Q190 173 160 187T80 196L0 221')
  path(navy, 'M0 130L94 144L130 173L133 187L166 202L0 242')
  path('#bd7642', 'M0 129L86 138L117 157L52 156L27 190L33 159L0 177 M61 166L97 161L70 170L51 190')
  path(foam, 'M6 139V111H57V139 M51 145L62 57H88L100 145')
  path(red, 'M0 117L13 98H46L59 117 M54 121L57 99H94L97 121 M60 79L62 57H88L91 79')
  path('#16395e45', 'M74 57H88L100 145H68Q83 98 74 57')
  path(navy, 'M49 54H102L94 63H57 M57 34L74 21V13H77V21L94 34 M61 34H90V55H61 M68 145V127H82V145 M71 83H79V94H71 M17 123H27V135H17')
  path('#ffbf37', 'M65 37H85V52H65')
  oval(foam, 74, 44, 6)
  path(foam, 'M0 215Q45 210 65 192Q59 201 56 207Q107 179 124 190Q115 189 106 202Q153 185 177 193L169 183Q202 189 224 172V190L0 232')
  path('#238889', 'M0 229Q54 217 103 204Q95 210 87 221Q161 202 224 184V272H0')
  path(navy, 'M0 255Q80 225 148 231L110 249Q168 218 224 226V272H0')
  path(foam, 'M38 271Q81 232 133 232L112 239Q75 247 38 271 M110 226Q178 165 224 205V218Q182 199 110 226')
  for (let i = 0; i < 12; i++) oval(foam, 115 + i * 9, 207 - 18 * Math.sin(i / 4) - (i * 7) % 16, 1 + i % 3)
}

// 雲海の気球
function balloons({ c, path, oval, wash }) {
  const cream = '#ffe8ad', plum = '#5d3156'
  wash('#95558d', '#ffaf73')
  for (const [x, y, r] of [[23,114,22],[46,130,26],[212,152,36],[263,121,43],[119,200,44]]) {
    oval('#ffc087', x, y, r * 1.45, r)
    oval('#ffdc9b', x, y - 5, r * 1.22, r * .8)
  }
  path('#cc6964', 'M0 135Q56 106 132 163Q205 138 280 133V222H0')
  path('#8c4867', 'M0 166Q56 119 153 184Q201 143 280 149V222H0')
  path(plum, 'M0 161Q102 168 149 204Q215 174 280 164V222H0')
  for (const [x, y, scale, ink, light] of [
    [218,61,.39,'#366087','#61c6c3'], [171,121,.25,plum,'#ffa95e'], [89,78,1,'#b32742','#ee542d']
  ]) {
    c.save()
    c.translate(x, y)
    c.scale(scale, scale)
    path(plum, 'M-11 73L-8 90H8L11 73 M-18 56L-9 78M18 56L9 78', 3)
    path(plum, 'M-11 73H11L8 90H-8')
    path(ink, 'M0 -60C-75 -60 -79 8 -18 58H18C79 8 75 -60 0 -60')
    path(cream, 'M0 -60C-53 -60 -56 7 -11 58H11C56 7 53 -60 0 -60')
    path(light, 'M0 -60C-24 -60 -24 10 -5 58H5C24 10 24 -60 0 -60')
    path('#78355255', 'M17 -57C62 -20 32 29 -14 55L18 58C72 10 67 -47 17 -57')
    path('#ffbf40', 'M-52 7Q0 21 52 7L49 14Q0 28 -49 14 M-21 52H21L16 60H-16')
    c.restore()
  }
  for (let x = 0; x < 284; x += 12) {
    const y = 189 + Math.sin(x * .04) * 9 - (x * 2.2) % 18
    path('#372748', `M${x} ${y}l-15 52h30`)
  }
}

// 星図の環と衛星
function saturn({ c, path, oval, wash }) {
  const gold = '#ffd98b'
  wash('#101733', '#49387b')
  for (let i = 0; i < 95; i++) oval('#fff7d3', (i * 193) % 336, i * i * 7 % 217, 1 + (i % 3) * .33)
  path('#8c8bbe', 'M19 84L46 23L89 45L141 14 M258 186L312 162L284 138', 1.5)
  for (const [x,y] of [[19,84],[46,23],[89,45],[141,14],[258,186],[312,162],[284,138]]) {
    oval(gold, x, y, 4)
  }
  oval('#a392ef', 273, 54, 23)
  oval('#221d4c', 282, 59, 22)
  c.translate(168,108)
  c.rotate(-.42)
  oval('#dc7a63', 0, 0, 74)
  c.save()
  c.clip()
  path('#fcb65c', 'M-74 -76H74V-33Q0 -19 -74 -40 M-75 -34Q0 -13 75 -29V16H-75')
  path(gold, 'M-75 -59Q0 -33 75 -55V-47Q0 -25 -75 -49 M-75 -16Q0 4 75 -14V-2Q0 17 -75 -2 M-75 28Q0 43 75 26V32Q0 49 -75 34')
  path('#5c245d77', 'M32 -72C72 0 23 56 -66 40L-66 75H80V-72')
  c.restore()
  for (const [r, h, color, width] of [[158,33,'#a196dd',2],[144,28,gold,9],[127,22,'#f18f6c',5]]) {
    c.beginPath()
    c.ellipse(0, 0, r, h, 0, -Math.acos(74 / r), Math.PI + Math.acos(74 / r))
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  oval('#67d5d6', -116, -57, 14)
  oval('#327fb3', -111, -54, 10)
  path(gold, 'M89 75L92 88L106 91L92 94L89 108L86 94L72 91L86 88')
}

// 夕空に煙を引く蒸気機関車
function express({ path, oval, wash }) {
  const ink = '#172737', gold = '#ffc25d', red = '#b33521'
  wash('#da5430', '#ffd96c')
  oval('#fff0a9', 290, 82, 66)
  path('#ac4740', 'M0 132L85 83L142 119L220 90L295 137L384 89V208H0')
  path('#5b353e', 'M0 159L63 121L203 174L384 113V208H0')
  // ふくらんだ蒸気の縁と夕日に照らされる側
  for (const [x,y,r] of [[0,29,55],[58,34,39],[103,29,31],[142,40,27],
    [174,36,19],[205,41,25],[229,46,18],[253,55,14],[271,67,13]]) {
    oval('#efad78', x, y, 1.4*r, r)
    oval('#fff4ca', x, y - 6, 1.3*r, .9*r)
  }
  path(ink, 'M0 173H384V183H0 M37 208V181H64V208 M185 208V181H212V208 M333 208V181H360V208')
  path(gold, 'M0 176H384', 3)
  path(ink, 'M0 151V101H95V145H110V78H171V99H301V145H322L344 172H302V161H0')
  path(red, 'M0 110H90V144H0 M117 88H166V144H117 M79 141H324V150H79')
  for (let i = 0; i < 4; i++) {
    const x = 5 + i * 21
    path(gold, `M${x} 118h14v17h-14`)
  }
  path(ink, 'M98 86Q102 69 130 69H169L182 86 M201 107V93A13 13 0 0 1 227 93V107 M262 111L259 87L250 72H293L284 87L281 111')
  path(gold, 'M127 94H155V122H127 M174 108H282V113H174 M254 77H289V81H254 M119 129H164V132H119')
  path('#475666', 'M174 118H280V130H174 M117 74H164L170 79H110')
  for (const x of [191,239,271]) path(gold, `M${x} 99v41`, 3)
  path('#ffefa564', 'M308 114L384 79V148L308 127')
  oval(ink, 302, 120, 15)
  oval(gold, 304, 120, 11)
  oval('#fffcd5', 306, 120, 7)
  for (const x of [27,76,132,185,238,289]) {
    const r = x > 90 && x < 260 ? 25 : 14
    oval(ink, x, 173-r, r)
    oval('#e95225', x, 173-r, r*.8)
    oval('#422a35', x, 173-r, r*.62)
    for (let i = 0; i < 4; i++) oval('#ec682d', x, 173-r, r*.7, 2, i*Math.PI/4)
    oval(gold, x, 173-r, 5)
  }
  path('#ffce85', 'M132 155H238L276 138', 5)
}

// 南国の葉とコンゴウインコ
function macaw({ c, path, oval, wash }) {
  const ink = '#182a3c', cream = '#ffefb0'
  wash('#10615d', '#032e40')
  for (const [x,y,angle] of [[5,96,-.65],[69,68,.7],[221,122,-.42],[192,250,.6],[42,270,-.7]]) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    path('#4ca269', 'M0 0Q-66 -73 0 -120Q44 -55 0 0')
    path('#8fb947', 'M0 0Q-66 -73 0 -120Q-18 -54 0 0')
    path('#126358', 'M0 -14L-30 -39L0 -20L23 -38 M-6 -47L-36 -72L-5 -54L16 -71 M-4 -78L-21 -95L-3 -85')
    c.restore()
  }
  path('#a92b36', 'M12 272Q73 217 49 126C14 -5 183 8 174 80Q170 131 148 146Q183 206 152 272')
  path('#f53921', 'M58 144C-5 44 116 -11 162 63L149 130L139 156Q162 216 134 251L55 272')
  path('#ff8033', 'M40 100C38 16 143 14 166 67Q85 21 40 100 M102 151Q148 176 138 227Q136 179 102 151')
  path(cream, 'M99 69Q116 47 161 71L155 117L143 132C97 142 75 95 99 69')
  path(ink, 'M159 64Q227 73 184 160Q179 131 159 128L152 146L118 133Q165 121 159 64')
  path('#526475', 'M166 73Q209 85 190 130Q192 95 163 91')
  path('#965138', 'M101 95Q101 111 133 118 M107 111L123 121 M134 81L151 76 M133 91L150 91', 2)
  oval(ink, 119, 84, 14)
  oval('#ff9d37', 119, 84, 10)
  oval(ink, 119, 84, 7)
  oval(cream, 117, 81, 3)
  path('#1260a4', 'M0 272Q30 157 71 160Q118 156 104 215L83 272')
  path('#ffc329', 'M14 222Q43 134 95 168L110 188L82 220L81 212L49 231L51 218L20 239')
  path('#d6271f', 'M34 192Q56 108 104 160L85 192L81 179L54 201L54 187')
  path('#3cadc8', 'M1 272L40 231L21 272 M32 272L70 224L49 272 M61 272L96 215L78 272')
}

export function hangGallery(add, room, trim) {
  // 追走カメラからの見通しが長い２区間には、横長の車両画を正面に掛ける。
  for (const [x, y, width, height, paint, wood, mat] of [
    [67, 15.3, 360, 216, racer, 0x532d20, 0xffdfa1],
    [39, 16.5, 224, 272, lighthouse, 0x36404a, 0xffeacb],
    [11, 16, 280, 222, balloons, 0x904625, 0xffdbb3],
    [-70, 15.5, 336, 216, saturn, 0x562a28, 0xd4beab],
    [-116, 15.6, 384, 208, express, 0x4e2c1c, 0xf8ca8d],
    [-158, 16.7, 224, 272, macaw, 0x78422c, 0xffebb8]
  ]) {
    const w = width / 15, h = height / 15
    // 壁に落ちる影、木枠、金の縁、台紙の順に既存の一括描画へ加える。
    trim(x + .38, y - .6, 105.8, w + 4.4, h + 4.4, .1, 0x53312b)
    room(x, y, 104.7, w + 4.5, h + 4.5, 2.4, wood)
    trim(x, y, 103.45, w + 3.55, h + 3.55, .25, 0xd99b50)
    trim(x, y, 103.3, w + 3.13, h + 3.13, .15, 0x4a2319)
    trim(x, y, 103.2, w + 2.7, h + 2.7, .12, mat)
    trim(x, y, 103.1, w + .38, h + .38, .12, 0x774228)
    const material = new THREE.MeshBasicMaterial({ map: print(width, height, paint), fog: false })
    add(new THREE.PlaneGeometry(w, h), material, x, y, 103).rotation.y = Math.PI
  }
}
