'use strict';
// ===== 試合の進行：配置・索敵・更新・得点 =====
let S = null;
const STEP = 1 / 60;

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function pickR(a) { return a[Math.floor(Math.random() * a.length)]; }

// o: {teams, size, dur, tod, weather, player:{role,m,s}|null, seed}
function newMatch(o) {
  UID = 0;
  const stage = o.stage || 'town';
  genMap(o.seed || ((Math.random() * 1e9) | 0), stage);
  S = { t: 0, dur: o.dur, tod: o.tod, weather: o.weather, stage, units: [], bullets: [], fx: [], wires: [], prints: [], log: [], teams: [],
    traps: [], smoke: [], dark: false, darkT: 0, darkBy: -1, panelGoer: null,
    fight: {}, hot: [], over: false, endT: 0, endWhy: '', speed: 1, paused: false, percT: 0, player: null, opts: o,
    viewTeam: 0, omni: !o.player, said: {}, warned: {}, mode: o.mode || 'squad' };
  if (S.mode === 'practice') S.prac = { kind: o.dummy || 'stand', n: o.dn || 6, inf: !!o.inf, dmg: 0, fired: 0, hits: 0, t0: 0, hx: 0, hy: 0 };
  const pool = shuffle(NAMES.slice());
  for (let t = 0; t < o.teams; t++) {
    S.teams.push({ id: t, kp: 0, sp: 0, intel: new Map(), seen: new Set(), radar: new Set(), rally: null, nvT: 1e9, nv: false, nvAnn: false });
    if (S.mode === 'practice' && t === 1) { for (let i = 0; i < S.prac.n; i++) S.units.push(makeDummy(i, S.prac.kind)); continue; }   // 練習の的
    let comp = t === 0 && o.force ? Array(o.size).fill(o.force) : pickR(COMPS).slice();
    while (comp.length < o.size) comp.push(pickR(ROLE_ORDER));
    comp = shuffle(comp.slice(0, o.size));
    if (S.mode === 'duel' && t === 1 && o.foe) comp = [o.foe];   // 1対1の相手の役割
    for (let i = 0; i < o.size; i++) {
      const me = t === 0 && i === 0 && o.player;
      const role = me ? o.player.role : comp[i];
      const R_ = ROLES[role].tr;
      const maxT = Math.round(R_[0] + (me ? 0.6 : Math.random()) * (R_[1] - R_[0]));
      const nm = me ? 'あなた' : S.mode === 'duel' && t === 1 && o.foeName ? o.foeName : pool.pop();
      const u = new Unit(t, nm, role, me ? o.player.m : ROLES[role].m, me ? o.player.s : ROLES[role].s, maxT);
      if (me) { u.isPlayer = true; S.player = u; } else aiInit(u);
      S.units.push(u);
    }
  }
  if (S.mode === 'duel') duelSpawn(); else if (S.mode === 'practice') pracSpawn(); else spawnAll();
  for (const u of S.units) {
    const w = mainWeapons(u)[0];
    if (w) activate(u, 'm', u.slots.m.indexOf(w));
    let s = idxOf(u, 's', ['gaitou']); if (s < 0) s = idxOf(u, 's', ['shield']);
    if (s >= 0) activate(u, 's', s);
    u.tr = u.maxT;
    if (u.ai) { u.ai.lp = { x: u.x, y: u.y }; }
  }
  if (S.mode === 'duel') { const e = S.units.find(u => u.team === 1); opMsg(`1対1・第${o.duel ? o.duel.round : 1}本。相手は${ROLES[e.role].nm}（${e.name}）。せまい囲いの向かいの角にいる`, 'info'); }
  else if (S.mode === 'practice') opMsg(`練習：的が${S.prac.n}体（${DUMMY_JP[S.prac.kind]}）。離脱した的は少しして立ちなおる。P で一時停止・やめる`, 'info');
  else opMsg('転送完了。各隊員はばらばらの位置にいる。まず味方と合流を', 'info');
  if (M.mall && S.mode !== 'practice') {
    opMsg('まん中の商業施設の' + gridName(M.mall.panel.x, M.mall.panel.y) + 'に配電盤がある。落とすと施設の中が真っ暗になる', 'info');
    // 配電盤をねらう隊員（いないこともある）
    const cand = S.units.filter(u => !u.isPlayer && !u.dummy && u.style !== 'snipe');
    if (cand.length && Math.random() < 0.85) S.panelGoer = pickR(cand);
  }
}
// 配電盤を落とす：施設の照明が消える。落とした部隊はすぐ暗視、ほかは切りかえに10秒ほど
function tripPanel(u) {
  if (S.dark) return;
  S.dark = true; S.darkT = S.t; S.darkBy = u.team;
  if (typeof sndEv === 'function') sndEv('power', M.mall.panel.x, M.mall.panel.y, 1, { far: true });
  for (const T of S.teams) T.nvT = T.id === u.team ? S.t : S.t + 9 + Math.random() * 4;
  const v = S.viewTeam;
  if (u.team === v && !S.omni) opMsg('配電盤を落とした。こちらは暗視に切りかえ済み', 'good');
  else opMsg('施設の照明が落ちた！ 暗視に切りかえるまで約10秒', S.omni ? 'info' : 'bad');
  if (u.isPlayer) toast('配電盤を落とした');
  if (typeof cast === 'function') cast('dark', { t: TEAMS[u.team].nm }, true, 0);
  if (typeof banner === 'function') banner(`<i style="background:${TEAMS[u.team].col}"></i><b>商業施設</b><span>停電</span><em>${TEAMS[u.team].nm}が配電盤を落とした</em>`, '#d9a441');
}
// ランダム転送：全員ばらばらに置く
// 敵どうしはなるべく遠く（目に見える距離の外）、見通しのきかない所に。味方どうしもくっつけすぎない
const SPAWN_ENEMY = 100, SPAWN_ALLY = 80;
function spawnAll() {
  const placed = [], order = S.units.slice().sort(() => Math.random() - 0.5);
  for (const u of order) {
    let best = null, bs = -1e9;
    for (let tries = 0; tries < 260; tries++) {
      const x = 10 + Math.random() * (C.MAP - 20), y = 10 + Math.random() * (C.MAP - 20);
      if (circleHits(x, y, 1.5) || inWater(x, y)) continue;
      let de = 1e9, da = 1e9, seen = 0;
      for (const p of placed) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (p.team === u.team) da = Math.min(da, d);
        else { de = Math.min(de, d); if (d < 120 && rayFree(x, y, p.x, p.y, 1.5, 1.5)) seen++; }
      }
      // 点数：敵との距離（110mまでは強く）・見通し・味方との距離
      const sc = Math.min(de, SPAWN_ENEMY) * 3 + Math.min(de, 200) * 0.3 - seen * 120 + Math.min(da, SPAWN_ALLY) * 1.6 + Math.random() * 4;
      if (sc > bs) { bs = sc; best = { x, y }; }
    }
    if (!best) best = freePoint(C.MAP / 2, C.MAP / 2);
    u.x = best.x; u.y = best.y; u.ang = Math.random() * 6.28; placed.push(u);
  }
}

