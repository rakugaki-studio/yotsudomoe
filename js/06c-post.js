'use strict';
// ===== 画面の仕上げ =====
//  ・光のにじみ（ブルーム）：光る物（足し算で描く光・弾・刃の光・街灯）だけを別の紙に描いてぼかし、上に足す。
//    光る物はカメラの層 1 に置き、ほかの物（層 0）は黒で描いて前後をさえぎる。スマホと ?bloom=0 では使わない
//  ・着弾・爆発・離脱の一瞬の光（点光源を4つだけ使い回す。数を変えるとシェーダーを作り直して止まるので、明るさだけ変える）
//  ・爆発の焦げ跡（地面に黒いしみ。古いものから置きかえ）
//  ・画面のゆれ（自分が撃たれた・近くで爆発）と、撃たれた向きの画面のふちの赤い光
//  ・団地の屋上の小物（室外機・配管・アンテナ。ふちに沿わせて人の通り道をふさがない）
//  ・太陽の影は見ている前のほうへ寄せ、影の紙の目にそろえて動かす（ちらつかない）
const PFX = { want: true, rt: null, lights: [], scorch: null, scN: 0, shk: 0, hurtT: -1, wound: 0, shT: -1, sun: null };
const BLOOM = { day: 0.35, dusk: 0.50, night: 0.62 };

