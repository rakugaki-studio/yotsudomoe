'use strict';
// ===== 討伐の敵性体の見た目（寸法は 05c-monster.js の当たりの形 monShape と同じ）=====
// どれもこのゲームのオリジナルの形：
//  斥候虫：低い六脚の這う虫。丸い甲羅に横すじ、前に一つ目、小さな大あご
//  鉤腕：前かがみのやせた二足。細長い胸と垂れた腹、横に長い金づちの形の頭（目はない）、胸の骨の板のあいだに縦の切れ目の目。細い腕の先は鎌
//  穿孔獣：岩のような板をまとった環節の巨体。丸い口のふちに歯が並び、のどの奥に目。閉じると歯が寄って、ふたがかぶさる
// 色は土と錆。目だけ琥珀色に光る
const MONC = { hide: '#3a3632', hide2: '#4b453e', plate: '#6d4a32', plate2: '#86603f', bone: '#cbbd9f', eye: '#ffb043', throat: '#2a1712', dirt: '#6e5d49' };
const MV = (f, h, s) => new THREE.Vector3(f, h, s);   // 体の向きの座標（f 前・h 上・s 右）→ 人形の中の (x, y, z)
// 円柱 m を点 A から B へ（太さ r）。円柱は高さ1・半径1でつくっておく
function monSeg(m, A, B, r) {
  const d = new THREE.Vector3().subVectors(B, A), L = d.length() || 1e-3;
  m.position.copy(A).addScaledVector(d, 0.5); m.scale.set(r, L, r);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.multiplyScalar(1 / L));
}
function monGeo() {
  if (V3.monGeo) return V3.monGeo;
  const sh = g => Object.assign(g, { shared: true });
  return (V3.monGeo = {
    cyl: sh(new THREE.CylinderGeometry(1, 1, 1, 10, 1)), cylT: sh(new THREE.CylinderGeometry(0.75, 1, 1, 10, 1)), sph: sh(new THREE.SphereGeometry(1, 18, 12)),
    cone: sh(new THREE.ConeGeometry(1, 1, 8)), box: sh(new THREE.BoxGeometry(1, 1, 1)), ring: sh(new THREE.TorusGeometry(1, 0.2, 8, 20)),
    hook: sh(new THREE.TorusGeometry(0.5, 0.055, 5, 14, Math.PI * 0.95)), disc: sh(new THREE.CylinderGeometry(1, 1, 0.25, 16, 1)),
  });
}
function makeMonster(u) {
  const G = monGeo(), kind = u.mon.kind;
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const em = { emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0 };
  const M = { hide: toon(MONC.hide, { ...em }), hide2: toon(MONC.hide2, { ...em }), plate: toon(MONC.plate, { ...em }), plate2: toon(MONC.plate2, { ...em }), bone: toon(MONC.bone, { ...em }) };
  const eyeM = new THREE.MeshBasicMaterial({ color: MONC.eye }); eyeM.userData.bloom = true;
  const o = { g, body, kind, mon: true, alive: true, ph: Math.random() * 6, flash: Object.values(M), eyeM, parts: {} };
  const add = (geo, mat, par, pos, scl, rot) => { const m = new THREE.Mesh(geo, mat); if (pos) m.position.copy(pos); if (scl) m.scale.copy(scl); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); m.castShadow = true; (par || body).add(m); return m; };
  if (kind === 'mushi') {
    add(G.sph, M.hide, null, MV(-0.15, 0.7, 0), MV(0.82, 0.47, 0.6));   // 甲羅
    for (let i = 0; i < 4; i++) { const f = 0.35 - i * 0.33; add(G.box, M.plate2, null, MV(f, 1.0 + 0.12 * Math.cos(i * 0.8 - 0.8), 0), MV(0.1, 0.1, 1.0 - Math.abs(i - 1.5) * 0.12), [0, 0, 0.15 - i * 0.12]); }   // 横すじ
    add(G.sph, M.hide2, null, MV(0.7, 0.72, 0), MV(0.2, 0.24, 0.26));   // 頭
    add(G.ring, M.bone, null, MV(0.84, 0.75, 0), MV(0.16, 0.16, 0.16), [0, Math.PI / 2, 0]);
    o.eye = add(G.sph, eyeM, null, MV(0.84, 0.75, 0), MV(0.12, 0.12, 0.12)); o.eye.castShadow = false;
    for (const s of [-1, 1]) add(G.cone, M.bone, null, MV(0.95, 0.52, s * 0.13), MV(0.05, 0.22, 0.05), [0, 0, -1.9]);   // 大あご
    o.legs = [];
    [0.35, -0.12, -0.58].forEach((f, i) => { for (const s of [-1, 1]) {
      const p = new THREE.Group(); p.position.set(f, 0.55, s * 0.48); body.add(p);
      const a = add(G.cyl, M.hide2, p), b = add(G.cyl, M.hide2, p);
      monSeg(a, MV(0, 0, 0), MV(0, 0.22, s * 0.42), 0.055); monSeg(b, MV(0, 0.22, s * 0.42), MV(0, -0.55, s * 0.78), 0.045);
      o.legs.push({ p, k: (i + (s > 0 ? 1 : 0)) % 2 });
    } });
  } else if (kind === 'kagi') {
    // 細長い胸（前へ傾く）と、うしろへ垂れる腹。丸い胴にはしない
    add(G.sph, M.hide, null, MV(-0.05, 2.35, 0), MV(0.48, 0.92, 0.58), [0, 0, -0.42]);
    add(G.sph, M.hide2, null, MV(-0.5, 1.55, 0), MV(0.42, 0.55, 0.46), [0, 0, 0.5]);   // 腹
    add(G.cyl, M.hide2, null, MV(-0.05, 1.15, 0), MV(0.26, 0.5, 0.3));   // 腰
    for (let i = 0; i < 4; i++) add(G.box, i % 2 ? M.plate2 : M.plate, null, MV(-0.42 - i * 0.12, 2.95 - i * 0.38, 0), MV(0.2, 0.1, 0.95 - i * 0.12), [0, 0, 0.75 + i * 0.12]);   // 背中の細い板
    // 首と、横に長い金づちの形の頭（目はない）
    const neck = add(G.cyl, M.hide2); monSeg(neck, MV(0.15, 3.0, 0), MV(0.55, 3.2, 0), 0.11);
    add(G.box, M.plate, null, MV(0.62, 3.22, 0), MV(0.3, 0.16, 0.95), [0, 0, -0.15]);
    for (const s of [-1, 1]) add(G.cone, M.bone, null, MV(0.62, 3.22, s * 0.55), MV(0.07, 0.3, 0.07), [s * Math.PI / 2, 0, 0]);   // 頭の両はしの角
    // 胸の目：骨の板のあいだの縦の切れ目
    for (const s of [-1, 1]) add(G.box, M.bone, null, MV(0.5, 2.47, s * 0.2), MV(0.14, 0.62, 0.14), [s * 0.12, 0, -0.1]);
    o.eye = add(G.sph, eyeM, null, MV(0.56, 2.47, 0), MV(0.09, 0.24, 0.12)); o.eye.castShadow = false;
    o.legs = [];
    for (const s of [-1, 1]) {
      const p = new THREE.Group(); p.position.set(-0.05, 1.0, s * 0.38); body.add(p);
      const a = add(G.cylT, M.hide2, p), b = add(G.cyl, M.hide, p), c = add(G.cyl, M.hide, p);
      monSeg(a, MV(0, 0, 0), MV(0.3, -0.45, s * 0.04), 0.17); monSeg(b, MV(0.3, -0.45, s * 0.04), MV(-0.12, -0.82, s * 0.03), 0.11); monSeg(c, MV(-0.12, -0.82, s * 0.03), MV(0.26, -1.0, 0), 0.08);
      o.legs.push({ p, k: s > 0 ? 0 : 1 });
    }
    o.arms = {};
    for (const sd of ['r', 'l']) {
      const up = add(G.cyl, M.hide2), fo = add(G.cyl, M.hide), pad = add(G.box, M.plate2), hk = new THREE.Group(); body.add(hk);
      const blade = add(G.hook, M.bone, hk, MV(0, 0.42, 0), null, [0, 0, -0.4]);
      o.arms[sd] = { up, fo, pad, hk, blade, cur: KAGI_ARM.idle.map(([f, s, h]) => MV(f, h, sd === 'r' ? s : -s)) };
    }
  } else if (kind === 'hane') {   // 羽虫：細い胴に4枚の薄い羽、腹の下に目、うしろに針
    add(G.sph, M.hide, null, MV(-0.1, 0.5, 0), MV(0.62, 0.24, 0.26));
    add(G.cone, M.bone, null, MV(-0.85, 0.45, 0), MV(0.08, 0.45, 0.08), [0, 0, Math.PI / 2]);
    add(G.sph, M.plate2, null, MV(0.45, 0.52, 0), MV(0.18, 0.16, 0.18));
    const wm = toon(MONC.bone, { transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    o.wings = [];
    for (const [f, s] of [[0.05, 1], [0.05, -1], [-0.3, 1], [-0.3, -1]]) {
      const p = new THREE.Group(); p.position.set(f, 0.66, s * 0.18); body.add(p);
      const w = new THREE.Mesh(G.box, wm); w.position.set(0, 0, s * 0.45); w.scale.set(f > 0 ? 0.42 : 0.34, 0.02, 0.9); p.add(w);
      o.wings.push({ p, s });
    }
    add(G.ring, M.bone, null, MV(0.25, 0.14, 0), MV(0.14, 0.14, 0.14), [Math.PI / 2, 0, 0]);
    o.eye = add(G.sph, eyeM, null, MV(0.25, 0.14, 0), MV(0.12, 0.1, 0.12)); o.eye.castShadow = false;
  } else if (kind === 'hou') {   // 砲甲：低い台のような胴に4本の太い脚、前に盾板、背に砲身、背中のうしろに目
    add(G.sph, M.hide, null, MV(0, 1.4, 0), MV(1.3, 0.7, 1.0));
    add(G.box, M.plate, null, MV(1.32, 1.45, 0), MV(0.3, 1.75, 2.05), [0, 0, -0.18]);   // 前の盾板
    for (let i = 0; i < 3; i++) add(G.box, M.plate2, null, MV(0.6 - i * 0.6, 1.98, 0), MV(0.45, 0.14, 1.7 - i * 0.2), [0, 0, -0.1]);
    o.gun = new THREE.Group(); o.gun.position.set(-0.05, 2.15, 0); body.add(o.gun);
    add(G.cylT, M.hide2, o.gun, MV(0.45, 0.35, 0), MV(0.3, 1.5, 0.3), [0, 0, -0.95]);   // 砲身（前上がり）
    add(G.ring, M.bone, o.gun, MV(1.05, 0.75, 0), MV(0.32, 0.32, 0.4), [0, Math.PI / 2, -0.95]);
    add(G.sph, M.plate, o.gun, MV(-0.1, 0, 0), MV(0.5, 0.4, 0.55));
    o.legs = [];
    for (const [f, s, k] of [[0.85, 0.85, 0], [0.85, -0.85, 1], [-0.85, 0.85, 1], [-0.85, -0.85, 0]]) {
      const p = new THREE.Group(); p.position.set(f, 1.0, s); body.add(p);
      const a = add(G.cyl, M.hide2, p), b = add(G.cylT, M.hide, p);
      monSeg(a, MV(0, 0, 0), MV(f * 0.25, -0.45, s * 0.25), 0.22); monSeg(b, MV(f * 0.25, -0.45, s * 0.25), MV(f * 0.1, -1.0, s * 0.2), 0.2);
      o.legs.push({ p, k });
    }
    add(G.ring, M.bone, null, MV(-1.4, 1.75, 0), MV(0.58, 0.58, 0.58), [0, Math.PI / 2, 0]);   // 背中のうしろの目（大きい。当たりの形と同じ寸法）
    o.eye = add(G.sph, eyeM, null, MV(-1.45, 1.75, 0), MV(0.3, 0.52, 0.55)); o.eye.castShadow = false;
  } else if (kind === 'su') {   // 巣母：ふくらんだ袋に縦のすじ、根もと、上に寝た目
    o.sac = add(G.sph, M.hide2, null, MV(0, 1.3, 0), MV(1.55, 1.3, 1.55));
    for (let j = 0; j < 8; j++) { const a = j / 8 * 6.283; add(G.box, M.plate, o.sac, MV(Math.cos(a) * 0.97, 0, Math.sin(a) * 0.97), MV(0.08, 1.5, 0.22), [0, -a, 0]); }
    for (let j = 0; j < 6; j++) { const a = j / 6 * 6.283 + 0.3; add(G.cone, M.hide, null, MV(Math.cos(a) * 1.7, 0.25, Math.sin(a) * 1.7), MV(0.28, 0.9, 0.28), [Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2]); }
    for (let j = 0; j < 3; j++) { const a = j / 3 * 6.283 + 1; add(G.cyl, M.plate2, null, MV(Math.cos(a) * 1.0, 2.3, Math.sin(a) * 1.0), MV(0.16, 0.4, 0.16)); }   // 吐き口
    add(G.ring, M.bone, null, MV(0, 2.72, 0), MV(0.4, 0.4, 0.4), [Math.PI / 2, 0, 0]);
    o.eye = add(G.sph, eyeM, null, MV(0, 2.78, 0), MV(0.34, 0.22, 0.34)); o.eye.castShadow = false;
  } else {
    o.segs = [];
    for (let i = 0; i < 4; i++) {   // 尾 → 首
      const sg = new THREE.Group(); body.add(sg);
      const r = 1.25 + i * 0.17;
      add(G.cyl, i % 2 ? M.hide2 : M.hide, sg, MV(0, 0, 0), MV(r, 1, r));
      for (let j = 0; j < 7; j++) { const a = j / 7 * 6.283 + i * 0.4; add(G.box, j % 3 ? M.plate : M.plate2, sg, MV(Math.cos(a) * r * 0.98, 0.05, Math.sin(a) * r * 0.98), MV(0.32, 0.85, r * 0.72), [0, -a, 0]); }   // 岩のような板
      add(G.ring, M.hide2, sg, MV(0, 0.5, 0), MV(r * 1.02, r * 1.02, r * 1.6), [Math.PI / 2, 0, 0]);   // 節のつなぎ目
      o.segs.push({ g: sg, r });
    }
    const hd = new THREE.Group(); body.add(hd); o.head = hd;
    add(G.sph, M.hide, hd, MV(-0.55, 0, 0), MV(1.25, 1.85, 1.85));   // 頭の殻（口のうしろ）
    for (let j = 0; j < 6; j++) { const a = j / 6 * 6.283; add(G.box, M.plate2, hd, MV(-0.5, Math.sin(a) * 1.7, Math.cos(a) * 1.7), MV(1.3, 0.22, 0.7), [a, 0, 0]); }
    add(G.ring, M.plate, hd, MV(0.2, 0, 0), MV(1.4, 1.4, 2.9), [0, Math.PI / 2, 0]);   // 口のふち（太い輪）
    const throat = add(G.disc, new THREE.MeshBasicMaterial({ color: MONC.throat }), hd, MV(-0.05, 0, 0), MV(1.15, 1, 1.15), [0, 0, Math.PI / 2]); throat.castShadow = false;
    o.teeth = [];
    for (let j = 0; j < 14; j++) { const a = j / 14 * 6.283, t = add(G.cone, M.bone, hd, null, MV(0.13, 0.55, 0.13)); o.teeth.push({ m: t, a }); }
    o.eye = add(G.sph, eyeM, hd, MV(0.35, 0, 0), MV(0.6, 0.6, 0.6)); o.eye.castShadow = false;
    o.lid = add(G.disc, M.hide2, hd, MV(1.05, 0, 0), MV(0.95, 1, 0.95), [0, 0, Math.PI / 2]);   // 閉じたときのふた
    o.lidK = 0;
  }
  return o;
}
// 毎フレーム（06-render.js render から）
function monSync(u, o, show, dt) {
  if (!u.alive) { if (o.alive) { o.alive = false; o.g.visible = false; } return; }
  o.g.visible = show; if (!show) return;
  o.g.position.set(u.x, bodyBase(u), u.y);
  o.body.rotation.y = -u.ang;
  const hit = Math.max(0, 1 - (S.t - (u.hurtT ?? -9)) / 0.12);
  for (const m of o.flash) m.emissiveIntensity = hit * 0.55;
  const m = u.mon, sp = Math.hypot(u.vx || 0, u.vy || 0), mv = Math.min(1, sp / 2);
  const wind = m.st === 'wind' || m.st === 'swind' || m.st === 'hwind' || !!m.bite;   // 攻撃の前は目が強く光る
  o.eye.material.color.set(MONC.eye).multiplyScalar(wind ? 1.25 + 0.25 * Math.sin(S.t * 30) : 1);
  if (u.parts.head.lost) o.eye.visible = false;
  if (o.kind === 'mushi') {
    o.ph += dt * (3 + sp * 2.2);
    for (const L of o.legs) { const s = Math.sin(o.ph + L.k * Math.PI); L.p.rotation.y = s * 0.45 * mv; L.p.rotation.x = Math.max(0, s) * 0.25 * mv * Math.sign(L.p.position.z); }
    o.body.position.y = Math.abs(Math.sin(o.ph)) * 0.04 * mv;
  } else if (o.kind === 'kagi') {
    o.ph += dt * (2 + sp * 0.75);
    for (const L of o.legs) {
      const s = Math.sin(o.ph + L.k * Math.PI);
      L.p.rotation.z = u.air ? 0.7 : s * 0.55 * mv;
    }
    o.body.position.y = u.air ? 0 : Math.abs(Math.sin(o.ph)) * 0.08 * mv;
    const P = kagiPose(u);
    for (const sd of ['r', 'l']) {
      const A = o.arms[sd], lost = u.parts[sd + 'arm'].lost;
      for (const x of [A.up, A.fo, A.pad, A.hk]) x.visible = !lost;
      if (lost) continue;
      const T = KAGI_ARM[P[sd]].map(([f, s, h]) => MV(f, h, sd === 'r' ? s : -s));
      const k = Math.min(1, dt * (P[sd] === 'strike' ? 30 : P[sd] === 'raise' ? 9 : 12));
      A.cur.forEach((v, i) => v.lerp(T[i], k));
      if (P[sd] === 'idle' && !u.air) A.cur[2].y += Math.sin(o.ph + (sd === 'r' ? 0 : Math.PI)) * 0.012 * mv;   // ふだんは腕がぶらぶら
      monSeg(A.up, A.cur[0], A.cur[1], 0.13); monSeg(A.fo, A.cur[1], A.cur[2], 0.1);   // 細い腕
      A.pad.position.copy(A.cur[1]); A.pad.scale.set(0.22, 0.22, 0.22); A.pad.rotation.set(0.6, 0.4, 0.8);   // ひじのとがった板
      const d = new THREE.Vector3().subVectors(A.cur[2], A.cur[1]).normalize();
      A.hk.position.copy(A.cur[2]); A.hk.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      A.blade.rotation.y = sd === 'r' ? 0 : Math.PI;
    }
  } else if (o.kind === 'hane') {
    const fast = m.st === 'dive' || m.st === 'wind';
    o.ph += dt * (m.st === 'stun' ? 3 : fast ? 46 : 30);
    for (const W of o.wings) W.p.rotation.x = W.s * (m.st === 'stun' ? 0.9 : Math.sin(o.ph + (W.p.position.x < 0 ? 0.9 : 0)) * 0.7);
    const tilt = m.st === 'dive' ? -0.55 : m.st === 'wind' ? 0.35 : -Math.min(0.3, sp * 0.04);
    o.body.rotation.z += (tilt - o.body.rotation.z) * Math.min(1, dt * 8);
    o.body.position.y = m.st === 'stun' ? 0 : Math.sin(S.t * 3 + o.ph * 0.02) * 0.08;
  } else if (o.kind === 'hou') {
    o.ph += dt * (1.6 + sp * 0.9);
    for (const L of o.legs) { const s = Math.sin(o.ph + L.k * Math.PI); L.p.rotation.z = s * 0.3 * mv; L.p.position.y = 1.0 + Math.max(0, s) * 0.08 * mv; }
    const rc = Math.max(0, 1 - (S.t - (m.fireT ?? -9)) / 0.35);   // 撃ったときの反動
    o.gun.position.x = -0.05 - rc * 0.35; o.gun.rotation.z = rc * 0.12;
    const sq = m.st === 'swind' ? 0.18 : 0;   // 踏みつけの前に身をかがめる
    o.sq = (o.sq || 0) + (sq - (o.sq || 0)) * Math.min(1, dt * 10);
    o.body.position.y = -o.sq + Math.abs(Math.sin(o.ph)) * 0.03 * mv;
  } else if (o.kind === 'su') {
    const rc = Math.max(0, 1 - (S.t - (m.fireT ?? -9)) / 0.5), pk = Math.max(0, 1 - (S.t - (m.spawnT ?? -9)) / 0.8);
    const b = 1 + Math.sin(S.t * 1.7 + o.ph) * 0.04 + rc * 0.1 + pk * 0.08;
    o.sac.scale.set(1.55 * b, 1.3 * (2 - b), 1.55 * b);
  } else {
    const sp5 = kujiraSpine(u);
    for (let i = 0; i < 4; i++) {
      const S0 = sp5[i], S1 = sp5[i + 1], A = MV(S0[0], S0[1], 0), B = MV(S1[0], S1[1], 0), sg = o.segs[i];
      const d = new THREE.Vector3().subVectors(B, A), L = d.length();
      sg.g.position.copy(A).addScaledVector(d, 0.5); sg.g.scale.set(1, L, 1);
      sg.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.multiplyScalar(1 / L));
      sg.g.rotation.y += Math.sin(S.t * 1.3 + i) * 0.02;   // 息づかい
    }
    const [hf, hc] = sp5[4];
    o.head.position.set(hf, hc, 0);
    o.lidK += ((m.open ? 0 : 1) - o.lidK) * Math.min(1, dt * 9);
    const rr = 1.05 - 0.6 * o.lidK;   // 閉じると歯が中へ寄る
    for (const t of o.teeth) {
      t.m.position.set(0.55, Math.sin(t.a) * rr, Math.cos(t.a) * rr);
      t.m.rotation.set(t.a + Math.PI, 0, 0); t.m.rotateZ(-0.5 - 0.6 * o.lidK);   // 先を口の中心へ・少し前へ
    }
    o.lid.visible = o.lidK > 0.05; o.lid.scale.set(0.95 * o.lidK + 0.05, 1, 0.95 * o.lidK + 0.05);
  }
}
// 残響・影の人形のしるし（06-render.js が makeUnit のあとに呼ぶ）：足もとに琥珀の細い輪。影は輪がうすく、体も少し透ける
function bossAura(u, o) {
  const cl = !!u.clone;
  const m = new THREE.Mesh(new THREE.RingGeometry(cl ? 0.5 : 0.62, cl ? 0.56 : 0.72, 32), new THREE.MeshBasicMaterial({ color: MONC.eye, transparent: true, opacity: cl ? 0.35 : 0.7, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.05; o.g.add(m);
  if (cl) o.g.traverse(x => { if (x.isMesh && x !== m && x.material && !Array.isArray(x.material)) { x.material = x.material.clone(); x.material.transparent = true; x.material.opacity = 0.6; } });
}
// 名札の高さ（06-render.js syncMarks）
function monLblH(u) {
  const k = u.mon.kind;
  if (k === 'mushi') return 1.6;
  if (k === 'kagi') return 3.9;
  if (k === 'hane') return 1.3;
  if (k === 'hou') return 3.5;
  if (k === 'su') return 3.8;
  return Math.max(2, kujiraSpine(u)[4][1] + 2.8);
}
// ===== 敵性体の演出（06-render.js fxMake から。ほかの種類は null）=====
function monFx(f, g) {
  const ADD = THREE.AdditiveBlending;
  const basic = (c, o) => new THREE.MeshBasicMaterial(Object.assign({ color: c, transparent: true, depthWrite: false }, o || {}));
  const sprite = (x, y, z, c, s, add) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: V3.softTex, color: c, blending: add ? ADD : THREE.NormalBlending, depthWrite: false, transparent: true })); sp.position.set(x, y, z); sp.scale.setScalar(s); sp.userData.s = s; g.add(sp); return sp; };
  const dust = (n, x, z, r, c, up, size) => { const L = []; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, d = Math.random() * r; const s = sprite(x + Math.cos(a) * d, 0.3 + Math.random() * 0.5, z + Math.sin(a) * d, c, size * (0.7 + Math.random() * 0.6)); s.userData.v = [Math.cos(a) * (1 + Math.random() * 2), up * (0.5 + Math.random()), Math.sin(a) * (1 + Math.random() * 2)]; L.push(s); } return L; };
  const moveL = (L, dt, k, op) => { for (const s of L) { s.position.x += s.userData.v[0] * dt; s.position.y += s.userData.v[1] * dt; s.position.z += s.userData.v[2] * dt; s.userData.v[1] -= 3 * dt; s.scale.setScalar(s.userData.s * (1 + k * 0.8)); s.material.opacity = op * (1 - k); } };
  const night = S.tod === 'night', dc = night ? '#4e4a44' : '#a39582';
  const ring = (x, z, r0, c, add) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0 * 0.8, r0, 32), basic(c, { side: THREE.DoubleSide, blending: add ? ADD : THREE.NormalBlending })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.07, z); g.add(m); return m; };
  const ringAt = (x, h, z, r0, w, c, add, op) => { const m = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.01, r0 - w), r0, 40), basic(c, { side: THREE.DoubleSide, blending: add ? ADD : THREE.NormalBlending, opacity: op ?? 1 })); m.rotation.x = -Math.PI / 2; m.position.set(x, h, z); g.add(m); return m; };
  const discAt = (x, h, z, r, c, op) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 36), basic(c, { opacity: op, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.set(x, h, z); g.add(m); return m; };
  const ACID = '#a7a54e', DARK = '#1c1612';
  switch (f.k) {
    case 'mshot': { const s = sprite(f.x, f.big ? (f.z || 0) + 0.3 : 0.75, f.y, MONC.eye, f.big ? 2.6 : 1.0, true); const p = f.big ? dust(5, f.x, f.y, 0.6, dc, 3, 1.4) : []; if (f.big) p.forEach(q => { q.position.y += f.z || 0; }); return { g, life: f.big ? 0.6 : 0.15, up: (o, t, L, dt) => { s.material.opacity = Math.max(0, 1 - t / Math.min(L, 0.2)); moveL(p, dt, t / L, 0.6); } }; }
    case 'mmark': {   // 落ちる所の前ぶれ：外の輪＋中がだんだん満ちる。砲弾・岩は最後に上から落ちてくる
      const h = (f.z || 0) + 0.08, c = f.well ? MONC.eye : f.acid ? ACID : '#c0582e';
      const out = ringAt(f.x, h, f.y, f.r, 0.14, c, true, 0.9);
      const fill = discAt(f.x, h - 0.01, f.y, f.r, f.well ? DARK : c, 0.0);
      let rock = null, sx = 0, sz = 0;
      if (!f.well) {
        rock = new THREE.Mesh(monGeo().sph, f.acid ? basic(ACID, { opacity: 0.9 }) : toon(MONC.plate)); rock.scale.setScalar(f.acid ? 0.45 : 0.55); rock.visible = false; g.add(rock);
        const a = Math.atan2(f.y - (f.oy ?? f.y), f.x - (f.ox ?? f.x)); sx = -Math.cos(a) * 9; sz = -Math.sin(a) * 9;
      }
      return { g, life: f.life || 1, up: (o, t, L) => {
        const k = Math.min(1, t / L);
        fill.scale.setScalar(Math.max(0.01, k)); fill.material.opacity = (f.well ? 0.45 : 0.22) * (0.4 + 0.6 * k);
        out.material.opacity = 0.55 + 0.35 * Math.sin(t * (10 + k * 18));
        if (rock) { const q = 1 - (L - t) / 0.35; rock.visible = q > 0; if (q > 0) rock.position.set(f.x + sx * (1 - q), h + 22 * (1 - q * q), f.y + sz * (1 - q)); }
      } };
    }
    case 'macid': {   // 酸がはじける：黄土色のしぶきと、しばらく残る水たまり
      const h = (f.z || 0) + 0.06, pool = discAt(f.x, h, f.y, f.r * 0.9, ACID, 0.5), L = dust(10, f.x, f.y, f.r * 0.5, ACID, 4, 1.2);
      L.forEach(s => { s.position.y += f.z || 0; });
      return { g, life: 1.5, up: (o, t, Lf, dt) => { const k = t / Lf; moveL(L, dt, Math.min(1, k * 2), 0.8); pool.material.opacity = 0.5 * (1 - k); } };
    }
    case 'mring': {   // 地面をはしる衝撃の輪（踏みつけ・地ゆれ）
      const h = (f.z || 0) + 0.1, rg = ringAt(f.x, h, f.y, f.r, Math.max(0.5, f.r * 0.18), dc, false, 0.85), L = dust(Math.round(6 + f.r), f.x, f.y, f.r, dc, 2, 1.8);
      return { g, life: 0.6, up: (o, t, Lf, dt) => { const k = t / Lf; rg.scale.setScalar(0.35 + 0.65 * Math.sqrt(k)); rg.material.opacity = 0.85 * (1 - k); moveL(L, dt, k, 0.6); } };
    }
    case 'mspin': {   // 鉤腕の回転斬り：腰の高さに骨色の輪がまわる
      const arc = new THREE.Mesh(new THREE.RingGeometry(f.r * 0.6, f.r, 36, 1, 0, 4.4), basic('#f4ead6', { side: THREE.DoubleSide, blending: ADD }));
      arc.rotation.x = -Math.PI / 2; arc.position.set(f.x, (f.z || 0) + 2.2, f.y); g.add(arc);
      return { g, life: 0.45, up: (o, t, L) => { arc.rotation.z = t * 16; arc.material.opacity = 0.75 * (1 - t / L); } };
    }
    case 'bbeamch': {   // 穿光をためる：胸に光が集まり、ねらっている線がうすく見える（ロックすると線が太く濃くなる）
      const u = S.units.find(x => x.id === f.id); if (!u) return null;
      const core = sprite(u.x, u.z + 1.4, u.y, '#ffe2b0', 0.4, true);
      const lm = basic(MONC.eye, { blending: ADD, opacity: 0.25 }), line = new THREE.Mesh(monGeo().box, lm); g.add(line);
      return { g, life: f.ch || 0.9, up: (o, t, L) => {
        const B = u.alive && u.boss && u.boss.beam; if (!B) { core.visible = line.visible = false; return; }
        const k = t / L, lock = t >= BOSS.beam.lock, len = BOSS.beam.rng, kz = B.kz, ca = Math.cos(B.a), sa = Math.sin(B.a);
        const z0 = u.z + 1.4, l3 = Math.hypot(1, kz);
        core.position.set(u.x + ca * 0.5, z0, u.y + sa * 0.5); core.scale.setScalar(0.4 + k * 1.6);
        line.position.set(u.x + ca * len / 2, z0 + kz * len / 2, u.y + sa * len / 2);
        line.rotation.set(0, -B.a, Math.atan2(kz, 1)); line.scale.set(len * l3, lock ? 0.12 : 0.06, lock ? 0.12 : 0.06);
        lm.opacity = lock ? 0.6 + 0.3 * Math.sin(t * 40) : 0.3 + k * 0.3;
      } };
    }
    case 'bbeam': {   // 穿光：太い光の線がすぐ細くなって消える
      const z0 = (f.z || 0) + 1.4, ca = Math.cos(f.a), sa = Math.sin(f.a), kz = f.kz || 0, len = f.len, l3 = Math.hypot(1, kz);
      const mk = (c, w) => { const m = new THREE.Mesh(monGeo().box, basic(c, { blending: ADD })); m.position.set(f.x + ca * len / 2, z0 + kz * len / 2, f.y + sa * len / 2); m.rotation.set(0, -f.a, Math.atan2(kz, 1)); m.scale.set(len * l3, w, w); g.add(m); return m; };
      const core = mk('#fff4e0', 0.18), glow = mk(MONC.eye, 0.7), fl = sprite(f.x + ca * 0.6, z0, f.y + sa * 0.6, '#ffe2b0', 3, true);
      return { g, life: 0.45, up: (o, t, L) => { const k = t / L, e = Math.pow(1 - k, 1.6); core.material.opacity = e; glow.material.opacity = 0.45 * e; core.scale.y = core.scale.z = 0.18 * (1 - k * 0.7); glow.scale.y = glow.scale.z = 0.7 * (1 - k * 0.6); fl.material.opacity = Math.max(0, 1 - k * 3); } };
    }
    case 'bwell': {   // 重界：黒い円と琥珀のふち、まわりのちりが中へ吸いこまれる
      const h = (f.z || 0) + 0.07, pit = discAt(f.x, h, f.y, f.r, DARK, 0.4), rim = ringAt(f.x, h + 0.01, f.y, f.r, 0.12, MONC.eye, true, 0.7), L = [];
      for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, s = sprite(f.x + Math.cos(a) * f.r, h + 0.2 + Math.random() * 1.6, f.y + Math.sin(a) * f.r, i % 3 ? dc : MONC.eye, 0.35 + Math.random() * 0.3, i % 3 === 0); s.userData.a = a; s.userData.h = s.position.y; L.push(s); }
      return { g, life: 1.0, up: (o, t, Lf) => {
        const k = t / Lf, e = k < 0.15 ? k / 0.15 : k > 0.85 ? (1 - k) / 0.15 : 1;
        pit.material.opacity = 0.4 * e; rim.material.opacity = 0.7 * e;
        for (const s of L) { const d = f.r * (1 - k * 0.9), a = s.userData.a + k * 2.2; s.position.set(f.x + Math.cos(a) * d, s.userData.h - k * 0.6, f.y + Math.sin(a) * d); s.material.opacity = 0.8 * e; }
      } };
    }
    case 'bintro': {   // 残響の登場：高い光の柱が立って細くなり、地面に輪が2つ広がる。柱は遠くからも見える
      const z0 = f.z || 0, G = monGeo();
      const col = new THREE.Mesh(G.cyl, basic('#ffe2b0', { blending: ADD, opacity: 0.8 })); col.position.set(f.x, z0 + 30, f.y); col.scale.set(1.4, 60, 1.4); g.add(col);
      const glow = new THREE.Mesh(G.cyl, basic(MONC.eye, { blending: ADD, opacity: 0.35 })); glow.position.copy(col.position); glow.scale.set(3.2, 60, 3.2); g.add(glow);
      const r1 = ringAt(f.x, z0 + 0.08, f.y, 2, 0.35, MONC.eye, true, 0.9), r2 = ringAt(f.x, z0 + 0.08, f.y, 2, 0.2, '#ffe2b0', true, 0.7);
      const L = dust(18, f.x, f.y, 3, dc, 5, 2.4);
      return { g, life: 1.6, up: (o, t, Lf, dt) => {
        const k = t / Lf, e = Math.pow(1 - k, 1.4);
        col.scale.set(1.4 * e + 0.05, 60, 1.4 * e + 0.05); col.material.opacity = 0.8 * e; glow.scale.set(3.2 * e + 0.1, 60, 3.2 * e + 0.1); glow.material.opacity = 0.35 * e;
        r1.scale.setScalar(1 + k * 6); r1.material.opacity = 0.9 * (1 - k); r2.scale.setScalar(1 + Math.max(0, k - 0.2) * 9); r2.material.opacity = 0.7 * (1 - k);
        moveL(L, dt, k, 0.7);
      } };
    }
    case 'bblink': {   // 瞬斬の跳び・影：その場に人の高さの光の柱と、地面の輪
      const z0 = f.z || 0, col = new THREE.Mesh(monGeo().cyl, basic(f.arrive ? '#ffe2b0' : MONC.eye, { blending: ADD, opacity: 0.6 })); col.position.set(f.x, z0 + 1, f.y); col.scale.set(0.45, 2, 0.45); g.add(col);
      const rg = ringAt(f.x, z0 + 0.06, f.y, 1.2, 0.18, MONC.eye, true, 0.8), s = sprite(f.x, z0 + 1, f.y, MONC.eye, 2.4, true);
      return { g, life: 0.35, up: (o, t, L) => { const k = t / L; col.scale.set(0.45 * (1 - k), 2 * (f.arrive ? 0.4 + k : 1 + k * 0.5), 0.45 * (1 - k)); col.material.opacity = 0.6 * (1 - k); rg.scale.setScalar(f.arrive ? 0.3 + k * 1.4 : 1 - k * 0.7); rg.material.opacity = 0.8 * (1 - k); s.material.opacity = Math.max(0, 1 - k * 2.5); } };
    }
    case 'mbite': {   // かみつき：口の前に白い弧の光（大きいのは土ぼこりも）
      const r = f.big ? 6 : 1.2, x = f.x + Math.cos(f.a) * r, z = f.y + Math.sin(f.a) * r, h = f.big ? 4 : 0.8;
      const s = sprite(x, h, z, '#fff1dc', f.big ? 5 : 1.3, true);
      const L = f.big ? dust(10, x, z, 3, dc, 2, 2.6) : [];
      return { g, life: f.big ? 0.8 : 0.2, up: (o, t, Lf, dt) => { const k = t / Lf; s.material.opacity = Math.max(0, 1 - k * 3); s.scale.setScalar(s.userData.s * (1 + k)); moveL(L, dt, k, 0.7); } };
    }
    case 'mwind': {   // 攻撃の前ぶれ：目のあたりが光る
      const u = S.units.find(x => x.id === f.id); if (!u || !u.alive || u.under) return null;
      const P = monWeak(u), s = sprite(P.x, P.z - (f.z || 0), P.y, MONC.eye, f.big ? 4 : 1.6, true);
      return { g, life: f.big ? 0.9 : 0.42, up: (o, t, L) => { const k = t / L; s.material.opacity = 0.5 + 0.5 * Math.sin(k * 20); s.scale.setScalar(s.userData.s * (0.6 + k * 0.7)); } };
    }
    case 'mclaw': {   // 鎌のなぎ払い：前に骨色の弧
      const arc = new THREE.Mesh(new THREE.RingGeometry(2.4, 3.6, 28, 1, -1.15, 2.3), basic('#f4ead6', { side: THREE.DoubleSide, blending: ADD }));
      arc.rotation.x = -Math.PI / 2; arc.rotation.z = f.a; arc.position.set(f.x, 1.6, f.y); g.add(arc);
      return { g, life: 0.22, up: (o, t, L) => { arc.material.opacity = 0.8 * (1 - t / L); arc.scale.setScalar(1 + t / L * 0.15); } };
    }
    case 'mgrab': { const s = sprite(f.x, 2, f.y, '#fff1dc', 2.2, true); return { g, life: 0.25, up: (o, t, L) => { s.material.opacity = 1 - t / L; } }; }
    case 'mdig': {   // 地中を進む：土が盛り上がって、ひびの輪
      const L = dust(f.big ? 14 : 4, f.x, f.y, f.big ? 4 : 1.6, dc, f.big ? 3 : 1.2, f.big ? 3 : 1.6);
      const rg = ring(f.x, f.y, f.big ? 4 : 1.8, night ? '#3a342c' : '#6e5d49');
      return { g, life: f.big ? 1.2 : 0.7, up: (o, t, Lf, dt) => { const k = t / Lf; moveL(L, dt, k, 0.65); rg.scale.setScalar(1 + k * 0.5); rg.material.opacity = 0.7 * (1 - k); } };
    }
    case 'memerge': {   // 飛び出す：大きな土の柱と輪
      const L = dust(26, f.x, f.y, 6, dc, 7, 3.6), rg = ring(f.x, f.y, 8, night ? '#3a342c' : '#7a6a55');
      return { g, life: 1.6, up: (o, t, Lf, dt) => { const k = t / Lf; moveL(L, dt, k, 0.8); rg.scale.setScalar(0.4 + k * 1.2); rg.material.opacity = 0.8 * (1 - k); } };
    }
    case 'mgate': {   // 門：地面に黒い穴がひらいて、ふちが琥珀色に光る
      const r = f.big ? 3.2 : 1.8;
      const hole = new THREE.Mesh(new THREE.CircleGeometry(r, 28), basic('#0e0b09', { opacity: 0.9 })); hole.rotation.x = -Math.PI / 2; hole.position.set(f.x, 0.06, f.y); g.add(hole);
      const rim = ring(f.x, f.y, r * 1.08, MONC.eye, true);
      const s = sprite(f.x, 1.2, f.y, MONC.eye, r * 2.2, true);
      return { g, life: 1.5, up: (o, t, L) => { const k = t / L, e = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85; hole.scale.setScalar(Math.max(0.01, e)); rim.scale.setScalar(Math.max(0.01, e)); rim.material.opacity = e; hole.material.opacity = 0.9 * e; s.material.opacity = 0.6 * e; } };
    }
    case 'mdie': {   // 倒れる：体のかけら（骨色と錆色）が飛び散り、目の光が消える
      const n = f.kind === 'kujira' ? 30 : f.kind === 'kagi' ? 16 : 9, sz = f.kind === 'kujira' ? 1.0 : f.kind === 'kagi' ? 0.45 : 0.25, h = f.kind === 'kujira' ? 5 : f.kind === 'kagi' ? 2.2 : 0.7;
      const G = monGeo(), mats = [toon(MONC.plate), toon(MONC.hide), toon(MONC.bone)], L = [];
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(G.box, mats[i % 3]), a = Math.random() * 6.283, v = 3 + Math.random() * 6;
        m.position.set(f.x + (Math.random() - 0.5) * sz * 2, h * (0.4 + Math.random() * 0.8), f.y + (Math.random() - 0.5) * sz * 2);
        m.scale.set(sz * (0.5 + Math.random()), sz * (0.3 + Math.random() * 0.6), sz * (0.5 + Math.random()));
        m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        m.userData.v = [Math.cos(a) * v, 4 + Math.random() * 6, Math.sin(a) * v]; m.userData.w = (Math.random() - 0.5) * 12;
        g.add(m); L.push(m);
      }
      const s = sprite(f.x, h, f.y, MONC.eye, sz * 9, true);
      return { g, life: 1.6, up: (o, t, Lf, dt) => {
        for (const m of L) { m.userData.v[1] -= 20 * dt; m.position.x += m.userData.v[0] * dt; m.position.z += m.userData.v[2] * dt; m.position.y = Math.max(sz * 0.2, m.position.y + m.userData.v[1] * dt); if (m.position.y <= sz * 0.2) { m.userData.v[0] *= 0.9; m.userData.v[2] *= 0.9; } else m.rotation.x += m.userData.w * dt; }
        s.material.opacity = Math.max(0, 1 - t / 0.35);
        if (t > Lf - 0.4) for (const m of L) m.scale.multiplyScalar(0.9);
      } };
    }
  }
  return null;
}
