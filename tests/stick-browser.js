import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { drive } from '../src/drive.js'

const file = process.argv[2]
assert.ok(file, '検査する単体HTMLのパスを指定してください')
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/chromium'})
try {
  const page = await browser.newPage({
    viewport:{width:780,height:360}, hasTouch:true, isMobile:true, offline:true
  })
  const failures = []
  page.on('pageerror', error => failures.push(error.message))
  page.on('console', msg => { if (msg.type()==='error') failures.push(msg.text()) })
  page.on('request', request => { if (/^https?:/.test(request.url())) failures.push(request.url()) })
  await page.setContent(await readFile(file, 'utf8'),{timeout:90000})
  const at = id => page.locator('#'+id)
  await at('timeMode').waitFor({timeout:90000})
  await at('timeMode').tap()
  const chooseControl = async id => {
    await at('options').tap()
    await at(id).tap()
    await at('closeOptions').tap()
  }
  const session = await page.context().newCDPSession(page)
  const touch = async (type,...touchPoints) => {
    await session.send('Input.dispatchTouchEvent',{type,touchPoints})
    // Chromium が次のフレームでまとめて渡す連続移動も、読み取り前に確実に処理させる。
    if (type==='touchMove') await page.evaluate(()=>new Promise(resolve=>
      requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  }
  const center = ({x,y,width,height},id=2) => ({id,x:x+width/2,y:y+height/2})
  const brakeHeld = () => at('brake').evaluate(node=>node.classList.contains('pressed'))
  const gauge = at('stickGauge')
  const check = async expected => {
    assert.ok(await gauge.isVisible(), '指を置いた間だけ目盛りを表示')
    const raw = await gauge.getAttribute('data-value')
    assert.ok(raw && Math.abs(Number(raw)-expected)<.002, '操舵の期待値 '+expected+'、実測 '+raw)
  }
  // 描画速度による試走時間の消費を避ける。端末入力と画面の回転は通常通り処理する。
  const start = () => page.evaluate(() => {
    const raf = window.requestAnimationFrame
    try {
      window.requestAnimationFrame = () => 0
      document.getElementById('race').click()
      document.getElementById('closeAtlas').click()
    } finally { window.requestAnimationFrame = raf }
  })

  await chooseControl('buttonsMode')
  await start()
  const brakeBox = await at('brake').boundingBox()
  const brake = center(brakeBox)
  const left = center(await at('left').boundingBox(),1)
  await touch('touchStart',left)
  assert.ok(await at('left').evaluate(node=>node.classList.contains('pressed')))
  await touch('touchEnd')
  await at('stop').tap()
  await chooseControl('stickMode')
  await start()
  assert.equal(await at('left').isVisible(),false)
  assert.deepEqual(await at('brake').boundingBox(),brakeBox)
  const point = (x,y=260,id=1) => ({x,y,id})
  for (const p of [point(155,32),point(420)]) {
    await touch('touchStart',p)
    assert.equal(await gauge.isVisible(),false)
    await touch('touchEnd')
  }
  for (const p of [point(25),point(25,353),point(180,353)]) {
    await touch('touchStart',p)
    await check(0)
    await touch('touchMove',point(5,p.y))
    await check(-1)
    await touch('touchMove',point(p.x+48,p.y))
    await check(1)
    await touch('touchMove',p)
    await check(0)
    await touch('touchEnd')
    assert.equal(await gauge.isVisible(),false)
  }
  // 右へ限界を超えて動かしても起点は変わらない。上下移動は無視する。
  await touch('touchStart',point(145))
  await check(0)
  for (const [dx,value] of [[4,0],[26,.4125],[48,1],[96,1],[0,0],[-26,-.4125],[-48,-1]]) {
    await touch('touchMove',point(145+dx,165))
    await check(value)
  }
  await touch('touchEnd')
  assert.equal(await gauge.isVisible(),false)
  // 置き直し、境界を越えても役割を保持、操舵だけ解除。
  const origin = point(305)
  await touch('touchStart',origin)
  await check(0)
  const across = point(440)
  await touch('touchMove',point(331))
  await check(.4125)
  await touch('touchMove',across)
  await check(1)
  assert.equal(await brakeHeld(),false)
  await touch('touchStart',across,brake)
  assert.ok(await brakeHeld())
  await touch('touchEnd',across)
  assert.equal(await gauge.isVisible(),false)
  assert.ok(await brakeHeld())
  await touch('touchEnd')
  // 制動を先に開始し、制動だけ解除。余分な指に操舵を移さない。
  await touch('touchStart',brake)
  await touch('touchStart',brake,origin)
  await touch('touchEnd',brake)
  assert.equal(await brakeHeld(),false)
  await check(0)
  const extra = point(170,215,3)
  await touch('touchStart',origin,extra)
  await touch('touchMove',point(257),extra)
  await check(-1)
  await touch('touchEnd',point(257))
  await touch('touchMove',point(200,215,3))
  assert.equal(await gauge.isVisible(),false)
  await touch('touchEnd')
  await touch('touchStart',origin)
  await touch('touchStart',origin,brake)
  await touch('touchCancel')
  assert.equal(await gauge.isVisible(),false)
  assert.equal(await brakeHeld(),false)

  // 入力時刻と描画時刻の両方で、速度に応じた換算が走行計算まで届くか確認する。
  await at('stop').tap()
  await page.evaluate(() => {
    let draw
    const raf = window.requestAnimationFrame
    const advance = callback => {
      try {
        window.requestAnimationFrame = fn => { draw = fn; return 0 }
        callback()
      } finally { window.requestAnimationFrame = raf }
    }
    document.getElementById('race').click()
    advance(() => document.getElementById('closeAtlas').click())
    window.sampleAt = (ms, render) => {
      performance.now = () => ms
      if (render) advance(() => draw(ms))
    }
    for(const ms of [-3000,-3000,-2000,-1000,0])window.sampleAt(ms,true)
    window.sampleAt(550,false)
  })
  await touch('touchStart',point(145))
  await touch('touchMove',point(171))
  await check(.4125)
  await page.evaluate(()=>window.sampleAt(880,false))
  await touch('touchStart',point(171),brake)
  await touch('touchMove',point(119),brake)
  await check(-.4125)
  const actual = await page.evaluate(()=>{
    window.sampleAt(1200,true)
    delete performance.now
    return document.getElementById('progress').value
  })
  const tick = drive(true)
  tick(.55)
  tick(.88,.4125,false,true)
  const expected = tick(1.20,-.4125,true,true)
  assert.ok(Math.abs(actual-expected.s)<1e-6, '切り返し後の進み具合 '+actual+'、期待値 '+expected.s)
  assert.equal(await at('speed').textContent(), (expected.speed/10.6).toFixed(2)+'倍')
  await touch('touchCancel')

  // 縦向き固定での画面上の右は、端末座標では下、反転後は上。
  await page.setViewportSize({width:360,height:780})
  assert.ok(await at('run').isVisible())
  await at('stop').tap()
  await at('flip').waitFor()
  for (const reverse of [false,true]) {
    if (reverse) await at('flip').tap()
    await start()
    const onScreen = x => reverse ? point(260,780-x) : point(100,x)
    await touch('touchStart',onScreen(25))
    await check(0)
    await touch('touchMove',onScreen(5))
    await check(-1)
    await touch('touchEnd')
    await touch('touchStart',onScreen(135))
    await touch('touchMove',onScreen(161))
    await check(.4125)
    await touch('touchMove',onScreen(87))
    await check(-1)
    const pedal = center(await at('brake').boundingBox())
    await touch('touchStart',onScreen(87),pedal)
    assert.ok(await brakeHeld())
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
    assert.equal(await gauge.isVisible(),false)
    assert.equal(await brakeHeld(),false)
    await touch('touchEnd')
    await at('stop').tap()
  }
  await chooseControl('buttonsMode')
  await start()
  assert.ok(await at('right').isVisible())
  assert.equal(await gauge.isVisible(),false)
  assert.deepEqual(failures,[])
  console.log('単体版のオフライン起動、方式切替、ブレーキ位置、可動域、両指と解除、縦固定両方向を確認')
} finally {
  await browser.close()
}
