'use strict';
// ===== 合成弾：右手（メイン）と左手（サブ）の弾のギアを合わせて、1つの弾にして撃つ =====
// ・両手に弾をつくるギア（直射弾・炸裂弾・曲射弾・追尾弾）を起動しているときだけ。Q（スマホは「合成」）で始める
// ・合成には C.COMP_T 秒かかる。その間は両手とも撃てない（動ける・跳べる）。エーテルは両方のギアの分を始めに払う
// ・できあがったら、次の左クリック（または Q）で合成弾を撃つ。撃ったあとは両手とも少し撃てない
// ・どちらかのギアを持ちかえる・腕をなくす・離脱すると、合成は消える（エーテルはもどらない）
// 2つのちがう弾 → 両方の特性をあわせ持つ。同じ弾どうし → 元の特性が強くなる
// 1発の合計の威力は、2つのギアを1回ずつ撃った合計のおよそ1.2倍（合成の時間と、撃ったあと両手が止まる分）
C.COMP_T = 1.5;      // 合成にかかる秒数
C.COMP_COST = 1.1;   // エーテル：両方のギアの1回分の合計 × これ
C.COMP_CD = 1.6;     // 撃ったあと両手とも撃てない秒数
const CBUL = {
  // 同じ弾どうし：強くなる
  'choku+choku':         { nm: '穿弾',   sub: 'straight', n: 4,  dmg: 17,  spd: 115, rng: 72, spr: 0.012, smul: 2.3, cs: 0.5,
                           d: '直射弾×直射弾。数をしぼって重く速くした弾。まっすぐ遠くまで届き、障壁を大きく削る。' },
  'sakuretsu+sakuretsu': { nm: '轟爆弾', sub: 'blast',    n: 3,  dmg: 15,  spd: 42,  rng: 56, spr: 0.06,  smul: 1.1, rad: 9, bld: 45, cs: 0.6,
                           d: '炸裂弾×炸裂弾。大きく爆ぜる重い弾。建物も大きく壊す。' },
  'kyoku+kyoku':         { nm: '千曲弾', sub: 'curve',    n: 14, dmg: 3.9, spd: 62,  rng: 72, spr: 0,     smul: 1.0, cs: 0.36,
                           d: '曲射弾×曲射弾。曲がる弾がたくさん続く。遠くまで届き、広くばらける。' },
  'tsuibi+tsuibi':       { nm: '群追弾', sub: 'homing',   n: 12, dmg: 3.5, spd: 50,  rng: 82, spr: 0.55,  smul: 0.8, turn: 1.8, cs: 0.34,
                           d: '追尾弾×追尾弾。よく曲がって追いかける弾の群れ。遠くまで届く。' },
  // ちがう弾どうし：両方の特性
  'choku+sakuretsu':     { nm: '迅爆弾', sub: 'blast',    n: 5,  dmg: 10,  spd: 82,  rng: 62, spr: 0.04,  smul: 1.2, rad: 4.5, bld: 18, cs: 0.46,
                           d: '直射弾×炸裂弾。速くまっすぐ飛んで、当たると爆ぜる。' },
  'choku+kyoku':         { nm: '鋭曲弾', sub: 'curve',    n: 8,  dmg: 7.5, spd: 88,  rng: 68, spr: 0,     smul: 1.4, cs: 0.42,
                           d: '直射弾×曲射弾。曲がって回りこむうえに、速くて重い。障壁もよく削る。' },
  'choku+tsuibi':        { nm: '疾追弾', sub: 'homing',   n: 8,  dmg: 6.8, spd: 72,  rng: 72, spr: 0.25,  smul: 1.2, turn: 1.3, cs: 0.4,
                           d: '直射弾×追尾弾。速く飛びながら相手を追いかける。' },
  'kyoku+sakuretsu':     { nm: '回爆弾', sub: 'curve',    n: 4,  dmg: 11,  spd: 52,  rng: 66, spr: 0,     smul: 1.0, rad: 4.5, bld: 16, cs: 0.5,
                           d: '曲射弾×炸裂弾。物かげへ回りこんで爆ぜる。' },
  'sakuretsu+tsuibi':    { nm: '追爆弾', sub: 'homing',   n: 4,  dmg: 10,  spd: 46,  rng: 70, spr: 0.4,   smul: 1.0, rad: 4.5, bld: 14, turn: 1.1, cs: 0.5,
                           d: '炸裂弾×追尾弾。相手を追いかけて、当たると爆ぜる。' },
  'kyoku+tsuibi':        { nm: '誘曲弾', sub: 'curve',    n: 10, dmg: 4.6, spd: 56,  rng: 74, spr: 0,     smul: 0.9, homeEnd: true, turn: 1.4, cs: 0.38,
                           d: '曲射弾×追尾弾。決めた線を曲がって飛び、線の終わりからは相手を追いかける。' },
};
const compKey = (a, b) => [a, b].sort().join('+');
// いま合成できるか：両手とも弾をつくるギアで、使える腕なら合成の中身を返す
function compOf(u) {
  const gm = u.gear('m'), gs = u.gear('s');
  if (!gm || !gs || GEARS[gm].type !== 'shoot' || GEARS[gs].type !== 'shoot' || !u.canUse('m', gm) || !u.canUse('s', gs)) return null;
  const c = CBUL[compKey(gm, gs)];
  return c ? { key: compKey(gm, gs), c, gm, gs } : null;
}
function startComp(u) {
  const k = compOf(u);
  if (!k || u.comp || !u.alive) return false;
  if (u.cd.m > 0 || u.cd.s > 0) return false;
  const cost = (GEARS[k.gm].cost + GEARS[k.gs].cost) * C.COMP_COST;
  if (u.tr < cost + 1) { if (u.isPlayer) toast('エーテルが足りない'); return false; }
  u.tr -= cost; u.comp = { key: k.key, gm: k.gm, gs: k.gs, t: 0, ready: false };
  if (u.isPlayer) toast('合成中：' + k.c.nm);
  if (typeof sndGear === 'function') sndGear(u, k.gm);
  S.nComp = (S.nComp || 0) + 1;
  return true;
}
// 毎ステップ：合成を進める。ギアを持ちかえたら消える
function compTick(u, dt) {
  const c = u.comp; if (!c) return;
  if (!u.alive || u.gear('m') !== c.gm || u.gear('s') !== c.gs || !u.canUse('m', c.gm) || !u.canUse('s', c.gs)) {
    u.comp = null; if (u.isPlayer && u.alive) toast('合成が消えた'); return;
  }
  if (c.ready) return;
  c.t += dt;
  if (c.t >= C.COMP_T) {
    c.ready = true;
    if (u.isPlayer) { toast('合成弾：' + CBUL[c.key].nm + '　撃てる'); if (typeof sndUi === 'function') sndUi('banner'); }
  }
}
// できあがった合成弾を撃つ
function fireComp(u, tx, ty) {
  const c = u.comp; if (!c || !c.ready) return false;
  const D = Object.assign({ type: 'shoot', cost: 0, cd: C.COMP_CD, comp: c.key }, CBUL[c.key]);
  u.comp = null;
  const ok = fire(u, 'm', c.gm, tx, ty, D);
  setCd(u, 'm', C.COMP_CD); setCd(u, 's', C.COMP_CD);
  if (ok) S.nCompShot = (S.nCompShot || 0) + 1;
  return ok;
}
// 弾のギアを使うときの入口（useGear から）：合成中は撃てない・できていれば左手の分も合成弾になる
//   opt（Q）：合成を始める／できていれば撃つ。戻り値 undefined のときは、ふつうに撃つ
function compUse(u, side, tx, ty, opt) {
  if (u.comp) return u.comp.ready && side === 'm' ? fireComp(u, tx, ty) : false;
  if (opt && side === 'm') return startComp(u);
  return undefined;
}

// ---- AI：両手が弾のギアで、近くに敵がいなくて余裕があるとき、ときどき合成して撃つ ----
function aiComp(u, e, d, dt, myLos) {
  if (u.comp) return;
  const k = compOf(u); if (!k) return;
  if (u.tr / u.maxT < 0.4 || d > k.c.rng * 0.85 || d < 14) return;
  if (!myLos && k.c.sub !== 'curve' && k.c.sub !== 'homing') return;
  if (S.units.some(o => o.alive && o.team !== u.team && Math.hypot(o.x - u.x, o.y - u.y) < 13)) return;
  if (Math.random() < dt * 0.5) startComp(u);
}
