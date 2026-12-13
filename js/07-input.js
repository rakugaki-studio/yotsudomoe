'use strict';
// ===== 操作：肩ごし視点。マウスで見回し（ポインターロック）、WASDはカメラの向きに対して動く =====
const IN = { keys: {}, pressed: {}, md: [false, false, false], mp: [false, false, false], touch: false, locked: false, drag: false, dragT: -9,
  yaw: 0, pitch: 0.12, zoom: false, stick: { id: null, ox: 0, oy: 0, x: 0, y: 0 }, look: { id: null, x: 0, y: 0 },
  fireHold: false, subHold: false, bailHold: 0, btnLook: new Map() };

function look(dx, dy) {
  const k = (R.scope ? V3.cam.fov / 62 * 1.1 : IN.zoom ? 0.4 : 1) * (IN.asNear ? ASSIST.fric : 1);   // スコープ中は画角に合わせて細かく。アシストの近くでは少しねばる
  IN.yaw += dx * 0.0026 * k;
  IN.pitch = clamp(IN.pitch + dy * 0.0022 * k, -0.6, 0.8);
}
// 狙撃銃の反動：照準を k ラジアンはね上げ、左右にも少しぶれる。0.12秒たってから 45% だけ自然にもどる
function recoilKick(k) {
  IN.pitch = clamp(IN.pitch - k, -0.6, 0.8);
  IN.yaw += (Math.random() - 0.5) * k * 0.7;
  IN.recoil = (IN.recoil || 0) + k * 0.45; IN.recoilT = performance.now() + 120;
}
function recoilTick(dt) {
  if (!(IN.recoil > 0) || performance.now() < IN.recoilT) return;
  const r = Math.min(IN.recoil, IN.recoil * Math.min(1, dt * 6) + 0.002);
  IN.pitch = clamp(IN.pitch + r, -0.6, 0.8); IN.recoil -= r;
}
function initInput() {
  addEventListener('keydown', e => {
    if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!IN.keys[e.code]) IN.pressed[e.code] = true;
    IN.keys[e.code] = true;
  });
  addEventListener('keyup', e => { IN.keys[e.code] = false; });
  addEventListener('blur', () => { IN.keys = {}; IN.md = [false, false, false]; if (S && !S.over && S.player && S.player.alive) setPause(true); });
  const cv = document.getElementById('cv');
  cv.addEventListener('mousedown', e => {
    if (IN.touch) return;
    if (S && S.player && S.player.alive && !S.paused && !S.over && !IN.locked) { requestLock(); return; }
    if (!IN.locked) { IN.drag = true; IN.dragT = S ? S.t : 0; }
  });
  document.addEventListener('mousedown', e => { if (IN.locked) { IN.md[e.button] = true; IN.mp[e.button] = true; } });
  addEventListener('mouseup', e => { IN.md[e.button] = false; IN.drag = false; });
  document.addEventListener('mousemove', e => {
    if (IN.locked) look(e.movementX, e.movementY);
    else if (IN.drag) { look(e.movementX, e.movementY); if (S) IN.dragT = S.t; }
  });
  document.addEventListener('pointerlockchange', () => {
    IN.locked = document.pointerLockElement === cv;
    document.getElementById('lockHint').classList.toggle('hide', IN.locked || !S || !S.player || !S.player.alive || IN.touch);
    if (!IN.locked) { IN.md = [false, false, false]; if (S && S.player && S.player.alive && !S.over && !S.paused) setPause(true); }
  });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('contextmenu', e => { if (IN.locked) e.preventDefault(); });
  cv.addEventListener('wheel', e => { e.preventDefault(); IN.zoom = e.deltaY < 0; }, { passive: false });
  // タッチ
  cv.addEventListener('touchstart', touchStart, { passive: false });
  cv.addEventListener('touchmove', touchMove, { passive: false });
  cv.addEventListener('touchend', touchEnd, { passive: false });
  cv.addEventListener('touchcancel', touchEnd, { passive: false });
  document.querySelectorAll('#touchUi button').forEach(b => {
    const t = b.dataset.t, aim = t === 'fire' || t === 'sub';   // 撃つ・サブは押した指を滑らせると視点も動く
    b.addEventListener('touchstart', e => {
      e.preventDefault(); if (tchEditing()) return;
      for (const c of e.changedTouches) { if (aim) IN.btnLook.set(c.identifier, { x: c.clientX, y: c.clientY, t: performance.now() }); if (t === 'gear') gswStart(c); }
      touchBtn(t, true);
    }, { passive: false });
    const end = e => {
      e.preventDefault();
      for (const c of e.changedTouches) { IN.btnLook.delete(c.identifier); if (t === 'gear' && !tchEditing()) gswEnd(c); }
      if (!tchEditing()) touchBtn(t, false);
    };
    b.addEventListener('touchend', end, { passive: false });
    b.addEventListener('touchcancel', end, { passive: false });
  });
  document.addEventListener('touchmove', e => {
    if (!IN.btnLook.size) return;
    for (const c of e.changedTouches) {
      const p = IN.btnLook.get(c.identifier); if (!p) continue;
      const now = performance.now(); touchLook(c.clientX - p.x, c.clientY - p.y, now - p.t);
      p.x = c.clientX; p.y = c.clientY; p.t = now;
    }
  }, { passive: false });
}
// 弾の分割を切りかえる（1→2→3→4→1）
function splitNext(u) {
  u.split = ((u.split || 0) + 1) % SPLITS.length;
  const k = SPLITS[u.split];
  toast(k === 1 ? '弾の分割：なし' : `弾の分割：${k}つに割る（数×${k}・1つの威力 ${Math.round(splitDmg(k) * 100)}%）`);
}
function requestLock() { if (!IN.touch && R.cv.requestPointerLock) R.cv.requestPointerLock(); }
function enableTouch() {
  if (IN.touch) return;
  IN.touch = true;
  document.getElementById('touchUi').classList.remove('hide');
  document.getElementById('lockHint').classList.add('hide');
  document.body.classList.add('touch');
  if (typeof touchVis === 'function' && S && S.player) touchVis(S.player);
  tchApplyLayout();
}
function touchStart(e) {
  e.preventDefault(); enableTouch();
  if (tchEditing()) return;
  const now = performance.now();
  for (const t of e.changedTouches) {
    if (t.clientX < R.W / 2 && IN.stick.id === null) IN.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0, restT: now, fl: false };
    else if (IN.look.id === null) IN.look = { id: t.identifier, x: t.clientX, y: t.clientY, t: now };
  }
}
function touchMove(e) {
  e.preventDefault();
  if (tchEditing()) return;
  const now = performance.now();
  for (const t of e.changedTouches) {
    if (t.identifier === IN.stick.id) {
      const st = IN.stick, dx = t.clientX - st.ox, dy = t.clientY - st.oy, l = Math.hypot(dx, dy), k = l > 50 ? 50 / l : 1;
      st.x = dx * k / 50; st.y = dy * k / 50;
      // ステップ：まん中ふきんから 0.14秒以内に端まで弾く（一度出したら、まん中にもどすまで次は出ない）
      if (l < 14) { st.restT = now; st.fl = false; }
      else if (TCH.flick && !st.fl && l >= 46 && now - st.restT < 140) { st.fl = true; IN.pressed.ShiftLeft = true; }
    }
    if (t.identifier === IN.look.id) { touchLook(t.clientX - IN.look.x, t.clientY - IN.look.y, now - IN.look.t); IN.look.x = t.clientX; IN.look.y = t.clientY; IN.look.t = now; }
  }
  const s = document.querySelector('#tStick i');
  if (s) s.style.transform = `translate(${IN.stick.x * 34}px,${IN.stick.y * 34}px)`;
}
function touchEnd(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === IN.stick.id) { IN.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }; const s = document.querySelector('#tStick i'); if (s) s.style.transform = ''; }
    if (t.identifier === IN.look.id) IN.look = { id: null, x: 0, y: 0 };
  }
}
function touchBtn(k, down) {
  if (k === 'fire') { IN.fireHold = down; if (down) IN.mp[0] = true; }
  if (k === 'sub') { IN.subHold = down; if (down) IN.mp[2] = true; }
  if (k === 'bail') IN.keys.KeyB = down;
  if (k === 'zoom' && down) IN.zoom = !IN.zoom;
  if (k === 'split' && down && S && S.player && S.player.alive) splitNext(S.player);
  if (!down) return;
  if (k === 'pause') setPause(true);
  if (k === 'optm') IN.pressed.KeyQ = true;
  if (k === 'step') IN.pressed.ShiftLeft = true;
  if (k === 'jump') IN.pressed.Space = true;
  if (k === 'route') IN.pressed.KeyX = true;
  if (k === 'stance') IN.pressed.KeyF = true;
}