function postWant() { const q = Q.get('bloom'); return q ? q !== '0' : !IN.touch && V3.quality !== 'fast'; }
function postInit() {
  V3.cam.layers.enable(1); V3.cam.layers.enable(2);   // 画面には層 0・1・2 を描く（2 は光のにじみの「さえぎり」に使わない細かい物：輪郭線・線・街の小物）
  const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  // 9 点のガウスぼかし（線形補間を使って5回の読み取り）
  PFX.blur = new THREE.ShaderMaterial({ uniforms: { tex: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: vs, depthTest: false, depthWrite: false,
    fragmentShader: 'uniform sampler2D tex; uniform vec2 dir; varying vec2 vUv;\nvoid main(){ vec4 c = texture2D(tex, vUv) * 0.2270270270;\n c += (texture2D(tex, vUv + dir * 1.3846153846) + texture2D(tex, vUv - dir * 1.3846153846)) * 0.3162162162;\n c += (texture2D(tex, vUv + dir * 3.2307692308) + texture2D(tex, vUv - dir * 3.2307692308)) * 0.0702702703;\n gl_FragColor = c; }' });
  // 4段のぼかしを重ねて画面に足す（細かい芯のにじみ＋大きくやわらかい光）
  PFX.comp = new THREE.ShaderMaterial({ uniforms: { t0: { value: null }, t1: { value: null }, t2: { value: null }, t3: { value: null }, k: { value: 1 } }, vertexShader: vs,
    blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    fragmentShader: 'uniform sampler2D t0, t1, t2, t3; uniform float k; varying vec2 vUv;\nvoid main(){ vec3 c = texture2D(t0, vUv).rgb * 0.22 + texture2D(t1, vUv).rgb * 0.26 + texture2D(t2, vUv).rgb * 0.24 + texture2D(t3, vUv).rgb * 0.2;\n gl_FragColor = vec4(c * k, 1.0); }' });
  PFX.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), PFX.blur); PFX.quad.frustumCulled = false;
  PFX.qs = new THREE.Scene(); PFX.qs.add(PFX.quad); PFX.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  PFX.black = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, skinning: true });   // skinning：骨で曲げる隊員の体も、曲げた形のまま黒く描く（ほかの物には効かない）
  PFX.clr = new THREE.Color();
  PFX.calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);   // 動きを減らす設定なら画面をゆらさない
  const el = document.createElement('div'); el.id = 'hitEdge'; const we = document.getElementById('warnEdge'); we.parentNode.insertBefore(el, we); PFX.edge = el;   // 板や文字より下に
}
// ぼかし用の紙：1/2・1/4・1/8・1/16 の大きさ。画面の大きさが変わったら作り直す
function postTargets() {
  const pr = V3.r.getPixelRatio(), W = Math.max(2, Math.round(R.W * pr)), H = Math.max(2, Math.round(R.H * pr));
  if (PFX.rt && PFX.rtW === W && PFX.rtH === H) return;
  if (PFX.rt) for (const l of PFX.rt) { l.a.dispose(); l.b.dispose(); }
  PFX.rtW = W; PFX.rtH = H; PFX.rt = [];
  const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false };
  for (let i = 0; i < 4; i++) {
    const w = Math.max(1, W >> (i + 1)), h = Math.max(1, H >> (i + 1));
    PFX.rt.push({ w, h, a: new THREE.WebGLRenderTarget(w, h, Object.assign({}, o, { depthBuffer: i === 0 })), b: new THREE.WebGLRenderTarget(w, h, o) });
  }
}
// 光る物を層 1 へ（一度見た物は覚えておく）
function bloomTag() {
  V3.scene.traverse(o => {
    if (o._bt !== undefined) return;
    const m = o.material;
    if (!m || Array.isArray(m)) { o._bt = 0; return; }
    const b = (m.blending === THREE.AdditiveBlending || !!(m.userData && m.userData.bloom)) && !(m.userData && m.userData.nobloom);
    o._bt = b ? 1 : 0;
    if (!b && (m === V3.ink2 || m === V3.ink2s || o.isLine || (m.userData && m.userData.noOcc))) { o.layers.set(2); return; }   // さえぎりには使わない（描く量がほぼ半分に）
    if (b) { o.layers.set(1); if (m.toneMapped !== false) { m.toneMapped = false; m.needsUpdate = true; } }   // 光る物は ACES でくすませない
  });
}
function quadPass(mat, target) { PFX.quad.material = mat; V3.r.setRenderTarget(target); V3.r.render(PFX.qs, PFX.qc); }
function bloomPass() {
  const r = V3.r, sc = V3.scene, cam = V3.cam;
  postTargets();
  const bg = sc.background, oc = r.getClearColor(PFX.clr).getHex(), oa = r.getClearAlpha();
  r.setClearColor(0x000000, 1);
  // ① 光らない物を黒で（前後のさえぎりだけ）→ ② 光る物をふつうに
  r.setRenderTarget(PFX.rt[0].a); r.clear();
  sc.background = null; sc.overrideMaterial = PFX.black; cam.layers.set(0);
  r.autoClear = false; const su = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;   // 影は画面のときに描いたものを使う
  r.render(sc, cam);
  sc.overrideMaterial = null; cam.layers.set(1);
  r.render(sc, cam);
  cam.layers.enable(0); cam.layers.enable(2);
  sc.background = bg; r.shadowMap.autoUpdate = su;
  // ③ 段ごとにぼかす（小さい段は前の段から縮めて）
  const B = PFX.blur.uniforms;
  for (let i = 0; i < 4; i++) {
    const L = PFX.rt[i], src = i ? PFX.rt[i - 1].a : L.a;
    B.tex.value = src.texture; B.dir.value.set(1 / L.w, 0); quadPass(PFX.blur, L.b);
    B.tex.value = L.b.texture; B.dir.value.set(0, 1 / L.h); quadPass(PFX.blur, L.a);
  }
  // ④ 画面に足す
  const U = PFX.comp.uniforms;
  U.t0.value = PFX.rt[0].a.texture; U.t1.value = PFX.rt[1].a.texture; U.t2.value = PFX.rt[2].a.texture; U.t3.value = PFX.rt[3].a.texture;
  U.k.value = (BLOOM[S.tod] || 0.8) * (S.dark ? 1.25 : 1) * (+Q.get('bloomk') || 1);
  quadPass(PFX.comp, null);
  r.autoClear = true; r.setClearColor(oc, oa);
}

