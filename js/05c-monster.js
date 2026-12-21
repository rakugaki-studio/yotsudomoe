'use strict';
// ===== 討伐（monster）：自分の部隊（自分＋NPC 3人）で、町に現れる「敵性体」の波を勝ちぬく =====
// 2026-12-21 ユーザー「モンスターと戦うモードを追加」。参考の絵は既存マンガの敵なので、形・名前・模様はまねず、
//  役わりだけ取り入れたオリジナル。同じ日に「種類と量を増やし、少し強く、攻撃がワンパターン、最後に人型の強い敵（特殊なギア）」：
//  斥候虫（群れ・光の玉・3連・飛びかかり）・羽虫（空から急降下）・鉤腕（なぎ払い・回転・鉤投げで引き寄せ・つかみ・とびかかり）・
//  砲甲（山なりの砲撃・踏みつけ。目は背中のうしろ）・巣母（動かない、斥候虫を生む・酸）・穿孔獣（地中から飛び出す・岩を吐く・もぐる時の地ゆれ）、
//  最後に人型の「残響」（町に残ったエーテルが隊員の形をとったもの。ふつうの隊員と同じ体で、特殊ギア 穿光・重界・影分け・瞬斬）。
// 敵性体は Unit（部隊 1）として持つ：弾・斬り・爆発・索敵・NPC のねらいはそのまま使える。u.mon に種類と状態。
//  部位：頭＝弱点の「目」、胴＝装甲（弾がききにくい）、腕は鉤腕だけ。そのほかは無い（lost、漏出はしない＝calcLeak）
//  地中にいる穿孔獣は u.under：当たらない・見えない（レーダーには出る）。羽虫は u.mon.fly（monFlyMove で飛ぶ）
//  残響（u.boss）と影（u.clone）は u.mon を持たないふつうの隊員（AI は 04-ai.js、特殊ギアは bossTick）
// 波は MON_WAVES。全部たおせば勝ち、部隊が全員離脱すると負け。波を撃退するたびに、生きている隊員のエーテルが全回復する
MODE_JP.monster = '討伐';
const MON_TEAM = { nm: '敵性体', col: '#b0643c', ink: '#4a2a1a', lt: '#e2b48e' };   // 錆の色（見た目は 06h-monster.js）
let MON_TEAM_SAVE = null;
// 討伐のあいだだけ、部隊1の名前と色を「敵性体」にする（ほかのモードではもとにもどす）
function monTeamSwap(on) {
  if (!MON_TEAM_SAVE) MON_TEAM_SAVE = { ...TEAMS[1] };
  Object.assign(TEAMS[1], on ? MON_TEAM : MON_TEAM_SAVE);
}
// 種類ごとの数字。hp：部位の耐久（書いていない部位は無い）・armor：その部位への傷の倍率（1より小さいほど固い）・pts：撃破点
//  eye：目の向き（'front' 前・'back' うしろ・'any' どこからでも見える）
const MON = {
  mushi: { nm: '斥候虫', d: '群れで来る小型。離れて光の玉を撃ち（ときどき3連）、近いと飛びかかってかみつく。前の目が弱点', r: 0.8, R: 1.4, spd: 7.2, pts: 1, eye: 'front',
    hp: { head: 16, torso: 60 }, armor: { head: 1.8, torso: 0.8 },
    shot: { dmg: 7, spd: 38, rng: 42, cd: 1.8, err: 0.05 }, bite: { dmg: 12, rng: 1.7, cd: 1.0 }, lunge: { min: 4, max: 10, cd: 5, dmg: 14 }, keep: 15 },
  hane: { nm: '羽虫', d: '空を飛ぶ小型。頭の上を回り、ためてから急降下して体当たりする。外れると地面で少し止まる。腹の目が弱点', r: 0.7, R: 1.5, spd: 9.5, pts: 1, eye: 'any', fly: 4.8,
    hp: { head: 12, torso: 36 }, armor: { head: 1.8, torso: 0.9 }, dive: { dmg: 15, cd: 3.4, wind: 0.5, spd: 22 } },
  kagi:  { nm: '鉤腕', d: '人を捕まえる二足の大型。鎌でなぎ払い、囲まれると回転斬り、離れると鉤を投げて引き寄せる。つかんだ相手をしめつける。胸の目が弱点。腕は落とせる', r: 1.05, R: 3.6, spd: 8.6, pts: 3, eye: 'front',
    hp: { head: 52, torso: 320, rarm: 95, larm: 95 }, armor: { head: 2.0, torso: 0.35, rarm: 0.6, larm: 0.6 },
    claw: { dmg: 26, rng: 3.6, arc: 1.15, cd: 1.5, wind: 0.42 }, spin: { dmg: 22, rad: 4.3, cd: 7, wind: 0.55 },
    hook: { min: 7, max: 22, cd: 9, spd: 46, dmg: 8 }, grab: { rng: 3.0, t: 3.4, dps: 8, cd: 10, brk: 55 }, leap: { min: 8, max: 22, cd: 6 } },
  hou: { nm: '砲甲', d: '背に砲を負った重い四つ脚。遠くの相手へ山なりの砲弾を撃ちこみ（落ちる所に印）、近づかれると踏みつける。前は固く、目は背中のうしろ（大きい）。爆発に弱い', r: 1.5, R: 2.9, spd: 4.2, pts: 4, eye: 'back', blastK: 1.5,
    hp: { head: 64, torso: 440 }, armor: { head: 1.8, torso: 0.28 },
    shell: { dmg: 22, rad: 3.4, cd: 5.2, rng: 70, n: 2, delay: 1.4, bld: 30 }, stomp: { dmg: 20, rad: 4.6, cd: 3, wind: 0.5 }, keep: 34 },
  su: { nm: '巣母', d: '動かない大きな袋。斥候虫を生みつづけ、酸のかたまりを吐く（当たると足が遅くなる）。上の目が弱点。爆発に弱い。早くたおすほど楽になる', r: 2.2, R: 3.6, spd: 0, pts: 5, eye: 'any', blastK: 1.5,
    hp: { head: 90, torso: 540 }, armor: { head: 1.6, torso: 0.3 }, spawn: { cd: 8, max: 3 }, acid: { dmg: 16, rad: 3.2, cd: 5, rng: 55, delay: 1.0, slow: 2.5 } },
  kujira: { nm: '穿孔獣', d: '地中を進み、足もとから飛び出す巨大な敵。立っている間は岩を吐き、もぐるときは地面がゆれる（跳べばかわせる）。開いた口の奥の目が弱点', r: 2.8, R: 10, spd: 12, pts: 10, eye: 'front',
    hp: { head: 220, torso: 1900 }, armor: { head: 1.6, torso: 0.18 },   // 2026-12-21 試し：目 300 では NPC 3人が5回の飛び出しで 50 しか削れなかった→180→（強く）220
    up: 15, under: [6, 9], burst: { dmg: 32, rad: 7 }, bite: { dmg: 38, rng: 11, arc: 0.5, cd: 3.4, wind: 0.9 },
    spit: { dmg: 26, rad: 3.6, n: 4, cd: 5.5, min: 12, rng: 60, delay: 1.2, bld: 60 }, quake: { dmg: 20, rings: [4, 8, 12], dt: 0.2 } },
  boss: { nm: '残響', pts: 15, boss: true },   // 人型（makeBoss）。撃破で部隊に 15 点
};
const MON_WAVES = [
  { mushi: 12, kagi: 2, hane: 6 },   // 2026-12-21「討伐は5波に」：前の1・2波目をまとめた
  { mushi: 8, kagi: 1, hou: 1, su: 1 },
  { mushi: 10, kagi: 3, hane: 6, hou: 2 },
  { kujira: 1, kagi: 2, mushi: 6, hou: 1, su: 1 },
  { boss: 1, mushi: 4, hane: 3 },   // 最終波：人型の残響
];
// 短い（mwave 3）：1・2波目と最終波
const monWaveList = () => (S.opts.mwave === 3 ? [MON_WAVES[0], MON_WAVES[1], MON_WAVES[4]] : MON_WAVES);
const MON_GAP = 12;   // 波と波のあいだの秒

// ===== 敵性体をつくる =====
function makeMon(kind) {
  const D = MON[kind];
  const u = new Unit(1, D.nm, 'attacker', [null, null, null, null], [null, null, null, null], 100);
  u.mon = { kind, st: kind === 'kujira' ? 'under' : 'move', stT: 0, cdA: 1 + Math.random() * 2, cdB: 2, cdG: 3, cdL: 2, cdS: 3, cdH: 4, path: null, pathT: 0, gx: 0, gy: 0, taken: 0, rise: kind === 'kujira' ? 0 : 1,
    sgn: Math.random() < 0.5 ? 1 : -1, flipT: 0, rush: false, lp: null, stuckT: 0, held: null, open: true, R: D.R, fly: !!D.fly, kids: 0 };
  u.r = D.r; u.power = 1; u.maxT = u.tr = 1e6;
  for (const p of PARTS) { const hp = D.hp[p]; Object.assign(u.parts[p], hp ? { hp, max: hp, lost: false, wound: 0 } : { hp: 0, max: 0, lost: true, wound: 0 }); }
  if (kind === 'kujira') { u.under = true; u.anchor = true; }
  if (kind === 'su') u.anchor = true;
  return u;
}
// 部位への傷の倍率（armor）。装甲は、障壁ごと撃ちぬく弾（重銃）と斬りにはややききやすい
function monArmor(u, part, o) {
  let k = MON[u.mon.kind].armor[part] ?? 1;
  if (k < 1) { if (o.pierce) k += (1 - k) * 0.55; else if (o.melee) k = Math.min(1, k * 1.8); }
  if (o.blast && MON[u.mon.kind].blastK) k *= MON[u.mon.kind].blastK;   // 爆発に弱い（砲甲・巣母 1.5倍。2026-12-21）
  return k;
}
// 足の速さ（重り・糸・仕掛けはききめあり）
function monSpeed(u) {
  let s = MON[u.mon.kind].spd * leadK(C.LEAD_MOB, u.weights);
  if (u.slowT > 0) s *= C.SNARE_SLOW;
  if (u.mon.kind === 'kagi' && u.parts.rarm.lost && u.parts.larm.lost) s *= 0.8;
  return s;
}

