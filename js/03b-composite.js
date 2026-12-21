'use strict';
// ===== 合成弾：右手（メイン）と左手（サブ）の弾のギアを合わせて、1つの弾にして撃つ =====
// ・両手に弾をつくるギア（直射弾・炸裂弾・曲射弾・追尾弾）を起動しているときだけ。Q（スマホは「合成」）で始める
// ・合成には C.COMP_T 秒かかる。その間は両手とも撃てない（動ける・跳べる）。エーテルは両方のギアの分を始めに払う
// ・できあがったら、次の左クリック（または Q）で合成弾を撃つ。撃ったあとは両手とも少し撃てない
// ・どちらかのギアを持ちかえる・腕をなくす・離脱すると、合成は消える（エーテルはもどらない）
// 2つのちがう弾 → 両方の特性をあわせ持つ。同じ弾どうし → 元の特性が強くなる
// 2026-12-20 作り直し（ユーザーの指示）：弾の数は1つ分（同じ弾どうしはその数、ちがう弾は2つの数のまん中）にして、そのぶん1発を重く。
//  合計の威力は、2つのギアを1回ずつ撃った合計の ちがう弾 約1.25倍・同じ弾 約1.45倍（前はどれも約1.2倍で、弾の数が2つ分あった）
//  参考：1回分の合計 直射弾 4.2×8=33.6・炸裂弾 9×3=27・曲射弾 4.6×6=27.6・追尾弾 2.9×6=17.4。曲がり turn は 03-combat の 2.4rad/秒 にかける倍率（追尾弾そのものは 0.8）
C.COMP_T = 1.5;      // 合成にかかる秒数
C.COMP_COST = 1.1;   // エーテル：両方のギアの1回分の合計 × これ
C.COMP_CD = 1.6;     // 撃ったあと両手とも撃てない秒数
const CBUL = {
  // 同じ弾どうし：元の特性がもっと強くなる（合計 約1.45倍）
  'choku+choku':         { nm: '穿弾',   sub: 'straight', n: 8, dmg: 12,  spd: 125, rng: 82, spr: 0.02,  smul: 2.6, cs: 0.5,
                           d: '直射弾×直射弾。重く速い弾が8発。まっすぐ遠くまで届き、障壁を大きく削る。' },
  'sakuretsu+sakuretsu': { nm: '轟爆弾', sub: 'blast',    n: 3, dmg: 26,  spd: 50,  rng: 60, spr: 0.05,  smul: 1.2, rad: 10, bld: 60, cs: 0.66,
                           d: '炸裂弾×炸裂弾。とても大きく爆ぜる重い弾が3発。建物も大きく壊す。' },
  'kyoku+kyoku':         { nm: '千曲弾', sub: 'curve',    n: 6, dmg: 13.4, spd: 70, rng: 82, spr: 0,     smul: 1.2, cs: 0.46,
                           d: '曲射弾×曲射弾。重い曲がる弾が6発。速く、遠くまで回りこむ。' },
  'tsuibi+tsuibi':       { nm: '群追弾', sub: 'homing',   n: 6, dmg: 8.4, spd: 56,  rng: 88, spr: 0.5,   smul: 1.0, turn: 1.45, cs: 0.44,
                           d: '追尾弾×追尾弾。追尾弾よりずっとよく曲がって追いかける重い弾が6発。遠くまで届く。' },
  // ちがう弾どうし：両方の特性をあわせ持つ（合計 約1.25倍）
  'choku+sakuretsu':     { nm: '迅爆弾', sub: 'blast',    n: 5, dmg: 15,  spd: 85,  rng: 62, spr: 0.035, smul: 1.4, rad: 5, bld: 22, cs: 0.52,
                           d: '直射弾×炸裂弾。速くまっすぐ飛んで、当たると爆ぜる弾が5発。' },
  'choku+kyoku':         { nm: '鋭曲弾', sub: 'curve',    n: 7, dmg: 11,  spd: 90,  rng: 70, spr: 0,     smul: 1.6, cs: 0.46,
                           d: '直射弾×曲射弾。曲がって回りこむうえに、速くて重い弾が7発。障壁もよく削る。' },
  'choku+tsuibi':        { nm: '疾追弾', sub: 'homing',   n: 7, dmg: 9,   spd: 78,  rng: 74, spr: 0.25,  smul: 1.4, turn: 1.0, cs: 0.44,
                           d: '直射弾×追尾弾。速く飛びながら相手を追いかける重い弾が7発。' },
  'kyoku+sakuretsu':     { nm: '回爆弾', sub: 'curve',    n: 4, dmg: 17,  spd: 56,  rng: 66, spr: 0,     smul: 1.1, rad: 5, bld: 20, cs: 0.56,
                           d: '曲射弾×炸裂弾。物かげへ回りこんで爆ぜる弾が4発。' },
  'sakuretsu+tsuibi':    { nm: '追爆弾', sub: 'homing',   n: 4, dmg: 14,  spd: 50,  rng: 70, spr: 0.4,   smul: 1.1, rad: 5, bld: 18, turn: 0.95, cs: 0.56,
                           d: '炸裂弾×追尾弾。相手を追いかけて、当たると爆ぜる弾が4発。' },
  'kyoku+tsuibi':        { nm: '誘曲弾', sub: 'curve',    n: 6, dmg: 9.4, spd: 60,  rng: 76, spr: 0,     smul: 1.0, homeEnd: true, turn: 1.1, cs: 0.46,
                           d: '曲射弾×追尾弾。決めた線を曲がって飛び、線の終わりからは相手を追いかける重い弾が6発。' },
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
  if (u.tr < cost + 1) { notifyUnit(u, 'toast', 'エーテルが足りない'); return false; }
  u.tr -= cost; u.comp = { key: k.key, gm: k.gm, gs: k.gs, t: 0, ready: false };
  notifyUnit(u, 'toast', '合成中：' + k.c.nm);
  if (typeof sndGear === 'function') sndGear(u, k.gm);
  S.nComp = (S.nComp || 0) + 1;
  return true;
}
// 毎ステップ：合成を進める。ギアを持ちかえたら消える
function compTick(u, dt) {
  const c = u.comp; if (!c) return;
  if (!u.alive || u.gear('m') !== c.gm || u.gear('s') !== c.gs || !u.canUse('m', c.gm) || !u.canUse('s', c.gs)) {
    u.comp = null; if (u.alive) notifyUnit(u, 'toast', '合成が消えた'); return;
  }
  if (c.ready) return;
  c.t += dt;
  if (c.t >= C.COMP_T) {
    c.ready = true;
    notifyUnit(u, 'toast', '合成弾：' + CBUL[c.key].nm + '　撃てる'); notifyUnit(u, 'banner');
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