// ===== 索敵：レーダーと目を分けて考える =====
function visRange() { return C.VIS[S.tod] * (S.weather === 'rain' ? C.RAIN : 1); }
function visibleTo(team, u) { return u.team === team || S.teams[team].seen.has(u); }
// 見える距離：商業施設の中は照明しだい（停電したら暗視があるかどうか）
function visBetween(T, m, e, vr0) {
  if (M.mall) {
    const a = inMall(m.x, m.y), b = inMall(e.x, e.y);
    if (S.dark && (a || b)) return T.nv ? C.NV_VIS : C.DARK_VIS;
    if (a && b) return C.MALL_VIS;
  }
  return vr0;
}
function perceive() {
  const vr0 = visRange();
  for (const T of S.teams) {
    T.seen.clear(); T.radar.clear();
    T.nv = S.dark && S.t >= T.nvT;
    const mem = S.units.filter(u => u.alive && u.team === T.id);
    if (!mem.length) continue;
    for (const e of S.units) {
      if (!e.alive || e.team === T.id) continue;
      let seen = false, rad = false, md = 1e9;
      const hidden = e.has('gaitou') && e.ping <= 0;
      const inv = e.has('toumei');
      const fl = e.flash > 0 && (S.tod !== 'day' || (S.dark && inMall(e.x, e.y))) ? 2.2 : 1;   // 暗いところの銃口の光
      for (const m of mem) {
        const d = Math.hypot(e.x - m.x, e.y - m.y);
        if (d < md) md = d;
        if (!rad && !hidden && d <= C.RADAR) rad = true;
        if (!seen && d <= visBetween(T, m, e, vr0) * fl && (!inv || d < 5) && los(m, e) && (d < 4 || !smokeBlocks(m.x, m.y, e.x, e.y))) seen = true;
      }
      if (e.ping > 0 && md <= C.RADAR * 1.3) rad = true;   // 発砲・斬撃の反応
      if (S.t - e.loudT < 1) rad = true;                   // 重銃の音はどこでも聞こえる
      if (e.markT[T.id] > S.t) rad = true;                 // 標識弾の目印
      if (seen) T.seen.add(e);
      if (rad) T.radar.add(e);
      let inf = T.intel.get(e.id);
      if (seen || rad) {
        if (!inf) { inf = { u: e }; T.intel.set(e.id, inf); }
        inf.x = e.x; inf.y = e.y; inf.t = S.t; inf.trace = false;
        if (rad) inf.radT = S.t;
        if (seen) {
          const first = !inf.seenT; inf.seenT = S.t;
          inf.tr = Math.round(e.tr / e.maxT * 10) / 10;   // オペレーターの推定（1割きざみ）
          inf.lost = PARTS.filter(p => e.parts[p].lost).length;
          inf.gears = [e.gear('m'), e.gear('s')].filter(Boolean);
          inf.snipe = e.slots.m.some(g => g && GEARS[g].type === 'snipe');
          if (first && T.id === S.viewTeam && !S.omni && S.mode !== 'practice') opMsg(TEAMS[e.team].nm + ' ' + e.name + 'を視認：' + (inf.gears.map(g => GEARS[g].nm).join('・') || '武器なし') + '（' + gridName(e.x, e.y) + '）', 'warn');
        }
      } else if (S.weather === 'snow' && e.lastPrint && S.t - e.lastPrint.t < 20) {   // 雪の足あと
        const p = e.lastPrint;
        for (const m of mem) {
          if (Math.hypot(p.x - m.x, p.y - m.y) <= vr0 && rayFree(m.x, m.y, p.x, p.y)) {
            if (!inf) { inf = { u: e }; T.intel.set(e.id, inf); }
            if (S.t - (inf.t || -99) > 1) { inf.x = p.x; inf.y = p.y; inf.t = S.t - 2; inf.trace = true; }
            break;
          }
        }
      }
    }
  }
}

