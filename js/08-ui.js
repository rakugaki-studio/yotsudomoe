'use strict';
// ===== 画面：タイトル・HUD・結果・ループ =====
const $ = s => document.querySelector(s);
const Q = new URLSearchParams(location.search);
const CFG_KEY = 'yotsudomoe_cfg';
let CFG = { mode: 'squad', teams: 4, size: 3, dur: 600, stage: 'rand', tod: 'rand', weather: 'rand', role: 'attacker', m: null, s: null,
  foe: 'rand', bo: 2, rdur: 180,          // 1対1：相手の役割・先に何本・1本の時間
  dummy: 'stand', dn: 6, inf: 1 };        // 練習：的の動き・数・エーテル無限
try { Object.assign(CFG, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch (e) {}
function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(CFG)); } catch (e) {} }
function loadout() {
  const def = { m: ROLES[CFG.role].m.slice(), s: ROLES[CFG.role].s.slice() };
  const L = { m: (CFG.m || def.m).slice(), s: (CFG.s || def.s).slice() };
  const ok = g => !g || GEARS[g];
  return L.m.every(ok) && L.s.every(ok) && loadCost(L) <= C.COST_MAX ? L : def;   // 上限をこえた古い保存は役割の初期にもどす
}

function toast(txt) {
  const el = $('#toast'); if (!el) return;
  el.textContent = txt; el.classList.add('on');
  clearTimeout(toast.tm); toast.tm = setTimeout(() => el.classList.remove('on'), 1600);
}