// ===== 当たりの形（02-unit.js hitShape から）：体の向きの座標 [部位, f前の下限・上限, s右の下限・上限, h高さの下限・上限]。
//  腕は [部位, 肩, ひじ, 手先, 太さ] の棒（bodyHit は棒の4つ目の太さを使う）。見た目（06h-monster.js）と同じ数字
// 鉤腕の腕：構え（ふだん・ふりかぶり・なぎ払い・つかむ・回転・投げ）ごとの [肩, ひじ, 鉤の先]（右腕。左は s を反対に）
const KAGI_ARM = {
  idle:   [[0.05, 0.66, 2.85], [0.55, 1.18, 1.9], [1.45, 0.9, 1.0]],
  raise:  [[0.05, 0.66, 2.85], [0.2, 1.25, 3.3], [0.4, 1.0, 4.3]],
  strike: [[0.05, 0.66, 2.85], [1.0, 0.7, 2.3], [2.7, -0.3, 1.7]],
  grab:   [[0.05, 0.66, 2.85], [1.0, 0.65, 2.4], [1.9, 0.15, 1.9]],
  spin:   [[0.05, 0.66, 2.85], [0.3, 1.7, 2.6], [0.1, 3.0, 2.2]],
  throw:  [[0.05, 0.66, 2.85], [-0.4, 1.0, 3.4], [-1.2, 0.9, 3.9]],
};
function kagiPose(u) {
  const m = u.mon, sd = m.side || 'r';
  if (m.st === 'swind') return { r: 'raise', l: 'raise' };
  if (m.st === 'spin') return { r: 'spin', l: 'spin' };
  const st = m.st === 'wind' ? 'raise' : m.st === 'strike' ? 'strike' : m.st === 'grab' ? 'grab' : m.st === 'hwind' ? 'throw' : m.st === 'hthrow' ? 'strike' : 'idle';
  return { r: sd === 'r' || st === 'grab' ? st : 'idle', l: sd === 'l' && st !== 'grab' ? st : 'idle' };
}
function kujiraSpine(u) {   // 体の背骨の点 [f, h]（地面から口まで）。rise 0＝地中・1＝立ち上がった
  const k = u.mon.rise, sink = (1 - k) * 9;
  return [[-4.2, -3], [-2.4, 0.8], [-0.4, 3.9], [1.6, 6.2], [3.3, 7.7]].map(([f, h]) => [f, h * (0.35 + 0.65 * k) - sink]);
}
function monShape(e) {
  const t = S ? S.t : 0, m = e.mon;
  if (e._hs && e._hs.t === t && e._hs.ang === e.ang) return e._hs;
  const boxes = [], caps = [];
  if (m.kind === 'mushi') {
    boxes.push(['torso', -0.95, 0.65, -0.62, 0.62, 0.22, 1.2], ['head', 0.6, 0.92, -0.26, 0.26, 0.5, 0.98]);
  } else if (m.kind === 'hane') {   // 横に広い羽・細い胴、腹の下に目
    boxes.push(['torso', -0.7, 0.55, -0.25, 0.25, 0.25, 0.75], ['torso', -0.35, 0.2, -1.05, 1.05, 0.55, 0.7], ['head', 0.05, 0.45, -0.2, 0.2, 0.0, 0.28]);
  } else if (m.kind === 'kagi') {
    // 細長い胸・垂れた腹・腰・脚2本・金づちの頭（ここまで胴）と、胸の縦の切れ目の目（頭＝弱点）。06h-monster.js の形に合わせる
    boxes.push(['torso', -0.55, 0.45, -0.58, 0.58, 1.5, 3.1], ['torso', -0.95, -0.1, -0.46, 0.46, 1.0, 2.1], ['torso', -0.3, 0.25, -0.3, 0.3, 0.65, 1.5],
      ['torso', -0.3, 0.35, 0.22, 0.5, 0, 0.95], ['torso', -0.3, 0.35, -0.5, -0.22, 0, 0.95], ['torso', 0.45, 0.8, -0.5, 0.5, 3.1, 3.35],
      ['head', 0.45, 0.7, -0.17, 0.17, 2.2, 2.74]);
    const P = kagiPose(e);
    for (const sd of ['r', 'l']) {
      const A = KAGI_ARM[P[sd]].map(([f, s, h]) => [f, sd === 'r' ? s : -s, h]), part = sd + 'arm';
      caps.push([part, A[0], A[1], 0.24], [part, A[1], A[2], 0.2]);
    }
  } else if (m.kind === 'hou') {   // 胴（四つ脚の台）・前の盾板・背の砲・脚4本、背中のうしろに目
    boxes.push(['torso', -1.25, 1.2, -1.0, 1.0, 0.75, 2.05], ['torso', 1.15, 1.5, -1.05, 1.05, 0.55, 2.35], ['torso', -0.6, 0.5, -0.4, 0.4, 2.0, 2.9]);
    for (const [f, s] of [[0.85, 0.85], [0.85, -0.85], [-0.85, 0.85], [-0.85, -0.85]]) boxes.push(['torso', f - 0.22, f + 0.22, s - 0.22, s + 0.22, 0, 0.8]);
    boxes.push(['head', -1.75, -1.15, -0.6, 0.6, 1.2, 2.3]);   // 2026-12-21「砲甲の弱点をもっと当てやすく」：0.4×0.68×0.6 → 0.6×1.2×1.1
  } else if (m.kind === 'su') {   // 大きな袋と、上の目
    boxes.push(['torso', -1.55, 1.55, -1.55, 1.55, 0, 2.55], ['head', -0.42, 0.42, -0.42, 0.42, 2.5, 3.1]);
  } else if (m.kind === 'kujira' && !e.under) {
    const sp = kujiraSpine(e);
    for (let i = 0; i < sp.length - 1; i++) {
      const f = (sp[i][0] + sp[i + 1][0]) / 2, h = (sp[i][1] + sp[i + 1][1]) / 2;
      if (h + 1.6 > 0) boxes.push(['torso', f - 1.3, f + 1.3, -2.0, 2.0, Math.max(0, h - 1.6), h + 1.6]);
    }
    const [hf, hc] = sp[sp.length - 1];
    if (hc > 1) {
      // 口のまわり（上下左右のくちびる）。前はあいていて、奥に目（頭）。閉じているあいだは前にふた
      boxes.push(['torso', hf - 1.1, hf + 0.8, -2.0, 2.0, hc - 2.0, hc - 0.8], ['torso', hf - 1.1, hf + 0.8, -2.0, 2.0, hc + 0.8, hc + 2.0],
        ['torso', hf - 1.1, hf + 0.8, 0.8, 2.0, hc - 0.8, hc + 0.8], ['torso', hf - 1.1, hf + 0.8, -2.0, -0.8, hc - 0.8, hc + 0.8]);
      boxes.push(['head', hf + 0.25, hf + 0.85, -0.72, 0.72, hc - 0.7, hc + 0.7]);
      if (!m.open) boxes.push(['torso', hf + 0.85, hf + 1.3, -0.95, 0.95, hc - 0.95, hc + 0.95]);
    }
  }
  return (e._hs = { t, ang: e.ang, boxes, caps, pose: 'mon' });
}
// 弱点（目）のまん中（世界の x, y, 高さ）。NPC はここをねらう。前の目は前の面の少し内側、うしろの目はうしろの面
function monWeak(e) {
  const H = monShape(e), b = H.boxes.find(x => x[0] === 'head'), eye = MON[e.mon.kind].eye;
  const ca = Math.cos(e.ang), sa = Math.sin(e.ang);
  if (!b) return { x: e.x, y: e.y, z: bodyBase(e) + 1.2 };
  const f = eye === 'front' ? b[2] - 0.05 : eye === 'back' ? b[1] + 0.05 : (b[1] + b[2]) / 2, s = (b[3] + b[4]) / 2, h = (b[5] + b[6]) / 2;
  return { x: e.x + f * ca - s * sa, y: e.y + f * sa + s * ca, z: bodyBase(e) + h };
}
// NPC（味方）が撃つ点：目が見える向きなら目、でなければ胴のまん中
function monAimPt(e, u) {
  const P = monWeak(e), eye = MON[e.mon.kind].eye, rel = Math.abs(angDiff(Math.atan2(u.y - e.y, u.x - e.x), e.ang));
  const vis = eye === 'any' || (eye === 'front' ? rel < 1.0 : rel > Math.PI - 1.45);   // うしろの目（砲甲）は横うしろからも見える
  if (vis && e.mon.open && !e.parts.head.lost) return P;
  const H = monShape(e), b = H.boxes[0];
  return { x: e.x, y: e.y, z: b ? bodyBase(e) + (b[5] + b[6]) / 2 : bodyBase(e) + 1 };
}

