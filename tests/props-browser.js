// 実際の単体HTMLへ操作列を送る。時刻を進めて要所で描画するためfps測定には使わない。
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import {drive,PROFILES,pose,curvature,route,selectCourse} from '../src/drive.js'
import {createRace} from '../src/race.js'
import {radioControl} from './line.js'
import {stickValue} from '../src/stick.js'
const [file,folder]=process.argv.slice(2)
const fast=process.argv.includes('--150cc')
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/chromium'})
try {
  const page=await browser.newPage({viewport:{width:780,height:360},offline:true,isMobile:true,hasTouch:true})
  page.setDefaultTimeout(120000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('request',request=>{if(/^https?:/.test(request.url()))errors.push(request.url())})
  const shot=async name=>{
    if(folder && !folder.startsWith('--')) await page.screenshot({path:folder+(fast?'/fast-':'/props-')+name+'.jpg',quality:96,animations:"disabled"})
  }
  await page.setContent(await readFile(file,'utf8'))

  await page.locator('#race').tap()
  await page.locator('#toggleGuide').tap()
  await shot('guide')
  await page.locator('#leaveAtlas').tap()
  await page.locator('#laps1').tap()
  if(fast)await page.locator('#technical').tap()
  const b=PROFILES[fast?2:0]
  for(const rev of [false,true]){
    await page.locator('#race').tap()
    if(rev)await page.locator('#reverseCourse').tap()
    selectCourse(rev)
    const commands=[],frames=[]
    const field=createRace(6,b,1)
    const tick=drive(true,b,{field})
    if(!rev)tick.dash()
    let p=tick(0)
    for(let n=0;n<650&&!p.finished;n++){
      let {dx,brake}=radioControl(p,b)
      const s=p.s
      if(rev)brake=route.corners.some(c=>s>=c.s-10&&s<c.end-5)
      const to=s+14
      const offset=rev ? (to>95&&to<120?-3:to>215&&to<246?-3.5:to>475&&to<510?4:fast&&to>570&&to<640?4:to>590&&to<620?5.8:0)
       : (fast&&to>68&&to<102?6.8:to>167&&to<198?-3:to>=246&&to<282?-4:to>385&&to<421?-3.5:to>650&&to<680?5.8:0)
      if(offset){
        const car=pose(p.s,p.side),target=pose(to,offset)
        const x=target.x-car.x,z=target.z-car.z,yaw=car.yaw-p.heading
        const u=2*(x*Math.cos(yaw)-z*Math.sin(yaw))/(x*x+z*z)/curvature(p.speed,1,b)
        dx=[-48,-36,-20,0,20,36,48].reduce((a,b)=>Math.abs(stickValue(a)-u)<Math.abs(stickValue(b)-u)?a:b)
      }
      commands.push({time:n*100,dx,brake})
      p=tick((n+1)/10,stickValue(dx),brake,true)
      const take=(name,ok)=>{if(ok && !frames.some(([key])=>name===key))frames.push([name,p])}
      if(!rev){
        take('ramp',p.s>=166)
        take('blocks',p.s>=395)
        take('tape',p.items.tape)
      }
      take('jump',p.items.lift>2.2)
      take('crash',p.items.event==='crash' && p.items.broken.some(age=>age>.16))
      if(fast)take('approach',p.s>=(rev?598:640))
      if((rev || fast) && p.s>=(rev?590:650))take('hit',p.items.event==='hit')
      if(fast)take('eject',p.items.event==='hit' && p.time-p.items.knocked[rev?0:1]?.at>.12)
    }
    assert.ok(p.finished && !p.hits)
    const expected=rev?['jump','crash']:['ramp','jump','tape','blocks','crash']
    if(fast)expected.push('approach','hit','eject')
    else if(rev)expected.push('hit')
    assert.deepEqual(frames.map(([name])=>name),expected)
    frames.push(['finish',p])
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
        for(time of [-3000,-3000])draw(time)
      })
      window.cue=(ms,type)=>{
        time=ms
        step(()=>{
          if(type)pointer(brake,type,2,682)
          draw(time)
          if(!ms)pointer(stick,'pointerdown',1)
        })
      }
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

    const cue=(ms,type)=>page.evaluate(([ms,type])=>window.cue(ms,type),[ms,type])
    assert.equal(await page.locator('.signalMark').getAttribute('data-label'),'3')
    await cue(-2000)
    assert.equal(await page.locator('.signalMark').getAttribute('data-label'),'2')
    await cue(-1000)
    assert.equal(await page.locator('.signalMark').getAttribute('data-label'),'1')
    if(!rev){
      await cue(-690,'pointerdown')
      await shot('hold')
    }
    assert.equal(await page.locator('#progress').evaluate(x=>x.value),0)
    await cue(0,rev?null:'pointerup')
    assert.equal(await page.locator('.dashWin').isVisible(),!rev)
    if(!rev)await shot('go')
    const labels={tape:'ゼンマイ加速',jump:'ジャンプ加速',crash:'積み木で減速',hit:'鉛筆で減速'}
    for(const [name,car] of frames){
      const [s]=await page.evaluate(ms=>window.travel(ms),car.time*1000)
      assert.ok(Math.abs(s-car.s)<1e-6,name+' '+s+' / '+car.s)
      if(name==='approach'){
        assert.equal(car.items.pencilDirection,rev?-1:1)
        assert.ok((await page.locator('#itemHud').innerText()).includes(rev?'鉛筆が左へ':'鉛筆が右へ'))
      }
      if(labels[name])assert.ok((await page.locator('#itemHud').innerText()).includes(labels[name]),name)
      if(!rev || fast || name==='hit')await shot((rev?'rev-':'')+name)
      console.log(name,s)
    }
    assert.equal(await page.locator('.signalMark').getAttribute('data-label'),'FINISH!')
    await cue(p.time*1000+2000)
    const times=await page.locator('.standings li time').allTextContents()
    const rows=field.results()
    assert.deepEqual(times,rows.map(({time})=>'0:'+time.toFixed(3)))
    assert.equal(await page.locator('.standings li.self b').textContent(),String(p.rank))
    if(!rev)await shot('results')
    await page.locator('#runDetails').tap()
    assert.ok(await page.locator('#split').isVisible())
    const c=p.items.counts
    assert.equal(await page.locator('#itemScore').textContent(),'テープ '+c.tape+'回　ジャンプ '+c.jump+'回　積み木 '+c.crash+'回　鉛筆 '+c.hit+'回　車接触 '+p.contacts+'回')
    await page.locator('#standings').tap()
    assert.ok(await page.locator('.standings').isVisible())
    await page.locator('#back').tap()
    console.log('全台タイム、詳細、順位表復帰',times)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
