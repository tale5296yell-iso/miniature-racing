import {chromium} from 'playwright-core'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const [file,folder]=process.argv.slice(2)
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
try{
 const page=await browser.newPage({viewport:{width:780,height:360},offline:true,isMobile:true,hasTouch:true})
 const errors=[]
 page.setDefaultTimeout(120000)
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(-500))}})
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 await page.setContent(fs.readFileSync(file,'utf8'))
 const el=id=>page.locator('#'+id)
 const tap=id=>el(id).tap()
 const shot=async name=>{if(folder)await page.screenshot({path:folder+'/race-'+name+'.png'})}
 await el('race').waitFor()
 for(const id of ['raceMode','grid6','normal','original'])assert.equal(await el(id).getAttribute('aria-pressed'),'true',id)
 assert.ok(await el('settings').isHidden())
 assert.equal(await page.locator('#manual,#rematch,#restore').count(),0)
 for(const [id,name] of [['original','50cc'],['sport','100cc'],['technical','150cc']]){
   assert.equal(await el(id).textContent(),name)
 }
 await shot('start')
 await page.evaluate(()=>{
   let draw
   const step=fn=>{const raf=requestAnimationFrame;try{window.requestAnimationFrame=f=>{draw=f;return 0};fn()}finally{window.requestAnimationFrame=raf}}
   window.now=0
   performance.now=()=>window.now
   window.start=id=>{window.now=0;step(()=>{document.getElementById(id).click();for(window.now of [-3000,-3000,-2000,-1000,0])draw(window.now)})}
   window.go=ms=>{window.now=ms;step(()=>draw(ms))}
 })
 const start=async id=>{
   assert.ok(await el(id).isVisible(),id)
   await page.evaluate(id=>window.start(id),id)
 }
 const jump=t=>page.evaluate(t=>window.go(t),t)
 const checkMap=async count=>{
   assert.equal(await el('map').isVisible(),true)
   const dots=page.locator('#map circle:visible')
   assert.equal(await dots.count(),count-1)
   const map=await el('map').boundingBox()
   for(const id of ['brake','stop','stick','warning']){
     const rect=await el(id).boundingBox()
     if(rect)assert.ok(rect.x+rect.width<=map.x || rect.y+rect.height<=map.y ||
       map.x+map.width<=rect.x || map.y+map.height<=rect.y,id+'と地図が重なった')
   }
   return await dots.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('transform')))
 }
 await tap('race')
 assert.equal(await el('layout').isVisible(),true)
 assert.equal(await el('normalCourse').getAttribute('aria-pressed'),'true')
 await tap('normalCourse')
 await shot('atlas')
 await start('closeAtlas')
 assert.equal(await el('direction').textContent(),'順走')
 assert.equal(await el('lap').textContent(),'1/2 周')
 const grid=await checkMap(6)
 assert.equal(await el('rank').textContent(),'6位 / 6')
 await shot('grid')
 await jump(1650)
 assert.notDeepEqual(await checkMap(6),grid)
 await shot('bridge')
 await jump(5000)
 await shot('pack')
 // 無操作の周回時間は障害物や他車で変わる。周回表示が切り替わった直後を調べる。
 let crossing=42000
 for(;crossing<=70000;crossing+=500){
   await jump(crossing)
   if(await el('lap').textContent()==='2/2 周')break
 }
 assert.ok(crossing<=70000)
 assert.ok(await el("lapBanner").isVisible())
 assert.match(await el("lapBanner").textContent(),/最終ラップ.*秒/)
 await shot("final-lap")
 await jump(crossing+4000)
 assert.ok(await el("lapBanner").isHidden())
 assert.equal(await el('lap').textContent(),'2/2 周')
 await shot('lap2')
 await jump(145000)
 assert.match(await el('split').textContent(),/1周目.*2周目/)
 await shot('end')
 assert.ok(await el('challenge').isHidden())
 assert.match(await el('verdict').textContent(),/6台/)
 assert.ok(await el('map').isHidden())
 await start('again')
 assert.deepEqual(await checkMap(6),grid)
 assert.equal(await el('rank').textContent(),'6位 / 6')
 await tap('stop')
 console.log('6台のスタート、順位、ゴール、再戦を確認')
 await tap('timeMode')
 assert.ok(await el('fieldOptions').isHidden())
 await tap('race')
 await start('closeAtlas')
 assert.ok(await el('map').isHidden())
 await jump(60000)
 await tap('back')
 await tap('raceMode')
 await tap('grid8')
 await tap('race')
 await start('closeAtlas')
 await checkMap(8)
 await shot('8')
 await jump(9100)
 await checkMap(8)
 await shot('mid')
 await jump(145000)
 assert.match(await el('verdict').textContent(),/8台/)
 await tap('back')
 await page.setViewportSize({width:360,height:780})
 await tap('flip')
 await tap('hard')
 assert.equal(await el('hard').getAttribute('aria-pressed'),'true')
 await tap('grid4')
 await tap('race')
 await tap('reverseCourse')
 assert.equal(await el('reverseCourse').getAttribute('aria-pressed'),'true')
 assert.ok(await el('reverseTips').isVisible())
 assert.ok(await el('forwardTips').isHidden())
 await shot('reverse')
 await start('closeAtlas')
 assert.equal(await el('direction').textContent(),'逆走')
 await jump(1700)
 await checkMap(4)
 await shot('flip')
 await tap('stop')
 await tap('ghostMode')
 await tap('race')
 assert.ok(await el('reverseCourse').isDisabled())
 assert.equal(await el('normalCourse').getAttribute('aria-pressed'),'true')
 await start('closeAtlas')
 assert.equal(await el('direction').textContent(),'順走')
 assert.ok(await el('gap').isVisible())
 assert.ok(await el('map').isHidden())
 await jump(60000)
 assert.match(await el('verdict').textContent(),/引き分け/)
 assert.deepEqual(errors,[])
 console.log('8台完走・4台逆走中断・順走の前走復元と同着を確認')
}finally{await browser.close()}
