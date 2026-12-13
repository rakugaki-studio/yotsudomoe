'use strict';
// ===== ステージのギミックの見た目：高台・坂・運河と橋・跳躍台・ドラム缶 =====
const vtoon = (o) => toon('#ffffff', Object.assign({ vertexColors: true }, o || {}));
function buildFeatures(W) {
  const snow = S.weather === 'snow', night = S.tod === 'night';
  V3.feat = { pads: [], drums: new Map() };
  buildCanal(W, snow, night);
  buildTerraces(W, snow, night);
  buildPads(W);
  buildDrums(W);
}
// 細い棒の手すり（柱を2mおき＋上の横棒）を list に足す
function railing(list, x0, z0, x1, z1, y, col) {
  const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.2) return;
  const a = -Math.atan2(z1 - z0, x1 - x0), n = Math.max(1, Math.round(L / 2));
  for (let i = 0; i <= n; i++) { const t = i / n; list.push([new THREE.BoxGeometry(0.08, 1.0, 0.08), M4(x0 + (x1 - x0) * t, y + 0.5, z0 + (z1 - z0) * t), col]); }
  list.push([new THREE.BoxGeometry(L, 0.07, 0.07), M4((x0 + x1) / 2, y + 1.0, (z0 + z1) / 2, 0, a, 0), col]);
  list.push([new THREE.BoxGeometry(L, 0.04, 0.04), M4((x0 + x1) / 2, y + 0.5, (z0 + z1) / 2, 0, a, 0), col]);
}
// 4方向のとなり：[dx, dy, 辺の両はし（マスの中の0〜1）]
const NB4 = [[1, 0, [1, 0, 1, 1]], [-1, 0, [0, 0, 0, 1]], [0, 1, [0, 1, 1, 1]], [0, -1, [0, 0, 1, 0]]];

// ----- 運河 -----
function buildCanal(W, snow, night) {
  let any = false; for (let i = 0; i < N * N; i++) if (M.water[i]) { any = true; break; }
  if (!any) return;
  // 水面：さざなみの模様が流れる（UV は場所から）
  const pos = [], uv = [];
  for (let i = 0; i < N * N; i++) if (M.water[i] === 1) {
    const x = (i % N) * CS, z = Math.floor(i / N) * CS, q = [[x, z], [x + CS, z], [x + CS, z + CS], [x, z + CS]];
    for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(q[k][0], 0.05, q[k][1]); uv.push(q[k][0] / 10, q[k][1] / 10); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  const rip = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 2;
    for (let k = 0; k < 14; k++) { const y = hashf(k) * h, x = hashf(k + 9) * w, L = 20 + hashf(k + 3) * 40; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + L / 2, y - 4, x + L, y); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1.5;
    for (let k = 0; k < 10; k++) { const y = hashf(k + 40) * h, x = hashf(k + 50) * w, L = 10 + hashf(k + 60) * 24; c.beginPath(); c.moveTo(x, y); c.lineTo(x + L, y); c.stroke(); }
  });
  const wcol = snow ? '#6f8794' : night ? '#1a3040' : S.tod === 'dusk' ? '#43586a' : '#3f6b78';
  V3.waterMat = new THREE.MeshLambertMaterial({ color: wcol, map: rip, transparent: true, opacity: 0.78, depthWrite: false });
  const wm = new THREE.Mesh(g, V3.waterMat); wm.renderOrder = 1; W.add(wm);
  // 岸の石垣（水と陸のさかい）と、橋の床・手すり
  const list = [], stone = snow ? '#d8dadb' : '#8f8a7f', deck = snow ? '#e3e5e7' : '#86827a', rail = '#6e7378';
  for (let i = 0; i < N * N; i++) {
    const w = M.water[i]; if (!w) continue;
    const cx = i % N, cy = Math.floor(i / N), x = cx * CS, z = cy * CS;
    if (w === 2) list.push([new THREE.BoxGeometry(CS, 0.08, CS), M4(x + CS / 2, 0.04, z + CS / 2), deck]);
    for (const [dx, dy, e] of NB4) {
      const nx = cx + dx, ny = cy + dy, nw = inb(nx, ny) ? M.water[cidx(nx, ny)] : 0;
      const ex0 = x + e[0] * CS, ez0 = z + e[1] * CS, ex1 = x + e[2] * CS, ez1 = z + e[3] * CS;
      if (w === 1 && !nw) {   // 岸
        const mx = (ex0 + ex1) / 2, mz = (ez0 + ez1) / 2, horiz = ez0 === ez1;
        list.push([new THREE.BoxGeometry(horiz ? CS : 0.45, 0.4, horiz ? 0.45 : CS), M4(mx - dx * 0.0, 0.2, mz - dy * 0.0), stone]);
      }
      if (w === 2 && nw === 1) railing(list, ex0, ez0, ex1, ez1, 0.08, rail);   // 橋の手すり（水の側）
    }
  }
  if (list.length) { const m = new THREE.Mesh(mergeGeo(list), vtoon()); m.receiveShadow = true; W.add(m); }
}

