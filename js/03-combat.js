'use strict';
// ===== 戦闘：ダメージ・緊急離脱・ギアの使用・弾 =====
function addFx(f) {
  f.t = 0; S.fx.push(f); if (typeof sndFx === 'function') sndFx(f);
  if (S.net === 'host' && f.k !== 'warp' && typeof netFx === 'function') netFx(f);   // オンラインのホスト：参加者へも（開始の転送はそれぞれの端末で出す）
}
function pickPart(w) { let r = Math.random(); for (const p of PARTS) { r -= w[p]; if (r <= 0) return p; } return 'torso'; }
// 隊員の呼び名。t は文を読む部隊：その部隊の人間（部隊に1人だけ）なら「あなた」。
//  オンラインで t を省いたとき（実況・中央の知らせ＝全員に同じ文）は「あなた」にしない
function tnm(u, t) {
  if (t === undefined) { if (S.net) return TEAMS[u.team].nm + ' ' + u.name; t = S.viewTeam; }
  return u.team === t && isHuman(u) ? 'あなた' : TEAMS[u.team].nm + ' ' + u.name;
}

// ダメージ。o: {fx,fy 攻撃が来た点, smul 障壁への強さ, pierce 障壁を無視, lead 重り弾, g ギア}
function damage(u, dmg, part, src, o) {
  if (!u.alive || u.under) return;   // under：地中の穿孔獣には当たらない
  if (src && src.team === u.team) return;
  if (S.prac && src && src.isPlayer && o.g && isRanged(o.g)) S.prac.hits++;   // 練習の記録：当たった弾（障壁で止められても数える）
  if (o.mark && src) {   // 標識弾：障壁で止めても目印はつく
    const first = u.markT[src.team] < S.t;
    u.markT[src.team] = S.t + 12;
    if (first && u.has('gaitou') && typeof cast === 'function') cast('mark', { v: tnm(u) }, false, 40);
    if (first && isHumanTeam(src.team)) opMsg(tnm(u, src.team) + 'に標識がついた（12秒レーダーに映る）', 'good', undefined, undefined, src.team);
    // 目印がついた知らせは出さない（2026-12-21「何かされたときいちいち文字を表示しないで」）
  }
  const fromA = Math.atan2(o.fy - u.y, o.fx - u.x);
  // はじき：刃を振りはじめたところへ前から来た斬りは、傷なしではじき返す（相手の手が止まる）。遠くからのびた伸刃ははじけない（刃で受けるだけ）
  if (o.melee && src && S.t - u.atkT < C.PARRY_T && Math.hypot(o.fx - u.x, o.fy - u.y) < 6 && Math.abs(angDiff(fromA, u.ang)) <= 1.0 && ['m', 's'].some(sd => { const g = u.gear(sd); return g && GEARS[g].type === 'melee' && u.canUse(sd, g); })) {
    src.cd.m = Math.max(src.cd.m, C.PARRY_STUN); src.cd.s = Math.max(src.cd.s, C.PARRY_STUN); src.cdMax.m = src.cdMax.s = C.PARRY_STUN; src.dash = null;
    u.shHitT = S.t; S.nParry = (S.nParry || 0) + 1;
    addFx({ k: 'shhit', x: u.x + Math.cos(fromA) * 1.2, y: u.y + Math.sin(fromA) * 1.2, z: u.z, a: fromA, parry: true });
    addFx({ k: 'spark', x: u.x + Math.cos(fromA) * 0.9, y: u.y + Math.sin(fromA) * 0.9, z: u.z + 0.1 });
    notifyUnit(u, 'toast', 'はじいた');
    noteEngage(src, u);
    return;
  }
  if (o.melee && src && !o.pierce && !o.hook && typeof tryLockGuard === 'function' && Math.hypot(o.fx - u.x, o.fy - u.y) < LOCK.RNG && tryLockGuard(u, src, fromA)) return;   // 刃で受けた斬りが鍔迫り合いに（03c-lock.js）
  if (!o.pierce) {
    const si = shieldInfo(u), gi0 = si ? null : guardInfo(u), gi = gi0 && o.hook && gi0.kind === 'blade' ? null : gi0;   // 鎌は刃の受けを回りこむ
    const blk = si || gi;
    if (blk && Math.abs(angDiff(fromA, u.ang)) <= blk.half) {
      const mul = (o.smul || 1) * (gi && gi.kind === 'blade' && !o.melee ? C.BLADE_GUN : 1);   // 刃で弾を受けるのは減りが大きい
      const need = dmg * mul;
      if (gi) S.nGuard = (S.nGuard || 0) + 1;
      const pool = si ? 'shv' : 'gv';
      const hp = u[pool] * blk.max;
      u.shHitT = S.t;
      const fr = gi && gi.kind === 'blade' ? 0.9 : 2;   // 刃で受けた火花は体のすぐ前
      addFx({ k: 'shhit', x: u.x + Math.cos(fromA) * fr, y: u.y + Math.sin(fromA) * fr, z: u.z, a: fromA, blade: !!(gi && gi.kind === 'blade') });
      if (gi && gi.kind === 'blade') addFx({ k: 'spark', x: u.x + Math.cos(fromA) * 0.8, y: u.y + Math.sin(fromA) * 0.8, z: u.z + 0.1 });
      if (hp >= need) {
        if (!S.sim && dmg > 0) notifyUnit(src, 'impact', 'block');
        u[pool] -= need / blk.max; u.tr -= need * 0.08;
        noteEngage(src, u);
        if (u.tr <= 0) bailout(u, src, 'エーテル切れ', o.g);
        return;
      }
      dmg -= hp / mul; u[pool] = 0;
      if (si) { u.shBreak = C.SH_BREAK; if (typeof sndEv === 'function') sndEv('shbreak', u.x, u.y, u.z); }
    }
  }
  if (o.lead) {   // 重り弾：傷はつかず重りがつく
    const w0 = u.weights; u.weights = Math.min(C.LEAD_MAX, u.weights + 1); u.dash = null; noteEngage(src, u); S.nLeadHit = (S.nLeadHit || 0) + 1;
    addFx({ k: 'lead', x: u.x, y: u.y, z: u.z });
    
    if (u.weights === C.LEAD_MAX && w0 < C.LEAD_MAX) {
      for (const t of humanTeams()) if (visibleTo(t, u)) opMsg(tnm(u, t) + '：重りでほとんど動けない', u.team === t ? 'bad' : 'good', undefined, undefined, t);
      if (typeof cast === 'function') cast('lead', { v: tnm(u) }, false, 15);
    }
    return;
  }
  if (dmg <= 0) return;
  const p = u.parts[part];
  if (p.lost) return;   // もう無い部位はすりぬける
  if (u.mon) { dmg *= monArmor(u, part, o); u.mon.taken += dmg; }   // 敵性体：装甲と弱点（05c-monster.js）
  p.hp -= dmg; p.wound += dmg; u.tr -= dmg * 0.45; u.hurtT = S.t;
  if (!S.sim) notifyUnit(src, 'impact', part === 'head' ? 'head' : 'hit');
  if (S.sim && o.g && src && src.team !== u.team) { S.gDmg = S.gDmg || {}; S.gDmg[o.g] = (S.gDmg[o.g] || 0) + dmg; }   // ?sim：ギアごとの与えた傷
  if (S.prac && src && src.isPlayer) S.prac.dmg += dmg;
  if (src) { u.lastHit = src; u.lastHitT = S.t; }
  noteEngage(src, u);
  addFx({ k: 'hit', x: u.x, y: u.y, z: u.z, c: TEAMS[u.team].col, a: fromA, h: part === 'head' ? 1.72 : part === 'torso' ? 1.25 : part === 'rarm' || part === 'larm' ? 1.35 : 0.55, m: !!o.melee, big: dmg >= 20 });
  if (p.hp <= 0) {
    if (part === 'head' || part === 'torso') { bailout(u, src, part === 'head' ? '頭に致命傷' : '胴に致命傷', o.g); return; }
    p.hp = 0; p.lost = true; limbLost(u, part, src);
  }
  if (u.tr <= 0) bailout(u, src, 'エーテル切れ', o.g);
}
function limbLost(u, part, src) {
  if (part === 'rarm' && u.gear('m') && !u.canUse('m', u.gear('m'))) u.act.m = -1;   // 手に持つギアだけ落ちる（障壁などはそのまま）
  if (part === 'larm' && u.gear('s') && !u.canUse('s', u.gear('s'))) u.act.s = -1;
  gearChanged(u);
  
  addFx({ k: 'limb', x: u.x, y: u.y, z: u.z, a: Math.random() * 6.28, c: TEAMS[u.team].col });
  for (const t of humanTeams()) {
    if (u.team === t) opMsg(tnm(u, t) + '：' + PART_JP[part] + 'を失った。漏出が続く', 'bad', undefined, undefined, t);
    else if (src && src.team === t) opMsg(TEAMS[u.team].nm + ' ' + u.name + 'の' + PART_JP[part] + 'を落とした', 'good', undefined, undefined, t);
    else if (S.teams[t].seen.has(u)) opMsg(TEAMS[u.team].nm + ' ' + u.name + 'が' + PART_JP[part] + 'を失った', 'info', undefined, undefined, t);
  }
  if (typeof cast === 'function' && !u.mon) cast('limb', { v: tnm(u), p: PART_JP[part] }, false, 14);
}
// 緊急離脱。killer がいて敵なら撃破点。
// トドメが漏出・エーテル切れ・がれきでも、最後に傷をつけた敵（漏出中なら時間を問わず、それ以外は C.ASSIST_T 秒以内）に点が入る。
// 自分から離脱したときだけは誰にも点は入らない
function bailCredit(u, killer, why) {
  if (killer && killer.team !== u.team) return killer;
  if (why === '任意の離脱') return null;
  const lh = u.lastHit;
  if (lh && lh.team !== u.team && (u.leak > 0.05 * LEAK_K || S.t - u.lastHitT <= C.ASSIST_T)) return lh;
  return null;
}
function bailout(u, killer, why, g) {
  if (!u.alive) return;
  if (u.mon) return monDie(u, killer, why, g);
  if (u.clone) return cloneDie(u);   // 残響の影：消えるだけ（点なし）
  u.alive = false; u.tr = Math.max(0, u.tr); u.outT = S.t; u.outWhy = why;
  const direct = killer && killer.team !== u.team;
  const credit = bailCredit(u, killer, why);
  u.indirect = !!credit && !direct;
  u.killer = credit; u.killGear = credit ? g : null;
  if (credit) { S.teams[credit.team].kp += C.KILL; credit.kills++; }
  if (S.dbg) console.log('BAIL t=' + S.t.toFixed(1) + ' ' + u.role + ' why=' + why + ' by=' + (credit ? credit.role + '/' + g + ' d=' + Math.hypot(credit.x - u.x, credit.y - u.y).toFixed(0) : '-') +
    ' tr=' + u.tr.toFixed(0) + ' parts=' + PARTS.map(p => p + ':' + u.parts[p].hp.toFixed(0)).join(',') + ' sh=' + (shieldInfo(u) ? 'on' : 'off') + ' ' + (u.gear('m') || '-') + '/' + (u.gear('s') || '-'));
  addFx({ k: 'bail', x: u.x, y: u.y, z: u.z, c: TEAMS[u.team].col, id: u.id });   // id：自分の離脱をカメラが見送るとき使う
  for (const v of humanTeams()) {
    const txt = '緊急離脱：' + tnm(u, v) + '（' + why + '）' + (credit ? '　' + TEAMS[credit.team].nm + ' +1' + (u.indirect ? '（傷をつけた）' : '') : '　得点なし');
    opMsg(txt, u.team === v ? 'bad' : credit && credit.team === v ? 'good' : 'info', undefined, undefined, v);
  }
  notifyUnit(u, 'toast', '緊急離脱した');
  if (!S.sim && typeof sysMsg === 'function') {   // 中継の演出：自分の離脱はシステムの文字と声、自分の撃破は大きな判
    if (isHuman(u)) { notifyUnit(u, 'sys', 'システム', '緊急離脱', why === '任意の離脱' ? '自分で戦場をはなれた' : '戦闘続行不能（' + why + '）', '#e4e7e2'); notifyUnit(u, 'alert', 'bail', why === '任意の離脱' ? '@bailSelf' : '@bail'); }
    if (credit && credit !== u) notifyUnit(credit, 'stamp', u.id);
  }
  if (typeof castBail === 'function') castBail(u, credit, why, g);
}
// 任意の緊急離脱ができない理由（できるなら ''）。?oldbail=1 で前の決まり（60m以内に敵がいなければ可）
function bailBlock(u) {
  if (typeof Q !== 'undefined' && Q.get('oldbail')) return enemyNear(u, 60) ? '半径60m以内に敵がいる' : '';
  if (enemyNear(u, C.BAIL_LOCK)) return '半径' + C.BAIL_LOCK + 'm以内に敵がいる';
  const calm = Math.max(u.hurtT, u.atkT);
  if (S.t - calm < C.BAIL_CALM) return '交戦中（あと' + Math.ceil(C.BAIL_CALM - (S.t - calm)) + '秒）';
  if (S.teams.some(T => T.id !== u.team && T.seen.has(u))) return '敵に姿を見られている';
  return '';
}
function tryBail(u) {
  if (!u.alive) return false;
  if (S.mode === 'monster' && !isHuman(u)) return false;   // 討伐：点を渡さないための離脱は意味がないので、NPC はしない
  u.bailWhy = bailBlock(u);
  if (u.bailWhy) return false;
  bailout(u, null, '任意の離脱');
  return true;
}
function enemyNear(u, r) { return S.units.some(e => e.alive && e.team !== u.team && Math.hypot(e.x - u.x, e.y - u.y) <= r); }

