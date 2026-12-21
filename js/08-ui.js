'use strict';
// ===== 画面：タイトル・HUD・結果・ループ =====
const $ = s => document.querySelector(s);
const Q = new URLSearchParams(location.search);
const CFG_KEY = 'yotsudomoe_cfg';
let CFG = { mode: 'squad', teams: 4, size: 3, dur: 600, stage: 'rand', tod: 'rand', weather: 'rand', role: 'attacker', m: null, s: null,
  foe: 'rand', bo: 2, rdur: 180,          // 1対1：相手の役割・先に何本・1本の時間
  dummy: 'stand', dn: 6, inf: 1,        // 練習：的の動き・数・エーテル無限
  mwave: 5 };                             // 討伐：波の数
const defaultCfg = {...CFG};
try { Object.assign(CFG, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch (e) {}
if (!ROLE_ORDER.includes(CFG.role)) CFG.role = defaultCfg.role;
if (!['auto','fast','high'].includes(CFG.quality)) CFG.quality = 'auto';
IN.sensitivity = Number.isFinite(CFG.sensitivity) ? clamp(CFG.sensitivity,0.25,2.5) : 1;
V3.steady = CFG.steady ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
const validHand = h => Array.isArray(h) && h.length === 4 && h.every(g => g === null || (typeof g === 'string' && Object.hasOwn(GEARS,g)));
if (!validHand(CFG.m) || !validHand(CFG.s)) CFG.m = CFG.s = null;
function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(CFG)); } catch (e) {} }
function loadout() {
  const def = { m: ROLES[CFG.role].m.slice(), s: ROLES[CFG.role].s.slice() };
  const L = { m: (CFG.m || def.m).slice(), s: (CFG.s || def.s).slice() };
  const ok = g => !g || GEARS[g];
  return L.m.every(ok) && L.s.every(ok) && loadCost(L) <= C.COST_MAX ? L : def;   // 上限をこえた古い保存は役割の初期にもどす
}

function toast(txt) {
  const el = !$('#title').classList.contains('hide') && $('#saveNotice') || $('#toast'); if (!el) return;
  if (toast.last) toast.last.classList.remove('on');
  toast.last = el;
  el.textContent = txt; el.classList.add('on');
  clearTimeout(toast.tm); toast.tm = setTimeout(() => el.classList.remove('on'), 1600);
}

// ===== タイトル =====
// 試合の設定の選択肢（[値, ボタンの字, まとめの行に出す短い字]）
const TSEG = {
  teams: [[3, '3（三つ巴）', '三つ巴'], [4, '4（四つ巴）', '四つ巴']],
  size: [[2, '2人', '1部隊2人'], [3, '3人', '1部隊3人'], [4, '4人', '1部隊4人']],
  dur: [[300, '5分'], [600, '10分'], [900, '15分']],
  foe: [['rand', 'おまかせ', '相手おまかせ'], ...ROLE_ORDER.map(r => [r, ROLES[r].nm, '相手 ' + ROLES[r].nm])],
  bo: [[1, '1本勝負'], [2, '先に2本'], [3, '先に3本']],
  rdur: [[120, '2分', '1本2分'], [180, '3分', '1本3分'], [300, '5分', '1本5分']],
  dummy: [['stand', '立ったまま', '的は立ったまま'], ['walk', '歩く', '的は歩く'], ['fight', '撃ち返す', '的は撃ち返す']],
  dn: [[3, '3体', '的3体'], [6, '6体', '的6体'], [10, '10体', '的10体']],
  inf: [[1, '減らない', 'エーテル無限'], [0, 'ふつう', 'エーテルふつう']],
  mwave: [[3, '短い（3波）', '3波'], [5, 'ふつう（5波）', '5波']],
  stage: [['rand', 'おまかせ', 'ステージおまかせ'], ['town', '市街地'], ['mall', '商業施設（配電盤あり）', '商業施設'], ['river', '河川敷（広い・川と堤防）', '河川敷']],
  tod: [['rand', 'おまかせ', '時間帯おまかせ'], ['day', '昼'], ['dusk', '夕方'], ['night', '夜']],
  weather: [['rand', 'おまかせ', '天気おまかせ'], ['clear', '晴'], ['rain', '雨'], ['snow', '雪']],
};
const TSUM = { squad: ['teams', 'size', 'dur'], duel: ['foe', 'bo', 'rdur'], practice: ['dummy', 'dn', 'inf'], monster: ['mwave'] };
if (!Object.hasOwn(TSUM,CFG.mode)) CFG.mode = defaultCfg.mode;
for (const [k, values] of Object.entries(TSEG)) if (!values.some(([v]) => v === CFG[k])) CFG[k] = defaultCfg[k];
const SET_MAX = 8;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TT = { cfgOpen: false, ed: null, del: -1 };   // 設定のひらき・名前の入力中（'new' か 'ren'）・消すの確認中のセット
// マイセット：CFG.sets = [{ nm, role, m, s }]、CFG.cur = いま使っているセットの番号（-1 は役割の初期から）
if (!Array.isArray(CFG.sets)) CFG.sets = [];
const chosenSet = CFG.sets[CFG.cur];
CFG.sets = CFG.sets.filter(st => st && typeof st.nm === 'string' && ROLE_ORDER.includes(st.role) && validHand(st.m) && validHand(st.s));
CFG.cur = CFG.sets.indexOf(chosenSet);
if (typeof CFG.cur !== 'number' || !CFG.sets[CFG.cur]) CFG.cur = -1;
const sameLo = (a, b) => JSON.stringify(a.m) === JSON.stringify(b.m) && JSON.stringify(a.s) === JSON.stringify(b.s);
function useSet(i) {
  const st = CFG.sets[i]; if (!st) return;
  CFG.role = ROLES[st.role] ? st.role : CFG.role; CFG.m = st.m.slice(); CFG.s = st.s.slice(); CFG.cur = i;
  TT.del = -1; TT.ed = null; saveCfg(); refreshTitle();
}
function saveSet(nm) {
  const L = loadout(), st = { nm: nm || 'セット' + (CFG.sets.length + 1), role: CFG.role, m: L.m.slice(), s: L.s.slice() };
  if (TT.ed === 'ren' && CFG.sets[CFG.cur]) CFG.sets[CFG.cur].nm = st.nm;
  else if (CFG.sets.length < SET_MAX) { CFG.sets.push(st); CFG.cur = CFG.sets.length - 1; toast('「' + st.nm + '」を保存しました'); }
  TT.ed = null; saveCfg(); refreshTitle();
}