// ===== 一瞬の光 =====
function postBuild(W) {
  // 点光源：スマホでは使わない（光の数だけ毎ピクセルの計算がふえるため）
  PFX.lights = [];
  if (!IN.touch && !Q.get('nolight')) for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 10, 2); l.position.set(0, -50, 0); W.add(l);
    PFX.lights.push({ l, t: 9, life: 1, I: 0 });
  }
  PFX.lightTouch = IN.touch;
  // 焦げ跡
  PFX.scN = 0;
  const tex = V3.scorchTex || (V3.scorchTex = canvasTex(128, 128, (c, w, h) => {
    const rnd = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(0.35, 'rgba(0,0,0,.6)'); g.addColorStop(0.75, 'rgba(0,0,0,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // ふちのぎざぎざ：外へ散る筋としみ
    c.fillStyle = 'rgba(0,0,0,.35)';
    for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, r0 = w * (0.18 + rnd() * 0.12), r1 = w * (0.32 + rnd() * 0.16), b = 0.05 + rnd() * 0.08;
      c.beginPath(); c.moveTo(w / 2 + Math.cos(a - b) * r0, h / 2 + Math.sin(a - b) * r0); c.lineTo(w / 2 + Math.cos(a) * r1, h / 2 + Math.sin(a) * r1); c.lineTo(w / 2 + Math.cos(a + b) * r0, h / 2 + Math.sin(a + b) * r0); c.fill(); }
    for (let i = 0; i < 14; i++) { const a = rnd() * 6.283, rr = w * (0.25 + rnd() * 0.2); c.beginPath(); c.arc(w / 2 + Math.cos(a) * rr, h / 2 + Math.sin(a) * rr, 2 + rnd() * 5, 0, 6.283); c.fill(); }
  }));
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: S.tod === 'night' ? 0x0a0b0e : 0x1a1714, transparent: true, opacity: S.weather === 'snow' ? 0.8 : 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  PFX.scorch = new THREE.InstancedMesh(pg, mat, 48); PFX.scorch.count = 0; PFX.scorch.frustumCulled = false; PFX.scorch.renderOrder = -1; W.add(PFX.scorch);
  PFX.shk = 0; PFX.hurtT = -1; PFX.shT = -1; PFX.wound = 0;
  PFX.ghosts = []; PFX.gq = []; PFX.dust=[]; PFX.nextDust=0;
  buildRails(W);
}
// ガードレール：区画のふちの外 0.5m に、4m の板と支柱。建物・水・交差点の近く（区画の角から5m）にはおかない。見た目だけ
function buildRails(W) {
  const segs = [];
  for (const b of M.blocks) {
    if (b.mall) continue;
    const x0 = b.x0 * CS - 0.5, y0 = b.y0 * CS - 0.5, x1 = b.x1 * CS + 0.5, y1 = b.y1 * CS + 0.5;
    const run = (ax, ay, bx, by, sd) => {
      if (hashf(sd) < 0.45) return;
      const L = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / L, dy = (by - ay) / L;
      for (let s = 5; s + 4 <= L - 5; s += 4) {
        if (hashf(sd + s * 0.71) < 0.22) continue;   // ところどころ切れ目（出入り口）
        const mx = ax + dx * (s + 2), my = ay + dy * (s + 2);
        let ok = true;
        for (const q of [0, 1.8, -1.8]) { const px = mx + dx * q, py = my + dy * q; if (circleHits(px, py, 0.35) || (M.water && M.water[cidx(clamp(Math.floor(px / CS), 0, N - 1), clamp(Math.floor(py / CS), 0, N - 1))])) ok = false; }
        if (ok) segs.push([mx, my, Math.atan2(dy, dx)]);
      }
    };
    run(x0, y1, x1, y1, b.x0 * 13.1 + b.y1 * 7.3); run(x1, y0, x1, y1, b.x1 * 5.7 + b.y0 * 3.9);
  }
  if (!segs.length) return;
  const snow = S.weather === 'snow';
  const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(4, 0.3, 0.05), toon(snow ? '#e6e8ea' : '#d9dbd8'), segs.length);
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.75, 6), toon('#8e9297'), segs.length * 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3();
  segs.forEach(([x, y, a], i) => {
    q.setFromAxisAngle(up, -a);
    rail.setMatrixAt(i, m.compose(p.set(x, 0.6, y), q, sc));
    for (const k of [0, 1]) { const o = k ? 1.9 : -1.9; post.setMatrixAt(i * 2 + k, m.compose(p.set(x + Math.cos(a) * o, 0.375, y + Math.sin(a) * o), q, sc)); }
  });
  rail.castShadow = post.castShadow = true; rail.receiveShadow = true;
  W.add(rail, post);
}
// 光のつけ方：色・明るさ・とどく距離・長さ
const FX_LIGHT = {
  blast: f => ({ c: '#ffb36b', I: 3, d: Math.max(14, (f.r || 4) * 4.5), life: 0.4, y: 1.6 }),
  bail:  f => ({ c: new THREE.Color(f.c || '#ffffff').lerp(WHITE, 0.5), I: 3, d: 14, life: 0.45, y: 1.4 }),
  muz:   f => ({ c: f.g ? FXC.shot : FXC.gun, I: f.big ? 2.6 : 1.3, d: f.big ? 11 : 6.5, life: f.big ? 0.14 : 0.07, y: 1.35 }),
  hit:   f => f.big ? { c: f.m ? FXC.bladeLt : '#ffe2c0', I: 1.4, d: 6, life: 0.12, y: f.h || 1.2 } : null,
  shhit: f => (f.parry || f.blade) ? { c: FXC.bladeLt, I: f.parry ? 2.4 : 1.3, d: f.parry ? 8 : 6, life: 0.14, y: 1.2 } : { c: FXC.mint, I: 1.1, d: 6, life: 0.16, y: 1.2 },
  wbreak: f => ({ c: '#ffffff', I: 1.2, d: 10, life: 0.2, y: (f.z0 || 0) + 2 }),
};
// 新しい演出が出たとき（06-render.js の syncFx から）
function postFx(f) {
  const cp = V3.cam.position, d = Math.hypot(f.x - cp.x, f.y - cp.z);
  // 焦げ跡：地面か平らな面の近くで爆ぜたときだけ（空中・切妻屋根・坂は付けない）
  if (f.k === 'blast' && PFX.scorch) {
    const z = f.z || 0, g = groundAt(f.x, f.y, 0.01, z + 0.5), ob = cellAt(f.x, f.y);
    const flat = !ob || ob === OOB ? !ob : (ob.kind !== 'house' && ob.kind !== 'ramp');
    const wet = M.water && M.water[cidx(clamp(Math.floor(f.x / CS), 0, N - 1), clamp(Math.floor(f.y / CS), 0, N - 1))];
    if (flat && !wet && z - g < 1.8) {
      const i = PFX.scN++ % 48, s = (f.r || 4) * (1.1 + hashf(PFX.scN) * 0.3);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(f.x, g + 0.03, f.y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hashf(PFX.scN * 3.1) * 6.283), new THREE.Vector3(s, 1, s));
      PFX.scorch.setMatrixAt(i, m); PFX.scorch.count = Math.min(48, PFX.scN); PFX.scorch.instanceMatrix.needsUpdate = true;
    }
  }
  // 近くの爆発で画面がゆれる
  if (f.k === 'blast' && d < 34) postShake(Math.min(1, (1 - d / 34) * 1.1) * clamp((f.r || 4) / 4, 0.6, 1.4));
  // 一瞬の光
  const mk = FX_LIGHT[f.k];
  if (!mk || !PFX.lights.length || d > 75) return;
  const o = mk(f); if (!o) return;
  let best = null, bw = Infinity;   // いちばん弱っている光を使う
  for (const L of PFX.lights) { const w = L.t >= L.life ? -1 : L.I * (1 - L.t / L.life); if (w < bw) { bw = w; best = L; } }
  if (bw > o.I) return;
  best.l.color.set(o.c); best.l.distance = o.d; best.I = o.I; best.life = o.life; best.t = f.tFx || 0;   // 確認用に途中から見せる演出は光も途中から
  best.l.position.set(f.x, (f.z || 0) + o.y, f.y);
}
function postShake(a) { if (Q.get('noshake') || PFX.calm) return; PFX.shk = Math.min(1.2, Math.max(PFX.shk, a)); }

