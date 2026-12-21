'use strict';
// ===== 街の作りこみ（見た目だけ。当たり判定は変えない）=====
//  地面：近くで見たときのアスファルトの粒としみ（groundDetail）、道路の側溝・外側線・マンホール・補修のあと、
//        歩道の敷石・庭の草・砂利・駐車場（groundRoad / groundLots。drawGround から呼ぶ）
//  縁石：区画のふち（buildStreet）
//  建物の外まわり：自動販売機・自転車・植木鉢・室外機・ガスメーター・植えこみ・ごみ置き場（streetDecoOf → buildStreetDeco。倒壊で消える）
//  道ばた：カーブミラー・標識・街路樹（buildStreet）
//  ?nostreet=1 でぜんぶ出さない。スマホは小物を少なめに
const STREET_ON = () => !(typeof Q !== 'undefined' && Q.get('nostreet'));
const ST_NIGHT = () => S.tod === 'night';

// ----- 地面の細かい質感：世界の位置で、4m ごとにくり返す粒と、37m ごとのむら -----
function groundDetail(mat) {
  if (!STREET_ON()) return;
  if (!V3.gDetail) {
    V3.gDetail = canvasTex(256, 256, (c, w, h) => {
      const im = c.createImageData(w, h), d = im.data;
      let s = 99; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      // g：ゆるいむら（値ノイズを4段かさねる）。r：細かい粒＋ところどころの小石
      const G = 8, val = []; for (let i = 0; i < (G + 1) * (G + 1); i++) val.push(rnd());
      const vn = (x, y, f) => { const gx = x / w * f, gy = y / h * f, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
        const at = (a, b) => val[((b % f) * (G + 1) + (a % f)) % val.length], sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
        return (at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) + (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy; };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, grain = 128 + (rnd() - 0.5) * 70 + (rnd() < 0.03 ? (rnd() - 0.5) * 140 : 0);
        d[i] = grain; d[i + 1] = 128 + (vn(x, y, 2) * 0.55 + vn(x, y, 4) * 0.3 + vn(x, y, 8) * 0.15 - 0.5) * 150; d[i + 2] = 128; d[i + 3] = 255;
      }
      c.putImageData(im, 0, 0);
    });
    V3.gDetail.shared = true;
  }
  const tex = V3.gDetail, snow = S.weather === 'snow';
  mat.onBeforeCompile = sh => {
    sh.uniforms.gDet = { value: tex };
    sh.vertexShader = 'varying vec2 vGW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = 'uniform sampler2D gDet;\nvarying vec2 vGW;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\n float gr = texture2D(gDet, vGW / 4.0).r, mo = texture2D(gDet, vGW / 37.0 + 0.31).g;\n' +
      ' diffuseColor.rgb *= 1.0 + (gr - 0.5) * ' + (snow ? '0.12' : '0.34') + ' + (mo - 0.5) * ' + (snow ? '0.08' : '0.22') + ';');
    mallFloorShader(sh,M.mall);
  };
  mat.needsUpdate = true;
}

