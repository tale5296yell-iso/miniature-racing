import test from 'node:test'
import assert from 'node:assert/strict'
import {drive,EDGE,PROFILES,RACE_EXTRA,selectCourse} from '../src/drive.js'
import {HZ} from '../src/handling.js'
import {createRace,gridSide} from '../src/race.js'

test('幅を広げたレースでは外側の列を使い、中央を空けてスタートする',()=>{
  const field=createRace(8,PROFILES[2])
  for(const car of field.snapshot().rivals){
    assert.equal(Math.abs(car.side),gridSide(Math.floor((car.id-1)/2)))
    assert.ok(Math.abs(car.side)>3 && Math.abs(car.side)<EDGE+RACE_EXTRA)
  }
  assert.ok(gridSide(1)>7)
  for(let i=1;i<=2*HZ;i++){
    field.advance(28*i/HZ,0,28)
    assert.equal(field.snapshot().contacts,0)
  }
})

// 走行中の左側の車を基準に位置を決める。互いの前後関係を保ったまま接触させる。
function approach(ahead,across=0){
  const field=createRace(4,PROFILES[2],1)
  const rival=()=>field.snapshot().rivals[0]
  for(let i=1;i<=1.25*HZ;i++)field.advance(i/10,0,12)
  function move(z,x,speed){
    const c=rival()
    return field.advance(c.s+z,c.side+x,speed)
  }
  const position=move(ahead,across,28)
  assert.equal(field.snapshot().contacts,0)
  return {field,move,rival,position}
}

test('自分から寄せた横接触では軽く減速し、押し続けても重複減速しない',()=>{
  const {field,move}=approach(0,2.2)
  const first=move(.2,1.9,28).speed
  assert.ok(first>=28*.91 && first<=28*.94)
  assert.equal(field.snapshot().contactTime,.55)
  const next=move(.2,1.9,first+.2).speed
  assert.ok(next>first && next<first+.1)
  for(let i=1;i<=HZ;i++)move(.2,1.9,28)
  assert.equal(field.snapshot().contacts,1)
  assert.equal(field.snapshot().contactTime,0)
  assert.equal(move(.2,1.9,28).speed,28)
})

test('追突では後続だけが減速。追いついている間に何度も衝撃を受けない',t=>{
  t.after(()=>selectCourse(false))
  for(const reverse of [false,true]){
    selectCourse(reverse)
    const {field,move,rival}=approach(-4.55)
    const speed=move(-4.1,0,28).speed
    assert.ok(speed>=28*.88 && speed<=28*.91 && speed<=rival().speed)
    for(let i=0;i<HZ;i++)move(-4.1,0,28)
    assert.equal(field.snapshot().contacts,1)
    const front=approach(4.8)
    let hit=false
    for(let i=0;i<8;i++){
      const p=front.field.advance(front.position.s+16/HZ,front.position.side,16)
      assert.equal(p.speed,16)
      hit ||= front.rival().speed<=16
      assert.ok(p.s-front.rival().s>=4.45-1e-7)
    }
    assert.equal(front.field.snapshot().contacts,0)
    assert.ok(hit)
  }
})

test('進路を保っている側にも横から当たれば3%の衝撃があり、通知する',()=>{
  selectCourse(false)
  const field=createRace(8,PROFILES[2],1,1)
  const tick=drive(true,PROFILES[2],{field})
  tick.dash()
  // 進路判断の変化で接触時刻が前後しても、最初の衝撃の前後を比較する。
  let before=tick(20/HZ,1,false,true),after
  for(let step=21;step<=HZ;step++){
    after=tick(step/HZ)
    if(after.contacts)break
    before=after
  }
  assert.equal(before.contacts,0)
  assert.equal(after.contacts,1)
  assert.equal(after.contactTime,.55)
  assert.equal(after.speed,before.speed*.97)
  assert.equal(after.side,before.side)
})