// ----- 高台と坂 -----
function buildTerraces(W, snow, night) {
  if (!M.terr.length) return;
  const wall = [], top = [], deco = [], lines = [];
  const conc = ['#b8b1a3', '#c3bcae'], rail = '#5f656b';
  for (const T of M.terr) {
    const grass = hashf(T.x0 * 7 + T.y0) < 0.5, tc = snow ? '#eef0f2' : grass ? '#7f9a63' : '#a29d92';
    for (let cy = T.y0; cy < T.y1; cy++) for (let cx = T.x0; cx < T.x1; cx++) {
      const ob = M.grid[cidx(cx, cy)]; if (!ob || ob.kind !== 'terrace') continue;
      const H = ob.hgt, x = cx * CS, z = cy * CS, t2 = ob.tier === 2;
      wall.push([new THREE.BoxGeometry(CS, H, CS), M4(x + CS / 2, H / 2, z + CS / 2), conc[t2 ? 1 : 0]]);
      top.push([new THREE.BoxGeometry(CS, 0.1, CS), M4(x + CS / 2, H + 0.05, z + CS / 2), t2 ? (snow ? '#eef0f2' : '#b3ab9c') : tc]);
      for (const [dx, dy, e] of NB4) {
        const nb = inb(cx + dx, cy + dy) ? M.grid[cidx(cx + dx, cy + dy)] : OOB;
        const ex0 = x + e[0] * CS, ez0 = z + e[1] * CS, ex1 = x + e[2] * CS, ez1 = z + e[3] * CS;
        const nh = nb && nb !== OOB && (nb.kind === 'terrace' || nb.kind === 'ramp') ? (nb.kind === 'ramp' ? -1 : nb.hgt) : 0;
        if (nh === -1 || nh >= H) continue;
        railing(deco, ex0, ez0, ex1, ez1, H + 0.1, rail);
        // 擁壁の目地とふちの線
        for (let y = nh + 1.4; y < H - 0.2; y += 1.4) lines.push(ex0, y, ez0, ex1, y, ez1);
        lines.push(ex0, H, ez0, ex1, H, ez1, ex0, nh, ez0, ex0, H, ez0, ex1, nh, ez1, ex1, H, ez1);
      }
      // 木・ベンチ・街灯（見た目だけ）
      const hv = hashf(cx * 13.1 + cy * 7.7);
      const nearRamp = NB4.some(([dx, dy]) => { const o = inb(cx + dx, cy + dy) && M.grid[cidx(cx + dx, cy + dy)]; return o && o.kind === 'ramp'; });
      if (!nearRamp && !t2 && hv < 0.26) {
        const px = x + CS / 2 + (hashf(cx + cy * 3) - 0.5) * 1.6, pz = z + CS / 2 + (hashf(cx * 5 + cy) - 0.5) * 1.6, s = 0.85 + hashf(cx * 2 + cy * 9) * 0.4;
        deco.push([new THREE.CylinderGeometry(0.16, 0.22, 1.8 * s, 6), M4(px, H + 0.9 * s, pz), '#6b5640']);
        deco.push([new THREE.IcosahedronGeometry(1.25 * s, 0), M4(px, H + 2.4 * s, pz), snow ? '#e4e8ea' : '#5d7f48']);
        deco.push([new THREE.IcosahedronGeometry(0.85 * s, 0), M4(px + 0.4, H + 3.2 * s, pz - 0.2), snow ? '#f2f4f5' : '#6e9152']);
      } else if (!nearRamp && hv > 0.88) {
        const a = hv > 0.94 ? 0 : Math.PI / 2;
        deco.push([new THREE.BoxGeometry(1.6, 0.1, 0.5), M4(x + CS / 2, H + 0.5, z + CS / 2, 0, a, 0), '#7a5e44']);
        deco.push([new THREE.BoxGeometry(1.6, 0.45, 0.08), M4(x + CS / 2 + (a ? 0.22 : 0), H + 0.75, z + CS / 2 + (a ? 0 : 0.22), 0, a, 0), '#7a5e44']);
        deco.push([new THREE.BoxGeometry(0.1, 0.45, 0.4), M4(x + CS / 2, H + 0.25, z + CS / 2, 0, a, 0), '#4d4f52']);
      } else if (!nearRamp && hv > 0.8) {
        deco.push([new THREE.CylinderGeometry(0.07, 0.09, 3.2, 6), M4(x + 0.6, H + 1.6, z + 0.6), '#55595e']);
        deco.push([new THREE.BoxGeometry(0.5, 0.2, 0.5), M4(x + 0.6, H + 3.25, z + 0.6), night || S.tod === 'dusk' ? '#ffe0a0' : '#d8d6cf']);
      }
    }
    // 坂：のぼり面のくさびと、踏み面の線・横の手すり
    for (const r of T.ramps) {
      const along = r.dir === 0 || r.dir === 2, L = along ? r.w : r.h, Wd = along ? r.h : r.w, h0 = r.h0, h1 = r.hgt;
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(L, 0);
      const up = r.dir === 0 || r.dir === 1;   // ローカルの +x へのぼる
      if (up) { sh.lineTo(L, h1); sh.lineTo(L - RAMP_TOP, h1); sh.lineTo(0, h0); } else { sh.lineTo(L, h0); sh.lineTo(RAMP_TOP, h1); sh.lineTo(0, h1); }
      sh.lineTo(0, 0);
      const geo = new THREE.ExtrudeGeometry(sh, { depth: Wd, bevelEnabled: false });
      const m = along ? M4(r.x, 0, r.y) : M4(r.x + r.w, 0, r.y, 0, -Math.PI / 2, 0);
      wall.push([geo, m, snow ? '#dcdfe1' : '#a9a397']);
      const P = (s, k, y) => { const v = new THREE.Vector3(s, y, k).applyMatrix4(m); return v; };   // ローカル（長さ s・幅 k）→ 世界
      const hAt = s => h0 + (h1 - h0) * Math.min(1, (up ? s : L - s) / (L - RAMP_TOP));
      for (let s = 0.6; s < L; s += 0.6) { const a = P(s, 0, hAt(s) + 0.02), b = P(s, Wd, hAt(s) + 0.02); lines.push(a.x, a.y, a.z, b.x, b.y, b.z); }
      for (const k of [0.05, Wd - 0.05]) {
        const n = Math.max(2, Math.round(L / 2));
        for (let i = 0; i <= n; i++) { const s = L * i / n, p = P(s, k, hAt(s)); deco.push([new THREE.BoxGeometry(0.07, 1.0, 0.07), M4(p.x, p.y + 0.5, p.z), rail]); }
        for (let i = 0; i < n; i++) { const s0 = L * i / n, s1 = L * (i + 1) / n, a = P(s0, k, hAt(s0) + 1), b = P(s1, k, hAt(s1) + 1); lines.push(a.x, a.y, a.z, b.x, b.y, b.z); }
      }
    }
  }
  const wm = new THREE.Mesh(mergeGeo(wall), vtoon()); wm.castShadow = wm.receiveShadow = true; W.add(wm);
  const tm = new THREE.Mesh(mergeGeo(top), vtoon()); tm.receiveShadow = true; W.add(tm);
  if (deco.length) { const dm = new THREE.Mesh(mergeGeo(deco), vtoon()); dm.castShadow = true; W.add(dm); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  W.add(new THREE.LineSegments(lg, V3.lineMat));
}

// ----- 跳躍台：六角の台・のぼる向きの矢じるし・ゆっくり脈打つ光 -----
function buildPads(W) {
  if (!M.pads.length) return;
  const base = new THREE.CylinderGeometry(1.35, 1.5, 0.16, 6), ring = new THREE.RingGeometry(0.95, 1.18, 6);
  const arrow = new THREE.Shape(); arrow.moveTo(0.55, 0); arrow.lineTo(-0.15, 0.45); arrow.lineTo(-0.15, 0.2); arrow.lineTo(-0.5, 0.2); arrow.lineTo(-0.5, -0.2); arrow.lineTo(-0.15, -0.2); arrow.lineTo(-0.15, -0.45); arrow.lineTo(0.55, 0);
  const ag = new THREE.ShapeGeometry(arrow);
  const lc = new THREE.Color(FXC.mint).lerp(new THREE.Color('#ffffff'), 0.3);   // 障壁・跳板と同じ緑青の光
  for (const p of M.pads) {
    const g = new THREE.Group(); g.position.set(p.x, 0, p.y);
    const b = new THREE.Mesh(base, toon('#3c4248')); b.position.y = 0.08; b.receiveShadow = true; g.add(b);
    const bo = new THREE.Mesh(base, V3.inkMat); bo.position.y = 0.08; bo.scale.setScalar(1.04); g.add(bo);
    const rm = new THREE.MeshBasicMaterial({ color: lc, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const r = new THREE.Mesh(ring, rm); r.rotation.x = -Math.PI / 2; r.position.y = 0.17; g.add(r);
    const a = new THREE.Mesh(ag, rm); a.rotation.set(-Math.PI / 2, 0, -p.a); a.position.y = 0.18; g.add(a);
    // 上へのびるうすい光（遠くからも見える）
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.15, 3.2, 6, 1, true), new THREE.MeshBasicMaterial({ color: lc, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, map: V3.bandTexUp || (V3.bandTexUp = canvasTex(4, 64, (c2, w, h) => { const gr = c2.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); c2.fillStyle = gr; c2.fillRect(0, 0, w, h); })) }));
    col.position.y = 1.7; g.add(col);
    W.add(g); V3.feat.pads.push({ p, r, col, rm });
  }
}