// ----- 道路の上：側溝（L字の白っぽいコンクリート）・ふたの格子・外側線・マンホール・補修のあと・ひび -----
function groundRoad(c, k) {
  if (!STREET_ON()) return;
  const snow = S.weather === 'snow', night = ST_NIGHT(), cs = CS * k;
  if (snow) return;
  // 補修のあと：道のあちこちに、色の少しちがう四角
  for (let i = 0; i < 220; i++) {
    const x = hashf(i * 3.1 + 0.2) * C.MAP, y = hashf(i * 5.7 + 0.9) * C.MAP;
    if (M.lot[cidx(clamp(Math.floor(x / CS), 0, N - 1), clamp(Math.floor(y / CS), 0, N - 1))]) continue;
    const w = (1 + hashf(i * 1.3) * 4) * k, h = (0.8 + hashf(i * 2.9) * 2.5) * k;
    c.fillStyle = hashf(i * 7.7) < 0.6 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.07)'; c.fillRect(x * k, y * k, w, h);
  }
  // ひび：短い折れ線
  c.strokeStyle = night ? 'rgba(0,0,0,.35)' : 'rgba(30,30,34,.28)'; c.lineWidth = 1;
  for (let i = 0; i < 160; i++) {
    let x = hashf(i * 9.3 + 4.4) * C.MAP, y = hashf(i * 4.1 + 8.8) * C.MAP;
    if (M.lot[cidx(clamp(Math.floor(x / CS), 0, N - 1), clamp(Math.floor(y / CS), 0, N - 1))]) continue;
    c.beginPath(); c.moveTo(x * k, y * k);
    for (let s = 0; s < 5; s++) { x += (hashf(i * 31 + s) - 0.5) * 1.6; y += (hashf(i * 17 + s * 3) - 0.5) * 1.6; c.lineTo(x * k, y * k); }
    c.stroke();
  }
  const lineC = night ? 'rgba(150,152,158,.5)' : S.tod === 'dusk' ? 'rgba(210,204,206,.7)' : 'rgba(232,230,222,.85)';
  for (const b of M.blocks) {
    if (b.mall) continue;
    const x0 = b.x0 * CS, y0 = b.y0 * CS, x1 = b.x1 * CS, y1 = b.y1 * CS;
    // 側溝：区画のまわり 0.5m
    c.fillStyle = night ? 'rgba(120,124,134,.18)' : 'rgba(225,222,214,.28)';
    c.fillRect((x0 - 0.5) * k, (y0 - 0.5) * k, (x1 - x0 + 1) * k, 0.5 * k); c.fillRect((x0 - 0.5) * k, y1 * k, (x1 - x0 + 1) * k, 0.5 * k);
    c.fillRect((x0 - 0.5) * k, y0 * k, 0.5 * k, (y1 - y0) * k); c.fillRect(x1 * k, y0 * k, 0.5 * k, (y1 - y0) * k);
    // 側溝のふた（格子）：10m ごと
    c.fillStyle = night ? 'rgba(0,0,0,.45)' : 'rgba(40,40,44,.55)';
    const grate = (x, y, horiz) => { for (let q = 0; q < 4; q++) horiz ? c.fillRect((x + q * 0.14) * k, y * k, 0.07 * k + 0.6, 0.4 * k) : c.fillRect(x * k, (y + q * 0.14) * k, 0.4 * k, 0.07 * k + 0.6); };
    for (let s = 4; s < x1 - x0 - 4; s += 10) { grate(x0 + s, y0 - 0.45, true); grate(x0 + s + 5, y1 + 0.05, true); }
    for (let s = 4; s < y1 - y0 - 4; s += 10) { grate(x0 - 0.45, y0 + s, false); grate(x1 + 0.05, y0 + s + 5, false); }
  }
  // マンホール：道のまん中あたりに、ふちの濃い丸と模様
  const xs = M.xs || [], ys = M.ys || [];
  const roadsX = [], roadsY = [];
  for (let i = 0; i + 1 < xs.length; i++) roadsX.push((xs[i][1] + xs[i + 1][0]) / 2 * CS);
  for (let i = 0; i + 1 < ys.length; i++) roadsY.push((ys[i][1] + ys[i + 1][0]) / 2 * CS);
  const hole = (x, y) => {
    if (M.water && M.water[cidx(clamp(Math.floor(x / CS), 0, N - 1), clamp(Math.floor(y / CS), 0, N - 1))]) return;
    const r = 0.32 * k;
    c.fillStyle = night ? '#1c1d22' : 'rgba(52,50,50,.9)'; c.beginPath(); c.arc(x * k, y * k, r, 0, 6.283); c.fill();
    c.strokeStyle = night ? 'rgba(90,92,100,.6)' : 'rgba(140,136,128,.8)'; c.lineWidth = 1;
    c.beginPath(); c.arc(x * k, y * k, r * 0.72, 0, 6.283); c.stroke();
    c.beginPath(); c.moveTo(x * k - r * 0.7, y * k); c.lineTo(x * k + r * 0.7, y * k); c.moveTo(x * k, y * k - r * 0.7); c.lineTo(x * k, y * k + r * 0.7); c.stroke();
  };
  for (const rx of roadsX) for (let y = 12; y < C.MAP; y += 26) if (hashf(rx * 0.7 + y) < 0.55) hole(rx + (hashf(y) - 0.5) * 2, y);
  for (const ry of roadsY) for (let x = 19; x < C.MAP; x += 26) if (hashf(ry * 0.3 + x * 1.7) < 0.55) hole(x, ry + (hashf(x) - 0.5) * 2);
}

