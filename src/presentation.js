import './presentation.css'
import {DASH_LIMIT} from './start.js'
import {paints} from './rival-view.js'

// タイトルと同じ角を落とした字形。端末に太字フォントがなくても輪郭を保つ。
const symbols = [
  ['GO!', 88, 'M7 0H34V10H11V31H23V25H17V16H34V35L28 41H7L0 34V7Z M45 0H65L72 7V34L65 41H45L38 34V7Z M49 10V31H61V10Z M76 0H88L87 27H77Z M77 31H87V41H77Z'],
  ['1', 22, 'M0 8L10 0H22V41H10V13L0 20Z'],
  ['2', 34, 'M0 0H27L34 7V19L28 25H11V31H34V41H0V22L6 16H23V10H0Z'],
  ['3', 34, 'M0 0H27L34 7V16L30 20L34 24V34L27 41H0V31H23V25H7V16H23V10H0Z'],
  ['FINISH!', 187, 'M0 0H27V10H11V17H25V27H11V41H0Z M31 0H42V41H31Z M47 0H58L70 21V0H81V41H70L58 20V41H47Z M86 0H97V41H86Z M108 0H132V10H112V16H126L132 22V35L126 41H101V31H121V25H107L101 19V7Z M136 0H147V16H159V0H170V41H159V26H147V41H136Z M175 0H187L186 27H176Z M176 31H186V41H176Z'],
]

function clock(seconds) {
  if (!Number.isFinite(seconds)) return '走行中'
  const ms = Math.round(seconds * 1000)
  return Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(3).padStart(6, '0')
}

function pedalHint(number, braking) {
  if (number === 0) return braking ? '今、離そう！' : ''
  if (braking) return 'そのまま長押し'
  return number === 1 ? '今、ブレーキ長押し' : '1 でブレーキ長押し'
}

export function createPresentation() {
  const root = document.createElement('div')
  root.id = 'presentation'
  root.hidden = true
  root.innerHTML = `
    <div class="signal" role="status">
      <div class="signalMark"></div>
      <b class="dashWin" hidden>ダッシュ成功！</b>
    </div>
    <div class="dashHint" hidden><b></b><span>GO! で離してダッシュ</span></div>
    <div class="standings" hidden>
      <header><span></span><strong></strong></header>
      <ol></ol>
    </div>`
  document.querySelector('main').append(root)
  const mark = root.querySelector('.signalMark')
  const win = root.querySelector('.dashWin')
  const hint = root.querySelector('.dashHint')
  const board = root.querySelector('.standings')
  const list = board.querySelector('ol')
  let phase, lastHint, won, lastRows

  function reset() {
    root.hidden = true
    phase = lastHint = lastRows = null
    won = false
    hint.hidden = win.hidden = true
  }

  function show(next) {
    if (phase === next) return
    phase = next
    root.hidden = false
    board.hidden = next !== 'results'
    mark.parentElement.hidden = !board.hidden
    if (!board.hidden) return
    const [label, width, path] = symbols[next]
    mark.dataset.label = label
    mark.innerHTML = `<svg role="img" aria-label="${label}" viewBox="0 0 ${width} 41">
      <path fill-rule="evenodd" d="${path}"/>
    </svg>`
  }

  function count(seconds, braking, dash, racing) {
    if (seconds >= .85) {
      if (!root.hidden) reset()
      return
    }
    const number = Math.ceil(-seconds)
    show(number)
    if (racing && dash) won = true
    if (won && number === 0 && win.hidden) win.hidden = false
    const message = racing && !won && seconds<=DASH_LIMIT ? pedalHint(number, braking) : ''
    if (message === lastHint) return
    lastHint = message
    hint.hidden = !message
    hint.firstElementChild.textContent = message
    hint.lastElementChild.hidden = !number
    hint.classList.toggle('hold', braking)
    hint.classList.toggle('press', number === 1 && !braking)
  }

  function finish(elapsed, rows) {
    if (elapsed < .9 && phase !== 'results') return show(4)
    show('results')
    // 全車の順位と時刻はゴール時に確定。演出の途中で表を作り直さない。
    if (rows === lastRows) return
    lastRows = rows
    const self = rows.find(row => row.id === 0)
    const solo = rows.length === 1
    board.querySelector('header span').textContent = solo ? 'ゴールタイム' : self.rank + ' 位'
    board.querySelector('strong').textContent = clock(self.time)
    list.replaceChildren(...rows.map(row => {
      const li = document.createElement('li')
      li.innerHTML = '<b></b><span></span><em>自分</em><time></time>'
      li.firstElementChild.textContent = solo ? '' : row.rank
      li.querySelector('span').textContent = row.name
      li.querySelector('em').hidden = row.id !== 0
      li.lastElementChild.textContent = solo ? '' : clock(row.time)
      if(!solo && row.id)li.style.setProperty('--car',row.name.startsWith('CPU') ? paints[row.id-1] : '#ffd073')
      li.classList.toggle('self', row.id === 0)
      return li
    }))
    board.classList.toggle('solo', solo)
  }

  reset()
  return {count, finish, reset}
}