// ----- ドラム缶：赤い缶（黄色の帯）。ガスボンベは細く高い -----
function buildDrums(W) {
  const body = new THREE.CylinderGeometry(0.42, 0.42, 1.0, 12), band = new THREE.CylinderGeometry(0.44, 0.44, 0.07, 12), lid = new THREE.CylinderGeometry(0.36, 0.36, 0.03, 12);
  const gas = new THREE.CylinderGeometry(0.3, 0.3, 1.25, 10), cap = new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const red = toon('#a23a2c'), yel = toon('#d8b03a'), dark = toon('#3b3633'), wh = toon('#d9d6cf');
  for (const d of M.drums) {
    const g = new THREE.Group(); g.position.set(d.x, 0, d.y); g.rotation.y = hashf(d.x * 3 + d.y) * 6.28;
    if (d.gas) {
      const m = new THREE.Mesh(gas, yel); m.position.y = 0.62; m.castShadow = true; g.add(m);
      const c = new THREE.Mesh(cap, yel); c.position.y = 1.25; g.add(c);
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.1), dark); v.position.y = 1.62; g.add(v);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.12, 10), wh); st.position.y = 0.9; g.add(st);
      const o = new THREE.Mesh(gas, V3.inkMat); o.position.y = 0.62; o.scale.set(1.08, 1.02, 1.08); g.add(o);
    } else {
      const m = new THREE.Mesh(body, red); m.position.y = 0.5; m.castShadow = true; g.add(m);
      for (const y of [0.33, 0.67]) { const b = new THREE.Mesh(band, dark); b.position.y = y; g.add(b); }
      const yb = new THREE.Mesh(new THREE.CylinderGeometry(0.425, 0.425, 0.14, 12), yel); yb.position.y = 0.5; g.add(yb);
      const l = new THREE.Mesh(lid, dark); l.position.y = 1.01; g.add(l);
      const o = new THREE.Mesh(body, V3.inkMat); o.position.y = 0.5; o.scale.set(1.07, 1.03, 1.07); g.add(o);
    }
    W.add(g); V3.feat.drums.set(d, g);
  }
}