// ----- 区画の中：歩道の敷石の帯・庭の草・砂利・駐車場・コンテナ置き場の白線 -----
function groundLots(c, k) {
  if (!STREET_ON()) return;
  const snow = S.weather === 'snow', night = ST_NIGHT(), dusk = S.tod === 'dusk';
  if (snow) return;
  const grass = night ? '#2c332e' : dusk ? '#626558' : '#7d8a62', grassD = night ? '#252b27' : dusk ? '#55594c' : '#6b7853';
  const grav = night ? '#3e3f45' : dusk ? '#7d7680' : '#a29d93', conc = night ? '#45474e' : dusk ? '#8c8590' : '#b9b5ac';
  for (const b of M.blocks) {
    if (b.mall) continue;
    const x0 = b.x0 * CS, y0 = b.y0 * CS, x1 = b.x1 * CS, y1 = b.y1 * CS;
    if (b.yard) {   // コンテナ置き場：コンクリートの継ぎ目と、黄色い区画線
      c.strokeStyle = 'rgba(0,0,0,.16)'; c.lineWidth = 1;
      for (let x = x0; x <= x1; x += 6) { c.beginPath(); c.moveTo(x * k, y0 * k); c.lineTo(x * k, y1 * k); c.stroke(); }
      for (let y = y0; y <= y1; y += 6) { c.beginPath(); c.moveTo(x0 * k, y * k); c.lineTo(x1 * k, y * k); c.stroke(); }
      c.strokeStyle = night ? 'rgba(160,140,60,.45)' : 'rgba(214,180,60,.7)'; c.lineWidth = Math.max(1, 0.12 * k);
      c.strokeRect((x0 + 1.5) * k, (y0 + 1.5) * k, (x1 - x0 - 3) * k, (y1 - y0 - 3) * k);
      continue;
    }
    // 敷地の中のあいた所：マスごとに 草・砂利・コンクリート（駐車場）
    for (let cy = b.y0; cy < b.y1; cy++) for (let cx = b.x0; cx < b.x1; cx++) {
      if (M.grid[cidx(cx, cy)] || (M.water && M.water[cidx(cx, cy)])) continue;
      const h = hashf(cx * 12.9 + cy * 78.2), X = cx * CS * k, Y = cy * CS * k, S4 = CS * k;
      if (h < 0.34) {   // 草：濃い所をまだらに
        c.fillStyle = grass; c.fillRect(X, Y, S4 + 0.5, S4 + 0.5);
        c.fillStyle = grassD; for (let q = 0; q < 14; q++) { const a = hashf(cx * 3 + cy * 7 + q); c.beginPath(); c.arc(X + hashf(q * 9 + cx) * S4, Y + hashf(q * 5 + cy) * S4, (0.3 + a * 0.6) * k, 0, 6.283); c.fill(); }
      } else if (h < 0.52) {   // 砂利：小さな点
        c.fillStyle = grav; c.fillRect(X, Y, S4 + 0.5, S4 + 0.5);
        for (let q = 0; q < 60; q++) { c.fillStyle = hashf(q + cx * 13) < 0.5 ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.2)'; c.fillRect(X + hashf(q * 3.3 + cy) * S4, Y + hashf(q * 7.1 + cx) * S4, 1.2, 1.2); }
      } else if (h < 0.7) {   // 駐車場：コンクリートの目地と白線
        c.fillStyle = conc; c.fillRect(X, Y, S4 + 0.5, S4 + 0.5);
        c.strokeStyle = 'rgba(0,0,0,.15)'; c.lineWidth = 1; c.strokeRect(X + 0.5, Y + 0.5, S4 - 1, S4 - 1);
        c.fillStyle = night ? 'rgba(170,170,176,.4)' : 'rgba(240,238,232,.8)'; c.fillRect(X + S4 * 0.08, Y, 0.12 * k, S4 * 0.85);
      }
    }
    // 歩道の敷石の帯：区画のふちから 1.2m（あとで建てた家の下は見えない）
    const bw = 1.2;
    c.fillStyle = night ? 'rgba(160,160,168,.10)' : 'rgba(255,255,255,.13)';
    c.fillRect(x0 * k, y0 * k, (x1 - x0) * k, bw * k); c.fillRect(x0 * k, (y1 - bw) * k, (x1 - x0) * k, bw * k);
    c.fillRect(x0 * k, y0 * k, bw * k, (y1 - y0) * k); c.fillRect((x1 - bw) * k, y0 * k, bw * k, (y1 - y0) * k);
    c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 1;
    for (let x = x0; x <= x1; x += 1.2) { for (const [ya, yb] of [[y0, y0 + bw], [y1 - bw, y1]]) { c.beginPath(); c.moveTo(x * k, ya * k); c.lineTo(x * k, yb * k); c.stroke(); } }
    for (let y = y0; y <= y1; y += 1.2) { for (const [xa, xb] of [[x0, x0 + bw], [x1 - bw, x1]]) { c.beginPath(); c.moveTo(xa * k, y * k); c.lineTo(xb * k, y * k); c.stroke(); } }
  }
  // 雨の日：水たまり（暗くて少し青い）
  if (S.weather === 'rain') {
    for (let i = 0; i < 140; i++) {
      const x = hashf(i * 2.3 + 7) * C.MAP, y = hashf(i * 6.1 + 3) * C.MAP;
      if (M.grid[cidx(clamp(Math.floor(x / CS), 0, N - 1), clamp(Math.floor(y / CS), 0, N - 1))]) continue;
      c.fillStyle = night ? 'rgba(20,30,50,.45)' : 'rgba(60,72,88,.32)';
      c.beginPath(); c.ellipse(x * k, y * k, (0.8 + hashf(i) * 2) * k, (0.5 + hashf(i * 3) * 1.2) * k, hashf(i * 5) * 3, 0, 6.283); c.fill();
    }
  }
}

