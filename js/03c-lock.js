'use strict';
// ===== 鍔迫り合い =====
// 近くで刃どうしがぶつかると、2人は刃を合わせたまま押し合う。起こるのは
//  (1) ほぼ同時に斬り合った（相手が LOCK.T 秒以内に刃を振っていて、たがいに向き合っている）
//  (2) 刃で受けた近くからの斬りの一部（LOCK.GUARD の確率）
// 押し合い：bal（-1〜1、＋は a が押している）が押す力の差で動き、±1 に届くか LOCK.MAX 秒で決着。
// 勝った方は相手を押し飛ばし、負けた方は体勢がくずれて LOCK.STUN 秒ギアが使えず、刃でも受けられない。
// 自分は攻撃ボタン（スマホは撃つボタン）の連打で押す力が増える。押し合っている間は動けず、まわりの敵には無防備
const LOCK = { T: 0.08, GUARD: 0.4, RNG: 4.2, MAX: 1.8, STUN: 0.75, PUSH: 11, GAP: 1.15, TAP: 0.55, TAPMAX: 2.5, DECAY: 3, RATE: 1.6, CD: 2.5 };
const LOCK_P = { tachi: 1.0, tateken: 1.1, hari: 0.75 };   // 刃ごとの押す力
// 押し合いに使える刃（盾剣の盾はのぞく）
function lockBlade(u) {
  for (const sd of ['m', 's']) { const g = u.gear(sd); if (g && GEARS[g].type === 'melee' && u.canUse(sd, g) && !(g === 'tateken' && u.tkMode === 'tate')) return g; }
  return null;
}
function canLock(a, b) {
  if (!a.alive || !b.alive || a.lock || b.lock || a.team === b.team || !lockBlade(a) || !lockBlade(b)) return false;
  if (S.t - (a.lockEnd ?? -99) < LOCK.CD || S.t - (b.lockEnd ?? -99) < LOCK.CD) return false;
  const d = Math.hypot(b.x - a.x, b.y - a.y), ab = Math.atan2(b.y - a.y, b.x - a.x);
  return d <= LOCK.RNG && Math.abs(a.z - b.z) < 1.2 && Math.abs(angDiff(a.ang, ab)) < 1.0 && Math.abs(angDiff(b.ang, ab + Math.PI)) < 1.0;
}
// (1) 斬った相手がほぼ同時に振っていた（melee から。true なら傷は入れない）
function tryLockSwing(u, e) {
  if (!(S.t - e.atkT < LOCK.T) || e.optT === e.atkT || !canLock(u, e)) return false;
  startLock(u, e); return true;
}
// (2) 刃で受けた斬り（damage から。true なら傷は入れない）
function tryLockGuard(u, src, fromA) {
  if (S.t - src.atkT > 0.01 || src.optT === src.atkT || shieldInfo(u)) return false;   // その場で振った斬りだけ（投げた刃・伸刃はのぞく）
  const gi = guardInfo(u);
  if (!gi || gi.kind !== 'blade' || Math.abs(angDiff(fromA, u.ang)) > gi.half) return false;
  if (Math.random() >= LOCK.GUARD || !canLock(src, u)) return false;
  startLock(src, u); return true;
}
function startLock(a, b) {
  const L = { a, b, t0: S.t, bal: 0, tapA: 0, tapB: 0, sparkT: 0 };
  a.lock = b.lock = L;
  for (const u of [a, b]) { u.dash = null; u.vx = u.vy = 0; u.comp = null; }
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  addFx({ k: 'shhit', x: mx, y: my, z: (a.z + b.z) / 2, a: Math.atan2(b.y - a.y, b.x - a.x), blade: true });
  addFx({ k: 'spark', x: mx, y: my, z: (a.z + b.z) / 2 + 0.5 });
  S.nLock = (S.nLock || 0) + 1;
  notifyUnit(a, 'lock'); notifyUnit(b, 'lock');
}
// 押す力：刃・エーテルの強さ・残り・脚・連打
function lockPow(u, tap) {
  return (LOCK_P[lockBlade(u)] || 0.8) * (u.power || 1) * (0.6 + 0.4 * u.tr / u.maxT) * (0.75 + 0.25 * legMob(u)) * (1 + tap);
}
// 自分の連打（07-input.js の playerActions から）
function lockTap(u) {
  const L = u.lock; if (!L) return;
  if (u === L.a) L.tapA = Math.min(LOCK.TAPMAX, L.tapA + LOCK.TAP); else L.tapB = Math.min(LOCK.TAPMAX, L.tapB + LOCK.TAP);
}
// 押し合っている人の毎ステップ（updUnit から。操作・AIのかわり）
function lockTick(u, dt) {
  const L = u.lock;
  if (u === L.a || !L.a.alive) lockStep(L, dt);
  if (!u.lock) return;
  u.vx = u.vy = 0; u.mvx = u.mvy = 0; u.dash = null;
  u.cd.m = Math.max(u.cd.m, 0.1); u.cd.s = Math.max(u.cd.s, 0.1);
}
function lockStep(L, dt) {
  const { a, b } = L;
  if (!a.alive || !b.alive) return endLock(L, null, 'dead');
  if (!lockBlade(a) || !lockBlade(b)) return endLock(L, null, 'blade');
  if (Math.hypot(b.x - a.x, b.y - a.y) > LOCK.RNG + 1.5) return endLock(L, null, 'apart');
  // AIの連打（うまい人ほど速い）
  for (const [u, k] of [[a, 'tapA'], [b, 'tapB']]) if (!isHuman(u) && u.ai && Math.random() < dt * (2.5 + 3 * (u.ai.skill || 0.5))) L[k] = Math.min(LOCK.TAPMAX, L[k] + LOCK.TAP);
  const pa = lockPow(a, L.tapA), pb = lockPow(b, L.tapB);
  L.tapA *= Math.exp(-dt * LOCK.DECAY); L.tapB *= Math.exp(-dt * LOCK.DECAY);
  L.bal = clamp(L.bal + (pa - pb) / Math.max(pa, pb) * dt * LOCK.RATE, -1, 1);
  // 向き合って、刃が合う間かくに。押している方へ少しずつ進む
  const ang = Math.atan2(b.y - a.y, b.x - a.x), ca = Math.cos(ang), sa = Math.sin(ang);
  const push = L.bal * 0.9 * dt, mx = (a.x + b.x) / 2 + ca * push, my = (a.y + b.y) / 2 + sa * push, h = LOCK.GAP / 2;
  moveUnit(a, mx - ca * h - a.x, my - sa * h - a.y); moveUnit(b, mx + ca * h - b.x, my + sa * h - b.y);
  a.ang = ang; b.ang = ang + Math.PI;
  L.sparkT -= dt;
  if (L.sparkT <= 0) { L.sparkT = 0.13 + Math.random() * 0.08; addFx({ k: 'spark', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 + 0.55 }); }
  lockHud(L);
  if (Math.abs(L.bal) >= 1 || S.t - L.t0 >= LOCK.MAX) endLock(L, Math.abs(L.bal) < 0.06 ? null : L.bal > 0 ? a : b, Math.abs(L.bal) >= 1 ? 'push' : 'time');
}
function endLock(L, win, why) {
  const { a, b } = L;
  S.lockWhy = S.lockWhy || {}; S.lockWhy[why + (win ? '' : '-draw')] = (S.lockWhy[why + (win ? '' : '-draw')] || 0) + 1;   // 確認用（?sim の lockWhy）
  a.lock = b.lock = null; a.lockEnd = b.lockEnd = S.t;
  if (a.isPlayer || b.isPlayer) lockHud(null);
  const fling = (u, from, spd, vz) => {
    if (!u.alive) return;
    const an = Math.atan2(u.y - from.y, u.x - from.x);
    u.dash = null; u.air = true; u.flingT = S.t; u.z = Math.max(u.z, (u.gz || 0) + 0.05);
    u.vx = Math.cos(an) * spd; u.vy = Math.sin(an) * spd; u.vz = Math.max(u.vz, vz);
  };
  if (win && win.alive) {
    const lose = win === a ? b : a;
    fling(lose, win, LOCK.PUSH, 4);
    if (lose.alive) { lose.cd.m = Math.max(lose.cd.m, LOCK.STUN); lose.cd.s = Math.max(lose.cd.s, LOCK.STUN); lose.cdMax.m = lose.cdMax.s = LOCK.STUN; lose.gv = Math.min(lose.gv, 0.15); lose.lockLoseT = S.t; }
    win.cd.m = win.cd.s = 0; win.atkT = S.t - 0.5;   // 勝った方はすぐ斬りかかれる（振りの絵は出さない）
    noteEngage(win, lose);
    addFx({ k: 'spark', x: lose.x, y: lose.y, z: lose.z + 0.4 });
    S.nLockWin = (S.nLockWin || 0) + 1;
    notifyUnit(win, 'toast', '押し勝った');
  } else {   // 引き分け：たがいに少し離れる
    if (a.alive && b.alive) { fling(a, b, 6, 2); fling(b, a, 6, 2); }
    for (const u of [a, b]) if (u.alive) { u.cd.m = Math.max(u.cd.m, 0.3); u.cd.s = Math.max(u.cd.s, 0.3); }
    
  }
}
// 自分が押し合っているときの帯（押しぐあい）
function lockHud(L) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('lockBar');
  const me = L && (L.a.isPlayer ? 1 : L.b.isPlayer ? -1 : 0);
  if (!L || !me) { if (el && (!L || el.dataset.id === String(L.t0))) el.classList.remove('on'); return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'lockBar';
    el.innerHTML = '<div class="lbT">鍔迫り合い</div><div class="lbG"><i></i><b></b></div><div class="lbH"></div>';
    (document.getElementById('hud') || document.body).appendChild(el);
  }
  el.dataset.id = String(L.t0); el.classList.add('on');
  el.querySelector('.lbH').textContent = typeof IN !== 'undefined' && IN.touch ? '撃つボタンを連打' : 'クリックを連打';
  const v = L.bal * me;   // ＋＝自分が押している
  el.querySelector('b').style.left = (50 + v * 50) + '%';
  el.querySelector('i').style.cssText = v >= 0 ? `left:50%;width:${v * 50}%` : `left:${50 + v * 50}%;width:${-v * 50}%`;
  el.classList.toggle('win', v > 0.05); el.classList.toggle('lose', v < -0.05);
}
