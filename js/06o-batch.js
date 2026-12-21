'use strict';
// ===== 建物をまとめて描く（2026-12-21「ブラッシュアップ」2：動きをなめらかに）=====
//  建物は1棟ごとに壁（6つの材質）・屋根・手すり・給水塔・雨どいなどのばらばらの形で、町だけで約1500個・1コマ約3000回の描画になり、
//  three.js の描く手間（CPU）で1コマ 40ms 前後かかっていた。動かない形を 60m 四方の区画×材質ごとに1つの形へまとめる。
//  ・見た目は同じ（同じ材質をそのまま使う。位置は世界の座標に焼きこむ）
//  ・建物がくずれたら、その区画だけまとめなおす（batchDrop）
//  ・まとめないもの：店の中の小物・明かり・ガラス（arcadeTick が近いときだけ見せる）・透ける物・足し算の光・自前のシェーダーの材質・特別な形
//  ?nobatch=1 で前のまま（くらべる用）
const BATCH_CS = 60;
const BATCH_ATTR = new Set(['position', 'normal', 'uv', 'color']);
function batchWant() { return !(typeof Q !== 'undefined' && Q.get('nobatch')); }
// まとめてよい形か
function batchOk(o) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.visible || o.renderOrder) return false;
  if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  const g = o.geometry; if (!g || !g.isBufferGeometry || !g.attributes.position || g.morphAttributes && Object.keys(g.morphAttributes).length) return false;
  for (const k in g.attributes) if (!BATCH_ATTR.has(k)) return false;
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  for (const m of mats) {
    if (!m) continue;
    if (m.transparent || m.blending !== THREE.NormalBlending || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
    if (m.userData && (m.userData.bloom || m.userData.nobatch)) return false;
  }
  return true;
}
// 形を世界の座標の三角形の並び（番号なし）にして、材質ごとの切れはしにする
function batchPieces(o, out) {
  const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, Cl = g.attributes.color, ix = g.index;
  const mw = o.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(mw), v = new THREE.Vector3();
  if (!N) g.computeVertexNormals();
  const NN = g.attributes.normal;
  const ranges = Array.isArray(o.material) ? (g.groups.length ? g.groups : [{ start: 0, count: ix ? ix.count : P.count, materialIndex: 0 }]).map(r => [r.start, r.count, o.material[r.materialIndex]])
    : [[0, ix ? ix.count : P.count, o.material]];
  for (const [st, cnt0, mat] of ranges) {
    if (!mat || mat.visible === false) continue;
    const end = Math.min(st + cnt0, ix ? ix.count : P.count), n = Math.max(0, end - st); if (!n) continue;
    const p = new Float32Array(n * 3), nr = new Float32Array(n * 3), uv = U ? new Float32Array(n * 2) : null, cl = Cl ? new Float32Array(n * 3) : null;
    const flip = mw.determinant() < 0;   // 鏡うつしの形は三角形の向きが逆になる
    for (let k = 0; k < n; k++) {
      const kk = flip && k % 3 ? (k % 3 === 1 ? k + 1 : k - 1) : k;
      const i = ix ? ix.getX(st + kk) : st + kk;
      v.fromBufferAttribute(P, i).applyMatrix4(mw); p[k * 3] = v.x; p[k * 3 + 1] = v.y; p[k * 3 + 2] = v.z;
      v.fromBufferAttribute(NN, i).applyMatrix3(nm).normalize(); nr[k * 3] = v.x; nr[k * 3 + 1] = v.y; nr[k * 3 + 2] = v.z;
      if (uv) { uv[k * 2] = U.getX(i); uv[k * 2 + 1] = U.getY(i); }
      if (cl) { cl[k * 3] = Cl.getX(i); cl[k * 3 + 1] = Cl.getY(i); cl[k * 3 + 2] = Cl.itemSize > 2 ? Cl.getZ(i) : 1; }
    }
    out.push({ mat, cast: o.castShadow, recv: o.receiveShadow, p, n: nr, uv, cl });
  }
}
// 1棟の形を集めて、元の形は外す（店の中の小物 skip は残す）
function batchTake(b, g, skip) {
  g.updateMatrixWorld(true);
  const pcs = [], took = [];
  const walk = o => {
    if (skip.has(o)) return;
    for (const c of o.children.slice()) walk(c);
    if (o !== g && batchOk(o)) { batchPieces(o, pcs); took.push(o); }
  };
  walk(g);
  for (const o of took) o.parent.remove(o);
  b._bp = pcs;
}
const batchKey = b => Math.floor((b.x + b.w / 2) / BATCH_CS) + ',' + Math.floor((b.y + b.h / 2) / BATCH_CS);
// 区画をまとめる（前のまとめた形は捨てる）
function batchChunk(key) {
  const B = V3.batch, ch = B.ch.get(key); if (!ch) return;
  for (const m of ch.meshes) { V3.world.remove(m); m.geometry.dispose(); }
  ch.meshes = [];
  const bk = new Map();
  for (const b of ch.blds) { if (!b.alive || !b._bp) continue; for (const q of b._bp) { const k = q.mat.uuid + (q.cast ? 'c' : '') + (q.recv ? 'r' : ''); let a = bk.get(k); if (!a) bk.set(k, a = []); a.push(q); } }
  for (const list of bk.values()) {
    const q0 = list[0], mat = q0.mat, nv = list.reduce((s, q) => s + q.p.length / 3, 0);
    const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), wantUv = list.some(q => q.uv), wantCl = !!mat.vertexColors;
    const uv = wantUv ? new Float32Array(nv * 2) : null, cl = wantCl ? new Float32Array(nv * 3).fill(1) : null;
    let o = 0;
    for (const q of list) { const c = q.p.length / 3; p.set(q.p, o * 3); n.set(q.n, o * 3); if (uv && q.uv) uv.set(q.uv, o * 2); if (cl && q.cl) cl.set(q.cl, o * 3); o += c; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (cl) geo.setAttribute('color', new THREE.BufferAttribute(cl, 3));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const m = new THREE.Mesh(geo, mat); m.castShadow = q0.cast; m.receiveShadow = q0.recv; m.matrixAutoUpdate = false; m.userData.batch = key;
    V3.world.add(m); ch.meshes.push(m);
  }
}
// 町を組んだあと（buildWorld）：全部の建物をまとめる
function batchBuild() {
  V3.batch = null;
  if (!batchWant()) return;
  const skip = new Set();   // 店の中の小物・明かり・ガラス（arcadeTick が近いときだけ見せる）。店の外壁や棚はまとめてよい
  if (V3.arcade) for (const u of V3.arcade.units) { for (const o of u.details) skip.add(o); for (const f of u.parts) skip.add(f.pod); }
  const t0 = performance.now(), B = V3.batch = { ch: new Map(), ms: 0 };
  for (const [b, g] of V3.bm) {
    batchTake(b, g, skip);
    if (!b._bp.length) continue;
    const k = batchKey(b); let ch = B.ch.get(k); if (!ch) B.ch.set(k, ch = { blds: new Set(), meshes: [] });
    ch.blds.add(b);
  }
  for (const k of B.ch.keys()) batchChunk(k);
  B.ms = Math.round(performance.now() - t0);
}
// 建物がくずれた（render の倒壊の所）：その区画だけまとめなおす
function batchDrop(list) {
  const B = V3.batch; if (!B || !list.length) return;
  const keys = new Set();
  for (const b of list) { const k = batchKey(b), ch = B.ch.get(k); if (ch && ch.blds.delete(b)) keys.add(k); b._bp = null; }
  for (const k of keys) batchChunk(k);
}