// 自分が撃たれた：画面のふちを、撃たれた向きだけ赤く光らせて、少しゆらす
function postHurt(u) {
  const wsum = PARTS.reduce((s, p) => s + u.parts[p].wound, 0);
  if (!u.alive || R.follow !== u) { PFX.hurtT = u.hurtT; PFX.wound = wsum; PFX.shT = u.shHitT; return; }
  if (u.hurtT !== undefined && u.hurtT !== PFX.hurtT && PFX.hurtT !== -1) {
    const dmg = Math.max(0, wsum - PFX.wound);
    postShake(clamp(dmg / 26, 0.25, 0.9));
    let hx = 50, hy = 50, k = 0.55;
    const src = u.lastHit && u.lastHitT === u.hurtT ? u.lastHit : null;
    if (src) {   // 照準の向きに対して、撃ってきた方向を画面のふちの位置へ
      const dx = src.x - u.x, dy = src.y - u.y, L = Math.hypot(dx, dy) || 1, yaw = IN.yaw;
      if (L > 0 && typeof showBearing === 'function') showBearing(Math.atan2(dy,dx));
      const fw = (dx * Math.cos(yaw) + dy * Math.sin(yaw)) / L, rt = (-dx * Math.sin(yaw) + dy * Math.cos(yaw)) / L;
      const m = Math.max(Math.abs(fw), Math.abs(rt)) || 1;
      hx = 50 + 62 * rt / m; hy = 50 - 62 * fw / m; k = 0.75;
    }
    const el = PFX.edge;
    el.style.setProperty('--hx', hx.toFixed(1) + '%'); el.style.setProperty('--hy', hy.toFixed(1) + '%'); el.style.setProperty('--hk', (k * clamp(0.6 + dmg / 30, 0.6, 1.2)).toFixed(2));
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  }
  // 障壁で受けた：小さくゆれるだけ
  if (u.shHitT !== undefined && u.shHitT !== PFX.shT) { if (PFX.shT !== -1 && S.t - u.shHitT < 0.1) postShake(0.18); PFX.shT = u.shHitT; }
  PFX.hurtT = u.hurtT; PFX.wound = wsum;
}