// ===== 動き =====
// ねらう相手：部隊0のいちばん近い人（見えていなければ遠く数える・ほかの鉤腕がつかんでいる人は後回し）
function monTarget(u) {
  const T = S.teams[u.team];
  let best = null, bd = 1e9;
  for (const e of S.units) {
    if (!e.alive || e.team === u.team || e.mon) continue;
    let d = Math.hypot(e.x - u.x, e.y - u.y);
    if (!T.seen.has(e)) d += 35;
    if (e.heldBy && e.heldBy !== u) d += 30;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
// 経路を歩く（1.2秒ごとに引きなおす）。動けなくなったら少し横へ
function monWalk(u, tx, ty) {
  const m = u.mon;
  if (!m.path || !m.path.length || S.t > m.pathT || Math.hypot(m.gx - tx, m.gy - ty) > 6) {
    m.gx = tx; m.gy = ty; m.pathT = S.t + 1.2;
    m.path = clearLine(u.x, u.y, tx, ty, u.r + 0.1) || m.fly ? [{ x: tx, y: ty }] : (findPath(u.x, u.y, tx, ty) || [{ x: tx, y: ty }]);
  }
  while (m.path.length > 1 && Math.hypot(m.path[0].x - u.x, m.path[0].y - u.y) < 1.6) m.path.shift();
  const p = m.path[0], dx = p.x - u.x, dy = p.y - u.y, l = Math.hypot(dx, dy);
  if (l < 0.6) { u.mvx = u.mvy = 0; return; }
  u.mvx = dx / l; u.mvy = dy / l;
  if (S.t > m.stuckT) {   // 0.8秒ごとに進みぐあいを見る
    if (m.lp && Math.hypot(u.x - m.lp.x, u.y - m.lp.y) < 0.5 && !u.air) { m.path = null; m.side0 = S.t + 0.7; m.sgn = -m.sgn; }
    m.lp = { x: u.x, y: u.y }; m.stuckT = S.t + 0.8;
  }
  if (S.t < (m.side0 || 0)) { const a = Math.atan2(u.mvy, u.mvx) + m.sgn * 1.3; u.mvx = Math.cos(a); u.mvy = Math.sin(a); }
}
const monFace = (u, a, dt, sp) => { u.ang += clamp(angDiff(a, u.ang), -(sp || 5) * dt, (sp || 5) * dt); };
// 横へまわりながら間合い keep をたもつ（斥候虫・砲甲）
function monOrbit(u, e, keep, k0) {
  const a = Math.atan2(e.y - u.y, e.x - u.x), d = Math.hypot(e.x - u.x, e.y - u.y), m = u.mon;
  const k = d < keep - 4 ? -0.8 : d > keep + 2 ? 0.6 : 0;
  u.mvx = Math.cos(a) * k - Math.sin(a) * m.sgn * (k0 ?? 1); u.mvy = Math.sin(a) * k + Math.cos(a) * m.sgn * (k0 ?? 1);
  const l = Math.hypot(u.mvx, u.mvy) || 1; u.mvx /= l; u.mvy /= l;
}
// 敵性体の攻撃の傷（障壁・刃の受けはそのままきく）
function monHit(u, e, dmg, part, knock) {
  damage(e, dmg, part || 'torso', u, { fx: u.x, fy: u.y, smul: 1.2, g: null });
  if (knock && e.alive && !e.lock) {
    const a = Math.atan2(e.y - u.y, e.x - u.x);
    e.dash = null; e.air = true; e.flingT = S.t; e.z = Math.max(e.z, (e.gz || 0) + 0.05);
    e.vx = Math.cos(a) * knock; e.vy = Math.sin(a) * knock; e.vz = Math.max(e.vz, knock * 0.6);
  }
}
// 少しあとに起きること（落ちてくる砲弾・岩・酸、地ゆれの輪）。S.mw.ev
function monLater(dt, f) { S.mw.ev.push({ t: S.t + dt, f }); }
// 印をつけた所へ、delay 秒あとに落ちる（砲弾・岩＝爆発、酸＝傷と足止め）。落ちる所は地面に赤茶の輪で見える
// ===== 味方 NPC の考え（04-ai.js aiThink から。2026-12-21「NPC をもっと賢く」）=====
// ねらう相手の点に足す：仲間をつかんでいる鉤腕は最優先・巣母（生みつづける）・弱った敵・近くの小型・地面で止まった羽虫。
//  地中の穿孔獣は撃てないので後回し。残響の影より本体
function monAiScore(u, k) {
  const e = k.e;
  if (!e.mon) return e.boss ? 0.3 : e.clone ? -0.25 : 0;
  const m = e.mon; let s = 0;
  if (m.held && m.held.alive && m.held.team === u.team) s += 1.2;
  if (m.kind === 'su') s += 0.45;
  else if (m.kind === 'hou') s += 0.2;
  if (e.under) s -= 1;
  if (m.st === 'stun') s += 0.4;
  if (k.d < 12 && (m.kind === 'mushi' || m.kind === 'kagi')) s += 0.3;
  const hf = e.parts.head.max ? e.parts.head.hp / e.parts.head.max : 1, tf = e.parts.torso.max ? e.parts.torso.hp / e.parts.torso.max : 1;
  return s + (1 - Math.min(hf, tf)) * 0.5;
}
// 戦い方（planFight のあと、行き先だけ直す）：砲甲は背中の目が見える側へ回る。鉤腕には近づきすぎない（つかまれる）。
//  立っている穿孔獣の口の前（かみつきの届く所）には立たない
function monAiFight(u, e) {
  const ai = u.ai, m = e.mon, d = Math.hypot(e.x - u.x, e.y - u.y), melee = prefRange(u, d) < 5;
  if (ai.pc) return;   // 高い所へ上がっている・上から撃っている（04-ai.js aiHigh）ときはそのまま
  const rel = Math.abs(angDiff(Math.atan2(u.y - e.y, u.x - e.x), e.ang));   // 0＝敵の正面・π＝真うしろ
  if (m.kind === 'hou' && rel < Math.PI - 0.9) {
    const r = melee ? 3 : clamp(d, 14, 26), side = angDiff(Math.atan2(u.y - e.y, u.x - e.x), e.ang) >= 0 ? 1 : -1;
    const a = e.ang + side * Math.min(Math.PI, rel + 1.2);   // 今いる側から、うしろへ少しずつ回る
    ai.goal = freePoint(clamp(e.x + Math.cos(a) * r, 6, C.MAP - 6), clamp(e.y + Math.sin(a) * r, 6, C.MAP - 6)); ai.strafing = false;
  } else if (m.kind === 'kagi' && !melee && d < 9 && m.st !== 'grab') {
    ai.goal = away(u, e, 12); ai.strafing = false;
  } else if (m.kind === 'kujira' && !e.under && d < 15 && rel < 0.8) {
    const a = e.ang + (angDiff(Math.atan2(u.y - e.y, u.x - e.x), e.ang) >= 0 ? 1.6 : -1.6);
    ai.goal = freePoint(clamp(e.x + Math.cos(a) * 16, 6, C.MAP - 6), clamp(e.y + Math.sin(a) * 16, 6, C.MAP - 6)); ai.strafing = false;
  }
}
// 大技の前ぶれを見た NPC の味方が、ch の確率で t 秒後によける。how：'side' 横へ・'back' 敵から離れる・'jump' 跳ぶ（地ゆれ）
function monEvade(src, v, how, t, ch) {
  if (!v || !v.alive || v.team === src.team || isHuman(v) || !v.ai || Math.random() > ch) return;
  monLater(Math.max(0, t), () => {
    if (!v.alive || v.lock || v.heldBy) return;
    if (how === 'jump') { if (!v.air) doJump(v, null); return; }
    if (v.air) return;
    const a = Math.atan2(v.y - src.y, v.x - src.x);
    startDash(v, how === 'back' ? a : a + (Math.random() < 0.5 ? 1.57 : -1.57), how === 'back' ? 4 : 3, 0.28);
  });
}
// まわり r m の NPC 全員に monEvade
function monEvadeAll(src, r, how, t, ch) { for (const v of S.units) if (v.alive && v.team !== src.team && Math.hypot(v.x - src.x, v.y - src.y) < r) monEvade(src, v, how, t, ch); }
// NPC の味方は、地面の印を見て ch の確率で外へ跳ぶ（いつもではない。見てから 0.25〜0.65 秒）
function monDodge(x, y, r, ch, by) {
  for (const v of S.units) {
    if (!v.alive || v.team === by.team || isHuman(v) || !v.ai || v.air || v.lock || Math.random() > ch) continue;
    const d0 = Math.hypot(v.x - x, v.y - y); if (d0 > r + 1) continue;
    monLater(0.25 + Math.random() * 0.4, () => {
      if (!v.alive || v.air || v.lock) return;
      const d = Math.hypot(v.x - x, v.y - y); if (d > r + 0.5) return;
      const a = d > 0.2 ? Math.atan2(v.y - y, v.x - x) : Math.random() * 6.283;
      startDash(v, a, r + 1.2 - d, 0.3);
    });
  }
}
function monStrike(u, x, y, P, kind) {
  x = clamp(x, 3, C.MAP - 3); y = clamp(y, 3, C.MAP - 3);
  const z = surfAt(x, y);
  addFx({ k: 'mmark', x, y, z, r: P.rad, life: P.delay, acid: kind === 'acid', ox: u.x, oy: u.y });
  monDodge(x, y, P.rad, 0.85, u);
  monLater(P.delay, () => {
    if (!S || S.over) return;
    if (kind === 'acid') {
      addFx({ k: 'macid', x, y, z, r: P.rad });
      for (const v of S.units) {
        if (!v.alive || v.team === u.team) continue;
        const d = Math.hypot(v.x - x, v.y - y);
        if (d > P.rad + bodyR(v) || Math.abs(v.z - z) > 2.2) continue;
        monHit(u, v, P.dmg * (1 - 0.4 * d / P.rad), 'torso');
        v.slowT = Math.max(v.slowT, P.slow);
      }
    } else explode({ team: u.team, owner: u, blast: P.rad, dmg: P.dmg, smul: 1.2, g: null, bld: P.bld || 30, lob: true }, x, y);
  });
}
// 輪の形に広がる地ゆれ（r0〜r1 の地面の上の人だけ。跳んでいればかわせる）
function monRing(u, x, y, r0, r1, dmg, knock) {
  for (const v of S.units) {
    if (!v.alive || v.team === u.team || v.air) continue;
    const d = Math.hypot(v.x - x, v.y - y);
    if (d < r0 || d > r1) continue;
    monHit(u, v, dmg, meleePart(v), knock);
  }
}
// 狙う所：相手の少し先（動いていれば）＋ぶれ
const monLead = (e, t, err) => ({ x: e.x + (e.vx || 0) * t * 0.6 + gauss() * err, y: e.y + (e.vy || 0) * t * 0.6 + gauss() * err });
// 部隊0の人（見えているかレーダー）を近い順に
function monFoes(u, rng) {
  const T = S.teams[u.team];
  return S.units.filter(e => e.alive && e.team !== u.team && !e.mon && (T.seen.has(e) || T.radar.has(e)) && Math.hypot(e.x - u.x, e.y - u.y) < rng)
    .sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y));
}
function monUpdate(u, dt) {
  const m = u.mon, D = MON[m.kind];
  for (const k of ['cdA', 'cdB', 'cdG', 'cdL', 'cdS', 'cdH']) m[k] = Math.max(0, m[k] - dt);
  u.mvx = u.mvy = 0;
  if (m.kind === 'mushi') mushiUpdate(u, m, D, dt);
  else if (m.kind === 'hane') haneUpdate(u, m, D, dt);
  else if (m.kind === 'kagi') kagiUpdate(u, m, D, dt);
  else if (m.kind === 'hou') houUpdate(u, m, D, dt);
  else if (m.kind === 'su') suUpdate(u, m, D, dt);
  else kujiraUpdate(u, m, D, dt);
}
// 斥候虫：ふだんは間合い keep をたもって横へまわりながら撃つ（ときどき3連）。ときどき突っこんでかみつく・飛びかかる
function mushiUpdate(u, m, D, dt) {
  const e = monTarget(u); if (!e) return;
  const d = Math.hypot(e.x - u.x, e.y - u.y), see = S.teams[u.team].seen.has(e) && los(u, e), a = Math.atan2(e.y - u.y, e.x - u.x);
  monFace(u, a, dt, 6);
  if (m.lungeT) {   // 飛びかかりの終わり：近ければかみつく
    if (S.t >= m.lungeT) { m.lungeT = 0; if (d < D.bite.rng + bodyR(e) + 0.6) { u.atkT = S.t; monHit(u, e, D.lunge.dmg, meleePart(e), 4); addFx({ k: 'mbite', x: u.x, y: u.y, z: u.z, a, id: u.id }); } }
    return;
  }
  if (S.t > m.flipT) { m.flipT = S.t + 2 + Math.random() * 2.5; m.sgn = -m.sgn; m.rush = Math.random() < 0.3; }
  if (d < D.bite.rng + bodyR(e) && m.cdB <= 0) { m.cdB = D.bite.cd; u.atkT = S.t; monHit(u, e, D.bite.dmg, meleePart(e)); addFx({ k: 'mbite', x: u.x, y: u.y, z: u.z, a, id: u.id }); }
  if (see && d > D.lunge.min && d < D.lunge.max && m.cdL <= 0 && !u.air && Math.random() < dt * 0.9) {
    m.cdL = D.lunge.cd; m.lungeT = S.t + 0.34; startDash(u, a, d - 1.2, 0.32); u.vz = 5; u.air = true;
    addFx({ k: 'mwind', x: u.x, y: u.y, z: u.z, id: u.id });
    monEvade(u, e, 'side', 0.12, 0.45);
    return;
  }
  if (see && d < D.shot.rng && m.cdA <= 0 && Math.abs(angDiff(u.ang, a)) < 0.4) {
    m.cdA = D.shot.cd * (0.8 + Math.random() * 0.4);
    if (Math.random() < 0.35) { for (const k of [-1, 0, 1]) monShot(u, e, D.shot, k * 0.15); m.cdA += 0.8; }   // 3連（扇）
    else monShot(u, e, D.shot, 0);
  }
  if (!see || d > D.keep + 6 || m.rush) monWalk(u, e.x, e.y);
  else monOrbit(u, e, D.keep);
}
// 光の玉（ゆっくり・まっすぐ）。06-render.js は b.mon の弾を琥珀色で描く。off：横へずらす角度（3連）
function monShot(u, e, P, off, extra) {
  const ca = Math.cos(u.ang), sa = Math.sin(u.ang), z0 = u.z + 0.75;
  const d = Math.hypot(e.x - u.x, e.y - u.y), ft = d / P.spd;
  const tx = e.x + (e.vx || 0) * ft * 0.6 + gauss() * (P.err || 0) * d, ty = e.y + (e.vy || 0) * ft * 0.6 + gauss() * (P.err || 0) * d, tz = bodyBase(e) + 1.1;
  const a = Math.atan2(ty - u.y, tx - u.x) + (off || 0), kz = clamp((tz - z0) / Math.max(1, d), -2, 2);
  const b = { team: u.team, owner: u, g: null, mon: true, x: u.x + ca * 0.9, y: u.y + sa * 0.9, z: z0 + kz * 0.9, kz, ox: u.x, oy: u.y, oz: z0,
    vx: Math.cos(a) * P.spd, vy: Math.sin(a) * P.spd, spd: P.spd, life: P.rng || 40, dmg: P.dmg, smul: 1, pw: HITW.ranged, kind: 'shoot', cs: 0.34 };
  if (extra) Object.assign(b, extra);
  S.bullets.push(b);
  u.atkT = S.t; u.ping = Math.max(u.ping, 1.2);
  addFx({ k: 'mshot', x: b.x, y: b.y, z: u.z });
  return b;
}
// 羽虫：相手の頭の上を回る（高さ fly）。ためて（少し上がる）から急降下して体当たり、外れたら地面で少し止まる
function haneUpdate(u, m, D, dt) {
  const e = monTarget(u);
  const base = surfAt(u.x, u.y);
  if (m.st === 'stun') { m.tz = base + 0.6; if (S.t >= m.stT) { m.st = 'move'; } return; }   // 外れて地面で止まっている（撃ちやすい）
  if (m.st === 'dive') {
    const v = m.dv; u.x += v.x * D.dive.spd * dt; u.y += v.y * D.dive.spd * dt; u.z += v.z * D.dive.spd * dt; u.ang = Math.atan2(v.y, v.x);
    for (const t of S.units) {
      if (!t.alive || t.team === u.team) continue;
      if (Math.hypot(t.x - u.x, t.y - u.y) < 1.3 && Math.abs(bodyBase(t) + 1.1 - (u.z + 0.5)) < 1.4) {
        u.atkT = S.t; monHit(u, t, D.dive.dmg, meleePart(t), 6); addFx({ k: 'mbite', x: u.x, y: u.y, z: u.z, a: u.ang, id: u.id });
        m.st = 'rec'; m.stT = S.t + 1.0; return;
      }
    }
    const g = surfAt(u.x, u.y);
    if (u.z <= g + 0.2 || circleHits(u.x, u.y, 0.5, u.z) || S.t >= m.stT) {
      u.z = Math.max(u.z, g + 0.1);
      if (u.z <= g + 0.6) { m.st = 'stun'; m.stT = S.t + 1.3; addFx({ k: 'land', x: u.x, y: u.y, z: g }); } else { m.st = 'rec'; m.stT = S.t + 0.8; }
    }
    return;
  }
  m.tz = base + MON.hane.fly + Math.sin(S.t * 1.7 + u.id) * 0.5;
  if (m.st === 'rec') { if (S.t >= m.stT) m.st = 'move'; if (e) monWalk(u, e.x, e.y); return; }
  if (!e) return;
  const d = Math.hypot(e.x - u.x, e.y - u.y), a = Math.atan2(e.y - u.y, e.x - u.x), see = S.teams[u.team].seen.has(e);
  monFace(u, a, dt, 4);
  if (m.st === 'wind') {   // ため：少し上がって止まる
    m.tz += 1.2;
    if (S.t >= m.stT) {
      const tz = bodyBase(e) + 1.1, P = monLead(e, d / D.dive.spd, 0.3);
      const dx = P.x - u.x, dy = P.y - u.y, dz = tz - (u.z + 0.5), l = Math.hypot(dx, dy, dz) || 1;
      m.dv = { x: dx / l, y: dy / l, z: dz / l }; m.st = 'dive'; m.stT = S.t + 1.2; m.cdA = D.dive.cd * (0.8 + Math.random() * 0.4);
    }
    return;
  }
  if (see && d < 16 && m.cdA <= 0 && rayFree(u.x, u.y, e.x, e.y, u.z + 0.5, bodyBase(e) + 1.1)) { m.st = 'wind'; m.stT = S.t + D.dive.wind; addFx({ k: 'mwind', x: u.x, y: u.y, z: u.z, id: u.id }); monEvade(u, e, 'side', D.dive.wind + 0.1, 0.6); return; }
  if (d > 12) monWalk(u, e.x, e.y); else monOrbit(u, e, 9);
}
// 飛ぶ動き（05-game.js updUnit から、moveStep のかわり）。高さ m.tz へ近づく。建物にはぶつかる
function monFlyMove(u, dt) {
  const m = u.mon;
  u.air = true; u.vz = 0; u.jumps = 0;
  if (m.st === 'dive') return;   // 急降下は haneUpdate が動かす
  const sp = monSpeed(u), k = Math.min(1, dt * 3);
  u.vx += (u.mvx * sp - u.vx) * k; u.vy += (u.mvy * sp - u.vy) * k;
  const nx = u.x + u.vx * dt, ny = u.y + u.vy * dt;
  if (!circleHits(nx, u.y, u.r, u.z)) u.x = nx; else { u.vx *= -0.3; m.tz = (m.tz || 0) + 3; }
  if (!circleHits(u.x, ny, u.r, u.z)) u.y = ny; else { u.vy *= -0.3; m.tz = (m.tz || 0) + 3; }
  u.x = clamp(u.x, 4, C.MAP - 4); u.y = clamp(u.y, 4, C.MAP - 4);
  const tz = Math.max(m.tz ?? 4, surfAt(u.x, u.y) + 0.1);
  u.z += clamp(tz - u.z, -5 * dt, 6 * dt);
  u.gz = surfAt(u.x, u.y);
}
// 鉤腕：近づいて鉤でなぎ払う（ふりかぶり→なぎ払い）。囲まれると回転斬り、離れていれば鉤を投げて引き寄せる・とびかかる。すぐ前の人はつかむ
function kagiUpdate(u, m, D, dt) {
  const armR = !u.parts.rarm.lost, armL = !u.parts.larm.lost, arms = armR || armL;
  if (m.st === 'grab') { const h = m.held; if (h) monFace(u, Math.atan2(h.y - u.y, h.x - u.x), dt, 3); return; }   // つかんでいる間（monTick が相手を手もとへ）
  if (m.st === 'swind') { if (S.t >= m.stT) { m.st = 'spin'; m.stT = S.t + 0.45; m.spun = new Set(); addFx({ k: 'mspin', x: u.x, y: u.y, z: u.z, r: D.spin.rad }); } return; }
  if (m.st === 'spin') {   // 回転斬り：まわりの全員（1回の回転で1度ずつ）
    u.ang += 15 * dt; u.atkT = S.t;
    for (const v of S.units) {
      if (!v.alive || v.team === u.team || m.spun.has(v)) continue;
      if (Math.hypot(v.x - u.x, v.y - u.y) > D.spin.rad + bodyR(v) || Math.abs(v.z - u.z) > 2.6) continue;
      m.spun.add(v); monHit(u, v, D.spin.dmg, meleePart(v), 9);
    }
    if (S.t >= m.stT) { m.st = 'rec'; m.stT = S.t + 0.6; }
    return;
  }
  const e = monTarget(u); if (!e) return;
  const d = Math.hypot(e.x - u.x, e.y - u.y), a = Math.atan2(e.y - u.y, e.x - u.x), see = S.teams[u.team].seen.has(e) && los(u, e);
  if (m.st === 'hwind') {   // 鉤を投げるため
    monFace(u, a, dt, 4);
    if (S.t >= m.stT) {
      m.st = 'hthrow'; m.stT = S.t + 0.3;
      if (see) monShot(u, e, { dmg: D.hook.dmg, spd: D.hook.spd, rng: D.hook.max + 4, err: 0.01 }, 0, { hookBy: u, cs: 0.55 });
      addFx({ k: 'mclaw', x: u.x, y: u.y, z: u.z, a: u.ang, id: u.id, side: m.side, thin: true });
    }
    return;
  }
  if (m.st === 'hthrow') { if (S.t >= m.stT) { m.st = 'rec'; m.stT = S.t + 0.3; } return; }
  if (m.st === 'wind') {   // ふりかぶり：止まって相手を向く
    monFace(u, a, dt, 3.5);
    if (S.t >= m.stT) {
      m.st = 'strike'; m.stT = S.t + 0.18; u.atkT = S.t;
      addFx({ k: 'mclaw', x: u.x, y: u.y, z: u.z, a: u.ang, id: u.id, side: m.side });
      for (const v of S.units) {
        if (!v.alive || v.team === u.team) continue;
        const dv = Math.hypot(v.x - u.x, v.y - u.y);
        if (dv > D.claw.rng + bodyR(v) || Math.abs(v.z - u.z) > 2.6 || Math.abs(angDiff(Math.atan2(v.y - u.y, v.x - u.x), u.ang)) > D.claw.arc) continue;
        if (!rayFree(u.x, u.y, v.x, v.y, u.z + 1.5, v.z + 1.2)) continue;
        monHit(u, v, D.claw.dmg, meleePart(v), 8);
      }
    }
    return;
  }
  if (m.st === 'strike') { if (S.t >= m.stT) { m.st = 'rec'; m.stT = S.t + 0.45; } return; }
  if (m.st === 'rec') { monFace(u, a, dt, 2); if (S.t >= m.stT) m.st = 'move'; return; }
  monFace(u, a, dt, 5);
  const near = S.units.filter(v => v.alive && v.team !== u.team && Math.hypot(v.x - u.x, v.y - u.y) < D.spin.rad + 0.5).length;
  if (arms && near >= 2 && m.cdS <= 0) { m.st = 'swind'; m.stT = S.t + D.spin.wind; m.cdS = D.spin.cd; addFx({ k: 'mwind', x: u.x, y: u.y, z: u.z, id: u.id }); monEvadeAll(u, D.spin.rad + 1.5, 'back', 0.2, 0.8); return; }
  if (arms && d < D.grab.rng + bodyR(e) && m.cdG <= 0 && !e.heldBy && !e.lock && Math.abs(angDiff(u.ang, a)) < 0.6 && Math.random() < dt * 1.5) { kagiGrab(u, e); return; }
  if (arms && d < D.claw.rng + bodyR(e) - 0.2 && m.cdA <= 0) {
    m.st = 'wind'; m.stT = S.t + D.claw.wind; m.cdA = D.claw.cd; m.side = armR && (!armL || Math.random() < 0.5) ? 'r' : 'l';
    addFx({ k: 'mwind', x: u.x, y: u.y, z: u.z, id: u.id });
    monEvade(u, e, 'back', 0.15, 0.55);
    return;
  }
  if (arms && see && d > D.hook.min && d < D.hook.max && m.cdH <= 0 && !e.heldBy && Math.random() < dt * 0.7) {   // 鉤を投げる
    m.st = 'hwind'; m.stT = S.t + 0.5; m.cdH = D.hook.cd; m.side = armR ? 'r' : 'l';
    addFx({ k: 'mwind', x: u.x, y: u.y, z: u.z, id: u.id });
    monEvade(u, e, 'side', 0.4, 0.6);
    return;
  }
  if (see && d > D.leap.min && d < D.leap.max && m.cdL <= 0 && !u.air && Math.random() < dt * 0.9) {   // とびかかり
    m.cdL = D.leap.cd; startDash(u, a, d - 3, 0.55); u.vz = 9; u.air = true; addFx({ k: 'pad', x: u.x, y: u.y, z: u.z, a, c: MON_TEAM.col });
    return;
  }
  monWalk(u, e.x, e.y);
}
// 鉤が当たった（03-combat.js hitUnit から）：鉤腕の前まで引き寄せ、すぐなぎ払える
function monPull(u, e) {
  if (!u.alive || !e.alive || e.lock || e.heldBy) return;
  const d = Math.hypot(u.x - e.x, u.y - e.y), a = Math.atan2(u.y - e.y, u.x - e.x);
  if (d < 3.5) return;
  e.dash = { vx: Math.cos(a) * (d - 2.6) / 0.35, vy: Math.sin(a) * (d - 2.6) / 0.35, t: 0.35, dur: 0.35 };
  
  u.mon.cdA = 0;
  addFx({ k: 'mgrab', x: e.x, y: e.y, z: e.z, id: u.id });
}
function kagiGrab(u, e) {
  const m = u.mon, D = MON.kagi.grab;
  m.st = 'grab'; m.held = e; m.grabEnd = S.t + D.t; m.grab0 = m.taken; m.cdG = D.cd; m.tickT = S.t + 0.5;
  e.heldBy = u; e.dash = null;
  
  for (const t of humanTeams()) opMsg(tnm(e, t) + 'が鉤腕につかまった。鉤腕を撃てば放す', 'bad', 'grab' + e.id, 6, t);
  addFx({ k: 'mgrab', x: u.x, y: u.y, z: u.z, id: u.id });
}
function kagiRelease(u, throwIt) {
  const m = u.mon, e = m.held;
  m.st = 'rec'; m.stT = S.t + 0.6; m.held = null;
  if (!e) return;
  e.heldBy = null;
  if (e.alive && throwIt) { const a = u.ang + (Math.random() - 0.5) * 0.8; e.air = true; e.vx = Math.cos(a) * 7; e.vy = Math.sin(a) * 7; e.vz = 6; }
}
// 砲甲：離れて（keep）ゆっくり回りこみ、遠くの相手へ山なりの砲弾（落ちる所に印）。近づかれたら踏みつけ。向きを変えるのが遅い（うしろの目をねらえる）
function houUpdate(u, m, D, dt) {
  const e = monTarget(u); if (!e) return;
  const d = Math.hypot(e.x - u.x, e.y - u.y), a = Math.atan2(e.y - u.y, e.x - u.x);
  if (m.st === 'swind') { if (S.t >= m.stT) { m.st = 'move'; u.atkT = S.t; addFx({ k: 'mring', x: u.x, y: u.y, z: u.z, r: D.stomp.rad }); monRing(u, u.x, u.y, 0, D.stomp.rad, D.stomp.dmg, 8); } return; }
  monFace(u, a, dt, 1.1);
  const close = S.units.some(v => v.alive && v.team !== u.team && Math.hypot(v.x - u.x, v.y - u.y) < D.stomp.rad);
  if (close && m.cdS <= 0) { m.st = 'swind'; m.stT = S.t + D.stomp.wind; m.cdS = D.stomp.cd; addFx({ k: 'mwind', x: u.x, y: u.y, z: u.z, id: u.id }); monEvadeAll(u, D.stomp.rad + 1, 'back', 0.15, 0.8); return; }
  if (m.cdA <= 0) {
    const T1 = S.teams[u.team], foes = monFoes(u, D.shell.rng).filter(v => T1.seen.has(v) && Math.hypot(v.x - u.x, v.y - u.y) > 8);   // 見えている相手だけ（レーダーだけの相手は撃たない）
    if (foes.length) {
      m.cdA = D.shell.cd * (0.85 + Math.random() * 0.3); m.fireT = S.t; u.atkT = S.t; u.ping = Math.max(u.ping, 1.5);
      for (let i = 0; i < D.shell.n; i++) {
        const v = foes[i % foes.length];
        monLater(i * 0.28, () => { if (!u.alive) return; const P = monLead(v, D.shell.delay, 1.6 + i * 0.6); monStrike(u, P.x, P.y, D.shell, 'shell'); addFx({ k: 'mshot', x: u.x, y: u.y, z: u.z + 2.3, big: true }); });
      }
    }
  }
  const see = S.teams[u.team].seen.has(e);
  if (!see || d > D.keep + 14) monWalk(u, e.x, e.y); else monOrbit(u, e, D.keep, 0.6);
}
// 巣母：動かない。まわりに斥候虫を生む（いる数 max まで）、酸のかたまりを吐く
function suUpdate(u, m, D, dt) {
  u.vx = u.vy = 0;
  const e = monTarget(u); if (e) monFace(u, Math.atan2(e.y - u.y, e.x - u.x), dt, 0.6);
  if (m.cdG <= 0) {
    m.cdG = D.spawn.cd;
    const kids = S.units.filter(k => k.alive && k.mon && k.mon.mom === u.id).length;
    if (kids < D.spawn.max && S.units.filter(k => k.alive && k.team === 1).length < 40) {
      const k = makeMon('mushi'), a = Math.random() * 6.283;
      let p = null;
      for (let i = 0; i < 12 && !p; i++) { const b = a + i * 0.5, x = u.x + Math.cos(b) * 3.2, y = u.y + Math.sin(b) * 3.2; if (!circleHits(x, y, 1) && !inWater(x, y)) p = { x, y }; }
      if (p) { k.x = p.x; k.y = p.y; k.ang = a; k.mon.mom = u.id; S.units.push(k); m.kids++; m.spawnT = S.t; addFx({ k: 'mgate', x: p.x, y: p.y, z: 0 }); }
    }
  }
  if (m.cdA <= 0) {
    const foes = monFoes(u, D.acid.rng);
    if (foes.length) { m.cdA = D.acid.cd * (0.8 + Math.random() * 0.4); m.fireT = S.t; u.atkT = S.t; const v = foes[0], P = monLead(v, D.acid.delay, 1.2); monStrike(u, P.x, P.y, D.acid, 'acid'); }
  }
}
// 穿孔獣：地中（u.under）を進んで相手の足もとへ。飛び出して（まわりを吹きとばし、建物もこわす）、口を開けて食らいつき、岩を吐く。もぐるときは地ゆれの輪
function kujiraUpdate(u, m, D, dt) {
  u.vx = u.vy = 0;
  const e = monTarget(u);
  if (m.st === 'under') {
    u.under = true; m.rise = Math.max(0, m.rise - dt);
    if (e) {
      const d = Math.hypot(e.x - u.x, e.y - u.y), a = Math.atan2(e.y - u.y, e.x - u.x), sp = monSpeed(u);
      if (d > 2) { u.x = clamp(u.x + Math.cos(a) * Math.min(d, sp * dt), 10, C.MAP - 10); u.y = clamp(u.y + Math.sin(a) * Math.min(d, sp * dt), 10, C.MAP - 10); u.ang = a; }
      if ((S.t >= m.stT && d < 5) || S.t >= m.stT + 6) kujiraEmerge(u, e);
    }
    if (S.t >= (m.digT || 0)) { m.digT = S.t + 0.22; addFx({ k: 'mdig', x: u.x, y: u.y, z: 0, a: u.ang }); }
    return;
  }
  if (m.st === 'emerge') { m.rise = Math.min(1, m.rise + dt / 0.9); if (S.t >= m.stT) { m.st = 'up'; m.stT = S.t + D.up; m.upT = S.t; m.cdB = 2.5; } return; }
  if (m.st === 'dive') { m.rise = Math.max(0, m.rise - dt / 1.1); m.open = false; if (S.t >= m.stT) { m.st = 'under'; u.under = true; m.stT = S.t + D.under[0] + Math.random() * (D.under[1] - D.under[0]); } return; }
  // 立ち上がっている：相手を向き、口を開け閉めし、食らいつく・岩を吐く
  m.rise = 1;
  if (m.bite) {
    m.open = false;
    if (S.t >= m.bite) {
      m.bite = 0; u.atkT = S.t;
      addFx({ k: 'mbite', x: u.x, y: u.y, z: u.z, a: u.ang, id: u.id, big: true });
      for (const v of S.units) {
        if (!v.alive || v.team === u.team) continue;
        const dv = Math.hypot(v.x - u.x, v.y - u.y);
        if (dv > D.bite.rng + bodyR(v) || Math.abs(angDiff(Math.atan2(v.y - u.y, v.x - u.x), u.ang)) > D.bite.arc + Math.atan2(2, Math.max(2, dv))) continue;
        monHit(u, v, D.bite.dmg * (dv < 4 ? 1 : 0.75), meleePart(v), 12);
      }
    }
  } else {
    m.open = ((S.t - m.upT) % 4.4) < 3.2;
    if (e) {
      const d = Math.hypot(e.x - u.x, e.y - u.y), a = Math.atan2(e.y - u.y, e.x - u.x);
      monFace(u, a, dt, 1.3);
      if (d < D.bite.rng + 2 && m.cdA <= 0 && Math.abs(angDiff(u.ang, a)) < D.bite.arc) { m.bite = S.t + D.bite.wind; m.cdA = D.bite.cd; addFx({ k: 'mwind', x: u.x, y: u.y, z: u.z, id: u.id, big: true }); }
      else if (m.cdB <= 0) {   // 岩を吐く：離れた相手のまわりへ数個
        const foes = monFoes(u, D.spit.rng).filter(v => Math.hypot(v.x - u.x, v.y - u.y) > D.spit.min);
        if (foes.length) {
          m.cdB = D.spit.cd; u.atkT = S.t; m.spitT = S.t;
          const P0 = monWeak(u);
          for (let i = 0; i < D.spit.n; i++) { const v = foes[i % foes.length], P = monLead(v, D.spit.delay, 2 + i * 0.8); monLater(i * 0.18, () => { if (u.alive) monStrike(u, P.x, P.y, D.spit, 'shell'); }); }
          addFx({ k: 'mshot', x: P0.x, y: P0.y, z: P0.z, big: true });
        }
      }
    }
  }
  if (S.t >= m.stT) {   // もぐる：地ゆれの輪が3つ広がる
    m.st = 'dive'; m.stT = S.t + 1.1; m.bite = 0; addFx({ k: 'mdig', x: u.x, y: u.y, z: 0, a: u.ang, big: true });
    const x = u.x, y = u.y;
    D.quake.rings.forEach((r, i) => monLater(0.3 + i * D.quake.dt, () => { addFx({ k: 'mring', x, y, z: 0, r: r + 2 }); monRing(u, x, y, r - 2, r + 2, D.quake.dmg, 7); }));
    for (const v of S.units) {   // NPC の味方は、自分の所へ輪が来るときに跳ぶ
      const dv = Math.hypot(v.x - x, v.y - y), i = D.quake.rings.findIndex(r => dv >= r - 2 && dv <= r + 2);
      if (i >= 0) monEvade(u, v, 'jump', 0.3 + i * D.quake.dt - 0.12, 0.8);
    }
  }
}
function kujiraEmerge(u, e) {
  const m = u.mon, D = MON.kujira;
  m.st = 'emerge'; m.stT = S.t + 0.9; u.under = false; m.open = true; m.bite = 0; m.cdA = 1.6;
  if (e) u.ang = Math.atan2(e.y - u.y, e.x - u.x) + (Math.random() - 0.5) * 0.4;
  u.x = clamp(u.x + Math.cos(u.ang) * -3, 10, C.MAP - 10); u.y = clamp(u.y + Math.sin(u.ang) * -3, 10, C.MAP - 10);   // 相手の少し手前の地面から、相手へ向かって立ち上がる
  addFx({ k: 'memerge', x: u.x, y: u.y, z: 0, a: u.ang, id: u.id });
  addFx({ k: 'blast', x: u.x, y: u.y, z: 0, r: D.burst.rad });
  addSmoke(u.x, u.y, 7, 3);
  for (const v of S.units) {
    if (!v.alive || v.team === u.team) continue;
    const d = Math.hypot(v.x - u.x, v.y - u.y);
    if (d > D.burst.rad + bodyR(v) || v.z > 4) continue;
    monHit(u, v, D.burst.dmg * (1 - 0.5 * d / D.burst.rad), 'torso', 11);
  }
  // 飛び出した所の建物・壁をこわす
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const ob = cellAt(u.x + i * CS, u.y + j * CS); if (ob && ob !== OOB && ob.type !== 'wall' && typeof damageOb === 'function') damageOb(ob, i || j ? 260 : 600, u); }
  for (const w of M.walls.slice()) if (Math.hypot(w.x - u.x, w.y - u.y) < 6 && typeof damageOb === 'function') damageOb(w, 400, u);
  for (const t of humanTeams()) opMsg('穿孔獣が地面から出た（' + gridName(u.x, u.y) + '）。口が開いている間に奥の目をねらえ', 'warn', 'kjup', 8, t);
}