// ===== タイトル =====
function buildTitle() {
  const seg = (k, opts) => `<div class="seg" data-k="${k}">` + opts.map(([v, t]) => `<b data-v="${v}">${t}</b>`).join('') + '</div>';
  $('#title').innerHTML = `
  <div class="sheet">
    <header class="th">
      <div class="stamp"><b>実況・解説つき</b>実況 早瀬 ／ 解説 黒部</div>
      <span class="live">部隊対抗戦 中継</span>
      <h1>よつどもえ</h1>
      <p class="sub">市街模擬戦 ― 住宅街で、三つ巴・四つ巴の部隊戦。撃破は1点、最後まで1人でも残れば2点。</p>
    </header>
    <section class="cfg">
      <div class="row mode"><label>モード</label>${seg('mode', [['squad', '部隊戦'], ['duel', '1対1'], ['practice', '練習（ひとり）']])}</div>
      <p class="mnote" id="mnote"></p>
      <div class="row m-squad"><label>部隊の数</label>${seg('teams', [[3, '3（三つ巴）'], [4, '4（四つ巴）']])}</div>
      <div class="row m-squad"><label>1部隊の人数</label>${seg('size', [[2, '2人'], [3, '3人'], [4, '4人']])}</div>
      <div class="row m-squad"><label>試合時間</label>${seg('dur', [[300, '5分'], [600, '10分'], [900, '15分']])}</div>
      <div class="row m-duel"><label>相手の役割</label>${seg('foe', [['rand', 'おまかせ'], ...ROLE_ORDER.map(r => [r, ROLES[r].nm])])}</div>
      <div class="row m-duel"><label>勝負</label>${seg('bo', [[1, '1本勝負'], [2, '先に2本'], [3, '先に3本']])}</div>
      <div class="row m-duel"><label>1本の時間</label>${seg('rdur', [[120, '2分'], [180, '3分'], [300, '5分']])}</div>
      <div class="row m-practice"><label>的の動き</label>${seg('dummy', [['stand', '立ったまま'], ['walk', '歩く'], ['fight', '撃ち返す']])}</div>
      <div class="row m-practice"><label>的の数</label>${seg('dn', [[3, '3体'], [6, '6体'], [10, '10体']])}</div>
      <div class="row m-practice"><label>エーテル</label>${seg('inf', [[1, '減らない'], [0, 'ふつう']])}</div>
      <div class="row"><label>ステージ</label>${seg('stage', [['rand', 'おまかせ'], ['town', '市街地'], ['mall', '商業施設（配電盤あり）']])}</div>
      <div class="row"><label>時間帯</label>${seg('tod', [['rand', 'おまかせ'], ['day', '昼'], ['dusk', '夕方'], ['night', '夜']])}</div>
      <div class="row"><label>天気</label>${seg('weather', [['rand', 'おまかせ'], ['clear', '晴'], ['rain', '雨'], ['snow', '雪']])}</div>
      <div class="row"><label>音</label>${typeof sndPanel === 'function' ? sndPanel() : ''}</div>
      ${typeof tchPanel === 'function' && tchDevice() ? `<div class="row"><label>スマホ操作</label>${tchPanel(false)}</div>` : ''}
    </section>
    <h2>役割</h2>
    <section class="roles">${ROLE_ORDER.map(r => `<div class="role" data-r="${r}"><b>${ROLES[r].nm}<em>コスト ${loadCost(ROLES[r])}</em></b><span>${ROLES[r].d}</span></div>`).join('')}</section>
    <h2>ギアの組み合わせ <small>枠を押してギアを選ぶ。起動できるのは右手（メイン）と左手（サブ）から1つずつ</small></h2>
    <div class="cost" id="cost"></div>
    <section class="lo" id="lo"></section>
    <p class="gdesc" id="gdesc"></p>
    <div class="go">
      <button id="goBtn" class="main">出撃</button>
      <button id="howBtn">あそびかた</button>
      <button id="demoBtn">観戦だけ</button>
    </div>
  </div>`;
  document.querySelectorAll('#title .seg').forEach(sg => {
    const k = sg.dataset.k;
    sg.querySelectorAll('b').forEach(b => {
      b.onclick = () => { CFG[k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; saveCfg(); refreshTitle(); };
    });
  });
  document.querySelectorAll('#title .role').forEach(el => el.onclick = () => { CFG.role = el.dataset.r; CFG.m = null; CFG.s = null; saveCfg(); refreshTitle(); });
  $('#goBtn').onclick = () => startGame(false);
  $('#demoBtn').onclick = () => startGame(true);
  $('#howBtn').onclick = () => { buildHow(); $('#how').classList.remove('hide'); };
  if (typeof sndBind === 'function') sndBind($('#title'));
  if (typeof tchBind === 'function') tchBind($('#title'));
  refreshTitle();
}
function refreshTitle() {
  document.querySelectorAll('#title .seg').forEach(sg => sg.querySelectorAll('b').forEach(b => b.classList.toggle('on', String(CFG[sg.dataset.k]) === b.dataset.v)));
  const md = CFG.mode || 'squad';
  for (const m of ['squad', 'duel', 'practice']) document.querySelectorAll('#title .m-' + m).forEach(el => el.classList.toggle('hide', m !== md));
  $('#mnote').textContent = md === 'duel' ? '相手ひとりとの勝負。街の中のせまい囲い（56m四方）の向かいあった角から始まり、先に決めた本数をとった方の勝ち。時間切れはエーテルの残りが多い方がとる。'
    : md === 'practice' ? '自分ひとりで、的を相手にギアをためす。的は撃たれて離脱しても少しして立ちなおる。時間制限なし。命中と与えた傷が画面上に出る。P でやめる。'
    : '3〜4部隊の勝ち残り戦。撃破は1点、最後まで1人でも残れば2点。';
  $('#goBtn').textContent = md === 'duel' ? '対戦開始' : md === 'practice' ? '練習開始' : '出撃';
  $('#demoBtn').classList.toggle('hide', md === 'practice');
  document.querySelectorAll('#title .role').forEach(el => el.classList.toggle('on', el.dataset.r === CFG.role));
  const L = loadout();
  $('#cost').innerHTML = costBar(loadCost(L));
  const row = (side, lab, keys) => `<div class="lrow"><span class="side">${lab}</span>` +
    L[side].map((g, i) => `<button class="slot${g ? '' : ' empty'}" data-side="${side}" data-i="${i}"><i>${keys[i]}</i>` +
      (g ? `<img src="${gearIcon(g)}" alt=""><b>${GEARS[g].nm}</b><small>${pips(GEARS[g].pt)}</small>` : '<b>― 空き ―</b>') + '</button>').join('') + '</div>';
  $('#lo').innerHTML = row('m', 'メイン<small>右手</small>', ['1', '2', '3', '4']) + row('s', 'サブ<small>左手</small>', ['5', '6', '7', '8']);
  document.querySelectorAll('#lo .slot').forEach(b => {
    b.onclick = () => openPicker(b.dataset.side, +b.dataset.i);
    b.onmouseenter = () => { const g = loadout()[b.dataset.side][+b.dataset.i]; $('#gdesc').textContent = g ? GEARS[g].nm + '（重さ ' + fmtKg(gearWt(g)) + '）：' + GEARS[g].d : '枠を押すと、ギアの一覧が開きます。'; };
  });
  $('#gdesc').textContent = '枠を押すと、ギアの一覧が開きます。';
}
const pips = n => '◆'.repeat(n);
function costBar(used, add) {
  let cells = '';
  for (let i = 0; i < C.COST_MAX; i++) cells += `<i class="${i < used ? 'u' : i < used + (add || 0) ? 'a' : ''}"></i>`;
  return `<span>コスト</span><div class="cells">${cells}</div><b>${used}<small> / ${C.COST_MAX}</small></b>`;
}

// ===== ギア一覧（カードから選ぶ）=====
function openPicker(side, i) {
  const L = loadout(), cur = L[side][i], room = C.COST_MAX - loadCost(L) + gearPt(cur);
  const sideNm = side === 'm' ? 'メイン（右手）' : 'サブ（左手）', key = side === 'm' ? i + 1 : i + 5;
  const card = (g, info) => {
    const G = GEARS[g], dup = g !== cur && L[side].includes(g), over = G.pt > room;
    const why = dup ? 'この手にもう入っている' : over ? `コストが足りない（あと${room}）` : '';
    return `<button class="gcard${g === cur ? ' cur' : ''}${why ? ' no' : ''}" data-g="${g}"${why ? ' disabled' : ''}>
      <img src="${gearIcon(g)}" alt=""><span class="gp">${G.pt}</span><b>${G.nm}</b>${wtLine(g)}<em>内容</em><p>${G.d}</p>${why ? `<small>${why}</small>` : ''}</button>`;
  };
  const groups = GEAR_GROUPS.map(([cat, sub]) => {
    const list = GEAR_ORDER.filter(g => GEARS[g].cat === cat);
    return `<h3 class="gh">${cat}<small>${sub}</small></h3><div class="gcards">${list.map(g => card(g)).join('')}</div>`;
  }).join('');
  const basic = `<h3 class="gh">基本装備<small>全員が持つ・コストなし</small></h3><div class="gcards">` +
    BASIC_GEAR.map(b => `<div class="gcard basic"><img src="${gearIcon(b.id)}" alt=""><span class="gp">0</span><b>${b.nm}</b><em>内容</em><p>${b.d}</p></div>`).join('') + '</div>';
  $('#gearPick').innerHTML = `<div class="sheet wide">
    <h2>ギア一覧 <small>${sideNm} の ${key} 番に入れるギアを選ぶ</small></h2>
    <div class="cost">${costBar(loadCost(L) - gearPt(cur))}</div>
    <p class="gnote">右上の数字がコスト。合計 ${C.COST_MAX} までしか組めません。いま入っているギアと入れかえるときは、その分のコストがもどります。<br>重さは、手に持っている（起動している）ギアだけにかかります。両手の合計が ${C.WT_FREE}kg をこえると、こえた分だけ足が遅く・跳ぶのが低く・ステップが短くなります（「足 −%」は障壁といっしょに持ったとき）。</p>
    ${basic}${groups}
    <div class="go"><button id="gpClear">空きにする</button><button id="gpBack" class="main">もどる</button></div></div>`;
  const put = g => { const L2 = loadout(); L2[side][i] = g; CFG.m = L2.m; CFG.s = L2.s; saveCfg(); closePicker(); refreshTitle(); };
  document.querySelectorAll('#gearPick .gcard[data-g]').forEach(b => {
    b.onclick = () => put(b.dataset.g);
    b.onmouseenter = () => { if (!b.disabled) $('#gearPick .cost').innerHTML = costBar(loadCost(L) - gearPt(cur), GEARS[b.dataset.g].pt); };
  });
  $('#gpClear').onclick = () => put(null);
  $('#gpBack').onclick = closePicker;
  const pk = $('#gearPick'); pk.classList.remove('hide'); pk.scrollTop = 0;
}
function closePicker() { $('#gearPick').classList.add('hide'); }
// カードの重さの行：数字と棒（いちばん重い機関砲で満タン）。手に持つだけで遅くなる重さなら色を変える
function wtLine(g) {
  const w = gearWt(g), mx = Math.max(...Object.values(GEAR_WT)), slow = w + 0.5 > C.WT_FREE;   // 障壁(0.5)といっしょに持ってこえるか
  const sp = Math.round((1 - Math.max(C.WT_MIN, 1 - C.WT_SPD * Math.max(0, w + 0.5 - C.WT_FREE))) * 100);
  return `<span class="gw${w >= 6 ? ' heavy' : ''}"><span>重さ ${fmtKg(w)}</span><span class="wb"><s style="width:${Math.max(4, w / mx * 100)}%"></s></span>${slow && sp > 0 ? `<span class="ws">足 −${sp}%</span>` : ''}</span>`;
}

// ギアの絵：線だけの簡単な図（カードと枠で使う）
function gearIcon(id) {
  gearIcon.c = gearIcon.c || {};
  if (gearIcon.c[id]) return gearIcon.c[id];
  const W = 160, H = 96, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'), L = '#dfe3de', A = '#d9a441', D = '#5d6872', GN = '#3fd98a', GL = 'rgba(120,235,170,.85)';   // GN：シューターの緑
  const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#26303a'); bg.addColorStop(1, '#161b21');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(150,172,166,.08)'; c.lineWidth = 1;
  for (let x = 8; x < W; x += 16) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
  for (let y = 8; y < H; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  c.lineCap = 'round'; c.lineJoin = 'round';
  const ln = (pts, col, w) => { c.strokeStyle = col || L; c.lineWidth = w || 3; c.beginPath(); pts.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); };
  const poly = (pts, col) => { c.fillStyle = col || L; c.beginPath(); pts.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill(); };
  const cube = (x, y, s, col) => { c.fillStyle = col || L; c.fillRect(x - s / 2, y - s / 2, s, s); };
  const glow = (x, y, r) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,240,200,.55)'); g.addColorStop(1, 'rgba(255,240,200,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
  const person = (x, y, col) => { c.fillStyle = col || D; c.beginPath(); c.arc(x, y - 22, 7, 0, 6.283); c.fill(); poly([[x - 9, y - 13], [x + 9, y - 13], [x + 7, y + 10], [x - 7, y + 10]], col || D); };
  const gun = (x, y, len, h, col) => { poly([[x, y], [x + len, y], [x + len, y + h], [x + 22, y + h], [x + 18, y + h + 16], [x + 8, y + h + 16], [x + 10, y + h], [x, y + h]], col || L); };
  switch (id) {
    case 'tachi': glow(84, 46, 46); poly([[34, 70], [124, 22], [128, 26], [40, 76]], '#fbfcff'); ln([[30, 64], [44, 80]], A, 5); ln([[22, 84], [36, 72]], D, 6); break;
    case 'hari': glow(80, 48, 40); poly([[50, 70], [70, 40], [96, 22], [114, 18], [100, 32], [80, 50], [60, 74]], '#fbfcff'); ln([[42, 80], [54, 68]], D, 6); break;
    case 'tateken': glow(80, 48, 42); poly([[44, 22], [116, 22], [116, 60], [80, 80], [44, 60]], '#3b4651'); ln([[44, 22], [116, 22], [116, 60], [80, 80], [44, 60], [44, 22]], '#fbfcff', 3); ln([[80, 30], [80, 70]], A, 3); break;
    case 'choku': for (let k = 0; k < 4; k++) { cube(46 + (k % 2) * 12, 38 + (k >> 1) * 12, 9, GN); ln([[64 + (k % 2) * 4, 38 + (k >> 1) * 12], [136, 38 + (k >> 1) * 12]], GL, 1.5); } break;
    case 'sakuretsu': cube(40, 48, 16, GN); ln([[52, 48], [100, 48]], GL, 2); for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; ln([[118 + Math.cos(a) * 8, 48 + Math.sin(a) * 8], [118 + Math.cos(a) * 22, 48 + Math.sin(a) * 22]], GL, 2.5); } break;
    case 'kyoku': cube(34, 48, 14, GN); for (const s of [-1, 1]) { c.strokeStyle = GL; c.lineWidth = 2; c.beginPath(); c.moveTo(42, 48); c.quadraticCurveTo(86, 48 + s * 46, 130, 48); c.stroke(); } poly([[124, 40], [136, 48], [124, 56]], D); break;
    case 'tsuibi': cube(34, 48, 14, GN); c.strokeStyle = GL; c.lineWidth = 2; for (const s of [-1, 0, 1]) { c.beginPath(); c.moveTo(42, 48); c.bezierCurveTo(70, 48 + s * 40, 100, 20, 128, 30); c.stroke(); } c.strokeStyle = L; c.beginPath(); c.arc(128, 30, 8, 0, 6.283); c.stroke(); break;
    case 'juu': gun(30, 38, 96, 12); poly([[36, 50], [28, 64], [36, 64], [44, 50]], L); for (let k = 0; k < 3; k++) cube(134 + k * 8, 44, 3, A); break;
    case 'kenjuu': gun(56, 36, 52, 12); cube(118, 42, 3, A); break;
    case 'sandan': gun(30, 40, 74, 14); for (let k = -2; k <= 2; k++) ln([[110, 47], [146, 47 + k * 9]], A, 1.5); break;
    case 'kikan': poly([[24, 34], [112, 34], [112, 58], [24, 58]], L); for (let k = 0; k < 3; k++) ln([[112, 39 + k * 8], [140, 39 + k * 8]], L, 4); ln([[40, 58], [34, 76]], L, 6); for (let k = 0; k < 4; k++) cube(148, 32 + k * 10, 3, A); break;
    case 'tekidan': gun(20, 56, 62, 14); c.strokeStyle = A; c.setLineDash([5, 5]); c.lineWidth = 2; c.beginPath(); c.moveTo(84, 58); c.quadraticCurveTo(110, 4, 136, 60); c.stroke(); c.setLineDash([]); poly([[118, 48], [118, 80], [128, 80], [128, 48]], D); glow(138, 66, 16); break;
    case 'chou': poly([[12, 46], [140, 46], [140, 52], [12, 52]], L); poly([[50, 36], [80, 36], [80, 44], [50, 44]], L); poly([[18, 52], [40, 52], [34, 66], [14, 66]], L); ln([[140, 49], [156, 49]], A, 1.5); break;
    case 'juu2': poly([[10, 42], [140, 42], [140, 54], [10, 54]], L); poly([[50, 32], [82, 32], [82, 40], [50, 40]], L); poly([[16, 54], [40, 54], [34, 70], [12, 70]], L); ln([[140, 48], [156, 48]], A, 4); break;
    case 'soku': poly([[16, 46], [132, 46], [132, 51], [16, 51]], L); poly([[54, 38], [78, 38], [78, 44], [54, 44]], L); ln([[132, 48], [158, 48]], '#fff7dc', 1); break;
    case 'shield': person(50, 60); c.strokeStyle = '#fbfcff'; c.lineWidth = 4; c.beginPath(); c.arc(50, 50, 46, -0.9, 0.9); c.stroke(); c.strokeStyle = 'rgba(251,252,255,.25)'; c.lineWidth = 12; c.beginPath(); c.arc(50, 50, 46, -0.9, 0.9); c.stroke(); break;
    case 'ryuheki': ln([[10, 80], [150, 80]], D, 2); poly([[66, 80], [66, 22], [108, 22], [108, 80]], L); for (let k = 0; k < 3; k++) ln([[56 - k * 14, 70 - k * 10], [56 - k * 14, 84]], A, 2); break;
    case 'gaitou': poly([[80, 14], [104, 30], [112, 84], [48, 84], [56, 30]], '#454d57'); ln([[80, 14], [104, 30], [112, 84], [48, 84], [56, 30], [80, 14]], L, 2.5); c.fillStyle = '#161b21'; c.beginPath(); c.arc(80, 34, 10, 0, 6.283); c.fill(); for (let k = 0; k < 3; k++) { c.strokeStyle = 'rgba(217,164,65,.5)'; c.lineWidth = 2; c.beginPath(); c.arc(80, 50, 52 + k * 10, -0.5, 0.5); c.stroke(); } break;
    case 'tobiita': poly([[30, 74], [70, 74], [70, 80], [30, 80]], A); c.strokeStyle = L; c.setLineDash([6, 5]); c.lineWidth = 2.5; c.beginPath(); c.moveTo(50, 70); c.quadraticCurveTo(96, -6, 136, 60); c.stroke(); c.setLineDash([]); poly([[128, 54], [140, 64], [140, 50]], L); break;
    case 'toumei': c.setLineDash([4, 4]); c.strokeStyle = L; c.lineWidth = 2; c.beginPath(); c.arc(80, 30, 10, 0, 6.283); c.stroke(); ln([[66, 44], [94, 44], [90, 80], [70, 80], [66, 44]], L, 2); c.setLineDash([]); break;
    case 'ito': ln([[24, 30], [24, 84]], D, 5); ln([[136, 40], [136, 84]], D, 5); ln([[24, 44], [136, 62]], '#fbfcff', 1.5); glow(80, 53, 20); break;
    case 'omori': poly([[62, 40], [98, 40], [108, 80], [52, 80]], L); c.strokeStyle = L; c.lineWidth = 4; c.beginPath(); c.arc(80, 34, 9, Math.PI, 0); c.stroke(); c.fillStyle = '#161b21'; c.font = '700 22px sans-serif'; c.textAlign = 'center'; c.fillText('重', 80, 70); break;
    case 'shunii': person(40, 64, '#3b4651'); c.setLineDash([6, 6]); ln([[54, 52], [104, 52]], A, 3); c.setLineDash([]); person(120, 64, L); break;
    case 'hyoushiki': c.strokeStyle = A; c.lineWidth = 3; c.beginPath(); c.arc(100, 48, 22, 0, 6.283); c.stroke(); c.beginPath(); c.arc(100, 48, 8, 0, 6.283); c.stroke(); ln([[100, 18], [100, 30]], A, 3); ln([[100, 66], [100, 78]], A, 3); ln([[70, 48], [82, 48]], A, 3); ln([[118, 48], [130, 48]], A, 3); cube(30, 48, 12); ln([[38, 48], [76, 48]], L, 1.5); break;
    case 'shikake': ln([[10, 70], [150, 70]], D, 2); c.strokeStyle = A; c.lineWidth = 2; c.setLineDash([4, 4]); c.beginPath(); c.ellipse(80, 70, 44, 12, 0, 0, 6.283); c.stroke(); c.setLineDash([]); ln([[72, 62], [88, 78]], A, 3); ln([[88, 62], [72, 78]], A, 3); break;
    case 'radar': for (let k = 1; k <= 3; k++) { c.strokeStyle = k === 3 ? L : D; c.lineWidth = 2; c.beginPath(); c.arc(80, 52, k * 14, 0, 6.283); c.stroke(); } ln([[80, 52], [118, 30]], A, 2); for (const [x, y] of [[100, 40], [64, 70]]) { c.strokeStyle = A; c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x + 5, y); c.lineTo(x, y + 5); c.lineTo(x - 5, y); c.closePath(); c.stroke(); } break;
    case 'hop': for (let k = 0; k < 3; k++) { c.strokeStyle = k === 2 ? L : 'rgba(217,164,65,.8)'; c.lineWidth = 2; c.beginPath(); c.ellipse(52 + k * 28, 78 - k * 22, 12, 3.5, 0, 0, 6.283); c.stroke(); } c.setLineDash([5, 5]); ln([[40, 84], [52, 78], [80, 56], [108, 34], [124, 18]], L, 2); c.setLineDash([]); person(128, 34, L); break;
    case 'bail': person(80, 80, '#3b4651'); ln([[80, 54], [80, 10]], A, 3); poly([[70, 20], [80, 6], [90, 20]], A); break;
  }
  return (gearIcon.c[id] = cv.toDataURL());
}
function buildHow() {
  $('#how').innerHTML = `<div class="sheet how">
  <h2>あそびかた</h2>
  <h3>勝ち負け</h3>
  <p>3〜4の部隊がいっせいに戦い、点の合計で順位を決めます。敵を緊急離脱させると <b>+1点</b>、試合の終わり（時間切れか、残りが1部隊）に1人でも残っていれば <b>+${C.SURVIVE}点</b>（残りの人数は関係なし）。トドメが漏出によるエーテル切れや崩れた建物のがれきでも、最後に傷をつけた敵の部隊に +1点 が入ります（漏出していないときは${C.ASSIST_T}秒以内の傷だけ）。自分から緊急離脱したときだけは、誰にも点は入りません。合計が同じなら、残っている人数の多い部隊が上です。</p>
  <h3>戦闘体とエーテル</h3>
  <p>体力のかわりにエーテルがあり、ギアを使う・傷から漏れる ことで減ります。0になると緊急離脱。頭か胴に深い傷を受けると、その場で離脱です。腕を失うとその手のギアは使えず（変形刃だけは使える）、脚を失うと遅くなります。失った部位や傷からは、エーテルが漏れ続けます。</p>
  <h3>ギアの起動</h3>
  <p>右手（メイン）4枠と左手（サブ）4枠から、<b>1つずつ</b>起動できます。同じ手の別のギアを起動すると、前のものは切れます。たとえば「太刀＋障壁」から左手で隠れ外套を起動すると、障壁は消えます。透明化はほかのギアを全部止め、重り弾は反対の手の射撃ギアといっしょにしか使えません。障壁を両手で起動すると全方位の守りになります。</p>
  <h3>ギアのコスト</h3>
  <p>ギアにはそれぞれコストがあり、8つの枠に入れたギアの合計が <b>${C.COST_MAX}</b> までしか組めません。強いギアほどコストが高く、たとえば重銃は${GEARS.juu2.pt}、透明化は${GEARS.toumei.pt}、障壁や跳板は1です。両手に同じギアを入れると、それぞれ数えます。レーダーと緊急離脱は全員が持つ基本装備で、コストはかかりません。タイトルの枠を押すとギアの一覧が開きます。</p>
  <h3>ギアの重さ</h3>
  <p>ギアにはそれぞれ重さがあります（変形刃や障壁は${fmtKg(GEARS.hari.wt)}以下、太刀は${fmtKg(GEARS.tachi.wt)}、長銃は${fmtKg(GEARS.chou.wt)}、重銃は${fmtKg(GEARS.juu2.wt)}、機関砲は${fmtKg(GEARS.kikan.wt)}）。数えるのは <b>いま手に持っている（起動している）ギアだけ</b>です。両手の合計が ${C.WT_FREE}kg をこえると、こえた1kgごとに足が約${Math.round(C.WT_SPD * 100)}%遅くなり、跳ぶ力とステップの距離も少し落ちます。重い武器のまま走りまわらず、移動のあいだは軽いギアに持ちかえると速く動けます。いまの重さは左下に出ます。</p>
  <h3>索敵</h3>
  <p>名前の札は見えている敵、点線の札は味方が見ている敵、ひし形はレーダーだけの反応、×は最後に見た位置です（建物ごしにも出ます）。右上はレーダー。味方から${C.RADAR}m以内の敵が映りますが、隠れ外套を着た相手は映りません（撃つと一瞬だけ反応が出ます）。夜は見える距離が短く、撃つと銃口の光で見つかりやすくなります。雪の日は足あとが残ります。</p>
  <h3>商業施設のステージ</h3>
  <p>まん中に天井のある大きな建物があり、中は店と通路と吹きぬけです。中は照明で明るく見通せますが、どこかの壁ぎわにある <b>配電盤</b>（作戦図の「電」）にさわると照明が消えます。落とした部隊はすぐに暗視（緑の画面）に切りかわり、ほかの部隊はオペレーターが切りかえるまでの約10秒、${C.DARK_VIS}mほどしか見えません。暗いところで撃つと銃口の光で見つかりやすくなります。建物が崩れたり擲弾が爆ぜたりすると、しばらく土煙が残って視線をさえぎります。</p>
  <h3>弾の割り振りと分割</h3>
  <p>弾をつくるギア（直射弾・炸裂弾・曲射弾・追尾弾）は、R で「威力・弾速・射程」のどれを重く見るかを切りかえられます。T では弾を <b>2〜4つに分割</b> でき、弾の数がふえるかわりに1つの威力は割った数だけ減り（2つで1/2・3つで1/3・4つで1/4、合計は同じ）、散らばりも広がります。広く撒いて当てたい・障壁の横からかすめたいときは分割、障壁を一点で割りたいときは分割なし、と使い分けます。炸裂弾を分割すると爆ぜる範囲はせまくなります。</p>
  <h3>合成弾</h3>
  <p>右手（メイン）と左手（サブ）の両方で弾をつくるギアを起動しているとき、<b>Q</b>（スマホは「合成」）で2つを合わせて1つの弾にできます。ちがう弾どうしなら両方の特性をあわせ持ち、同じ弾どうしなら元の特性が強くなります。合成には <b>${C.COMP_T}秒</b> かかり、その間は両手とも撃てません（動いたり跳んだりはできる）。エーテルは両方のギアの1回分の合計の${Math.round(C.COMP_COST * 100)}%を始めに払います。できあがったら左クリック（または Q）で撃ち、撃ったあとは両手とも${C.COMP_CD}秒撃てません。合成中・合成のあとにどちらかのギアを持ちかえると、合成は消えます。割り振り（R）と分割（T）は合成弾にもかかります。</p>
  <table class="keys">${Object.entries(CBUL).map(([k, c]) => `<tr><td>${c.nm}</td><td>${c.d}</td></tr>`).join('')}</table>
  <h3>そのほかのギア</h3>
  <p>拳銃・散弾銃（近いほど強い）・機関砲（強いが足がおそくなる）・擲弾銃（山なりに飛んで壁の向こうで爆ぜる）。瞬移は向いた方へ一瞬で移ります。標識弾は反対の手の射撃に目印をつけ、当たった敵は外套を着ていても12秒間レーダーに映ります。仕掛けは見えない罠を置き、近づいた敵の足もとで爆ぜます。</p>
  <h3>ジャンプと高さ</h3>
  <p>だれでも最初からジャンプできます（スペース）。ジャンプは <b>1段だけ</b> で、空中ではもう跳べません。コンテナや低い家の屋根になら乗れます。隆壁を人の足もとに立てると、その人は空へはね上がります（自分の足もとを見て立てれば自分も跳べます）。跳板は空中でも <b>何度でも続けて</b> 使え（エーテルは毎回減ります）、見上げて使うほど高く跳ぶので、高い建物の屋上へも上がれます。屋根の上からは塀ごしに見下ろせますが、こちらも見つかりやすくなります。高さがちがう相手には刃がとどきません。</p>
  <h3>緊急離脱（任意）</h3>
  <p>Bを長押しすると自分から離脱できます。相手に点を渡さずに抜けられますが、半径${C.BAIL_LOCK}m以内に敵がいるとできません。</p>
  <h3>音</h3>
  <p>銃声や足音は、鳴った方向・距離から聞こえます（建物の向こうの音はこもる）。ヘッドホンだと敵の位置がわかりやすい。弾がすぐそばをかすめると風を切る音、透明化中の相手は足音がしません。BGM は近くで交戦が始まると激しくなり、残り1分で速くなります。音量はタイトルと一時停止の画面で、V キーで消音。</p>
  <h3>モード</h3>
  <p><b>部隊戦</b>：3〜4部隊の勝ち残り戦（ふつうの試合）。<b>1対1</b>：相手ひとりとの勝負。相手の役割・何本先取か・1本の時間をえらべます。戦うのは街の中のせまい囲い（56m四方、光る壁の外へは出られず弾も通らない）で、向かいあった角から始まり、相手を離脱させた方がその本をとります。時間切れはエーテルの残り（割合）が多い方。<b>練習</b>：自分ひとりで的を相手にギアをためします。的は「立ったまま・歩く・撃ち返す」から選べ、撃たれて離脱しても少しして立ちなおります。画面の上に撃破・命中率・与えた傷が出ます。エーテルを減らないようにもできます。一時停止（P）から的の動きを変える・置きなおす・やめる。</p>
  <h3>操作（パソコン）</h3>
  <table class="keys">
   <tr><td>WASD</td><td>移動（カメラの向きに対して）</td><td>マウス</td><td>見回す・狙う（画面をクリックで開始）</td></tr>
   <tr><td>ホイール / C</td><td>拡大（狙撃銃はスコープをのぞく）</td><td>P</td><td>一時停止</td></tr>
   <tr><td>左クリック</td><td>メインを使う</td><td>右クリック</td><td>サブを使う</td></tr>
   <tr><td>1〜4</td><td>メインの切りかえ</td><td>5〜8</td><td>サブの切りかえ</td></tr>
   <tr><td>Q / E</td><td>メイン / サブの技（飛び斬り・投げ・推進）</td><td>スペース</td><td>ジャンプ（地面から1段）</td></tr>
   <tr><td>Shift</td><td>ステップ</td><td>V</td><td>音を消す／出す</td></tr>
   <tr><td>F</td><td>障壁 広い／集中・盾剣 盾／剣</td><td>R</td><td>弾の割り振り（威力・弾速・射程）</td></tr>
   <tr><td>T</td><td>弾の分割（1→2→3→4つ）</td><td>X / Z</td><td>曲射弾の曲げ方を切りかえ / 自動にもどす</td></tr>
   <tr><td>G</td><td>味方を集める</td><td>B 長押し</td><td>緊急離脱</td></tr>
   <tr><td>M</td><td>地図を大きく</td><td>Esc</td><td>マウスを離す（一時停止）</td></tr>
  </table>
  <p>スマホ：左半分をなぞって移動（すばやく弾くとステップ）、右半分をなぞって見回し。「撃つ」「サブ」は押したまま指を滑らせると、撃ちながら狙いを動かせます。ギアは下の枠をタップするか、「ギア」の帯を上下になぞる（メイン）・左右になぞる（サブ）。作戦図はタップで大きく、もう一度タップかスマホの「戻る」で閉じる。「停止」で一時停止。視点の速さ・加速・エイムアシストの強さ・ステップのしかたはタイトルと一時停止の画面で変えられ、一時停止の画面の「ボタンの配置を変える」でボタンを好きな所へ動かせます。</p>
  <div class="go"><button id="howClose" class="main">とじる</button></div></div>`;
  $('#howClose').onclick = () => $('#how').classList.add('hide');
}