// ===== オペレーター =====
function opMsg(txt, kind, key, cool) {
  if (!S) return;
  if (key) { if (S.t - (S.said[key] ?? -99) < (cool || 10)) return; S.said[key] = S.t; }
  S.log.push({ t: S.t, txt, kind: kind || 'info' });
  if (typeof sndOp === 'function') sndOp(kind || 'info');
  if (S.log.length > 80) S.log.shift();
}
function onCloakOff(u) {
  if (!S || u.team === S.viewTeam || !u.alive) return;
  u.cloakOffT = S.t;
  if (S.units.some(m => m.alive && m.team === S.viewTeam && Math.hypot(m.x - u.x, m.y - u.y) <= C.RADAR))
    opMsg(TEAMS[u.team].nm + 'の反応が出現。外套を解いた＝攻撃に移る（' + gridName(u.x, u.y) + '）', 'warn', 'cl' + u.team, 15);
  if (typeof cast === 'function' && S.units.some(m => m.alive && m.team !== u.team && Math.hypot(m.x - u.x, m.y - u.y) <= C.RADAR)) cast('cloak', { t: TEAMS[u.team].nm }, false, 40);
}
function opLoud(u) {
  if (u.team !== S.viewTeam) opMsg('重銃の発砲音（' + gridName(u.x, u.y) + '）', 'warn', 'loud' + u.id, 8);
  if (typeof cast === 'function') cast('loud', { t: TEAMS[u.team].nm }, false, 45);
}
function fmtT(s) { s = Math.max(0, Math.ceil(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }

// ===== 1人ぶんの更新 =====
function updUnit(u, dt) {
  if (!u.alive) return;
  u.cd.m = Math.max(0, u.cd.m - dt); u.cd.s = Math.max(0, u.cd.s - dt); u.cd.dash = Math.max(0, u.cd.dash - dt);
  u.ping = Math.max(0, u.ping - dt); u.flash = Math.max(0, u.flash - dt); u.slowT = Math.max(0, u.slowT - dt);
  u.shBreak = Math.max(0, u.shBreak - dt); u.wireCD = Math.max(0, u.wireCD - dt);
  if (S.t - u.shHitT > 0.8) u.shv = Math.min(1, u.shv + 0.3 * dt);
  if (S.t - u.atkT > 0.6) u.gv = Math.min(1, u.gv + 0.25 * dt);
  // ギアの維持と漏出でエーテルが減る
  let drain = 0;
  if (u.has('gaitou')) drain += GEARS.gaitou.drain;
  if (u.has('toumei')) drain += GEARS.toumei.drain;
  const si = shieldInfo(u); if (si) drain += si.full ? 0.12 : 0.03;
  u.leak = calcLeak(u);
  u.tr -= (drain + u.leak) * dt;
  if (u.tr <= 0) { bailout(u, null, u.leak > drain ? 'エーテル切れ（漏出）' : 'エーテル切れ'); return; }

  if (u.comp) compTick(u, dt);   // 合成弾を合成中
  if (S.arena && u.ai) arenaGoal(u);   // 1対1：行き先は囲いの中
  if (u.isPlayer) playerControl(u, dt); else if (u.frozen) { u.vx = u.vy = 0; } else if (u.dummy) dummyUpdate(u, dt); else aiUpdate(u, dt);   // frozen：確認用（?show）で動かない
  if (!u.alive) return;

  const ox = u.x, oy = u.y;
  if (u.dash && u.weights < 3) {
    moveUnit(u, u.dash.vx * dt, u.dash.vy * dt);
    u.dash.t -= dt; if (u.dash.t <= 0) u.dash = null;
    u.vx = (u.x - ox) / dt; u.vy = (u.y - oy) / dt;
  } else {
    u.dash = null;
    let sp = speedOf(u);
    if (!u.air && u.z < 0.1 && M.rub[cidx(clamp(Math.floor(u.x / CS), 0, N - 1), clamp(Math.floor(u.y / CS), 0, N - 1))]) sp *= 0.65;
    if (!u.air && u.z < 0.1 && inWater(u.x, u.y)) sp *= 0.5;   // 運河の中は水をかきわけて進む
    const k = Math.min(1, dt * (u.air ? 2.2 : 12));   // 空中は勢いが残る
    const cur = Math.hypot(u.vx, u.vy);
    if (u.air && cur > sp * 1.05) {   // 跳板・跳躍台・棚で飛んでいる：勢いを残したまま、移動キーで向きだけ曲げる
      const drag = 1 - Math.min(1, dt * 0.35);
      u.vx += u.mvx * sp * dt * 2.5; u.vy += u.mvy * sp * dt * 2.5;
      const n = Math.hypot(u.vx, u.vy), m = cur * drag / Math.max(n, 1e-6); if (n > cur * drag) { u.vx *= m; u.vy *= m; }
    }
    else if (u.air && !(u.mvx || u.mvy)) { u.vx -= u.vx * Math.min(1, dt * 0.8); u.vy -= u.vy * Math.min(1, dt * 0.8); }
    else { u.vx += (u.mvx * sp - u.vx) * k; u.vy += (u.mvy * sp - u.vy) * k; }
    moveUnit(u, u.vx * dt, u.vy * dt);
  }
  updHeight(u, dt);
  featUnit(u);   // 跳躍台
  // 糸
  if (u.wireCD <= 0) for (const w of S.wires) {
    if (w.team === u.team || u.z > 2.2) continue;   // 糸より高く跳んでいればかからない
    if (segDist(u.x, u.y, w.x1, w.y1, w.x2, w.y2) < 1.1) {
      u.slowT = Math.max(u.slowT, GEARS.ito.snare); u.wireCD = GEARS.ito.snare + GEARS.ito.re; u.dash = null;
      if (u.isPlayer) toast('糸にかかった');
      else if (w.team === S.viewTeam) opMsg(TEAMS[u.team].nm + ' ' + u.name + 'が糸にかかった', 'good', 'w' + u.id, 6);
      break;
    }
  }
  // 雪の足あと
  if (S.weather === 'snow') {
    u.pd += Math.hypot(u.x - ox, u.y - oy);
    if (u.pd > 1.8) { u.pd = 0; const p = { x: u.x, y: u.y, a: Math.atan2(u.vy, u.vx), t: S.t, team: u.team, side: (u.lastPrint && u.lastPrint.side) ? 0 : 1 }; S.prints.push(p); u.lastPrint = p; }
  }
}
function moveUnit(u, dx, dy) {
  const z = u.z || 0;
  if (!circleHits(u.x + dx, u.y, u.r, z)) u.x += dx; else u.vx *= 0.3;
  if (!circleHits(u.x, u.y + dy, u.r, z)) u.y += dy; else u.vy *= 0.3;
}
// 高さ：重力で落ち、足もとの物（地面・屋根・コンテナ）に着地する
function updHeight(u, dt) {
  const g = groundAt(u.x, u.y, u.r, u.z);
  if (u.vz > 0 || u.z > g + 0.02) {
    u.air = true;
    u.vz -= C.GRAV * dt; u.z += u.vz * dt;
    if (M.mall && inMall(u.x, u.y)) { const top = C.CEIL - 2; if (u.z > top) { u.z = top; if (u.vz > 0) u.vz = 0; } }   // 施設の中は天井まで
    if (u.z <= g) {
      if (u.vz < -14 && typeof addFx === 'function') addFx({ k: 'land', x: u.x, y: u.y, z: g });
      u.z = g; u.vz = 0; u.jumps = 0; u.air = false;
    }
  } else { u.z = g; u.vz = 0; u.jumps = 0; u.air = false; }
  u.gz = g;
}
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - x1 - dx * t, py - y1 - dy * t);
}
function separate() {
  const us = S.units.filter(u => u.alive);
  for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
    const a = us[i], b = us[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
    if (Math.abs(a.z - b.z) > 1.8) continue;   // 上と下にいるときは押しあわない
    if (d < m && d > 0.001) { const p = (m - d) / 2, nx = dx / d * p, ny = dy / d * p; moveUnit(a, -nx, -ny); moveUnit(b, nx, ny); }
  }
}