function syncFeatures(dt) {
  const F = V3.feat; if (!F) return;
  const t = performance.now() / 1000;
  if (V3.waterMat && V3.waterMat.map) { V3.waterMat.map.offset.x = (t * 0.03) % 1; V3.waterMat.map.offset.y = (t * 0.012) % 1; }
  for (const q of F.pads) {
    const k = 0.5 + 0.5 * Math.sin(t * 3 + q.p.x), recent = S.t - Math.max(...S.units.map(u => u.padT && Math.hypot(u.x - q.p.x, u.y - q.p.y) < 30 ? u.padT : -9));
    const fl = recent < 0.4 ? 1 - recent / 0.4 : 0;
    q.rm.opacity = 0.55 + 0.35 * k + 0.3 * fl;
    q.col.material.opacity = 0.08 + 0.06 * k + 0.35 * fl;
    q.col.scale.y = 1 + fl * 1.5; q.col.position.y = 1.7 * q.col.scale.y;
  }
  for (const [d, g] of F.drums) {
    if (!d.alive) { if (g.visible) g.visible = false; continue; }
    const hit = Math.max(0, 1 - (S.t - d.hitT) / 0.15);
    g.position.x = d.x + Math.sin(S.t * 80) * 0.05 * hit;
    if (d.boomAt) g.scale.setScalar(1 + 0.1 * Math.sin(S.t * 60));   // 爆ぜる直前にふるえる
  }
}
