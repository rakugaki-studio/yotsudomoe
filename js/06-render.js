'use strict';
// ===== 3D描画（Three.js）：夕暮れの住宅街・トゥーン調・肩ごしの三人称視点 =====
// 試合の計算は平面（x, y）のまま。画面では y を奥行き z にして立体にする。
const R = { cv: null, W: 0, H: 0, follow: null, zMul: 1, parts: [], cam: { x: 0, y: 0 }, aim: { x: 0, z: 0, d: 0 }, yaw: 0 };
const V3 = { r: null, scene: null, cam: null, world: null, built: null, bm: new Map(), um: new Map(), wm: new Map(), fxm: new Map(), wires: new Map(), ver: -1 };
const SKY = {
  // 昼：青みの強い、すっきりした快晴（遠くは青白くかすむ）
  day:   { bg: ['#3f83d6', '#a8cdee'], fog: '#b4d0ea', sun: '#fff3df', sunI: 0.75, sunP: [90, 150, 50], hemi: ['#b8dafe', '#807675'], hemiI: 0.68,
           road: '#505663', lot: '#a8a49b', line: '#d9d6cc', roof: ['#59606a', '#6e5a4c', '#4f5d6b'], lamp: '#7d7a70' },
  // 夕方：斜光は暖色、影は青紫に分けて建物の奥行きを出す
  dusk:  { bg: ['#172d60', '#ffc098'], fog: '#ac8b9d', sun: '#ffbb84', sunI: 0.84, sunP: [-150, 45, 70], hemi: ['#a5b4df', '#564d62'], hemiI: 0.86,
           road: '#4c4954', lot: '#847b85', line: '#bcb0b4', roof: ['#3d3947', '#4a3d3c', '#36404d'], lamp: '#ffd9a0' },
  night: { bg: ['#070b18', '#1c2742'], fog: '#131a2c', sun: '#a9bce6', sunI: 0.35, sunP: [70, 130, -90], hemi: ['#4a5888', '#1a1b22'], hemiI: 0.75,
           road: '#323849', lot: '#3b3d44', line: '#5d5f66', roof: ['#2b2f3a', '#33302f', '#283140'], lamp: '#ffe2a8' },
};
// 壁の色：白・明るい灰・淡いベージュの、彩度をおさえた色だけ（ギアの光が目立つ背景に）
const WALLC = ['#e6dcc8', '#9db3c1', '#d4ac92', '#a0afa7', '#e8e1d4', '#939bad'];
// 光りものの色（参考の動画に寄せる）：障壁と跳板は緑青（ミント）、刃は白っぽい黄、銃の弾は橙、弾をつくるギアの弾は白に緑青の光、狙撃は白に水色
const FXC = { mint: '#5ef0c4', mintLt: '#d2fff1', blade: '#ffe6a0', bladeLt: '#fff9e2', gun: '#ff9a3c', gunLt: '#fff0c4', shot: '#74f2cf', shotLt: '#f0fffa', snipe: '#b9e4ff', spark: '#ffb04a' };
// 夜の窓明かり：暖かい色と、青緑の色をまぜる
const WINC = ['#ffd79a', '#9ff0dc', '#ffe2b0', '#b8f4ff', '#ffd79a', '#a6eedd'];
const CONTC = ['#a5432f', '#2f5b8a', '#5f7a52', '#c27a2c', '#7b7f86', '#8a3b46'];
const TV3 = () => new THREE.Vector3();
const WHITE = new THREE.Color('#ffffff');

// 画面の細かさを動きの速さに合わせる：2秒ごとに平均のコマの時間を見て、遅ければ 0.15 ずつ下げ（0.75 まで）、十分速い時間が続けば上げる。?dynres=0 で止める
function setRenderQuality(quality) {
  V3.quality = quality; V3.dr = null;
  const dpr = devicePixelRatio || 1;
  V3.prMax = +Q.get('pr') || (quality === 'fast' ? 0.85 : quality === 'high' ? Math.min(2, Math.max(1.25,dpr)) : Math.min(1.5,dpr));
  V3.pr = V3.prMax;
  if (V3.r) V3.r.setPixelRatio(V3.pr);
  if(V3.sun){
    V3.sun.castShadow = !IN.touch && quality !== 'fast' && !Q.get('noshadow');
    configureSunShadow();
  }
}
function configureSunShadow(){
  const shadow=V3.sun.shadow;
  const size=V3.quality==='high' && !IN.touch && V3.r.capabilities.maxTextureSize>=4096?4096:2048;
  if(shadow.mapSize.x===size)return;
  if(shadow.map){shadow.map.dispose();shadow.map=null;}
  shadow.mapSize.set(size,size);
}
function dynRes(dt) {
  if (S.paused || S.over || V3.quality === 'high') return;
  if (!V3.r || Q.get('dynres') === '0' || (Q.get('quick') && Q.get('dynres') !== '1') || document.hidden) return;   // 確認用の撮影（quick）では変えない
  const D = V3.dr || (V3.dr = { t: 0, n: 0, sum: 0, good: 0 });
  D.t += dt; D.n++; D.sum += dt;
  if (D.t < 2) return;
  const avg = D.sum / D.n; D.t = D.n = D.sum = 0;
  let pr = V3.pr;
  // スマホ（指の操作）は画面が小さいので、細かさを 0.75 まで落とすとぼやけてとても見にくい（2026-12-21「スマホだと画質が悪い」）。
  //  下限 1.1・30コマ/秒をめやすに（PC は 48 コマで下げる・下限 0.75 のまま）
  const lo = IN.touch ? Math.min(V3.prMax, 1.1) : 0.75, slow = IN.touch ? 1 / 30 : 1 / 48, fast = IN.touch ? 1 / 45 : 1 / 57;
  if (avg > slow && pr > lo) { pr = Math.max(lo, pr - 0.15); D.good = 0; }
  else if (avg < fast) { if (++D.good >= 3 && pr < V3.prMax) { pr = Math.min(V3.prMax, pr + 0.1); D.good = 0; } }
  else D.good = 0;
  if (Math.abs(pr - V3.pr) > 1e-3) { V3.pr = pr; V3.r.setPixelRatio(pr); if (Q.get('perf')) console.log('DYNRES', pr.toFixed(2), (1 / avg).toFixed(0) + 'fps'); }
}
function initRender() {
  R.cv = document.getElementById('cv');
  const r = new THREE.WebGLRenderer({ canvas: R.cv, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!Q.get('quick') });
  setRenderQuality(CFG.quality);
  r.setPixelRatio(V3.pr);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  // 映画のような明暗の締まり（ACES）。暗くなる分は露出で少し持ち上げる。光る物は toneMapped=false で色をそのまま（06c-post.js glowTag）
  if (!Q.get('noaces')) { r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = +Q.get('expo') || 1.0; }   // r128 の ACES は中で 1/0.6 倍しているので 1.0 でほぼ同じ明るさ
  V3.r = r;
  V3.scene = new THREE.Scene();
  V3.cam = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
  const g = new Uint8Array([86, 96, 118, 255, 179, 179, 179, 255, 255, 255, 255, 255]);
  V3.grad = new THREE.DataTexture(g, 3, 1, THREE.RGBAFormat);
  V3.grad.minFilter = V3.grad.magFilter = THREE.NearestFilter; V3.grad.needsUpdate = true;
  // 人物は3段のくっきりした陰（セル画風：影・中間・光）
  V3.grad2 = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255, 196, 196, 196, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  V3.grad2.minFilter = V3.grad2.magFilter = THREE.NearestFilter; V3.grad2.needsUpdate = true;
  V3.softTex = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  V3.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.7); V3.scene.add(V3.hemi);
  V3.sun = new THREE.DirectionalLight(0xffffff, 0.9);
  V3.sun.castShadow = true; configureSunShadow();
  const sc = V3.sun.shadow.camera; sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 1; sc.far = 500;
  V3.sun.shadow.bias = -0.00024; V3.sun.shadow.normalBias=0.038;
  V3.scene.add(V3.sun); V3.scene.add(V3.sun.target);
  V3.lineMat = new THREE.LineBasicMaterial({ color: 0x1d1c22 });
  V3.inkMat = new THREE.MeshBasicMaterial({ color: 0x17161b, side: THREE.BackSide });
  // 人の輪郭線：形を法線（onorm）の向きに一定の厚みだけふくらませた裏面を黒で（大きさで線の太さが変わらない、アニメの線のように）
  V3.ink2 = new THREE.MeshBasicMaterial({ color: 0x141317, side: THREE.BackSide });
  V3.ink2.onBeforeCompile = sh => { sh.vertexShader = 'attribute vec3 onorm;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + onorm * 0.00165;'); };
  V3.lineMat.shared = V3.inkMat.shared = V3.ink2.shared = true;
  V3.marks = document.getElementById('marks');
  addEventListener('resize', resize); resize();
  if (typeof postInit === 'function') postInit();   // 光のにじみ・一瞬の光・画面のゆれ（06c-post.js）
}
function resize() {
  R.W = innerWidth; R.H = innerHeight;
  V3.r.setSize(R.W, R.H, false);
  R.cv.style.width = R.W + 'px'; R.cv.style.height = R.H + 'px';
  V3.cam.aspect = R.W / R.H; V3.cam.updateProjectionMatrix();
}
const toon = (c, o) => new THREE.MeshToonMaterial(Object.assign({ color: c, gradientMap: V3.grad }, o || {}));
function hashf(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
// 形だけ捨てる。材質は dispose しない：three.js は同じ種類の材質が1つもなくなるとシェーダーを捨て、次に出たとき
//  作り直す（1回 50〜300ms 止まる）。演出は出ては消えるので、材質を捨てると「ときどき止まる」になっていた（2026-12-15）。
//  材質のオブジェクトはふつうに GC で消え、シェーダーだけ種類の数（数十）残る
function disposeTree(o) {
  o.traverse(m => {
    if (m.geometry && !m.geometry.shared && !m.isSprite) m.geometry.dispose();
  });
}

// ===== 街をつくる =====
function buildWorld() {
  if (V3.world) {
    if(V3.arcade)for(const g of V3.arcade.pods.values())g.dispose();
    V3.scene.remove(V3.world); disposeTree(V3.world);
    // 街ごとに描き直す大判のテクスチャは試合をまたいで保持しない。
    V3.groundTex?.dispose(); V3.sky?.material.map?.dispose();
  }
  for (const el of V3.marks.querySelectorAll('.lbl,.mk')) el.remove();
  V3.bm.clear(); V3.um.clear(); V3.wm.clear(); V3.fxm.clear(); V3.wires.clear(); V3.lbls = new Map();
  const P = SKY[S.tod], snow = S.weather === 'snow';
  const W = new THREE.Group(); V3.world = W; V3.scene.add(W);
  V3.P = P;
  // 空と霧（見える距離に合わせる）
  V3.scene.background = new THREE.Color(P.bg[1]);
  buildSky(W, P);
  const vr = visRange();
  // 霧は距離の2乗でこくなる FogExp2：見える距離 vr の2倍で約半分かすむ（近くはほぼ澄んでいて、遠くの街だけ青白く溶ける）
  V3.scene.fog = new THREE.FogExp2(snow ? (S.tod === 'night' ? '#2a3140' : '#dfe3e8') : P.fog, (+Q.get('fogk') || 0.37) / vr);
  V3.hemi.color.set(P.hemi[0]); V3.hemi.groundColor.set(P.hemi[1]); V3.hemi.intensity = P.hemiI;
  V3.sun.color.set(P.sun); V3.sun.intensity = P.sunI;
  V3.sun.castShadow = !IN.touch && V3.quality !== 'fast' && !Q.get('noshadow');
  // 地面
  V3.mallLight={value:0};
  V3.groundTex = canvasTex(2048, 2048, (c) => drawGround(c));
  V3.groundTex.anisotropy = Math.min(8,V3.r.capabilities.getMaxAnisotropy());
  V3.groundTex.wrapS = V3.groundTex.wrapT = THREE.ClampToEdgeWrapping;
  const gm = new THREE.Mesh(new THREE.PlaneGeometry(C.MAP, C.MAP), toon('#ffffff', { map: V3.groundTex }));
  gm.rotation.x = -Math.PI / 2; gm.position.set(C.MAP / 2, 0, C.MAP / 2); gm.receiveShadow = true; W.add(gm);
  if (typeof groundDetail === 'function') groundDetail(gm.material);   // 近くで見たときの地面の粒とむら（06d-street.js）
  const out = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), toon(S.tod === 'night' ? '#15171c' : '#4c4a4e'));
  out.rotation.x = -Math.PI / 2; out.position.set(C.MAP / 2, -0.05, C.MAP / 2); W.add(out);
  // 建物の材料
  // 夜と夕方は窓が光る。建物ごとに暖かい色か青緑の色（参考の動画の夜の街のように、まざって見える）
  //  マンションは前とうしろがベランダの面・横が窓の面。一戸建ては横板の壁
  const wallSet = (kind, skin) => { const tx = makeFacadeTex(kind, false, skin), lit = makeFacadeTex(kind, true);
    return WALLC.map((c, i) => { const m = toon(c, { map: tx }); if (S.tod === 'night') { m.emissive = new THREE.Color(WINC[i % WINC.length]); m.emissiveMap = lit; m.emissiveIntensity = 0.9; } else if (S.tod === 'dusk') { m.emissive = new THREE.Color(i % 2 ? '#bfe9dc' : '#ffd6a0'); m.emissiveMap = lit; m.emissiveIntensity = 0.42; } return m; }); };
  V3.wallMats = wallSet('balc'); V3.wallMatsW = wallSet('win', 'tile'); V3.wallMatsC = wallSet('win', 'conc'); V3.houseMats = wallSet('house');
  V3.wallPlain = WALLC.map(c => toon(c));   // 屋上の手すりの壁（窓なし）
  V3.roofMats = P.roof.map(c => toon(snow ? '#eef0f2' : c));
  // 一戸建ての屋根：瓦の段（1m に2段）と、段ごとにずれた継ぎ目。屋根の形の UV はメートルのままなので、絵の1枚が 1m
  const rt = canvasTex(64, 64, (c, w, h) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    for (const x0 of [0, 32]) { c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(x0, 0, 4, h); c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(x0 + 4, 0, 3, h);
      c.fillStyle = 'rgba(0,0,0,.12)'; for (let y = x0 ? 8 : 0; y < h; y += 16) c.fillRect(x0 + 4, y, 28, 2); }
  });
  V3.roofMatsT = snow ? V3.roofMats : P.roof.map(c => toon(c, { map: rt }));
  const ct = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.22)'; for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 3, h); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, w, 3); c.fillRect(0, h - 3, w, 3); });
  V3.contMats = CONTC.map(c => toon(c, { map: ct }));
  V3.flatMat = toon(snow ? '#e9ecef' : '#8d8f93');
  arcadeInit();
  if (M.mall) makeMallMats();
  for (const b of M.blds) if (b.alive) { const m = makeBld(b); W.add(m); V3.bm.set(b, m); }
  if (typeof batchBuild === 'function') batchBuild();   // 動かない形を区画ごとにまとめる（06o-batch.js）
  buildEdges();
  if (typeof buildRoofDeco === 'function') buildRoofDeco();   // 屋上の室外機・配管・アンテナ（まとめて1つ）
  if (typeof buildStreetDeco === 'function') buildStreetDeco();   // 建物の外まわりの小物（06d-street.js）
  buildPoles(W, P);
  if (typeof buildStreet === 'function') buildStreet(W);   // 縁石・カーブミラー・標識・木
  V3.riverFlow = false;
  buildFeatures(W);
  if (typeof buildRiver === 'function') { if (M.river) buildRiver(W); else V3.floodMat = null; buildRubble(W); buildBackdrop(W); }   // 河川敷・がれき・遠くの山なみ（06e-river.js）
  if (M.mall) buildMall(W);
  districtRoads(W); districtFeet(W);
  districtSkyline(W);
  if (S.arena) buildArena(W);
  V3.inside = null; V3.hemiK = P.hemiI; V3.sunK = P.sunI;
  // 罠（味方のものだけ見える）
  V3.traps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.55, 0.12, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }), 64);
  V3.traps.count = 0; V3.traps.frustumCulled = false; V3.traps.setColorAt(0, new THREE.Color()); W.add(V3.traps);
  // 土煙
  V3.cloudN = 900;
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(V3.cloudN * 3).fill(-999), 3));
  const soft = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.6, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  V3.cloud = new THREE.Points(cg, new THREE.PointsMaterial({ color: S.tod === 'night' ? 0x60636b : 0xb9b3aa, size: 6, map: soft, transparent: true, opacity: 0.6, depthWrite: false }));
  V3.cloud.frustumCulled = false; W.add(V3.cloud);
  // 弾の光と、うしろに引く光の筋
  V3.glow = glowPoints(1500, 1.5); W.add(V3.glow);
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3000 * 3), 3));
  tg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(3000 * 3), 3));
  V3.trail = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  V3.trail.frustumCulled = false; W.add(V3.trail);
  // 動くもの
  V3.dyn = new THREE.Group(); W.add(V3.dyn);
  V3.route = null;   // 曲射弾の軌道の線（試合ごとに作りなおす）
  V3.waves = new Map();   // 飛んでいる飛び斬り（弾 → 三日月の形）
  const bg = new THREE.BoxGeometry(1, 1, 1);
  V3.bul = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: 0xffffff }), 1500);
  V3.bul.material.userData.bloom = true;
  V3.bul.instanceMatrix.setUsage(THREE.DynamicDrawUsage); V3.bul.count = 0; V3.bul.frustumCulled = false;
  V3.bul.setColorAt(0, new THREE.Color()); W.add(V3.bul);
  const pg = new THREE.CircleGeometry(0.16, 8); pg.rotateX(-Math.PI / 2);
  V3.prints = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ color: S.tod === 'night' ? 0x0b0d12 : 0x7c8696, transparent: true, opacity: 0.55, depthWrite: false }), 2500);
  V3.prints.count = 0; V3.prints.frustumCulled = false; W.add(V3.prints);
  // 漏れるもや：傷口から白いもやが立ちのぼる（参考の動画のように、やわらかく大きめ）
  V3.smokeN = 480; V3.smoke = [];
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(V3.smokeN * 3).fill(-999), 3));
  V3.smokePts = new THREE.Points(sg, new THREE.PointsMaterial({ color: S.tod === 'night' ? 0xd2dae4 : 0xf8f8f4, size: 0.62, map: soft, transparent: true, opacity: 0.62, depthWrite: false }));
  V3.smokePts.frustumCulled = false; W.add(V3.smokePts);
  buildWeather(W);
  if (typeof postBuild === 'function') postBuild(W);   // 一瞬の光・焦げ跡
  for (const u of S.units) { const o = makeUnit(u); W.add(o.g); V3.um.set(u.id, o); }
  V3.ver = M.ver; V3.built = S;
}
// 空のドーム：アニメの背景のように、夜は星と月、昼と夕方は雲
function buildSky(W, P) {
  const night = S.tod === 'night', dusk = S.tod === 'dusk', rain = S.weather !== 'clear';
  const tex = canvasTex(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h / 2);
    const b1 = rain && !night ? shade(P.bg[1], 0.55) : P.bg[1];   // 雨・雪の昼と夕方は灰色の曇り空
    g.addColorStop(0, rain ? shade(P.bg[0], night ? 0.15 : 0.6) : P.bg[0]);
    if (dusk && !rain) { g.addColorStop(.55,'#465988'); g.addColorStop(.78,'#aa7894'); g.addColorStop(.93,'#ff956e'); }
    if (night && !rain) g.addColorStop(.76,'#162951');
    g.addColorStop(1, b1);
    c.fillStyle = g; c.fillRect(0, 0, w, h / 2); c.fillStyle = b1; c.fillRect(0, h / 2, w, h / 2);
    const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    if (night && !rain) {
      for (let i = 0; i < 420; i++) { const y = Math.pow(rnd(), 1.6) * h * 0.44, a = 0.25 + rnd() * 0.75; c.fillStyle = `rgba(230,236,255,${a})`; const s = rnd() < 0.08 ? 2 : 1; c.fillRect(rnd() * w, y, s, s); }
      // 月：輪郭のはっきりした丸と、ぼんやりした光
      const mx = w * 0.62, my = h * 0.16, r = 16;
      const gl = c.createRadialGradient(mx, my, r, mx, my, r * 5); gl.addColorStop(0, 'rgba(200,215,255,.35)'); gl.addColorStop(1, 'rgba(200,215,255,0)');
      c.fillStyle = gl; c.fillRect(mx - r * 5, my - r * 5, r * 10, r * 10);
      c.fillStyle = '#f2f1e6'; c.beginPath(); c.arc(mx, my, r, 0, 6.283); c.fill();
      c.fillStyle = 'rgba(160,165,170,.35)'; c.beginPath(); c.arc(mx - 5, my - 3, 4, 0, 6.283); c.arc(mx + 6, my + 5, 3, 0, 6.283); c.fill();
    }
    // 夕方：地平線の近くに、うすい赤のすじ（雲のすきまから見える夕日）
    if (dusk && !rain) {
      const hg = c.createLinearGradient(0, h * 0.36, 0, h / 2); hg.addColorStop(0, 'rgba(214,150,140,0)'); hg.addColorStop(0.7, 'rgba(214,150,140,.38)'); hg.addColorStop(1, 'rgba(190,140,140,.2)');
      c.fillStyle = hg; c.fillRect(0, h * 0.36, w, h * 0.14);
    }
    // 雲：横に長い塊を重ねる（夕方は空をおおう重い曇り。下側がほんのり明るい）
    //  1/3 の大きさの別の紙にかいて、のばして重ねる → ふちがやわらかくなる（真上を見上げても硬い丸に見えない）
    //  canvas の blur は1つずつかけると遅い端末でとても重いので使わない
    const nC = night ? 10 : rain ? 40 : dusk ? 27 : 22, KC = 2, cv = document.createElement('canvas');
    cv.width = Math.round(w / KC); cv.height = Math.round(h / KC);
    const c0 = c; c = cv.getContext('2d'); c.scale(cv.width / w, cv.height / h);
    for (let i = 0; i < nC; i++) {
      const cx = rnd() * w, cy = h * (0.12 + rnd() * (dusk ? 0.3 : 0.26)), cw = 60 + rnd() * (dusk ? 240 : 160), ch = 8 + rnd() * (dusk ? 26 : 18);
      const col = night ? 'rgba(60,70,100,.45)' : rain ? 'rgba(120,125,135,.55)' : dusk ? 'rgba(128,116,138,.62)' : 'rgba(255,255,255,.75)';
      const sh = night ? 'rgba(20,25,45,.4)' : rain ? 'rgba(80,85,95,.4)' : dusk ? 'rgba(52,48,66,.55)' : 'rgba(190,205,225,.6)';
      for (let k = 0; k < 6; k++) {
        const ox = (rnd() - 0.5) * cw, oy = (rnd() - 0.5) * ch, rr = ch * (0.6 + rnd() * 0.8);
        for (const xx of [cx + ox, cx + ox - w, cx + ox + w]) {
          c.fillStyle = sh; c.beginPath(); c.ellipse(xx, cy + oy + rr * 0.3, rr * 1.8, rr * 0.7, 0, 0, 6.283); c.fill();
          c.fillStyle = col; c.beginPath(); c.ellipse(xx, cy + oy, rr * 1.7, rr * 0.65, 0, 0, 6.283); c.fill();
        }
      }
    }
    c0.imageSmoothingEnabled = true; c0.imageSmoothingQuality = 'high'; c0.drawImage(cv, 0, 0, w, h);
    // 日輪と雲の光は空のテクスチャを作るときだけ描く。球面の継ぎ目も同じ位置でつなぐ。
    if (!rain && !night) {
      const [x,y,z] = P.sunP, elev = Math.atan2(y,Math.hypot(x,z));
      const sx = Math.atan2(z,-x)*w/(2*Math.PI), sy = (.5-elev/Math.PI)*h;
      const radius = dusk ? 7 : 5;
      c0.save(); c0.globalCompositeOperation = 'screen';
      for (const cx of [sx-w,sx,sx+w]) {
        c0.save(); c0.translate(cx,sy); c0.scale(1/Math.cos(elev),1);
        const halo = c0.createRadialGradient(0,0,0,0,0,dusk ? 142 : 88);
        halo.addColorStop(0,'#fffbe9'); halo.addColorStop(.12,dusk?'#ffac58e0':'#fffaf4ba');
        halo.addColorStop(.45,dusk?'#ff643678':'#ffe9b84a'); halo.addColorStop(1,'#ffa23a00');
        c0.fillStyle = halo; c0.fillRect(-145,-145,290,290);
        c0.fillStyle = '#fffde3'; c0.beginPath(); c0.arc(0,0,radius,0,Math.PI*2); c0.fill();
        c0.restore();
      }
      c0.restore();
    }
  });
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  V3.sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));   // 空は ACES でくすませない（青い快晴のまま）
  V3.sky.renderOrder = -1; W.add(V3.sky);
}
function shade(hex, k) { const c = new THREE.Color(hex); c.lerp(new THREE.Color('#808590'), k); return '#' + c.getHexString(); }
// 光りもの（弾・街灯）：足し算で重ねるぼんやりした光
function glowPoints(n, size) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(-999), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size, map: V3.softTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  p.frustumCulled = false; return p;
}
function drawGround(c) {
  const GW = c.canvas.width, P = SKY[S.tod], snow = S.weather === 'snow', k = GW / C.MAP, cs = CS * k;
  c.fillStyle = snow ? (S.tod === 'night' ? '#3d4450' : '#e6e8ea') : P.road; c.fillRect(0, 0, GW, GW);
  const bl = M.blocks; // 白線・横断歩道は districtRoads で描く
  if (typeof groundRoad === 'function') groundRoad(c, k);   // 側溝・外側線・マンホール・補修のあと（06d-street.js）
  // 区画（歩道・敷地）
  for (const b of bl) {
    if (b.mall) {   // 商業施設：まわりは広場、中は石の床
      c.fillStyle = snow ? (S.tod === 'night' ? '#4c5360' : '#eef0f2') : '#8f8b84'; c.fillRect(b.x0 * cs, b.y0 * cs, (b.x1 - b.x0) * cs, (b.y1 - b.y0) * cs);
      const m = M.mall, fx = m.x0 * k, fy = m.y0 * k, fw = (m.x1 - m.x0) * k, fh = (m.y1 - m.y0) * k;
      // 中の床：青みのある灰色のみがいた石（天井の明かりが映ったような明るい帯を少し）
      c.fillStyle = '#8a9699'; c.fillRect(fx, fy, fw, fh);
      c.fillStyle = 'rgba(225,245,248,.10)';
      for (let x = fx; x < fx + fw; x += cs * 4) c.fillRect(x + cs * 0.6, fy, cs * 0.8, fh);
      c.strokeStyle = 'rgba(40,58,62,.22)'; c.lineWidth = 1;
      for (let x = fx; x <= fx + fw; x += cs * 2) { c.beginPath(); c.moveTo(x, fy); c.lineTo(x, fy + fh); c.stroke(); }
      for (let y = fy; y <= fy + fh; y += cs * 2) { c.beginPath(); c.moveTo(fx, y); c.lineTo(fx + fw, y); c.stroke(); }
      continue;
    }
    c.fillStyle = snow ? (S.tod === 'night' ? '#4c5360' : '#f4f5f6') : (b.yard ? '#7b776f' : P.lot);
    c.fillRect(b.x0 * cs, b.y0 * cs, (b.x1 - b.x0) * cs, (b.y1 - b.y0) * cs);
    c.strokeStyle = snow ? 'rgba(80,90,100,.3)' : 'rgba(30,30,34,.45)'; c.lineWidth = 3;
    c.strokeRect(b.x0 * cs + 1.5, b.y0 * cs + 1.5, (b.x1 - b.x0) * cs - 3, (b.y1 - b.y0) * cs - 3);
  }
  if (typeof groundLots === 'function') groundLots(c, k);   // 敷石・草・砂利・駐車場・水たまり
  // 運河の底（水面は buildCanal）と橋
  if (M.water) for (let i = 0; i < N * N; i++) {
    if (!M.water[i]) continue;
    const x = (i % N) * cs, y = Math.floor(i / N) * cs;
    c.fillStyle = M.water[i] === 1 ? (S.tod === 'night' ? '#0f1c24' : '#2b4650') : (snow ? '#cfd3d6' : '#77736b');
    c.fillRect(x, y, cs + 0.5, cs + 0.5);
  }
  if (M.river && typeof groundRiver === 'function') groundRiver(c, k);   // 河川敷の草・土の道・グラウンド・冠水の泥（06e-river.js）
  districtContact(c,k);
  // がれき
  for (let i = 0; i < N * N; i++) {
    if (!M.rub[i] || M.grid[i]) continue;
    const x = (i % N) * cs, y = Math.floor(i / N) * cs;
    c.fillStyle = S.tod === 'night' ? '#2f3137' : '#77736d'; c.fillRect(x, y, cs, cs);
    c.fillStyle = S.tod === 'night' ? '#484a52' : '#9b968e';
    for (let q = 0; q < 6; q++) { const h = hashf(i * 7 + q); c.fillRect(x + h * cs * 0.8, y + hashf(i * 13 + q) * cs * 0.8, 3 + h * 5, 3 + hashf(q + i) * 4); }
  }
}
// 建物の壁の絵：16m × 12.8m ぶん（4列×4階。1区画は 4m × 3.2m = 128 × 128 画素）。白い所は壁の色になる
//  kind：'balc' マンションのベランダの面（手すり・掃き出し窓・カーテン・室外機・仕切り板）
//        'win'  マンションの横の面（窓・ひさし・換気口）
//        'house' 一戸建て（横板の壁・窓・掃き出し窓・玄関・小さなベランダ・室外機・基礎）。下の2〜3段だけ使う
//  lit：夜・夕方に光る所だけを白く（窓の明かり）
//  skin：'tile' 小さなタイルの目地 ／ 'conc' コンクリートの打ちっぱなし（型わくの継ぎ目とセパ穴・むら）。どちらも白に近い明るさ
function makeFacadeTex(kind, lit, skin) {
  return canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = lit ? '#000' : '#fff'; c.fillRect(0, 0, w, h);
    if (!lit && skin === 'tile') {
      c.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < 260; i++) { const x = hashf(i * 3.1) * w, y = hashf(i * 7.7) * h; c.fillRect(Math.floor(x / 16) * 16, Math.floor(y / 8) * 8, 16, 8); }   // 1枚ずつの色むら
      c.fillStyle = 'rgba(0,0,0,.1)'; for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 1); for (let x = 0; x < w; x += 16) c.fillRect(x, 0, 1, h);
    } else if (!lit && skin === 'conc') {
      for (let i = 0; i < 900; i++) { const x = hashf(i * 1.9) * w, y = hashf(i * 5.3) * h, r = 2 + hashf(i * 2.3) * 14; c.fillStyle = `rgba(${hashf(i) < 0.5 ? '0,0,0' : '255,255,255'},${0.025 + hashf(i * 4.1) * 0.04})`; c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill(); }
      c.fillStyle = 'rgba(0,0,0,.13)'; for (let y = 0; y < h; y += 64) c.fillRect(0, y, w, 1.5); for (let x = 0; x < w; x += 64) c.fillRect(x, 0, 1.5, h);   // 型わくの継ぎ目（2m×0.8m 相当）
      c.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 16; y < h; y += 32) for (let x = 16; x < w; x += 32) { c.beginPath(); c.arc(x, y, 2, 0, 6.283); c.fill(); }   // セパ穴
    }
    const hz = (r, k, q) => hashf(r * 9.1 + k * 3.7 + q * 17.3 + (kind === 'house' ? 50 : kind === 'win' ? 20 : 0));
    const R = (x, y, ww, hh, col) => { c.fillStyle = col; c.fillRect(x, y, ww, hh); };
    const CUR = ['#d8cbb4', '#b8c4d2', '#cdb3ad', '#c5cdb4', '#e2ddd2'];
    // ガラス（暗い青灰に斜めの映りこみ）。光るときは白。cur：カーテン（左右の幅の割合）
    const glass = (x, y, ww, hh, on, cur, cc) => {
      if (lit) { if (on) { R(x, y, ww, hh, '#fff'); if (cur) { R(x, y, ww * cur, hh, '#9a9a9a'); R(x + ww * (1 - cur * 0.6), y, ww * cur * 0.6, hh, '#9a9a9a'); } } return; }
      const reflection=c.createLinearGradient(0,y,0,y+hh);
      reflection.addColorStop(0,'#57728b'); reflection.addColorStop(.56,'#394e65');
      reflection.addColorStop(.58,'#25354c');reflection.addColorStop(1,'#192639');
      R(x,y,ww,hh,reflection);
      c.fillStyle = 'rgba(190,215,235,.095)'; c.beginPath(); c.moveTo(x + ww * 0.15, y + hh); c.lineTo(x + ww * 0.45, y); c.lineTo(x + ww * 0.62, y); c.lineTo(x + ww * 0.32, y + hh); c.fill();
      if (cur) { R(x, y, ww * cur, hh, cc); R(x + ww * (1 - cur * 0.6), y, ww * cur * 0.6, hh, cc); c.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 1; i < 4; i++) { c.fillRect(x + ww * cur * i / 4, y, 1.5, hh); } }
    };
    const frame = (x, y, ww, hh, n) => { if (lit) return; c.strokeStyle = '#a9adb1'; c.lineWidth = 3; c.strokeRect(x, y, ww, hh); for (let i = 1; i < n; i++) { c.beginPath(); c.moveTo(x + ww * i / n, y); c.lineTo(x + ww * i / n, y + hh); c.stroke(); } };
    const acUnit = (x, y) => {   // 室外機（白い箱に丸いファン）
      if (lit) return;
      R(x, y, 30, 22, '#d9dad6'); c.strokeStyle = '#8f9396'; c.lineWidth = 1.5; c.strokeRect(x + 0.5, y + 0.5, 29, 21);
      c.fillStyle = '#5f6468'; c.beginPath(); c.arc(x + 11, y + 11, 7.5, 0, 6.283); c.fill();
      c.strokeStyle = '#c4c6c3'; c.lineWidth = 1; for (let i = -6; i <= 6; i += 3) { c.beginPath(); c.moveTo(x + 11 + i, y + 4); c.lineTo(x + 11 + i, y + 18); c.stroke(); }
      R(x + 22, y + 5, 5, 12, '#c3c5c1');
    };
    for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
      const x = col * 128, y = row * 128, on = hz(row, col, 1) < 0.4, cur = hz(row, col, 2) < 0.6 ? 0.22 + hz(row, col, 3) * 0.2 : 0, cc = CUR[Math.floor(hz(row, col, 4) * CUR.length)];
      if (kind === 'balc') {
        // 奥の壁（ベランダの中は暗い）と、上の階のベランダの床の裏の影
        if (!lit) { R(x, y, 128, 118, '#b9b9b6'); R(x, y, 128, 10, '#8c8d8c'); }
        glass(x + 16, y + 22, 82, 96, on, cur, cc); frame(x + 16, y + 22, 82, 96, 2);
        if (!lit) {
          if (hz(row, col, 5) < 0.75) acUnit(x + 98 - (hz(row, col, 6) < 0.5 ? 0 : 78), y + 94);
          R(x, y + 10, 5, 108, '#ecebe6'); R(x + 123, y + 10, 5, 108, '#ecebe6');   // 仕切り板
          // 手すり：腰の高さの壁（建物の色）＋上の細い金属の手すりと支柱
          R(x, y + 86, 128, 32, '#ffffff'); R(x, y + 86, 128, 3, 'rgba(0,0,0,.18)');
          R(x, y + 78, 128, 4, '#9ea2a6'); for (let p = 4; p < 128; p += 31) R(x + p, y + 78, 3, 9, '#9ea2a6');
          R(x, y + 118, 128, 10, '#f4f3ef'); R(x, y + 126, 128, 2, 'rgba(0,0,0,.2)');   // ベランダの床のはし
        }
      } else if (kind === 'win') {
        const tall = hz(row, col, 7) < 0.3, wx = x + 38, wy = y + (tall ? 22 : 34), ww = 52, wh = tall ? 72 : 46;
        glass(wx, wy, ww, wh, on, hz(row, col, 8) < 0.5 ? 0.3 : 0, cc); frame(wx, wy, ww, wh, 2);
        if (!lit) {
          R(wx - 6, wy - 9, ww + 12, 5, '#e4e3df'); R(wx - 6, wy - 4, ww + 12, 2, 'rgba(0,0,0,.2)');   // ひさし
          R(wx - 3, wy + wh + 1, ww + 6, 4, '#d7d6d1');   // 窓の下の水切り
          if (hz(row, col, 9) < 0.45) { c.fillStyle = '#c9c9c4'; c.beginPath(); c.arc(x + 108, y + 36, 6, 0, 6.283); c.fill(); c.strokeStyle = '#8d8f90'; c.lineWidth = 1.5; c.stroke(); }   // 換気口
          R(x, y + 124, 128, 4, 'rgba(0,0,0,.07)');   // 階の目地
        }
      } else {   // 一戸建て：1階が一番下の段（row 3）
        const fl = 3 - row;
        if (!lit) { c.fillStyle = 'rgba(0,0,0,.07)'; for (let yy = y + 6; yy < y + 128; yy += 9) c.fillRect(x, yy, 128, 1.5); }   // 横板の目地
        const k = hz(row, col, 10);
        if (fl === 0) {
          if (k < 0.4) { glass(x + 18, y + 38, 64, 82, on, cur, cc); frame(x + 18, y + 38, 64, 82, 2); }   // 掃き出し窓
          else if (k < 0.62) { if (!lit) { R(x + 40, y + 40, 36, 80, '#5a4636'); R(x + 44, y + 44, 12, 72, 'rgba(255,255,255,.12)'); R(x + 69, y + 78, 3, 10, '#d0c6a8'); R(x + 34, y + 32, 48, 6, '#7b7f83'); } else if (on) R(x + 84, y + 50, 10, 30, '#fff'); }   // 玄関とひさし
          else { glass(x + 30, y + 46, 52, 40, on, cur, cc); frame(x + 30, y + 46, 52, 40, 2); if (!lit) R(x + 27, y + 87, 58, 4, '#d7d6d1'); }
          if (hz(row, col, 11) < 0.5) acUnit(x + 92, y + 98);
          if (!lit) { R(x, y + 120, 128, 8, '#a9a8a3'); R(x, y + 120, 128, 1.5, 'rgba(0,0,0,.25)'); }   // 基礎
        } else {
          if (k < 0.3 && fl === 1) {   // 2階の小さなベランダ（床と細い柵）
            glass(x + 22, y + 34, 60, 70, on, cur, cc); frame(x + 22, y + 34, 60, 70, 2);
            if (!lit) { R(x + 6, y + 104, 116, 8, '#d9d8d3'); R(x + 6, y + 70, 116, 3, '#7c8084'); c.fillStyle = '#7c8084'; for (let p = x + 8; p < x + 122; p += 6) c.fillRect(p, y + 72, 1.5, 32); }
          } else if (k < 0.8) {
            glass(x + 34, y + 36, 50, 46, on, hz(row, col, 12) < 0.5 ? 0.3 : 0, cc); frame(x + 34, y + 36, 50, 46, 2);
            if (!lit) { R(x + 31, y + 83, 56, 4, '#d7d6d1'); if (hz(row, col, 13) < 0.4) { R(x + 86, y + 34, 16, 52, '#d3d2cd'); c.fillStyle = 'rgba(0,0,0,.12)'; for (let yy = y + 38; yy < y + 84; yy += 5) c.fillRect(x + 86, yy, 16, 1); } }   // 雨戸の戸袋
          } else if (!lit) { c.fillStyle = '#c9c9c4'; c.beginPath(); c.arc(x + 64, y + 50, 6, 0, 6.283); c.fill(); }   // 換気口だけ
          if (!lit) R(x, y + 124, 128, 4, 'rgba(0,0,0,.1)');   // 階の境の帯
        }
      }
    }
  });
}
function scaleUV(geo, w, h, d, uw, uh) {
  uw = uw || 16; uh = uh || 12.8;
  const uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / uw, uv.getY(i) * dims[f][1] / uh); }
  uv.needsUpdate = true;
}
// ===== 商業施設の材料 =====
// 店の色はおさえめにして、館内は青みのある灰色でそろえる（参考の動画の夜の商業施設に寄せる）
const SHOPC = ['#6e4a46', '#2f5866', '#7a6a3e', '#3d6252', '#4f566e', '#6e5a48'];
function makeMallMats() {
  V3.mallWallMat = toon('#8d999d', { map: canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(0,0,0,.14)'; for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 2, h);
    c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(0, 70, w, 10);
    c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(0, 0, w, 6);
  }) });
  V3.pillarMat = toon('#b4bfc1');
}
function buildMall(W) {
  const m = M.mall;arcadeRoof(W,m);
  // 天井：下向きの板。照明パネルは停電で消える
  const cw = m.x1 - m.x0 - 8, ch = m.y1 - m.y0 - 8;
  // 天井は暗い青灰色。光るパネルが市松に並ぶ（白に近い水色）
  const tile = lit => canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = lit ? '#000' : '#56626b'; c.fillRect(0, 0, w, h);
    if (!lit) { c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 2; for (let i = 0; i <= w; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); } }
    c.fillStyle = lit ? '#c0d3de' : '#a9cad9';
    for(const x of [8,72])for(const y of [8,72]){
      c.fillRect(x,y,48,11);c.fillRect(x,y+14,48,11);
      c.fillStyle=lit?'#819cae':'#8ea8ca';
    }
  });
  const ct = tile(false), cl = tile(true);
  for (const t of [ct, cl]) t.repeat.set(cw / 8, ch / 8);
  V3.ceilMat = toon('#ffffff', { map: ct }); V3.ceilMat.emissive = new THREE.Color('#e2fbff'); V3.ceilMat.emissiveMap = cl; V3.ceilMat.emissiveIntensity = 0.9;
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), V3.ceilMat);
  ceil.rotation.x = Math.PI / 2; ceil.position.set((m.x0 + m.x1) / 2, C.CEIL, (m.y0 + m.y1) / 2); ceil.castShadow = true; W.add(ceil);
  // 配電盤
  const p = m.panel, g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.9), toon('#9ea3a6')); box.position.y = 0.85; g.add(box);
  const bo = new THREE.Mesh(box.geometry, V3.inkMat); bo.scale.setScalar(1.06); box.add(bo);
  V3.panelLamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.3), new THREE.MeshBasicMaterial({ color: 0x6fd08a })); V3.panelLamp.position.y = 1.85; g.add(V3.panelLamp);
  g.position.set(p.x, 0, p.y); W.add(g);
  V3.darkShown = false;
  V3.ceil2Mat = null;
  if (M.floors.length) buildMall2F(W, tile);
}
// 箱の形（uv つき）を材質ごとにまとめて1つのメッシュにする。list：[形, 置く行列, 材質 or 面ごとの材質の配列]
function mergeByMat(list) {
  const B = new Map();
  for (const [geo, mt, mats] of list) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (mt) g.applyMatrix4(mt);
    const P = g.attributes.position.array, Nr = g.attributes.normal.array, U = g.attributes.uv.array;
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = Array.isArray(mats) ? mats[gr.materialIndex] : mats;
      let b = B.get(mat); if (!b) B.set(mat, b = { p: [], n: [], u: [] });
      for (let i = gr.start; i < gr.start + gr.count; i++) { b.p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); b.n.push(Nr[i * 3], Nr[i * 3 + 1], Nr[i * 3 + 2]); b.u.push(U[i * 2], U[i * 2 + 1]); }
    }
    if (g !== geo) g.dispose(); geo.dispose();
  }
  const out = [];
  for (const [mat, b] of B) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
    out.push(new THREE.Mesh(g, mat));
  }
  return out;
}
// 商業施設の2階：床の板（上は石の床・下は照明の天井・横は白い帯）・2階の店（店先＋上の壁）・床のふち・エスカレーター
function buildMall2F(W, tile) {
  const m = M.mall, F2 = m.f2, list = [], lines = [];
  const ft = canvasTex(128, 128, (c, w, h) => {   // 2階の床：1階と同じ青みの灰色の石（2m 角）
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(225,245,248,.35)'; c.fillRect(0, 0, w, 10);
    c.strokeStyle = 'rgba(40,58,62,.35)'; c.lineWidth = 2;
    for (let i = 0; i <= w; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); }
  });
  const floorMat = toon('#939fa2', { map: ft }), sideMat = toon('#dfe4e5'), ct = tile(false), cl = tile(true);
  V3.ceil2Mat = toon('#ffffff', { map: ct }); V3.ceil2Mat.emissive = new THREE.Color('#e2fbff'); V3.ceil2Mat.emissiveMap = cl; V3.ceil2Mat.emissiveIntensity = S.dark ? 0 : 0.9;
  const box = (x0, y0, x1, y1, z0, z1) => { const g = new THREE.BoxGeometry(x1 - x0, z1 - z0, y1 - y0); return [g, M4((x0 + x1) / 2, (z0 + z1) / 2, (y0 + y1) / 2)]; };
  const outline = (x0, y0, z0, x1, y1, z1) => {   // 箱のふちの線（12本）
    for (const z of [z0, z1]) lines.push(x0, z, y0, x1, z, y0, x1, z, y0, x1, z, y1, x1, z, y1, x0, z, y1, x0, z, y1, x0, z, y0);
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) lines.push(x, z0, y, x, z1, y);
  };
  for (const f of M.floors) {
    const { bx0: x0, by0: y0, bx1: x1, by1: y1, z0, z1 } = f;
    if (f.kind === 'slab') {
      const [g, mt] = box(x0, y0, x1, y1, z0, z1); scaleUV(g, x1 - x0, z1 - z0, y1 - y0, 8, 8);
      list.push([g, mt, [sideMat, sideMat, floorMat, V3.ceil2Mat, sideMat, sideMat]]);
    } else {   // 2階の店：店先（1階の店と同じ高さ 3.4m）と、その上の天井までの壁
      const zt=z0+3.4;
      arcadeShop(W,(x0+x1)/2,z0,(y0+y1)/2,x1-x0,y1-y0,3.4,((cellAt((x0+x1)/2,(y0+y1)/2)?.seed||0)+2)%6,null);
      const [g2, mt2] = box(x0, y0, x1, y1, zt, z1); scaleUV(g2, x1 - x0, z1 - zt, y1 - y0, 8, 9.6);
      list.push([g2, mt2, [V3.mallWallMat, V3.mallWallMat, V3.flatMat, V3.flatMat, V3.mallWallMat, V3.mallWallMat]]);
      outline(x0, y0, z0, x1, y1, zt);
    }
  }
  for (const me of mergeByMat(list)) { me.receiveShadow = true; W.add(me); }
  // 床のふち：となりが床でなければ、ふちの線と低い縁石（さわっても止まらない。落ちられる）。外壁・坂ののぼり口の側はなし
  const rails=[],curb = [], fm = m.fmask, isF = (cx, cy) => cx >= m.cx0 && cy >= m.cy0 && cx < m.cx1 && cy < m.cy1 && fm[(cx - m.cx0) + (cy - m.cy0) * m.W] > 0;
  for (let cy = m.cy0; cy < m.cy1; cy++) for (let cx = m.cx0; cx < m.cx1; cx++) {
    if (!isF(cx, cy)) continue;
    const x = cx * CS, y = cy * CS;
    for (const [dx, dy, e] of NB4) {
      if (isF(cx + dx, cy + dy)) continue;
      const nb = M.grid[cidx(cx + dx, cy + dy)], ex0 = x + e[0] * CS, ey0 = y + e[1] * CS, ex1 = x + e[2] * CS, ey1 = y + e[3] * CS;
      lines.push(ex0, F2, ey0, ex1, F2, ey1, ex0, F2 - MALL_SLAB, ey0, ex1, F2 - MALL_SLAB, ey1);
      if (nb && (nb.kind === 'mallwall' || nb.kind === 'ramp')) continue;
      const ix = -dx * 0.12, iy = -dy * 0.12, L = Math.hypot(ex1 - ex0, ey1 - ey0);
      rails.push([(ex0+ex1)/2+ix,(ey0+ey1)/2+iy,L,dx?Math.PI/2:0]);
      curb.push([new THREE.BoxGeometry(dx ? 0.24 : L, 0.1, dx ? L : 0.24), M4((ex0 + ex1) / 2 + ix, F2 + 0.05, (ey0 + ey1) / 2 + iy), '#e3d9a8']);
    }
  }
  // エスカレーター：金属の灰色の坂・細かい段の線・黒い手すり
  arcadeRails(W,rails);
  const rw = [], rd = [];
  for (const r of m.ramps) rampGeo(r, rw, rd, lines, '#8f999d', '#30363a', 0.4);
  for (const [L, sh] of [[curb, false], [rw, true], [rd, true]]) if (L.length) { const me = new THREE.Mesh(mergeGeo(L), vtoon()); me.castShadow = sh; me.receiveShadow = true; W.add(me); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  W.add(new THREE.LineSegments(lg, V3.lineMat));
}
function addEdges(g, geo, m) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), V3.lineMat); e.position.copy(m.position); e.rotation.copy(m.rotation); g.add(e); }
function makeBld(b) {
  const g = new THREE.Group(), h = bldH(b), cx = b.x + b.w / 2, cz = b.y + b.h / 2, sd = b.seed;
  b._edge = [];
  if (b.kind === 'terrace' || b.kind === 'ramp' || b.kind === 'levee' || b.kind === 'pylon') return g;   // 高台と坂は buildTerraces、堤防と橋の塔は buildRiver でまとめて描く
  if ((b.kind === 'ruin' || b.kind === 'block') && typeof makeRiverBld === 'function') return makeRiverBld(b, g);   // くずれた建物・消波ブロック（06e-river.js）
  const addEdges = (g_, geo, m) => { m.updateMatrix(); const e = new THREE.EdgesGeometry(geo); e.applyMatrix4(m.matrix); b._edge.push(e.attributes.position.array); e.dispose(); };
  if (b.kind === 'container') {
    for (let lv = 0; lv < b.fl; lv++) {
      const geo = new THREE.BoxGeometry(b.w - 0.3, 2.5, b.h - 0.3);
      const mat = V3.contMats[(sd + lv * 3) % V3.contMats.length];
      const m = new THREE.Mesh(geo, [mat, mat, V3.flatMat, mat, mat, mat]);
      m.position.set(cx + (lv ? (hashf(sd) - 0.5) * 0.6 : 0), 1.25 + lv * 2.6, cz); m.castShadow = m.receiveShadow = true;
      g.add(m); addEdges(g, geo, m);
    }
    return g;
  }
  if (b.kind==='shop'){
    arcadeShop(g,cx,0,cz,b.w,b.h,h,sd%6,b);
    return g;
  }
  if (b.kind === 'pillar' || b.kind === 'mallwall') {
    const geo = new THREE.BoxGeometry(b.w - (b.kind === 'pillar' ? 2.4 : 0), h, b.h - (b.kind === 'pillar' ? 2.4 : 0));
    mallDress(b,h);
    let mat;
    if (b.kind === 'pillar') mat = V3.pillarMat;
    else { scaleUV(geo, b.w, h, b.h, 8, 9.6); mat = [V3.mallWallMat, V3.mallWallMat, V3.flatMat, V3.flatMat, V3.mallWallMat, V3.mallWallMat]; }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(cx, h / 2, cz); m.castShadow = b.kind !== 'shop'; m.receiveShadow = true; g.add(m); addEdges(g, geo, m);
    return g;
  }
  b._showcase=null;
  streetDecoOf(b,h);
  const geo=cityShell(b,h);
  const ci = sd % WALLC.length, rm = V3.roofMats[sd % V3.roofMats.length], hm = V3.houseMats[ci], bm = V3.wallMats[ci], wm = (hashf(sd * 3.3) < 0.5 ? V3.wallMatsC : V3.wallMatsW)[ci];   // 横の面はタイルか打ちっぱなし
  // 面の順は +x, -x, 上, 下, +z, -z。マンションは長い面の両側がベランダ、短い面は窓
  const mats = b.kind === 'house' ? [hm, hm, hm, hm, hm, hm] : b.w >= b.h ? [wm, wm, V3.flatMat, wm, bm, bm] : [bm, bm, V3.flatMat, wm, wm, wm];
  const m = new THREE.Mesh(geo, mats);
  m.position.set(cx,h/2,cz);m.castShadow=m.receiveShadow=true;g.add(m);
  const bounds=new THREE.BoxGeometry(b.w,h,b.h);addEdges(g,bounds,m);bounds.dispose();
  cityDetails(b,h,g);
  if (b.kind === 'house') {   // 切妻屋根
    const along = b.w >= b.h, L = (along ? b.w : b.h) + 0.6, Wd = (along ? b.h : b.w) + 0.6, rh = Math.min(3.2, Wd * 0.32);
    const sh = new THREE.Shape(); sh.moveTo(-Wd / 2, 0); sh.lineTo(Wd / 2, 0); sh.lineTo(0, rh); sh.lineTo(-Wd / 2, 0);
    const rg = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false }); rg.translate(0, 0, -L / 2);
    const r = new THREE.Mesh(rg, V3.roofMatsT[sd % V3.roofMatsT.length]); r.position.set(cx, h, cz); if (along) r.rotation.y = Math.PI / 2;
    r.castShadow = true; g.add(r); addEdges(g, rg, r);
  } else {   // 屋上：手すりと給水塔
    const pg = new THREE.BoxGeometry(b.w, 0.9, b.h);
    const p = new THREE.Mesh(pg, V3.wallPlain[ci]); p.position.set(cx, h + 0.45, cz); g.add(p);
    if (b.kind === 'tower' && typeof roofDecoOf === 'function') roofDecoOf(b, h);
    if (hashf(sd) < 0.6) {
      const tg = new THREE.CylinderGeometry(1.3, 1.3, 2.2, 12); const t = new THREE.Mesh(tg, rm);
      t.position.set(b.x + 2.5 + hashf(sd + 1) * (b.w - 5), h + 2.1, b.y + 2.5 + hashf(sd + 2) * (b.h - 5)); t.castShadow = true; g.add(t); addEdges(g, tg, t);
    }
    // ベランダの線（線だけ）
    const x0 = b.x - 0.05, x1 = b.x + b.w + 0.05, z0 = b.y - 0.05, z1 = b.y + b.h + 0.05, a = [];
    for (let f = 1; f < b.fl; f++) { const y = f * 3.2; a.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0); }
    b._edge.push(new Float32Array(a));
  }
  return g;
}
// 建物の輪郭線はまとめて1つに（倒壊したら作り直す）
function buildEdges() {
  if (V3.edges) { V3.world.remove(V3.edges); V3.edges.geometry.dispose(); }
  let n = 0; for (const b of V3.bm.keys()) for (const a of b._edge) n += a.length;
  const all = new Float32Array(n); let o = 0;
  for (const b of V3.bm.keys()) for (const a of b._edge) { all.set(a, o); o += a.length; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(all, 3));
  V3.edges = new THREE.LineSegments(g, V3.lineMat); V3.edges.frustumCulled = false; V3.world.add(V3.edges);
}
// 電柱と電線（見た目だけ）
function buildPoles(W, P) {
  const pts = [], spans = [];
  for (const b of M.blocks) {
    if (b.mall) continue;
    const x0 = b.x0 * CS - 1.3, y0 = b.y0 * CS - 1.3, x1 = b.x1 * CS + 1.3, y1 = b.y1 * CS + 1.3;
    const side = (ax, ay, bx, by) => {
      const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / 22)); let prev = null;
      for (let i = 0; i <= n; i++) { const p = { x: ax + (bx - ax) * i / n, y: ay + (by - ay) * i / n }; if (!circleHits(p.x, p.y, 0.4) && !M.water[cidx(clamp(Math.floor(p.x / CS), 0, N - 1), clamp(Math.floor(p.y / CS), 0, N - 1))]) { pts.push(p); if (prev) spans.push([prev, p]); prev = p; } else prev = null; }
    };
    if (hashf(b.x0 * 31 + b.y0) < 0.7) side(x0, y0, x1, y0);
    if (hashf(b.x0 * 17 + b.y0 * 3) < 0.6) side(x0, y0, x0, y1);
  }
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.17, 9.5, 6), toon('#8d8a84'), pts.length);
  const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.12, 0.12), toon('#5e5c58'), pts.length);
  const lamp = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.18, 0.25), new THREE.MeshBasicMaterial({ color: P.lamp }), pts.length);
  if (S.tod !== 'day') lamp.material.userData.bloom = true;   // 夕方と夜は街灯がにじむ
  const mt = new THREE.Matrix4();
  pts.forEach((p, i) => {
    pole.setMatrixAt(i, mt.makeTranslation(p.x, 4.75, p.y));
    arm.setMatrixAt(i, mt.makeTranslation(p.x, 8.6, p.y));
    lamp.setMatrixAt(i, mt.makeTranslation(p.x + 0.4, 5.2, p.y + 0.4));
  });
  pole.castShadow = true; W.add(pole, arm, lamp);
  const bracket=new THREE.InstancedMesh(new THREE.BoxGeometry(.67,.085,.09),arm.material,pts.length);
  pts.forEach((p,i)=>bracket.setMatrixAt(i,M4(p.x+.2,5.21,p.y+.2,0,-Math.PI/4,0)));
  W.add(bracket);
  if(S.tod!=='day' && V3.quality!=='fast'){
    const spread=new THREE.PlaneGeometry(10,10);spread.rotateX(-Math.PI/2);
    const pool=new THREE.InstancedMesh(spread,new THREE.MeshBasicMaterial({map:V3.softTex,transparent:true,
      color:P.lamp,depthWrite:false,opacity:S.tod==='night'?.21:.095,blending:THREE.AdditiveBlending}),pts.length);
    pts.forEach((p,i)=>pool.setMatrixAt(i,M4(p.x+.4,.021,p.y+.4)));
    pool.material.userData.nobloom=true;pool.frustumCulled=false;W.add(pool);
  }
  if (S.tod !== 'day') {   // 街灯のにじんだ光
    const halo = glowPoints(pts.length, S.tod === 'night' ? 5 : 3.2), hp = halo.geometry.attributes.position, hc = halo.geometry.attributes.color;
    const lc = new THREE.Color(P.lamp).multiplyScalar(S.tod === 'night' ? 0.55 : 0.3);
    pts.forEach((p, i) => { hp.setXYZ(i, p.x + 0.4, 5.1, p.y + 0.4); hc.setXYZ(i, lc.r, lc.g, lc.b); });
    halo.material.userData.nobloom = true;   // もともとにじんだ光の絵なので、ブルームでさらににじませない
    W.add(halo);
  }
  const v = [];
  for (const [a, b] of spans) for (const hh of [8.6, 7.9]) {
    let px = a.x, py = hh, pz = a.y;
    for (let s = 1; s <= 6; s++) { const t = s / 6, x = a.x + (b.x - a.x) * t, z = a.y + (b.y - a.y) * t, y = hh - Math.sin(Math.PI * t) * 0.7; v.push(px, py, pz, x, y, z); px = x; py = y; pz = z; }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  W.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: S.tod === 'night' ? 0x07080c : 0x26252a })));
}
function buildWeather(W) {
  V3.rain = V3.snow = null;
  if (S.weather === 'rain') {
    const n = 1400, a = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 70, y = Math.random() * 40, z = (Math.random() - 0.5) * 70; a.set([x, y, z, x - 0.15, y - 1.1, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
    V3.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: S.tod === 'night' ? 0x8a9ab8 : 0xb4c2d4, transparent: true, opacity: 0.55 }));
    V3.rain.frustumCulled = false; W.add(V3.rain);
  } else if (S.weather === 'snow') {
    const n = 1600, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([(Math.random() - 0.5) * 80, Math.random() * 40, (Math.random() - 0.5) * 80], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
    V3.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, transparent: true, opacity: 0.9 }));
    V3.snow.frustumCulled = false; W.add(V3.snow);
  }
}

// ===== 隊員の人形（オリジナルのアニメ風の人形：7頭身・輪郭線・目は絵で）=====
// ===== 隊員の見た目：髪の色・型・目と肌は隊員ごとに決まる（作戦図の顔アイコンでも使う）=====
// 特定のキャラクターに似せない、ありふれた組み合わせだけ（髪は自然な色・白い髪や赤い目はない）
const HAIRC = ['#1e1b21', '#3a2a22', '#5b3b26', '#28304a', '#7b6a58', '#8e7152', '#6e3a2c', '#22313b', '#4a4152'];
const SKINC = ['#eecdb7', '#e8c3a9', '#ddb294', '#f1d4c2'];   // 光が強い昼でも白くとばない明るさ
const EYEC = ['#4a3428', '#3a2c26', '#3c4656', '#445244', '#6a4a30', '#2e2c36'];   // 目：茶・こげ茶・青みの灰・緑みの灰・はしばみ・黒
// 髪の型：0 短くとがる・1 流した中くらい・2 うしろで結ぶ・3 短く分ける・4 はねた中くらい
//        5 短く刈る・6 ボブ（切りそろえた前髪）・7 高いポニーテール・8 ツインテール・9 長い三つ編み・10 女の子のショート
// ===== 隊員のキャラデザ（設定画の絵から。服は制服のまま）=====
//  sx：f 女・m 男、st：髪の型、hair：髪の色、eye：0 ふつう・1 つり目・2 丸い目、eyeC：目の色、skin：肌、
//  b：体つき [横・高さ]（大柄は太く少し高い）、acc：gr 丸めがね・gs 四角いめがね・gf 額のゴーグル・gv 目にかけたゴーグル、brow：太いまゆ
const CAST = [
  {"no":1,"label":"Vanguard","sx":"m","st":0,"hair":"#202027","eye":1,"eyeC":"#493127","skin":"#f7d6bd","b":[0.94,1]},
  {"no":2,"label":"Heavy Vanguard","sx":"m","st":5,"hair":"#603e2b","eye":1,"eyeC":"#273041","skin":"#e4b69a","b":[1.075,1.045],"brow":1},
  {"no":3,"label":"Light Skirmisher","sx":"f","st":8,"hair":"#74432e","eye":2,"eyeC":"#33252a","skin":"#f7d6bd","b":[0.815,0.95]},
  {"no":4,"label":"Cloaked Scout","sx":"m","st":0,"hair":"#15161d","eye":1,"eyeC":"#2b2826","skin":"#f7d6bd","b":[0.89,0.99],"acc":"visor"},
  {"no":5,"label":"Tactical Operative","sx":"m","st":3,"hair":"#16171c","eye":0,"eyeC":"#493127","skin":"#f7d6bd","b":[0.914,1.01],"acc":"gs"},
  {"no":6,"label":"Breacher","sx":"m","st":5,"hair":"#593624","eye":1,"eyeC":"#273041","skin":"#e4b69a","b":[1.135,1.063],"brow":1},
  {"no":7,"label":"Assault Operative","sx":"m","st":4,"hair":"#593723","eye":0,"eyeC":"#33252a","skin":"#f7d6bd","b":[0.96,1],"acc":"mask"},
  {"no":8,"label":"Light Operative","sx":"f","st":7,"hair":"#191c24","eye":1,"eyeC":"#2b2826","skin":"#f7d6bd","b":[0.846,0.988]},
  {"no":9,"label":"Recon Operative","sx":"f","st":10,"hair":"#1f1f25","eye":1,"eyeC":"#493127","skin":"#f7d6bd","b":[0.85,0.965]},
  {"no":10,"label":"Heavy Marksman","sx":"f","st":9,"hair":"#282125","eye":0,"eyeC":"#273041","skin":"#f7d6bd","b":[0.89,1.017]},
  {"no":11,"label":"Intel Support","sx":"f","st":6,"hair":"#17171c","eye":2,"eyeC":"#33252a","skin":"#f7d6bd","b":[0.849,0.949],"acc":"gr"},
  {"no":12,"label":"Urban Scout","sx":"m","st":4,"hair":"#70492f","eye":0,"eyeC":"#2b2826","skin":"#f7d6bd","b":[0.895,0.976]},
  {"no":13,"label":"Gravity Operative","sx":"f","st":6,"hair":"#16171c","eye":0,"eyeC":"#493127","skin":"#f7d6bd","b":[0.86,0.955]},
  {"no":14,"label":"Echo Operative","sx":"m","st":2,"hair":"#14151b","eye":1,"eyeC":"#273041","skin":"#f7d6bd","b":[0.933,1.02]},
  {"no":15,"label":"Communications Operator","sx":"m","st":0,"hair":"#20222a","eye":0,"eyeC":"#33252a","skin":"#f7d6bd","b":[0.909,0.98],"acc":"gf"},
  {"no":16,"label":"Wire Operative","sx":"f","st":6,"hair":"#73432f","eye":2,"eyeC":"#2b2826","skin":"#f7d6bd","b":[0.85,0.951]}
];
const SQUAD_COLORS = ["#e62a2a","#1e62d0","#ebb815","#23a952"];
// 髪のかたまりのふち（角度）：b うしろ・s よこ（耳の上。なければ -0.05）・f 額（なければ 0.42）
const HAIR_SHAPE = { 0: { b: -0.5 }, 1: { b: -0.85 }, 2: { b: -0.6 }, 3: { b: -0.5 }, 4: { b: -0.85 }, 5: { b: -0.3, s: 0.05, f: 0.5 },
  6: { b: -1.0, s: -0.72 }, 7: { b: -0.45 }, 8: { b: -0.5 }, 9: { b: -0.5 }, 10: { b: -0.78, s: -0.3 } };
// 女の体はひとまわり細く少し低い
const castOf = id => CAST[((id * 7 + 3) % CAST.length + CAST.length) % CAST.length];   // 続いた番号の16人は、みな別のデザイン
function lookOf(u) {
  if (u._look) return u._look;
  const D = typeof Q !== 'undefined' && Q.get('cast') && u.isPlayer ? CAST[+Q.get('cast') % CAST.length] : CAST[u.castIndex] || castOf(u.id);   // 確認用：?cast=番号 で自分の見た目をその人に
  return (u._look = Object.assign({ seed: Math.floor(hashf(u.id * 7.31 + 6 * 13.7) * 1000), style: D.st, b: D.sx === 'f' ? [0.93, 0.965] : [1, 1], ci: CAST.indexOf(D) }, D));   // ci：CAST の番号（体の形 CHAR_MODEL の c番号）
}
// 顔のパーツ（目・まゆ・鼻・口）。3Dの顔の絵と作戦図の顔アイコンで同じかき方
//  cx, cy：両目のまん中、s：目の横はばの半分。L.eye：0 ふつう・1 つり目・2 丸い目。small：小さいアイコン用に簡単に
function faceFeat(c, cx, cy, s, L, small) {
  const ink = '#19151b', lid = L.eye === 2 ? 1.0 : L.eye === 1 ? 0.62 : 0.82, lift = L.eye === 1 ? 0.3 : L.eye === 2 ? -0.02 : 0.1;
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const sd of [-1, 1]) {   // 画面の左の目(-1)・右の目(+1)
    const ex = cx + sd * s * 2.45, ey = cy;
    const oX = ex + sd * s * 1.08, oY = ey - s * (0.3 + lift), iX = ex - sd * s * 0.98, iY = ey - s * 0.22;   // 目じり・目がしら
    const cX = ex + sd * s * 0.1, cY = ey - s * (lid + 0.45);   // 上まぶたの弧（少し目じり寄りが高い）
    if (small) {
      c.fillStyle = ink; c.beginPath(); c.ellipse(ex, ey + s * 0.15, s * 0.62, s * 0.9, 0, 0, 6.283); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(ex - s * 0.2, ey - s * 0.12, s * 0.24, 0, 6.283); c.fill();
      continue;
    }
    // 白目と黒目は、まぶたの形で切りぬく（黒目の上のほうは上まぶたにかくれる）
    c.save(); c.beginPath(); c.moveTo(iX, iY); c.quadraticCurveTo(cX, cY, oX, oY);
    c.quadraticCurveTo(ex + sd * s * 0.35, ey + s * 1.25, iX, ey + s * 0.55); c.closePath(); c.clip();
    c.fillStyle = '#f7f4ee'; c.fillRect(ex - s * 1.6, ey - s * 2.2, s * 3.2, s * 4.4);
    const ix = ex - sd * s * 0.06, iy = ey + s * 0.2;
    c.fillStyle = L.eyeC; c.beginPath(); c.ellipse(ix, iy, s * 0.62, s * 0.88, 0, 0, 6.283); c.fill();
    c.fillStyle = 'rgba(8,6,12,.55)'; c.beginPath(); c.ellipse(ix, iy - s * 0.5, s * 0.66, s * 0.52, 0, 0, 6.283); c.fill();   // 上は影で暗い
    c.fillStyle = '#0e0c12'; c.beginPath(); c.ellipse(ix, iy + s * 0.06, s * 0.27, s * 0.42, 0, 0, 6.283); c.fill();   // 瞳
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ix - s * 0.24, iy - s * 0.3, s * 0.2, 0, 6.283); c.fill();   // 光（両目とも同じ側）
    c.beginPath(); c.arc(ix + s * 0.24, iy + s * 0.42, s * 0.08, 0, 6.283); c.fill();
    c.restore();
    // 上まぶたの太い線（目じりで外へはねる）と、下まぶたの細い線
    c.strokeStyle = ink; c.lineWidth = s * 0.34; c.beginPath();
    c.moveTo(iX + sd * s * 0.04, iY + s * 0.08); c.quadraticCurveTo(cX, cY, oX, oY); c.lineTo(oX + sd * s * 0.3, oY + s * 0.26); c.stroke();
    c.lineWidth = s * 0.11; c.beginPath(); c.moveTo(oX - sd * s * 0.12, oY + s * 0.85); c.quadraticCurveTo(ex + sd * s * 0.25, ey + s * 1.12, ex - sd * s * 0.4, ey + s * 1.02); c.stroke();
    // まゆ（つり目は目がしら側を下げる）
    const by = ey - s * 1.85, bi = L.eye === 1 ? 0.38 : L.eye === 2 ? -0.05 : 0.15;
    c.strokeStyle = L.browC || ink; c.lineWidth = s * (L.brow ? 0.34 : 0.2); c.beginPath();
    c.moveTo(ex - sd * s * 1.0, by + s * bi); c.quadraticCurveTo(ex + sd * s * 0.1, by - s * 0.32, ex + sd * s * 1.2, by - s * 0.02); c.stroke();
  }
  if (L.acc === 'gr' || L.acc === 'gs') {   // めがね：丸いふち・四角いふちと、まん中の橋
    c.strokeStyle = '#26252b'; c.lineWidth = s * (small ? 0.3 : 0.17);
    for (const sd of [-1, 1]) {
      const ex = cx + sd * s * 2.45, ey = cy + s * 0.2; c.beginPath();
      if (L.acc === 'gr') c.ellipse(ex, ey, s * 1.42, s * 1.36, 0, 0, 6.283);
      else { const w = s * 1.55, h = s * 1.05, r = s * 0.3; c.moveTo(ex - w + r, ey - h); c.lineTo(ex + w - r, ey - h); c.quadraticCurveTo(ex + w, ey - h, ex + w, ey - h + r); c.lineTo(ex + w, ey + h - r); c.quadraticCurveTo(ex + w, ey + h, ex + w - r, ey + h); c.lineTo(ex - w + r, ey + h); c.quadraticCurveTo(ex - w, ey + h, ex - w, ey + h - r); c.lineTo(ex - w, ey - h + r); c.quadraticCurveTo(ex - w, ey - h, ex - w + r, ey - h); }
      c.stroke();
      if (!small) { c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.moveTo(ex - sd * s * 0.1 - s * 0.7, ey - s * 0.6); c.lineTo(ex - sd * s * 0.1 - s * 0.2, ey - s * 0.9); c.lineTo(ex - sd * s * 0.1 + s * 0.2, ey + s * 0.4); c.lineTo(ex - sd * s * 0.1 - s * 0.3, ey + s * 0.7); c.fill(); }   // レンズの光
    }
    c.beginPath(); c.moveTo(cx - s * 1.0, cy - s * 0.05); c.quadraticCurveTo(cx, cy - s * 0.4, cx + s * 1.0, cy - s * 0.05); c.stroke();
  }
  if (small) return;
  c.strokeStyle = 'rgba(150,92,82,.6)'; c.lineWidth = s * 0.11; c.beginPath(); c.moveTo(cx + s * 0.14, cy + s * 1.4); c.lineTo(cx - s * 0.05, cy + s * 1.72); c.stroke();   // 鼻（短い影の線）
  c.strokeStyle = '#6b3b37'; c.lineWidth = s * 0.13; c.beginPath(); c.moveTo(cx - s * 0.48, cy + s * 3.3); c.quadraticCurveTo(cx, cy + s * 3.42, cx + s * 0.42, cy + s * 3.26); c.stroke();   // 口
}
// 顔の絵（目の形・目の色・まゆの色ごとに1枚を使い回す）。頭の前の面に、頭と同じ形の薄い皮でかぶせる
function faceTex(L) {
  V3.faceT = V3.faceT || new Map();
  const key = L.eye + L.eyeC + L.hair + (L.acc || '') + (L.brow ? 'b' : '');
  let t = V3.faceT.get(key);
  if (!t) {
    const browC = '#' + new THREE.Color(L.hair).multiplyScalar(0.55).getHexString();
    t = canvasTex(256, 256, (c, w, h) => { c.clearRect(0, 0, w, h); faceFeat(c, 128, 124, 26, Object.assign({}, L, { browC })); });
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; V3.faceT.set(key, t);
  }
  return t;
}
// 頭の形：少し前後に長い丸の下半分を細くして、とがったあごに（アニメ風）。人形・顔の皮・ひびで同じ式
const HEAD_R = 0.125, HEAD_S = [0.98, 1, 0.82];
function headWarp(x, y, z) {
  const t = clamp(-y / HEAD_R, 0, 1);
  return [x > 0 ? x * (1 - 0.14 * t * t) : x, y * (1 + 0.2 * t * t), z * (1 - 0.4 * Math.pow(t, 1.5))];
}
function headGeo(k, ws, hs, p0, pl, t0, tl) {
  const g = new THREE.SphereGeometry(HEAD_R * k, ws, hs, p0, pl, t0, tl).scale(...HEAD_S), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const w = headWarp(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, w[0], w[1], w[2]);
    // 法線は、少し下とうしろを中心にした丸から。目より下は上下の向きを弱める：顔はむらなく明るく、
    //  横から光が来たときだけ、ほおにそって縦に陰が入る（アニメの顔の陰）。あごの下の陰は首がつくる
    const ny = w[1] + 0.05; v.set(w[0] + 0.012, ny > 0 ? ny : ny * 0.35, w[2] * 1.25).normalize(); n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
// 輪郭線用の法線：同じ位置の頂点の法線を平均する（箱や筒のふちでも線が切れない）
function inkNormals(geo) {
  const p = geo.attributes.position.array, n = geo.attributes.normal.array, cnt = p.length / 3, acc = new Map(), keys = new Float64Array(cnt);
  for (let i = 0; i < cnt; i++) {
    const k = ((Math.round(p[i * 3] * 2000) + 8192) * 16384 + (Math.round(p[i * 3 + 1] * 2000) + 8192)) * 16384 + (Math.round(p[i * 3 + 2] * 2000) + 8192);
    keys[i] = k; let a = acc.get(k); if (!a) acc.set(k, a = [0, 0, 0]); a[0] += n[i * 3]; a[1] += n[i * 3 + 1]; a[2] += n[i * 3 + 2];
  }
  const out = new Float32Array(cnt * 3), kk = geo.attributes.inkk;   // inkk：輪郭線の太さ（mergeGeo の4つ目）
  for (let i = 0; i < cnt; i++) { const a = acc.get(keys[i]), l = (Math.hypot(a[0], a[1], a[2]) || 1) / (kk ? kk.getX(i) : 1); out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l; }
  geo.setAttribute('onorm', new THREE.BufferAttribute(out, 3));
  if (kk) geo.deleteAttribute('inkk');
  return geo;
}
// 髪：頭をおおう帽子の形＋とがった房（円すい）。前髪は目にかからない長さ
const UPV = new THREE.Vector3(0, 1, 0);
function hairParts(L, C) {
  const out = [], R0 = HEAD_R * 1.07, SX = 1.0, SY = 1.04, SZ = 0.86, st = L.style;
  // 髪のかたまり：閉じた球の、顔と首にあたる所だけを頭の中へしずめる（ふちが開いていないので、輪郭線は髪の外側にだけ出る）
  //  髪のふちの高さ（角度）：額は 0.42、こめかみから耳の上へ下がり、うしろは型ごとの長さ
  //  HS：型ごとの ふち（b うしろ・s よこ・f 額）。ボブはよこもあごまで、短く刈った型は額が少し高い
  const H = HAIR_SHAPE[st] || HAIR_SHAPE[0], eBack = H.b, eSide = H.s !== undefined ? H.s : -0.05, eFront = H.f || 0.42;
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const edge = a => { a = Math.abs(a); return a < 1.05 ? eFront : a < 1.35 ? eFront + (eSide - eFront) * sm(1.05, 1.35, a) : eSide + (eBack - eSide) * sm(1.35, 2.5, a); };
  const mass = new THREE.SphereGeometry(R0, 26, 16), mp = mass.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i), a = Math.atan2(z, x), el = Math.asin(clamp(y / R0, -1, 1)), e = edge(a);
    const k = 1 - 0.42 * sm(e + 0.05, e - 0.12, el);
    mp.setXYZ(i, x * SX * k, y * SY * k, z * SZ * k);
  }
  mass.computeVertexNormals();
  out.push([mass, M4(-0.006, 0.004, 0), C]);
  // 頭の表面の点（a：正面(+x)から右(+z)への角度、th：てっぺんからの角度）
  const at = (a, th, k) => new THREE.Vector3(R0 * (k || 1) * Math.cos(a) * Math.sin(th) * SX, R0 * (k || 1) * Math.cos(th) * SY, R0 * (k || 1) * Math.sin(a) * Math.sin(th) * SZ);
  // 房の輪郭線は先ほど太く、根もとでは 0（根もとが髪のかたまりから出る所に線が出ない）
  const TIP = (x, y) => y > 0 ? 1 : 0;
  const lock = (p, d, len, rad) => {
    d = d.clone().normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UPV, d), c = p.clone().addScaledVector(d, len * 0.45);
    out.push([new THREE.ConeGeometry(rad, len, 8), new THREE.Matrix4().compose(c, q, new THREE.Vector3(1, 1, 1)), C, TIP]);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), rnd = i => hashf(L.seed * 1.7 + i * 3.1);
  // 平たい房：p0（根もと）から p1（先）へ、断面はうすいひし形。うすい向きは頭の外向き（額にそってならぶ）
  const flat = (p0, p1, rad, th) => {
    const d = p1.clone().sub(p0), len = d.length(); d.normalize();
    const mid = p0.clone().add(p1).multiplyScalar(0.5), o = V(mid.x, mid.y * 0.35, mid.z);
    const zA = o.sub(d.clone().multiplyScalar(o.dot(d))).normalize(), xA = V(0, 0, 0).crossVectors(d, zA);
    out.push([new THREE.ConeGeometry(rad, len, 8).scale(1, 1, th), new THREE.Matrix4().makeBasis(xA, d, zA).setPosition(mid), C, TIP]);
  };
  // 前髪：額にそって房をならべる。目の上の房は短く（まぶたにかからない）、まん中とこめかみは長め
  //  a：正面からの横の角度、el：先の高さ（角度）。1 は片側へ流す・3 はまん中で分ける
  const part = st === 3 || st === 9, nB = part ? 6 : st === 6 ? 9 : 7;
  for (let i = 0; i < nB; i++) {
    const a = (i / (nB - 1) - 0.5) * 1.9;
    const sw = st === 1 || st === 10 ? 0.22 : st === 7 ? 0.12 : part ? Math.sign(a) * 0.14 : st === 6 ? 0 : (rnd(i + 40) - 0.5) * 0.1, at2 = a + sw;
    let el = (Math.abs(at2) < 0.16 ? 0.05 : Math.abs(at2) < 0.78 ? 0.17 : 0.0) + (part && Math.abs(a) < 0.3 ? 0.12 : 0) + rnd(i) * 0.03;
    if (st === 6) el = Math.abs(a) > 0.8 ? 0.0 : 0.13 + rnd(i) * 0.012;   // ボブ：まゆの上で切りそろえる（はしはほおへ）
    if (st === 5) el = 0.36 + rnd(i) * 0.04;                                // 短く刈る：生えぎわだけ
    flat(at(a, 0.88), at(at2, Math.PI / 2 - el, 0.96), st === 6 ? 0.043 : st === 5 ? 0.03 : 0.037, 0.4);
  }
  // よこ（耳のあたり）
  const sideL = { 1: 0.17, 4: 0.17, 3: 0.1, 5: 0.05, 6: 0.25, 7: 0.15, 8: 0.15, 9: 0.18, 10: 0.2 }[st] || 0.13;
  for (const sd of [-1, 1]) lock(at(sd * 1.25, 1.0), V(0.15, -1, sd * 0.22), sideL, st === 6 ? 0.042 : 0.034);
  if (st === 6) for (const sd of [-1, 1]) {   // ボブ：ほおにかかる幕とうしろの幕（あごの高さでそろう）
    lock(at(sd * 1.08, 1.05, 1.02), V(0.12, -1, sd * 0.08), 0.2, 0.04);
    for (let i = 0; i < 3; i++) lock(at(sd * (1.6 + i * 0.45), 1.15, 1.02), V(-0.1, -1, sd * 0.12), 0.17, 0.05);
  }
  if (st === 0 || st === 4) for (let i = 0; i < 7; i++) {   // 上とうしろへとがる房
    // 4 はうしろ寄りに・下向きに（正面から見て耳のように立たない）
    const a = Math.PI + (i - 3) * (st === 0 ? 0.62 : 0.28), th = st === 0 ? 0.5 : 0.85, p = at(a, th);
    lock(p, p.clone().normalize().add(st === 0 ? V(-0.35, 0.55, 0) : V(-0.5, -0.45, 0)), 0.085 + rnd(i + 9) * 0.03, 0.044);
  }
  if (st === 5) for (let i = 0; i < 10; i++) {   // 短く刈る：頭じゅうに小さく立つ毛
    const a = (i % 5 - 2) * 0.75 + (i < 5 ? 0 : Math.PI), th = i < 5 ? 0.35 : 0.85, p = at(a, th);
    lock(p, p.clone().normalize().add(V(0.1, 0.6, 0)), 0.04 + rnd(i + 9) * 0.015, 0.032);
  }
  if (st === 0 || st === 3) for (let i = 0; i < 3; i++) { const a = Math.PI + (i - 1) * 0.6; lock(at(a, 1.75), V(-0.6, -1, Math.sin(a) * 0.5), 0.07, 0.04); }   // えりあし（短い）
  if (st === 1 || st === 4 || st === 10) for (let i = 0; i < 5; i++) { const a = Math.PI + (i - 2) * 0.45; lock(at(a, 1.85), V(-0.3, -1, Math.sin(a) * 0.4), (st === 10 ? 0.09 : 0.12) + rnd(i + 20) * 0.03, 0.042); }   // えりあし（長め）
  if (st === 7) {   // 高いポニーテール：頭のうしろ上で結び、背中のほうへたれる
    const tie = at(Math.PI, 0.62, 1.05);
    out.push([new THREE.SphereGeometry(0.036, 10, 8), M4(tie.x, tie.y, tie.z), C]);
    lock(tie, V(-1, 0.5, 0), 0.07, 0.05);   // 結び目の上のふくらみ
    for (const [dz, len, r] of [[0, 0.36, 0.055], [0.12, 0.3, 0.045], [-0.12, 0.31, 0.045]]) lock(tie.clone().add(V(-0.03, 0.01, 0)), V(-0.42, -1, dz), len, r);
  }
  if (st === 8) for (const sd of [-1, 1]) {   // ツインテール：よこのうしろ上で結ぶ
    const tie = at(sd * 2.25, 1.15, 1.03);
    out.push([new THREE.SphereGeometry(0.028, 10, 8), M4(tie.x, tie.y, tie.z), '#2b2d33']);   // 結ぶひも
    const root = tie.clone().add(V(-0.012, -0.01, sd * 0.02));
    for (const [dx, dz, len, r] of [[0, 0.32, 0.27, 0.05], [-0.18, 0.2, 0.23, 0.042], [0.1, 0.42, 0.2, 0.038]]) lock(root, V(-0.2 + dx, -1, sd * dz), len, r);
  }
  if (st === 9) {   // 長い三つ編み：えりあしで結び、背中の装備をよけて腰のあたりまで
    const top = at(Math.PI, 1.72, 1.0);
    out.push([new THREE.SphereGeometry(0.04, 10, 8), M4(top.x, top.y, top.z), C]);
    for (let i = 0; i < 9; i++) {
      const k = i / 8, x = top.x - 0.02 - 0.13 * Math.sin(k * 1.4), y = top.y - 0.04 - k * 0.5, z = (i % 2 ? 0.012 : -0.012);
      out.push([new THREE.SphereGeometry(0.034 - k * 0.008, 8, 6).scale(1, 1.25, 1), M4(x, y, z), C]);
    }
    const end = V(top.x - 0.02 - 0.13 * Math.sin(1.4), top.y - 0.58, 0);
    out.push([new THREE.SphereGeometry(0.02, 8, 6), M4(end.x, end.y + 0.02, 0), '#2b2d33']);   // 結ぶひも
    lock(end, V(-0.1, -1, 0), 0.07, 0.03);
  }
  if (st === 2) {   // うしろで結ぶ
    const tie = at(Math.PI, 1.05, 1.06);
    out.push([new THREE.SphereGeometry(0.032, 10, 8), M4(tie.x, tie.y, tie.z), C]);
    for (const [dz, len] of [[0, 0.3], [0.13, 0.25], [-0.13, 0.26]]) lock(tie, V(-0.45, -1, dz), len, 0.048);
    for (let i = 0; i < 3; i++) { const a = Math.PI + (i - 1) * 0.7; lock(at(a, 1.8), V(-0.4, -1, Math.sin(a) * 0.4), 0.06, 0.036); }
  }
  return out;
}
// いくつかの形を1つにまとめる（描く回数を減らす）
// 3つ目に色を渡すと頂点の色にする（1つの材質で何色も塗れる）
// 4つ目は輪郭線の太さ（数か、形の中の位置 (x, y, z) から決める関数）。なければ 1
function mergeGeo(list) {
  const uv = list[0]?.[0].userData.frontage ? [] : null;
  const pos = [], nor = [], col = [], ink = [], tc = new THREE.Color(); let anyInk = false;
  for (const [geo, mt, c, ik] of list) {
    const g = geo.index ? geo.toNonIndexed() : geo, gp = g.attributes.position;
    if (ik !== undefined) anyInk = true;
    for (let i = 0; i < gp.count; i++) ink.push(ik === undefined ? 1 : typeof ik === 'function' ? ik(gp.getX(i), gp.getY(i), gp.getZ(i)) : ik);
    if (mt) g.applyMatrix4(mt);
    if (uv) uv.push(...g.attributes.uv.array);
    pos.push(...gp.array); nor.push(...g.attributes.normal.array);
    tc.set(c || '#ffffff'); for (let i = 0; i < gp.count; i++) col.push(tc.r, tc.g, tc.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (uv) out.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  if (anyInk) out.setAttribute('inkk', new THREE.Float32BufferAttribute(ink, 1));
  return out;
}
const M4 = (x, y, z, rx, ry, rz, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(s || 1, s || 1, s || 1));
// 部隊の記章（オリジナルの図形）
const EMBLEM = [
  (c, s) => { c.beginPath(); c.arc(s / 2, s / 2, s * 0.3, 0, 6.283); c.stroke(); c.beginPath(); c.arc(s / 2, s / 2, s * 0.1, 0, 6.283); c.fill(); },
  (c, s) => { c.beginPath(); c.moveTo(s / 2, s * 0.18); c.lineTo(s * 0.82, s * 0.78); c.lineTo(s * 0.18, s * 0.78); c.closePath(); c.stroke(); },
  (c, s) => { c.beginPath(); c.moveTo(s / 2, s * 0.15); c.lineTo(s * 0.85, s / 2); c.lineTo(s / 2, s * 0.85); c.lineTo(s * 0.15, s / 2); c.closePath(); c.stroke(); c.fillRect(s * 0.44, s * 0.44, s * 0.12, s * 0.12); },
  (c, s) => { c.fillRect(s * 0.2, s * 0.44, s * 0.6, s * 0.12); c.fillRect(s * 0.44, s * 0.2, s * 0.12, s * 0.6); c.strokeRect(s * 0.15, s * 0.15, s * 0.7, s * 0.7); },
];
function emblemTex(team) {
  V3.emb = V3.emb || [];
  if (!V3.emb[team]) V3.emb[team] = canvasTex(64, 64, (c, w) => { c.fillStyle = TEAMS[team].ink; c.fillRect(0, 0, w, w); c.strokeStyle = c.fillStyle = '#f2efe8'; c.lineWidth = 5; EMBLEM[team](c, w); });
  return V3.emb[team];
}
// Blender で作った体（js/06m-unitmodel.js の UNIT_MODEL、blender/unit_build.py が作る）を形に。部品ごと・色の役ごとに1つの形
//  → { torso: { JK: 形, DK: 形, … }, arm: {…}, leg: {…} }。?procbody=1 か UNIT_MODEL がなければ null（コードで組んだ体）
function unitModel() {
  if (V3.umodel !== undefined) return V3.umodel;
  if (typeof UNIT_MODEL === 'undefined' || (typeof Q !== 'undefined' && Q.get('procbody'))) return (V3.umodel = null);
  const dec = (b64, k) => { const s = atob(b64), u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); const a = new Int16Array(u8.buffer), f = new Float32Array(a.length); for (let i = 0; i < a.length; i++) f[i] = a[i] / k; return f; };
  const out = {};
  for (const [pn, slots] of Object.entries(UNIT_MODEL.parts)) {
    out[pn] = {};
    for (const [sl, d] of Object.entries(slots)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(dec(d.p, UNIT_MODEL.q), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(dec(d.n, 32767), 3));
      if (d.i) { const s = atob(d.i), u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); g.setIndex(new THREE.BufferAttribute(new Uint16Array(u8.buffer), 1)); }   // 同じ頂点をまとめた番号
      out[pn][sl] = g;
    }
  }
  return (V3.umodel = out);
}
// ===== 骨で曲げる体（js/06m-charmodel.js の CHAR_MODEL、blender/char_build.py が作る。設定画の服）=====
// 1つのなめらかな形を、肩・ひじ・また・ひざの骨で曲げる。骨の角度は、これまでの腕・脚の回し方（parts.rarm など）から毎コマ決める
const SK_L1 = 0.3, SK_L2 = 0.32;   // 二の腕・前腕の長さ（合わせて 0.62＝手の置き場まで）
// 骨の重み：位置から決める（腕は腕の軸からの近さ、脚は高さ、ひじ・ひざのまわりはなめらかに分ける）
//  A：腕の軸の横の位置。arm：すそより下の小さい部品は丸ごと腕（1）か腕でない（0）。null は位置から
const CH_AO0 = 0.42;   // 陰がいちばん濃い所の明るさ
const CW_SS = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const CW_HAND = new Set(['GL', 'SK', 'RIB', 'JK', 'IN']);   // 手首より下で腕になってよい色の役（ズボンやポーチは腕につかない）
function charW(x, y, z, A, arm, slot, w) {
  w.fill(0);
  if((slot==='GL'||slot==='SK')&&y<1.02){w[z>0?2:4]=1;return;}
  if(['PACK','BELT','BUCK','PT2'].includes(slot)&&y<.87&&y>.56){w[z>0?5:7]=1;return;}
  if(slot==='TEAM'&&y>1.37&&Math.abs(z)<.189){w[0]=1;return;}
  if(['VEST','VEST2','PACK','PACK2','BUCK','ZIP','STRAP'].includes(slot)){w[0]=1;return;}
  if (slot === 'SCARF' || (slot==='TEAM' && y>1.37 && Math.abs(z)<A-.067)) { w[0] = 1; return; }   // 肩にかけた布は胴
  if (slot === 'COAT' || slot === 'COAT2') {    // 長い上着の腰から下：脚と一緒に少しゆれる
    const k = CW_SS(0.97, 0.62, y) * 0.6, r = clamp(0.5 + z / 0.16, 0, 1); w[5] = k * r; w[7] = k * (1 - r); w[0] = 1 - k; return;
  }
  const az = Math.abs(z);
  if(['BELT','BUCK','PACK','PACK2','PT','PT2','STRAP','SOLE','LACE','BT'].includes(slot))arm=0;
  let ta;
  if(arm!==null) ta=arm;
  else if((slot==='SK'||slot==='GL') && y<1.12 && y>.785 && az>A-.078) ta=1;
  else if (y < 0.97) ta = CW_HAND.has(slot) ? CW_SS(A - 0.06, A - 0.04, az) : 0;
  else {
    ta = CW_SS(0.105, 0.075, Math.hypot(x, az - A));
    if (y > 1.36) ta = CW_SS(A - 0.086, A + 0.013, az);   // わきの下と肩：胴に近い所は胴
    if (y > 1.46) ta *= .44+.56*CW_SS(1.59,1.46,y);                        // 肩の上は胴寄り
  }
  const tl = ta > 0 && y > 0.74 ? 0 : CW_SS(0.96, 0.8, y);   // 脚：またの下ほど脚
  ta = Math.min(ta, 1 - tl);
  if (ta > 0) { const f = CW_SS(1.266, 1.134, y + .018 * clamp(x/.055,-1,1)), b = z >= 0 ? 1 : 3; w[b] += ta * (1 - f); w[b + 1] += ta * f; }   // ひじの下は前腕
  if (tl > 0) {
    const sh = CW_SS(0.52, 0.38, y-.012*clamp(x/.07,-1,1)), kr = y > 0.62 ? clamp(0.5 + z / 0.05, 0, 1) : z >= 0 ? 1 : 0;   // ひざの下はすね・まん中は左右半分ずつ
    w[5] += tl * kr * (1 - sh); w[6] += tl * kr * sh; w[7] += tl * (1 - kr) * (1 - sh); w[8] += tl * (1 - kr) * sh;
  }
  w[0] += Math.max(0, 1 - w.reduce((a, b) => a + b, 0));
}
// 2026-12-21「体の横幅を広くがっちり・関節をなめらかに」
//  BULK：胴は横 z を胸 kzC・腰 kzW 倍（首へ向かって1にもどす）、前後 x を kx 倍。腕・脚は自分の軸のまわりに太く（ka/kl）、
//  腕は肩の置き場と同じだけ外へ（CHM.shoK）。?wide=0 で前の細さ
//  補助の骨（JH_*）：肩・ひじ・股・ひざに、となり2本のまん中の向きの骨を足し、重みを2次のベルンシュタインで3本に分ける
//  ＝曲げたとき関節が折れ線にならず丸くつながる。?jsm=0 で前の重み
const BULK = { kzC: 1.15, kzW: 1.1, kx: 1.05, ka: 1.1, kl: 1.08 };
const JH_BONES = ['rshoH', 'lshoH', 'relbH', 'lelbH', 'rhipH', 'lhipH', 'rkneH', 'lkneH'];   // CHAR_MODEL.bones（9本）のあとの番号 9〜16
const bulkOn = () => !(typeof Q !== 'undefined' && Q.get('wide') === '0');
const jsmOn = () => !(typeof Q !== 'undefined' && Q.get('jsm') === '0');
function bulkK(y) {   // 胴の横の倍率（首の近くは1へ）
  const f = CW_SS(1.7, 1.58, y);
  return { z: 1 + (BULK.kzW - 1 + (BULK.kzC - BULK.kzW) * CW_SS(1.05, 1.4, y)) * f, x: 1 + (BULK.kx - 1) * f };
}
// 重み9本 W → 17本 W2（補助の骨つき）。y・x は曲げる前の位置
function jointSmooth(W, W2, x, y) {
  W2.fill(0); for (let k = 0; k < 9; k++) W2[k] = W[k];
  const bern = (a, f, i0, ih, i1) => { W2[i0] = a * (1 - f) * (1 - f); W2[ih] = a * 2 * f * (1 - f); W2[i1] = a * f * f; };
  // ひじ：上腕 U と前腕 F の分け目を広く（前は 1.266〜1.134）
  for (const [U, F, H] of [[1, 2, 11], [3, 4, 12]]) {
    const a = W2[U] + W2[F]; if (a <= 0) continue;
    const f = W2[F] >= a - 1e-6 && y < 1.05 ? 1 : CW_SS(1.31, 1.09, y + 0.018 * clamp(x / 0.055, -1, 1));
    bern(a, f, U, H, F);
  }
  // ひざ：もも U とすね S（前は 0.52〜0.38）
  for (const [U, S2, H] of [[5, 6, 15], [7, 8, 16]]) {
    const a = W2[U] + W2[S2]; if (a <= 0) continue;
    const f = CW_SS(0.56, 0.34, y - 0.012 * clamp(x / 0.07, -1, 1));
    bern(a, f, U, H, S2);
  }
  // 肩：胴と腕（肩より下の、腕が胴にふれる所は前のまま）
  const g = CW_SS(1.28, 1.38, y);
  if (g > 0 && W2[0] > 0) for (const [b1, b2, H] of [[1, 11, 9], [3, 12, 10]]) {
    const A = W2[b1] + W2[b1 + 1] + W2[b2]; if (A <= 0) continue;
    const s = W2[0] + A, t = A / s, k = (1 - g) + g * t;   // 腕の側は t² にしたいので、腕の重みを全部 k 倍（g=1 で t）
    W2[H] += g * s * 2 * t * (1 - t); W2[0] = (1 - g) * W2[0] + g * s * (1 - t) * (1 - t);
    W2[b1] *= k; W2[b1 + 1] *= k; W2[b2] *= k;
  }
  // 股：胴と脚
  const gh = CW_SS(0.7, 0.8, y);
  if (gh > 0 && W2[0] > 0) {
    const Lr = W2[5] + W2[6] + W2[15], Ll = W2[7] + W2[8] + W2[16], A = Lr + Ll;
    if (A > 0) {
      const s = W2[0] + A, t = A / s, k = (1 - gh) + gh * t, hh = gh * s * 2 * t * (1 - t);
      W2[13] += hh * Lr / A; W2[14] += hh * Ll / A; W2[0] = (1 - gh) * W2[0] + gh * s * (1 - t) * (1 - t);
      for (const b of [5, 6, 15, 7, 8, 16]) W2[b] *= k;
    }
  }
}
// 形のバイト列：圧縮版をもどしたもの（Uint8Array）はそのまま、前の書き出し（base64 の文字）はとく
const castRaw = b => { if (typeof b !== 'string') return b; const s = atob(b), u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8; };
// 隊員の体の形（CAST の番号ごと）。位置・向き・骨と重み・色の役の番号。色は charGeo で
function charModel(ci) {
  if (typeof CHAR_MODEL === 'undefined' || (typeof Q !== 'undefined' && Q.get('procbody'))) return null;
  V3.cmodel = V3.cmodel || {};
  if (V3.cmodel[ci] !== undefined) return V3.cmodel[ci];
  if (CHAR_MODEL.pack && typeof castUnpack === 'function') castUnpack(CHAR_MODEL);   // 圧縮してあるデータを最初の1回だけもどす（js/06m-unpack.js）
  const d = CHAR_MODEL.m['c' + ci];
  if (!d) return (V3.cmodel[ci] = null);
  if (d.ref) return (V3.cmodel[ci] = charModel(+d.ref.slice(1)));   // 同じ形の人（ジャージは男女の2種類）は形を共有
  const raw = castRaw;
  const slots = Object.keys(d.s), parts = slots.map(k => ({ limb:d.s[k].limb?raw(d.s[k].limb):null,p: new Int16Array(raw(d.s[k].p).buffer), n: new Int8Array(raw(d.s[k].n).buffer), i: new Uint16Array(raw(d.s[k].i).buffer), a: d.s[k].a ? raw(d.s[k].a) : null }));
  const nv = parts.reduce((a, q) => a + q.p.length / 3, 0), ni = parts.reduce((a, q) => a + q.i.length, 0), A = d.sho + 0.005;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), sj = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), idx = new Uint32Array(ni), slot = new Uint8Array(nv), ao = new Float32Array(nv).fill(1);
  const W = new Float32Array(9), W2 = new Float32Array(9 + JH_BONES.length), JS = jsmOn(), BK = bulkOn();
  // 太くする：肩の置き場を外へ shoK 倍（makeUnit）。腕の形も同じだけ外へ
  const shoJ = typeof jointShoulder === 'function' ? jointShoulder(d, ci) : d.sho, shoK = BK ? bulkK(1.5).z : 1, dA = shoJ * (shoK - 1);
  const bulk = (v, Wt) => {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], sd = z >= 0 ? 1 : -1, K = bulkK(y);
    const wA = Wt[1] + Wt[2] + Wt[3] + Wt[4], wL = Wt[5] + Wt[6] + Wt[7] + Wt[8], w0 = Math.max(0, 1 - wA - wL);
    const ar = sd * A, lr = sd * 0.1;   // 腕・脚の軸の横の位置
    const dx = w0 * x * (K.x - 1) + wA * x * (BULK.ka - 1) + wL * x * (BULK.kl - 1);
    const dz = w0 * z * (K.z - 1) + wA * (sd * dA + (z - ar) * (BULK.ka - 1)) + wL * (z - lr) * (BULK.kl - 1);
    pos[v * 3] = x + dx; pos[v * 3 + 2] = z + dz;
    // 法線：胴は横に引きのばした分だけ横向きを弱める
    const nx = nor[v * 3] / (1 + w0 * (K.x - 1)), ny = nor[v * 3 + 1], nz = nor[v * 3 + 2] / (1 + w0 * (K.z - 1)), l = Math.hypot(nx, ny, nz) || 1;
    nor[v * 3] = nx / l; nor[v * 3 + 1] = ny / l; nor[v * 3 + 2] = nz / l;
  };
  let v0 = 0, i0 = 0;
  parts.forEach((q, si) => {
    const n = q.p.length / 3, sn = slots[si];
    for (let k = 0; k < n * 3; k++) { pos[v0 * 3 + k] = q.p[k] / CHAR_MODEL.q; nor[v0 * 3 + k] = q.n[k] / 127; }
    if (q.a) for (let k = 0; k < n; k++) ao[v0 + k] = CH_AO0 + (1 - CH_AO0) * q.a[k] / 255;   // くぼみの陰（Blender で焼いた）
    // 離れた部品ごとに：すそより下の小さい部品は、まん中が手の所なら丸ごと腕、ちがえば丸ごと腕でない（ももの拳銃入れが腕と一緒に上がらない）
    const par = new Int32Array(n).map((_, i) => i), root = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let k = 0; k < q.i.length; k += 3) for (const [a, b] of [[q.i[k], q.i[k + 1]], [q.i[k + 1], q.i[k + 2]]]) { const ra = root(a), rb = root(b); if (ra !== rb) par[ra] = rb; }
    const acc = new Map();
    for (let i = 0; i < n; i++) { const r = root(i); let s = acc.get(r); if (!s) acc.set(r, s = [0, 0, 0, 0]); s[0]++; s[1] += q.p[i * 3]; s[2] += q.p[i * 3 + 1]; s[3] += q.p[i * 3 + 2]; }
    const carm = new Map();
    for (const [r, [c, sx, sy, sz]] of acc) { const Q8 = CHAR_MODEL.q * c, cx = sx / Q8, cy = sy / Q8, cz = sz / Q8; if (c < 2000 && cy < 0.97) carm.set(r, Math.hypot(cx, Math.abs(cz) - A) < 0.072 ? 1 : 0); }
    for (let i = 0; i < n; i++) {
      const v = v0 + i, a = carm.get(root(i));
      charW(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], A, q.limb?.[i] ? q.limb[i]-1 : (a === undefined ? null : a), sn, W);
      const WW = JS ? (jointSmooth(W, W2, pos[v * 3], pos[v * 3 + 1]), W2) : W;
      if (BK) bulk(v, W);
      const top = [...WW.keys()].sort((a, b) => WW[b] - WW[a]).slice(0, 4), s = top.reduce((a, b) => a + WW[b], 0) || 1;
      top.forEach((b, k) => { sj[v * 4 + k] = b; sw[v * 4 + k] = WW[b] / s; });
    }
    for (let k = 0; k < q.i.length; k++) idx[i0 + k] = q.i[k] + v0;
    slot.fill(si, v0, v0 + n); v0 += n; i0 += q.i.length;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  inkNormals(geo);   // 輪郭線の向き（onorm）
  const out = { slots, slot, ao, nv, sho: d.sho, shoK, col: d.c, attrs: { position: geo.attributes.position, normal: geo.attributes.normal, onorm: geo.attributes.onorm,
    skinIndex: new THREE.Uint16BufferAttribute(sj, 4), skinWeight: new THREE.BufferAttribute(sw, 4) }, index: new THREE.BufferAttribute(idx, 1) };
  return (V3.cmodel[ci] = out);
}
// 隊員ごとの色の形（服は設定画の色を昼の光に合わせて暗く。腕章とワッペン TEAM は部隊色、肌 SK はその人の肌）。頂点の位置などは同じ人で共有
function charGeo(ci, team, skin) {
  const CM = charModel(ci); if (!CM) return null;
  const key = ci + '|' + team + '|' + skin;
  V3.cgeo = V3.cgeo || new Map();
  let geo = V3.cgeo.get(key);
  if (!geo) {
    geo = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(CM.attrs)) geo.setAttribute(k, a);
    geo.setIndex(CM.index);
    if (CHAR_MODEL.uniform && !CHAR_MODEL.m["c"+ci].h) {   // ジャージ：頭は glb の頭をのせるので、えりより上の首の肌は描かない（glb の首とかさならない）
      const ix = CM.index.array, P = CM.attrs.position.array, sk = CM.slots.indexOf('SK'), out = [];
      for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; if (CM.slot[a] === sk && P[a * 3 + 1] > HEAD_CUT - 0.02 && P[b * 3 + 1] > HEAD_CUT - 0.02 && P[c * 3 + 1] > HEAD_CUT - 0.02) continue; out.push(a, b, c); }
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1));
    }
    // 2026-12-21「服装を前のものにして」：CHAR_MODEL.prev＝作り直す前（12/21 昼）の隊服の体。上着は部隊色・えりと切りかえは部隊の暗い色・線は白（12/17 版の塗り方）
    const PV=CHAR_MODEL.prev, TT=TEAMS[team], dk=PV&&new THREE.Color(TT.ink).lerp(new THREE.Color('#1d1f25'),.45);
    const tc=CM.slots.map(sn=>{
      if(sn==='TEAM')return new THREE.Color(SQUAD_COLORS[team]||TEAMS[team].col);
      if(PV&&(sn==='JK'||sn==='COAT'))return new THREE.Color(SQUAD_COLORS[team]||TT.col).multiplyScalar(.9);
      if(PV&&(sn==='COAT2'||sn==='JK2'||sn==='RIB'||sn==='COL'))return dk.clone();
      if(PV&&(sn==='LN'||sn==='ZIP'))return new THREE.Color('#ecebe6');
      if(sn==='SK')return new THREE.Color(skin);
      return new THREE.Color(CM.col[sn]||'#303137').multiplyScalar(.89);
    });
    const col = new Float32Array(CM.nv * 3);
    const finish=new Float32Array(CM.nv*4);
    const table=CM.slots.map(sn=>FINISH[CAST_SURFACE[sn]||'cloth']);
    for(let i=0;i<CM.nv;i++) finish.set(table[CM.slot[i]],i*4);
    geo.setAttribute('finish',new THREE.BufferAttribute(finish,4));
    for (let i = 0; i < CM.nv; i++) { const c = tc[CM.slot[i]], a = CM.ao[i]; col[i * 3] = c.r * a; col[i * 3 + 1] = c.g * a; col[i * 3 + 2] = c.b * a; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.0, 0), 1.5);   // 腕を上げても入る大きさ（曲げた形で見えなくならない）
    if (CHAR_MODEL.uniform==='squad'&&!PV) {fitUniform(geo,CM,team,ci);tailorSuit(geo,CM,ci);}
    geo.shared = true; V3.cgeo.set(key, geo);
  }
  return geo;
}// 頭（Blender で作った顔・髪・耳・首・めがね・ゴーグル。頭の中心が原点）→ { main：輪郭線をつける形, face：顔に貼った目・まゆ・口（輪郭線なし） }
//  顔の肌 SK は、頭の形（headGeo）と同じアニメ風の向きにする（顔はむらなく明るく、横から光が来たときだけほおに縦の陰）
const CH_FACE = new Set(['EW', 'IR', 'IS', 'PU', 'HL', 'LS', 'BR', 'NO', 'MO']);
function charHead(ci, skin) {
  const CM = charModel(ci), d = CM && CHAR_MODEL.m['c' + ci].h; if (!d) return null;
  const key = ci + '|' + skin; V3.chead = V3.chead || new Map();
  if (V3.chead.has(key)) return V3.chead.get(key);
  const raw = castRaw;
  const build = face => {
    const ks = Object.keys(d.s).filter(k => face === 'skin' ? k === 'SK' : face ? CH_FACE.has(k) : !CH_FACE.has(k) && k !== 'SK'), pos = [], nor = [], col = [], idx = [], finish = [], ink = []; let v0 = 0;
    for (const k of ks) {
      const p = new Int16Array(raw(d.s[k].p).buffer), n = new Int8Array(raw(d.s[k].n).buffer), ix = new Uint16Array(raw(d.s[k].i).buffer), nv = p.length / 3, av = face !== true && d.s[k].a ? raw(d.s[k].a) : null, ak = k === 'SK' ? 0.76 : CH_AO0;   // くぼみの陰（顔の肌は浅く）
      const c = new THREE.Color(k === 'SK' || k === 'SK2' ? skin : d.c[k] || '#808080');
      for (let i = 0; i < nv; i++) {
        let x = p[i * 3] / CHAR_MODEL.q, y = p[i * 3 + 1] / CHAR_MODEL.q, z = p[i * 3 + 2] / CHAR_MODEL.q;
        if(k==='SK2'&&y<-.067){x*=.73;z*=.78;y=Math.max(y,-.211);}


        if(k==='SK'&&CAST[ci].brow){
          z*=1-.093*CW_SS(.058,-.081,y);
          x-=.003*CW_SS(-.044,-.085,y);
        }
        if(k==='SK'&&CAST[ci].sx==='f'){
          z*=1-.037*CW_SS(-.034,-.095,y);
        }
        if(ci===14){
          if(k==='GOC'||k==='LENS'){x+=.049; y-=.039;z*=1.14;}
          if(k==='GOG'){x+=.05*CW_SS(-.08,.092,x);z*=1.28;y-=.034;}
        }
        if(ci===7&&(k==='TIE'||k==='HR'&&x<-.116)){
          const tail=CW_SS(-.116,-.19,x);
          z-=tail*(.072+.134*CW_SS(.143,-.23,y));
        }
        if(k==='HR'){
          const edge=CW_SS(.102,.157,Math.abs(z));
          if([0,3,11,14].includes(ci)){
            y+=.024*edge*CW_SS(.02,-.095,y);
            z*=1-.082*edge;
            if(x>.10)z+=.018*CW_SS(.114,.143,x)*CW_SS(-.022,.061,y);
          }
          if(ci===3&&x>.13)y+=.021*CW_SS(.13,.155,x)*CW_SS(.07,-.03,y);
          if(ci===1||ci===5)z+=.012*CW_SS(.086,.16,y);
          if(ci===2)z*=1-.073*edge;
          if(ci===0||ci===3){
            const fore=CW_SS(.105,.159,x)*CW_SS(-.056,.005,y);
            z-=.019*fore*CW_SS(-.036,.024,z);
            y+=.009*CW_SS(.105,.15,x)*CW_SS(.042,-.024,y);
          }
          if(ci===1||ci===5){
            z*=1-.092*CW_SS(.048,-.029,y);
            z+=.016*CW_SS(.122,.18,y);
          }
        }
        pos.push(x,y,z);
        if (k === 'SK' && !CHAR_MODEL.faceV2) { const ny = y + 0.05, l = Math.hypot(x + 0.012, ny > 0 ? ny : ny * 0.35, z * 1.25) || 1; nor.push((x + 0.012) / l, (ny > 0 ? ny : ny * 0.35) / l, z * 1.25 / l); }
        else nor.push(n[i * 3] / 127, n[i * 3 + 1] / 127, n[i * 3 + 2] / 127);
        const a = av ? ak + (1 - ak) * av[i] / 255 : 1;
        // 前髪の面に沿う反射帯。顔は目の下と鼻にほんの少し血色を置く。
        finish.push(...FINISH[CAST_SURFACE[k]||'paint']);
        ink.push(k==='GLF'?.3:k==='HR'?.52:.87);
        const sheen=k==='HR'?.015*Math.max(0,n[i*3+1]/127):0;
        const warm=k==='SK'&&x>.035?Math.exp(-(((y+.045)/.019)**2+((Math.abs(z)-.061)/.029)**2))*(CAST[ci].sx==='f'?.051:.023):0;
        col.push((c.r+warm+sheen*.77)*a,(c.g-warm*.46+sheen*.85)*a,(c.b-warm*.28+sheen)*a);
      }
      for (let i = 0; i < ix.length; i++) idx.push(ix[i] + v0);
      v0 += nv;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('finish',new THREE.Float32BufferAttribute(finish,4));
    if(face!==true)g.setAttribute('inkk',new THREE.Float32BufferAttribute(ink,1));
    g.setIndex(idx); g.shared = true;
    return face === true ? g : inkNormals(g);
  };
  const out = { main: build(false), skin: d.s.SK ? build('skin') : null };   // skin：顔の肌（浅い陰の段で塗る）。CHAR_MODEL.slimHead では頭の肌のデータがない（顔は 06v-vanguard.js）
  V3.chead.set(key, out); return out;
}
// 朱01の顔にのせる、その人の髪と小物（首 SK2・肌・顔の絵はのぞく）。朱01の頭はもとの頭より小さいので縮める（つむじのあたりを中心に）
const HAIR_FIT = [0.93, 0.9, 0.94];
function charHairGeo(ci) {
  V3.chair = V3.chair || {};
  if (V3.chair[ci]) return V3.chair[ci];
  const g = charHead(ci, '#f7d6bd').main.clone();
  const P = g.attributes.position, F = g.attributes.finish, keep = [];
  // 首（SK2）は肌の仕上げ（FINISH.skin の粗さ .74）なので外す
  const ix = g.index.array;
  for (let t = 0; t < ix.length; t += 3) { const a = ix[t]; if (Math.abs(F.getY(a) - FINISH.skin[1]) < .005 && Math.abs(F.getZ(a) - FINISH.skin[2]) < .005) continue; keep.push(ix[t], ix[t + 1], ix[t + 2]); }
  g.setIndex(keep);
  for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) * HAIR_FIT[0], (P.getY(i) - 0.02) * HAIR_FIT[1] + 0.02, P.getZ(i) * HAIR_FIT[2]);
  g.computeBoundingSphere(); g.shared = true;
  return (V3.chair[ci] = g);
}
// 設定画から作った3D（glb）を Blender で手直しした体（CAST 1,2,4,5,7,10〜13。頭までひとつの形に絵をはる）。?glb=0 で前の体
//  元のない 0,3,6,8,9,14,15 は GLB_ALT（下）で体を借りて色をぬりかえる
//  骨の重みは Blender で決めたもの（glb_chars.py）。最後の nb 個の頂点は左の二の腕の腕章（部隊色にぬる）
function glbBody(ci) {
  if (typeof GLB_MODEL === 'undefined' || (typeof Q !== 'undefined' && Q.get('glb') === '0')) return null;
  V3.gbody = V3.gbody || {};
  if (V3.gbody[ci] !== undefined) return V3.gbody[ci];
  const d = GLB_MODEL.m['c' + ci];
  if (!d) {
    const A = GLB_ALT[ci], S = A && glbBody(A.src);
    return (V3.gbody[ci] = S ? Object.assign({}, S, { tex: glbRecolor(ci, S, A) }) : null);
  }
  const raw = b64 => { const s = atob(b64), u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8; };
  const p = new Int16Array(raw(d.p).buffer), n = new Int8Array(raw(d.n).buffer), uv = new Uint16Array(raw(d.uv).buffer), j = raw(d.j), w = raw(d.w);
  const ix = d.i32 ? new Uint32Array(raw(d.i).buffer) : new Uint16Array(raw(d.i).buffer), nv = p.length / 3, q = GLB_MODEL.q;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), tuv = new Float32Array(nv * 2), sj = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  for (let i = 0; i < nv * 3; i++) { pos[i] = p[i] / q; nor[i] = n[i] / 127; }
  for (let i = 0; i < nv * 2; i++) tuv[i] = uv[i] / 65535;
  for (let i = 0; i < nv * 4; i++) { sj[i] = j[i]; sw[i] = w[i] / 255; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(tuv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sj, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.setIndex(new THREE.BufferAttribute(ix, 1));
  inkNormals(geo);
  // 絵（JPEG を埋めこんだもの）。元の glb ごとに1枚（d.t 番目）を、同じ glb の人で使い回す
  const ti = d.t || 0; V3.gtexs = V3.gtexs || [];
  if (!V3.gtexs[ti]) {
    const im = new Image(), tx = V3.gtexs[ti] = new THREE.Texture(im); tx.anisotropy = 4;
    im.onload = () => { tx.needsUpdate = true; }; im.src = GLB_MODEL.texs ? GLB_MODEL.texs[ti] : GLB_MODEL.tex;
  }
  return (V3.gbody[ci] = { geo, nv, nb: d.nb || 0, sho: d.sho, hz: d.hz || 0.1, tex: V3.gtexs[ti] });
}
// 3D の元（glb）がない人：体つきの近い glb の人を借りて、髪・上着・ズボン・くつの色を設定画の色にぬりかえる。
//  絵は読みこむときに作る（ファイルは増えない）。部位：hair 頭・top 上着（腕もふくむ）・pants ズボン・boot くつ。
//  元の色は部位の中でいちばん多い色を自動で測り、それに近い所だけを、明るさの差（陰）を残して目あての色にする。
//  y：部位の境の高さ [首, 上着のすそ, くつの上]（なければ GLB_ALT_Y）。long：長い髪（肩より下の髪も髪としてぬる）
const GLB_ALT_Y = [1.58, 0.92, 0.3];
const GLB_ALT = {
  0: { src: 1, r: { hair: '#1b1a20', top: '#3e5236', pants: '#2c2c31', boot: '#cfccc2' } },   // 黒いとがった髪の少年 ← 灰茶の髪の少年
  3: { src: 12, r: { top: ['#6d7783', '#f0eee6'], 'top#2': '#3b4252', pants: '#262c3a' } },   // 黒いボブ ← 黒いショート（白い前身ごろと灰のそで）
  6: { src: 4, long: 1, r: { hair: '#3a2a22', top: '#7e7457' } },                              // 長い三つ編み ← 黒髪の女
  8: { src: 11, r: { top: ['#2f3b56', '#f4f2e6'], pants: '#2a3247' } },                                  // 四角いめがね ← 結んだ髪
  9: { src: 10, r: { hair: '#4a3222', top: '#2c2d32', pants: '#283049' } },                  // 茶色のはねた髪（狙撃）← ゴーグルの男
  14: { src: 12, r: { hair: '#5b3b26', top: ['#2c3549', '#f0eee6'], 'top#2': '#232a3a', boot: '#3e352d' } },   // 茶色のショート ← 黒いショート
  15: { src: 2, r: { hair: '#22212a', top: ['#3a3d42', '#6e5e57'], pants: '#2b2d32' } },     // 目に緑のゴーグル ← 茶色の短髪（茶色のベスト）
};
function glbRecolor(ci, S, A) {
  const N = 1024, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const tx = new THREE.CanvasTexture(cv); tx.anisotropy = 4;
  const src = S.tex.image, go = () => { glbPaint(cv, src, S, A); tx.needsUpdate = true; if (Q.get('rctex') === String(ci)) glbRcShow(cv); };
  if (src.complete && src.naturalWidth) go(); else src.addEventListener('load', go);
  return tx;
}
function glbPaint(cv, src, S, A) {
  const N = cv.width, ctx = cv.getContext('2d');
  ctx.drawImage(src, 0, 0, N, N);
  // 部位の地図：三角形を絵の上の位置（uv）にぬる。すき間のにじみを防ぐため、ふちも太めの線でぬる
  const mk = document.createElement('canvas'); mk.width = mk.height = N;
  const mx = mk.getContext('2d'), g = S.geo, P = g.attributes.position.array, U = g.attributes.uv.array, J = g.attributes.skinIndex.array, W = g.attributes.skinWeight.array, NR = g.attributes.normal.array, ix = g.index.array;
  const [yN, yW, yB] = A.y || GLB_ALT_Y, nvb = S.nv - S.nb;
  const part = v => {   // 1 頭・2 上着・3 ズボン・4 くつ
    let bi = 0, bw = -1; for (let k = 0; k < 4; k++) if (W[v * 4 + k] > bw) { bw = W[v * 4 + k]; bi = J[v * 4 + k]; }
    const y = P[v * 3 + 1];
    if (bi >= 1 && bi <= 4) return 2;
    if (bi >= 5) return y < yB ? 4 : 3;
    if (y >= yN && y < (A.yf || 1.81) && NR[v * 3] > 0.3) return 5;   // 顔（前を向いた所）はさわらない
    return y >= yN ? 1 : y >= yW ? 2 : 3;
  };
  // 部位ごとに別にぬって、ふちのぼかしが混ざっても部位をまちがえないよう、いちばん濃くぬられた部位にする
  const tri = [[], [], [], [], [], []];
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t], b = ix[t + 1], c = ix[t + 2];
    if (a >= nvb || b >= nvb || c >= nvb) continue;   // 腕章
    const pa = part(a), pb = part(b), pc = part(c);
    tri[pa === pb || pa === pc ? pa : pb === pc ? pb : pa].push(a, b, c);
  }
  const CL = new Uint8Array(N * N), BA = new Uint8Array(N * N);
  mx.lineWidth = 4; mx.lineJoin = 'round'; mx.fillStyle = mx.strokeStyle = '#fff';
  for (let k = 1; k <= 5; k++) {
    mx.clearRect(0, 0, N, N); mx.beginPath();
    const L = tri[k];
    for (let t = 0; t < L.length; t += 3) {
      const a = L[t], b = L[t + 1], c = L[t + 2];
      mx.moveTo(U[a * 2] * N, (1 - U[a * 2 + 1]) * N); mx.lineTo(U[b * 2] * N, (1 - U[b * 2 + 1]) * N); mx.lineTo(U[c * 2] * N, (1 - U[c * 2 + 1]) * N); mx.closePath();
    }
    mx.fill(); mx.stroke();
    const M = mx.getImageData(0, 0, N, N).data;
    for (let p = 0; p < N * N; p++) { const al = M[p * 4 + 3]; if (al > BA[p] || (al === 255 && al >= BA[p])) { BA[p] = al; CL[p] = k; } }
  }
  const im = ctx.getImageData(0, 0, N, N), D = im.data, D0 = D.slice();   // 測るのはいつも元の絵（D0）で
  const cls = i => CL[i >> 2];
  const isSkin = (r, gg, b) => r > gg && gg > b && r - b > 0.1 && r - b < 0.45 && r > 0.35 && (r - gg) < 0.25;
  const PART = { hair: 1, top: 2, pants: 3, boot: 4 }, dbg = Q.get('rcmask') === '1';
  for (const [nm, rv] of Object.entries(A.r)) {
    const [hex, from] = Array.isArray(rv) ? rv : [rv];   // ['目あての色', '元の色']：元の色を決めて指定するとき
    const k = PART[nm.split('#')[0]], inK = c => c === k || (k === 1 && A.long && c === 2);   // 'top#2' のように同じ部位に2つめの決まり
    const skinT = k === 1 ? () => false : isSkin;   // 頭は顔を形で外してあるので、明るい茶色の髪を肌とまちがえない
    // 元の色：部位の中の色を 16 段に分けて数え、いちばん多い所の平均（肌と白いものは数えない）
    const H = new Float32Array(4096 * 4);
    for (let i = 0; i < D.length; i += 4) {
      if (!inK(cls(i))) continue;
      const r = D0[i] / 255, gg = D0[i + 1] / 255, b = D0[i + 2] / 255;
      if (skinT(r, gg, b) || r + gg + b > 2.5) continue;
      if (k === 1 && A.long && cls(i) === 2 && (r + gg + b) / 3 > 0.3) continue;
      const q = (D0[i] >> 4) * 256 + (D0[i + 1] >> 4) * 16 + (D0[i + 2] >> 4);
      H[q * 4] += r; H[q * 4 + 1] += gg; H[q * 4 + 2] += b; H[q * 4 + 3]++;
    }
    let best = 0; for (let q = 1; q < 4096; q++) if (H[q * 4 + 3] > H[best * 4 + 3]) best = q;
    if (Q.get('rcdbg') === '2') {   // 部位の中の多い色（肌もふくめて）上から8つ
      const H2 = new Map(); for (let i = 0; i < D.length; i += 4) { if (!inK(cls(i))) continue; const q = (D0[i] >> 4) * 256 + (D0[i + 1] >> 4) * 16 + (D0[i + 2] >> 4); H2.set(q, (H2.get(q) || 0) + 1); }
      console.log('RC2', nm, [...H2].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([q, n]) => '#' + ((q >> 8) * 17).toString(16).padStart(2, '0') + (((q >> 4) & 15) * 17).toString(16).padStart(2, '0') + ((q & 15) * 17).toString(16).padStart(2, '0') + ':' + n).join(' '));
    }
    const n0 = H[best * 4 + 3] || 1, FC = from && new THREE.Color(from);
    const rr = FC ? FC.r : H[best * 4] / n0, rg = FC ? FC.g : H[best * 4 + 1] / n0, rb = FC ? FC.b : H[best * 4 + 2] / n0, rL = (rr + rg + rb) / 3;
    const T = new THREE.Color(hex), tL = (T.r + T.g + T.b) / 3;
    if (Q.get('rcdbg')) console.log('RC', nm, 'ref', [rr, rg, rb].map(v => v.toFixed(2)).join(','), 'n', n0);
    for (let i = 0; i < D.length; i += 4) {
      if (!inK(cls(i)) && !(k === 1 && cls(i) === 5)) continue;   // 顔の前にたれた前髪も（色が近い所だけ）
      const r = D0[i] / 255, gg = D0[i + 1] / 255, b = D0[i + 2] / 255, L = (r + gg + b) / 3;
      if (skinT(r, gg, b)) continue;
      // 元の色との近さ：色み（明るさを引いた残り）と明るさ（陰の分は広めにみる）
      const dc = Math.hypot(r - L - (rr - rL), gg - L - (rg - rL), b - L - (rb - rL)), dl = Math.abs(L - rL);
      const w = clamp(1.7 - dc / (0.05 + 0.05 * rL) - dl / (cls(i) === 5 ? 0.1 : 0.3), 0, 1); if (w <= 0) continue;   // 顔の所は明るさもせまく（目の線をぬらない）
      const f = clamp(Math.pow((L + 0.06) / (rL + 0.06), tL > rL + 0.15 ? 0.6 : 0.85), 0.25, 2.4);
      const o = dbg ? [1, 0, k / 4] : [T.r * f, T.g * f, T.b * f];
      D[i] = (r + (o[0] - r) * w) * 255; D[i + 1] = (gg + (o[1] - gg) * w) * 255; D[i + 2] = (b + (o[2] - b) * w) * 255;
    }
  }
  // 絵のすき間（どの三角形にもかからない所）へ、となりの色をのばす。遠くで絵が縮んだとき、元の色が縫い目に出ないように
  let on = new Uint8Array(N * N); for (let p = 0; p < N * N; p++) on[p] = BA[p] > 0 ? 1 : 0;
  for (let it = 0; it < 8; it++) {
    const nx = on.slice();
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      const p = y * N + x; if (on[p]) continue;
      const q = on[p - 1] ? p - 1 : on[p + 1] ? p + 1 : on[p - N] ? p - N : on[p + N] ? p + N : -1;
      if (q < 0) continue;
      D[p * 4] = D[q * 4]; D[p * 4 + 1] = D[q * 4 + 1]; D[p * 4 + 2] = D[q * 4 + 2]; nx[p] = 1;
    }
    on = nx;
  }
  ctx.putImageData(im, 0, 0);
}
function glbRcShow(cv) {   // 確認用 ?rctex=番号：ぬりかえた絵を画面に出す
  const im = new Image(); im.src = cv.toDataURL(); im.style.cssText = 'position:fixed;left:0;top:0;width:100vh;height:100vh;z-index:99999;background:#888';
  document.body.appendChild(im);
}
// 部隊ごとの形（腕章の頂点の色だけちがう。ほかは白＝絵の色のまま）
function glbGeo(ci, team) {
  const GB = glbBody(ci); if (!GB) return null;
  const key = 'g' + ci + '|' + team; V3.cgeo = V3.cgeo || new Map();
  let geo = V3.cgeo.get(key);
  if (!geo) {
    geo = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(GB.geo.attributes)) geo.setAttribute(k, a);
    geo.setIndex(GB.geo.index);
    const col = new Float32Array(GB.nv * 3).fill(1), tc = new THREE.Color(TEAMS[team].col).multiplyScalar(1.25);
    for (let i = GB.nv - GB.nb; i < GB.nv; i++) { col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.0, 0), 1.5);
    geo.shared = true; V3.cgeo.set(key, geo);
  }
  return geo;
}
// 部隊のジャージ（CHAR_MODEL.uniform）のときは、glb から首より上（顔・髪）だけを切り出して頭にする。体はジャージ（charGeo）
//  HEAD_CUT より上の三角形と、うしろへたれた長い髪（肩より上で背中より外、腕に重みのない所）。頭の中心 y 1.76 を原点に
const HEAD_CUT = 1.6;
function jerseyOn() { return typeof CHAR_MODEL !== 'undefined' && CHAR_MODEL.uniform && !(typeof Q !== 'undefined' && Q.get('glbbody') === '1'); }
function glbHeadGeo(ci) {
  V3.ghead = V3.ghead || {};
  if (V3.ghead[ci] !== undefined) return V3.ghead[ci];
  const GB = glbBody(ci); if (!GB) return (V3.ghead[ci] = null);
  const g = GB.geo, P = g.attributes.position.array, J = g.attributes.skinIndex.array, Wt = g.attributes.skinWeight.array, ix = g.index.array;
  const torsoOnly = i => { let w = 0; for (let k = 0; k < 4; k++) if (J[i * 4 + k] === 0) w += Wt[i * 4 + k]; return w > 0.97; };
  // 元の服のえり：あごより下で首より外（前と横。うしろは背中より外にたれた髪を残す）
  const collar = i => { const x = P[i * 3], y = P[i * 3 + 1], r = Math.hypot(x + 0.01, P[i * 3 + 2]); return y < 1.678 && r > 0.072 && (x > -0.116 || (y < 1.647 && x > -0.162)); };
  const keep = i => (P[i * 3 + 1] > HEAD_CUT && !collar(i)) || (P[i * 3 + 1] > 1.36 && P[i * 3] < -0.17 && Math.abs(P[i*3+2])<.195 && torsoOnly(i));
  const map = new Int32Array(GB.nv).fill(-1), idx = []; let n = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t], b = ix[t + 1], c = ix[t + 2];
    if (!(keep(a) && keep(b) && keep(c))) continue;
    for (const v of [a, b, c]) { if (map[v] < 0) map[v] = n++; idx.push(map[v]); }
  }
  const geo = new THREE.BufferGeometry();
  for (const [nm, sz] of [['position', 3], ['normal', 3], ['uv', 2], ['onorm', 3]]) {
    const src = g.attributes[nm]; if (!src) continue;
    const arr = new Float32Array(n * sz);
    for (let v = 0; v < GB.nv; v++) if (map[v] >= 0) for (let k = 0; k < sz; k++) arr[map[v] * sz + k] = src.array[v * sz + k];
    if (nm === 'position') for (let v = 0; v < n; v++) arr[v * 3 + 1] -= 1.76;
    geo.setAttribute(nm, new THREE.BufferAttribute(arr, sz));
  }
  geo.setIndex(idx); geo.computeBoundingSphere(); geo.shared = true;
  return (V3.ghead[ci] = geo);
}
// 顔の肌・glb の体の陰の段（浅い）
function gradFace() {
  if (!V3.gradFace) { V3.gradFace = new THREE.DataTexture(new Uint8Array([172, 172, 172, 255, 224, 224, 224, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat); V3.gradFace.minFilter = V3.gradFace.magFilter = THREE.NearestFilter; V3.gradFace.needsUpdate = true; }
  return V3.gradFace;
}
// 骨を作って体につける：胴（体に固定）・腕（肩の置き場→二の腕→前腕）・脚（またの置き場→もも→すね）
function makeSkin(geo, body, shoZ, GB) {
  const B = {}, bone = (parent, x, y, z) => { const b = new THREE.Bone(); b.position.set(x, y, z); parent.add(b); return b; };
  B.torso = bone(body, 0, 0, 0);
  const hz = GB ? GB.hz : 0.1;   // 脚のつけねの横の位置
  for (const [s, z] of [['r', shoZ], ['l', -shoZ]]) {
    B[s + 'armR'] = bone(body, 0, 1.5, z); B[s + 'armU'] = bone(B[s + 'armR'], 0, 0, 0); B[s + 'armF'] = bone(B[s + 'armU'], 0, -SK_L1, 0);
    B[s + 'legR'] = bone(body, 0, 0.86, s === 'r' ? hz : -hz); B[s + 'legU'] = bone(B[s + 'legR'], 0, 0, 0); B[s + 'legS'] = bone(B[s + 'legU'], 0, -0.41, 0);
    // 補助の骨（となり2本のまん中の向き。skinHalf が毎コマ決める）
    B[s + 'shoH'] = bone(body, 0, 1.5, z); B[s + 'elbH'] = bone(B[s + 'armU'], 0, -SK_L1, 0);
    B[s + 'hipH'] = bone(body, 0, 0.86, s === 'r' ? hz : -hz); B[s + 'kneH'] = bone(B[s + 'legU'], 0, -0.41, 0);
  }
  const list = CHAR_MODEL.bones.concat(JH_BONES).map(n => B[n]);
  // glb の体：絵をはる。絵には陰が少し入っているので、陰の段は浅く（顔と同じ段）。破れ目の内側も見えるよう両面
  const mat = GB ? new THREE.MeshToonMaterial({ color: 0xbdbdbd, map: GB.tex, vertexColors: true, gradientMap: gradFace(), skinning: true, side: THREE.DoubleSide })
    : castMaterial('body',{skinning:true});
  if(GB)squadLight(mat);
  const skin = new THREE.SkinnedMesh(geo, mat); skin.castShadow = true;
  if (!V3.ink2s) {   // 輪郭線（骨で曲げる版）
    V3.ink2s = new THREE.MeshBasicMaterial({ color: 0x141317, side: THREE.BackSide, skinning: true }); V3.ink2s.shared = true;
    V3.ink2s.onBeforeCompile = V3.ink2.onBeforeCompile;
  }
  const ink = new THREE.SkinnedMesh(geo, V3.ink2s);
  body.add(skin, ink);
  body.updateMatrixWorld(true);
  const sk = new THREE.Skeleton(list);
  skin.bind(sk, skin.matrixWorld); ink.bind(sk, ink.matrixWorld);
  return { skin, bones: B, mat };
}
// 歩き・走りの1コマの姿勢（右側）：人の記録 GAIT_MC（06g-gait.js）を周期 p で読み、歩き⇔走り runW・走り⇔全力 spr でまぜる
//  aw：歩きのふりの大きさ（ゆっくりは小さく）、gm：0 止まる〜1 動く、cape：外套の中は腕を小さく。返す角度はラジアン、lift は両足が浮く高さ（m）
//  全力は記録（秒速3.5m）を大きくする：ももを前へ大きく・ひざを深くたたむ・腕を大きくふってひじを曲げる・前傾を深く（短距離走の形）
function gmcAt(tab, p) {
  const n = tab.length, x = (((p % 1) + 1) % 1) * n, i = Math.floor(x), t = x - i;
  const a = tab[(i - 1 + n) % n], b = tab[i % n], c = tab[(i + 1) % n], d = tab[(i + 2) % n];
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}
function gaitFreq(sp) {   // 1秒あたりの周期（1周期に2歩）：歩き 1.3m/秒で 0.89（記録どおり）・走り 3.5m/秒で 1.34・全力 10.5m/秒で約2.3（足音も 07c-sound.js でこれに合わせる）
  const rr = clamp((sp - 2.2) / 1.3, 0, 1), runW = rr * rr * (3 - 2 * rr);
  return (0.55 + 0.26 * Math.min(sp, 2.6)) * (1 - runW) + (1.34 + 0.137 * Math.max(0, sp - 3.5)) * runW;
}
const GAIT_STAND = { th: 0, ph: 2, kn: 4, az: 1, ax: 0, fl: 0.025, pyaw: 0, cyaw: 0, lean: 0, fc: 0 };
function gaitPose(p, runW, spr, aw, gm, cape) {
  const W = GAIT_MC.walk, R = GAIT_MC.run, v = {};
  for (const k of ['th', 'ph', 'kn', 'az', 'ax', 'fl', 'pyaw', 'cyaw', 'lean', 'fc']) {
    let w = gmcAt(W[k], p), r = gmcAt(R[k], p);
    if (k === 'th' || k === 'az' || k === 'pyaw' || k === 'cyaw') w *= aw;   // ゆっくり歩くときはふりを小さく
    else if (k === 'kn') w = 4 + (w - 4) * aw;
    if (k === 'th') r = r * (1 + 0.4 * spr) + 4 * spr;
    else if (k === 'kn') r += spr * 0.3 * Math.max(0, r - 30);
    else if (k === 'az') r = r * (1 + 0.45 * spr) - 3 * spr;
    else if (k === 'fl') r += 0.06 * spr;
    else if (k === 'lean') r += 5 * spr;
    else if (k === 'fc') r *= 1 + 0.6 * spr;
    let x = w + (r - w) * runW;
    if (cape && (k === 'az' || k === 'ax')) x *= 0.55; if (cape && k === 'fl') x *= 0.8;
    v[k] = GAIT_STAND[k] + (x - GAIT_STAND[k]) * gm;
  }
  const D = Math.PI / 180;
  return { th: v.th * D, ph: v.ph * D, kn: Math.max(0.03, v.kn * D), az: v.az * D, ax: v.ax * D, fl: clamp(v.fl, 0, 0.6),
    twist: -v.cyaw * D, pelv: -v.pyaw * D, lean: v.lean * D, lift: Math.max(0, v.fc - 0.035) * 0.86 * 0.8 };
}// 毎コマ：腕と脚の置き場（parts.*）の向きを骨へ写し、ひじ・ひざを曲げる。腕の縮み（scale.y）はひじの曲がりにする
//  o.flex[s]：あいた腕のひじの曲げ（腕の長さの割合で 0〜。手の置き場は syncUnit で同じだけ縮める）
//  o.knee[s]：歩く・走るときのひざの曲げ（足を前へ運ぶ間に大きく曲がる）。o.landK：着地のひざのしずみ
//  急に変わるポーズは、骨ごとに少し遅れて追いかけてなめらかに（両手の構え・振りの途中は手と武器がずれるので追いかけない）
function skinSync(u, o, dt) {
  const B = o.bones, P = o.parts, sm = o.sm || (o.sm = new Map());
  const ease = (b, rate) => {   // b の向き・位置を前のコマから rate（1秒あたり）で目あてへ
    const prev = sm.get(b), a = 1 - Math.exp(-rate * Math.min(dt || 0, 0.1));
    if (!prev || !(dt > 0) || dt > 0.25) { sm.set(b, { q: b.quaternion.clone(), p: b.position.clone() }); return; }
    prev.q.slerp(b.quaternion, a); prev.p.lerp(b.position, a);
    b.quaternion.copy(prev.q); b.position.copy(prev.p);
  };
  const armRate = o.armFast ? 0 : 22;
  for (const s of ['r', 'l']) {
    const piv = P[s + 'arm'], R = B[s + 'armR'];
    R.position.copy(piv.position); R.quaternion.copy(piv.quaternion);
    if(o.gripping && piv.scale.y<.99){
      // 両手持ちのひじは下・やや外側へ。手と肩を結ぶ軸を回すので握り位置は保たれる。
      const pole=o.elbowPole||(o.elbowPole=new THREE.Vector3());
      const inv=o.elbowInv||(o.elbowInv=new THREE.Quaternion());
      pole.set(-.32,-1,s==='r'?.45:-.45).applyQuaternion(inv.copy(piv.quaternion).invert());
      const swivel=clamp(Math.atan2(pole.z,-pole.x),-1.26,1.26);
      R.rotateY(swivel*CW_SS(.99,.87,piv.scale.y));
    }
    const d = (SK_L1 + SK_L2) * clamp(piv.scale.y * (1 - (o.flex ? o.flex[s] : 0)), 0.04, 1);
    const ce = clamp((SK_L1 * SK_L1 + SK_L2 * SK_L2 - d * d) / (2 * SK_L1 * SK_L2), -1, 1), ca = clamp((SK_L1 * SK_L1 + d * d - SK_L2 * SK_L2) / (2 * SK_L1 * d), -1, 1);
    B[s + 'armU'].rotation.set(0, 0, -Math.acos(ca)); B[s + 'armF'].rotation.set(0, 0, Math.PI - Math.acos(ce));   // ひじはうしろ（腕の -x）へ出る
    if (armRate) { ease(R, armRate); ease(B[s + 'armU'], armRate); ease(B[s + 'armF'], armRate); }
    else for (const b of [R, B[s + 'armU'], B[s + 'armF']]) sm.delete(b);
    R.scale.setScalar(u.parts[s + 'arm'].lost ? 0.001 : 1);
    const lp = P[s + 'leg'], LR = B[s + 'legR'], rz = lp.rotation.z;
    LR.position.copy(lp.position); LR.quaternion.copy(lp.quaternion);
    let kb = (u.air ? 0.75 : 0.06) + Math.max(0, -rz) * 1.15 + Math.max(0, rz - 0.35) * 0.5;   // うしろへ流れた脚・跳んだときはひざを曲げる
    if (o.kneeOn && o.knee) kb = o.knee[s];   // 歩き・走りの表のひざ
    kb += o.landK || 0;
    B[s + 'legS'].rotation.set(0, 0, -kb);
    ease(LR, 30); ease(B[s + 'legS'], 32);   // 走りの速い動きに遅れない程度に
    LR.scale.setScalar(u.parts[s + 'leg'].lost ? 0.001 : 1);
  }
  skinHalf(B);
}
// 補助の骨：肩は胴と上腕のまん中・ひじは上腕と前腕のまん中（股・ひざも同じ）。骨を直接いじったあと（隊員ビューア）にも呼ぶ
const JH_I = new THREE.Quaternion(), JH_Q = new THREE.Quaternion();
function skinHalf(B) {
  if (!B.rshoH) return;
  for (const s of ['r', 'l']) {
    const R = B[s + 'armR'], LR = B[s + 'legR'];
    B[s + 'shoH'].position.copy(R.position); B[s + 'shoH'].quaternion.copy(JH_I).slerp(JH_Q.copy(R.quaternion).multiply(B[s + 'armU'].quaternion), 0.5);
    B[s + 'elbH'].quaternion.copy(JH_I).slerp(B[s + 'armF'].quaternion, 0.5);
    B[s + 'hipH'].position.copy(LR.position); B[s + 'hipH'].quaternion.copy(JH_I).slerp(JH_Q.copy(LR.quaternion).multiply(B[s + 'legU'].quaternion), 0.5);
    B[s + 'kneH'].quaternion.copy(JH_I).slerp(B[s + 'legS'].quaternion, 0.5);
  }
}
function makeUnit(u) {
  const T = TEAMS[u.team], L = lookOf(u), g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const CHM = charModel(L.ci);   // 設定画のその人の服の体（Blender で作った形）
  const GB0 = CHM && glbBody(L.ci);   // 設定画から作った3D（glb）があればそれ
  const HY = !!(GB0 && jerseyOn());   // 部隊のジャージ：体は CHAR_MODEL のジャージ、頭だけ glb（?glbbody=1 で glb の服のまま）
  const GB = HY ? null : GB0;
  const shoZ = GB ? GB.sho : CHM ? jointShoulder(CHM,L.ci) * (CHM.shoK || 1) : 0.3;   // shoK：体を太くした分だけ肩を外へ（BULK）   // 肩の横の位置（女の人は少しせまい）
  // 色は頂点ごとに持たせ、動く部分ごとに1つの形へまとめる（描く回数を少なく）
  const cel = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: V3.grad2 });
  const mats = [cel];
  // 制服（オリジナルの意匠）：部隊色の上着に、暗い色の肩の切りかえ・立てえり・すそ、白い細い線。ズボンは墨色、黒い長ぐつ
  const C_JK = T.col, C_DK = '#' + new THREE.Color(T.ink).lerp(new THREE.Color('#1d1f25'), 0.45).getHexString(), C_LN = '#ecebe6';
  // 肌は、昼の強い光（約1.4倍）が当たってちょうど肌色になる暗さで塗る（作戦図の顔アイコンは L.skin のまま）
  const C_PT = '#2c2f37', C_BT = '#17181c', C_SOLE = '#4b4e56', C_GL = '#25272d', C_SK = '#' + new THREE.Color(L.skin).multiplyScalar(0.74).getHexString(), C_HR = L.hair;
  const parts = {};
  // 1つにまとめた形と、その輪郭線（法線の向きにふくらませた黒い裏面）
  const mesh = (list, x, y, z, parent, mat) => {
    const geo = inkNormals(mergeGeo(list)), m = new THREE.Mesh(geo, mat || cel); m.position.set(x, y, z); m.castShadow = true;
    m.add(new THREE.Mesh(geo, V3.ink2)); (parent || body).add(m); return m;
  };
  // 部隊色でうっすら光る細い線（えり・肩・胸・そで・背中の装備）：光るだけの材質で、ブルームでにじむ（06c-post.js）
  const C_GW = '#' + new THREE.Color(T.col).lerp(WHITE, 0.38).getHexString();
  const gmesh = (list, parent) => { const m = new THREE.Mesh(mergeGeo(list), new THREE.MeshBasicMaterial({ vertexColors: true })); m.material.userData.bloom = true; (parent || body).add(m); return m; };
  const cyl = (rt, rb, h, sx, sz, seg) => new THREE.CylinderGeometry(rt, rb, h, seg || 14, 1).scale(sx, 1, sz);
  const ball = (r, sx, sy, sz) => new THREE.SphereGeometry(r, 12, 8).scale(sx || 1, sy || 1, sz || 1);
  // Blender で作った体があれば胴・腕・脚はそれを使う（材質の名前＝色の役。GW は光る線）
  const UMD = CHM ? null : unitModel();   // 部品の体は隊員の形（CHAR_MODEL）がないときだけ（2026-12-21 最適化：06m-unitmodel.js は index.html から外した）
  // 設定画から足した色：HN ハーネス・VEST 防弾ベスト（砲手・ガンナー）・VEST2 その上のポーチ・SK 指の出る手袋の指・PT2 ももの物入れ
  const SC = { JK: C_JK, DK: C_DK, LN: C_LN, PT: C_PT, BT: C_BT, SOLE: C_SOLE, GL: C_GL, BELT: '#1b1c21', BUCK: '#b9bcc2', PACK: '#2a2d34', PACK2: '#3a3e47',
    HN: '#1f2126', VEST: '#454a3c', VEST2: '#383c31', SK: C_SK, PT2: '#363a44' };
  const umList = pn => Object.entries(UMD[pn]).filter(([k]) => k !== 'GW').map(([k, g]) => [g, null, SC[k] || C_JK]);
  const umGlow = pn => UMD[pn].GW ? [[UMD[pn].GW, null, C_GW]] : [];
  const torsoPart = UMD && UMD.torsoV && (u.role === 'heavy' || u.role === 'gunner') ? 'torsoV' : 'torso';   // 砲手・ガンナーは防弾ベスト
  // 上着（胴の中心 y=1.2 からの位置）：胸は肩が広く、腰で細い。7頭身のすらっとした体
  parts.torso = CHM ? (() => { const t = new THREE.Group(); t.position.set(0, 1.2, 0); body.add(t); return t; })() : mesh(UMD ? umList(torsoPart) : [
    [cyl(0.21, 0.172, 0.4, 0.6, 1.12), M4(0, 0.2, 0), C_JK],              // 胸（1.2〜1.6）
    [cyl(0.172, 0.168, 0.2, 0.6, 1.06), M4(0, -0.1, 0), C_JK],            // おなか
    [cyl(0.17, 0.19, 0.13, 0.63, 1.08), M4(0, -0.255, 0), C_DK],          // すそ（少し広がる）
    [cyl(0.174, 0.174, 0.045, 0.612, 1.075), M4(0, -0.17, 0), '#1b1c21'], // ベルト
    [new THREE.BoxGeometry(0.02, 0.034, 0.05), M4(0.107, -0.17, 0), '#b9bcc2'],   // バックル
    [cyl(0.215, 0.207, 0.085, 0.605, 1.13), M4(0, 0.355, 0), C_DK],       // 肩の切りかえ（暗い色）
    [ball(0.078, 1, 0.85, 1), M4(0, 0.31, 0.25), C_DK],                    // 肩の丸み
    [ball(0.078, 1, 0.85, 1), M4(0, 0.31, -0.25), C_DK],
    // 肩当て：肩の上にかぶさる、外へ少し開いた板（上の丸い殻）
    [new THREE.SphereGeometry(0.1, 12, 6, 0, Math.PI * 2, 0, 1.15).scale(1.2, 0.75, 1.05), M4(0, 0.335, 0.275, 0.32, 0, 0), C_DK],
    [new THREE.SphereGeometry(0.1, 12, 6, 0, Math.PI * 2, 0, 1.15).scale(1.2, 0.75, 1.05), M4(0, 0.335, -0.275, -0.32, 0, 0), C_DK],
    // 背中の装備：平たい箱と、上の丸いふた（制服の背中につける小さな発生器。オリジナルの形）
    [new THREE.BoxGeometry(0.1, 0.25, 0.2), M4(-0.16, 0.16, 0), '#2a2d34'],
    [new THREE.CylinderGeometry(0.1, 0.1, 0.1, 12, 1, false, 0, Math.PI).scale(1, 1, 1), M4(-0.16, 0.285, 0, Math.PI / 2, 0, Math.PI / 2), '#3a3e47'],
    [new THREE.BoxGeometry(0.03, 0.2, 0.15), M4(-0.215, 0.15, 0), C_DK],
    [new THREE.CylinderGeometry(0.072, 0.086, 0.12, 14, 1, true, Math.PI / 2 + 0.45, Math.PI * 2 - 0.9), M4(0, 0.445, 0), C_DK],   // 立てえり（前は少しあく）
    [new THREE.BoxGeometry(0.012, 0.4, 0.014), M4(0.117, 0.2, 0, 0, 0, -0.06), C_LN],   // ファスナー（胸）
    [new THREE.BoxGeometry(0.012, 0.2, 0.014), M4(0.103, -0.1, 0), C_LN],                // ファスナー（おなか）
    [new THREE.BoxGeometry(0.05, 0.012, 0.09), M4(0.112, 0.27, 0.105, 0, 0, -0.06), C_LN],   // 胸のポケットのふた
    [cyl(0.17, 0.172, 0.12, 0.6, 1.02), M4(0, -0.36, 0), C_PT],           // 腰（ズボン）
  ], 0, 1.2, 0);
  // 光る線（胴）：肩の切りかえ・胸とおなかの境・えりの上・肩当てのふち・背中の装備の縦線
  if (!CHM) gmesh(UMD ? umGlow(torsoPart) : [
    [cyl(0.209, 0.207, 0.016, 0.607, 1.133), M4(0, 0.307, 0), C_GW],
    [cyl(0.176, 0.174, 0.012, 0.606, 1.07), M4(0, 0.006, 0), C_GW],
    [new THREE.CylinderGeometry(0.0875, 0.0875, 0.012, 14, 1, true, Math.PI / 2 + 0.45, Math.PI * 2 - 0.9), M4(0, 0.502, 0), C_GW],
    [new THREE.TorusGeometry(0.092, 0.006, 4, 24).rotateX(Math.PI / 2).scale(1.2, 1, 1.05).translate(0, 0.031, 0), M4(0, 0.335, 0.275, 0.32, 0, 0), C_GW],   // 肩当てのふち
    [new THREE.TorusGeometry(0.092, 0.006, 4, 24).rotateX(Math.PI / 2).scale(1.2, 1, 1.05).translate(0, 0.031, 0), M4(0, 0.335, -0.275, -0.32, 0, 0), C_GW],
    [new THREE.BoxGeometry(0.012, 0.17, 0.022), M4(-0.232, 0.15, 0), C_GW],
  ], parts.torso).position.set(0, 0, 0);
  // 頭：Blender で作った頭（設定画のその人の顔・髪・めがね・ゴーグル）。なければコードで組んだ頭と顔の絵
  // 顔：朱01の作り（06v-vanguard.js）を全員に。?paintface=1 で前の「顔の絵を貼った頭」（朱01 は ?original01）
  const bespoke=CHM&&!GB&&!HY&&typeof vanguardHead==='function'&&(L.ci===0?!Q.has('original01'):(!Q.has('paintface')||!!CHAR_MODEL.slimHead)&&!!CHAR_MODEL.m['c'+L.ci]&&!!CHAR_MODEL.m['c'+L.ci].h);
  const CHH = !bespoke && CHM && !GB && !HY && charHead(L.ci, C_SK);
  if (HY) {   // glb の顔と髪（絵をはる。首より上だけ）
    parts.head = new THREE.Group(); parts.head.position.set(0, 1.76, 0); body.add(parts.head);
    const hg = glbHeadGeo(L.ci), hmat = new THREE.MeshToonMaterial({ color: 0xbdbdbd, map: GB0.tex, gradientMap: gradFace(), side: THREE.DoubleSide }); squadLight(hmat); mats.push(hmat);
    const hm = new THREE.Mesh(hg, hmat); hm.castShadow = true; hm.add(new THREE.Mesh(hg, V3.ink2)); parts.head.add(hm);
  }
  else if (GB) { parts.head = new THREE.Group(); parts.head.position.set(0, 1.76, 0); body.add(parts.head); }   // glb の体は頭までひとつ（頭の置き場だけ）
  else if (bespoke) {
    parts.head=new THREE.Group(); parts.head.position.set(0,1.76,0); body.add(parts.head);
    vanguardHead(parts.head,parts,mats,L.ci===0?null:{ci:L.ci,skin:CHAR_MODEL.m['c'+L.ci].h.c.SK||'#f7d6bd'});   // 肌は設定画の色（C_SK は体用に暗くしてある）
    if(L.ci!==0){   // その人の髪・リボン・めがね・ゴーグル（朱01の顔の大きさに合わせて縮めてある）
      const hg=charHairGeo(L.ci), hair=castMaterial('head'); mats.push(hair);
      const hm=new THREE.Mesh(hg,hair); hm.castShadow=true; hm.add(new THREE.Mesh(hg,V3.ink2)); parts.head.add(hm);
      const fz=CAST[L.ci].sx==='f'?.95:CAST[L.ci].brow?1.03:1;   // 顔の幅：女はひとまわり細く、太眉は少し広く
      for(const m of parts.head.children)if(m!==hm&&m.name&&m.name.startsWith('Vanguard.'))m.scale.set(1,1,fz);
    }
  }
  else if (CHH) {
    parts.head = new THREE.Group(); parts.head.position.set(0, 1.76, 0); body.add(parts.head);
    const hair=castMaterial('head'); mats.push(hair);
    const hm = new THREE.Mesh(CHH.main, hair); hm.castShadow = true; hm.add(new THREE.Mesh(CHH.main, V3.ink2)); parts.head.add(hm);
    const sm = castMaterial('skin',{},L.ci); parts.eyelids=sm.eyeBlink; mats.push(sm);   // 顔の肌：アニメの顔のように陰は浅く
    const skm = new THREE.Mesh(CHH.skin, sm); skm.castShadow = true; skm.add(new THREE.Mesh(CHH.skin, V3.ink2)); parts.head.add(skm);
    // 顔の線画と瞳は曲面へ直接投影する。
  } else {
    // 頭：あごの細い頭・首・耳・髪（型は5つ）を1つに。目は絵（face）を前にかぶせる
    parts.head = mesh([
      [headGeo(1, 20, 14), null, C_SK],
      [new THREE.CylinderGeometry(0.042, 0.047, 0.13, 10), M4(0, -0.15, 0), C_SK],   // 首
      [ball(0.024, 0.55, 1, 0.45), M4(-0.006, -0.012, 0.101), C_SK],                  // 耳
      [ball(0.024, 0.55, 1, 0.45), M4(-0.006, -0.012, -0.101), C_SK],
      ...hairParts(L, C_HR),
    ], 0, 1.76, 0);
    V3.faceGeo = V3.faceGeo || Object.assign(headGeo(1.008, 18, 13, Math.PI - 0.8, 1.6, 1.0, 1.35), { shared: true });   // 顔の前だけの薄い皮（絵の上＝頭の上）
    const faceMat = new THREE.MeshToonMaterial({ map: faceTex(L), gradientMap: V3.grad2, transparent: true, alphaTest: 0.03, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    faceMat.userData.alphaT = true; parts.head.add(new THREE.Mesh(V3.faceGeo, faceMat)); mats.push(faceMat);
    if (L.acc === 'gf' || L.acc === 'gv') {   // ゴーグル：gf は額の上にあげる・gv は目にかける（レンズが緑に光る）
      const vis = L.acc === 'gv', base = M4(0, vis ? -0.006 : 0.075, 0, 0, 0, vis ? 0 : 0.3);
      const at = (x, y, z) => base.clone().multiply(M4(x, y, z));
      const list = [[new THREE.TorusGeometry(0.128, 0.011, 4, 30).rotateX(Math.PI / 2).scale(1, 1.5, 0.93), base, '#26282e']];
      for (const sd of [-1, 1]) list.push([new THREE.BoxGeometry(0.03, 0.044, 0.056), at(0.122, 0, sd * 0.045), '#2f3238']);
      list.push([new THREE.BoxGeometry(0.02, 0.014, 0.03), at(0.13, 0.004, 0), '#2f3238']);   // まん中の橋
      if (!vis) for (const sd of [-1, 1]) list.push([new THREE.BoxGeometry(0.008, 0.032, 0.044), at(0.139, 0, sd * 0.045), '#5d8d97']);
      mesh(list, 0, 0, 0, parts.head);
      if (vis) gmesh([[new THREE.BoxGeometry(0.008, 0.032, 0.046), at(0.139, 0, -0.045), '#7fe8a8'], [new THREE.BoxGeometry(0.008, 0.032, 0.046), at(0.139, 0, 0.045), '#7fe8a8']], parts.head);
    }
  }
  // 体つき：大柄は太く少し高く、女はひとまわり細く。頭の大きさはみな同じ（体の大きさで割りもどす）
  if (!GB && !HY && L.b && (L.b[0] !== 1 || L.b[1] !== 1)) { body.scale.set(L.b[0], L.b[1], L.b[0]); const headScale=L.brow?1.025:L.sx==='f'?.945:.951;
    parts.head.scale.set(headScale / L.b[0], headScale / L.b[1], headScale / L.b[0]); }
  // 腕と脚（つけねで回す）。腕は 0.62m（手の置き場までの長さ。構えの計算もこの長さ）
  //  骨で曲げる体のときは、置き場（回すだけの空のグループ）だけ作る。見た目は骨が写す（skinSync）
  const limb = (name, x, y, z, list) => { const piv = new THREE.Group(); piv.position.set(x, y, z); body.add(piv); if (!CHM) mesh(list, 0, 0, 0, piv); parts[name] = piv; return piv; };
  for (const [nm, z] of [['rarm', shoZ], ['larm', -shoZ]]) {
    const p = limb(nm, 0, 1.5, z, CHM ? null : UMD ? umList('arm') : [
      [new THREE.CylinderGeometry(0.058, 0.05, 0.3, 10), M4(0, -0.15, 0), C_JK],     // 二の腕
      [new THREE.SphereGeometry(0.051, 10, 8), M4(0, -0.3, 0), C_JK],                  // ひじ
      [new THREE.CylinderGeometry(0.05, 0.044, 0.24, 10), M4(0, -0.42, 0), C_JK],     // 前腕
      [new THREE.CylinderGeometry(0.047, 0.047, 0.05, 10), M4(0, -0.54, 0), C_DK],    // そで口
      [ball(0.05, 0.85, 1.2, 0.72), M4(0.005, -0.612, 0), C_GL]]);                      // 手（手袋）
    if (CHM) continue;
    gmesh(UMD ? umGlow('arm') : [   // そでの光る細い線2本と、二の腕の外の縦線
      [new THREE.CylinderGeometry(0.0462, 0.0462, 0.014, 10), M4(0, -0.465, 0), C_GW],
      [new THREE.CylinderGeometry(0.0457, 0.0457, 0.014, 10), M4(0, -0.495, 0), C_GW],
      [new THREE.BoxGeometry(0.012, 0.2, 0.012), M4(-0.057, -0.14, 0), C_GW]], p);   // 縦線は腕のうしろ側（左腕の外の記章とかさならない）
    if (nm === 'larm') { const e = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.085), new THREE.MeshBasicMaterial({ map: emblemTex(u.team) })); e.position.set(0, -0.12, -0.0575); e.rotation.y = Math.PI; p.add(e); mats.push(e.material); parts.emb = e; }
  }
  for (const [nm, z] of [['rleg', GB ? GB.hz : 0.1], ['lleg', GB ? -GB.hz : -0.1]]) limb(nm, 0, 0.86, z, CHM ? null : UMD ? umList(nm === 'lleg' && UMD.legL ? 'legL' : 'leg') : [   // 右脚はホルスター・左脚は物入れ
    [new THREE.CylinderGeometry(0.084, 0.064, 0.42, 10), M4(0, -0.21, 0), C_PT],    // もも
    [new THREE.SphereGeometry(0.063, 10, 8), M4(0, -0.42, 0), C_PT],                 // ひざ
    [new THREE.CylinderGeometry(0.06, 0.05, 0.24, 10), M4(0, -0.54, 0), C_PT],      // すね
    [new THREE.CylinderGeometry(0.062, 0.058, 0.2, 10), M4(0, -0.7, 0), C_BT],      // 長ぐつ
    [new THREE.CylinderGeometry(0.0625, 0.0625, 0.012, 10), M4(0, -0.6, 0), C_LN],  // 長ぐつの上の線
    [new THREE.BoxGeometry(0.23, 0.085, 0.105), M4(0.045, -0.808, 0), C_BT],          // 足
    [new THREE.BoxGeometry(0.236, 0.022, 0.11), M4(0.045, -0.85, 0), C_SOLE]]);      // 底
  // 設定画のその人の服（色は Blender で決めた設定画の色）。腕章と右肩のワッペンだけ部隊色
  let skin = null;
  if (CHM) {
    const geo = GB ? glbGeo(L.ci, u.team) : charGeo(L.ci, u.team, C_SK);
    skin = makeSkin(geo, body, shoZ, GB); mats.push(skin.mat);
  }
  const hand = new THREE.Group(); hand.position.set(0, -0.62, 0); parts.rarm.add(hand);
  const hand2 = new THREE.Group(); hand2.position.set(0, -0.62, 0); hand2.rotation.z = -1.4; parts.larm.add(hand2);   // 左手（サブ）
  // 狙撃銃は両手で構える：体に固定した置き場（aimG は狙う向き、rifle は銃そのもの）に置き、両腕をそこへのばす
  const aimG = new THREE.Group(); body.add(aimG);
  const rifle = new THREE.Group(); aimG.add(rifle);
  // 隠れ外套：フードを背中におろした、前のあいたマント（顔と制服は見える）。背中のすそは走るとなびく（capeB）
  const CK = S.tod === 'night' ? '#243046' : '#27364d';   // 夜も闇に溶けない色
  const capeMat=castMaterial('cloth',{side:THREE.DoubleSide});
  const cape = new THREE.Group(); cape.visible = false; body.add(cape); mats.push(capeMat);
  const hoodM = new THREE.Matrix4().makeRotationZ(0.4).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).setPosition(-0.03, 1.63, 0);
  // 肩をおおう短いケープ：首から肩の丸みにそって広がり、二の腕までかかる（前はあく）。断面は胴に合わせた平たいだ円
  const capeP = [[0.42, 1.29], [0.41, 1.38], [0.385, 1.47], [0.345, 1.55], [0.26, 1.61], [0.15, 1.65]].map(([r, y]) => new THREE.Vector2(r, y));   // 腕を上げても肩が出ない広さ
  mesh([
    [new THREE.LatheGeometry(capeP, 40, Math.PI / 2 + 1.05, Math.PI * 2 - 2.1).scale(0.56, 1, 1.05), null, CK],   // 前のあきは広め（構えた腕がケープをつきぬけない）
    [new THREE.LatheGeometry([new THREE.Vector2(.425,1.291),new THREE.Vector2(.422,1.317)],40,Math.PI/2+1.05,Math.PI*2-2.1).scale(.56,1,1.05),null,T.col,.24],
    [new THREE.LatheGeometry([new THREE.Vector2(.421,1.335),new THREE.Vector2(.42,1.346)],40,Math.PI/2+1.05,Math.PI*2-2.1).scale(.56,1,1.05),null,'#8796aa',.1],
    [new THREE.TorusGeometry(0.125, 0.048, 10, 24, Math.PI), hoodM, CK],   // おろしたフード（首のうしろ）
  ], 0, 0, 0, cape, capeMat);
  const capeB = new THREE.Group(); capeB.position.set(0, 1.47, 0); cape.add(capeB);
  mesh([
    [foldedHood(),null,'#26344a',.48],
    [new THREE.SphereGeometry(1,20,12).scale(.103,.017,.146), M4(-.192,.056,0,0,0,.62),'#101927',.25],   // フードの袋（背中にたれる）
  ], 0, 0, 0, capeB, capeMat);
  // 背中の布：前は筒の一部を1枚つけただけで、うしろや横から見ると板のようだった。網目の布にして、肩から下へすそ広がり、
  //  縦のひだ・裏地（暗い色）・すその部隊色。走ると下ほど大きく波打つ（capeTick）
  const cloth = capeCloth(CK, u.team);
  capeB.add(cloth.outer, cloth.inner, cloth.edge);
  // 首もとの留め金：ケープの前のあきを、胸の上で2つの金具と細い鎖でとめる
  mesh([
    [new THREE.CylinderGeometry(0.03, 0.03, 0.014, 12), M4(0.16, 1.535, 0.15, 0, 0, Math.PI / 2), '#c4c7cc'],
    [new THREE.CylinderGeometry(0.03, 0.03, 0.014, 12), M4(0.16, 1.535, -0.15, 0, 0, Math.PI / 2), '#c4c7cc'],
    [new THREE.CylinderGeometry(0.013, 0.013, 0.016, 8), M4(0.166, 1.535, 0.15, 0, 0, Math.PI / 2), T.col],
    [new THREE.CylinderGeometry(0.013, 0.013, 0.016, 8), M4(0.166, 1.535, -0.15, 0, 0, Math.PI / 2), T.col],
    [new THREE.CylinderGeometry(0.0055, 0.0055, 0.3, 5), M4(0.175, 1.515, 0, Math.PI / 2, 0, 0), '#9ea2a8'],
  ], 0, 0, 0, cape, capeMat);
  // 障壁：どの部隊も緑青（ミント）の半透明。部隊の色はほんの少しだけまぜる
  const shMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(FXC.mint).lerp(new THREE.Color(T.col), 0.12).lerp(WHITE, 0.25), map: barrierTex(), transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
  const sh = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 10), shMat); sh.visible = false; sh.position.y = 1.1; body.add(sh);
  const rimMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const rim = new THREE.Mesh(new THREE.BufferGeometry(), rimMat); sh.add(rim);
  const cracks = bodyCracks(parts, u.id);
  return { g, body, parts, hand, hand2, aimG, rifle, cape, capeB, capeMat, cloth, sh, shMat, rim, rimMat, cracks, shKey: '', wKey: '', sKey: '', mats, phase: Math.random() * 6, opa: 1, alive: true,
    skin: skin && skin.skin, bones: skin && skin.bones };
}
// 隠れ外套の背中の布（capeB の中。原点＝肩の高さ 1.47m・体の中心。うしろは -x）
//  列 i：うしろの真ん中から左右へ（s -1〜1）。行 j：上から下へ（v 0〜1）。すそ近くに細い行を足して部隊色の線にする
function capeCloth(ck, team) {
  const V = Array.from({length:21},(_,i)=>i/20), NC = IN.touch || V3.quality==='fast' ? 28 : 52, NR = V.length, W = NC + 1;
  const L = 1.09, FOLD = 4.5, pos = new Float32Array(W * NR * 3), col = new Float32Array(W * NR * 3), sv = new Float32Array(W * NR * 2);
  const uv=new Float32Array(W*NR*2), cc=new THREE.Color();
  for (let j = 0; j < NR; j++) for (let i = 0; i < W; i++) {
    const v = V[j], s = i / NC * 2 - 1, n = j * W + i;
    const span = 1.25 + 0.42 * v, ph = s * span;                                  // 下ほど横から前へまわりこむ（横から見ても布の丸みが見える）
    const ev = Math.pow(v, 0.85), rx = 0.171 + 0.249 * ev, rz = 0.34 + 0.25 * ev;   // すそ広がり（上はケープの内側）
    const fw = Math.cos(s * Math.PI * FOLD) + 0.35 * Math.cos(s * Math.PI * FOLD * 2.3 + 1.1);   // 縦のひだ（大きいひだに小さいひだを重ねて不ぞろいに）
    const fold = Math.max(0,v-.17)*.094*fw, k = 1 + fold / ((rx + rz) / 2);
    let y = -v * L;
    y += (1 - Math.cos(ph)) * 0.08 * v * v * v + 0.035 * fw * Math.pow(v, 6);   // すそは横が少し短く、ひだに合わせて波打つ
    pos[n * 3] = -Math.cos(ph) * rx * k; pos[n * 3 + 1] = y; pos[n * 3 + 2] = Math.sin(ph) * rz * k;
    uv[n*2]=(s+1)/2; uv[n*2+1]=1-v;
    cc.setScalar((.65+.35*Math.min(1,v*4))*(1-.22*Math.max(0,-fw)*Math.min(1,v*4)));
    col.set([cc.r, cc.g, cc.b], n * 3); sv[n * 2] = s; sv[n * 2 + 1] = v;
  }
  const idx = [];
  for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NC; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx);
  geo.computeVertexNormals();
  { const n = (6 * W + NC / 2) * 3; if (geo.attributes.normal.array[n] > 0) { for (let q = 0; q < idx.length; q += 3) { const t = idx[q + 1]; idx[q + 1] = idx[q + 2]; idx[q + 2] = t; } geo.setIndex(idx); geo.computeVertexNormals(); } }   // 表（外側）が -x を向くように
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  const outer = new THREE.Mesh(geo,castMaterial('cloth',{map:clothPattern(team)}));
  const inner = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ color: new THREE.Color(ck).multiplyScalar(0.5), gradientMap: V3.grad2, side: THREE.BackSide }));   // 裏地
  outer.castShadow = true;
  // ふち（左右とすそ）の線：輪郭線のかわり。布といっしょに動かす
  const ring = []; for (let j = 0; j < NR; j++) ring.push(j * W); for (let i = 1; i < W; i++) ring.push((NR - 1) * W + i); for (let j = NR - 2; j >= 0; j--) ring.push(j * W + NC);
  const ep = new Float32Array(ring.length * 3), eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
  const edge = new THREE.Line(eg, V3.lineMat);
  const base = pos.slice();
  const C = { geo, outer, inner, edge, base, sv, ring, ep, n: W * NR, t: -1 };
  capeTick(C, 0, 0, false);
  return C;
}
// 布を動かす：下ほど大きく、走るほど・跳ぶとはためく。遠い・見えないときは動かさない（呼ぶ側で判断）
function capeTick(C, ph, sp, air) {
  const P = C.geo.attributes.position.array, B = C.base, SV = C.sv;
  const amp = 0.012 + 0.05 * Math.min(1, sp / 9) + (air ? 0.045 : 0);
  for (let n = 0; n < C.n; n++) {
    const s = SV[n * 2], v = SV[n * 2 + 1], w = Math.pow(v, 1.4);
    const dx = -w * amp * (1.1 + Math.sin(ph * 2.3 - v * 4.6 + s * 2.1)), dz = w * amp * (0.55 * Math.sin(ph * 1.7 - v * 3.1 + s * 1.4) + 0.7 * Math.sign(s) * s * s * (1 + Math.sin(ph * 3.1 - v * 5 + s)));   // 両はしは外へあおられる
    const row=Math.min(3,Math.floor(v*4)),t=v*4-row, a=C.springs?.[row], b=C.springs?.[row+1];
    const angle=a?(a.x+(b.x-a.x)*t):0,side=a?(a.z+(b.z-a.z)*t):0;
    const tail=Math.max(0,v-.16),fall=tail*1.08;
    P[n*3]=B[n*3]+dx-Math.sin(angle)*fall;
    P[n*3+1]=B[n*3+1]+fall*(1-Math.cos(angle)+side*side*.36)+w*amp*.34*Math.sin(ph*2.3-v*4.6+s*2.1);
    P[n*3+2]=B[n*3+2]+dz+side*tail;

  }
  C.geo.attributes.position.needsUpdate = true; C.geo.computeVertexNormals(); C.geo.computeBoundingSphere();
  for (let k = 0; k < C.ring.length; k++) { const n = C.ring[k]; C.ep[k * 3] = P[n * 3]; C.ep[k * 3 + 1] = P[n * 3 + 1]; C.ep[k * 3 + 2] = P[n * 3 + 2]; }
  C.edge.geometry.attributes.position.needsUpdate = true; C.edge.geometry.computeBoundingSphere();
}
// 体のひび：エーテルが少なくなると、胴と顔に黒いぎざぎざの線が3段階でふえる（作りものの体が割れかけている感じ）
function bodyCracks(parts, seed) {
  let sd = (seed * 7919 + 13) % 233280; const rnd = () => (sd = (sd * 9301 + 49297) % 233280) / 233280;
  const mat = new THREE.LineBasicMaterial({ color: '#121216' }), out = [];
  // 胴の表面の点（fx：+1 前・-1 うしろ）。胸は上ほど太いだ円、おなかはほぼ同じ太さ（makeUnit の上着と同じ寸法）
  const tP = (fx, y, z) => {
    const ch = y >= 0, r = ch ? 0.172 + 0.038 * Math.min(1, y / 0.4) : 0.172 - 0.004 * Math.min(1, -y / 0.2), a = r * 0.6, b = r * (ch ? 1.12 : 1.06), q = Math.min(0.95, Math.abs(z) / b);
    return [fx * (a * Math.sqrt(1 - q * q) * 1.03 + 0.003), y, z];
  };
  // 頭の表面の点（t：正面からの横の角度、p：上下の角度）。headGeo と同じ形を少し外に
  const hP = (t, p) => { const k = HEAD_R * 1.035; return headWarp(k * Math.cos(p) * Math.cos(t) * HEAD_S[0], k * Math.sin(p) * HEAD_S[1], k * Math.cos(p) * Math.sin(t) * HEAD_S[2]); };
  const seg = (arr, f, n) => { for (let i = 0; i < n; i++) arr.push(...f(i / n), ...f((i + 1) / n)); };   // 曲がった面からはなれないよう、短く分けて引く
  for (let s = 0; s < 3; s++) {
    const tp = [], hp = [];
    // 胴：前とうしろの面を、ぎざぎざに歩く線（ベルトとすそ、肩の切りかえにはかからない高さ）
    for (let n = 0; n < 1 + s; n++) for (const fx of [1, -1]) {
      let y = -0.1 + rnd() * 0.36, z = (rnd() - 0.5) * 0.22, a = rnd() * 6.283;
      for (let q = 0; q < 4 + s; q++) {
        a += (rnd() - 0.5) * 1.8; const l = 0.05 + rnd() * 0.07, y2 = clamp(y + Math.sin(a) * l, -0.14, 0.3), z2 = clamp(z + Math.cos(a) * l, -0.13, 0.13);
        const y0 = y, z0 = z; seg(tp, k => tP(fx, y0 + (y2 - y0) * k, z0 + (z2 - z0) * k), 2); y = y2; z = z2;
      }
    }
    // 顔：頭の前の面（髪の下）を歩く線
    if (s > 0) for (let n = 0; n < s; n++) {
      let th = (rnd() - 0.5) * 1.3, ph = -0.3 + (rnd() - 0.5) * 0.6, a = rnd() * 6.283;
      for (let q = 0; q < 4; q++) {
        a += (rnd() - 0.5) * 1.6; const l = 0.18 + rnd() * 0.2, th2 = clamp(th + Math.cos(a) * l, -1.15, 1.15), ph2 = clamp(ph + Math.sin(a) * l, -0.75, 0.3);
        const t0 = th, p0 = ph; seg(hp, k => hP(t0 + (th2 - t0) * k, p0 + (ph2 - p0) * k), 3); th = th2; ph = ph2;
      }
    }
    const mk = (arr, parent) => { if (!arr.length) return null; const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); const l = new THREE.LineSegments(g2, mat); l.visible = false; parent.add(l); return l; };
    out.push([mk(tp, parts.torso), mk(hp, parts.head)].filter(Boolean));
  }
  return out;
}
// ===== ギアの形（手に持つもの）=====
// 手の向き：+x が前、+y が上。本体は頂点色で1つ・輪郭線1つ・光る部分1つにまとめ、形は種類ごとに使い回す
const SHOOT_COL = '#3fd98a', SHOOT_LT = '#b9f7d5';   // 弾をつくって撃つギア（シューター）の色は緑
const WC = { dk: '#23262c', md: '#3a3f48', st: '#9aa2ab', lt: '#dde1e5', gr: '#2c3138' };
function wpnShapes(gid, side) {
  const P = [], O = [], E = [], OL = 0.014, T = '#TEAM', TL = '#TEAML';   // T・TL はあとで部隊色に置きかえる
  const box = (w, h, d, x, y, z, c, rx, ry, rz) => { P.push([new THREE.BoxGeometry(w, h, d), M4(x, y, z, rx, ry, rz), c]); O.push([new THREE.BoxGeometry(w + OL * 2, h + OL * 2, d + OL * 2), M4(x, y, z, rx, ry, rz)]); };
  const cyl = (r1, r2, len, x, y, z, c, seg, rx, ry, rz) => { const m = M4(x, y, z, rx || 0, ry || 0, rz === undefined ? -Math.PI / 2 : rz);   // ふつうは前向き（x）の筒
    P.push([new THREE.CylinderGeometry(r1, r2, len, seg || 10), m, c]); O.push([new THREE.CylinderGeometry(r1 + OL, r2 + OL, len + OL * 2, seg || 10), m]); };
  const ebox = (w, h, d, x, y, z, c, rx, ry, rz) => E.push([new THREE.BoxGeometry(w, h, d), M4(x, y, z, rx, ry, rz), c]);
  const ecyl = (r, len, x, y, z, c, seg) => E.push([new THREE.CylinderGeometry(r, r, len, seg || 12), M4(x, y, z, 0, 0, -Math.PI / 2), c]);
  const eshape = (pts, depth, x, z, c, curve) => { const s = new THREE.Shape(); pts.forEach(([a, b], i) => i ? s.lineTo(a, b) : s.moveTo(a, b)); const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); geo.translate(x, 0, z - depth / 2); E.push([geo, null, c]); };
  const glows = [];   // [幅, 高さ, x, y, 色]
  // スコープ：筒・前の太い対物レンズ・接眼・上と横のつまみ・2つの台・レンズの光（base は台の下の高さ）
  const scope = (x, y, len, r, base) => {
    cyl(r, r, len, x, y, 0, WC.dk, 12);
    cyl(r * 1.5, r, len * 0.24, x + len * 0.5, y, 0, WC.dk, 14);
    cyl(r * 1.25, r * 1.25, len * 0.14, x - len * 0.5, y, 0, WC.md, 12);
    cyl(r * 0.5, r * 0.5, r * 1.5, x - len * 0.05, y + r * 1.15, 0, WC.st, 8, 0, 0, 0);
    cyl(r * 0.5, r * 0.5, r * 1.5, x - len * 0.05, y, r * 1.15, WC.st, 8, Math.PI / 2, 0, 0);
    const h = Math.max(0.01, y - r - base);
    for (const k of [-0.27, 0.22]) { box(0.03, h, r * 1.7, x + len * k, base + h / 2, 0, WC.md); box(0.034, r * 0.5, r * 2.1, x + len * k, y - r * 0.8, 0, WC.md); }
    ecyl(r * 1.3, 0.008, x + len * 0.62 + 0.005, y, 0, '#8fd6ff', 16);
    ebox(len * 0.5, 0.006, 0.01, x - len * 0.08, y + r + 0.002, 0, TL);
  };
  const [base, form] = gid.split('#'), t = GEARS[base].type;   // 'tachi#yari' のように #のあとは太刀の形（替刃）
  switch (base) {
    case 'tachi':
      if (form === 'yari') {   // 槍：長い柄・部隊色の巻き・木の葉形の光る穂先（全長 約2.9m）
        cyl(0.024, 0.024, 2.6, 0.6, 0, 0, WC.dk, 8); for (const x of [-0.12, 0.04, 1.75]) cyl(0.03, 0.03, 0.04, x, 0, 0, T, 8);
        box(0.05, 0.16, 0.05, 1.92, 0, 0, WC.st); cyl(0.032, 0.022, 0.08, -0.73, 0, 0, WC.md, 8);
        eshape([[0, 0], [0.14, -0.08], [0.46, -0.03], [0.64, 0], [0.46, 0.03], [0.14, 0.08]], 0.02, 1.96, 0, '#fffbea');
        ebox(0.42, 0.01, 0.024, 2.18, 0, 0, TL);
        glows.push([0.85, 0.32, 2.26, 0]); break;
      }
      if (form === 'kama') {   // 鎌：長めの柄の先から、刃が下へ垂れて手前へ曲がる大きな刃（y を下向きに）
        cyl(0.028, 0.028, 1.5, 0.52, 0, 0, WC.dk, 8); for (const x of [-0.12, 0.04]) cyl(0.034, 0.034, 0.03, x, 0, 0, T, 8);
        box(0.12, 0.12, 0.08, 1.28, -0.02, 0, WC.md);
        eshape([[1.22, -0.05], [1.4, -0.3], [1.42, -0.6], [1.27, -0.86], [1.0, -1.02], [0.66, -1.05], [0.94, -0.86], [1.14, -0.64], [1.2, -0.36], [1.17, -0.1]], 0.024, 0, 0, '#fffbea');
        glows.push([0.4, 0.7, 1.2, -0.55]); break;
      }
      // 太刀：反りのある長い刃・巻いたつか・角のつば
      cyl(0.03, 0.03, 0.28, -0.03, 0, 0, WC.dk); for (const x of [-0.12, -0.04, 0.04]) cyl(0.034, 0.034, 0.025, x, 0, 0, T);
      box(0.06, 0.07, 0.07, -0.19, 0, 0, WC.md);
      box(0.035, 0.2, 0.12, 0.13, 0, 0, WC.md); box(0.04, 0.13, 0.15, 0.13, 0, 0, WC.st);
      eshape([[0, -0.034], [0.95, -0.03], [1.1, -0.01], [1.2, 0.035], [1.02, 0.05], [0.5, 0.05], [0, 0.04]], 0.022, 0.15, 0, '#fffbea');
      ebox(1.0, 0.012, 0.026, 0.65, 0.045, 0, TL);   // 峰の光
      glows.push([1.6, 0.34, 0.75, 0.01]); break;
    case 'hari':    // 変形刃：のこぎりのような刃が腕当てからのびる
      cyl(0.055, 0.05, 0.22, -0.02, 0, 0, WC.md, 8); cyl(0.058, 0.058, 0.03, 0.05, 0, 0, T, 8);
      if (form === 'nobi') {   // 伸ばし突き：細くまっすぐな刃に変わる（突くとのびる部分は weaponMesh の spike）
        eshape([[0, -0.022], [0.5, -0.012], [0.66, 0], [0.5, 0.012], [0, 0.022]], 0.016, 0.08, 0, '#fffbea');
        ebox(0.5, 0.008, 0.018, 0.32, 0, 0, TL);
        glows.push([0.9, 0.3, 0.45, 0]); break;
      }
      eshape([[0, -0.03], [0.16, -0.06], [0.2, -0.025], [0.34, -0.07], [0.38, -0.025], [0.62, 0.005], [0.44, 0.05], [0.24, 0.065], [0, 0.05]], 0.018, 0.08, 0, '#fffbea');
      ebox(0.5, 0.01, 0.022, 0.32, 0.05, 0, TL);
      glows.push([0.95, 0.4, 0.4, 0]); break;
    case 'tateken': // 盾剣：幅広の刃と、手を守る盾のつば
      cyl(0.03, 0.03, 0.2, -0.04, 0, 0, WC.dk); box(0.06, 0.38, 0.28, 0.08, 0, 0, WC.md); box(0.065, 0.3, 0.05, 0.08, 0, 0, T);
      box(0.88, 0.2, 0.04, 0.56, 0, 0, WC.st); box(0.1, 0.12, 0.04, 1.03, 0, 0, WC.st, 0, 0, 0.78);
      ebox(0.88, 0.022, 0.05, 0.56, 0.105, 0, '#fffbea'); ebox(0.88, 0.022, 0.05, 0.56, -0.105, 0, '#fffbea'); ebox(0.7, 0.03, 0.045, 0.5, 0, 0, TL);
      glows.push([1.2, 0.55, 0.6, 0]); break;
    case 'juu':     // 突撃銃
      box(0.42, 0.12, 0.07, 0.12, 0.01, 0, WC.dk); cyl(0.018, 0.018, 0.36, 0.5, 0.02, 0, WC.st, 8); box(0.2, 0.085, 0.078, 0.38, 0.01, 0, WC.md);
      box(0.24, 0.085, 0.05, -0.2, -0.01, 0, WC.md); box(0.04, 0.15, 0.06, -0.33, -0.02, 0, WC.dk);
      box(0.07, 0.18, 0.05, 0.17, -0.13, 0, WC.dk, 0, 0, 0.18); box(0.05, 0.13, 0.05, 0.0, -0.1, 0, WC.dk, 0, 0, 0.3);
      box(0.28, 0.02, 0.04, 0.14, 0.08, 0, WC.st); box(0.05, 0.045, 0.03, 0.22, 0.1, 0, WC.st); box(0.05, 0.03, 0.03, 0.7, 0.02, 0, WC.st);
      box(0.22, 0.02, 0.074, 0.1, 0.04, 0, T); ebox(0.02, 0.02, 0.02, 0.22, 0.13, 0, TL); break;
    case 'kenjuu':  // 拳銃
      box(0.27, 0.06, 0.045, 0.11, 0.035, 0, WC.st); box(0.2, 0.04, 0.04, 0.08, -0.005, 0, WC.dk);
      box(0.055, 0.15, 0.045, -0.01, -0.08, 0, WC.dk, 0, 0, 0.3); box(0.07, 0.012, 0.03, 0.06, -0.04, 0, WC.md);
      box(0.27, 0.012, 0.047, 0.11, 0.058, 0, T); ebox(0.015, 0.015, 0.015, 0.23, 0.075, 0, TL); break;
    case 'sandan':  // 散弾銃：二連の太い筒
      for (const z of [-0.023, 0.023]) cyl(0.022, 0.022, 0.5, 0.42, 0.02, z, WC.st, 8);
      box(0.22, 0.1, 0.075, 0.08, 0.01, 0, WC.dk); box(0.17, 0.055, 0.085, 0.32, -0.04, 0, WC.md);
      box(0.3, 0.1, 0.055, -0.21, -0.02, 0, WC.md); box(0.05, 0.13, 0.05, 0.0, -0.1, 0, WC.dk, 0, 0, 0.3);
      box(0.12, 0.02, 0.08, 0.08, 0.065, 0, T); break;
    case 'kikan':   // 機関砲：6本の砲身（撃つと回る）と弾倉
      box(0.42, 0.2, 0.18, 0.1, 0.02, 0, WC.dk); box(0.22, 0.03, 0.03, 0.08, 0.15, 0, WC.st); box(0.03, 0.06, 0.03, 0.0, 0.13, 0, WC.st); box(0.03, 0.06, 0.03, 0.17, 0.13, 0, WC.st);
      cyl(0.1, 0.1, 0.13, 0.02, -0.15, 0, WC.md, 14, Math.PI / 2, 0, 0); cyl(0.104, 0.104, 0.03, 0.02, -0.15, 0, T, 14, Math.PI / 2, 0, 0);
      box(0.42, 0.03, 0.185, 0.1, -0.06, 0, T); break;
    case 'tekidan': // 擲弾銃：太い筒と回転式の弾倉
      cyl(0.06, 0.06, 0.48, 0.37, 0.03, 0, WC.md, 12); cyl(0.07, 0.07, 0.05, 0.62, 0.03, 0, WC.dk, 12);
      cyl(0.085, 0.085, 0.16, 0.06, 0.0, 0, WC.dk, 6); cyl(0.088, 0.088, 0.03, 0.06, 0.0, 0, T, 6);
      box(0.05, 0.14, 0.05, -0.04, -0.1, 0, WC.dk, 0, 0, 0.3); box(0.26, 0.09, 0.05, -0.22, -0.02, 0, WC.md); box(0.06, 0.07, 0.02, 0.3, 0.11, 0, WC.st);
      ebox(0.02, 0.02, 0.02, 0.3, 0.15, 0, TL); break;
    case 'chou':    // 長銃：細長い砲身・照準器・二脚
      cyl(0.016, 0.016, 0.82, 0.73, 0.03, 0, WC.st, 8); box(0.06, 0.04, 0.04, 1.15, 0.03, 0, WC.dk);
      box(0.38, 0.1, 0.06, 0.12, 0.02, 0, WC.dk); box(0.36, 0.1, 0.05, -0.25, 0.0, 0, WC.md); box(0.16, 0.03, 0.052, -0.22, 0.06, 0, WC.md);
      box(0.05, 0.13, 0.05, 0.0, -0.09, 0, WC.dk, 0, 0, 0.3); scope(0.14, 0.135, 0.36, 0.03, 0.07);
      box(0.2, 0.012, 0.012, 0.5, -0.02, 0.02, WC.st); box(0.2, 0.012, 0.012, 0.5, -0.02, -0.02, WC.st);
      box(0.3, 0.02, 0.062, 0.12, 0.06, 0, T); break;
    case 'juu2':    // 重銃：太い砲身と大きな制退器・大きな照準器
      cyl(0.032, 0.032, 0.78, 0.68, 0.03, 0, WC.dk, 10); box(0.42, 0.1, 0.095, 0.38, 0.03, 0, WC.md);
      box(0.14, 0.075, 0.075, 1.12, 0.03, 0, WC.st); for (const x of [1.08, 1.13, 1.18]) box(0.012, 0.08, 0.08, x, 0.03, 0, WC.dk);
      box(0.42, 0.14, 0.085, 0.05, 0.02, 0, WC.dk); box(0.34, 0.12, 0.06, -0.3, 0.0, 0, WC.md); box(0.05, 0.15, 0.05, -0.06, -0.1, 0, WC.dk, 0, 0, 0.3);
      scope(0.08, 0.175, 0.42, 0.042, 0.09);
      box(0.42, 0.025, 0.09, 0.38, 0.09, 0, T); break;
    case 'soku':    // 速銃：白い細身の砲身に光の輪
      box(0.9, 0.035, 0.035, 0.6, 0.03, 0, WC.lt); box(0.34, 0.08, 0.05, 0.1, 0.01, 0, WC.md);
      box(0.3, 0.02, 0.02, -0.22, 0.03, 0, WC.st); box(0.3, 0.02, 0.02, -0.22, -0.04, 0, WC.st); box(0.03, 0.11, 0.05, -0.37, 0, 0, WC.md);
      box(0.05, 0.12, 0.045, 0.0, -0.09, 0, WC.dk, 0, 0, 0.3); scope(0.12, 0.1, 0.26, 0.024, 0.05);
      for (const x of [0.4, 0.55, 0.7, 0.85]) ecyl(0.036, 0.018, x, 0.03, 0, TL, 14);
      box(0.34, 0.015, 0.052, 0.1, 0.05, 0, T); break;
    default:
      if (t === 'shoot') break;   // 立方体は別に作る（回る）
      // 補助のギア：手首の発生器（腕輪と光る輪）
      cyl(0.062, 0.062, 0.08, -0.05, 0, 0, WC.md, 12); ecyl(0.066, 0.02, -0.05, 0, 0, TL, 16);
  }
  return { P, O, E, glows };
}
// 武器の大きさ：参考の動画では、銃はどれも実物よりひとまわり大きくて太く（拳銃も顔の前で目立つ大きさ）、機関砲・擲弾銃・重銃はとくに大きい。弾の立方体も大きめ
const WSCALE = { kenjuu: 1.7, juu: 1.25, sandan: 1.3, kikan: 1.5, tekidan: 1.45, chou: 1.15, juu2: 1.35, soku: 1.12, tachi: 1.08, hari: 1.3, tateken: 1.2 };
const wScale = gid => { if (!gid) return 1; gid = gid.split('#')[0]; return WSCALE[gid] || (GEARS[gid].type === 'shoot' ? 1.6 : 1); };
function weaponMesh(gid, col, left) {
  const g = weaponMesh0(gid, col, left), s = wScale(gid); g.scale.setScalar(s);
  if (gid && gid.startsWith('hari#nobi')) {   // 変形刃の伸ばし突き：刃先から細い光の刃が前へのびて、すぐ縮む（userData.spike(突いてからの秒)）
    const L = (HARI_FORMS.nobi.rng - 0.9) / s;   // のびきったときの長さ（腕と刃の分を引く）
    const geo = new THREE.ConeGeometry(0.028, 1, 6, 1); geo.rotateZ(-Math.PI / 2); geo.translate(0.5, 0, 0);   // 根もと x=0 から +x へ細くなる
    const sp = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#fffbea', toneMapped: false }));
    sp.material.userData.bloom = true;
    const core = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).lerp(WHITE, 0.4), transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false }));
    core.scale.set(1, 1.8, 1.8); sp.add(core);
    sp.position.set(0.7, 0, 0); sp.visible = false; g.add(sp);
    g.userData.spike = a => {
      const e = a < 0 ? 0 : a < 0.06 ? 1 - Math.pow(1 - a / 0.06, 2) : a < 0.14 ? 1 : a < 0.3 ? 1 - (a - 0.14) / 0.16 : 0;   // 一気にのびて、少し止まり、縮む
      sp.visible = e > 0.01; sp.scale.x = Math.max(0.001, e * L);
    };
  }
  return g;
}
// Blender で作った武器の形（js/06w-wpnmodel.js の WPN_MODEL、blender/weapon_build.py が作る）→ { 色の役: 形 }。
//  形のないギア（槍・鎌・伸ばし突き・補助のギアなど）と ?procwpn=1 は null（コードで組んだ形）
function wpnModel(gid) {
  if (typeof WPN_MODEL === 'undefined' || (typeof Q !== 'undefined' && Q.get('procwpn'))) return null;
  V3.wmodel = V3.wmodel || {};
  if (V3.wmodel[gid] !== undefined) return V3.wmodel[gid];
  const d = WPN_MODEL.w[gid];
  if (!d) return (V3.wmodel[gid] = null);
  const raw = b64 => { const s = atob(b64), u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8.buffer; };
  const dec = (b64, k) => { const a = new Int16Array(raw(b64)), f = new Float32Array(a.length); for (let i = 0; i < a.length; i++) f[i] = a[i] / k; return f; };
  const out = {};
  for (const [sl, v] of Object.entries(d)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(dec(v.p, WPN_MODEL.q), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(dec(v.n, 32767), 3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw(v.i)), 1));
    out[sl] = g;
  }
  return (V3.wmodel[gid] = out);
}
function weaponMesh0(gid, col, left) {
  const g = new THREE.Group(); if (!gid) return g;
  const t = GEARS[gid.split('#')[0]].type;
  const tc = new THREE.Color(col), tl = tc.clone().lerp(WHITE, 0.55);
  // 弾をつくるギア：手の上に浮かぶ緑の立方体（種類ごとに形がちがう・撃つと割れて広がる）
  if (t === 'shoot') {
    const sub = GEARS[gid].sub, cubes = new THREE.Group(); cubes.position.set(0.22, 0.24, 0); g.add(cubes);
    // 立方体は1つの InstancedMesh（色つき）＋明るいふち（少し大きい裏面）の2つで描く
    const pcs = [];
    const piece = (s, x, y, z, lt) => pcs.push({ s, p: [x, y, z], lt });
    if (sub === 'blast') { piece(0.17, 0, 0, 0); for (const [x, y, z] of [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]) piece(0.06, x * 0.11, y * 0.11, z * 0.11, true); }
    else if (sub === 'curve') { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) piece(0.075, (i - 1) * 0.09, (j - 1) * 0.09, 0, (i + j) % 2); }
    else if (sub === 'homing') { for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; piece(0.065, Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14, i % 2); } piece(0.08, 0, 0, 0, true); }
    else { for (let i = 0; i < 8; i++) piece(0.095, (i & 1 ? 1 : -1) * 0.055, (i & 2 ? 1 : -1) * 0.055, (i & 4 ? 1 : -1) * 0.055, (i ^ (i >> 1)) & 1); }
    const geo = V3.cubeGeo || (V3.cubeGeo = Object.assign(new THREE.BoxGeometry(1, 1, 1), { shared: true }));
    const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), pcs.length);
    im.material.userData.bloom = true;
    const rim = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#eafff3', side: THREE.BackSide }), pcs.length);
    const c1 = new THREE.Color(SHOOT_COL), c2 = new THREE.Color(SHOOT_LT);
    pcs.forEach((p, i) => im.setColorAt(i, p.lt ? c2 : c1));
    im.frustumCulled = rim.frustumCulled = false; cubes.add(im, rim);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: V3.softTex, color: SHOOT_COL, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
    gl.scale.setScalar(0.85); cubes.add(gl);
    const mt = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    g.userData.anim = (time, atk) => {
      cubes.rotation.y = time * (sub === 'homing' ? 2.4 : 0.9); cubes.rotation.x = Math.sin(time * 0.7) * 0.4; cubes.position.y = 0.24 + Math.sin(time * 2.3) * 0.025;
      const sp = 1 + Math.max(0, 1 - atk / 0.35) * 1.4;   // 撃った直後は割れて広がる
      pcs.forEach((p, i) => {
        v.set(p.p[0] * sp, p.p[1] * sp, p.p[2] * sp);
        sc.setScalar(p.s); mt.compose(v, q, sc); im.setMatrixAt(i, mt);
        sc.setScalar(p.s + 0.018); mt.compose(v, q, sc); rim.setMatrixAt(i, mt);
      });
      im.instanceMatrix.needsUpdate = rim.instanceMatrix.needsUpdate = true;
      gl.material.opacity = 0.55 + 0.3 * Math.max(0, 1 - atk / 0.35);
    };
    g.userData.anim(0, 9);
    return g;
  }
  // 形は種類ごとに一度だけ作って使い回す（部隊色は頂点色を塗りかえる）
  V3.wpn = V3.wpn || {};
  const key = gid + '|' + col;
  let S_ = V3.wpn[key];
  if (!S_) {
    const sh = wpnShapes(gid), fix = l => l.map(([geo, m, c]) => [geo, m, c === '#TEAM' ? col : c === '#TEAML' ? '#' + tl.getHexString() : c]);
    const BM = wpnModel(gid);
    if (BM) {   // Blender で作った形（色の役ごと）。輪郭線は人形と同じく法線の向きにふくらませた裏面
      const WCOL = { DK: WC.dk, MD: WC.md, ST: WC.st, LT: WC.lt, GR: WC.gr, TEAM: col, EBL: '#fffbea', ETL: '#' + tl.getHexString(), ELN: '#8fd6ff' }, EMI = { EBL: 1, ETL: 1, ELN: 1 };
      const body = Object.entries(BM).filter(([k]) => !EMI[k]).map(([k, geo]) => [geo, null, WCOL[k] || WC.md]);
      const emi = Object.entries(BM).filter(([k]) => EMI[k]).map(([k, geo]) => [geo, null, WCOL[k]]);
      S_ = V3.wpn[key] = { p: body.length ? Object.assign(inkNormals(mergeGeo(body)), { shared: true }) : null, ink2: true,
        e: emi.length ? Object.assign(mergeGeo(emi), { shared: true }) : null, glows: sh.glows };
    } else S_ = V3.wpn[key] = { p: sh.P.length ? Object.assign(mergeGeo(fix(sh.P)), { shared: true }) : null, o: sh.O.length ? Object.assign(mergeGeo(sh.O), { shared: true }) : null,
      e: sh.E.length ? Object.assign(mergeGeo(fix(sh.E)), { shared: true }) : null, glows: sh.glows };
  }
  if (S_.p) { const m = new THREE.Mesh(S_.p, castMaterial('shell')); m.castShadow = true; g.add(m); if (S_.ink2) g.add(new THREE.Mesh(S_.p, V3.ink2)); }
  if (S_.o) g.add(new THREE.Mesh(S_.o, V3.inkMat));
  if (S_.e) { const em = new THREE.MeshBasicMaterial({ vertexColors: true }); em.userData.bloom = true; g.add(new THREE.Mesh(S_.e, em)); }
  for (const [w, h, x, y] of S_.glows) {   // 刃のまわりの光：部隊の色ではなく、白から黄色へにじむ光（参考の動画の刃の光り方）
    const mat = new THREE.MeshBasicMaterial({ color: FXC.blade, map: V3.softTex, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const a = new THREE.Mesh(V3.planeGeo || (V3.planeGeo = Object.assign(new THREE.PlaneGeometry(1, 1), { shared: true })), mat); a.scale.set(w, h, 1); a.position.set(x, y, 0); g.add(a);
    const b = a.clone(); b.rotation.x = Math.PI / 2; g.add(b);
    const core = new THREE.Mesh(a.geometry, new THREE.MeshBasicMaterial({ color: FXC.bladeLt, map: V3.softTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    core.scale.set(w * 0.9, h * 0.42, 1); core.position.set(x, y, 0); g.add(core);   // 刃にそった白い芯
  }
  if (gid === 'kikan') {   // 6本の砲身は回る
    const bar = new THREE.Group(); bar.position.set(0.58, 0.04, 0); g.add(bar);
    const bm = new THREE.MeshToonMaterial({ color: WC.st, gradientMap: V3.grad2 });
    const bg = V3.kikanGeo || (V3.kikanGeo = Object.assign(new THREE.CylinderGeometry(0.02, 0.02, 0.56, 8).rotateZ(-Math.PI / 2), { shared: true }));
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, m = new THREE.Mesh(bg, bm); m.position.set(0, Math.cos(a) * 0.05, Math.sin(a) * 0.05); bar.add(m); }
    const ring = new THREE.Mesh(V3.kikanRing || (V3.kikanRing = Object.assign(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 16).rotateZ(-Math.PI / 2), { shared: true })), toon(WC.dk)); ring.position.x = 0.2; bar.add(ring);
    let spin = 0; g.userData.anim = (time, atk, dt) => { spin += (atk < 0.3 ? 30 : 2) * (dt || 0.016); bar.rotation.x = spin; };
  }
  if (gid === 'tateken') tatekenMorph(g, tl);
  return g;
}
// 盾剣の変形：剣（幅広の刃）⇔ 盾（つばから4枚の板が上から順にひらく）。g.userData.tgt（0 剣・1 盾）へ 0.25秒ほどで変わる。
// 刃はつばへ引っこみ、継ぎ目が光る。盾で押しのけるときは盾が前へ出る
function tatekenMorph(g, tl) {
  const blade = new THREE.Group(); while (g.children.length) blade.add(g.children[0]); g.add(blade);
  const sh = new THREE.Group(); sh.position.x = 0.1; sh.scale.setScalar(0.82); g.add(sh);
  const mA = toon(WC.st), mB = toon(WC.md), glow = new THREE.MeshBasicMaterial({ color: tl }), ink = V3.inkMat;
  const bands = [[0.34, 0.5], [0.13, 0.66], [-0.08, 0.62], [-0.27, 0.46], [-0.42, 0.22]].map(([y, w], i) => {
    const b = new THREE.Group(); b.position.y = y; sh.add(b);
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.19, w), i % 2 ? mB : mA); p.castShadow = true; b.add(p);
    const o = new THREE.Mesh(new THREE.BoxGeometry(0.05 + 0.028, 0.19 + 0.028, w + 0.028), ink); b.add(o);
    const e = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.022, w * 0.86), glow); e.position.y = 0.1; b.add(e);   // 板の継ぎ目の光
    return b;
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.075), glow); core.position.x = 0.04; core.scale.x = 0.5; sh.add(core);   // まん中の光る石
  let m = 0, flash = 0; g.userData.tgt = 0;
  const sm = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  g.userData.anim = (time, atk, dt) => {
    const d = g.userData.tgt - m;
    if (Math.abs(d) > 1e-4) { m += Math.sign(d) * Math.min(Math.abs(d), (dt || 0.016) * 4); flash = 1; } else flash = Math.max(0, flash - (dt || 0.016) * 4);
    const r = sm(m * 1.7);   // 刃は先に引っこむ
    blade.scale.set(Math.max(0.001, 1 - r), 1 - r * 0.4, 1); blade.visible = r < 0.99;
    bands.forEach((b, i) => { const s = sm((m - 0.3 - i * 0.1) / 0.32); b.scale.set(1, Math.max(0.001, s), Math.max(0.001, s)); b.visible = s > 0.001; });
    sh.visible = m > 0.25;
    const push = atk < 0.22 && m > 0.9 ? 1 - atk / 0.22 : 0;   // 押しのけ：盾が前へ
    sh.position.x = 0.1 + push * 0.18;
    core.scale.set(0.5, 1 + flash * 0.8, 1 + flash * 0.8); core.rotation.x = time * 2;
    glow.color.copy(tl).lerp(WHITE, flash * 0.7);
  };
  g.userData.anim(0, 9, 0);
}
// 隆壁：うすい板。ふちと継ぎ目が部隊色に光り、削れるとひびが3段階でふえる
function makeWall(w) {
  const o = new THREE.Group(); o.userData.t0 = w.t0 ?? S.t;
  const LG = !!w.ledge;   // 建物の横から生えた棚：厚さ（T）の向きが壁の外向き。生えるときは壁の面から外へのびる
  const inner = new THREE.Group(); inner.position.set(w.x, LG ? w.z0 : 0, w.y); inner.rotation.y = -w.a; o.add(inner);
  const L = w.len, H = LG ? w.z1 - w.z0 : WALL_H, T = w.th;
  const pv = new THREE.Group(); inner.add(pv); if (LG) pv.position.z = -T / 2;   // のびる根もと（棚は壁の面）
  const cg = new THREE.Group(); pv.add(cg); if (LG) cg.position.z = T / 2;
  const mat = toon(S.weather === 'snow' ? '#cfccc4' : '#a59d8d'); mat.emissive = new THREE.Color('#ffffff'); mat.emissiveIntensity = 0;
  const geo = new THREE.BoxGeometry(L, H, T), m = new THREE.Mesh(geo, mat); m.position.y = H / 2; m.castShadow = m.receiveShadow = true; cg.add(m); addEdges(cg, geo, m);
  // 光るふち：上のへり・両はし・面の横の継ぎ目（両面）。棚は先のへりと上の面の筋
  const em = [[new THREE.BoxGeometry(L + 0.04, 0.1, T + 0.04), M4(0, H + 0.02, 0)]];
  if (LG) {
    em.length = 0;
    em.push([new THREE.BoxGeometry(L + 0.04, H + 0.04, 0.08), M4(0, H / 2, T / 2 + 0.01)], [new THREE.BoxGeometry(L + 0.3, H + 0.3, 0.06), M4(0, H / 2, -T / 2 + 0.03)]);
    for (const sx of [-1, 1]) em.push([new THREE.BoxGeometry(0.07, H + 0.04, T), M4(sx * (L / 2 + 0.01), H / 2, 0)]);
    for (const z of [-T * 0.17, T * 0.17]) em.push([new THREE.BoxGeometry(L - 0.4, 0.02, 0.035), M4(0, H + 0.005, z)]);
  } else {
    em.push([new THREE.BoxGeometry(L + 0.2, 0.06, T + 0.3), M4(0, 0.03, 0)]);
    for (const sx of [-1, 1]) em.push([new THREE.BoxGeometry(0.07, H, T + 0.04), M4(sx * (L / 2 + 0.01), H / 2, 0)]);
    for (const sz of [-1, 1]) for (const y of [H * 0.36, H * 0.72]) em.push([new THREE.BoxGeometry(L - 0.4, 0.035, 0.02), M4(0, y, sz * (T / 2 + 0.005))]);
  }
  const gc = new THREE.Color(TEAMS[w.team].col).lerp(WHITE, 0.45), glow = new THREE.MeshBasicMaterial({ color: gc.clone() });
  cg.add(new THREE.Mesh(mergeGeo(em), glow));
  // ひび：段階ごとにぎざぎざの線を両面へ
  let sd = (w.x * 13.7 + w.y * 7.3) | 0; const rnd = () => (sd = (sd * 9301 + 49297) % 233280) / 233280;
  const crackMat = new THREE.LineBasicMaterial({ color: '#2a2622' }), cracks = [];
  for (let s = 0; s < 3; s++) {
    const pts = [];
    const VH = LG ? T : H;   // ひびを描く面の縦の大きさ（棚は上と下の面）
    for (let n = 0; n < 2 + s; n++) {
      let x = (rnd() - 0.5) * (L - 1), y = (LG ? 0.3 : 0.6) + rnd() * (VH - (LG ? 0.6 : 1.2)), a = rnd() * 6.28;
      for (let q = 0; q < 5 + s * 2; q++) {
        a += (rnd() - 0.5) * 1.6; const l = 0.25 + rnd() * 0.45, x2 = clamp(x + Math.cos(a) * l, -L / 2 + 0.05, L / 2 - 0.05), y2 = clamp(y + Math.sin(a) * l, 0.05, VH - 0.05);
        if (LG) for (const yy of [H + 0.012, -0.012]) pts.push(new THREE.Vector3(x, yy, y - T / 2), new THREE.Vector3(x2, yy, y2 - T / 2));
        else for (const z of [T / 2 + 0.012, -T / 2 - 0.012]) pts.push(new THREE.Vector3(x, y, z), new THREE.Vector3(x2, y2, z));
        x = x2; y = y2;
      }
    }
    const ln = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), crackMat); ln.visible = false; cg.add(ln); cracks.push(ln);
  }
  Object.assign(o.userData, { mat, glow, gc, cracks, pv, ledge: LG });
  V3.dyn.add(o); V3.wm.set(w, o);
  return o;
}
// 曲射弾の軌道の下見：自分が曲射弾を起動しているあいだ、決めた線（経由点つき）を出す。
// 建物や壁にぶつかる所から先は赤くうすく、射程の先は出さない
function routePreview() {
  const MAXP = 400;
  if (!V3.route) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3));
    V3.route = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthTest: false }));
    V3.route.frustumCulled = false; V3.route.renderOrder = 20; V3.dyn.add(V3.route);
    const wm = new THREE.MeshBasicMaterial({ color: SHOOT_COL, transparent: true, opacity: 0.85, depthTest: false });
    V3.routeWp = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), wm); m.renderOrder = 21; m.visible = false; V3.dyn.add(m); return m; });
  }
  const u = S.player, line = V3.route;
  const side = u && u.alive ? (u.gear('m') === 'kyoku' && u.canUse('m', 'kyoku') ? 'm' : u.gear('s') === 'kyoku' && u.canUse('s', 'kyoku') ? 's' : null) : null;
  V3.routeWp.forEach((m, i) => { const p = side && u.curvePts && u.curvePts[i]; m.visible = !!p; if (p) { m.position.set(p.x, p.z, p.y); m.rotation.y = S.t * 2; } });   // 曲がり目
  if (!side || !R.aim) { line.visible = false; return; }
  const rg = GEARS.kyoku.rng * PRESETS[u.preset].r, [ax, ay] = aimPoint(u);
  const plan = curvePlan(u, ax, ay, rg), pos = line.geometry.attributes.position, col = line.geometry.attributes.color;
  const ok = new THREE.Color(SHOOT_COL).lerp(WHITE, 0.2), bad = new THREE.Color('#d0583e');
  let n = 0;
  for (const pa of plan.paths) {
    const P = pa.P, C = pa.C;
    let hit = false;
    for (let i = 1; i < P.length && n < MAXP - 1 && C[i - 1] < rg; i++) {
      const a = P[i - 1], b = P[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!hit && l > 1e-4 && rayCast(a[0], a[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l, l, a[2], (b[2] - a[2]) / l)) hit = true;
      if (i % 2 && !hit) continue;   // 点線
      const c = hit ? bad : ok, k = hit ? 0.35 : 1;
      pos.setXYZ(n, a[0], a[2], a[1]); col.setXYZ(n++, c.r * k, c.g * k, c.b * k);
      pos.setXYZ(n, b[0], b[2], b[1]); col.setXYZ(n++, c.r * k, c.g * k, c.b * k);
    }
  }
  line.geometry.setDrawRange(0, n); pos.needsUpdate = true; col.needsUpdate = true;
  line.visible = n > 0;
}
// 障壁の模様：六角形のパネルが並ぶ（つなぎ目がつながる絵）。色は材料のほうで緑青（ミント）にする
// 1枚の絵に 横2列 × 縦2段 の六角形（とがった頭）。六角形の半径を r とすると、絵1枚は 横 2√3r × 縦 3r
const HEX_TILE = [2 * Math.sqrt(3), 3];
function barrierTex() {
  if (V3.barTex) return V3.barTex;
  V3.barTex = canvasTex(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const sx = w / HEX_TILE[0], sy = h / HEX_TILE[1], hw = Math.sqrt(3);
    const hex = (cx, cy, k) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; const x = (cx + Math.cos(a) * k) * sx, y = (cy + Math.sin(a) * k) * sy; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.closePath(); };
    for (let row = -1; row <= 2; row++) for (let col = -1; col <= 2; col++) {
      const cx = col * hw + (row & 1 ? hw / 2 : 0), cy = row * 1.5;
      const id = ((row % 2) + 2) % 2 * 2 + ((col % 2) + 2) % 2;   // 絵のつなぎ目で同じ六角形が同じ明るさになるように
      c.fillStyle = `rgba(255,255,255,${[0.16, 0.26, 0.2, 0.12][id]})`; hex(cx, cy, 0.9); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 2; hex(cx, cy, 0.98); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; hex(cx, cy, 0.72); c.stroke();
    }
  });
  V3.barTex.wrapS = V3.barTex.wrapT = THREE.RepeatWrapping;
  return V3.barTex;
}
// 障壁の形に合わせて、六角形が同じ大きさ（半径 HR m）に見えるよう UV をのばす。lu・lv は面の横と縦の長さ（m）
function hexUV(geo, lu, lv, HR) { const uv = geo.attributes.uv, ku = lu / (HEX_TILE[0] * HR), kv = lv / (HEX_TILE[1] * HR); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ku, uv.getY(i) * kv); uv.needsUpdate = true; return geo; }
// 障壁のふち：上下の明るい帯と、両はしの縦の光（参考の動画の障壁のように、ふちだけくっきり光る）
function shieldRim(r, h, t0, tl, full) {
  const L = [], c = new THREE.Color(FXC.mint).lerp(WHITE, 0.35).getStyle();
  if (full) { L.push([new THREE.TorusGeometry(Math.sqrt(Math.max(0.01, r * r - 1.1 * 1.1)), 0.03, 6, 40), M4(0, -1.08, 0, Math.PI / 2, 0, 0), c]); return mergeGeo(L); }   // 地面にふれる輪
  for (const y of [-h / 2, h / 2]) L.push([new THREE.CylinderGeometry(r * 1.004, r * 1.004, 0.045, 24, 1, true, t0, tl), M4(0, y, 0), c]);
  for (const t of [t0, t0 + tl]) L.push([new THREE.BoxGeometry(0.035, h, 0.035), M4(r * Math.sin(t), 0, r * Math.cos(t)), c]);
  return mergeGeo(L);
}
const unitY = u => (u.z || 0) - (!u.air && (u.z || 0) < 0.05 && inWater(u.x, u.y) ? 0.45 : 0);   // 運河では腰まで水につかる
// スコープの画角（せまいほど大きく見える）と倍率の表示
const SCOPE = { chou: { fov: 10, mag: 6 }, juu2: { fov: 13, mag: 5 }, soku: { fov: 19, mag: 3 } };

// ===== 両手で持つ =====
// 武器を1つだけ使っているとき（反対の手が空き・障壁・外套など）は両手で持つ。武器は体の前の置き場 o.rifle に置き、両腕をそこへのばす。
// HOLD：置き場の位置 pos・体のひねり s（負＝左肩が前）・右手 r と左手 l の武器の上の位置（武器の前向きが +x）・撃った反動 kick
const HOLD = {
  chou:    { pos: [0.3, 1.36, 0.1], s: -0.5, r: [0, -0.07], l: [0.4, -0.01], kick: 0.42, kt: 0.34, back: 0.16 },
  juu2:    { pos: [0.3, 1.36, 0.1], s: -0.5, r: [0, -0.08], l: [0.38, -0.03], kick: 0.62, kt: 0.45, back: 0.24 },
  soku:    { pos: [0.3, 1.36, 0.1], s: -0.5, r: [0, -0.07], l: [0.36, 0.0], kick: 0.24, kt: 0.24, back: 0.1 },
  juu:     { pos: [0.3, 1.33, 0.1], s: -0.42, r: [0, -0.09], l: [0.4, -0.04], kick: 0.05 },
  sandan:  { pos: [0.3, 1.33, 0.1], s: -0.42, r: [0, -0.09], l: [0.32, -0.07], kick: 0.18 },
  tekidan: { pos: [0.3, 1.33, 0.1], s: -0.4, r: [-0.04, -0.09], l: [0.36, -0.04], kick: 0.16 },
  kenjuu:  { pos: [0.56, 1.42, 0.02], s: 0, r: [-0.01, -0.08, 0.02], l: [-0.01, -0.09, -0.045], kick: 0.12 },   // 拳銃：両腕をまっすぐ前へ
  kikan:   { pos: [0.34, 1.04, 0.14], s: -0.3, r: [-0.1, -0.02], l: [0.08, 0.15], kick: 0.03, hip: true },   // 機関砲：腰だめ
  tachi:   { sword: true, r: [0.04, 0], l: [-0.13, 0] },   // 太刀：つかを両手でにぎる
};
// ===== 剣の振り =====
// 時間割（秒）：構えから刃を引く wind → 一気に振りぬく strike → 振りぬいた形で止まる hold → 構えにもどる back
const SW_T = { wind: 0.04, strike: 0.09, hold: 0.2, back: 0.28 };
const SW_END = SW_T.wind + SW_T.strike + SW_T.hold + SW_T.back;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// いまどの段か。e は踏みこみの強さ（0〜1：腰を落として前へ体をあずける）
function swingPhase(atk) {
  const T = SW_T;
  if (atk < 0 || atk >= SW_END) return null;
  if (atk < T.wind) { const t = atk / T.wind; return { ph: 'wind', t, e: 0.45 * smooth(t) }; }
  let a = atk - T.wind;
  if (a < T.strike) { const t = a / T.strike; return { ph: 'strike', t, e: 0.45 + 0.55 * smooth(t) }; }
  a -= T.strike;
  if (a < T.hold) return { ph: 'hold', t: a / T.hold, e: 1 };
  a -= T.hold;
  const t = a / T.back; return { ph: 'back', t, e: 1 - smooth(t) };
}
// 太刀（両手）の型。p 置き場の位置・r 向き（XYZ、刃の前向きが +x）・s 体のひねり（＋が左向き）
// 振りは W 引いた所 → C 刃が前へのびきる所 → F 振りぬいた所。照準の上下で、見下ろす＝振りおろし／正面＝右から左へ薙ぐ／見上げる＝切り上げ
const SWORD = {
  guard: { p: [0.38, 1.2, 0.1], r: [0, -0.3, -0.3], s: -0.25 },
  down:  { W: { p: [0.02, 2.0, 0.2], r: [0, -0.15, 2.35], s: -0.2 }, C: { p: [0.62, 1.45, 0.03], r: [0, 0, 0.1], s: 0.05 }, F: { p: [0.4, 0.78, -0.12], r: [0, 0.3, -1.25], s: 0.25 } },
  level: { W: { p: [0.08, 1.42, 0.5], r: [0, -2.05, 0.18], s: -0.55 }, C: { p: [0.62, 1.32, 0.05], r: [0, 0, 0], s: 0 }, F: { p: [0.12, 1.28, -0.56], r: [0, 2.05, -0.12], s: 0.6 } },
  up:    { W: { p: [0.36, 0.76, 0.3], r: [0, -0.5, -1.3], s: -0.3 }, C: { p: [0.62, 1.25, 0.05], r: [0, 0, 0.25], s: 0 }, F: { p: [0.18, 2.02, -0.1], r: [0, 0.3, 2.05], s: 0.25 } },
};
// 槍・鎌（替刃）の構え：長いので前下がりにせず、少し上へ向けて持つ（鎌の刃は下へ垂れる）
const FORM_GUARD = { p: [0.4, 1.22, 0.1], r: [0, -0.35, 0.22], s: -0.25 };
// 槍の突き：うしろへ引いて、体をひねりながら前へまっすぐ突き出す
const THRUST = { W: { p: [0.02, 1.32, 0.08], r: [0, 0, 0.04], s: -0.4 }, C: { p: [0.8, 1.35, 0.02], r: [0, 0, 0], s: 0.22 }, F: { p: [0.74, 1.33, 0.02], r: [0, 0, -0.03], s: 0.16 } };
// 鍔迫り合いの構え（両手）：つかを胸の前に寄せ、刃を前上へ立てる。相手の刃と2人のまん中で交わる
const LOCK_KEY = { p: [0.3, 1.22, -0.03], r: [0.2, 0.12, 1.05], s: -0.12 };
// 振りの向き（-1 見下ろす〜0 正面〜1 見上げる）を、振りはじめの照準の上下の角度から
const swingDir = pitch => clamp(pitch / 0.45, -1, 1);
const lerpKey = (a, b, t) => ({ p: lerpA(a.p, b.p, t), r: lerpA(a.r, b.r, t), s: a.s + (b.s - a.s) * t });
const mirrorKey = k => ({ p: [k.p[0], k.p[1], -k.p[2]], r: [-k.r[0], -k.r[1], k.r[2]], s: -k.s });   // 左右反対（返しの振り）
// 向き d と、返しの振りか alt から W・C・F
function swingKeys(d, alt) {
  const w = Math.abs(d), X = d < 0 ? SWORD.down : SWORD.up, L = SWORD.level;
  const K = ['W', 'C', 'F'].map(n => lerpKey(L[n], X[n], w));
  return alt ? K.map(mirrorKey) : K;
}
// 型 a → b の t の所（向きは四元数でなめらかにつなぐ）
const SW_QA = new THREE.Quaternion(), SW_QB = new THREE.Quaternion(), SW_QO = new THREE.Quaternion(), SW_E = new THREE.Euler();
function blendKey(a, b, t, outQ) {
  SW_QA.setFromEuler(SW_E.set(a.r[0], a.r[1], a.r[2])); SW_QB.setFromEuler(SW_E.set(b.r[0], b.r[1], b.r[2]));
  outQ.copy(SW_QA).slerp(SW_QB, t);
  return { p: lerpA(a.p, b.p, t), s: a.s + (b.s - a.s) * t };
}
const ARM_DOWN = new THREE.Vector3(0, -1, 0), ARM_V = new THREE.Vector3(), HOLD_V = new THREE.Vector3();
const lerpA = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// 上下の向き：自分は照準の先、AIは狙っている相手
function aimPitch(u, y) {
  if (u.isPlayer && R.aim && R.aim.h !== undefined) return Math.atan2(R.aim.h - (y + 1.4), Math.max(1, Math.hypot(R.aim.x - u.x, R.aim.z - u.y)));
  if (u.ai && u.ai.tgt && u.ai.tgt.alive) { const t = u.ai.tgt; return Math.atan2(unitY(t) + 1.1 - (y + 1.4), Math.max(1, Math.hypot(t.x - u.x, t.y - u.y))); }
  return 0;
}
function holdPose(u, o, y, k, atk, gid) {
  const H = HOLD[gid];
  let s, p, r, q = null;
  if (H.sword) {
    // 槍（替刃）は突き。伸刃の斬撃は横薙ぎ。ふつうの斬りは照準の上下と、続けて振ったときは左右を返す
    const tfm = gid === 'tachi' ? tachiForm(u) : null, G = tfm ? FORM_GUARD : SWORD.guard, [W, Cc, F] = u.optT === u.atkT ? swingKeys(0, false) : tachiForm(u) === 'yari' && gid === 'tachi' ? [THRUST.W, THRUST.C, THRUST.F] : swingKeys(o.swD || 0, o.swAlt), ph = swingPhase(atk);
    q = SW_QO;
    let k;
    if (u.lock) {   // 鍔迫り合い：刃を立てて前で合わせ、押しぐあいで前後し、細かくふるえる
      const v = u.lock.bal * (u.lock.a === u ? 1 : -1), sh = Math.sin(S.t * 47 + o.phase * 3) * 0.03;
      k = blendKey(LOCK_KEY, LOCK_KEY, 0, q); q.multiply(SW_QB.setFromEuler(SW_E.set(0, 0, sh - v * 0.14)));
      k.p[0] += v * 0.07;
    }
    else if (!ph) { k = blendKey(G, G, 0, q); q.multiply(SW_QB.setFromEuler(SW_E.set(0, 0, Math.sin(S.t * 1.7 + o.phase) * 0.03))); }   // 構えは少し息をする
    else if (ph.ph === 'wind') k = blendKey(G, W, smooth(ph.t), q);   // 刃を引く
    else if (ph.ph === 'strike') { const t = ph.t * ph.t * (2 - ph.t);   // 振りぬき：はじめから速く、のびきる所を通って
      k = t < 0.5 ? blendKey(W, Cc, t * 2, q) : blendKey(Cc, F, t * 2 - 1, q); }
    else if (ph.ph === 'hold') { const back = Math.sin(ph.t * Math.PI) * 0.06; k = blendKey(F, Cc, back, q); }   // 振りぬいた形のまま、勢いで少しゆれる
    else k = blendKey(F, G, smooth(ph.t), q);   // 構えにもどる
    p = k.p; s = k.s;
  } else {
    const run = k > 0.7 && atk > 1.2;   // 走るときは銃口を下げる
    const kt = H.kt || 0.18, kick = atk < kt ? Math.pow(1 - atk / kt, 2) : 0;   // 狙撃銃は大きく長くはね上がる
    s = H.s * (1 - 0.45 * k);
    p = H.pos.slice(); p[0] -= kick * (H.back || 0.05); p[1] += kick * (H.back || 0) * 0.5;
    const pit = H.hip ? clamp(aimPitch(u, y), -0.35, 0.35) : clamp(aimPitch(u, y), -0.6, 0.6);
    r = [0, 0, run ? -0.55 : pit + kick * H.kick];
  }
  o.body.rotation.y = -u.ang + s; o.aimG.rotation.y = -s;
  o.rifle.position.set(p[0], p[1], p[2]);
  if (q) o.rifle.quaternion.copy(q); else o.rifle.rotation.set(r[0], r[1], r[2]);
  o.rifle.updateMatrix();
  const cs = Math.cos(-s), ss = Math.sin(-s);
  const ws = wScale(gid);   // 大きくした武器は、手の位置も同じだけ外へ
  const toBody = q => { HOLD_V.set(q[0] * ws, q[1] * ws, (q[2] || 0) * ws).applyMatrix4(o.rifle.matrix); return [HOLD_V.x * cs + HOLD_V.z * ss, HOLD_V.y, -HOLD_V.x * ss + HOLD_V.z * cs]; };   // 武器の上の点 → 体の中の点
  const reach = (arm, sz, q) => {
    ARM_V.set(q[0], q[1] - 1.5, q[2] - sz);
    const len = ARM_V.length(); ARM_V.divideScalar(len || 1);
    arm.quaternion.setFromUnitVectors(ARM_DOWN, ARM_V);
    arm.scale.y = clamp(len / 0.62, 0.32, 1);   // 届く長さに（ひじを曲げたように見える）
  };
  reach(o.parts.rarm, o.parts.rarm.position.z, toBody(H.r));   // 肩の横の位置（体の形で 0.3 か 0.275）
  reach(o.parts.larm, o.parts.larm.position.z, toBody(H.l));
}
// 片手の刃の型：右腕 z（前へ上げる）・y（上げた腕を横へ回す、＋は左へ）・手首 h（-1.57 で刃が腕の先へまっすぐのびる）・体のひねり s
const ONE = {
  down:  { W: { z: 3.05, y: -0.25, h: -1.1, s: -0.15 }, C: { z: 1.5, y: 0, h: -1.52, s: 0.05 }, F: { z: 0.1, y: 0.45, h: -1.3, s: 0.2 } },
  level: { W: { z: 1.45, y: -1.6, h: -1.0, s: -0.45 }, C: { z: 1.5, y: 0, h: -1.55, s: 0 }, F: { z: 1.35, y: 1.75, h: -1.4, s: 0.5 } },
  up:    { W: { z: 0.05, y: -0.45, h: -1.15, s: -0.2 }, C: { z: 1.45, y: 0, h: -1.5, s: 0 }, F: { z: 2.95, y: 0.35, h: -1.3, s: 0.2 } },
};
const lerpO = (a, b, t) => ({ z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, s: a.s + (b.s - a.s) * t });
function oneHandSwing(u, o, P, ph, rest) {
  const d = o.swD || 0, w = Math.abs(d), X = d < 0 ? ONE.down : ONE.up;
  const [W, Cc, F] = ['W', 'C', 'F'].map(n => { const k = lerpO(ONE.level[n], X[n], w); return o.swAlt ? { ...k, y: -k.y, s: -k.s } : k; });
  const G = { z: rest, y: 0, h: -0.85, s: 0 };
  let k;
  if (ph.ph === 'wind') k = lerpO(G, W, smooth(ph.t));
  else if (ph.ph === 'strike') { const t = ph.t * ph.t * (2 - ph.t); k = t < 0.5 ? lerpO(W, Cc, t * 2) : lerpO(Cc, F, t * 2 - 1); }
  else if (ph.ph === 'hold') k = lerpO(F, Cc, Math.sin(ph.t * Math.PI) * 0.06);
  else k = lerpO(F, G, smooth(ph.t));
  P.rarm.rotation.z = k.z; P.rarm.rotation.y = k.y; o.hand.rotation.z = k.h;
  o.body.rotation.y = -u.ang + k.s;
}
// 振るときの足と体：右足を前・左足を後ろにひらいて腰を落とし、上体を前へ倒して少し踏みこむ（地上だけ足をひらく）
function swingStance(u, o, P, ph, sw) {
  if (!ph) { o.body.rotation.z = 0; o.body.position.set(0, 0, 0); return; }
  const e = ph.e, lean = 0.26 * e, fwd = 0.28 * e;
  o.body.rotation.z = -lean;
  let drop = 0;
  if (!u.air) {
    P.rleg.rotation.z = sw * (1 - e) + 0.62 * e + lean; P.lleg.rotation.z = -sw * (1 - e) - 0.5 * e + lean;   // 体を倒した分は脚でもどす
    drop = 0.86 * (1 - Math.cos(0.56 * e));
  }
  o.body.position.set(Math.cos(u.ang) * fwd, -drop, Math.sin(u.ang) * fwd);
}
// 合成弾：胸の前で、両手の光の立方体が回りながら近づいて1つになる。できあがったら1つの立方体が脈打つ
function compFxSync(u, o) {
  const c = u.comp;
  if (!c) { if (o.cf) o.cf.visible = false; return; }
  if (!o.cf) {
    const tc = new THREE.Color(TEAMS[u.team].col).lerp(new THREE.Color('#ffffff'), 0.5);
    const mat = () => new THREE.MeshBasicMaterial({ color: tc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const geo = V3.cfGeo || (V3.cfGeo = Object.assign(new THREE.BoxGeometry(0.17, 0.17, 0.17), { shared: true }));
    const g = new THREE.Group(), a = new THREE.Mesh(geo, mat()), b = new THREE.Mesh(geo, mat());
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: V3.softTex, color: tc, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    g.add(a, b, core); g.userData = { a, b, core }; o.g.add(g); o.cf = g;
  }
  const g = o.cf, k = c.ready ? 1 : clamp(c.t / C.COMP_T, 0, 1), fx = Math.cos(u.ang), fz = Math.sin(u.ang);
  const { a, b, core } = g.userData, sep = (1 - k) * 0.45, spin = S.t * (4 + k * 9), pulse = c.ready ? Math.sin(S.t * 9) : 0;
  g.visible = true; g.position.set(fx * 0.62, 1.2, fz * 0.62);
  a.position.set(-fz * sep, Math.sin(spin) * 0.06, fx * sep); b.position.set(fz * sep, -Math.sin(spin) * 0.06, -fx * sep);
  a.rotation.set(spin, spin * 0.7, 0); b.rotation.set(-spin, spin * 0.5, 0);
  a.scale.setScalar(c.ready ? 1.35 + pulse * 0.15 : 0.8 + k * 0.4); b.visible = !c.ready; b.scale.setScalar(0.8 + k * 0.4);
  core.scale.setScalar(0.3 + k * 0.6 + pulse * 0.1); core.material.opacity = 0.35 + k * 0.5;
}
function syncUnit(u, o, show, dt) {
  if (!u.alive) {
    if (o.alive) { o.alive = false; o.g.visible = false; }
    return;
  }
  o.g.visible = show && !(u === R.follow && R.camNear);
  if (!show) return;
  { const fr = u.tr / u.maxT, lv = fr < 0.1 ? 3 : fr < 0.2 ? 2 : fr < 0.35 ? 1 : 0;   // 体のひび
    if (lv !== o.crackLv) { o.crackLv = lv; o.cracks.forEach((ls, i) => ls.forEach(l => { l.visible = i < lv; })); } }
  const y = unitY(u);
  o.g.position.set(u.x, y, u.y);
  o.body.rotation.y = -u.ang;
  compFxSync(u, o);
  // 歩き・走り（GAIT の関節の角度の表で動かす）。速さで歩き⇔走りをまぜ、1秒あたりの歩数も速さで決める
  //  腰の高さは「接地している脚が地面にとどく高さ」（歩きは足が真下のとき高く、走りはひざが曲がって低い）。走りは両足が浮く間に少し上がる
  //  横・後ろへ動くときは脚の向きを動く方へひねり（±0.7rad まで）、後ろ向きは周期を逆に回す（足がすべって見えないように）
  const gq = typeof Q !== 'undefined' && Q.get('gait');   // 確認用 ?gait=速さ&gp=周期（0〜1）&gdir=動く向き（体の向きからの角度）&land=着地からの秒
  const sp = gq ? +gq : Math.hypot(u.vx, u.vy), kR = Math.min(1, sp / 10), gR = Math.min(1, sp / 1.2);
  const ka = Math.min(1, (dt || 0) * 7);
  o.kS = o.kS === undefined ? kR : o.kS + (kR - o.kS) * ka; o.gS = o.gS === undefined ? gR : o.gS + (gR - o.gS) * ka;
  const k = o.kS, gm0 = o.gS;
  const rel = gq ? +(Q.get('gdir') || 0) : sp > 0.3 ? angDiff(Math.atan2(u.vy, u.vx), u.ang) : 0;
  const back = Math.abs(rel) > 1.95, rel2 = back ? angDiff(rel, Math.PI) : rel;
  // 人の動きの記録 GAIT_MC（06g-gait.js）を速さでまぜて再生する：歩き（〜2.2m/秒）→ 走り（3.5m/秒）→ 全力（9.5m/秒〜、走りの記録を大きくした形）
  const rr = clamp((sp - 2.2) / 1.3, 0, 1), runW = rr * rr * (3 - 2 * rr), spr = clamp((sp - 3.5) / 6, 0, 1);
  // 1秒あたりの周期：歩き 1.3m/秒で 0.89（記録どおり）、走り 3.5m/秒で 1.34、全力 10.5m/秒で約2.3（短距離走の歩数）
  const freq = gaitFreq(sp);
  o.phase += dt * (4 + sp * 0.9);   // 外套のすそ・構えの息の時計（前のまま）
  o.gp = (o.gp || 0) + (sp > 0.2 ? dt * freq * (back ? -1 : 1) : 0);
  if (gq) o.gp = +(Q.get('gp') || 0);
  const gp = ((o.gp % 1) + 1) % 1;
  const cape = u.has('gaitou');
  const GR = gaitPose(gp, runW, spr, clamp(sp / 1.29, 0.3, 1.1), gm0, cape), GL = gaitPose(gp + 0.5, runW, spr, clamp(sp / 1.29, 0.3, 1.1), gm0, cape);
  const LR_ = { h: GR.th, k: GR.kn }, LL_ = { h: GL.th, k: GL.kn };
  const sw = LR_.h;   // 右のもも（前が＋）
  o.knee = { r: LR_.k, l: LL_.k }; o.kneeOn = !u.air;
  // 腰の高さ：もも 0.41m・すね 0.45m。低いほうの足が地面にとどく高さ＋記録で両足が浮いている分
  //  2026-12-21（ユーザーが貼った理学療法士の記事「骨盤・脊柱から足の指まで」を取りこみ）：足首の真下ではなく「靴のいちばん低い所」を床にあてる。
  //  足首の関節がないので、すねが前へ傾くとかかとが、うしろへ傾く（けり出し）とつま先が下がる。その分だけ腰を上げる（かかとが浮いて見える）
  const SHOE_TOE = 0.13, SHOE_HEEL = 0.05;
  const legV = L => { const s = L.h - L.k; return 0.41 * Math.cos(L.h) + 0.45 * Math.cos(s) + (s > 0 ? SHOE_HEEL : SHOE_TOE) * Math.sin(Math.abs(s)) * 0.85; };
  o.hipY = (Math.max(legV(LR_), legV(LL_)) - 0.86) + GR.lift;
  //  骨盤の横の移動：体重がのった足の上へ（片足で立つ間のまん中でいちばん）。歩き 約24mm・走り 約12mm。足は床にとどめる（脚の角度で打ちけす）
  o.sway = u.air ? 0 : (0.024 * (1 - runW) + 0.012 * runW) * Math.sin(2 * Math.PI * gp) * gm0 * clamp(sp / 0.8, 0, 1);
  // 脚の向き：動く方へ
  const yawT = u.air ? 0 : -clamp(rel2, -0.7, 0.7) * Math.min(1, sp / 0.8);
  o.legYaw = (o.legYaw || 0) + (yawT - (o.legYaw || 0)) * Math.min(1, (dt || 0) * 10);
  // 着地：ひざをしずめて、ゆっくりもどす
  if (o.wasAir && !u.air) o.landT = S.t;
  if (!o.wasAir && u.air && u.vz>1) o.takeoffT=S.t;
  o.wasAir = !!u.air;
  const la = S.t - (o.landT ?? -9); o.landK = la < 0.35 ? 0.55 * Math.sin(Math.min(1, la / 0.06) * Math.PI / 2) * (1 - la / 0.35) : 0;
  const P = o.parts;
  // 脚：もも（前後 th・内へ ph）・ひざは skinSync。左は右の記録を半周期ずらして左右を返す
  P.rleg.rotation.set(GR.ph, o.legYaw, sw); P.lleg.rotation.set(-GL.ph, o.legYaw, LL_.h);
  if (u.air) { P.rleg.rotation.set(0, 0, 0.6); P.lleg.rotation.set(0, 0, -0.3); }   // 空中は脚をたたむ
  for (const a of [P.rarm, P.larm]) { a.rotation.x = 0; a.rotation.y = 0; a.scale.y = 1; }
  // 腕：記録の「肩→手首の線」と、ひじの曲げ（縮み）。右腕は ax で体の中心へ、左腕は返す
  const AR = { z: GR.az, x: GR.ax, flex: GR.fl }, AL = { z: GL.az, x: -GL.ax, flex: GL.fl };
  const asw = AR.z;   // 右腕の向き（肩から手への線）
  P.larm.rotation.z = AL.z; P.larm.rotation.x = AL.x;
  o.flex = { r: AR.flex, l: AL.flex };
  // 体：上体の前傾（記録の歩き約0°・走り約7°、全力は少し深く）と、胸のひねり（右脚が前なら右肩はうしろ）・骨盤は胸と逆
  o.gLean = GR.lean;
  o.twist = GR.twist; o.pelv = GR.pelv;
  o.armFast = false;
  if (u.air && !u.lock) { P.larm.rotation.z = 0.35; P.larm.rotation.x = 0.25; o.flex.l = 0.08; }   // 空中は腕を少しひろげてつりあい
  const gm = u.gear('m'), tm = gm ? GEARS[gm].type : '', gs = u.gear('s'), ts = gs ? GEARS[gs].type : '';
  const atk = S.t - u.atkT;
  // 足元を原点に体積を維持して伸縮。攻撃判定とジャンプ軌道は変えない。
  const launch=S.t-(o.takeoffT??-1);
  const pulse=(age,len)=>age>=0&&age<len?Math.sin(Math.PI*age/len)**2:0;
  const impact=tm==='melee'||ts==='melee'?1:.53;
  const squash= -.048*pulse(la,.145)+.013*pulse(la-.12,.17)
       +.031*pulse(launch,.192)+impact*(-.021*pulse(atk,.084)+.024*pulse(atk-.065,.135));
  const breath=(1-gm0)*(u.air?0:1)*Math.sin(S.t*2.19+(o.seed??(o.seed=Math.random()*6.28)));
  const height=1+(squash+breath*.004)*(PFX.calm?.3:1),width=1/Math.sqrt(height);
  if(!o.baseScale)o.baseScale=o.body.scale.clone();
  if(!o.stretch)o.stretch=new THREE.Vector3();
  o.stretch.set(width,height,width);
  o.body.scale.copy(o.baseScale).multiply(o.stretch);
  if (o.swAt !== u.atkT) {   // 振りはじめ：照準の上下で振る向きを決める。前の振りから間がなければ、左右を返して切り返す
    o.swAlt = o.swAt !== undefined && u.atkT - o.swAt < SW_END + 0.45 ? !o.swAlt : false;
    o.swAt = u.atkT; o.swD = swingDir(aimPitch(u, y));
  }
  const swing = u.lock ? null : tm === 'melee' && !(gm === 'tateken' && u.tkMode === 'tate') ? swingPhase(atk) : null;   // 刃を振っている途中か（鍔迫り合いの間は振らない）
  // 両手で持つか：武器が片方の手だけ・両腕がある・HOLD にある。太刀は走るとき片手で後ろへ流す
  const isW = g => !!g && ['melee', 'gun', 'snipe', 'shoot'].includes(GEARS[g].type);
  const mW = isW(gm) && u.canUse('m', gm), sW = isW(gs) && u.canUse('s', gs);
  let hold = mW && !sW ? gm : !mW && sW ? gs : null;
  if (hold && (!HOLD[hold] || u.parts.rarm.lost || u.parts.larm.lost)) hold = null;
  if (hold && HOLD[hold].sword && k > 0.6 && atk > SW_END) hold = null;
  const two = !!hold;
  if (two) holdPose(u, o, y, k, atk, hold);
  else {   // 胸は前へふった腕の側が前へ。骨盤は胸と逆へひねる（脚は胴につながっているので、脚の向きで胸のひねりを打ち消して骨盤の向きに）
    o.body.rotation.y = -u.ang + o.twist;
    if (!u.air) { P.rleg.rotation.y += o.pelv - o.twist; P.lleg.rotation.y += o.pelv - o.twist; }
  }
  if (!u.air && o.landK) { P.rleg.rotation.z += o.landK * 0.5; P.lleg.rotation.z += o.landK * 0.5; }   // 着地：ももを前へ出してひざをしずめる
  // 盾剣の盾モード：腕を前へ上げて、盾の面を前に向ける（o.tkm は 0 剣〜1 盾 へなめらかに）
  o.tkm = (o.tkm || 0) + (((gm === 'tateken' || gs === 'tateken') && u.tkMode === 'tate' ? 1 : 0) - (o.tkm || 0)) * Math.min(1, dt * 10);
  if (two) { /* 腕は holdPose で決めた */ }
  else if (gm === 'tateken' && o.tkm > 0.02 && !(atk < 0.25 && o.tkm < 0.5)) {
    const push = atk < 0.22 ? 1 - atk / 0.22 : 0, rest = asw * 0.8 + 0.3, up = 1.2 + push * 0.25;
    P.rarm.rotation.z = rest + (up - rest) * o.tkm;
    o.hand.rotation.z = -0.85 + (-up + 0.85) * o.tkm;   // 武器の前向き（x）が体の前を向く
  }
  else if (u.lock) { const v = u.lock.bal * (u.lock.a === u ? 1 : -1); P.rarm.rotation.z = 1.55 + v * 0.1; P.rarm.rotation.y = 0; o.hand.rotation.z = -0.45 + Math.sin(S.t * 47 + o.phase * 3) * 0.04; }   // 片手の刃の鍔迫り合い：腕を前へ、刃を立てる
  else if (gm === 'hari' && S.t - (u.thrT ?? -99) < 0.34) {   // 変形刃の伸ばし突き：腕をまっすぐ前へ、刃先を前に向ける（刃は weaponMesh の spike がのびる）
    const a = S.t - u.thrT, e = a < 0.05 ? a / 0.05 : a < 0.2 ? 1 : 1 - (a - 0.2) / 0.14;
    P.rarm.rotation.z = 0.3 + 1.25 * e; P.rarm.rotation.y = 0; o.hand.rotation.z = -0.85 - 0.65 * e;
  }
  else if (swing) oneHandSwing(u, o, P, swing, asw * 0.6 + 0.3);   // 片手の刃：腕いっぱいにのばして振る
  else if (tm === 'gun' || tm === 'snipe') { P.rarm.rotation.z = 1.5; P.larm.rotation.z = 1.35; P.larm.rotation.x = 0.4; }
  else if (tm === 'shoot') P.rarm.rotation.z = atk < 0.3 ? 1.5 : 0.5;
  else { P.rarm.rotation.z = asw + (tm === 'melee' ? 0.3 : 0); P.rarm.rotation.x = AR.x; if (u.air && !u.lock) { P.rarm.rotation.z = 0.35; P.rarm.rotation.x = -0.25; o.flex.r = 0.08; } }
  for (const p of ['rarm', 'larm', 'rleg', 'lleg']) P[p].visible = !u.parts[p].lost;
  const tfm = tachiForm(u), hfm = hariForm(u), wid = g => g === 'tachi' && tfm ? 'tachi#' + tfm : g === 'hari' && hfm ? 'hari#' + hfm : g;   // 替刃で変えた太刀の形・変形刃の形
  const wk = two ? wid(hold) + '@2' : gm && u.canUse('m', gm) ? wid(gm) : '';
  const swap = (h, k) => { h.children.forEach(disposeTree); h.clear(); h.add(weaponMesh(k, TEAMS[u.team].col)); };
  if (wk !== o.wKey) {
    if (two) { swap(o.rifle, wid(hold)); swap(o.hand, ''); }   // 両手のときは体の前の置き場に
    else { swap(o.hand, wk); swap(o.rifle, ''); }
    o.wKey = wk; o.hand.rotation.z = tm === 'gun' || tm === 'snipe' ? -1.5 : tm === 'melee' ? -0.85 : -1.4;   // 刃は前下がりに構える
  }
  // 左手（サブ）のギアも持たせる。銃を両手で構えているときは手首の発生器だけ
  const sk = two ? '' : gs && u.canUse('s', gs) && gs !== 'gaitou' && gs !== 'toumei' ? ((tm === 'gun' || tm === 'snipe') && (ts === 'gun' || ts === 'snipe' || ts === 'melee') ? 'shield' : wid(gs)) : '';   // 両手で構えているときは左手は銃身の上
  if (sk !== o.sKey) { swap(o.hand2, sk); o.sKey = sk; }
  if (two) { /* 左腕も holdPose */ }
  else if (ts === 'shoot' && !(tm === 'gun' || tm === 'snipe')) P.larm.rotation.z = atk < 0.3 ? 1.3 : 0.55;
  else if (ts === 'melee' && !(tm === 'gun' || tm === 'snipe')) P.larm.rotation.z = 0.35 + (AL.z - 0.2) * 0.6;
  for (const [h, g] of [[o.hand, gm], [o.hand2, gs]]) { const w = h.children[0]; if (w && g === 'tateken' && w.userData.tgt !== undefined) w.userData.tgt = u.tkMode === 'tate' ? 1 : 0; }   // 盾剣の変形
  if (!two && tm === 'melee' && !swing && !u.lock && !(gm === 'tateken' && o.tkm >= 0.02)) o.hand.rotation.z = -0.85;   // 振り終えたら刃を前下がりの構えへ
  // 片手で振るときは、空いた左腕を反対へひらいて体の釣り合いをとる
  if (swing && !two && !['shoot', 'gun', 'snipe'].includes(ts) && swing.ph !== 'wind') { const f = swing.e; P.larm.rotation.x = 0.95 * f; P.larm.rotation.z = -0.35 * f; }
  const lockPh = u.lock ? { e: 0.55 + 0.3 * Math.max(0, u.lock.bal * (u.lock.a === u ? 1 : -1)) } : null;   // 鍔迫り合いは踏んばって前へ体をあずける（押している方ほど深く）
  swingStance(u, o, P, swing || lockPh, sw);
  if(!u.air && !swing && !lockPh){
    const rest=1-gm0;
    P.rleg.rotation.x-=.116*rest; P.lleg.rotation.x+=.116*rest;
    P.rleg.rotation.z+=.095*rest; P.lleg.rotation.z-=.095*rest;
    P.rleg.rotation.y-=.13*rest; P.lleg.rotation.y+=.13*rest;
  }
  if (swing || lockPh) o.kneeOn = false;   // 振るときの足は swingStance の形（ひざは脚の向きから）   // 振るときは足を前後にひらいて腰を落とし、体を前へあずける
  if (!swing && !lockPh) {   // 走るときは足もとを軸に少し前へ倒す（構えているときは控えめ・空中はまっすぐ）
    const lt = u.air ? 0 : -o.gLean * (two ? 0.6 : 1);
    o.lean = (o.lean || 0) + (lt - (o.lean || 0)) * Math.min(1, dt * 8); o.body.rotation.z = o.lean;
    if (!u.air) { P.rleg.rotation.z -= o.lean; P.lleg.rotation.z -= o.lean; }   // 脚の角度は地面に対しての記録なので、上体を倒した分をもどす
    // 一歩ごとに体が上下（足が体の真下に来たときがいちばん低い）・着地でしずむ・止まっているときは息で少しだけ
    const bob = u.air ? 0 : o.hipY - 0.86 * (1 - Math.cos((o.landK || 0) * 0.5)) + breath*.002;
    o.body.position.y = bob - (u.air ? .082*pulse(launch,.118) : 0);
    if (o.sway && !two) {   // 骨盤の横の移動（体の右＝右脚の側）。脚はつけねで逆へ回して、足を床の同じ所にとどめる
      const sw = o.sway, a = Math.asin(clamp(sw / 0.86, -0.2, 0.2));
      o.body.position.x = -Math.sin(u.ang) * sw; o.body.position.z = Math.cos(u.ang) * sw;
      P.rleg.rotation.x += a; P.lleg.rotation.x += a;
    }
  } else o.lean = o.body.rotation.z;
  for (const h of [o.hand, o.hand2, o.rifle]) { const w = h.children[0]; if (w && w.userData.anim) w.userData.anim(S.t, atk, dt); if (w && w.userData.spike) w.userData.spike(S.t - (u.thrT ?? -99)); }
  // ひじを曲げない腕（構え・振り・突き・鍔迫り合い）と、手の置き場をひじに合わせる
  const fixR = two || swing || u.lock || tm === 'gun' || tm === 'snipe' || tm === 'shoot' || (gm === 'tateken' && o.tkm > 0.02) || (gm === 'hari' && S.t - (u.thrT ?? -99) < 0.34);
  const fixL = two || tm === 'gun' || tm === 'snipe' || ts === 'shoot' || (swing && !['shoot', 'gun', 'snipe'].includes(ts) && swing.ph !== 'wind');
  if (fixR) o.flex.r = 0; if (fixL) o.flex.l = 0;
  o.gripping=!!two;
  o.armFast = !!(two || swing || u.lock || (gm === 'hari' && S.t - (u.thrT ?? -99) < 0.34));
  o.hand.position.y = -0.62 * (1 - o.flex.r); o.hand2.position.y = -0.62 * (1 - o.flex.l);
  if(P.eyelids){
    const t=(S.t+u.id*.893)%(3.57+.21*(u.id%7));
    P.eyelids.value=t<.166&&!Q.has('noblink')?CW_SS(0,.061,t)*CW_SS(.166,.077,t):0;   // ?noblink=1：顔の確かめ用にまばたきを止める
  }
  if(o.bones && P.head){
    const f=1-Math.exp(-16*Math.min(dt,.1));
    P.head.rotation.y+=f*(clamp(angDiff(-u.ang,o.body.rotation.y),-.46,.46)-P.head.rotation.y);
    P.head.rotation.z+=f*(clamp(aimPitch(u,y)*.56-o.body.rotation.z*.7,-.26,.28)-P.head.rotation.z);
  }
  if (o.bones) skinSync(u, o, dt);   // 骨で曲げる体へ、腕と脚の向きを写す
  o.cape.visible = (u.has('gaitou') || (typeof Q !== 'undefined' && !!Q.get('cape'))) && !(typeof Q !== 'undefined' && Q.get('nocape'));   // 確認用：?nocape=1 で外套を見せない・?cape=1 で全員に着せる
  if (P.emb) P.emb.visible = !o.cape.visible;   // 腕の記章は外套の下にかくれる
  if (o.cape.visible) {   // 背中のすそ：走るほど・跳ぶとうしろへなびき、少しゆれる
    coatDynamics(o,u,sp,dt);
    if (o.cloth && dt > 0 && V3.cam.position.distanceToSquared(o.g.position) < 70 * 70) capeTick(o.cloth, o.phase, sp, u.air);   // 布のはためき（近いときだけ）
  }
  // 障壁
  const si = shieldInfo(u), gi = !si && guardInfo(u);
  const key = si ? (si.full ? 'full' : u.shMode) : gi && gi.kind === 'tate' ? 'tate' : '';
  if (key !== o.shKey) {
    o.sh.geometry.dispose(); o.rim.geometry.dispose();
    const HR = 0.2;   // 六角形の半径（m）
    if (key === 'full') { o.sh.geometry = hexUV(new THREE.SphereGeometry(1.45, 24, 14), 2 * Math.PI * 1.45, Math.PI * 1.45, HR); o.rim.geometry = shieldRim(1.45, 0, 0, 0, true); }
    else if (key === 'tate') { const r = 0.95, h = 1.9, t0 = Math.PI / 2 - 1.25, tl = 2.5; o.sh.geometry = hexUV(new THREE.CylinderGeometry(r, r, h, 16, 1, true, t0, tl), r * tl, h, HR * 0.8); o.rim.geometry = shieldRim(r, h, t0, tl); }   // 盾剣の盾：体の前の低い弧
    else if (key) { const half = key === 'wide' ? 1.3 : 0.5, r = key === 'wide' ? 1.5 : 1.2, h = key === 'wide' ? 2.3 : 1.6, t0 = Math.PI / 2 - half; o.sh.geometry = hexUV(new THREE.CylinderGeometry(r, r, h, 20, 1, true, t0, half * 2), r * half * 2, h, HR); o.rim.geometry = shieldRim(r, h, t0, half * 2); }
    else { o.sh.geometry = new THREE.SphereGeometry(0.1, 4, 4); o.rim.geometry = new THREE.BufferGeometry(); }
    o.shKey = key;
  }
  o.sh.visible = !!key;
  const shv = key === 'tate' ? u.gv : u.shv, hitK = Math.max(0, 1 - (S.t - u.shHitT) / 0.25);
  o.shMat.opacity = 0.22 + 0.4 * shv + hitK * 0.35;
  o.rimMat.opacity = 0.45 + 0.5 * shv + hitK * 0.4;
  if (key) { o.shMat.map.offset.y = -S.t * 0.06; o.sh.scale.setScalar(1 + hitK * 0.04); }   // 六角形がゆっくり流れる。受けた瞬間は少しふくらむ
  // 透明化
  const opa = u.has('toumei') ? (u.team === S.viewTeam || S.omni ? 0.3 : 0.08) : 1;
  if (opa !== o.opa) {
    o.opa = opa;
    o.g.traverse(m => { if (m.material && m !== o.sh && m !== o.rim && !m.material.shared) { const ms = Array.isArray(m.material) ? m.material : [m.material]; ms.forEach(x => { x.transparent = opa < 1 || !!x.userData.alphaT; x.opacity = opa; }); } });   // 外套は姿を消さない（透けない布）
  }
}

// ===== 毎フレームの同期 =====
function pickFollow() {
  if (S.player && S.player.alive) return S.player;
  if (S.omni && typeof directorPick === 'function') { const d = directorPick(); if (d) return d; }
  if (R.follow && R.follow.alive) return R.follow;
  return S.units.find(u => u.alive && u.team === S.viewTeam) || S.units.find(u => u.alive) || R.follow || S.units[0];
}
// 自分が緊急離脱したら、しばらくカメラはその場に残り、飛んでいく自分の光を見送る（光の演出の時間をそのまま使う）
//  → { f：演出, t：その時間 } ／ 見送らないときは null。「次の隊員」を押したらやめる（R.skipBail）
function bailCam() {
  const p = S.player; if (!p || p.alive || R.skipBail) return null;
  const f = S.fx.find(f => f.k === 'bail' && f.id === p.id); if (!f) return null;
  if (!V3.fxm.has(f)) return { f, t: f.tFx || 0 };   // 演出はこのフレームの描画で作られる
  const o = V3.fxm.get(f), T = M.mall && inMall(f.x, f.y) ? 0.8 : 1.6;   // 施設の中は天井があるので短く
  return o && o.t < T ? { f, t: o.t } : null;
}
const BC_V = new THREE.Vector3();
function bailView(u, bc) {   // 光が飛ぶ向きの斜め後ろ・低めにカメラを置いて、光の玉を目で追う
  const f = bc.f, z0 = f.z || 0;
  if (!R.bc || R.bc.f !== f) {   // 置き場所：光が飛ぶ向きの斜め後ろ。ふさがっていれば向きと距離を変えてさがす
    const back = u.team * Math.PI / 2 + Math.PI / 4 + Math.PI;
    let cy = z0 + 1.9; if (M.mall && inMall(f.x, f.y)) cy = Math.min(cy, C.CEIL - 0.6);
    let p = null;
    for (const da of [0.45, -0.45, 0.9, -0.9, 0, 1.4, -1.4, 2, -2]) {
      const ca = back + da, h = rayCast(f.x, f.y, Math.cos(ca), Math.sin(ca), 8.7);
      for (let D = Math.min(7.5, h ? h.d - 1.2 : 7.5); D >= 2; D -= 0.75) {
        const x = f.x + Math.cos(ca) * D, z = f.y + Math.sin(ca) * D;
        if (!camBlocked(x, cy, z)) { p = new THREE.Vector3(x, cy, z); break; }
      }
      if (p) break;
    }
    if (!p) { const ca = back + 0.45; p = new THREE.Vector3(f.x + Math.cos(ca) * 1.6, z0 + 1.2, f.y + Math.sin(ca) * 1.6); }   // せまい所：すぐ後ろの低い所から見上げる
    R.bc = { f, p };
  }
  const p = R.bc.p, o = bailPt(f.x, f.y, z0, u.team, bailS(bc.t), BC_V);
  V3.cam.position.copy(p); V3.cam.lookAt(o); V3.cam.rotateX(0.1);   // 玉は少し下に（まん中の文字とかさならない）
  const fov = R.H > R.W ? 78 : 62; if (Math.abs(V3.cam.fov - fov) > 0.1) { V3.cam.fov = fov; V3.cam.updateProjectionMatrix(); }
  R.scope = null; R.wasScope = false; R.camNear = false;
  R.cam.x = f.x; R.cam.y = f.y; R.yaw = Math.atan2(o.z - p.z, o.x - p.x);
  const sp = V3.P.sunP; V3.sun.position.set(f.x + sp[0], sp[1], f.y + sp[2]); V3.sun.target.position.set(f.x, 0, f.y);
}
function updateCamera(dt) {
  if (V3.built !== S) buildWorld();
  const bc = bailCam();
  R.follow = bc ? S.player : pickFollow();
  const f = R.follow; if (!f) return;
  if (bc) { bailView(f, bc); return; }
  const me = f.isPlayer && f.alive;
  if (!me && !IN.drag && S.t - (IN.dragT || -9) > 2) IN.yaw += angDiff(f.ang, IN.yaw) * Math.min(1, dt * 1.5);
  const yaw = IN.yaw, pitch = IN.pitch;
  const ty = 1.55 + unitY(f);
  const vx = Math.cos(pitch) * Math.cos(yaw), vy = -Math.sin(pitch), vz = Math.cos(pitch) * Math.sin(yaw);
  const rx = -Math.sin(yaw), rz = Math.cos(yaw);
  const tall = R.H > R.W;
  // スマホは画面が小さいので、カメラを少し近づけて自分の隊員を大きく（2026-12-22「スマホ版ではキャラを若干大きく」）
  let dist = me ? (tall ? (IN.touch ? 5.1 : 6) : (IN.touch ? 3.9 : 4.6)) : 9.5;
  const sideOff = me ? 0.85 : 0;
  // 建物にめりこまない
  const hx = -vx * dist + rx * sideOff, hz = -vz * dist + rz * sideOff, hl = Math.hypot(hx, hz);
  if (hl > 0.1) { const h = rayCast(f.x, f.y, hx / hl, hz / hl, hl + 0.6); if (h && h.ob !== OOB && (h.ob.type === 'wall' || ty - vy * dist < bldH(h.ob) + 1)) dist *= Math.max(0.15, (h.d - 0.6) / hl); else if (h && h.ob === OOB) dist *= Math.max(0.15, (h.d - 0.6) / hl); }
  let cx, cy, cz;
  for (let k = 0; k < 14; k++) {   // カメラが壁の中に入らないよう近づける
    cx = f.x - vx * dist + rx * sideOff * Math.min(1, dist / 4.6); cy = Math.max(0.4, ty - vy * dist + 0.35); cz = f.y - vz * dist + rz * sideOff * Math.min(1, dist / 4.6);
    if (M.mall && inMall(f.x, f.y)) cy = Math.min(cy, roofOver(f.x, f.y, 0.5, f.z || 0) - 0.6);   // 施設の中は天井・2階の床の下
    if (!camBlocked(cx, cy, cz)) break;
    dist *= 0.8;
  }
  if (typeof Q !== 'undefined' && Q.get('air')) {   // 確認用：?air=高さ で斜め上から見下ろす
    const H = +Q.get('air'), a = yaw;
    V3.cam.position.set(f.x - Math.cos(a) * H * 0.8, H, f.y - Math.sin(a) * H * 0.8); V3.cam.lookAt(f.x + Math.cos(a) * H * 0.3, 0, f.y + Math.sin(a) * H * 0.3); R.camNear = false;
    if (Math.abs(V3.cam.fov - 55) > 0.1) { V3.cam.fov = 55; V3.cam.updateProjectionMatrix(); }
    R.cam.x = f.x; R.cam.y = f.y; R.yaw = yaw;
    const sp = V3.P.sunP; V3.sun.position.set(f.x + sp[0], sp[1], f.y + sp[2]); V3.sun.target.position.set(f.x, 0, f.y);
    return;
  }
  if (typeof Q !== 'undefined' && Q.get('lineup') && R.line) {   // 確認用：?lineup=1 ならべた隊員を本人の目の高さから（本人は消す）
    const L = R.line; V3.cam.position.set(L.cx, unitY(f) + 1.55, L.cy); V3.cam.lookAt(L.tx, 1.3, L.ty); R.camNear = true;
    const fv = +Q.get('lfov') || 34; if (Math.abs(V3.cam.fov - fv) > 0.1) { V3.cam.fov = fv; V3.cam.updateProjectionMatrix(); }
    R.cam.x = f.x; R.cam.y = f.y; R.yaw = yaw;
    const sp = V3.P.sunP; V3.sun.position.set(f.x + sp[0], sp[1], f.y + sp[2]); V3.sun.target.position.set(f.x, 0, f.y);
    return;
  }
  if (typeof Q !== 'undefined' && Q.get('front')) {   // 確認用：?front=1 で本人を斜め前から撮る（2 は横から・3 は斜めうしろから）
    const fq = +Q.get('front'), a = f.ang + (fq === 3 ? Math.PI - 0.6 : fq === 2 ? 1.2 : fq === 4 ? +(Q.get('fa') || 0.35) : 0.55), D = fq === 4 ? 0.85 : +(Q.get('fd') || 2.4);   // fd：はなれる距離   // 4：顔の大写し（fa＝角度）
    cx = f.x + Math.cos(a) * D; cz = f.y + Math.sin(a) * D; cy = unitY(f) + (fq === 4 ? 1.72 : 1.45);
    V3.cam.position.set(cx, cy, cz);
    if (fq === 4) V3.cam.lookAt(f.x, unitY(f) + 1.7, f.y); else V3.cam.lookAt(f.x + Math.cos(f.ang) * 0.4, unitY(f) + 1.2, f.y + Math.sin(f.ang) * 0.4);
    R.camNear = false;
    R.cam.x = f.x; R.cam.y = f.y; R.yaw = yaw; if (me) computeAim(cx, cy, cz, vx, vy, vz, f);
    const sp = V3.P.sunP; V3.sun.position.set(f.x + sp[0], sp[1], f.y + sp[2]); V3.sun.target.position.set(f.x, 0, f.y);
    return;
  }
  // スコープ：狙撃銃を構えて拡大すると、本人の目の位置からのぞく（本人は消す・画角はせまく）
  const sg = me && f.gear('m'), scoped = !!(me && IN.zoom && sg && GEARS[sg].type === 'snipe' && f.canUse('m', sg));
  R.scope = scoped ? sg : null;
  let lx = vx, ly = vy, lz = vz;
  if (scoped) {
    cx = f.x + Math.cos(yaw) * 0.35; cz = f.y + Math.sin(yaw) * 0.35; cy = unitY(f) + 1.62;
    // 息でわずかにゆれる（動いていると大きく）
    const mv = Math.min(1, Math.hypot(f.vx, f.vy) / 6), a = 0.0012 + mv * 0.006, tt = performance.now() / 1000;
    lx += rx * Math.sin(tt * 1.3) * a; lz += rz * Math.sin(tt * 1.3) * a; ly += Math.sin(tt * 2.1) * a * 0.8;
  }
  V3.cam.position.set(cx, cy, cz);
  R.camNear = scoped || (Math.hypot(cx - f.x, cz - f.y) < 1.6 && Math.abs(cy - ty) < 1.2);   // 近すぎるときは本人を消す（頭の中が映らないように）
  V3.cam.lookAt(cx + lx, cy + ly, cz + lz);
  const fov = scoped ? (SCOPE[sg] || { fov: 16 }).fov : IN.zoom && me ? 24 : (tall ? 78 : 62);
  if ((scoped || R.wasScope) && Math.abs(V3.cam.fov - fov) > 0.1) { V3.cam.fov = fov; V3.cam.updateProjectionMatrix(); }   // のぞく・やめるは一瞬で
  else if (Math.abs(V3.cam.fov - fov) > 0.1) { V3.cam.fov += (fov - V3.cam.fov) * Math.min(1, dt * 12); V3.cam.updateProjectionMatrix(); }
  R.wasScope = scoped;
  R.cam.x = f.x; R.cam.y = f.y; R.yaw = yaw;
  if (me) computeAim(cx, cy, cz, lx, ly, lz, f);
  // 太陽の影は見ている所のまわりだけ
  const sp = V3.P.sunP;
  V3.sun.position.set(f.x + sp[0], sp[1], f.y + sp[2]); V3.sun.target.position.set(f.x, 0, f.y);
}
function camBlocked(x, y, z) {
  for (const [dx, dz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) {
    const ob = cellAt(x + dx, z + dz);
    if (ob && (ob === OOB || ob.type === 'wall' || y < bldH(ob) + 1.5)) return true;
  }
  if (M.mall && inMall(x, z) && y > C.CEIL - 0.4) return true;
  if (wallsAny() && (wallAtZ(x, z, y - 0.3, 0.45) || wallAtZ(x, z, y + 0.3, 0.45))) return true;
  return false;
}
// 確認用：?hb=1 で人の当たり判定（hitShape の箱と腕の棒＋余白 C.HIT_PAD）を線で重ねる。体の向きの座標 f→x・s→z・h→y
function hbSync() {
  if (!(typeof Q !== 'undefined' && Q.get('hb'))) return;
  if (!V3.hb) V3.hb = new Map();
  const pad = C.HIT_PAD, seen = new Set(), up = new THREE.Vector3(0, 1, 0);
  const lm = c => new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true });
  const col = p => p === 'head' ? '#ffe14a' : p === 'torso' ? '#ff3b30' : p.endsWith('arm') ? '#36c9ff' : '#7dff5a';
  for (const e of S.units) {
    if (!e.alive) continue;
    seen.add(e);
    const H = hitShape(e);
    let g = V3.hb.get(e);
    if (g && (g.userData.box.length !== H.boxes.length || g.userData.cap.length !== H.caps.length)) { V3.dyn.remove(g); V3.hb.delete(e); g = null; }   // 形の数が変わった（敵性体）
    if (!g) {
      g = new THREE.Group(); g.userData.box = []; g.userData.cap = [];
      const unitBox = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), unitCyl = new THREE.WireframeGeometry(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true));
      for (const b of H.boxes) { const ls = new THREE.LineSegments(unitBox, lm(col(b[0]))); ls.renderOrder = 999; g.add(ls); g.userData.box.push(ls); }
      for (const c of H.caps) { const ls = new THREE.LineSegments(unitCyl, lm(col(c[0]))); ls.renderOrder = 999; g.add(ls); g.userData.cap.push(ls); }
      V3.dyn.add(g); V3.hb.set(e, g);
    }
    g.position.set(e.x, bodyBase(e), e.y); g.rotation.y = -e.ang;
    H.boxes.forEach(([p, fa, fb, sa, sb, ha, hb], i) => {
      const ls = g.userData.box[i]; ls.visible = !e.parts[p].lost;
      ls.position.set((fa + fb) / 2, (ha + hb) / 2, (sa + sb) / 2); ls.scale.set(fb - fa + 2 * pad, hb - ha + 2 * pad, sb - sa + 2 * pad);
    });
    H.caps.forEach(([p, A, B, cr], i) => {   // 棒は [f, s, h] → 画面の (x=f, y=h, z=s)
      const ls = g.userData.cap[i], a = new THREE.Vector3(A[0], A[2], A[1]), b = new THREE.Vector3(B[0], B[2], B[1]), d = b.clone().sub(a), r = (cr || ARM_R) + pad;
      ls.visible = !e.parts[p].lost; ls.position.copy(a).addScaledVector(d, 0.5); ls.scale.set(r, d.length(), r); ls.quaternion.setFromUnitVectors(up, d.normalize());
    });
  }
  for (const [e, g] of V3.hb) if (!seen.has(e)) { V3.dyn.remove(g); V3.hb.delete(e); }
}
// 画面の中央（照準）が指している場所
function computeAim(cx, cy, cz, vx, vy, vz, me) {
  computeAim0(cx, cy, cz, vx, vy, vz, me);
  if (typeof syncAimIn === 'function') syncAimIn(me);   // 戦闘の計算が読む隊員ごとの照準（u.aimIn）にも写す
}
function computeAim0(cx, cy, cz, vx, vy, vz, me) {
  const T = S.teams[me.team];
  R.aimRay = { cx, cy, cz, vx, vy, vz };   // 自分の弾はこの線に沿って飛ばす（03-combat.js shotOrigin）
  // 照準の線が見えている敵の体（部位の箱）に入る点。そこより先は見ない（照準の先がそのまま当たる所）
  let tu = Infinity, te = null;
  const hl = Math.hypot(vx, vz);
  if (hl > 1e-3) for (const e of S.units) {
    if (!e.alive || e.team === me.team || !T.seen.has(e)) continue;
    const bh = bodyHit(e, cx, cz, cy, vx / hl, vz / hl, vy / hl, 260 * hl, 0.02, 0.02);
    if (bh && bh.t / hl < tu) { tu = bh.t / hl; te = e; }
  }
  // 線の上の t で何に当たっているか（0 なし・1 地面/天井・2 建物・3 隆壁・4 ドラム缶）
  const inMe = M.mall && inMall(me.x, me.y);
  const what = t => {
    const x = cx + vx * t, y = cy + vy * t, z = cz + vz * t;
    if (y <= 0 || (inMe && y >= C.CEIL && inMall(x, z))) return 1;
    const ob = cellAt(x, z);
    if (ob && y < obTopAt(ob, x, z)) return 2;
    if (wallsAny() && wallAtZ(x, z, y, 0.36)) return 3;
    if (y < 1.1) for (const d of M.drums) if (d.alive && (d.x - x) ** 2 + (d.y - z) ** 2 < 0.36) return 4;
    return 0;
  };
  for (let t = 3; t < 260; t += 0.7) {
    if (t >= tu) { R.aim = { x: cx + vx * tu, z: cz + vz * tu, d: tu, h: cy + vy * tu, unit: te }; return; }   // unit：照準が乗っている敵（銃の先読みに使う）
    let k = what(t); if (!k) continue;
    // 当たった所を 0.7m の刻みの中でしぼりこむ（2026-12-21：前は最大 0.7m 奥の点を照準にしていた＝擲弾・糸・隆壁が狙いより奥に出た）
    let lo = Math.max(3, t - 0.7), hi = t;
    if (lo < hi) for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2, km = what(m); if (km) { hi = m; k = km; } else lo = m; }
    t = hi;
    const x = cx + vx * t, y = cy + vy * t, z = cz + vz * t;
    if (k === 1) R.aim = { x, z, d: t, h: Math.max(0, y) };
    else if (k === 4) { const d = M.drums.find(d => d.alive && (d.x - x) ** 2 + (d.y - z) ** 2 < 0.37); R.aim = d ? { x: d.x, z: d.y, d: t, h: Math.max(0.5, y) } : { x, z, d: t, h: y }; }
    else R.aim = { x, z, d: t, h: y, solid: true, vx, vz };
    return;
  }
  R.aim = { x: cx + vx * 260, z: cz + vz * 260, d: 260, h: cy + vy * 260 };
}

function render(dt) {
  if (V3.built !== S) buildWorld();
  if (V3.warmed !== S) { V3.warmed = S; prewarmFx(); }   // 演出のシェーダーを先に組み立てる
  const Vt = S.viewTeam, TV = S.teams[Vt];
  // 建物の倒壊
  if (V3.ver !== M.ver) {
    const fell = [];
    for (const [b, m] of V3.bm) if (!b.alive) { V3.world.remove(m); disposeTree(m); V3.bm.delete(b); addRubble(b); fell.push(b); }
    if (typeof batchDrop === 'function') batchDrop(fell);   // まとめた形から外す（06o-batch.js）
    buildEdges();
    if (typeof buildRoofDeco === 'function') buildRoofDeco();
    if (typeof buildStreetDeco === 'function') buildStreetDeco();
    const c = V3.groundTex.image.getContext('2d'); drawGround(c); V3.groundTex.needsUpdate = true;
    V3.ver = M.ver;
  }
  // 隆壁
  syncFeatures(dt);   // 跳躍台の光・ドラム缶
  const seenW = new Set();
  for (const w of M.walls) {
    seenW.add(w);
    let o = V3.wm.get(w);
    if (!o) o = makeWall(w);
    const k = w.hp / w.max, cr = o.userData.cracks;
    cr[0].visible = k < 0.75; cr[1].visible = k < 0.5; cr[2].visible = k < 0.28;   // 削れるほどひびがふえる
    const hit = Math.max(0, 1 - (S.t - w.hitT) / 0.12);   // 当たった瞬間に白く光って小さくゆれる
    o.userData.mat.emissiveIntensity = hit * 0.55;
    o.userData.glow.color.copy(o.userData.gc).lerp(k < 0.28 && (S.t * 6 | 0) % 2 ? new THREE.Color('#ff5a3a') : o.userData.gc, 0.6);   // こわれかけはふちが点滅
    o.position.set(w.sa * hit * 0.06 * Math.sin(S.t * 90), 0, -w.ca * hit * 0.06 * Math.sin(S.t * 90));
    const gr = Math.min(1, (S.t - o.userData.t0) / 0.22 + 0.01);
    if (o.userData.ledge) o.userData.pv.scale.z = gr; else o.scale.y = gr;   // 地面からは上へ、棚は壁の面から外へのびる
  }
  for (const [w, o] of V3.wm) if (!seenW.has(w)) { V3.dyn.remove(o); disposeTree(o); V3.wm.delete(w); }
  routePreview();
  // 糸
  const seenWi = new Set();
  for (const w of S.wires) {
    if (w.cut) continue;
    const vis = w.team === Vt || S.omni || (R.follow && (Math.hypot(w.x1 - R.follow.x, w.y1 - R.follow.y) < 30 || Math.hypot(w.x2 - R.follow.x, w.y2 - R.follow.y) < 30));
    let l = V3.wires.get(w);
    if (!l) { l = makeWireObj(w); V3.dyn.add(l); V3.wires.set(w, l); }
    l.visible = vis; seenWi.add(w);
  }
  for (const [w, l] of V3.wires) if (!seenWi.has(w)) { V3.dyn.remove(l); disposeTree(l); V3.wires.delete(w); }
  wirePreview();
  // 隊員
  const shown = new Set();
  for (const u of S.units) {
    let o = V3.um.get(u.id);
    if (!o && u.mon && u.alive && typeof makeMonster === 'function') { o = makeMonster(u); V3.world.add(o.g); V3.um.set(u.id, o); }   // 討伐：試合の途中で門から出た敵性体（06h-monster.js）
    else if (!o && (u.boss || u.clone) && u.alive) { o = makeUnit(u); if (typeof bossAura === 'function') bossAura(u, o); V3.world.add(o.g); V3.um.set(u.id, o); }   // 人型の残響と影（人の体）
    if (!o) continue;
    const show = u.alive && !u.warpHide && (S.omni || u.team === Vt || TV.seen.has(u));   // warpHide：開始の転送でまだ現れていない
    if (show) shown.add(u);
    if (u.mon) { monSync(u, o, show, dt); continue; }
    syncUnit(u, o, show, dt);
    if (IN.touch && show && o.parts && o.parts.eyelids) {
      // 小さく映る頭部だけ、二重描画する輪郭線と細かい表情を順に省略。拡大時は戻す。
      const cam = V3.cam, dist = Math.max(0.1,cam.position.distanceTo(o.g.position));
      const px = 0.15 * innerHeight * cam.projectionMatrix.elements[5] / dist;
      const level = V3.quality === 'high' || R.scope || IN.zoom || px > 14 ? 0 : px > 5 ? 1 : 2;
      if (level !== o.touchHeadLevel) {
        o.touchHeadLevel = level;
        for (const m of o.parts.head.children) {
          if (m.name === 'Vanguard.Eyes' || m.name === 'Vanguard.Expression') m.visible = level < 2;
          if (m.name.startsWith('Vanguard.')) for (const child of m.children)
            if (child.material === V3.ink2) child.visible = level === 0;
        }
      }
    }
  }
  updateFeet(shown);
  hbSync();
  // 弾
  const bm = V3.bul, mt = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  let n = 0, nt = 0;
  const gp = V3.glow.geometry.attributes.position, gc = V3.glow.geometry.attributes.color;
  const tp = V3.trail.geometry.attributes.position, tc = V3.trail.geometry.attributes.color;
  const fx = R.follow ? R.follow.x : 0, fz = R.follow ? R.follow.y : 0, vr = visRange();
  for (const b of S.bullets) {
    if (n >= 1500) break;
    if (b.wave) continue;   // 飛び斬りは三日月の形で別に描く（waveSync）
    if (!S.omni && b.team !== Vt && !TV.seen.has(b.owner) && Math.hypot(b.x - fx, b.y - fz) > vr) continue;
    const a = Math.atan2(b.vy, b.vx);
    q.setFromAxisAngle(up, -a);
    if (b.kind === 'snipe') sc.set(4, 0.09, 0.09); else if (b.kind === 'gun') sc.set(0.7, 0.07, 0.07); else if (b.blade) sc.set(0.5, 0.04, 0.16); else sc.setScalar(b.cs || 0.32);   // 分割した弾は小さい
    if (!b.kind || b.kind === 'shoot') q.setFromEuler(new THREE.Euler(S.t * 7 + n, -a, S.t * 5));
    const bz = b.z === undefined ? 1.3 : b.z;
    if (b.lob) { const k = clamp(1 - b.life / b.lob, 0, 1); pos.set(b.x, bz + (0.5 - bz) * k + Math.sin(Math.PI * k) * b.lobH, b.y); }
    else pos.set(b.x, bz, b.y);
    if (b.vo) { const k = Math.max(0, 1 - (b.vl - b.life) / 8); if (k > 0) { pos.x += b.vo[0] * k; pos.y += b.vo[2] * k; pos.z += b.vo[1] * k; } }   // 自分の弾：見た目は銃口から出て 8m で照準の線になじむ
    if (b.lob) sc.set(0.45, 0.45, 0.45);
    mt.compose(pos, q, sc); bm.setMatrixAt(n, mt);
    // 弾の色（参考の動画に寄せる）：芯は白っぽく、まわりの光と筋に色。銃は橙・弾をつくるギアは緑青・狙撃は水色・刃は白から黄。重り弾は黒
    const st = b.lead ? null : b.mon ? 'mon' : b.blade ? 'blade' : b.kind === 'gun' ? 'gun' : b.kind === 'snipe' ? 'snipe' : 'shot';
    col.set(b.lead ? '#141414' : st === 'mon' ? '#ffe0b0' : st === 'blade' ? FXC.bladeLt : st === 'gun' ? FXC.gunLt : st === 'snipe' ? '#ffffff' : FXC.shotLt);
    bm.setColorAt(n, col);
    // 光と筋（重り弾は光らない）
    if (st) {
      const gl = V3.fxCol || (V3.fxCol = { blade: new THREE.Color(FXC.blade), gun: new THREE.Color(FXC.gun), snipe: new THREE.Color(FXC.snipe), shot: new THREE.Color(FXC.shot), mon: new THREE.Color('#ff9a2e') });
      const c2 = gl[st], k = st === 'snipe' ? 1.1 : st === 'gun' ? 0.9 : 0.85;
      gp.setXYZ(n, pos.x, pos.y, pos.z); gc.setXYZ(n, c2.r * k, c2.g * k, c2.b * k);
      if (!b.lob && nt < 2999) {
        let L = st === 'snipe' ? 14 : st === 'gun' ? 5.5 : st === 'blade' ? 1.2 : 4.5; const sp = b.spd || 1;
        if (b.ox !== undefined) L = Math.min(L, Math.hypot(b.x - b.ox, b.y - b.oy));   // 撃った人の後ろまで線がのびないように
        tp.setXYZ(nt, pos.x, pos.y, pos.z); tc.setXYZ(nt, Math.min(1, c2.r * 1.2), Math.min(1, c2.g * 1.2), Math.min(1, c2.b * 1.2)); nt++;
        tp.setXYZ(nt, pos.x - b.vx / sp * L, pos.y - (b.kz || 0) * L, pos.z - b.vy / sp * L); tc.setXYZ(nt, 0, 0, 0); nt++;
      }
    } else gp.setXYZ(n, 0, -999, 0);
    n++;
  }
  bm.count = n; bm.instanceMatrix.needsUpdate = true; if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
  for (let i = n; i < V3.glowN; i++) gp.setXYZ(i, 0, -999, 0);
  V3.glowN = n; gp.needsUpdate = gc.needsUpdate = true;
  V3.trail.geometry.setDrawRange(0, nt); tp.needsUpdate = tc.needsUpdate = true;
  waveSync();
  // 雪の足あと
  if (S.weather === 'snow') {
    let k = 0; const pm = V3.prints;
    for (const p of S.prints) {
      if (k >= 2500) break;
      const age = S.t - p.t; if (age > 40 || Math.abs(p.x - fx) > 120 || Math.abs(p.y - fz) > 120) continue;
      const o = p.side ? 0.22 : -0.22;
      pos.set(p.x - Math.sin(p.a) * o, 0.03, p.y + Math.cos(p.a) * o); q.setFromAxisAngle(up, -p.a); sc.set(1.5, 1, 0.9);
      mt.compose(pos, q, sc); pm.setMatrixAt(k++, mt);
    }
    pm.count = k; pm.instanceMatrix.needsUpdate = true;
  }
  // 罠（味方のものと観戦のときだけ）
  { let k = 0; const tm = V3.traps;
    for (const t of S.traps) { if (k >= 64 || !(S.omni || t.team === Vt)) continue; pos.set(t.x, 0.07, t.y); q.identity(); sc.set(1, 1, 1); mt.compose(pos, q, sc); tm.setMatrixAt(k, mt); col.set(TEAMS[t.team].col); tm.setColorAt(k, col); k++; }
    tm.count = k; tm.instanceMatrix.needsUpdate = true; if (tm.instanceColor) tm.instanceColor.needsUpdate = true; }
  // 土煙
  { const cp = V3.cloud.geometry.attributes.position; let k = 0;
    for (const s of S.smoke) {
      const r = smokeR(s); if (r <= 0.5) continue;
      const n = Math.min(90, Math.round(r * 5)), up = (S.t - s.t0) * 0.25;
      for (let i = 0; i < n && k < V3.cloudN; i++) {
        const h1 = hashf(s.t0 * 13 + i * 1.7), h2 = hashf(s.t0 * 7 + i * 3.1), h3 = hashf(s.x + i * 5.3);
        const a = h1 * 6.283, rr = Math.sqrt(h2) * r * 0.85;
        cp.setXYZ(k++, s.x + Math.cos(a) * rr, 0.6 + h3 * Math.min(7, r * 0.7) + up, s.y + Math.sin(a) * rr);
      }
    }
    for (let i = k; i < V3.cloudN; i++) cp.setXYZ(i, 0, -999, 0);
    cp.needsUpdate = true; }
  // 施設の中：照明・停電・暗視
  indoorLook(dt);arcadeTick();
  // 漏出のもや（S.mistWarm：確認用に、その秒数ぶんを先に出しておく）
  { const n = S.mistWarm ? Math.round(S.mistWarm * 60) : 1; S.mistWarm = 0; for (let i = 0; i < n; i++) leakMist(shown, n > 1 ? 1 / 60 : dt); }
  // 演出
  syncFx(dt);
  // 雨・雪
  const cp = V3.cam.position;
  V3.sky.position.copy(cp);
  if (typeof syncRiver === 'function') syncRiver(cp);   // 遠くの山なみ・川の流れ・冠水の水面（06e-river.js）
  if (V3.rain) { V3.rain.position.set(cp.x, 0, cp.z); const a = V3.rain.geometry.attributes.position; for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * 38; if (y < 0) y += 40; a.setY(i, y); } a.needsUpdate = true; }
  if (V3.snow) { V3.snow.position.set(cp.x, 0, cp.z); const a = V3.snow.geometry.attributes.position; for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * 2.2; if (y < 0) y += 40; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(S.t + i) * dt * 0.3); } a.needsUpdate = true; }
  if (typeof postRender === 'function') postRender(dt); else V3.r.render(V3.scene, V3.cam);
  syncMarks(shown);
}
// 漏出のもや：傷のある部位（なければ胴）から白いもやが立ちのぼる。腕は体の横、脚は低い所から
function leakMist(shown, dt) {
  const sp = V3.smokePts.geometry.attributes.position;
  const PH = { head: [1.72, 0], torso: [1.2, 0], rarm: [1.3, 0.32], larm: [1.3, -0.32], rleg: [0.55, 0.1], lleg: [0.55, -0.1] };
  if (dt > 0) for (const u of shown) {
    const lk = u.leak / LEAK_K;   // もやの量は漏出の速さを変える前と同じに
    if (!(lk > 0.05)) continue;
    let n = lk * dt * 30; const hurt = PARTS.filter(p => u.parts[p].wound > 0 || u.parts[p].lost);
    while (n > 0 && V3.smoke.length < V3.smokeN) {
      if (n < 1 && Math.random() > n) break; n--;
      const ph = PH[hurt.length ? hurt[Math.random() * hurt.length | 0] : 'torso'], ca = Math.cos(u.ang), sa = Math.sin(u.ang), a = Math.random() * 6.28;
      V3.smoke.push({ x: u.x - sa * ph[1] + Math.cos(a) * 0.12, y: ph[0] + unitY(u) + (Math.random() - 0.5) * 0.2, z: u.y + ca * ph[1] + Math.sin(a) * 0.12, vx: Math.cos(a) * 0.35, vz: Math.sin(a) * 0.35, t: 0 });
    }
  }
  V3.smoke = V3.smoke.filter(p => (p.t += dt) < 1.4);
  for (let i = 0; i < V3.smokeN; i++) { const p = V3.smoke[i]; if (p) { p.x += p.vx * dt; p.z += p.vz * dt; p.y += 1.1 * dt; sp.setXYZ(i, p.x, p.y, p.z); } else sp.setXYZ(i, 0, -999, 0); }
  sp.needsUpdate = true;
}
// カメラが施設の中なら屋内の明るさに。停電したら暗く、暗視があれば緑の画面に
function indoorLook(dt) {
  const P = V3.P, cp = V3.cam.position;
  const inside = !!M.mall && inMall(cp.x, cp.z);
  const nv = S.dark && (S.omni || S.teams[S.viewTeam].nv);
  if (M.mall && S.dark !== V3.darkShown) {
    V3.darkShown = S.dark;
    V3.ceilMat.emissiveIntensity = S.dark ? 0 : 0.9;
    if (V3.ceil2Mat) V3.ceil2Mat.emissiveIntensity = S.dark ? 0 : 0.9;   // 2階の床の下面の照明
    arcadePower();
    V3.panelLamp.material.color.set(S.dark ? '#d0583e' : '#6fd08a');
  }
  const key = inside ? (S.dark ? (nv ? 'nv' : 'dark') : 'lit') : 'out';
  if (key !== V3.inside) {
    V3.inside = key;
    if (key === 'out') { V3.hemi.color.set(P.hemi[0]); V3.hemi.groundColor.set(P.hemi[1]); }
    else { V3.hemi.color.set('#e9f6f8'); V3.hemi.groundColor.set('#5f6b70'); }   // 館内は青白い明かり
    const fogC = key === 'out' ? (S.weather === 'snow' ? (S.tod === 'night' ? '#2a3140' : '#dfe3e8') : P.fog) : key === 'lit' ? '#9fb0b4' : '#101417';
    V3.scene.fog.color.set(fogC);
    const flt = key === 'nv' ? 'grayscale(1) sepia(1) hue-rotate(58deg) saturate(2.6) brightness(1.45) contrast(1.15)' : key === 'dark' ? 'brightness(.4) contrast(1.3)' : '';
    const grade=S.tod==='night'?'contrast(1.035) saturate(1.045)':S.tod==='dusk'?'contrast(1.045) saturate(1.03)':'contrast(1.052) saturate(1.072)';
    R.cv.style.filter = flt || grade;
    if (V3.rain) V3.rain.visible = !inside; if (V3.snow) V3.snow.visible = !inside;
  }
  const hT = key === 'out' ? P.hemiI : key === 'lit' ? 0.92 : 0.55, sT = key === 'out' ? P.sunI : 0.15;
  const kk = Math.min(1, (dt || 0.016) * 5);
  V3.hemiK += (hT - V3.hemiK) * kk; V3.sunK += (sT - V3.sunK) * kk;
  V3.hemi.intensity = V3.hemiK; V3.sun.intensity = V3.sunK;
  const level=key==='dark'?.06:key==='nv'?.39:key==='lit'?.83:S.tod==='night'?.38:S.tod==='dusk'?.76:1;
  castRig.power.value+=(level-castRig.power.value)*kk;
  const v = key === 'out' ? visRange() : key === 'lit' ? C.MALL_VIS : key === 'nv' ? C.NV_VIS : C.DARK_VIS * 1.6;
  // FogExp2 は near/far ではなく density で距離を指定する。
  const fg = V3.scene.fog; fg.density += ((+Q.get('fogk') || 0.37) / Math.max(1,v) - fg.density) * kk;
}
function addRubble(b) {
  const g = new THREE.Group(), mat = toon(S.weather === 'snow' ? '#cfd0d2' : '#8a857c');
  for (let i = 0; i < Math.min(30, b.cw * b.ch * 2); i++) {
    const s = 0.8 + hashf(b.seed + i) * 2.2, geo = new THREE.BoxGeometry(s, s * 0.6, s * 0.9), m = new THREE.Mesh(geo, mat);
    m.position.set(b.x + hashf(b.seed + i * 3) * b.w, s * 0.25, b.y + hashf(b.seed + i * 5) * b.h); m.rotation.set(hashf(i) * 0.6, hashf(i + 9) * 3, hashf(i + 4) * 0.5);
    m.castShadow = true; g.add(m);
  }
  V3.world.add(g);
}

// ===== 1対1の囲い：外のマスは地図の外。光る格子の壁（下が濃く上へ消える）と、地面の線 =====
function buildArena(W) {
  const A = S.arena, H = 18, w = A.x1 - A.x0, d = A.y1 - A.y0;
  const tex = canvasTex(64, 256, (c, tw, th) => {
    const g = c.createLinearGradient(0, th, 0, 0); g.addColorStop(0, 'rgba(160,215,255,0.55)'); g.addColorStop(0.35, 'rgba(160,215,255,0.16)'); g.addColorStop(1, 'rgba(160,215,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, tw, th);
    c.strokeStyle = 'rgba(220,240,255,0.5)'; c.lineWidth = 2;
    for (let y = th; y > 0; y -= 32) { c.globalAlpha = y / th; c.beginPath(); c.moveTo(0, y); c.lineTo(tw, y); c.stroke(); }
    c.globalAlpha = 1; c.beginPath(); c.moveTo(1, 0); c.lineTo(1, th); c.stroke();
  });
  tex.wrapS = THREE.RepeatWrapping;
  const mk = (len, x, z, ry) => {
    const t = tex.clone(); t.needsUpdate = true; t.repeat.set(len / 4, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, H), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(x, H / 2, z); m.rotation.y = ry; m.renderOrder = 5; W.add(m);
    const base = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.25), new THREE.MeshBasicMaterial({ color: '#bfe6ff' }));
    base.position.set(x, 0.06, z); base.rotation.y = ry; W.add(base);
  };
  mk(w, A.x0 + w / 2, A.y0, 0); mk(w, A.x0 + w / 2, A.y1, 0);
  mk(d, A.x0, A.y0 + d / 2, Math.PI / 2); mk(d, A.x1, A.y0 + d / 2, Math.PI / 2);
}
// ===== 飛び斬り：三日月形の斬撃（進む向きに弧のふくらみ）。寝かせた三日月と、うしろからも見える立った帯 =====
function makeWave(b) {
  const g = new THREE.Group(), r = 1.15, half = Math.asin(Math.min(0.95, (b.wave + 0.3) / r)), lc = new THREE.Color(FXC.blade).lerp(new THREE.Color(TEAMS[b.team].col), 0.1);   // 白から黄色の光
  const add = { side: THREE.DoubleSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
  const bt = V3.bandTex || (V3.bandTex = canvasTex(4, 64, (c2, w, h) => { const gr = c2.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c2.fillStyle = gr; c2.fillRect(0, 0, w, h); }));
  const tilt = new THREE.Group(); tilt.rotation.x = 0.35; g.add(tilt);   // 少し傾けた斬り口
  const ring = (r0, r1, c, op) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 28, 1, -half, half * 2), new THREE.MeshBasicMaterial({ color: c, opacity: op, ...add })); m.rotation.x = -Math.PI / 2; m.position.x = -r; tilt.add(m); };
  ring(r - 0.5, r + 0.1, lc, 0.9); ring(r - 0.16, r, '#ffffff', 1);
  for (const [h, c, rr] of [[0.9, lc, r], [0.28, '#ffffff', r - 0.03]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, h, 28, 1, true, Math.PI / 2 - half, half * 2), new THREE.MeshBasicMaterial({ color: c, map: bt, ...add }));
    m.position.x = -r; tilt.add(m);
  }
  g.userData.tilt = tilt;
  return g;
}
function waveSync() {
  if (!V3.waves) V3.waves = new Map();
  const live = new Set();
  for (const b of S.bullets) {
    if (!b.wave || b.dead) continue;
    live.add(b);
    let g = V3.waves.get(b);
    if (!g) { g = makeWave(b); V3.dyn.add(g); V3.waves.set(b, g); }
    g.position.set(b.x, b.z, b.y); g.rotation.y = -Math.atan2(b.vy, b.vx);
    const k = clamp(b.life / 4, 0, 1); g.scale.setScalar(0.85 + 0.15 * Math.sin(S.t * 30)); g.userData.tilt.children.forEach(m => { m.material.opacity = (m.geometry.type === 'RingGeometry' ? 0.85 : 1) * k; });
  }
  for (const [b, g] of V3.waves) if (!live.has(b)) {
    addFx({ k: 'spark', x: b.x, y: b.y, z: (b.z || 1.2) - 1.2 });
    V3.dyn.remove(g); disposeTree(g); V3.waves.delete(b);
  }
}
// ===== 演出 =====
// 光の星：まん中が白く、長短のとげがのびる（銃口の光・火花・受けたときの光）
function starTex() {
  if (V3.starTex) return V3.starTex;
  V3.starTex = canvasTex(128, 128, (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, w / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.16, 'rgba(255,255,255,.8)'); g.addColorStop(0.42, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + (i % 2 ? 0.12 : 0), L = (i % 2 ? 0.27 : 0.49) * w, b = (i % 2 ? 0.035 : 0.05) * w;
      const lg = c.createLinearGradient(cx, cy, cx + Math.cos(a) * L, cy + Math.sin(a) * L); lg.addColorStop(0, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = lg; c.beginPath(); c.moveTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L);
      c.lineTo(cx + Math.cos(a + Math.PI / 2) * b, cy + Math.sin(a + Math.PI / 2) * b); c.lineTo(cx - Math.cos(a + Math.PI / 2) * b, cy - Math.sin(a + Math.PI / 2) * b); c.closePath(); c.fill();
    }
  });
  V3.starTex.wrapS = V3.starTex.wrapT = THREE.ClampToEdgeWrapping;
  return V3.starTex;
}
// やわらかい丸い光（伸刃のための光の外がわ）
function glowTex() { return V3.glowTex || (V3.glowTex = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); })); }
// ===== 伸刃の斬撃：刀身はのびず、太刀の振りにそって斬撃の弧が扇形に遠くまで走る =====
// 振りと同じく右はしから左はしへ EXT_T.sweep 秒で走り、走ったあとから消える。
// 寝かせた三日月（外のふちほど明るい）と、肩ごしのカメラからも見えるように外のふちに立った光の帯。角度ごとの長さ f.rs は建物・壁でさえぎられた所まで
// 2026-12-20「伸びている刃が見えにくい」：走る時間 0.085→0.13・残る時間 0.3→0.6、立った帯を太く（先で約0.8m）、明るさ×1.5、部隊色の帯を1本足す
const EXT_T = { start: 0.035, sweep: 0.13, fade: 0.6 };
function extTex() {   // 内（v=0）は透明・外のふち（v≒0.96）がいちばん明るい
  if (V3.extTex) return V3.extTex;
  const t = V3.extTex = canvasTex(4, 64, (c2, w, h) => { const gr = c2.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.04, 'rgba(255,255,255,1)'); gr.addColorStop(0.14, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c2.fillStyle = gr; c2.fillRect(0, 0, w, h); });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
function extFx(f, g, col) {
  const rs = f.rs, N = rs.length - 1, SEG = 40, kz = f.kz || 0, a0 = f.a, arc = f.arc, Z0 = 1.3;
  const lc = new THREE.Color(FXC.blade).lerp(col, 0.12), lt = new THREE.Color(FXC.bladeLt);
  // s：0 振りはじめ（右はし）〜1 振りおわり（左はし）
  const angAt = s => a0 + arc - 2 * arc * s;
  const radAt = s => { const p = N * (1 - s), i = Math.min(N - 1, Math.floor(p)); return rs[i] + (rs[i + 1] - rs[i]) * (p - i); };
  const R0 = Math.max(...rs);
  // 帯を1本つくる：pt(s, k) が k=0/1 の2つの点（x, 高さ, z）を返す
  const ribbon = (pt, tex, c) => {
    const pos = new Float32Array((SEG + 1) * 6), uv = new Float32Array((SEG + 1) * 4), clr = new Float32Array((SEG + 1) * 6), idx = [];
    for (let j = 0; j <= SEG; j++) {
      const s = j / SEG;
      for (let k = 0; k < 2; k++) { const p = pt(s, k); pos.set(p, j * 6 + k * 3); uv.set([s, k], j * 4 + k * 2); }
      if (j < SEG) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(clr, 3)); geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ color: c, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    mat.userData.bloom = true;
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; g.add(m);
    return geo.attributes.color;
  };
  const P = (s, r, dz) => { const a = angAt(s); return [f.x + Math.cos(a) * r, Z0 + kz * r + dz, f.y + Math.sin(a) * r]; };
  const flat = ribbon((s, k) => { const r = radAt(s); return P(s, k ? r : Math.max(0.8, r * 0.45), 0); }, extTex(), lc);   // 寝かせた三日月
  const edge = ribbon((s, k) => { const r = radAt(s), h = 0.14 + 0.66 * r / R0; return P(s, r, k ? h : -h); }, bandTex(), lt);   // ふちに立った光の帯（先ほど太い）
  const tint = ribbon((s, k) => { const r = radAt(s) * 0.97, h = 0.3 + 1.0 * r / R0; return P(s, r, k ? h : -h); }, bandTex(), col.clone().lerp(WHITE, 0.3));   // 外がわの部隊色のにじみ（遠くからも見える）
  const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), color: FXC.bladeLt, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));   // 走っている先の光
  head.material.userData.bloom = true;
  head.scale.setScalar(3.4); g.add(head);
  const T = EXT_T, life = T.start + T.sweep + T.fade;
  return { g, life, up: (o, t) => {
    const sh = clamp((t - T.start) / T.sweep, 0, 1), tail = Math.max(0, t - T.start - T.sweep);
    for (let j = 0; j <= SEG; j++) {
      const s = j / SEG;
      let b = 0;
      if (t >= T.start && s <= sh + 1e-6) { const age = (sh - s) * T.sweep + tail; b = 1.5 * Math.pow(Math.max(0, 1 - age / T.fade), 1.3) * (1 + Math.max(0, 1 - (sh - s) * 8) * 0.6); }
      for (const c of [flat, edge]) for (let k = 0; k < 2; k++) c.setXYZ(j * 2 + k, b, b, b);
      for (let k = 0; k < 2; k++) tint.setXYZ(j * 2 + k, b * 0.45, b * 0.45, b * 0.45);
    }
    flat.needsUpdate = edge.needsUpdate = tint.needsUpdate = true;
    const hp = P(sh, radAt(sh), 0); head.position.set(hp[0], hp[1], hp[2]);
    head.material.opacity = t < T.start ? 0 : sh < 1 ? 1 : Math.max(0, 1 - tail / 0.08);
  } };
}
// 上下がぼけた光の帯（斬撃・光線）
function bandTex() { return V3.bandTex || (V3.bandTex = canvasTex(4, 64, (c2, w, h) => { const gr = c2.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c2.fillStyle = gr; c2.fillRect(0, 0, w, h); })); }
const ZAX = new THREE.Vector3(0, 0, 1), XAX = new THREE.Vector3(1, 0, 0), TMPV = new THREE.Vector3();
const planeG = () => V3.planeGeo || (V3.planeGeo = Object.assign(new THREE.PlaneGeometry(1, 1), { shared: true }));
// 緊急離脱の光の玉の道すじ（演出と、自分の離脱を見送るカメラで同じものを使う）
//  s：0〜1。胸の高さ(1.3m)からほぼまっすぐ20mほど立ちのぼり（近くの建物をこえる）、部隊ごとの向きへ弧を描いて95m先・42mの空へ
function bailPt(x, y, z, team, s, out) {
  const da = team * Math.PI / 2 + Math.PI / 4, h = 95 * Math.pow(s, 2.4);
  return out.set(x + Math.cos(da) * h, z + 1.3 + 40.7 * (1 - Math.pow(1 - s, 2.2)), y + Math.sin(da) * h);
}
function bailS(t) { const k = clamp((t - 0.22) / 1.48, 0, 1); return k * k * (3 - 2 * k) * 0.98 + k * 0.02; }   // 演出の時間 → s（0.22秒ためてから飛ぶ）
// ===== 糸の見た目：光る細い糸＋両はし（地面・屋根は杭、壁は留め金、天井はつり金具） =====
function wireQuat(d) {   // X＝糸の向き、Y＝なるべく上
  const X = d.clone().normalize(), up = Math.abs(X.y) > 0.95 ? XAX : new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3().crossVectors(X, up).normalize(), Y = new THREE.Vector3().crossVectors(Z, X);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}
function wireMats(team) {
  const W = V3.wireMat || (V3.wireMat = {});
  if (!W[team]) {
    const lc = new THREE.Color(TEAMS[team].col).lerp(WHITE, 0.6);
    W[team] = { core: new THREE.MeshBasicMaterial({ color: lc }),
      glow: new THREE.MeshBasicMaterial({ color: lc, map: bandTex(), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      metal: toon(WC.md), cap: new THREE.MeshBasicMaterial({ color: lc }) };
  }
  return W[team];
}
function wireGeos() {
  return V3.wireG || (V3.wireG = {
    post: Object.assign(new THREE.CylinderGeometry(0.04, 0.06, 1, 6).translate(0, 0.5, 0), { shared: true }),
    plate: Object.assign(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8), { shared: true }),
    cap: Object.assign(new THREE.OctahedronGeometry(0.06), { shared: true }) });
}
function makeWireObj(w) {
  const m = wireMats(w.team), G = wireGeos(), g = new THREE.Group();
  const A = new THREE.Vector3(w.x1, w.z1, w.y1), B = new THREE.Vector3(w.x2, w.z2, w.y2), d = B.clone().sub(A), L = d.length(), q = wireQuat(d);
  const mid = A.clone().addScaledVector(d, 0.5);
  const core = new THREE.Mesh(new THREE.BoxGeometry(L, 0.026, 0.026), m.core); core.position.copy(mid); core.quaternion.copy(q); g.add(core);
  for (const r of [0, Math.PI / 2]) { const h = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.24), m.glow); h.position.copy(mid); h.quaternion.copy(q); h.rotateX(r); g.add(h); }   // 十字の光の帯（上からも横からも見える）
  for (const p of [w.a, w.b]) {
    if (!p) continue;
    const cap = new THREE.Mesh(G.cap, m.cap); cap.position.set(p.x, p.z, p.y); g.add(cap);
    if (p.k === 'post') { const s = new THREE.Mesh(G.post, m.metal); s.position.set(p.x, p.g, p.y); s.scale.y = p.z - p.g + 0.04; g.add(s); }
    else if (p.k === 'wall') { const s = new THREE.Mesh(G.plate, m.metal), n = new THREE.Vector3(p.nx, 0, p.ny); s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); s.position.set(p.x - p.nx * 0.02, p.z, p.y - p.ny * 0.02); g.add(s); }
    else { const s = new THREE.Mesh(G.post, m.metal); s.position.set(p.x, p.z, p.y); s.scale.y = 0.18; g.add(s); }
  }
  return g;
}
// 糸を持っているとき：照準の先に付く点（ひし形）、1点目を置いたあとは2点目までの点線（張れないときは赤）。R.wirePv は照準の数字に使う
function wirePreview() {
  const pl = S.player; let pv = V3.wirePvG;
  R.wirePv = null;
  const on = pl && pl.alive && !R.scope && (pl.gear('m') === 'ito' || pl.gear('s') === 'ito');
  if (!on) { if (pv) pv.visible = false; return; }
  if (!pv) {
    pv = V3.wirePvG = new THREE.Group();
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const line = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 0.32, gapSize: 0.2, transparent: true, opacity: 0.95, depthTest: false }));
    line.frustumCulled = false; line.renderOrder = 6;
    const mk = () => { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthTest: false })); s.renderOrder = 6; s.scale.y = 1.6; return s; };
    pv.userData = { line, a: mk(), b: mk() }; pv.add(line, pv.userData.a, pv.userData.b);
  }
  if (pv.parent !== V3.dyn) V3.dyn.add(pv);
  pv.visible = true;
  const U = pv.userData, D = GEARS.ito, a = wirePending(pl), p = wireAimPoint(pl);
  const reach = !!p && Math.hypot(p.x - pl.x, p.y - pl.y, p.z - pl.z - 1.4) <= D.rng;
  const tc = TMPC.set(TEAMS[pl.team].col).lerp(WHITE, 0.55), bad = '#ff5a3a';
  U.b.visible = !!p; if (p) U.b.position.set(p.x, p.z, p.y);
  U.a.visible = !!a; if (a) U.a.position.set(a.x, a.z, a.y);
  let ok = reach;
  if (a) {
    const L = p ? Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) : 0;
    const why = !p ? '付けられない' : !reach ? '遠い' : L > D.len ? '長すぎる' : L < 1.5 ? '近すぎる' : !wireClear(a, p) ? 'さえぎられる' : '';
    ok = !why;
    R.wirePv = { p, L, ok, why };
    U.line.visible = !!p;
    if (p) {
      const P = U.line.geometry.attributes.position.array; P[0] = a.x; P[1] = a.z; P[2] = a.y; P[3] = p.x; P[4] = p.z; P[5] = p.y;
      U.line.geometry.attributes.position.needsUpdate = true; U.line.computeLineDistances(); U.line.material.color.set(ok ? tc : bad);
    }
    U.a.material.color.copy(tc);
  } else U.line.visible = false;
  U.b.material.color.set(ok ? tc : bad);
  U.a.rotation.y = U.b.rotation.y = S.t * 2;
}
const TMPC = new THREE.Color();
function fxMake(f) {
  const g = new THREE.Group(), col = new THREE.Color(f.c || '#ffffff');
  const basic = (c, o) => new THREE.MeshBasicMaterial(Object.assign({ color: c, transparent: true, depthWrite: false }, o || {}));
  const ADD = THREE.AdditiveBlending;
  // 光の点（足し算）。tex を渡すと星の形
  const flash = (x, y, z, c, size, tex) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex || V3.softTex, color: c, blending: ADD, depthWrite: false, transparent: true })); s.position.set(x, y, z); s.scale.setScalar(size); s.material.rotation = Math.random() * 6.283; s.userData.s = size; g.add(s); return s; };
  // 火花：細い光の筋が飛んで落ちる（進む向きにのびる）
  const sparks = (n, x, y, z, a, spread, spd, c, len, grav) => {
    const mat = basic(c, { blending: ADD }), geo = V3.streakGeo || (V3.streakGeo = Object.assign(new THREE.BoxGeometry(0.035, 0.035, 1), { shared: true })), list = [];
    for (let i = 0; i < n; i++) {
      const aa = a + (Math.random() - 0.5) * spread, s = spd * (0.5 + Math.random() * 0.8), m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.userData.v = new THREE.Vector3(Math.cos(aa) * s, (Math.random() - 0.25) * spd * 0.7, Math.sin(aa) * s);
      m.scale.set(1, 1, len * (0.6 + Math.random() * 0.8)); g.add(m); list.push(m);
    }
    return { mat, up: dt => { for (const m of list) { const v = m.userData.v; v.y -= grav * dt; m.position.addScaledVector(v, dt); m.quaternion.setFromUnitVectors(ZAX, TMPV.copy(v).normalize()); } } };
  };
  // もや：やわらかい白い煙がふくらみながら上がって消える
  const puffs = (n, x, y, z, c, size, spd, rise, op) => {
    const list = [], o0 = op || 0.85;
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: V3.softTex, color: c, transparent: true, depthWrite: false, opacity: o0 }));
      const a = Math.random() * 6.283, sp = spd * (0.4 + Math.random() * 0.6);
      s.position.set(x, y, z); s.userData.v = [Math.cos(a) * sp, rise * (0.5 + Math.random()), Math.sin(a) * sp]; s.userData.s = size * (0.6 + Math.random() * 0.6);
      s.scale.setScalar(s.userData.s * 0.4); g.add(s); list.push(s);
    }
    return { up: (k, dt) => { for (const s of list) { s.position.x += s.userData.v[0] * dt; s.position.y += s.userData.v[1] * dt; s.position.z += s.userData.v[2] * dt; s.scale.setScalar(s.userData.s * (0.4 + k * 1.2)); s.material.opacity = o0 * (1 - k) * (1 - k * 0.4); } } };
  };
  // 光の立方体：小さな光る箱がはじけて回りながら散り、小さくなって消える（体から漏れる光のかけら）
  const cubes = (n, x, y, z, a, spread, spd, c, size, grav) => {
    const mat = basic(c, { blending: ADD }), geo = V3.cubeGeo || (V3.cubeGeo = Object.assign(new THREE.BoxGeometry(1, 1, 1), { shared: true })), list = [];
    for (let i = 0; i < n; i++) {
      const aa = a + (Math.random() - 0.5) * spread, s = spd * (0.35 + Math.random() * 0.9), m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.userData.v = new THREE.Vector3(Math.cos(aa) * s, (Math.random() - 0.2) * spd * 0.8, Math.sin(aa) * s);
      m.userData.r = new THREE.Vector3(Math.random() * 12, Math.random() * 12, 0); m.userData.s = size * (0.5 + Math.random());
      m.scale.setScalar(m.userData.s); g.add(m); list.push(m);
    }
    return { mat, up: (k, dt) => { for (const m of list) { const v = m.userData.v; v.y -= grav * dt; v.multiplyScalar(Math.max(0, 1 - dt * 3)); m.position.addScaledVector(v, dt); m.rotation.x += m.userData.r.x * dt; m.rotation.y += m.userData.r.y * dt; m.scale.setScalar(m.userData.s * (1 - k * 0.8)); } mat.opacity = 1 - k * k; } };
  };
  if ((f.k[0] === 'm' || f.k[0] === 'b') && typeof monFx === 'function') { const r = monFx(f, g); if (r) return r; }   // 討伐の敵性体の演出（06h-monster.js）
  switch (f.k) {
    case 'slash':   // 斬りの光の弧は出さない（振りは人形の腕と刃の動きだけで見せる。音は鳴る）
      return { g, life: 0.01, up: () => {} };
    case 'ext': return extFx(f, g, col);
    case 'extch': {   // 伸刃のため：太刀の手もとに光がふくらみ、まわりから光の粒が集まる（隊員について動く）。放つ瞬間がいちばん大きい
      const u = S.units.find(x => x.id === f.id), T = f.wind || 0.35;   // f.t は演出の年齢なので使わない。S.units の並びは id と一致しない
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), color: new THREE.Color(FXC.bladeLt).lerp(col, 0.25), depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));   // ふつうの重ね方（昼の明るい地面でも見える）
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: col.clone().lerp(WHITE, 0.35), blending: ADD, depthWrite: false, transparent: true, toneMapped: false }));
      glow.material.userData.bloom = halo.material.userData.bloom = true;
      halo.material.depthTest = false; halo.renderOrder = 5; glow.renderOrder = 6;   // 体ごしにも見せる
      g.add(halo); g.add(glow);
      return { g, life: T + 0.06, up: (o, tt) => {
        const e = Math.min(1, tt / T);
        if (u && u.alive) { const a = u.ang + 1.0; glow.position.set(u.x + Math.cos(a) * 0.9, unitY(u) + 1.3, u.y + Math.sin(a) * 0.9); }   // 右手がわ（向き+）・肩の高さ（うしろのカメラから体にかくれない）
        else glow.visible = halo.visible = false;
        halo.position.copy(glow.position);
        const pulse = 1 + Math.sin(tt * 40) * 0.1;
        glow.scale.setScalar((0.35 + 1.15 * e * e) * pulse); halo.scale.setScalar((0.7 + 1.6 * e) * pulse);
        glow.material.opacity = tt > T ? Math.max(0, 1 - (tt - T) / 0.06) : 0.55 + 0.45 * e; halo.material.opacity = glow.material.opacity * 0.6;
      } };
    }
    case 'hit': {   // 被弾：当たった所で白いもやがはじける。銃弾なら橙の火花、斬りなら白から黄の切り口が光る
      const y = f.h || 1.2, a = f.a || 0, px = f.x + Math.cos(a) * 0.25, pz = f.y + Math.sin(a) * 0.25;
      const fl = flash(px, y, pz, f.m ? FXC.bladeLt : '#ffffff', f.big ? 1.7 : 1.1, starTex());
      // 煙ではなく、撃たれた隊員の部隊色の光の立方体が散る（白へ少し寄せて光らせる）
      const pf = cubes(f.big ? 16 : 10, px, y, pz, a, 2.4, f.big ? 5.5 : 4, col.clone().lerp(WHITE, 0.45), 0.07, 5);
      const sp = sparks(f.m ? 4 : 5, px, y, pz, a, 1.7, f.m ? 6 : 9, f.m ? FXC.blade : FXC.spark, 0.36, 14);
      let cut = null;
      if (f.m) {   // 切り口：攻撃の向きに直角な光の線（ななめ）
        cut = new THREE.Mesh(planeG(), basic(FXC.bladeLt, { blending: ADD, side: THREE.DoubleSide }));
        cut.scale.set(1.2, 0.07, 1); cut.position.set(px, y, pz); cut.rotation.set(0, Math.PI / 2 - a, (Math.random() - 0.5) * 1.6); g.add(cut);
      }
      return { g, life: 0.5, up: (o, t, L, dt) => {
        const kf = Math.max(0, 1 - t / 0.1);
        fl.scale.setScalar(fl.userData.s * (0.6 + 0.6 * kf)); fl.material.opacity = kf;
        pf.up(Math.min(1, t / 0.45), dt); sp.up(dt); sp.mat.opacity = Math.max(0, 1 - t / 0.3);
        if (cut) { cut.scale.x = 1.2 + Math.min(1, t / 0.08) * 0.6; cut.material.opacity = Math.max(0, 1 - t / 0.2); }
      } };
    }
    case 'spark': {   // 建物・地面・刃どうし：白い光と橙の火花、少しの土ぼこり
      const fl = flash(f.x, 1.2, f.y, '#fff3d0', 0.95, starTex());
      const sp = sparks(7, f.x, 1.2, f.y, Math.random() * 6.283, 6.283, 7, FXC.spark, 0.3, 16);
      const pf = puffs(3, f.x, 1.2, f.y, S.tod === 'night' ? '#6a6d75' : '#bdb6aa', 0.7, 0.7, 0.5, 0.6);
      return { g, life: 0.42, up: (o, t, L, dt) => { const kf = Math.max(0, 1 - t / 0.09); fl.material.opacity = kf; fl.scale.setScalar(fl.userData.s * (0.6 + 0.6 * kf)); sp.up(dt); sp.mat.opacity = Math.max(0, 1 - t / 0.3); pf.up(t / L, dt); } };
    }
    case 'lead': {   // 重り弾：黒いかけら
      const geo = new THREE.BoxGeometry(0.12, 0.12, 0.12), mat = basic('#111');
      for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(geo, mat); m.userData.v = [(Math.random() - 0.5) * 8, Math.random() * 6, (Math.random() - 0.5) * 8]; m.position.set(f.x, 1.2, f.y); g.add(m); }
      return { g, life: 0.3, up: (o, t, L, dt) => o.g.children.forEach(m => { m.position.x += m.userData.v[0] * dt; m.position.y += m.userData.v[1] * dt; m.position.z += m.userData.v[2] * dt; m.material.opacity = 1 - t / L; }) };
    }
    case 'shhit': {   // 障壁で受けた：六角形の光の波紋が広がり、橙の火花。刃で受けた・はじいたときは金属の白い火花と大きな光
      const a = f.a || 0, y = 1.2, metal = f.blade || f.parry;
      let disc = null, ring = null;
      if (!metal) {
        disc = new THREE.Mesh(V3.hexDisc || (V3.hexDisc = Object.assign(hexUV(new THREE.CircleGeometry(1, 28), 2, 2, 0.17), { shared: true })), basic(FXC.mint, { map: barrierTex(), blending: ADD, side: THREE.DoubleSide }));
        ring = new THREE.Mesh(V3.hairRing || (V3.hairRing = Object.assign(new THREE.RingGeometry(0.95, 1, 40), { shared: true })), basic(FXC.mint, { blending: ADD, side: THREE.DoubleSide }));
        for (const m of [disc, ring]) { m.position.set(f.x, y, f.y); m.rotation.y = Math.PI / 2 - a; g.add(m); }
      }
      const fl = flash(f.x, y, f.y, metal ? FXC.bladeLt : '#effff9', metal ? (f.parry ? 2.6 : 1.7) : 1.3, starTex());
      const sp = sparks(metal ? 12 : 6, f.x, y, f.y, a, metal ? 2.4 : 1.8, metal ? 11 : 7, metal ? '#fff2c4' : FXC.spark, metal ? 0.45 : 0.3, 12);
      return { g, life: 0.34, up: (o, t, L, dt) => {
        const k = t / L, e = 1 - (1 - k) * (1 - k), kf = Math.max(0, 1 - t / 0.12);
        if (disc) { disc.scale.setScalar(0.25 + 0.7 * e); disc.material.opacity = 0.85 * (1 - k) * (1 - k); ring.scale.setScalar(0.3 + 1.0 * e); ring.material.opacity = 0.8 * (1 - k); }
        fl.material.opacity = kf; fl.scale.setScalar(fl.userData.s * (0.7 + 0.5 * kf));
        sp.up(dt); sp.mat.opacity = 1 - k;
      } };
    }
    case 'muz': {   // 銃口の光：橙の星（とげのある光）と前へのびる炎。弾をつくるギアは緑青と白、狙撃は大きく、輪が広がる
      const a = f.a || 0, y = 1.35, big = f.big ? 1.8 : 1;
      const cc = f.lead ? '#d8dade' : f.g ? FXC.shot : FXC.gun, cl = f.lead ? '#ffffff' : f.g ? FXC.shotLt : FXC.gunLt;
      const st = flash(f.x, y, f.y, cc, (f.g ? 1.1 : 1.35) * big, starTex());
      const core = flash(f.x, y, f.y, cl, 0.55 * big);
      const halo = flash(f.x, y, f.y, cc, 2.2 * big); halo.material.opacity = 0.45;
      const fm = basic(cc, { map: V3.softTex, blending: ADD, side: THREE.DoubleSide }), L = (f.g ? 0.5 : 0.95) * big;
      for (const rx of [0, Math.PI / 2]) { const m = new THREE.Mesh(planeG(), fm); m.scale.set(L, 0.3 * big, 1); m.position.set(f.x + Math.cos(a) * L * 0.5, y, f.y + Math.sin(a) * L * 0.5); m.rotation.set(rx, -a, 0, 'YXZ'); g.add(m); }
      let ring = null;
      if (f.big) { ring = new THREE.Mesh(V3.thinRing || (V3.thinRing = Object.assign(new THREE.RingGeometry(0.9, 1, 40), { shared: true })), basic(cl, { blending: ADD, side: THREE.DoubleSide })); ring.position.set(f.x + Math.cos(a) * 0.5, y, f.y + Math.sin(a) * 0.5); ring.rotation.y = Math.PI / 2 - a; g.add(ring); }
      return { g, life: f.big ? 0.22 : 0.09, up: (o, t, L) => {
        const k = t / L;
        st.scale.setScalar(st.userData.s * (1 + k * 0.4)); st.material.opacity = 1 - k; core.material.opacity = 1 - k; halo.material.opacity = 0.45 * (1 - k); fm.opacity = 1 - k;
        if (ring) { ring.scale.setScalar(0.3 + k * 1.5); ring.material.opacity = 1 - k; }
      } };
    }
    case 'hop': case 'land': {   // 空中ジャンプ：足もとに緑青の光の輪 ／ 高い所からの着地：土ぼこりの輪
      const hop = f.k === 'hop', ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.8, 24), basic(hop ? new THREE.Color(FXC.mint).lerp(WHITE, 0.35) : '#b8b2a7', { side: THREE.DoubleSide, blending: hop ? THREE.AdditiveBlending : THREE.NormalBlending }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(f.x, 0.06, f.y); g.add(ring);
      const pf = hop ? null : puffs(5, f.x, 0.3, f.y, S.tod === 'night' ? '#5d6068' : '#b8b2a7', 1.1, 2.2, 0.4, 0.55);
      return { g, life: hop ? 0.35 : 0.5, up: (o, t, L, dt) => { ring.scale.setScalar(1 + t / L * (hop ? 1.6 : 2.4)); ring.material.opacity = 1 - t / L; if (pf) pf.up(t / L, dt); } };
    }
    case 'tracer': {   // 即着弾の光線：白い芯と水色の光。すぐ細くなって消える
      const p0 = new THREE.Vector3(f.x, 1.35, f.y), p1 = new THREE.Vector3(f.x2, 1.35 + (f.z2 || 0) - (f.z || 0), f.y2), d = p1.clone().sub(p0), L = d.length();
      if (L < 0.05) return null;
      const beam = new THREE.Group(); beam.position.copy(p0).add(p1).multiplyScalar(0.5); beam.quaternion.setFromUnitVectors(XAX, d.normalize()); g.add(beam);
      const core = new THREE.Mesh(new THREE.BoxGeometry(L, 0.035, 0.035), basic('#ffffff', { blending: ADD })); beam.add(core);
      const gm = basic(FXC.snipe, { map: bandTex(), blending: ADD, side: THREE.DoubleSide });
      for (const rx of [0, Math.PI / 2]) { const m = new THREE.Mesh(planeG(), gm); m.scale.set(L, 0.34, 1); m.rotation.x = rx; beam.add(m); }
      return { g, life: 0.24, up: (o, t, Lf) => { const k = t / Lf, e = Math.pow(1 - k, 1.5); core.material.opacity = e; gm.opacity = e; beam.scale.set(1, 1 - k * 0.75, 1 - k * 0.75); } };
    }
    case 'blast': {
      // 白い閃光 → 火の玉 → 白い煙がもくもく広がる。橙の火花と地面の輪
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: V3.softTex, color: '#fff6e6', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); fl.position.set(f.x, 1.5, f.y);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32), basic('#ffe9c4', { side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); ring.rotation.x = -Math.PI / 2; ring.position.set(f.x, 0.08, f.y);
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), toon('#ffe6b8', { transparent: true, opacity: 0.85, depthWrite: false })); m.position.set(f.x, 1, f.y); g.add(m);
      const geo = new THREE.BoxGeometry(0.3, 0.3, 0.3), dm = basic('#3a3633'), deb = [];
      for (let i = 0; i < 8; i++) { const d = new THREE.Mesh(geo, dm); d.userData.v = [(Math.random() - 0.5) * 16, 3 + Math.random() * 8, (Math.random() - 0.5) * 16]; d.position.set(f.x, 1, f.y); g.add(d); deb.push(d); }
      g.add(fl, ring);
      const smk = puffs(9, f.x, 1.2, f.y, S.tod === 'night' ? '#c9ced8' : '#f1efea', f.r * 1.5, f.r * 1.1, 1.2, 0.8);
      const sp = sparks(10, f.x, 1.2, f.y, 0, 6.283, 13, FXC.spark, 0.5, 14);
      return { g, life: 1.1, up: (o, t, L, dt) => {
        fl.scale.setScalar(f.r * 5 * Math.max(0, 1 - t / 0.25)); fl.material.opacity = Math.max(0, 1 - t / 0.25); ring.scale.setScalar(f.r * (0.4 + Math.min(1, t / 0.6) * 1.4)); ring.material.opacity = Math.max(0, 1 - t / 0.6);
        m.scale.setScalar(f.r * Math.min(1, t / 0.12)); m.material.opacity = Math.max(0, 0.85 * (1 - t / 0.55));
        for (const d of deb) { d.userData.v[1] -= 20 * dt; d.position.x += d.userData.v[0] * dt; d.position.y = Math.max(0.15, d.position.y + d.userData.v[1] * dt); d.position.z += d.userData.v[2] * dt; d.material.opacity = Math.max(0, 1 - t / 0.6); }
        smk.up(Math.min(1, t / L), dt); sp.up(dt); sp.mat.opacity = Math.max(0, 1 - t / 0.45);
      } };
    }
    case 'bail': {   // 緊急離脱：白く光って体が光の粒へしぼみ、光の玉になって長い尾を引きながら空へ飛んでいく
      const lc = col.clone().lerp(WHITE, 0.45), team = Math.max(0, TEAMS.findIndex(T => T.col === f.c));
      const at = (s, out) => bailPt(f.x, f.y, 0, team, s, out);   // まず上へ、それから遠くへ弧を描く（高さは群れごと f.z 上げてある）
      const burst = flash(f.x, 1.2, f.y, '#ffffff', 4, starTex());
      const col0 = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 7, 16, 1, true), basic(lc, { map: bandTex(), blending: ADD, side: THREE.DoubleSide, opacity: 0.6 })); col0.position.set(f.x, 3.5, f.y); g.add(col0);   // 立ちのぼる光の柱（上下はぼかす）
      // 体が光の立方体にほどけ、少しずつ遅れて光の玉のあとを追い、空へ吸い上げられる（部隊色と白）
      const pmA = basic('#ffffff', { blending: ADD }), pmB = basic(lc, { blending: ADD }), pg = V3.cubeGeo || (V3.cubeGeo = Object.assign(new THREE.BoxGeometry(1, 1, 1), { shared: true })), pts = [];
      for (let i = 0; i < 48; i++) {
        const m = new THREE.Mesh(pg, i % 3 ? pmB : pmA), a = Math.random() * 6.283, r = 0.08 + Math.random() * 0.28;
        m.userData.p = [Math.cos(a) * r, 0.1 + Math.random() * 1.8, Math.sin(a) * r]; m.userData.d = 0.12 + Math.random() * 0.55; m.userData.sp = Math.random() * 6.283; m.userData.s = 0.05 + Math.random() * 0.06;
        m.position.set(f.x + m.userData.p[0], m.userData.p[1], f.y + m.userData.p[2]); m.scale.setScalar(m.userData.s); g.add(m); pts.push(m);
      }
      const pv = new THREE.Vector3();
      // 光の玉と尾
      const orb = flash(f.x, 1.3, f.y, '#ffffff', 1.4), halo = flash(f.x, 1.3, f.y, lc, 3.4);
      const tail = []; for (let i = 0; i < 34; i++) { const s = flash(f.x, 1.3, f.y, i < 5 ? '#ffffff' : lc, 1.5 * (1 - i / 38)); s.visible = false; tail.push(s); }
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), basic(lc, { side: THREE.DoubleSide, blending: ADD })); ring.rotation.x = -Math.PI / 2; ring.position.set(f.x, 0.05, f.y); g.add(ring);
      const v = new THREE.Vector3();
      return { g, life: 1.7, up: (o, t, L) => {
        const kb = Math.max(0, 1 - t / 0.18); burst.material.opacity = kb; burst.scale.setScalar(4 * (0.5 + 0.8 * (1 - kb)));
        col0.material.opacity = 0.6 * Math.max(0, 1 - t / 0.45); col0.scale.set(1 - Math.min(1, t / 0.45) * 0.7, 1 + t * 0.6, 1 - Math.min(1, t / 0.45) * 0.7);
        const pf = Math.max(0, 1 - Math.max(0, t - 1.0) / 0.6); pmA.opacity = pmB.opacity = pf;
        for (const m of pts) {
          const U = m.userData, p = U.p, tt = t - U.d;
          if (tt < 0) {   // ほどける前：体の場所で小さくふるえて少しふくらむ
            const k0 = t / U.d; m.position.set(f.x + p[0] * (1 + k0 * 0.6), p[1] + k0 * 0.15, f.y + p[2] * (1 + k0 * 0.6));
          } else {        // 光の玉の道すじを、遅れて追いかける（らせんを描きながら細くなる）
            const e = Math.min(1, tt / 0.45), ee = e * e * (3 - 2 * e); at(bailS(tt + 0.22), pv);
            const sw = (1 - ee) * 0.6 + 0.15 * (1 - e), aa = U.sp + tt * 9;
            m.position.set(f.x + p[0] * 1.6 + (pv.x - f.x - p[0] * 1.6) * ee + Math.cos(aa) * sw, p[1] + 0.15 + (pv.y - p[1] - 0.15) * ee, f.y + p[2] * 1.6 + (pv.z - f.y - p[2] * 1.6) * ee + Math.sin(aa) * sw);
          }
          m.rotation.set(t * 7 + U.sp, t * 5, 0); m.scale.setScalar(U.s * (tt > 0 ? 1 - Math.min(0.6, tt * 0.5) : 1));
        }
        const s0 = bailS(t);   // 飛んでいく位置（0〜1）
        const fade = Math.max(0, 1 - Math.max(0, t - 1.2) / 0.5);
        at(s0, v); orb.position.copy(v); halo.position.copy(v); orb.visible = halo.visible = t > 0.18; orb.material.opacity = fade; halo.material.opacity = 0.8 * fade;
        tail.forEach((sp, i) => { const s = s0 - i * 0.009; sp.visible = t > 0.2 && s > 0; if (sp.visible) { at(s, sp.position); sp.material.opacity = fade * (1 - i / 34) * 0.75; } });
        ring.scale.setScalar(1 + t * 5); ring.material.opacity = Math.max(0, 1 - t / 0.9);
      } };
    }
    case 'limb': {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.6, 0.14), toon(col)); m.position.set(f.x, 1.3, f.y); m.userData.v = [Math.cos(f.a) * 4, 5, Math.sin(f.a) * 4]; g.add(m);
      return { g, life: 1.2, up: (o, t, L, dt) => { m.userData.v[1] -= 18 * dt; m.position.x += m.userData.v[0] * dt; m.position.z += m.userData.v[2] * dt; m.position.y = Math.max(0.08, m.position.y + m.userData.v[1] * dt); m.rotation.z += dt * 9; } };
    }
    case 'pad': {   // 跳板：足もとに六角形の模様の光る板（どの部隊も緑青）
      const m = new THREE.Mesh(hexUV(new THREE.PlaneGeometry(1.2, 1.8), 1.2, 1.8, 0.14), basic(new THREE.Color(FXC.mint).lerp(WHITE, 0.15), { map: barrierTex(), side: THREE.DoubleSide, blending: ADD, opacity: 0.95 })); m.rotation.x = -Math.PI / 2; m.rotation.z = -f.a; m.position.set(f.x, 0.08, f.y); g.add(m);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: FXC.mintLt, transparent: true, blending: ADD })); e.rotation.copy(m.rotation); e.position.copy(m.position); g.add(e);
      const gl = flash(f.x, 0.3, f.y, FXC.mint, 2.2); gl.material.opacity = 0.6;
      return { g, life: 0.6, up: (o, t, L) => { const k = t / L; m.material.opacity = 0.95 * (1 - k); e.material.opacity = 1 - k; gl.material.opacity = 0.6 * (1 - k); m.scale.setScalar(1 + k * 0.15); } };
    }
    case 'warp': {   // 試合開始の転送：空から光の柱が降り、まわりの光の立方体が体の形に集まって、白く光った瞬間に体が現れる（0.55秒）。緊急離脱の逆向き
      const lc = col.clone().lerp(WHITE, 0.5), T0 = 0.55;
      // 柱は十字に組んだ2枚の板（横方向にぼかす。筒だとふちがくっきりして壁のように見えた）
      const bmat = basic(lc, { map: bandTex(), blending: ADD, side: THREE.DoubleSide, opacity: 0 }), beam = new THREE.Group();
      for (const ry of [0, Math.PI / 2]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.4), bmat); p.rotation.set(0, ry, Math.PI / 2); beam.add(p); }
      g.add(beam);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6, 1, true), basic('#ffffff', { blending: ADD, opacity: 0 })); g.add(core);
      const hex = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.92, 6), basic(lc, { side: THREE.DoubleSide, blending: ADD, opacity: 0 })); hex.rotation.x = -Math.PI / 2; hex.position.set(f.x, 0.05, f.y); g.add(hex);
      const wave = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32), basic(lc, { side: THREE.DoubleSide, blending: ADD, opacity: 0 })); wave.rotation.x = -Math.PI / 2; wave.position.set(f.x, 0.06, f.y); g.add(wave);
      const pmA = basic('#ffffff', { blending: ADD }), pmB = basic(lc, { blending: ADD }), pg = V3.cubeGeo || (V3.cubeGeo = Object.assign(new THREE.BoxGeometry(1, 1, 1), { shared: true })), pts = [];
      for (let i = 0; i < 40; i++) {   // 遠くの輪から、体の中の決まった点へ（らせんを描いて寄る）
        const m = new THREE.Mesh(pg, i % 3 ? pmB : pmA), a = Math.random() * 6.283, r = 0.06 + Math.random() * 0.26, R0 = 1.1 + Math.random() * 1.1;
        m.userData = { a, r, R0, h: 0.1 + Math.random() * 1.75, h0: Math.random() * 3.2, d: Math.random() * 0.22, s: 0.045 + Math.random() * 0.06, sp: Math.random() * 6.283 };
        m.scale.setScalar(m.userData.s); m.visible = false; g.add(m); pts.push(m);
      }
      const burst = flash(f.x, 1.1, f.y, '#ffffff', 3.4, starTex()), glow = flash(f.x, 1.0, f.y, lc, 3.2);
      burst.visible = false; glow.material.opacity = 0;
      return { g, life: 1.35, up: (o, t) => {
        // 柱：はじめの 0.25 秒で空から足もとまで降り、現れたあとは細くなって上へ抜ける
        const dn = Math.min(1, t / 0.25), top = 26, bot = top - (top - 0) * (dn * dn * (3 - 2 * dn));
        const after = Math.max(0, t - T0), up = Math.min(1, after / 0.6), lo = bot + (top - bot) * up * up;
        const hgt = Math.max(0.01, top - lo); beam.scale.set(1.3 * (1 - up * 0.7), hgt, 1.3 * (1 - up * 0.7)); beam.position.set(f.x, lo + hgt / 2, f.y);
        core.scale.set(1, hgt, 1); core.position.copy(beam.position);
        bmat.opacity = 0.45 * Math.min(1, t / 0.12) * (1 - up); core.material.opacity = 0.9 * Math.min(1, t / 0.12) * (1 - up);
        hex.material.opacity = Math.min(1, t / 0.2) * Math.max(0, 1 - after / 0.5); hex.rotation.z = t * 2.2; hex.scale.setScalar(1 + Math.min(1, t / T0) * 0.15);
        // 立方体：遅れて出て、らせんで体の形へ寄り、現れたら少し外へはじけて消える
        const pa = Math.max(0, 1 - after / 0.45); pmA.opacity = pmB.opacity = pa;
        for (const m of pts) {
          const U = m.userData, tt = t - U.d; m.visible = tt > 0 && pa > 0;
          if (!m.visible) continue;
          const e = Math.min(1, tt / (T0 - U.d)), ee = e * e * (3 - 2 * e), a = U.a + (1 - ee) * 4 + U.sp * 0.1;
          let r = U.R0 + (U.r - U.R0) * ee, h = U.h0 + (U.h - U.h0) * ee;
          if (after > 0) { r += after * 1.6; h += after * 0.8; }
          m.position.set(f.x + Math.cos(a) * r, h, f.y + Math.sin(a) * r); m.rotation.set(t * 6 + U.sp, t * 4, 0);
        }
        // 現れる瞬間：白い星の光と、足もとから広がる輪
        burst.visible = after > 0 && after < 0.3; if (burst.visible) { const k = after / 0.3; burst.material.opacity = 1 - k; burst.scale.setScalar(3.4 * (0.6 + k)); }
        glow.material.opacity = 0.5 * Math.min(1, t / T0) * Math.max(0, 1 - after / 0.4);
        wave.material.opacity = after > 0 ? Math.max(0, 1 - after / 0.6) : 0; wave.scale.setScalar(1 + after * 6);
      } };
    }
    case 'wpin': {   // 糸の点を打った・張れた：小さな星の光
      const fl = flash(f.x, 0, f.y, col.clone().lerp(WHITE, 0.5), f.set ? 0.9 : 0.6, starTex());
      return { g, life: 0.3, up: (o, t, L) => { const k = t / L; fl.material.opacity = 1 - k; fl.scale.setScalar(fl.userData.s * (0.6 + k * 0.8)); } };
    }
    case 'wcut': {   // 糸が切れた：切れた所で光り、両側の糸がはしへ縮みながら垂れて消える（高さは f.z からの差）
      const W = f.w, z0 = f.z || 0, lc = col.clone().lerp(WHITE, 0.6), mat = new THREE.LineBasicMaterial({ color: lc, transparent: true });
      const halves = [[W.x1, W.z1 - z0, W.y1], [W.x2, W.z2 - z0, W.y2]].map(([x, y, z]) => {
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(30), 3));
        const l = new THREE.Line(geo, mat); l.frustumCulled = false; g.add(l); return { x, y, z, geo };
      });
      const fl = flash(f.x, 0, f.y, '#ffffff', 0.8, starTex());
      const sp = sparks(5, f.x, 0, f.y, Math.random() * 6.283, 6.283, 5, lc, 0.22, 10);
      return { g, life: 0.6, up: (o, t, L, dt) => {
        const e = 1 - Math.pow(1 - Math.min(1, t / 0.3), 2), drop = 3 * t * t;
        for (const h of halves) {
          const P = h.geo.attributes.position.array, ex = f.x + (h.x - f.x) * e * 0.8, ey = (h.y) * e * 0.8 - drop, ez = f.y + (h.z - f.y) * e * 0.8;
          for (let i = 0; i < 10; i++) { const s = i / 9; P[i * 3] = h.x + (ex - h.x) * s; P[i * 3 + 1] = h.y + (ey - h.y) * s - Math.sin(s * Math.PI) * 0.25 * e; P[i * 3 + 2] = h.z + (ez - h.z) * s; }
          h.geo.attributes.position.needsUpdate = true;
        }
        mat.opacity = 1 - t / L; fl.material.opacity = Math.max(0, 1 - t / 0.1); sp.up(dt); sp.mat.opacity = Math.max(0, 1 - t / 0.3);
      } };
    }
    case 'tele': {   // 瞬移：足もとの輪がしぼみ、小さな立方体が舞う
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 6), basic(col, { side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.set(f.x, 0.06, f.y); g.add(ring);
      const geo = new THREE.BoxGeometry(0.14, 0.14, 0.14), mat = basic(f.arrive ? '#ffffff' : col);
      for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(geo, mat); const a = i / 12 * 6.28; m.position.set(f.x + Math.cos(a) * 0.7, 0.4 + (i % 4) * 0.45, f.y + Math.sin(a) * 0.7); m.userData.a = a; g.add(m); }
      return { g, life: 0.5, up: (o, t, L) => { const k = f.arrive ? t / L : 1 - t / L; ring.scale.setScalar(f.arrive ? 1.6 - k * 0.6 : 0.4 + k * 0.6); ring.material.opacity = 1 - t / L; mat.opacity = 1 - t / L;
        o.g.children.forEach(m => { if (m !== ring) { const r = 0.2 + k * 0.8; m.position.x = f.x + Math.cos(m.userData.a + t * 6) * r; m.position.z = f.y + Math.sin(m.userData.a + t * 6) * r; } }); } };
    }
    case 'rise': {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.2, 24), basic('#8a857c', { side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.set(f.x, (f.z || 0) + 0.06, f.y); g.add(m);
      return { g, life: 0.5, up: (o, t, L) => { m.scale.setScalar(1 + t * 10); m.material.opacity = 1 - t / L; } };
    }
    case 'wbreak': {   // 隆壁が割れる：板のかけらが散って落ち、部隊色の光の粒がのぼる
      const ca = Math.cos(f.a), sa = Math.sin(f.a), mat = toon(S.weather === 'snow' ? '#cfccc4' : '#a59d8d', { transparent: true }), lm = basic(col.clone().lerp(WHITE, 0.45), { blending: THREE.AdditiveBlending });
      const ps = [];
      for (let i = 0; i < 26; i++) {
        const s = (Math.random() - 0.5) * f.len, q = (Math.random() - 0.5) * (f.th || 0), y = (f.z0 || 0) + Math.random() * (f.h ?? WALL_H), sz = 0.25 + Math.random() * 0.45;
        const m = new THREE.Mesh(new THREE.BoxGeometry(sz, sz * (0.5 + Math.random() * 0.8), 0.16 + Math.random() * 0.2), mat);
        const nrm = (Math.random() - 0.5) * 7;
        m.position.set(f.x + ca * s - sa * q, y, f.y + sa * s + ca * q); m.rotation.y = -f.a;
        m.userData.v = [-sa * nrm + ca * (Math.random() - 0.5) * 2, 1 + Math.random() * 4, ca * nrm + sa * (Math.random() - 0.5) * 2]; m.userData.r = (Math.random() - 0.5) * 10;
        g.add(m); ps.push(m);
      }
      const gl = new THREE.BoxGeometry(0.1, 0.1, 0.1), lp = [];
      for (let i = 0; i < 18; i++) { const m = new THREE.Mesh(gl, lm), s = (Math.random() - 0.5) * f.len; m.position.set(f.x + ca * s, (f.z0 || 0) + Math.random() * (f.h ?? WALL_H), f.y + sa * s); m.userData.v = 1.5 + Math.random() * 2.5; g.add(m); lp.push(m); }
      return { g, life: 1.1, up: (o, t, L, dt) => {
        for (const m of ps) { m.userData.v[1] -= 20 * dt; m.position.x += m.userData.v[0] * dt; m.position.z += m.userData.v[2] * dt; m.position.y = Math.max(0.15, m.position.y + m.userData.v[1] * dt); m.rotation.x += m.userData.r * dt; }
        mat.opacity = Math.min(1, (L - t) / 0.35);
        for (const m of lp) m.position.y += m.userData.v * dt; lm.opacity = 1 - t / L;
      } };
    }
    case 'collapse': {
      const geo = new THREE.BoxGeometry(1.6, 1.6, 1.6), mat = basic(S.tod === 'night' ? '#5a5d66' : '#b8b2a7', { opacity: 0.7 });
      for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(geo, mat); m.position.set(f.x + Math.random() * f.w, 1 + Math.random() * 6, f.y + Math.random() * f.h); m.userData.v = [(Math.random() - 0.5) * 6, Math.random() * 3, (Math.random() - 0.5) * 6]; g.add(m); }
      return { g, life: 1.6, up: (o, t, L, dt) => { o.g.children.forEach(m => { m.position.x += m.userData.v[0] * dt; m.position.y += m.userData.v[1] * dt; m.position.z += m.userData.v[2] * dt; m.scale.setScalar(1 + t * 1.5); }); mat.opacity = 0.7 * (1 - t / L); } };
    }
  }
  return null;
}
// 試合の始めに、出てくる演出をひととおり作ってシェーダーを先に組み立てておく（初めて出た瞬間に止まらないように）。?noprewarm=1 で切る
function prewarmFx() {
  if (Q.get('noprewarm') || !V3.r.compile) return;
  const f0 = R.follow || S.units[0], x = f0 ? f0.x : 0, y = f0 ? f0.y : 0, c = TEAMS[0].col, t0 = performance.now();
  const list = [{ k: 'hit' }, { k: 'hit', m: 1 }, { k: 'hit', big: 1 }, { k: 'spark' }, { k: 'lead' }, { k: 'shhit' }, { k: 'shhit', blade: 1 }, { k: 'shhit', parry: 1 },
    { k: 'muz' }, { k: 'muz', g: 1 }, { k: 'muz', big: 1 }, { k: 'muz', lead: 1 }, { k: 'hop' }, { k: 'land' }, { k: 'tracer', x2: x + 6, y2: y, z: 0, z2: 0 },
    { k: 'blast', r: 5 }, { k: 'bail', c }, { k: 'limb', a: 0 }, { k: 'pad', a: 0 }, { k: 'tele' }, { k: 'tele', arrive: 1 }, { k: 'rise' },
    { k: 'wbreak', a: 0, len: 4, th: 0.4 }, { k: 'collapse', w: 4, h: 4 }, { k: 'warp', c }, { k: 'ext', a: 0, arc: 0.6, rs: new Array(13).fill(8), kz: 0 },
    { k: 'extch', id: -1 }, { k: 'wpin', c }, { k: 'wcut', c, z: 0.5, w: { x1: x - 3, y1: y, z1: 0.5, x2: x + 3, y2: y, z2: 0.5, k: 0.5 } }];
  const tmp = new THREE.Group();
  for (const s of list) { try { const o = fxMake(Object.assign({ x, y, c }, s)); if (o) { o.up(o, 0.05, o.life, 0.016); tmp.add(o.g); } } catch (e) {} }
  V3.dyn.add(tmp);
  if (typeof bloomTag === 'function') bloomTag();   // 光る物はトーンマップなしに切りかわるので、その形で組み立てる
  try { V3.r.compile(V3.scene, V3.cam); } catch (e) {}
  V3.dyn.remove(tmp); disposeTree(tmp);   // 材質は捨てない（シェーダーが残る）
  V3.prewarmMs = Math.round(performance.now() - t0);
}
function syncFx(dt) {
  const fx = R.follow ? R.follow.x : 0, fz = R.follow ? R.follow.y : 0;
  for (const f of S.fx) {
    if (V3.fxm.has(f) || f.t > 0.5) continue;
    if (Math.hypot(f.x - fx, f.y - fz) > 220) { V3.fxm.set(f, null); continue; }
    const o = fxMake(f); V3.fxm.set(f, o);
    if (typeof postFx === 'function') postFx(f);   // 一瞬の光・焦げ跡・画面のゆれ
    if (o) { o.t = f.tFx || 0; if (f.z) o.g.position.y = f.z; V3.dyn.add(o.g); if (o.t) o.up(o, o.t, o.life, 0); }   // tFx：確認用に途中から見せる   // 屋根の上・空中の演出は高さごと上げる
  }
  for (const [f, o] of V3.fxm) {
    if (!o) { if (!S.fx.includes(f)) V3.fxm.delete(f); continue; }
    o.t += dt;
    if (o.t >= o.life) { V3.dyn.remove(o.g); disposeTree(o.g); V3.fxm.set(f, null); continue; }
    o.up(o, o.t, o.life, dt);
  }
}

// ===== 名前・レーダーの反応などの目印（建物ごしにも出す）=====
function syncMarks(shown) {
  const Vt = S.viewTeam, TV = S.teams[Vt], f = R.follow, v = new THREE.Vector3(), used = new Set(), vr = visRange();
  const put = (key, cls, x, y, z, html, col) => {
    v.set(x, y, z).project(V3.cam);
    if (v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1) return;
    let el = V3.lbls.get(key);
    if (!el) { el = document.createElement('div'); V3.marks.appendChild(el); V3.lbls.set(key, el); }
    if (el.className !== cls) el.className = cls;
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
    el.style.transform = `translate(${(v.x + 1) / 2 * R.W}px,${(1 - v.y) / 2 * R.H}px)`;
    if (col) el.style.setProperty('--c', col);
    used.add(key);
  };
  for (const u of S.units) {
    if (!u.alive) continue;
    const col = TEAMS[u.team].col, d = f ? Math.hypot(u.x - f.x, u.y - f.y) : 0;
    if (shown.has(u)) {
      if (u === S.player || u.has('toumei') && u.team !== Vt && !S.omni) continue;
      const own = u.team === Vt || S.omni;
      const fr = u.mon ? u.parts.torso.hp / u.parts.torso.max : own ? u.tr / u.maxT : (TV.intel.get(u.id)?.tr ?? 1);   // 敵性体は胴の残り
      const mine = f && f.alive && f.team === Vt && d <= vr && los(f, u);
      const cls = 'lbl' + (own ? ' own' : '') + (!own && !mine && !S.omni ? ' shared' : '') + (S.mode === 'monster' && u.team === 1 ? ' mon' : '');   // 討伐の敵（敵性体・残響・影）は紫と黒の札（css .lbl.mon）
      if (d < 140 || !own) put('u' + u.id, cls, u.x, (u.mon ? monLblH(u) : 2.35) + unitY(u), u.y, `<b>${u.name}</b><i><s style="width:${Math.round(clamp(fr, 0, 1) * 100)}%"></s></i>`, col);
    } else if (!S.omni && TV.radar.has(u)) {
      put('u' + u.id, 'mk radar' + (u.ping > 0 && u.has('gaitou') ? ' ping' : ''), u.x, 1.2, u.y, '', col);
    } else if (!S.omni) {
      const inf = TV.intel.get(u.id);
      if (inf && S.t - inf.t < 12) put('u' + u.id, 'mk last', inf.x, 1, inf.y, '<span>' + Math.floor(S.t - inf.t) + '</span>', col);
    }
  }
  if (M.mall && !S.dark && f) { const p = M.mall.panel; if (Math.hypot(p.x - f.x, p.y - f.y) < 70) put('panel', 'mk panel', p.x, 2.4, p.y, '<span>配電盤</span>'); }
  for (const [k, el] of V3.lbls) if (!used.has(k)) { el.remove(); V3.lbls.delete(k); }
  // 照準
  const pl = S.player, cr = document.getElementById('cross'), sc = document.getElementById('scope');
  const dd = pl ? Math.hypot(R.aim.x - pl.x, R.aim.z - pl.y) : 0;
  const scoped = !!(R.scope && pl && pl.alive);
  if (sc) {   // スコープの中：目盛り・倍率・距離（射程の外なら赤）
    sc.classList.toggle('hide', !scoped);
    if (scoped) {
      const D = GEARS[R.scope];
      sc.querySelector('.mag').textContent = '×' + (SCOPE[R.scope] || { mag: 4 }).mag + '　' + D.nm;
      const rt = sc.querySelector('.rng'); rt.textContent = R.aim.d < 259 ? Math.round(dd) + ' m' : '― m'; rt.classList.toggle('far', R.aim.d < 259 && dd > D.rng);
    }
  }
  if (pl && pl.alive && !scoped) {   // スマホでも出す（撃つと画面のまん中＝照準へ飛ぶ）
    cr.classList.remove('hide');
    const g = pl.gear('m'), D = g && GEARS[g];
    const rg = D && D.rng ? D.rng * (D.type === 'shoot' ? PRESETS[pl.preset].r : 1) : 0;
    const wp = R.wirePv;   // 糸の2点目をえらんでいる間は糸の長さ（上限をこえると赤）
    cr.querySelector('span').textContent = wp ? '糸 ' + (wp.p ? wp.L.toFixed(1) : '―') + ' / ' + GEARS.ito.len + 'm' + (wp.why ? '・' + wp.why : '') : R.aim.d < 259 ? Math.round(dd) + 'm' : '';
    cr.classList.toggle('far', wp ? !wp.ok : !!rg && dd > rg);
  } else cr.classList.add('hide');
}
