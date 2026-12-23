import test,{afterEach} from 'node:test'
import assert from 'node:assert/strict'
import {drive,route,LENGTH,REVERSE_START,EDGE,RACE_EXTRA,PROFILES,pose,roadBend,
  curvature,selectCourse,trackPreview} from '../src/drive.js'
import {mapBox,markers} from '../src/minimap.js'
import {createRace} from '../src/race.js'
import {tune} from '../src/machines.js'
import {stickValue} from '../src/stick.js'
import {control} from './line.js'

afterEach(()=>selectCourse(false))

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`)
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)

test('下見で選択中の走路を変えず、長さと曲がりが増え、離れた区間の路面が重ならない',()=>{
  selectCourse(true,1)
  const active=route, before=pose(123)
  let lastLength=0,lastBends=0
  for(const stage of [0,1,2]){
    const {length,bends,points}=trackPreview(stage)
    assert.ok(length>lastLength && bends>lastBends)
    lastLength=length
    lastBends=bends
    near(distance(points[0],points.at(-1)),0)
    // 2刻みの点列。前後40以上離れた区間にはレースの道幅22と標本間隔以上の余裕。
    for(let i=0;i<points.length;i++){
      for(let j=i+20;j<points.length && 2*(j-i)<=length-40;j++){
        const dx=points[i].x-points[j].x,dz=points[i].z-points[j].z
        if(dx*dx+dz*dz<28*28)assert.fail(`コース${stage+1}で区間${2*i}と${2*j}が接近`)
      }
    }
    assert.equal(route,active)
    assert.equal(LENGTH,active.length)
    assert.deepEqual(pose(123),before)
  }
})

test('新コースの両端は順逆で重なり、発進線と全区間の接続部で座標・向きが連続する',()=>{
  const edge=EDGE+RACE_EXTRA
  for(const stage of [1,2]){
    selectCourse(false,stage)
    const samples=route.segments.filter(p=>p.s>=0 && p.s<LENGTH).map(p=>{
      const s=(p.s+p.end)/2
      assert.ok(p.end>p.s && Math.abs(p.k)<1/12)
      return {s,k:p.k,left:pose(s,-edge),right:pose(s,edge)}
    })
    for(const reverse of [false,true]){
      selectCourse(reverse,stage)
      const {length,points,bends}=trackPreview(stage,reverse)
      assert.equal(LENGTH,length)
      assert.equal(route.bends.length,bends)
      assert.ok(route.straight.end-route.straight.s>=100)
      near(route.mug.end-route.mug.s,16*Math.PI)
      for(let s=-30;s<=30;s++)assert.ok(roadBend(s)===0)
      for(const p of route.segments){
        if(p.s<0 || p.s>5*length)continue
        const a=pose(p.s-1e-5), b=pose(p.s+1e-5)
        near(distance(a,b),2e-5)
        assert.ok(Math.abs(a.yaw-b.yaw)<2e-6)
      }
      for(const {s,k,left,right} of samples){
        const d=(reverse ? REVERSE_START+length-s : s)+4*length
        near(roadBend(d),reverse ? -k : k)
        const side=reverse ? -edge : edge
        near(distance(pose(d,-side),left),0)
        near(distance(pose(d,side),right),0)
        near(Math.cos(pose(d).yaw-left.yaw),reverse ? -1 : 1)
      }
      points.forEach((p,i)=>assert.deepEqual(p,pose(Math.min(length,i*2))))
    }
  }
})

test('周回地図はコースを切り替えるたびに全区間の自車・ライバルを枠内に収める',()=>{
  for(const stage of [1,2,0])for(const reverse of [false,true]){
    selectCourse(reverse,stage)
    for(let s=0;s<LENGTH;s+=3){
      const side=EDGE+RACE_EXTRA
      const points=markers({s,side,rivals:[{s:s+5,side:-side}]})
      assert.deepEqual(points[0],pose(s,side))
      for(const {x,z} of points){
        assert.ok(x>=mapBox.left+6 && x<=mapBox.right-6)
        assert.ok(z>=mapBox.top+6 && z<=mapBox.bottom-6)
      }
    }
  }
})

function brakeAt(s){
  return route.corners.some(c=>s>=c.s-8 && s<c.end-5)
}

test('新コースは順逆・全排気量で自動も単独のスティック操作も一周できる',()=>{
  for(const stage of [1,2])for(const reverse of [false,true])for(const base of PROFILES){
    selectCourse(reverse,stage)
    const auto=drive(false,base)(120)
    assert.ok(auto.finished && auto.s===LENGTH && auto.side===0)
    const tick=drive(true,base,{drift:false})
    let p=tick(0)
    for(let i=1;i<=600 && !p.finished;i++){
      p=tick(i/5,stickValue(control(p,base).dx),brakeAt(p.s),true)
    }
    assert.ok(p.finished && p.s===LENGTH && p.hits===0)
  }
})

// 0.2秒ごとに14先を見て、カーブでは中心線から内側へ4寄せた点を狙う。
function steer(p,profile){
  const s=p.s+14
  const car=pose(p.s,p.side), target=pose(s,4*Math.sign(roadBend(s)))
  const x=target.x-car.x, z=target.z-car.z, yaw=car.yaw-p.heading
  const turn=2*(x*Math.cos(yaw)-z*Math.sin(yaw))/(x*x+z*z)
  return turn/curvature(p.speed,1,profile)
}

test('全コース順逆で初期車50ccがやさしいの優勝を狙え、周回タイムと全車の順位が一致する',()=>{
  for(const stage of [0,1,2])for(const reverse of [false,true]){
    selectCourse(reverse,stage)
    const profile=tune(0,0)
    const field=createRace(4,PROFILES[0],2,0)
    const tick=drive(true,profile,{field})
    tick.dash()
    let p=tick(0)
    assert.equal(p.rank,4)
    for(let i=1;i<=1200 && !p.finished;i++){
      p=tick(i/5,steer(p,profile),brakeAt(p.s%LENGTH),true)
      assert.equal(p.lapTimes.length,Math.floor(p.s/LENGTH))
    }
    assert.ok(p.finished && p.hits===0)
    assert.equal(p.rank,1)
    assert.equal(p.s,2*LENGTH)
    near(p.lapTimes[0]+p.lapTimes[1],p.time)
    const rows=field.results()
    assert.equal(new Set(rows.map(c=>c.id)).size,4)
    assert.deepEqual(rows.find(c=>!c.id),{id:0,time:p.time,rank:p.rank})
    for(const c of rows)assert.equal(c.rank,1+rows.filter(o=>o.time<c.time).length)
  }
})
