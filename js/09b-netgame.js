'use strict';
/* ---------- 09b-netgame：オンライン対戦の進行（開始・入力・状態の配信・参加者の画面） ----------
   ホストだけが step() で試合を計算する。参加者は開始の合図から同じ街と顔ぶれを組み、あとは届いた様子を描く。 */
Object.assign(NET, { go: false, ready: new Set(), loaded: false, sentReady: false, startAt: 0, goT: 0,
  waitMs: Q.get('netwait') ? +Q.get('netwait') * 1000 : 25000 });   // 読み込みの遅い人を待つ最長（テストは ?netwait=1）

/* ---- 開始 ---- */
// 街が同じかの目安（テスト用）：マス・建物・ドラム缶・跳躍台・配電盤
function mapHash() {
  let h = 2166136261 >>> 0;
  const add = v => { h ^= Math.round((v || 0) * 1000) | 0; h = Math.imul(h, 16777619) >>> 0; };
  for (let i = 0; i < M.grid.length; i++) add(M.grid[i]);
  for (const b of M.blds) { add(b.x); add(b.y); add(b.w); add(b.h); add(obTop(b)); }
  for (const d of M.drums || []) { add(d.x); add(d.y); }
  for (const p of M.pads || []) { add(p.x); add(p.y); }
  if (M.mall) { add(M.mall.panel.x); add(M.mall.panel.y); }
  return h;
}
// ホスト：開始の合図（街の種・設定・囲い・顔ぶれ）
function netStartPayload() {
  const O = S.opts;
  return {
    k: 'start', ver: NET_VER, seed: O.seed,
    o: { mode: S.mode, teams: S.teams.length, size: O.size, dur: S.dur, stage: S.stage, tod: S.tod, weather: S.weather, duel: O.duel || null, mwave: O.mwave || null },
    arena: O.duel ? O.duel.arena || null : null,
    units: S.units.map(u => ({ id: u.id, team: u.team, name: u.name, role: u.role, m: u.slots.m, s: u.slots.s, maxT: u.maxT,
      x: u.x, y: u.y, z: u.z, ang: u.ang, act: { m: u.act.m, s: u.act.s }, net: u.isPlayer ? 'host' : u.net || null })),
    uidNext: UID,
  };
}
// 参加者：開始の合図から試合を組む（step は回さないので AI は作らない）
function netBuildFromStart(p) {
  const o = Object.assign({}, p.o, { seed: p.seed, player: null, net: 'guest' });
  UID = 0;
  genMap(p.seed, o.stage);
  S = matchState(o, o.stage);
  if (typeof monTeamSwap === 'function') monTeamSwap(S.mode === 'monster');   // 討伐の協力：部隊1は「敵性体」
  if (S.mode === 'monster') S.mw = { st: 'gap', i: -1, t: 7, total: o.mwave === 3 ? 3 : 5, cleared: 0, qn: 0, dead: {} };   // 波のようすはホストの 'st' で書きかわる
  for (let t = 0; t < o.teams; t++) S.teams.push(teamState(t));
  for (const q of p.units) {
    UID = q.id - 1;   // 見た目は番号で決まるので、ホストと同じ番号で作る
    const u = new Unit(q.team, q.name, q.role, q.m, q.s, q.maxT);
    u.castIndex=sheetMember(q.team,q.role,S.units);
    u.x = q.x; u.y = q.y; u.z = q.z || 0; u.ang = q.ang; u.act = { m: q.act.m, s: q.act.s }; u.tr = u.maxT;
    if (q.net && q.net === NET.me) { u.isPlayer = true; S.player = u; }
    else if (q.net) u.net = q.net;
    S.units.push(u);
  }
  UID = p.uidNext;
  if (o.mode === 'duel' && p.arena) { o.duel = Object.assign({}, o.duel, { arena: p.arena }); duelApplyArena(p.arena); }
  if (S.player) S.viewTeam = S.player.team;
  S.omni = false;
  NET.snN = 0; NET.jumpReq = false;
  netGuestInit();
}
// ホスト：待合室の「開始」
function netHostStart() {
  if (!netCanStart()) return;
  const st = NET.set, pk = (v, list) => v === 'rand' ? pickR(list) : v;
  let stage = pk(st.stage, ['town', 'mall', 'river']);
  if (NET.mode === 'duel' && stage === 'river') stage = 'town';
  const tod = pk(st.tod, ['day', 'day', 'dusk', 'night']);
  const weather = pk(st.weather, stage === 'river' ? ['rain', 'rain', 'rain', 'clear'] : ['clear', 'clear', 'rain', 'snow']);
  const me = NET.members[0];
  const o = { mode: NET.mode, teams: st.teams || 2, size: st.size || 1, dur: NET.mode === 'duel' ? st.rdur : st.dur, stage, tod, weather,
    seed: (Math.random() * 1e9) | 0, net: 'host', player: { role: me.role, m: me.m, s: me.s },
    humans: NET.members.map(m => ({ team: m.team, net: m.pid, name: m.name, role: m.role, m: m.m, s: m.s })) };
  if (NET.mode === 'duel') o.duel = { need: st.bo, win: [0, 0], round: 1, log: [] };
  if (NET.mode === 'monster') o.mwave = st.mwave;   // 討伐の協力：人間はみんな部隊0（netRoomChanged）、足りない分は NPC
  modeOpts(o);
  netLaunch(o);
}
// ホスト：試合を組んで開始の合図を送り、全員の読み込みを待つ（待合室の「開始」と1対1の次の本）
function netLaunch(o) {
  Object.assign(NET, { phase: 'loading', go: false, ready: new Set(), loaded: false, startAt: performance.now() });
  $('#lobby').classList.add('hide');
  startGame(false, o);
  netNsReset();
  netBroadcast(netStartPayload());
  clearInterval(NET.goT); NET.goT = setInterval(netGoCheck, 100);
}
function netGoCheck() {
  if (!NET.on || !NET.host || NET.phase !== 'loading') { clearInterval(NET.goT); return; }
  netHostWatch(performance.now());
  const all = NET.loaded && NET.members.every(m => !m.c || NET.ready.has(m.pid));
  if (all || performance.now() - NET.startAt >= NET.waitMs) { clearInterval(NET.goT); NET.go = true; NET.phase = 'play'; NET.goAt = performance.now(); netBroadcast({ k: 'go' }); }
}
// 読み込みが終わったか（08-ui.js loadEnd から毎コマ）。true になるまで転送を始めない
function netLoadDone() {
  if (!NET.on) return true;
  if (NET.host) { NET.loaded = true; if (NET.phase === 'loading') netGoCheck(); return NET.go; }
  if (!NET.sentReady && NET.hc) { NET.sentReady = true; NET.hc.send('r', { k: 'ready' }); }
  return NET.go;   // go のあとに読み終わった人は、待たずにそのまま入る
}