// 確認用：?show=距離 敵を1人、目の前（その距離・既定9m）に立たせて動かなくする。演出を撮るため
//  &esh=1 敵の障壁を張る ／ &shot=回数 自分のメインを敵へ撃つ ／ &efire=1 敵がこちらへ撃つ ／ &crack=1〜3 敵のひび（エーテルを減らし漏出させる）
//  &bail=秒 その時に敵を離脱させる ／ &pbail=秒 自分が離脱 ／ &low=1 自分のエーテルを残りわずかに ／ &freeze=秒 その時に止める（演出の途中を撮る）
//  &ui=ミリ秒 freeze のあと、画面の文字（撃破の判・警告など）の動きをその時点で止める
function showcase() {
  const u = S.player, e = S.units.find(x => x.alive && x.team !== u.team); if (!e) return;
  const d = +Q.get('show') > 2 ? +Q.get('show') : 9;
  for (let k = 0; k < 24; k++) {   // 開けた所をさがす（前が空いている向き）
    const a = u.ang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.26, x = u.x + Math.cos(a) * d, y = u.y + Math.sin(a) * d;
    if (!circleHits(x, y, 1.2) && !inWater(x, y) && rayFree(u.x, u.y, x, y)) { e.x = x; e.y = y; u.ang = IN.yaw = a; break; }
  }
  e.z = 0; e.vx = e.vy = 0; e.ang = Math.atan2(u.y - e.y, u.x - e.x); e.frozen = true;
  for (const x of S.units) if (x !== u && x !== e && x.alive) { x.x = 4 + x.id * 3; x.y = 4; x.frozen = true; }   // ほかの人は地図のすみへ
  u.tr = u.maxT * 4; u.maxT *= 4;
  if (Q.get('esh')) { e.slots.s[0] = 'shield'; e.act.s = -1; setAct(e, 's', 0); e.shv = 1; e.shMode = 'wide'; }
  const cr = +Q.get('crack') || 0;
  if (cr) { e.tr = e.maxT * [1, 0.3, 0.15, 0.06][cr]; e.parts.larm.wound = 10; e.parts.torso.wound = 5; e.leak = 0.6; S.mistWarm = 1.2; }
  let last = -9;
  const act = t => {   // t：始めてからの秒
    e.vx = e.vy = 0; if (e.alive) e.ang = Math.atan2(u.y - e.y, u.x - e.x);
    u.ang = IN.yaw = Math.atan2(e.y - u.y, e.x - u.x);
    if (Q.get('shot') && t > 0.3 && (S.nShow || 0) < +Q.get('shot') && t - last > 0.09) { u.cd.m = 0; u.tr = u.maxT; if (useGear(u, 'm', e.x, e.y, false)) { S.nShow = (S.nShow || 0) + 1; last = t; } }
    if (Q.get('efire') && t > 0.3 && e.alive) { e.cd.m = 0; e.tr = e.maxT; useGear(e, 'm', u.x, u.y, false); }
    if (Q.get('bail') && t >= +Q.get('bail') && e.alive) bailout(e, u, '確認', u.gear('m'));
    if (Q.get('pbail') && t >= +Q.get('pbail') && u.alive) bailout(u, e, '胴に致命傷', e.gear('m'));   // 自分の離脱の表示
  };
  if (Q.get('low')) { u.tr = u.maxT * 0.2; u.leak = 0.4; }   // 自分の残量わずかの表示
  if (Q.get('freeze')) {   // 撮るとき：試合の時間をその秒まで一気に進めて止め、演出をその時点から見せる
    const T = +Q.get('freeze');
    if (typeof SND !== 'undefined') SND.hold = true;
    for (let t = 0; t < T && !S.over; t += STEP) { act(t); step(STEP); }
    if (typeof SND !== 'undefined') SND.hold = false;
    for (const f of S.fx) { f.tFx = f.t; f.t = 0; }
    S.speed = 0; console.log('SHOWOUT t=' + S.t.toFixed(2) + ' fx=' + S.fx.map(f => f.k).join(',') + ' shots=' + (S.nShow || 0) + ' alive=' + e.alive + ' tr=' + (e.tr / e.maxT).toFixed(2));
    if (Q.get('ui')) setTimeout(() => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = +Q.get('ui'); } }, 900);   // 画面の文字の動きをその時点（ミリ秒）で止める
    if (Q.get('pbail')) setTimeout(() => { const b = R.bc, c = V3.cam.position, r = v => v.x.toFixed(1) + ',' + v.y.toFixed(1) + ',' + v.z.toFixed(1);
      console.log('BAILCAM ' + (b ? 'p=' + r(b.p) + ' at=' + u.x.toFixed(1) + ',' + u.y.toFixed(1) + ' d=' + Math.hypot(b.p.x - u.x, b.p.z - u.y).toFixed(1) : 'none') + ' cam=' + r(c) + ' follow=' + (R.follow && R.follow.isPlayer)); }, 1500);
    return;
  }
  const t0 = S.t, iv = setInterval(() => { if (!S || S.over) { clearInterval(iv); return; } act(S.t - t0); }, 16);
}
// 確認用：?quick=1&lineup=1 ほかの隊員を前に横一列にならべ、正面から撮る（顔・髪型・制服のちがいを見る）。&ld=距離
function lineup() {
  const u = S.player, rest = S.units.filter(x => x !== u && x.alive), D = +Q.get('ld') || 7, n = rest.length;
  for (let k = 0; k < 36; k++) {   // 全員が空いた所に立てる向きをさがす
    const a = u.ang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.17, px = -Math.sin(a), py = Math.cos(a);
    const pos = rest.map((x, i) => { const o = (i - (n - 1) / 2) * 0.85; return [u.x + Math.cos(a) * D + px * o, u.y + Math.sin(a) * D + py * o]; });
    if (k < 35 && pos.some(([x, y]) => circleHits(x, y, 0.6) || inWater(x, y))) continue;
    rest.forEach((x, i) => { x.x = pos[i][0]; x.y = pos[i][1]; x.z = 0; x.vx = x.vy = 0; x.ang = Math.atan2(u.y - x.y, u.x - x.x); x.frozen = true; });
    u.ang = IN.yaw = a; R.line = { cx: u.x, cy: u.y, tx: u.x + Math.cos(a) * D, ty: u.y + Math.sin(a) * D };
    break;
  }
}
// ===== 試合開始 =====
// cont：1対1の次の本（前の本の設定をそのまま使う）
function startGame(demo, cont) {
  const pick = (v, list) => v === 'rand' ? pickR(list) : v;
  let o = cont;
  if (!o) {
    const tod = pick(CFG.tod, ['day', 'day', 'dusk', 'night']);
    const weather = pick(CFG.weather, ['clear', 'clear', 'rain', 'snow']);
    const stage = pick(CFG.stage || 'rand', ['town', 'mall']);
    const L = loadout(), mode = Q.get('mode') || CFG.mode || 'squad';
    o = { mode, teams: CFG.teams, size: CFG.size, dur: CFG.dur, stage, tod, weather, player: demo ? null : { role: CFG.role, m: L.m, s: L.s } };
    if (mode === 'duel') Object.assign(o, { dur: CFG.rdur, foe: CFG.foe === 'rand' ? pickR(ROLE_ORDER) : CFG.foe, foeName: pickR(NAMES), seed: (Math.random() * 1e9) | 0,
      duel: { need: CFG.bo, win: [0, 0], round: 1, log: [] } });
    if (mode === 'practice') Object.assign(o, { dummy: CFG.dummy, dn: CFG.dn, inf: !!CFG.inf, player: { role: CFG.role, m: L.m, s: L.s } });
    modeOpts(o);
  }
  newMatch(o);
  castStart();
  if (Q.get('sub') && S.player) activate(S.player, 's', +Q.get('sub'));   // 確認用：?sub=-1 でサブを止める（外套なしで撮る）
  if (Q.get('main') && S.player) activate(S.player, 'm', +Q.get('main'));   // 確認用：?main=1 でメインの2番目を起動
  if (Q.get('slashfx') && S.player) setTimeout(() => { const u = S.player; u.tr = 99; useGear(u, 'm', u.x + Math.cos(u.ang) * 20, u.y + Math.sin(u.ang) * 20, true); for (const f of S.fx) f.tFx = +Q.get('slashfx'); S.paused = true; }, 400);   // 確認用：?slashfx=秒 で技の演出のその時点で止める
  if (Q.get('slash') && S.player) setInterval(() => { if (S && S.player && S.player.alive) { S.player.tr = 99; S.player.cd.m = 0; useGear(S.player, 'm', S.player.x + Math.cos(S.player.ang) * 20, S.player.y + Math.sin(S.player.ang) * 20, true); } }, 1700);   // 確認用：?slash=1 で技を出し続ける
  // 確認用：?wall=1 前に隆壁・2 自分の足もと（はね上がる）・3 前にこわれかけ・4 前に立ててすぐ割る。&wallp=秒 でその時に止める
  if (Q.get('wall') && S.player) setTimeout(() => {
    const u = S.player, md = +Q.get('wall'); u.tr = 99;
    if (md === 2) raiseWall(u, 's', u.x, u.y);
    else { raiseWall(u, 's', u.x + Math.cos(u.ang) * 6, u.y + Math.sin(u.ang) * 6); const w = M.walls[M.walls.length - 1]; if (w && md === 3) w.hp = w.max * 0.2; if (w && md === 4) setTimeout(() => damageOb(w, 999, u), 400); }
    if (Q.get('wallp')) { const t0 = S.t, iv = setInterval(() => { if (S.t - t0 >= +Q.get('wallp')) { S.paused = true; clearInterval(iv); console.log('WALLOUT z=' + u.z.toFixed(2) + ' vz=' + u.vz.toFixed(1) + ' walls=' + M.walls.length); } }, 10); }   // 試合の時間で止める
  }, 400);
  // 確認用：?ledge=高さ 近くの建物の壁の正面9mに立ち、その高さに棚を生やす。&shove=1 敵を壁ぎわに置いて押す・&stand=1 自分が棚に乗る・&wallp=秒 で止める
  if (Q.get('ledge') && S.player) setTimeout(() => {
    const u = S.player, h = +Q.get('ledge'); u.tr = 99;
    const bs = M.blds.filter(b => b.alive && b.kind !== 'ramp' && b.kind !== 'mallwall' && obTop(b) > h + 1.2).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y));
    let F = null;
    for (const b of bs) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      for (const [fx, fy, nx, ny] of [[cx, b.y, 0, -1], [cx, b.y + b.h, 0, 1], [b.x, cy, -1, 0], [b.x + b.w, cy, 1, 0]]) {
        const sx = fx + nx * 9, sy = fy + ny * 9;
        if (!circleHits(sx, sy, 1) && !circleHits(fx + nx * 2, fy + ny * 2, 1) && rayFree(sx, sy, fx + nx * 0.5, fy + ny * 0.5)) { F = { fx, fy, nx, ny, sx, sy }; break; }
      }
      if (F) break;
    }
    if (!F) { console.log('LEDGEOUT none'); return; }
    u.x = F.sx; u.y = F.sy; u.z = 0; u.ang = Math.atan2(-F.ny, -F.nx); IN.yaw = u.ang;
    const e = S.units.find(x => x.alive && x.team !== u.team);
    if (Q.get('shove') && e) { e.x = F.fx + F.nx * 0.9 + F.ny * 1.5; e.y = F.fy + F.ny * 0.9 + F.nx * 1.5; e.z = 0; e.vx = e.vy = 0; e.slowT = 1; }
    R.aim = { x: F.fx - F.nx * 0.3, z: F.fy - F.ny * 0.3, d: 9, h };
    const ok = raiseWall(u, 's', R.aim.x, R.aim.z), w = M.walls[M.walls.length - 1];
    if (Q.get('stand') && w) { u.x = w.x; u.y = w.y; u.z = w.z1 + 0.4; u.air = true; IN.yaw = u.ang = Math.atan2(F.ny, F.nx); }
    console.log('LEDGEOUT ok=' + ok + (w ? ' ledge=' + !!w.ledge + ' z0=' + w.z0?.toFixed(2) + ' z1=' + w.z1?.toFixed(2) + ' len=' + w.len + ' th=' + w.th : '') + (e && Q.get('shove') ? ' e.vx=' + e.vx.toFixed(1) + ' e.vy=' + e.vy.toFixed(1) + ' e.vz=' + e.vz.toFixed(1) : ''));
    if (Q.get('wallp')) { const t0 = S.t, iv = setInterval(() => { if (S.t - t0 >= +Q.get('wallp')) { S.paused = true; clearInterval(iv); console.log('LEDGEP u.z=' + u.z.toFixed(2) + ' gz=' + u.gz.toFixed(2) + (e ? ' e=' + e.x.toFixed(1) + ',' + e.y.toFixed(1) + ',' + e.z.toFixed(1) : '')); } }, 10); }
  }, 400);
  // 確認用：?route=auto|left|right|over 曲射弾を起動して、その曲げ方にする（軌道の線を見る）。&fire=1 で撃つ
  if (Q.get('route') && S.player) setTimeout(() => {
    const u = S.player, i = u.slots.m.indexOf('kyoku'); if (i < 0) return;
    setAct(u, 'm', i); u.tr = 99; u.curveMode = CURVE_MODES.includes(Q.get('route')) ? Q.get('route') : 'auto';
    if (Q.get('fire')) setTimeout(() => { const [ax, ay] = aimPoint(u); u.cd.m = 0; console.log('ROUTEOUT fire=' + useGear(u, 'm', ax, ay, false) + ' bullets=' + S.bullets.filter(b => b.path).length); }, 300);
  }, 500);
  // 確認用：?tk=ken|tate 自分のメイン1枠目を盾剣にして、そのモードにする（&tkp=秒 で切りかえて変形の途中を見る）
  if (Q.get('tk') && S.player) {
    const u = S.player; u.slots.m[0] = 'tateken'; u.act.m = -1; setAct(u, 'm', 0); u.tkMode = Q.get('tk') === 'tate' ? 'tate' : 'ken';
    if (Q.get('tkp')) setTimeout(() => { u.tkMode = u.tkMode === 'tate' ? 'ken' : 'tate'; setTimeout(() => { S.speed = 0; }, +Q.get('tkp') * 1000); }, 800);
  }
  // 確認用：?wave=1太刀の飛び斬りを撃って、前へ進めたところで止める（&wavep=m）
  if (Q.get('wave') && S.player) setTimeout(() => {
    const u = S.player, i = u.slots.m.indexOf('tachi'); if (i < 0) return;
    setAct(u, 'm', i); u.tr = 99; u.cd.m = 0;
    const [ax, ay] = aimPoint(u); console.log('WAVEOUT ok=' + useGear(u, 'm', ax, ay, true));
    const b = S.bullets.find(b => b.wave), dd = +(Q.get('wavep') || 8); if (b) { b.x += b.vx / b.spd * dd; b.y += b.vy / b.spd * dd; b.z += b.kz * dd; b.ox = undefined; } S.speed = 0;
  }, 600);
  // 確認用：?at=mall で自分を施設の中へ、?dark=秒 でその時刻に停電
  if (Q.get('at') === 'mall' && M.mall && S.player) { const p = freePoint((M.mall.x0 + M.mall.x1) / 2, (M.mall.y0 + M.mall.y1) / 2); S.player.x = p.x; S.player.y = p.y; }
  // 確認用：?at=terr 高台の前・canal 運河のほとり・pad 跳躍台の手前・drum ドラム缶の前（敵はしばらく動かない）
  if (['terr', 'canal', 'pad', 'drum'].includes(Q.get('at')) && S.player) {
    const u = S.player, at = Q.get('at');
    let tx = null, ty = null;
    if (at === 'terr' && M.terr.length) { const T = M.terr[0]; tx = (T.x0 + T.x1) / 2 * CS; ty = (T.y0 + T.y1) / 2 * CS; }
    if (at === 'canal') for (let i = 0; i < N * N && tx === null; i++) if (M.water[i] === 2) { tx = (i % N + 0.5) * CS; ty = (Math.floor(i / N) + 0.5) * CS; }
    if (at === 'pad' && M.pads.length) { tx = M.pads[0].x; ty = M.pads[0].y; }
    if (at === 'drum' && M.drums.length) { tx = M.drums[0].x; ty = M.drums[0].y; }
    if (tx !== null) {
      const back = at === 'terr' ? 26 : at === 'canal' ? 14 : 9;
      for (let k = 0; k < 16; k++) { const a = k * 0.39, x = tx - Math.cos(a) * back, y = ty - Math.sin(a) * back; if (!circleHits(x, y, 1.2) && !inWater(x, y)) { u.x = x; u.y = y; u.ang = a; IN.yaw = a; break; } }
      if (Q.get('pitch')) IN.pitch = +Q.get('pitch');
    }
  }
  if (Q.get('at') === 'roof' && S.player) {   // 確認用：?at=roof で近くの家の屋根の上へ
    const h = M.blds.filter(b => b.alive && b.kind === Q.get('kind') || (!Q.get('kind') && b.kind === 'house' && b.alive)).sort((a, b) => Math.hypot(a.x - S.player.x, a.y - S.player.y) - Math.hypot(b.x - S.player.x, b.y - S.player.y))[0];
    if (h) { S.player.x = h.x + h.w / 2; S.player.y = h.y + h.h / 2; S.player.z = obTop(h) + 0.5; S.player.air = true; }
  }
  if (Q.get('dark') && M.mall) { const u = S.units.find(x => !x.isPlayer && x.team !== 0) || S.units[0]; S.panelGoer = null; S.darkAt = +Q.get('dark'); S.darkU = u; }
  if (Q.get('ff')) { if (typeof SND !== 'undefined') SND.hold = true; const n = +Q.get('ff') / STEP; for (let i = 0; i < n && !S.over; i++) step(STEP); BOOTH.next = 0; if (typeof SND !== 'undefined') SND.hold = false; }
  R.auto = !S.player; R.cutT = -99;
  $('#banner').classList.remove('on');
  $('#title').classList.add('hide'); $('#result').classList.add('hide'); $('#pause').classList.add('hide');
  $('#hud').classList.remove('hide');
  hudTick.sc = ''; $('#warnEdge').classList.remove('on'); $('#sysMsg').classList.remove('on'); $('#stamp').classList.remove('on');
  setTimeout(showLocCap, 600);   // 場所の字幕
  R.follow = null; R.zMul = 1; R.parts = []; R.skipBail = false; R.bc = null;
  if (S.player) { R.cam.x = S.player.x; R.cam.y = S.player.y; IN.yaw = openDir(S.player); S.player.ang = IN.yaw; }
  IN.pitch = S.player ? 0.12 : 0.32; IN.zoom = !!Q.get('zoom'); R.aim = { x: 0, z: 0, d: 0 };
  if (Q.get('show') && S.player) showcase();
  if (Q.get('lineup') && S.player) lineup();
  $('#marks').classList.remove('hide');
  $('#lockHint').classList.toggle('hide', !S.player || IN.touch || IN.locked);
  buildSlots(); buildKeys();
  $('#status').classList.toggle('hide', !S.player); $('#keys').classList.toggle('hide', !S.player);
  $('#spec').classList.toggle('hide', !!S.player);
  if (!S.player) buildSpec();
}
// いちばん遠くまで見通せる向き（開始時に壁を向かないように）
function openDir(u) {
  let best = 0, bd = -1;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, h = rayCast(u.x, u.y, Math.cos(a), Math.sin(a), 200), d = h ? h.d : 200; if (d > bd) { bd = d; best = a; } }
  return best;
}
function buildKeys() {
  $('#keys').innerHTML = ''; keyHint.last = '';   // 中身は hudTick の keyHint で、いま使えるキーだけ出す
}
function buildSpec() {
  const el = $('#spec');
  el.classList.remove('hide');
  el.innerHTML = '<span>観戦中</span>' + [1, 2, 4].map(k => `<b data-k="${k}" class="${S.speed === k ? 'on' : ''}">×${k}</b>`).join('') +
    (S.omni ? `<b data-k="a" class="${R.auto ? 'on' : ''}">自動カメラ</b>` : '') + '<b data-k="n">次の隊員</b>';
  el.querySelectorAll('b').forEach(b => b.onclick = () => {
    if (b.dataset.k === 'n') cycleFollow(); else if (b.dataset.k === 'a') { R.auto = !R.auto; R.cutT = -99; } else S.speed = +b.dataset.k;
    buildSpec();
  });
}
function setPause(on) {
  if (!S || S.over) return;
  S.paused = on;
  const el = $('#pause');
  el.classList.toggle('hide', !on);
  if (on) {
    const pr = S.mode === 'practice';
    el.innerHTML = `<div class="sheet small"><h2>一時停止${pr ? '（練習）' : ''}</h2><div class="go col"><button id="pRes" class="main">つづける</button>` +
      (pr ? `<button id="pKind">的の動き：${DUMMY_JP[S.prac.kind]}</button><button id="pPlace">的を置きなおす</button><button id="pStat">記録を0にもどす</button>` : '') +
      `<button id="pHow">あそびかた</button><button id="pQuit">やめてタイトルへ</button></div>${typeof sndPanel === 'function' ? sndPanel() : ''}` +
      `${IN.touch && typeof tchPanel === 'function' ? tchPanel(true) : ''}</div>`;
    if (typeof sndBind === 'function') sndBind(el);
    if (typeof tchBind === 'function') tchBind(el);
    if (pr) {
      $('#pKind').onclick = () => { const ks = Object.keys(DUMMY_JP), k = ks[(ks.indexOf(S.prac.kind) + 1) % ks.length]; S.prac.kind = k; CFG.dummy = k; saveCfg(); for (const u of S.units) if (u.dummy) { u.dummy.kind = k; u.dummy.hx = u.x; u.dummy.hy = u.y; } $('#pKind').textContent = '的の動き：' + DUMMY_JP[k]; };
      $('#pPlace').onclick = () => { pracReplace(); toast('的を置きなおした'); };
      $('#pStat').onclick = () => { pracResetStats(); toast('記録を0にもどした'); };
    }
    $('#pRes').onclick = () => { setPause(false); requestLock(); };
    $('#pHow').onclick = () => { buildHow(); $('#how').classList.remove('hide'); };
    $('#pQuit').onclick = () => { S = null; $('#marks').classList.add('hide'); el.classList.add('hide'); $('#hud').classList.add('hide'); $('#title').classList.remove('hide'); };
  }
}

