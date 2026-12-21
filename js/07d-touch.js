'use strict';
// ===== スマホの操作 =====
// ・視点の速さ（感度）と加速：指をすばやく動かしたときだけ大きく回る（touchLook）
// ・「撃つ」「サブ」を押した指をそのまま滑らせると視点も動く（07-input.js の btnLook）
// ・エイムアシストの強さ（切／ふつう＝PCと同じ／強め）。強めは射手の直射弾・炸裂弾にも弱めに効く（assistTarget）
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
const TCH_ACC = [0, 1.35, 2.15];   // 加速 切・弱・強：速い指で何倍まで足すか
function touchLook(dx, dy, ms) {
  const v = Math.hypot(dx, dy) / Math.max(4, ms);   // 指の速さ px/ms
  const k = 1.55 * TCH.sens * (1 + TCH_ACC[TCH.accel] * clamp((v - 0.28) / 1.12, 0, 1));
  look(dx * k, dy * k * .8);
  if (S) IN.dragT = S.t;
}

// ギアの切りかえ（dir +1 次・-1 前）。空き・使えない枠はとばす
function gearCycle(side, dir) {
  const u = S && S.player; if (!u || !u.alive || S.paused || S.over) return;
  const sl = u.slots[side], n = sl.length, i = u.act[side];
  let why = '';
  for (let k = 1; k < n + 1; k++) {
    const j = (((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir * k) % n + n) % n;
    if (j === i || !sl[j] || !u.canUse(side, sl[j])) continue;
    // 必要な組み合わせがないギアで足止めされないよう次の枠へ。
    const d = GEARS[sl[j]], opposite = u.gear(other(side));
    if (d.needSword && opposite !== 'tachi') { why = '反対の手に太刀が必要です'; continue; }
    if (d.needRanged && !isRanged(opposite)) { why = '反対の手に射撃ギアが必要です'; continue; }
    const r = pickGear(u, side, j);
    if (r) { why = r; continue; }
    toast((side === 'm' ? 'メイン：' : 'サブ：') + d.nm); return;
  }
  toast(why || 'ほかに使えるギアがありません');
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
// 指ごとに保持する。キャンセル・回転時に押しっぱなしや誤切替を残さない。
const tchFingers = new Map();
function tchBindButtons() {
  for (const b of tchBtns()) {
    const key = b.dataset.t, ids = new Set();
    tchFingers.set(b, ids);
    b.addEventListener('touchstart', e => {
      e.preventDefault();
      if (tchEditing()) return;
      const first = !ids.size;
      for (const c of e.changedTouches) {
        ids.add(c.identifier);
        if (['fire','sub','jump','guard'].includes(key))
          IN.btnLook.set(c.identifier, { x:c.clientX, y:c.clientY, t:e.timeStamp });
        if (key === 'gear') gswStart(c);
      }
      b.classList.add('held');
      if (first) touchBtn(key,true);
    }, { passive:false });
    const end = e => {
      if (e.cancelable) e.preventDefault();
      const cancel = e.type === 'touchcancel';
      let released = false;
      for (const c of e.changedTouches) {
        if (!ids.delete(c.identifier)) continue;
        released = true;
        IN.btnLook.delete(c.identifier);
        if (key === 'gear' && !cancel && !tchEditing()) gswEnd(c);
        else delete GSW[c.identifier];
      }
      if (!released || ids.size) return;
      b.classList.remove('held');
      touchBtn(key,false);
      if (cancel) {
        if (key === 'fire') IN.tapFire = IN.mp[0] = false;
        if (key === 'sub') IN.tapSub = IN.mp[2] = false;
        if (key === 'jump') IN.pressed.Space = false;
      }
    };
    b.addEventListener('touchend',end,{passive:false});
    b.addEventListener('touchcancel',end,{passive:false});
  }
}
function tchRelease() {
  IN.tapFire = IN.tapSub = false;
  for (const [b,ids] of tchFingers) { ids.clear(); b.classList.remove('held'); }
  for (const id in GSW) delete GSW[id];
  tchStickReset();
}

let tchRadius = 40;
function tchStickReset() {
  const ring = document.getElementById('tStick');
  if (!ring) return;
  ring.classList.remove('moving');
  ring.style.left = ring.style.top = ring.firstElementChild.style.transform = '';
}
function tchStickMove(st,t) {
  const dx = t.clientX - st.ox, dy = t.clientY - st.oy, dist = Math.hypot(dx,dy);
  const dead = Math.max(5, tchRadius * .14);
  const gain = clamp((dist-dead)/(tchRadius-dead),0,1) / (dist || 1);
  st.x = dx*gain; st.y = dy*gain;
  // 外周より遠くへ滑った分だけ中心がついてくる。反転に必要な距離を一定に保つ。
  if (dist > tchRadius) { st.ox = t.clientX - st.x*tchRadius; st.oy = t.clientY - st.y*tchRadius; }
  const ring = document.getElementById('tStick');
  ring.classList.add('moving');
  ring.style.left = st.ox + 'px'; ring.style.top = st.oy + 'px';
  ring.firstElementChild.style.transform = 'translate('+st.x*tchRadius+'px,'+st.y*tchRadius+'px)';
}
function tchApplyLayout() {
  const ui = document.getElementById('touchUi');
  if (!ui || !IN.touch) return;
  const css = getComputedStyle(ui);
  const [left,top,right,bottom] = ['Left','Top','Right','Bottom'].map(d=>parseFloat(css['padding'+d])||0);
  const W = innerWidth-left-right, H = innerHeight-top-bottom;
  const land = layKey()==='land', L = TCH.lay[layKey()] || {};
  const k = land ? clamp(Math.min(W/700,H/370),.78,1.24) : clamp(Math.min(W/415,H/650),.76,1.12);
  const radar = Math.round(clamp((land ? H : W)*.27,79,126));
  // 横長では両親指の間に配置。幅の狭い端末では下端に専用の帯を確保する。
  const between = land && W - 378*k >= 250;
  const tight = land && !between && H < 360;
  const rise = between ? 0 : tight ? 69 : 84;
  const hud = document.getElementById('hud');
  const set = (key,n)=>hud.style.setProperty('--'+key, Math.round(n)+'px');
  const freeL = between ? 153*k : 6, freeR = W - (between ? 225*k : 6);
  const gearW = Math.min(356, Math.floor(freeR-freeL));
  set('gearW',gearW);
  set('gearX',left+clamp(W/2,freeL+gearW/2,freeR-gearW/2));
  set('handW',gearW < 290 ? 37 : 43);
  set('gearFont',gearW < 290 ? 10 : 11);
  set('gearH',between ? clamp(H*.085,30,35) : tight ? 30 : 36);
  set('mapD',radar); set('ringD',110*k); tchRadius = 39*k;
  set('restX',left+(land ? 92 : 76)*k); set('restY',bottom+rise+83*k);
  // 各ボタンの中心を端から指定。隠れる技があっても位置は動かさない。
  const xy = {};
  const R = (key,x,y,d)=>xy[key]=[W-x*k,H-rise-y*k,d*k];
  const A = (key,x,y,d)=>xy[key]=[x*k,H-rise-y*k,d*k];
  R('fire',106,83,80); R('sub',186,52,63); R('jump',52,163,64);
  R('gear',34,37,52); R('guard',35,99,50); R('optm',181,133,54); R('zoom',119,171,50);
  A('follow',39,175,50); A('stance',98,175,50); A('order',157,175,50);
  A('split',39,234,50); A('route',98,234,50);
  if (!land) {
    // 縦持ちは自分の隊員が映る中央左を空け、指示をスティックとサブの間に置く。
    A('order',162,58,50);
    A('stance',39,234,50);
    R('split',52,227,50);
    R('route',119,232,50);
  }
  if (tight) {
    // 低い横画面では上段をログの右に寄せ、ジャンプと作戦図の間も空ける。
    A('split',193,234,50); A('route',250,234,50);
    R('jump',52,154,60); R('zoom',119,164,50);
  }
  const y0 = land ? 0 : 42;
  xy.pause = [W-radar-34,y0+27,44]; xy.bail = [W-radar-34,y0+79,44];
  for (const el of tchBtns()) {
    const [x,y,size] = xy[el.dataset.t], p = L[el.dataset.t];
    const d = Math.max(40,Math.round(size)), scale = p && p.s || 1, edge = d*scale/2+4;
    el.style.setProperty('--d',d+'px');
    el.style.left = clamp(p ? p.x*innerWidth : left+x,left+edge,left+W-edge)+'px';
    el.style.top = clamp(p ? p.y*innerHeight : top+y,top+edge,top+H-edge)+'px';
    el.style.transform = 'translate(-50%,-50%) scale('+scale+')';
  }
}
addEventListener('resize', () => {
  if (!IN.touch) return;
  clearControls(); TE.drag = null; tchApplyLayout();
  ordPopShow(false);
});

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
document.addEventListener('pointercancel', e => { if (TE.drag && e.pointerId === TE.drag.id) { TE.drag = null; tchSave(); } });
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
  else if (vis('topt')) document.getElementById('topt').classList.add('hide');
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
];
function tchPanel(inGame) {
  const val = k => k === 'flick' ? (TCH.flick ? 1 : 0) : TCH[k];
  return `<div class="tchp"><label><span>視点の速さ</span><input type="range" min="40" max="250" step="10" value="${Math.round(TCH.sens * 100)}" data-tch="sens"><em>${TCH.sens.toFixed(1)}</em></label>` +
    TCH_SEGS.map(([k, nm, ops]) => `<div><span>${nm}</span><div class="tseg">${ops.map(([v, l]) => `<b data-tk="${k}" data-v="${v}" class="${val(k) === v ? 'on' : ''}">${l}</b>`).join('')}</div></div>`).join('') +
    `<p class="tchHelp">左側で移動、右側で視点操作。攻撃やジャンプのボタンを押したまま指を滑らせても狙えます。下のギアをタップで装備、もう一度タップで解除。左端のメイン・サブは順送りです。</p>` +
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