// 太陽の影：見ている向きの前へ 22m 寄せ、影の紙の目（1 目＝範囲÷2048）にそろえて動かす
function sunSnap() {
  const sun = V3.sun; if (!sun.castShadow || !V3.P) return;
  const sc = sun.shadow.camera, half = PFX.shHalf || 72;
  if (sc.right !== half) { sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.updateProjectionMatrix(); }
  const t = sun.target.position, sp = V3.P.sunP;
  if (PFX.sunOut && t.equals(PFX.sunOut)) return;   // このコマはカメラが太陽を置きなおしていない（もう寄せてある）
  const fx = t.x + Math.cos(R.yaw || 0) * 22, fz = t.z + Math.sin(R.yaw || 0) * 22;
  const d = PFX.sd || (PFX.sd = new THREE.Vector3()), rt = PFX.sr || (PFX.sr = new THREE.Vector3()), up = PFX.su || (PFX.su = new THREE.Vector3());
  d.set(-sp[0], -sp[1], -sp[2]).normalize(); rt.set(0, 1, 0).cross(d).normalize(); up.copy(d).cross(rt).normalize();
  const tx = half * 2 / sun.shadow.mapSize.x;
  const a = fx * rt.x + fz * rt.z, b = fx * up.x + fz * up.z;   // 地面（高さ0）の点を光の向きの面へ
  const da = Math.round(a / tx) * tx - a, db = Math.round(b / tx) * tx - b;
  const px = fx + rt.x * da + up.x * db, py = rt.y * da + up.y * db, pz = fz + rt.z * da + up.z * db;
  t.set(px, py, pz); sun.position.set(px + sp[0], py + sp[1], pz + sp[2]);
  (PFX.sunOut || (PFX.sunOut = new THREE.Vector3())).copy(t);
}