// ===== HUD =====
function buildSlots() {
  const u = S.player, el = $('#slots');
  if (!u) { el.innerHTML = ''; return; }
  const keys = { m: ['1', '2', '3', '4'], s: ['5', '6', '7', '8'] };
  el.innerHTML = ['m', 's'].map(side => `<div class="srow"><span class="side">${side === 'm' ? 'メイン' : 'サブ'}<small>${side === 'm' ? '右手' : '左手'}</small></span>` +
    u.slots[side].map((g, i) => `<div class="sl${g ? '' : ' empty'}" data-side="${side}" data-i="${i}"><i>${keys[side][i]}</i><b>${g ? GEARS[g].nm : '―'}</b><em></em><u></u></div>`).join('') + '</div>').join('');
  el.querySelectorAll('.sl').forEach(d => {
    const go = e => { e.preventDefault(); if (!S.player || !S.player.alive) return; const r = activate(S.player, d.dataset.side, +d.dataset.i); if (r) toast(r); };
    d.addEventListener('touchstart', go, { passive: false });
    d.addEventListener('mousedown', go);
  });
}
// いま使えるキーだけを短く出す（ギアを切りかえるたびに変わる）
function keyHint(u) {
  const el = $('#keys'); if (!el) return;
  if (IN.touch) { if (keyHint.last !== '') { el.innerHTML = ''; keyHint.last = ''; } return; }
  const gm = u.gear('m'), gs = u.gear('s'), A = [];
  const k = (key, txt) => `<span><b>${key}</b>${txt}</span>`;
  if (!IN.keysOpen) { const h = k('H', '操作'); if (h !== keyHint.last) { el.innerHTML = h; keyHint.last = h; } return; }   // ふだんはとじておく
  A.push(k('WASD', '移動'), k('マウス', '見回す'));
  if (gm) A.push(k('左クリック', GEARS[gm].nm));
  if (gs) A.push(k('右クリック', GEARS[gs].nm));
  if (gm && GEARS[gm].opt) A.push(k('Q', GEARS[gm].opt.nm));
  else if (compOf(u)) A.push(k('Q', u.comp ? (u.comp.ready ? '合成弾を撃つ' : '合成中') : '合成（' + compOf(u).c.nm + '）'));
  if (gs && GEARS[gs].opt) A.push(k('E', GEARS[gs].opt.nm));
  A.push(k('スペース', 'ジャンプ'), k('Shift', 'ステップ'));
  if ([gm, gs].some(g => g && GEARS[g].type === 'snipe')) A.push(k('C', 'スコープ'));
  if (u.has('tateken')) A.push(k('F', '盾/剣'));
  else if ([gm, gs].includes('shield')) A.push(k('F', '障壁の広さ'));
  if ([gm, gs].some(g => g && GEARS[g].type === 'shoot')) A.push(k('R', '割り振り'), k('T', '分割'));
  if (u.has('kyoku')) A.push(k('X', '曲げ方'), k('Z', '自動'));
  A.push(k('1〜4 / 5〜8', 'ギア'), k('B長押し', '離脱'), k('P', '止める'), k('H', 'とじる'));
  const h = A.join('');
  if (h !== keyHint.last) { el.innerHTML = h; keyHint.last = h; }
}
keyHint.last = '';
// スマホのボタン：いまのギアで使うものだけ出す
function touchVis(u) {
  if (!IN.touch) return;
  const gm = u.gear('m'), gs = u.gear('s');
  const vis = {
    sub: !!gs,
    zoom: [gm, gs].some(g => g && GEARS[g].type === 'snipe'),
    optm: !!(gm && GEARS[gm].opt) || !!compOf(u),
    split: [gm, gs].some(g => g && GEARS[g].type === 'shoot'),
    route: u.has('kyoku'),
    stance: u.has('tateken') || [gm, gs].includes('shield'),
    step: !(typeof TCH !== 'undefined' && TCH.flick),   // ステップはふだんスティックを弾く（設定でボタンにもできる）
  };
  for (const [t, on] of Object.entries(vis)) { const b = document.querySelector(`#touchUi [data-t="${t}"]`); if (b) b.classList.toggle('hide', !on); }
  // 「技」のボタン：両手が弾のギアなら合成（合成中・できたら「合成弾」）
  const ob = document.querySelector('#touchUi [data-t="optm"]'), cp = !(gm && GEARS[gm].opt) && compOf(u);
  if (ob) { const txt = cp ? (u.comp ? (u.comp.ready ? '合成弾' : '合成中') : '合成') : '技'; if (ob.textContent !== txt) ob.textContent = txt; ob.classList.toggle('ready', !!(cp && u.comp && u.comp.ready)); }
}
// 隊員の顔のアイコン（作戦図のこまと同じ絵。隊員ごとに一度だけ描く）
const FACES = new Map();
function faceURL(u) {
  let s = FACES.get(u.id); if (s) return s;
  const c = document.createElement('canvas'); c.width = c.height = 40;
  drawFace(c.getContext('2d'), u, 20, 20, 18, 0.6);
  s = c.toDataURL(); FACES.set(u.id, s); if (FACES.size > 80) FACES.delete(FACES.keys().next().value);
  return s;
}
// ===== 中継の演出：場所の字幕・システムの文字・残量の警告・撃破の判 =====
const replay = el => { el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); };
function showLocCap() {
  const el = $('#locCap'), u = S && (S.player || S.units[0]); if (!el || !u || S.mode === 'practice') return;
  const place = S.stage === 'mall' ? '商業施設' : '住宅街';
  el.innerHTML = `<small>現在地</small><b>${TOD_JP[S.tod]}の${place}</b><span>${gridName(u.x, u.y)} 地区 ・ ${WEATHER_JP[S.weather]}</span>`;
  replay(el);
}
function sysMsg(head, big, sub, col) {
  const el = $('#sysMsg'); if (!el) return;
  el.style.setProperty('--c', col || '#62d3bf');
  el.innerHTML = `<small>${head}</small><b>${big}</b>${sub ? `<span>${sub}</span>` : ''}`;
  replay(el);
}
function killStamp(v) {
  const el = $('#stamp'); if (!el) return;
  el.innerHTML = `撃破<small>${TEAMS[v.team].nm} ${v.name}</small>`; el.style.color = '#f2efe6'; el.style.borderColor = TEAMS[v.team].col;
  replay(el);
}
// 自分のエーテルが少なくなったら、画面のふちを赤く脈打たせ、一度だけ知らせる
function lowWarn(u) {
  const el = $('#warnEdge'); if (!el) return;
  const fr = u && u.alive ? u.tr / u.maxT : 1, low = fr < 0.25;
  if (low !== el.classList.contains('on')) el.classList.toggle('on', low);
  if (low && !u.lowWarned) { u.lowWarned = true; sysMsg('警告', 'エーテル残量わずか', u.leak > 0.05 * LEAK_K ? '漏出が続いている・退くか、決めにいくか' : '障壁とギアの使いすぎに注意', '#d0583e'); if (typeof sndAlert === 'function') sndAlert('warn', 'エーテル残量、わずか'); }
}
function hudTick() {
  if (!S) return;
  const V = S.viewTeam;
  lowWarn(S.player);
  const left = S.dur - S.t;
  const tw = `${TOD_JP[S.tod]}・${WEATHER_JP[S.weather]}${S.dark ? '・<em>停電</em>' : ''}`;
  if (S.mode === 'practice') {   // 練習：経過時間と記録
    const P = S.prac, pu = S.player, acc = P.fired ? Math.round(P.hits / P.fired * 100) : 0;
    $('#clock').innerHTML = `<small>練習</small><b>${fmtT(S.t - P.t0)}</b><span>${tw}</span>`;
    const cell = (nm, v, sub) => `<div class="sc" style="--c:#d9a441"><b>${nm}</b><span>${v}</span><i class="rl">${sub}</i></div>`;
    $('#scores').innerHTML = cell('撃破', pu ? pu.kills : 0, `的${P.n}体・${DUMMY_JP[P.kind]}`) + cell('命中', acc + '%', `${P.hits} / ${P.fired}発`) + cell('与えた傷', Math.round(P.dmg), P.inf ? 'エーテル減らない' : 'エーテルふつう');
  } else if (S.mode === 'duel') {   // 1対1：とった本数
    const D = S.opts.duel;
    $('#clock').innerHTML = `<small>${STAGE_JP[S.stage]}</small><b class="${left <= 30 && !S.over ? 'low' : ''}">${fmtT(left)}</b><span>${tw}</span>`;
    const side = t => { const u = S.units.find(x => x.team === t); return `<div class="sc${t === V && !S.omni ? ' me' : ''}${u && u.alive ? '' : ' out'}" style="--c:${TEAMS[t].col}"><b>${u.isPlayer ? 'あなた' : u.name}</b><span>${D.win[t]}</span><i class="rl">${ROLES[u.role].nm}</i></div>`; };
    $('#scores').innerHTML = side(0) + `<div class="sc mid"><b>第${D.round}本</b><small>先に${D.need}本</small></div>` + side(1);
  } else {
  $('#clock').innerHTML = `<small>${STAGE_JP[S.stage]}</small><b class="${left <= 60 && !S.over ? 'low' : ''}">${fmtT(left)}</b><span>${tw}</span>`;
  // 得点板：部隊ごとに合計点と、隊員の顔（離脱した人は暗く）
  const sc = S.teams.map(T => {
    const mem = S.units.filter(u => u.team === T.id), al = teamAlive(T.id);
    return `<div class="sc${T.id === V && !S.omni ? ' me' : ''}${al ? '' : ' out'}" style="--c:${TEAMS[T.id].col}"><b>${TEAMS[T.id].nm}</b><span>${T.kp + T.sp}</span><i>${mem.map(u => `<u class="f${u.alive ? '' : ' x'}" style="background-image:url(${faceURL(u)})"></u>`).join('')}</i></div>`;
  }).join('');
  if (sc !== hudTick.sc) { $('#scores').innerHTML = sc; hudTick.sc = sc; }
  }
  // オペレーター
  $('#oplog').innerHTML = '<h4>オペレーター</h4>' + S.log.slice(-5).map(l => `<p class="${l.kind}" style="opacity:${Math.max(0.4, 1 - (S.t - l.t) / 40)}"><i>${fmtT(S.mode === 'practice' ? l.t : S.dur - l.t)}</i>${l.txt}</p>`).join('');
  boothTick(0.1);
  // 観戦中のカメラの札
  const f = R.follow, cam = $('#camCap');
  cam.classList.toggle('hide', !f || (S.player && S.player.alive));
  if (f && !(S.player && S.player.alive)) cam.innerHTML = `<i style="background:${TEAMS[f.team].col}"></i><span>カメラ</span><b>${TEAMS[f.team].nm} ${f.isPlayer ? 'あなた' : f.name}</b><small>${ROLES[f.role].nm}${R.auto ? '・自動' : ''}</small>`;
  drawRadar();
  const u = S.player;
  if (u) {
    drawBody(u);
    const si = shieldInfo(u);
    const lines = [`<div class="tr"><span>エーテル</span><b>${Math.max(0, u.tr).toFixed(0)}</b><small>/ ${u.maxT}</small></div>`,
      `<div class="bar"><i style="width:${clamp(u.tr / u.maxT, 0, 1) * 100}%"></i></div>`];
    if (u.leak > 0.05 * LEAK_K) lines.push(`<div class="warn">漏出 −${u.leak.toFixed(2)}/秒</div>`);
    // 数字と、いま起きている状態だけ（操作の説明・ギアの説明は出さない。障壁の広さ・弾の割り振り・盾/剣はギアの枠に出る）
    { const sp = Math.round((1 - wtMob(u)) * 100); if (sp > 0) lines.push(`<div class="${sp >= 15 ? 'wt hv' : 'wt'}">重さ ${fmtKg(heldWt(u))}・足 −${sp}%</div>`); }
    if (u.shBreak > 0) lines.push(`<div class="warn">障壁 割れた・あと${Math.ceil(u.shBreak)}秒</div>`);
    else if (si) lines.push(`<div>障壁 ${Math.round(u.shv * 100)}%${si.full ? '・全方位' : ''}</div>`);
    keyHint(u); touchVis(u);
    if (u.has('tateken')) lines.push(`<div>受け ${Math.round(u.gv * 100)}%</div>`);
    else { const gi = guardInfo(u); if (gi && gi.kind === 'blade') lines.push(`<div>刃で受ける ${Math.round(u.gv * 100)}%</div>`); }
    if (u.has('kyoku')) lines.push(`<div>曲射弾：${CURVE_JP[u.curveMode || 'auto']}</div>`);
    if (u.comp) { const c = CBUL[u.comp.key]; lines.push(u.comp.ready ? `<div class="cp on">合成弾 ${c.nm}・撃てる</div>` : `<div class="cp">合成中 ${c.nm}<i><s style="width:${Math.round(clamp(u.comp.t / C.COMP_T, 0, 1) * 100)}%"></s></i></div>`); }
    if (u.weights) lines.push(`<div class="warn">重り ${u.weights}</div>`);
    if (S.dark && !S.teams[u.team].nv) lines.push(`<div class="warn">暗視まで ${Math.max(0, Math.ceil(S.teams[u.team].nvT - S.t))}秒</div>`);
    if (u.markT.some((t, i) => i !== u.team && t > S.t)) lines.push('<div class="warn">標識がついている</div>');
    if (!u.alive) lines.push(`<div class="warn">離脱：${u.outWhy}</div>`);
    $('#stTxt').innerHTML = lines.join('');
    document.querySelectorAll('#slots .sl').forEach(d => {
      const side = d.dataset.side, i = +d.dataset.i, g = u.slots[side][i];
      const on = u.act[side] === i;
      d.classList.toggle('on', on);
      d.classList.toggle('dead', !!g && !u.canUse(side, g));
      d.querySelector('em').textContent = on && g === 'shield' ? (u.shMode === 'wide' ? '広' : '集') : on && g === 'tateken' ? (u.tkMode === 'tate' ? '盾' : '剣') : on && GEARS[g] && GEARS[g].type === 'shoot' ? PRESETS[u.preset].nm + (SPLITS[u.split || 0] > 1 ? '×' + SPLITS[u.split] : '') : '';
      d.querySelector('u').style.width = on && u.cd[side] > 0 ? (u.cd[side] / u.cdMax[side] * 100) + '%' : '0';
    });
  }
  if (S.player && !S.player.alive && $('#spec').classList.contains('hide')) buildSpec();
}
function drawBody(u) {
  const cv = $('#bodyCv'), c = cv.getContext('2d'), sc = 2;
  c.setTransform(sc, 0, 0, sc, 0, 0); c.clearRect(0, 0, 90, 125);
  const col = p => { const q = u.parts[p]; if (q.lost) return null; const f = q.hp / q.max; return f > 0.66 ? '#aebbb6' : f > 0.33 ? '#dcaa52' : '#d0583e'; };
  const shape = { head: [33, 2, 24, 22, true], torso: [29, 27, 32, 42], larm: [13, 29, 13, 38], rarm: [64, 29, 13, 38], lleg: [30, 72, 14, 46], rleg: [46, 72, 14, 46] };
  for (const p of PARTS) {
    const [x, y, w, h, round] = shape[p], f = col(p);
    c.beginPath();
    if (round) c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 6.28); else c.rect(x, y, w, h);
    if (f) { c.fillStyle = f; c.fill(); c.setLineDash([]); c.strokeStyle = '#0f1216'; c.lineWidth = 1.5; c.stroke(); }
    else { c.setLineDash([3, 2]); c.strokeStyle = '#6d7780'; c.lineWidth = 1; c.stroke(); c.setLineDash([]); }
  }
  c.fillStyle = '#9aa4a0'; c.font = '700 8px sans-serif'; c.textAlign = 'center';
  c.fillText('左', 19, 124); c.fillText('右', 71, 124);
  for (let i = 0; i < u.weights; i++) c.fillRect(4 + i * 9, 112, 7, 7);
}
// 作戦図のこま：部隊色の輪の中に、その隊員の顔（3Dの人形と同じ髪の色・型・目）。右下に役割の1文字
function drawFace(c, u, x, y, r, s) {
  const col = TEAMS[u.team].col, sel = u.isPlayer || u === R.follow, ri = r * 0.8;
  c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill();
  c.drawImage(faceIcon(u, ri), x - ri, y - ri, ri * 2, ri * 2);
  c.strokeStyle = sel ? '#eef0ec' : '#0d0f12'; c.lineWidth = (sel ? 2.5 : 1.5) * s; c.beginPath(); c.arc(x, y, r, 0, 6.283); c.stroke();
  // 役割の札
  const t = r * 0.62, tx = x + r * 0.72, ty = y + r * 0.72;
  c.fillStyle = '#0d0f12'; c.fillRect(tx - t / 2, ty - t / 2, t, t);
  c.fillStyle = '#fff'; c.font = `700 ${t * 0.85}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ROLE_MARK[u.role] || '・', tx, ty + 0.5 * s);
}
// 輪の中の顔の絵。大きさごとに一度だけ描いて使い回す（作戦図は毎フレーム描きなおすので）
const FACE_IC = new Map();
function faceIcon(u, ri) {
  const n = Math.max(8, Math.ceil(ri * 2)), key = u.id + '|' + u.team + '|' + n;
  let cv = FACE_IC.get(key);
  if (!cv) {
    cv = document.createElement('canvas'); cv.width = cv.height = n;
    drawPortrait(cv.getContext('2d'), u, n / 2, n / 2, n / 2);
    FACE_IC.set(key, cv); if (FACE_IC.size > 160) FACE_IC.delete(FACE_IC.keys().next().value);
  }
  return cv;
}
// 顔の絵（胸から上）：とがったあご・とがった前髪とよこの髪・立てえりの制服。目は 3D の顔と同じかき方（小さいときは簡単に）
//  q：輪の半径。形は q を1とした数で書く（hx, hy が顔のまん中）
function drawPortrait(c, u, cx, cy, q) {
  const L = lookOf(u), T = TEAMS[u.team], ink = '#141317', st = L.style, small = q < 22;
  const mix = (a, b, k) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
  const dk = mix(T.ink, '#1d1f25', 0.45), hl = mix(L.hair, '#ffffff', 0.3), ln = '#ecebe6';
  const hx = cx, hy = cy - 0.02 * q, X = v => hx + v * q, Y = v => hy + v * q;
  const poly = (fill, P) => { c.beginPath(); c.moveTo(X(P[0]), Y(P[1])); for (let i = 2; i < P.length; i += 2) c.lineTo(X(P[i]), Y(P[i + 1])); c.closePath(); c.fillStyle = fill; c.fill(); c.stroke(); };
  c.save(); c.beginPath(); c.arc(cx, cy, q, 0, 6.283); c.clip();
  c.fillStyle = '#2b3038'; c.fillRect(cx - q, cy - q, q * 2, q * 2);
  c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = ink; c.lineWidth = Math.max(0.8, q * 0.045);
  // うしろ髪（長めの型・結んだ型）
  if (st === 1 || st === 4) poly(L.hair, [-0.62, -0.2, -0.68, 0.62, -0.42, 0.5, -0.22, 0.66, 0.22, 0.66, 0.42, 0.5, 0.68, 0.62, 0.62, -0.2]);
  if (st === 2) poly(L.hair, [0.42, -0.52, 0.9, -0.28, 0.98, 0.22, 0.86, 0.76, 0.72, 0.3, 0.52, 0.05]);
  // 首・上着の肩（暗い色の切りかえと白い線）・立てえり
  poly(L.skin, [-0.13, 0.4, -0.13, 0.78, 0.13, 0.78, 0.13, 0.4]);
  c.fillStyle = 'rgba(110,58,48,.3)'; c.fillRect(X(-0.13), Y(0.5), 0.26 * q, 0.16 * q);   // あごの下の影
  poly(T.col, [-1.1, 1.1, -1.06, 0.86, -0.7, 0.74, -0.24, 0.7, 0.24, 0.7, 0.7, 0.74, 1.06, 0.86, 1.1, 1.1]);
  poly(dk, [-1.06, 0.86, -0.7, 0.74, -0.24, 0.7, 0.24, 0.7, 0.7, 0.74, 1.06, 0.86, 1.08, 0.97, 0.7, 0.87, 0.24, 0.83, -0.24, 0.83, -0.7, 0.87, -1.08, 0.97]);
  c.strokeStyle = ln; c.lineWidth = Math.max(0.6, q * 0.03); c.beginPath(); c.moveTo(X(-1.08), Y(1.0)); c.lineTo(X(-0.7), Y(0.9)); c.lineTo(X(0.7), Y(0.9)); c.lineTo(X(1.08), Y(1.0)); c.stroke();
  c.strokeStyle = ink; c.lineWidth = Math.max(0.8, q * 0.045);
  poly(dk, [-0.3, 0.64, -0.27, 0.86, -0.04, 0.92, -0.07, 0.6]);
  poly(dk, [0.3, 0.64, 0.27, 0.86, 0.04, 0.92, 0.07, 0.6]);
  c.strokeStyle = ln; c.lineWidth = Math.max(0.6, q * 0.03); c.beginPath(); c.moveTo(X(0), Y(0.93)); c.lineTo(X(0), Y(1.1)); c.stroke();   // ファスナー
  c.strokeStyle = ink; c.lineWidth = Math.max(0.8, q * 0.045);
  // 耳と顔（とがったあご）
  for (const sd of [-1, 1]) { c.beginPath(); c.ellipse(X(sd * 0.5), Y(0.14), 0.07 * q, 0.12 * q, 0, 0, 6.283); c.fillStyle = L.skin; c.fill(); c.stroke(); }
  c.beginPath(); c.moveTo(X(-0.5), Y(-0.3)); c.lineTo(X(-0.5), Y(0.12)); c.quadraticCurveTo(X(-0.47), Y(0.44), X(-0.1), Y(0.63)); c.lineTo(X(0), Y(0.67));
  c.lineTo(X(0.1), Y(0.63)); c.quadraticCurveTo(X(0.47), Y(0.44), X(0.5), Y(0.12)); c.lineTo(X(0.5), Y(-0.3)); c.closePath();
  c.fillStyle = L.skin; c.fill(); c.stroke();
  // 目・まゆ・口（前髪より先に描く：まゆは前髪の下）
  if (!small) faceFeat(c, X(0), Y(0.17), 0.115 * q, Object.assign({}, L, { browC: mix(L.hair, '#000000', 0.45) }), false);
  else {
    for (const sd of [-1, 1]) {
      c.fillStyle = ink; c.beginPath(); c.ellipse(X(sd * 0.22), Y(0.19), 0.085 * q, 0.125 * q, 0, 0, 6.283); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(X(sd * 0.22 - 0.03), Y(0.15), Math.max(0.6, 0.035 * q), 0, 6.283); c.fill();
    }
    if (q >= 14) { c.strokeStyle = '#6b3b37'; c.lineWidth = Math.max(0.6, q * 0.03); c.beginPath(); c.moveTo(X(-0.05), Y(0.5)); c.lineTo(X(0.05), Y(0.5)); c.stroke(); c.strokeStyle = ink; c.lineWidth = Math.max(0.8, q * 0.045); }
  }
  // 前髪とよこの髪：とがった房のぎざぎざ（型ごとに長さ・向き・はね）
  const sl = st === 1 || st === 4 ? 0.52 : st === 2 ? 0.38 : 0.28, sk = st === 1 ? 0.1 : 0, P = [-0.56, sl, -0.66, sl - 0.12];
  if (st === 0 || st === 4) P.push(-0.76, 0.0, -0.66, -0.06);
  P.push(-0.66, -0.3);
  if (st === 0) P.push(-0.88, -0.48, -0.68, -0.56, -0.74, -0.82, -0.5, -0.76);
  P.push(-0.5, -0.92, 0, -1.02, 0.5, -0.92);
  if (st === 0) P.push(0.74, -0.82, 0.68, -0.56, 0.88, -0.48);
  P.push(0.66, -0.3);
  if (st === 0 || st === 4) P.push(0.66, -0.06, 0.76, 0.0);
  P.push(0.66, sl - 0.12, 0.56, sl, 0.42, 0.0);
  for (let i = 0, nb = 5; i <= nb; i++) {   // 右のこめかみから左へ：根もと（-0.24）と先（0〜0.04）を交互に
    const xb = 0.44 - 0.88 * i / nb; P.push(xb, -0.24);
    if (i < nb) { const xt = xb - 0.088 + sk; P.push(xt, st === 3 && Math.abs(xt) < 0.12 ? -0.15 : 0.0 + (i % 2) * 0.04); }
  }
  P.push(-0.42, 0.0);
  poly(L.hair, P);
  c.strokeStyle = hl; c.lineWidth = Math.max(0.8, q * 0.05);   // 髪のつや
  c.beginPath(); c.arc(X(0), Y(-0.22), 0.52 * q, Math.PI * 1.18, Math.PI * 1.42); c.stroke();
  c.beginPath(); c.arc(X(0), Y(-0.22), 0.52 * q, Math.PI * 1.56, Math.PI * 1.78); c.stroke();
  c.restore();
}
// 作戦図：オペレーターの青緑のモニター（暗い地に細い光の線）に街の図・光る顔のこま（役割の1文字）・動く向きの矢印
function drawRadar() {
  const cv = $('#radar'), c = cv.getContext('2d'), W = cv.width, k = W / C.MAP, s = W / 440, V = S.viewTeam, TV = S.teams[V];
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#0c191b'; c.fillRect(0, 0, W, W);
  // 道路の細かい方眼
  c.strokeStyle = 'rgba(90,200,180,.07)'; c.lineWidth = 1;
  c.beginPath(); for (let i = 1; i < 36; i++) { c.moveTo(i * W / 36, 0); c.lineTo(i * W / 36, W); c.moveTo(0, i * W / 36); c.lineTo(W, i * W / 36); } c.stroke();
  // 運河（橋は道の色のまま）
  c.fillStyle = '#10364a';
  for (let i = 0; i < N * N; i++) if (M.water[i] === 1) c.fillRect((i % N) * CS * k, Math.floor(i / N) * CS * k, CS * k + 0.6, CS * k + 0.6);
  c.fillStyle = '#142c30'; c.strokeStyle = '#2c6663'; c.lineWidth = 1 * s;
  for (const b of M.blds) if (b.alive && b.kind !== 'terrace' && b.kind !== 'ramp') { c.fillRect(b.x * k, b.y * k, b.w * k, b.h * k); c.strokeRect(b.x * k + .5, b.y * k + .5, b.w * k - 1, b.h * k - 1); }
  // 高台（2段目は明るく）と坂
  for (const b of M.blds) if (b.kind === 'terrace' || b.kind === 'ramp') { c.fillStyle = b.kind === 'ramp' ? '#1f4441' : b.tier === 2 ? '#2a5a54' : '#204a45'; c.fillRect(b.x * k, b.y * k, b.w * k + 0.6, b.h * k + 0.6); }
  // 跳躍台とドラム缶
  c.fillStyle = '#8ff0d0';
  for (const p of M.pads) { const q = 4.5 * s; c.beginPath(); c.moveTo(p.x * k, p.y * k - q); c.lineTo(p.x * k + q, p.y * k); c.lineTo(p.x * k, p.y * k + q); c.lineTo(p.x * k - q, p.y * k); c.fill(); }
  c.fillStyle = '#b8503c';
  for (const d of M.drums) if (d.alive) c.fillRect(d.x * k - 1.5 * s, d.y * k - 1.5 * s, 3 * s, 3 * s);
  c.strokeStyle = '#a0957c'; c.lineWidth = Math.max(2, 3 * s); c.lineCap = 'butt';
  c.beginPath(); for (const w of M.walls) { const h = w.len / 2; c.moveTo((w.x - w.ca * h) * k, (w.y - w.sa * h) * k); c.lineTo((w.x + w.ca * h) * k, (w.y + w.sa * h) * k); } c.stroke();
  // 商業施設：床・停電・配電盤
  if (M.mall) {
    const m = M.mall;
    c.fillStyle = S.dark ? 'rgba(0,0,0,.35)' : 'rgba(200,190,160,.07)'; c.fillRect(m.x0 * k, m.y0 * k, (m.x1 - m.x0) * k, (m.y1 - m.y0) * k);
    c.strokeStyle = 'rgba(200,205,200,.45)'; c.lineWidth = 1.5 * s; c.strokeRect(m.x0 * k, m.y0 * k, (m.x1 - m.x0) * k, (m.y1 - m.y0) * k);
    const p = m.panel, q = 9 * s;
    c.fillStyle = S.dark ? '#d0583e' : '#d9a441'; c.fillRect(p.x * k - q, p.y * k - q, q * 2, q * 2);
    c.fillStyle = '#14181d'; c.font = `700 ${12 * s}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('電', p.x * k, p.y * k + 0.5 * s);
  }
  if (S.arena) {   // 1対1の囲い：外を暗く、囲いを明るい線で
    const A = S.arena;
    c.fillStyle = 'rgba(8,10,13,.72)';
    c.fillRect(0, 0, W, A.y0 * k); c.fillRect(0, A.y1 * k, W, W - A.y1 * k); c.fillRect(0, A.y0 * k, A.x0 * k, (A.y1 - A.y0) * k); c.fillRect(A.x1 * k, A.y0 * k, W - A.x1 * k, (A.y1 - A.y0) * k);
    c.strokeStyle = '#a8dcff'; c.lineWidth = 2 * s; c.strokeRect(A.x0 * k, A.y0 * k, (A.x1 - A.x0) * k, (A.y1 - A.y0) * k);
  }
  // 土煙
  for (const sm of S.smoke) { const r = smokeR(sm); if (r <= 0) continue; c.fillStyle = 'rgba(160,160,150,.28)'; c.beginPath(); c.arc(sm.x * k, sm.y * k, r * k, 0, 6.28); c.fill(); }
  // 味方の仕掛け
  for (const t of S.traps) if (S.omni || t.team === V) { const q = 5 * s; c.strokeStyle = TEAMS[t.team].col; c.lineWidth = 2 * s; c.strokeRect(t.x * k - q, t.y * k - q, q * 2, q * 2); }
  c.strokeStyle = 'rgba(110,215,195,.24)'; c.lineWidth = 1 * s;
  c.beginPath(); for (let i = 1; i < 6; i++) { c.moveTo(i * GS * k, 0); c.lineTo(i * GS * k, W); c.moveTo(0, i * GS * k); c.lineTo(W, i * GS * k); } c.stroke();
  c.fillStyle = 'rgba(150,230,212,.6)'; c.font = `700 ${14 * s}px sans-serif`; c.textAlign = 'left'; c.textBaseline = 'top';
  for (let i = 0; i < 6; i++) { c.fillText('ABCDEF'[i], i * GS * k + 4 * s, 3 * s); c.fillText(String(i + 1), 3 * s, i * GS * k + 18 * s); }
  // 交戦の場所
  for (const h of S.hot) { if (S.t - h.t > 20) continue; c.strokeStyle = `rgba(222,160,70,${1 - (S.t - h.t) / 20})`; c.lineWidth = 2 * s; c.beginPath(); c.arc(h.x * k, h.y * k, (12 + (S.t * 10 % 10)) * s, 0, 6.28); c.stroke(); }
  // レーダーの届く範囲
  if (!S.omni) for (const u of S.units) if (u.alive && u.team === V) { c.fillStyle = 'rgba(90,220,190,.05)'; c.strokeStyle = 'rgba(110,230,200,.22)'; c.lineWidth = 1 * s; c.beginPath(); c.arc(u.x * k, u.y * k, C.RADAR * k, 0, 6.28); c.fill(); c.stroke(); }
  // いま画面に映っている範囲
  c.fillStyle = 'rgba(200,250,238,.09)'; c.strokeStyle = 'rgba(200,250,238,.5)'; c.lineWidth = 1.2 * s;
  c.beginPath(); c.moveTo(R.cam.x * k, R.cam.y * k); c.arc(R.cam.x * k, R.cam.y * k, 60 * k, R.yaw - 0.55, R.yaw + 0.55); c.closePath(); c.fill(); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const u of S.units) {
    if (!u.alive) continue;
    const x = u.x * k, y = u.y * k, col = TEAMS[u.team].col;
    if (S.omni || u.team === V || TV.seen.has(u)) {
      const r = (u.isPlayer ? 15 : 13.5) * s;
      // 動く向きの矢印
      const sp = Math.hypot(u.vx, u.vy);
      if (sp > 2) {
        const a = Math.atan2(u.vy, u.vx), L = r + Math.min(26, sp * 2.2) * s, ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L;
        c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 3 * s;
        c.beginPath(); c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.lineTo(ex, ey); c.stroke();
        c.beginPath(); c.moveTo(ex + Math.cos(a) * 6 * s, ey + Math.sin(a) * 6 * s); c.lineTo(ex + Math.cos(a + 2.3) * 6 * s, ey + Math.sin(a + 2.3) * 6 * s); c.lineTo(ex + Math.cos(a - 2.3) * 6 * s, ey + Math.sin(a - 2.3) * 6 * s); c.closePath(); c.fill();
      }
      c.save(); c.shadowColor = col; c.shadowBlur = 12 * s; c.fillStyle = col; c.beginPath(); c.arc(x, y, r * 0.98, 0, 6.283); c.fill(); c.restore();   // こまのまわりの光
      drawFace(c, u, x, y, r, s);
      if (u.has('gaitou') && (S.omni || u.team === V)) { c.strokeStyle = 'rgba(220,226,222,.6)'; c.setLineDash([3 * s, 3 * s]); c.lineWidth = 1.2 * s; c.beginPath(); c.arc(x, y, r + 4 * s, 0, 6.28); c.stroke(); c.setLineDash([]); }
    } else if (TV.radar.has(u)) {
      const d = 7 * s; c.strokeStyle = col; c.lineWidth = 2.5 * s; c.beginPath(); c.moveTo(x, y - d); c.lineTo(x + d, y); c.lineTo(x, y + d); c.lineTo(x - d, y); c.closePath(); c.stroke();
    } else {
      const inf = TV.intel.get(u.id);
      if (inf && S.t - inf.t < 15) { const d = 5 * s; c.strokeStyle = col; c.globalAlpha = 1 - (S.t - inf.t) / 15; c.lineWidth = 2 * s; const ix = inf.x * k, iy = inf.y * k; c.beginPath(); c.moveTo(ix - d, iy - d); c.lineTo(ix + d, iy + d); c.moveTo(ix + d, iy - d); c.lineTo(ix - d, iy + d); c.stroke(); c.globalAlpha = 1; }
    }
  }
  // モニターの走査線
  c.fillStyle = 'rgba(120,220,200,.035)'; for (let y = 0; y < W; y += 4 * s) c.fillRect(0, y, W, 1.2 * s);
  $('#radarCap').innerHTML = '<b>作戦図</b>';
}