// 1フレームに1回：切りかえなど押した瞬間の操作
function playerActions(dt) {
  const u = S.player, P = IN.pressed;
  if (P.KeyP || (P.Escape && !IN.locked)) setPause(!S.paused);
  if (P.KeyH) { IN.keysOpen = !IN.keysOpen; keyHint.last = null; }   // 操作のキーの一覧を開く・とじる（ふだんは「H 操作」だけ）
  if (P.KeyM) document.getElementById('radarBox').classList.toggle('big');
  if (P.KeyC) IN.zoom = !IN.zoom;
  if ((!u || !u.alive) && (P.Tab || P.KeyN)) cycleFollow();
  if (u && u.alive && !S.paused && !S.over) {
    for (let i = 0; i < 4; i++) {
      if (P['Digit' + (i + 1)] || P['Numpad' + (i + 1)]) { const r = activate(u, 'm', i); if (r) toast(r); }
      if (P['Digit' + (i + 5)] || P['Numpad' + (i + 5)]) { const r = activate(u, 's', i); if (r) toast(r); }
    }
    if (P.KeyF) {   // 構えの切りかえ：盾剣は盾/剣、障壁は広い/集中
      if (u.has('tateken')) { u.tkMode = u.tkMode === 'tate' ? 'ken' : 'tate'; toast('盾剣：' + (u.tkMode === 'tate' ? '盾（前を守る・押しのける）' : '剣（斬る・刃で受ける）')); }
      else { u.shMode = u.shMode === 'wide' ? 'focus' : 'wide'; toast('障壁：' + (u.shMode === 'wide' ? '広い' : '集中')); }
    }
    if (P.KeyR) { u.preset = (u.preset + 1) % PRESETS.length; toast('弾の割り振り：' + PRESETS[u.preset].nm); }
    if (P.KeyT) splitNext(u);
    if (P.KeyX) { if (u.has('kyoku')) curveCycle(u); else toast('曲げ方は曲射弾を起動しているときに切りかえられる'); }   // 曲射弾の曲げ方
    if (P.KeyZ) curveReset(u);
    if (P.KeyG) { S.teams[u.team].rally = { x: u.x, y: u.y, t: S.t + 20 }; opMsg('集合の合図を出した（' + gridName(u.x, u.y) + '）', 'info'); }
    const [ax, ay] = aimPoint(u);
    if (P.KeyQ) useGear(u, 'm', ax, ay, true);
    if (P.KeyE) useGear(u, 's', ax, ay, true);
    if (P.Space) doJump(u, (u.mvx || u.mvy) ? Math.atan2(u.mvy, u.mvx) : null);   // ジャンプ（空中でも続けて）
    if ((P.ShiftLeft || P.ShiftRight) && u.cd.dash <= 0 && u.weights < 3) {   // ステップ：エーテルは減らない（1秒に1回）
      const a = (u.mvx || u.mvy) ? Math.atan2(u.mvy, u.mvx) : u.ang;
      setCd(u, 'dash', 1); startDash(u, a, 7, 0.2);
    }
    for (const [b, side] of [[0, 'm'], [2, 's']]) if (IN.mp[b] && u.gear(side) === 'shield') useGear(u, side, ax, ay, false);
    if (IN.keys.KeyB) {
      IN.bailHold += dt;
      if (IN.bailHold > 1) {
        IN.bailHold = 0; IN.keys.KeyB = false;
        if (!tryBail(u)) toast('半径' + C.BAIL_LOCK + 'm以内に敵がいるので緊急離脱できない');
      }
    } else IN.bailHold = 0;
  }
  IN.pressed = {}; IN.mp = [false, false, false];
}
function aimPoint(u) {
  const d = Math.hypot(R.aim.x - u.x, R.aim.z - u.y);
  // 近すぎる所（足もとの地面など）はまっすぐ前へ。ただし照準が敵に乗っていれば、近くてもその点へ（カメラは肩の横なので、まっすぐ前だと照準から0.85mずれる）
  if (d < 3 && !(R.aim.unit && d > 0.3)) return [u.x + Math.cos(IN.yaw) * 20, u.y + Math.sin(IN.yaw) * 20];
  return [R.aim.x, R.aim.z];
}
// 毎ステップ：移動・向き・押しっぱなしの攻撃
function playerControl(u, dt) {
  const K = IN.keys;
  recoilTick(dt);
  let fw = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0);
  let st = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
  if (IN.touch && IN.stick.id !== null) { fw = -IN.stick.y; st = IN.stick.x; }
  const cy = Math.cos(IN.yaw), sy = Math.sin(IN.yaw);
  let mx = cy * fw - sy * st, my = sy * fw + cy * st;
  const l = Math.hypot(mx, my);
  if (l > 1) { mx /= l; my /= l; }
  u.mvx = mx; u.mvy = my;
  const [ax, ay] = aimPoint(u);
  u.ang = Math.atan2(ay - u.y, ax - u.x);
  const fireM = IN.touch ? IN.fireHold : IN.md[0];
  const fireS = IN.touch ? IN.subHold : IN.md[2];
  const asM = assistTarget(u, 'm'), asS = assistTarget(u, 's');
  IN.asNear = !!(asM || asS);
  for (const [on, side, as] of [[fireM, 'm', asM], [fireS, 's', asS]]) {
    if (!on || u.gear(side) === 'shield') continue;
    u.aimOv = as; useGear(u, side, as ? as[0] : ax, as ? as[1] : ay, false); u.aimOv = null;
  }
}
// ===== エイムアシスト（少しだけ）：狙撃銃をのぞく銃（type 'gun'。擲弾銃は山なりなのでなし）だけ =====
// 照準の向きから ang rad（近いときは横 lat m ぶん）以内に見えている敵の胸があれば、撃つ向きを pull だけその胸へ寄せる。
// 照準がすでに敵の体に乗っているときは何もしない。近くにいる間は見回しが fric 倍にねばる
const ASSIST = { ang: 0.035, lat: 0.5, maxAng: 0.08, pull: 0.5, fric: 0.8 };
const ASV = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
// スマホは TCH.assist：0 切・1 ふつう（PCと同じ）・2 強め（範囲と寄せ方が約1.5倍、射手の直射弾・炸裂弾にも弱めに）
function assistTarget(u, side) {
  const g = u.gear(side), D = g && GEARS[g], lv = IN.touch && typeof TCH !== 'undefined' ? TCH.assist : 1;
  const shoot = lv === 2 && D && D.type === 'shoot' && (D.sub === 'straight' || D.sub === 'blast');
  if (!D || !lv || !((D.type === 'gun' && D.sub !== 'lob') || shoot) || !u.canUse(side, g) || !R.aim || R.aim.unit || !ASV || !V3.cam) return null;
  const big = lv === 2 ? 1.5 : 1, A = { ang: ASSIST.ang * big, lat: ASSIST.lat * big, maxAng: ASSIST.maxAng * big, pull: shoot ? 0.3 : lv === 2 ? 0.7 : ASSIST.pull };
  const c = V3.cam.position, f = V3.cam.getWorldDirection(ASV);
  let best = null, ba = Infinity;
  for (const e of S.units) {
    if (!e.alive || e.team === u.team || !visibleTo(u.team, e)) continue;
    const ez = bodyBase(e) + 1.25, dx = e.x - c.x, dy = ez - c.y, dz = e.y - c.z, d = Math.hypot(dx, dy, dz);
    if (d < 1 || Math.hypot(e.x - u.x, e.y - u.y) > D.rng) continue;
    const a = Math.acos(clamp((dx * f.x + dy * f.y + dz * f.z) / d, -1, 1)), lim = Math.min(A.maxAng, Math.max(A.ang, A.lat / d));
    if (a < lim && a < ba && rayFree(u.x, u.y, e.x, e.y, u.z + 1.4, ez)) { ba = a; best = { d, dx, dy, dz }; }
  }
  if (!best) return null;
  const p = A.pull, { d } = best;
  let nx = f.x * (1 - p) + best.dx / d * p, ny = f.y * (1 - p) + best.dy / d * p, nz = f.z * (1 - p) + best.dz / d * p;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [c.x + nx / l * d, c.z + nz / l * d, c.y + ny / l * d];   // ゲームの x, y と高さ
}
function cycleFollow() {
  const list = S.units.filter(u => u.alive && (S.omni || u.team === S.viewTeam));
  if (!list.length) return;
  R.auto = false; R.skipBail = true;   // 自分の離脱の見送りもやめる
  const i = list.indexOf(R.follow);
  R.follow = list[(i + 1) % list.length];
}