/* ---- 合図の受け口（09-net.js から） ---- */
function netGameHostMsg(mem, ch, o) {
  if (o.k === 'ready') { NET.ready.add(mem.pid); if (NET.phase === 'loading') netGoCheck(); }
  else if (o.k === 'in' || o.k === 'key') netHostInput(mem, o);
}
function netGameGuestMsg(ch, o) {
  if (o.k === 'start') {
    if (o.ver !== NET_VER) { netLeave(netDenyText('ver')); return; }
    Object.assign(NET, { phase: 'loading', go: false, sentReady: false });
    $('#lobby').classList.add('hide');
    startGame(false, null, () => netBuildFromStart(o));
  } else if (o.k === 'go') { NET.go = true; NET.phase = 'play'; NET.snAt = netNow(); NET.snN = 0; }   // 様子の番号はこの試合から数えなおす（前の本の様子が start と同じ1通で届いても、ここで忘れる）
  else if (o.k === 'sn') netApplySn(o);
  else if (o.k === 'ev') netApplyEv(o);
  else if (o.k === 'end') netApplyEnd(o);
  else if (o.k === 'again') netToLobby();
}
function netGameLeave() {
  clearInterval(NET.goT);
  Object.assign(NET, { go: false, ready: new Set(), loaded: false, sentReady: false });
  if (S && S.net) netCloseGame();   // 試合の途中・結果の画面から抜けた：試合を閉じる
}

/* ---- 参加者の操作 ----
   参加者→ホスト 'u' {k:'in', seq, mv, fire, guard, aim:{x,y,h,d,uid,rel:[前,横,高さ],solid,vx,vz,ray:[体からのカメラの位置 x,高さ,y],yaw,pitch}}
   押した瞬間のキーは 'r' {k:'key', seq, codes, wheel, wsub}。ホストは同じ seq を2回使わない */
const NET_IDLE = { mv: [0, 0], fire: [false, false], guard: false };
const netFin = (v, d) => typeof v === 'number' && Number.isFinite(v) ? v : d;
const netR2 = v => Math.round(v * 100) / 100;
function netUnitOf(pid) { return S ? S.units.find(u => u.net === pid) || null : null; }
function netCleanIn(o) {
  let mx = netFin(o.mv && o.mv[0], 0), my = netFin(o.mv && o.mv[1], 0);
  const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
  return { seq: netFin(o.seq, 0), mv: [mx, my], fire: [!!o.fire && o.fire[0] === true, !!o.fire && o.fire[1] === true], guard: o.guard === true,
    aim: o.aim && typeof o.aim === 'object' ? o.aim : null, at: S ? S.t : 0 };
}
// 届いた照準から u.aimIn を作る。敵の体に乗っていたら、その敵のいまの位置と向きに付けなおす
function netAimFrom(u, a) {
  const fw = d => ({ x: u.x + Math.cos(u.ang) * d, y: u.y + Math.sin(u.ang) * d });
  if (!a) { if (u.aimIn) return u.aimIn; const p = fw(20); return { x: p.x, y: p.y, h: (u.z || 0) + 1.3, d: 20, unit: null, solid: false, vx: Math.cos(u.ang), vz: Math.sin(u.ang), ray: null, yaw: u.ang, pitch: 0.12 }; }
  let x = netFin(a.x, NaN), y = netFin(a.y, NaN), h = netFin(a.h, (u.z || 0) + 1.3), unit = null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) { const p = fw(20); x = p.x; y = p.y; }
  if (a.uid && Array.isArray(a.rel)) {
    const e = S.units.find(v => v.id === a.uid);
    if (e && e.alive) {
      const c = Math.cos(e.ang), s = Math.sin(e.ang), r0 = netFin(a.rel[0], 0), r1 = netFin(a.rel[1], 0);
      x = e.x + c * r0 - s * r1; y = e.y + s * r0 + c * r1; h = (e.z || 0) + netFin(a.rel[2], 1.2); unit = e;
    }
  }
  let ray = null;
  if (Array.isArray(a.ray)) {   // カメラの位置は体からの差で届く。向きはホストでの照準の点へ引きなおす
    const cx = u.x + netFin(a.ray[0], 0), cy = (u.z || 0) + netFin(a.ray[1], 1.6), cz = u.y + netFin(a.ray[2], 0);
    const vx = x - cx, vy = h - cy, vz = y - cz, l = Math.hypot(vx, vy, vz) || 1;
    ray = { cx, cy, cz, vx: vx / l, vy: vy / l, vz: vz / l };
  }
  const yaw = netFin(a.yaw, u.ang);
  return { x, y, h, d: Math.hypot(x - u.x, y - u.y), unit, solid: !!a.solid, vx: netFin(a.vx, Math.cos(yaw)), vz: netFin(a.vz, Math.sin(yaw)), ray, yaw, pitch: netFin(a.pitch, 0.12), scope: a.sc === 1 };
}
// ホスト：参加者の隊員の毎ステップ（05-game.js updUnit から）。1秒以上 in がこなければ止まる
function remoteControl(u, dt) {
  const I = u.netIn, live = I && S.t - I.at <= 1;
  u.aimIn = netAimFrom(u, I ? I.aim : null);
  if (u.netKeys && u.netKeys.length) { const ks = u.netKeys; u.netKeys = []; for (const A of ks) { actionsFrom(u, A); if (!u.alive) return; } }
  controlFrom(u, live ? I : NET_IDLE, dt, null);
}
// ホスト：鍔迫り合いの間の参加者のキー。攻撃のキーは連打として押す力に、ほかは捨てる（押し合いのあとにまとめて出ない）
function netLockKeys(u) {
  const ks = u.netKeys; if (!ks || !ks.length) return;
  u.netKeys = [];
  for (const A of ks) if (A.keys.some(k => k === 'Mouse0' || k === 'Mouse2' || k === 'KeyQ' || k === 'KeyE')) lockTap(u);
}
function netHostInput(mem, o) {
  if (o.k === 'in') {
    const u = netUnitOf(mem.pid); if (!u) return;
    const c = netCleanIn(o);
    if (u.netIn && c.seq && c.seq < u.netIn.seq) return;
    u.netIn = c;
  } else if (o.k === 'key') {
    if (typeof o.seq !== 'number' || o.seq <= (mem.keySeq || 0)) return;
    mem.keySeq = o.seq;
    const u = netUnitOf(mem.pid); if (!u) return;
    (u.netKeys || (u.netKeys = [])).push({ keys: Array.isArray(o.codes) ? o.codes.filter(k => ACT_KEYS.has(k)).slice(0, 24) : [], wheel: o.wheel > 0 ? 1 : o.wheel < 0 ? -1 : 0, wsub: !!o.wsub });
  }
}
// 参加者：送る操作を作る
function netInMsg(u) {
  const inp = localInput(true); syncAimIn(u);
  const A = u.aimIn || {};
  const aim = { x: netR2(netFin(A.x, u.x)), y: netR2(netFin(A.y, u.y)), h: netR2(netFin(A.h, 1.3)), d: netR2(netFin(A.d, 0)), solid: A.solid ? 1 : 0,
    vx: netR2(netFin(A.vx, 1)), vz: netR2(netFin(A.vz, 0)), yaw: Math.round(netFin(A.yaw, 0) * 1000) / 1000, pitch: Math.round(netFin(A.pitch, 0) * 1000) / 1000, sc: A.scope ? 1 : 0 };
  if (A.unit && typeof A.unit === 'object') {
    const e = A.unit, c = Math.cos(e.ang), s = Math.sin(e.ang), dx = A.x - e.x, dy = A.y - e.y;
    aim.uid = e.id; aim.rel = [netR2(dx * c + dy * s), netR2(-dx * s + dy * c), netR2(A.h - (e.z || 0))];
  }
  if (A.ray) aim.ray = [netR2(A.ray.cx - u.x), netR2(A.ray.cy - (u.z || 0)), netR2(A.ray.cz - u.y)];
  NET.inSeq = (NET.inSeq || 0) + 1;
  return { k: 'in', seq: NET.inSeq, mv: [netR2(inp.mv[0]), netR2(inp.mv[1])], fire: inp.fire, guard: inp.guard, aim };
}
function netKeysOut(A) {   // 07-input.js playerActions から（参加者）
  if (!NET.hc || (!A.keys.length && !A.wheel)) return;
  if (A.keys.includes('Space') && S.player && S.player.predOn) NET.jumpReq = true;   // ジャンプはこの端末でも先に跳ぶ（netPredict）
  NET.keySeq = (NET.keySeq || 0) + 1;
  NET.hc.send('r', { k: 'key', seq: NET.keySeq, codes: A.keys, wheel: A.wheel, wsub: A.wsub });
}

