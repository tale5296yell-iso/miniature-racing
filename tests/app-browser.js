// 公開用の単体HTMLと同一のアイコンを localhost で検査する。端末へのインストールは行わない。
import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const [file,out]=process.argv.slice(2)
const responses=new Map([['/',['text/html; charset=utf-8',readFileSync(file)]]])
for(const name of ['manifest.webmanifest','icon-192.png','icon-512.png','maskable-512.png']){
  responses.set('/'+name,[name.endsWith('.png')?'image/png':'application/manifest+json',readFileSync('dist/'+name)])
}
const server=createServer((req,res)=>{
  const entry=responses.get(req.url)
  if(!entry)return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':entry[0]}).end(entry[1])
})
const browser=await chromium.launchPersistentContext('',{viewport:{width:780,height:360},isMobile:true,hasTouch:true,executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'})
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const page=await browser.newPage()
  page.setDefaultTimeout(90000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const client=await page.context().newCDPSession(page)
  const el=id=>page.locator('#'+id)
  const shot=async name=>{if(out)await page.screenshot({path:out+'/'+name+'.jpg',quality:95})}
  await page.goto('http://127.0.0.1:'+server.address().port)
  await el('menu').waitFor()
  const manifest=await client.send('Page.getAppManifest')
  assert.ok(manifest.url.endsWith('/manifest.webmanifest'))
  assert.deepEqual(manifest.errors,[])
  assert.equal(JSON.parse(manifest.data).display,'fullscreen')
  const status=await client.send('Page.getInstallabilityErrors')
  console.log('Chrome のインストール診断',status)
  assert.deepEqual(status.installabilityErrors,[])
  assert.deepEqual(await page.evaluate(async()=>{
    const data=await (await fetch('/manifest.webmanifest')).json()
    return Promise.all(data.icons.map(async i=>{
      const icon=new Image()
      icon.src=i.src
      await icon.decode()
      return icon.width+'x'+icon.height
    }))
  }),['192x192','512x512','512x512'])
  await shot('home')
  await el('install').waitFor()
  await page.evaluate(()=>{
    window.prompts=0
    const event=new Event('beforeinstallprompt',{cancelable:true})
    event.prompt=async()=>{window.prompts++}
    window.dispatchEvent(event)
  })
  await el('install').tap()
  assert.equal(await page.evaluate(()=>window.prompts),1)
  await el('install').tap()
  await el('installHelp').waitFor()
  await shot('install')
  await el('closeInstall').tap()
  await page.evaluate(()=>dispatchEvent(new Event('appinstalled')))
  assert.ok(await el('install').isHidden())
  console.log('アイコン、追加操作と手順の表示、追加後の非表示を確認')
  await page.setViewportSize({width:360,height:780})
  await el('flip').waitFor()
  const tilt=(gamma,beta=0)=>page.evaluate(([gamma,beta])=>{
    const send=()=>window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{gamma,beta}))
    send()
    if(window.advance){
      window.clock+=205
      send()
    }
  },[gamma,beta])
  const reversed=value=>page.waitForFunction(v=>document.body.classList.contains('reverse')===v,value)
  await tilt(64)
  await reversed(true)
  await tilt(0)
  await el('flip').tap()
  await tilt(65)
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(()=>document.body.classList.contains('reverse')),false)
  await tilt(-59)
  await page.waitForTimeout(300)
  await tilt(63)
  await reversed(true)
  await shot('portrait')
  // 仮想時刻とタッチを使い、反転で再スタートせずに操舵・ブレーキを解除できるか検査。
  await el('race').tap()
  await el('stage0').tap()
  await page.evaluate(()=>{
    const raf=requestAnimationFrame
    let draw
    window.advance=ms=>{
      window.requestAnimationFrame=fn=>{draw=fn;return 0}
      try{
        window.clock=ms
        performance.now=()=>window.clock
        if(ms===-3000)document.querySelector('#closeAtlas').click()
        draw(ms)
      }finally{window.requestAnimationFrame=raf}
    }
    window.advance(-3000)
  })
  // 発進前の寸法変更後にも車とコースの描画命令が発行されること。
  const draws=await page.evaluate(()=>{
    const gl=document.getElementById('view').getContext('webgl2')
    let count=0
    const draw=gl.drawElements
    gl.drawElements=function(...args){count++;return draw.apply(gl,args)}
    try{window.dispatchEvent(new Event('resize'))}finally{gl.drawElements=draw}
    return count
  })
  assert.ok(draws>0)
  assert.equal(await page.locator('.signalMark').getAttribute('data-label'),'3')
  await shot('countdown')
  // 最初の描画が遅く、途中のフレームも途切れた場合でも、順に1秒ずつ表示する。
  for(const [ms,label] of [[200,'3'],[1199,'3'],[2400,'2'],[3399,'2'],[5000,'1'],[5999,'1'],[6000,'GO!']]){
    await page.evaluate(t=>window.advance(t),ms)
    assert.equal(await page.locator('.signalMark').getAttribute('data-label'),label)
    assert.equal(await el('progress').evaluate(x=>x.value),0)
  }
  await page.evaluate(()=>window.advance(6800))
  const touch=(type,...touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints})
  const steer=async (from,to)=>{
    await touch('touchStart',{id:1,...from})
    await touch('touchMove',{id:1,...to})
    await page.waitForFunction(()=>Number(document.getElementById('stickGauge').dataset.value)>.9)
    const b=await el('brake').boundingBox()
    await touch('touchStart',{id:1,...to},{id:2,x:b.x+b.width/2,y:b.y+b.height/2})
    assert.ok(await el('brake').evaluate(b=>b.classList.contains('pressed')))
  }
  await steer({x:260,y:630},{x:260,y:575})
  const progress=()=>el('progress').evaluate(x=>x.value)
  const before=await progress()
  assert.ok(before>0)
  console.log('反転後の操舵と制動を確認')
  await tilt(-66)
  await reversed(false)
  assert.ok(await el('stickGauge').isHidden())
  assert.equal(await el('brake').evaluate(b=>b.classList.contains('pressed')),false)
  await touch('touchEnd')
  await steer({x:100,y:150},{x:100,y:205})
  await touch('touchEnd')
  await page.setViewportSize({width:780,height:360})
  await page.waitForFunction(()=>!document.body.classList.contains('sideways'))
  await page.evaluate(()=>window.advance(7200))
  assert.ok(await progress()>before)
  assert.ok(await el('run').isVisible())
  await page.evaluate(()=>{
    Object.defineProperty(screen.orientation,'angle',{configurable:true,value:90})
    screen.orientation.dispatchEvent(new Event('change'))
  })
  await tilt(61)
  await page.waitForFunction(()=>document.body.classList.contains('inverted'))
  await steer({x:630,y:100},{x:575,y:100})
  await touch('touchEnd')
  await page.evaluate(()=>{
    Object.defineProperty(screen.orientation,'angle',{configurable:true,value:270})
    screen.orientation.dispatchEvent(new Event('change'))
  })
  await tilt(61)
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(()=>document.body.classList.contains('inverted')),false)
  assert.ok(await el('run').isVisible())
  assert.deepEqual(errors,[])
  console.log('縦固定の自動・手動切替、横固定とOS回転、タッチ2点、反転時の解除と進行維持を確認')
}finally{server.close();await browser.close()}
