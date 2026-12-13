'use strict';
// ===== スマホの操作 =====
// ・視点の速さ（感度）と加速：指をすばやく動かしたときだけ大きく回る（touchLook）
// ・「撃つ」「サブ」を押した指をそのまま滑らせると視点も動く（07-input.js の btnLook）
// ・エイムアシストの強さ（切／ふつう＝PCと同じ／強め）。強めは射手の直射弾・炸裂弾にも弱めに効く（assistTarget）
// ・ステップはスティックをすばやく弾く（ボタンにもできる）
// ・「ギア」の帯：上下にスワイプでメインを、左右でサブを切りかえる（タップは次のメイン）
// ・ボタンの位置と大きさを指で動かして、端末に保存する（横持ち・縦持ちで別。一時停止の画面から）
const TCH_KEY = 'yotsudomoe_touch';
const TCH = { sens: 1, accel: 1, assist: 2, flick: true, lay: { land: {}, port: {} } };
try {
  const o = JSON.parse(localStorage.getItem(TCH_KEY) || '{}');
  Object.assign(TCH, o); TCH.lay = Object.assign({ land: {}, port: {} }, o.lay || {});
} catch (e) {}
function tchSave() { try { localStorage.setItem(TCH_KEY, JSON.stringify(TCH)); } catch (e) {} }
const tchDevice = () => IN.touch || !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
const tchEditing = () => document.body.classList.contains('tedit');

// 指の動き（dx, dy ピクセル、ms ミリ秒）を視点へ
const TCH_ACC = [0, 0.8, 1.7];   // 加速 切・弱・強：速い指で何倍まで足すか
function touchLook(dx, dy, ms) {
  const v = Math.hypot(dx, dy) / Math.max(4, ms);   // 指の速さ px/ms
  const k = 1.6 * TCH.sens * (1 + TCH_ACC[TCH.accel] * clamp((v - 0.35) / 1.2, 0, 1));
  look(dx * k, dy * k);
  if (S) IN.dragT = S.t;
}

