import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { drive, PROFILES, LENGTH, HAIRPIN, U_TURN, LAST_HAIRPIN } from '../src/drive.js'

const [file, captures] = process.argv.slice(2)
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/chromium'})
try {
  const page = await browser.newPage({viewport:{width:780,height:360},offline:true,isMobile:true,hasTouch:true})
  const errors = []
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{ if(/^https?:/.test(r.url())) errors.push(r.url()) })
  const el = id => page.locator('#'+id)
  const shot = async name => {
    if (!captures) return
    await page.screenshot({path:captures+'/long-'+name+'.jpg',quality:95})
  }
  await page.setContent(await readFile(file,'utf8'))
  await el('race').waitFor()
  await shot('menu')
  assert.match(await page.title(),/ISO RACING/)
  assert.match(await el('menu').textContent(),/いそレーシング/)
  // 走行計算の時間を進めて特定地点で表示を検査する。描画性能は測らない。
  await page.evaluate(()=>{
    const raf = window.requestAnimationFrame
    let draw
    window.atFrame = fn => {
      try {
        window.requestAnimationFrame = f => {draw=f;return 0}
        fn()
      } finally {window.requestAnimationFrame=raf}
    }
    window.simulate = ms => window.atFrame(()=>{
      performance.now = () => ms
      try {draw(ms)} finally {delete performance.now}
    })
  })
  const start = async id=>{
    assert.ok(await el(id).isVisible(),id)
    await page.evaluate(id=>{
      window.atFrame(()=>document.getElementById(id).click())
      for(const ms of [-3000,-3000,-2000,-1000,0])window.simulate(ms)
    },id)
  }
  const values = async ms => page.evaluate(ms=>{
    window.simulate(ms)
    return document.getElementById('progress').value
  },ms)
  for(const [index,profile] of PROFILES.entries()) {
    const choice=['original','sport','technical'][index]
    assert.equal(await el(choice).getAttribute('aria-pressed'),'true')
    assert.ok(profile.max >= 2*10.6)
    assert.equal(await el(choice).textContent(),profile.name)
    await el('options').tap()
    if (index===0) {
      assert.match(await el('guide').textContent(),/その向きに直進/)
      assert.equal(await el('stickMode').getAttribute('aria-pressed'),'true')
      assert.equal(await el('sound').getAttribute('aria-pressed'),'false')
      await el('sound').tap()
    }
    if (index===1) {
      await el('lines').tap()
      await page.emulateMedia({reducedMotion:'reduce'})
      await page.waitForFunction(()=>document.getElementById('lines').disabled)
      await page.emulateMedia({reducedMotion:'no-preference'})
      await page.waitForFunction(()=>!document.getElementById('lines').disabled)
      assert.equal(await el('lines').getAttribute('aria-pressed'),'false')
    }
    if (index===2) {
      await el('sound').tap()
      await el('lines').tap()
      await page.evaluate(()=>{window.AudioContext=undefined})
    }
    await start('auto')
    const opacity = () => el('streaks').evaluate(e=>Number(getComputedStyle(e).opacity))
    if (index!==1) assert.equal(await opacity(),0)
    const tick = drive(false,profile)
    let i=0
    const corners = [HAIRPIN,U_TURN,LAST_HAIRPIN]
    const locations=[14,HAIRPIN-18,HAIRPIN,262,337,U_TURN-18,U_TURN,470,625,752,LAST_HAIRPIN-18,LAST_HAIRPIN,924,948]
    for(const target of locations){
      let p
      do {p=tick(++i/120)} while (p.s<target && !p.finished)
      assert.ok(Math.abs(await values(p.time*1000)-p.s)<1e-5)
      const right = target===HAIRPIN-18 || target===HAIRPIN
      const warn = right || [U_TURN-18,U_TURN,LAST_HAIRPIN-18,LAST_HAIRPIN].includes(target)
      assert.equal(await el('warning').isVisible(),warn)
      if (warn) {
        assert.match(await el('bend').textContent(),right ? /右急カーブ.*減速/ : /左折り返し.*減速/)
        assert.equal(await el('warning').evaluate(e=>e.classList.contains('rightTurn')),right)
      }
      if (corners.includes(target)) assert.ok(p.speed<profile.max*.98,'急カーブ入口で減速')
      if (target===752) assert.equal(p.speed,profile.max,'直線で再加速')
      assert.equal(await el('streaks').isVisible(),index!==1)
      if (index!==1 && p.speed>15) assert.ok(await opacity()>0)
      assert.equal(await el('speed').textContent(),(p.speed/10.6).toFixed(2)+'倍')
      if (index===0) await shot(String(Math.round(target)))
      console.log(profile.name,target)
    }
    assert.equal(await el('mute').isVisible(),index<2)
    if (index===1) await el('mute').tap()
    assert.equal(await values(110000),LENGTH)
    assert.match(await el('score').textContent(),new RegExp(profile.name))
    if (index===2) assert.match(await el('score').textContent(),/再生不可/)
    assert.equal(await el('finish').textContent(),'ゴール　'+tick(110).time.toFixed(2)+' 秒')
    assert.equal(await el('hits').textContent(),'接触 0 回')
    if (index===2) await shot('summary')
    await el('runDetails').tap()
    await el('swap').tap()
  }
  await el('timeMode').tap()
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForFunction(()=>document.getElementById('lines').disabled)
  // キー操作の時刻も描画に合わせ、左壁は無操作、右壁は右を押し続けて接触する。
  const key = (ms,type,key) => page.evaluate(({ms,type,key})=>{
    try {
      performance.now = () => ms
      window.dispatchEvent(new KeyboardEvent(type,{key}))
    } finally { delete performance.now }
  },{ms,type,key})
  for (const [index,profile] of PROFILES.entries()) for (const wall of [-1,1]) {
    await el(['original','sport','technical'][index]).tap()
    await el('race').tap()
    await start('closeAtlas')
    assert.ok(!await el('streaks').isVisible())
    const toward = wall===1 ? 'ArrowRight' : 'ArrowLeft'
    const away = wall===1 ? 'ArrowLeft' : 'ArrowRight'
    const initial = wall===1 ? 1 : 0
    if (initial) await key(0,'keydown',toward)
    const tick = drive(true,profile)
    let before, contact = tick(0)
    for (let i=1;i<=240 && !contact.hits;i++) {
      before = contact
      contact = tick(i/120,initial)
    }
    assert.equal(contact.hits,1)
    assert.equal(Math.sign(contact.side),wall)
    assert.ok(contact.speed >= before.speed*.7)
    if (initial) assert.ok(contact.speed <= before.speed*.8,'強い接触で車速を7〜8割残す')
    const check = async p => {
      assert.ok(Math.abs(await values(p.time*1000)-p.s)<1e-5)
      assert.ok(p.speed>0)
      assert.equal(await el('speed').textContent(),(p.speed/10.6).toFixed(2)+'倍')
      assert.equal(await el('warning').isVisible(),false)
    }
    await check(contact)
    const glide = tick(1.95,initial)
    await check(glide)
    assert.ok(glide.s>contact.s && glide.distance>contact.distance)
    if (index===0) await shot(initial ? 'wall-right' : 'bridge')
    if (!initial) await key(1950,'keydown',toward)
    const held = tick(2.55,wall)
    await check(held)
    assert.ok(held.s>glide.s,'壁に向けて切っても走行を続ける')
    await key(2550,'keyup',toward)
    await key(2550,'keydown',away)
    const exit = tick(3.1,-wall)
    await check(exit)
    assert.ok(exit.s>held.s && exit.side*wall<held.side*wall,'逆に切ると壁から離れる')
    await key(3100,'keyup',away)
    await el('stop').tap()
  }
  assert.equal(await page.locator('#history tr').count(),3,'中断した手動走行は記録に含めない')
  await el('options').tap()
  for (let i=0;i<3;i++) {
    await start(i===0 ? 'auto' : 'again')
    assert.equal(await values(110000),LENGTH)
  }
  assert.equal(await page.locator('#history tr').count(),5,'履歴は直近5走')
  assert.deepEqual(errors,[])
  console.log('3速度の自動完走、急カーブの減速と方向予告、手動の左右接触後の速度・進捗・切り返し、履歴を確認')
} finally {
  await browser.close()
}
