'use strict';
// 1フレームに1回：切りかえなど押した瞬間の操作。ポーズ・一覧・作戦図・拡大・観戦の切りかえはこの端末だけ、試合を変える所は actionsFrom
//  オンラインの参加者は actionsFrom を呼ばず、押したキーをホストへ送る（09b-netgame.js netKeysOut）
function playerActions(dt) {
  const u = S.player, P = IN.pressed;
  if (P.KeyP || (P.Escape && !IN.locked)) setPause(S.net ? document.getElementById('pause').classList.contains('hide') : !S.paused);   // オンラインは止めずにメニューだけ
  if (P.KeyH) { IN.keysOpen = !IN.keysOpen; keyHint.last = null; }   // 操作のキーの一覧を開く・とじる（ふだんは「H 操作」だけ）
  if (P.KeyM) document.getElementById('radarBox').classList.toggle('big');
  if (P.KeyC || IN.mp[1]) IN.zoom = !IN.zoom;   // C かホイールのクリックで拡大（狙撃銃はスコープ）
  if ((!u || !u.alive) && (P.Tab || P.KeyN)) cycleFollow();
  if (P.KeyL && S.player) followToggle();   // 視線誘導のオン・オフ：戦っていなくても（離脱後・一時停止中も）切りかえられる。この端末のカメラだけ（ホストへは送らない）
  if (u && u.alive && !S.paused && !S.over) {
    if ((P.ShiftLeft || P.ShiftRight) && !IN.touch) { IN.wheelSub = !IN.wheelSub; toast('ホイール：' + (IN.wheelSub ? 'サブ（左手）' : 'メイン（右手）') + 'のギアを切りかえ'); keyHint.last = null; }
    const keys = Object.keys(P).filter(k => P[k] && ACT_KEYS.has(k));
    if (IN.mp[0]) keys.push('Mouse0');
    if (IN.mp[2]) keys.push('Mouse2');
    if (IN.keys.KeyB) {   // 離脱は1秒の長押し
      IN.bailHold += dt;
      if (IN.bailHold > 1) { IN.bailHold = 0; IN.keys.KeyB = false; keys.push('Bail'); }
    } else IN.bailHold = 0;
    const pw = IN.padWheel;   // コントローラーの RB/LB（07h-pad.js）
    const A = { keys, wheel: pw ? pw.dir : IN.wheel || 0, wsub: pw ? pw.side === 's' : !!IN.wheelSub };
    if (S.net === 'guest') { if (typeof netKeysOut === 'function') netKeysOut(A); }
    else actionsFrom(u, A);
  }
  IN.pressed = {}; IN.mp = [false, false, false]; IN.wheel = 0; IN.padWheel = null;
}
// 試合を変える押した瞬間の操作（この端末の自分と、ホストで動かす参加者の両方）。A：{ keys:[コード…（Mouse0・Mouse2・Bail も）], wheel, wsub }
const ACT_KEYS = new Set(['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad7', 'Numpad8',
  'KeyF', 'KeyR', 'KeyT', 'KeyX', 'KeyZ', 'KeyG', 'KeyQ', 'KeyE', 'KeyY', 'KeyU', 'KeyI', 'Space', 'Mouse0', 'Mouse2', 'Bail']);
