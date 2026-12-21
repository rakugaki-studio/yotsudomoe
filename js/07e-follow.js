'use strict';
// 視線誘導（相手を目で追う）：L（スマホは「追う」）でオン・オフ。いつでも切りかえられて、切りかえるとトーストで知らせる。
//  オンの間は、照準にいちばん近い見えている敵を相手にえらび、カメラ（＝照準）を少しずつ向け続ける。
//  この端末のカメラだけを回す（試合の計算にはさわらない）ので、ひとり用・オンラインのホスト・参加者で同じように動く。
//  相手から外れる：FOL_LOST 秒続けて見えない／相手が離脱／自分が離脱／試合が変わる・終わる（知らせは出さない。オンのままなら次に見えた敵を追う）
//  オン・オフは試合をまたいで残り、localStorage（yotsudomoe_follow）に保存する
const FOL = { on: false, t: null, lostT: 0, s: null, oy: 0, op: 0 };   // on：視線誘導が入っているか、t：追う相手、lostT：見えなくなってからの秒、s：相手をえらんだときの試合、oy/op：自分でずらした左右・上下（look が足す）
try { FOL.on = localStorage.getItem('yotsudomoe_follow') === '1'; } catch (e) {}
const FOL_SPD = 3, FOL_LOST = 1;               // 回る速さの上限（ラジアン/秒）・外れるまでの秒
const FOL_OFF = 0.8, FOL_NEAR = 1.5;           // 相手の上でずらしたまま保てるはば（m、こえたら胸へもどる）・これより近い（真上・真下）と左右は回さない
// 銃（突撃銃・拳銃などの type 'gun' と狙撃銃 'snipe'）を起動している間は、照準を相手に重ねない：
//  照準のまわり FOL_GUN_ZONE ラジアン（約4°、15m 先で約1m）の外へ出たときだけ、その輪のふちまで回す。速さも FOL_GUN_SPD。
//  弾がまっすぐ速く飛ぶ銃だと、胸に張りつく視線誘導がほぼ自動の照準になる（2026-12-20「ガンナーと相性が良すぎる」）
const FOL_GUN_ZONE = 0.07, FOL_GUN_SPD = 2;
function followGun(u) { for (const s of ['m', 's']) { const g = u.gear(s), D = g && GEARS[g]; if (D && (D.type === 'gun' || D.type === 'snipe')) return true; } return false; }
const _folD = new THREE.Vector3();
// 相手の胸の点（three の座標）
function followAim(e) { return [e.x, unitY(e) + 1.25, e.y]; }
// 見えている敵のうち、カメラの向きとのなす角がいちばん小さい者
function followPick(u) {
  const c = V3.cam.position; V3.cam.getWorldDirection(_folD);
  let best = null, bd = Infinity;
  for (const e of S.teams[u.team].seen) {
    if (!e.alive || e.team === u.team) continue;
    const p = followAim(e), x = p[0] - c.x, y = p[1] - c.y, z = p[2] - c.z, l = Math.hypot(x, y, z) || 1;
    const a = Math.acos(clamp((x * _folD.x + y * _folD.y + z * _folD.z) / l, -1, 1));
    if (a < bd) { bd = a; best = e; }
  }
  return best;
}
// 見えている敵がいれば相手にえらぶ（オンで相手がいないとき）
function followAcquire(u) {
  const e = followPick(u);
  if (e) { FOL.t = e; FOL.lostT = 0; FOL.s = S; FOL.oy = FOL.op = 0; }
  return e;
}
// オン・オフを切りかえてトーストで知らせる。オンにしたら true
function followToggle() {
  FOL.on = !FOL.on; FOL.t = null;
  try { localStorage.setItem('yotsudomoe_follow', FOL.on ? '1' : '0'); } catch (e) {}
  const u = S && S.player;
  if (FOL.on && u && u.alive && S.teams && !S.over) followAcquire(u);   // いま見えている敵がいれば、すぐ追いはじめる
  if (typeof toast === 'function') toast(FOL.on ? '視線誘導：オン（見えた敵を自動で追う）' : '視線誘導：オフ');
  if (typeof keyHint === 'function') keyHint.last = null;
  const pb = document.getElementById('pFol'); if (pb) { pb.textContent = followLabel(); pb.classList.toggle('on', FOL.on); }   // 一時停止・メニューの画面のボタン（トーストは幕の下になるので字で見せる）
  followMark();
  return FOL.on;
}
// 一時停止・メニューの画面に置くボタン
function followLabel() { return '視線誘導：' + (FOL.on ? 'オン' : 'オフ'); }
function followBtn() { return `<button id="pFol"${FOL.on ? ' class="on"' : ''}>${followLabel()}</button>`; }
// 毎コマ、updateCamera の前に。前のコマのカメラ（V3.cam）と相手の胸の点のずれから IN.yaw・IN.pitch を回す
function followTick(dt) {
  const u = S && S.player;
  if (FOL.t && (!u || !u.alive || S.over || FOL.s !== S || !FOL.t.alive)) FOL.t = null;
  if (!FOL.on || !u || !u.alive || S.over || S.paused) return;
  if (!FOL.t && !followAcquire(u)) return;   // オンで相手がいない：見えた敵を相手にする
  const e = FOL.t;
  if (S.teams[u.team].seen.has(e)) FOL.lostT = 0;
  else { FOL.lostT += dt; if (FOL.lostT >= FOL_LOST) FOL.t = null; return; }   // 見えない間は回さない（物かげの向こうを追わない）
  if (R.scope) return;   // スコープ中は入ったまま止まる
  const gun = followGun(u);
  const c = V3.cam.position, p = followAim(e), m = (gun ? FOL_GUN_SPD : FOL_SPD) * dt; V3.cam.getWorldDirection(_folD);
  const dx = p[0] - c.x, dy = p[1] - c.y, dz = p[2] - c.z;
  const hd = Math.hypot(dx, dz), lim = Math.atan2(FOL_OFF, Math.max(1, hd));
  if (gun || Math.abs(FOL.oy) > lim || Math.abs(FOL.op) > lim) FOL.oy = FOL.op = 0;   // 大きく見回したら、ずらしはやめて胸へもどる（銃は輪の中なら回さないので、ずらしはいらない）
  const near = Math.hypot(e.x - u.x, e.y - u.y) <= FOL_NEAR;   // 真上・真下は肩ごしの照準では合わせられないので左右は回さない
  let ey = near ? 0 : angDiff(Math.atan2(dz, dx) + FOL.oy, Math.atan2(_folD.z, _folD.x));
  let ep = Math.asin(clamp(_folD.y, -1, 1)) - (Math.atan2(dy, hd) - FOL.op);   // IN.pitch が大きいほど下を向く
  if (gun) { const r = Math.hypot(ey, ep), k = r > FOL_GUN_ZONE ? (r - FOL_GUN_ZONE) / r : 0; ey *= k; ep *= k; }   // 輪のふちまでだけ回す
  IN.yaw += clamp(ey, -m, m);
  IN.pitch = clamp(IN.pitch + clamp(ep, -m, m), -0.6, 0.8);
}
// 毎コマ、updateCamera のあとに：スマホの「追う」は視線誘導がオンの間 .on
//  2026-12-20 ユーザーの指示で、追っている相手の胸の琥珀色の角かっこ（#folMark）は消した
function followMark() {
  const b = followMark.btn || (followMark.btn = document.querySelector('#touchUi [data-t="follow"]'));
  if (b && b.classList.contains('on') !== FOL.on) b.classList.toggle('on', FOL.on);
}