import test from 'node:test'
import assert from 'node:assert/strict'
import {createItems,layout,pencilSide,RAMP_HEIGHT} from '../src/gimmicks.js'
import {blockMotion} from '../src/inertia.js'
import {HZ} from '../src/handling.js'
import {LENGTH,PROFILES,selectCourse,drive} from '../src/drive.js'
import {createRace} from '../src/race.js'

test('順逆ともレースは8か所、単走とゴーストはテープのみ。各車・各テープは一周1回0.8秒',()=>{
  for(const reverse of [true,false])for(const race of [true,false]){
    const course=layout(reverse,race)
    assert.equal(Object.values(course).flat().length,race?8:1)
    const kit=createItems(course,LENGTH,race)
    const other=createItems(course,LENGTH,race)
    for(const tape of course.tapes){
      const check=()=>kit.advance(tape.s,tape.side,25,0)
      kit.advance(tape.s,0,22,0)
      assert.equal(kit.gain,1)
      check()
      assert.equal(other.gain,1)
      for(let i=1;i<.8*HZ;i++)check()
      assert.equal(kit.gain,1.12)
      check()
      assert.equal(kit.gain,1)
    }
    const tape=course.tapes[0]
    kit.advance(tape.s+LENGTH,tape.side,25,0)
    assert.equal(kit.snapshot(0).counts.tape,course.tapes.length+1)
  }
})

test('ジャンプ台の斜面を登り、台の先から飛んで加速して着地。反対車線は飛ばない',()=>{
  for(const rev of [false,true]){
    const marks=layout(rev,true)
    const kit=createItems(marks,LENGTH,true)
    for(const ramp of marks.ramps){
      const update=(s,x=ramp.side)=>{
        kit.advance(s,x,22,0)
        return kit.snapshot(0)
      }
      assert.equal(update(ramp.s,-ramp.side).lift,0)
      assert.equal(update(ramp.s).lift,RAMP_HEIGHT/2)
      const end=ramp.s+ramp.length/2
      assert.equal(update(end).lift,RAMP_HEIGHT)
      assert.equal(kit.gain,1.2)
      let height=0
      for(let i=1;i<=HZ;i++)height=Math.max(height,update(end+i*22/HZ).lift)
      assert.ok(height>2)
      assert.equal(kit.snapshot(0).lift,0)
      assert.equal(kit.gain,1)
    }
    assert.equal(kit.snapshot(0).counts.jump,2)
  }
})

test('同じ積み木で後続も1回だけ減速。周回と再戦で復活し、先の周の破壊とは別扱い',()=>{
  const course=layout(false,true)
  const [a,b]=[0,1].map(()=>createItems(course,LENGTH,true))
  const hit=(car,lap,step)=>car.advance(course.blocks[0].s+lap*LENGTH,course.blocks[0].side,25,step)
  assert.equal(hit(a,0,HZ),25*.62)
  assert.deepEqual(b.snapshot(1).broken,[0,null])
  assert.equal(hit(b,0,HZ+1),25*.80)
  assert.equal(hit(a,1,HZ*3),25*.62)
  assert.equal(hit(b,0,HZ*4),25)
  assert.equal(b.snapshot(4).broken[0],3)
  assert.equal(hit(createItems(layout(false,true),LENGTH,true),0,1),25*.62)
})

test('毎周2本の鉛筆は共通時計で動き、同じ位置でも時刻で当たり方が変わる。1本1回32%減速',()=>{
  const marks=layout(false,true)
  const kit=createItems(marks,LENGTH,true)
  for(const [i,pencil] of marks.pencils.entries()){
    kit.advance(pencil.s-30,0,25,0)
    assert.ok(kit.snapshot(0).warning)
    assert.equal(kit.advance(pencil.s-4,0,25,0),25)
    const time=i===0?4:6.8,step=time*HZ
    assert.equal(kit.snapshot(time).pencilSides[i],pencilSide(time,i))
    assert.equal(kit.advance(pencil.s,0,25,step),25*.68)
    assert.equal(kit.snapshot(time).warning,false)
    assert.equal(kit.advance(pencil.s+1,0,17,step+1),17)
  }
  assert.equal(kit.snapshot(7).counts.hit,2)
})

