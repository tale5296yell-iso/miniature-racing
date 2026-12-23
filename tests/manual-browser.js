// 単体HTMLの入力経路に0.2秒ごとのスティックとブレーキを与える。
// 操作間の経過はゲーム側で計算する。描画は要所だけで、性能測定には使わない。
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { drive,PROFILES } from '../src/drive.js'
import { control } from './line.js'
import { stickValue } from '../src/stick.js'

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/chromium'})
try {
  const page=await browser.newPage({viewport:{width:780,height:360},offline:true,isMobile:true,hasTouch:true})
  page.setDefaultTimeout(120000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.setContent(await readFile(process.argv[2],'utf8'))
  await page.locator('#timeMode').tap()
  await page.locator('#race').tap()
  assert.ok(await page.locator('#closeAtlas').isEnabled())
  const profile=PROFILES[0], tick=drive(true,profile)
  const commands=[]
  let p=tick(0)
  for (let n=0;n<250 && !p.finished;n++) {
    const {dx,brake}=control(p,profile)
    commands.push({ms:n*200,dx,brake})
    p=tick((n+1)/5,stickValue(dx),brake,true)
  }
  assert.ok(p.finished && p.hits===0)
  const result=await page.evaluate(commands=>{
    const el=id=>document.getElementById(id)
    const raf=window.requestAnimationFrame
    let draw,time=0
    const stick=el('stick'), brake=el('brake')
    // 合成イベントはポインターを実際には取得できない。実タッチの捕捉は stick-browser.js で検査。
    const pointer=(node,type,id,x=150)=>node.dispatchEvent(new PointerEvent(type,{
      pointerId:id,button:0,clientX:x,clientY:260,pointerType:'touch'
    }))
    try {
      stick.setPointerCapture=brake.setPointerCapture=()=>{}
      window.requestAnimationFrame=f=>{draw=f;return 0}
      performance.now=()=>time
      el('closeAtlas').click()
      for(time of [-3000,-3000,-2000,-1000,0])draw(time)
      pointer(stick,'pointerdown',1)
      let held=false
      for (const c of commands) {
        time=c.ms
        pointer(stick,'pointermove',1,150+c.dx)
        if (c.brake!==held) pointer(brake,c.brake?'pointerdown':'pointerup',2,682)
        held=c.brake
      }
      time+=200
      draw(time)
      return [el('summary').hidden,el('finish').textContent,el('hits').textContent]
    } finally {
      delete stick.setPointerCapture
      delete brake.setPointerCapture
      delete performance.now
      window.requestAnimationFrame=raf
    }
  },commands)
  assert.deepEqual(errors,[])
  assert.deepEqual(result,[false,'ゴール　'+p.time.toFixed(3)+' 秒','接触 0 回'])
  console.log('手動の入力経路で完走',result.slice(1))
} finally {
  await browser.close()
}
