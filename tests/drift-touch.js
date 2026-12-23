// 実時間を固定し、最初の石橋を抜けた後に両指のドリフト操作を再現する。
import {chromium} from 'playwright-core'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try {
  const page=await browser.newPage({viewport:{width:780,height:360},hasTouch:true,isMobile:true,offline:true})
  page.setDefaultTimeout(120000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.setContent(await readFile(process.argv[2],'utf8'))
  await page.locator('#timeMode').tap()
  const chooseControl=async id=>{
    await page.locator('#options').tap()
    await page.locator('#'+id).tap()
    await page.locator('#closeOptions').tap()
  }
  const session=await page.context().newCDPSession(page)
  const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  const time=ms=>page.evaluate(ms=>window.now=ms,ms)
  const frame=ms=>page.evaluate(ms=>window.step(ms),ms)
  const shot=name=>process.argv[3] && page.screenshot({path:process.argv[3]+'/drift-practice-'+name+'.jpg',quality:95})
  const center=async (id,name)=>{const {x,y,width,height}=await page.locator('#'+name).boundingBox();return {x:x+width/2,y:y+height/2,id}}
  await page.evaluate(()=>{
   const raf=requestAnimationFrame
   let draw
   const step=fn=>{
    try{window.requestAnimationFrame=f=>{draw=f;return 0};fn()} finally {window.requestAnimationFrame=raf}
   }
   window.now=0
   window.ids={}
   document.addEventListener("pointerdown",e=>{window.ids[e.target.id]=e.pointerId},true)
   performance.now=()=>window.now
   window.start=()=>{
     window.now=0
     step(()=>{document.getElementById('closeAtlas').click();for(window.now of [-3000,-3000,-2000,-1000,0])draw(window.now)})
   }
   window.step=t=>{
    window.now=t
    step(()=>draw(t))
    const el=id=>document.getElementById(id)
    return [el('run').dataset.drift,el('time').textContent,el('speed').textContent,el('progress').value]
   }
  })
  for(const mode of ['stick','buttons','rotate','cancelLeft','cancelRight']){
    if(mode==='buttons')await chooseControl('buttonsMode')
    if(mode==='cancelLeft')await chooseControl('stickMode')
    await page.locator('#race').tap()
    assert.ok(await page.locator('#closeAtlas').isEnabled())
    await page.evaluate(()=>window.start())
    assert.equal(await page.locator('#run').getAttribute('data-drift'),'off')
    const stick=mode==='stick'||mode.startsWith('cancel')
    const brake=await center(2,'brake')
    const right=stick?{id:1,x:205,y:260}:await center(1,'right')
    if(mode==='stick'&&process.argv[3]){await frame(3500);await shot('entry')}
    await time(3500)
    await touch('touchStart',stick?{id:1,x:150,y:260}:right)
    if(stick){
     await touch('touchMove',right)
     await page.waitForFunction(()=>document.getElementById('stickGauge').dataset.value==='1')
    }
    await time(3550)
    await touch('touchStart',right,brake)
    const charged=await frame(4400)
    console.log(mode,'合図',charged)
    assert.equal(charged[0],'ready')
    if(mode==='stick')await shot('ready')
    if(mode==='rotate'){
      // 横向きから反対の横向き。resize がなくても成立や加速を持ち越さない。
      await page.evaluate(()=>window.screen.orientation.dispatchEvent(new Event('change')))
      await touch('touchEnd')
      assert.ok(await page.locator('#run').isVisible())
      assert.equal((await frame(4750))[0],'off')
      await page.locator('#stop').tap()
      assert.ok(await page.locator('#history tr').count()===0)
      continue
    }
    if(mode.startsWith('cancel')){
      // 個別の指だけ先に失われ、その後に通常の解放イベントが続く。
      await page.evaluate(id=>{
        document.getElementById(id).dispatchEvent(new PointerEvent('pointercancel',{
          pointerId:window.ids[id],pointerType:'touch'
        }))
      },mode==='cancelLeft'?'stick':'brake')
    }
    await touch('touchEnd')
    const result=await frame(4750)
    console.log(mode,'出口',result)
    assert.equal(result[0],mode.startsWith('cancel')?'off':'boost')
    if(mode==='stick')await shot('boost')
    await page.locator('#stop').tap()
  }
  assert.deepEqual(errors,[])
} finally {await browser.close()}
