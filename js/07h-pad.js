'use strict';
// ===== コントローラー（ゲームパッド）=====（2026-12-21 ユーザー「コントローラー対応にして」）
//  ブラウザの Gamepad API（標準の並び：Xbox・PlayStation・Switch Pro など）。毎コマ frameBody の始めに padTick で読む。
//  試合中：左スティック 移動・右スティック 見回す（ゆっくり倒すと細かく、倒しきったままだと少しずつ速く）
//    RT/R2 メイン（右手）・LT/L2 サブ（左手）・A/× ジャンプ・B/○ 構え・X/□ メインの技・Y/△ サブの技
//    RB/R1 メインのギアを次へ・LB/L1 サブのギアを次へ（LB を押したまま十字キーで NPC への指示：上 ねらえ・左 ついて来い・下 待て・右 集合）
//    十字キー 上 分割・右 割り振り・左 曲げ方・下（押している間）刃で受ける
//    L3 視線誘導・R3 拡大/スコープ・View/Share 作戦図（1秒長押しで緊急離脱）・Menu/Options 一時停止
//    離脱したあと・観戦：A か RB で次の隊員
//  メニュー（タイトル・一時停止・結果など .screen が出ているとき）：十字キー/左スティックで選ぶ・A で決定・B でもどる・右スティックでスクロール
//  キーボードやマウスにさわると、表示はキーボードの説明にもどる（IN.padOn）。?nopad=1 で切る
const PAD = { on: false, idx: -1, prev: [], held: {}, t0: {}, lbCombo: false, sony: false, look: 0, rep: { dir: '', next: 0 }, focus: null, rumbleT: 0, name: '' };
const PAD_DZ = 0.16;   // スティックの遊び
const PB = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
// ボタンの呼び名（PlayStation の形なら ×○□△ L1 R1）
function padName(k) {
  const x = { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', VIEW: 'View', MENU: 'Menu', L3: 'L3', R3: 'R3', LS: '左スティック', RS: '右スティック', DPAD: '十字キー', UP: '十字↑', DOWN: '十字↓', LEFT: '十字←', RIGHT: '十字→' };
  const p = { A: '×', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', VIEW: 'Share', MENU: 'Options' };
  return (PAD.sony && p[k]) || x[k] || k;
}
const padStick = (x, y) => {   // 丸い遊び＋ゆるやかな曲線（ゆっくり倒すと細かい）
  const l = Math.hypot(x, y); if (l < PAD_DZ) return [0, 0];
  const m = Math.min(1, (l - PAD_DZ) / (1 - PAD_DZ - 0.04)), k = m * m * 0.6 + m * 0.4;
  return [x / l * k, y / l * k];
};
function padGet() {
  if (PAD.blocked || !navigator.getGamepads || (typeof Q !== 'undefined' && Q.get('nopad'))) return null;
  let list;
  try { list = navigator.getGamepads(); } catch (_) { PAD.blocked = true; return null; }   // 枠（iframe）の中でゆるされていないと例外になる：毎コマこけてゲームが止まっていた
  if (PAD.idx >= 0 && list[PAD.idx] && list[PAD.idx].connected) return list[PAD.idx];
  for (const g of list) if (g && g.connected && g.buttons.length >= 12) { PAD.idx = g.index; return g; }
  return null;
}
// 毎コマ（frameBody の始め）
function padTick(dt) {
  const g = padGet(); if (!g) { if (PAD.idx >= 0) padLost(); return; }
  // PlayStation かどうか：DualShock 4 は「Wireless Controller (… 054c …)」。Xbox は「Xbox Wireless Controller」なので頭だけ見る
  if (PAD.name !== g.id) { PAD.name = g.id; PAD.sony = /054c|playstation|dualsense|dualshock|^wireless controller/i.test(g.id); PAD.prev = []; padNote(); }
  const b = g.buttons.map((x, i) => i === PB.LT || i === PB.RT ? x.value > (PAD.prev[i] ? 0.25 : 0.45) : x.pressed);   // 引き金は少しの遊びと戻りの幅
  const ax = g.axes || [];
  const [lx, ly] = padStick(ax[0] || 0, ax[1] || 0), [rx, ry] = padStick(ax[2] || 0, ax[3] || 0);
  const down = i => b[i] && !PAD.prev[i], up = i => !b[i] && PAD.prev[i];
  const any = b.some(Boolean) || lx || ly || rx || ry;
  if (any && !IN.padOn) { IN.padOn = true; keyHint.last = null; padPrompt(); }
  const now = performance.now();
  for (let i = 0; i < b.length; i++) if (down(i)) PAD.t0[i] = now;
  if (typeof kmPadCapture === 'function' && kmPadCapture(b)) { PAD.prev = b; return; }   // キー割り当ての画面でボタンを待っている（07i-keymap.js）
  const menu = padMenuMode();
  if (menu) { padRelease(); padMenu(b, down, lx, ly, rx, ry, dt, now); }
  else { padFocus(null); if (!LOAD.on && !WARP.on && S && !S.sim) padPlay(b, down, up, lx, ly, rx, ry, dt, now); }
  PAD.prev = b;
}
function padLost() {
  PAD.idx = -1; PAD.prev = []; padRelease(); padFocus(null);
  if (IN.padOn) { IN.padOn = false; keyHint.last = null; if (typeof toast === 'function') toast('コントローラーが外れました'); if (S && S.player && S.player.alive && !S.paused && !S.over && !S.net) setPause(true); }
}
function padNote() { if (typeof toast === 'function') toast('コントローラーをつなぎました（' + padName('MENU') + '：一時停止・操作の一覧）'); }
function padPrompt() { const h = document.getElementById('lockHint'); if (h) h.classList.add('hide'); }
// 押しっぱなしの操作をはなす（メニューに入ったとき・外れたとき）
function padRelease() {
  IN.pad = null;
  if (PAD.bailing) { IN.keys.KeyB = false; PAD.bailing = false; }
}
// ---- 試合中 ----
// ボタンは KM.pad の割り当て（07i-keymap.js、初めは上の表のとおり）
function padPlay(b, down, up, lx, ly, rx, ry, dt, now) {
  const P = IN.pressed, u = S.player, alive = !!(u && u.alive), K = KM.pad;
  if (KM.swap) [lx, ly, rx, ry] = [rx, ry, lx, ly];
  if (KM.inv) ry = -ry;
  // 「NPC への指示」のボタン：押したまま十字キーで指示。同じボタンのほかの動作は、十字キーを使わずにはなしたときに起きる
  const mod = K.ordMod >= 0 ? K.ordMod : -1, modHeld = mod >= 0 && !!b[mod];
  if (mod >= 0 && down(mod)) PAD.lbCombo = false;
  const blocked = i => modHeld && i >= PB.UP && i <= PB.RIGHT && i !== mod;   // 指示の間の十字キーは指示だけ
  const ok = i => i != null && i >= 0 && !blocked(i);
  const hit = id => { const i = K[id]; if (!ok(i)) return false; return i === mod ? up(i) && !PAD.lbCombo : down(i); };
  const hold = id => { const i = K[id]; return ok(i) && !!b[i]; };
  IN.pad = { mv: [lx, ly], fire: hold('fire'), sub: hold('sub'), guard: hold('guard') };
  if (ok(K.fire) && down(K.fire)) IN.mp[0] = true;
  if (ok(K.sub) && down(K.sub)) IN.mp[2] = true;
  // 見回す：倒しきって 0.3 秒たつと速くなる
  const mag = Math.hypot(rx, ry);
  PAD.look = mag > 0.9 ? PAD.look + dt : 0;
  const boost = (1 + 0.7 * Math.min(1, Math.max(0, PAD.look - 0.3) / 0.5)) * KM.look;
  if (rx || ry) look(rx * 1000 * dt * boost, ry * 620 * dt * boost);   // 横 約2.6rad/秒・たて 約1.4rad/秒（感度 1）
  if (hit('pause')) { setPause(S.net ? document.getElementById('pause').classList.contains('hide') : !S.paused); return; }
  // 作戦図（短く押す）と緊急離脱（1秒長押し、playerActions の B 長押しと同じ）
  const mp = K.map;
  if (ok(mp) && down(mp) && alive) { IN.keys.KeyB = true; PAD.bailing = true; }
  if (ok(mp) && up(mp)) { if (PAD.bailing) { IN.keys.KeyB = false; PAD.bailing = false; } if (now - (PAD.t0[mp] || 0) < 350 && !(mp === mod && PAD.lbCombo)) P.KeyM = true; }
  if (hit('follow')) P.KeyL = true;
  if (hit('zoom')) IN.zoom = !IN.zoom;
  if (!alive) { if (hit('jump') || hit('nextm')) P.KeyN = true; return; }
  const PK = { jump: 'Space', stance: 'KeyF', optm: 'KeyQ', opts: 'KeyE', split: 'KeyT', preset: 'KeyR', curve: 'KeyX' };
  for (const id in PK) if (hit(id)) P[PK[id]] = true;
  if (hit('nextm')) IN.padWheel = { side: 'm', dir: 1 };
  if (hit('nexts')) IN.padWheel = { side: 's', dir: 1 };
  if (modHeld) {
    const o = down(PB.UP) ? 'KeyY' : down(PB.LEFT) ? 'KeyU' : down(PB.DOWN) ? 'KeyI' : down(PB.RIGHT) ? 'KeyG' : '';
    if (o) { P[o] = true; PAD.lbCombo = true; }
  }
}
// ---- メニュー：画面の上の選べるものを十字キーで ----
function padMenuMode() {
  if (LOAD.on || WARP.on) return false;
  for (const el of document.querySelectorAll('.screen')) if (!el.classList.contains('hide') && el.getClientRects().length) return true;   // position:fixed は offsetParent が null なので箱の有無で見る
  const rn = document.getElementById('rotNote'); if (rn && !rn.classList.contains('hide')) return true;
  return !S;
}
const PAD_SEL = 'button, a[href], input, select, textarea, [data-v], [data-k], [tabindex], .chip';
function padTargets() {
  const out = [], seen = new Set();
  const cand = [...document.querySelectorAll(PAD_SEL)];
  // 指の形のカーソルになる物（onclick を JS でつけた b や div）。カーソルは子にも受けつがれるので、親が指の形でない物だけ
  for (const el of document.querySelectorAll('.screen:not(.hide) *, #rotNote *')) if (!seen.has(el) && getComputedStyle(el).cursor === 'pointer' && !(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer')) cand.push(el);
  for (const el of cand) {
    if (seen.has(el)) continue; seen.add(el);
    if (el.disabled || el.closest('#touchUi, .hide, [hidden]') || (el.tabIndex < 0 && el.hasAttribute('tabindex'))) continue;
    const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
    const cx = clamp(r.left + r.width / 2, 1, innerWidth - 1), cy = clamp(r.top + r.height / 2, 1, innerHeight - 1);
    const top = document.elementFromPoint(cx, cy);
    if (!top || !(top === el || el.contains(top) || top.contains(el))) continue;   // ほかの画面の下にかくれている物はえらばない
    out.push(el);
  }
  return out.filter(o => !out.some(x => x !== o && o.contains(x)));   // 押せる物を中にふくむ入れものは外す（タブの並びなど、中の1つずつをえらぶ）
}
function padFocus(el) {
  if (PAD.focus === el) return;
  if (PAD.focus) PAD.focus.classList.remove('padFocus');
  PAD.focus = el;
  if (el) { el.classList.add('padFocus'); try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) {} }
}
// dir の向きでいちばん近いもの（向きの距離＋横ずれ×2）
function padMove(dir) {
  const T = padTargets(); if (!T.length) return;
  let cur = PAD.focus && T.includes(PAD.focus) ? PAD.focus : null;
  if (!cur) { padFocus(T.find(e => e.classList.contains('main') || e.classList.contains('on')) || T[0]); return; }
  const c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2;
  const [vx, vy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
  let best = null, bs = Infinity;
  for (const e of T) {
    if (e === cur) continue;
    const r = e.getBoundingClientRect();
    const ex = clamp(cx, r.left, r.right), ey = clamp(cy, r.top, r.bottom);   // 相手の箱の中でいちばん近い点
    const dx = (vx ? r.left + r.width / 2 : ex) - cx, dy = (vy ? r.top + r.height / 2 : ey) - cy;
    const along = dx * vx + dy * vy; if (along < 4) continue;
    const side = Math.abs(dx * vy) + Math.abs(dy * vx), s = along + side * 2;
    if (s < bs) { bs = s; best = e; }
  }
  if (best) padFocus(best);
}
function padMenu(b, down, lx, ly, rx, ry, dt, now) {
  // 向き：十字キーか左スティック（押した瞬間に1つ、押したままなら 0.38 秒後から 0.11 秒ごと）
  const dir = b[PB.UP] || ly < -0.5 ? 'up' : b[PB.DOWN] || ly > 0.5 ? 'down' : b[PB.LEFT] || lx < -0.5 ? 'left' : b[PB.RIGHT] || lx > 0.5 ? 'right' : '';
  const R = PAD.rep;
  if (!dir) R.dir = '';
  else if (dir !== R.dir) { R.dir = dir; R.next = now + 380; padDir(dir); }
  else if (now >= R.next) { R.next = now + 110; padDir(dir); }
  if (PAD.focus && !PAD.focus.isConnected) PAD.focus = null;
  if (!PAD.focus && (down(PB.A) || dir)) { if (!dir) padMove('down'); }
  else if (down(PB.A)) padClick(PAD.focus);
  if (down(PB.B)) padBack();
  if (down(PB.MENU)) { const r = document.querySelector('#pause:not(.hide) #pRes'); if (r) r.click(); else padBack(); }
  if (ry) { const sc = padScroller(); if (sc) sc.scrollTop += ry * 900 * dt; }
}
function padDir(dir) {
  const f = PAD.focus;
  if (f && f.matches('input[type=range]') && (dir === 'left' || dir === 'right')) {   // つまみは左右で動かす
    const st = +f.step || 1; f.value = +f.value + (dir === 'right' ? st : -st);
    f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); return;
  }
  if (f && f.tagName === 'SELECT' && (dir === 'left' || dir === 'right')) {
    f.selectedIndex = clamp(f.selectedIndex + (dir === 'right' ? 1 : -1), 0, f.options.length - 1); f.dispatchEvent(new Event('change', { bubbles: true })); return;
  }
  padMove(dir);
}
function padClick(el) {
  if (!el) return;
  if (el.matches('input[type=checkbox],input[type=radio]')) { el.click(); return; }
  if (el.matches('input[type=text],input:not([type]),textarea')) { el.focus(); return; }
  el.click();
}
// もどる：いちばん上の画面の「もどる・とじる・つづける」など
function padBack() {
  const T = padTargets();
  const re = /^(もどる|戻る|とじる|閉じる|つづける|キャンセル|やめる)/;
  const pick = L => L.find(e => e.id === 'pRes') || L.find(e => !e.classList.contains('kmK') && (re.test((e.textContent || '').trim()) || /close|back/i.test(String(e.className) + ' ' + e.id)));
  let el = pick(T);
  if (!el) {   // 画面の外へスクロールしている「もどる」：いちばん上に出ている画面（z-index の大きい順）の中から
    const scr = [...document.querySelectorAll('.screen:not(.hide)')].filter(s => s.getClientRects().length).sort((a, b) => (+getComputedStyle(b).zIndex || 0) - (+getComputedStyle(a).zIndex || 0))[0];
    if (scr) el = pick([...scr.querySelectorAll('button')]);
  }
  if (el) padClick(el);
}
function padScroller() {
  let e = PAD.focus;
  while (e && e !== document.body) { const s = getComputedStyle(e); if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2) return e; e = e.parentElement; }
  for (const el of document.querySelectorAll('.screen:not(.hide), .screen:not(.hide) *')) { const s = getComputedStyle(el); if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 2) return el; }
  return null;
}
// ---- ふるえ：当てた（弱く短く）・当てられた（強く） ----
function padRumble(weak, strong, ms) {
  if (!IN.padOn || (typeof CFG !== 'undefined' && CFG.padRumble === false)) return;
  const g = padGet(), a = g && g.vibrationActuator; if (!a || !a.playEffect) return;
  const now = performance.now(); if (now < PAD.rumbleT) return; PAD.rumbleT = now + ms * 0.6;
  try { a.playEffect('dual-rumble', { duration: ms, weakMagnitude: weak, strongMagnitude: strong }).catch(() => {}); } catch (_) {}
}
// 一時停止の画面に出す操作の一覧
function padPanel() {
  if (!IN.padOn) return '';
  const r = (k, t) => `<tr><th>${k}</th><td>${t}</td></tr>`, n = padName, K = KM.pad;   // 割り当て（07i-keymap.js）のとおりに出す
  const st = KM.swap ? [n('RS'), n('LS')] : [n('LS'), n('RS')];
  return `<div class="padList"><h3>コントローラーの操作<button type="button" class="kmOpen">割り当てを変える</button></h3><table>` +
    r(st[0], '移動') + r(st[1], '見回す' + (KM.inv ? '（上下反転）' : '')) +
    KM_PACTS.map(([id, nm]) => r(id === 'ordMod' ? kmPadName(K[id]) + '＋' + n('DPAD') : kmPadName(K[id]), id === 'ordMod' ? '指示：↑ねらえ・←ついて来い・↓待て・→集合' : nm)).join('') +
    `</table><p>メニューは${n('DPAD')}でえらんで ${n('A')} で決定、${n('B')} でもどる</p>` +
    (typeof TCH !== 'undefined' ? `<div class="tchp"><div><span>エイムアシスト</span><div class="tseg">${[[0, '切'], [1, 'ふつう'], [2, '強め']].map(([v, l]) => `<b data-tk="assist" data-v="${v}" class="${TCH.assist === v ? 'on' : ''}">${l}</b>`).join('')}</div></div></div>` : '') + `</div>`;
}
// 当てた・当てられたにふるえをつなぐ（08-ui.js の showImpact / showBearing）
addEventListener('load', () => {
  for (const [nm, w, s, ms] of [['showImpact', 0.35, 0.0, 70], ['showBearing', 0.2, 0.6, 160]]) {
    const f = window[nm]; if (typeof f !== 'function') continue;
    window[nm] = function () { const r = f.apply(this, arguments); padRumble(w, s, nm === 'showImpact' && arguments[0] === 'head' ? 110 : ms); return r; };
  }
});
addEventListener('gamepadconnected', () => { if (PAD.idx < 0) padGet(); });
addEventListener('gamepaddisconnected', e => { if (e.gamepad && e.gamepad.index === PAD.idx) padLost(); });