// ===== 結果 =====
function onMatchEnd() { if (S.sim) return; setTimeout(showResult, 2200); }
function showResult() {
  if (!S) return;
  if (document.exitPointerLock) document.exitPointerLock();
  $('#marks').classList.add('hide');
  if (S.mode === 'duel') return showDuelResult();
  const rk = ranking();
  const units = S.units.slice().sort((a, b) => a.team - b.team);
  const st = u => u.alive ? '生存' : u.killer ? `${TEAMS[u.killer.team].nm} ${u.killer.isPlayer ? 'あなた' : u.killer.name}に撃破（${u.outWhy}）` : u.outWhy;
  $('#result').innerHTML = `<div class="sheet res">
    <h2>試合結果 <small>${S.endWhy}・${fmtT(S.endT)}経過</small></h2>
    <div class="review"><h3>実況席より</h3>${reviewLines()}</div>
    <table class="rank"><tr><th>順位</th><th>部隊</th><th>撃破点</th><th>生存点</th><th>合計</th></tr>
    ${rk.map(r => `<tr class="${r.T.id === S.viewTeam && S.player ? 'me' : ''}"><td>${r.place}</td><td><i style="background:${TEAMS[r.T.id].col}"></i>${TEAMS[r.T.id].nm}</td><td>${r.T.kp}</td><td>${r.T.sp}</td><td><b>${r.pts}</b></td></tr>`).join('')}
    </table>
    <table class="units"><tr><th>隊員</th><th>役割</th><th>撃破</th><th>結果</th></tr>
    ${units.map(u => `<tr><td><i style="background:${TEAMS[u.team].col}"></i>${u.isPlayer ? 'あなた' : u.name}</td><td>${ROLES[u.role].nm}</td><td>${u.kills}</td><td>${st(u)}</td></tr>`).join('')}
    </table>
    <div class="go"><button id="again" class="main">もう一度</button><button id="toTitle">タイトルへ</button></div></div>`;
  $('#result').classList.remove('hide');
  $('#again').onclick = () => startGame(!S.player);
  $('#toTitle').onclick = () => { $('#result').classList.add('hide'); $('#hud').classList.add('hide'); $('#title').classList.remove('hide'); S = null; };
}