test('1本目と2本目は異なる時刻に道の中央を横断。予告は今の進行方向に合わせる',()=>{
  for(const reverse of [false,true]){
    const course=layout(reverse,true)
    const a=createItems(course,LENGTH,true)
    for(const [index,pencil] of course.pencils.entries()){
      const zero=index===0?4:6.8, period=index===0?6.8:6
      for(const time of [zero,zero+period/2]){
        const direction=Math.sign(pencilSide(time+.1,index))
        assert.ok(Math.abs(pencilSide(time,index))<1e-8)
        assert.ok(pencilSide(time-period/4,index)*direction < -6)
        assert.ok(pencilSide(time+period/4,index)*direction > 6)
        a.advance(pencil.s-47,0,28,Math.round(time*HZ))
        const p=a.snapshot(time)
        assert.ok(p.warning)
        assert.equal(p.pencilDirection,direction)
        assert.notEqual(p.pencilSides[0],p.pencilSides[1])
      }
    }
  }
})

test('先行車が鉛筆を弾いても後続には予告を残し、静止後は方向を示さない',()=>{
  const course=layout(false,true)
  const [a,b]=[0,1].map(()=>createItems(course,LENGTH,true))
  const s=course.pencils[1].s, step=6*HZ
  a.advance(s-16,0,28,step)
  assert.ok(a.snapshot(6).warning)
  b.advance(s,pencilSide(6,1),28,step)
  const p=a.snapshot(6)
  assert.equal(p.warning,true)
  assert.ok(p.pencilDirection>0)
  a.advance(s-10,0,28,7*HZ)
  assert.ok(a.snapshot(7).warning)
  assert.equal(a.snapshot(7).pencilDirection,0)
  assert.equal(p.knocked[1].x,p.pencilSides[1])
})

test('最高難度のライバルもテープやジャンプ台で加速し、同じ周の全車で鉛筆の位置が一致する',()=>{
  for(const reverse of [true,false]){
    selectCourse(reverse)
    const base=PROFILES[2]
    const tick=drive(true,base,{field:createRace(8,base,2,2)})
    let tape=false,jump=false
    for(let i=1;i<600;i++){
      const p=tick(i/10)
      for(const c of p.rivals){
        if(Math.floor(c.s/LENGTH)===Math.floor(p.s/LENGTH)){
          assert.deepEqual(c.items.positions,p.items.positions)
        }
        tape ||= c.items.tape
        jump ||= c.items.jumping
      }
    }
    assert.ok(tape && jump)
  }
})

test('150ccで斜めに突き出た車体の角も鉛筆に当たる。平行で隙間があれば通れる',()=>{
  for(const rev of [false,true])for(const i of [0,1]){
    const course=layout(rev,true),s=course.pencils[i].s
    const kit=createItems(course,LENGTH,true)
    const x=pencilSide(3.2,i),step=3.2*HZ
    assert.equal(kit.advance(s,x-1.9,28,step),28)
    assert.equal(kit.advance(s,x-1.9,28,step,Math.PI/6),28*.68)
    assert.equal(kit.snapshot(3.2).counts.hit,1)
  }
})

test('1刻みの両端で離れていても、間に鉛筆の端をかすめたら反応する',()=>{
  const course=layout(false,true),s=course.pencils[0].s
  const kit=createItems(course,LENGTH,true)
  const step=3.2*HZ
  assert.equal(kit.advance(s-5.3,pencilSide((step-1)/HZ)-1.46,30,step-1),30)
  assert.equal(kit.advance(s-5.1,pencilSide(3.2)-1.6,30,step),30*.68)
})