function actionsFrom(u, A) {
  const P = {}; for (const k of A.keys || []) if (ACT_KEYS.has(k)) P[k] = true;
  const say = r => { if (r) notifyUnit(u, 'toast', r); };
  for (let i = 0; i < 4; i++) {
    if (P['Digit' + (i + 1)] || P['Numpad' + (i + 1)]) say(activate(u, 'm', i));
    if (P['Digit' + (i + 5)] || P['Numpad' + (i + 5)]) say(activate(u, 's', i));
  }
  if (A.wheel) gearWheel(u, A.wsub ? 's' : 'm', A.wheel > 0 ? 1 : -1);
  if (P.KeyF) {   // 構えの切りかえ：替刃は太刀の形、盾剣は盾/剣、障壁は広い/集中
    if (u.has('kaeba')) cycleForm(u);
    else if (u.has('hari')) hariCycle(u);   // 変形刃：刃 ⇔ 伸ばし突き
    else if (u.has('tateken')) { u.tkMode = u.tkMode === 'tate' ? 'ken' : 'tate'; say('盾剣：' + (u.tkMode === 'tate' ? '盾（前を守る・押しのける）' : '剣（斬る・刃で受ける）')); }
    else { u.shMode = u.shMode === 'wide' ? 'focus' : 'wide'; say('障壁：' + (u.shMode === 'wide' ? '広い' : '集中')); }
  }
  if (P.KeyR) { u.preset = (u.preset + 1) % PRESETS.length; say('弾の割り振り：' + PRESETS[u.preset].nm); }
  if (P.KeyT) splitNext(u);
  if (P.KeyX) { if (u.has('kyoku')) curveCycle(u); else say('曲げ方は曲射弾を起動しているときに切りかえられる'); }   // 曲射弾の曲げ方
  if (P.KeyZ) { curveReset(u); u.wireA = null; }
  if (P.KeyG) { S.teams[u.team].rally = { x: u.x, y: u.y, t: S.t + 20 }; opMsg('集合の合図を出した（' + gridName(u.x, u.y) + '）', 'info', undefined, undefined, u.team); }
  // NPC の隊員への指示（04-ai.js giveOrder）：Y この敵をねらえ・U ついて来い・I その場で待て（もう一度で解除）
  if (P.KeyY) say(giveOrder(u, 'focus'));
  if (P.KeyU) say(giveOrder(u, 'follow'));
  if (P.KeyI) say(giveOrder(u, 'hold'));
  if (u.lock && (P.Mouse0 || P.Mouse2 || P.KeyQ || P.KeyE)) lockTap(u);   // 鍔迫り合い：連打で押す
  const [ax, ay] = aimPoint(u);
  if (P.KeyQ) useGear(u, 'm', ax, ay, true);
  if (P.KeyE) useGear(u, 's', ax, ay, true);
  if (P.Space) doJump(u, (u.mvx || u.mvy) ? Math.atan2(u.mvy, u.mvx) : null);   // ジャンプ：移動キーの向きへステップの速さで飛び出す（キーなしは真上）
  if (!u.lock) for (const [b, side] of [['Mouse0', 'm'], ['Mouse2', 's']]) if (P[b] && (u.gear(side) === 'shield' || u.gear(side) === 'kaeba')) useGear(u, side, ax, ay, false);   // 押した瞬間だけ（押しっぱなしでは切りかえ続けない）
  if (P.Bail && !tryBail(u)) say('緊急離脱できない：' + u.bailWhy);
}// この端末の操作（移動はカメラの向きで直したあと）。INP = { mv:[mx,my], fire:[メイン,サブ], guard }
function localInput() {
  const K = IN.keys;
  let fw = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0);
  let st = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
  if (IN.touch && IN.stick.id !== null) { fw = -IN.stick.y; st = IN.stick.x; }
  const pd = IN.pad;   // コントローラー（07h-pad.js）：左スティックを倒しているときはそちら
  if (pd && (pd.mv[0] || pd.mv[1])) { fw = -pd.mv[1]; st = pd.mv[0]; }
  const cy = Math.cos(IN.yaw), sy = Math.sin(IN.yaw);
  let mx = cy * fw - sy * st, my = sy * fw + cy * st;
  const l = Math.hypot(mx, my);
  if (l > 1) { mx /= l; my /= l; }
  // 刃で受ける：G（スマホは「受け」）を押している間だけ。持っているだけでは受けない
  return { mv: [mx, my], fire: [!!(IN.touch ? IN.fireHold : IN.md[0]) || !!(pd && pd.fire), !!(IN.touch ? IN.subHold : IN.md[2]) || !!(pd && pd.sub)],
    guard: !!(IN.touch ? IN.guardHold : K.KeyG) || !!(pd && pd.guard) };
}
// 毎ステップ：移動・向き・押しっぱなしの攻撃（この端末の自分）
function playerControl(u, dt) {
  recoilTick(dt);
  const inp = localInput();
  const asM = assistTarget(u, 'm'), asS = assistTarget(u, 's');
  IN.asNear = !!(asM || asS);
  controlFrom(u, inp, dt, [asM, asS]);
}
// 操作 inp と u.aimIn から動かす（この端末の自分と、ホストで動かす参加者）。as：エイムアシストの点 [メイン, サブ]（参加者はなし）
function controlFrom(u, inp, dt, as) {
  u.mvx = inp.mv[0]; u.mvy = inp.mv[1];
  if (inp.guard && bladeGear(u) && !u.lock) u.guardUntil = S.t + 0.08;
  const [ax, ay] = aimPoint(u);
  u.ang = Math.atan2(ay - u.y, ax - u.x);
  const held = u.isPlayer ? IN.wireHeld : (u.wireHeld || (u.wireHeld = { m: false, s: false }));
  for (const [on, side, asp] of [[inp.fire[0], 'm', as ? as[0] : null], [inp.fire[1], 's', as ? as[1] : null]]) {
    if (u.gear(side) === 'ito') {   // 糸は押した瞬間に1点ずつ置く（押しっぱなしで2点目まで置かない）
      if (on && !held[side]) useGear(u, side, ax, ay, false);
      held[side] = !!on; continue;
    }
    if (!on || u.gear(side) === 'shield' || u.gear(side) === 'kaeba') continue;
    let pt = asp;   // 照準が敵に乗っていれば、その敵を先読み（なければエイムアシストの敵）
    const A = u.aimIn, onE = A && A.unit && typeof A.unit === 'object' ? A.unit : null;
    const ld = onE ? gunLead(u, side, ax, ay, A.h, onE) : asp ? gunLead(u, side, asp[0], asp[1], asp[2], asp.e) : null;
    if (ld) pt = ld;
    u.aimOv = pt; useGear(u, side, pt ? pt[0] : ax, pt ? pt[1] : ay, false); u.aimOv = null;
  }
}
// ===== 操作：肩ごし視点。マウスで見回し（ポインターロック）、WASDはカメラの向きに対して動く =====
const IN = { keys: {}, pressed: {}, md: [false, false, false], mp: [false, false, false], wireHeld: { m: false, s: false }, touch: false, locked: false, drag: false, dragT: -9,
  yaw: 0, pitch: 0.12, zoom: false, stick: { id: null, ox: 0, oy: 0, x: 0, y: 0 }, look: { id: null, x: 0, y: 0 },
  fireHold: false, subHold: false, bailHold: 0, btnLook: new Map(), phys: new Set() };   // phys：いま押している本物のキー・マウスのボタン（07i-keymap.js が論理キーへ置きかえる）

