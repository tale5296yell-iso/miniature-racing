// 単体HTMLで2走を比べる。仮想時刻で進め、実機性能の判断には使わない。
import {chromium} from 'playwright-core'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {drive} from '../src/drive.js'
const [file,folder]=process.argv.slice(2)
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/chromium'})
try {
  const page=await browser.newPage({viewport:{width:780,height:360},offline:true,isMobile:true,hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())})
  page.setDefaultTimeout(120000)
  await page.setContent(await readFile(file,'utf8'))
  const el=id=>page.locator('#'+id)
  const tap=id=>el(id).tap()
  const shot=async name=>{
    if(folder)await page.screenshot({path:folder+'/challenge-'+name+'.jpg',quality:95})
  }
  await tap('ghostMode')
  assert.match(await el('recordTitle').innerText(),/まず1周/)
  await tap('race')
  assert.match(await el('raceModeLabel').innerText(),/最初の1周/)
  assert.ok(await el('reverseCourse').isEnabled())
  await tap('reverseCourse')
  await tap('leaveAtlas')
  assert.equal(await el('direction').innerText(),'順走')
  await shot('empty')
  await tap('timeMode')
  await page.evaluate(()=>{
    let draw
    const step=fn=>{
      const raf=requestAnimationFrame
      try {window.requestAnimationFrame=f=>{draw=f;return 0};fn()} finally {window.requestAnimationFrame=raf}
    }
    window.now=0
    performance.now=()=>window.now
    window.begin=id=>{
      window.now=0
      step(()=>{document.getElementById(id).click();for(window.now of [-3000,-3000,-2000,-1000,0])draw(window.now)})
    }
    window.frameAt=ms=>{window.now=ms;step(()=>draw(ms))}
    window.brake=(ms,down)=>{
      window.now=ms
      window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{key:' '}))
    }
  })
  const start=async id=>{
    assert.ok(await el(id).isVisible(),id)
    await page.evaluate(id=>window.begin(id),id)
  }
  const frame=ms=>page.evaluate(ms=>window.frameAt(ms),ms)
  await tap('race')
  await start('closeAtlas')
  await frame(60000)
  assert.ok(await el('challenge').isVisible())
  const first=drive(true)(60).time
  assert.equal(await el('finish').textContent(),'ゴール　'+first.toFixed(3)+' 秒')
  await shot('first')
  await start('challenge')
  assert.equal(await el('delta').textContent(),'同タイム')
  await page.evaluate(()=>{window.brake(1200,true);window.brake(2300,false)})
  await frame(2400)
  assert.match(await el('delta').textContent(),/遅れ/)
  await shot('ghost')
  await frame(60000)
  assert.match(await el('verdict').textContent(),/敗北/)
  await shot('result')
  await start('challenge')
  await frame(2400)
  assert.match(await el('delta').textContent(),/先行/)
  await tap('stop')
  await tap('timeMode')
  assert.ok((await el('recordTitle').textContent()).includes(first.toFixed(3)),'対戦に負けた後も最速タイムを保つ')
  await tap('ghostMode')
  assert.match(await el('recordTitle').innerText(),/前走/)
  await shot('menu')
  await tap('sport')
  await tap('options')
  await tap('wallB')
  await tap('drift')
  await tap('closeOptions')
  await tap('race')
  assert.match(await el('raceModeLabel').innerText(),/前走の条件/)
  assert.match(await el('raceInfo').innerText(),/MICA.*50cc.*1周/)
  assert.ok(await el('reverseCourse').isDisabled())
  assert.equal(await el('normalCourse').getAttribute('aria-pressed'),'true')
  await tap('leaveAtlas')
  assert.equal(await el('sport').getAttribute('aria-pressed'),'true')
  await tap('race')
  await start('closeAtlas')
  assert.ok(await el('gap').isVisible())
  for(const id of ['original','wallA','drift'])assert.equal(await el(id).getAttribute('aria-pressed'),'true')
  await frame(60000)
  assert.match(await el('verdict').textContent(),/勝利/)
  await start('challenge')
  await frame(60000)
  assert.match(await el('verdict').textContent(),/引き分け/)
  assert.equal(await page.locator('#history tr').count(),4)
  // 1/120秒だけ違い、百分の一秒だと両者53.83秒に見えてしまう組み合わせ。
  for(const steps of [17,22]){
    await start(steps===17 ? 'again' : 'challenge')
    await page.evaluate(n=>{window.brake(1200,true);window.brake(1200+n*1000/120,false)},steps)
    await frame(60000)
  }
  assert.equal(await el('finish').textContent(),'ゴール　53.833 秒')
  assert.match(await el('verdict').textContent(),/53\.825秒.*0\.008秒差で敗北/)
  assert.equal(await page.locator('#history tr').count(),5)
  assert.deepEqual(errors,[])
  console.log('手動完走・交代・前走比・中断・設定の切替・勝敗と引き分けを確認')
}finally{await browser.close()}