/* ---- 様子と出来事（ホスト→参加者） ----
   様子 'u' {k:'sn', n, t, U:[[id, x,y,z（cm）, ang（1/1000rad）, vx,vy,vz,（1/100） tr（1/10）, mvx,mvy, ping, flash, shv, shBreak, gv, gz（1/100）]]（後ろの0は省く）,
     Rr:[[id,x,y]] レーダーだけの敵, om:1 観戦（部隊が全滅＝全員を送る）, sv/rd その部隊の見えている敵・レーダーの敵の id, ra 集合の目印,
     tm:[[kp,sp,nvT]], bm:[[nid,x,y,z,vx,vy,kz]] 途中で向きの変わる弾, my:{cd,cm} 自分の待ち時間, hot:[[a,b,x,y,t]] 交戦中の場所}
   出来事 'r' {k:'ev', E:[[種類, …]]}：fx 演出・se 音・nt その人あて・op オペレーター・cs 実況・bn 中央の知らせ・ru 隊員のめったに変わらない値・
     ba/bd 弾の出現/消失・w 隆壁と棚・wi 糸・tp 仕掛け・sm 土煙・dr ドラム缶・bl 建物 [hp,生きている,当たった時刻]・pr 足あと・st 試合の状態・it 手がかり
   物の一覧は参加者ごとに前に送った文字列とくらべ、変わった物だけ送る（隆壁・糸などは番号 nid で同じ物として扱う） */
const SNAP_U = [['x', 100], ['y', 100], ['z', 100], ['ang', 1000], ['vx', 100], ['vy', 100], ['vz', 100], ['tr', 10], ['mvx', 100], ['mvy', 100],
  ['ping', 100], ['flash', 100], ['shv', 100], ['shBreak', 100], ['gv', 100], ['gz', 100]];
// 送らない値（毎回の列にある物・ホストだけで使う物・この端末で決める物）
const SNAP_SKIP = new Set(SNAP_U.map(a => a[0]).concat(['id', 'team', 'ai', 'aiRoute', '_hs', 'engBy', 'wireCD', 'pd', 'lastPrint', 'power', 'style',
  'guardUntil', 'wantLedge', 'aimOv', 'netIn', 'netKeys', 'aimIn', 'isPlayer', 'net', 'cd', 'cdMax', 'r', 'nid']));