function look(dx, dy) {
  const k = (R.scope ? V3.cam.fov / 62 * 1.1 : IN.zoom ? 0.4 : 1) * (IN.asNear ? ASSIST.fric : 1);   // スコープ中は画角に合わせて細かく。アシストの近くでは少しねばる
  const p0 = IN.pitch;
  if (!IN.touch) { dx *= IN.sensitivity; dy *= IN.sensitivity; }
  IN.yaw += dx * 0.0026 * k;
  IN.pitch = clamp(IN.pitch + dy * 0.0022 * k, -0.6, 0.8);
  if (typeof FOL !== 'undefined' && FOL.on && FOL.t) { FOL.oy += dx * 0.0026 * k; FOL.op += IN.pitch - p0; }   // 相手を追っている間は、ずらした分をおぼえる（07e-follow.js）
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
// 画面を切り替えた時に、離したキーや指が押しっぱなしにならないようにする。
function clearControls() {
  IN.keys = {}; IN.pressed = {}; IN.wheel = IN.bailHold = 0;
  IN.mp = [false,false,false]; IN.md = [false,false,false];
  IN.drag = IN.fireHold = IN.subHold = IN.guardHold = false; IN.pad = null; IN.padWheel = null; IN.phys.clear();
  IN.btnLook.clear(); IN.look.id = IN.stick.id = null;
  IN.stick.x = IN.stick.y = 0;
  IN.wireHeld.m = IN.wireHeld.s = false;
  const stick = document.querySelector('#tStick i'); if (stick) stick.style.transform = '';
}
function initInput() {
  addEventListener('keydown', e => {
    if (!S || e.target?.matches?.('input,select,textarea') || e.isComposing) return;
    if (e.target?.matches?.('button') && (e.code === 'Space' || e.code === 'Enter') && e.target.offsetWidth) return;
    if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (IN.padOn) { IN.padOn = false; keyHint.last = null; }   // キーボードにさわったら説明をキーボードに
    if (IN.phys.has(e.code)) return;   // 押しっぱなしのくり返し
    kmDown(e.code);   // 割り当てた動作のキーへ（07i-keymap.js）
  });
  addEventListener('keyup', e => kmUp(e.code));
  addEventListener('blur', () => { clearControls(); if (S && !S.net && !S.over && !S.paused && S.player && S.player.alive) setPause(true); });
  const cv = document.getElementById('cv');
  cv.addEventListener('mousedown', e => {
    if (IN.touch) return;
    if (S && S.player && S.player.alive && !S.paused && !S.over && !IN.locked) { requestLock(); return; }
    if (!IN.locked) { IN.drag = true; IN.dragT = S ? S.t : 0; }
  });
  document.addEventListener('mousedown', e => { if (IN.locked) { if (e.button > 2) e.preventDefault(); kmDown('Mouse' + e.button); } });   // マウスのボタンも割り当てどおりに（07i-keymap.js）
  addEventListener('mouseup', e => { if (IN.locked && e.button > 2) e.preventDefault(); if (IN.phys.has('Mouse' + e.button)) kmUp('Mouse' + e.button); IN.drag = false; });
  document.addEventListener('mousemove', e => {
    if (IN.padOn && Math.abs(e.movementX) + Math.abs(e.movementY) > 6) { IN.padOn = false; keyHint.last = null; }   // マウスを大きく動かしたらマウスの操作に
    if (IN.locked) look(e.movementX, e.movementY);
    else if (IN.drag) { look(e.movementX, e.movementY); if (S) IN.dragT = S.t; }
  });
  document.addEventListener('pointerlockchange', () => {
    IN.locked = document.pointerLockElement === cv;
    document.getElementById('lockHint').classList.toggle('hide', IN.locked || !S || !S.player || !S.player.alive || IN.touch);
    if (!IN.locked) { IN.md = [false, false, false]; if (S && !S.net && S.player && S.player.alive && !S.over && !S.paused) setPause(true); }
  });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('contextmenu', e => { if (IN.locked) e.preventDefault(); });
  // ホイール：回すとギアを順に切りかえ。切りかえる手は Shift を押すたびにメイン⇔サブ（IN.wheelSub、枠の左の「メイン/サブ」が琥珀色になる）。
  // 拡大・スコープはホイールのクリック（中ボタン）
  cv.addEventListener('wheel', e => {
    e.preventDefault(); if (IN.touch || !e.deltaY) return;
    const now = performance.now(); if (now - (IN.wheelT || 0) < 110) return;   // 1回のカチッで1つだけ進む（タッチパッドの細かい回転は間引く）
    IN.wheelT = now; IN.wheel = e.deltaY > 0 ? 1 : -1;
  }, { passive: false });
  document.addEventListener('mousedown', e => { if (e.button === 1 && (IN.locked || e.target === cv)) e.preventDefault(); });   // 中ボタンの自動スクロールを止める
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
  notifyUnit(u, 'toast', k === 1 ? '弾の分割：なし' : `弾の分割：${k}つに割る（数×${k}・1つの威力 ${Math.round(splitDmg(k) * 100)}%）`);
}
function requestLock() {
  if (!IN.touch && !IN.padOn && R.cv.requestPointerLock && !IN.locked) {   // コントローラーで遊んでいる間はマウスを捕まえない
    const retry = () => {
      if (S?.player?.alive && !IN.locked && !S.paused && !S.over) document.getElementById('lockHint').classList.remove('hide');
    };
    try { R.cv.requestPointerLock()?.catch(retry); } catch (_) { retry(); }
  }
}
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
  if (k === 'guard') IN.guardHold = down;   // 刃で受ける（押している間）
  if (k === 'zoom' && down) IN.zoom = !IN.zoom;
  if (k === 'split' && down && S && S.player && S.player.alive) { if (S.net === 'guest') IN.pressed.KeyT = true; else splitNext(S.player); }
  if (!down) return;
  if (k === 'pause') setPause(true);
  if (k === 'optm') IN.pressed.KeyQ = true;
  if (k === 'follow' && S && S.player) followToggle();   // 視線誘導のオン・オフ（この端末だけ、いつでも）
  if (k === 'jump') IN.pressed.Space = true;
  if (k === 'route') IN.pressed.KeyX = true;
  if (k === 'stance') IN.pressed.KeyF = true;
  if (k === 'order') ordPopShow(document.getElementById('ordPop').classList.contains('hide'));
}
// スマホの「指示」の札：押すとキー（Y・U・I）として次のコマで actionsFrom へ（参加者はホストへ送られる）
const ORD_KEY = { focus: 'KeyY', follow: 'KeyU', hold: 'KeyI' };
function ordPopShow(on) {
  const el = document.getElementById('ordPop'); if (!el) return;
  clearTimeout(ordPopShow.tm);
  if (!on) { el.classList.add('hide'); return; }
  const om = S && S.player && S.teams[S.player.team].ordMove;
  el.querySelectorAll('button').forEach(b => b.classList.toggle('on', !!(om && om.k === b.dataset.o)));
  el.classList.remove('hide'); ordPopShow.tm = setTimeout(() => el.classList.add('hide'), 4000);
}
document.querySelectorAll('#ordPop button').forEach(b => b.addEventListener('touchstart', e => {
  e.preventDefault(); IN.pressed[ORD_KEY[b.dataset.o]] = true; ordPopShow(false);
}, { passive: false }));
document.querySelectorAll('#ordPop button').forEach(b => b.addEventListener('click', () => { IN.pressed[ORD_KEY[b.dataset.o]] = true; ordPopShow(false); }));