// ===== 倒れる =====
function monDie(u, killer, why, g) {
  u.alive = false; u.outT = S.t; u.outWhy = why; u.under = false;
  const lh = u.lastHit, credit = killer && killer.team !== u.team ? killer : lh && lh.team !== u.team && S.t - u.lastHitT < 15 ? lh : null;
  u.killer = credit; u.killGear = g || null;
  const D = MON[u.mon.kind];
  if (credit) { S.teams[credit.team].kp += D.pts; credit.kills++; }
  if (u.mon.held) kagiRelease(u, false);
  S.mw.dead[u.mon.kind] = (S.mw.dead[u.mon.kind] || 0) + 1;
  addFx({ k: 'mdie', x: u.x, y: u.y, z: u.z, kind: u.mon.kind, id: u.id, a: u.ang });
  const big = { kujira: 6, su: 4, hou: 3.4, kagi: 3 }[u.mon.kind] || 1.6;
  addFx({ k: 'blast', x: u.x, y: u.y, z: u.z + (u.mon.kind === 'kujira' ? 3 : 0.8), r: big, nodmg: true });
  if (u.mon.kind !== 'mushi' && u.mon.kind !== 'hane' || credit && isHuman(credit))
    for (const t of humanTeams()) opMsg(D.nm + 'を撃破' + (credit ? '（' + tnm(credit, t) + '・+' + D.pts + '）' : ''), 'good', undefined, undefined, t);
  if (credit && credit !== u) notifyUnit(credit, 'stamp', u.id);
}

