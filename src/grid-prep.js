import * as T from 'three'

// グリッドで一度だけ、発進後に初めて見える材質・テクスチャを用意する。
// 通常画面と鏡像の描画に相乗りし、各々のクリップ面・光源・出力先をそのまま使う。
export function prepareGrid(scene, camera, props, skids, effects) {
  const samples = new T.Group()
  const plain = new Set(), instanced = new Set()
  function include(mesh) {
    if (!mesh.isMesh) return
    const seen = mesh.isInstancedMesh ? instanced : plain
    if (seen.has(mesh.material)) return
    seen.add(mesh.material)
    // 形状と材質は本番と共有。GPUへ送るが両カメラの視野外に置き、固定影にも加えない。
    const sample = mesh.clone(false)
    sample.visible = true
    sample.castShadow = sample.frustumCulled = false
    // 透明物の並べ替えで、まだ空のタイヤ痕・煙の境界球を共有形状に記録させない。
    sample.boundingSphere = new T.Sphere()
    if (sample.isInstancedMesh) sample.count = 1
    samples.add(sample)
  }
  include(skids.mesh)
  include(effects.smoke)
  include(effects.lights)
  props.traverse(include)
  samples.position.y = camera.far * 4
  scene.add(samples)
  return () => {
    scene.remove(samples)
    for (const sample of samples.children) if (sample.isInstancedMesh) sample.dispose()
  }
}
