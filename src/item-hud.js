import './item-hud.css'
import {GATE_LOSS} from './traps.js'

const icons = {
  pulse:'<path fill="none" stroke="currentColor" stroke-width="4" d="M3 12l9-8 9 8M3 21l9-8 9 8"/>',
  miss:'<path stroke="currentColor" stroke-width="5" d="M4 4l16 16M20 4L4 20"/>',
  contact: '<path fill="currentColor" d="M1 6h4l5 6-5 6H1l5-6zm22 0h-4l-5 6 5 6h4l-5-6zM11 1h2v7h-2zm0 15h2v7h-2z"/>',
  tape: '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M12 12a2 2 0 1 1 2-2 4 4 0 0 1-8 0 6 6 0 0 1 12 0 8 8 0 0 1-16 0M10 18h8"/><path fill="currentColor" d="m16 13 7 5-7 5z"/>',
  jump:'<path fill="currentColor" d="M2 19h20V5z"/><path stroke="white" fill="none" stroke-width="2" d="M2 12L14 3M6 3h8v7"/>',
  crash:'<path fill="currentColor" d="M1 9l8-3 3 8-8 3zM13 2h8v8h-8zM14 14h8v8h-8z"/>',
  pencil: '<path fill="#ffba4b" d="m3 15 11-11 6 6L9 21l-7 1z"/><path fill="#ff8163" d="m14 4 2-2q2-2 4 0l2 2q2 2 0 4l-2 2z"/><path fill="#fff3d6" d="m3 15 6 6-7 1zM13 5l2-2 6 6-2 2z"/><path fill="#562d22" d="m2 22 .5-3 2.5 2.5z"/>',
}

const events = {
  splash: ['jump','水たまり　横滑り'],
  pulse: ['pulse','ゲート急加速！','#70ffda'],
  miss: ['miss',`ゲートで${GATE_LOSS*100}%減速`,'#ff9292'],
  tape: ['tape', 'ゼンマイ加速'],
  jump: ['jump', 'ジャンプ加速！'],
  crash: ['crash', '積み木で減速'],
  hit: ['pencil', '鉛筆で減速'],
}
const contact = ['contact', '車と接触　減速']
const landing = ['jump','ジャンプ！']
const passed = ['pulse','ゲート成功！','#70ffda']
const ahead = ['pencil','前方に鉛筆']
const left = ['pencil', '鉛筆が左へ']
const right = ['pencil', '鉛筆が右へ']

// 走行中は状態が切り替わった時だけ書き換える。
function badge(container) {
  const node = document.createElement('div')
  node.hidden = true
  container.append(node)
  let previous = null
  return entry => {
    if (entry === previous) return
    previous = entry
    node.hidden = !entry
    if (!entry) return node.replaceChildren()
    const [icon, label, ink=''] = entry
    node.style.setProperty('--ink',ink)
    node.dataset.icon = icon
    node.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24">${icons[icon]}</svg>${label}`
  }
}

export function createItemHud(run) {
  const hud = document.createElement('div')
  hud.id = 'itemHud'
  hud.setAttribute('role', 'status')
  run.querySelector('.meters').append(hud)
  const warn = badge(hud)
  const flash = badge(hud)

  return function update({items,padActive,contactTime}) {
    const event=events[items?.event]
    warn(items?.warning ? (items.pencilDirection<0 ? left : items.pencilDirection>0 ? right : ahead) : null)
    if(event===events.pulse)return flash(padActive ? event : passed)
    if(contactTime>0 && event!==events.hit && event!==events.crash && event!==events.miss)return flash(contact)
    flash(event===events.tape && !padActive ? null : event===events.jump && !padActive ? landing : event)
  }
}
