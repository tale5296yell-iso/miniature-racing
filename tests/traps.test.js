import test from 'node:test'
import assert from 'node:assert/strict'
import {drive,PROFILES,selectCourse,trackPreview} from '../src/drive.js'
import {createRace} from '../src/race.js'
import {HZ} from '../src/handling.js'
import {createItems,layout,TAPE_STEPS} from '../src/gimmicks.js'
import {greenSide,onWater} from '../src/traps.js'

for(const stage of [1,2]){
  const {length}=trackPreview(stage)
  test('新コース0'+(stage+1)+'では順逆で同じ場所に仕掛けを置き、単独はテープのみ',()=>{
    for(const race of [true,false]){
      const a=layout(false,race,stage,length),b=layout(true,race,stage,length)
      assert.equal(a.tapes.length,stage===1?4:6)
      for(const key of Object.keys(a)){
        assert.equal(a[key].length,b[key].length)
        if(!race&&key!=='tapes')assert.equal(a[key].length,0)
        for(const [i,m] of a[key].entries()){
          const other=b[key].at(-1-i)
          assert.ok(m.s>m.length && m.s<length-m.length)
          assert.ok(Math.abs(other.s+m.s-length)<1e-8)
          assert.equal(m.side+other.side,0)
          assert.ok(Math.abs(m.side)+m.width/2<=(race?11:6))
        }
      }
    }
  })
  for(const reverse of [false,true]){
    const course=layout(reverse,true,stage,length)
    const car=()=>createItems(course,length,true)
    const prefix=(reverse?'逆走':'順走')+'の'
    if(stage===1)test(prefix+'水たまりは車ごと・周ごとに1回減速し、操舵制限は約0.55秒で戻る',()=>{
      assert.equal(course.pools.length,7)
      for(const m of course.pools){
        assert.ok(!onWater(m,m.s+5,m.side+3))
        for(const items of [car(),car()]){
          assert.equal(items.advance(m.s,m.side,25,1),20.5)
          assert.equal(items.advance(m.s+.2,m.side,20,2),20)
          assert.ok(items.wet)
          for(let i=3;i<=Math.round(.55*HZ)+1;i++)items.advance(m.s+6,m.side,20,i)
          assert.ok(!items.wet)
          items.advance(length+m.s,m.side,25,HZ*60)
          assert.equal(items.snapshot(60).counts.splash,2)
        }
      }
    })
    if(stage===2)test(prefix+'ゲートは表示に合わせ車ごとに加減速し、切り替わり直後は旧レーンも救済',()=>{
      assert.equal(course.signals.length,7)
      for(const m of course.signals){
        const step=Math.ceil((11.2-m.phase)*HZ)
        const good=greenSide(m,(step+5)/HZ)
        assert.notEqual(good,greenSide(m,(step-1)/HZ))
        const pass=car(),miss=car(),late=car(),after=car()
        assert.equal(pass.advance(m.s+.1,good*4,25,step+HZ),25)
        assert.equal(pass.gain,1.3)
        assert.equal(miss.advance(m.s+.1,-good*4,25,step+HZ),16.25)
        assert.equal(miss.advance(m.s+.4,good*4,16.25,step+HZ+1),16.25)
        assert.equal(miss.gain,1)
        assert.equal(miss.penalty,1)
        assert.equal(miss.snapshot(20).counts.miss,1)
        late.advance(m.s+.1,-good*4,25,step+Math.floor(.17*HZ))
        assert.equal(late.gain,1.3)
        assert.equal(after.advance(m.s+.1,-good*4,25,step+Math.ceil(.19*HZ)),16.25)
        for(let i=1;i<=TAPE_STEPS;i++)pass.advance(m.s+2,good*4,25,step+HZ+i)
        assert.equal(pass.gain,1)
        assert.equal(pass.snapshot(20).event,null)
        pass.advance(m.s+length+.1,good*4,25,step+57*HZ)
        assert.equal(pass.snapshot(70).counts.pulse,2)
      }
    })
  }
}

test('街の最初のゲートで全排気量とも速度差が出る。成功中もブレーキ優先、CPUにも両判定がある',t=>{
  selectCourse(false,2)
  t.after(()=>selectCourse(false))
  for(const profile of PROFILES){
    const run=(lane,brake=false)=>{
      const field=createRace(4,profile,1,0)
      const tick=drive(true,profile,{field})
      // 発進時だけ左右にわずかに寄せ、最初の直線を同じ速度で走る。
      let p=tick(.45,lane*.015)
      for(let i=Math.round(.45*HZ)+1;i<3*HZ && !p.items.event;i++)p=tick(i/HZ)
      assert.equal(p.items.event,lane<0?'pulse':'miss')
      assert.equal(p.speed,profile.max*(lane<0?1:.65))
      return tick(p.time+.3,0,brake)
    }
    const pass=run(-1),miss=run(1),braking=run(-1,true)
    assert.equal(pass.speed,1.3*profile.max)
    assert.ok(miss.speed>0 && pass.speed>1.5*miss.speed)
    assert.ok(pass.s-miss.s>3)
    assert.ok(!braking.padActive && braking.speed<profile.max)
    assert.ok(pass.rivals.some(c=>c.items.counts.pulse===1))
    assert.ok(pass.rivals.some(c=>c.items.counts.miss===1))
  }
})
