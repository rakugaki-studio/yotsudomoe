'use strict';
// ===== モード：部隊戦（squad）・1対1（duel）・練習（practice）=====
// 1対1：自分と相手1人。先に o.duel.need 本とった方の勝ち。1本ごとに同じ街（同じ seed）で置きなおす。
//        時間切れは、エーテルの残り（割合）が多い方がその本をとる
// 練習：自分ひとりと「的」。的は離脱しても少しして立ちなおす。時間制限なし（一時停止からやめる）
const MODE_JP = { squad: '部隊戦', duel: '1対1', practice: '練習' };
const DUMMY_JP = { stand: '立ったまま', walk: '歩く', fight: '撃ち返す' };
// 1対1の場所は DUEL_ARENA（下）
const PRAC_RESPAWN = 2.5;      // 練習で離脱してから立ちなおすまでの秒

// 試合の設定をモードに合わせる（newMatch の前に）
function modeOpts(o) {
  if (o.mode === 'duel') { o.teams = 2; o.size = 1; }
  if (o.mode === 'practice') { o.teams = 2; o.size = 1; o.dur = 1e9; }
  if (o.mode === 'monster') { o.teams = 2; o.size = 4; o.dur = 1e9; o.mwave = o.mwave === 3 ? 3 : 5; }   // 討伐：自分＋NPC 3人。敵性体（部隊1）は波で出る（05c-monster.js）
  return o;
}

// ===== 練習の的 =====
function makeDummy(i, kind) {
  const u = new Unit(1, '的' + (i + 1), 'gunner', ['juu', null, null, null], [null, null, null, null], 100);
  u.dummy = { kind: kind || 'stand', hx: 0, hy: 0, dir: 0, sgn: 1, flipT: -9, seeT: -1 };
  return u;
}
// 的を自分のまわりに置く。なるべく自分から見える所に（距離はばらばら）
function placeDummy(u) {
  const P = S.player || S.units[0];
  let best = null;
  for (let k = 0; k < 120; k++) {
    const d = 12 + Math.random() * 70, a = Math.random() * 6.283, x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d;
    if (x < 6 || y < 6 || x > C.MAP - 6 || y > C.MAP - 6 || circleHits(x, y, 1.2) || inWater(x, y)) continue;
    if (S.units.some(o => o !== u && o.alive && o.dummy && Math.hypot(o.x - x, o.y - y) < 5)) continue;
    best = { x, y };
    if (rayFree(P.x, P.y, x, y, P.z + 1.5, 1.5)) break;   // 見える所が見つかればそこ
  }
  if (!best) best = freePoint(P.x + 15, P.y);
  u.x = best.x; u.y = best.y; u.z = 0;
  const D = u.dummy; D.hx = u.x; D.hy = u.y; D.dir = Math.random() * 6.283; D.sgn = 1;
  u.ang = Math.atan2(P.y - u.y, P.x - u.x);
}
// 練習の自分の場所：見通しのいい広い所（8方向の見通しの合計がいちばん長い所）
function pracSpawn() {
  const P = S.player;
  if (P) {
    let best = null, bs = -1;
    for (let k = 0; k < 80; k++) {
      const x = 40 + Math.random() * (C.MAP - 80), y = 40 + Math.random() * (C.MAP - 80);
      if (circleHits(x, y, 1.5) || inWater(x, y)) continue;
      let sc = 0;
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, h = rayCast(x, y, Math.cos(a), Math.sin(a), 80, 1.5, 0); sc += h ? h.d : 80; }
      if (sc > bs) { bs = sc; best = { x, y }; }
    }
    if (best) { P.x = best.x; P.y = best.y; }
    S.prac.hx = P.x; S.prac.hy = P.y;
  }
  for (const u of S.units) if (u.dummy) placeDummy(u);
}
// 的の動き：立ったまま／行ったり来たり歩く／自分を見つけたら撃ち返す（その場から動かない）
function dummyUpdate(u, dt) {
  const D = u.dummy, P = S.player;
  u.mvx = u.mvy = 0;
  if (D.kind === 'walk') {
    const along = (u.x - D.hx) * Math.cos(D.dir) + (u.y - D.hy) * Math.sin(D.dir);
    if (along > 8) D.sgn = -1; else if (along < -8) D.sgn = 1;
    if (Math.hypot(u.vx, u.vy) < 0.6 && S.t - D.flipT > 0.8) { D.sgn = -D.sgn; D.flipT = S.t; }   // ぶつかったら引き返す
    u.mvx = Math.cos(D.dir) * D.sgn; u.mvy = Math.sin(D.dir) * D.sgn;
    u.ang = Math.atan2(u.mvy, u.mvx);
  }
  const see = P && P.alive && S.teams[u.team].seen.has(P);
  if (!see) { D.seeT = -1; return; }
  if (D.seeT < 0) D.seeT = S.t;
  if (D.kind === 'walk') return;
  u.ang = Math.atan2(P.y - u.y, P.x - u.x);
  const d = Math.hypot(P.x - u.x, P.y - u.y);
  if (D.kind === 'fight' && u.cd.m <= 0 && S.t - D.seeT > 0.8 && d < 55) {
    const err = 0.8 + d * 0.05;
    useGear(u, 'm', P.x + gauss() * err, P.y + gauss() * err, false);
  }
}
// 離脱した人を立ちなおらせる（練習）
function reviveUnit(u) {
  for (const p of PARTS) Object.assign(u.parts[p], { hp: PART_HP[p], max: PART_HP[p], lost: false, wound: 0 });
  Object.assign(u, { alive: true, comp: null, lock: null, tr: u.maxT, weights: 0, slowT: 0, leak: 0, z: 0, vz: 0, vx: 0, vy: 0, air: false, dash: null, killer: null, outWhy: '', indirect: false,
    shv: 1, shBreak: 0, gv: 1, lastHit: null, lastHitT: -99, route: [] });
  u.markT = u.markT.map(() => -99);
  if (u.act.m < 0) { const w = mainWeapons(u)[0]; if (w) activate(u, 'm', u.slots.m.indexOf(w)); }
  addFx({ k: 'tele', x: u.x, y: u.y, z: 0, c: TEAMS[u.team].col, arrive: true });
}
function pracTick() {
  const PR = S.prac;
  for (const u of S.units) {
    if (u.alive) { if (u.isPlayer && PR.inf) u.tr = u.maxT; continue; }
    if (S.t - u.outT < PRAC_RESPAWN) continue;
    if (u.isPlayer) { u.x = PR.hx; u.y = PR.hy; reviveUnit(u); toast('立ちなおった'); }
    else { placeDummy(u); reviveUnit(u); }
  }
}
function pracReplace() { for (const u of S.units) if (u.dummy) { placeDummy(u); if (!u.alive) reviveUnit(u); } }
function pracResetStats() { Object.assign(S.prac, { dmg: 0, fired: 0, hits: 0, kills: 0, t0: S.t }); if (S.player) S.player.kills = 0; }