// 交戦の記録（漁夫の利をねらうAIとオペレーターが使う）
function noteEngage(src, u) {
  if (!src || src.team === u.team) return;
  u.engBy[src.team] = S.t; src.engBy[u.team] = S.t;
  const a = Math.min(src.team, u.team), b = Math.max(src.team, u.team), key = a + '-' + b;
  const last = S.fight[key] || -99; S.fight[key] = S.t;
  const x = (src.x + u.x) / 2, y = (src.y + u.y) / 2;
  const h = S.hot.find(h => h.a === a && h.b === b);
  if (h) { h.x = x; h.y = y; h.t = S.t; } else S.hot.push({ a, b, x, y, t: S.t });
  if (S.t - last > 25) {
    for (const v of humanTeams()) {
      if (a !== v && b !== v) opMsg(TEAMS[a].nm + 'と' + TEAMS[b].nm + 'が交戦を開始（' + gridName(x, y) + '）', 'info', undefined, undefined, v);
      else opMsg('交戦開始：' + TEAMS[a === v ? b : a].nm + '（' + gridName(x, y) + '）', 'warn', undefined, undefined, v);
    }
    if (typeof castFight === 'function') castFight(a, b, x, y);
  }
}
function engagedElse(e, myTeam) {
  for (let k = 0; k < 4; k++) if (k !== myTeam && k !== e.team && S.t - e.engBy[k] < 3) return true;
  return false;
}

