import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const folder = 'dist'
const originals = readdirSync('docs/design').map(name => readFileSync(join('docs/design',name)))
assert.ok(originals.length >= 3)
const html = readFileSync(join(folder,'index.html'),'utf8')
const assets = [...html.matchAll(/(?:href|src)="\/(assets\/[\w-]+\.(?:css|js))"/g)].map(m=>m[1])
assert.ok(assets.some(file=>file.endsWith('.js')) && assets.some(file=>file.endsWith('.css')))
assert.match(html,/<link rel="manifest" href="\/manifest.webmanifest">/)
const manifest=JSON.parse(readFileSync(join(folder,'manifest.webmanifest'),'utf8'))
assert.equal(manifest.start_url,'/')
assert.equal(manifest.scope,'/')
assert.equal(manifest.id,'/')
assert.equal(manifest.display,'fullscreen')
assert.equal(manifest.orientation,'landscape')
const icons=['icon-192.png','icon-512.png','maskable-512.png']
assert.equal(manifest.icons.length,icons.length)
for(const name of icons){
  const size=Number(name.match(/(\d+)\.png$/)[1])
  const icon=manifest.icons.find(entry=>entry.src==='/'+name)
  assert.equal(icon.sizes,size+'x'+size)
  assert.equal(icon.purpose,name.startsWith('maskable')?'maskable':'any')
  const bytes=readFileSync(join(folder,name))
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(bytes.readUInt32BE(16),size)
  assert.equal(bytes.readUInt32BE(20),size)
}
const allowed = new Set(['index.html','licenses.txt','manifest.webmanifest',...icons,...assets])
for (const entry of readdirSync(folder,{recursive:true})) {
  const file = join(folder,entry)
  const info = lstatSync(file)
  if (entry === 'assets' && info.isDirectory()) continue
  assert.ok(info.isFile() && allowed.delete(entry.replaceAll('\\','/')), '想定外の配布物 '+entry)
  const bytes = readFileSync(file)
  assert.ok(bytes.length > 0 && bytes.length <= 25*1024**2)
  assert.ok(!originals.some(image=>bytes.includes(image)))
  assert.doesNotMatch(bytes.toString(),/docs[\\/]design|stone-bridge\.png|02-coast\.png|03-blocks\.png|iVBORw0KGgo/)
}
assert.equal(allowed.size,0)
assert.match(readFileSync(join(folder,'licenses.txt'),'utf8'),/three\.js authors/)
console.log('配布物の種類・サイズ・保管画像の除外・ライセンスを確認')
