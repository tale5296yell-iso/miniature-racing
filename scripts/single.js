// npm run build の検査済みファイルから、通信不要の試走版を標準出力に書き出す。
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const get = path => readFileSync('dist/'+path,'utf8')
const license = get('licenses.txt')
assert.match(license,/three\.js authors/)
assert.doesNotMatch(license,/-->/)
let html = get('index.html')
  .replace(/<script type="module" crossorigin src="\/(assets\/[\w-]+\.js)"><\/script>/,(_,path)=>{
    const js = get(path)
    assert.doesNotMatch(js,/<\/script/i)
    return '<script type="module">'+js+'</script>'
  })
  .replace(/<link rel="stylesheet" crossorigin href="\/(assets\/[\w-]+\.css)">/,(_,path)=>{
    const css = get(path)
    assert.doesNotMatch(css,/<\/style/i)
    return '<style>'+css+'</style>'
  })
  .replace('</body>',()=>'<!--\n'+license+'-->\n</body>')
assert.match(html,/<script type="module">/)
assert.match(html,/<style>/)
assert.ok(html.includes(license))
assert.doesNotMatch(html,/["']\/assets\/|docs[\\/]design|stone-bridge\.png|02-coast\.png|03-blocks\.png|iVBORw0KGgo/)
// ダウンロード版は外部のアイコンやマニフェストを取得しない。
if (!process.argv.includes('--web')) {
  html = html.replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>/g,'')
  assert.doesNotMatch(html,/manifest\.webmanifest|icon-192\.png/)
}
process.stdout.write(html)
