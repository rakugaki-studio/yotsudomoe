'use strict';
// ===== キー割り当て（キーボード・マウス／コントローラー）=====（2026-12-21 ユーザー「キーボードやコントローラーのキー割り振りが自由にできるように」）
//  ゲームの中は今までどおり「ゲームが読むキー（論理キー：KeyQ・Mouse0 など）」で動く。
//  押された本物のキー・マウスのボタンを論理キーへ置きかえるのはここの kmMap だけ（07-input.js の kmDown / kmUp から）。
//   ・割り当てたキーは、その動作の論理キーになる（オンラインもこの論理キーを送るので、ホストの側は何も変わらない）
//   ・初めのキーでも、別の動作へ移したもの・外したものは何もしない
//   ・どの動作にも関係ないキー（Esc・Enter など）はそのまま
//  コントローラーは KM.pad（動作 → ボタンの番号）を 07h-pad.js が読む。メニューの中の 十字キー・A・B は変えない
const KM_KEY = 'yotsudomoe_keys';
const KM_ACTS = [   // [id, 名前, 論理キー, 初めのキー, 組]
  ['fw', '前へ', 'KeyW', ['KeyW', 'ArrowUp'], '移動'],
  ['back', '後ろへ', 'KeyS', ['KeyS', 'ArrowDown'], '移動'],
  ['left', '左へ', 'KeyA', ['KeyA', 'ArrowLeft'], '移動'],
  ['right', '右へ', 'KeyD', ['KeyD', 'ArrowRight'], '移動'],
  ['jump', 'ジャンプ', 'Space', ['Space'], '移動'],
  ['fire', 'メイン（右手）', 'Mouse0', ['Mouse0'], '攻撃'],
  ['sub', 'サブ（左手）', 'Mouse2', ['Mouse2'], '攻撃'],
  ['optm', 'メインの技・合成', 'KeyQ', ['KeyQ'], '攻撃'],
  ['opts', 'サブの技', 'KeyE', ['KeyE'], '攻撃'],
  ['zoom', '拡大・スコープ', 'KeyC', ['KeyC', 'Mouse1'], '攻撃'],
  ['guard', '刃で受ける（押したまま）・集合', 'KeyG', ['KeyG'], '攻撃'],
  ['stance', '構え・形の切りかえ', 'KeyF', ['KeyF'], '攻撃'],
  ['preset', '弾の割り振り', 'KeyR', ['KeyR'], '攻撃'],
  ['split', '弾の分割', 'KeyT', ['KeyT'], '攻撃'],
  ['curve', '曲げ方', 'KeyX', ['KeyX'], '攻撃'],
  ['curveReset', '曲げ方を自動に・糸の1点目を消す', 'KeyZ', ['KeyZ'], '攻撃'],
  ...[1, 2, 3, 4].map(n => ['g' + n, 'メインのギア ' + n, 'Digit' + n, ['Digit' + n, 'Numpad' + n], 'ギア']),
  ...[5, 6, 7, 8].map(n => ['g' + n, 'サブのギア ' + n, 'Digit' + n, ['Digit' + n, 'Numpad' + n], 'ギア']),
  ['wheelHand', 'ホイールで替える手（メイン⇔サブ）', 'ShiftLeft', ['ShiftLeft', 'ShiftRight'], 'ギア'],
  ['ordFocus', 'この敵をねらえ', 'KeyY', ['KeyY'], 'NPC への指示'],
  ['ordFollow', 'ついて来い', 'KeyU', ['KeyU'], 'NPC への指示'],
  ['ordHold', 'その場で待て', 'KeyI', ['KeyI'], 'NPC への指示'],
  ['follow', '視線誘導（相手を追う）', 'KeyL', ['KeyL'], 'そのほか'],
  ['map', '作戦図の拡大', 'KeyM', ['KeyM'], 'そのほか'],
  ['bail', '緊急離脱（1秒長押し）', 'KeyB', ['KeyB'], 'そのほか'],
  ['pause', '一時停止（Esc でも）', 'KeyP', ['KeyP'], 'そのほか'],
  ['nextUnit', '次の隊員を見る（離脱後・観戦）', 'KeyN', ['Tab', 'KeyN'], 'そのほか'],
  ['keys', '操作の一覧', 'KeyH', ['KeyH'], 'そのほか'],
  ['mute', '音を消す・出す', 'KeyV', ['KeyV'], 'そのほか'],
];
// コントローラー：[id, 名前, 初めのボタン]（ボタンの番号は 07h-pad.js の PB）
const KM_PACTS = [
  ['fire', 'メイン（右手）', 'RT'], ['sub', 'サブ（左手）', 'LT'], ['jump', 'ジャンプ（離脱後は次の隊員）', 'A'], ['stance', '構え・形の切りかえ', 'B'],
  ['optm', 'メインの技・合成', 'X'], ['opts', 'サブの技', 'Y'], ['nextm', 'メインのギアを次へ', 'RB'], ['nexts', 'サブのギアを次へ', 'LB'],
  ['split', '弾の分割', 'UP'], ['preset', '弾の割り振り', 'RIGHT'], ['curve', '曲げ方', 'LEFT'], ['guard', '刃で受ける（押したまま）', 'DOWN'],
  ['ordMod', 'NPC への指示（押したまま十字キー ↑ねらえ ←ついて来い ↓待て →集合）', 'LB'],
  ['follow', '視線誘導（相手を追う）', 'L3'], ['zoom', '拡大・スコープ', 'R3'], ['map', '作戦図（1秒長押しで緊急離脱）', 'VIEW'], ['pause', '一時停止', 'MENU'],
];
const KM_PBN = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'HOME'];
const KM = { kb: {}, pad: {}, inv: false, swap: false, look: 1, T: null, R: null, cap: null, tab: 'kb' };
function kmDefaults() {
  KM.kb = {}; for (const [id, , , def] of KM_ACTS) KM.kb[id] = def.slice(0, 2);
  KM.pad = {}; for (const [id, , def] of KM_PACTS) KM.pad[id] = KM_PBN.indexOf(def);
  KM.inv = false; KM.swap = false; KM.look = 1;
}
function kmLoad() {
  kmDefaults();
  try {
    const o = JSON.parse(localStorage.getItem(KM_KEY) || '{}');
    if (o.kb) for (const id in KM.kb) if (Array.isArray(o.kb[id])) KM.kb[id] = o.kb[id].slice(0, 2);
    if (o.pad) for (const id in KM.pad) if (Number.isInteger(o.pad[id])) KM.pad[id] = o.pad[id];
    KM.inv = !!o.inv; KM.swap = !!o.swap; if (Number.isFinite(o.look)) KM.look = clamp(o.look, 0.4, 2.5);
  } catch (e) {}
  kmBuild();
}
function kmSave() { try { localStorage.setItem(KM_KEY, JSON.stringify({ kb: KM.kb, pad: KM.pad, inv: KM.inv, swap: KM.swap, look: KM.look })); } catch (e) {} kmBuild(); if (typeof keyHint === 'function') keyHint.last = null; }
// 本物のキー → 論理キーの表
function kmBuild() {
  const T = new Map(), R = new Set();
  for (const [id, , lg, def] of KM_ACTS) {
    R.add(lg); for (const d of def) R.add(d);
    for (const c of KM.kb[id] || []) if (c) { if (!T.has(c)) T.set(c, []); if (!T.get(c).includes(lg)) T.get(c).push(lg); }
  }
  KM.T = T; KM.R = R;
}
// 押された本物のキー（e.code か 'Mouse0'〜'Mouse4'）→ 論理キーの並び
function kmMap(code) {
  if (!KM.T) kmBuild();
  return KM.T.get(code) || (KM.R.has(code) ? [] : [code]);
}
// ---- 呼び名 ----
const KM_NM = { Space: 'スペース', Mouse0: '左クリック', Mouse1: 'ホイールを押す', Mouse2: '右クリック', Mouse3: 'マウスの戻る', Mouse4: 'マウスの進む',
  ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', ControlRight: '右Ctrl', AltLeft: '左Alt', AltRight: '右Alt', Tab: 'Tab', Enter: 'Enter', CapsLock: 'CapsLock',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', IntlYen: '¥', BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlRo: '＼',
  Semicolon: ';', Quote: ':', Comma: ',', Period: '.', Slash: '/', Backspace: 'BackSpace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  NonConvert: '無変換', Convert: '変換', KanaMode: 'かな' };
function kmKeyName(c) {
  if (!c) return 'なし';
  if (KM_NM[c]) return KM_NM[c];
  if (/^Key/.test(c)) return c.slice(3);
  if (/^Digit/.test(c)) return c.slice(5);
  if (/^Numpad/.test(c)) return 'テンキー' + c.slice(6);
  return c;
}
// 動作のキーの名前（one：最初の1つだけ）
function kmLabel(id, one) {
  const L = (KM.kb[id] || []).filter(Boolean);
  if (!L.length) return 'なし';
  return (one ? L.slice(0, 1) : L).map(kmKeyName).join(' / ');
}
// 前後左右がふつうの WASD なら「WASD」とまとめる
function kmMoveLabel() {
  const f = ['fw', 'left', 'back', 'right'].map(id => (KM.kb[id] || [])[0]);
  return f.join() === 'KeyW,KeyA,KeyS,KeyD' ? 'WASD' : f.map(kmKeyName).join('');
}
function kmPadName(i) { return i == null || i < 0 ? 'なし' : KM_PBN[i] ? padName(KM_PBN[i]) : 'ボタン' + i; }
// ---- 押した・はなした（07-input.js から）----
function kmSet(l, on) {
  if (/^Mouse\d$/.test(l)) {
    const n = +l[5]; if (n > 2) return;
    if (on) { if (!IN.md[n]) IN.mp[n] = true; IN.md[n] = true; } else IN.md[n] = false;
  } else if (on) { if (!IN.keys[l]) IN.pressed[l] = true; IN.keys[l] = true; }
  else IN.keys[l] = false;
}
function kmDown(code) { IN.phys.add(code); for (const l of kmMap(code)) kmSet(l, true); }
function kmUp(code) {
  IN.phys.delete(code);
  for (const l of kmMap(code)) if (![...IN.phys].some(q => kmMap(q).includes(l))) kmSet(l, false);   // 同じ動作の別のキーを押したままなら、まだはなさない
}

// ===== 割り当ての画面 =====
function kmOpen() {
  let el = document.getElementById('keymap');
  if (!el) { el = document.createElement('div'); el.id = 'keymap'; el.className = 'screen hide'; document.body.appendChild(el); }
  KM.cap = null; KM.msg = ''; kmRender(); el.classList.remove('hide');
  if (document.exitPointerLock && IN.locked) document.exitPointerLock();
}
function kmClose() {
  KM.cap = null; const el = document.getElementById('keymap'); if (el) el.classList.add('hide');
  const pe = document.getElementById('pause');   // 一時停止の画面の一覧を新しい割り当てで作りなおす
  if (S && !S.over && pe && !pe.classList.contains('hide')) { if (S.net) netMenu(true); else setPause(true); }
}
function kmRender() {
  const el = document.getElementById('keymap'); if (!el) return;
  const pad = KM.tab === 'pad', cap = KM.cap;
  const btn = (id, i, txt) => `<button type="button" class="kmK${cap && cap.id === id && cap.i === i && cap.type === KM.tab ? ' cap' : ''}" data-a="${id}" data-i="${i}">${cap && cap.id === id && cap.i === i && cap.type === KM.tab ? (pad ? 'ボタンを押す…' : 'キーを押す…') : txt}</button>`;
  let body = '';
  if (!pad) {
    const groups = [...new Set(KM_ACTS.map(a => a[4]))];
    body = groups.map(g => `<section><h3>${g}</h3>` + KM_ACTS.filter(a => a[4] === g).map(([id, nm]) =>
      `<div class="kmRow"><span>${nm}</span>${btn(id, 0, kmKeyName((KM.kb[id] || [])[0]))}${btn(id, 1, (KM.kb[id] || [])[1] ? kmKeyName(KM.kb[id][1]) : '―')}</div>`).join('') + '</section>').join('');
    body += `<p class="kmNote">ボタンを押してから、使いたいキーかマウスのボタンを押します。Esc でやめる・Delete で外す。ほかの動作で使っているキーは、そちらから外れます。マウスで見回すこと・ホイールでギアを替えることは変えられません。</p>`;
  } else {
    body = `<section><h3>ボタン</h3>` + KM_PACTS.map(([id, nm]) => `<div class="kmRow pad"><span>${nm}</span>${btn(id, 0, kmPadName(KM.pad[id]))}</div>`).join('') + '</section>' +
      `<section><h3>スティック</h3><div class="kmRow"><span>見回すときの上下</span><div class="tseg"><b data-ko="inv" data-v="0" class="${KM.inv ? '' : 'on'}">ふつう</b><b data-ko="inv" data-v="1" class="${KM.inv ? 'on' : ''}">反転</b></div></div>` +
      `<div class="kmRow"><span>左右のスティック</span><div class="tseg"><b data-ko="swap" data-v="0" class="${KM.swap ? '' : 'on'}">左 移動・右 見回す</b><b data-ko="swap" data-v="1" class="${KM.swap ? 'on' : ''}">入れかえ</b></div></div>` +
      `<div class="kmRow"><span>見回す速さ</span><input type="range" min="40" max="250" step="10" value="${Math.round(KM.look * 100)}" data-ko="look"><em>${KM.look.toFixed(1)}</em></div></section>` +
      `<p class="kmNote">ボタンをえらんでから、使いたいボタンを押します。ほかの動作で使っているボタンとは入れかわります（「NPC への指示」だけはほかと同じボタンでもよく、そのときほかの動作ははなしたときに起きます）。メニューの中の 十字キー・${padName('A')} 決定・${padName('B')} もどる は変わりません。${PAD.idx < 0 ? '<br>コントローラーがつながっていません。ボタンを押すと見つかります。' : ''}</p>`;
  }
  el.innerHTML = `<div class="sheet kmSheet"><h2>キー・ボタンの割り当て</h2><div class="seg kmTabs"><b data-kt="kb" class="${pad ? '' : 'on'}">キーボード・マウス</b><b data-kt="pad" class="${pad ? 'on' : ''}">コントローラー</b></div>` +
    `<p class="kmMsg">${KM.msg || ''}</p><div class="kmBody">${body}</div><div class="go"><button type="button" id="kmReset">${pad ? 'コントローラー' : 'キーボード'}を初めの割り当てに</button><button type="button" id="kmBack" class="main">もどる</button></div></div>`;
  el.querySelectorAll('[data-kt]').forEach(b => b.onclick = () => { KM.tab = b.dataset.kt; KM.cap = null; KM.msg = ''; kmRender(); });
  el.querySelectorAll('.kmK').forEach(b => b.onclick = () => { KM.cap = { type: KM.tab, id: b.dataset.a, i: +b.dataset.i, armed: false, t: performance.now() }; kmRender(); });
  el.querySelectorAll('b[data-ko]').forEach(b => b.onclick = () => { KM[b.dataset.ko] = b.dataset.v === '1'; kmSave(); kmRender(); });
  el.querySelectorAll('input[data-ko]').forEach(r => r.oninput = () => { KM.look = r.value / 100; r.nextElementSibling.textContent = KM.look.toFixed(1); kmSave(); });
  document.getElementById('kmReset').onclick = () => {
    const keep = pad ? { kb: KM.kb } : { pad: KM.pad, inv: KM.inv, swap: KM.swap, look: KM.look };
    kmDefaults(); Object.assign(KM, keep); kmSave(); KM.cap = null; KM.msg = '初めの割り当てにもどした'; kmRender();
  };
  document.getElementById('kmBack').onclick = kmClose;
  const f = el.querySelector('.kmK.cap'); if (f && typeof padFocus === 'function' && PAD.focus) padFocus(f);
}
// キーボードの割り当て：c を id の i 番目へ（ほかで使っていれば外す）
function kmSetKey(c) {
  const { id, i } = KM.cap, moved = [];
  if (c) for (const [o] of KM_ACTS) { const L = KM.kb[o]; for (let k = 0; k < L.length; k++) if (L[k] === c && !(o === id && k === i)) { L[k] = null; moved.push(KM_ACTS.find(a => a[0] === o)[1]); } }
  const L = KM.kb[id]; while (L.length < 2) L.push(null); L[i] = c || null;
  if (!L[0] && L[1]) { L[0] = L[1]; L[1] = null; }
  KM.msg = moved.length ? '「' + kmKeyName(c) + '」を ' + [...new Set(moved)].join('・') + ' から外した' : '';
  KM.cap = null; kmSave(); kmRender();
}
// コントローラーの割り当て：ほかで使っていれば入れかえ（指示のボタンは重なってよい）
function kmSetPad(btnI) {
  const { id } = KM.cap, old = KM.pad[id];
  const sw = [];
  if (id !== 'ordMod') for (const [o, nm] of KM_PACTS) if (o !== id && o !== 'ordMod' && KM.pad[o] === btnI) { KM.pad[o] = old; sw.push(nm); }
  KM.msg = sw.length ? sw.join('・') + ' と入れかえた（' + kmPadName(old) + '）' : '';
  KM.pad[id] = btnI; KM.cap = null; kmSave(); kmRender();
}
// キーとマウスのボタンを、割り当てを待っている間だけ横取りする
addEventListener('keydown', e => {
  const el = document.getElementById('keymap'); if (!el || el.classList.contains('hide')) return;
  if (KM.cap && KM.cap.type === 'kb') {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === 'Escape') { KM.cap = null; kmRender(); return; }
    kmSetKey(e.code === 'Delete' || e.code === 'Backspace' ? null : e.code);
    return;
  }
  if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (KM.cap) { KM.cap = null; kmRender(); } else kmClose(); }
}, true);
document.addEventListener('mousedown', e => {
  if (!KM.cap || KM.cap.type !== 'kb' || performance.now() - KM.cap.t < 120) return;
  e.preventDefault(); e.stopImmediatePropagation();
  kmSetKey('Mouse' + e.button);
  // そのボタンをはなしたときのクリック・右クリックのメニューは出さない
  const ty = e.button === 0 ? 'click' : e.button === 2 ? 'contextmenu' : 'auxclick', stop = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); };
  addEventListener(ty, stop, { capture: true, once: true });
  setTimeout(() => removeEventListener(ty, stop, true), 1500);
}, true);
// コントローラーの割り当てを待っているとき（07h-pad.js の padTick から）。true なら、そのコマはほかに使わない
function kmPadCapture(b) {
  if (!KM.cap || KM.cap.type !== 'pad') return false;
  if (!KM.cap.armed) { if (!b.some(Boolean)) KM.cap.armed = true; return true; }   // 決定に押したボタンをはなすまで待つ
  const i = b.findIndex(Boolean);
  if (i >= 0) kmSetPad(i);
  return true;
}
kmLoad();
