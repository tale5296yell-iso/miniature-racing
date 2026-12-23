// 端末ごとの自己ベストだけを保持。解放状態は必ず順位から導く。
export const TOUR_KEY='iso-racing.tour.v1'
export const stages=['夕暮れの石橋','潮風の岬','星灯りの積み木街']
const podium=n=>n>=1 && n<=3
const better=(a,b)=>!a || b && b<a ? b : a

export function tourProgress(getStorage=()=>window.localStorage){
  let ranks=[0,0,0],saved=true
  function merge(data){
    if(!data)return
    let record
    try {record=JSON.parse(data)}catch{return}
    if(!Array.isArray(record) || record.length!==stages.length)return
    for(let i=0;i<stages.length;i++){
      const n=record[i]
      if(!Number.isInteger(n)||n<1||n>8)break
      ranks[i]=better(ranks[i],n)
      if(!podium(n))break
    }
  }
  // 読み取れた保存先だけに書く。失敗中のレースは次の保存時に最高順位を合成する。
  function refresh(){
    try{
      const storage=getStorage()
      merge(storage.getItem(TOUR_KEY))
      return storage
    }catch{saved=false}
  }
  refresh()
  const unlocked=i=>Number.isInteger(i) && (i===0 || i>0 && i<stages.length && podium(ranks[i-1]))
  function finish(i,rank){
    if(!unlocked(i)||!Number.isInteger(rank)||rank<1||rank>8)throw new RangeError('コースまたは順位')
    const storage=refresh()
    const old=ranks[i]
    ranks[i]=better(old,rank)
    if(storage && (old!==ranks[i] || !saved)){
      try{
        storage.setItem(TOUR_KEY,JSON.stringify(ranks))
        saved=true
      }catch{saved=false}
    }
    return {opened:i+1<stages.length && !podium(old) && podium(rank),won:rank===1 && old!==1,
      complete:ranks.every(n=>n===1),improved:ranks[i]!==old}
  }
  return {unlocked,finish,refresh,best:i=>ranks[i],car:i=>Number.isInteger(i) && i>=0 && (i<3 || ranks[i-3]===1),
    get saved(){return saved},get wins(){return ranks.filter(n=>n===1).length}}
}
