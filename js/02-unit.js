'use strict';
// ===== 隊員（戦闘体）と、ギアの同時起動のきまり =====
// メイン（右手）4枠・サブ（左手）4枠。起動できるのは各手1つずつ＝同時に2つまで。
let UID = 0;
// 設定画の各行が部隊、左から1〜4。試合の人数にかかわらず同じ役を優先する。
const SQUAD_ROLES=[
  [0,2,1,3,0,3,1,2],[2,3,2,0,0,3,1,0],
  [3,0,2,1,3,0,1,2],[1,0,2,2,1,0,0,3]
];
function sheetMember(team,role,units){
  const first=SQUAD_ROLES[team]?.[ROLE_ORDER.indexOf(role)]??0;
  for(let i=0;i<4;i++){
    const ci=4*team+(first+i)%4;
    if(!units.some(v=>v.team===team&&v.castIndex===ci))return ci;
  }
  return 4*team+units.filter(v=>v.team===team).length%4;
}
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
  // 手に持って使うギア（刃・銃・狙撃銃・弾をつくるギア）だけ、その手の腕がいる。障壁・伸刃・替刃・外套・跳板などは腕がなくても使える
  canUse(side, g) { return !!g && (GEARS[g].anyArm || !needHand(g) || this.armOk(side)); }
}
// 人間が動かす隊員か（この端末の自分 isPlayer か、オンラインの参加者 u.net）
const isHuman = u => !!u && (u.isPlayer || !!u.net);
// 隊員ごとの照準 u.aimIn = { x, y（ゲームの平面）, h（高さ）, d, unit（照準が乗っている敵）, solid, vx, vz, ray（カメラの線 {cx,cy,cz,vx,vy,vz}）, yaw, pitch }。
//  自分は画面の R.aim・R.aimRay・IN から写し（07-input.js syncAimIn）、参加者はホストが届いた操作から作る。戦闘の計算は R・IN を直接読まずこれを読む
const aimOf = u => isHuman(u) && u.aimIn ? u.aimIn : null;
// 隊員あての知らせ。この端末の自分ならその場で出し、オンラインの参加者ならその人の端末へ送る（09b-netgame.js netNotify）。NPCには何もしない
//  kind：'toast'（文）・'sys'（sysMsg の4つ）・'stamp'（倒した相手の id）・'recoil'（反動の強さ）・'alert'（声の警報の2つ）・'lock'（鍔迫り合いの始まり）・'banner'（合図の音）
const NOTIFY = {
  impact: type => { if (typeof showImpact === 'function') showImpact(type); },
  toast: s => { if (typeof toast === 'function') toast(s); },
  sys: (h, b, s, c) => { if (typeof sysMsg === 'function') sysMsg(h, b, s, c); },
  stamp: id => { const v = S.units.find(x => x.id === id); if (v && typeof killStamp === 'function') killStamp(v); },
  recoil: k => { if (typeof recoilKick === 'function') recoilKick(k); },
  alert: (k, s) => { if (typeof sndAlert === 'function') sndAlert(k, s); },
  lock: () => { if (typeof toast === 'function') toast(typeof IN !== 'undefined' && IN.touch ? '鍔迫り合い！ 撃つボタンを連打して押しこむ' : '鍔迫り合い！ クリック連打で押しこむ'); },
  banner: () => { if (typeof sndUi === 'function') sndUi('banner'); },
  cine: ms => { if (typeof R !== 'undefined') R.cineUntil = performance.now() + ms; },   // 上下の黒い帯（オンラインは時間をゆっくりにしない）
};
function notifyUnit(u, kind, ...a) {
  if (!u) return;
  if (u.isPlayer) { if (NOTIFY[kind]) NOTIFY[kind](...a); }
  else if (u.net && typeof netNotify === 'function') netNotify(u.net, kind, a);
}
const HAND_TYPES = ['melee', 'gun', 'snipe', 'shoot'];
const needHand = g => HAND_TYPES.includes(GEARS[g].type);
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
  if (GEARS[g].needSword && u.gear(o) !== 'tachi') return GEARS[g].nm + 'は、反対の手で太刀を起動中のときだけ';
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
  for (const s of ['m', 's']) { const g = u.gear(s); if (g && ((GEARS[g].needRanged && !isRanged(u.gear(other(s)))) || (GEARS[g].needSword && u.gear(other(s)) !== 'tachi'))) u.act[s] = -1; }
  const cloak = u.has('gaitou');
  if (u._cloak && !cloak) onCloakOff(u);
  u._cloak = cloak;
}