// ----- 部品をつくる道具（base の向きの中の位置で）-----
const STV = new THREE.Vector3();
function stPart(list, base, geo, lx, ly, lz, col, rx, ry, rz, sx, sy, sz) {
  const m = new THREE.Matrix4().compose(STV.set(lx, ly, lz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
  list.push([geo, base.clone().multiply(m), col]);
}
function stBar(list, base, a, b, r, col) {   // a→b の細い棒（base の中の位置）
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1));
  list.push([new THREE.CylinderGeometry(r, r, L, 3), base.clone().multiply(m), col]);
}
const stBox = (list, base, w, h, d, x, y, z, col, ry) => stPart(list, base, new THREE.BoxGeometry(w, h, d), x, y, z, col, 0, ry || 0, 0);
function stFoliage(list, base, x, y, z, r, col, sd, det) {   // 葉のかたまり：ゆがめた多面体を2〜3つ（det：細かさ。木だけ 1）
  const n = 2 + Math.floor(hashf(sd) * 2);
  for (let i = 0; i < n; i++) {
    const g = new THREE.IcosahedronGeometry(r * (0.75 + hashf(sd + i * 1.7) * 0.35), det || 0), a = hashf(sd * 2 + i) * 6.283, o = i ? r * 0.45 : 0;
    stPart(list, base, g, x + Math.cos(a) * o, y + (hashf(sd + i * 3.1) - 0.3) * r * 0.5, z + Math.sin(a) * o, i % 2 ? col : shadeHex(col, 0.88), 0, a, 0, 1, 0.82, 1);
  }
}
function shadeHex(hex, f) { const c = new THREE.Color(hex).multiplyScalar(f); return '#' + c.getHexString(); }
const LEAF = ['#5f7d45', '#6b8a4c', '#54703f', '#738f50'];

// ----- 小物（base：足もとの位置・向き。+z が建物から外向き、x が壁ぞい）-----
const ST_PROPS = {
  vend(L, G, base, sd) {   // 自動販売機（前の明るい窓は G：夜は光る）
    const body = ['#dfe3e6', '#b8423c', '#2f68a6', '#e3e1da'][Math.floor(hashf(sd) * 4)];
    stBox(L, base, 0.95, 1.83, 0.75, 0, 0.915, 0.4, body);
    stBox(L, base, 0.97, 0.08, 0.77, 0, 1.87, 0.4, '#5d6066');
    stBox(L, base, 0.8, 0.22, 0.04, 0, 0.32, 0.79, '#26282c');   // 取り出し口
    stBox(L, base, 0.18, 0.3, 0.04, 0.32, 0.85, 0.79, '#9aa0a6');   // お金を入れる所
    stPart(G, base, new THREE.BoxGeometry(0.8, 0.72, 0.02), 0, 1.38, 0.785, '#ffffff');
    for (let r = 0; r < 3; r++) stBox(L, base, 0.74, 0.13, 0.04, 0, 1.15 + r * 0.24, 0.79, ['#d24a3a', '#3a72c8', '#e8c23a', '#4ca35a'][(r + Math.floor(sd)) % 4]);   // 見本の缶の段
  },
  bike(L, G, base, sd) {   // 自転車：車輪2つ・枠・ハンドル・サドル（壁ぞいに止める）
    const fc = ['#3d4a5c', '#a8423a', '#dcdcd6', '#2b2b2d', '#5d7a8c'][Math.floor(hashf(sd) * 5)], tc = '#202124', z = 0.35, y = 0.33;
    for (const x of [-0.52, 0.52]) stPart(L, base, new THREE.TorusGeometry(0.32, 0.03, 3, 14), x, y, z, tc);
    const P0 = [-0.52, y, z], P1 = [0.52, y, z], seat = [-0.18, 0.86, z], head = [0.36, 0.88, z], crank = [-0.05, 0.36, z];
    stBar(L, base, P0, crank, 0.02, fc); stBar(L, base, crank, seat, 0.022, fc); stBar(L, base, seat, head, 0.022, fc); stBar(L, base, crank, head, 0.024, fc);
    stBar(L, base, P0, seat, 0.016, fc); stBar(L, base, head, P1, 0.02, fc);
    stBox(L, base, 0.24, 0.05, 0.12, -0.2, 0.92, z, '#1d1d1f');
    stBar(L, base, [0.38, 1.02, z - 0.27], [0.38, 1.02, z + 0.27], 0.016, '#8e9297'); stBar(L, base, head, [0.38, 1.02, z], 0.02, fc);
    if (hashf(sd * 3.3) < 0.5) stBox(L, base, 0.3, 0.2, 0.32, 0.6, 0.86, z, '#7a7d82');   // かご
  },
  pots(L, G, base, sd) {   // 植木鉢のならび
    const n = 2 + Math.floor(hashf(sd) * 3);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.48 + (hashf(sd + i) - 0.5) * 0.1, s = 0.75 + hashf(sd * 2 + i) * 0.5;
      stPart(L, base, new THREE.CylinderGeometry(0.17, 0.12, 0.3, 8), x, 0.15 * s, 0.24, hashf(sd + i * 5) < 0.6 ? '#a35d3e' : '#8f9196', 0, 0, 0, s);
      stFoliage(L, base, x, 0.42 * s, 0.24, 0.24 * s, LEAF[(i + Math.floor(sd)) % 4], sd + i * 9.1);
    }
  },
  ac(L, G, base, sd) {   // 室外機と、壁をはう配管
    stBox(L, base, 0.8, 0.6, 0.3, 0, 0.36, 0.2, '#d2d4cf'); stBox(L, base, 0.82, 0.06, 0.32, 0, 0.03, 0.2, '#8e9095');
    stPart(L, base, new THREE.CylinderGeometry(0.2, 0.2, 0.03, 14), 0.1, 0.37, 0.355, '#4f5452', Math.PI / 2);
    stBox(L, base, 0.07, 1.9, 0.07, -0.33, 1.3, 0.05, '#c9c6bd'); stBox(L, base, 0.07, 0.07, 0.2, -0.33, 0.62, 0.12, '#c9c6bd');
  },
  meter(L, G, base, sd) {   // ガスメーターと給湯器
    stBox(L, base, 0.5, 0.75, 0.26, 0, 1.25, 0.14, '#ebe9e1'); stBox(L, base, 0.3, 0.3, 0.16, 0.55, 1.0, 0.09, '#dad7cf');
    stBox(L, base, 0.04, 0.9, 0.04, 0.55, 0.45, 0.05, '#9a958a');
  },
  hedge(L, G, base, sd) {   // コンクリートの植えこみ
    const w = 1.4 + hashf(sd) * 1.2;
    stBox(L, base, w, 0.42, 0.45, 0, 0.21, 0.26, '#aaa69d');
    for (let x = -w / 2 + 0.3; x <= w / 2 - 0.25; x += 0.42) stFoliage(L, base, x, 0.62, 0.26, 0.3, LEAF[Math.floor(hashf(sd + x) * 4)], sd + x * 7);
  },
  trash(L, G, base, sd) {   // ごみ置き場の緑の網の箱
    stBox(L, base, 1.3, 0.75, 0.65, 0, 0.375, 0.36, '#4b7d5a');
    stBox(L, base, 1.34, 0.05, 0.69, 0, 0.77, 0.36, '#2f5a3c');
    for (let i = 0; i < 2; i++) stPart(L, base, new THREE.IcosahedronGeometry(0.18, 0), -0.3 + i * 0.5, 0.92, 0.36, i ? '#d8d6cc' : '#c9d2d8', 0, i, 0, 1, 0.8, 1);
  },
};