function step(dt) {
  if (S.over) return;
  S.t += dt;
  S.percT -= dt;
  if (S.percT <= 0) { S.percT = 0.15; perceive(); }
  for (const u of S.units) updUnit(u, dt);
  separate();
  updBullets(dt);
  for (const w of M.walls.slice()) { w.life -= dt; if (w.life <= 0) removeWall(w); }
  for (const w of S.wires) w.life -= dt;
  S.wires = S.wires.filter(w => w.life > 0);
  updTraps();
  drumTick();
  if (S.smoke.length) S.smoke = S.smoke.filter(s => S.t - s.t0 < s.life);
  // 配電盤
  if (S.darkAt != null && !S.dark && S.t >= S.darkAt) tripPanel(S.darkU);
  if (S.panelGoer && !S.panelGoer.alive && !S.dark) {   // 係が落ちたら同じ部隊の別の人へ
    const g = S.panelGoer; S.panelGoer = S.units.find(u => u.alive && !u.isPlayer && u.team === g.team && u.style !== 'snipe') || null;
  }
  // 配電盤は、さわりに来た人（自分か、その係のNPC）だけが落とす
  if (M.mall && !S.dark && S.t > 10) { const p = M.mall.panel; for (const u of S.units) if (u.alive && (u.isPlayer || u === S.panelGoer) && Math.hypot(u.x - p.x, u.y - p.y) < 2.6) { tripPanel(u); break; } }
  if (S.dark) for (const T of S.teams) if (!T.nvAnn && S.t >= T.nvT) {
    T.nvAnn = true;
    if (T.id === S.viewTeam && !S.omni && T.id !== S.darkBy) { opMsg('暗視に切りかえた。施設の中が見える', 'good'); if (S.player && S.player.alive) toast('暗視に切りかわった'); }
  }
  for (const f of S.fx) f.t += dt;
  S.fx = S.fx.filter(f => f.t < 1.6);
  if (S.prints.length > 2500 || (S.prints.length && S.t - S.prints[0].t > 40)) S.prints = S.prints.filter(p => S.t - p.t < 40).slice(-2500);
  S.hot = S.hot.filter(h => S.t - h.t < 30);
  const left = S.dur - S.t;
  for (const [k, txt] of [[300, '残り5分'], [60, '残り1分'], [30, '残り30秒']]) if (left <= k && !S.warned[k] && S.dur > k + 5) { S.warned[k] = 1; opMsg(txt, 'warn'); if (typeof castTime === 'function') castTime(k); }
  checkEnd();
}
function teamAlive(t) { return S.units.filter(u => u.alive && u.team === t).length; }
function checkEnd() {
  if (S.mode === 'practice') { pracTick(); return; }   // 練習は終わらない（立ちなおる）
  if (S.mode === 'duel') duelTick();
  const alive = S.teams.filter(T => teamAlive(T.id) > 0);
  if (S.t >= S.dur || alive.length <= 1) {
    for (const T of alive) T.sp = C.SURVIVE;   // 生存点：1人でも残っていれば +2
    S.over = true; S.endT = S.t; S.endWhy = S.t >= S.dur ? '時間切れ' : (alive.length ? '残り1部隊' : '全部隊離脱');
    if (S.mode === 'duel') duelEnd();
    opMsg('試合終了（' + S.endWhy + '）', 'end');
    if (typeof castEnd === 'function') castEnd();
    if (typeof onMatchEnd === 'function') onMatchEnd();
  }
}
function ranking() {
  // 合計点 → 残りの人数 の順。どちらも同じなら同じ順位
  const rk = S.teams.map(T => ({ T, pts: T.kp + T.sp, alive: teamAlive(T.id) }))
    .sort((a, b) => b.pts - a.pts || b.alive - a.alive || a.T.id - b.T.id);
  rk.forEach((r, i) => { const p = rk[i - 1]; r.place = p && p.pts === r.pts && p.alive === r.alive ? p.place : i + 1; });
  return rk;
}
