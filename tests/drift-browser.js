// 実際の単体HTMLへ操作列を送る。時刻を進めて要所で描画するためfps測定には使わない。
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { drive,PROFILES } from '../src/drive.js'
import { radioControl } from './line.js'
import { stickValue } from '../src/stick.js'

const [file,folder]=process.argv.slice(2)
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/chromium'})
try {
  const page=await browser.newPage({viewport:{width:780,height:360},offline:true,isMobile:true,hasTouch:true})
  page.setDefaultTimeout(120000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('request',request=>{if(/^https?:/.test(request.url()))errors.push(request.url())})
  const shot=async name=>{
    if(folder) await page.screenshot({path:folder+'/drift-'+name+'.jpg',quality:96})
  }
  await page.setContent(await readFile(file,'utf8'))
  await page.locator('#timeMode').tap()
  await shot('menu')
  await page.locator('#options').tap()
  assert.ok(await page.locator('#settings').isVisible())
  await shot('settings')
  for (const id of ['wallLegacy','wallB','wallA','drift','drift','smoke','smoke']) {
    await page.locator('#'+id).tap()
    if(id.startsWith('wall'))assert.equal(await page.locator('#'+id).getAttribute('aria-pressed'),'true')
  }
  for(const id of ['drift','smoke']) assert.equal(await page.locator('#'+id).getAttribute('aria-pressed'),'true')
  await page.locator('#closeOptions').tap()
  await page.locator('#race').tap()
  assert.ok(await page.locator('#closeAtlas').isEnabled())
  const profile=PROFILES[0], tick=drive(true,profile)
  const commands=[]
  let p=tick(0), slide, ready, boost
  for(let n=0;n<500&&!p.finished;n++){
    const {dx,brake}=radioControl(p,profile)
    commands.push({time:n*100,dx,brake})
    p=tick((n+1)/10,stickValue(dx),brake,true)
    if(p.drifting&&!p.ready&&Math.abs(p.slip)>.14)slide=p
    if(!ready&&p.ready)ready=p
    if(!boost&&p.boost&&p.boostTime>=.1)boost=p
  }
  assert.ok(p.finished&&p.hits===0&&p.boosts===1&&slide&&ready&&boost)
  await page.evaluate(commands=>{
    const el=id=>document.getElementById(id)
    let draw, time=0, held=false, index=0
    const stick=el('stick'), brake=el('brake')
    const pointer=(node,type,id,x=150)=>node.dispatchEvent(new PointerEvent(type,{
      pointerId:id,button:0,clientX:x,clientY:260,pointerType:'touch'
    }))
    stick.setPointerCapture=brake.setPointerCapture=()=>{}
    const raf=window.requestAnimationFrame
    const step=callback=>{
      try {
        window.requestAnimationFrame=f=>{draw=f;return 0}
        performance.now=()=>time
        callback()
      } finally {
        delete performance.now
        window.requestAnimationFrame=raf
      }
    }
    step(()=>{
      el('closeAtlas').click()
      for(time of [-3000,-3000,-2000,-1000,0])draw(time)
      pointer(stick,'pointerdown',1)
    })
    window.travel=ms=>{
      step(()=>{
        while(index<commands.length && commands[index].time<ms-.001) {
          const c=commands[index++]
          time=c.time
          pointer(stick,'pointermove',1,150+c.dx)
          if (c.brake!==held) {
            pointer(brake,c.brake?'pointerdown':'pointerup',2,682)
            if(!c.brake)pointer(brake,'lostpointercapture',2,682)
          }
          held=c.brake
        }
        time=ms
        draw(ms)
      })
      return [el('progress').value,el('run').dataset.drift]
    }
  },commands)
  for(const [phase,car] of [['slide',slide],['ready',ready],['boost',boost],['off',p]]){
    const [s,state]=await page.evaluate(ms=>window.travel(ms),car.time*1000)
    assert.ok(Math.abs(s-car.s)<1e-6)
    assert.equal(state,phase)
    await shot(phase)
    console.log(phase,s,car.time)
  }
  assert.equal(await page.locator('#hits').textContent(),'接触 0 回')
  assert.equal(await page.locator('#boosts').textContent(),'加速 1回')
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