// 建物ごと：外に面した壁に小物を置く（makeBld から。倒壊すると消える）
function streetDecoOf(b, h) {
  b._front = null; b._street = null; b._sglow = null;
  if (!STREET_ON() || (b.kind !== 'house' && b.kind !== 'tower')) return;
  const L = [], G = [], sd = b.seed, few = typeof IN !== 'undefined' && IN.touch;
  const sides = [
    { x: b.x, z: b.y, dx: 1, dz: 0, L: b.w, nx: 0, nz: -1 }, { x: b.x + b.w, z: b.y + b.h, dx: -1, dz: 0, L: b.w, nx: 0, nz: 1 },
    { x: b.x, z: b.y + b.h, dx: 0, dz: -1, L: b.h, nx: -1, nz: 0 }, { x: b.x + b.w, z: b.y, dx: 0, dz: 1, L: b.h, nx: 1, nz: 0 } ];
  const open = (x, z) => { const ob = cellAt(x, z); if (ob) return false; const ci = cidx(clamp(Math.floor(x / CS), 0, N - 1), clamp(Math.floor(z / CS), 0, N - 1)); return !(M.water && M.water[ci]); };
  const roadSide = s => { const x = s.x + s.dx * s.L / 2 + s.nx * 4.5, z = s.z + s.dz * s.L / 2 + s.nz * 4.5; return !M.lot[cidx(clamp(Math.floor(x / CS), 0, N - 1), clamp(Math.floor(z / CS), 0, N - 1))]; };
  const pick = b.kind === 'house'
    ? [['ac', 0.55], ['pots', 0.5], ['meter', 0.4], ['bike', 0.25], ['hedge', 0.3], ['trash', 0.12]]
    : [['vend', 0.35], ['bike', 0.45], ['bike', 0.35], ['hedge', 0.4], ['pots', 0.3], ['trash', 0.2]];
  // 団地のベランダ：長い面（壁の絵がベランダの面）の各階に、外へ 0.5m 出た床と手すりの壁。仕切り板は 4m ごと
  if (b.kind === 'tower') {
    const wc = WALLC[sd % WALLC.length], par = shadeHex(wc, 0.93), slab = shadeHex(wc, 0.8), E = b._edge;
    const edge = (geo, mt) => { const e = new THREE.EdgesGeometry(geo); e.applyMatrix4(mt); E.push(e.attributes.position.array); e.dispose(); };
    for (const s of sides) {
      if ((b.w >= b.h) !== (s.dz === 0)) continue;   // ベランダは長い面だけ
      const ry = Math.atan2(s.nx, s.nz), len = s.L - 0.4;
      for (let f = 1; f < b.fl; f++) {
        const y = f * 3.2, base = M4(s.x + s.dx * s.L / 2, 0, s.z + s.dz * s.L / 2, 0, ry, 0);
        const g1 = new THREE.BoxGeometry(len, 0.14, 0.5), m1 = base.clone().multiply(M4(0, y - 0.07, 0.25)); L.push([g1, m1, slab]); edge(g1, m1);
        const g2 = new THREE.BoxGeometry(len, 0.95, 0.07), m2 = base.clone().multiply(M4(0, y + 0.47, 0.48)); L.push([g2, m2, par]); edge(g2, m2);
        stBox(L,base,len,.06,.105,0,y+.96,.48,'#39475a');
        stBox(L,base,len,.085,.08,0,y-.08,.49,'#576174');
        if(!few && V3.quality!=='fast' && hashf(sd+f*3.2+s.nx+s.nz)<.32){
          const x=(hashf(sd+f*13)-.5)*(len-2);
          stBox(L,base,1.34,.24,.28,x,y+.92,.55,'#946555');
          for(let a=-1;a<=1;a++)stFoliage(L,base,x+a*.42,y+1.13,.54,.26,'#5d874e',sd+f+a);
        }
        for (let x = -len / 2 + 4; x < len / 2 - 0.5; x += 4) stBox(L, base, 0.05, 1.8, 0.44, x, y + 0.9, 0.25, shadeHex(wc, 0.9));   // 仕切り板
      }
    }
  }
  const options=sides.filter(s=>s.L>=4 && [-.4,0,.4].every(q=>open(s.x+s.dx*s.L*(.5+q)+s.nx,s.z+s.dz*s.L*(.5+q)+s.nz)));
  const front=options.sort((a,b)=>Number(roadSide(b))-Number(roadSide(a))||b.L-a.L)[0];
  let slot = 0;
  sides.forEach((s, si) => {
    const used = s===front ? [streetEntrance(b,s,L,G)] : [];
    pick.forEach(([kind, p], ki) => {
      if (kind === 'vend' && !roadSide(s)) return;
      if (hashf(sd * 1.7 + si * 13.1 + ki * 3.7) > p * (few ? 0.5 : 1)) return;
      const wdt = kind === 'hedge' ? 2.8 : kind === 'bike' ? (b.kind === 'tower' ? 4.2 : 1.4) : kind === 'vend' ? 2.1 : 1.3;
      if (s.L < wdt + 1) return;
      for (let tr = 0; tr < 4; tr++) {
        const at = 0.6 + wdt / 2 + hashf(sd + si * 7 + ki * 11 + tr * 2.3) * (s.L - wdt - 1.2);
        if (used.some(([a, w]) => Math.abs(a - at) < (w + wdt) / 2 + 0.3)) continue;
        const px = s.x + s.dx * at, pz = s.z + s.dz * at;
        if (!open(px + s.nx * 1.0, pz + s.nz * 1.0) || !open(px + s.nx * 1.0 + s.dx * wdt / 2, pz + s.nz * 1.0 + s.dz * wdt / 2) || !open(px + s.nx * 1.0 - s.dx * wdt / 2, pz + s.nz * 1.0 - s.dz * wdt / 2)) continue;
        used.push([at, wdt]);
        const ry = Math.atan2(s.nx, s.nz);
        if (kind === 'bike' && b.kind === 'tower') {   // 団地の自転車置き場：ななめに何台か
          const n = 3 + Math.floor(hashf(sd + si) * 3);
          for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 0.75; ST_PROPS.bike(L, G, M4(px + s.dx * o + s.nx * 0.15, 0, pz + s.dz * o + s.nz * 0.15, 0, ry + Math.PI / 2 - 0.35, 0), sd + i * 3.3 + slot); }
        } else if (kind === 'vend') {   // 2台ならべる
          for (const o of [-0.52, 0.52]) ST_PROPS.vend(L, G, M4(px + s.dx * o, 0, pz + s.dz * o, 0, ry, 0), sd + o * 5 + slot);
        } else ST_PROPS[kind](L, G, M4(px, 0, pz, 0, ry, 0), sd + slot * 1.3);
        slot++;
        break;
      }
    });
  });
  if (L.length) b._street = L;
  if (G.length) b._sglow = G;
}
function buildStreetDeco() {
  bldChunks('entrances','_front',()=>toon('#ffffff',{map:frontageAtlas(),emissiveMap:frontageAtlas(),emissive:0xffe7bc,emissiveIntensity:S.tod==='day'?.07:.46}),false);
  bldChunks('streetDeco', '_street', () => { const m = vtoon(); m.userData.noOcc = true; return m; }, true);
  bldChunks('streetGlow', '_sglow', () => {
    const night = S.tod !== 'day', mat = new THREE.MeshBasicMaterial({ color: night ? 0xeaf6ff : 0xaebfcc, vertexColors: true });
    if (night) mat.userData.bloom = true;
    mat.userData.noOcc = true; return mat;
  }, false);
}
// 建物についた飾り（b[field]）を、建物の場所で 60m 四方ずつにまとめる。建物がくずれたら、その建物がいた区画だけ
//  作り直す（前は街じゅうをまとめ直していて、くずれるたびに約1秒止まった。2026-12-15）
function bldChunks(name, field, makeMat, shadow) {
  let C = V3['_ch' + name];
  if (!C || C.world !== V3.world) { C = V3['_ch' + name] = { world: V3.world, g: new THREE.Group(), map: new Map(), mat: null }; V3.world.add(C.g); V3[name] = C.g; }
  const groups = new Map();
  for (const b of V3.bm.keys()) {
    const L = b[field]; if (!L || !L.length) continue;
    b._sid = b._sid || (bldChunks.n = (bldChunks.n || 0) + 1);
    const key = Math.floor((b.x + b.w / 2) / 60) + ',' + Math.floor((b.y + b.h / 2) / 60);
    let e = groups.get(key); if (!e) groups.set(key, e = { items: [], sig: '' });
    for (const it of L) e.items.push(it);
    e.sig += b._sid + ',';
  }
  for (const [key, e] of C.map) if (!groups.has(key) || groups.get(key).sig !== e.sig) { C.g.remove(e.m); e.m.geometry.dispose(); C.map.delete(key); }
  for (const [key, e] of groups) {
    if (C.map.has(key)) continue;
    if (!C.mat) { C.mat = makeMat(); C.mat.shared = false; }
    // mergeGeo は索引なしの形をその場で動かすので、作り直すときに二重に動かないよう写しを渡す
    const m = new THREE.Mesh(mergeGeo(e.items.map(it => it[0].index ? it : [it[0].clone(), ...it.slice(1)])), C.mat);
    m.geometry.computeBoundingSphere(); m.castShadow = shadow; m.receiveShadow = true;
    C.g.add(m); C.map.set(key, { sig: e.sig, m });
  }
}

