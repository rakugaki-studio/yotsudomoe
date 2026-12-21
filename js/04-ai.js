'use strict';
// ===== NPC隊員の思考（効用値で行動をえらぶ）=====
// ・孤立していたら外套を着て味方と合流
// ・交戦中はメイン攻撃＋サブ障壁が基本。撃たれたら障壁を集中に
// ・弱った敵や、ほかの部隊と戦っている敵（漁夫の利）を優先して点をとる
// ・終盤に自分しか残っていなければ隠れて生存点をねらう
function aiInit(u) {
  u.ai = { think: Math.random() * 0.25, mode: 'regroup', tgt: null, tp: null, goal: null, path: null, pi: 0, pathT: 0, pg: { x: 0, y: 0 },
    strafe: Math.random() < 0.5 ? 1 : -1, strT: 0, strafing: false, skill: 0.55 + Math.random() * 0.4, err: 0,
    spot: null, spotT: 0, spotChk: 0, shots: 0, roam: null, roamT: 0, hide: null, hideT: 0,
    lp: { x: 0, y: 0 }, stk: 0, jit: 0, jitA: 0 };
}
function prefRange(u, d) {
  switch (u.style) {
    case 'melee': case 'stealth': return 2.5;
    case 'snipe': return 100;
    case 'gun': return 26;
    case 'heavy': return 34;
    case 'trap': return d < 14 ? 8 : 22;
    case 'all': return d < 16 ? 2.5 : 28;
    default: return 30;
  }
}
function idxOf(u, side, list) {
  for (const g of list) { const i = u.slots[side].indexOf(g); if (i >= 0 && u.canUse(side, g)) return i; }
  return -1;
}
function mainWeapons(u) { return u.slots.m.filter(g => g && (isRanged(g) || GEARS[g].type === 'melee')); }
function quickUse(u, side, g, x, y) {
  const i = u.slots[side].indexOf(g);
  if (i < 0 || !u.canUse(side, g) || u.cd[side] > 0) return false;
  const prev = u.act[side];
  setAct(u, side, i);
  const ok = useGear(u, side, x, y, false);
  setAct(u, side, prev);
  return ok;
}
// 糸：点 (cx,cy) を通り、向き ang の糸を張る（2点は wireSpan がえらぶ）
function aiWire(u, cx, cy, ang) {
  const i = u.slots.s.indexOf('ito');
  if (i < 0 || !u.canUse('s', 'ito') || u.cd.s > 0 || (typeof Q !== 'undefined' && Q.get('noaiwire'))) return false;
  const sp = wireSpan(cx, cy, ang);
  if (!sp) return false;
  const prev = u.act.s;
  setAct(u, 's', i);
  const ok = placeWire(u, 's', sp[0], sp[1]);
  setAct(u, 's', prev);
  if (ok) S.nAiWire = (S.nAiWire || 0) + 1;
  return ok;
}
// からまった糸を切る：近接ならそちらへ振る、銃・弾なら糸の上の少し先の点を撃つ
function aiCutWire(u) {
  const w = u.wireBy;
  wireBody(w, u);
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1, w.z2 - w.z1) || 1, f0 = SEG3.s, f = clamp(f0 + (f0 < 0.5 ? 1 : -1) * Math.min(2, L * 0.4) / L, 0, 1);
  const px = w.x1 + (w.x2 - w.x1) * f, py = w.y1 + (w.y2 - w.y1) * f, pz = w.z1 + (w.z2 - w.z1) * f;
  for (const sd of ['m', 's']) {
    const g = u.gear(sd), T = g && GEARS[g].type;
    if (!g || !['melee', 'gun', 'shoot', 'snipe'].includes(T) || !u.canUse(sd, g) || u.cd[sd] > 0) continue;
    u.ang = Math.atan2(py - u.y, px - u.x);
    u.aimOv = [px, py, pz];
    const ok = useGear(u, sd, px, py, false);
    u.aimOv = null;
    if (ok) { S.nAiCut = (S.nAiCut || 0) + 1; return true; }
  }
  return false;
}
function away(u, p, dist) {
  let dx = u.x - p.x, dy = u.y - p.y; const l = Math.hypot(dx, dy) || 1;
  return freePoint(clamp(u.x + dx / l * dist, 6, C.MAP - 6), clamp(u.y + dy / l * dist, 6, C.MAP - 6));
}
function turnTo(u, a, dt) { u.ang += clamp(angDiff(a, u.ang), -7 * dt, 7 * dt); }

