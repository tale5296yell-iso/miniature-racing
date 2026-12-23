import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tourProgress, TOUR_KEY} from '../src/tour.js'

function storage(initial=null){
  const map=new Map([[TOUR_KEY,initial]])
  return ()=>({getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)})
}

test('コースは表彰台で順に、各派生車は優勝だけで開放。順位を下げても失わない',()=>{
  const store=storage(),tour=tourProgress(store)
  assert.deepEqual([0,1,2].map(tour.unlocked),[true,false,false])
  assert.deepEqual([0,1,2,3,4,5].map(tour.car),[true,true,true,false,false,false])
  for(const n of [-1,.5,"1",NaN,6]){
    assert.equal(tour.car(n),false)
    assert.equal(tour.unlocked(n),false)
  }
  assert.throws(()=>tour.finish(1,1))
  assert.throws(()=>tour.finish(0,0))
  assert.equal(tour.finish(0,4).opened,false)
  assert.equal(tour.finish(0,3).opened,true)
  assert.equal(tour.car(3),false)
  assert.equal(tour.finish(0,2).opened,false)
  assert.equal(tour.finish(1,1).won,true)
  assert.ok(tour.unlocked(2)&&tour.car(4))
  const again=tourProgress(store)
  assert.equal(again.finish(1,8).improved,false)
  assert.equal(again.finish(2,1).opened,false)
  assert.equal(again.finish(0,1).complete,true)
  assert.equal(tourProgress(store).wins,3)
  assert.equal(again.finish(1,1).won,false)
})
test('別タブからの更新を保存前に取り込み、破損した順位や飛び越しを使わない',()=>{
  const store=storage(),a=tourProgress(store),b=tourProgress(store)
  a.finish(0,1)
  b.finish(0,2)
  assert.ok(tourProgress(store).car(3))
  for(const data of ['{}','[','[1]','["1",1,1]','[4,1,1]','[0,1,1]','[-1,1,1]','[1.1,1,1]']){
    const p=tourProgress(storage(data))
    assert.equal(p.wins,0)
    assert.equal(p.unlocked(1),false)
  }
})
test('保存が拒否されたら画面を閉じるまで続けられる',()=>{
  for(const get of [()=>{throw Error()},()=>({getItem:()=>null,setItem(){throw Error()}})]){
    const p=tourProgress(get)
    p.finish(0,1)
    assert.ok(!p.saved&&p.car(3)&&p.unlocked(1))
    p.finish(1,2)
    assert.ok(p.unlocked(2))
  }
})
test('読み取りだけが失敗した時は上書きせず、次の完走時に復旧先と今回の良い順位を残す',()=>{
  let record='[1,2,4]',offline=true,writes=0
  const store=()=>({
    getItem(){if(offline)throw Error();return record},
    setItem(key,value){writes++;record=value}
  })
  const p=tourProgress(store)
  p.finish(0,4)
  assert.equal(record,'[1,2,4]')
  assert.equal(p.saved,false)
  p.finish(0,3)
  p.finish(1,1)
  assert.equal(writes,0)
  assert.ok(p.unlocked(2))
  offline=false
  p.finish(2,6)
  assert.equal(record,'[1,1,4]')
  assert.equal(p.saved,true)
  assert.equal(tourProgress(store).wins,2)
})