// この端末の自分のギアを替える（スマホの「ギア」の帯・HUD の枠から）。参加者は数字キーとしてホストへ送る（手元はホストの ru で変わる）
function pickGear(u, side, i) {
  if (S && S.net === 'guest') { IN.pressed['Digit' + (i + (side === 'm' ? 1 : 5))] = true; return ''; }
  return activate(u, side, i);
}
// ホイールでギアを順に：その手の空いていない枠を dir（1 下へ・-1 上へ）の向きにまわり、起動できた所で止まる（起動中のものは切らない）
function gearWheel(u, side, dir) {
  const cur = u.act[side];
  let why = '';
  for (let k = 1; k <= 4; k++) {
    const i = cur < 0 ? (dir > 0 ? k - 1 : 4 - k) : (cur + dir * k + 8) % 4;
    if (i === cur || !u.slots[side][i]) continue;
    const r = activate(u, side, i);
    if (!r) return;
    why = why || r;
  }
  if (why) notifyUnit(u, 'toast', why);
}
// この端末の自分の照準を、画面の R.aim・R.aimRay・IN から u.aimIn へ写す（戦闘の計算は u.aimIn を読む。02-unit.js aimOf）
//  カメラの線 ray は、その隊員をカメラが追っているときだけ（確認用の視点のときは体の中心から撃つ）
function syncAimIn(u) {
  if (!u || !u.isPlayer || !R.aim) return;
  const a = R.aim;
  u.aimIn = { x: a.x, y: a.z, h: a.h, d: a.d, unit: a.unit || null, solid: !!a.solid, vx: a.vx, vz: a.vz,
    ray: R.follow === u ? R.aimRay || null : null, yaw: IN.yaw, pitch: IN.pitch, scope: !!R.scope };   // scope：スコープをのぞいている（狙撃銃は照準の所へぶれずに飛ぶ）
}
function aimPoint(u) {
  if (u.isPlayer) syncAimIn(u);
  const A = u.aimIn, d = Math.hypot(A.x - u.x, A.y - u.y);
  // 近すぎる所（足もとの地面など）はまっすぐ前へ。ただし照準が敵に乗っていれば、近くてもその点へ（カメラは肩の横なので、まっすぐ前だと照準から0.85mずれる）
  if (d < 3 && !(A.unit && d > 0.3)) return [u.x + Math.cos(A.yaw) * 20, u.y + Math.sin(A.yaw) * 20];
  return [A.x, A.y];
}
// ===== エイムアシスト（少しだけ）：狙撃銃をのぞく銃（type 'gun'。擲弾銃は山なりなのでなし）だけ =====
// 照準の向きから ang rad（近いときは横 lat m ぶん）以内に見えている敵の胸があれば、撃つ向きを pull だけその胸へ寄せる。
// 照準がすでに敵の体に乗っているときは何もしない。近くにいる間は見回しが fric 倍にねばる
// 2026-12-15 にせまく：胸のまん中から横 lat 0.38m（胴のはしから約0.12m外）までで、遠くでも広がらない（ang は下限だけ）。
//  前は ang 0.035・lat 0.5・pull 0.5 で、40m 先では横 1.4m 外れていても寄せていた
// 2026-12-20 に少し強く（前は ang 0.006・lat 0.38・maxAng 0.08・pull 0.45・fric 0.85）→ lat 0.6・pull 0.65・fric 0.75 は「強すぎ」で、そのまん中に：
//  横 0.48m・寄せ方 0.55・ねばり 0.8 → 同じ日に「やっぱもう少し強く」で、その間と「強すぎ」の間に：
//  横 0.54m（胴のはしから約0.28m外）まで・寄せ方 0.6・ねばり 0.78
const ASSIST = { ang: 0.009, lat: 0.54, maxAng: 0.095, pull: 0.6, fric: 0.78 };
const ASV = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
// スマホは TCH.assist：0 切・1 ふつう（PCと同じ）・2 強め（範囲と寄せ方が約1.5倍、射手の直射弾・炸裂弾にも弱めに）
function assistTarget(u, side) {
  const g = u.gear(side), D = g && GEARS[g], lv = (IN.touch || IN.padOn) && typeof TCH !== 'undefined' ? TCH.assist : 1;   // スマホとコントローラーは「エイムアシスト」の設定（ふだん 強め）
  const shoot = lv === 2 && D && D.type === 'shoot' && (D.sub === 'straight' || D.sub === 'blast');
  if (!D || !lv || !((D.type === 'gun' && D.sub !== 'lob') || shoot) || !u.canUse(side, g) || !R.aim || R.aim.unit || !ASV || !V3.cam) return null;
  const big = lv === 2 ? 1.5 : 1, A = { ang: ASSIST.ang * big, lat: ASSIST.lat * big, maxAng: ASSIST.maxAng * big, pull: shoot ? 0.38 : lv === 2 ? 0.8 : ASSIST.pull };
  const c = V3.cam.position, f = V3.cam.getWorldDirection(ASV);
  let best = null, ba = Infinity;
  for (const e of S.units) {
    if (!e.alive || e.team === u.team || !visibleTo(u.team, e)) continue;
    if (e.under) continue;
    let ex, ey, ez;
    if (e.mon) { const P = monAimPt(e, u); ex = P.x; ey = P.y; ez = P.z; }   // 敵性体：見えていれば目、でなければ胴（05c-monster.js）
    else {
      const tb = hitShape(e).boxes[1], fc = (tb[1] + tb[2]) / 2;   // 胸のまん中（走って前へ傾いた分も）
      ex = e.x + Math.cos(e.ang) * fc; ey = e.y + Math.sin(e.ang) * fc; ez = bodyBase(e) + 1.25;
    }
    const dx = ex - c.x, dy = ez - c.y, dz = ey - c.z, d = Math.hypot(dx, dy, dz);
    if (d < 1 || Math.hypot(e.x - u.x, e.y - u.y) > D.rng) continue;
    const a = Math.acos(clamp((dx * f.x + dy * f.y + dz * f.z) / d, -1, 1)), lim = Math.min(A.maxAng, Math.max(A.ang, A.lat / d));
    if (a < lim && a < ba && rayFree(u.x, u.y, e.x, e.y, u.z + 1.4, ez)) { ba = a; best = { d, dx, dy, dz, e }; }
  }
  if (!best) return null;
  const p = A.pull, { d } = best;
  let nx = f.x * (1 - p) + best.dx / d * p, ny = f.y * (1 - p) + best.dy / d * p, nz = f.z * (1 - p) + best.dz / d * p;
  const l = Math.hypot(nx, ny, nz) || 1;
  const out = [c.x + nx / l * d, c.z + nz / l * d, c.y + ny / l * d];   // ゲームの x, y と高さ
  out.e = best.e; return out;
}
// ===== 銃の先読み：照準（またはエイムアシスト）が乗っている敵が動いていたら、弾が届くまでに進む分だけ先を撃つ =====
//  「体に照準を合わせて撃てば当たる」ようにする。銃（擲弾銃をのぞく）と狙撃銃だけ。?nolead=1 で切る
function gunLead(u, side, tx, ty, tz, e) {
  const g = u.gear(side), D = g && GEARS[g];
  if (!e || !e.alive || !D || !D.spd || D.sub === 'lob' || !(D.type === 'gun' || D.type === 'snipe') || Q.get('nolead')) return null;
  if (D.type === 'snipe' && u.aimIn && u.aimIn.scope) return null;   // スコープでは先読みしない：のぞいて狙った所へそのまま飛ばす（先は自分で読む）
  const vx = e.dash ? e.dash.vx : e.vx || 0, vy = e.dash ? e.dash.vy : e.vy || 0;
  if (Math.hypot(vx, vy) < 0.5) return null;
  const t = Math.hypot(tx - u.x, ty - u.y) / D.spd;
  if (t > 1.2) return null;
  return [tx + vx * t, ty + vy * t, tz + (e.air ? (e.vz || 0) * t : 0)];
}
function cycleFollow() {
  const list = S.units.filter(u => u.alive && (S.omni || u.team === S.viewTeam));
  if (!list.length) return;
  R.auto = false; R.skipBail = true;   // 自分の離脱の見送りもやめる
  const i = list.indexOf(R.follow);
  R.follow = list[(i + 1) % list.length];
}