// 1対1：その本の結果と、何本対何本か。決着していなければ「次の本へ」
function showDuelResult() {
  const D = S.opts.duel, L = D.last, me = S.player ? 0 : -1;
  const nm = t => duelName(t), col = t => TEAMS[t].col, winner = D.done ? (D.win[0] >= D.need ? 0 : 1) : -1;
  const head = D.done ? (me < 0 ? `${nm(winner)}の勝ち` : winner === me ? '勝利！' : '敗北') : L.w < 0 ? `第${D.round}本 引き分け` : `第${D.round}本 ${me < 0 ? nm(L.w) + 'がとった' : L.w === me ? 'あなたがとった' : '相手がとった'}`;
  const u0 = S.units.find(u => u.team === 0), u1 = S.units.find(u => u.team === 1);
  const st = u => u.alive ? `生存（エーテル ${Math.round(u.tr / u.maxT * 100)}%）` : u.outWhy;
  $('#result').innerHTML = `<div class="sheet res">
    <h2>${head} <small>1対1・先に${D.need}本・${fmtT(L.t)}</small></h2>
    <div class="duelsc"><span><i style="background:${col(0)}"></i>${nm(0)}<small>（${ROLES[u0.role].nm}）</small></span><b>${D.win[0]}</b><span>－</span><b>${D.win[1]}</b><span><i style="background:${col(1)}"></i>${nm(1)}<small>（${ROLES[u1.role].nm}）</small></span></div>
    <p class="duellog">${D.log.map((w, i) => `第${i + 1}本：${w < 0 ? '引き分け' : nm(w)}`).join('　')}</p>
    <div class="review"><h3>この本</h3><p>${L.why}</p></div>
    <table class="units"><tr><th>隊員</th><th>役割</th><th>結果</th></tr>
    ${[u0, u1].map(u => `<tr><td><i style="background:${col(u.team)}"></i>${nm(u.team)}</td><td>${ROLES[u.role].nm}</td><td>${st(u)}</td></tr>`).join('')}</table>
    <div class="go">${D.done ? '<button id="again" class="main">もう一度（はじめから）</button>' : '<button id="next" class="main">次の本へ</button>'}<button id="toTitle">タイトルへ</button></div></div>`;
  $('#result').classList.remove('hide');
  if (D.done) $('#again').onclick = () => startGame(!S.player);
  else $('#next').onclick = () => startGame(!S.player, duelNext());
  $('#toTitle').onclick = () => { $('#result').classList.add('hide'); $('#hud').classList.add('hide'); $('#title').classList.remove('hide'); S = null; };
}