test('弾いた鉛筆の元の位置は通過でき、移動先は全車の障害になる。次周と再戦で戻る',()=>{
  const course=layout(true,true),s=course.pencils[0].s
  const [a,b]=[0,1].map(()=>createItems(course,LENGTH,true))
  const hit=(car,time,lap=0)=>car.advance(s+lap*LENGTH,pencilSide(time),30,time*HZ)
  assert.equal(hit(a,1),30*.68)
  assert.deepEqual(b.snapshot(.99).knocked,[null,null])
  assert.deepEqual(b.snapshot(1).knocked,[{at:1,x:pencilSide(1),speed:30,angle:0,offset:0},null])
  assert.equal(hit(b,2),30)
  assert.equal(b.advance(s,pencilSide(1),30,2*HZ),30)
  assert.equal(b.snapshot(2).counts.hit,0)
  const resting=b.snapshot(2).positions[0]
  assert.ok(resting.z<0 && resting.x!==pencilSide(1))
  assert.deepEqual(b.snapshot(30).positions[0],resting)
  for(const car of [b,createItems(course,LENGTH,true)]){
    const contact=step=>car.advance(s-resting.z,resting.x,30,step)
    assert.equal(contact(3*HZ),30*.68)
    assert.equal(contact(3*HZ+1),30)
    assert.equal(car.snapshot(3).counts.hit,1)
    assert.equal(car.snapshot(3).warning,false)
    assert.deepEqual(car.snapshot(3).positions[0],resting)
  }
  assert.equal(hit(b,40,1),30*.68)
  assert.equal(a.snapshot(40).knocked[0].at,1)
  assert.equal(hit(createItems(layout(true,true),LENGTH,true),1),30*.68)
})

test('障害物の衝撃は当たった車だけに残る。0.20秒加速を抑え、0.45秒で解除',()=>{
  for(const obstacle of ['pencil','block']){
    const course=layout(false,true),block=obstacle==='block'
    const a=createItems(course,LENGTH,true),b=createItems(course,LENGTH,true)
    const s=block?course.blocks[0].s:course.pencils[0].s
    const x=block?course.blocks[0].side:pencilSide(1)
    const speed=28,angle=-.3,side=x-.5
    assert.equal(a.advance(s,side,speed,HZ,angle),speed*(block?.62:.68))
    const state=b.snapshot(1)
    assert.deepEqual((block?state.impacts:state.knocked)[0],{at:1,speed,x,angle,offset:side-x})
    assert.equal(a.penalty,1)
    assert.equal(b.advance(s,7,speed,HZ),speed)
    assert.equal(b.penalty,0)
    for(let i=1;i<=.5*HZ;i++){
      a.advance(s,side,speed,HZ+i)
      const expected=Math.max(0,Math.min(1,(.45-i/HZ)/.25))
      assert.ok(Math.abs(a.penalty-expected)<1e-9)
    }
  }
})

test('積み木は崩れてからも個々の着地点で減速し、元の空いた山は通れる',()=>{
  for(const rev of [false,true]){
    const course=layout(rev,true)
    for(const [i,m] of course.blocks.entries()){
      const leader=createItems(course,LENGTH,true)
      assert.equal(leader.advance(m.s,m.side,30,HZ),30*.62)
      const hit=leader.snapshot(1).impacts[i]
      const piece=blockMotion(hit,2,5)
      const distance=m.s-piece.z,side=m.side+piece.x
      for(const time of [3,8]){
        const follower=createItems(course,LENGTH,true)
        assert.equal(follower.advance(m.s,m.side,28,(time-1)*HZ),28)
        assert.equal(follower.advance(distance,side,28,time*HZ),28*.80)
        assert.equal(follower.advance(distance,side,28,time*HZ+1),28)
        const items=follower.snapshot(time)
        assert.equal(items.counts.crash,1)
        assert.deepEqual(items.impacts[i],hit)
      }
    }
  }
})

test('同じ刻みで2台が当たっても両車を減速し、最初の衝撃の軌道を保つ',()=>{
  for(const block of [true,false]){
    const course=layout(false,true)
    const s=block?course.blocks[0].s:course.pencils[0].s
    const x=block?course.blocks[0].side:pencilSide(4)
    for(const sign of [-1,1]){
      const kit=createItems(course,LENGTH,true)
      assert.equal(kit.advance(s,x+sign*1.2,28,4*HZ),28*(block?.62:.68))
      const items=kit.snapshot(4)
      assert.equal((block?items.impacts:items.knocked)[0].offset,x-1.2-x)
    }
  }
})
