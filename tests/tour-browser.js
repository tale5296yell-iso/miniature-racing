// 単体HTMLで初回起動から全コース優勝、再読み込み後の車種選択までを検査する。
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {chromium} from 'playwright-core'
import {drive,selectCourse,route,LENGTH,PROFILES,curvature,pose,roadBend} from '../src/drive.js'
import {tune} from '../src/machines.js'
import {createRace} from '../src/race.js'
import {stages,TOUR_KEY} from '../src/tour.js'

// 0.2秒ごとに14m先のカーブ内側を狙い、必要な舵角を指の移動距離に戻す。
function plan(stage){
  selectCourse(false,stage)
  const field=createRace(4,PROFILES[0],1,0)
  const profile=tune(0,0)
  const tick=drive(true,profile,{field,drift:true})
  tick.dash()
  const commands=[]
  let p=tick(0)
  for(let i=0;i<600 && !p.finished;i++){
    const next=p.s+14
    const car=pose(p.s,p.side),target=pose(next,Math.sign(roadBend(next))*4)
    const x=target.x-car.x,z=target.z-car.z,yaw=car.yaw-p.heading
    const turn=2*(x*Math.cos(yaw)-z*Math.sin(yaw))/(x*x+z*z)/curvature(p.speed,1,profile)
    const dx=Math.sign(turn)*(4+44*(Math.sqrt(.65**2+1.4*Math.min(1,Math.abs(turn)))-.65)/.70)
    const s=p.s%LENGTH
    const brake=route.bends.some(c=>Math.abs(c.k)>=.053 && s>=c.s-8 && s<c.end-5)
    commands.push({time:i*200,dx,brake})
    p=tick((i+1)/5,turn,brake,true)
  }
  assert.ok(p.finished && p.rank===1,stages[stage])
  return {commands,seconds:p.time}
}

// 入力時刻と描画時刻を揃える。ゲーム側には操作イベントだけを渡す。
function race(commands){
  const el=id=>document.getElementById(id)
  const stick=el('stick'),brake=el('brake')
  const pointer=(target,type,dx=0)=>target.dispatchEvent(new PointerEvent(type,{
    pointerId:target===stick?1:2,button:0,pointerType:'touch',
    clientX:target===stick?150+dx:682,clientY:260
  }))
  const raf=window.requestAnimationFrame
  let draw,time=-3000,held=false
  try{
    window.requestAnimationFrame=f=>{draw=f;return 0}
    performance.now=()=>time
    // 合成イベントにはブラウザが管理する指が存在しない。
    stick.setPointerCapture=brake.setPointerCapture=()=>{}
    el('closeAtlas').click()
    for(time of [-3000,-3000,-2000,-1000])draw(time)
    const map=el('map').getBoundingClientRect()
    if(map.height<=0 || map.bottom>brake.getBoundingClientRect().top)throw Error('地図とブレーキの配置')
    time=-690
    pointer(brake,'pointerdown')
    draw(time)
    time=0
    pointer(brake,'pointerup')
    draw(time)
    pointer(stick,'pointerdown')
    for(const command of commands){
      time=command.time
      pointer(stick,'pointermove',command.dx)
      if(command.brake!==held){
        held=command.brake
        pointer(brake,held?'pointerdown':'pointerup')
      }
    }
    time+=200
    draw(time)
    time+=1900
    draw(time)
  }finally{
    delete stick.setPointerCapture
    delete brake.setPointerCapture
    delete performance.now
    window.requestAnimationFrame=raf
  }
}

const html=await readFile(process.argv[2])
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/chromium'})
const server=createServer((req,res)=>{
  if(req.url!=='/')return res.writeHead(204).end()
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html)
})
try{
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const page=await browser.newPage({viewport:{width:780,height:360},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(120000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const el=id=>page.locator('#'+id)
  const tap=id=>el(id).tap()
  const saved=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),TOUR_KEY)
  const prizes=['AMBER','REEF','NOVA']
  await page.goto('http://127.0.0.1:'+server.address().port)
  assert.equal(await saved(),null)
  await tap('choose')
  assert.equal(await page.locator('.pick.locked').count(),3)
  for(const id of ['cancel','easy','grid4','laps1'])await tap(id)
  assert.equal(await el('machine').textContent(),'MICA')
  await tap('race')
  await tap('stage1')
  assert.ok(await el('closeAtlas').isDisabled())
  await tap('stage0')
  for(const [i,stage] of stages.entries()){
    assert.equal(await el('atlasName').textContent(),stage)
    assert.equal(await el('stage'+i).getAttribute('aria-pressed'),'true')
    assert.ok(await el('closeAtlas').isEnabled())
    assert.match(await el('raceInfo').textContent(),/MICA.*50cc.*4台.*1周/)
    const {commands,seconds}=plan(i)
    await page.evaluate(race,commands)
    assert.equal(await page.locator('.standings li.self b').textContent(),'1')
    assert.ok((await el('finish').textContent()).includes(seconds.toFixed(3)))
    assert.equal(await el('tourResult b').textContent(),prizes[i]+' 獲得！')
    assert.deepEqual(await saved(),stages.map((_,n)=>Number(n<=i)))
    console.log(stage,seconds.toFixed(3)+'秒で優勝',prizes[i]+' 獲得')
    await tap('tourResult')
  }
  assert.equal(await el('name').textContent(),'NOVA')
  assert.ok(await el('confirm').isEnabled())
  await page.reload()
  await el('race').waitFor()
  assert.deepEqual(await saved(),[1,1,1])
  assert.match(await el('tourCount').textContent(),/優勝 3\/3/)
  await tap('choose')
  assert.equal(await page.locator('.pick.locked').count(),0)
  for(const [i,name] of prizes.entries()){
    await page.locator('.pick').nth(i+3).tap()
    assert.equal(await el('name').textContent(),name)
    assert.ok(await el('confirm').isEnabled())
  }
  await tap('confirm')
  assert.equal(await el('machine').textContent(),'NOVA')
  assert.deepEqual(errors,[])
  console.log('再読み込み後も3勝と獲得車3台の選択を確認')
}finally{
  server.close()
  await browser.close()
}