// ===== ギアを使う =====
function useGear(u, side, tx, ty, opt) {
  if (!u.alive) return false;
  const g = u.gear(side);
  if (!g || !u.canUse(side, g) || u.cd[side] > 0) return false;
  const D = GEARS[g], ang = Math.atan2(ty - u.y, tx - u.x);
  switch (D.type) {
    case 'melee': return melee(u, side, g, ang, opt);
    case 'ext': return extSlash(u, side, tx, ty);
    case 'form': setCd(u, side, 0.25); return cycleForm(u);
    case 'shoot': { const r = typeof compUse === 'function' ? compUse(u, side, tx, ty, opt) : undefined; return r !== undefined ? r : fire(u, side, g, tx, ty); }   // 合成弾（03b-composite.js）
    case 'gun': case 'snipe': return fire(u, side, g, tx, ty);
    case 'shield': u.shMode = u.shMode === 'wide' ? 'focus' : 'wide'; setCd(u, side, 0.25); return true;
    case 'wall': return raiseWall(u, side, tx, ty);
    case 'jump': return jump(u, side, tx, ty);
    case 'wire': return layWire(u, side);
    case 'tele': return teleport(u, side, tx, ty);
    case 'trap': return placeTrap(u, side, tx, ty);
  }
  return false;
}
// 瞬移：向いている方へ一瞬で移る（壁の手前まで）
function teleport(u, side, tx, ty) {
  const D = GEARS.shunii;
  if (u.tr < D.cost + 1 || u.weights >= C.LEAD_MAX) { notifyUnit(u, 'toast', u.weights >= C.LEAD_MAX ? '重りが重くて移れない' : 'エーテルが足りない'); return false; }
  const a = Math.atan2(ty - u.y, tx - u.x), ca = Math.cos(a), sa = Math.sin(a);
  let L = Math.hypot(tx - u.x, ty - u.y); if (L < 4 || L > D.rng) L = D.rng;
  const h = rayCast(u.x, u.y, ca, sa, L, u.z + 1, 0); if (h) L = h.d - 1.3;
  while (L > 3 && circleHits(u.x + ca * L, u.y + sa * L, u.r + 0.1, u.z)) L -= 0.5;
  if (L <= 3) { notifyUnit(u, 'toast', 'そこへは移れない'); return false; }
  const col = TEAMS[u.team].col;
  addFx({ k: 'tele', x: u.x, y: u.y, z: u.z, c: col });
  u.x += ca * L; u.y += sa * L; u.vx = u.vy = 0; u.dash = null;
  addFx({ k: 'tele', x: u.x, y: u.y, z: u.z, c: col, arrive: true });
  u.tr -= D.cost; setCd(u, side, D.cd); u.ping = Math.max(u.ping, 0.8); S.nTele = (S.nTele || 0) + 1;
  if (typeof cast === 'function' && !u.isPlayer && Math.random() < 0.5) cast('tele', { v: tnm(u) }, false, 50);
  return true;
}
// 仕掛け：見えない罠を置く
function placeTrap(u, side, tx, ty) {
  const D = GEARS.shikake;
  if (u.tr < D.cost + 1) { notifyUnit(u, 'toast', 'エーテルが足りない'); return false; }
  let dx = tx - u.x, dy = ty - u.y, L = Math.hypot(dx, dy);
  if (L > D.rng) { dx *= D.rng / L; dy *= D.rng / L; L = D.rng; }
  if (L > 0.5) { const h = rayCast(u.x, u.y, dx / L, dy / L, L); if (h) { const k = Math.max(0, h.d - 1) / L; dx *= k; dy *= k; } }
  const x = u.x + dx, y = u.y + dy;
  if (circleHits(x, y, 0.5)) { notifyUnit(u, 'toast', 'そこには置けない'); return false; }
  u.tr -= D.cost; setCd(u, side, D.cd);
  S.traps.push({ x, y, team: u.team, owner: u, armT: S.t + D.arm });
  const mine = S.traps.filter(t => t.owner === u);
  if (mine.length > D.max) S.traps = S.traps.filter(t => t !== mine[0]);
  addFx({ k: 'rise', x, y, trap: true });
  return true;
}
function updTraps() {
  for (const t of S.traps) {
    if (t.dead || S.t < t.armT) continue;
    const D = GEARS.shikake;
    const e = S.units.find(e => e.alive && e.team !== t.team && e.z < 2.5 && Math.hypot(e.x - t.x, e.y - t.y) < D.trig);
    if (!e) continue;
    t.dead = true; S.nTrap = (S.nTrap || 0) + 1;
    for (const v of S.units) if (v.alive && v.team !== t.team && Math.hypot(v.x - t.x, v.y - t.y) < D.rad) { v.slowT = Math.max(v.slowT, D.snare); v.dash = null; }
    explode({ team: t.team, owner: t.owner, blast: D.rad, dmg: D.dmg, smul: 1.2, bld: 6, g: 'shikake' }, t.x, t.y);
    
    for (const v of humanTeams()) {
      if (t.team === v) opMsg(tnm(e, v) + 'が仕掛けにかかった（' + gridName(t.x, t.y) + '）', 'good', undefined, undefined, v);
      else if (e.team === v) opMsg(tnm(e, v) + '：仕掛けを踏んだ。罠師がいる', 'bad', undefined, undefined, v);
    }
    if (typeof cast === 'function') cast('trap', { v: tnm(e), t: TEAMS[t.team].nm }, false, 25);
  }
  S.traps = S.traps.filter(t => !t.dead && t.owner.alive);
}
// 煙（建物の倒壊や擲弾）：中を通る視線をさえぎる
function addSmoke(x, y, r, life) { S.smoke.push({ x, y, r, t0: S.t, life }); }
function smokeR(s) { const a = (S.t - s.t0) / s.life; return a >= 1 ? 0 : s.r * (a < 0.7 ? 1 : 1 - (a - 0.7) / 0.3); }
function smokeBlocks(ax, ay, bx, by) {
  for (const s of S.smoke) { const r = smokeR(s); if (r > 1 && segDist(s.x, s.y, ax, ay, bx, by) < r * 0.8) return true; }
  return false;
}
// 替刃：太刀の形を次へ（刀→槍→鎌→刀）
function cycleForm(u, to) {
  if (!u.has('kaeba')) return false;
  const i = TACHI_FORM_ORDER.indexOf(u.tform || 'katana');
  u.tform = to || TACHI_FORM_ORDER[(i + 1) % TACHI_FORM_ORDER.length];
  u.formT = S.t;
  for (const sd of ['m', 's']) if (u.gear(sd) === 'tachi') u.cd[sd] = Math.max(u.cd[sd], 0.2);   // 形を変えるあいだは少しだけ振れない
  notifyUnit(u, 'toast', '太刀の形：' + TACHI_FORMS[u.tform].nm);
  if (typeof sndGear === 'function') sndGear(u, 'kaeba');
  return true;
}
// 変形刃の形を次へ（刃→伸ばし突き→刃）。すぐ変わる
function hariCycle(u, to) {
  const i = HARI_FORM_ORDER.indexOf(u.hform || 'ha');
  u.hform = to || HARI_FORM_ORDER[(i + 1) % HARI_FORM_ORDER.length];
  for (const sd of ['m', 's']) if (u.gear(sd) === 'hari') u.cd[sd] = Math.max(u.cd[sd], 0.1);
  notifyUnit(u, 'toast', '変形刃の形：' + HARI_FORMS[u.hform].nm);
  if (typeof sndGear === 'function') sndGear(u, 'hari');
  return true;
}
function melee(u, side, g, ang, opt) {
  const D = meleeDef(u, g), col = TEAMS[u.team].col;
  if (D.thrust && !opt) u.thrT = S.t;   // 伸ばし突き：刃がのびる絵の時計
  if (opt && D.opt) {
    const O = D.opt;
    if (u.tr < O.cost + 1) { notifyUnit(u, 'toast', 'エーテルが足りない'); return false; }
    u.tr -= O.cost; setCd(u, side, O.cd); u.atkT = S.t; u.optT = S.t; u.ping = Math.max(u.ping, 1);
    if (O.type === 'throw') {
      const A = aimOf(u), P = !!A && A.h !== undefined, tgt = u.ai && u.ai.tgt;
      const d0 = P ? Math.max(1, Math.hypot(A.x - u.x, A.y - u.y)) : tgt ? Math.max(1, Math.hypot(tgt.x - u.x, tgt.y - u.y)) : 12;
      const tz = P ? A.h : tgt ? tgt.z + 1.1 : u.z + 1.3;
      const kz = clamp((tz - u.z - 1.3) / d0, -4, 4);   // 体の中心から狙った点へ。刃は1.3m前から出るので、その分の高さから
      S.bullets.push({ team: u.team, owner: u, g, x: u.x + Math.cos(ang) * 1.3, y: u.y + Math.sin(ang) * 1.3, vx: Math.cos(ang) * O.spd, vy: Math.sin(ang) * O.spd, spd: O.spd,
        life: O.rng, dmg: O.dmg, smul: 1, pw: HITW.melee, blade: true, z: u.z + 1.3 + kz * 1.3, kz, ox: u.x, oy: u.y, oz: u.z + 1.3 });
      return true;
    }
    if (O.type === 'dash') { startDash(u, ang, O.dist, 0.32); addFx({ k: 'pad', x: u.x, y: u.y, z: u.z, a: ang, c: col }); return true; }
    return false;
  }
  setCd(u, side, D.cd); u.atkT = S.t; u.ping = Math.max(u.ping, 0.5);
  if (g === 'tateken' && u.tkMode === 'tate') return shieldBash(u, side, ang);
  let best = null, bd = 1e9;
  for (const e of S.units) {
    if (!e.alive || e.team === u.team || e.under) continue;
    const d = Math.hypot(e.x - u.x, e.y - u.y);
    if (Math.hypot(d, Math.max(0, Math.abs(e.z - u.z) - 1)) > D.rng + bodyR(e)) continue;   // 高さもふくめた距離でとどくか（体の太さまで）
    if (Math.abs(angDiff(Math.atan2(e.y - u.y, e.x - u.x), ang)) > D.arc) continue;
    if (d >= bd || !rayFree(u.x, u.y, e.x, e.y, u.z + 1.2, e.z + 1.2)) continue;   // 壁・建物ごしには斬れない
    bd = d; best = e;
  }
  if (best && typeof tryLockSwing === 'function' && tryLockSwing(u, best)) { addFx({ k: 'slash', x: u.x, y: u.y, z: u.z, a: ang, r: D.rng, arc: D.arc, c: col, gid: g }); return true; }   // ほぼ同時に斬り合った：鍔迫り合い（03c-lock.js）
  addFx({ k: 'slash', x: u.x, y: u.y, z: u.z, a: ang, r: D.rng, arc: D.arc, c: col, gid: g, hit: !!best });
  const amb = S.t - (u.uncloakT ?? -99) < 1.2 ? 1.6 : 1;   // 透明化からの奇襲
  if (best) {
    damage(best, D.dmg * amb, meleePart(best), u, { fx: u.x, fy: u.y, smul: D.smul, g, melee: true, hook: !!D.hook });
    if (D.hook && best.alive && !best.lock) {   // 鎌：引っかけて手前へ引き寄せる（1.3m より近くへは寄せない）
      const d = Math.hypot(best.x - u.x, best.y - u.y), k = Math.min(D.hook, d - 1.3) / Math.max(d, 0.01);
      if (k > 0) { moveUnit(best, (u.x - best.x) * k, (u.y - best.y) * k); best.dash = null; }
    }
  }
  else { const wh = wallRay(u.x, u.y, Math.cos(ang), Math.sin(ang), D.rng + 0.5); if (wh) damageOb(wh.ob, D.dmg * 1.2, u); }
  if (S.wires.length) wireSwing(u, ang, D.rng, D.arc);   // 刃の届く所の敵の糸を切る
  for (const d of M.drums) if (d.alive && Math.hypot(d.x - u.x, d.y - u.y) < D.rng + 0.5 && Math.abs(angDiff(Math.atan2(d.y - u.y, d.x - u.x), ang)) < D.arc && rayFree(u.x, u.y, d.x, d.y, u.z + 0.8, 0.8)) hitDrum(d, D.dmg, u, g);
  return true;
}
// 伸刃：反対の手の太刀を横に振り、その斬撃を扇形に遠くまでのばす（刀身はのびない・弾のように飛ばず、振った瞬間にとどく）。
// 斬撃は胸の高さから狙った高さへ少し傾いた面を走る。建物・壁でさえぎられ（角度ごとに届く長さ rs）、先のほう（6割より先）ほど強い
// 2026-12-20（ユーザー「若干のためを追加して連発はできないように」）：押すと GEARS.nobiba.wind 秒ためてから斬る（extTick が放つ）。
//  ためている間は太刀の手もとに光がふくらむ（fx 'extch'）。放つ向き・高さは、放つときの向き（u.ang）と狙い。ため中にやられる・太刀を離す・鍔迫り合いで消える
function extSlash(u, side, tx, ty) {
  const D = GEARS.nobiba, ts = other(side);
  if (u.extPend || u.gear(ts) !== 'tachi' || !u.canUse(ts, 'tachi') || u.cd[ts] > 0) return false;
  if (u.tr < D.cost + 1) { notifyUnit(u, 'toast', 'エーテルが足りない'); setCd(u, side, 0.4); return false; }
  u.tr -= D.cost; setCd(u, side, D.cd); setCd(u, ts, D.wind + 0.7); u.ping = Math.max(u.ping, 1.2);
  u.extPend = { side, ts, t: S.t + D.wind, dist: Math.max(2, Math.hypot(tx - u.x, ty - u.y)) };
  addFx({ k: 'extch', id: u.id, x: u.x, y: u.y, wind: D.wind, c: TEAMS[u.team].col });   // ための光（06-render.js、隊員について動くので z は渡さない）
  if (typeof sndGear === 'function') sndGear(u, 'nobiba');
  return true;
}
// 毎ステップ（05-game.js）：ためが終わったら斬撃を放つ
function extTick(u) {
  const P = u.extPend;
  if (!u.alive || u.lock || u.gear(P.ts) !== 'tachi' || !u.canUse(P.ts, 'tachi')) { u.extPend = null; return; }
  if (S.t < P.t) return;
  u.extPend = null;
  const A = u.isPlayer || u.net ? aimOf(u) : null;   // 自分・参加者は放つときの照準へ。NPC は向いている向きへ
  const tx = A ? A.x : u.x + Math.cos(u.ang) * P.dist, ty = A ? A.y : u.y + Math.sin(u.ang) * P.dist;
  extRelease(u, tx, ty);
}
function extRelease(u, tx, ty) {
  const D = GEARS.nobiba;
  const ang = Math.atan2(ty - u.y, tx - u.x), col = TEAMS[u.team].col;
  u.atkT = S.t; u.optT = S.t;
  S.nExt = (S.nExt || 0) + 1;
  const z0 = u.z + 1.3, dist = Math.max(2, Math.hypot(tx - u.x, ty - u.y)), kz = clamp((aimZ(u, tx, ty) - z0) / dist, -0.5, 0.5);
  // 角度ごとに斬撃が届く長さ（右はしから左はしまで N+1 本）。さえぎった隆壁はけずる
  const N = 12, rs = [], walls = new Set();
  for (let i = 0; i <= N; i++) {
    const a = ang - D.arc + 2 * D.arc * i / N, h = rayCast(u.x, u.y, Math.cos(a), Math.sin(a), D.rng, z0, kz);
    rs.push(h ? Math.max(0.8, h.d) : D.rng);
    if (h && h.ob && M.walls.includes(h.ob)) walls.add(h.ob);
  }
  let n = 0;
  for (const e of S.units) {
    if (!e.alive || e.team === u.team || e.under) continue;
    const d = Math.hypot(e.x - u.x, e.y - u.y), a = Math.atan2(e.y - u.y, e.x - u.x), br = bodyR(e);
    if (d > D.rng + br || Math.abs(angDiff(a, ang)) > D.arc + Math.atan2(br, Math.max(1, d))) continue;
    const zl = z0 + kz * d;
    if (zl < bodyBase(e) - 0.2 || zl > bodyBase(e) + 2.05) continue;   // 斬撃の面が体にかからない（跳んでかわした・屋根の上）
    if (!rayFree(u.x, u.y, e.x, e.y, z0, zl)) continue;
    damage(e, D.dmg * (d > D.rng * 0.6 ? D.tip : 1), meleePart(e), u, { fx: u.x, fy: u.y, smul: D.smul, g: 'nobiba', melee: true });
    n++;
  }
  for (const w of walls) damageOb(w, D.dmg * 1.2, u);
  if (S.wires.length) wireSwing(u, ang, D.rng * 0.6, D.arc, z0);   // 伸びた斬撃も糸を切る（建物でさえぎる所までは見ないので6割まで）
  for (const d of M.drums) {
    const dd = Math.hypot(d.x - u.x, d.y - u.y);
    if (d.alive && dd < D.rng + 0.5 && Math.abs(angDiff(Math.atan2(d.y - u.y, d.x - u.x), ang)) < D.arc && rayFree(u.x, u.y, d.x, d.y, z0, 0.8)) hitDrum(d, D.dmg, u, 'nobiba');
  }
  addFx({ k: 'slash', big: true, x: u.x, y: u.y, z: u.z, a: ang, r: D.rng, arc: D.arc, c: col, gid: 'tachi', hit: n > 0 });   // 音
  addFx({ k: 'ext', x: u.x, y: u.y, z: u.z, a: ang, arc: D.arc, rs, kz, c: col });   // 斬撃の弧（06-render.js）
  return true;
}
// 斬りが当たる部位：重みでえらぶ（無くした部位はえらばない）
function meleePart(e) {
  const w = {}; let s = 0;
  for (const p of PARTS) if (!e.parts[p].lost) { w[p] = HITW.melee[p]; s += w[p]; }
  let r = Math.random() * s;
  for (const p in w) { r -= w[p]; if (r <= 0) return p; }
  return 'torso';
}
// 盾剣の盾モード：盾で前の敵を押しのける（傷は小さい）
function shieldBash(u, side, ang) {
  const T = GEARS.tateken.tate;
  setCd(u, side, T.cd);
  addFx({ k: 'slash', x: u.x, y: u.y, z: u.z, a: ang, r: T.rng, arc: 0.8, c: TEAMS[u.team].col, gid: 'tateken' });
  for (const e of S.units) {
    if (!e.alive || e.team === u.team) continue;
    const d = Math.hypot(e.x - u.x, e.y - u.y), a = Math.atan2(e.y - u.y, e.x - u.x);
    if (e.under || d > T.rng + bodyR(e) || Math.abs(e.z - u.z) > 1.6 || Math.abs(angDiff(a, ang)) > 0.8 || !rayFree(u.x, u.y, e.x, e.y, u.z + 1.2, e.z + 1.2)) continue;
    damage(e, T.bash, 'torso', u, { fx: u.x, fy: u.y, smul: 1.2, g: 'tateken', melee: true });
    if (!e.alive) continue;
    e.dash = null; e.air = true; e.flingT = S.t; e.z = Math.max(e.z, (e.gz || 0) + 0.05);
    e.vx = Math.cos(a) * T.push; e.vy = Math.sin(a) * T.push; e.vz = Math.max(e.vz, 3.5);
  }
  return true;
}
function fire(u, side, g, tx, ty, Dx) {   // Dx：合成弾のときの弾の中身（GEARS[g] のかわり）
  const D = Dx || GEARS[g], lead = u.gear(other(side)) === 'omori', mark = u.gear(other(side)) === 'hyoushiki';
  const cost = D.cost * (lead ? 1.2 : 1) * (mark ? 1.2 : 1);
  if (u.tr < cost + 1) { notifyUnit(u, 'toast', 'エーテルが足りない'); setCd(u, side, 0.5); return false; }
  u.tr -= cost; setCd(u, side, D.cd); u.atkT = S.t;
  const O = D.sub === 'curve' ? [u.x, u.y, u.z + 1.4, false] : shotOrigin(u), ox = O[0], oy = O[1], z0 = O[2];   // 弾の線の始まり（自分は照準の線の上・AIと曲射弾は体の中心）
  const a0 = Math.atan2(ty - oy, tx - ox), dist = Math.hypot(tx - ox, ty - oy);
  let dm = D.dmg, sp = D.spd || 0, rg = D.rng, sk = 1;
  if (D.type === 'shoot') { const P = PRESETS[u.preset]; dm *= P.d * u.power; sp *= P.s; rg *= P.r; sk = SPLITS[u.split || 0]; dm *= splitDmg(sk); }
  if (S.prac && u.isPlayer) S.prac.fired += D.hitscan ? 1 : (D.n || 1) * sk;   // 練習の記録：撃った弾の数
  u.ping = Math.max(u.ping, D.loud ? 4 : D.type === 'gun' ? 1.2 : 1.6);
  if (S.tod !== 'day') u.flash = Math.max(u.flash, D.type === 'shoot' ? 0.2 : 0.45);   // 銃口の光
  if (D.loud) { u.loudT = S.t; opLoud(u); }
  const sx = ox + Math.cos(a0) * 1.3, sy = oy + Math.sin(a0) * 1.3;
  const kz = clamp((aimZ(u, tx, ty) - z0) / Math.max(1, dist), -4, 4);   // 弾の高さは線の始まりから狙った点へまっすぐ
  const zAt = (x, y) => z0 + kz * ((x - ox) * Math.cos(a0) + (y - oy) * Math.sin(a0));   // 始まりからの線の上の高さ（弾は1.3m前から出るので、その分だけ上下にずらす）
  const base = { team: u.team, owner: u, g, dmg: lead ? 0 : dm * (mark ? 0.8 : 1), smul: D.smul, pierce: !!D.pierce || lead, lead, mark, bld: lead ? 0 : (D.bld || 0) / sk,
    blast: lead ? 0 : (D.rad || 0) * (1 - 0.15 * (sk - 1)), cs: (D.cs || 0.32) / Math.sqrt(sk), turn: D.turn, comp: D.comp, pw: D.type === 'snipe' ? HITW.snipe : HITW.ranged, spd: sp, kind: D.type, z: zAt(sx, sy), kz, ox, oy, oz: z0 };
  // 銃口（体の前 1.3m）。自分の弾は肩の横の線から出るので、見た目だけ銃口から出て 8m でその線になじむ（06-render.js、b.vo/b.vl）
  const mx = u.x + Math.cos(a0) * 1.3, my = u.y + Math.sin(a0) * 1.3, mz = u.z + 1.4 + kz * 1.3;
  base.mx = mx; base.my = my; base.mz = mz;
  if (O.cam) { base.vo = [mx - sx, my - sy, mz - zAt(sx, sy)]; base.vl = rg; }
  addFx({ k: 'muz', x: mx, y: my, z: u.z, a: a0, big: D.type === 'snipe' || !!D.comp, g: D.type === 'shoot', gid: g, lead });
  if (lead) {   // 重り弾：ふつうの弾の数・連射にならず、少し遅い玉を1つだけ（速銃のような即着弾でも玉で飛ぶ）
    setCd(u, side, Math.max(D.cd, C.LEAD_CD));
    const ls = (sp || 150) * C.LEAD_SPD, a = a0 + gauss() * Math.min(D.spr || 0.01, 0.012);
    S.bullets.push({ ...base, kind: 'shoot', cs: 0.42, spd: ls, x: sx, y: sy, vx: Math.cos(a) * ls, vy: Math.sin(a) * ls, life: rg });
    return true;
  }
  if (D.kick) {   // 狙撃銃の反動：自分は照準がはね上がる（一部だけもどる）。重銃は体ごと後ろへ押される
    u.kickT = S.t;
    notifyUnit(u, 'recoil', D.kick);
    if (D.push && !u.air && !u.dash) startDash(u, a0 + Math.PI, D.push * 0.3, 0.18);
  }
  // 狙撃銃をスコープでのぞいて撃つと、ぶれずに照準の所へまっすぐ（2026-12-20「スコープで狙った所にまっすぐ」）。腰だめ・NPC は今までどおりぶれる
  const AIm = aimOf(u), sharp = D.type === 'snipe' && !!(AIm && AIm.scope), spr1 = sharp ? 0 : D.spr;
  if (D.hitscan) { hitscan(u, sx, sy, a0 + gauss() * spr1, rg, base); return true; }
  if (D.type === 'shoot') {
    const n = D.n * sk, spr = (D.spr || 0.03) * (1 + 0.3 * (sk - 1));
    if (D.sub === 'curve') {   // 曲射弾：前もって決めた軌道（経由点）どおりに飛ぶ。弾は一列に続く
      const paths = curvePlan(u, tx, ty, rg).paths, gap = 1.1 / Math.sqrt(sk), homeL = D.homeEnd ? homingTarget(u, tx, ty) : null;   // 誘曲弾：線の終わりから追いかける
      for (let i = 0; i < n; i++) {
        const pa = paths[i % paths.length], k = Math.floor(i / paths.length), s0 = -k * gap * (0.75 + Math.random() * 0.5);   // 間かくも少しふぞろいに
        // 弾ごとに軌道から少しずれる（横 jl・上下 jz、m）。途中でいちばん広がり、狙った所でも少しだけばらける（curveOff）
        S.bullets.push({ ...base, x: sx, y: sy, z: pa.P[0][2], kz: 0, vx: Math.cos(a0) * sp, vy: Math.sin(a0) * sp, life: rg - s0, homeL,
          path: { P: pa.P, C: pa.C, s: s0, k: 0, jl: k ? (Math.random() * 2 - 1) * C.CURVE_JL : 0, jz: k ? (Math.random() * 2 - 1) * C.CURVE_JZ : 0 } });
      }
    } else {
      const home = D.sub === 'homing' ? homingTarget(u, tx, ty) : null;
      for (let i = 0; i < n; i++) {
        const a = a0 + (Math.random() - 0.5) * 2 * spr;
        const x = sx + (Math.random() - 0.5) * 1.2, y = sy + (Math.random() - 0.5) * 1.2;
        S.bullets.push({ ...base, x, y, z: zAt(x, y), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rg, home });
      }
    }
  } else if (D.sub === 'lob') {   // 擲弾：山なりに飛んで、狙った点で爆ぜる（建物はこえる）
    // 弾は線の始まりから 1.3m 前で出るので、飛ぶ長さはその分みじかく（前は狙った点より約1.3m 奥で爆ぜていた）
    const a = a0 + gauss() * D.spr, L = clamp(dist * (1 + gauss() * 0.04) - 1.3, 3, rg);
    S.bullets.push({ ...base, x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: L, lob: L, lobH: inMall(u.x, u.y) ? Math.min(5, L * 0.3) : Math.min(14, L * 0.35) });
  } else if ((D.n || 1) > 1) {
    // 散弾：円すいの中に、ひまわりの種の並び（黄金角）で散らす＝毎回むらなく広がる（横一列や、かたよった穴にならない）。
    //  並びは撃つたびに回し、少しだけゆらす。上下は横の 0.7 倍（体に当たりやすく）。遠くへ飛んだ粒ほど傷は小さい（fall）
    const n = D.n, rot = Math.random() * 6.283, GA = 2.39996;
    for (let i = 0; i < n; i++) {
      const r = D.spr * Math.sqrt((i + 0.5) / n) * (0.85 + Math.random() * 0.3), th = rot + i * GA + (Math.random() - 0.5) * 0.5;
      const a = a0 + Math.cos(th) * r, kz2 = base.kz + Math.sin(th) * r * 0.7;
      S.bullets.push({ ...base, kz: kz2, x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rg * (0.9 + Math.random() * 0.1), fall: D.fall, fx0: u.x, fy0: u.y });
    }
  } else {
    const a = a0 + gauss() * spr1;
    S.bullets.push({ ...base, x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rg, fall: D.fall, fx0: u.x, fy0: u.y });
  }
  return true;
}
// ===== 曲射弾の軌道 =====
// 自分は曲げ方 u.curveMode から形を自動でえらぶ（playerCurve）。AIは経由点 u.aiRoute を順に通って狙った点へ、なめらかな曲線で飛ぶ。
// 経由点がなければ、左右に同じ形で大きく曲がって狙った点に集まる（毎回同じ形）
function curvePlan(u, tx, ty, rg) {
  const a0 = Math.atan2(ty - u.y, tx - u.x), sx = u.x + Math.cos(a0) * 1.3, sy = u.y + Math.sin(a0) * 1.3, z0 = u.z + 1.4;
  const route = (isHuman(u) ? null : u.aiRoute) || [], A = aimOf(u);
  // 自分が建物・壁を狙ったら、その裏（見ている向きに3.5m 先）へ回りこませる
  if (A && A.solid && Math.hypot(A.x - tx, A.y - ty) < 0.6) {
    const l = Math.hypot(A.vx, A.vz) || 1, bx = tx + A.vx / l * 3.5, by = ty + A.vz / l * 3.5;
    if (!cellAt(bx, by) && !wallAt(bx, by, 0.4)) { tx = bx; ty = by; }
  }
  let tz = aimZ(u, tx, ty), dist = Math.hypot(tx - sx, ty - sy);
  if (!route.length && dist > rg * 0.9) {   // 射程の外を狙ったら、射程のうちで集まる
    const k = rg * 0.9 / dist; tx = sx + (tx - sx) * k; ty = sy + (ty - sy) * k; tz = z0 + (tz - z0) * k; dist = rg * 0.9;
  }
  if (isHuman(u)) return playerCurve(u, sx, sy, z0, tx, ty, tz);
  if (route.length) return { paths: [mkPath([[sx, sy, z0], ...route.map(p => [p.x, p.y, p.z]), [tx, ty, tz]])], route };
  const L = Math.max(6, dist), mx = (sx + tx) / 2, my = (sy + ty) / 2, px = -Math.sin(a0), py = Math.cos(a0), bend = L * 0.38, mz = (z0 + tz) / 2 + 0.5;
  return { paths: [-1, 1].map(s => mkPath([[sx, sy, z0], [mx + px * bend * s, my + py * bend * s, mz], [tx, ty, tz]])), route };
}
// 曲射弾1発ぶんの軌道からのずれ（m）。f は道のりの割合 0〜1。出てすぐは0から広がり、途中でいちばん広く、狙った所では 35% だけ残る
function curveOff(q, a, c, f) {
  if (!q.jl && !q.jz) return [0, 0, 0];
  const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1;
  const w = Math.min(1, f / 0.12) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, f)));
  return [-dy / l * q.jl * w, dx / l * q.jl * w, q.jz * w];
}
// 点の列を通るなめらかな曲線（Catmull-Rom）を 0.8m おきの点にする。C は始めからの道のり
function mkPath(Q) {
  const P = [Q[0].slice()];
  for (let i = 0; i < Q.length - 1; i++) {
    const p0 = Q[Math.max(0, i - 1)], p1 = Q[i], p2 = Q[i + 1], p3 = Q[Math.min(Q.length - 1, i + 2)];
    const m = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]) / 0.8));
    for (let k = 1; k <= m; k++) {
      const t = k / m, t2 = t * t, t3 = t2 * t;
      P.push([0, 1, 2].map(j => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  for (const p of P) p[2] = Math.max(0.3, p[2]);
  const C = [0];
  for (let i = 1; i < P.length; i++) C.push(C[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
  return { P, C };
}
// ===== 自分の曲射弾：曲げ方をえらぶだけ（u.curveMode）。線は照準の先へ、建物・壁をよける形を自動でさがす =====
// auto 自動（まっすぐ通ればまっすぐ、だめなら左右・上の小さく曲がる方から）／left 左から回りこむ／right 右から／over 上をこえて落とす
const CURVE_MODES = ['auto', 'left', 'right', 'over'];
const CURVE_JP = { auto: '自動', left: '左から回りこむ', right: '右から回りこむ', over: '上をこえる' };
function curveCycle(u) { const i = CURVE_MODES.indexOf(u.curveMode || 'auto'); u.curveMode = CURVE_MODES[(i + 1) % CURVE_MODES.length]; notifyUnit(u, 'toast', '曲射弾：' + CURVE_JP[u.curveMode]); }
function curveReset(u) { if ((u.curveMode || 'auto') !== 'auto') { u.curveMode = 'auto'; notifyUnit(u, 'toast', '曲射弾：' + CURVE_JP.auto); } }
// 線が狙った点の手前まで建物・壁にぶつからないか
function pathClear(pa) {
  const P = pa.P, C = pa.C, end = C[C.length - 1] - 1.2;
  for (let i = 1; i < P.length && C[i - 1] < end; i++) {
    const a = P[i - 1], b = P[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 1e-4 && rayCast(a[0], a[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l, l, a[2], (b[2] - a[2]) / l)) return false;
  }
  return true;
}
function playerCurve(u, sx, sy, z0, tx, ty, tz) {
  const mode = u.curveMode || 'auto', L = Math.max(6, Math.hypot(tx - sx, ty - sy)), a0 = Math.atan2(ty - sy, tx - sx);
  const mx = (sx + tx) / 2, my = (sy + ty) / 2, px = -Math.sin(a0), py = Math.cos(a0), mz = (z0 + tz) / 2 + 0.3;
  const side = (s, k) => [[mx - px * L * k * s, my - py * L * k * s, mz]];   // s=1 左・-1 右（体の右は px,py）
  let top = Math.max(z0, tz);   // 上をこえる：まっすぐの線の下にある物のいちばん高い所 ＋1.5m
  for (let t = 2; t < L - 1; t += 1) { const x = sx + (tx - sx) * t / L, y = sy + (ty - sy) * t / L, ob = cellAt(x, y); if (ob && ob !== OOB) top = Math.max(top, Math.min(30, obTopAt(ob, x, y))); }
  for (const w of M.walls) if (segDist(w.x, w.y, sx, sy, tx, ty) < w.len / 2 + 1) top = Math.max(top, wz1(w));
  const over = [[sx + (tx - sx) * 0.3, sy + (ty - sy) * 0.3, top + 1.6], [sx + (tx - sx) * 0.7, sy + (ty - sy) * 0.7, top + 1.6]];
  const ks = [0.16, 0.24, 0.34, 0.46, 0.6];
  let cands;
  if (mode === 'left') cands = ks.map(k => side(1, k));
  else if (mode === 'right') cands = ks.map(k => side(-1, k));
  else if (mode === 'over') cands = [over];
  else { cands = [[]]; for (const k of ks) cands.push(side(1, k), side(-1, k)); cands.push(over); }
  let pick = null, path = null;
  for (const c of cands) { const pa = mkPath([[sx, sy, z0], ...c, [tx, ty, tz]]); if (pathClear(pa)) { pick = c; path = pa; break; } }
  if (!path) { pick = mode === 'auto' ? [] : cands[Math.min(cands.length - 1, 2)]; path = mkPath([[sx, sy, z0], ...pick, [tx, ty, tz]]); }
  u.curvePts = pick.map(p => ({ x: p[0], y: p[1], z: p[2] }));   // 画面に出す曲がり目
  return { paths: [path], route: u.curvePts, clear: pathClear(path) };
}
// AI：見通しのない相手には、自分からも相手からも見える点を経由点にえらぶ（0.8秒ごとに考えなおす）
function aiCurveRoute(u, e) {
  const ai = u.ai;
  if (ai.cr && ai.cr.e === e && S.t - ai.cr.t < 0.8) return ai.cr.r;
  const rg = GEARS.kyoku.rng * 0.95, wz = (u.z + e.z) / 2 + 1.3;
  let best = [], bl = 1e9;
  for (const r of [5, 9, 14]) for (let k = 0; k < 12; k++) {
    const a = k / 12 * 6.283 + r, x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r, l = Math.hypot(x - u.x, y - u.y) + r;
    if (l >= bl || l > rg || cellAt(x, y)) continue;
    if (!rayFree(u.x, u.y, x, y, u.z + 1.4, wz) || !rayFree(x, y, e.x, e.y, wz, e.z + 1.1)) continue;
    bl = l; best = [{ x, y, z: wz }];
  }
  ai.cr = { t: S.t, e, r: best };
  return best;
}
function homingTarget(u, tx, ty) {
  const T = S.teams[u.team]; let best = null, bd = 35;
  for (const e of S.units) {
    if (!e.alive || e.team === u.team || !(T.seen.has(e) || T.radar.has(e))) continue;
    const d = Math.hypot(e.x - tx, e.y - ty);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
// 即着弾：撃った人の体の中心から光線を引き、いちばん手前の人・建物・壁・缶・地面に当てる（弾と同じ判定）
function hitscan(u, sx, sy, a, rg, base) {
  const dx = Math.cos(a), dy = Math.sin(a), ox = base.ox, oy = base.oy, z0 = base.oz;
  const b = { team: u.team, lead: base.lead, x: ox + dx * rg, y: oy + dy * rg, z: z0 + base.kz * rg };
  const h = segHit(b, ox, oy, z0), bt = h ? h.t : rg, t0 = Math.min(1.3, bt);
  if (S.wires.length) wireShot(b, ox, oy, z0, h);
  // 光の線は銃口から当たった所へ（判定の線は照準の線＝肩の横から）
  addFx({ k: 'tracer', x: base.mx ?? ox + dx * t0, y: base.my ?? oy + dy * t0, z: (base.mz ?? z0 + base.kz * t0) - 1.35, z2: z0 - 1.35 + base.kz * bt, x2: ox + dx * bt, y2: oy + dy * bt, c: TEAMS[u.team].col });
  if (!h) return;
  if (h.k === 'unit') damage(h.e, base.dmg, h.part, u, { fx: ox, fy: oy, smul: base.smul, pierce: base.pierce, lead: base.lead, mark: base.mark, g: base.g });
  else if (h.k === 'drum') hitDrum(h.d, base.dmg, u, base.g);
  else if (h.k === 'wall') damageOb(h.ob, (base.bld || 0) + base.dmg, u);
  else if (h.k === 'ob' && h.ob !== OOB) damageOb(h.ob, (base.bld || 0) + (h.ob.type === 'wall' ? base.dmg : 0), u);
}
// 狙った先が建物の横の面か。そうなら当たった点・面の外向き・高さを返す
function wallFace(u, tx, ty) {
  const D = GEARS.ryuheki, dist = Math.hypot(tx - u.x, ty - u.y);
  if (dist < 0.5) return null;
  const dx = (tx - u.x) / dist, dy = (ty - u.y) / dist, z0 = u.z + 1.4, kz = (aimZ(u, tx, ty) - z0) / dist;
  const g = rayGrid(u.x, u.y, dx, dy, Math.min(dist + 1.5, D.rng), z0, kz);
  if (!g || g.ob === OOB || g.ob.kind === 'ramp') return null;
  const zh = z0 + kz * g.d, x = u.x + dx * g.d, y = u.y + dy * g.d;
  let top = obTopAt(g.ob, x + dx * 0.3, y + dy * 0.3);
  if (M.mall && inMall(x, y)) top = Math.min(top, C.CEIL);
  if (zh > top - 0.5 || zh < -0.2) return null;   // 屋根や地面に当たった
  return { x, y, nx: g.ax === 'x' ? -Math.sign(dx) : 0, ny: g.ax === 'y' ? -Math.sign(dy) : 0, zh: Math.max(0, zh), top };
}
// 建物の壁から横向きに棚を生やす：壁ぞいの長さ len・壁から出る長さ th・厚さ z0〜z1
function sproutLedge(u, side, f) {
  const D = GEARS.ryuheki, L = D.ledge;
  let z0 = clamp(f.zh - L.h / 2, 0, Math.max(0, f.top - L.h));
  if (z0 < 0.3) z0 = 0;
  const z1 = z0 + L.h, a = Math.atan2(f.ny, f.nx) - Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);   // 板の厚さの向き（-sa, ca）＝壁の外向き
  const blk = (x, y) => { const ob = cellAt(x, y); return ob && (ob === OOB || obTopAt(ob, x, y) > z0); };
  let out = 0;   // 壁からどこまで出せるか
  while (out < L.out && !blk(f.x + f.nx * (out + 0.3), f.y + f.ny * (out + 0.3))) out += 0.25;
  if (out < 1.5) { notifyUnit(u, 'toast', 'そこには生やせない'); return false; }
  const free = s => { for (const o of [0.3, out / 2, out - 0.1]) if (blk(f.x + f.nx * o + ca * s, f.y + f.ny * o + sa * s)) return false; return true; };
  let l1 = 0, l2 = 0;
  while (l1 < D.len / 2 && free(-(l1 + 0.25))) l1 += 0.25;
  while (l2 < D.len / 2 && free(l2 + 0.25)) l2 += 0.25;
  if (l1 + l2 < 2) { notifyUnit(u, 'toast', 'そこには生やせない'); return false; }
  const mid = (l2 - l1) / 2;
  u.tr -= D.cost; setCd(u, side, D.cd);
  const ob = { type: 'wall', ledge: true, hp: D.hp * u.power, max: D.hp * u.power, life: D.life, team: u.team, owner: u, t0: S.t, hitT: -9,
    x: f.x + f.nx * out / 2 + ca * mid, y: f.y + f.ny * out / 2 + sa * mid, a, ca, sa, len: l1 + l2, th: out, z0, z1, nx: f.nx, ny: f.ny };
  M.walls.push(ob); wallMark(ob, true);
  const mine = M.walls.filter(w => w.owner === u);
  if (mine.length > 3) removeWall(mine[0]);
  addFx({ k: 'rise', x: ob.x, y: ob.y, z: z0 });
  // 棚の出る先にいる人（体の高さが棚にかかる人）は壁の外へ押し飛ばされる。棚の上に立っている人はそのまま乗る
  for (const e of S.units) if (e.alive && e.z < z1 - 0.3 && e.z + 1.8 > z0 && wallDist(ob, e.x, e.y) < e.r + 0.15) shoveUnit(e, ob, u);
  return true;
}
function shoveUnit(e, w, by) {
  const L = GEARS.ryuheki.ledge, lb = wallLocal(w, e.x, e.y)[1];   // lb：壁の外向き（nx, ny）にそった位置
  const need = w.th / 2 + e.r + 0.1 - lb;   // 棚の先の外まで
  const mx = e.x + w.nx * Math.max(0, need), my = e.y + w.ny * Math.max(0, need);
  if (!circleHits(mx, my, e.r, e.z)) { e.x = mx; e.y = my; }
  e.dash = null; e.air = true; e.flingT = S.t;
  e.vx = w.nx * L.push; e.vy = w.ny * L.push; e.vz = Math.max(e.vz, L.up); e.z = Math.max(e.z, (e.gz || 0) + 0.05);
  e.launchT = S.t;
  addFx({ k: 'land', x: e.x, y: e.y, z: e.z });
  
  if (e !== by && e.team !== by.team) notifyUnit(by, 'toast', '押し飛ばした');
}
function raiseWall(u, side, tx, ty) {
  const D = GEARS.ryuheki;
  if (u.tr < D.cost + 1) { notifyUnit(u, 'toast', 'エーテルが足りない'); return false; }
  // 人が下を向いて（見下ろし 0.6 以上）使ったら、狙いの先にかかわらず自分の足もと（2026-12-21「自分の足元にも設置して吹っ飛べるように」）
  const A = u.aimIn, down = isHuman(u) && A && (A.pitch ?? 0) >= 0.6;
  const face = !down && (isHuman(u) || u.wantLedge) && wallFace(u, tx, ty);   // 人（オンラインの参加者も）はいつも、AIは壁ぎわの敵を押すときだけ棚を使う
  if (face) return sproutLedge(u, side, face);
  if (down) { tx = u.x; ty = u.y; }
  let dx = tx - u.x, dy = ty - u.y, L = Math.hypot(dx, dy);
  if (L > D.rng) { dx *= D.rng / L; dy *= D.rng / L; L = D.rng; }
  let px = u.x + dx, py = u.y + dy, a;   // a：板の長さの向き（狙った向きに直角）
  // 人の近くを狙ったら、その人の足もとに立てる（はね上げる）。自分の足もとを見ていれば自分
  const near = S.units.filter(e => e.alive && e !== u && e.z < 1.2 && Math.hypot(e.x - px, e.y - py) < 1.6).sort((p, q) => Math.hypot(p.x - px, p.y - py) - Math.hypot(q.x - px, q.y - py))[0];
  if (down || (L < 2.2 && !near)) { px = u.x; py = u.y; a = u.ang + Math.PI / 2; }
  else { if (near) { px = near.x; py = near.y; } a = Math.atan2(py - u.y, px - u.x) + Math.PI / 2; }
  // 建物にかからない長さだけ立てる（真ん中から左右へのばす）
  const ca = Math.cos(a), sa = Math.sin(a), free = s => { const x = px + ca * s, y = py + sa * s; return !cellAt(x, y) && !cellAt(x - sa * D.th / 2, y + ca * D.th / 2) && !cellAt(x + sa * D.th / 2, y - ca * D.th / 2); };
  if (!free(0)) { notifyUnit(u, 'toast', 'そこには立てられない'); return false; }
  let l1 = 0, l2 = 0;
  while (l1 < D.len / 2 && free(-(l1 + 0.25))) l1 += 0.25;
  while (l2 < D.len / 2 && free(l2 + 0.25)) l2 += 0.25;
  if (l1 + l2 < 2) { notifyUnit(u, 'toast', 'そこには立てられない'); return false; }
  const mid = (l2 - l1) / 2;
  u.tr -= D.cost; setCd(u, side, D.cd);
  const ob = { type: 'wall', hp: D.hp * u.power, max: D.hp * u.power, life: D.life, team: u.team, owner: u, t0: S.t, hitT: -9,
    x: px + ca * mid, y: py + sa * mid, a, ca, sa, len: l1 + l2, th: D.th };
  M.walls.push(ob); wallMark(ob, true);
  const mine = M.walls.filter(w => w.owner === u);
  if (mine.length > 3) removeWall(mine[0]);
  addFx({ k: 'rise', x: ob.x, y: ob.y });
  // 板にかかっている人（地面の近く）は空へはね上がる
  for (const e of S.units) if (e.alive && e.z < 1.2 && wallDist(ob, e.x, e.y) < e.r + 0.15) launchUnit(e, ob, u);
  return true;
}
// 隆壁にはね上げられる：板の外へ押し出して、上と板の外向きに大きく飛ばす
function launchUnit(e, w, by) {
  const D = GEARS.ryuheki, lb = wallLocal(w, e.x, e.y)[1];
  let sd = lb >= 0 ? 1 : -1;
  if (Math.abs(lb) < 0.05) {   // 真上にいる：自分なら向いている方へ、ほかの人は立てた人から遠い方へ
    const rx = e === by ? Math.cos(e.ang) : e.x - by.x, ry = e === by ? Math.sin(e.ang) : e.y - by.y;
    sd = -w.sa * rx + w.ca * ry >= 0 ? 1 : -1;
  }
  for (const s of [sd, -sd]) {
    const nx = -w.sa * s, ny = w.ca * s, need = w.th / 2 + e.r + 0.08 - Math.abs(lb) * (s === Math.sign(lb) ? 1 : -1);
    const mx = e.x + nx * need, my = e.y + ny * need;
    if (circleHits(mx, my, e.r, 0)) continue;
    e.x = mx; e.y = my; sd = s; break;
  }
  const nx = -w.sa * sd, ny = w.ca * sd;
  e.dash = null; e.air = true; e.jumps = 0;
  e.vz = D.up; e.vx = nx * D.push; e.vy = ny * D.push; e.z = Math.max(e.z, 0.05);
  e.launchT = S.t;
  addFx({ k: 'land', x: e.x, y: e.y, z: e.z });
  
  if (e !== by && e.team !== by.team) notifyUnit(by, 'toast', 'はね上げた');
}
function removeWall(ob, broke) {
  if (!M.walls.includes(ob)) return;
  M.walls = M.walls.filter(w => w !== ob); wallMark(ob, false);
  if (broke) addFx({ k: 'wbreak', x: ob.x, y: ob.y, a: ob.a, len: ob.len, c: TEAMS[ob.team].col, z0: wz0(ob), h: wz1(ob) - wz0(ob), th: ob.ledge ? ob.th : 0 });
}
// 跳板：足もとに板を出して大きく跳ぶ。空中でも続けて使える（回数の制限なし、エーテルだけ減る）
function jump(u, side, tx, ty, up) {
  const D = GEARS.tobiita;
  if (u.tr < D.cost + 1 || u.weights >= C.LEAD_MAX || u.slowT > 0) { if (u.slowT > 0) notifyUnit(u, 'toast', '足がからまって跳べない'); return false; }
  // 続けて跳べるのは D.chain 回まで。使い切ると D.rest 秒待つ（D.rest 秒使わなければ数えなおし）
  if (S.t - (u.padT ?? -99) > D.rest) u.padN = 0;
  u.padN = (u.padN || 0) + 1; u.padT = S.t;
  const last = u.padN >= D.chain;
  u.tr -= D.cost; setCd(u, side, last ? D.rest : D.cd);
  if (last) { u.padN = 0; notifyUnit(u, 'toast', `跳板：${D.chain}回つづけた（${D.rest}秒待つ）`); }
  let a = Math.atan2(ty - u.y, tx - u.x), el;   // a：水平の向き、el：上下の角度（ラジアン）
  if (up === undefined && aimOf(u)) {
    if (u.mvx || u.mvy) a = Math.atan2(u.mvy, u.mvx);   // 移動キーの向きへ（横・後ろへも跳べる）
    el = flingEl(u);
  } else el = 0.15 + 1.3 * (up === undefined ? 0.45 : clamp(up, 0, 1));   // AI：up 0〜1
  el = clamp(el, u.air ? -1.3 : 0.12, 1.5);   // 地面からは下へは跳べない。空中なら急降下
  const V = D.spd * (0.6 + 0.4 * jumpMob(u)), hs = Math.cos(el) * V;   // 板が押すので脚・重りの影響は半分ほど
  addFx({ k: 'pad', x: u.x, y: u.y, z: u.z, a, c: TEAMS[u.team].col });
  u.dash = null; u.air = true; u.flingT = S.t;
  u.vz = Math.sin(el) * V; u.vx = Math.cos(a) * hs; u.vy = Math.sin(a) * hs;
  return true;
}
// 自分が跳ぶ上下の角度：見上げるほど上、正面でななめ上、見下ろすと低く（空中なら下へ）
function flingEl(u) { const A = aimOf(u); return 0.7 - (A ? A.pitch : 0.12) * 1.8; }
// ジャンプ：だれでも使える。足が地面（屋根）についているときだけ、1段だけ（C.JUMPS）。空中でさらに跳ぶには跳板・隆壁
function doJump(u, a) {
  if (!u.alive || u.weights >= C.LEAD_MAX || u.slowT > 0) return false;   // 跳ぶだけではエーテルは減らない
  if (!u.air) u.jumps = 0;
  else if (C.JUMPS <= 1) return false;   // 落ちている途中もふくめ、空中では跳べない
  if (u.jumps >= C.JUMPS) return false;
  const air = u.air;
  u.jumps++; u.dash = null; u.air = true;
  u.vz = (air ? C.AIR_V : C.JUMP_V) * jumpMob(u);
  // 向きがあれば、跳んだ瞬間に前のステップと同じ速さ（C.LEAP_D m を C.LEAP_T 秒）でその向きへ飛び出す（ステップはなくした）
  //  飛び出しが終わったら走る速さまでもどる（05-game.js）。向きがなければ真上へ
  if (a !== undefined && a !== null) { startDash(u, a, C.LEAP_D, C.LEAP_T); u.dash.leap = true; }
  if (air) addFx({ k: 'hop', x: u.x, y: u.y, z: u.z, c: TEAMS[u.team].col });
  else if (typeof sndEv === 'function') sndEv('jump', u.x, u.y, u.z, { me: u === sndMe() });
  return true;
}
// 弾の線の始まり [x, y, 高さ, cam]。AIは体の中心（胸の高さ）。
// 自分は照準の線（カメラから画面のまん中へ）の上で、体の横にあたる点＝肩の横。弾がその線に沿って飛ぶので、照準の下にあるものに当たる。
//  前は体の中心から照準の先の点へ撃っていたので、カメラ（肩の横 0.85m）とずれて、敵の少し横を狙うと奥の地面へ向かう弾が敵を横切って当たった。
//  体とその点のあいだに壁・建物があるとき（壁ぎわでカメラだけ外に出ている）や、確認用のカメラのときは体の中心から
function shotOrigin(u) {
  const z0 = u.z + 1.4, body = [u.x, u.y, z0, false];
  const AI_ = aimOf(u);
  if (!AI_ || !AI_.ray) return body;
  const A = AI_.ray, hl = Math.hypot(A.vx, A.vz);
  if (hl < 0.2) return body;   // ほぼ真上・真下を見ている
  const hx = A.vx / hl, hz = A.vz / hl, t = ((u.x - A.cx) * hx + (u.y - A.cz) * hz) / hl;   // 線の上で、体の真横になる所
  const x = A.cx + A.vx * t, y = A.cz + A.vz * t, z = A.cy + A.vy * t;
  if (Math.hypot(x - u.x, y - u.y) > 1.6 || z < u.z + 0.5 || z > u.z + 2.6) return body;   // カメラが体から離れすぎ（確認用の視点など）
  if (!rayFree(u.x, u.y, x, y, z0, z) || (wallsAny() && wallRay(u.x, u.y, (x - u.x) / (Math.hypot(x - u.x, y - u.y) || 1), (y - u.y) / (Math.hypot(x - u.x, y - u.y) || 1), Math.hypot(x - u.x, y - u.y), z0, 0))) return body;
  return [x, y, z, true];
}
// 弾をどの高さへ向けて撃つか（自分は照準の先、AIは近くの敵の胸）
function aimZ(u, tx, ty) {
  if (u.aimOv && Math.hypot(u.aimOv[0] - tx, u.aimOv[1] - ty) < 0.5) return u.aimOv[2];   // エイムアシストで寄せた点
  const A = aimOf(u);
  if (A && A.h !== undefined && Math.hypot(A.x - tx, A.y - ty) < 0.5) return A.h;
  let best = null, bd = 4;
  for (const e of S.units) if (e.alive && e.team !== u.team) { const d = Math.hypot(e.x - tx, e.y - ty) - (e.mon ? e.mon.R * 0.6 : 0); if (d < bd) { bd = d; best = e; } }   // 大きい敵性体は目が体の中心から遠い
  if (!best) return surfAt(tx, ty) + 1.1;
  if (best.mon) return monAimPt(best, u).z;   // 敵性体：見えていれば弱点の目、でなければ胴
  return bodyBase(best) + (u.ai && u.ai.head ? 1.76 : 1.25);   // AIの狙撃手はときどき頭を狙う。ふつうは胴のまん中
}
const hitsBody = (e, z) => z > e.z - 0.25 && z < e.z + 2.1;   // 弾の高さが体の高さに入っているか
function startDash(u, a, dist, dur) {   // ステップ・突進：脚がないと短く、重りでも短く
  dist *= legMob(u) * leadK(C.LEAD_DASHK, u.weights) * wtMob(u, C.WT_DASH);
  u.dash = { vx: Math.cos(a) * dist / dur, vy: Math.sin(a) * dist / dur, t: dur, dur }; }
// ===== 糸：狙った2点のあいだに張る =====
// 点は { x, y, z（糸のはしの高さ）, k }。k：'post' 地面・屋根・棚の上に立てた杭（g＝面の高さ、糸は杭の先）／'wall' 建物・隆壁の横の面（nx,ny＝面の外向き）／'ceil' 天井
// 自分は1回目で1点目 u.wireA、2回目で2点目を置いて張る（07-input.js は押した瞬間だけ呼ぶ）。AIは aiWire（04-ai.js）が placeWire に2点を直接わたす
function layWire(u, side) {
  if (!isHuman(u)) return false;
  const D = GEARS.ito, fail = m => { notifyUnit(u, 'toast', m); setCd(u, side, 0.3); return false; };
  const p = wireAimPoint(u);
  if (!p) return fail('そこには糸を付けられない');
  if (Math.hypot(p.x - u.x, p.y - u.y, p.z - u.z - 1.4) > D.rng) return fail('遠すぎる（' + D.rng + 'mまで）');
  const a = wirePending(u);
  if (!a) {
    if (u.tr < D.cost + 1) return fail('エーテルが足りない');
    u.wireA = { ...p, t: S.t }; setCd(u, side, 0.15);
    addFx({ k: 'wpin', x: p.x, y: p.y, z: p.z, c: TEAMS[u.team].col });
    return true;
  }
  const L = Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
  if (L < 1.5) return fail('2点が近すぎる');
  if (L > D.len) return fail('糸が長すぎる（' + D.len + 'mまで）');
  if (!wireClear(a, p)) return fail('あいだに物があって張れない');
  if (!placeWire(u, side, a, p)) return false;
  u.wireA = null;
  return true;
}
// 置いた1点目（時間切れ・離脱で消える）
function wirePending(u) {
  const a = u.wireA;
  if (a && (!u.alive || S.t - a.t > GEARS.ito.pick || (u.gear('m') !== 'ito' && u.gear('s') !== 'ito'))) u.wireA = null;   // 糸を持ちかえたら消える
  return u.wireA || null;
}
function placeWire(u, side, a, b) {
  const D = GEARS.ito;
  if (u.tr < D.cost + 1) { notifyUnit(u, 'toast', 'エーテルが足りない'); return false; }
  u.tr -= D.cost; setCd(u, side, D.cd);
  const w = { x1: a.x, y1: a.y, z1: a.z, x2: b.x, y2: b.y, z2: b.z, a, b, team: u.team, owner: u, life: D.life, chk: 0 };
  S.wires.push(w);
  const mine = S.wires.filter(v => v.owner === u && !v.cut);
  if (mine.length > D.max) S.wires = S.wires.filter(v => v !== mine[0]);
  addFx({ k: 'wpin', x: b.x, y: b.y, z: b.z, c: TEAMS[u.team].col, set: true });
  return true;
}
// 2点のあいだに建物・壁がないか（はしは面から少し離してあるので、そのまま光線で見る）
function wireClear(a, b) { return rayFree(a.x, a.y, b.x, b.y, a.z, b.z); }
// 照準の線の先で糸を付けられる所（人・ドラム缶は見ずに、地面・建物・隆壁・天井まで）
function wireAimPoint(u) {
  const A = aimOf(u);
  if (!A || !A.ray) return null;
  const ry = A.ray, D = GEARS.ito, mall = !!M.mall && inMall(u.x, u.y);
  const P = t => ({ x: ry.cx + ry.vx * t, y: ry.cz + ry.vz * t, h: ry.cy + ry.vy * t });
  const hit = (x, y, h) => {
    if (h <= 0) return 'g';
    if (mall && h >= C.CEIL && inMall(x, y)) return 'c';
    const ob = cellAt(x, y);
    if (ob === OOB) return 'x';
    if (ob && h < obTopAt(ob, x, y)) return 'o';
    if (wallsAny() && wallAtZ(x, y, h, 0)) return 'w';
    return null;
  };
  const lim = D.rng + 9;   // カメラは体の少しうしろ
  let t0 = 0.3, t1 = -1;
  for (let t = 0.55; t <= lim; t += 0.25) { const q = P(t); if (hit(q.x, q.y, q.h)) { t1 = t; break; } t0 = t; }
  if (t1 < 0) return null;
  for (let i = 0; i < 9; i++) { const m = (t0 + t1) / 2, q = P(m); if (hit(q.x, q.y, q.h)) t1 = m; else t0 = m; }
  const qe = P(t1), kind = hit(qe.x, qe.y, qe.h);
  if (!kind || kind === 'x') return null;
  const q = P(t0);
  if (kind === 'c') return { x: q.x, y: q.y, z: C.CEIL - 0.04, k: 'ceil' };
  const below = hit(q.x, q.y, q.h - 0.08);
  if (below && below !== 'x') { const g = Math.max(0, q.h); return { x: q.x, y: q.y, z: g + D.post, g, k: 'post' }; }   // 上に面した所：杭を立てる
  // 横の面：まわりをさぐって面の外向きを出す
  const e = 0.12, s = (x, y) => hit(x, y, q.h) ? 1 : 0;
  let nx = s(q.x - e, q.y) - s(q.x + e, q.y), ny = s(q.x, q.y - e) - s(q.x, q.y + e);
  const hl = Math.hypot(ry.vx, ry.vz) || 1;
  if (!nx && !ny) { nx = -ry.vx / hl; ny = -ry.vz / hl; }
  const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
  return { x: q.x + nx * 0.04, y: q.y + ny * 0.04, z: q.h, k: 'wall', nx, ny };
}
// AI用：点 (cx,cy) を通り向き ang に張れる2点。両側の壁まで届けば壁から壁へ（高さはひざ〜腰）、届かなければ届いた側は壁・ほかは杭
function wireSpan(cx, cy, ang) {
  const D = GEARS.ito, base = surfAt(cx, cy);
  if (cellAt(cx, cy) === OOB || circleHits(cx, cy, 0.3, base)) return null;
  const z = base + 0.45 + Math.random() * 0.55, ca = Math.cos(ang), sa = Math.sin(ang);
  const end = (dx, dy, lim) => {
    const h = rayCast(cx, cy, dx, dy, lim, z, 0);
    if (h && h.ob !== OOB && h.d > 0.6) {   // 壁に付ける（面の外向きは当たった面の向きから）
      let nx = -dx, ny = -dy;
      if (h.ax === 'x') { nx = -Math.sign(dx); ny = 0; } else if (h.ax === 'y') { nx = 0; ny = -Math.sign(dy); }
      return { x: cx + dx * (h.d - 0.05), y: cy + dy * (h.d - 0.05), z, k: 'wall', nx, ny, d: h.d };
    }
    const d = h ? Math.max(0, h.d - 0.5) : lim, x = cx + dx * d, y = cy + dy * d, g = surfAt(x, y);
    if (d < 1 || Math.abs(g - base) > 0.4) return null;
    return { x, y, z: g + D.post, g, k: 'post', d };
  };
  const a = end(ca, sa, Math.min(D.len - 1, 11)); if (!a) return null;
  const b = end(-ca, -sa, Math.min(11, D.len - a.d - 0.2)); if (!b) return null;
  const L = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  if (L < 3 || L > D.len || !wireClear(a, b)) return null;
  delete a.d; delete b.d;
  return [a, b];
}
// 糸のはしがまだ付いているか（建物がくずれた・隆壁が割れた・杭の下がなくなった）
function wireEndOk(p) {
  if (p.k === 'wall') {
    const x = p.x - p.nx * 0.2, y = p.y - p.ny * 0.2, ob = cellAt(x, y);
    return !!((ob && ob !== OOB && p.z < obTopAt(ob, x, y)) || (wallsAny() && wallAtZ(x, y, p.z, 0.05)));
  }
  if (p.k === 'post') return Math.abs(groundAt(p.x, p.y, 0.05, p.g + 0.1) - p.g) < 0.3;
  return true;
}
// 3Dの線分どうしのいちばん近い距離（p1→q1 と p2→q2）。SEG3.s／.t にそれぞれの上の位置（0〜1）
const SEG3 = { s: 0, t: 0 };
function seg3(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z, d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z;
  const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
  let s = 0, t = 0;
  if (a < 1e-9) { t = e < 1e-9 ? 0 : clamp(f / e, 0, 1); }
  else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e < 1e-9) s = clamp(-c / a, 0, 1);
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
      s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  SEG3.s = s; SEG3.t = t;
  return Math.hypot(rx + d1x * s - d2x * t, ry + d1y * s - d2y * t, rz + d1z * s - d2z * t);
}
// 糸と人の体（足もとから頭までの縦の棒）の距離
function wireBody(w, u) { return seg3(w.x1, w.y1, w.z1, w.x2, w.y2, w.z2, u.x, u.y, u.z + 0.08, u.x, u.y, u.z + 1.85); }
// 糸を切る（f：糸の上の切れた位置 0〜1）
function cutWire(w, by, f) {
  if (w.cut) return;
  w.cut = true; w.life = 0;
  const k = f === undefined ? 0.5 : clamp(f, 0.05, 0.95);
  addFx({ k: 'wcut', x: w.x1 + (w.x2 - w.x1) * k, y: w.y1 + (w.y2 - w.y1) * k, z: w.z1 + (w.z2 - w.z1) * k, c: TEAMS[w.team].col, w: { x1: w.x1, y1: w.y1, z1: w.z1, x2: w.x2, y2: w.y2, z2: w.z2, k } });
  for (const u of S.units) if (u.wireBy === w) { u.slowT = Math.min(u.slowT, 0.25); u.wireBy = null; }   // からまっていた人はほどける
  if (by && by.team !== w.team && isHumanTeam(w.team)) opMsg('糸が切られた（' + gridName(w.x1, w.y1) + '）', 'warn', 'wc' + w.team, 8, w.team);
  S.nWireCut = (S.nWireCut || 0) + 1;
}
// 弾の1歩（ax,ay,az から、当たった所 hit か b の今の位置まで）が横切った敵の糸を切る
function wireShot(b, ax, ay, az, hit) {
  if (!S.wires.length) return;
  let ex = b.x, ey = b.y, ez = b.z;
  if (hit) { ex = hit.ax + hit.dx * hit.t; ey = hit.ay + hit.dy * hit.t; ez = hit.az === undefined ? undefined : hit.az + hit.kz * hit.t; }
  const z0 = az === undefined ? 1.2 : az, z1 = ez === undefined ? z0 : ez, rr = 0.3 + (b.wave || 0);
  for (const w of S.wires) {
    if (w.cut || w.team === b.team) continue;
    if (seg3(w.x1, w.y1, w.z1, w.x2, w.y2, w.z2, ax, ay, z0, ex, ey, z1) < rr) cutWire(w, b.owner, SEG3.s);
  }
}
// 斬り：届く距離 rng・左右 arc の中に入る敵の糸を切る（体から見て高さ −0.6〜+2.6 の所）
function wireSwing(u, ang, rng, arc, z0) {
  for (const w of S.wires) {
    if (w.cut || w.team === u.team) continue;
    const d = seg3(w.x1, w.y1, w.z1, w.x2, w.y2, w.z2, u.x, u.y, u.z - 0.6, u.x, u.y, u.z + 2.6), f = SEG3.s;
    if (d > rng + 0.3) continue;
    const px = w.x1 + (w.x2 - w.x1) * f, py = w.y1 + (w.y2 - w.y1) * f, pz = w.z1 + (w.z2 - w.z1) * f;
    const dh = Math.hypot(px - u.x, py - u.y);
    if (dh > 0.9 && Math.abs(angDiff(Math.atan2(py - u.y, px - u.x), ang)) > arc + 0.15) {
      // いちばん近い点が向きの外でも、糸の別の所が扇に入っていれば切れる（前を横切る糸）
      const ca = Math.cos(ang), sa = Math.sin(ang), z = z0 === undefined ? u.z + 1.2 : z0;
      if (seg3(w.x1, w.y1, w.z1, w.x2, w.y2, w.z2, u.x, u.y, z, u.x + ca * rng, u.y + sa * rng, z) > 1.4) continue;
      cutWire(w, u, SEG3.s); continue;
    }
    if (!rayFree(u.x, u.y, px, py, u.z + 1.2, pz)) continue;
    cutWire(w, u, f);
  }
}
// 爆発：半径 r の中の敵の糸を切る
function wireBlast(team, by, x, y, z, r) {
  for (const w of S.wires) {
    if (w.cut || w.team === team) continue;
    if (seg3(w.x1, w.y1, w.z1, w.x2, w.y2, w.z2, x, y, z, x, y, z) <= r + 0.2) cutWire(w, by, SEG3.s);
  }
}

// ===== 建物・壁へのダメージ =====
function damageOb(ob, dmg, src) {
  if (!ob || ob === OOB || dmg <= 0) return;
  ob.hp -= dmg;
  if (ob.type === 'bld') { ob.hitT = S.t; if (ob.hp <= 0 && ob.alive) collapse(ob); }
  else if (ob.type === 'wall') { ob.hitT = S.t; if (ob.hp <= 0) removeWall(ob, true); }
}
// 倒れた建物のマスを空けてがれきにする（参加者の端末もこれだけ行う）
function collapseGrid(ob) {
  ob.alive = false;
  for (let j = 0; j < ob.ch; j++) for (let i = 0; i < ob.cw; i++) { const k = cidx(ob.cx + i, ob.cy + j); if (M.grid[k] === ob) M.grid[k] = null; M.rub[k] = 1; }
  M.ver++;
}
function collapse(ob) {
  collapseGrid(ob);
  // がれき：近くの隊員に環境ダメージ（これで離脱したら、直前に傷をつけた敵の点）
  for (const e of S.units) if (e.alive && e.x > ob.x - 3 && e.x < ob.x + ob.w + 3 && e.y > ob.y - 3 && e.y < ob.y + ob.h + 3) {
    e.envT = S.t;
    damage(e, 12, pickPart(HITW.ranged), null, { fx: ob.x + ob.w / 2, fy: ob.y + ob.h / 2, pierce: true });
  }
  addFx({ k: 'collapse', x: ob.x, y: ob.y, w: ob.w, h: ob.h });
  addSmoke(ob.x + ob.w / 2, ob.y + ob.h / 2, Math.max(ob.w, ob.h) / 2 + 6, 11);
  if (typeof cast === 'function') cast('collapse', {}, false, 20);
  for (const v of humanTeams()) if (S.units.some(u => u.alive && u.team === v && Math.hypot(u.x - ob.x, u.y - ob.y) < 160)) opMsg('建物が崩れた（' + gridName(ob.x + ob.w / 2, ob.y + ob.h / 2) + '）', 'info', undefined, undefined, v);
}

// ===== 弾の移動 =====
function updBullets(dt) {
  for (const b of S.bullets) {
    if (b.dead) continue;
    let rem = b.spd * dt;
    while (rem > 0 && !b.dead) {
      const st = Math.min(rem, 1.2, b.lob ? 1.2 : Math.max(0.01, b.life)); rem -= st;   // 射程の終わりで止まる（最後の一歩で行きすぎない）
      const px = b.x, py = b.y, pz = b.z;
      bulletMove(b, st);
      if (b.lob) {   // 山なりの弾は頭の上をこえる。地図の外だけで止まる
        if (cellAt(b.x, b.y) === OOB) { b.dead = true; break; }
        if (b.life <= 0) { explode(b, b.x, b.y); addSmoke(b.x, b.y, 5, 4); b.dead = true; }
        continue;
      }
      // この一歩の線分で、いちばん手前で当たったものに当てる（人・建物・壁・ドラム缶・地面）。
      // 撃った直後の一歩は撃った人の体の中心から見る（目の前の敵や、すぐ前の壁をすりぬけない）
      const first = b.ox !== undefined, sx0 = first ? b.ox : px, sy0 = first ? b.oy : py, sz0 = first && b.oz !== undefined && pz !== undefined ? b.oz : pz;
      let hit = segHit(b, sx0, sy0, sz0);
      b.ox = undefined;
      while (hit && hit.k === 'unit' && b.wave) {   // 飛び斬りは人を斬っても止まらず、そのまま飛ぶ
        b.hitSet.push(hit.e);
        hitUnit(hit.e, { ...b, x: hit.ax + hit.dx * hit.t, y: hit.ay + hit.dy * hit.t, hitPart: hit.part });
        addFx({ k: 'spark', x: hit.e.x, y: hit.e.y, z: (hit.e.z || 0) + 0.1 });
        hit = segHit(b, sx0, sy0, sz0);
      }
      if (S.wires.length) wireShot(b, sx0, sy0, sz0, hit);   // 横切った敵の糸を切る
      if (hit) { resolveHit(b, hit); break; }
      if (b.life <= 0) { if (b.blast) explode(b, b.x, b.y); b.dead = true; }
    }
  }
  S.bullets = S.bullets.filter(b => !b.dead);
}
// 弾の1歩 st m の動き（当たりは見ない）。updBullets と、オンラインの参加者の画面（09b-netgame.js）から
function bulletMove(b, st) {
  const px = b.x, py = b.y;
  if (b.path) {   // 曲射弾：決めた軌道の上を進む（終わったら最後の向きにまっすぐ）。弾ごとに軌道から少しずれる
    const q = b.path, P = q.P, C = q.C; q.s += st;
    const s = Math.max(0, q.s), Lp = C[C.length - 1];
    if (s >= Lp) {
      const a = P[P.length - 2], c = P[P.length - 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, [ox, oy, oz] = curveOff(q, a, c, 1);
      b.x = c[0] + ox; b.y = c[1] + oy; b.vx = (c[0] - a[0]) / l * b.spd; b.vy = (c[1] - a[1]) / l * b.spd;
      b.kz = clamp((c[2] - a[2]) / l, -1.5, 1.5); b.z = c[2] + oz - b.kz * st; b.path = null; if (b.homeL) b.home = b.homeL;
    } else {
      while (C[q.k + 1] < s) q.k++;
      const a = P[q.k], c = P[q.k + 1], t = (s - C[q.k]) / ((C[q.k + 1] - C[q.k]) || 1), [ox, oy, oz] = curveOff(q, a, c, s / Lp);
      const nx = a[0] + (c[0] - a[0]) * t + ox, ny = a[1] + (c[1] - a[1]) * t + oy, nz = a[2] + (c[2] - a[2]) * t + oz;
      const l = Math.hypot(nx - px, ny - py); if (l > 1e-4) { b.vx = (nx - px) / l * b.spd; b.vy = (ny - py) / l * b.spd; }
      b.x = nx; b.y = ny; b.kz = (nz - b.z) / Math.max(st, 1e-6);
    }
  } else {
    const h = b.home;
    if (h && h.alive && (S.teams[b.team].seen.has(h) || S.teams[b.team].radar.has(h))) {
      const cur = Math.atan2(b.vy, b.vx), da = angDiff(Math.atan2(h.y - b.y, h.x - b.x), cur), mt = 2.4 * (b.turn || 1) * st / b.spd;
      const na = cur + clamp(da, -mt, mt); b.vx = Math.cos(na) * b.spd; b.vy = Math.sin(na) * b.spd;
      if (b.z !== undefined) b.kz = clamp((h.z + 1.1 - b.z) / Math.max(3, Math.hypot(h.x - b.x, h.y - b.y)), -1.5, 1.5);   // 高さも追う
    }
    b.x += b.vx / b.spd * st; b.y += b.vy / b.spd * st;
  }
  b.life -= st;
  if (b.z !== undefined && !b.lob) b.z += b.kz * st;
}
// 弾の1歩（ax,ay,az → b.x,b.y,b.z の線分）で、いちばん手前に当たるもの。{ t（始めからの距離）, k, ob/e/d, 線分の情報 }
function segHit(b, ax, ay, az) {
  let dx = b.x - ax, dy = b.y - ay;
  const L = Math.hypot(dx, dy), hz = az !== undefined && b.z !== undefined;
  if (L > 1e-5) { dx /= L; dy /= L; } else { dx = 1; dy = 0; }
  const kz = hz && L > 1e-5 ? (b.z - az) / L : 0;
  const S0 = { ax, ay, az: hz ? az : undefined, dx, dy, kz, L };
  let best = null;
  const take = (t, k, o) => { if (!best || t < best.t) best = { ...S0, t, k, ...o }; };
  // 人：体の形（BODY の箱と腕の棒）に線分が入るところと、その部位。飛び斬りは幅のぶん広げる。同じ斬撃で2度は斬らない
  const pad = C.HIT_PAD + (b.wave || 0), padH = C.HIT_PAD + (b.wave ? 0.3 : 0), R0 = 1.05 + pad;   // R：体の中心からいちばん遠い所（走って前へ傾いた頭・ふれた脚・構えた手）
  for (const e of S.units) {
    if (!e.alive || e.under || e.team === b.team || (b.hitSet && b.hitSet.includes(e))) continue;
    const R = e.mon ? e.mon.R + pad : R0;   // 敵性体は体が大きい（05c-monster.js MON の R）
    const ex = e.x - ax, ey = e.y - ay, tc = ex * dx + ey * dy, p2 = ex * ex + ey * ey - tc * tc;
    if (p2 >= R * R || tc < -R || tc > L + R) continue;   // 遠いものは先にはぶく
    const bh = bodyHit(e, ax, ay, hz ? az : undefined, dx, dy, kz, L, pad, padH);
    if (bh) take(bh.t, 'unit', { e, part: bh.part });
  }
  // 地面
  if (hz && b.z <= 0) take(az <= 0 ? 0 : az / (az - b.z) * L, 'ground', {});
  // 建物（線分が通るマスを順に見る）
  const o = segOb(ax, ay, hz ? az : undefined, dx, dy, kz, best ? best.t : L);
  if (o) take(o.t, 'ob', { ob: o.ob });
  // 隆壁・棚（うすい板）・2階の床
  if (wallsAny()) {
    const lim = best ? best.t : L;
    const wh = hz ? wallRay(ax, ay, dx, dy, lim, az, kz) : wallRay(ax, ay, dx, dy, lim);
    if (wh) take(Math.max(0, wh.d), 'wall', { ob: wh.ob });
  }
  // ドラム缶（半径0.55、高さ1.25まで）
  if (M.drums.length && !b.lead) for (const d of M.drums) {
    if (!d.alive) continue;
    const ex = d.x - ax, ey = d.y - ay, tc = ex * dx + ey * dy, p2 = ex * ex + ey * ey - tc * tc;
    if (p2 >= 0.55 * 0.55) continue;
    const hh = Math.sqrt(0.55 * 0.55 - p2);
    let t0 = Math.max(0, tc - hh), t1 = Math.min(L, tc + hh);
    if (t0 > t1) continue;
    if (hz && !zSpan(az, kz, -1, 1.25, (a, c) => { t0 = Math.max(t0, a); t1 = Math.min(t1, c); })) continue;
    if (t0 <= t1) take(t0, 'drum', { d });
  }
  return best;
}
// 高さ z = z0 + kz×t が lo〜hi に入る t の範囲を f(a, c) に渡す（入らなければ false）
function zSpan(z0, kz, lo, hi, f) {
  if (Math.abs(kz) < 1e-6) { if (z0 <= lo || z0 >= hi) return false; f(-Infinity, Infinity); return true; }
  let a = (lo - z0) / kz, c = (hi - z0) / kz; if (a > c) { const s = a; a = c; c = s; }
  f(a, c); return true;
}
// 線分が建物に入るところ（屋根の形・坂も見る。マスの中は0.3mおきに高さをくらべる）
function segOb(ax, ay, az, dx, dy, kz, L) {
  let cx = Math.floor(ax / CS), cy = Math.floor(ay / CS);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const tdx = dx ? Math.abs(CS / dx) : Infinity, tdy = dy ? Math.abs(CS / dy) : Infinity;
  let tmx = dx > 0 ? ((cx + 1) * CS - ax) / dx : dx < 0 ? (cx * CS - ax) / dx : Infinity;
  let tmy = dy > 0 ? ((cy + 1) * CS - ay) / dy : dy < 0 ? (cy * CS - ay) / dy : Infinity;
  let t0 = 0;
  const kMax = 8 + 2 * Math.ceil(L / CS);   // 通るマスの数（前は64マスで打ち切り＝速銃を斜めに150m より遠く撃つと、その先の建物をすりぬけた）
  for (let k = 0; k < kMax && t0 <= L; k++) {
    const t1 = Math.min(tmx, tmy, L);
    const ob = inb(cx, cy) ? M.grid[cidx(cx, cy)] : OOB;
    if (ob) {
      if (ob === OOB || az === undefined) return { t: t0, ob };
      for (let t = t0; ; t = Math.min(t + 0.3, t1)) {
        if (obTopAt(ob, ax + dx * t, ay + dy * t) > az + kz * t) return { t, ob };
        if (t >= t1) break;
      }
    }
    if (tmx < tmy) { t0 = tmx; tmx += tdx; cx += sx; } else { t0 = tmy; tmy += tdy; cy += sy; }
  }
  return null;
}
// 当たったものに弾の効果を出す。固い物は当たった点の少し手前で爆ぜる・火花を出す
function resolveHit(b, h) {
  const at = t => [h.ax + h.dx * t, h.ay + h.dy * t, h.az === undefined ? undefined : h.az + h.kz * t];
  const [hx, hy, hz] = at(h.t), [qx, qy, qz] = at(Math.max(0, h.t - 0.15));
  b.dead = true;
  if (h.k === 'unit') { b.x = hx; b.y = hy; if (hz !== undefined) b.z = hz; b.hitPart = h.part; hitUnit(h.e, b); return; }
  b.x = qx; b.y = qy; if (qz !== undefined) b.z = Math.max(0, qz);
  const sz = qz === undefined ? 0 : Math.max(0, qz) - 1.2;
  if (h.k === 'ground') { if (b.blast) explode(b, qx, qy); else addFx({ k: 'spark', x: qx, y: qy, z: -1.1 }); return; }
  if (h.k === 'drum') {
    if (b.blast) explode(b, h.d.x, h.d.y);
    else { hitDrum(h.d, b.dmg + (b.bld || 0) * 0.3, b.owner, b.g); addFx({ k: 'spark', x: qx, y: qy, z: sz }); }
    return;
  }
  if (h.k === 'wall') {
    if (b.blast) explode(b, qx, qy);
    else { damageOb(h.ob, ((b.bld || 0) + b.dmg) * (b.smul || 1), b.owner); addFx({ k: 'spark', x: qx, y: qy, z: sz }); }
    return;
  }
  const ob = h.ob;   // 建物・地図の外
  if (b.blast) explode(b, qx, qy);
  else { if (ob !== OOB) damageOb(ob, (b.bld || 0) + (ob.type === 'wall' ? b.dmg : 0), b.owner); addFx({ k: 'spark', x: qx, y: qy, z: sz }); }
}
function hitUnit(e, b) {
  if (b.blast) { explode(b, b.x, b.y); return; }
  const fx = b.x - b.vx / (b.spd || 1) * 2, fy = b.y - b.vy / (b.spd || 1) * 2;
  let dm = b.dmg;
  if (b.fall) { const d = Math.hypot(e.x - b.fx0, e.y - b.fy0), [kn, d0, d1, kf] = b.fall; dm *= kn + (kf - kn) * clamp((d - d0) / (d1 - d0), 0, 1); }   // 銃の距離減衰：d0 まで kn 倍、d1 で kf 倍（GEARS の fall）
  damage(e, dm, b.hitPart || pickPart(b.pw), b.owner, { fx, fy, smul: b.smul, pierce: b.pierce, lead: b.lead, mark: b.mark, g: b.g, melee: !!(b.wave || b.blade) });
  if (b.hookBy && e.alive && typeof monPull === 'function') monPull(b.hookBy, e);   // 鉤腕の鉤：引き寄せる（05c-monster.js）
}
function explode(b, x, y) {
  // 爆ぜた高さ。山なりの弾は落ちた所の上の面。商業施設の中は投げた人の階の面（1階から投げて2階の床の下に落ちたら1階で爆ぜる）
  const z = b.z !== undefined && !b.lob ? Math.max(0, b.z) : M.floors.length && inMall(x, y) ? groundAt(x, y, 0.3, (b.owner ? b.owner.z || 0 : 0) + 1.5) : surfAt(x, y);
  addFx({ k: 'blast', x, y, z, r: b.blast });
  for (const e of S.units) {
    if (!e.alive || e.team === b.team) continue;
    const d = Math.hypot(e.x - x, e.y - y), dz = Math.max(0, Math.abs(e.z + 0.9 - z) - 0.9);
    if (Math.hypot(d, dz) > b.blast + e.r || !rayFree(x, y, e.x, e.y, z + 0.4, e.z + 1)) continue;
    // 敵性体は腕・脚がない（lost）ので、くじで部位を決めると半分以上がすりぬけていた→胴（ときどき目）に当てる
    const part = e.mon ? (Math.random() < 0.12 && !e.parts.head.lost ? 'head' : 'torso') : pickPart(HITW.ranged);
    damage(e, b.dmg * (1 - 0.45 * d / (b.blast + e.r)), part, b.owner, { fx: x, fy: y, smul: b.smul, g: b.g, blast: true });
  }
  const seen = new Set(), r = b.blast;
  for (let yy = y - r; yy <= y + r; yy += CS / 2) for (let xx = x - r; xx <= x + r; xx += CS / 2) {
    const ob = cellAt(xx, yy);
    if (ob && ob !== OOB && !seen.has(ob)) { seen.add(ob); damageOb(ob, b.bld, b.owner); }
  }
  for (const w of M.walls.slice()) if (wallDist(w, x, y) <= r) damageOb(w, b.dmg * 2.5, b.owner);
  if (S.wires.length) wireBlast(b.team, b.owner, x, y, z, r);
  for (const d of M.drums) if (d.alive && Math.hypot(d.x - x, d.y - y) <= r + 0.4) hitDrum(d, b.dmg * 2, b.owner, b.g);
}
