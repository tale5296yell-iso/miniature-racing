// 8台レースでダッシュから前の車へ追突させ、速度表示と接触通知の時刻を検査する。
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {drive,PROFILES} from '../src/drive.js'
import {createRace} from '../src/race.js'
import {HZ} from '../src/handling.js'

const [file,folder]=process.argv.slice(2)
const b=PROFILES[2]
const tick=drive(true,b,{field:createRace(8,b,1)})
tick.dash()
let p=tick(0),before
for(let step=1;step<=HZ && !p.contacts;step++){
  before=p
  p=tick(step/HZ)
}
assert.equal(p.contacts,1)
assert.ok(p.speed<before.speed*.94 && p.speed>before.speed*.85)
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/chromium'})
try {
  const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(120000)
  await page.setContent(await readFile(file,'utf8'))
  await page.locator('#race').waitFor()
  await page.evaluate(()=>{
    const el=id=>document.getElementById(id)
    for(const id of ['grid8','technical','laps1'])el(id).click()
    let draw
    const step=(time,action)=>{
      const raf=window.requestAnimationFrame
      window.requestAnimationFrame=f=>{draw=f;return 0}
      performance.now=()=>time
      try{action()}finally{window.requestAnimationFrame=raf;delete performance.now}
    }
    el('race').click()
    step(-3000,()=>el('closeAtlas').click())
    for(const t of [-3000,-3000,-2000,-1000])step(t,()=>draw(t))
    for(const [type,t] of [['keydown',-650],['keyup',0]]){
      step(t,()=>dispatchEvent(new KeyboardEvent(type,{key:' '})))
    }
    step(0,()=>draw(0))
    window.go=time=>step(time,()=>draw(time))
  })
  for(const [name,pos] of [['pack',before],['contact',p],['exit',tick(p.time+.6)]]){
    await page.evaluate(ms=>window.go(ms),pos.time*1000)
    const label=await page.locator('#itemHud').innerText()
    assert.equal(label.includes('接触'),name==='contact')
    assert.equal(await page.locator('#speed').textContent(),(pos.speed/10.6).toFixed(2)+'倍')
    assert.ok(Math.abs(await page.locator('#progress').evaluate(x=>x.value)-pos.s)<1e-6)
    if(folder)await page.screenshot({path:folder+'/'+name+'.jpg',quality:95,animations:'disabled'})
    console.log(name,pos.time,pos.speed,label)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