// ===== 人型の敵「残響」（最終波）=====
// 町に残ったエーテルが隊員の形をとったもの。体はふつうの隊員（02-unit.js の人の当たり、06-render.js の人形）で、部位がとても固い。
// ふつうのギア（太刀・障壁・跳板）は NPC の考え（04-ai.js）で使い、特殊ギアは bossTick が使う：
//  穿光：0.9秒ねらってから、壁ごしに一直線の光（ねらっている線が見える＝横へよければかわせる）
//  重界：落ちる所に輪が出て、4.5秒のあいだ中の人を引き寄せて遅くし、少しずつ傷
//  影分け：太刀だけを持つ自分の影を2体出す（弱い・14秒で消える）。エーテルが7割を切ってから
//  瞬斬：相手のうしろへ跳んで斬る（0.25秒のすき＝受け・はじきはできる）
// エーテルが半分を切ると「第二段階」：特殊ギアの間隔が短くなる
const BOSS = { tr: 360, partHP: { head: 40, torso: 170 }, limbScale: 1.3,
  beam: { cd: 8, ch: 0.9, lock: 0.62, dmg: 34, rng: 95, w: 0.4 }, well: { cd: 13, r: 7, t: 4.5, pull: 3.4, dps: 6, delay: 0.8 },
  clone: { cd: 22, n: 2, life: 14 }, blink: { cd: 7, rng: 28, dmg: 30, delay: 0.25 } };