// ===== ステップ・ジャンプの残像 =====
//  ステップが始まった（u.dash が新しくなった）・上へ急に速くなった（ジャンプ・跳板・跳躍台）とき、
//  その人形の形を部隊色の半透明で 0.05 秒おきに3つ残し、0.18 秒で消す。形と材質は人形のものを使い回さず、色だけの材質に
PFX.ghosts = []; PFX.gq = [];
// 砂ぼこりは画面側のプールを再利用。試合の乱数・通信イベントを増やさない。
function trailBurst(u,st,land){
  const water=(u.gz||0)<.12&&inWater(u.x,u.y);
  const color=water?0xb1ebff:S.weather==='snow'?0xe9f6ff:S.tod==='night'?0x8997b4:0xdcc9b1;
  const n=IN.touch?4:land?9:6;
  const dir=Math.atan2(u.vy,u.vx)+Math.PI;
  for(let i=0;i<n;i++){
    const slot=PFX.nextDust++%48;
    let d=PFX.dust[slot];
    if(!d){
      const mat=new THREE.SpriteMaterial({map:V3.softTex,depthWrite:false,transparent:true});
      mat.userData.noOcc=true;
      const spr=new THREE.Sprite(mat);V3.dyn.add(spr);
      d=PFX.dust[slot]={spr};
    }
    const t=(i+.5)/n, f=(i*37%11)/11, a=land?t*6.283:dir+2.4*(t-.5);
    const x=land?u.x:(st.x??u.x),z=land?u.y:(st.y??u.y);
    d.spr.material.color.setHex(color); d.spr.visible=true;
    d.x=x;d.y=(u.gz??u.z)+.085;d.z=z;d.ax=Math.cos(a);d.az=Math.sin(a);
    d.t=0;d.L=.29+.16*f;d.len=(land?.94:1.32)*(.57+f*.58);
    d.h=(water?.47:.24)*(.62+f);d.w=.42+.35*f;
  }
}
function trailTick(dt){
  for(const d of PFX.dust){
    if(!d||!d.spr.visible)continue;
    d.t+=dt;
    const t=d.t/d.L;
    if(t>=1){d.spr.visible=false;continue;}
    const r=.105+d.len*(1-(1-t)**3),w=d.w*(.49+t);
    d.spr.position.set(d.x+d.ax*r,d.y+d.h*t*(1.68-.68*t),d.z+d.az*r);
    d.spr.scale.set(w,w*.64,1);
    d.spr.material.opacity=.58*(1-t)**1.55;
  }
}
function ghostTick(dt) {
  const cp = V3.cam.position;
  for (const u of S.units) {
    const o = V3.um.get(u.id); if (!o || u.mon) continue;   // 敵性体（06h-monster.js）は残像なし
    const st = o._gst || (o._gst = { dash: null, vz: 0 });
    const fresh = (u.dash && u.dash !== st.dash) || (u.vz - st.vz > 7 && u.vz > 7);
    const landed=st.air&&!u.air&&st.vz<-2, near=Math.hypot(u.x-cp.x,u.y-cp.z)<44;
    if((fresh||landed)&&near&&o.g.visible&&u.alive&&!PFX.calm&&dt>0){
      if(landed||(!st.air&&u.z-(u.gz||0)<2))trailBurst(u,st,landed);
    }
    st.dash = u.dash; st.vz = u.vz || 0; st.air=u.air; st.x=u.x; st.y=u.y;
    if (!fresh || !u.alive || !o.g.visible || PFX.calm || !dt || Q.get('noghost')) continue;
    if (Math.hypot(u.x - cp.x, u.y - cp.z) > 70) continue;
    for (let i = 0; i < 3; i++) PFX.gq.push({ u, o, at: i * 0.05 });
  }
  for (let i = PFX.gq.length - 1; i >= 0; i--) {   // 少しずつずらして残す
    const q = PFX.gq[i]; q.at -= dt;
    if (q.at > 0) continue;
    PFX.gq.splice(i, 1);
    if (q.u.alive && q.o.g.visible) makeGhost(q.u, q.o);
  }
  for (let i = PFX.ghosts.length - 1; i >= 0; i--) {
    const G = PFX.ghosts[i]; if (!Q.get('ghosthold')) G.t += dt;   // 確認用：?ghosthold=1 で消さずに残す
    const k = G.t / 0.18;
    if (k >= 1) { V3.dyn.remove(G.g); if (G.bg) { G.bg.setIndex(null); G.bg.dispose(); } G.mat.dispose(); PFX.ghosts.splice(i, 1); continue; }   // 固めた体の形は捨てる（番号の表は隊員の体と共有なので残す）
    G.mat.opacity = 0.145 * (1 - k) * (1 - k);
  }
}
function makeGhost(u, o) {
  if (PFX.ghosts.length > 24) return;
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(TEAMS[u.team].col).lerp(WHITE, 0.35), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  o.g.updateMatrixWorld(true);
  const g = o.g.clone(true); let bg = null;
  // 骨で曲げる体：今の曲がった形を固めた形にして、同じ場所に置く（複製の骨は動き続けるので使わない）
  if (o.skin) {
    const sm = o.skin, src = sm.geometry, n = src.attributes.position.count, pos = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(src.attributes.position, i); sm.boneTransform(i, v); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; }
    bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setIndex(src.index);
    const bm = new THREE.Mesh(bg, mat); bm._bt = 1; bm.layers.set(1);
    let twin = null; g.traverse(m => { if (m.isSkinnedMesh && m.material !== V3.ink2s && !twin) twin = m; });
    if (twin) { bm.position.copy(twin.position); bm.quaternion.copy(twin.quaternion); bm.scale.copy(twin.scale); twin.parent.add(bm); }
  }
  g.traverse(m => {
    if (m.isLine || m.isSprite || m.isPoints || m === o.sh) { m.visible = false; return; }
    if (!m.material) return;
    const src = Array.isArray(m.material) ? m.material[0] : m.material;
    // 形のない目印（頂点なし・見えない材質）に色をつけると描けずに画面が止まるので、そのまま見せない
    if (!m.geometry || !m.geometry.attributes || !m.geometry.attributes.position || src.visible === false || m.isInstancedMesh || m.isSkinnedMesh) { m.visible = false; return; }
    if (src === V3.ink2 || src === V3.inkMat || (src!==mat&&src.blending === THREE.AdditiveBlending)) { m.visible = false; return; }   // 輪郭線と光はいらない
    m.material = mat; m.castShadow = false; m.layers.set(1); m._bt = 1;
  });
  g.matrixAutoUpdate = false; g.matrix.copy(o.g.matrixWorld); if (V3.dyn.matrixWorld) g.matrix.premultiply(new THREE.Matrix4().copy(V3.dyn.matrixWorld).invert());
  V3.dyn.add(g); PFX.ghosts.push({ g, mat, bg, t: 0 }); PFX.made = (PFX.made || 0) + 1;
}