// 見えていない敵にも送る値（点数表・離脱の表示に要る物だけ。位置の手がかりになる値は入れない）
const SNAP_PUB = new Set(['alive', 'outT', 'outWhy', 'killer', 'kills', 'killGear', 'name', 'role', 'maxT', 'slots', 'bailWhy', 'indirect']);
const NET_LSKIP = new Set(['life', 'chk']);   // 隆壁・糸の残り時間は毎コマ変わるので送らない
const NET_BSKIP = new Set(['hitSet', 'dead']);
const NET_ISKIP = new Set(['u']);
const NET_FX_FAR = 150;   // これより遠い演出は送らない
const netRound = v => Number.isInteger(v) ? v : Math.round(v * 1000) / 1000;
// 送る形の文字列：隊員は {$u:id}、数は小数3けた、数でない数は null。skip は一番上のキーだけ
function netPack(v, skip) {
  return JSON.stringify(v, function (k, x) {
    if (skip && this === v && skip.has(k)) return undefined;
    if (typeof x === 'number') return Number.isFinite(x) ? netRound(x) : null;
    if (x instanceof Unit) return { $u: x.id };
    return x;
  });
}
function netUById(id) {
  if (!S) return null;
  if (!S._ub || S._ub.size !== S.units.length) S._ub = new Map(S.units.map(u => [u.id, u]));
  return S._ub.get(id) || null;
}
function netUnpack(x) {
  if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) x[i] = netUnpack(x[i]); return x; }
  if (x && typeof x === 'object') {
    if (typeof x.$u === 'number' && Object.keys(x).length === 1) return netUById(x.$u);
    for (const k in x) x[k] = netUnpack(x[k]);
  }
  return x;
}
// その時刻の文字列（参加者の全員で使い回す）
const NETC = { S: null, ru: null, w: null };
function netList(arr, skip) {
  const m = new Map();
  for (const o of arr || []) { const id = o.nid || (o.nid = ++NET.oid); const s = netPack(o, skip); if (s && s.length <= 4000) m.set(id, s); }
  return m;
}
function netCache() {
  NETC.S = S; NETC.ru = new Map();
  for (const u of S.units) {
    const m = new Map();
    for (const k of Object.keys(u)) {
      if (SNAP_SKIP.has(k)) continue;
      const s = k === 'mon' ? netPack(u[k], NET_MSKIP) : netPack(u[k]);   // 敵性体の道すじ（長い）は送らない
      if (s !== undefined && s.length <= 2000) m.set(k, s);
    }
    m.set('_tg', String(u.ai && u.ai.tgt ? u.ai.tgt.id : 0));   // NPC が狙っている相手（銃の上下の向きの見た目）
    NETC.ru.set(u.id, m);
  }
  const L = NETC.w = {};
  L.w = netList(M.walls, NET_LSKIP); L.wi = netList(S.wires, NET_LSKIP); L.tp = netList(S.traps); L.sm = netList(S.smoke);
  L.dr = new Map((M.drums || []).map((d, i) => [i, netPack(d)]));
  L.bl = new Map(); M.blds.forEach((b, i) => L.bl.set(i, '[' + netRound(b.hp) + ',' + (b.alive === false ? 0 : 1) + ',' + netRound(b.hitT ?? -9) + ']'));
  L.st = new Map([[0, netPack(Object.assign({ dark: S.dark, darkT: S.darkT, darkBy: S.darkBy, over: S.over, endT: S.endT, endWhy: S.endWhy },
    S.mw ? { mw: netMwSum(), monWin: !!S.monWin } : {}))]]);
  return NETC;
}
// ===== 討伐の協力（2026-12-21）=====
//  波のようす（HUD と結果の画面に要る分だけ）。参加者の S.mw はこれで書きかわる（queue のかわりに数 qn）
const NET_MSKIP = new Set(['path', 'pathT', 'lp', 'gx', 'gy']);
function netMwSum() { const W = S.mw; return { st: W.st, i: W.i, t: W.t, total: W.total, cleared: W.cleared, qn: W.queue ? W.queue.length : 0, dead: W.dead }; }
//  試合の途中で出てくる隊員（敵性体・残響・影）：参加者がまだ知らなければ 'un' で作らせる（ru より先に）
function netNewUnit(u) {
  return { id: u.id, team: u.team, kind: u.mon ? 'mon' : u.boss ? 'boss' : u.clone ? 'clone' : 'unit', mk: u.mon ? u.mon.kind : null, owner: u.clone && u.clone.owner ? u.clone.owner.id : 0,
    name: u.name, role: u.role, m: u.slots.m, s: u.slots.s, maxT: u.maxT, x: netRound(u.x), y: netRound(u.y), z: netRound(u.z || 0), ang: netRound(u.ang) };
}
function netAddUnit(q) {   // 参加者：ホストと同じ番号で作る（見た目は番号で決まる）
  if (!q || typeof q.id !== 'number' || netUById(q.id)) return;
  const keep = UID; UID = q.id - 1;
  let u = null;
  try {
    if (q.kind === 'mon' && typeof MON !== 'undefined' && MON[q.mk]) u = makeMon(q.mk);
    else if (q.kind === 'boss' && typeof makeBoss === 'function') u = makeBoss();
    else if (q.kind === 'clone' && typeof makeClone === 'function') u = makeClone(netUById(q.owner));
    else u = new Unit(q.team, q.name, q.role, q.m, q.s, q.maxT);
  } finally { UID = Math.max(keep, q.id); }
  u.x = q.x; u.y = q.y; u.z = q.z || 0; u.ang = q.ang;
  S.units.push(u);
}
function netNs() { return { q: [], ru: new Map(), lw: {}, bul: new Set(), curves: new Set(), pr: 0, n: 0, at: -1e9, uk: new Set(S ? S.units.map(u => u.id) : []) }; }   // uk：参加者が知っている隊員（開始の合図にのせた分）
function netNsReset() { NET.oid = NET.oid || 0; for (const m of NET.members || []) if (m.pid !== NET.me) m.ns = netNs(); }
function netGuestMems() { return NET.on && NET.host && NET.members ? NET.members.filter(m => m.ns && m.pid !== NET.me) : []; }
function netPush(m, item) { const q = m.ns.q; q.push(item); if (q.length > 3000) q.splice(0, 1000); }
function netEvAll(item) { for (const m of netGuestMems()) netPush(m, item); }
// 演出：その人の部隊のだれかから NET_FX_FAR m 以内だけ（部隊が全滅していたら全部）
function netFx(f) {
  const ms = netGuestMems(); if (!ms.length) return;
  const s = JSON.parse(netPack(f)), far = typeof f.x === 'number' && typeof f.y === 'number';
  for (const m of ms) {
    if (far) {
      let ref = false, near = false;
      for (const u of S.units) if (u.alive && u.team === m.team) { ref = true; if (Math.hypot(u.x - f.x, u.y - f.y) <= NET_FX_FAR) { near = true; break; } }
      if (ref && !near) continue;
    }
    netPush(m, ['fx', s]);
  }
}
function netNotify(pid, kind, a) { for (const m of netGuestMems()) if (m.pid === pid) netPush(m, ['nt', kind, JSON.parse(netPack(a || []))]); }
function netOpMsg(team, e) { for (const m of netGuestMems()) if (m.team === team) netPush(m, ['op', e]); }
const netC = v => Math.round(v * 100);
function netURow(u) {
  const r = [u.id];
  for (const [k, sc] of SNAP_U) r.push(Math.round((u[k] || 0) * sc));
  while (r.length > 1 && r[r.length - 1] === 0) r.pop();
  return r;
}
// ある参加者への1回ぶん：{sn, ev}（ev は送る物がなければ null）。reuse：同じ回の2人目からは文字列を作りなおさない
function netFrameFor(m, reuse) {
  if (!m.ns) m.ns = netNs();
  const ns = m.ns, C = reuse && NETC.S === S && NETC.ru ? NETC : netCache();
  const T = S.teams[m.team], all = !T || !S.units.some(u => u.alive && u.team === m.team);
  const E = ns.q; ns.q = [];
  const U = [], Rr = [];
  for (const u of S.units) {
    if (!ns.uk.has(u.id)) { ns.uk.add(u.id); E.push(['un', netNewUnit(u)]); }   // 途中で出てきた隊員（討伐の敵性体など）
    const full = all || u.team === m.team || T.seen.has(u);
    if (u.alive) {
      if (full) U.push(netURow(u));
      else if (T.radar.has(u)) Rr.push([u.id, netC(u.x), netC(u.y)]);
    }
    let prev = ns.ru.get(u.id); if (!prev) ns.ru.set(u.id, prev = new Map());
    let ch = null;
    for (const [k, s] of C.ru.get(u.id)) {
      if (!full && !SNAP_PUB.has(k)) continue;
      if (prev.get(k) !== s) { prev.set(k, s); (ch || (ch = {}))[k] = JSON.parse(s); }
    }
    if (ch) E.push(['ru', u.id, ch]);
  }
  // 弾：出たときと消えたときだけ。追尾など向きの変わる弾は毎回の位置も
  const bnow = new Set(), bm = [];
  for (const b of S.bullets) {
    if (b.dead) continue;
    const id = b.nid || (b.nid = ++NET.oid);
    bnow.add(id);
    if (!ns.bul.has(id)) {
      ns.bul.add(id);
      if (b.path) ns.curves.add(id);
      E.push(['ba', JSON.parse(netPack(b, NET_BSKIP))]);
    }
    // 曲射の終端は一度だけ確実に届ける。参加者が軌道の途中で止まっていても直進・追尾に移れる。
    else if (!b.path && ns.curves.delete(id)) {
      E.push(['bc', id, [b.x,b.y,b.z,b.vx,b.vy,b.kz,b.life].map(netRound)]);
    }
    else if (b.home || b.homeL || b.turn) bm.push([id, netC(b.x), netC(b.y), netC(b.z || 0), netC(b.vx), netC(b.vy), Math.round((b.kz || 0) * 1000)]);
  }
  const del = [];
  for (const id of ns.bul) if (!bnow.has(id)) { del.push(id); ns.bul.delete(id); ns.curves.delete(id); }
  if (del.length) E.push(['bd', del]);
  // 物の一覧
  for (const tag of ['bl', 'w', 'wi', 'tp', 'sm', 'dr', 'st']) {
    const cur = C.w[tag], prev = ns.lw[tag] || (ns.lw[tag] = new Map());
    for (const [k, s] of cur) if (prev.get(k) !== s) { prev.set(k, s); E.push([tag, k, JSON.parse(s)]); }
    for (const k of prev.keys()) if (!cur.has(k)) { prev.delete(k); E.push([tag, k, null]); }
  }
  for (const p of S.prints) {   // 足あと（ふえるだけ。古い物は参加者の端末でも消す）
    const id = p.nid || (p.nid = ++NET.oid);
    if (id > ns.pr) { ns.pr = id; E.push(['pr', [netC(p.x), netC(p.y), Math.round(p.a * 100), netRound(p.t), p.team, p.side]]); }
  }
  const sn = { k: 'sn', n: ++ns.n, t: netRound(S.t), U };
  if (Rr.length) sn.Rr = Rr;
  if (bm.length) sn.bm = bm;
  sn.tm = S.teams.map(t => [t.kp, t.sp, netRound(t.nvT)]);
  if (all) sn.om = 1;
  else {
    sn.sv = [...T.seen].map(u => u.id); sn.rd = [...T.radar].map(u => u.id);
    if (T.rally) sn.ra = JSON.parse(netPack(T.rally));
    if (T.ordMove) sn.od = T.ordMove.k;   // NPC への指示（ついて来い・待て）：参加者の画面の「解除」の字と札の色だけに使う
    // 手がかり：いま見えていない敵の分だけ（見えている敵は参加者の端末で書く）
    const prev = ns.it || (ns.it = new Map());
    for (const [id, inf] of T.intel) {
      if (inf.u && (T.seen.has(inf.u) || T.radar.has(inf.u))) continue;
      const s = netPack(inf, NET_ISKIP);
      if (prev.get(id) !== s) { prev.set(id, s); E.push(['it', id, JSON.parse(s)]); }
    }
    for (const id of prev.keys()) if (!T.intel.has(id)) { prev.delete(id); E.push(['it', id, null]); }
  }
  const me = netUnitOf(m.pid);
  if (me) {
    sn.my = { cd: [me.cd.m, me.cd.s, me.cd.dash].map(v => Math.round(v * 100) / 100), cm: [me.cdMax.m, me.cdMax.s, me.cdMax.dash].map(v => Math.round(v * 100) / 100) };
    if (me.netIn && me.netIn.seq) { sn.my.sq = me.netIn.seq; sn.my.ia = Math.round((S.t - me.netIn.at) * 1000) / 1000; }   // 使っている操作の番号と、受けとってからの秒（先読みの答え合わせ）
  }
  if (S.hot.length) sn.hot = S.hot.map(h => [h.a, h.b, Math.round(h.x), Math.round(h.y), netRound(h.t)]);
  return { sn, ev: E.length ? { k: 'ev', E } : null };
}
// ホスト：毎コマ（08-ui.js frameBody）。直接は毎秒20回・中継は毎秒7回
function netHostTick(now) {
  if (!NET.on || !NET.host || NET.phase !== 'play' || !S || S.net !== 'host') return;
  netHostWatch(now);
  let reuse = false;
  for (const m of netGuestMems()) {
    if (!m.c || m.c.closed) continue;
    const gap = m.c.kind === 'relay' ? 1000 / 7 : 50;
    if (now - m.ns.at < gap) continue;
    m.ns.at = Math.max(m.ns.at + gap, now - gap);
    const out = netFrameFor(m, reuse); reuse = true;
    if (out.ev) m.c.send('r', out.ev);
    m.c.send('u', out.sn);
  }
}

