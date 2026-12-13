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
function away(u, p, dist) {
  let dx = u.x - p.x, dy = u.y - p.y; const l = Math.hypot(dx, dy) || 1;
  return freePoint(clamp(u.x + dx / l * dist, 6, C.MAP - 6), clamp(u.y + dy / l * dist, 6, C.MAP - 6));
}
function turnTo(u, a, dt) { u.ang += clamp(angDiff(a, u.ang), -7 * dt, 7 * dt); }

function aiThink(u) {
  const ai = u.ai, T = S.teams[u.team];
  const g = u.gear('m'), sn = g && GEARS[g].type === 'snipe';
  ai.err = gauss() * (sn ? 0.009 : g && GEARS[g].type === 'gun' ? 0.028 : 0.042) * (1.45 - ai.skill);   // 体の形の当たり判定（はば約1m）にあわせた狙いのぶれ
  ai.head = sn && Math.random() < 0.4;   // 狙撃手はときどき頭を狙う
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

  // 任意の緊急離脱：やられる前に抜けて、相手に点を渡さない
  if (trf < 0.14 && (u.leak > 0.15 * LEAK_K || threats.length) && tryBail(u)) return;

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
    if (s > bs) { bs = s; best = k; }
  }

  // その場の人数の差
  let foes = 0, friends = 1;
  if (best) {
    for (const k of known) if (k.fresh && Math.hypot(k.inf.x - best.inf.x, k.inf.y - best.inf.y) < 35) foes++;
    for (const a of allies) if (Math.hypot(a.x - u.x, a.y - u.y) < 45) friends++;
  }
  const weakT = best && (best.inf.tr != null ? best.inf.tr : 1) < 0.4;
  const outnumbered = foes > friends + (weakT ? 1 : 0);

  let mode = 'roam';
  if (best) {
    const near = best.d < Math.max(60, prefRange(u, best.d) * 1.6);
    const hurtBody = u.parts.torso.hp < u.parts.torso.max * 0.5 || u.parts.head.hp < u.parts.head.max * 0.5;
    if (u.style !== 'snipe' && (((trf < 0.4 || hurtBody) && threats.length && !(weakT && best.d < 10)) || (outnumbered && best.d > 12))) mode = 'retreat';
    else if (near || best.vis) {
      // 序盤はひとりで深追いせず合流を優先
      if (S.t < 45 && friends === 1 && na && best.d > 25 && !engagedElse(best.e, u.team) && !weakT) mode = 'regroup';
      else mode = 'fight';
    }
  }
  if (mode === 'roam' && na && nad > 35 && S.t < 150) mode = 'regroup';
  if (T.rally && S.t < T.rally.t && (mode !== 'fight' || best.d > 30)) mode = 'rally';
  // 生存点ねらい：残り1人で点が勝っている、または終盤なら隠れる
  const myPts = T.kp, topOther = Math.max(...S.teams.filter(o => o.id !== u.team).map(o => o.kp));
  if (!allies.length && (S.dur - S.t < 100 || myPts > topOther) && !(best && best.d < 14)) mode = 'hide';
  // 転送直後はまず様子を見る
  if (S.t < 6 && S.t - u.hurtT > 3 && mode === 'fight' && best.d > 15) mode = na ? 'regroup' : 'roam';
  // 配電盤をねらう係：戦っていなければ落としに行く
  if (u === S.panelGoer && M.mall && !S.dark && S.t > 15 && (mode === 'roam' || mode === 'regroup' || mode === 'rally' || (mode === 'fight' && best.d > 30 && !best.vis))) mode = 'panel';
  ai.mode = mode; ai.strafing = false;

  if (mode === 'panel') { ai.goal = { x: M.mall.panel.x, y: M.mall.panel.y }; ai.tgt = null; travelGear(u); }
  else if (mode === 'fight') planFight(u, best, threats);
  else if (mode === 'retreat') planRetreat(u, best, threats.length ? threats : [best], na);
  else if (mode === 'regroup' || mode === 'rally') {
    ai.tgt = best ? best.e : null; ai.tp = best ? { x: best.inf.x, y: best.inf.y } : null;
    ai.goal = mode === 'rally' ? { x: T.rally.x, y: T.rally.y } : { x: na.x, y: na.y };
    travelGear(u);
  }
  else if (mode === 'hide') planHide(u, known);
  else planRoam(u, known);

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
    if (d < 7) list.push('tachi', 'hari', 'tateken');
    if (d < 15) list.push('sandan');
    if (!losT) list.push('tekidan', 'kyoku', 'tsuibi');
    if (losT && d < 50 && Math.random() < 0.25) list.push('tekidan');
    list.push('kikan', 'juu', 'kenjuu', 'choku', 'sakuretsu', 'kyoku', 'tsuibi', 'tekidan', 'sandan', 'tachi', 'hari', 'tateken');
    m = idxOf(u, 'm', list);
    if (hurt || threats.length > 1 || st === 'melee' || st === 'stealth') s = idxOf(u, 's', ['shield']);
    if (s < 0 || (!hurt && u.tr / u.maxT > 0.6 && Math.random() < 0.15)) {   // 両手で攻撃
      const r = idxOf(u, 's', !losT ? ['tsuibi', 'kyoku', 'choku', 'sakuretsu'] : ['choku', 'tsuibi', 'sakuretsu', 'kyoku']);
      if (r >= 0 && (d > 7 || st === 'mid')) s = r;
    }
    const mg = m >= 0 ? u.slots.m[m] : null;
    if (u.slots.s.includes('omori') && isRanged(mg) && d < 45 && losT && k.e.weights < 2 && Math.random() < 0.25) s = idxOf(u, 's', ['omori']);
    if (u.slots.s.includes('hyoushiki') && isRanged(mg) && losT && !(k.e.markT[u.team] > S.t) && Math.random() < (k.e.has('gaitou') ? 0.5 : 0.12)) s = idxOf(u, 's', ['hyoushiki']);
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
    else { ai.goal = { x: u.x, y: u.y }; ai.strafing = true; }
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
  ai.tgt = k ? k.e : null; ai.tp = k ? { x: k.inf.x, y: k.inf.y } : null;
  const w = mainWeapons(u).find(g => isRanged(g)) || mainWeapons(u)[0];
  setAct(u, 'm', w ? u.slots.m.indexOf(w) : -1);
  const close = threats.some(t => t.d < 45 && t.vis);
  let s = close ? idxOf(u, 's', ['shield']) : idxOf(u, 's', ['gaitou']);
  if (s < 0) s = idxOf(u, 's', ['shield', 'gaitou']);
  setAct(u, 's', s); u.shMode = 'focus';
  if (!u.air && Math.random() < 0.25) quickUse(u, 's', 'tobiita', ai.goal.x, ai.goal.y);
  if (Math.random() < 0.15) { const a = Math.atan2(ay, ax) + Math.PI / 2; quickUse(u, 's', 'ito', u.x + Math.cos(a) * 14, u.y + Math.sin(a) * 14); }
}
function planRoam(u, known) {
  const ai = u.ai, T = S.teams[u.team];
  let goal = null, gd = 230;
  for (const h of S.hot) {   // ほかの部隊どうしの戦いへ（漁夫の利）
    if (S.t - h.t > 20 || h.a === u.team || h.b === u.team) continue;
    const d = Math.hypot(h.x - u.x, h.y - u.y);
    if (d < gd) { gd = d; goal = { x: h.x, y: h.y }; }
  }
  if (!goal) {
    let bd = 1e9;
    for (const inf of T.intel.values()) {
      if (!inf.u.alive || S.t - inf.t > 30) continue;
      const d = Math.hypot(inf.x - u.x, inf.y - u.y);
      if (d < bd) { bd = d; goal = { x: inf.x, y: inf.y }; }
    }
  }
  if (!goal) {
    if (!ai.roam || Math.hypot(ai.roam.x - u.x, ai.roam.y - u.y) < 8 || S.t > ai.roamT) {
      const c = C.MAP / 2;
      ai.roam = freePoint(clamp(c + (Math.random() - 0.5) * 200, 10, C.MAP - 10), clamp(c + (Math.random() - 0.5) * 200, 10, C.MAP - 10));
      ai.roamT = S.t + 25;
    }
    goal = ai.roam;
  }
  // 狙撃手は近くの高台があれば、坂をのぼって上から見張る
  if (u.style === 'snipe' && u.z < 3 && !ai.climb2 && !(ai.perch && S.t < ai.perch.t) && !(typeof Q !== 'undefined' && Q.get('noperch'))) {
    let br = null, bd = 150;
    for (const b of M.blds) if (b.kind === 'ramp' && b.h0 === 0) { const p = rampFoot(b), d = Math.hypot(p.x - u.x, p.y - u.y); if (d < bd) { bd = d; br = b; } }
    if (br) {
      const p = rampFoot(br);
      if (bd < 2.5) { ai.climb2 = br; ai.climb2T = S.t + 6; }
      ai.goal = { x: p.x, y: p.y }; ai.tgt = null; travelGear(u); return;
    }
  }
  if (u.style === 'snipe' && Math.hypot(goal.x - u.x, goal.y - u.y) < 90) goal = { x: u.x, y: u.y };   // 狙撃手は遠くで待つ
  ai.goal = goal; ai.tgt = null;
  travelGear(u);
}
function planHide(u, known) {
  const ai = u.ai;
  if (!ai.hide || S.t > ai.hideT) {
    let best = null, bs = -1;
    for (let i = 0; i < 14; i++) {
      const p = freePoint(10 + Math.random() * (C.MAP - 20), 10 + Math.random() * (C.MAP - 20));
      let md = 1e9; for (const k of known) md = Math.min(md, Math.hypot(k.inf.x - p.x, k.inf.y - p.y));
      for (const e of S.units) if (e.alive && e.team !== u.team && S.teams[u.team].radar.has(e)) md = Math.min(md, Math.hypot(e.x - p.x, e.y - p.y));
      const s = Math.min(md, 200) - Math.hypot(p.x - u.x, p.y - u.y) * 0.3;
      if (s > bs) { bs = s; best = p; }
    }
    ai.hide = best; ai.hideT = S.t + 8;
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
    const d = Math.hypot(tx - u.x, ty - u.y);
    const g = u.gear('m'), spd = g && (GEARS[g].spd || (GEARS[g].opt && GEARS[g].opt.spd));
    if (seen && spd) { const ft = d / spd, k = 0.55 + 0.45 * ai.skill; tx += e.vx * ft * k; ty += e.vy * ft * k; }   // 動く相手の先を読む
    if (u.has('tateken')) u.tkMode = d < 6.5 || (e.style === 'melee' && d < 12) ? 'ken' : 'tate';   // 盾剣：近づくまでは盾、間合いに入ったら剣
    const a = Math.atan2(ty - u.y, tx - u.x) + ai.err;
    const ax = u.x + Math.cos(a) * d, ay = u.y + Math.sin(a) * d;
    turnTo(u, a, dt);
    const myLos = seen && los(u, e);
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
        const D = GEARS[gg];
        if (D.type === 'melee') {
          if (d <= D.rng + e.r + 0.3) useGear(u, side, ax, ay, false);
          else if (gg === 'tachi' && myLos && d < GEARS.tachi.opt.rng - 2 && d > 6 && Math.random() < dt * 0.4) useGear(u, side, ax, ay, true);
          else if (gg === 'hari' && myLos && d < 20 && d > 7 && Math.random() < dt * 0.5) useGear(u, side, ax, ay, true);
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
  aiMove(u, dt);
}
// ジャンプ：戦いの最中に跳んでよける・屋根の上の相手へ跳び上がる（空中で続けて跳ぶ）
function aiJump(u, dt) {
  const ai = u.ai, e = ai.tgt;
  if (u.weights >= 3 || u.has('toumei') || u.tr < 6 || (typeof Q !== 'undefined' && Q.get('nojump'))) return;
  if (u.air) { if (ai.climb && u.vz < 2 && u.z < ai.climb) doJump(u, ai.climbA); return; }
  ai.climb = 0;
  if (!e || !e.alive || ai.mode !== 'fight' || !S.teams[u.team].seen.has(e)) return;
  const d = Math.hypot(e.x - u.x, e.y - u.y), close = u.style === 'melee' || u.style === 'stealth' || u.style === 'all';
  if (close && e.z > u.z + 1.5 && d < 16) {   // 高い所の相手へ
    ai.climbA = Math.atan2(e.y - u.y, e.x - u.x); ai.climb = e.z + 0.6;
    const i = u.slots.s.indexOf('tobiita');
    if (e.z > u.z + 8 && i >= 0 && u.cd.s <= 0 && u.canUse('s', 'tobiita')) { const prev = u.act.s; setAct(u, 's', i); jump(u, 's', e.x, e.y, 0.95); setAct(u, 's', prev); }
    else doJump(u, ai.climbA);
    return;
  }
  if (close ? d > 9 && d < 30 && Math.random() < dt * 0.35 : d < 40 && Math.random() < dt * 0.12)   // 近接は間合いをつめる跳び・ほかはよける跳び
    doJump(u, Math.random() < 0.4 ? null : u.ang + (Math.random() < 0.5 ? 1.57 : -1.57));
}
function aiMove(u, dt) {
  const ai = u.ai; let mx = 0, my = 0;
  if (ai.climb2) {   // 高台の坂をまっすぐのぼる。上についたら少し奥へ進んで見張る
    const f = rampFoot(ai.climb2);
    if (u.z >= ai.climb2.hgt - 0.2 || S.t > ai.climb2T) { ai.climb2 = null; ai.perch = { t: S.t + 40 }; ai.goal = { x: u.x + f.dx * 4, y: u.y + f.dy * 4 }; ai.path = [ai.goal]; ai.pi = 0; ai.pathT = S.t + 2; ai.pg = ai.goal; }
    else { u.mvx = f.dx; u.mvy = f.dy; return; }
  }
  if (ai.goal) {
    const dg = Math.hypot(ai.goal.x - u.x, ai.goal.y - u.y);
    if (dg > 1.2) {
      if (!ai.path || S.t > ai.pathT || Math.hypot(ai.pg.x - ai.goal.x, ai.pg.y - ai.goal.y) > 5) {
        ai.path = clearLine(u.x, u.y, ai.goal.x, ai.goal.y, 1.05) ? [{ x: ai.goal.x, y: ai.goal.y }] : findPath(u.x, u.y, ai.goal.x, ai.goal.y);
        ai.pi = 0; ai.pathT = S.t + 1 + Math.random() * 0.6; ai.pg = { x: ai.goal.x, y: ai.goal.y };
      }
      if (ai.path && ai.path.length) {
        let w = ai.path[ai.pi];
        while (w && Math.hypot(w.x - u.x, w.y - u.y) < 1.5 && ai.pi < ai.path.length - 1) { ai.pi++; w = ai.path[ai.pi]; }
        if (w) { const dx = w.x - u.x, dy = w.y - u.y, l = Math.hypot(dx, dy) || 1; mx = dx / l; my = dy / l; }
      }
    }
  }
  if (ai.strafing) {
    const a = u.ang + Math.PI / 2 * ai.strafe;
    mx = mx * 0.5 + Math.cos(a) * 0.8; my = my * 0.5 + Math.sin(a) * 0.8;
    if (S.t > ai.strT) { ai.strafe *= -1; ai.strT = S.t + 1 + Math.random() * 2; }
  }
  for (const o of S.units) {   // 味方と固まりすぎない
    if (o === u || !o.alive || o.team !== u.team) continue;
    const dx = u.x - o.x, dy = u.y - o.y, d2 = dx * dx + dy * dy;
    if (d2 < 16 && d2 > 0.01) { const d = Math.sqrt(d2); mx += dx / d * (4 - d) * 0.15; my += dy / d * (4 - d) * 0.15; }
  }
  ai.stk += dt;
  if (ai.stk > 1) {
    if (Math.hypot(u.x - ai.lp.x, u.y - ai.lp.y) < 0.6 && (mx || my) && u.weights < 3) { ai.path = null; ai.jit = S.t + 0.5; ai.jitA = Math.random() * 6.28; }
    ai.lp = { x: u.x, y: u.y }; ai.stk = 0;
  }
  if (S.t < ai.jit) { mx = Math.cos(ai.jitA); my = Math.sin(ai.jitA); }
  const l = Math.hypot(mx, my);
  u.mvx = l > 0.05 ? mx / l : 0; u.mvy = l > 0.05 ? my / l : 0;
}