// ===== 1コマ描く（06-render.js の render の最後から） =====
function postRender(dt) {
  const r = V3.r, cam = V3.cam;
  r.info.autoReset = false; r.info.reset();   // ?perf=1 の数は1コマ全部（ブルームの分もふくむ）
  if (PFX.lightTouch !== IN.touch && PFX.lights.length && IN.touch) {   // 途中でスマホ操作になったら光をはずす（一度だけ）
    for (const L of PFX.lights) L.l.parent && L.l.parent.remove(L.l);
    PFX.lights = []; PFX.lightTouch = true;
  }
  for (const L of PFX.lights) { L.t += dt; const k = L.t >= L.life ? 0 : 1 - L.t / L.life; L.l.intensity = L.I * k * k; }
  if (S && S.player) postHurt(S.player);
  if (S) {ghostTick(dt);trailTick(dt);}
  sunSnap();
  // ゆれ：カメラを少しずらして描き、描いたら元にもどす（照準の計算には入れない）
  let saved = null;
  if (!V3.steady && PFX.shk > 0.01 && !(typeof bailCam === 'function' && bailCam())) {
    saved = [cam.position.clone(), cam.quaternion.clone()];
    const a = PFX.shk * PFX.shk, tt = performance.now() / 1000;
    const n1 = Math.sin(tt * 61) * 0.6 + Math.sin(tt * 97 + 1) * 0.4, n2 = Math.sin(tt * 53 + 2) * 0.6 + Math.sin(tt * 89 + 3) * 0.4, n3 = Math.sin(tt * 71 + 4);
    cam.translateX(n1 * a * 0.09); cam.translateY(n2 * a * 0.07);
    cam.rotateZ(n3 * a * 0.012); cam.rotateX(n2 * a * 0.008);
    cam.updateMatrixWorld();
  }
  PFX.shk *= Math.exp(-(dt || 0.016) * 7.5); if (PFX.shk < 0.01) PFX.shk = 0;
  bloomTag();   // 光る物の印（ブルームを使わないときも、色をくすませないために）
  r.render(V3.scene, cam);
  if (postWant()) bloomPass();
  if (saved) { cam.position.copy(saved[0]); cam.quaternion.copy(saved[1]); cam.updateMatrixWorld(); }
}