// 障壁の状態（起動していなければ null）
function shieldInfo(u) {
  if (u.shBreak > 0) return null;
  const m = u.gear('m') === 'shield' && u.canUse('m', 'shield'), s = u.gear('s') === 'shield' && u.canUse('s', 'shield');   // 障壁は腕がなくても張れる
  if (!m && !s) return null;
  const p = u.power;
  if (m && s) return { max: C.SH_FULL * p, half: Math.PI, full: true };
  return u.shMode === 'wide' ? { max: C.SH_WIDE * p, half: 1.3 } : { max: C.SH_FOCUS * p, half: 0.5 };
}
// 脚の残りぐあい（1＝両脚あり）。歩く速さ・ジャンプ・ステップ・跳板にかかる。針の刃を義足にすると少し戻る
function legMob(u) {
  if (u.mon) return 1;   // 敵性体には脚の部位がない（lost あつかい）ので、脚で弱らない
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
const jumpMob = u => (0.45 + 0.55 * legMob(u)) * Math.max(0.3, leadK(C.LEAD_JUMPK, u.weights)) * wtMob(u, C.WT_JUMP);
// 刃・盾剣で受ける（障壁がないとき）。盾剣の盾モード：前を広く強く守る（振っていても）。
// 刃（太刀・変形刃・盾剣の剣モード）：受けの構え（自分は G を押している間・スマホは「受け」・NPC は aiGuard）をしている間だけ、
//  前のせまい角度を刃で受ける（GEARS[g].guard）。持っているだけでは受けない（2026-12-15）。kind 'tate' / 'blade'
const OLD_GUARD = typeof location !== 'undefined' && /[?&]oldguard=1/.test(location.search);   // くらべる用：前の「持っていれば受ける」
const guarding = u => (OLD_GUARD || S.t < (u.guardUntil || -9)) && S.t - u.atkT > 0.4;
const bladeGear = u => ['m', 's'].some(sd => { const g = u.gear(sd); return g && GEARS[g].type === 'melee' && GEARS[g].guard && u.canUse(sd, g) && !(g === 'tateken' && u.tkMode === 'tate'); });
function guardInfo(u) {
  let best = null;
  for (const sd of ['m', 's']) {
    const g = u.gear(sd); if (!g || !u.canUse(sd, g)) continue;
    const D = GEARS[g];
    if (g === 'tateken' && u.tkMode === 'tate') { const T = D.tate; if (!best || best.kind !== 'tate') best = { max: T.max * u.power, half: T.half, kind: 'tate' }; continue; }
    if (D.type === 'melee' && D.guard && guarding(u) && (!best || (best.kind === 'blade' && best.max < D.guard * u.power))) best = { max: D.guard * u.power, half: C.BLADE_HALF, kind: 'blade' };
  }
  return best;
}
const tkTate = u => u.has('tateken') && u.tkMode === 'tate';
// ===== 人の当たり判定：人形（Blender の体）を測った形 =====
// 体の向きの座標 f 前・s 右（＋）・h 足もとから。頭・胴・脚は箱、腕は「肩→ひじ」「ひじ→手」の2本の棒（半径 ARM_R）。
// 箱は [部位, f の下限・上限, s の下限・上限, h の下限・上限]（立った形。2026-12-15 に人形の頂点を測りなおした：肩はば約0.47m）
const BODY = [
  ['head', -0.15, 0.16, -0.14, 0.14, 1.6, 1.94],
  ['torso', -0.21, 0.22, -0.235, 0.235, 0.84, 1.6],
  ['rleg', -0.14, 0.17, 0, 0.2, 0, 0.86],
  ['lleg', -0.14, 0.17, -0.2, 0, 0, 0.86],
];
// 腕の形：持っているギアの構えごと（06-render.js の HOLD と同じ分け方）。[肩, ひじ, 手首] の [f, s, h]
const ARM_R = 0.07, HAND_EXT = 0.07;   // 袖をふくめた腕の太さ・手首から先（手）の長さ
const ARM_POSE = {
  down:   { r: [[0, 0.27, 1.48], [0.08, 0.28, 1.21], [0.22, 0.28, 0.93]], l: [[0, -0.27, 1.48], [-0.05, -0.28, 1.2], [0, -0.28, 0.9]] },   // 下ろす（射手の弾・変形刃・片手ずつのとき）
  rifle:  { r: [[-0.12, 0.25, 1.5], [-0.02, 0.08, 1.28], [0.3, 0.1, 1.25]], l: [[0.12, -0.25, 1.5], [0.38, -0.11, 1.43], [0.65, 0.03, 1.35]] },   // 銃を両手で肩づけ
  hip:    { r: [[-0.08, 0.26, 1.5], [-0.05, 0.16, 1.22], [0.19, 0.14, 1.01]], l: [[0.08, -0.26, 1.5], [0.22, -0.06, 1.32], [0.46, 0.14, 1.26]] },   // 機関砲の腰だめ
  pistol: { r: [[0, 0.27, 1.5], [0.26, 0.17, 1.4], [0.54, 0.06, 1.29]], l: [[0, -0.27, 1.5], [0.26, -0.17, 1.39], [0.53, -0.06, 1.27]] },   // 拳銃：両腕を前へ
  sword:  { r: [[-0.07, 0.27, 1.5], [0.12, 0.16, 1.29], [0.42, 0.11, 1.19]], l: [[0.07, -0.27, 1.5], [-0.02, -0.11, 1.26], [0.25, 0.06, 1.24]] },   // 太刀を両手で構える
};
const ARM_HOLD = { chou: 'rifle', juu2: 'rifle', soku: 'rifle', juu: 'rifle', sandan: 'rifle', tekidan: 'rifle', kenjuu: 'pistol', kikan: 'hip', tachi: 'sword' };
// 刃・つかみが届くかをはかる体の太さ。u.r（C.UR＝1m）は動くときの当たりで体より大きいので、斬りには使わない
//  （2026-12-21：太刀が絵の弧より 0.8m 先の敵まで斬れていた）。敵性体は体の大きさそのもの
const bodyR = e => e.mon ? e.r : 0.3;
const bodyBase = e => (e.z || 0) - (!e.air && (e.z || 0) < 0.05 && typeof inWater === 'function' && inWater(e.x, e.y) ? 0.45 : 0);   // 運河では腰まで沈む
// いまの体の形（同じ時刻は使い回す）。走ると上体が前へ傾く（頭は最大 0.38m 前・低く。構えているときは 0.24m）、脚は前後にふれる
function hitShape(e) {
  if (e.mon) return monShape(e);   // 討伐の敵性体（05c-monster.js）
  const t = typeof S !== 'undefined' && S ? S.t : 0;
  if (e._hs && e._hs.t === t && e._hs.ang === e.ang) return e._hs;
  const isW = g => !!g && ['melee', 'gun', 'snipe', 'shoot'].includes(GEARS[g].type);
  const gm = e.gear('m'), gs = e.gear('s'), mW = isW(gm) && e.canUse('m', gm), sW = isW(gs) && e.canUse('s', gs);
  const held = mW && !sW ? gm : !mW && sW ? gs : null, sp = e.fakeSp ?? Math.hypot(e.vx || 0, e.vy || 0);   // fakeSp：確認用（?lineup=1&gait=速さ）
  let k = held && !e.parts.rarm.lost && !e.parts.larm.lost ? ARM_HOLD[held] || null : null;
  if (k === 'sword' && sp > 6 && t - (e.atkT ?? -9) > 0.61) k = null;   // 太刀は走ると片手で後ろへ流す
  const lean = clamp((sp - 2) / 5, 0, 1) * (k ? 0.24 : 0.38), sway = Math.min(1, sp / 10.5) * 0.45;
  const shear = h => lean * clamp((h - 0.8) / 0.97, 0, 1);
  const boxes = BODY.map(([p, fa, fb, sa, sb, ha, hb]) =>
    p === 'head' ? [p, fa + lean, fb + lean, sa, sb, ha - 0.35 * lean, hb - 0.35 * lean]
      : p === 'torso' ? [p, fa + 0.6 * lean, fb + 0.6 * lean, sa, sb, ha, hb - 0.1 * lean]
      : [p, fa - sway, fb + sway, sa, sb, ha, hb]);
  const A = ARM_POSE[k || 'down'], caps = [];
  for (const sd of ['r', 'l']) {
    const [s, el, w] = A[sd].map(([f, s2, h]) => [f + shear(h), s2, h]);
    const l = Math.hypot(w[0] - el[0], w[1] - el[1], w[2] - el[2]) || 1, hd = [w[0] + (w[0] - el[0]) / l * HAND_EXT, w[1] + (w[1] - el[1]) / l * HAND_EXT, w[2] + (w[2] - el[2]) / l * HAND_EXT];
    caps.push([sd + 'arm', s, el], [sd + 'arm', el, hd]);
  }
  return (e._hs = { t, ang: e.ang, boxes, caps, pose: k || 'down' });
}
// 線 P(t) = (ax,ay,az) + (dx,dy,kz)×t（t は 0〜L）が体のどの部位に最初に入るか。{ t, part }。
// pad は箱の余白（横・前後。腕は太さに足す）、padH は上下の余白。無くした部位はすりぬける
function bodyHit(e, ax, ay, az, dx, dy, kz, L, pad, padH) {
  const ca = Math.cos(e.ang), sa = Math.sin(e.ang), rx = ax - e.x, ry = ay - e.y;
  const f0 = rx * ca + ry * sa, fd = dx * ca + dy * sa, s0 = -rx * sa + ry * ca, sd = -dx * sa + dy * ca;
  const h0 = (az === undefined ? 1.2 : az) - bodyBase(e), hd = az === undefined ? 0 : kz;
  const H = hitShape(e);
  let best = null;
  for (const [part, fa, fb, sa0, sb, ha, hb] of H.boxes) {
    if (e.parts[part].lost) continue;
    let t0 = 0, t1 = L, ok = true;
    for (const [p, d, lo, hi] of [[f0, fd, fa - pad, fb + pad], [s0, sd, sa0 - pad, sb + pad], [h0, hd, ha - padH, hb + padH]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { ok = false; break; } continue; }
      let a = (lo - p) / d, b = (hi - p) / d; if (a > b) { const s = a; a = b; b = s; }
      if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) { ok = false; break; }
    }
    if (ok && (!best || t0 < best.t)) best = { t: t0, part };
  }
  // 腕（棒）：線と棒のいちばん近いところが太さより近ければ当たり。入った所は近い点から少し手前
  const dl = Math.hypot(fd, sd, hd) || 1;
  for (const [part, P, Q, cr] of H.caps) {
    if (e.parts[part].lost) continue;
    const r = (cr || ARM_R) + pad;   // 4つ目は棒の太さ（敵性体の腕。人は ARM_R）
    const c = segClosest(f0, s0, h0, fd * L, sd * L, hd * L, P, Q);
    if (c.d2 >= r * r) continue;
    const t = Math.max(0, c.s * L - Math.sqrt(r * r - c.d2) / dl);
    if (!best || t < best.t) best = { t, part };
  }
  return best;
}
// 線分 p+u×s（s 0〜1）と線分 P→Q のいちばん近い所。{ s, d2（距離の2乗） }
function segClosest(px, py, pz, ux, uy, uz, P, Q) {
  const vx = Q[0] - P[0], vy = Q[1] - P[1], vz = Q[2] - P[2], wx = px - P[0], wy = py - P[1], wz = pz - P[2];
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz;
  const D = a * c - b * b;
  let s = D > 1e-12 ? clamp((b * e - c * d) / D, 0, 1) : 0, t = c > 1e-12 ? (b * s + e) / c : 0;
  if (t < 0) { t = 0; s = a > 1e-12 ? clamp(-d / a, 0, 1) : 0; } else if (t > 1) { t = 1; s = a > 1e-12 ? clamp((b - d) / a, 0, 1) : 0; }
  const x = wx + ux * s - vx * t, y = wy + uy * s - vy * t, z = wz + uz * s - vz * t;
  return { s, d2: x * x + y * y + z * z };
}
function speedOf(u) {
  if (u.mon) return monSpeed(u);
  let s = C.SPEED * (u.style === 'melee' || u.style === 'stealth' ? 1.12 : 1);
  s *= legMob(u);
  s *= leadK(C.LEAD_MOB, u.weights);   // 重り：1つならまだ動ける・4つ（最大）でも、ほんの少しは歩ける（跳ぶ・瞬移はできない）
  if (u.slowT > 0) s *= C.SNARE_SLOW;
  if (u.has('toumei')) s *= 0.85;
  s *= wtMob(u);   // 持っているギアの重さ（機関砲は重いので遅い）
  if (tkTate(u)) s *= GEARS.tateken.tate.slow;
  const si = shieldInfo(u); if (si && si.full) s *= 0.5;
  return s;
}
function calcLeak(u) {
  if (u.mon) return 0;   // 敵性体はエーテルが漏れない
  let l = 0;
  for (const p of PARTS) { const q = u.parts[p]; l += q.lost ? 0.66 : Math.min(0.3, q.wound * 0.009); }   // 失った部位 0.55→0.66（2026-12-21 欠損の漏れを1.2倍）
  return l * LEAK_K;
}