function buildTitle() {
  const icon = d => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const modes = [
    ['squad','部隊戦','M8 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M5 21v-2a7 6 0 0 1 14 0v2M4 6a3 3 0 0 0 1 6M1 19v-2l2-2M20 6a3 3 0 0 1-1 6m4 7v-2l-2-2'],
    ['duel','1対1','M15 12l6-6V3h-3l-6 6M9 12L3 6V3h3l12 12M3 21l6-6m-6 0 6 6m12 0-6-6m6 0-6 6'],
    ['practice','練習','M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M1 12h6m10 0h6M12 1v6m0 10v6M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
    ['monster','討伐','M3 20c2-6 5-9 9-9s7 3 9 9M8 14c0-4 1.8-7 4-7s4 3 4 7M10 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0M5 8 3 5m16 3 2-3'],
    ['online','オンライン','M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M2 12h20M12 2c-6 4-6 16 0 20 6-4 6-16 0-20Z']
  ];
  const seg = k => `<div class="seg" data-k="${k}">` + TSEG[k].map(([v, t, short]) =>
    `<b data-v="${v}">${k === 'stage' ? stageArt(v) : ''}${k === 'stage' && v !== 'rand' ? short || t : t}</b>`).join('') + '</div>';
  const row = (lab, k, cls) => `<div class="row${cls ? ' ' + cls : ''}"><label>${lab}</label>${seg(k)}</div>`;
  $('#title').innerHTML = `
  <div class="sheet ttl">
    <header class="th">
      <div class="tools">
        <button id="howBtn">${icon('M2 5q5-2 10 1 5-3 10-1v14q-5-2-10 1-5-3-10-1ZM12 6v14')}あそびかた</button>
        <button id="optBtn">${icon('M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7ZM13 10h4v4h-4ZM7 16h4v4H7Z')}設定</button>
        <button id="fullBtn" aria-label="全画面表示" title="全画面表示">${icon('M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6')}</button>
      </div>
      <div class="brand">
        <div class="tagline"><i></i>市街模擬戦</div>
        <h1>よつどもえ</h1>
        <div class="roman">YOTSU<span>DOMOE</span></div>
      </div>
    </header>
    <div class="deck">
    <section class="battle">
    <h2>${icon('M12 2 2 7l10 5 10-5ZM2 12l10 5 10-5M2 17l10 5 10-5')}対戦モード <small>MATCH</small></h2>
    <div class="seg modes" data-k="mode">${modes.map(([id,label,d]) => `<b data-v="${id}">${icon(d)}${label}</b>`).join('')}</div>
    <p class="mnote" id="mnote"></p>
    <div class="msum"><span id="msum"></span><button class="tbtn" id="msBtn" type="button" aria-controls="mcfg"></button></div>
    <section class="onl hide" id="onl">
      <div class="prow"><label>名前</label><div class="chips"><input id="onName" maxlength="12" placeholder="隊長" autocomplete="off"></div></div>
      <div class="prow"><label>部屋を作る</label><div class="chips"><button class="chip" id="onSquad" type="button">部隊戦（2〜4人）</button><button class="chip" id="onDuel" type="button">1対1</button><button class="chip" id="onMonster" type="button">討伐・協力（2〜4人）</button></div></div>
      <div class="prow"><label>部屋に入る</label><div class="chips"><input id="onCode" maxlength="8" placeholder="部屋番号（6文字）" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="chip" id="onJoin" type="button">入る</button></div></div>
      <p class="onMsg"><span id="onMsg"></span><button class="chip act hide" id="onCancel" type="button">やめる</button></p>
    </section>
    <section class="cfg hide" id="mcfg">
      ${row('ステージ', 'stage')}
      <p class="stageInfo"></p>
      ${row('時間帯', 'tod')}${row('天気', 'weather')}
      ${row('部隊の数', 'teams', 'm-squad')}${row('1部隊の人数', 'size', 'm-squad')}${row('試合時間', 'dur', 'm-squad')}
      ${row('相手の役割', 'foe', 'm-duel')}${row('勝負', 'bo', 'm-duel')}${row('1本の時間', 'rdur', 'm-duel')}
      ${row('的の動き', 'dummy', 'm-practice')}${row('的の数', 'dn', 'm-practice')}${row('エーテル', 'inf', 'm-practice')}
      ${row('波の数', 'mwave', 'm-monster')}
      <button type="button" id="cfgDone">設定を完了</button>
    </section>
    <div class="go">
      <button id="goBtn" class="main">出撃</button>
      <button id="demoBtn">${icon('M1 12Q12 -4 23 12Q12 28 1 12ZM8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0')}観戦</button>
    </div>
    </section>
    <section class="armory">
    <div class="gearHead"><h2>${icon('M4 7l8-4 8 4v10l-8 4-8-4ZM4 7l8 4 8-4m-8 4v10M8 5l8 4v4')}役割と装備 <small>LOADOUT</small></h2><div class="cost" id="cost"></div></div>
    <div class="prow"><label>役割</label><div class="chips" id="roleChips">${ROLE_ORDER.map((r,i) => `<button class="chip" type="button" data-r="${r}" title="${esc(ROLES[r].d)}">${roleArt(i)}<span>${ROLES[r].nm}</span></button>`).join('')}</div></div>
    <p class="rdesc" id="rdesc"></p>
    <section class="lo" id="lo"></section>
    <p class="gdesc" id="gdesc"></p>
    <div class="presets"><span id="loNm"></span><div class="chips" id="setChips"></div></div>
    <div class="setEd hide" id="setEd"><input id="setNm" maxlength="12" placeholder="セットの名前" autocomplete="off"><button class="chip on" id="setOk" type="button">保存</button><button class="chip" id="setNo" type="button">やめる</button></div>
    </section>
    </div><div id="saveNotice" role="status"></div>
  </div>`;
  document.querySelectorAll('#title .seg').forEach(sg => {
    const k = sg.dataset.k;
    sg.querySelectorAll('b').forEach(b => {
      b.tabIndex = 0; b.setAttribute('role','button');
      b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } };
      b.onclick = () => { if (k === 'mode') { TT.online = b.dataset.v === 'online'; if (TT.online) { refreshTitle(); return; } } CFG[k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; saveCfg(); refreshTitle(); };
    });
  });
  document.querySelectorAll('#roleChips .chip').forEach(el => el.onclick = () => { CFG.role = el.dataset.r; CFG.m = null; CFG.s = null; CFG.cur = -1; TT.del = -1; TT.ed = null; saveCfg(); refreshTitle(); });
  $('#msBtn').onclick = () => {
    TT.cfgOpen = !TT.cfgOpen; refreshTitle();
    if (TT.cfgOpen) $('#mcfg').scrollIntoView({block:'nearest'});
    else $('.battle').scrollIntoView({block:'nearest'});
  };
  $('#cfgDone').onclick = () => { $('#msBtn').click(); $('#msBtn').focus({preventScroll:true}); };
  const full = $('#fullBtn');
  full.hidden = !document.fullscreenEnabled;
  full.onclick = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch (_) { toast('全画面に切り替えられませんでした'); }
  };
  document.addEventListener('fullscreenchange', () => {
    full.title = document.fullscreenElement ? '全画面を終了' : '全画面表示';
    full.setAttribute('aria-label', full.title);
  });
  $('#setOk').onclick = () => saveSet($('#setNm').value.trim());
  $('#setNo').onclick = () => { TT.ed = null; refreshTitle(); };
  $('#setNm').onkeydown = e => { if (e.key === 'Enter') $('#setOk').onclick(); else if (e.key === 'Escape') $('#setNo').onclick(); };
  $('#goBtn').onclick = () => startGame(false);
  $('#demoBtn').onclick = () => startGame(true);
  $('#howBtn').onclick = () => { buildHow(); $('#how').classList.remove('hide'); };
  $('#optBtn').onclick = openOpts;
  // オンライン（09-net.js。押したときに呼ぶ）
  $('#onName').value = typeof netLoadName === 'function' ? netLoadName() : '';
  $('#onName').onchange = () => { if (typeof netTakeName === 'function') netTakeName(); };
  $('#onSquad').onclick = () => netCreate('squad');
  $('#onDuel').onclick = () => netCreate('duel');
  $('#onMonster').onclick = () => netCreate('monster');
  $('#onJoin').onclick = () => netJoinRoom($('#onCode').value);
  $('#onCode').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) netJoinRoom($('#onCode').value); };
  $('#onCancel').onclick = () => netCancel();
  refreshTitle();
}
// 音・スマホ操作は別の小さな画面に
function bindViewOptions(el) {
  for(const slider of el.querySelectorAll('[data-snd]')){
    const level=document.createElement('output');
    const update=()=>level.textContent=slider.value+'%';
    slider.after(level);slider.addEventListener('input',update);update();
  }
  const block = document.createElement('div');
  block.className = 'viewOptions';
  block.innerHTML = `<label>画質<select class="quality"><option value="auto">自動調整</option><option value="high">高精細</option><option value="fast">軽量</option></select></label>
    <small class="qualityHelp"></small>
    ${IN.touch || tchDevice() ? '' : `<label>マウス感度<input type="range" min="25" max="250" step="5" value="${Math.round(IN.sensitivity*100)}"><output>${Math.round(IN.sensitivity*100)}%</output></label>`}
    <label>画面の揺れを抑える<input type="checkbox" ${V3.steady ? 'checked' : ''}></label>`;
  const select = block.querySelector('select');
  const explain = () => block.querySelector('small').textContent = ({
    auto:'動作の重さに合わせて解像度を調整します。', high:'高い解像度で固定します。動作が重い場合は自動調整へ。', fast:'解像度を下げ、動く影と光のにじみを省きます。'
  })[select.value];
  select.value = CFG.quality; explain();
  select.onchange = () => { setRenderQuality(CFG.quality = select.value); explain(); saveCfg(); };
  const slider = block.querySelector('[type=range]');
  if (slider) slider.oninput = () => {
    IN.sensitivity = CFG.sensitivity = +slider.value / 100;
    slider.nextElementSibling.value = slider.value + '%'; saveCfg();
  };
  block.querySelector('[type=checkbox]').onchange = e => { V3.steady = CFG.steady = e.target.checked; saveCfg(); };
  const sheet = el.querySelector('.sheet');
  if (el.id === 'topt') sheet.querySelector('h2').after(block); else sheet.append(block);
}
function openOpts() {
  const el = $('#topt'), tch = typeof tchPanel === 'function' && tchDevice();
  el.innerHTML = `<div class="sheet small"><h2>画面・操作・サウンド</h2>${typeof sndPanel === 'function' ? sndPanel() : ''}${tch ? tchPanel(false) : ''}
    <div class="go"><button type="button" class="kmOpen">キー・ボタンの割り当て</button><button id="optBack" class="main">もどる</button></div></div>`;
  el.querySelectorAll('.kmOpen').forEach(b => b.onclick = () => kmOpen());   // キーボード・コントローラーの割り当て（07i-keymap.js）
  if (typeof sndBind === 'function') sndBind(el);
  if (typeof tchBind === 'function') tchBind(el);
  bindViewOptions(el);
  el.querySelectorAll('.tchEdit').forEach(b => b.onclick = () => { el.classList.add('hide'); tchEditOpen(); });
  $('#optBack').onclick = () => el.classList.add('hide');
  el.onclick = e => { if (e.target === el) el.classList.add('hide'); };
  el.classList.remove('hide');
}
function refreshTitle() {
  document.querySelectorAll('#title .seg').forEach(sg => sg.querySelectorAll('b').forEach(b => b.classList.toggle('on', sg.dataset.k === 'mode' && TT.online ? b.dataset.v === 'online' : !(sg.dataset.k === 'mode' && b.dataset.v === 'online') && String(CFG[sg.dataset.k]) === b.dataset.v)));
  const md = CFG.mode || 'squad';
  const river = $('#mcfg [data-v=river]');
  river.classList.toggle('hide', md === 'duel');
  if (md === 'duel' && CFG.stage === 'river') $('#mcfg [data-v=town]').classList.add('on');
  document.querySelectorAll('#title .seg b').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('on')));
  $('#msBtn').setAttribute('aria-expanded', TT.cfgOpen && !TT.online);
  for (const m of ['squad', 'duel', 'practice', 'monster']) document.querySelectorAll('#title .m-' + m).forEach(el => el.classList.toggle('hide', m !== md));
  $('#mnote').textContent = md === 'duel' ? '相手ひとりとの勝負。せまい囲い（56m四方）の向かいの角から始まり、先に決めた本数をとった方の勝ち。'
    : md === 'practice' ? '時間制限なしでギアを試せます。命中率と与えた傷を表示。終了は一時停止メニューから。'
    : md === 'monster' ? '自分とNPC 3人の部隊で、町に開く門から来る敵性体の波を撃退する。弱点はどれも目。最終波には人型の「残響」が出る。部隊が全員離脱すると失敗。'
    : `3〜4部隊の勝ち残り戦。撃破は1点、最後まで1人でも残れば${C.SURVIVE}点。`;
  const short = k => { if (k === 'stage' && md === 'duel' && CFG.stage === 'river') return '市街地'; const o = TSEG[k].find(x => String(x[0]) === String(CFG[k])); return o ? o[2] || o[1] : ''; };
  const summary = ks => ks.map(short).filter(Boolean).map(x => `<em>${x}</em>`).join('<i> / </i>');
  const stage = md === 'duel' && CFG.stage === 'river' ? 'town' : CFG.stage;
  const desc = {town:'住宅街の路地と屋根を使った立体戦',mall:'配電盤を落とすと暗闇になる屋内戦',river:'川と堤防を挟んだ、見通しのよい広い戦場',rand:md === 'duel' ? '市街地と商業施設からランダムに選択' : '3つのステージからランダムに選択'};
  $('#mcfg .stageInfo').textContent = desc[stage];
  $('#msum').innerHTML = summary(TSUM[md]);
  $('#msBtn').innerHTML = stageArt(stage,md === 'duel') +
    `<span class="place"><strong>${stage==='rand'?'ステージおまかせ':short('stage')}</strong><small>${CFG.tod==='rand'&&CFG.weather==='rand'?'時間帯・天気おまかせ':summary(['tod','weather'])}</small></span>
    <span class="editMatch">${TT.cfgOpen?'とじる':'試合設定'}<i></i></span>`;
  $('#mcfg').classList.toggle('hide', !TT.cfgOpen || !!TT.online);
  $('#onl').classList.toggle('hide', !TT.online);
  for (const id of ['#msBtn', '#goBtn']) $(id).classList.toggle('hide', !!TT.online);
  $('#msum').parentNode.classList.toggle('hide', !!TT.online);
  if (TT.online) $('#mnote').textContent = '部屋番号を伝えるだけで、友だちと対戦できる（登録はいらない）。部隊戦は2〜4人がそれぞれ別の部隊の隊長になり、ほかの隊員はNPC。';
  $('#goBtn').textContent = md === 'duel' ? '対戦開始' : md === 'practice' ? '練習開始' : md === 'monster' ? '討伐開始' : '出撃';
  $('#demoBtn').classList.toggle('hide', md === 'practice' || !!TT.online);   // 討伐も観戦できる（NPC 4人の部隊を見る。2026-12-21）
  const L = loadout(), def = { m: ROLES[CFG.role].m, s: ROLES[CFG.role].s };
  const cur = CFG.sets[CFG.cur] || null, dirty = cur && (!sameLo(cur, L) || cur.role !== CFG.role);
  document.querySelectorAll('#roleChips .chip').forEach(el => { el.setAttribute('aria-pressed',el.dataset.r===CFG.role); el.classList.toggle('on', !cur && el.dataset.r === CFG.role); el.classList.toggle('base', !!cur && el.dataset.r === CFG.role); });
  $('#loNm').textContent = cur ? 'マイセット「' + cur.nm + '」' + (dirty ? '（変更あり・未保存）' : '')
    : ROLES[CFG.role].nm + (sameLo(def, L) ? 'の初期の組み合わせ' : 'をもとに変更（未保存）');
  $('#rdesc').textContent = ROLES[CFG.role].d + (cur ? '（このセットの役割）' : '');
  // マイセットの列：保存したセット・いま使っているセットへの操作・保存ボタン
  let h = CFG.sets.map((st, i) => `<button class="chip set${i === CFG.cur ? ' on' : ''}" type="button" data-i="${i}">${esc(st.nm)}<small>${loadCost(st)}</small></button>`).join('');
  if (cur) {
    if (dirty) h += '<button class="chip act" type="button" data-a="over">上書き保存</button>';
    h += '<button class="chip act" type="button" data-a="ren">名前を変える</button>';
    h += `<button class="chip act${TT.del === CFG.cur ? ' warn' : ''}" type="button" data-a="del">${TT.del === CFG.cur ? 'もう一度押すと消える' : '消す'}</button>`;
  }
  if (CFG.sets.length < SET_MAX && (!cur || dirty)) h += `<button class="chip add" type="button" data-a="new">${cur ? '別のセットとして保存' : 'いまの組み合わせを保存'}</button>`;
  $('#setChips').innerHTML = h;
  document.querySelectorAll('#setChips .chip.set').forEach(b => b.onclick = () => useSet(+b.dataset.i));
  document.querySelectorAll('#setChips .chip.act, #setChips .chip.add').forEach(b => b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'over') { CFG.sets[CFG.cur] = { nm: cur.nm, role: CFG.role, m: L.m.slice(), s: L.s.slice() }; TT.del = -1; saveCfg(); toast('「' + cur.nm + '」に上書きしました'); refreshTitle(); return; }
    if (a === 'del') {
      if (TT.del !== CFG.cur) { TT.del = CFG.cur; refreshTitle(); return; }
      CFG.sets.splice(CFG.cur, 1); toast('「' + cur.nm + '」を消しました'); CFG.cur = -1; TT.del = -1; saveCfg(); refreshTitle(); return;
    }
    TT.ed = a; TT.del = -1; refreshTitle();
    const inp = $('#setNm'); inp.value = a === 'ren' ? cur.nm : ''; inp.placeholder = 'セット' + (CFG.sets.length + 1); inp.focus(); inp.select();
  });
  $('#setEd').classList.toggle('hide', !TT.ed);
  $('#setOk').textContent = TT.ed === 'ren' ? '名前を決める' : '保存';
  $('#cost').innerHTML = costBar(loadCost(L));
  const row = (side, lab, keys) => `<div class="lrow"><span class="side">${lab}</span>` +
    L[side].map((g, i) => `<button class="slot${g ? '' : ' empty'}" style="--tint:${gearTint(g)}" data-side="${side}" data-i="${i}"><i>${keys[i]}</i>` +
      (g ? `<img src="${gearIcon(g)}" alt=""><b>${GEARS[g].nm}</b><small>${pips(GEARS[g].pt)}</small>` : '<b>＋<span>追加</span></b>') + '</button>').join('') + '</div>';
  $('#lo').innerHTML = row('m', 'メイン<small>右手</small>', ['1', '2', '3', '4']) + row('s', 'サブ<small>左手</small>', ['5', '6', '7', '8']);
  document.querySelectorAll('#lo .slot').forEach(b => {
    b.onclick = () => openPicker(b.dataset.side, +b.dataset.i);
    b.onmouseenter = b.onfocus = () => {
      const g = L[b.dataset.side][+b.dataset.i];
      $('#gdesc').textContent = g ? `${GEARS[g].nm}　／　${GEARS[g].cat}　／　重さ ${fmtKg(gearWt(g))}　／　コスト ${GEARS[g].pt}` : '空き枠を選んでギアを追加';
    };
    b.onmouseleave = b.onblur = () => { $('#gdesc').textContent = '装備枠を選んでギアを変更'; };
  });
  $('#gdesc').textContent = '装備枠を選んでギアを変更';
}
const pips = n => '◆'.repeat(n);
function costBar(used, add) {
  let cells = '';
  for (let i = 0; i < C.COST_MAX; i++) cells += `<i class="${i < used ? 'u' : i < used + (add || 0) ? 'a' : ''}"></i>`;
  return `<span>コスト</span><div class="cells">${cells}</div><b>${used}<small> / ${C.COST_MAX}</small></b>`;
}

