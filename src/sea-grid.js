import {PlaneGeometry} from 'three'

// 旧海面の1マス（1.8）を単位に、近くは毎列、中距離は2列、遠くは4列おき。
// 同じ行・列を最後まで使い、密度の境界にも共有頂点を置く。
export function seaGrid() {
  const axis=[]
  for (let i=0;i<=200;i+=i<52 ? 1 : i<100 ? 2 : 4) axis.push(i)
  const half=axis.length-1, size=half*2
  const grid=new PlaneGeometry(size,size,size,size)
  const pos=grid.attributes.position
  const at=i=>Math.sign(i)*axis[Math.abs(i)]
  for(let i=0;i<pos.count;i++) pos.setXY(i,at(pos.getX(i)),at(pos.getY(i)))
  grid.deleteAttribute('normal')
  grid.deleteAttribute('uv')
  return grid
}

// 中心は4マスごとに移動。移動前に消える列を隣へ重ねておく。
// 境界（52、100）から丸め誤差の最大2マスを引いた所で重ね終える。
export const seaVertex=`
  vec3 origin=modelMatrix[3].xyz;
  vec2 eye=(cameraPosition.xz-origin.xz)/1.8;
  vec2 cell=position.xy*vec2(1.,-1.)+4.*floor(eye*.25+.5);
  cell-=mod(cell,2.)*smoothstep(vec2(42.),vec2(50.),abs(cell-eye));
  cell-=mod(cell,4.)*smoothstep(vec2(80.),vec2(98.),abs(cell-eye));
  p=origin+vec3(cell.x,0.,cell.y)*1.8;
`
