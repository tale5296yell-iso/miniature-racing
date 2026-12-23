const mix = (a,b,t) => a+(b-a)*t

export function createRun() {
  const samples = []

  // タイヤ痕や煙など、再生に不要な走行状態は保持しない。
  function record({time,s,side,heading,slip}) {
    samples.push({time,s,side,heading,slip})
  }

  // 時刻もコース上の位置も増え続けるので、指定値に届いた最初の点を二分探索する。
  function lowerBound(key,value) {
    let lo=0, hi=samples.length
    while (lo<hi) {
      const mid=Math.floor((lo+hi)/2)
      if (samples[mid][key]<value) lo=mid+1
      else hi=mid
    }
    return lo
  }

  function at(time) {
    const i=lowerBound('time',time)
    const b=samples[i]
    if (!b) return null
    if (time===b.time) return {...b}
    if (!i) return null
    const a=samples[i-1]
    const t=(time-a.time)/(b.time-a.time)
    return {
      time, s:mix(a.s,b.s,t), side:mix(a.side,b.side,t),
      heading:mix(a.heading,b.heading,t), slip:mix(a.slip,b.slip,t)
    }
  }

  function timeAt(s) {
    const i=lowerBound('s',s)
    const b=samples[i]
    if (!b) return null
    if (s===b.s) return b.time
    if (!i) return null
    const a=samples[i-1]
    return mix(a.time,b.time,(s-a.s)/(b.s-a.s))
  }

  return {record,at,timeAt}
}