// ===== ギア一覧（カードから選ぶ）=====
function openPicker(side, i) {
  const pk = $('#gearPick'), L = loadout(), cur = L[side][i], key = i + (side === 'm' ? 1 : 5);
  const used = loadCost(L) - gearPt(cur), room = C.COST_MAX - used;
  const basic = Object.fromEntries(BASIC_GEAR.map(b=>[b.id,b]));
  const groups = [...GEAR_GROUPS,['基本装備','全員が標準で装備']];
  const why = g => basic[g] ? '全員が標準で装備しています' : g === cur ? 'この枠に装備中です'
    : L[side].includes(g) ? '同じ手に装備済みです' : gearPt(g)>room ? `コストが ${gearPt(g)-room} 不足しています` : '';
  const card = g => {
    const G = basic[g] || GEARS[g];
    return `<button class="gcard${g===cur?' cur':why(g)?' no':''}" data-g="${g}" style="--tint:${gearTint(g)}" type="button">
      <img src="${gearIcon(g)}" alt=""><span class="gp">${G.pt||0}</span>
      <b>${G.nm}</b><small>${g===cur?'装備中':basic[g]?'基本装備':L[side].includes(g)?'同じ手に装備済':G.pt>room?'コスト不足':fmtKg(gearWt(g))}</small></button>`;
  };
  pk.innerHTML = `<div class="sheet wide" role="dialog" aria-modal="true" aria-labelledby="gearHeading">
    <header class="gearTop"><h2 id="gearHeading">ギア一覧 <small>${side==='m'?'メイン ／ 右手':'サブ ／ 左手'}　枠 ${key}</small></h2>
      <div class="go"><button id="gpClear" ${cur?'':'disabled'}>空きにする</button><button id="gpBack">もどる</button></div></header>
    <div class="filters">${['すべて',...groups.map(g=>g[0])].map((s,n)=>`<button class="chip" data-filter="${n}">${s}</button>`).join('')}
    <label><input type="checkbox" id="availableGear">装備可能のみ</label></div>
    <div class="catalog">
      <div id="gearList">${groups.map(([cat,sub])=>{
        const list = cat==='基本装備'?Object.keys(basic):GEAR_ORDER.filter(g=>GEARS[g].cat===cat);
        return `<h3 class="gh">${cat}<small>${sub}</small></h3><div class="gcards">${list.map(card).join('')}</div>`;
      }).join('')}<p id="noGear" class="hide">この条件で装備できるギアはありません。別の種類を選ぶか、ほかの枠を空けてください。</p></div>
      <aside class="inspect"><div id="gearInfo" aria-live="polite"></div><button id="equipNow" type="button"></button></aside>
    </div></div>`;
  const cards = [...pk.querySelectorAll('.gcard')], equip = $('#equipNow');
  let category = 0, selected;
  function select(g) {
    selected = g;
    for (const b of cards) b.setAttribute('aria-pressed', b.dataset.g===g);
    equip.disabled = !g || !!why(g);
    equip.textContent = !g ? 'ギアを選択' : why(g) || (cur?'入れ替える':'装備する');
    const info = $('#gearInfo');
    if (!g) {info.innerHTML=''; return;}
    const G = GEARS[g] || basic[g], tint = gearTint(g);
    const total = used + (G.pt || 0);
    info.parentElement.style.setProperty('--tint',tint);
    info.innerHTML = `<div class="gearArt"><img src="${gearIcon(g)}" alt=""></div>
      <div class="gearName"><strong>${G.nm}</strong><span>${G.cat || '基本装備'}</span></div>
      ${basic[g]?'':`<div class="gearCompare">${cur?GEARS[cur].nm:'空き枠'} <b>→</b> ${G.nm}　 <span class="${total>C.COST_MAX?'over':''}">コスト ${loadCost(L)} → ${total} / ${C.COST_MAX}</span></div>
      <div class="cost">${costBar(used,G.pt)}</div>${wtLine(g)}`}
      <p>${G.d}</p>${basic[g]?'':`<small>起動中のギアの合計が ${C.WT_FREE}kg を超えると、移動とジャンプが弱まります。足の数値は障壁と併用した場合です。</small>`}`;
    info.scrollTop=0;
  }
  function filterGear() {
    const available = $('#availableGear').checked;
    const choices = [];
    pk.querySelectorAll('[data-filter]').forEach(b=>{
      b.classList.toggle('on', +b.dataset.filter===category);
      b.setAttribute('aria-pressed', b.classList.contains('on'));
    });
    pk.querySelectorAll('.gcards').forEach((group,n)=>{
      const prev = choices.length;
      for (const item of group.children) {
        const g = item.dataset.g, show=(!category || category===n+1) && (!available || !why(g));
        item.classList.toggle('hide',!show);
        if (show) choices.push(g);
      }
      group.classList.toggle('hide',choices.length===prev);
      group.previousElementSibling.classList.toggle('hide',choices.length===prev);
    });
    $('#noGear').classList.toggle('hide',!!choices.length);
    $('#gearList').scrollTop=0;
    select(choices.includes(selected) ? selected : choices[0]);
  }
  const put = g => {
    if (g && why(g)) return;
    L[side][i]=g; CFG.m=L.m; CFG.s=L.s; saveCfg(); refreshTitle(); closePicker();
    toast(g ? GEARS[g].nm+' を装備しました' : '枠を空けました');
  };
  pk.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{
    category=+b.dataset.filter;
    if(category===groups.length) $('#availableGear').checked=false;
    filterGear();
  });
  $('#availableGear').onchange=filterGear;
  for(const b of cards) {
    b.onclick=()=>select(b.dataset.g);
    b.ondblclick=()=>put(b.dataset.g);
    b.onkeydown=e=>{if(e.key==='Enter' && selected===b.dataset.g && !e.repeat){e.preventDefault();put(selected);}};
  }
  equip.onclick=()=>{if(selected)put(selected);};
  $('#gpClear').onclick=()=>put(null);
  $('#gpBack').onclick=closePicker;
  pk.returnSlot=`#lo [data-side="${side}"][data-i="${i}"]`;
  pk.classList.remove('hide'); pk.scrollTop=0;
  $('#title').inert=true;
  selected=cur;filterGear();
  const active=pk.querySelector('.gcard[aria-pressed=true]');
  if(active) {active.focus({preventScroll:true}); if(cur)active.scrollIntoView({block:'nearest'});}
}
function closePicker() {
  const pk=$('#gearPick'); pk.classList.add('hide'); $('#title').inert=false;
  if(pk.returnSlot) $(pk.returnSlot)?.focus({preventScroll:true});
}
// カードの重さの行：数字と棒（いちばん重い機関砲で満タン）。手に持つだけで遅くなる重さなら色を変える
function wtLine(g) {
  const w = gearWt(g), mx = Math.max(...Object.values(GEAR_WT)), slow = w + 0.5 > C.WT_FREE;   // 障壁(0.5)といっしょに持ってこえるか
  const sp = Math.round((1 - Math.max(C.WT_MIN, 1 - C.WT_SPD * Math.max(0, w + 0.5 - C.WT_FREE))) * 100);
  return `<span class="gw${w >= 6 ? ' heavy' : ''}"><span>重さ ${fmtKg(w)}</span><span class="wb"><s style="width:${Math.max(4, w / mx * 100)}%"></s></span>${slow && sp > 0 ? `<span class="ws">足 −${sp}%</span>` : ''}</span>`;
}