function makeBoss() {
  const u = new Unit(1, '残響', 'attacker', ['tachi', null, null, null], ['shield', 'tobiita', null, null], BOSS.tr);
  aiInit(u); u.ai.skill = 1;
  u.boss = { cdB: 5, cdW: 9, cdK: 6, cdS: 4, ph: 1, beam: null, downed: false };
  for (const p of PARTS) { const hp = BOSS.partHP[p] ?? Math.round(PART_HP[p] * BOSS.limbScale); Object.assign(u.parts[p], { hp, max: hp }); }
  activate(u, 'm', 0); activate(u, 's', 0);
  return u;
}
function makeClone(b) {
  const u = new Unit(1, '残響の影', 'attacker', ['tachi', null, null, null], [null, null, null, null], 40);
  aiInit(u); u.ai.skill = 0.8;
  u.clone = { t1: S.t + BOSS.clone.life, owner: b };
  for (const p of PARTS) { const hp = Math.round(PART_HP[p] * 0.6); Object.assign(u.parts[p], { hp, max: hp }); }
  activate(u, 'm', 0);
  return u;
}
// 登場の演出（2026-12-21「残響の登場を目立たせる」）：門の上に光の柱と輪、画面の上下に黒い帯（少しゆっくり）、
//  名前の大きな表示と声。部隊のみんなに場所を知らせる。画面の上のエーテルのバーは 08-ui.js bossBarTick
function bossIntro(u) {
  addFx({ k: 'bintro', x: u.x, y: u.y, z: u.z });
  for (const t of humanTeams()) { intelMark(S.teams[t], u, false, true); opMsg('残響が現れた（' + gridName(u.x, u.y) + '）。穿光の線・重界の輪・うしろへの瞬斬に注意', 'bad', undefined, undefined, t); }
  monTell('cine', 1600);
  monTell('sys', '人型反応', '残響', '町に残ったエーテルが、隊員の形をとった', '#c8553d');
  monTell('alert', 'warn', '@boss');
}
// 人の隊員みんなの画面へ（この端末の自分と、オンラインで協力している参加者。離脱して見ている人にも）。自動対戦では出さない
function monTell(kind, ...a) {
  if (S.sim) return;
  for (const u of S.units) if (isHuman(u)) notifyUnit(u, kind, ...a);
  if (!S.player && !S.net && NOTIFY[kind]) NOTIFY[kind](...a);   // 観戦：見ている人にも波の知らせ・残響の登場を出す
}
// 影が消える（撃たれても時間でも。点にはならない）
function cloneDie(u) {
  u.alive = false; u.outT = S.t; u.outWhy = '影が消えた';
  addFx({ k: 'bblink', x: u.x, y: u.y, z: u.z });
}
function bossTarget(u) {
  const T = S.teams[u.team];
  let best = null, bd = 1e9;
  for (const e of S.units) if (e.alive && e.team !== u.team && !e.mon && T.seen.has(e)) { const d = Math.hypot(e.x - u.x, e.y - u.y); if (d < bd) { bd = d; best = e; } }
  return best;
}
function bossTick(u, dt) {
  const B = u.boss, mul = B.ph === 2 ? 0.6 : 1;
  for (const k of ['cdB', 'cdW', 'cdK', 'cdS']) B[k] = Math.max(0, B[k] - dt);
  if (B.ph === 1 && u.tr < u.maxT * 0.5) {
    B.ph = 2;
    for (const t of humanTeams()) opMsg('残響の反応が強くなった。特殊ギアの間隔が短い。光の線の先から離れろ', 'warn', undefined, undefined, t);
    monTell('sys', '警告', '残響 第二段階', '特殊ギアの間隔が短くなった', '#d9a441');
  }
  // 穿光：ねらっている間は止まる
  if (B.beam) {
    const L = B.beam, e = L.tgt;
    u.x = L.px; u.y = L.py; u.vx = u.vy = 0; u.dash = null;
    if (S.t < L.t0 + BOSS.beam.lock && e && e.alive) { const tz = bodyBase(e) + 1.2; L.a = Math.atan2(e.y - u.y, e.x - u.x); L.kz = clamp((tz - (u.z + 1.4)) / Math.max(1, Math.hypot(e.x - u.x, e.y - u.y)), -0.6, 0.6); }
    u.ang = L.a;
    if (S.t >= L.t0 + BOSS.beam.ch) { B.beam = null; bossBeamFire(u, L); }
    return;
  }
  const e = bossTarget(u); if (!e) return;
  const d = Math.hypot(e.x - u.x, e.y - u.y);
  if (B.cdB <= 0 && d < BOSS.beam.rng && d > 6 && !u.lock) {
    B.cdB = BOSS.beam.cd * mul * (0.85 + Math.random() * 0.3);
    B.beam = { t0: S.t, tgt: e, px: u.x, py: u.y, a: Math.atan2(e.y - u.y, e.x - u.x), kz: 0 };
    addFx({ k: 'bbeamch', x: u.x, y: u.y, z: u.z, id: u.id, ch: BOSS.beam.ch });
    if (!isHuman(e) && e.ai && Math.random() < 0.75) monLater(BOSS.beam.lock + 0.05 + Math.random() * 0.2, () => { if (e.alive && !e.air && !e.lock) startDash(e, B.beam ? B.beam.a + (Math.random() < 0.5 ? 1.57 : -1.57) : e.ang, 3.2, 0.3); });   // NPC はときどき横へよける
    for (const t of humanTeams()) opMsg('残響が光をためている。線の上から横へよけろ', 'warn', 'bbeam', 6, t);
    return;
  }
  if (B.cdW <= 0 && d < 60) {
    B.cdW = BOSS.well.cd * mul;
    const P = monLead(e, BOSS.well.delay, 1);
    addFx({ k: 'mmark', x: P.x, y: P.y, z: surfAt(P.x, P.y), r: BOSS.well.r, life: BOSS.well.delay, well: true });
    monDodge(P.x, P.y, BOSS.well.r, 0.7, u);
    monLater(BOSS.well.delay, () => { if (u.alive) S.mw.wells.push({ x: P.x, y: P.y, r: BOSS.well.r, t1: S.t + BOSS.well.t, by: u, fxT: 0, tickT: S.t + 0.5 }); });
    u.atkT = S.t;
  }
  if (B.cdK <= 0 && u.tr < u.maxT * 0.7) {
    B.cdK = BOSS.clone.cd * mul;
    for (let i = 0; i < BOSS.clone.n; i++) {
      const c = makeClone(u), a = u.ang + (i ? 1.6 : -1.6);
      const p = freePoint(u.x + Math.cos(a) * 3, u.y + Math.sin(a) * 3);
      c.x = p.x; c.y = p.y; c.ang = u.ang; c.ai.lp = { x: c.x, y: c.y }; S.units.push(c);
      addFx({ k: 'bblink', x: c.x, y: c.y, z: c.z });
    }
    for (const t of humanTeams()) opMsg('残響が影分けを使った。影は太刀で攻めてくる（14秒で消える）', 'warn', 'bclone', 8, t);
  }
  if (B.cdS <= 0 && d > 5 && d < BOSS.blink.rng && !u.lock && !e.heldBy) {   // 瞬斬
    const bk = e.ang + Math.PI;
    let p = null;
    for (const da of [0, 0.7, -0.7, 1.4, -1.4]) { const x = e.x + Math.cos(bk + da) * 1.9, y = e.y + Math.sin(bk + da) * 1.9; if (!circleHits(x, y, u.r, e.z) && !inWater(x, y)) { p = { x, y }; break; } }
    if (p) {
      B.cdS = BOSS.blink.cd * mul * (0.8 + Math.random() * 0.4);
      addFx({ k: 'bblink', x: u.x, y: u.y, z: u.z });
      u.x = p.x; u.y = p.y; u.z = e.z; u.vx = u.vy = 0; u.dash = null; u.ang = Math.atan2(e.y - u.y, e.x - u.x);
      addFx({ k: 'bblink', x: u.x, y: u.y, z: u.z, arrive: true });
      
      monLater(BOSS.blink.delay, () => {
        if (!u.alive || !e.alive || u.lock) return;
        const dd = Math.hypot(e.x - u.x, e.y - u.y); u.ang = Math.atan2(e.y - u.y, e.x - u.x); u.atkT = S.t;
        addFx({ k: 'slash', x: u.x, y: u.y, z: u.z, a: u.ang, r: 3, arc: 1, c: MON_TEAM.col, gid: 'tachi', hit: dd < 3.4 });
        if (dd < 3.4) damage(e, BOSS.blink.dmg, meleePart(e), u, { fx: u.x, fy: u.y, smul: 1.6, g: 'tachi', melee: true });
      });
    }
  }
}
// 穿光を放つ：線の上の部隊0の全員（壁ごしでも）。障壁は受けられるが減りが大きい
function bossBeamFire(u, L) {
  const z0 = u.z + 1.4, dx = Math.cos(L.a), dy = Math.sin(L.a), len = BOSS.beam.rng;
  u.atkT = S.t; u.ping = Math.max(u.ping, 2); u.loudT = S.t;
  addFx({ k: 'bbeam', x: u.x, y: u.y, z: u.z, a: L.a, kz: L.kz, len });
  for (const v of S.units) {
    if (!v.alive || v.team === u.team) continue;
    const h = bodyHit(v, u.x, u.y, z0, dx, dy, L.kz, len, BOSS.beam.w, BOSS.beam.w);
    if (h) damage(v, BOSS.beam.dmg, h.part, u, { fx: u.x, fy: u.y, smul: 2.2, g: null });
  }
  for (const w of M.walls.slice()) if (wallRayT(w, u.x, u.y, dx, dy) < len) damageOb(w, 80, u);
}
// 重界：中の人を引き寄せて遅くし、0.5秒ごとに傷（monTick から）
function wellTick(dt) {
  const W = S.mw;
  W.wells = W.wells.filter(w => S.t < w.t1);
  for (const w of W.wells) {
    if (S.t >= w.fxT) { w.fxT = S.t + 1.0; addFx({ k: 'bwell', x: w.x, y: w.y, z: surfAt(w.x, w.y), r: w.r }); }
    const tick = S.t >= w.tickT; if (tick) w.tickT = S.t + 0.5;
    for (const v of S.units) {
      if (!v.alive || v.team === 1) continue;
      const d = Math.hypot(v.x - w.x, v.y - w.y);
      if (d > w.r || v.z - surfAt(w.x, w.y) > 3) continue;
      v.slowT = Math.max(v.slowT, 0.25);
      if (d > 0.6) moveUnit(v, (w.x - v.x) / d * BOSS.well.pull * dt, (w.y - v.y) / d * BOSS.well.pull * dt);
      if (tick) damage(v, BOSS.well.dps * 0.5, 'torso', w.by, { fx: w.x, fy: w.y, smul: 1, g: null, pierce: true });
    }
  }
}

