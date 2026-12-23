import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { drive } from '../src/drive.js'

const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || '/usr/bin/chromium' })
const server = await preview({preview:{host:'127.0.0.1',port:0}})
try {
  const page = await browser.newPage({viewport:{width:780,height:360},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(90000)
  const failures = []
  page.on('pageerror',e=>failures.push(e.message))
  page.on('console',msg=>{ if (msg.type()==='error') failures.push(msg.text()) })
  const port = server.httpServer.address().port
  await page.goto('http://127.0.0.1:'+port)
  const button = id => page.locator('#'+id)
  await button('timeMode').tap({timeout:270000})
  await button('options').tap()
  assert.equal(await button('stickMode').getAttribute('aria-pressed'),'true')
  await button('buttonsMode').tap()
  const size = await button('size').textContent()
  assert.match(size,/1560 × 720/)
  await button('low').tap()
  assert.equal(await button('size').textContent(),size)
  await button('closeOptions').tap()
  assert.ok(await button('race').isVisible())
  // ソフトウェア描画では操作を送るだけで走行が終わりうるため、
  // ボタン操作の検査だけ初回フレーム前で保持する。自動・手動の完走は実時間。
  const frozenRun = () => page.evaluate(() => {
    const raf = window.requestAnimationFrame
    try {
      window.requestAnimationFrame = () => 0
      document.getElementById('race').click()
      document.getElementById('closeAtlas').click()
    } finally {
      window.requestAnimationFrame = raf
    }
  })
  const touch = await page.context().newCDPSession(page)
  const finger = async (id,name) => {
    const {x,y,width,height} = await button(name).boundingBox()
    return {id,x:x+width/2,y:y+height/2}
  }
  await frozenRun()
  const left = await finger(1,'left'), right = await finger(2,'right')
  const press = (type,...touchPoints) => touch.send('Input.dispatchTouchEvent',{type,touchPoints})
  await press('touchStart',left)
  assert.ok(await button('left').evaluate(b=>b.classList.contains('pressed')))
  await press('touchStart',left,right)
  assert.equal(await page.locator('.pressed').count(),0)
  await press('touchEnd',left)
  assert.ok(await button('right').evaluate(b=>b.classList.contains('pressed')))
  await press('touchCancel')
  assert.equal(await page.locator('.pressed').count(),0)
  await page.setViewportSize({width:360,height:780})
  assert.ok(await button('run').isVisible())
  await button('stop').tap()
  await button('flip').waitFor()
  assert.equal(await button('notice').isVisible(),false)
  assert.equal(await button('view').evaluate(c=>c.width),1560)
  const before = await button('race').boundingBox()
  await button('flip').tap()
  const after = await button('race').boundingBox()
  assert.ok(Math.abs(before.x + after.x + after.width - 360) < 2)
  await frozenRun()
  const steer = await finger(1,'right'), brake = await finger(2,'brake')
  await press('touchStart',steer)
  await press('touchStart',steer,brake)
  assert.equal(await page.locator('.pressed').count(),2)
  await press('touchEnd',steer)
  assert.equal(await page.locator('.pressed').count(),1)
  assert.ok(await button('brake').evaluate(b=>b.classList.contains('pressed')))
  await press('touchEnd')
  assert.equal(await page.locator('.pressed').count(),0)
  await button('stop').tap()
  await button('options').tap()
  await button('auto').tap()
  await button('summary').waitFor({timeout:270000})
  assert.equal(await page.locator('#history tr').count(),1)
  assert.match(await button('score').textContent(),/軽量・自動/)
  assert.equal(await button('finish').textContent(),'ゴール　'+drive(false)(120).time.toFixed(2)+' 秒')
  assert.match(await button('hits').textContent(),/ 0 回/)
  await page.evaluate(() => {
    document.getElementById('again').click()
    document.getElementById('stop').click()
  })
  await page.setViewportSize({width:780,height:360})
  await button('flip').waitFor({state:'hidden'})
  await button('options').tap()
  await button('high').tap()
  await button('closeOptions').tap()
  await button('race').tap()
  await button('closeAtlas').tap()
  // 無操作でも壁に沿って走り続け、接触数が結果に残る。
  const manual = drive(true)(120)
  assert.ok(manual.finished && manual.hits>0)
  await button('summary').waitFor({timeout:270000})
  assert.match(await button('score').textContent(),/C 質感・手動 ボタン/)
  assert.equal(await button('finish').textContent(),'ゴール　'+manual.time.toFixed(3)+' 秒')
  assert.equal(await button('hits').textContent(),'接触 '+manual.hits+' 回')
  assert.equal(await page.locator('#history tr').count(),2)
  assert.deepEqual(failures,[])
  console.log('2画質、同一解像度、左右同時入力・解除、反転後の操舵と制動、再試走、自動と手動無操作の完走、接触数を確認')
} finally {
  await browser.close()
  await server.close()
}