function buildHow() {
  $('#how').innerHTML = `<div class="sheet how">
  <h2>あそびかた</h2>
  <h3>命中と被弾のサイン</h3>
  <p>照準に<b>白い×</b>が出たら命中です。金色の×は頭部への命中、水色の十字は防御された合図です。赤い弧は攻撃を受けた瞬間の方向を示します。</p>
  <h3>勝ち負け</h3>
  <p>3〜4の部隊がいっせいに戦い、点の合計で順位を決めます。敵を緊急離脱させると <b>+1点</b>、試合の終わり（時間切れか、残りが1部隊）に1人でも残っていれば <b>+${C.SURVIVE}点</b>（残りの人数は関係なし）。トドメが漏出によるエーテル切れや崩れた建物のがれきでも、最後に傷をつけた敵の部隊に +1点 が入ります（漏出していないときは${C.ASSIST_T}秒以内の傷だけ）。自分から緊急離脱したときだけは、誰にも点は入りません。合計が同じなら、残っている人数の多い部隊が上です。</p>
  <h3>戦闘体とエーテル</h3>
  <p>体力のかわりにエーテルがあり、ギアを使う・傷から漏れる ことで減ります。0になると緊急離脱。頭か胴に深い傷を受けると、その場で離脱です。腕を失うと、その手で持つギア（刃・銃・狙撃銃・弾をつくるギア）は使えません（変形刃だけは使える）。障壁・伸刃・替刃・隠れ外套・跳板のように手に持たないギアは、腕がなくても使えます。脚を失うと遅くなります。失った部位や傷からは、エーテルが漏れ続けます。</p>
  <h3>ギアの起動</h3>
  <p>右手（メイン）4枠と左手（サブ）4枠から、<b>1つずつ</b>起動できます。同じ手の別のギアを起動すると、前のものは切れます。たとえば「太刀＋障壁」から左手で隠れ外套を起動すると、障壁は消えます。透明化はほかのギアを全部止め、重り弾は反対の手の射撃ギアといっしょにしか使えません。伸刃と替刃は反対の手で太刀を起動しているときだけ使えます（伸刃：斬撃を扇形に遠くまでのばす／替刃：F で太刀の形を刀・槍・鎌に変える）。障壁を両手で起動すると全方位の守りになります。</p>
  <h3>鍔迫り合い</h3>
  <p>刃（太刀・変形刃・盾剣の剣）は、<b>G を押している間</b>（スマホは「受け」ボタン）だけ前からの攻撃を刃で受けられます。持っているだけでは受けません。構えている間は足が遅く、斬るとその間は構えがとけます。</p>
  <p>刃どうしがほぼ同時に斬り合ったときや、刃で受けた近くからの斬りの一部は、鍔迫り合いになります。刃を合わせたまま押し合い、<b>攻撃のボタンを連打</b>すると強く押せます（刃の重さ・エーテル・脚でも変わります）。押し勝つと相手を押し飛ばし、相手は少しのあいだギアが使えず刃でも受けられません。押し合っている間は2人とも動けないので、まわりの敵に狙われやすくなります。</p>
  <h3>ギアのコスト</h3>
  <p>ギアにはそれぞれコストがあり、8つの枠に入れたギアの合計が <b>${C.COST_MAX}</b> までしか組めません。強いギアほどコストが高く、たとえば重銃は${GEARS.juu2.pt}、透明化は${GEARS.toumei.pt}、障壁や跳板は1です。両手に同じギアを入れると、それぞれ数えます。レーダーと緊急離脱は全員が持つ基本装備で、コストはかかりません。タイトルの枠を押すとギアの一覧が開きます。</p>
  <h3>ギアの重さ</h3>
  <p>ギアにはそれぞれ重さがあります（変形刃や障壁は${fmtKg(GEARS.hari.wt)}以下、太刀は${fmtKg(GEARS.tachi.wt)}、長銃は${fmtKg(GEARS.chou.wt)}、重銃は${fmtKg(GEARS.juu2.wt)}、機関砲は${fmtKg(GEARS.kikan.wt)}）。数えるのは <b>いま手に持っている（起動している）ギアだけ</b>です。両手の合計が ${C.WT_FREE}kg をこえると、こえた1kgごとに足が約${Math.round(C.WT_SPD * 100)}%遅くなり、跳ぶ力と跳んだときの飛び出しの距離も少し落ちます。重い武器のまま走りまわらず、移動のあいだは軽いギアに持ちかえると速く動けます。いまの重さは左下に出ます。</p>
  <h3>索敵</h3>
  <p>名前の札は見えている敵、点線の札は味方が見ている敵、ひし形はレーダーだけの反応、×は最後に見た位置です（建物ごしにも出ます）。右上はレーダー。味方から${C.RADAR}m以内の敵が映りますが、隠れ外套を着た相手は映りません（撃つと一瞬だけ反応が出ます）。夜は見える距離が短く、撃つと銃口の光で見つかりやすくなります。雪の日は足あとが残ります。</p>
  <h3>商業施設のステージ</h3>
  <p>まん中に天井のある大きな <b>2階建て</b> の建物があり、中は店と通路と吹きぬけです。2階は外壁ぞいの回廊と、店の区画のまわりの通路、通路をまたぐ橋でできていて、通路の上は吹きぬけなので1階と2階で撃ち合えます。2階へは回廊の内がわの <b>エスカレーター</b> でのぼるか、吹きぬけからジャンプで床のふちへ跳び上がります（2階の床の下では頭がつかえて高く跳べません）。2階のふちには手すりがないので、そのまま1階へ飛び降りられます。中は照明で明るく見通せますが、どこかの壁ぎわにある <b>配電盤</b>（作戦図の「電」）にさわると照明が消えます。落とした部隊はすぐに暗視（緑の画面）に切りかわり、ほかの部隊はオペレーターが切りかえるまでの約10秒、${C.DARK_VIS}mほどしか見えません。暗いところで撃つと銃口の光で見つかりやすくなります。建物が崩れたり擲弾が爆ぜたりすると、しばらく土煙が残って視線をさえぎります。</p>
  <h3>弾の割り振りと分割</h3>
  <p>弾をつくるギア（直射弾・炸裂弾・曲射弾・追尾弾）は、R で「威力・弾速・射程」のどれを重く見るかを切りかえられます。T では弾を <b>2〜4つに分割</b> でき、弾の数がふえるかわりに1つの威力は割った数だけ減り（2つで1/2・3つで1/3・4つで1/4、合計は同じ）、散らばりも広がります。広く撒いて当てたい・障壁の横からかすめたいときは分割、障壁を一点で割りたいときは分割なし、と使い分けます。炸裂弾を分割すると爆ぜる範囲はせまくなります。</p>
  <h3>合成弾</h3>
  <p>右手（メイン）と左手（サブ）の両方で弾をつくるギアを起動しているとき、<b>Q</b>（スマホは「合成」）で2つを合わせて1つの弾にできます。弾の数は1つのギア分（ちがう弾どうしは2つの数のまん中）ですが、1発がずっと重くなります。ちがう弾どうしなら両方の特性をあわせ持ち、同じ弾どうしなら元の特性がもっと強くなります（威力もいちばん大きい）。合成には <b>${C.COMP_T}秒</b> かかり、その間は両手とも撃てません（動いたり跳んだりはできる）。エーテルは両方のギアの1回分の合計の${Math.round(C.COMP_COST * 100)}%を始めに払います。できあがったら左クリック（または Q）で撃ち、撃ったあとは両手とも${C.COMP_CD}秒撃てません。合成中・合成のあとにどちらかのギアを持ちかえると、合成は消えます。割り振り（R）と分割（T）は合成弾にもかかります。</p>
  <table class="keys">${Object.entries(CBUL).map(([k, c]) => `<tr><td>${c.nm}</td><td>${c.d}</td></tr>`).join('')}</table>
  <h3>そのほかのギア</h3>
  <p>拳銃・散弾銃（近いほど強い）・機関砲（強いが足がおそくなる）・擲弾銃（山なりに飛んで壁の向こうで爆ぜる）。瞬移は向いた方へ一瞬で移ります。標識弾は反対の手の射撃に目印をつけ、当たった敵は外套を着ていても12秒間レーダーに映ります。仕掛けは見えない罠を置き、近づいた敵の足もとで爆ぜます。</p>
  <h3>ジャンプと高さ</h3>
  <p>だれでも最初からジャンプできます（スペース）。ジャンプは <b>1段だけ</b> で、空中ではもう跳べません。コンテナや低い家の屋根になら乗れます。隆壁を人の足もとに立てると、その人は空へはね上がります（自分の足もとを見て立てれば自分も跳べます）。跳板は空中でも <b>何度でも続けて</b> 使え（エーテルは毎回減ります）、見上げて使うほど高く跳ぶので、高い建物の屋上へも上がれます。屋根の上からは塀ごしに見下ろせますが、こちらも見つかりやすくなります。高さがちがう相手には刃がとどきません。</p>
  <h3>緊急離脱（任意）</h3>
  <p>Bを長押しすると自分から離脱できます。相手に点を渡さずに抜けられますが、次のどれかに当てはまるとできません。</p>
  <ul><li>半径${C.BAIL_LOCK}m以内に敵がいる</li><li>${C.BAIL_CALM}秒以内に傷を受けた・攻撃した（交戦中）</li><li>敵に姿を見られている</li></ul>
  <h3>音</h3>
  <p>銃声や足音は、鳴った方向・距離から聞こえます（建物の向こうの音はこもる）。ヘッドホンだと敵の位置がわかりやすい。弾がすぐそばをかすめると風を切る音、透明化中の相手は足音がしません。BGM は近くで交戦が始まると激しくなり、残り1分で速くなります。音量はタイトルと一時停止の画面で、V キーで消音。</p>
  <h3>モード</h3>
  <p><b>部隊戦</b>：3〜4部隊の勝ち残り戦（ふつうの試合）。<b>1対1</b>：相手ひとりとの勝負。相手の役割・何本先取か・1本の時間をえらべます。戦うのは街の中のせまい囲い（56m四方、光る壁の外へは出られず弾も通らない）で、向かいあった角から始まり、相手を離脱させた方がその本をとります。時間切れはエーテルの残り（割合）が多い方。<b>練習</b>：自分ひとりで的を相手にギアをためします。的は「立ったまま・歩く・撃ち返す」から選べ、撃たれて離脱しても少しして立ちなおります。画面の上に撃破・命中率・与えた傷が出ます。エーテルを減らないようにもできます。一時停止（P）から的の動きを変える・置きなおす・やめる。</p>
  <h3>操作（パソコン）</h3>
  <table class="keys">
   <tr><td>WASD</td><td>移動（カメラの向きに対して）</td><td>マウス</td><td>見回す・狙う（画面をクリックで開始）</td></tr>
   <tr><td>ホイールを押す / C</td><td>拡大（狙撃銃はスコープをのぞく）</td><td>P</td><td>一時停止</td></tr>
   <tr><td>ホイールを回す</td><td>ギアを順に切りかえ（いまの手は枠の左が琥珀色）</td><td>Shift</td><td>ホイールで切りかえる手を メイン⇔サブ</td></tr>
   <tr><td>左クリック</td><td>メインを使う</td><td>右クリック</td><td>サブを使う</td></tr>
   <tr><td>1〜4</td><td>メインの切りかえ</td><td>5〜8</td><td>サブの切りかえ</td></tr>
   <tr><td>Q / E</td><td>メイン / サブの技（投げ・推進）</td><td>スペース</td><td>ジャンプ（地面から1段。移動キーを押しながらだと、その向きへすばやく飛び出す）</td></tr>
   <tr><td>V</td><td>音を消す／出す</td><td></td><td></td></tr>
   <tr><td>F</td><td>障壁 広い／集中・盾剣 盾／剣・替刃 太刀の形</td><td>R</td><td>弾の割り振り（威力・弾速・射程）</td></tr>
   <tr><td>T</td><td>弾の分割（1→2→3→4つ）</td><td>X / Z</td><td>曲射弾の曲げ方を切りかえ / 自動にもどす</td></tr>
   <tr><td>G</td><td>味方を集める</td><td>B 長押し</td><td>緊急離脱</td></tr>
   <tr><td>M</td><td>地図を大きく</td><td>Esc</td><td>マウスを離す（一時停止）</td></tr>
  </table>
  <p><b>スマホの操作</b>　縦持ち・横持ちのどちらでも遊べます。試合中に端末を回すと、向きに合わせて画面とボタン配置が切り替わります。左半分に触れて移動し、右半分をなぞって見回します。移動中に「ジャンプ」でその方向へ飛び出せます。攻撃・サブ・ジャンプ・受けは、押したまま指を滑らせると向きも変えられます。</p>
  <p><b>ギアの切り替え</b>　画面下の8枠から使いたいギアをタップします。水色の枠をもう一度タップすると解除できます。左端の「メイン」「サブ」はタップで順送り、長押しで解除できます。「ギア」を上下になぞるとメイン、左右になぞるとサブが前後に切り替わります。</p>
  <p>作戦図はタップで拡大し、もう一度タップかスマホの「戻る」で閉じます。「停止」で一時停止。視点の速さ・加速・エイムアシストはタイトルの「設定」と一時停止画面で調整できます。「ボタンの配置を変える」で位置と大きさを変更し、横持ちと縦持ちで別々に保存できます。</p>
  <div class="go"><button id="howClose" class="main">とじる</button></div></div>`;
  $('#howClose').onclick = () => $('#how').classList.add('hide');
  const sheet=$('#how .how'), tabs=document.createElement('nav'), body=document.createElement('div');
  body.className='manualBody'; tabs.className='manualTabs';
  const pages=['基本ルール','操作','戦闘','ギア','索敵・地形'];
  const topics={'モード':0,'勝ち負け':0,'操作（パソコン）':1,'音':1,'ギアの起動':3,'ギアのコスト':3,'ギアの重さ':3,'弾の割り振りと分割':3,'合成弾':3,'そのほかのギア':3,'索敵':4,'商業施設のステージ':4,'ジャンプと高さ':4};
  const sections=pages.map(label=>{
    const page=document.createElement('section'), b=document.createElement('button');
    b.textContent=label; b.className='chip'; tabs.append(b); body.append(page);
    b.onclick=()=>{
      sections.forEach(part=>part.classList.toggle('hide',page!==part));
      for(const a of tabs.children){a.classList.toggle('on',a===b);a.setAttribute('aria-pressed',a===b);}
      body.scrollTop=0;
    };
    return page;
  });
  let page=0;
  for(const item of [...sheet.children]){
    if(item.matches('h2,.go')) continue;
    if(item.tagName==='H3') page=topics[item.textContent] ?? 2;
    sections[page].append(item);
  }
  sections[0].insertAdjacentHTML('afterbegin',`<div class="mapGuide">${['town','mall','river'].map(s=>`<div>${stageArt(s)}<strong>${STAGE_JP[s]}</strong></div>`).join('')}</div>`);
  sections[1].insertAdjacentHTML('afterbegin','<h3>装備の変更</h3><p>出撃前に装備枠を選び、ギアの重さとコストを確認して「装備する」か「入れ替える」を押します。</p>');
  sections[2].insertAdjacentHTML('afterbegin','<div class="markers"><span>×　命中</span><span>×　頭部</span><span>＋　防御</span><span>⌒　被弾方向</span></div>');
  sheet.querySelector('h2').after(tabs,body); tabs.firstChild.click();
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
    rest.forEach((x, i) => { x.x = pos[i][0]; x.y = pos[i][1]; x.z = 0; x.vx = x.vy = 0; x.ang = Math.atan2(u.y - x.y, u.x - x.x) + (+Q.get('lrot') || 0); x.frozen = true;   // &lrot＝向きをずらす（横から撮る）
      if (Q.get('gait')) x.fakeSp = +Q.get('gait'); });   // &gait＝走っている形（見た目と当たり判定の形だけ。動かない）
    u.ang = IN.yaw = a; R.line = { cx: u.x, cy: u.y, tx: u.x + Math.cos(a) * D, ty: u.y + Math.sin(a) * D };
    break;
  }
}
// ===== 試合開始 =====
// cont：1対1の次の本（前の本の設定をそのまま使う）
function startGame(demo, cont, build) {   // build：newMatch のかわりに試合を組む関数（オンラインの参加者）
  if (!demo && typeof landTry === 'function') landTry();   // スマホでの全画面化。縦横は端末に合わせる
  clearControls(); IN.recoil = 0; acc = hudAcc = 0;
  $('#impact').hidden = $('#bearing').hidden = true; $('#radarBox').classList.remove('big');
  $('#toast').classList.remove('on');
  const pick = (v, list) => v === 'rand' ? pickR(list) : v;
  let o = cont;
  if (!o && !build) {
    const tod = pick(CFG.tod, ['day', 'day', 'dusk', 'night']);
    const L = loadout(), mode = Q.get('mode') || CFG.mode || 'squad';
    let stage = pick(CFG.stage || 'rand', ['town', 'mall', 'river']);
    if (mode === 'duel' && stage === 'river') stage = 'town';   // 1対1は小さな囲いなので、広い河川敷は使わない
    const weather = pick(CFG.weather, stage === 'river' ? ['rain', 'rain', 'rain', 'clear'] : ['clear', 'clear', 'rain', 'snow']);   // 河川敷はたいてい大雨
    o = { mode, teams: CFG.teams, size: CFG.size, dur: CFG.dur, stage, tod, weather, player: demo ? null : { role: CFG.role, m: L.m, s: L.s } };
    if (mode === 'duel') Object.assign(o, { dur: CFG.rdur, foe: CFG.foe === 'rand' ? pickR(ROLE_ORDER) : CFG.foe, foeName: pickR(NAMES), seed: (Math.random() * 1e9) | 0,
      duel: { need: CFG.bo, win: [0, 0], round: 1, log: [] } });
    if (mode === 'practice') Object.assign(o, { dummy: CFG.dummy, dn: CFG.dn, inf: !!CFG.inf, player: { role: CFG.role, m: L.m, s: L.s } });
    if (mode === 'monster') Object.assign(o, { mwave: +(Q.get('mwave') || CFG.mwave), player: demo ? null : { role: CFG.role, m: L.m, s: L.s } });   // 討伐（05c-monster.js）。観戦は部隊0が NPC 4人
    modeOpts(o);
  }
  if (build) build(); else newMatch(o);
  const loading = loadBegin();   // 読み込み画面のあいだは始めない（実況と開始の音は loadEnd で）
  if (!loading) castStart();
  if (Q.get('sub') && S.player) activate(S.player, 's', +Q.get('sub'));   // 確認用：?sub=-1 でサブを止める（外套なしで撮る）
  if (Q.get('main') && S.player) activate(S.player, 'm', +Q.get('main'));   // 確認用：?main=1 でメインの2番目を起動
  // 確認用：太刀＋伸刃（サブの4つ目に入れて起動）。?slashfx=秒 で伸刃の斬撃をその時点で止める・?slash=1 で1.7秒ごとに伸刃
  const extNow = u => { if (u.gear('m') !== 'tachi') return; if (u.gear('s') !== 'nobiba') { u.slots.s[3] = 'nobiba'; setAct(u, 's', 3); } u.tr = 99; u.cd.m = u.cd.s = 0; useGear(u, 's', u.x + Math.cos(u.ang) * 20, u.y + Math.sin(u.ang) * 20, false); };
  if (Q.get('slashfx') && S.player) setTimeout(() => { extNow(S.player); const u = S.player; if (u.extPend) { u.extPend.t = S.t; extTick(u); } for (const f of S.fx) f.tFx = +Q.get('slashfx'); S.paused = true; }, 400);   // ためを飛ばして斬撃を止める
  if (Q.get('slashch') && S.player) setTimeout(() => { extNow(S.player); for (const f of S.fx) f.tFx = +Q.get('slashch'); S.paused = true; }, 400);   // 確認用：?slashch=秒 でための光をその時点で止める
  if (Q.get('slash') && S.player) setInterval(() => { if (S && S.player && S.player.alive) extNow(S.player); }, 1700);
  // 確認用：?form=yari|kama 替刃をサブの4つ目に入れて起動し、太刀をその形に
  if (Q.get('hform') && S.player) { const u = S.player; u.slots.m[0] = 'hari'; setAct(u, 'm', 0); u.hform = Q.get('hform'); }   // 確認用：?hform=nobi（&hthr=秒 で突いてからその時の絵で止める）
  if (Q.get('hthr') && S.player) setTimeout(() => { const u = S.player; u.atkT = u.thrT = S.t - +Q.get('hthr'); S.paused = true; }, 400);
  if (Q.get('form') && S.player) { const u = S.player; u.slots.s[3] = 'kaeba'; setAct(u, 's', 3); u.tform = Q.get('form'); }
  // 確認用：?lock=1 目の前に太刀の敵を立たせて鍔迫り合いを始める（&lockp=秒 でその時に止める）
  if (Q.get('lock') && S.player) setTimeout(() => {
    const u = S.player, e = S.units.find(x => x.alive && x.team !== u.team); if (!e) return;
    for (const x of S.units) if (x !== u && x !== e && x.alive) { x.x = 4 + x.id * 3; x.y = 4; x.frozen = true; }
    e.x = u.x + Math.cos(u.ang) * LOCK.GAP; e.y = u.y + Math.sin(u.ang) * LOCK.GAP; e.z = u.z; e.ang = u.ang + Math.PI;
    e.slots.m[0] = 'tachi'; e.act.m = -1; setAct(e, 'm', 0); if (e.act.s >= 0) activate(e, 's', -1);
    startLock(u, e);
    if (Q.get('lockp')) { const t0 = S.t, iv = setInterval(() => { if (S.t - t0 >= +Q.get('lockp')) { S.paused = true; clearInterval(iv); console.log('LOCKOUT bal=' + (u.lock ? u.lock.bal.toFixed(2) : 'end')); } }, 10); }
  }, 400);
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
  // 確認用（河川敷）：?at=levee 西の堤防の上・bridge 大橋の西のはし・bed 河川敷から大橋・ruin がれきの区画・flood 冠水した道（&yaw=向き）
  if (M.river && ['levee', 'bridge', 'bed', 'ruin', 'flood'].includes(Q.get('at')) && S.player) {
    const u = S.player, R = M.river, at = Q.get('at'), my = (R.main[0] + R.main[1]) / 2 * CS;
    let p = null, a = 0, z = 0;
    if (at === 'levee') { const y = (R.main[1] + 12) * CS; p = { x: (R.cW0 + 1) * CS, y }; z = RIV.H; a = -0.35; }
    if (at === 'bridge') { p = { x: (R.bW0 - 1) * CS, y: my }; a = 0; }
    if (at === 'bed') { p = { x: (R.bW0 + 2) * CS, y: my + 60 }; a = -1.2; }
    if (at === 'ruin') { p = freePoint(R.ruin.x * CS, R.ruin.y * CS); a = 0.6; }
    if (at === 'flood') for (let i = 0; i < N * N && !p; i++) if (M.water[i] === 3 && hashf(i) < 0.02) { p = { x: (i % N + 0.5) * CS, y: (Math.floor(i / N) + 0.5) * CS }; a = R.flood.W ? 0 : Math.PI; }
    if (p) { u.x = p.x; u.y = p.y; u.z = z; u.ang = IN.yaw = Q.get('yaw') ? +Q.get('yaw') : a; if (Q.get('pitch')) IN.pitch = +Q.get('pitch'); }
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
  if (!loading) setTimeout(showLocCap, 600);   // 場所の字幕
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
  el.innerHTML = '<span>観戦中</span>' + (S.net ? [] : [1, 2, 4]).map(k => `<b data-k="${k}" class="${S.speed === k ? 'on' : ''}">×${k}</b>`).join('') +   // オンラインは速さを変えない
    (S.omni ? `<b data-k="a" class="${R.auto ? 'on' : ''}">自動カメラ</b>` : '') + '<b data-k="n">次の隊員</b>';
  el.querySelectorAll('b').forEach(b => b.onclick = () => {
    if (b.dataset.k === 'n') cycleFollow(); else if (b.dataset.k === 'a') { R.auto = !R.auto; R.cutT = -99; } else S.speed = +b.dataset.k;
    buildSpec();
  });
}
function setPause(on) {
  if (!S || S.over) return;
  clearControls();
  if (S.net) { netMenu(on); return; }   // オンラインは試合を止めない
  S.paused = on;
  const el = $('#pause');
  el.classList.toggle('hide', !on);
  if (on) {
    const pr = S.mode === 'practice';
    el.innerHTML = `<div class="sheet small"><h2>一時停止${pr ? '（練習）' : ''}</h2><div class="go col"><button id="pRes" class="main">つづける</button>` +
      (pr ? `<button id="pKind">的の動き：${DUMMY_JP[S.prac.kind]}</button><button id="pPlace">的を置きなおす</button><button id="pStat">記録を0にもどす</button>` : '') +
      `${typeof followBtn === 'function' ? followBtn() : ''}<button id="pHow">あそびかた</button>${IN.touch ? '' : '<button class="kmOpen">キー・ボタンの割り当て</button>'}<button id="pQuit">やめてタイトルへ</button></div>${typeof sndPanel === 'function' ? sndPanel() : ''}` +
      `${IN.touch && typeof tchPanel === 'function' ? tchPanel(true) : ''}${typeof padPanel === 'function' ? padPanel() : ''}</div>`;
    if (typeof sndBind === 'function') sndBind(el);
    if (typeof tchBind === 'function') tchBind(el);
    bindViewOptions(el);
    if (pr) {
      $('#pKind').onclick = () => { const ks = Object.keys(DUMMY_JP), k = ks[(ks.indexOf(S.prac.kind) + 1) % ks.length]; S.prac.kind = k; CFG.dummy = k; saveCfg(); for (const u of S.units) if (u.dummy) { u.dummy.kind = k; u.dummy.hx = u.x; u.dummy.hy = u.y; } $('#pKind').textContent = '的の動き：' + DUMMY_JP[k]; };
      $('#pPlace').onclick = () => { pracReplace(); toast('的を置きなおした'); };
      $('#pStat').onclick = () => { pracResetStats(); toast('記録を0にもどした'); };
    }
    $('#pRes').onclick = () => { setPause(false); requestLock(); };
    el.querySelectorAll('.kmOpen').forEach(b => b.onclick = () => kmOpen());   // キー割り当て（07i-keymap.js）
    if ($('#pFol')) $('#pFol').onclick = () => followToggle();
    $('#pHow').onclick = () => { buildHow(); $('#how').classList.remove('hide'); };
    $('#pQuit').onclick = () => { S = null; $('#marks').classList.add('hide'); el.classList.add('hide'); $('#hud').classList.add('hide'); $('#title').classList.remove('hide'); };
  }
}
// オンラインの P の画面：試合は進んだまま。設定・ボタンの配置・抜ける
function netMenu(on) {
  const el = $('#pause');
  S.paused = false;
  el.classList.toggle('hide', !on);
  if (!on) return;
  if (document.exitPointerLock && IN.locked) document.exitPointerLock();
  el.innerHTML = `<div class="sheet small"><h2>メニュー<small>（試合は止まりません）</small></h2><div class="go col"><button id="pRes" class="main">もどる</button>` +
    `${typeof followBtn === 'function' ? followBtn() : ''}<button id="pHow">あそびかた</button>${IN.touch ? '' : '<button class="kmOpen">キー・ボタンの割り当て</button>'}<button id="pQuit">${NET.host ? '部屋を閉じて抜ける' : '抜ける'}</button></div>${typeof sndPanel === 'function' ? sndPanel() : ''}` +
    `${IN.touch && typeof tchPanel === 'function' ? tchPanel(true) : ''}${typeof padPanel === 'function' ? padPanel() : ''}</div>`;
  if (typeof sndBind === 'function') sndBind(el);
  if (typeof tchBind === 'function') tchBind(el);
  bindViewOptions(el);
  $('#pRes').onclick = () => { netMenu(false); requestLock(); };
  el.querySelectorAll('.kmOpen').forEach(b => b.onclick = () => kmOpen());
  if ($('#pFol')) $('#pFol').onclick = () => followToggle();
  $('#pHow').onclick = () => { buildHow(); $('#how').classList.remove('hide'); };
  $('#pQuit').onclick = () => { el.classList.add('hide'); if (typeof netLeave === 'function') netLeave(''); };
}

// ===== HUD =====
function buildSlots() {
  const u = S.player, el = $('#slots');
  if (!u) { el.innerHTML = ''; return; }
  const keys = { m: ['1', '2', '3', '4'], s: ['5', '6', '7', '8'] };
  el.innerHTML = ['m', 's'].map(side => `<div class="srow"><span class="side">${side === 'm' ? 'メイン' : 'サブ'}<small>${side === 'm' ? '右手' : '左手'}</small></span>` +
    u.slots[side].map((g, i) => `<div class="sl${g ? '' : ' empty'}" data-side="${side}" data-i="${i}"><i>${keys[side][i]}</i>${g?`<img alt="" src="${gearIcon(g)}">`:''}<b>${g ? GEARS[g].nm : '―'}</b><em></em><u></u></div>`).join('') + '</div>').join('');
  el.querySelectorAll('.sl').forEach(d => {
    const go = e => { e.preventDefault(); if (!S.player || !S.player.alive) return; const r = pickGear(S.player, d.dataset.side, +d.dataset.i); if (r) toast(r); };
    // タッチは指を離した時に、下の行ごとの処理で確定する。
    d.addEventListener('touchstart', e => { if (!IN.touch) go(e); }, { passive: false });
    d.addEventListener('mousedown', go);
  });
  el.querySelectorAll('.srow').forEach((row,i) => {
    const side = i ? 's' : 'm';
    let press = null;
    row.addEventListener('touchstart', e => {
      if (!IN.touch || tchEditing()) return;
      e.preventDefault();
      const t = e.changedTouches[0];
      const slot = t.target.closest('.sl');
      press = { id:t.identifier, x:t.clientX, y:t.clientY, time:e.timeStamp, slot };
    },{ passive:false });
    row.addEventListener('touchcancel', () => { press = null; });
    row.addEventListener('touchend', e => {
      const u = S && S.player, t = e.changedTouches[0];
      if (!press || press.id !== t.identifier) return;
      const p = press; press = null;
      if (!IN.touch || tchEditing() || !u || !u.alive || S.over || S.paused || Math.hypot(t.clientX-p.x,t.clientY-p.y)>18) return;
      if (p.slot) {
        const index = +p.slot.dataset.i;
        if (!u.slots[side][index]) return;
        const msg = pickGear(u, side, index);
        if (msg) toast(msg);
      } else if (e.timeStamp-p.time >= 450 && u.act[side] >= 0) pickGear(u,side,u.act[side]);
      else gearCycle(side,1);
    });
  });
}
// いま使えるキーだけを短く出す（ギアを切りかえるたびに変わる）
function keyHint(u) {
  const el = $('#keys'); if (!el) return;
  if (IN.touch) { if (keyHint.last !== '') { el.innerHTML = ''; keyHint.last = ''; } return; }
  const gm = u.gear('m'), gs = u.gear('s'), A = [];
  const k = (key, txt) => `<span><b>${key}</b>${txt}</span>`;
  const K = id => kmLabel(id, true), KK = id => kmLabel(id);   // 割り当てたキーの名前（07i-keymap.js）
  const om = S.teams[u.team].ordMove, omTxt = om ? k(K(om.k === 'follow' ? 'ordFollow' : 'ordHold'), '指示中：' + ORDER_JP[om.k] + '（もう一度で解除）') : '';
  if (IN.padOn && typeof padName === 'function') {   // コントローラー：一覧は一時停止の画面に（07h-pad.js padPanel）
    const h = k(kmPadName(KM.pad.pause), '一時停止・操作の一覧') + (om ? k(kmPadName(KM.pad.ordMod) + '＋' + (om.k === 'follow' ? '十字←' : '十字↓'), '指示中：' + ORDER_JP[om.k] + '（もう一度で解除）') : '');
    if (h !== keyHint.last) { el.innerHTML = h; keyHint.last = h; } return;
  }
  if (!IN.keysOpen) { const h = k(K('keys'), '操作') + omTxt; if (h !== keyHint.last) { el.innerHTML = h; keyHint.last = h; } return; }   // ふだんはとじておく（NPC へ指示を出している間はそれも）
  A.push(k(kmMoveLabel(), '移動'), k('マウス', '見回す'));
  if (gm) A.push(k(K('fire'), GEARS[gm].nm));
  if (gs) A.push(k(K('sub'), GEARS[gs].nm));
  if (gm && GEARS[gm].opt) A.push(k(K('optm'), GEARS[gm].opt.nm));
  else if (compOf(u)) A.push(k(K('optm'), u.comp ? (u.comp.ready ? '合成弾を撃つ' : '合成中') : '合成（' + compOf(u).c.nm + '）'));
  if (gs && GEARS[gs].opt) A.push(k(K('opts'), GEARS[gs].opt.nm));
  A.push(k(K('jump'), 'ジャンプ（移動キーの向きへ飛び出す）'));
  if ([gm, gs].some(g => g && GEARS[g].type === 'snipe')) A.push(k(KK('zoom'), 'スコープ'));
  if (bladeGear(u)) A.push(k(K('guard') + '長押し', '刃で受ける'));
  if (u.has('kaeba')) A.push(k(K('stance'), '太刀の形（' + TACHI_FORMS[u.tform || 'katana'].nm + '）'));
  else if (u.has('hari')) A.push(k(K('stance'), '変形刃の形（' + HARI_FORMS[u.hform || 'ha'].nm + '）'));
  else if (u.has('tateken')) A.push(k(K('stance'), '盾/剣'));
  else if ([gm, gs].includes('shield')) A.push(k(K('stance'), '障壁の広さ'));
  if ([gm, gs].some(g => g && GEARS[g].type === 'shoot')) A.push(k(K('preset'), '割り振り'), k(K('split'), '分割'));
  if (u.has('kyoku')) A.push(k(K('curve'), '曲げ方'), k(K('curveReset'), '自動'));
  if ([gm, gs].includes('ito')) A.push(k(K(gm === 'ito' ? 'fire' : 'sub') + '×2', '糸の2点をえらぶ'), k(K('curveReset'), '糸の1点目を消す'));
  A.push(k(K('follow'), '視線誘導（相手を追う）：' + (typeof FOL !== 'undefined' && FOL.on ? 'オン' : 'オフ')));
  if (S.units.some(a => a.alive && a.team === u.team && !isHuman(a) && a !== u)) {   // NPC の隊員への指示
    A.push(k(K('ordFocus'), 'この敵をねらえ'), k(K('ordFollow'), 'ついて来い' + (om && om.k === 'follow' ? '（解除）' : '')), k(K('ordHold'), 'その場で待て' + (om && om.k === 'hold' ? '（解除）' : '')), k(K('guard'), '集合'));
  }
  const gk = ['g1', 'g4', 'g5', 'g8'].map(K), gtxt = gk.join() === '1,4,5,8' ? '1〜4 / 5〜8' : ['g1', 'g2', 'g3', 'g4'].map(K).join('') + ' / ' + ['g5', 'g6', 'g7', 'g8'].map(K).join('');
  A.push(k('ホイール', (IN.wheelSub ? 'サブ' : 'メイン') + 'のギア'), k(K('wheelHand'), 'ホイールの手を入れかえ'), k(gtxt, 'ギア'), k(K('bail') + '長押し', '離脱'), k(K('pause'), '止める'), k(K('keys'), 'とじる'));
  const h = A.join('');
  if (h !== keyHint.last) { el.innerHTML = h; keyHint.last = h; }
}
keyHint.last = '';
// スマホのボタン：いまのギアで使うものだけ出す
function touchVis(u) {
  if (!IN.touch) return;
  const gm = u.gear('m'), gs = u.gear('s');
  const attack = document.querySelector('#touchUi [data-t="fire"]');
  const verb = !gm ? '装備' : GEARS[gm].type === 'melee' ? '斬る' : gm === 'shield' ? '盾' : gm === 'ito' ? '張る' : '撃つ';
  if (attack && attack.textContent !== verb) attack.textContent = verb;
  document.querySelector('#touchUi [data-t="zoom"]').classList.toggle('on',!!IN.zoom);
  const vis = {
    sub: !!gs,
    zoom: true,   // 2026-12-22「スマホ版でも視野拡大のボタン」：PC の C と同じ拡大をいつでも（狙撃銃はスコープ）
    optm: !!(gm && GEARS[gm].opt) || !!compOf(u),
    split: [gm, gs].some(g => g && GEARS[g].type === 'shoot'),
    route: u.has('kyoku'),
    stance: u.has('kaeba') || u.has('hari') || u.has('tateken') || [gm, gs].includes('shield'),
    guard: bladeGear(u),
    order: S.units.some(a => a.alive && a.team === u.team && !isHuman(a) && a !== u),   // NPC の隊員がいるときだけ「指示」（参加者の端末には ai がないので isHuman で見る）
  };
  if (!vis.order) ordPopShow(false);
  const obt = document.querySelector('#touchUi [data-t="order"]'); if (obt) obt.classList.toggle('on', !!S.teams[u.team].ordMove);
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
  const place = S.stage === 'mall' ? '商業施設' : S.stage === 'river' && typeof riverPlace === 'function' ? riverPlace(u.x, u.y) : '住宅街';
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
  if (low && !u.lowWarned) { u.lowWarned = true; sysMsg('警告', 'エーテル残量わずか', u.leak > 0.05 * LEAK_K ? '漏出が続いている・退くか、決めにいくか' : '障壁とギアの使いすぎに注意', '#d0583e'); if (typeof sndAlert === 'function') sndAlert('warn', '@low'); }
}
// 命中は戦闘の判定が確定した時だけ。被弾はその瞬間の方位だけを記録する。
function showImpact(type) {
  if (!S?.player?.alive || S.over || S.sim) return;
  // 攻撃者への確定通知だけを使う。連射中の連続停止とオンラインの時計ずれを防ぐ。
  if (type !== 'block' && S.t-(S.lastImpactAt??-1)>.16) {
    S.lastImpactAt=S.t;
    postShake(type==='head'?.69:.46);
    if(!S.net && !PFX.calm && !Q.get('nohitstop'))S.hitPause=.05;
  }
  const el = $('#impact');
  el.hidden = false; el.className = type;
  el.querySelector('span').textContent = type === 'block' ? '防御' : type === 'head' ? '頭部' : '';
  el.until = performance.now() + (type === 'hit' ? 220 : 360);
}
function showBearing(angle) {
  const el = $('#bearing');
  el.hidden = false; el.angle = angle; el.until = performance.now() + 900;
}
function updateFeedback(now) {
  const impact = document.getElementById('impact'), bearing = document.getElementById('bearing');
  for (const el of [impact,bearing]) {
    if (el.hidden) continue;
    const left = el.until - now;
    if (left <= 0 || !S.player?.alive || S.over) { el.hidden = true; continue; }
    el.style.opacity = Math.min(1,left / (el === impact ? 110 : 350));
    if (el === bearing) el.style.transform = 'rotate(' + (el.angle - IN.yaw) + 'rad)';
  }
}
// 討伐：残響のエーテルのバー。生きている残響がいるときだけ出す。真ん中の線が第二段階に入るところ
function bossBarTick() {
  const el = $('#bossBar'); if (!el) return;
  const b = S && S.mode === 'monster' && S.units.find(u => u.boss && u.alive);
  document.body.classList.toggle('bossOn', !!b);
  if (!b) { if (!el.classList.contains('hide')) el.classList.add('hide'); return; }
  el.classList.remove('hide');
  const r = Math.max(0, Math.min(1, b.tr / b.maxT)), w = (r * 100).toFixed(1) + '%';
  const nCl = S.units.filter(u => u.clone && u.alive).length;
  el.querySelector('.now').style.width = w; el.querySelector('.lag').style.width = w;
  el.querySelector('em').textContent = b.boss.ph === 2 ? '第二段階' : '';
  el.querySelector('span').textContent = (nCl ? '分身 ' + nCl + '　' : '') + Math.round(r * 100) + '%';
}
function hudTick() {
  if (!S) return;
  if (S.mode !== 'monster') bossBarTick();
  const V = S.viewTeam;
  lowWarn(S.player);
  const left = S.dur - S.t;
  const tw = `${TOD_JP[S.tod]}・${WEATHER_JP[S.weather]}${S.dark ? '・<em>停電</em>' : ''}`;
  if (S.mode === 'practice') {   // 練習：経過時間と記録
    const P = S.prac, pu = S.player, acc = P.fired ? Math.round(P.hits / P.fired * 100) : 0;
    $('#clock').innerHTML = `<small>練習</small><b>${fmtT(S.t - P.t0)}</b><span>${tw}</span>`;
    const cell = (nm, v, sub) => `<div class="sc" style="--c:#d9a441"><b>${nm}</b><span>${v}</span><i class="rl">${sub}</i></div>`;
    $('#scores').innerHTML = cell('撃破', pu ? pu.kills : 0, `的${P.n}体・${DUMMY_JP[P.kind]}`) + cell('命中', acc + '%', `${P.hits} / ${P.fired}発`) + cell('与えた傷', Math.round(P.dmg), P.inf ? 'エーテル減らない' : 'エーテルふつう');
  } else if (S.mode === 'monster' && S.mw) {   // 討伐：いまの波と残りの敵性体（05c-monster.js）
    const W = S.mw, left2 = S.units.filter(u => u.mon && u.alive).length + (W.queue ? W.queue.length : W.qn || 0);   // 参加者（オンラインの協力）は queue のかわりに数 qn
    const head = W.st === 'gap' ? (W.i < 0 ? '開始まで' : '次の波まで') : W.st === 'done' ? '撃退完了' : (W.i === W.total - 1 ? '最終波' : '第' + (W.i + 1) + '波');
    const big = W.st === 'gap' ? fmtT(W.t - S.t) : W.st === 'done' ? W.total + '/' + W.total : '残り' + left2;
    $('#clock').innerHTML = `<small>討伐・撃退 ${W.cleared}/${W.total}波</small><b>${head}　${big}</b><span>${tw}</span>`;
    const mem = S.units.filter(u => u.team === V);
    const sc = `<div class="sc${S.player ? ' me' : ''}" style="--c:${TEAMS[V].col}"><b>撃破</b><span>${S.teams[V].kp}</span><i>${mem.map(u => `<u class="f${u.alive ? '' : ' x'}" style="background-image:url(${faceURL(u)})"></u>`).join('')}</i></div>`;
    if (sc !== hudTick.sc) { $('#scores').innerHTML = sc; hudTick.sc = sc; }
    bossBarTick();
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
  $('#oplog').innerHTML = '<h4>オペレーター</h4>' + S.log.slice(-5).map(l => `<p class="${l.kind}" style="opacity:${Math.max(0.4, 1 - (S.t - l.t) / 40)}"><i>${fmtT(S.mode === 'practice' || S.mode === 'monster' ? l.t : S.dur - l.t)}</i>${l.txt}</p>`).join('');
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
    else { const gi = guardInfo(u); if (gi && gi.kind === 'blade') lines.push(`<div style="color:var(--acc)">受けの構え ${Math.round(u.gv * 100)}%</div>`); }
    if (u.has('kyoku')) lines.push(`<div>曲射弾：${CURVE_JP[u.curveMode || 'auto']}</div>`);
    if (u.has('kaeba')) lines.push(`<div>太刀の形：${TACHI_FORMS[u.tform || 'katana'].nm}</div>`);
    if (u.has('hari') && u.hform === 'nobi') lines.push(`<div>変形刃：${HARI_FORMS.nobi.nm}</div>`);
    if (u.comp) { const c = CBUL[u.comp.key]; lines.push(u.comp.ready ? `<div class="cp on">合成弾 ${c.nm}・撃てる</div>` : `<div class="cp">合成中 ${c.nm}<i><s style="width:${Math.round(clamp(u.comp.t / C.COMP_T, 0, 1) * 100)}%"></s></i></div>`); }
    if (u.weights) lines.push(`<div class="warn">重り ${u.weights}</div>`);
    if (S.dark && !S.teams[u.team].nv) lines.push(`<div class="warn">暗視まで ${Math.max(0, Math.ceil(S.teams[u.team].nvT - S.t))}秒</div>`);
    if (u.markT.some((t, i) => i !== u.team && t > S.t)) lines.push('<div class="warn">標識がついている</div>');
    if (!u.alive) lines.push(`<div class="warn">離脱：${u.outWhy}</div>`);
    $('#stTxt').innerHTML = lines.join('');
    document.querySelectorAll('#slots .srow').forEach((r, i) => r.classList.toggle('wh', !IN.touch && (i === 1) === !!IN.wheelSub));   // ホイールで切りかえる手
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
// 損傷は色と斜線、欠損は破線。左右は操作する隊員の背中側から見た向き。
const bodyPaths = {
  head:new Path2D('M37 6 41 3H49L53 6 54 15 50 22H40L36 15Z'),
  torso:new Path2D('M38 23 45 26 52 23 61 27 58 44 55 50 58 61 45 67 32 61 35 50 32 44 29 27Z'),
  arm:new Path2D('M27 27 21 30 18 46 15 49 11 68 13 74 19 72 19 65 25 52 25 46 31 37Z'),
  leg:new Path2D('M32 64 44 69 43 85 40 92 39 112 41 118H26L30 110 29 96 31 87 28 75Z')
};
function drawBody(u) {
  const c = $('#bodyCv').getContext('2d');
  c.setTransform(2,0,0,2,0,0); c.clearRect(0,0,90,125);
  for (const p of PARTS) {
    const q=u.parts[p], f=q.hp/q.max, path=bodyPaths[p] || bodyPaths[p.slice(1)];
    c.save();
    if (p==='rarm'||p==='rleg') {c.translate(90,0);c.scale(-1,1);}
    c.lineWidth=1.25;
    if (q.lost) {
      c.setLineDash([3,2]);c.strokeStyle='#ff897a';c.stroke(path);
    } else {
      c.strokeStyle=f>.66?'#99f3ff':f>.33?'#ffe698':'#ff9f89';
      c.fillStyle=f>.66?'#61c1d5':f>.33?'#ffb647':'#fa5541';
      c.fill(path);c.stroke(path);c.clip();
      c.fillStyle='#102d4b55';
      if (f<=.66) for(let y=-95;y<120;y+=6)c.fill(new Path2D('M0 '+y+'l90 90v2L0 '+(y+2)+'Z'));
      else if(p==='torso')c.fill(new Path2D('M29 32 45 40 61 32 59 40 45 47 31 40Z M29 48 45 53 61 48V51L45 56 29 51Z'));
      else if(p==='head')c.fillRect(33,10,24,5);
      else c.fillRect(8,p.endsWith('leg')?87:47,48,3);
    }
    c.restore();
  }
  c.fillStyle='#cbebfb';c.font='700 9px sans-serif';c.textAlign='center';
  c.fillText('左',14,114);c.fillText('右',76,114);
  c.fillStyle='#ffb043';
  for(let i=0;i<u.weights;i++)c.fillRect(4+i*9,118,7,5);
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
  if (st === 1 || st === 4 || st === 10) poly(L.hair, [-0.62, -0.2, -0.68, 0.62, -0.42, 0.5, -0.22, 0.66, 0.22, 0.66, 0.42, 0.5, 0.68, 0.62, 0.62, -0.2]);
  if (st === 2) poly(L.hair, [0.42, -0.52, 0.9, -0.28, 0.98, 0.22, 0.86, 0.76, 0.72, 0.3, 0.52, 0.05]);
  if (st === 6) poly(L.hair, [-0.66, -0.3, -0.72, 0.58, -0.5, 0.62, 0.5, 0.62, 0.72, 0.58, 0.66, -0.3]);   // ボブ：あごの高さでそろう
  if (st === 7) poly(L.hair, [0.3, -0.86, 0.72, -0.8, 0.98, -0.3, 1.0, 0.5, 0.84, 0.9, 0.74, 0.2, 0.56, -0.42]);   // 高いポニーテール
  if (st === 8) for (const sd of [-1, 1]) poly(L.hair, [sd * 0.5, -0.66, sd * 0.86, -0.6, sd * 1.02, -0.05, sd * 0.94, 0.72, sd * 0.78, 0.2, sd * 0.62, -0.3]);   // ツインテール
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
  if (st === 9) for (let i = 0; i < 5; i++) { c.beginPath(); c.ellipse(X(0.52 + i * 0.05), Y(0.38 + i * 0.17), 0.1 * q, 0.11 * q, 0.3, 0, 6.283); c.fillStyle = L.hair; c.fill(); c.stroke(); }   // 三つ編みを肩の前へ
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
    if (L.acc === 'gr' || L.acc === 'gs') { c.lineWidth = Math.max(0.7, q * 0.035); for (const sd of [-1, 1]) { c.beginPath(); if (L.acc === 'gr') c.arc(X(sd * 0.22), Y(0.19), 0.15 * q, 0, 6.283); else c.rect(X(sd * 0.22 - 0.16), Y(0.1), 0.32 * q, 0.2 * q); c.stroke(); } c.lineWidth = Math.max(0.8, q * 0.045); }
  }
  if (L.acc === 'gv') {   // 目にかけたゴーグル
    c.fillStyle = '#26282e'; c.fillRect(X(-0.52), Y(0.08), 1.04 * q, 0.2 * q);
    c.fillStyle = '#7fe8a8'; for (const sd of [-1, 1]) { c.beginPath(); c.rect(X(sd * 0.22 - 0.17), Y(0.1), 0.34 * q, 0.16 * q); c.fill(); c.stroke(); }
  }
  // 前髪とよこの髪：とがった房のぎざぎざ（型ごとに長さ・向き・はね）
  const sl = st === 1 || st === 4 ? 0.52 : st === 6 ? 0.6 : st === 10 ? 0.46 : st === 5 ? 0.12 : st === 2 || st >= 7 ? 0.38 : 0.28, sk = st === 1 || st === 10 ? 0.1 : 0, P = [-0.56, sl, -0.66, sl - 0.12];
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
    if (i < nb) { const xt = xb - 0.088 + sk; P.push(xt, st === 6 ? -0.02 : st === 5 ? -0.17 : (st === 3 || st === 9) && Math.abs(xt) < 0.12 ? -0.15 : 0.0 + (i % 2) * 0.04); }   // 6 ボブは切りそろえ・5 短く刈る
  }
  P.push(-0.42, 0.0);
  poly(L.hair, P);
  if (st === 7 || st === 8) { c.fillStyle = '#2b2d33'; for (const sd of st === 8 ? [-1, 1] : [1]) { c.beginPath(); c.arc(X(sd * 0.6), Y(-0.62), 0.07 * q, 0, 6.283); c.fill(); } }   // 結び目
  if (L.acc === 'gf') {   // 額にあげたゴーグル
    c.fillStyle = '#26282e'; c.fillRect(X(-0.6), Y(-0.62), 1.2 * q, 0.13 * q);
    c.fillStyle = '#5d8d97'; for (const sd of [-1, 1]) { c.beginPath(); c.rect(X(sd * 0.24 - 0.16), Y(-0.68), 0.32 * q, 0.22 * q); c.fill(); c.stroke(); }
  }
  c.strokeStyle = hl; c.lineWidth = Math.max(0.8, q * 0.05);   // 髪のつや
  c.beginPath(); c.arc(X(0), Y(-0.22), 0.52 * q, Math.PI * 1.18, Math.PI * 1.42); c.stroke();
  c.beginPath(); c.arc(X(0), Y(-0.22), 0.52 * q, Math.PI * 1.56, Math.PI * 1.78); c.stroke();
  c.restore();
}
// 作戦図：オペレーターの青緑のモニター（暗い地に細い光の線）に街の図・光る顔のこま（役割の1文字）・動く向きの矢印
function radarTerrain(W,k,s) {
  // 地形の再描画はマップの生成・建物の倒壊時だけ。動く物と視界は毎回更新する。
  const cache = radarTerrain.cache || (radarTerrain.cache = {cv:document.createElement('canvas')});
  if (cache.version === M.ver && cache.grid === M.grid && cache.cv.width === W) return cache.cv;
  cache.cv.width = cache.cv.height = W;
  const c = cache.cv.getContext('2d');
  c.fillStyle = '#0c191b'; c.fillRect(0, 0, W, W);
  // 道路の細かい方眼
  c.strokeStyle = 'rgba(90,200,180,.07)'; c.lineWidth = 1;
  c.beginPath(); for (let i = 1; i < 36; i++) { c.moveTo(i * W / 36, 0); c.lineTo(i * W / 36, W); c.moveTo(0, i * W / 36); c.lineTo(W, i * W / 36); } c.stroke();
  // 運河（橋は道の色のまま）
  c.fillStyle = '#10364a';
  for (let i = 0; i < N * N; i++) if (M.water[i] === 1) c.fillRect((i % N) * CS * k, Math.floor(i / N) * CS * k, CS * k + 0.6, CS * k + 0.6);
  if (M.river) {   // 河川敷の草（うすい緑）と冠水した道（うすい青）
    for (let i = 0; i < N * N; i++) { const z = M.zone[i], w = M.water[i]; if (z !== 1 && w !== 3) continue; c.fillStyle = w === 3 ? '#11303c' : '#11261f'; c.fillRect((i % N) * CS * k, Math.floor(i / N) * CS * k, CS * k + 0.6, CS * k + 0.6); }
  }
  const flatK = b => b.kind === 'terrace' || b.kind === 'ramp' || b.kind === 'levee';
  c.fillStyle = '#142c30'; c.strokeStyle = '#2c6663'; c.lineWidth = 1 * s;
  for (const b of M.blds) if (b.alive && !flatK(b)) { c.fillRect(b.x * k, b.y * k, b.w * k, b.h * k); c.strokeRect(b.x * k + .5, b.y * k + .5, b.w * k - 1, b.h * k - 1); }
  // 高台（2段目は明るく）と坂・堤防
  for (const b of M.blds) if (flatK(b)) { c.fillStyle = b.kind === 'ramp' ? '#1f4441' : b.tier === 2 || b.kind === 'levee' ? '#2a5a54' : '#204a45'; c.fillRect(b.x * k, b.y * k, b.w * k + 0.6, b.h * k + 0.6); }
  cache.version = M.ver; cache.grid = M.grid;
  return cache.cv;
}
function drawRadar() {
  const cv = $('#radar'), c = cv.getContext('2d'), W = cv.width, k = W / C.MAP, s = W / 440, V = S.viewTeam, TV = S.teams[V];
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(radarTerrain(W,k,s),0,0);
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
    for (const f of M.floors) { c.fillStyle = f.kind === 'slab' ? 'rgba(190,215,210,.13)' : 'rgba(20,44,48,.55)'; c.fillRect(f.bx0 * k, f.by0 * k, (f.bx1 - f.bx0) * k, (f.by1 - f.by0) * k); }   // 2階の床（うすく明るく）と2階の店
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
  const center = S.player?.alive ? S.player : R.follow;
  const caption = '<b>作戦図</b> '+(center ? gridName(center.x, center.y) : '')+'<span> M　拡大 / 縮小</span>';
  const radarCap = $('#radarCap');
  if (radarCap.dataset.text !== caption) {radarCap.innerHTML = caption; radarCap.dataset.text=caption;}
}

// ===== 結果 =====
function onMatchEnd() {
  if (S.net === 'host' && typeof netEndMsg === 'function') netEndMsg();
  if (S.sim) return;
  const ended = S;
  setTimeout(() => { if (S === ended && S.over) showResult(); }, 2200);
}
// 結果の画面の下のボタン。オンラインはホストだけ「もう一度」、参加者は待つ
function resultBtns(again, againTxt) {
  if (!S.net) return `<button id="again" class="main">${againTxt}</button><button id="toTitle">タイトルへ</button>`;
  if (S.net === 'host') return `<button id="again" class="main">${againTxt}${again ? '（全員で待合室へ）' : ''}</button><button id="toTitle">部屋を閉じる</button>`;
  return `<p class="netnote">${again ? '部屋を作った人が「もう一度」を押すと待合室にもどります' : '部屋を作った人が次の本を始めるのを待っています'}</p><button id="toTitle">部屋を出る</button>`;
}
function resultBind(again) {
  if (S.net) {
    if ($('#again')) $('#again').onclick = () => (again ? netAgain : netNextRound)();
    $('#toTitle').onclick = () => netLeave('');
    return true;
  }
  return false;
}
function showResult() {
  if (!S) return;
  if (document.exitPointerLock) document.exitPointerLock();
  $('#marks').classList.add('hide');
  if (S.mode === 'duel') return showDuelResult();
  if (S.mode === 'monster') return showMonResult();
  const rk = ranking();
  const mine = S.player && rk.find(r => r.T.id === S.player.team);
  const leader = mine || rk[0];
  const tied = rk.filter(r=>r.place===leader.place).length>1;
  const stats = mine ? [['部隊の得点',mine.pts+' 点'],['あなたの撃破',S.player.kills+' 人'],['生存時間',fmtT(S.player.alive ? S.endT : S.player.outT)]]
    : [['撃破点',leader.T.kp],['生存点',leader.T.sp],['合計',leader.pts]];
  const units = S.units.slice().sort((a, b) => a.team - b.team);
  const st = u => u.alive ? '生存' : u.killer ? `${TEAMS[u.killer.team].nm} ${u.killer.isPlayer ? 'あなた' : u.killer.name}に撃破（${u.outWhy}）` : u.outWhy;
  $('#result').innerHTML = `<div class="sheet res">
    <h2>試合結果 <small>${S.endWhy}・${fmtT(S.endT)}経過</small><span class="venue">${stageArt(S.stage)}<span>${STAGE_JP[S.stage]}　${TOD_JP[S.tod]}・${WEATHER_JP[S.weather]}</span></span></h2>
    <div class="report" style="--team:${TEAMS[leader.T.id].col}">
      <div><small>${TEAMS[leader.T.id].nm}</small><b>${tied?'同率':''}${leader.place} 位</b></div>
      ${stats.map(([label,num])=>`<div><small>${label}</small><b>${num}</b></div>`).join('')}
    </div>
    <div class="review"><h3>実況席より</h3>${reviewLines()}</div>
    <table class="rank"><tr><th>順位</th><th>部隊</th><th>撃破点</th><th>生存点</th><th>合計</th></tr>
    ${rk.map(r => `<tr class="${r.T.id === S.viewTeam && S.player ? 'me' : ''}"><td>${r.place}</td><td><i style="background:${TEAMS[r.T.id].col}"></i>${TEAMS[r.T.id].nm}</td><td>${r.T.kp}</td><td>${r.T.sp}</td><td><b>${r.pts}</b></td></tr>`).join('')}
    </table>
    <table class="units"><tr><th>隊員</th><th>役割</th><th>撃破</th><th>結果</th></tr>
    ${units.map(u => `<tr class="${u.isPlayer?'me':''}"><td><i style="background:${TEAMS[u.team].col}"></i>${u.isPlayer ? 'あなた' : u.name}</td><td>${roleArt(ROLE_ORDER.indexOf(u.role))}${ROLES[u.role].nm}</td><td>${u.kills}</td><td>${st(u)}</td></tr>`).join('')}
    </table>
    <div class="go">${resultBtns(true, 'もう一度')}</div></div>`;
  $('#result').classList.remove('hide');
  if (resultBind(true)) return;
  $('#again').onclick = () => startGame(!S.player);
  $('#toTitle').onclick = () => { $('#result').classList.add('hide'); $('#hud').classList.add('hide'); $('#title').classList.remove('hide'); S = null; };
}

// 討伐：撃退した波の数・たおした敵性体・隊員ごとの撃破
function showMonResult() {
  const W = S.mw, V = S.viewTeam, win = !!S.monWin;
  const mem = S.units.filter(u => u.team === V);
  const dead = W.dead || {}, kinds = Object.keys(MON).filter(k => dead[k]);
  const st = u => u.alive ? '生存' : u.killer ? `${u.killer.mon ? MON[u.killer.mon.kind].nm : u.killer.name}にやられた（${u.outWhy}）` : u.outWhy;
  $('#result').innerHTML = `<div class="sheet res">
    <h2>${win ? '討伐成功' : '討伐失敗'} <small>${S.endWhy}・${fmtT(S.endT)}経過</small><span class="venue">${stageArt(S.stage)}<span>${STAGE_JP[S.stage]}　${TOD_JP[S.tod]}・${WEATHER_JP[S.weather]}</span></span></h2>
    <div class="report" style="--team:${TEAMS[V].col}">
      <div><small>撃退した波</small><b>${W.cleared} / ${W.total}</b></div>
      <div><small>部隊の撃破点</small><b>${S.teams[V].kp} 点</b></div>
      <div><small>生き残り</small><b>${mem.filter(u => u.alive).length} / ${mem.length} 人</b></div>
    </div>
    <div class="review"><h3>たおした敵性体</h3><p>${kinds.map(k => k === 'boss' ? `<b>${MON[k].nm}（人型・${MON[k].pts}点）</b>` : `${MON[k].nm} ${dead[k]}体（1体 ${MON[k].pts}点）`).join('　') || 'なし'}</p></div>
    <table class="units"><tr><th>隊員</th><th>役割</th><th>撃破</th><th>結果</th></tr>
    ${mem.map(u => `<tr class="${u.isPlayer ? 'me' : ''}"><td><i style="background:${TEAMS[u.team].col}"></i>${u.isPlayer ? (S.net ? u.name + '（あなた）' : 'あなた') : u.name}</td><td>${roleArt(ROLE_ORDER.indexOf(u.role))}${ROLES[u.role].nm}</td><td>${u.kills}</td><td>${st(u)}</td></tr>`).join('')}
    </table>
    <div class="go">${resultBtns(true, 'もう一度')}</div></div>`;
  $('#result').classList.remove('hide');
  if (resultBind(true)) return;   // オンラインの協力：ホストの「もう一度」で全員待合室へ
  $('#again').onclick = () => startGame(!S.player);   // 観戦だったらもう一度観戦
  $('#toTitle').onclick = () => { $('#result').classList.add('hide'); $('#hud').classList.add('hide'); $('#title').classList.remove('hide'); S = null; };
}
// 1対1：その本の結果と、何本対何本か。決着していなければ「次の本へ」
function showDuelResult() {
  const D = S.opts.duel, L = D.last, me = S.player ? S.player.team : -1;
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
    <div class="go">${S.net ? resultBtns(D.done, D.done ? 'もう一度' : '次の本へ') : (D.done ? '<button id="again" class="main">もう一度（はじめから）</button>' : '<button id="next" class="main">次の本へ</button>') + '<button id="toTitle">タイトルへ</button>'}</div></div>`;
  $('#result').classList.remove('hide');
  if (resultBind(D.done)) return;
  if (D.done) $('#again').onclick = () => startGame(!S.player);
  else $('#next').onclick = () => startGame(!S.player, duelNext());
  $('#toTitle').onclick = () => { $('#result').classList.add('hide'); $('#hud').classList.add('hide'); $('#title').classList.remove('hide'); S = null; };
}

// ===== 読み込み画面 =====
// 試合の始めは、街を組む・シェーダーを作る・絵と形を GPU に送るので数秒かくかくする。そのあいだは時間を止めて
//  読み込み画面を出し、4方向を一度ずつ描いて送りきり、コマが落ちついてから始める（?quick の撮影では待たない。&load=1 で待つ）
const LOAD = { on: false };
function loadBegin() {
  if (Q.get('quick') && !Q.get('load')) return false;
  Object.assign(LOAD, { on: true, n: 0, t0: performance.now(), calm: 0 });
  const el = $('#loading');
  const hint = !S.player ? '観戦中は隊員を切り替えて、別の視点から戦況を追えます。'
    : S.mode === 'practice' ? '練習中は停止メニューから的の動きや配置を変更できます。'
    : S.stage === 'mall' ? '配電盤を落とすと館内が停電します。暗視に切り替わるまで周囲に注意。'
    : IN.touch ? '「追う」で視線誘導を切り替えられます。赤い弧は攻撃を受けた方向です。'
    : 'L で視線誘導、M で作戦図、H で操作一覧。赤い弧は攻撃を受けた方向です。';
  el.innerHTML = `<div class="ld"><small>試合の準備</small><b>${TOD_JP[S.tod]}の${STAGE_JP[S.stage] || ''}<em>${WEATHER_JP[S.weather]}</em></b><div class="bar"><i></i></div><span>街を組み立てています</span></div>`;
  el.insertAdjacentHTML('afterbegin', stageArt(S.stage));
  const tip = document.createElement('p'); tip.textContent = hint; el.querySelector('.ld').append(tip);
  el.classList.remove('hide');
  return true;
}
function loadSet(p, msg) { const b = $('#loading .bar i'); if (b) b.style.width = Math.round(p * 100) + '%'; if (msg) $('#loading .ld span').textContent = msg; }
function loadStep(now, dt) {
  const L = LOAD; L.n++;
  if (Q.get('load')) { const t = performance.now(); (L.log = L.log || []).push(Math.round(t - (L.lt || L.t0))); L.lt = t; }
  // 重い仕事は1コマに1つずつ（あいだに進み具合を描く）。測った時間（GPU d3d11）：街 2.2秒・演出のシェーダー 1.6秒・最初の絵 0.9秒・4方向 0.6〜1.2秒ずつ
  if (L.n === 1) { loadSet(0.08); return; }   // まず読み込み画面を一度見せる（このコマで重い仕事をすると、画面が出る前に固まる）
  if (L.n === 2) { updateCamera(0); loadSet(0.3, '人物と演出を用意しています'); return; }   // 街を組む（buildWorld）
  if (L.n === 3) { if (V3.warmed !== S) { V3.warmed = S; prewarmFx(); } loadSet(0.45, '光と影を用意しています'); return; }
  if (L.n === 4) { render(0); try { hudTick(); } catch (e) {} loadSet(0.55); return; }   // 画面の札も一度作る（顔の絵を作るので初回は 0.3 秒）
  if (L.n <= 8) { loadLook(L.n - 5); loadSet(0.55 + (L.n - 4) * 0.08, L.n === 8 ? '仕上げています' : null); return; }
  updateCamera(0); render(0);
  if (Q.get('ldhold')) return;   // 確認用：読み込み画面のまま止める（見た目を撮る）
  L.calm = dt < 0.04 ? L.calm + 1 : 0;   // 4コマ続けて 40ms 以内になったら始める（遅い端末でも 20 秒で始める）
  loadSet(Math.min(1, 0.88 + L.calm * 0.03));
  if ((L.calm >= 4 && now - L.t0 > 700) || now - L.t0 > 20000) loadEnd();
}
// k 番目の向き（90° ずつ）を一度描く。まだ見えていない隊員もこのときだけ出して、絵と形を先に送る
function loadLook(k) {
  const cam = V3.cam, q = cam.quaternion.clone(), hid = [];
  for (const o of V3.um.values()) if (o.g && !o.g.visible) { o.g.visible = true; hid.push(o.g); }
  cam.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), k * Math.PI / 2);
  try { V3.r.setRenderTarget(null); V3.r.render(V3.scene, cam); } catch (e) {}
  cam.quaternion.copy(q); for (const g of hid) g.visible = false;
}
function loadEnd() {
  if (!LOAD.on) return;
  if (S && S.net && typeof netLoadDone === 'function' && !netLoadDone()) { loadSet(1, 'ほかの人の読み込みを待っています'); return; }   // オンライン：全員そろうまで（09b-netgame.js）
  LOAD.on = false; $('#loading').classList.add('hide');
  lastT = performance.now(); acc = 0; V3.dr = null;   // 止まっていた分を進めない・画面の細かさの判定もやり直す
  if (S) { if (Q.get('nowarp')) { castStart(); setTimeout(showLocCap, 600); } else warpBegin(); }
  if (Q.get('perf') || Q.get('load')) console.log('LOADED ms=' + Math.round(performance.now() - LOAD.t0) + ' frames=' + LOAD.n + ' steps=' + (LOAD.log || []).join(','));
}

// ===== 開始の転送 =====
// 読み込みのあと、全員が光の柱で転送されてくる（約2.8秒）。そのあいだ試合の時間は止め、操作もできない（見回すだけ）。
//  カメラが追う隊員は 0.8 秒、ほかは 0.35〜1.9 秒のばらばらで現れる。そろったら「試合開始」（実況と開始の音もここ）。?nowarp=1 で飛ばす
const WARP = { on: false };
function warpBegin() {
  const me = R.follow || S.player, list = [];
  for (const u of S.units) if (u.alive) {
    u.warpHide = true;
    list.push({ u, at: u === me ? 0.8 : u.team === (me ? me.team : -1) ? 0.55 + Math.random() * 0.9 : 0.35 + Math.random() * 1.55, fx: false });
  }
  Object.assign(WARP, { on: true, t: 0, list, end: Math.max(...list.map(e => e.at)) + 0.9 });
  $('#hud').classList.add('warp');
  const n = S.teams.length;
  sysMsg('システム', '転送開始', S.mode === 'duel' ? `1対1・第${S.opts.duel.round}本` : S.mode === 'practice' ? '練習場' : `${n}部隊 ${list.length}名`);
  if (typeof sndSay === 'function') setTimeout(() => sndSay('@start'), 150);   // 声（音の設定の「声」で切れる・声の種類もえらべる）
}
function warpStep(dt) {
  const W = WARP;
  if (Q.get('warpp') && W.t >= +Q.get('warpp')) { if (!W.shot) { W.shot = 1; console.log('WARPP t=' + W.t.toFixed(2) + ' fx=' + S.fx.map(f => f.k).join(',')); } return 0; }   // 確認用：その秒で止めて撮る
  W.t += dt;
  for (const f of S.fx) f.t += dt;   // 試合の時間は止まっているので、演出の年齢だけここで進める
  S.fx = S.fx.filter(f => f.t < 1.6);
  for (const e of W.list) {
    if (!e.fx && W.t >= e.at - 0.55) { e.fx = true; addFx({ k: 'warp', x: e.u.x, y: e.u.y, z: e.u.z || 0, c: TEAMS[e.u.team].col, id: e.u.id }); }
    if (e.u.warpHide && W.t >= e.at) e.u.warpHide = false;
  }
  if (W.t >= W.end) warpEnd();
  return dt;
}
function warpEnd() {
  if (!WARP.on) return;
  WARP.on = false;
  for (const e of WARP.list) e.u.warpHide = false;
  $('#hud').classList.remove('warp');
  lastT = performance.now(); acc = 0;
  if (S) { castStart(); sysMsg('システム', '試合開始', null); setTimeout(showLocCap, 900); }
  if (Q.get('perf') || Q.get('load')) console.log('WARPEND t=' + WARP.t.toFixed(2) + ' hidden=' + S.units.filter(u => u.warpHide).length);
}

// ===== ループ =====
let lastT = performance.now(), acc = 0, hudAcc = 0;
function frame(now) {
  requestAnimationFrame(frame);   // 先にたのむ：途中で何かこけても、次のコマは必ず来る（画面が止まらない）
  try { frameBody(now); } catch (e) { if (!frame.errs) console.error(e); frame.errs = (frame.errs || 0) + 1; }
}
function frameBody(now) {
  const dt = clamp((now - lastT) / 1000, 0, 0.1); lastT = now;
  if (typeof sndTick === 'function') sndTick(dt);
  if (typeof padTick === 'function') padTick(dt);   // コントローラー（07h-pad.js）
  if (LOAD.on) { if (S && !S.sim) { try { loadStep(now, dt); } catch (e) { console.error(e); loadEnd(); } } else loadEnd(); return; }
  if (WARP.on) { if (S && !S.sim) { try { const d = warpStep(dt); updateCamera(d); render(d); } catch (e) { console.error(e); warpEnd(); } } else WARP.on = false; return; }
  if (S && !S.sim) dynRes(dt);
  if (typeof landTick === 'function') landTick();   // 横向き専用リンクの表示更新
  const cine = now < (R.cineUntil || 0), slow = cine && !(S && S.net) ? 0.3 : 1;   // オンラインは黒帯だけで、時間はゆっくりにしない
  if (cine !== frame.cine) { frame.cine = cine; document.body.classList.toggle('cine', cine); }
  if (S && !S.sim) {
    // 停止中のキーは次の描画で消費する。音声とメニューは実時間で動く。
    let playDt=dt;
    if(S.hitPause>0 && !S.net && !S.paused && !S.over){
      const held=Math.min(dt,S.hitPause);
      playDt-=held; S.hitPause-=held;
      if(playDt<1e-7&&!IN.pressed.KeyP&&!IN.pressed.Escape)return;
    }
    playerActions(playDt);
    if (S && S.net === 'guest') { if (typeof netGuestFrame === 'function') netGuestFrame(dt); }   // オンラインの参加者：計算はホスト。届いた様子を補間して描く
    else if (S && !S.over && !S.paused) {
      acc += playDt * S.speed * slow; let n = 0;
      while (acc >= STEP && n < 16) {
        if(S.hitPause>0){acc%=STEP;break;}
        step(STEP); acc -= STEP; n++;
      }
      if (n >= 16) acc = 0;
    }
    if (S && S.net === 'host' && typeof netHostTick === 'function') netHostTick(now);   // オンライン：参加者へ様子を送る
    // 停止中・結果表示中も操作と通信を処理し、背景の3D描画だけを間引く。
    if (S && ((S.paused && !S.net) || (S.over && !$('#result').classList.contains('hide')))) {
      if (now - (frame.idleDraw || 0) < 150) return;
      frame.idleDraw = now;
    }
    if (S) {
      followTick(dt);   // 相手を目で追う（07e-follow.js）：カメラの向きだけ回す
      updateCamera(dt);
      followMark();     // 追っている相手の印（カメラを動かしたあと）
      render(S.paused ? 0 : playDt * S.speed * slow);
      updateFeedback(now);
      hudAcc += dt; if (hudAcc > 0.1) { hudAcc = 0; hudTick(); if (Q.get('perf')) {
        const cnt = (root) => { let n = 0; root.traverseVisible(m => { if (m.isMesh || m.isLine || m.isPoints || m.isSprite) n++; }); return n; };
        let un = 0, hands = 0; for (const o of V3.um.values()) { if (o.g.visible) { un += cnt(o.g); hands += cnt(o.hand) + cnt(o.hand2); } }
        console.log('PERF calls=' + V3.r.info.render.calls + ' tris=' + V3.r.info.render.triangles + ' units=' + un + ' hands=' + hands + ' dyn=' + cnt(V3.dyn) + ' all=' + cnt(V3.scene));
      } }
    }
  }
}

// 自動対戦のNPCの動きの数字（部隊0＝'0' と ほか＝'X'。?oldai=1 なら部隊0だけ新しい動き）。live 生きていた秒、wet 運河・川の中の秒、flood 冠水の中の秒、
//  brawl 数で負けている所（25m 以内に敵が2人以上で、味方＋自分より多い）にいた秒、dist 動いた m、jump 理由の薄い跳び（aiJump）、sw 行動の切りかえ（aiThink）
function simAiTick(A) {
  for (const u of S.units) {
    if (!u.alive || !u.ai) continue;
    const t = u.team === 0 ? '0' : 'X', w = wetAt(u.x, u.y);
    A['live' + t] = (A['live' + t] || 0) + 1;
    if (w === 2) { A['wet' + t] = (A['wet' + t] || 0) + 1; const m = (A['wm' + t] = A['wm' + t] || {}), k = u.ai.mode + (u.ai.goal && wetAt(u.ai.goal.x, u.ai.goal.y) ? '*' : ''); m[k] = (m[k] || 0) + 1; }   // 行動ごと（* は行き先も水の中）
    if (w === 1) A['flood' + t] = (A['flood' + t] || 0) + 1;
    if (u.z >= 2.5) { A['high' + t] = (A['high' + t] || 0) + 1; if (u.ai.mode === 'fight') A['hfight' + t] = (A['hfight' + t] || 0) + 1; }   // 高い所にいた秒（そのうち戦っていた秒）
    const near = S.units.filter(e => e.alive && e.team !== u.team && Math.hypot(e.x - u.x, e.y - u.y) < 25);
    const mates = S.units.filter(e => e.alive && e.team === u.team && Math.hypot(e.x - u.x, e.y - u.y) < 25).length;   // 自分もふくむ
    if (near.length >= 2 && near.length > mates) { A['brawl' + t] = (A['brawl' + t] || 0) + 1; u._brawlT = S.t; }   // 数で負けている所にいる
    if (u._lp) A['dist' + t] = (A['dist' + t] || 0) + Math.hypot(u.x - u._lp[0], u.y - u._lp[1]);
    u._lp = [u.x, u.y];
  }
}
function simAiEnd(A) {
  for (const t of ['0', 'X']) { A['jump' + t] = (A['jump' + t] || 0) + ((S.aiJump || {})[t] || 0); A['sw' + t] = (A['sw' + t] || 0) + ((S.aiSw || {})[t] || 0); }
  for (const k of ['pcTry', 'pcOn', 'pcFail']) for (const t of ['0', 'X']) A[k + t] = (A[k + t] || 0) + (((S.aiPc || {})[k] || {})[t] || 0);   // 高い所へ：決めた・のぼれた・のぼれなかった
  for (const [k, v] of Object.entries((S.aiPc || {}).why || {})) { const W = (A.pcWhy = A.pcWhy || {}); W[k] = (W[k] || 0) + v; }   // のぼれなかったわけ
  for (const k of ['nCover', 'nPeel', 'nBait', 'nLaunch']) A[k] = (A[k] || 0) + (S[k] || 0);   // 2026-12-21 連携・高さの数
  for (const u of S.units) {
    const t = u.team === 0 ? '0' : 'X';
    A['n' + t] = (A['n' + t] || 0) + 1;
    if (!u.alive) { A['dead' + t] = (A['dead' + t] || 0) + 1; if (u._brawlT != null && u.outT - u._brawlT < 3) A['bdie' + t] = (A['bdie' + t] || 0) + 1; }
  }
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
      if (k % 30 === 0) simAiTick(out.ai = out.ai || {});   // NPCの動き（水・乱戦・動いた距離）を1秒ごとに
      if (Q.get('egdbg') && k % 300 === 0 && S.units.filter(u => u.alive).length <= 4) {   // 確認用：終盤の動き（10秒ごと）
        const al = S.units.filter(u => u.alive);
        console.log('EGDBG m' + i + ' t=' + Math.round(S.t) + ' kp=' + S.teams.map(T => T.kp).join('/') + ' ' + al.map(u => 'T' + u.team + ':' + u.role + ':' + u.ai.mode + ':' + Math.round(u.tr / u.maxT * 100) + '%:d' + Math.round(Math.min(...al.filter(e => e.team !== u.team).map(e => Math.hypot(e.x - u.x, e.y - u.y)))) + (u.has('gaitou') ? ':cl' : '') + ':g' + (u.ai.goal ? Math.round(Math.hypot(u.ai.goal.x - u.x, u.ai.goal.y - u.y)) : '-') + ':z' + u.z.toFixed(1) + (u.ai.climb2 ? ':climb' : '') + (u.ai.perch && S.t < u.ai.perch.t ? ':perch' : '') + ':p' + (u.ai.path ? u.ai.path.length : 'N') + ':v' + Math.hypot(u.vx, u.vy).toFixed(1) + ':mv' + Math.hypot(u.mvx || 0, u.mvy || 0).toFixed(1) + (u.frozen ? ':FROZEN' : '')).join(' '));
      }
    }
    out.dur += S.endT; if (S.endWhy === '時間切れ') out.timeout++;
    if (S.dark) { out.dark = (out.dark || 0) + 1; (out.darkT = out.darkT || []).push(Math.round(S.darkT)); }
    out.ledge = (out.ledge || 0) + (S.nLedge || 0);
    out.wire = (out.wire || 0) + (S.nAiWire || 0); out.wcut = (out.wcut || 0) + (S.nWireCut || 0); out.wcutAi = (out.wcutAi || 0) + (S.nAiCut || 0);   // 糸：NPCが張った数・切れた数・からまって切った数
    out.snare = (out.snare || 0) + (S.nSnare || 0);
    if (duel) { const L = S.opts.duel.last; out.duelW = out.duelW || {}; const k = L.w < 0 ? 'draw' : S.units[L.w].role; out.duelW[k] = (out.duelW[k] || 0) + 1; (out.firstSee = out.firstSee || []).push(Math.round(S.units.map(u => u.engBy[1 - u.team]).reduce((a, b) => Math.min(a, b > 0 ? b : 1e9), 1e9))); }
    out.trapHit = (out.trapHit || 0) + (S.nTrap || 0); out.tele = (out.tele || 0) + (S.nTele || 0);
    out.ext = (out.ext || 0) + (S.nExt || 0); out.lock = (out.lock || 0) + (S.nLock || 0); out.lockWin = (out.lockWin || 0) + (S.nLockWin || 0); out.parry = (out.parry || 0) + (S.nParry || 0); out.leadHit = (out.leadHit || 0) + (S.nLeadHit || 0); for (const k in S.lockWhy || {}) { out.lockWhy = out.lockWhy || {}; out.lockWhy[k] = (out.lockWhy[k] || 0) + S.lockWhy[k]; }   // 伸刃・鍔迫り合い・はじき
    out.comp = (out.comp || 0) + (S.nComp || 0); out.compShot = (out.compShot || 0) + (S.nCompShot || 0); out.dodge = (out.dodge || 0) + (S.nDodge || 0); out.gap = (out.gap || 0) + (S.nGap || 0);   // 合成弾：始めた数・撃った数
    simAiEnd(out.ai = out.ai || {});
    out.t0kp = (out.t0kp || 0) + S.teams[0].kp; out.t0rank = (out.t0rank || 0) + ranking().find(r => r.T.id === 0).place / n;
    (out.durs = out.durs || []).push(Math.round(S.endT));
    const outs = S.units.filter(u => !u.alive).map(u => u.outT).sort((a, b) => a - b);
    (out.first = out.first || []).push(Math.round(outs[0] || 0));
    { const k = S.units.length - 5; (out.egd = out.egd || []).push(k >= 0 && k < outs.length ? Math.round(S.endT - outs[k]) : -1); }   // 残り4人になってから終わるまでの秒（終盤の長さ）
    for (const T of S.teams) if (T.sp) out.survT++;
    for (const g in S.gDmg || {}) { out.gDmg = out.gDmg || {}; out.gDmg[g] = Math.round((out.gDmg[g] || 0) + S.gDmg[g]); }
    for (const u of S.units) {
      for (const g of new Set([...u.slots.m, ...u.slots.s].filter(Boolean))) { out.gCarry = out.gCarry || {}; out.gCarry[g] = (out.gCarry[g] || 0) + 1; }   // そのギアを持っていた人数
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
initRender(); if(!Q.has('studio')){initInput(); buildTitle();}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.isComposing) return;
  const panel = ['#how','#gearPick','#topt'].find(sel => !$(sel).classList.contains('hide'));
  if (!panel) return;
  e.stopPropagation(); e.preventDefault();
  if(panel==='#gearPick') closePicker(); else $(panel).classList.add('hide');
}, true);
$('#radarBox').addEventListener('click', () => $('#radarBox').classList.toggle('big'));
if(Q.has('studio'))openCastStudio();
else if (Q.get('sim')) runSim(+Q.get('sim'));
else {
  if (Q.get('quick')) {
    if (Q.get('tod')) CFG.tod = Q.get('tod'); if (Q.get('weather')) CFG.weather = Q.get('weather'); if (Q.get('stage')) CFG.stage = Q.get('stage'); if (Q.get('role')) { CFG.role = Q.get('role'); CFG.m = CFG.s = null; }
    for (const k of ['foe', 'dummy']) if (Q.get(k)) CFG[k] = Q.get(k); for (const k of ['bo', 'dn', 'rdur', 'inf']) if (Q.get(k)) CFG[k] = +Q.get(k);   // ?quick=1&mode=duel|practice
    startGame(Q.get('quick') === 'demo');
  }
  if (Q.get('touch') || (tchDevice() && !Q.has('studio'))) enableTouch();
  if (Q.get('map')) $('#radarBox').classList.add('big');
  if (Q.get('tsets')) {   // 確認用：?tsets=手順（s=保存 e=ギアを変える c=設定を開く d=消す r=名前 o=音の画面 数字=そのセットを使う）
    for (const ch of Q.get('tsets')) {
      if (ch === 's') { TT.ed = 'new'; saveSet(''); }
      else if (ch === 'e') { const L = loadout(); L.m[3] = L.m[3] ? null : 'hari'; CFG.m = L.m; CFG.s = L.s; refreshTitle(); }
      else if (ch === 'c') { TT.cfgOpen = true; refreshTitle(); }
      else if (ch === 'd') $('#setChips [data-a=del]').click();
      else if (ch === 'r') $('#setChips [data-a=ren]').click();
      else if (ch === 'o') openOpts();
      else if (/\d/.test(ch)) useSet(+ch);
      else if (ch === 'x') { const r = ROLE_ORDER[(ROLE_ORDER.indexOf(CFG.role) + 3) % ROLE_ORDER.length]; $(`#roleChips [data-r=${r}]`).click(); }
    }
  }
  if (Q.get('pick')) { if (Q.get('role')) { CFG.role = Q.get('role'); CFG.m = CFG.s = null; refreshTitle(); } const p = Q.get('pick'); openPicker(p[0], +p[1]); }   // 確認用：?pick=m1
  requestAnimationFrame(frame);
}