/* ---- 参加者：届いた様子と出来事を自分の試合に書く ---- */
function netApplySn(o) {
  if (!S || S.net !== 'guest' || typeof o.n !== 'number' || o.n <= (NET.snN || 0)) return;
  if (NET.phase === 'loading' && !NET.go) return;   // 開始の合図の前に届くのは前の試合の様子
  NET.snN = o.n; NET.snAt = netNow();
  const G = NET.g, now = netNow() / 1000, me = S.player;
  if (typeof o.t === 'number') { if (G) netClock(G, o.t, now); if (!G || G.lag === null) S.t = o.t; }
  for (const r of o.U || []) {
    const u = netUById(r[0]); if (!u) continue;
    const pred = u === me && u.predOn && u.alive;
    const tgt = pred ? (u.nH = {}) : u;
    const shown = !pred && G && G.lag !== null && u.nh && u.nh.length ? [u.x, u.y, u.z, u.ang] : null;   // いま描いている位置（補間が動いているとき）
    for (let i = 0; i < SNAP_U.length; i++) tgt[SNAP_U[i][0]] = (r[i + 1] || 0) / SNAP_U[i][1];
    if (pred) { for (const k of ['tr', 'ping', 'flash', 'shv', 'shBreak', 'gv', 'gz']) u[k] = tgt[k]; if (G) netReconcile(u, G, o, now); }
    else if (G && typeof o.t === 'number') { netHist(u, G, o.t); if (shown && u.nh.length > 1) [u.x, u.y, u.z, u.ang] = shown; }   // 届いた位置は記録へ。見える位置は次のコマの補間で動かす（先の位置を見せない）
    if (u === me && !u.predOn && o.my && o.my.sq) { u.predOn = true; if (G) { G.ph = []; G.corr = null; } }   // ホストが操作を受けとってから先読みを始める
  }
  for (const r of o.Rr || []) { const u = netUById(r[0]); if (u) { u.x = r[1] / 100; u.y = r[2] / 100; u.nh = null; } }
  if (S.omni !== !!o.om) { S.omni = !!o.om; if (!S.sim && S.player && !S.player.alive && typeof buildSpec === 'function') buildSpec(); }   // 部隊が全滅：自動カメラのボタンを出す
  if (Array.isArray(o.tm)) o.tm.forEach((a, i) => { const T = S.teams[i]; if (T && Array.isArray(a)) { T.kp = a[0]; T.sp = a[1]; T.nvT = a[2]; T.nv = S.dark && S.t >= T.nvT; } });
  const T = S.teams[S.viewTeam];
  if (T && Array.isArray(o.sv)) {
    T.seen = new Set(o.sv.map(netUById).filter(Boolean)); T.radar = new Set((o.rd || []).map(netUById).filter(Boolean));
    for (const e of new Set([...T.seen, ...T.radar])) intelMark(T, e, T.seen.has(e), T.radar.has(e));
    T.rally = o.ra ? netUnpack(o.ra) : null;
    T.ordMove = o.od ? { k: o.od } : null;
  }
  for (const r of o.bm || []) { const b = S.bullets.find(x => x.nid === r[0]); if (b) { b.x = r[1] / 100; b.y = r[2] / 100; b.z = r[3] / 100; b.vx = r[4] / 100; b.vy = r[5] / 100; b.kz = r[6] / 1000; } }
  if (o.my && S.player && Array.isArray(o.my.cd)) { const u = S.player; [u.cd.m, u.cd.s, u.cd.dash] = o.my.cd; [u.cdMax.m, u.cdMax.s, u.cdMax.dash] = o.my.cm; }
  S.hot = Array.isArray(o.hot) ? o.hot.map(h => ({ a: h[0], b: h[1], x: h[2], y: h[3], t: h[4] })) : [];
}
function netApplyEv(o) {
  if (!S || S.net !== 'guest' || !Array.isArray(o.E)) return;
  for (const e of o.E) { try { netApplyOne(e); } catch (err) { console.error(err); } }
}
// 番号 nid で物の一覧に足す・書きかえる・消す
function netListSet(arr, id, v, add, del) {
  const i = arr.findIndex(o => o.nid === id);
  if (v === null) { if (i >= 0) { const o = arr[i]; arr.splice(i, 1); if (del) del(o); } return; }
  v = netUnpack(v);
  if (i >= 0) Object.assign(arr[i], v); else { arr.push(v); if (add) add(v); }
}
function netApplyOne(e) {
  const [k, a, b] = e;
  switch (k) {
    case 'fx': addFx(netUnpack(a)); break;
    case 'un': netAddUnit(a); break;
    case 'se': {
      const me = S.player;   // 先読みで跳んだ自分のジャンプは、この端末でもう鳴らした
      if (a === 'jump' && me && me.predOn && Math.hypot(b - me.x, e[3] - me.y) < 3) break;
      if (typeof sndEv === 'function') sndEv(a, b, e[3], e[4], e[5] ? { far: true } : undefined);
      break;
    }
    case 'nt': if (NOTIFY[a]) NOTIFY[a](...(Array.isArray(b) ? netUnpack(b) : [])); break;
    case 'op': S.log.push(a); if (typeof sndOp === 'function') sndOp(a.kind || 'info'); if (S.log.length > 80) S.log.shift(); break;
    case 'cs': if (!Array.isArray(a)) break; if (b) BOOTH.q.unshift(...a); else BOOTH.q.push(...a); if (BOOTH.q.length > 6) BOOTH.q.splice(6); break;
    case 'bn': if (typeof banner === 'function') banner(a, b); break;
    case 'ru': {
      const u = netUById(a); if (!u || !b) break;
      const was = u.act ? [u.act.m, u.act.s] : null, pred = u === S.player && u.predOn;
      for (const key in b) {
        if (key === '_tg') { const t = netUById(b[key]); u.ai = t ? { tgt: t } : null; continue; }
        if (pred && NET_PRED_OWN.has(key)) continue;   // 先読みしている自分の動きはこの端末で決める
        if (pred && NET.g && (NET_PRED_SNAP.has(key) && b[key] !== u[key] || key === 'slowT' && b[key] > 0 && !(u.slowT > 0))) NET.g.snapReq = true;   // 飛ばされた・跳躍台・糸：ホストの位置へすぐ合わせる
        u[key] = netUnpack(b[key]);
      }
      if (u === S.player && was && b.act && typeof sndGear === 'function') for (const [i, sd] of [[0, 'm'], [1, 's']]) if (u.act[sd] !== was[i]) sndGear(u, u.gear(sd));
      break;
    }
    case 'ba': S.bullets.push(netUnpack(a)); break;
    case 'bc': {
      const shot = S.bullets.find(v => v.nid === a);
      if (shot && shot.path) {
        [shot.x,shot.y,shot.z,shot.vx,shot.vy,shot.kz,shot.life] = b;
        shot.path = null; shot.gStop = false;
        if (shot.homeL) shot.home = shot.homeL;
      }
      break;
    }
    case 'bd': { const s = new Set(a); S.bullets = S.bullets.filter(x => !s.has(x.nid)); break; }
    case 'w': netListSet(M.walls, a, b, w => wallMark(w, true), w => wallMark(w, false)); break;
    case 'wi': netListSet(S.wires, a, b); break;
    case 'tp': netListSet(S.traps, a, b); break;
    case 'sm': netListSet(S.smoke, a, b); break;
    case 'dr': if (M.drums[a] && b) Object.assign(M.drums[a], netUnpack(b)); break;
    case 'bl': {
      const ob = M.blds[a]; if (!ob || !Array.isArray(b)) break;
      ob.hp = b[0]; ob.hitT = b[2];
      if (!b[1] && ob.alive !== false) collapseGrid(ob);
      break;
    }
    case 'pr': S.prints.push({ x: a[0] / 100, y: a[1] / 100, a: a[2] / 100, t: a[3], team: a[4], side: a[5] }); if (S.prints.length > 2500) S.prints.splice(0, S.prints.length - 2500); break;
    case 'st': if (b) Object.assign(S, b); break;
    case 'it': {
      const T = S.teams[S.viewTeam]; if (!T) break;
      if (b === null) { T.intel.delete(a); break; }
      const inf = T.intel.get(a) || { u: netUById(a) };
      Object.assign(inf, netUnpack(b)); T.intel.set(a, inf);
      break;
    }
  }
}

