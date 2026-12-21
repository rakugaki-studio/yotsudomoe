'use strict';
// ===== スマホは横向きで遊ぶ（2026-12-21 ユーザー「スマホでプレイするときは自動で横向きになるように」）=====
//  ・Android など：出撃・対戦開始などのボタンを押したとき（押した瞬間でないと許されない）に全画面にして、向きを横に固定する
//  ・iPhone など向きを固定できないブラウザ：試合中に縦持ちなら「横向きにしてください」を出す。ひとりプレイはそのあいだ試合を止める
//    （オンラインは止められないので知らせだけ）。「このまま縦で遊ぶ」を押せば、ページを開きなおすまで出さない（縦の画面の配置はそのまま使える）
//  タブレットや PC では何もしない。確認用 ?phone=1 でスマホあつかい
const LAND = { portraitOk: false, held: false, rot: false };
// rot.html の中（向きを固定できないスマホ）：試合のあいだ、入れものに「回して」と知らせる。入れものが回すと中は横長になる
const LAND_FRAME = (() => { try { return window.parent !== window && new URLSearchParams(location.search).get('inframe') === '1'; } catch (_) { return false; } })();
function isPhone() {
  if (typeof Q !== 'undefined' && Q.get('phone')) return Q.get('phone') === '1';
  const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  return coarse && Math.min(screen.width, screen.height) < 600;
}
// ボタンを押した中で呼ぶ：全画面→横に固定（できなければ何もしない。縦なら landTick が知らせを出す）
function landTry() {
  if (!isPhone() || LAND_FRAME) return;
  const lock = () => { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (_) {} };
  try {
    const de = document.documentElement;
    if (document.fullscreenEnabled && !document.fullscreenElement && de.requestFullscreen) de.requestFullscreen({ navigationUI: 'hide' }).then(lock, lock);
    else lock();
  } catch (_) { lock(); }
}
function landPortrait() { return innerHeight > innerWidth; }
// 毎コマ（frameBody から）：試合中・自分が遊んでいる・スマホ・縦 → 知らせ
function landTick() {
  const el = document.getElementById('rotNote'); if (!el) return;
  if (LAND_FRAME) {   // 入れものが回すので知らせは出さない。試合中（自分が遊んでいる）かどうかだけ伝える
    const on = !!(S && S.player && !S.over && !S.sim && !document.getElementById('hud').classList.contains('hide'));
    if (on !== LAND.rot) { LAND.rot = on; try { parent.postMessage({ yotsu: 'rot', on }, '*'); } catch (_) {} }
    if (!el.classList.contains('hide')) el.classList.add('hide');
    return;
  }
  const want = !!(S && S.player && !S.over && !S.sim && !LAND.portraitOk && isPhone() && landPortrait() && !document.getElementById('hud').classList.contains('hide'));
  if (want !== !el.classList.contains('hide')) el.classList.toggle('hide', !want);
  // ひとりプレイは知らせのあいだ止める（一時停止のメニューは出さない。横にしたら続きから）
  if (want && !S.net && !S.paused) { S.paused = true; LAND.held = true; if (typeof clearControls === 'function') clearControls(); }
  else if (!want && LAND.held) { LAND.held = false; if (S && S.paused && document.getElementById('pause').classList.contains('hide')) S.paused = false; }
}
function landInit() {
  const el = document.createElement('div'); el.id = 'rotNote'; el.className = 'hide';
  el.innerHTML = `<div class="rn"><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="20" y="8" width="24" height="42" rx="4" class="ph1"/><rect x="10" y="26" width="42" height="24" rx="4" class="ph2"/><path d="M46 14a14 14 0 0 1 8 12" class="ar"/><path d="M50 26l4 1 1-4" class="ar"/></svg>
    <b>スマホを横向きにしてください</b><small>横のほうが画面が広く、ボタンも押しやすくなります</small><button type="button" id="rotOk">このまま縦で遊ぶ</button></div>`;
  document.body.appendChild(el);
  el.querySelector('#rotOk').onclick = () => { LAND.portraitOk = true; landTick(); };
  if (LAND_FRAME) try { parent.postMessage({ yotsu: 'ready' }, '*'); } catch (_) {}   // 入れもの（rot.html）に「動いた」と知らせる。来なければ入れものをやめて開きなおす
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', landInit); else landInit();