// ===== 1対1 =====
// 1対1は街の中のせまい囲い（DUEL_ARENA m 四方）だけで戦う。囲いの外のマスは「地図の外」にする
// （歩けない・弾も視線も通らない・経路も通らない）。囲いの場所は1本目に決めて、次の本も同じ所
const DUEL_ARENA = 56;
function duelArena() {
  const o = S.opts, D = o.duel || o, n = Math.round(DUEL_ARENA / CS);
  if (!D.arena) {
    let best = null, bs = -1e9;
    for (let k = 0; k < 500; k++) {
      const cx = 3 + Math.floor(Math.random() * (N - n - 6)), cy = 3 + Math.floor(Math.random() * (N - n - 6));
      let open = 0, water = 0, first = -1;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = cidx(cx + i, cy + j); if (!M.grid[c]) { open++; if (M.water[c]) water++; if (first < 0) first = c; } }
      const fo = open / (n * n);
      if (fo < 0.5 || fo > 0.88 || water > n * n * 0.12 || first < 0) continue;
      // 空いたマスがひとつながりか（囲いの中で行けない所がない）
      const seen = new Set([first]), st = [first];
      while (st.length) { const c = st.pop(), x = c % N, y = (c - x) / N;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = x + dx, b = y + dy; if (a < cx || b < cy || a >= cx + n || b >= cy + n) continue; const q = cidx(a, b); if (!M.grid[q] && !seen.has(q)) { seen.add(q); st.push(q); } } }
      if (seen.size < open * 0.92) continue;
      const sc = -Math.abs(fo - 0.7) * 10 + Math.random();   // 物かげがほどよくある所
      if (sc > bs) { bs = sc; best = { cx, cy, n }; }
    }
    D.arena = best || { cx: Math.floor((N - n) / 2), cy: Math.floor((N - n) / 2), n };
  }
  duelApplyArena(D.arena);
}
// 決まった囲い A を今の街にあてはめる（オンラインの参加者は開始の合図の囲いで）
function duelApplyArena(A) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (x < A.cx || y < A.cy || x >= A.cx + A.n || y >= A.cy + A.n) M.grid[cidx(x, y)] = OOB;
  M.drums = M.drums.filter(d => inArena(d.x, d.y, 0)); M.pads = (M.pads || []).filter(p => inArena(p.x, p.y, 0));
  S.arena = { x0: A.cx * CS, y0: A.cy * CS, x1: (A.cx + A.n) * CS, y1: (A.cy + A.n) * CS };
}
function inArena(x, y, m) { const A = S.opts.duel ? S.opts.duel.arena : S.opts.arena; if (!A) return true; return x >= A.cx * CS + m && y >= A.cy * CS + m && x <= (A.cx + A.n) * CS - m && y <= (A.cy + A.n) * CS - m; }
// AIの行き先が囲いの外なら、囲いの中のいちばん近い通れる所へ
function arenaGoal(u) {
  const ai = u.ai, g = ai && ai.goal; if (!g || g === ai._ag) return;
  const A = S.arena;
  if (g.x < A.x0 + 3 || g.y < A.y0 + 3 || g.x > A.x1 - 3 || g.y > A.y1 - 3 || cellAt(g.x, g.y)) {
    const p = freePoint(clamp(g.x, A.x0 + 3, A.x1 - 3), clamp(g.y, A.y0 + 3, A.y1 - 3));
    ai.goal = p && inArena(p.x, p.y, 1) ? p : { x: (A.x0 + A.x1) / 2, y: (A.y0 + A.y1) / 2 };
    if (ai.hide === g) ai.hide = ai.goal;
  }
  ai._ag = ai.goal;
}
// 出だし：囲いの向かいあった角（約50m はなれる）
function duelSpawn() {
  duelArena();
  const [a, b] = S.units, A = S.arena, flip = Math.random() < 0.5;
  const corner = (fx, fy) => {
    for (let k = 0; k < 200; k++) {
      const r = 4 + k * 0.08, x = (fx ? A.x1 - 6 : A.x0 + 6) + (Math.random() - 0.5) * r, y = (fy ? A.y1 - 6 : A.y0 + 6) + (Math.random() - 0.5) * r;
      if (inArena(x, y, 2) && !circleHits(x, y, 1.5) && !inWater(x, y)) return { x, y };
    }
    return freePoint((A.x0 + A.x1) / 2, (A.y0 + A.y1) / 2);
  };
  const p = corner(false, flip), q = corner(true, !flip);
  a.x = p.x; a.y = p.y; b.x = q.x; b.y = q.y;
  a.ang = Math.atan2(b.y - a.y, b.x - a.x); b.ang = a.ang + Math.PI;
}
// 40秒だれも撃ち合わないと、10秒ごとにおたがいの位置が2秒だけレーダーに出る（外套を着ていても）
function duelTick() {
  const fT = S.fight['0-1'] || 0, pT = S.duelPingT || 0;
  if (pT > fT ? S.t - pT < 10 : S.t - fT < 40) return;
  S.duelPingT = S.t;
  for (const u of S.units) if (u.alive) u.markT[1 - u.team] = S.t + 2;
  opMsg('位置の知らせ：しばらく撃ち合いがないので、相手の位置がレーダーに出た', 'warn', 'dping', 30);
}
// 1本が終わったとき：どちらがとったか
function duelEnd() {
  const D = S.opts.duel, a = S.units.find(u => u.team === 0), b = S.units.find(u => u.team === 1);
  let w = -1, why;
  if (a.alive && !b.alive) { w = 0; why = b.outWhy; }
  else if (b.alive && !a.alive) { w = 1; why = a.outWhy; }
  else if (a.alive && b.alive) {
    const ra = a.tr / a.maxT, rb = b.tr / b.maxT;
    why = `時間切れ（エーテルの残り ${Math.round(ra * 100)}% 対 ${Math.round(rb * 100)}%）`;
    if (Math.abs(ra - rb) >= 0.005) w = ra > rb ? 0 : 1;
  } else why = '相打ち';
  if (w >= 0) D.win[w]++;
  D.last = { w, why, t: S.t };
  D.log.push(w);
  D.done = D.win[0] >= D.need || D.win[1] >= D.need;
  S.endWhy = w < 0 ? '引き分け' : duelName(w) + 'が1本';
}
// 次の本へ：同じ街・同じ相手で置きなおす
function duelNext() {
  const o = S.opts; o.duel.round++;
  return o;
}
function duelName(t) {
  const u = S.units.find(x => x.team === t);
  return u ? (u.isPlayer ? 'あなた' : u.name) : TEAMS[t].nm;
}