// ----- 区画ごと：縁石・カーブミラー・標識・街路樹・空き地の木（建物とは別。こわれない）-----
function buildStreet(W) {
  if (!STREET_ON()) return;
  const snow = S.weather === 'snow', L = [], CB = [], few = typeof IN !== 'undefined' && IN.touch;   // CB：縁石（影を落とさない）
  const wet = (x, z) => M.water && M.water[cidx(clamp(Math.floor(x / CS), 0, N - 1), clamp(Math.floor(z / CS), 0, N - 1))];
  const curbC = snow ? '#e4e7ea' : '#b7b4ab';
  for (const b of M.blocks) {
    if (b.mall) continue;
    const x0 = b.x0 * CS, y0 = b.y0 * CS, x1 = b.x1 * CS, y1 = b.y1 * CS, sd = b.x0 * 31.7 + b.y0 * 7.9;
    // 縁石：区画のふちに高さ 0.12m の細い石（水の上はとばす。2m ずつ）
    const curb = (ax, az, bx, bz) => {   // 水の所で切って、続いている所は1本の長い箱に
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2)), dx = (bx - ax) / n, dz = (bz - az) / n;
      let st = -1;
      const put = (i0, i1) => { const c0 = i0, c1 = i1, cx = ax + dx * (c0 + c1) / 2, cz = az + dz * (c0 + c1) / 2, l = (c1 - c0);
        CB.push([new THREE.BoxGeometry(dx ? Math.abs(dx) * l : 0.22, 0.12, dz ? Math.abs(dz) * l : 0.22), M4(cx, 0.06, cz), curbC]); };
      for (let i = 0; i <= n; i++) { const dry = i < n && !wet(ax + dx * (i + 0.5), az + dz * (i + 0.5)); if (dry && st < 0) st = i; if (!dry && st >= 0) { put(st, i); st = -1; } }
    };
    curb(x0, y0 + 0.11, x1, y0 + 0.11); curb(x0, y1 - 0.11, x1, y1 - 0.11); curb(x0 + 0.11, y0, x0 + 0.11, y1); curb(x1 - 0.11, y0, x1 - 0.11, y1);
    // 角：カーブミラー か 標識（交差点を向く）
    const corners = [[x0, y0, -1, -1], [x1, y0, 1, -1], [x0, y1, -1, 1], [x1, y1, 1, 1]];
    corners.forEach(([cx, cz, sx, sz], i) => {
      const h = hashf(sd + i * 5.3), px = cx - sx * 0.45, pz = cz - sz * 0.45;
      if (cellAt(px, pz) || wet(px, pz)) return;
      const face = Math.atan2(sx, sz);   // 交差点の向き
      if (h < 0.3) {   // カーブミラー：だいだい色の柱と丸い鏡
        const base = M4(px, 0, pz, 0, face, 0);
        stPart(L, base, new THREE.CylinderGeometry(0.045, 0.05, 2.7, 6), 0, 1.35, 0, '#e07b2a');
        stPart(L, base, new THREE.CylinderGeometry(0.34, 0.34, 0.05, 16), 0, 2.75, 0.08, '#e07b2a', Math.PI / 2 - 0.12);
        stPart(L, base, new THREE.CylinderGeometry(0.29, 0.29, 0.02, 16), 0, 2.75, 0.115, snow ? '#d8e0e8' : '#a9c0d2', Math.PI / 2 - 0.12);
      } else if (h < 0.55) {   // 標識：赤い逆三角（とまれ）か青い丸
        const base = M4(px, 0, pz, 0, face, 0), red = hashf(sd * 3 + i) < 0.5;
        stPart(L, base, new THREE.CylinderGeometry(0.035, 0.035, 2.4, 6), 0, 1.2, 0, '#9aa0a6');
        if (red) stPart(L, base, new THREE.CylinderGeometry(0.42, 0.42, 0.03, 3), 0, 2.25, 0.05, '#c8322d', Math.PI / 2);
        else { stPart(L, base, new THREE.CylinderGeometry(0.3, 0.3, 0.03, 16), 0, 2.25, 0.05, '#2f62b5', Math.PI / 2); stPart(L, base, new THREE.BoxGeometry(0.34, 0.07, 0.02), 0, 2.25, 0.07, '#f0f0ea'); }
      }
    });
    // 街路樹：団地のある区画の歩道（ふちから 1.4m 内）に、9m おき。建物・水の所にはおかない
    if (!b.yard && hashf(sd * 1.9) < (few ? 0.35 : 0.84)) {
      const runs = [[x0 + 5, y0 + 1.4, 1, 0, x1 - x0 - 10], [x0 + 5, y1 - 1.4, 1, 0, x1 - x0 - 10], [x0 + 1.4, y0 + 5, 0, 1, y1 - y0 - 10], [x1 - 1.4, y0 + 5, 0, 1, y1 - y0 - 10]];
      const r = runs[Math.floor(hashf(sd * 2.3) * 4)];
      for (let s = 0; s <= r[4]; s += 9) { const tx = r[0] + r[2] * s, tz = r[1] + r[3] * s; if (!circleHits(tx, tz, 1.1) && !wet(tx, tz)) stTree(L, tx, tz, sd + s, snow, 0.93); }
    }
  }
  // 空き地の木：まわり3×3 が建物のないマスの所に、ときどき
  for (let cy = 1; cy < N - 1; cy++) for (let cx = 1; cx < N - 1; cx++) {
    if (M.lot[cidx(cx, cy)] !== 1 || hashf(cx * 7.31 + cy * 3.17) > (few ? 0.1 : 0.22)) continue;
    let free = true; for (let j = -1; j <= 1 && free; j++) for (let i = -1; i <= 1; i++) { const ci = cidx(cx + i, cy + j); if (M.grid[ci] || !M.lot[ci] || (M.water && M.water[ci])) { free = false; break; } }
    if (!free) continue;
    stTree(L, (cx + 0.3 + hashf(cx * 1.1 + cy) * 0.4) * CS, (cy + 0.3 + hashf(cy * 1.3 + cx) * 0.4) * CS, cx * 13 + cy * 7, snow, 1 + hashf(cx + cy * 9) * 0.5);
  }
  if (CB.length) { const cm = stChunks(CB, vtoon(), false); cm.traverse(o => { o.receiveShadow = true; }); W.add(cm); }
  if (L.length) W.add(V3.streetFix = stChunks(L, vtoon(), true));
}
function stTree(L, x, z, sd, snow, s) {
  const base = M4(x, 0, z, 0, hashf(sd) * 6.283, 0, s);
  stPart(L, base, new THREE.CylinderGeometry(0.11, 0.17, 2.6, 6), 0, 1.3, 0, '#6a5646');
  stBar(L, base, [0, 1.9, 0], [0.5, 2.7, 0.2], 0.06, '#6a5646'); stBar(L, base, [0, 2.1, 0], [-0.45, 2.8, -0.25], 0.055, '#6a5646');
  const col = snow ? '#dfe5e8' : LEAF[Math.floor(hashf(sd * 1.3) * 4)];
  stFoliage(L, base, 0, 3.3, 0, 1.15, col, sd, 1);
  stFoliage(L, base, 0.55, 2.95, 0.3, 0.85, col, sd + 4.4);
  stFoliage(L, base, -0.5, 3.05, -0.35, 0.8, col, sd + 8.8);
}

// 位置ごとに 60m 四方へ分けてまとめる（画面や影の外の分は描かない）
function stChunks(list, mat, shadow) {
  const groups = new Map(), v = new THREE.Vector3(), Gp = new THREE.Group();
  for (const it of list) { v.setFromMatrixPosition(it[1]); const key = Math.floor(v.x / 60) + ',' + Math.floor(v.z / 60); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(it); }
  for (const L of groups.values()) { const m = new THREE.Mesh(mergeGeo(L), mat); m.geometry.computeBoundingSphere(); m.castShadow = shadow; m.receiveShadow = true; Gp.add(m); }
  if (typeof Q !== 'undefined' && Q.get('perf')) { let t = 0; Gp.children.forEach(m => { t += m.geometry.attributes.position.count / 3; }); console.log('STREET', list.length, 'parts', Math.round(t), 'tris', Gp.children.length, 'chunks'); }
  mat.shared = false; mat.userData.noOcc = true; return Gp;   // noOcc：光のにじみのさえぎりに使わない（06c-post.js bloomTag）
}