// ===== ループ =====
let lastT = performance.now(), acc = 0, hudAcc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  if (typeof sndTick === 'function') sndTick(dt);
  const cine = now < (R.cineUntil || 0);
  if (cine !== frame.cine) { frame.cine = cine; document.body.classList.toggle('cine', cine); }
  if (S && !S.sim) {
    playerActions(dt);
    if (S && !S.over && !S.paused) {
      acc += dt * S.speed * (cine ? 0.3 : 1); let n = 0;
      while (acc >= STEP && n < 16) { step(STEP); acc -= STEP; n++; }
      if (n >= 16) acc = 0;
    }
    if (S) {
      updateCamera(dt);
      render(S.paused ? 0 : dt * S.speed * (cine ? 0.3 : 1));
      hudAcc += dt; if (hudAcc > 0.1) { hudAcc = 0; hudTick(); if (Q.get('perf')) {
        const cnt = (root) => { let n = 0; root.traverseVisible(m => { if (m.isMesh || m.isLine || m.isPoints || m.isSprite) n++; }); return n; };
        let un = 0, hands = 0; for (const o of V3.um.values()) { if (o.g.visible) { un += cnt(o.g); hands += cnt(o.hand) + cnt(o.hand2); } }
        console.log('PERF calls=' + V3.r.info.render.calls + ' tris=' + V3.r.info.render.triangles + ' units=' + un + ' hands=' + hands + ' dyn=' + cnt(V3.dyn) + ' all=' + cnt(V3.scene));
      } }
    }
  }
  requestAnimationFrame(frame);
}