// ギアの切りかえ（dir +1 次・-1 前）。空き・使えない枠はとばす
function gearCycle(side, dir) {
  const u = S && S.player; if (!u || !u.alive || S.paused || S.over) return;
  const sl = u.slots[side], n = sl.length, i = u.act[side];
  for (let k = 1; k < n + 1; k++) {
    const j = (((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir * k) % n + n) % n;
    if (j === i || !sl[j] || !u.canUse(side, sl[j])) continue;
    const r = activate(u, side, j); toast(r || (side === 'm' ? 'メイン：' : 'サブ：') + GEARS[sl[j]].nm); return;
  }
}
const GSW = {};   // 「ギア」の帯を押している指
function gswStart(t) { GSW[t.identifier] = { x: t.clientX, y: t.clientY }; }
function gswEnd(t) {
  const g = GSW[t.identifier]; if (!g) return; delete GSW[t.identifier];
  const dx = t.clientX - g.x, dy = t.clientY - g.y;
  if (Math.abs(dy) >= 18 && Math.abs(dy) >= Math.abs(dx)) gearCycle('m', dy < 0 ? 1 : -1);
  else if (Math.abs(dx) >= 18) gearCycle('s', dx > 0 ? 1 : -1);
  else gearCycle('m', 1);
}

// ---- ボタンの配置 ----
const layKey = () => innerWidth > innerHeight ? 'land' : 'port';
const tchBtns = () => [...document.querySelectorAll('#touchUi button')];
function tchApplyLayout() {
  const L = TCH.lay[layKey()] || {};
  for (const el of tchBtns()) {
    const p = L[el.dataset.t];
    if (p) Object.assign(el.style, { left: p.x * 100 + '%', top: p.y * 100 + '%', right: 'auto', bottom: 'auto', transform: `translate(-50%,-50%) scale(${p.s || 1})` });
    else Object.assign(el.style, { left: '', top: '', right: '', bottom: '', transform: '' });
  }
}
addEventListener('resize', () => setTimeout(tchApplyLayout, 60));
const TE = { sel: null, drag: null, solo: false };
// 配置の編集を開く。試合中（一時停止の画面）からも、タイトルからも開ける（solo：試合なしでボタンだけを出す）
function tchEditOpen() {
  TE.solo = !(S && !S.over && !$('#hud').classList.contains('hide'));
  if (TE.solo) { enableTouch(); $('#title').classList.add('hide'); $('#hud').classList.remove('hide'); document.body.classList.add('tsolo'); }
  document.body.classList.add('tedit'); $('#pause').classList.add('hide'); tchApplyLayout();
  let bar = $('#tEdit');
  if (!bar) { bar = document.createElement('div'); bar.id = 'tEdit'; document.body.appendChild(bar); }
  bar.innerHTML = `<b>ボタンの配置</b><span>ボタンを指で動かす。えらんだボタンの大きさ</span>` +
    `<button data-e="-">小さく</button><button data-e="+">大きく</button><button data-e="reset">もとにもどす</button><button data-e="end" class="main">おわる</button>`;
  bar.classList.remove('hide');
  bar.querySelectorAll('button').forEach(b => b.onclick = () => {
    const L = TCH.lay[layKey()], e = b.dataset.e;
    if (e === 'end') return tchEditClose();
    if (e === 'reset') { TCH.lay[layKey()] = {}; TE.sel = null; }
    else if (TE.sel) {
      const el = TE.sel, r = el.getBoundingClientRect(), p = L[el.dataset.t] || { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight, s: 1 };
      p.s = clamp(Math.round(((p.s || 1) + (e === '+' ? 0.1 : -0.1)) * 10) / 10, 0.6, 1.8); L[el.dataset.t] = p;
    }
    tchSave(); tchApplyLayout(); tchMark();
  });
  tchMark();
}
function tchEditClose() {
  document.body.classList.remove('tedit'); TE.sel = null; TE.drag = null; tchMark();
  const bar = $('#tEdit'); if (bar) bar.classList.add('hide');
  if (TE.solo) { TE.solo = false; document.body.classList.remove('tsolo'); $('#hud').classList.add('hide'); $('#title').classList.remove('hide'); return; }
  if (S && S.player) { touchVis(S.player); setPause(true); }
}
function tchMark() { for (const el of tchBtns()) el.classList.toggle('tsel', el === TE.sel && tchEditing()); }
document.addEventListener('pointerdown', e => {
  if (!tchEditing()) return;
  const el = e.target.closest && e.target.closest('#touchUi button'); if (!el) return;
  e.preventDefault();
  const r = el.getBoundingClientRect();
  TE.sel = el; TE.drag = { id: e.pointerId, ox: e.clientX - (r.left + r.width / 2), oy: e.clientY - (r.top + r.height / 2) }; tchMark();
});
document.addEventListener('pointermove', e => {
  if (!tchEditing() || !TE.drag || e.pointerId !== TE.drag.id) return;
  const L = TCH.lay[layKey()], t = TE.sel.dataset.t, s = (L[t] && L[t].s) || 1;
  L[t] = { x: clamp((e.clientX - TE.drag.ox) / innerWidth, 0.03, 0.97), y: clamp((e.clientY - TE.drag.oy) / innerHeight, 0.04, 0.96), s };
  tchApplyLayout();
});
document.addEventListener('pointerup', e => { if (TE.drag && e.pointerId === TE.drag.id) { TE.drag = null; tchSave(); } });

// ---- 「戻る」（Android の戻るボタン・戻るジェスチャー、ブラウザの戻る）----
// ページを離れずに、開いているものを1つずつ閉じる：配置の編集 → 大きな作戦図 → あそびかた・ギアえらび → 一時停止（続ける）
// 試合中は一時停止を開く。結果の画面はタイトルへ。タイトルで何も開いていなければ本当に戻る
let backArmed = false;
function backArm() { if (backArmed) return; try { history.pushState({ yotsudomoe: 1 }, ''); backArmed = true; } catch (e) {} }
addEventListener('popstate', () => {
  backArmed = false;
  const vis = id => { const el = document.getElementById(id); return !!el && !el.classList.contains('hide'); };
  const rb = document.getElementById('radarBox');
  if (tchEditing()) tchEditClose();
  else if (rb && rb.classList.contains('big')) rb.classList.remove('big');
  else if (vis('how')) document.getElementById('how').classList.add('hide');
  else if (vis('gearPick')) closePicker();
  else if (S && !S.over && vis('pause')) setPause(false);
  else if (S && !S.over && vis('hud')) setPause(true);
  else if (vis('result') && document.getElementById('toTitle')) document.getElementById('toTitle').click();
  else { history.back(); return; }
  backArm();
});
backArm();

// ---- 設定の画面（タイトル・一時停止）----
const TCH_SEGS = [
  ['accel', '加速', [[0, '切'], [1, '弱'], [2, '強']]],
  ['assist', 'エイムアシスト', [[0, '切'], [1, 'ふつう'], [2, '強め']]],
  ['flick', 'ステップ', [[1, 'スティックをはじく'], [0, 'ボタン']]],
];
function tchPanel(inGame) {
  const val = k => k === 'flick' ? (TCH.flick ? 1 : 0) : TCH[k];
  return `<div class="tchp"><label><span>視点の速さ</span><input type="range" min="40" max="250" step="10" value="${Math.round(TCH.sens * 100)}" data-tch="sens"><em>${TCH.sens.toFixed(1)}</em></label>` +
    TCH_SEGS.map(([k, nm, ops]) => `<div><span>${nm}</span><div class="tseg">${ops.map(([v, l]) => `<b data-tk="${k}" data-v="${v}" class="${val(k) === v ? 'on' : ''}">${l}</b>`).join('')}</div></div>`).join('') +
    `<div class="tchb"><button type="button" class="tchEdit">ボタンの配置を変える</button></div></div>`;
}
function tchBind(root) {
  if (!root) return;
  root.querySelectorAll('input[data-tch]').forEach(el => el.oninput = () => { TCH.sens = el.value / 100; el.nextElementSibling.textContent = TCH.sens.toFixed(1); tchSave(); });
  root.querySelectorAll('.tchp b[data-tk]').forEach(b => b.onclick = () => {
    const k = b.dataset.tk, v = +b.dataset.v; TCH[k] = k === 'flick' ? !!v : v; tchSave();
    b.parentElement.querySelectorAll('b').forEach(x => x.classList.toggle('on', x === b));
    if (k === 'flick' && S && S.player) touchVis(S.player);
  });
  root.querySelectorAll('.tchEdit').forEach(b => b.onclick = tchEditOpen);
}
