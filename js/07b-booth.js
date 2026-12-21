'use strict';
// ===== 実況席：試合の出来事を、実況と解説のふたりがしゃべる（人物はオリジナル）=====
const CASTERS = { a: { nm: '早瀬', role: '実況' }, b: { nm: '黒部', role: '解説' } };
const BOOTH = { q: [], shown: [], next: 0, idleT: 0, said: {} };
const ROLE_MARK = { attacker: '攻', shooter: '射', gunner: '銃', sniper: '狙', allround: '万', stealth: '奇', heavy: '砲', trapper: '罠' };
const pickL = a => a[Math.floor(Math.random() * a.length)];
const tn = t => TEAMS[t].nm;
const un = u => u.isPlayer ? 'あなた' : u.name;

// kind ごとのせりふ。{v} などは呼ぶときに埋める
const LINES = {
  start: [
    [['a', 'さあ始まりました、市街模擬戦！ {n}部隊による{mode}です'], ['b', '転送はランダム。まずは味方と合流できるかどうかですね']],
    [['a', '全部隊、転送完了！ {tod}の住宅街が舞台です'], ['b', '{view}。索敵の差が出そうですね']],
  ],
  kill: [
    [['a', '{v}、緊急離脱！ {k}に1点！'], ['b', '{why}。きれいに決まりました']],
    [['a', '落としたーっ！ {k}の{kn}が{v}をしとめた！']],
    [['a', '{v}ダウン！ 取ったのは{k}！'], ['b', '{gear}の間合いに入られた時点で苦しかった']],
  ],
  steal: [
    [['a', '横から{k}がさらっていった！'], ['b', '{v}は別の部隊とやり合っていました。その消耗を待っていたんでしょう']],
  ],
  leakKill: [
    [['a', '{v}、ここでエーテル切れ！'], ['b', '最後に傷をつけたのは{k}。{k}に1点が入ります']],
    [['a', '{v}、漏出がもたずに離脱！ {k}に1点！'], ['b', '{kn}がつけた傷が、あとから効いてきましたね']],
  ],
  envKill: [[['a', 'がれきの下敷きで{v}が離脱！'], ['b', '直前に傷をつけていた{k}の1点になります']]],
  noPoint: [[['a', '{v}、エーテル切れで離脱！'], ['b', 'しばらく敵の攻撃を受けていなかったので、どの部隊にも点は入りません']]],
  self: [[['a', '{v}、自分から緊急離脱！'], ['b', '敵から離れてからの判断。相手に点を渡しませんでした']]],
  env: [[['a', 'がれきの下敷きで{v}が離脱！'], ['b', '直前に敵の攻撃は受けていなかったので、得点はなしです']]],
  wipe: [[['a', '{t}、ここで全員離脱！'], ['b', '残った部隊は、生存点の2点も考えた動きになってきます']]],
  fight: [
    [['a', '{x}と{y}、{g}で交戦開始！']],
    [['a', '{g}で火花が散った！ {x}対{y}！'], ['b', 'ここにもう一部隊が寄ってくると面白くなりますね']],
  ],
  third: [[['b', '{t}がその交戦地点に近づいています。消耗したところを取りにいく動きです']]],
  cloak: [[['a', '{t}の反応がレーダーに出た！'], ['b', '外套を脱いだということは、攻撃に移るということです']]],
  loud: [[['a', '重い一発！ {t}の狙撃です！'], ['b', '撃てば音で居場所がばれる。そのぶん威力は十分です']]],
  limb: [
    [['a', '{v}、{p}を失った！'], ['b', '漏出が始まりました。長くは戦えません']],
    [['b', '{v}の{p}が落ちましたね。これは大きい']],
  ],
  collapse: [
    [['a', '建物ごと崩したーっ！'], ['b', '隠れ場所ごと消してしまう。地形を使った攻めです']],
    [['a', '崩れた！ 土煙が上がっています！'], ['b', '煙の中はお互いに見えません。いまのうちに位置を変えたいところ']],
  ],
  dark: [
    [['a', '{t}が配電盤を落とした！ 施設の中が真っ暗だ！'], ['b', '{t}はもう暗視に切りかえています。ほかの部隊は、オペレーターが切りかえるまでの数秒が苦しい']],
    [['a', '照明が消えた！ 仕掛けたのは{t}！'], ['b', '暗がりでは撃つと光で居場所がばれる。うかつに撃てなくなりました']],
  ],
  trap: [[['a', '{v}、仕掛けを踏んだ！'], ['b', '{t}の罠師が置いていたものです。通り道を読まれていましたね']]],
  tele: [[['a', '消えた!? {v}、瞬移で一気に回りこんだ！']]],
  mark: [[['a', '{v}に標識がついた！'], ['b', '外套を着ていても、これでレーダーに映ります。もう隠れられない']]],
  lead: [[['a', '重りが4つ！ {v}の足が完全に止まった！']]],
  timeL: [[['a', '残り{s}！'], ['b', '{lead}。ここからは生存点の2点も計算に入ってきます']]],
  idle: [
    [['b', 'いまトップは{top}の{p}点。ただ、まだ生存点の2点がありますから']],
    [['b', '外套を着たまま動いている隊員が多いですね。レーダーに映らない、静かな時間です']],
    [['a', '各部隊、じっと機をうかがっています'], ['b', '先に仕掛けた方が、別の部隊にねらわれる。にらみ合いですね']],
    [['b', '{top}は{alive}人残っています。この数の有利をどう使うか']],
  ],
  end: [[['a', '試合終了！ {why}！'], ['b', '勝ったのは{top}。合計{p}点でした']]],
};
function fillL(s, v) { return s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? ''); }
// pri=true は列の先頭へ。cool は同じ種類を続けて言わない秒数
// オンライン：試合の出来事の実況はホストが決めて全員へ送る（09b-netgame.js）。開始のあいさつと間つなぎだけ、それぞれの端末で
const CAST_LOCAL = new Set(['start', 'idle']);
function cast(kind, v, pri, cool) {
  if (!S || S.sim || !LINES[kind] || S.mode === 'practice' || S.mode === 'monster') return;   // 練習と討伐は実況なし（討伐は 2026-12-21 ユーザー「討伐では実況解説は消して」）
  if (S.net === 'guest' && !CAST_LOCAL.has(kind)) return;
  if (S.t - (BOOTH.said[kind] ?? -99) < (cool ?? 6)) return;
  BOOTH.said[kind] = S.t;
  const lines = pickL(LINES[kind]).map(([who, s]) => ({ who, txt: fillL(s, v || {}) }));
  if (pri) BOOTH.q.unshift(...lines); else BOOTH.q.push(...lines);
  if (BOOTH.q.length > 6) BOOTH.q.splice(6);
  if (S.net === 'host' && !CAST_LOCAL.has(kind) && typeof netEvAll === 'function') netEvAll(['cs', lines, pri ? 1 : 0]);
}
function boothReset() {
  BOOTH.q = []; BOOTH.shown = []; BOOTH.next = 0; BOOTH.idleT = 0; BOOTH.said = {}; BOOTH.hideAt = 0;
  document.getElementById('booth')?.classList.remove('on');
  const el = document.querySelector('#booth .lines'); if (el) el.innerHTML = '';
}
function boothTick(dt) {
  if (!S || S.sim) return;
  const now = performance.now() / 1000;
  if (!S.paused) BOOTH.idleT += dt * S.speed;
  if (BOOTH.idleT > 24 && !BOOTH.q.length && !S.over && S.mode === 'squad') {
    const r = ranking()[0];
    cast('idle', { top: tn(r.T.id), p: r.pts, alive: r.alive }, false, 20);
    BOOTH.idleT = 0;
  }
  if (BOOTH.q.length && now >= BOOTH.next && !S.paused) {
    const l = BOOTH.q.shift();
    BOOTH.shown.push(l);
    if (BOOTH.shown.length > 3) BOOTH.shown.shift();
    BOOTH.next = now + Math.min(4.4, 1.7 + l.txt.length * 0.075) / Math.max(1, S.speed * 0.6);
    BOOTH.idleT = 0;
    const el = document.querySelector('#booth .lines');
    if (el) el.innerHTML = BOOTH.shown.map((x, i, a) => `<p class="${x.who}${i === a.length - 1 ? ' now' : ''}"><b>${CASTERS[x.who].role}</b><span>${x.txt}</span></p>`).join('');
    // スマホ：字幕のように1行ずつ出して、読み終わるころに消す（2026-12-22「スマホ版での実況解説の表示が邪魔」）
    BOOTH.hideAt = now + Math.min(4.2, 2.2 + l.txt.length * 0.07);
    document.getElementById('booth')?.classList.add('on');
  }
  if (IN.touch && BOOTH.hideAt && now > BOOTH.hideAt && !S.paused) { BOOTH.hideAt = 0; document.getElementById('booth')?.classList.remove('on'); }
}

