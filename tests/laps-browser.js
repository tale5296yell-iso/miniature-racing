// 単体HTMLをオフラインで操作。走行時刻は仮想で、実機の性能は測らない。
import {chromium} from 'playwright-core'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {drive,LENGTH,PROFILES,selectCourse} from '../src/drive.js'
import {createRace} from '../src/race.js'

const [file,folder]=process.argv.slice(2)
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/chromium'})
try {
  const page=await browser.newPage({viewport:{width:780,height:360},offline:true,isMobile:true,hasTouch:true})
  const errors=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await page.setContent(await readFile(file,'utf8'))
  const el=id=>page.locator('#'+id)
  const tap=id=>el(id).tap()
  const shot=async name=>{
    if(folder)await page.screenshot({path:folder+'/laps-'+name+'.png'})
  }
  await el('race').waitFor()
  // 開始ボタンも実際にタップし、次に予約された走行フレームだけを進める。
  await page.evaluate(()=>{
    let draw,now=0
    performance.now=()=>now
    window.requestAnimationFrame=fn=>{draw=fn;return 1}
    window.cancelAnimationFrame=()=>{draw=null}
    window.frameAt=ms=>{
      const frame=draw
      draw=null
      now=ms
      frame(ms)
    }
  })
  const jump=ms=>page.evaluate(ms=>window.frameAt(ms),ms)
  const options=[1,2,3,5]
  async function home(laps){
    for(const n of options){
      const button=el('laps'+n)
      assert.ok(await button.isVisible(),button.toString())
      assert.equal(await button.textContent(),n+'周')
      assert.equal(await button.getAttribute('aria-pressed'),String(n===laps),'選択中の周回数')
    }
    assert.ok(await el('race').isVisible())
  }
  async function course(laps,reverse=false){
    await tap('race')
    assert.match(await el('raceInfo').innerText(),new RegExp(laps+'周$'))
    if(reverse)await tap('reverseCourse')
    await tap('closeAtlas')
  }
  async function hud(current,laps){
    assert.ok(await el('lap').isVisible())
    assert.equal(await el('lap').textContent(),current+'/'+laps+' 周')
    assert.equal(await el('progress').evaluate(p=>p.max),LENGTH*laps)
  }
  await home(2)
  await tap('laps1')
  await home(1)
  await tap('laps2')
  await home(2)

  for(const laps of [3,5]){
    const reverse=laps===5
    await tap('laps'+laps)
    await home(laps)
    await shot('home-'+laps)
    await course(laps,reverse)
    assert.equal(await el('direction').textContent(),reverse?'逆走':'順走')
    // 同条件の無操作走行から周回線の通過時刻を求め、通知が出ている間に描画する。
    selectCourse(reverse)
    const field=createRace(6,PROFILES[0],laps)
    const result=drive(true,PROFILES[0],{field})(350)
    assert.ok(result.finished)
    assert.equal(result.lapTimes.length,laps)
    for(const ms of [-3000,-3000,-2000,-1000,0])await jump(ms)
    await hud(1,laps)
    assert.ok(await el('lapBanner').isHidden())
    for(const current of [2,laps]){
      const crossing=result.lapTimes.slice(0,current-1).reduce((a,b)=>a+b)
      await jump(crossing*1000+250)
      await hud(current,laps)
      assert.ok(await el('lapBanner').isVisible())
      const label=current===laps?'最終ラップ':current+'周目'
      assert.equal(await el('lapBanner').textContent(),label+'　'+result.lapTimes[current-2].toFixed(2)+'秒')
    }
    await shot('final-'+laps)
    await jump(350000)
    assert.ok(await el('summary').isVisible())
    await tap('runDetails')
    assert.equal(await el('finish').textContent(),'ゴール　'+result.time.toFixed(3)+' 秒')
    assert.deepEqual(await page.locator('#split span:visible').allTextContents(),
      result.lapTimes.map((seconds,i)=>(i+1)+'周目 '+seconds.toFixed(3)+'秒'))
    assert.match(await page.locator('#history tr').first().innerText(),new RegExp((reverse?'逆':'順')+'.*'+laps+'周'))
    await shot('result-'+laps)
    await tap('again')
    await hud(1,laps)
    assert.ok(await el('lapBanner').isHidden())
    await tap('stop')
    await home(laps)
    console.log(laps+'周の通知・完走タイム・再戦を確認')
  }

  for(const mode of ['timeMode','ghostMode']){
    await tap(mode)
    for(const n of options)assert.ok(await el('laps'+n).isHidden())
    await course(1)
    assert.equal(await el('gap').isVisible(),mode==='ghostMode')
    for(const ms of [-3000,-3000,-2000,-1000,0])await jump(ms)
    assert.ok(await el('lap').isHidden())
    assert.ok(await el('lapBanner').isHidden())
    assert.equal(await el('progress').evaluate(p=>p.max),LENGTH)
    await jump(75000)
    assert.ok(await el('summary').isVisible())
    await tap('runDetails')
    assert.match(await el('split').innerText(),/直線.*マグの折り返し/s)
    if(mode==='ghostMode')assert.match(await el('verdict').innerText(),/引き分け/)
    await tap('back')
  }
  await tap('raceMode')
  await home(5)
  assert.deepEqual(errors,[])
  console.log('タイムアタックとゴーストは逆走1周、レースへ戻ると5周を確認')
}finally{await browser.close()}
