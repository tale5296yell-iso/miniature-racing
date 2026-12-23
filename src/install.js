// ホームに追加した場合はブラウザー側がマニフェストの表示モードを適用する。
export function setupInstall(el) {
  if (!document.querySelector('link[rel="manifest"]') || !isSecureContext) return
  const button=el('install'), help=el('installHelp')
  const app=matchMedia('(display-mode: fullscreen), (display-mode: standalone), (display-mode: minimal-ui)')
  let deferred, installed=!!navigator.standalone
  function close(){
    help.hidden=true
    el('menu').inert=false
    if (!button.hidden) button.focus({preventScroll:true})
  }
  function update(){
    button.hidden=installed || app.matches || (!deferred && !navigator.maxTouchPoints)
    if(button.hidden && !help.hidden)close()
  }
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault()
    deferred=event
    update()
  })
  window.addEventListener('appinstalled',()=>{
    installed=true
    deferred=null
    update()
  })
  app.addEventListener('change',update)
  update()
  button.onclick=async()=>{
    if(deferred){
      const event=deferred
      deferred=null
      try {
        await event.prompt()
        update()
        return
      } catch { /* OS の追加画面を開けなければ手順を表示する。 */ }
    }
    el('installSteps').textContent=/iPhone|iPad|iPod/.test(navigator.userAgent)
      ? 'Safariで共有ボタンを押し、「ホーム画面に追加」を選びます。'
      : 'AndroidのChromeで右上の「︙」から「ホーム画面に追加」→「インストール」を選びます。'
    el('menu').inert=true
    help.hidden=false
    el('closeInstall').focus({preventScroll:true})
  }
  el('closeInstall').onclick=close
  help.onkeydown=event=>{if(event.key==='Escape')close()}
}