// ===== 隊員への指示（2026-12-21「NPCに簡単な指示」）=====
//  人の隊員が出す（PC：V この敵をねらえ・Y ついて来い・U その場で待て。スマホ：「指示」ボタン）。部隊ごとに
//   T.ordFocus = { e, by, t }：照準の先の敵を、ほかの相手より先にねらう（遠くても向かう）。たおすか30秒で終わる
//   T.ordMove  = { k:'follow'|'hold', by, t }：ついて来い＝出した人のうしろへ。待て＝出したときの場所から離れない（撃ち合いはする）
//  同じ指示をもう一度出すと解除。弱ったときに下がる・離脱するのは指示より先（やられ役にはしない）
const ORDER_JP = { focus: 'この敵をねらえ', follow: 'ついて来い', hold: 'その場で待て' };
function orderMates(u) { return S.units.filter(a => a.alive && a.team === u.team && a.ai && a !== u); }
function orderTarget(u) {   // 照準が乗っている敵、なければ照準の向きに近い、見えている敵
  if (u.isPlayer && typeof syncAimIn === 'function') syncAimIn(u);
  const A = u.aimIn; if (!A) return null;
  if (A.unit && A.unit.alive && A.unit.team !== u.team) return A.unit;
  let best = null, bs = 0.22;
  for (const e of S.units) {
    if (!e.alive || e.team === u.team || e.under || !S.teams[u.team].seen.has(e)) continue;
    const d = Math.hypot(e.x - u.x, e.y - u.y); if (d > 160) continue;
    const s = Math.abs(angDiff(Math.atan2(e.y - u.y, e.x - u.x), A.yaw ?? u.ang)) + d * 0.0005;
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}
const unitNm = e => e.mon ? MON[e.mon.kind].nm : e.boss ? '残響' : e.clone ? '残響の影' : e.name;
function giveOrder(u, k) {
  const T = S.teams[u.team], mates = orderMates(u);
  if (!mates.length) return 'NPC の隊員がいない';
  const ok = '（' + mates.map(a => a.name).join('・') + '：了解）', msg = t => opMsg(t, 'info', undefined, undefined, u.team);
  if (k === 'focus') {
    const e = orderTarget(u);
    if (!e) { if (T.ordFocus) { T.ordFocus = null; msg('指示：ねらいを解除'); return ''; } return '照準の近くに、見えている敵がいない'; }
    T.ordFocus = { e, by: u, t: S.t + 30 }; intelMark(T, e, false, false);
    msg('指示：' + unitNm(e) + 'をねらえ' + ok); S.nOrder = (S.nOrder || 0) + 1; return '';
  }
  if (T.ordMove && T.ordMove.k === k) { T.ordMove = null; msg('指示：「' + ORDER_JP[k] + '」を解除（各自の判断で動く）'); return ''; }
  T.ordMove = { k, by: u, t: S.t + 120 }; T.rally = null;
  if (k === 'hold') for (const a of mates) a.ai.hold = { x: a.x, y: a.y };
  msg('指示：' + ORDER_JP[k] + ok); S.nOrder = (S.nOrder || 0) + 1; return '';
}
function orderCheck(T) {   // 期限・相手の生死（aiThink のたびに。安い）
  const F = T.ordFocus, M = T.ordMove;
  if (F && (!F.e.alive || S.t > F.t)) { T.ordFocus = null; if (!F.e.alive && isHumanTeam(T.id)) opMsg('ねらえの目標（' + unitNm(F.e) + '）がたおれた', 'good', undefined, undefined, T.id); }
  if (M && (S.t > M.t || !M.by.alive)) T.ordMove = null;
}
function followSpot(u, L) {   // ついて来い：出した人のうしろ 4〜6m に、隊員ごとに少しずらしてならぶ
  const i = orderMates(L).indexOf(u), a = L.ang + Math.PI + (i - 1) * 0.7, r = 4.5 + (i % 2) * 1.5;
  return freePoint(clamp(L.x + Math.cos(a) * r, 6, C.MAP - 6), clamp(L.y + Math.sin(a) * r, 6, C.MAP - 6));
}

function aiThink(u) {
  const ai = u.ai, T = S.teams[u.team];
  const g = u.gear('m'), sn = g && GEARS[g].type === 'snipe';
  ai.err = gauss() * (sn ? 0.009 : g && GEARS[g].type === 'gun' ? 0.028 : 0.042) * (1.45 - ai.skill);   // 体の形の当たり判定（はば約1m）にあわせた狙いのぶれ
  ai.head = sn && Math.random() < 0.4;   // 狙撃手はときどき頭を狙う
  const smart = aiSmart(u, 'focus');
  orderCheck(T);
  const OF = T.ordFocus, OM = T.ordMove;
  const known = [];
  for (const inf of T.intel.values()) {
    const e = inf.u;
    if (!e.alive || S.t - inf.t > 5) continue;
    known.push({ e, inf, d: Math.hypot(inf.x - u.x, inf.y - u.y), vis: T.seen.has(e), fresh: S.t - inf.t < 0.5 });
  }
  const allies = S.units.filter(a => a.alive && a.team === u.team && a !== u);
  let na = null, nad = 1e9;
  for (const a of allies) { const d = Math.hypot(a.x - u.x, a.y - u.y); if (d < nad) { nad = d; na = a; } }
  const trf = u.tr / u.maxT;
  const threats = known.filter(k => k.d < 50 && k.fresh);
  const brawl = aiSmart(u, 'brawl'), close = u.style === 'melee' || u.style === 'stealth' || u.style === 'all';

  // 任意の緊急離脱：やられる前に抜けて、相手に点を渡さない
  if (trf < 0.14 && (u.leak > 0.15 * LEAK_K || threats.length) && tryBail(u)) return;
  // 糸にからまった：すぐ近くに見えている敵がいなければ、手のギアで糸を斬る・撃って切る
  if (u.wireBy && !u.wireBy.cut && u.slowT > 0.4 && !threats.some(k => k.vis && k.d < 12) && Math.random() < 0.7) aiCutWire(u);

  // ねらう相手をえらぶ
  let best = null, bs = -9;
  for (const k of known) {
    let s = 1.1 - k.d / 140;
    if (k.vis) s += 0.3;
    s += (1 - (k.inf.tr != null ? k.inf.tr : 0.75)) * 0.7;
    s += (k.inf.lost || 0) * 0.12;
    if (engagedElse(k.e, u.team)) s += 0.4;   // ほかの部隊と戦っている相手
    if (k.e === ai.tgt) s += 0.15;
    if (k.inf.trace) s -= 0.3;
    if (brawl && aiSmart(u, 'bT')) {   // 乱戦の中の相手は、近接ほど後回し（ほかの敵にも囲まれる）。近接は「漁夫の利」でも弱った相手でなければ飛びこまない
      const c = crowdAt(known, k.inf.x, k.inf.y, 15, k.e), weakK = (k.inf.tr != null ? k.inf.tr : 1) < 0.4;
      s -= (close ? 0.22 : 0.08) * c.n;
      if (close && !weakK && engagedElse(k.e, u.team)) s -= 0.3;
    }
    if (S.mode === 'monster') s += monAiScore(u, k);   // 討伐：仲間をつかんだ鉤腕・巣母・弱った敵を先に（05c-monster.js）
    if (OF && k.e === OF.e) s += 1.6;   // 指示「この敵をねらえ」
    if (smart) {
      if (k.e === u.lastHit && S.t - u.lastHitT < 2) s += 0.35;   // 撃ってきた相手に撃ち返す
      for (const a of S.units) if (a !== u && a.alive && a.team === u.team && a.ai && a.ai.mode === 'fight' && a.ai.tgt === k.e && Math.hypot(a.x - u.x, a.y - u.y) < 70) { s += 0.25; break; }   // 味方と同じ相手を集中して落とす
      if (aiSmart(u, 'cover') || aiSmart(u, 'peel')) for (const a of allies) {   // 2026-12-21「NPC同士で連携」
        if (Math.hypot(a.x - u.x, a.y - u.y) > 70) continue;
        if (aiSmart(u, 'cover') && a.lastHit === k.e && S.t - a.hurtT < 1.5 && a.tr / a.maxT < 0.6) { s += 0.45; k.cover = true; break; }   // 援護：弱った味方を撃っている相手
        if (aiSmart(u, 'peel') && !k.e.mon && k.e.style !== 'snipe' && a.style !== 'melee' && Math.hypot(k.inf.x - a.x, k.inf.y - a.y) < 7 && (!k.e.ai || k.e.ai.tgt === a)) { s += 0.4; k.peel = true; break; }   // 引きはがし：銃の味方にせまる相手
      }
      if (aiSmart(u, 'lockhelp') && k.e.lock && k.vis) { const o = k.e.lock.a === k.e ? k.e.lock.b : k.e.lock.a; if (o && o.team === u.team) s += 0.5; }   // 味方と鍔迫り合いで動けない相手を撃つ
    }
    if (s > bs) { bs = s; best = k; }
  }

  // その場の人数の差
  let foes = 0, friends = 1;
  if (best) {
    for (const k of known) if (k.fresh && Math.hypot(k.inf.x - best.inf.x, k.inf.y - best.inf.y) < 35) foes += k.e.mon && (k.e.mon.kind === 'mushi' || k.e.mon.kind === 'hane') ? 0.4 : 1;   // 討伐の小型は群れで来るので、数で負けたと思って下がりつづけない
    for (const a of allies) if (Math.hypot(a.x - u.x, a.y - u.y) < 45) friends++;
  }
  const weakT = best && (best.inf.tr != null ? best.inf.tr : 1) < 0.4;
  let outnumbered = foes > friends + (weakT ? 1 : 0);
  // 自分のまわり（30m）でも数を見る：ねらう相手のまわりだけ見ていると、横にいる別の敵の前へ出ていった
  if (brawl && best && aiSmart(u, 'bO')) {
    let mf = 0, ma = 1;
    for (const k of known) if (k.fresh && k.d < 30) mf += k.e.mon && (k.e.mon.kind === 'mushi' || k.e.mon.kind === 'hane') ? 0.4 : 1;
    for (const a of allies) if (Math.hypot(a.x - u.x, a.y - u.y) < 30) ma++;
    if (mf >= 2 && mf > ma + (weakT ? 1 : 0)) outnumbered = true;
  }

  let mode = 'roam';
  if (best) {
    const near = best.d < Math.max(60, prefRange(u, best.d) * 1.6);
    const hurtBody = u.parts.torso.hp < u.parts.torso.max * 0.5 || u.parts.head.hp < u.parts.head.max * 0.5;
    if (u.style !== 'snipe' && (((trf < 0.4 || hurtBody) && threats.length && !(weakT && best.d < 10)) || (outnumbered && best.d > (brawl && aiSmart(u, 'bO') ? 8 : 12)))) mode = 'retreat';
    else if (near || best.vis) {
      // 序盤はひとりで深追いせず合流を優先
      if (S.t < 45 && friends === 1 && na && best.d > 25 && !engagedElse(best.e, u.team) && !weakT) mode = 'regroup';
      else mode = 'fight';
    }
  }
  if (mode === 'roam' && na && nad > 35 && (S.t < 150 || S.mode === 'monster')) mode = 'regroup';   // 討伐はずっと、はぐれたら合流（ひとりだと群れに囲まれる）
  if (T.rally && S.t < T.rally.t && (mode !== 'fight' || best.d > 30)) mode = 'rally';
  // 終盤（残り4人以下か、残り2分。部隊戦だけ）：うろうろしない。前は「隠れる」と「あてなく歩く」しかなく、
  //  残り2〜3人になると、おたがい場所がわからないまま、時間切れまで歩き回っていた。
  //   生き残れば勝てる（生存点こみで上）→ 隠れ場所を1つ決めて動かない
  //   生き残っても勝てない → 探して戦う（場所がわからなければ、オペレーターのおおよその位置 egPing へ）
  //   そのうえ弱っている（エーテル少・深手・数で負け）→ 相手に点を渡さないよう任意の離脱（敵が近くて抜けられなければ戦う）
  const eg = S.mode === 'squad' && !(typeof Q !== 'undefined' && Q.get('noeg')) && (S.units.filter(x => x.alive).length <= 4 || S.dur - S.t < 120);
  ai.eg = eg;
  if (eg) {
    const fin = o => o.kp + (teamAlive(o.id) > 0 ? C.SURVIVE : 0);
    const lead = T.kp + C.SURVIVE - Math.max(...S.teams.filter(o => o.id !== u.team).map(fin));
    const foesAlive = S.units.filter(x => x.alive && x.team !== u.team).length;
    const hurtB = u.parts.torso.hp < u.parts.torso.max * 0.5 || u.parts.head.hp < u.parts.head.max * 0.5;
    const weak = trf < 0.35 || hurtB || foesAlive >= allies.length + 3;
    if (lead > 0) {   // 見つかったら、弱っていなければ逃げずに迎え撃つ（逃げると追いかけっこが長く続いた）
      if (best && best.d < (weak ? 14 : 40)) { if (mode === 'roam' || mode === 'regroup' || mode === 'hide') mode = 'fight'; }
      else mode = 'hide';
    }
    else {
      ai.weakT = weak ? (ai.weakT ?? S.t) : null;
      if (weak && lead < 0 && S.t - ai.weakT > 3 && mode !== 'fight' && tryBail(u)) return;   // 3秒ようすを見てから
      if (mode === 'hide' || mode === 'regroup') mode = 'roam';   // roam は終盤なら敵を探しに行く（planRoam）
    }
  }
  // 転送直後はまず様子を見る
  if (S.t < 6 && S.t - u.hurtT > 3 && mode === 'fight' && best.d > 15) mode = na ? 'regroup' : 'roam';
  // 人の隊員からの指示（下がる・離脱は指示より先）
  if (OF && best && best.e === OF.e && mode !== 'retreat') mode = 'fight';   // ねらえ：遠くても向かう
  if (OM && OM.k === 'follow' && mode !== 'retreat' && mode !== 'panel') {   // ついて来い：はなれたら戦いをやめて追う
    const dl = Math.hypot(OM.by.x - u.x, OM.by.y - u.y);
    if (dl > (mode === 'fight' ? 26 : 7)) mode = 'follow';
  }
  if (OM && OM.k === 'hold' && ai.hold && (mode === 'roam' || mode === 'regroup' || mode === 'rally' || mode === 'hide')) mode = 'hold';
  // 配電盤をねらう係：戦っていなければ落としに行く
  if (u === S.panelGoer && M.mall && !S.dark && S.t > 15 && (mode === 'roam' || mode === 'regroup' || mode === 'rally' || (mode === 'fight' && best.d > 30 && !best.vis))) mode = 'panel';
  // 考えを1秒もたたずに行ったり来たりさせない（歩き回り系どうし・逃げはじめ）。前は0.25秒ごとに変わって、向きを変えてばかりいた
  if (aiSmart(u, 'calm') && !eg && ai.mode && mode !== ai.mode && S.t - (ai.modeT || 0) < 1.0 && mode !== 'follow' && mode !== 'hold') {
    const walk = m => m === 'roam' || (m === 'regroup' && na) || (m === 'rally' && T.rally && S.t < T.rally.t);
    if (walk(ai.mode) && walk(mode)) mode = ai.mode;
    else if (ai.mode === 'retreat' && mode === 'fight' && best && !(best.vis && best.d < 10)) mode = 'retreat';
  }
  if (mode === 'fight' && best && best.e !== ai.tgt) { if (best.cover) S.nCover = (S.nCover || 0) + 1; if (best.peel) S.nPeel = (S.nPeel || 0) + 1; }
  if (ai.mode !== mode) { ai.modeT = S.t; const t = u.team === 0 ? '0' : 'X'; (S.aiSw = S.aiSw || {})[t] = (S.aiSw[t] || 0) + 1; }
  ai.mode = mode; ai.strafing = false;
  if (ai.pc && mode !== 'fight') { if (ai.pc.st !== 'on') pcCount(u, 'pcFail', 'mode'); ai.pc = null; ai.pcNo = S.t + 3; }   // 高い所へ向かうのは戦っているときだけ
  if (best) best.crowd = brawl && aiSmart(u, 'bH') ? crowdAt(known, best.inf.x, best.inf.y, 14, best.e) : { n: 0, teams: 0 };

  if (mode === 'panel') { ai.goal = { x: M.mall.panel.x, y: M.mall.panel.y }; ai.tgt = null; travelGear(u); }
  else if (mode === 'fight') {
    planFight(u, best, threats); if (S.mode === 'monster' && best.e.mon) monAiFight(u, best.e);
    // 指示中の戦い：待て＝待つ場所から5m、ついて来い＝出した人から14m より先へは行かない（高い所へも行かない）
    const anc = OM && OM.k === 'hold' && ai.hold ? ai.hold : OM && OM.k === 'follow' ? OM.by : null, ar = OM && OM.k === 'hold' ? 5 : 14;
    if (anc && ai.goal && Math.hypot(ai.goal.x - anc.x, ai.goal.y - anc.y) > ar) {
      ai.goal = OM.k === 'hold' ? { x: anc.x, y: anc.y } : followSpot(u, anc);
      if (ai.pc) { ai.pc = null; ai.pcNo = S.t + 3; }
    }
  }
  else if (mode === 'follow' || mode === 'hold') {
    ai.tgt = best ? best.e : null; ai.tp = best ? { x: best.inf.x, y: best.inf.y } : null;
    ai.goal = mode === 'hold' ? { x: ai.hold.x, y: ai.hold.y } : followSpot(u, OM.by);
    if (mode === 'follow') travelGear(u);
  }
  else if (mode === 'retreat') planRetreat(u, best, threats.length ? threats : [best], na);
  else if (mode === 'regroup' || mode === 'rally') {
    ai.tgt = best ? best.e : null; ai.tp = best ? { x: best.inf.x, y: best.inf.y } : null;
    ai.goal = mode === 'rally' ? { x: T.rally.x, y: T.rally.y } : { x: na.x, y: na.y };
    travelGear(u);
  }
  else if (mode === 'hide') planHide(u, known);
  else planRoam(u, known);
  // 行き先が足の遅くなる水の中なら、近くの岸へ。水の中の相手も追って入らず岸から撃つ・待つ（近接で8m以内のときだけ追って入る）
  if (aiSmart(u, 'water') && ai.goal && wetAt(ai.goal.x, ai.goal.y) && !(mode === 'fight' && prefRange(u, best.d) < 5 && best.d < 8)) ai.goal = aiDry(ai.goal);

  // 狙撃されたら壁を立てる
  if (S.t - u.hurtT < 0.8 && u.lastHit && u.lastHit.alive && u.lastHit.style === 'snipe' && Math.random() < 0.5) {
    const lh = u.lastHit, l = Math.hypot(lh.x - u.x, lh.y - u.y) || 1;
    for (const sd of ['m', 's']) if (u.slots[sd].includes('ryuheki') && quickUse(u, sd, 'ryuheki', u.x + (lh.x - u.x) / l * 5, u.y + (lh.y - u.y) / l * 5)) break;
  }
  // 隆壁で近くの敵をはね上げる（空中の相手は狙いやすい）
  if (mode === 'fight' && best && best.e && best.e.alive && best.e.z < 1 && Math.random() < 0.07 && S.teams[u.team].seen.has(best.e)) {
    const e = best.e, d = Math.hypot(e.x - u.x, e.y - u.y);
    if (d > 3 && d < 16 && los(u, e)) {
      // 相手が建物の壁ぎわにいれば、壁から棚を生やして押し飛ばす。そうでなければ足もとに立ててはね上げる
      let wp = null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ob = cellAt(e.x + dx * 1.6, e.y + dy * 1.6);
        if (ob && ob !== OOB && ob.kind !== 'ramp' && obTop(ob) > e.z + 2) { const f = wallFace(u, e.x + dx * 1.6, e.y + dy * 1.6); if (f && Math.hypot(f.x - e.x, f.y - e.y) < 2.2) { wp = [e.x + dx * 1.6, e.y + dy * 1.6]; break; } }
      }
      u.wantLedge = !!wp;
      for (const sd of ['m', 's']) if (u.slots[sd].includes('ryuheki') && quickUse(u, sd, 'ryuheki', wp ? wp[0] : e.x, wp ? wp[1] : e.y)) { if (wp) S.nLedge = (S.nLedge || 0) + 1; break; }
      u.wantLedge = false;
    }
  }
  // 罠師：通り道や逃げ道に仕掛けを置く
  if (u.slots.s.includes('shikake') && u.cd.s <= 0) {
    const mine = S.traps.filter(t => t.owner === u).length;
    let p = null;
    if (mode === 'retreat' && Math.random() < 0.5) p = { x: u.x, y: u.y };
    else if (mode === 'fight' && best && best.d < 26 && best.d > 5 && Math.random() < 0.3) {   // 近づいてくる敵の通り道に
      const ev = Math.hypot(best.e.vx, best.e.vy) > 2 ? 0.8 : 0;
      p = { x: best.inf.x + best.e.vx * ev - (best.inf.x - u.x) * 0.25, y: best.inf.y + best.e.vy * ev - (best.inf.y - u.y) * 0.25 };
    }
    else if ((mode === 'roam' || mode === 'hide' || mode === 'regroup') && mine < 4 && Math.random() < 0.05) p = { x: u.x, y: u.y };
    if (p) quickUse(u, 's', 'shikake', p.x, p.y);
  }
  // 糸：近づいてくる敵との間の道に横切る糸、待っている間は近くの道に
  if (u.slots.s.includes('ito') && u.cd.s <= 0) {
    const mine = S.wires.filter(w => w.owner === u && !w.cut).length;
    if (mode === 'fight' && best && best.d < 28 && best.d > 8 && Math.random() < 0.12) {
      const a = Math.atan2(best.inf.y - u.y, best.inf.x - u.x), k = Math.min(7, best.d * 0.4);
      aiWire(u, u.x + Math.cos(a) * k, u.y + Math.sin(a) * k, a + Math.PI / 2);
    } else if ((mode === 'hide' || mode === 'regroup' || (mode === 'roam' && u.style === 'trap')) && mine < 4 && Math.random() < 0.05) {
      const a = Math.atan2(u.vy, u.vx) || Math.random() * 6.283, back = Math.hypot(u.vx, u.vy) > 1 ? -3 : 0;
      aiWire(u, u.x + Math.cos(a) * back, u.y + Math.sin(a) * back, a + Math.PI / 2);
    }
  }
  // 瞬移：回りこむ・逃げる
  if (u.slots.s.includes('shunii') && u.cd.s <= 0 && best) {
    if (mode === 'fight' && best.vis && best.d > 9 && best.d < 30 && Math.random() < 0.18) {
      const a = Math.atan2(best.inf.y - u.y, best.inf.x - u.x) + (Math.random() < 0.5 ? 0.5 : -0.5);
      quickUse(u, 's', 'shunii', u.x + Math.cos(a) * best.d, u.y + Math.sin(a) * best.d);
    } else if (mode === 'retreat' && ai.goal && Math.random() < 0.3) quickUse(u, 's', 'shunii', ai.goal.x, ai.goal.y);
  }
}
function travelGear(u) {
  const w = mainWeapons(u)[0];
  setAct(u, 'm', w ? u.slots.m.indexOf(w) : -1);
  let s = idxOf(u, 's', ['gaitou']); if (s < 0) s = idxOf(u, 's', ['shield']);
  setAct(u, 's', s);
}
function aiGearsFight(u, k, d, losT, threats) {
  const st = u.style;
  const hurt = S.t - u.hurtT < 1.2 || S.t - u.shHitT < 0.8;
  if (u.comp && !(hurt && threats.length > 1)) return;   // 合成中はギアを持ちかえない（囲まれて撃たれているときだけやめる）
  let m = -1, s = -1;
  if (st === 'stealth' && d > 4.5 && !hurt) {   // 透明化で近づく
    s = idxOf(u, 's', ['toumei']);
    if (s >= 0) { setAct(u, 'm', -1); setAct(u, 's', s); return; }
  }
  if (st === 'snipe') {
    m = d < 45 ? idxOf(u, 'm', ['soku', 'chou', 'juu2']) : idxOf(u, 'm', (S.t - k.e.shHitT < 3 || Math.random() < 0.25) ? ['juu2', 'chou'] : ['chou', 'juu2', 'soku']);
    s = (d < 40 || hurt) ? idxOf(u, 's', ['shield']) : idxOf(u, 's', ['gaitou']);
  } else {
    const list = [];
    if (d < 7) list.push(...(st === 'stealth' ? ['hari', 'tachi'] : ['tachi', 'hari']), 'tateken');   // 奇襲手は変形刃が先
    else if (d < 8 && st === 'stealth') list.push('hari');   // 伸ばし突きの届く所
    if (d < 15) list.push('sandan');
    if (!losT) list.push('tekidan', 'kyoku', 'tsuibi');
    else if (aiSmart(u, 'shsw') && shieldInfo(k.e) && d > 8) list.push('kyoku', 'tsuibi', 'sakuretsu', 'tekidan');   // 障壁を構えた相手には正面から撃たない
    if (losT && d < 50 && Math.random() < 0.25) list.push('tekidan');
    if (k.e.mon) {   // 討伐：飛ぶ羽虫には追尾弾、固い大型（胴の装甲）には障壁ごと撃ちぬく重銃・炸裂弾
      const mk = k.e.mon.kind;
      if (mk === 'hane' && k.e.mon.st !== 'stun') list.unshift('tsuibi', 'kikan');
      else if (mk === 'hou' || mk === 'su' || mk === 'kujira' || mk === 'kagi') list.unshift('juu2', 'sakuretsu');
    }
    list.push('kikan', 'juu', 'kenjuu', 'choku', 'sakuretsu', 'kyoku', 'tsuibi', 'tekidan', 'sandan', 'tachi', 'hari', 'tateken');
    m = idxOf(u, 'm', list);
    if (hurt || threats.length > 1 || st === 'melee' || st === 'stealth') s = idxOf(u, 's', ['shield']);
    if (s < 0 || (!hurt && u.tr / u.maxT > 0.6 && Math.random() < 0.15)) {   // 両手で攻撃
      const r = idxOf(u, 's', !losT ? ['tsuibi', 'kyoku', 'choku', 'sakuretsu'] : ['choku', 'tsuibi', 'sakuretsu', 'kyoku']);
      if (r >= 0 && (d > 7 || st === 'mid')) s = r;
    }
    const mg = m >= 0 ? u.slots.m[m] : null;
    if (u.slots.s.includes('omori') && isRanged(mg) && d < 45 && losT && k.e.weights < C.LEAD_MAX - 1 && Math.random() < 0.25) s = idxOf(u, 's', ['omori']);
    if (u.slots.s.includes('hyoushiki') && !k.e.mon && isRanged(mg) && losT && !(k.e.markT[u.team] > S.t) && Math.random() < (k.e.has('gaitou') ? 0.5 : 0.12)) s = idxOf(u, 's', ['hyoushiki']);
    if (s < 0) s = idxOf(u, 's', ['shield']);
  }
  if (u.tr / u.maxT < 0.3 && threats.length >= 2) {   // 全方位の守り
    const fm = idxOf(u, 'm', ['shield']), fs = idxOf(u, 's', ['shield']);
    if (fm >= 0 && fs >= 0) { m = fm; s = fs; }
  }
  setAct(u, 'm', m); setAct(u, 's', s);
  if (u.has('shield')) u.shMode = (k.inf.snipe || (hurt && threats.length <= 1)) ? 'focus' : 'wide';
}
function planFight(u, k, threats) {
  const ai = u.ai, e = k.e, d = k.d, tp = { x: k.inf.x, y: k.inf.y };
  ai.tgt = e; ai.tp = tp;
  const losT = k.vis && los(u, e);
  aiGearsFight(u, k, d, losT, threats);
  const pr = prefRange(u, d);
  // 乱戦（相手のまわり14m にほかの敵が2人以上）：弱った相手でなければ、ふちで待つ。近接は見えない所で、銃や弾は見通せる所で。
  //  まわりが減ったら（だれかが倒れたら）つっこむ＝漁夫の利。前は近接がまっすぐ相手の所へ走って、まわりの敵にも撃たれていた
  const weakT = (k.inf.tr != null ? k.inf.tr : 1) < 0.4, close = pr < 5;
  if (!close && aiSmart(u, 'high') && aiHigh(u, k, d, losT, pr)) { ai.strafing = false; return; }   // 高い所へ上がって上から撃つ
  if (k.crowd && k.crowd.n >= 2 && !weakT && u.style !== 'snipe' && (close ? d > 6 : !losT)) {
    const sp = aiStandoff(u, tp, close ? 24 : clamp(pr, 22, 40), !close);
    if (sp) { ai.goal = sp; S.nAiHold = (S.nAiHold || 0) + 1; return; }
  }
  if (u.style === 'snipe') {
    if (d < 30) ai.goal = away(u, tp, 30);
    else {
      if (!ai.spot || S.t > ai.spotT || ai.shots >= 3 || (!losT && S.t > ai.spotChk)) { ai.spot = findSnipeSpot(u, tp); ai.spotT = S.t + 10; ai.shots = 0; ai.spotChk = S.t + 3; }
      ai.goal = ai.spot;
    }
  } else if (pr < 5) {
    ai.goal = tp;
    if (d > 10 && d < 42 && k.vis && !u.air && Math.random() < 0.5) quickUse(u, 's', 'tobiita', tp.x, tp.y);
  } else {
    const noLosOk = u.slots.m.includes('kyoku') || u.slots.m.includes('tsuibi') || u.slots.s.includes('tsuibi');
    if (!losT && !(noLosOk && d < 45)) ai.goal = tp;
    else if (d > pr + 12) ai.goal = tp;
    else if (d < pr - 12) ai.goal = away(u, tp, 10);
    else { ai.goal = { x: u.x, y: u.y }; ai.strafing = losT || !aiSmart(u, 'calm'); }   // 横歩きは撃ち合っているときだけ（見えない相手に横歩きしても意味がない）
    if (aiSmart(u, 'flank') && d < pr + 20) { const f = aiFlank(u, e, tp, pr); if (f) { ai.goal = f; ai.strafing = false; } }   // 味方と同じ相手なら横へ回りこんで十字砲火
  }
}
function planRetreat(u, k, threats, na) {
  const ai = u.ai;
  let cx = 0, cy = 0;
  for (const t of threats) { cx += t.inf.x; cy += t.inf.y; }
  cx /= threats.length; cy /= threats.length;
  let ax = u.x - cx, ay = u.y - cy; const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
  if (na) { const bx = na.x - u.x, by = na.y - u.y, bl = Math.hypot(bx, by) || 1; ax += bx / bl * 0.7; ay += by / bl * 0.7; }
  const al = Math.hypot(ax, ay) || 1;
  ai.goal = freePoint(clamp(u.x + ax / al * 35, 6, C.MAP - 6), clamp(u.y + ay / al * 35, 6, C.MAP - 6));
  if (aiSmart(u, 'hide')) { const g = aiHideSpot(u, Math.atan2(ay, ax), threats, na); if (g) ai.goal = g; }   // 敵から見通せない所へ逃げる
  ai.tgt = k ? k.e : null; ai.tp = k ? { x: k.inf.x, y: k.inf.y } : null;
  const w = mainWeapons(u).find(g => isRanged(g)) || mainWeapons(u)[0];
  setAct(u, 'm', w ? u.slots.m.indexOf(w) : -1);
  const close = threats.some(t => t.d < 45 && t.vis);
  let s = close ? idxOf(u, 's', ['shield']) : idxOf(u, 's', ['gaitou']);
  if (s < 0) s = idxOf(u, 's', ['shield', 'gaitou']);
  setAct(u, 's', s); u.shMode = 'focus';
  if (!u.air && Math.random() < 0.25) quickUse(u, 's', 'tobiita', ai.goal.x, ai.goal.y);
  if (Math.random() < 0.15) aiWire(u, u.x - ax * 2.5, u.y - ay * 2.5, Math.atan2(ay, ax) + Math.PI / 2);   // 逃げてきた道をふさぐ糸（少しうしろに、道を横切る向き）
}
function planRoam(u, known) {
  const ai = u.ai, T = S.teams[u.team];
  let goal = null, gd = 230;
  for (const h of S.hot) {   // ほかの部隊どうしの戦いへ（漁夫の利）
    if (S.t - h.t > 20 || h.a === u.team || h.b === u.team) continue;
    const d = Math.hypot(h.x - u.x, h.y - u.y);
    if (ai.eg && d < 10) continue;   // 終盤：着いたのに誰もいない所は捨てて、次の手がかりへ
    if (d < gd) { gd = d; goal = { x: h.x, y: h.y }; }
  }
  // （2026-12-20 に「ほかの部隊どうしの戦いへはふちで止まる」も試したが、16人60試合で部隊0の点が 231→190 に落ちたのでやめた。
  //   着くころには戦いは終わっていて、弱った敵を取りのがすだけだった。着いてからは planFight の乱戦の判断がはたらく）
  if (!goal) {
    let bd = 1e9;
    for (const inf of T.intel.values()) {
      if (!inf.u.alive || S.t - inf.t > 30) continue;
      const d = Math.hypot(inf.x - u.x, inf.y - u.y);
      if (ai.eg && d < 10) continue;
      if (d < bd) { bd = d; goal = { x: inf.x, y: inf.y }; }
    }
  }
  if (!goal && ai.eg) goal = egPing(u, T);   // 終盤：敵のおおよその位置へ
  if (!goal) {
    if (!ai.roam || Math.hypot(ai.roam.x - u.x, ai.roam.y - u.y) < 8 || S.t > ai.roamT) {
      const c = C.MAP / 2;
      ai.roam = freePoint(clamp(c + (Math.random() - 0.5) * 200, 10, C.MAP - 10), clamp(c + (Math.random() - 0.5) * 200, 10, C.MAP - 10));
      ai.roamT = S.t + 25;
    }
    goal = ai.roam;
  }
  // 狙撃手は近くの高台があれば、坂をのぼって上から見張る
  if (u.style === 'snipe' && !ai.eg && u.z < 3 && !ai.climb2 && !(ai.perch && S.t < ai.perch.t) && !(typeof Q !== 'undefined' && Q.get('noperch'))) {
    let br = null, bd = 150;
    for (const b of M.blds) if (b.kind === 'ramp' && b.h0 === 0) { const p = rampFoot(b), d = Math.hypot(p.x - u.x, p.y - u.y); if (d < bd) { bd = d; br = b; } }
    if (br) {
      const p = rampFoot(br);
      if (bd < 2.5) { ai.climb2 = br; ai.climb2T = S.t + 6; }
      ai.goal = { x: p.x, y: p.y }; ai.tgt = null; travelGear(u); return;
    }
  }
  if (u.style === 'snipe' && !ai.eg && Math.hypot(goal.x - u.x, goal.y - u.y) < 90) goal = { x: u.x, y: u.y };   // 狙撃手は遠くで待つ（終盤は待たずに探す。待つと外套どうしで見つけられず、時間切れまで動かなかった）
  ai.goal = goal; ai.tgt = null;
  travelGear(u);
}
// 終盤に、オペレーターが伝える敵のおおよその位置（いちばん近い敵から 18m 以内のどこか）。12秒ごとか、着いたら新しくする
function egPing(u, T) {
  const P = T.egPing;
  if (P && S.t < P.t && Math.hypot(P.x - u.x, P.y - u.y) > 10) return P;
  let e = null, bd = 1e9;
  for (const x of S.units) if (x.alive && x.team !== u.team) { const d = Math.hypot(x.x - u.x, x.y - u.y); if (d < bd) { bd = d; e = x; } }
  if (!e) return null;
  const a = Math.random() * 6.283, r = Math.random() * 18;
  const p = freePoint(clamp(e.x + Math.cos(a) * r, 6, C.MAP - 6), clamp(e.y + Math.sin(a) * r, 6, C.MAP - 6));
  T.egPing = { x: p.x, y: p.y, t: S.t + 12 };
  if (isHumanTeam(T.id) && S.t - (T.egMsgT ?? -99) > 25) { T.egMsgT = S.t; opMsg(`敵の反応：${gridName(p.x, p.y)} 地区のあたり`, 'info', undefined, undefined, T.id); }
  return T.egPing;
}
function planHide(u, known) {
  const ai = u.ai;
  // 終盤は一度決めたら動かない（前は8秒ごとに選びなおして歩き回っていた）。敵がその場所の近くに来たときだけ選びなおす
  const near = ai.hide && known.some(k => k.fresh && Math.hypot(k.inf.x - ai.hide.x, k.inf.y - ai.hide.y) < 35);
  if (ai.eg && ai.hide && !near && S.t <= ai.hideT) { ai.goal = ai.hide; ai.tgt = null; travelGear(u); return; }
  if (!ai.hide || S.t > ai.hideT || near) {
    let best = null, bs = -1;
    for (let i = 0; i < 14; i++) {
      const p = freePoint(10 + Math.random() * (C.MAP - 20), 10 + Math.random() * (C.MAP - 20));
      let md = 1e9; for (const k of known) md = Math.min(md, Math.hypot(k.inf.x - p.x, k.inf.y - p.y));
      for (const e of S.units) if (e.alive && e.team !== u.team && S.teams[u.team].radar.has(e)) md = Math.min(md, Math.hypot(e.x - p.x, e.y - p.y));
      const s = Math.min(md, 200) - Math.hypot(p.x - u.x, p.y - u.y) * 0.3;
      if (s > bs) { bs = s; best = p; }
    }
    ai.hide = best; ai.hideT = S.t + (ai.eg ? 60 : 8);
  }
  ai.goal = ai.hide; ai.tgt = null;
  travelGear(u);
}
function findSnipeSpot(u, tp) {
  let best = null, bd = 1e9;
  for (let i = 0; i < 28; i++) {
    const a = Math.random() * Math.PI * 2, r = 70 + Math.random() * 60;
    const x = tp.x + Math.cos(a) * r, y = tp.y + Math.sin(a) * r;
    if (x < 5 || y < 5 || x > C.MAP - 5 || y > C.MAP - 5 || circleHits(x, y, 1.3) || !rayFree(x, y, tp.x, tp.y)) continue;
    const d = Math.hypot(x - u.x, y - u.y);
    if (d < bd) { bd = d; best = { x, y }; }
  }
  return best || { x: u.x, y: u.y };
}

