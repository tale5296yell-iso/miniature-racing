import { createMica } from './mica.js'
import { createPip } from './swift.js'
import { createVanta } from './vanta.js'

// 排気の光を左右のマフラーに合わせる。派生車は同じシャーシを使う。
const chassis = [
  [createMica, .46, .21, 1.86],
  [createPip, .54, .259, 1.67],
  [createVanta, .628, .43, 2.06],
]

export function createMachine(index) {
  if (!Number.isInteger(index) || index < 0 || index >= 2*chassis.length) throw new RangeError('未登録の車種')
  const [build, ...pipes] = chassis[index % chassis.length]
  const car = build(index >= chassis.length)
  car.userData.pipes = pipes
  return car
}
