'use strict';
// 端末を回したらゲームとタッチ配置は resize で追従。向きの固定や自動停止はしない。
const LAND_FRAME = window.parent !== window && new URLSearchParams(location.search).get('inframe') === '1';
const LAND_ROTATE = LAND_FRAME && new URLSearchParams(location.search).get('rot') === '1';
let landRotating = false;
function isPhone() {
  if (typeof Q !== 'undefined' && Q.get('phone')) return Q.get('phone') === '1';
  const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  return coarse && Math.min(screen.width, screen.height) < 600;
}
// 出撃時の全画面化は任意。向きの切り替えはブラウザに任せる。
function landTry() {
  if (!isPhone() || LAND_FRAME) return;
  const de = document.documentElement;
  if (!document.fullscreenEnabled || document.fullscreenElement || !de.requestFullscreen) return;
  try { de.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch (_) {}
}
// 古い rot.html のリンクでも縦持ちを許可する。?rot=1 だけは横向き専用。
function landTick() {
  if (!LAND_ROTATE) return;
  const on = !!(S && S.player && !S.over && !S.sim && !document.getElementById('hud').classList.contains('hide'));
  if (on === landRotating) return;
  landRotating = on;
  parent.postMessage({ yotsu:'rot', on },'*');
}
if (LAND_FRAME) parent.postMessage({ yotsu:'ready' },'*');
