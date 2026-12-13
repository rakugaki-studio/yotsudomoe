'use strict';
// ===== 隊員（戦闘体）と、ギアの同時起動のきまり =====
// メイン（右手）4枠・サブ（左手）4枠。起動できるのは各手1つずつ＝同時に2つまで。
let UID = 0;
class Unit {
  constructor(team, name, role, m, s, maxT) {
    this.id = ++UID; this.team = team; this.name = name; this.role = role; this.style = ROLES[role].ai;
    const fill4 = a => { const r = a.slice(0, 4); while (r.length < 4) r.push(null); return r; };
    this.slots = { m: fill4(m), s: fill4(s) };
    this.act = { m: -1, s: -1 };
    this.cd = { m: 0, s: 0, dash: 0 }; this.cdMax = { m: 1, s: 1, dash: 1 };
    this.maxT = maxT; this.tr = maxT; this.power = 0.8 + maxT / 350;
    this.parts = {};
    for (const p of PARTS) this.parts[p] = { hp: PART_HP[p], max: PART_HP[p], lost: false, wound: 0 };
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.mvx = 0; this.mvy = 0; this.ang = 0; this.r = C.UR;
    this.alive = true; this.outT = 0; this.outWhy = ''; this.killer = null; this.kills = 0; this.killGear = null;
    this.shv = 1; this.shMode = 'wide'; this.shBreak = 0; this.shHitT = -99; this.gv = 1; this.tkMode = 'ken';   // 盾剣のモード：'ken' 剣 / 'tate' 盾
    this.weights = 0; this.slowT = 0; this.wireCD = 0; this.ping = 0; this.flash = 0; this.loudT = -99;
    this.lastHit = null; this.lastHitT = -99; this.hurtT = -99; this.atkT = -99;
    this.preset = 0; this.split = 0; this.dash = null; this.leak = 0; this.engBy = [-99, -99, -99, -99];
    this.isPlayer = false; this.ai = null; this.pd = 0; this.lastPrint = null; this._cloak = false; this.cloakOffT = -99;
    this.markT = [-99, -99, -99, -99];   // 標識弾の目印（部隊ごとに、いつまで映るか）
    this.z = 0; this.vz = 0; this.jumps = 0; this.air = false; this.gz = 0;   // 高さ（足もと）・上下の速さ・続けて跳んだ回数
  }
  gear(side) { const i = this.act[side]; return i < 0 ? null : this.slots[side][i]; }
  has(g) { return this.gear('m') === g || this.gear('s') === g; }
  armOk(side) { return !this.parts[side === 'm' ? 'rarm' : 'larm'].lost; }
  canUse(side, g) { return !!g && (GEARS[g].anyArm || this.armOk(side)); }
}
const isRanged = g => !!g && ['shoot', 'gun', 'snipe'].includes(GEARS[g].type);
const other = side => side === 'm' ? 's' : 'm';
function setCd(u, side, v) { u.cd[side] = v; u.cdMax[side] = Math.max(0.01, v); }

// ギアを起動する。同じ枠をもう一度押すと解除。失敗したら理由の文字列を返す
function activate(u, side, idx) {
  if (!u.alive) return '';
  if (idx < 0 || idx === u.act[side]) { if (u.act[side] >= 0) { u.act[side] = -1; gearChanged(u); if (typeof sndGear === 'function') sndGear(u, null); } return ''; }
  const g = u.slots[side][idx];
  if (!g) return '空きスロット';
  if (!u.canUse(side, g)) return (side === 'm' ? '右腕' : '左腕') + 'がないので使えない';
  const o = other(side);
  if (GEARS[g].needRanged && !isRanged(u.gear(o))) return GEARS[g].nm + 'は、反対の手で射撃ギアを起動中のときだけ';
  // 透明化は反対の手も止める。透明化中に何かを起動すると透明化は切れる
  if (u.gear(o) === 'toumei' || (g !== 'toumei' && u.gear(side) === 'toumei')) u.uncloakT = S.t;   // 透明化を解いた直後
  if (g === 'toumei' || u.gear(o) === 'toumei') u.act[o] = -1;
  u.act[side] = idx; u.tr -= 0.15;
  gearChanged(u);
  if (typeof sndGear === 'function') sndGear(u, g);
  return '';
}
function setAct(u, side, idx) { if (u.act[side] !== idx) activate(u, side, idx); }
function gearChanged(u) {
  for (const s of ['m', 's']) { const g = u.gear(s); if (g && GEARS[g].needRanged && !isRanged(u.gear(other(s)))) u.act[s] = -1; }
  const cloak = u.has('gaitou');
  if (u._cloak && !cloak) onCloakOff(u);
  u._cloak = cloak;
}