// ===== 画面中央の知らせ（離脱・全滅など）=====
function banner(html, col) {
  if (S && S.net === 'host' && typeof netEvAll === 'function') netEvAll(['bn', html, col]);   // オンライン：参加者にも同じ知らせ
  const el = document.getElementById('banner'); if (!el || !S || S.sim) return;
  el.innerHTML = html; el.style.setProperty('--c', col || '#9aa3ad');
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  if (typeof sndUi === 'function') sndUi('banner');
  clearTimeout(banner.tm); banner.tm = setTimeout(() => el.classList.remove('on'), 2800);
}

// ===== 試合の出来事から呼ばれる =====
function castStart() {
  boothReset();
  if (typeof sndMatchStart === 'function') sndMatchStart();
  document.body.classList.toggle('noCast', S.mode === 'monster');   // 討伐は実況の欄ごと出さない
  if (S.mode === 'practice' || S.mode === 'monster') return;
  if (S.mode === 'duel') {   // 1対1：何本目か・相手の役割
    const D = S.opts.duel, a = S.units[0], b = S.units[1];
    BOOTH.q.push({ who: 'a', txt: `1対1、第${D.round}本！ ${tnm(a)}の${ROLES[a.role].nm}と、${b.name}の${ROLES[b.role].nm}。先に${D.need}本とった方の勝ちです` },
      { who: 'b', txt: D.round === 1 ? 'せまい囲いの向かいあった角から。すぐにぶつかりますよ' : `ここまで${D.win[0]}対${D.win[1]}。前の本の動きをどう生かすか` });
    BOOTH.said.start = S.t;
    return;
  }
  if (M.river) {
    BOOTH.q.push({ who: 'a', txt: `さあ始まりました、市街模擬戦！ ${S.teams.length}部隊、ステージは${TOD_JP[S.tod]}の河川敷。${S.weather === 'rain' ? 'ひどい雨です' : '広いマップです'}` },
      { who: 'b', txt: '川をはさんで町が2つ。橋と堤防の切れ目をどこが押さえるか。河川敷は見通しがいいので、狙撃手は堤防の上がほしいでしょう' });
    BOOTH.said.start = S.t;
    return;
  }
  if (M.mall) {
    BOOTH.q.push({ who: 'a', txt: `さあ始まりました、市街模擬戦！ ${S.teams.length}部隊、ステージは${TOD_JP[S.tod]}の商業施設です` },
      { who: 'b', txt: '中は天井があって狙撃が通りにくい。それと配電盤ですね。照明を落とす部隊が出てくるかどうか' });
    BOOTH.said.start = S.t;
    return;
  }
  cast('start', { n: S.teams.length, mode: S.teams.length === 4 ? '四つ巴' : '三つ巴', tod: TOD_JP[S.tod],
    view: S.tod === 'night' ? '夜は見える距離が短い' : S.weather === 'rain' ? '雨で見通しが悪い' : S.weather === 'snow' ? '雪で足あとが残ります' : '見通しはいい' }, true, 0);
}
function castBail(u, credit, why, g) {
  if (!S || S.sim) return;
  if (S.mode === 'practice') { if (credit && credit.isPlayer) toast(u.name + 'を撃破'); return; }   // 練習は知らせを出さない
  // 近くで起きた撃破は、一瞬スローにして上下に黒い帯（アニメの決めの場面のように）
  const f = R.follow, now = performance.now();
  if (credit && !u.indirect && f && (u.isPlayer || credit.isPlayer || Math.hypot(f.x - u.x, f.y - u.y) < 40) && now > (R.cineUntil || 0) + 5000) R.cineUntil = now + 1100;
  const v = tnm(u), tc = TEAMS[u.team].col;
  if (credit) {
    banner(`<i style="background:${tc}"></i><b>${v}</b><span>緊急離脱</span><em style="--k:${TEAMS[credit.team].col}">${tn(credit.team)} +1</em>`, TEAMS[credit.team].col);
    const stolen = !u.indirect && engagedElse(u, credit.team);
    cast(u.indirect ? (u.envT === S.t ? 'envKill' : 'leakKill') : stolen ? 'steal' : 'kill', { v, k: tn(credit.team), kn: un(credit),
      why: why.includes('頭') ? '頭への一撃' : why.includes('胴') ? '胴への深い傷' : 'エーテルを削り切った',
      gear: g && GEARS[g] ? GEARS[g].nm : '武器' }, true, 0);
  } else {
    banner(`<i style="background:${tc}"></i><b>${v}</b><span>緊急離脱</span><em>得点なし</em>`, '#8d939a');
    cast(why === '任意の離脱' ? 'self' : u.envT === S.t ? 'env' : 'noPoint', { v }, true, 0);
  }
  if (teamAlive(u.team) === 0 && S.mode === 'squad') {
    setTimeout(() => banner(`<i style="background:${tc}"></i><b>${tn(u.team)}</b><span>全員離脱</span>`, tc), 2900);
    cast('wipe', { t: tn(u.team) }, false, 0);
  }
}
function castFight(a, b, x, y) {
  cast('fight', { x: tn(a), y: tn(b), g: gridName(x, y) }, false, 10);
  const third = S.units.find(u => u.alive && u.team !== a && u.team !== b && Math.hypot(u.x - x, u.y - y) < 90);
  if (third) cast('third', { t: tn(third.team) }, false, 30);
}
function castTime(left) {
  const r = ranking(), s = left >= 60 ? (left / 60) + '分' : left + '秒';
  const lead = r[0].pts > r[1].pts ? tn(r[0].T.id) + 'が' + (r[0].pts - r[1].pts) + '点リード' : '上位は同点';
  cast('timeL', { s, lead }, true, 0);
  if (typeof sndUi === 'function') sndUi(left <= 30 ? 'time3' : 'time');
}
function castEnd() {
  if (S.mode === 'duel') {
    const D = S.opts.duel, L = D.last;
    BOOTH.q.unshift({ who: 'a', txt: L.w < 0 ? `この本は引き分け！ ${L.why}` : `${duelName(L.w)}がこの本をとった！ ${D.win[0]}対${D.win[1]}` },
      { who: 'b', txt: D.done ? `${duelName(D.win[0] >= D.need ? 0 : 1)}の勝ちです。お見事` : L.why });
    if (typeof sndUi === 'function') sndUi('end');
    return;
  }
  const r = ranking()[0];
  cast('end', { why: S.endWhy, top: tn(r.T.id), p: r.pts }, true, 0);
  if (typeof sndUi === 'function') sndUi('end');
}