// 毎フレーム：狙って撃つ・動く
function aiUpdate(u, dt) {
  const ai = u.ai;
  ai.think -= dt;
  if (ai.think <= 0) { ai.think = 0.22 + Math.random() * 0.08; aiThink(u); if (!u.alive) return; }
  const T = S.teams[u.team];
  const e = ai.tgt;
  if (e && e.alive && ai.tp && (ai.mode === 'fight' || ai.mode === 'retreat')) {
    const seen = T.seen.has(e), known = seen || T.radar.has(e);
    let tx = seen ? e.x : ai.tp.x, ty = seen ? e.y : ai.tp.y;
    if (seen && e.mon) { const P = monAimPt(e, u); tx = P.x; ty = P.y; }   // 敵性体は弱点の目をねらう
    const d = Math.hypot(tx - u.x, ty - u.y);
    const g = u.gear('m'), spd = g && (GEARS[g].spd || (GEARS[g].opt && GEARS[g].opt.spd));
    if (seen && spd) { const ft = d / spd, k = 0.55 + 0.45 * ai.skill; tx += e.vx * ft * k; ty += e.vy * ft * k; }   // 動く相手の先を読む
    if (u.has('tateken')) u.tkMode = d < 6.5 || (e.style === 'melee' && d < 12) ? 'ken' : 'tate';   // 盾剣：近づくまでは盾、間合いに入ったら剣
    const a = Math.atan2(ty - u.y, tx - u.x) + ai.err;
    const ax = u.x + Math.cos(a) * d, ay = u.y + Math.sin(a) * d;
    turnTo(u, a, dt);
    const myLos = seen && los(u, e);
    aiGuard(u, e, d, seen, dt);
    // 合成弾：余裕があれば合成を始め、できたら狙いが合ったときに撃つ（03b-composite.js）
    if (u.comp) {
      if (u.comp.ready && Math.abs(angDiff(u.ang, a)) < 0.25 && known && d < CBUL[u.comp.key].rng * 0.95) {
        if (CBUL[u.comp.key].sub === 'curve') u.aiRoute = myLos ? [] : aiCurveRoute(u, e);
        if (fireComp(u, ax, ay)) ai.shots++;
      }
    } else if (seen && !(typeof Q !== 'undefined' && Q.get('nocomp'))) aiComp(u, e, d, dt, myLos);
    if (Math.abs(angDiff(u.ang, a)) < 0.25 && known) {
      for (const side of ['m', 's']) {
        const gg = u.gear(side);
        if (!gg || u.cd[side] > 0) continue;
        // 変形刃：刃の届かない少し先（7.5m まで）の見えている敵には刃をのばして突く。近ければ刃にもどす
        if (gg === 'hari' && !u.lock) { const want = d > GEARS.hari.rng + bodyR(e) + 0.4 && d < HARI_FORMS.nobi.rng + bodyR(e) && myLos ? 'nobi' : 'ha'; if ((u.hform || 'ha') !== want) hariCycle(u, want); }
        const D = GEARS[gg].type === 'melee' ? meleeDef(u, gg) : GEARS[gg];
        if (D.type === 'melee') {
          if (d <= D.rng + bodyR(e) + 0.1) useGear(u, side, ax, ay, false);
          // 伸刃：反対の手にあれば、間合いの外・斬撃の届く所の見えている敵へ。そのときだけ反対の手を伸刃に持ちかえる
          else if (gg === 'tachi' && myLos && d < GEARS.nobiba.rng - 1 && d > 5 && u.slots[other(side)].includes('nobiba') && u.tr > GEARS.nobiba.cost + 8 && Math.abs(e.z - u.z) < 3 && Math.random() < dt * 0.9) quickUse(u, other(side), 'nobiba', ax, ay);
          else if (gg === 'hari' && myLos && d < 20 && d > 8.5 && Math.random() < dt * 0.5) useGear(u, side, ax, ay, true);
        } else if (isRanged(gg)) {
          const rg = D.rng * (D.type === 'shoot' ? PRESETS[u.preset].r : 1);
          if (d > rg * 0.95) continue;
          if (D.sub === 'curve') u.aiRoute = myLos ? [] : aiCurveRoute(u, e);   // 曲射弾：見えない相手には回りこむ軌道を先に決める
          const ok = myLos || (D.sub === 'curve' && d < rg * 0.8) || (D.sub === 'homing' && known) || (D.sub === 'lob' && known && d > 8);
          // 分割：遠くで速く動く相手には2つに割って撒く。障壁を構えている相手には割らない（一点で削る）
          if (D.type === 'shoot') u.split = !(typeof Q !== 'undefined' && Q.get('nosplit')) && !shieldInfo(e) && !D.rad && D.sub !== 'homing' && d > 30 && Math.hypot(e.vx, e.vy) > 4 ? 1 : 0;
          if (ok && (ai.mode === 'fight' || myLos) && useGear(u, side, ax, ay, false)) ai.shots++;
        }
      }
    }
  } else {
    if (u.tkMode === 'tate') u.tkMode = 'ken';   // 戦っていないときは剣（足が速い）
    if (Math.abs(u.mvx) + Math.abs(u.mvy) > 0.1) turnTo(u, Math.atan2(u.mvy, u.mvx), dt);
  }
  aiJump(u, dt);
  if (aiSmart(u, 'dodge')) aiDodge(u);
  if (aiSmart(u, 'gap')) aiGap(u, dt);
  aiMove(u, dt);
}
// 刃で受ける構え（持っているだけでは受けない）：近接の相手が間合いに入ってこちらを向いているとき、
//  または前から撃たれた直後に、少しのあいだ構える。自分が振るときは構えがとける（guarding が atkT を見る）
function aiGuard(u, e, d, seen, dt) {
  if (!bladeGear(u) || u.lock || !seen || S.t < (u.guardUntil || -9)) return;
  const facing = Math.abs(angDiff(Math.atan2(u.y - e.y, u.x - e.x), e.ang)) < 0.7;
  const melee = e.style === 'melee' && d < 6.5 && facing;
  const shot = S.t - u.hurtT < 0.6 && u.lastHit === e && facing && d < 45;
  if (!melee && !shot) return;
  if (Math.random() < dt * (melee ? 3.5 : 2) * (0.4 + 0.6 * u.ai.skill)) u.guardUntil = S.t + (melee ? 0.35 : 0.6) + Math.random() * 0.35;
}
// ジャンプ：戦いの最中に跳んでよける・屋根の上の相手へ跳び上がる（空中で続けて跳ぶ）
function aiJump(u, dt) {
  const ai = u.ai, e = ai.tgt;
  if (u.weights >= C.LEAD_MAX || u.has('toumei') || u.tr < 6 || (typeof Q !== 'undefined' && Q.get('nojump'))) return;
  if (u.air) { if (ai.climb && u.vz < 2 && u.z < ai.climb) doJump(u, ai.climbA); return; }
  ai.climb = 0;
  if (!e || !e.alive || ai.mode !== 'fight' || !S.teams[u.team].seen.has(e) || ai.pc) return;   // 高い所へ向かう・上にいる間は、よける跳びをしない（屋根から跳び出してしまう）
  const d = Math.hypot(e.x - u.x, e.y - u.y), close = u.style === 'melee' || u.style === 'stealth' || u.style === 'all';
  if (close && e.z > u.z + 1.5 && d < 16) {   // 高い所の相手へ
    ai.climbA = Math.atan2(e.y - u.y, e.x - u.x); ai.climb = e.z + 0.6;
    const i = u.slots.s.indexOf('tobiita');
    if (e.z > u.z + 8 && i >= 0 && u.cd.s <= 0 && u.canUse('s', 'tobiita')) { const prev = u.act.s; setAct(u, 's', i); jump(u, 's', e.x, e.y, 0.95); setAct(u, 's', prev); }
    else doJump(u, ai.climbA);
    return;
  }
  // 理由のない跳びはしない：近接は見通せる相手へつめるときだけ、ほかは撃たれた直後か、ねらわれて見通されているときだけ
  if (aiSmart(u, 'calm')) {
    if (close) { if (!(d > 9 && d < 30 && los(u, e) && clearLine(u.x, u.y, e.x, e.y, 0.6))) return; }
    else if (!(S.t - u.hurtT < 1.5 || ((e.ai ? e.ai.tgt === u : true) && d < 40 && los(u, e)))) return;
  }
  if (close ? d > 9 && d < 30 && Math.random() < dt * 0.35 : d < 40 && Math.random() < dt * 0.12) {   // 近接は間合いをつめる跳び・ほかはよける跳び
    const a = close && aiSmart(u, 'calm') ? Math.atan2(e.y - u.y, e.x - u.x) : Math.random() < 0.4 ? null : u.ang + (Math.random() < 0.5 ? 1.57 : -1.57);
    if (aiSmart(u, 'water') && a != null && wetAt(u.x + Math.cos(a) * 7, u.y + Math.sin(a) * 7) && !wetAt(u.x, u.y)) return;   // 跳んだ先が水なら跳ばない
    if (doJump(u, a)) { const t = u.team === 0 ? '0' : 'X'; (S.aiJump = S.aiJump || {})[t] = (S.aiJump[t] || 0) + 1; }
  }
}
function aiMove(u, dt) {
  const ai = u.ai; let mx = 0, my = 0;
  if (ai.climb2) {   // 高台の坂をまっすぐのぼる。上についたら少し奥へ進んで見張る
    const f = rampFoot(ai.climb2);
    if (u.z >= ai.climb2.hgt - 0.2 || S.t > ai.climb2T) { ai.climb2 = null; ai.perch = { t: S.t + 40 }; ai.goal = { x: u.x + f.dx * 4, y: u.y + f.dy * 4 }; ai.path = [ai.goal]; ai.pi = 0; ai.pathT = S.t + 2; ai.pg = ai.goal; }
    else { u.mvx = f.dx; u.mvy = f.dy; return; }
  }
  if (ai.pc && aiHighMove(u)) return;   // 高い所へ跳び上がる・上で見張る
  if (ai.goal) {
    const dg = Math.hypot(ai.goal.x - u.x, ai.goal.y - u.y);
    if (dg > 1.2) {
      if (!ai.path || S.t > ai.pathT || Math.hypot(ai.pg.x - ai.goal.x, ai.pg.y - ai.goal.y) > 5) {
        const dry = aiSmart(u, 'water') && !wetAt(ai.goal.x, ai.goal.y);   // 水の中が行き先でなければ、まっすぐの線も水を横切らない
        ai.path = clearLine(u.x, u.y, ai.goal.x, ai.goal.y, 1.05) && (!dry || dryLine(u.x, u.y, ai.goal.x, ai.goal.y)) ? [{ x: ai.goal.x, y: ai.goal.y }] : findPath(u.x, u.y, ai.goal.x, ai.goal.y, dry);
        ai.pi = 0; ai.pathT = S.t + 1 + Math.random() * 0.6; ai.pg = { x: ai.goal.x, y: ai.goal.y };
      }
      if (ai.path && ai.path.length) {
        let w = ai.path[ai.pi];
        while (w && Math.hypot(w.x - u.x, w.y - u.y) < 1.5 && ai.pi < ai.path.length - 1) { ai.pi++; w = ai.path[ai.pi]; }
        if (w) { const dx = w.x - u.x, dy = w.y - u.y, l = Math.hypot(dx, dy) || 1; mx = dx / l; my = dy / l; }
      }
    }
  }
  const pmx = mx, pmy = my;   // 道すじだけの向き
  if (ai.strafing) {
    let a = u.ang + Math.PI / 2 * ai.strafe;
    if (aiSmart(u, 'calm')) {   // 横歩きの先が壁・水なら逆へ（壁に押しつけて足ぶみしない）
      const bad = b => circleHits(u.x + Math.cos(b) * 1.6, u.y + Math.sin(b) * 1.6, 0.5) || (aiSmart(u, 'water') && !wetAt(u.x, u.y) && wetAt(u.x + Math.cos(b) * 2.5, u.y + Math.sin(b) * 2.5));
      if (bad(a)) { ai.strafe *= -1; a = u.ang + Math.PI / 2 * ai.strafe; ai.strT = S.t + 1 + Math.random() * 2; if (bad(a)) a = null; }
    }
    if (a != null) { mx = mx * 0.5 + Math.cos(a) * 0.8; my = my * 0.5 + Math.sin(a) * 0.8; }
    if (S.t > ai.strT) { ai.strafe *= -1; ai.strT = S.t + 1 + Math.random() * 2; }
  }
  for (const o of S.units) {   // 味方と固まりすぎない
    if (o === u || !o.alive || o.team !== u.team) continue;
    const dx = u.x - o.x, dy = u.y - o.y, d2 = dx * dx + dy * dy;
    if (d2 < 16 && d2 > 0.01) { const d = Math.sqrt(d2); mx += dx / d * (4 - d) * 0.15; my += dy / d * (4 - d) * 0.15; }
  }
  ai.stk += dt;
  if (ai.stk > 1) {
    if (Math.hypot(u.x - ai.lp.x, u.y - ai.lp.y) < 0.6 && (mx || my) && u.weights < C.LEAD_MAX) { ai.path = null; ai.jit = S.t + 0.5; ai.jitA = Math.random() * 6.28; }
    ai.lp = { x: u.x, y: u.y }; ai.stk = 0;
  }
  if (S.t < ai.jit) { mx = Math.cos(ai.jitA); my = Math.sin(ai.jitA); }
  // 横歩き・押し合い・足ぶみのよけで水に入らない（道すじそのものが水を通るときはそのまま）
  if (aiSmart(u, 'water') && (mx || my) && !wetAt(u.x, u.y)) {
    const ml = Math.hypot(mx, my) || 1;
    if (wetAt(u.x + mx / ml * 2, u.y + my / ml * 2) && !wetAt(u.x + pmx * 2, u.y + pmy * 2)) { mx = pmx; my = pmy; }
  }
  const l = Math.hypot(mx, my);
  u.mvx = l > 0.05 ? mx / l : 0; u.mvy = l > 0.05 ? my / l : 0;
}