// 障壁の状態（起動していなければ null）
function shieldInfo(u) {
  if (u.shBreak > 0) return null;
  const m = u.gear('m') === 'shield' && u.armOk('m'), s = u.gear('s') === 'shield' && u.armOk('s');
  if (!m && !s) return null;
  const p = u.power;
  if (m && s) return { max: C.SH_FULL * p, half: Math.PI, full: true };
  return u.shMode === 'wide' ? { max: C.SH_WIDE * p, half: 1.3 } : { max: C.SH_FOCUS * p, half: 0.5 };
}
// 脚の残りぐあい（1＝両脚あり）。歩く速さ・ジャンプ・ステップ・跳板にかかる。針の刃を義足にすると少し戻る
function legMob(u) {
  let legs = (u.parts.lleg.lost ? 1 : 0) + (u.parts.rleg.lost ? 1 : 0);
  if (legs && u.has('hari')) legs = Math.max(0, legs - 0.6);
  return legs <= 0 ? 1 : legs <= 1 ? 1 - 0.45 * legs : 0.55 - 0.3 * (legs - 1);
}
// 手に持っているギアの重さの合計（起動していないギアは数えない。腕がなくて使えない手のギアも持っていない）
const NOWT = typeof location !== 'undefined' && /[?&]nowt=1/.test(location.search);   // 比べる用：?nowt=1 で重さを数えない
const heldWt = u => NOWT ? (u.has('kikan') ? 13 : 0) : ['m', 's'].reduce((a, sd) => { const g = u.gear(sd); return a + (g && u.canUse(sd, g) ? gearWt(g) : 0); }, 0);
// 重さで動きがどれだけ残るか（k：C.WT_SPD / WT_JUMP / WT_DASH）
const wtMob = (u, k) => Math.max(C.WT_MIN, 1 - (k ?? C.WT_SPD) * Math.max(0, heldWt(u) - C.WT_FREE));
// 重りと脚とギアの重さで、跳ぶ力がどれだけ残るか
const jumpMob = u => (0.45 + 0.55 * legMob(u)) * Math.max(0.3, 1 - C.LEAD_JUMP * u.weights) * wtMob(u, C.WT_JUMP);
// 刃・盾剣で受ける（障壁がないとき）。盾剣の盾モード：前を広く強く守る（振っていても）。
// 刃（太刀・変形刃・盾剣の剣モード）：振っていない間だけ、前のせまい角度を刃で受ける（GEARS[g].guard）。kind 'tate' / 'blade'
function guardInfo(u) {
  let best = null;
  for (const sd of ['m', 's']) {
    const g = u.gear(sd); if (!g || !u.canUse(sd, g)) continue;
    const D = GEARS[g];
    if (g === 'tateken' && u.tkMode === 'tate') { const T = D.tate; if (!best || best.kind !== 'tate') best = { max: T.max * u.power, half: T.half, kind: 'tate' }; continue; }
    if (D.type === 'melee' && D.guard && S.t - u.atkT > 0.4 && (!best || (best.kind === 'blade' && best.max < D.guard * u.power))) best = { max: D.guard * u.power, half: C.BLADE_HALF, kind: 'blade' };
  }
  return best;
}
const tkTate = u => u.has('tateken') && u.tkMode === 'tate';
// ===== 人の当たり判定：人形の形にあわせた箱 =====
// 体の向きの座標で [部位, 前後 f の下限・上限, 左右 s（＋＝右）の下限・上限, 足もとからの高さ h の下限・上限]
// 頭 1.6〜1.94・胴 0.84〜1.62（肩はば0.52）・腕は肩から下と前へ（武器を構える）・脚は0〜0.86
const BODY = [
  ['head', -0.17, 0.17, -0.17, 0.17, 1.6, 1.94],
  ['torso', -0.17, 0.19, -0.26, 0.26, 0.84, 1.62],
  ['rarm', -0.12, 0.42, 0.22, 0.42, 0.88, 1.6],
  ['larm', -0.12, 0.42, -0.42, -0.22, 0.88, 1.6],
  ['rleg', -0.15, 0.2, 0, 0.22, 0, 0.86],
  ['lleg', -0.15, 0.2, -0.22, 0, 0, 0.86],
];
const bodyBase = e => (e.z || 0) - (!e.air && (e.z || 0) < 0.05 && typeof inWater === 'function' && inWater(e.x, e.y) ? 0.45 : 0);   // 運河では腰まで沈む
// 線 P(t) = (ax,ay,az) + (dx,dy,kz)×t（t は 0〜L）が体のどの部位に最初に入るか。{ t, part }。
// pad は箱の余白（横・前後）、padH は上下の余白。無くした部位はすりぬける
function bodyHit(e, ax, ay, az, dx, dy, kz, L, pad, padH) {
  const ca = Math.cos(e.ang), sa = Math.sin(e.ang), rx = ax - e.x, ry = ay - e.y;
  const f0 = rx * ca + ry * sa, fd = dx * ca + dy * sa, s0 = -rx * sa + ry * ca, sd = -dx * sa + dy * ca;
  const h0 = (az === undefined ? 1.2 : az) - bodyBase(e), hd = az === undefined ? 0 : kz;
  const run = Math.min(1, Math.hypot(e.vx || 0, e.vy || 0) / 10) * 0.3;   // 走っていると脚が前後にふれる
  let best = null;
  for (const [part, fa, fb, sa0, sb, ha, hb] of BODY) {
    if (e.parts[part].lost) continue;
    const leg = part === 'rleg' || part === 'lleg';
    let t0 = 0, t1 = L, ok = true;
    for (const [p, d, lo, hi] of [[f0, fd, fa - pad - (leg ? run : 0), fb + pad + (leg ? run : 0)], [s0, sd, sa0 - pad, sb + pad], [h0, hd, ha - padH, hb + padH]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { ok = false; break; } continue; }
      let a = (lo - p) / d, b = (hi - p) / d; if (a > b) { const s = a; a = b; b = s; }
      if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) { ok = false; break; }
    }
    if (ok && (!best || t0 < best.t)) best = { t: t0, part };
  }
  return best;
}
function speedOf(u) {
  let s = C.SPEED * (u.style === 'melee' || u.style === 'stealth' ? 1.12 : 1);
  s *= legMob(u);
  if (u.weights >= 3) return 0;
  s *= Math.pow(C.LEAD_SLOW, u.weights);
  if (u.slowT > 0) s *= C.SNARE_SLOW;
  if (u.has('toumei')) s *= 0.85;
  s *= wtMob(u);   // 持っているギアの重さ（機関砲は重いので遅い）
  if (tkTate(u)) s *= GEARS.tateken.tate.slow;
  const si = shieldInfo(u); if (si && si.full) s *= 0.5;
  return s;
}
function calcLeak(u) {
  let l = 0;
  for (const p of PARTS) { const q = u.parts[p]; l += q.lost ? 0.55 : Math.min(0.3, q.wound * 0.009); }
  return l * LEAK_K;
}