/* ---- 参加者の画面：毎コマ（08-ui.js frameBody。参加者は step を回さない） ----
   ほかの隊員：届いた位置を、届いた時刻より少し前（D 秒）の時刻 rt で補間して描く。D は届く間隔とゆれから自動で決め（0.1〜0.4秒）、
     データがとぎれたら0.3秒まで先へのばす。のばした所と次に届いた所のちがいは、見た目のずれ u.vo にして少しずつ消す（飛ばない）。
   自分の隊員：この端末の操作で先に動かし（moveStep）、ホストの答えとのちがいを毎コマ1割ずつ寄せる。2.5m以上・飛ばされた・跳躍台・糸ではすぐ合わせる。
   弾：届いた位置からこの端末で飛ばす（当たりはホストが決め、'bd' で消える）。建物・地面にぶつかったらそこで止めて待つ */
const NET_PRED_OWN = new Set(['dash', 'air', 'jumps']);
const NET_PRED_SNAP = new Set(['launchT', 'flingT', 'padT']);
const NET_EXTRA = 0.6, NET_EXT_TAU = 0.25, NET_START_JIT = 0.35, NET_D_RELAY = 0.7;   // データがとぎれたとき、先へのばす最長（秒）と、のばす速さが落ちていく時間
function netNow() { return NET.fakeNow ?? performance.now(); }   // テストは NET.fakeNow で時計を決める
function netGuestInit() { NET.g = { off: null, jit: 0.05, gap: 0.05, lag: null, rt: 0, D: 0.1, lastT: null, inAt: -1, sent: new Map(), ph: [], corr: null, snapReq: false, snapAt: -1 }; }
// 届いた様子の時刻 t（ホストの時計）と、届いた時刻 now（この端末）から、遅れのいちばん少ない差 off・ゆれ jit・間隔 gap
//  off は直近2秒でいちばん早く届いた分（ホストのコマが止まってホストの時計が遅れたら、2秒でそれに合わせる）
function netClock(G, t, now) {
  const off = t - now, q = G.offs || (G.offs = []);
  q.push([now, off]); while (q.length > 1 && q[0][0] < now - 2) q.shift();
  if (G.off === null) { G.off = off; G.lastT = t; G.jit = Math.max(G.jit, NET_START_JIT); G.jitAt = now; return; }   // 始まりはホストのコマが止まりやすいので、はじめから長めに待つ
  G.off = -Infinity; for (const p of q) if (p[1] > G.off) G.off = p[1];
  if (G.off - off >= G.jit) { G.jit = G.off - off; G.jitAt = now; }
  const d = t - G.lastT; if (d > 0 && d < 1) G.gap += (d - G.gap) * 0.1;
  G.lastT = t;
}
// 隊員の位置の記録 [t, x, y, z, ang]。0.6秒以上とぎれていたら記録しなおす
function netHist(u, G, t) {
  const p = [t, u.x, u.y, u.z || 0, u.ang], h = u.nh;
  if (!h || !h.length || t - h[h.length - 1][0] > 0.6 || t <= h[h.length - 1][0]) { if (!h || !h.length || t > h[h.length - 1][0]) { u.nh = [p]; u.nhReset = t; u.vo = [0, 0, 0]; } return; }
  const rp = G.rt;
  const extra = G.lag !== null && rp > h[h.length - 1][0];
  const a = extra ? netSample(h, rp) : null;
  h.push(p);
  if (extra) {   // のばしていた所からいきなり飛ばない（前のコマの目標 u.np も同じだけずらし、寄せる速さの目安をくるわせない）
    const b = netSample(h, rp);
    for (let i = 0; i < 3; i++) { const d = a[i + 1] - b[i + 1]; u.vo[i] += d; if (u.np) u.np[i + 1] -= d; }
  }
  while (h.length > 2 && h[1][0] < t - 1.5) h.shift();
}
// 記録 h の時刻 t の [t, x, y, z, ang]（はしをこえたら NET_EXTRA 秒まで先へのばす）
function netSample(h, t) {
  const n = h.length, L = h[n - 1];
  if (t <= h[0][0]) return h[0].slice();
  if (t >= L[0]) {
    if (n < 2) return L.slice();
    const A = h[n - 2], dt = L[0] - A[0];
    if (dt < 0.005) return L.slice();
    const e = NET_EXT_TAU * (1 - Math.exp(-Math.min(t - L[0], NET_EXTRA) / NET_EXT_TAU));   // のばすほど遅く（まちがった向きへ遠くまで行かない）
    return [t, L[1] + (L[1] - A[1]) / dt * e, L[2] + (L[2] - A[2]) / dt * e, L[3] + (L[3] - A[3]) / dt * e, L[4]];
  }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (h[m][0] <= t) lo = m; else hi = m; }
  const A = h[lo], B = h[hi], k = (t - A[0]) / ((B[0] - A[0]) || 1);
  return [t, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k, A[3] + (B[3] - A[3]) * k, A[4] + angDiff(B[4], A[4]) * k];
}
// 自分の先読みの記録 G.ph [時刻, x, y, z] の時刻 t の位置
function netPhAt(ph, t) {
  if (!ph.length) return null;
  if (t <= ph[0][0]) return ph[0];
  for (let i = ph.length - 1; i >= 0; i--) if (ph[i][0] <= t) {
    const A = ph[i], B = ph[i + 1]; if (!B) return A;
    const k = (t - A[0]) / ((B[0] - A[0]) || 1);
    return [t, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k, A[3] + (B[3] - A[3]) * k];
  }
  return ph[0];
}
// ホストの答え u.nH と、そのとき（送った操作の時刻＋ホストが持っていた秒）の先読みをくらべる
function netReconcile(u, G, o, now) {
  const h = u.nH, my = o.my || {};
  const t0 = my.sq && G.sent.has(my.sq) ? G.sent.get(my.sq) + (my.ia || 0) : null;
  const pt = t0 === null ? null : netPhAt(G.ph, t0);
  const err = pt ? [h.x - pt[1], h.y - pt[2], h.z - pt[3]] : null;
  if (G.snapReq || !err || Math.hypot(err[0], err[1]) > 2.5) {
    if (!G.snapReq && !err && G.ph.length) return;   // 答え合わせできない（古い操作）：今回は見送る
    G.snapReq = false;
    u.x = h.x; u.y = h.y; u.z = h.z; u.vx = h.vx; u.vy = h.vy; u.vz = h.vz;
    u.air = h.vz !== 0 || h.z > (u.gz || 0) + 0.02;
    G.ph = []; G.corr = null; G.snapAt = now * 1000;
    return;
  }
  G.corr = err;
}
function netGuestFrame(dt, nowMs) {
  if (!S || S.net !== 'guest') return;
  if (!NET.g) netGuestInit();
  netGuestWatch(nowMs);
  if (!S) return;   // ホストが抜けて終わった
  const G = NET.g, now = (nowMs ?? netNow()) / 1000;
  if (G.off === null) return;
  if (now - (G.jitAt || 0) > 10) G.jit *= Math.pow(0.5, dt / 6);   // ゆれは10秒おぼえておき、そのあと6秒で半分に
  const want = G.off - clamp(G.gap + G.jit + 0.03, 0.1, NET.hc && NET.hc.kind === 'relay' ? NET_D_RELAY : 0.4);   // 中継はゆれが大きいので長めに待てる
  if (G.lag === null || Math.abs(want - G.lag) > 1) G.lag = want;
  else G.lag += clamp(want - G.lag, -Math.min(1, Math.max(0.3, (G.lag - want) * 2)) * dt, 0.1 * dt);   // 待つ長さはゆっくり変える（時計が飛ばない）。のばすときは速く（大きくずれたらほぼ止めて待つ）
  G.D = G.off - G.lag;
  const rt = G.rt = now + G.lag;
  S.t = rt;
  const me = S.player;
  // ほかの隊員
  const dk = 1 - Math.exp(-6 * dt);
  for (const u of S.units) {
    if (!u.alive || !u.nh || !u.nh.length || (u === me && u.predOn)) continue;
    const p = netSample(u.nh, rt), vo = u.vo || (u.vo = [0, 0, 0]), q = u.np;
    const vl = Math.hypot(vo[0], vo[1], vo[2]), sp = q && dt > 0 ? Math.hypot(p[1] - q[1], p[2] - q[2]) / dt : 0;
    if (vl > 15) vo[0] = vo[1] = vo[2] = 0;
    else if (vl > 1e-4) { const s = Math.max(0, vl - Math.min(vl * dk, (2.5 + 1.5 * sp) * dt)) / vl; vo[0] *= s; vo[1] *= s; vo[2] *= s; }   // 速く動いている人ほど速く寄せる
    u.np = p;
    u.x = p[1] + vo[0]; u.y = p[2] + vo[1]; u.z = p[3] + vo[2]; u.ang = p[4];
  }
  // 自分
  if (me && me.alive && me.predOn) netPredict(me, G, dt, now);
  else if (me && !me.alive) me.predOn = false;
  const lk = me && me.alive && me.lock ? me.lock : null;   // 鍔迫り合いの帯（u.lock は ru で届く）
  if (lk || G.lockOn) { lockHud(lk); G.lockOn = !!lk; }
  if (me && me.alive) { me.cd.m = Math.max(0, me.cd.m - dt); me.cd.s = Math.max(0, me.cd.s - dt); me.cd.dash = Math.max(0, me.cd.dash - dt); }
  // 弾
  for (const b of S.bullets) {
    if (b.gStop || b.dead) continue;
    let rem = b.spd * dt;
    while (rem > 0) {
      const st = Math.min(rem, 1.2, b.lob ? 1.2 : Math.max(0.01, b.life)); rem -= st;
      const px = b.x, py = b.y, pz = b.z;
      bulletMove(b, st);
      if (b.life <= 0) { b.gStop = true; break; }
      if (b.lob) continue;
      const L = Math.hypot(b.x - px, b.y - py);
      if (L > 1e-5) {
        const hz = pz !== undefined && b.z !== undefined, kz = hz ? (b.z - pz) / L : 0, dx = (b.x - px) / L, dy = (b.y - py) / L;
        const o = segOb(px, py, hz ? pz : undefined, dx, dy, kz, L);
        if (o || (hz && b.z <= 0)) { const t = o ? o.t : L; b.x = px + dx * t; b.y = py + dy * t; if (hz) b.z = pz + kz * t; b.gStop = true; break; }
      }
    }
  }
  // 演出・足あと・交戦の場所
  for (const f of S.fx) f.t += dt;
  S.fx = S.fx.filter(f => f.t < 1.6);
  if (S.prints.length && S.t - S.prints[0].t > 40) S.prints = S.prints.filter(p => S.t - p.t < 40);
  // 操作を送る（毎秒30回）
  if (NET.hc && me && me.alive && now - G.inAt >= 1 / 30 - 1e-6) {
    G.inAt = Math.max(G.inAt + 1 / 30, now - 1 / 30);
    const m = netInMsg(me);
    G.sent.set(m.seq, now); if (G.sent.size > 150) G.sent.delete(G.sent.keys().next().value);
    NET.hc.send('u', m);
  }
}
// 自分の隊員を、この端末の操作で先に動かす
function netPredict(u, G, dt, now) {
  const inp = localInput();
  u.mvx = inp.mv[0]; u.mvy = inp.mv[1];
  if (R.aim) { const [ax, ay] = aimPoint(u); u.ang = Math.atan2(ay - u.y, ax - u.x); }
  if (NET.jumpReq) { NET.jumpReq = false; doJump(u, (u.mvx || u.mvy) ? Math.atan2(u.mvy, u.mvx) : null); }
  moveStep(u, dt);
  for (const b of S.units) {   // ほかの隊員との押しあい（ホストの separate と同じ半分ずつ。相手はここでは動かさない）
    if (b === u || !b.alive || Math.abs(u.z - b.z) > 1.8) continue;
    const dx = b.x - u.x, dy = b.y - u.y, d = Math.hypot(dx, dy), m = u.r + b.r;
    if (d < m && d > 0.001) { const p = (m - d) / 2; moveUnit(u, -dx / d * p, -dy / d * p); }
  }
  if (G.corr) {   // ホストとのちがいを1割ずつ寄せる（記録も同じだけずらす）
    const k = 1 - Math.pow(0.9, dt * 60), c = G.corr, vx = u.vx, vy = u.vy, x0 = u.x, y0 = u.y;
    moveUnit(u, c[0] * k, c[1] * k); u.vx = vx; u.vy = vy;
    const d = [u.x - x0, u.y - y0, c[2] * k];
    u.z += d[2];
    for (const p of G.ph) { p[1] += d[0]; p[2] += d[1]; p[3] += d[2]; }
    c[0] -= c[0] * k; c[1] -= c[1] * k; c[2] -= d[2];
  }
  G.ph.push([now, u.x, u.y, u.z]);
  while (G.ph.length > 2 && G.ph[0][0] < now - 2) G.ph.shift();
}