// ===== 自動対戦で数字をとる（?sim=回数）=====
async function runSim(n) {
  const out = { n, dur: 0, timeout: 0, kills: 0, bails: 0, leakOut: 0, crit: 0, envOut: 0, depl: 0, survT: 0, roleKills: {}, roleSurv: {}, roleCnt: {}, gearKills: {}, ms: 0 };
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const duel = Q.get('mode') === 'duel';   // ?sim=N&mode=duel：AIどうしの1対1（1本ずつ）
    newMatch(modeOpts({ mode: duel ? 'duel' : 'squad', teams: +(Q.get('teams') || 4), size: +(Q.get('size') || 3), dur: +(Q.get('dur') || (duel ? 180 : 600)), stage: Q.get('stage') || pickR(['town', 'mall']), tod: Q.get('tod') || pickR(['day', 'dusk', 'night']), weather: Q.get('weather') || pickR(['clear', 'rain', 'snow']), player: null, force: Q.get('force') || null,
      foe: duel ? Q.get('foe') || pickR(ROLE_ORDER) : null, duel: duel ? { need: 1, win: [0, 0], round: 1, log: [] } : null }));
    S.sim = true; S.dbg = !!Q.get('dbg');
    let k = 0;
    while (!S.over) {
      step(1 / 30); if (++k % 600 === 0) await new Promise(r => setTimeout(r, 0));
      if (k % 30 === 0) for (const u of S.units) if (u.alive && u.z > 3.5) { const kk = u.style === 'snipe' ? 'highSnipe' : 'highOther'; out[kk] = (out[kk] || 0) + 1; }   // 高い所にいた秒数
      if (k % 30 === 0) out.padUse = (out.padUse || 0) + S.units.filter(u => u.padT && S.t - u.padT < 1).length;
    }
    out.dur += S.endT; if (S.endWhy === '時間切れ') out.timeout++;
    if (S.dark) { out.dark = (out.dark || 0) + 1; (out.darkT = out.darkT || []).push(Math.round(S.darkT)); }
    out.ledge = (out.ledge || 0) + (S.nLedge || 0);
    if (duel) { const L = S.opts.duel.last; out.duelW = out.duelW || {}; const k = L.w < 0 ? 'draw' : S.units[L.w].role; out.duelW[k] = (out.duelW[k] || 0) + 1; (out.firstSee = out.firstSee || []).push(Math.round(S.units.map(u => u.engBy[1 - u.team]).reduce((a, b) => Math.min(a, b > 0 ? b : 1e9), 1e9))); }
    out.trapHit = (out.trapHit || 0) + (S.nTrap || 0); out.tele = (out.tele || 0) + (S.nTele || 0);
    out.comp = (out.comp || 0) + (S.nComp || 0); out.compShot = (out.compShot || 0) + (S.nCompShot || 0);   // 合成弾：始めた数・撃った数
    out.t0kp = (out.t0kp || 0) + S.teams[0].kp; out.t0rank = (out.t0rank || 0) + ranking().find(r => r.T.id === 0).place / n;
    (out.durs = out.durs || []).push(Math.round(S.endT));
    const outs = S.units.filter(u => !u.alive).map(u => u.outT).sort((a, b) => a - b);
    (out.first = out.first || []).push(Math.round(outs[0] || 0));
    for (const T of S.teams) if (T.sp) out.survT++;
    for (const u of S.units) {
      out.roleCnt[u.role] = (out.roleCnt[u.role] || 0) + 1;
      out.roleKills[u.role] = (out.roleKills[u.role] || 0) + u.kills;
      if (u.alive) out.roleSurv[u.role] = (out.roleSurv[u.role] || 0) + 1;
      if (u.alive) continue;
      if (u.killer) { out.kills++; const kg = u.indirect ? '(傷)' : u.killGear; out.gearKills[kg] = (out.gearKills[kg] || 0) + 1; }
      if (u.outWhy === '任意の離脱') out.bails++;
      else if (u.outWhy.includes('漏出')) out.leakOut++;
      else if (u.outWhy.includes('致命傷')) { if (!u.killer) out.envOut++; else out.crit++; }
      else out.depl++;
    }
  }
  out.ms = Math.round(performance.now() - t0);
  out.dur = Math.round(out.dur / n);
  console.log('SIMOUT ' + JSON.stringify(out));
  document.title = 'SIMDONE';
}

// ===== 起動 =====
initRender(); initInput(); buildTitle();
$('#radarBox').addEventListener('click', () => $('#radarBox').classList.toggle('big'));
if (Q.get('sim')) runSim(+Q.get('sim'));
else {
  if (Q.get('quick')) {
    if (Q.get('tod')) CFG.tod = Q.get('tod'); if (Q.get('weather')) CFG.weather = Q.get('weather'); if (Q.get('stage')) CFG.stage = Q.get('stage'); if (Q.get('role')) { CFG.role = Q.get('role'); CFG.m = CFG.s = null; }
    for (const k of ['foe', 'dummy']) if (Q.get(k)) CFG[k] = Q.get(k); for (const k of ['bo', 'dn', 'rdur', 'inf']) if (Q.get(k)) CFG[k] = +Q.get(k);   // ?quick=1&mode=duel|practice
    startGame(Q.get('quick') === 'demo');
  }
  if (Q.get('touch')) enableTouch();
  if (Q.get('map')) $('#radarBox').classList.add('big');
  if (Q.get('pick')) { if (Q.get('role')) { CFG.role = Q.get('role'); CFG.m = CFG.s = null; refreshTitle(); } const p = Q.get('pick'); openPicker(p[0], +p[1]); }   // 確認用：?pick=m1
  requestAnimationFrame(frame);
}