// ===== 観戦の自動カメラ：いちばん熱い場所へ切りかえる =====
function directorPick() {
  if (!R.auto) return null;
  const cur = R.follow && R.follow.alive ? R.follow : null;
  if (cur && S.t - (R.cutT || -99) < 7) return cur;
  const hot = S.hot.filter(h => S.t - h.t < 3).sort((a, b) => b.t - a.t)[0];
  if (!hot) return cur;
  let best = null, bd = 1e9;
  for (const u of S.units) if (u.alive && (u.team === hot.a || u.team === hot.b) && !u.mon) { const d = Math.hypot(u.x - hot.x, u.y - hot.y); if (d < bd) { bd = d; best = u; } }
  if (best && cur && (best === cur || Math.hypot(cur.x - hot.x, cur.y - hot.y) < 40)) return cur;
  if (best) R.cutT = S.t;
  return best || cur;
}

// ===== 試合後の解説 =====
function reviewLines() {
  const rk = ranking(), top = rk[0];
  const mvp = S.units.slice().sort((a, b) => b.kills - a.kills || b.alive - a.alive)[0];
  const out = [];
  const winners = rk.filter(r => r.place === 1).map(r => tn(r.T.id));
  out.push(['a', winners.length > 1 ? `${winners.join('・')}が合計${top.pts}点で並びました！` : `${tn(top.T.id)}の勝利！ 撃破${top.T.kp}点に生存点${top.T.sp}点、合計${top.pts}点です`]);
  if (mvp && mvp.kills) out.push(['b', `${tnm(mvp)}が${mvp.kills}人を撃破。${ROLES[mvp.role].nm}として、試合を動かしていました`]);
  const byKill = S.teams.slice().sort((a, b) => b.kp - a.kp)[0];
  if (rk[1] && rk[1].pts === top.pts) out.push(['b', top.alive !== rk[1].alive ? `${tn(rk[1].T.id)}と同点。残っている人数の差で、順位が決まりました` : `残った人数も同じで、${winners.length}部隊が同率首位です`]);
  else if (byKill.kp > top.T.kp && top.T.sp) out.push(['b', `撃破点だけなら${tn(byKill.id)}が上。最後まで残った生存点の${C.SURVIVE}点が、順位を分けました`]);
  const selfOut = S.units.filter(u => !u.alive && u.outWhy === '任意の離脱').length;
  if (selfOut) out.push(['b', `自分から離脱した隊員が${selfOut}人。相手に点を渡さない判断も光りました`]);
  return out.map(([w, t]) => `<p class="${w}"><b>${CASTERS[w].role}<small>${CASTERS[w].nm}</small></b><span>${t}</span></p>`).join('');
}