/* ---- オンラインのきまり：抜ける・ホストが止まった・通信が不安定・結果・もう一度・1対1の次の本 ---- */
const NET_STALL = 2000, NET_QUIT = 20000, NET_DROP = 20000, NET_BAD_GAP = 500, NET_BAD_RTT = 300;
// ホスト：参加者が抜けた（切れた・閉じた・20秒返事なし）。隊員は NPC が引きつぐ
function netDropPeer(mem, why) {
  if (!mem) return;
  if (NET.ready) NET.ready.delete(mem.pid);
  if (!S || S.net !== 'host') return;
  const u = netUnitOf(mem.pid);
  if (u) {
    u.net = null; delete u.netIn; delete u.netKeys; delete u.aimIn; delete u.wireHeld;
    aiInit(u); u.ai.lp = { x: u.x, y: u.y };
  }
  opMsg((mem.name || '参加者') + 'が抜けた。' + (u && u.alive ? 'NPCが引きつぐ' : ''), 'warn');
}
// ホスト：20秒なにも届かない参加者は抜けたことにする（試合中は毎コマ、待合室・結果の画面は09-net.js の2秒ごと）
function netHostWatch(now) {
  if (!NET.on || !NET.host || NET.phase === 'loading') return;   // 読み込み中はホストも参加者も画面が固まることがある
  const lobby = NET.phase === 'lobby';
  for (const m of NET.members.slice()) {
    if (!m.c) continue;
    const since = lobby || NET.goAt == null ? m.c.lastRecv : Math.max(m.c.lastRecv, NET.goAt);
    if (now - since < NET_DROP) continue;   // 試合は開始の合図から数えなおす
    NET.members.splice(NET.members.indexOf(m), 1);
    m.c.close();
    if (lobby) netRoomChanged(); else netDropPeer(m, 'lost');   // 待合室なら席をあける（幽霊の席・名前が残らない）
  }
}
// 参加者：ホストから何も届かない（1秒ごとの ping も）→ 20秒で抜ける。どの画面でも（09-net.js の1秒ごと）。読み込み中は固まることがあるので45秒
const NET_LINK_LOAD = 45000;
function netGuestLinkWatch(now) {
  const c = NET.hc;
  if (!NET.on || NET.host || !c) return;
  if (now - c.lastRecv >= (NET.phase === 'loading' ? NET_LINK_LOAD : NET_QUIT)) netLeave('部屋を作った人との通信が切れました');
}
// 参加者：ホストの様子が2秒こない→待ちの表示、20秒→終了。0.5秒とぎれた・遅れの目安300ms超が3秒続いた→「通信が不安定」（3秒よければ消す）
function netGuestWatch(nowMs) {
  if (!NET.on || NET.host || NET.phase !== 'play' || !S || S.net !== 'guest') return;
  const now = nowMs ?? netNow(), gap = now - (NET.snAt ?? now), W = $('#netWait'), B = $('#netBad'), G = NET.g || (NET.g = {});
  if (S.over) { if (W) W.classList.add('hide'); if (B) B.classList.add('hide'); return; }
  if (gap >= NET_QUIT) { netLeave('部屋を作った人が抜けたので終了'); return; }
  if (W) { const on = gap >= NET_STALL; W.classList.toggle('hide', !on); if (on) W.textContent = '部屋を作った人の画面が止まっています（' + Math.floor(gap / 1000) + '秒）'; }
  const slow = !!NET.hc && NET.hc.rtt > NET_BAD_RTT;
  G.slowAt = slow ? G.slowAt ?? now : null;
  if (gap >= NET_BAD_GAP || (G.slowAt != null && now - G.slowAt >= 3000)) G.badAt = now;
  if (B) B.classList.toggle('hide', !(G.badAt != null && now - G.badAt < 3000));
}
// ホスト：試合が終わった（05-game.js checkEnd → 08-ui.js onMatchEnd）。参加者も同じ結果の画面を出す
function netEndMsg() {
  if (!NET.on || !NET.host) return;
  const D = S.opts.duel;
  netBroadcast({ k: 'end', endWhy: S.endWhy, endT: netRound(S.endT || S.t),
    rank: S.teams.map(T => ({ t: T.id, kp: T.kp, sp: T.sp })),
    units: S.units.map(u => ({ id: u.id, kills: u.kills, alive: u.alive, outWhy: u.outWhy || '', killer: u.killer ? u.killer.id : 0 })),
    duel: D ? JSON.parse(netPack(D)) : null, mw: S.mw ? netMwSum() : null, monWin: !!S.monWin });
}
function netApplyEnd(o) {
  if (!S || S.net !== 'guest') return;
  S.over = true; S.endWhy = o.endWhy; S.endT = o.endT;
  for (const r of o.rank || []) { const T = S.teams[r.t]; if (T) { T.kp = r.kp; T.sp = r.sp; } }
  for (const q of o.units || []) { const u = netUById(q.id); if (u) { u.kills = q.kills; u.alive = !!q.alive; u.outWhy = q.outWhy; u.killer = netUById(q.killer); } }
  if (o.duel) S.opts.duel = netUnpack(o.duel);
  if (o.mw) { S.mw = o.mw; S.monWin = !!o.monWin; }   // 討伐の協力：結果の画面の撃退した波・たおした敵性体
  for (const id of ['#netWait', '#netBad']) { const e = $(id); if (e) e.classList.add('hide'); }
  if (!S.sim) setTimeout(showResult, 2200);
}
// 試合の画面を閉じる（待合室・タイトルへもどる前）
function netCloseGame() {
  if (document.exitPointerLock && IN.locked) document.exitPointerLock();
  S = null; LOAD.on = false; WARP.on = false;
  for (const id of ['#result', '#hud', '#marks', '#pause', '#spec', '#netWait', '#netBad', '#loading']) { const e = $(id); if (e) e.classList.add('hide'); }
}
// ホストの「もう一度」：全員で待合室へ（部屋番号・顔ぶれ・えらんだ役割はそのまま）
function netAgain() {
  if (!NET.on || !NET.host) return;
  netBroadcast({ k: 'again' });
  netToLobby();
}
function netToLobby() {
  clearInterval(NET.goT);
  Object.assign(NET, { phase: 'lobby', go: false, ready: new Set(), loaded: false, sentReady: false });
  netCloseGame();
  if (NET.host) netRoomChanged();
  netLobbyOpen();
}
// ホスト：1対1の次の本。同じ街・同じ囲いで、抜けた人の隊員は NPC で組みなおし、全員の読み込みを待つ
function netNextRound() {
  if (!NET.on || !NET.host || !S || S.mode !== 'duel') return;
  const o = duelNext();
  if (o.humans) o.humans = o.humans.filter(h => NET.members.some(m => m.pid === h.net));
  netLaunch(o);
}