// ===== 波 =====
function monInit() {
  S.mw = { i: -1, st: 'gap', t: S.t + 7, queue: [], gates: [], dead: {}, total: monWaveList().length, cleared: 0, ev: [], wells: [] };
}
// 部隊0をひとかたまりに置く（見通しのいい所）
function monSpawnSquad() {
  let best = null, bs = -1;
  for (let k = 0; k < 90; k++) {
    const x = 60 + Math.random() * (C.MAP - 120), y = 60 + Math.random() * (C.MAP - 120);
    if (circleHits(x, y, 1.5) || inWater(x, y)) continue;
    let sc = 0;
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, h = rayCast(x, y, Math.cos(a), Math.sin(a), 60, 1.5, 0); sc += h ? h.d : 60; }
    if (sc > bs) { bs = sc; best = { x, y }; }
  }
  if (!best) best = freePoint(C.MAP / 2, C.MAP / 2);
  S.units.filter(u => u.team === 0).forEach((u, i) => {
    let p = null;
    for (let k = 0; k < 40 && !p; k++) { const a = i * 1.57 + k * 0.4, r = 3 + k * 0.3, x = best.x + Math.cos(a) * r, y = best.y + Math.sin(a) * r; if (!circleHits(x, y, 1.2) && !inWater(x, y)) p = { x, y }; }
    p = p || freePoint(best.x, best.y);
    u.x = p.x; u.y = p.y; u.ang = Math.random() * 6.28;
  });
}
// 門の場所：部隊のまん中から 70〜115m、見通しのない広い所
function monGatePoint(big) {
  const sq = S.units.filter(u => u.alive && u.team === 0);
  const cx = sq.reduce((a, u) => a + u.x, 0) / Math.max(1, sq.length), cy = sq.reduce((a, u) => a + u.y, 0) / Math.max(1, sq.length);
  let best = null, bs = -1e9;
  for (let k = 0; k < 120; k++) {
    const a = Math.random() * 6.283, r = 70 + Math.random() * 45, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (x < 12 || y < 12 || x > C.MAP - 12 || y > C.MAP - 12 || circleHits(x, y, big ? 1.6 : 2.4) || inWater(x, y)) continue;
    const seen = sq.some(u => rayFree(u.x, u.y, x, y, 1.5, 2));
    const sc = -(seen ? 50 : 0) + Math.random() * 10 - S.mw.gates.filter(g => Math.hypot(g.x - x, g.y - y) < 30).length * 30;
    if (sc > bs) { bs = sc; best = { x, y }; }
  }
  return best || freePoint(cx + 80, cy);
}
function monStartWave() {
  const W = S.mw; W.i++;
  const list = monWaveList()[W.i], order = [];
  for (const k of ['boss', 'kujira', 'su', 'hou', 'kagi', 'hane', 'mushi']) for (let n = 0; n < (list[k] || 0); n++) order.push(k);
  W.gates = [];
  const ng = order.length > 14 ? 4 : order.length > 7 ? 3 : 2;
  for (let i = 0; i < ng; i++) { const p = monGatePoint(false); W.gates.push({ x: p.x, y: p.y, t0: S.t, t1: S.t + 4 + order.length * 0.55 }); }
  W.queue = order.map((k, i) => ({ k, t: S.t + 1.2 + i * 0.5, g: i % ng }));
  W.st = 'fight'; W.waveT0 = S.t;
  const last = W.i === W.total - 1, nm = last ? '最終波' : '第' + (W.i + 1) + '波';
  const sum = Object.entries(list).map(([k, n]) => MON[k].nm + (k === 'boss' ? '' : n)).join('・');
  for (const t of humanTeams()) opMsg(nm + '：門が開いた（' + W.gates.map(g => gridName(g.x, g.y)).join('・') + '）。' + sum, 'warn', undefined, undefined, t);
  if (list.boss) for (const t of humanTeams()) opMsg('人型の反応がある。隊員と同じ形で、特殊なギアを使う。名前は「残響」', 'bad', undefined, undefined, t);
  monTell('sys', list.boss ? '警告' : '接近', list.boss ? '人型 残響 出現' : nm + ' 襲来', sum, list.boss ? '#c8553d' : '#d9a441');
  monTell('banner');
}
function monTick(dt) {
  const W = S.mw;
  // 少しあとに起きること
  if (W.ev.length) { const now = W.ev.filter(v => S.t >= v.t); W.ev = W.ev.filter(v => S.t < v.t); for (const v of now) v.f(); }
  if (W.wells.length) wellTick(dt);
  // 敵性体は部隊0の居場所をおおよそ知っている（レーダーに入れる。残響の考えが探しに行けるように）
  const T1 = S.teams[1];
  for (const e of S.units) if (e.alive && e.team === 0 && !T1.radar.has(e)) { T1.radar.add(e); intelMark(T1, e, false, true); }
  // つかまれている人を鉤腕の手もとへ。時間・傷（brk）・腕がなくなる・相手が離脱で放す
  for (const u of S.units) {
    if (u.boss && u.alive && !u.frozen) bossTick(u, dt);
    if (u.clone && u.alive && (S.t >= u.clone.t1 || !u.clone.owner.alive)) cloneDie(u);
    const m = u.mon; if (!m || m.kind !== 'kagi' || m.st !== 'grab') continue;
    const h = m.held, D = MON.kagi.grab;
    if (!u.alive || !h || !h.alive || S.t >= m.grabEnd || m.taken - m.grab0 >= D.brk || (u.parts.rarm.lost && u.parts.larm.lost)) {
      if (h && h.alive && m.taken - m.grab0 >= D.brk) notifyUnit(h, 'toast', '振りほどいた');
      kagiRelease(u, !!h && S.t >= m.grabEnd); continue;
    }
    const ca = Math.cos(u.ang), sa = Math.sin(u.ang), hx = u.x + ca * 1.8, hy = u.y + sa * 1.8;
    if (!circleHits(hx, hy, h.r, u.z + 0.9)) { h.x = hx; h.y = hy; }
    h.vx = h.vy = 0; h.dash = null; h.z = u.z + 0.9; h.vz = 0; h.air = true;
    if (S.t >= m.tickT) { m.tickT = S.t + 0.5; damage(h, D.dps * 0.5, 'torso', u, { fx: u.x, fy: u.y, smul: 1, g: null, pierce: true }); }
  }
  // 残響をたおした
  for (const u of S.units) if (u.boss && !u.alive && !u.boss.downed) {
    u.boss.downed = true; W.dead.boss = 1;
    if (u.killer && u.killer.team !== 1) S.teams[u.killer.team].kp += MON.boss.pts - C.KILL;   // bailout の 1 点とあわせて 15 点
    for (const c of S.units) if (c.clone && c.alive) cloneDie(c);
    W.wells = [];
    for (const t of humanTeams()) opMsg('残響を撃破（+' + MON.boss.pts + '）', 'good', undefined, undefined, t);
  }
  if (W.st === 'gap') {
    if (S.t >= W.t) monStartWave();
    return;
  }
  if (W.st !== 'fight') return;
  while (W.queue.length && S.t >= W.queue[0].t) {
    const q = W.queue.shift(), g = W.gates[q.g], u = q.k === 'boss' ? makeBoss() : makeMon(q.k);
    let p = null;
    for (let k = 0; k < 30 && !p; k++) { const a = Math.random() * 6.283, r = k * 0.4, x = g.x + Math.cos(a) * r, y = g.y + Math.sin(a) * r; if (q.k === 'kujira' || (!circleHits(x, y, u.r + 0.2) && !inWater(x, y))) p = { x, y }; }
    p = p || freePoint(g.x, g.y);
    u.x = p.x; u.y = p.y; u.ang = Math.random() * 6.28;
    if (u.ai) u.ai.lp = { x: u.x, y: u.y };
    if (q.k === 'kujira') u.mon.stT = S.t + 3;
    if (u.mon && u.mon.fly) u.z = 2;
    S.units.push(u);
    if (q.k === 'boss') bossIntro(u);
    addFx({ k: 'mgate', x: u.x, y: u.y, z: 0, big: q.k !== 'mushi' && q.k !== 'hane' });
  }
  for (const g of W.gates) if (S.t > g.t1) g.done = true;
  const left = S.units.filter(u => u.team === 1 && u.alive && !u.clone).length;
  if (!W.queue.length && !left) {
    for (const c of S.units) if (c.clone && c.alive) cloneDie(c);
    W.cleared = W.i + 1;
    if (W.cleared >= W.total) { W.st = 'done'; return; }
    W.st = 'gap'; W.t = S.t + MON_GAP; W.gates = []; W.wells = [];
    for (const u of S.units) if (u.alive && u.team === 0) { u.tr = u.maxT; u.shv = 1; u.shBreak = 0; }   // 2026-12-21「1波が終わるたびにエーテル全回復」（前は +40%）
    const next = W.cleared === W.total - 1 ? '最終波' : '次の波';
    for (const t of humanTeams()) opMsg('第' + W.cleared + '波を撃退。エーテルが全回復した。' + next + 'まで' + MON_GAP + '秒', 'good', undefined, undefined, t);
    monTell('sys', '撃退', '第' + W.cleared + '波 撃退', next + 'まで' + MON_GAP + '秒・エーテル全回復', '#5fa07a');
  }
}
function monCheckEnd() {
  const W = S.mw;
  const lose = teamAlive(0) === 0, win = W.st === 'done';
  if (!lose && !win) return;
  S.over = true; S.endT = S.t; S.monWin = win;
  S.endWhy = win ? '全波撃退' : '部隊全滅（' + (W.i < 0 ? 1 : W.i + 1) + '波目）';
  opMsg('討伐終了（' + S.endWhy + '）', 'end');
  if (typeof onMatchEnd === 'function') onMatchEnd();
}