// ===== かしこい動き（12/14）=====
// ?oldai=all で全部隊、?oldai=1 で自分の部隊（0）以外を前の動きのままにして、強さを比べる
function aiSmart(u, f) {
  if (typeof Q === 'undefined') return true;
  const o = Q.get('oldai'), off = Q.get('aioff');
  if (f && off && off.split(',').includes(f)) return false;   // ?aioff=dodge,hide など、1つずつ切って比べる（focus・hide・shsw・dodge・flank・lob・gap・water・brawl・bT・bO・bH・calm・high）
  return !o || (o !== 'all' && u.team === 0);
}
// 回りこみ：同じ相手と戦っている味方がいて、自分も同じ向きから攻めているなら、相手のまわりを 60〜80°ずれた所（見通しのある所）へ動く
function aiFlank(u, e, tp, pr) {
  const ai = u.ai;
  if (ai.flank && ai.flank.e === e && S.t < ai.flank.t) return Math.hypot(ai.flank.x - u.x, ai.flank.y - u.y) > 2.5 ? ai.flank : null;
  ai.flank = null;
  if (S.t < (ai.flankNo || 0)) return null;
  if (S.t - (u.hurtT || -9) < 2.5 || (e.ai && e.ai.tgt === u)) return null;   // ねらわれている側は動かず撃ち合い、ねらわれていない側が回りこむ
  ai.flankNo = S.t + 1.5;   // さがすのは 1.5 秒に1回
  let mate = null;
  for (const a of S.units) if (a !== u && a.alive && a.team === u.team && a.ai && a.ai.mode === 'fight' && a.ai.tgt === e && Math.hypot(a.x - u.x, a.y - u.y) < 60) { mate = a; break; }
  if (!mate) return null;
  const am = Math.atan2(mate.y - tp.y, mate.x - tp.x), au = Math.atan2(u.y - tp.y, u.x - tp.x);
  if (Math.abs(angDiff(au, am)) > 0.9) return null;   // もう別の向きから攻めている
  const side = angDiff(au, am) >= 0 ? 1 : -1, r = clamp(pr, 12, 30);
  let best = null, bs = 0;
  for (const k of [1.2, 1.0, 1.4]) {
    const a = am + side * k, x = clamp(tp.x + Math.cos(a) * r, 6, C.MAP - 6), y = clamp(tp.y + Math.sin(a) * r, 6, C.MAP - 6);
    if (circleHits(x, y, 1.1) || Math.hypot(x - u.x, y - u.y) > 24 || (aiSmart(u, 'water') && wetAt(x, y))) continue;   // 遠回りはしない・水の中へは回りこまない
    const sc = (eyeFree(x, y, tp.x, tp.y, e.z) ? 2 : 0) - Math.hypot(x - u.x, y - u.y) / 25;
    if (sc > bs) { bs = sc; best = { x, y, e, t: S.t + 3.5 }; }
  }
  ai.flank = best;
  return best;
}
function eyeFree(x0, y0, x1, y1, z1) { return rayFree(x0, y0, x1, y1, 1.5, (z1 || 0) + 1.5); }
// ===== 2026-12-20「無駄な動き・水に入る・乱戦に突っ込む」：?aioff=water,brawl,calm で1つずつ切れる =====
//  brawl の中は bT（乱戦の中の相手は後回し）・bO（自分のまわり30m で数で負けたら下がる）・bH（相手が乱戦の中ならふちで待つ）でさらに切れる
//  くらべ方：よつどもえ_test の run.ps1 -suite aisim -q "rs=7&noraf=1&n=60&oldai=1&stage=town[&size=4][&aioff=..]"
// 点 (x,y) のまわり r m にいる、知っている敵（ex をのぞく）の数と部隊の数
function crowdAt(known, x, y, r, ex) {
  let n = 0; const tm = new Set();
  for (const k of known) if (k.fresh && k.e !== ex && Math.hypot(k.inf.x - x, k.inf.y - y) < r) { n++; tm.add(k.e.team); }
  return { n, teams: tm.size };
}
// 乱戦のふちで待つ所：相手 tp から r m、こちら側の半分の円の上。wantLos なら tp を見通せる所（銃・弾）、でなければ見通されない所（近接）。
//  ほかの敵の近くと水はさける。2.5秒は同じ所をめざす（相手が大きく動いたら選びなおす）
function aiStandoff(u, tp, r, wantLos) {
  const ai = u.ai, S0 = ai.stand;
  if (S0 && S.t < S0.t && Math.hypot(S0.tx - tp.x, S0.ty - tp.y) < 8 && S0.los === wantLos) return S0;
  const base = Math.atan2(u.y - tp.y, u.x - tp.x), T = S.teams[u.team], water = aiSmart(u, 'water');
  const foes = []; for (const inf of T.intel.values()) if (inf.u.alive && S.t - inf.t < 2) foes.push(inf);
  let best = null, bs = -1e9;
  for (let i = 0; i < 12; i++) {
    const a = base + (i / 11 - 0.5) * 2.6, x = clamp(tp.x + Math.cos(a) * r, 6, C.MAP - 6), y = clamp(tp.y + Math.sin(a) * r, 6, C.MAP - 6);
    if (circleHits(x, y, 1.1) || (water && wetAt(x, y))) continue;
    const see = eyeFree(x, y, tp.x, tp.y, 0);
    let sc = (wantLos ? (see ? 2 : 0) : (see ? 0 : 1.5)) - Math.hypot(x - u.x, y - u.y) / 30;
    for (const f of foes) { const fd = Math.hypot(f.x - x, f.y - y); if (fd < 22) sc -= 1.2 * (1.2 - fd / 22); }   // 待つ所はほかの敵から離す
    if (sc > bs) { bs = sc; best = { x, y, tx: tp.x, ty: tp.y, los: wantLos, t: S.t + 2.5 }; }
  }
  ai.stand = best;
  return best;
}
// 点 p が足の遅くなる水の中なら、いちばん近い陸の通れる所（8マス以内）
function aiDry(p) {
  const cx = Math.floor(p.x / CS), cy = Math.floor(p.y / CS);
  for (let r = 1; r <= 8; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const x = cx + i, y = cy + j; if (!inb(x, y)) continue;
    const c = cidx(x, y);
    if (!M.grid[c] && !M.wblk[c] && M.water[c] !== 1 && M.water[c] !== 3) return { x: (x + 0.5) * CS, y: (y + 0.5) * CS };
  }
  return p;
}
// ===== 高い所を使う（2026-12-20「建物の屋根など高低差を使う」）：?aioff=high で切れる =====
//  撃ち合いの間合いにいる銃・弾・狙撃の隊員は、近くの、ジャンプでのぼれる高い所（低い屋根・コンテナ・高台・商業施設の2階・隆壁）へ上がって、
//  上から撃つ。上にいると相手から体が見える所が減り、こちらは塀や車の向こうまで見通せる。
//  ai.pc = { x, y, H：のぼる所とその高さ, ax, ay：跳ぶ所（ふちの外 1〜1.5m・低い所）, st：'go' 跳ぶ所へ → 'jump' 跳んでいる → 'on' 上にいる, e：相手, t：やめる時刻 }
function jumpReach(u) { const v = C.JUMP_V * jumpMob(u); return v * v / (2 * C.GRAV) - 0.5; }   // 1回のジャンプで足がのる高さ（少し余裕をみる）
function pcCount(u, k, why) { const t = u.team === 0 ? '0' : 'X', A = (S.aiPc = S.aiPc || {}); (A[k] = A[k] || {})[t] = (A[k][t] || 0) + 1; if (why) { const W = (A.why = A.why || {}); W[why] = (W[why] || 0) + 1; } }   // why：のぼれなかったわけ（確かめる用）
// 相手 tp（高さ tz）を上から撃てる高い所を、自分のまわり R m からさがす。rmax：相手までの遠さの上限、pr：ちょうどいい間合い
// 隆壁で自分をはね上げて届く高さ（2026-12-21「建物の高低差を生かして」）。隆壁を持っていてエーテルに余裕があるときだけ。0＝使わない
function launchReach(u) {
  const D = GEARS.ryuheki;
  if (!aiSmart(u, 'launch') || !(u.slots.m.includes('ryuheki') || u.slots.s.includes('ryuheki')) || u.tr < D.cost + 20 || u.weights >= C.LEAD_MAX) return 0;
  return D.up * D.up / (2 * C.GRAV) - 0.6;
}
function findPerch(u, tp, tz, pr, R, rmax) {
  const reach = jumpReach(u), lr = launchReach(u), wat = aiSmart(u, 'water');
  let best = null, bs = -1e9;
  for (let i = 0; i < 28; i++) {
    const a = Math.random() * 6.283, r = 3 + Math.random() * R, x = u.x + Math.cos(a) * r, y = u.y + Math.sin(a) * r;
    if (x < 6 || y < 6 || x > C.MAP - 6 || y > C.MAP - 6) continue;
    const H = surfAt(x, y);
    if (H < u.z + 2.5 || H > 30 || circleHits(x, y, 0.9, H) || groundAt(x, y, 0.9, H + 0.1) < H - 0.3) continue;   // 乗れる平らな所
    const d2 = Math.hypot(tp.x - x, tp.y - y);
    if (d2 > rmax || d2 < 8 || !rayFree(x, y, tp.x, tp.y, H + 1.5, tz + 1.2)) continue;   // 上から相手が見える
    // ふち：その所から自分の方へ進んで、床が下がる所。跳ぶ所はその 1〜1.5m 外
    const d = Math.hypot(u.x - x, u.y - y) || 1, dx = (u.x - x) / d, dy = (u.y - y) / d;
    let edge = -1;
    for (let s = 0.5; s < Math.min(d + 3, 26); s += 0.5) if (surfAt(x + dx * s, y + dy * s) < H - 1) { edge = s; break; }
    if (edge < 0) continue;
    const ax = x + dx * (edge + 1.0), ay = y + dy * (edge + 1.0), g = surfAt(ax, ay);
    const launch = H - g > reach;   // ジャンプでは届かない：隆壁ではね上がれば届くか
    if ((launch && !(lr && H - g <= lr)) || circleHits(ax, ay, 1.05, g) || (wat && wetAt(ax, ay)) || roofOver(ax, ay, 0.7, g) - 2 < H + (launch ? 3 : 0)) continue;   // 届く高さ・跳ぶ所が空いている・上に床や天井がない
    const sc = Math.min(H - u.z, 8) * 0.5 - Math.hypot(ax - u.x, ay - u.y) * 0.12 - Math.abs(d2 - pr) * 0.03 + Math.random() * 0.4 - (launch ? 0.6 : 0);
    if (sc > bs) { bs = sc; best = { x, y, H, ax, ay, launch }; }
  }
  return best;
}
// planFight から：高い所へ向かう・上から撃つ。ai.goal を決めたら true
function aiHigh(u, k, d, losT, pr) {
  const ai = u.ai, e = k.e;
  let P = ai.pc;
  if (P && (P.e !== e || S.t > P.t)) { if (P.st !== 'on') pcCount(u, 'pcFail', P.e !== e ? 'tgt' : 'time'); P = ai.pc = null; ai.pcNo = S.t + 4; }
  if (P) {
    if (P.st === 'go') { ai.goal = { x: P.ax, y: P.ay }; return true; }
    if (P.st === 'jump') return true;
    // 上にいる：見通しがなくなって 2.5 秒たったか、相手が近すぎたら下りる（ふつうの動きにもどす）
    if (losT) P.seen = S.t;
    if (S.t - P.seen > 2.5 || d < 8 || u.z < P.H - 1.2) { ai.pc = null; ai.pcNo = S.t + 5; return false; }
    ai.goal = { x: u.x, y: u.y }; return true;
  }
  const sn = u.style === 'snipe';
  if (u.z > 2 || u.air || S.t < (ai.pcNo || 0) || u.weights >= C.LEAD_MAX - 1 || (k.crowd && k.crowd.n >= 2)) return false;
  if (sn ? d < 30 : (d < 12 || d > pr + 30)) return false;
  ai.pcNo = S.t + 2.5 + Math.random() * 2;   // さがすのは数秒に1回
  const tz = e.z || 0, p = sn ? findPerch(u, k.inf, tz, 90, 34, 170) : findPerch(u, k.inf, tz, pr, 24, Math.max(pr + 18, 30));
  if (!p) return false;
  ai.pc = Object.assign(p, { st: 'go', e, t: S.t + 20, goT: S.t + 8, seen: S.t });
  pcCount(u, 'pcTry');
  ai.goal = { x: p.ax, y: p.ay };
  return true;
}
// aiMove から：跳ぶ所に着いたら真上へ跳び、上がってからふちをこえて上の所へ。上では見張る所へまっすぐ歩く（経路探索は地面だけなので）
function aiHighMove(u) {
  const ai = u.ai, P = ai.pc;
  if (P.st === 'go') {
    if (S.t > P.goT) { ai.pc = null; ai.pcNo = S.t + 6; pcCount(u, 'pcFail', 'goT'); return false; }
    if (u.air || Math.hypot(P.ax - u.x, P.ay - u.y) > 1.4) return false;   // ふつうに経路で行く
    if (P.launch) {   // 隆壁を足もとに立てて、上の所の方へはね上がる。横の速さは、上の所の高さに着く時にちょうど届くくらいに
      const sd = u.slots.m.includes('ryuheki') ? 'm' : 's';
      u.ang = Math.atan2(P.y - u.y, P.x - u.x);
      if (!quickUse(u, sd, 'ryuheki', u.x, u.y) || !u.air) { ai.pc = null; ai.pcNo = S.t + 6; pcCount(u, 'pcFail', 'nolaunch'); return false; }
      const dist = Math.hypot(P.x - u.x, P.y - u.y), disc = u.vz * u.vz - 2 * C.GRAV * (P.H + 0.3 - u.z);
      if (disc > 0) { const t = (u.vz + Math.sqrt(disc)) / C.GRAV, v = clamp(dist / t, 2, GEARS.ryuheki.push), a = u.ang; u.vx = Math.cos(a) * v; u.vy = Math.sin(a) * v; }
      S.nLaunch = (S.nLaunch || 0) + 1;
    }
    else if (!doJump(u, null)) { ai.pc = null; ai.pcNo = S.t + 6; pcCount(u, 'pcFail', 'nojump'); return false; }
    P.st = 'jump'; P.jt = S.t; u.mvx = u.mvy = 0; return true;
  }
  if (P.st === 'jump') {
    const dx = P.x - u.x, dy = P.y - u.y, l = Math.hypot(dx, dy) || 1, go = u.z > 1.6 || u.vz < 0;   // 頭がふちの下にもぐらないよう、少し上がってから寄せる
    u.mvx = go ? dx / l : 0; u.mvy = go ? dy / l : 0;
    if (!u.air && S.t - P.jt > 0.2) {
      if (Math.abs(u.z - P.H) < 0.7) { P.st = 'on'; P.seen = S.t; pcCount(u, 'pcOn'); }
      else { ai.pc = null; ai.pcNo = S.t + 8; pcCount(u, 'pcFail', 'land'); }
    }
    return true;
  }
  // 上にいる：見張る所まで歩く。そこからは動かない（屋根のふちから落ちないよう、横歩きはしない）
  const dx = P.x - u.x, dy = P.y - u.y, l = Math.hypot(dx, dy);
  if (l > 1.2 && surfAt(u.x + dx / l * 1.5, u.y + dy / l * 1.5) > P.H - 0.8) { u.mvx = dx / l; u.mvy = dy / l; } else { u.mvx = u.mvy = 0; }
  return true;
}
// 逃げる先：敵から見通せない所で、味方に近い方。少しのあいだ同じ所をめざす
function aiHideSpot(u, base, threats, na) {
  const ai = u.ai;
  if (ai.retG && S.t < ai.retG.t && Math.hypot(ai.retG.x - u.x, ai.retG.y - u.y) > 2) return ai.retG;
  let best = null, bs = -1e9;
  for (let i = 0; i < 12; i++) {
    const a = base + (Math.random() - 0.5) * 2.4, r = 12 + Math.random() * 28;
    const x = clamp(u.x + Math.cos(a) * r, 6, C.MAP - 6), y = clamp(u.y + Math.sin(a) * r, 6, C.MAP - 6);
    if (circleHits(x, y, 1.1) || (aiSmart(u, 'water') && wetAt(x, y))) continue;   // 水の中へは逃げない（足がおそくなる）
    let hid = 0;
    for (const t of threats) if (!eyeFree(x, y, t.inf.x, t.inf.y, t.e.z)) hid++;
    let sc = hid / threats.length * 3 - r / 30;
    if (na) sc -= Math.hypot(na.x - x, na.y - y) / 80;
    if (sc > bs) { bs = sc; best = { x, y, t: S.t + 2 }; }
  }
  ai.retG = best;
  return best;
}
// 飛んでくる弾をステップでよける（毎回は間に合わない。うまい隊員ほどよく間に合う）
function aiDodge(u) {
  const ai = u.ai;
  if (u.cd.dash > 0 || u.weights >= C.LEAD_MAX || u.air || u.dash || S.t < (ai.dodgeT || 0) || (ai.pc && ai.pc.st !== 'go')) return;   // 高い所の上では横へ跳ばない
  // 伸刃をためている敵の扇の中にいたら、扇の外（横）か届かない所へ跳ぶ（ための光が見えてから。2026-12-21「部隊戦のNPCも賢く」）
  if (aiSmart(u, 'ext')) for (const e of S.units) {
    const P = e.extPend;
    if (!P || !e.alive || e.team === u.team || S.t > P.t - 0.05 || !S.teams[u.team].seen.has(e)) continue;
    const D = GEARS.nobiba, d = Math.hypot(u.x - e.x, u.y - e.y), rel = angDiff(Math.atan2(u.y - e.y, u.x - e.x), e.ang);
    if (d > D.rng + 1 || Math.abs(rel) > D.arc + 0.25) continue;
    ai.dodgeT = S.t + 0.7;
    if (Math.random() > 0.3 + 0.5 * ai.skill) return;
    const out = d > D.rng - 4 ? Math.atan2(u.y - e.y, u.x - e.x) : e.ang + (rel >= 0 ? 1 : -1) * (D.arc + 1.0);   // 遠ければうしろへ、近ければ扇の外へ
    const a = d > D.rng - 4 ? out : Math.atan2(e.y + Math.sin(out) * d - u.y, e.x + Math.cos(out) * d - u.x);
    if (circleHits(u.x + Math.cos(a) * 3, u.y + Math.sin(a) * 3, 0.6)) return;
    if (doJump(u, a)) { setCd(u, 'dash', 1); S.nDodgeExt = (S.nDodgeExt || 0) + 1; }
    return;
  }
  for (const b of S.bullets) {
    if (b.team === u.team || b.path || (!b.lob && (b.kind === 'gun' || b.kind === 'snipe'))) continue;   // 銃・狙撃の弾は速くて見てからよけられない（よけるのは射手の弾と山なりの弾だけ）
    if (b.lob) {   // 山なりの弾：落ちる所から離れる
      const sp = Math.hypot(b.vx, b.vy) || 1, lx = b.x + b.vx / sp * b.life, ly = b.y + b.vy / sp * b.life, rad = (GEARS[b.g] && GEARS[b.g].rad || 4) + 1.2;
      const ld = Math.hypot(u.x - lx, u.y - ly);
      if (ld > rad || b.life / sp > 0.9 || !aiSmart(u, 'lob')) continue;
      ai.dodgeT = S.t + 0.7;
      if (Math.random() > 0.35 + 0.4 * ai.skill) return;
      const a = ld > 0.2 ? Math.atan2(u.y - ly, u.x - lx) : Math.random() * 6.28;
      if (circleHits(u.x + Math.cos(a) * 3, u.y + Math.sin(a) * 3, 0.6)) return;
      if (doJump(u, a)) { setCd(u, 'dash', 1); S.nDodge = (S.nDodge || 0) + 1; }
      return;
    }
    const sp2 = b.vx * b.vx + b.vy * b.vy; if (sp2 < 1) continue;
    const t = ((u.x - b.x) * b.vx + (u.y - b.y) * b.vy) / sp2;   // いちばん近づくまでの時間
    if (t < 0.06 || t > 0.4) continue;
    const cx = b.x + b.vx * t - u.x, cy = b.y + b.vy * t - u.y, c = Math.hypot(cx, cy);
    if (c > 1.4) continue;
    ai.dodgeT = S.t + 0.7;
    if (Math.random() > 0.2 + 0.4 * ai.skill) return;
    const sp = Math.sqrt(sp2);
    let px = -b.vy / sp, py = b.vx / sp;
    if (c > 0.15 ? px * cx + py * cy > 0 : Math.random() < 0.5) { px = -px; py = -py; }   // 弾の通り道から遠ざかる側へ
    if (circleHits(u.x + px * 3, u.y + py * 3, 0.6)) { px = -px; py = -py; if (circleHits(u.x + px * 3, u.y + py * 3, 0.6)) return; }
    if (doJump(u, Math.atan2(py, px))) { setCd(u, 'dash', 1); S.nDodge = (S.nDodge || 0) + 1; }   // ステップはなくしたので、横へ飛び出す跳躍でよける
    return;
  }
}
// 近接の隊員：あと一歩の間合いならステップでとびこむ
function aiGap(u, dt) {
  const ai = u.ai, e = ai.tgt;
  if (ai.mode !== 'fight' || !e || !e.alive || u.cd.dash > 0 || u.air || u.dash || u.weights >= C.LEAD_MAX) return;
  const g = u.gear('m'); if (!g || GEARS[g].type !== 'melee' || u.cd.m > 0.15) return;
  const d = Math.hypot(e.x - u.x, e.y - u.y), rg = meleeDef(u, g).rng + bodyR(e);
  if (d < rg + 2.5 || d > rg + 6.5 || Math.abs((e.z || 0) - (u.z || 0)) > 1.5 || !S.teams[u.team].seen.has(e) || !los(u, e)) return;
  if (Math.random() > dt * 2.5) return;
  const a = Math.atan2(e.y + e.vy * 0.2 - u.y, e.x + e.vx * 0.2 - u.x);
  if (doJump(u, a)) { setCd(u, 'dash', 1); S.nGap = (S.nGap || 0) + 1; }   // 跳躍の飛び出しで間合いをつめる
}