// ===== 団地の屋上の小物 =====
//  手すり（屋上の面＝高さ h+0.9）のふちに沿わせて置く。人の立つ所の中には置かない
function roofDecoOf(b, h) {
  const top = h + 0.9, sd = b.seed, L = [], E = b._edge;
  const add = (geo, mt, c, edge) => { L.push([geo, mt, c]); if (edge) { const e = new THREE.EdgesGeometry(geo, 30); e.applyMatrix4(mt); E.push(e.attributes.position.array); e.dispose(); } };
  const box = (w, hh, d, x, y, z, ry, c) => add(new THREE.BoxGeometry(w, hh, d), M4(x, y, z, 0, ry || 0, 0), c, true);
  const sides = [   // ふちの4辺：始点・向き・長さ・内向き
    { x: b.x, z: b.y, dx: 1, dz: 0, L: b.w, nx: 0, nz: 1 }, { x: b.x, z: b.y + b.h, dx: 1, dz: 0, L: b.w, nx: 0, nz: -1 },
    { x: b.x, z: b.y, dx: 0, dz: 1, L: b.h, nx: 1, nz: 0 }, { x: b.x + b.w, z: b.y, dx: 0, dz: 1, L: b.h, nx: -1, nz: 0 } ];
  // 室外機：2〜5台を1つの辺に並べる（ふちから0.45m）
  const sA = sides[Math.floor(hashf(sd * 1.3) * 4)], nA = 2 + Math.floor(hashf(sd * 2.7) * 4);
  for (let i = 0; i < nA; i++) {
    const s = 1.4 + i * 1.15 + hashf(sd + i) * 0.2; if (s > sA.L - 1.2) break;
    const x = sA.x + sA.dx * s + sA.nx * 0.5, z = sA.z + sA.dz * s + sA.nz * 0.5, ry = Math.atan2(sA.nx, sA.nz);
    box(0.85, 0.62, 0.34, x, top + 0.31, z, ry, '#c9cbc7');
    // 前のファン（暗い丸）は内向きの面に
    add(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 14), new THREE.Matrix4().compose(new THREE.Vector3(x + sA.nx * 0.18, top + 0.32, z + sA.nz * 0.18), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1)), '#4d524f', false);
  }
  // 配管：となりの辺に沿う太い管と、低い台
  if (hashf(sd * 4.1) < 0.7) {
    const sP = sides[(sides.indexOf(sA) + 2) % 4], len = sP.L - 2.4;
    if (len > 2) {
      const cx = sP.x + sP.dx * (1.2 + len / 2) + sP.nx * 0.35, cz = sP.z + sP.dz * (1.2 + len / 2) + sP.nz * 0.35;
      const pipe = new THREE.CylinderGeometry(0.1, 0.1, len, 8);
      add(pipe, new THREE.Matrix4().compose(new THREE.Vector3(cx, top + 0.28, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(sP.dx ? 0 : Math.PI / 2, 0, sP.dx ? Math.PI / 2 : 0)), new THREE.Vector3(1, 1, 1)), '#8f8a80', true);
      for (let s = 0; s <= len; s += 2.4) box(0.16, 0.2, 0.36, sP.x + sP.dx * (1.2 + s) + sP.nx * 0.35, top + 0.1, sP.z + sP.dz * (1.2 + s) + sP.nz * 0.35, sP.dx ? 0 : Math.PI / 2, '#6b6760');
    }
  }
  // アンテナ：角に細い柱と横棒
  if (hashf(sd * 5.9) < 0.55) {
    const cx = hashf(sd * 6.3) < 0.5 ? b.x + 0.6 : b.x + b.w - 0.6, cz = hashf(sd * 7.7) < 0.5 ? b.y + 0.6 : b.y + b.h - 0.6, H = 2.2 + hashf(sd * 8.1) * 1.4;
    add(new THREE.CylinderGeometry(0.035, 0.05, H, 5), M4(cx, top + H / 2, cz), '#5a5d62', false);
    for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(1.1 - k * 0.25, 0.03, 0.03), M4(cx, top + H - 0.25 - k * 0.32, cz, 0, hashf(sd) * 3, 0), '#5a5d62', false);
  }
  // 屋上のフェンス（半分の建物）：ふちから0.12m内側に、2m おきの支柱と上・中の横棒と細い縦の格子
  if (hashf(sd * 10.7) < 0.5) {
    const FH = 1.25, FC = '#9aa0a6';
    for (const sF of sides) {
      const ox = sF.nx * 0.12, oz = sF.nz * 0.12, n = Math.max(1, Math.round(sF.L / 2));
      for (let i = 0; i <= n; i++) { const s = sF.L * i / n; add(new THREE.BoxGeometry(0.06, FH, 0.06), M4(sF.x + sF.dx * s + ox, top + FH / 2, sF.z + sF.dz * s + oz), '#7d838a', false); }
      for (const yy of [FH - 0.03, FH * 0.5, 0.08]) add(new THREE.BoxGeometry(sF.dx ? sF.L : 0.04, 0.04, sF.dz ? sF.L : 0.04), M4(sF.x + sF.dx * sF.L / 2 + ox, top + yy, sF.z + sF.dz * sF.L / 2 + oz), FC, false);
      for (let s = 0.33; s < sF.L; s += 0.33) add(new THREE.BoxGeometry(0.015, FH - 0.1, 0.015), M4(sF.x + sF.dx * s + ox, top + FH / 2, sF.z + sF.dz * s + oz), FC, false);
    }
  }
  // 換気口：低い箱にかさ
  if (hashf(sd * 9.3) < 0.6) {
    const sV = sides[(sides.indexOf(sA) + 1) % 4], s = sV.L * (0.3 + hashf(sd * 9.9) * 0.4), x = sV.x + sV.dx * s + sV.nx * 0.5, z = sV.z + sV.dz * s + sV.nz * 0.5;
    box(0.5, 0.45, 0.5, x, top + 0.225, z, 0, '#b3b2ab'); box(0.7, 0.06, 0.7, x, top + 0.55, z, 0, '#7f7d77');
  }
  b._deco = L;
}
function buildRoofDeco() {   // 屋上の設備。60m 四方ずつにまとめ、くずれた建物の区画だけ作り直す（06d-street.js bldChunks）
  bldChunks('roofDeco', '_deco', () => vtoon(), true);
}
