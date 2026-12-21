'use strict';
// ===== 定数・データ =====
// 長さの単位はメートル。マップは 420m 四方、4m のマス 105×105。
const C = {
  MAP: 420, CELL: 4, N: 105,
  RADAR: 130,          // レーダーの届く距離
  BAIL_LOCK: 80,       // この距離に敵がいると任意の緊急離脱ができない（前は60）
  BAIL_CALM: 8,        // 傷を受けた・攻撃してからこの秒数は任意の緊急離脱ができない（交戦中）
                       // ほかに、敵の部隊に姿を見られている間もできない（bailBlock）
  VIS: { day: 80, dusk: 62, night: 40 },  // 目で見える距離
  RAIN: 0.8,           // 雨のときの視界の倍率
  KILL: 1,             // 撃破点
  ASSIST_T: 30,        // トドメが漏出以外の自滅でも、この秒数以内に傷をつけた敵に撃破点
  SURVIVE: 2,         // 生存点（1人でも残っていれば）
  SPEED: 10.5,         // 走る速さ m/秒
  UR: 1.0,             // 当たり判定の半径
  MALL_VIS: 72,        // 商業施設の中（照明あり）の見える距離
  DARK_VIS: 16,        // 停電した施設の中（暗視なし）
  NV_VIS: 46,          // 停電した施設の中（暗視あり）
  CEIL: 10,            // 施設の天井の高さ（2階建て：2階の床は 4.2m。01-map.js MALL_F2）
  GRAV: 26,            // 落ちる速さ（重力）m/秒²
  JUMP_V: 16,          // ジャンプの上向きの速さ（地面から約4.9m。1階の屋根・高台の1段目に届く）
  AIR_V: 12.5,         // 空中でもう一度跳ぶときの速さ（さらに約3m）
  LEAP_D: 7, LEAP_T: 0.2,   // 向きをつけて跳ぶと、まず 0.2秒で 7m 飛び出す（前のステップと同じ速さ。ステップはなくした）
  JUMPS: 1,            // 着地までに続けて跳べる回数（地面の1回をふくむ）。1＝空中では跳べない
};
const STAGE_JP = { town: '市街地', mall: '商業施設', river: '河川敷' };

const TEAMS = [
  { nm: '朱隊',   col: '#c2462e', ink: '#6e2416', lt: '#ecc3b6' },
  { nm: '藍隊',   col: '#2f5694', ink: '#172e57', lt: '#bccbe3' },
  { nm: '山吹隊', col: '#c18f1c', ink: '#6b4d08', lt: '#eedcae' },
  { nm: '若竹隊', col: '#3a7b55', ink: '#1d4630', lt: '#bad8c5' },
];

const NAMES = ['ハルト','ミオ','ソウ','ナギ','リツ','アオイ','カイ','ユズ','トワ','ヒナタ','レン','サク',
  'コハク','イブキ','マドカ','シン','ツムギ','ヨウ','アカリ','ケイ','スバル','チトセ','ミナト','ワカバ'];
// 名前の男女（キャラデザ CAST の sx に合わせて名前をえらぶ。ここにない名前はどちらでも）
const NAME_SX = { ハルト: 'm', ソウ: 'm', カイ: 'm', サク: 'm', シン: 'm', ヨウ: 'm', スバル: 'm', ミナト: 'm',
  ミオ: 'f', ユズ: 'f', マドカ: 'f', ツムギ: 'f', アカリ: 'f', チトセ: 'f', ワカバ: 'f' };

// 戦闘体の部位。胴と頭は致命傷で即離脱、手足は失うと漏出が続く。
const PARTS = ['head', 'torso', 'larm', 'rarm', 'lleg', 'rleg'];
const PART_JP = { head: '頭', torso: '胴', larm: '左腕', rarm: '右腕', lleg: '左脚', rleg: '右脚' };
const PART_HP = { head: 16, torso: 56, larm: 30, rarm: 30, lleg: 35, rleg: 35 };   // 手足は 22/26 から上げた（こわれにくく）。胴は 48→56（12/14）
const LEAK_K = 0.6;   // 漏出の速さの倍率（失った部位 0.66/秒・傷 1あたり 0.009/秒・上限0.3 にかける。前は 1→0.5→12/14 に 1.2倍の 0.6）
// 当たる部位の重み
const HITW = {
  ranged: { head: .07, torso: .43, larm: .13, rarm: .13, lleg: .12, rleg: .12 },
  snipe:  { head: .20, torso: .50, larm: .08, rarm: .08, lleg: .07, rleg: .07 },
  melee:  { head: .10, torso: .36, larm: .16, rarm: .16, lleg: .11, rleg: .11 },
};

// ===== ギア（装備）=====
// type: melee 近接 / shoot 弾をつくって撃つ / gun 銃 / snipe 狙撃 / shield / wall / cloak / jump / invis / wire / lead
const GEARS = {
  tachi:   { nm: '太刀', cat: '近接', type: 'melee', rng: 3.6, arc: 1.15, dmg: 30, cd: 0.6, smul: 1.5, guard: 34,
             d: '重くて丈夫な刀。G を押している間は刀で前からの攻撃を受けられる（構えている間は足が遅い）。反対の手で「伸刃」を起動すると、斬撃を遠くまでのばせる。' },
  // 伸刃：太刀といっしょに使うギア。刀身はのびず、振った斬撃の弧が扇形に遠くまでのびる（弾のように飛ぶのではなく、振った瞬間にとどく）
  nobiba:  { nm: '伸刃', cat: '近接', type: 'ext', needSword: true, rng: 22, arc: 0.6, dmg: 30, tip: 1.35, cd: 2.4, wind: 0.35, cost: 3.2, smul: 1.5,   // wind：ための秒（2026-12-20、cd 1.4→2.4 は押してから次まで）
             d: '反対の手で太刀を起動しているときだけ使える。クリックすると少しためてから太刀を横に振り、斬撃が22m先まで扇形にのびて、中の敵をまとめて斬る。連発はできない。斬撃の先のほうほど強い。建物や壁でさえぎられる。斬撃は狙った高さへ横に走るので、跳んでかわされることもある。' },
  // 替刃：太刀といっしょに使うギア。F（またはこの手のクリック）で太刀の形を TACHI_FORM_ORDER の順に変える（刀・槍・鎌。大太刀はやめた）
  kaeba:   { nm: '替刃', cat: '近接', type: 'form', needSword: true,
             d: '反対の手で太刀を起動しているときだけ使える。F（またはこの手のクリック）で太刀の形を「刀・槍・鎌」と変える。槍：細く遠くまで突く。鎌：広く引っかけ、刃の受けをすりぬけて相手を引き寄せる。替刃を切ると刀にもどる。' },
  hari:    { nm: '変形刃', cat: '近接', type: 'melee', rng: 3.0, arc: 1.2, dmg: 19, cd: 0.32, smul: 0.8, anyArm: true, guard: 20,
             opt: { nm: '投げ', type: 'throw', rng: 24, dmg: 13, cd: 0.8, cost: 1.2, spd: 55 },
             d: '軽くて速い刃。F で形を変える：「刃」はすばやく斬る、「伸ばし突き」は突くたびに刃が7.5m先までのびて、遠くの敵を刺す（すぐ縮む）。腕をなくしても使え、脚をなくしたときは義足の代わりになる。Qで投げる。G を押している間は刃で前からの攻撃を受けられる（少しだけ）。' },
  tateken: { nm: '盾剣', cat: '近接', type: 'melee', rng: 3.0, arc: 1.0, dmg: 27, cd: 0.6, smul: 1.3, guard: 30,
             tate: { max: 95, half: 1.25, slow: 0.85, bash: 9, push: 10, rng: 2.6, cd: 0.7 },
             opt: { nm: '推進', type: 'dash', dist: 18, cd: 2.2, cost: 2.5 },
             d: 'F で「盾」と「剣」を切りかえる。盾：前を広く強く守るが、斬れない（クリックで盾で押しのける）・足が少し遅い。剣：よく斬れる。G を押している間は刃で前からの攻撃を受けられる。Qで前へ突進。' },
  choku:   { nm: '直射弾', cat: '射撃', type: 'shoot', sub: 'straight', n: 8, dmg: 4.2, spd: 75, rng: 58, spr: 0.045, cd: 1.0, cost: 1.0, smul: 1.4,
             d: 'まっすぐ飛ぶ速い弾。障壁をよく削る。' },
  sakuretsu:{ nm: '炸裂弾', cat: '射撃', type: 'shoot', sub: 'blast', n: 3, dmg: 9, spd: 55, rng: 52, spr: 0.07, cd: 1.4, cost: 1.5, smul: 1.0, rad: 5, bld: 16,
             d: '当たると爆ぜる。建物も壊せる。' },
  kyoku:   { nm: '曲射弾', cat: '射撃', type: 'shoot', sub: 'curve', n: 6, dmg: 4.6, spd: 55, rng: 62, spr: 0, cd: 1.2, cost: 1.2, smul: 1.0, wp: 2,
             d: '狙った点へ、建物や壁をよけて曲がって飛ぶ。飛ぶ線は撃つ前から画面に出る。曲げ方は X で「自動・左から回りこむ・右から回りこむ・上をこえる」と切りかえ（Z で自動にもどす）。自動は、まっすぐ届けばまっすぐ、だめなら小さく曲がる方をさがす。建物や壁を狙うと、その裏へ回りこむ。' },
  tsuibi:  { nm: '追尾弾', cat: '射撃', type: 'shoot', sub: 'homing', n: 6, dmg: 2.9, spd: 42, rng: 65, spr: 0.5, cd: 1.2, cost: 1.2, smul: 0.8, turn: 0.8,   // turn：曲がる力の倍率（2026-12-20 に 1→0.8、03-combat の updBullets）
             d: '見えている敵か、レーダーの反応を追いかける。' },
  juu:     { nm: '突撃銃', cat: '銃', type: 'gun', dmg: 3.6, spd: 150, rng: 52, spr: 0.009, cd: 0.11, cost: 0.09, smul: 1.0, fall: [1.2, 12, 45, 0.7],
             d: '押しているあいだ連射。ぶれが小さい。遠くでは少し弱まる。' },
  // 2026-12-20 長銃 26→31・重銃 38→45（「長銃と重銃の威力をもう少し上げて」）
  chou:    { nm: '長銃', cat: '狙撃', type: 'snipe', dmg: 31, spd: 300, rng: 230, spr: 0.003, cd: 1.7, cost: 1.6, smul: 1.0, kick: 0.11,
             d: '遠くまで速く届く狙撃銃。' },
  juu2:    { nm: '重銃', cat: '狙撃', type: 'snipe', dmg: 45, spd: 180, rng: 210, spr: 0.004, cd: 4, cost: 4.5, smul: 3, kick: 0.19, push: 4, pierce: true, bld: 70, loud: true,
             d: '障壁ごと撃ちぬき、建物も壊す。弾はおそく、撃つと音で位置がばれる。' },
  soku:    { nm: '速銃', cat: '狙撃', type: 'snipe', hitscan: true, dmg: 9, rng: 180, spr: 0.005, cd: 0.7, cost: 0.8, smul: 1.0, kick: 0.06,
             d: '撃った瞬間に届く。よけられないが威力は低い。' },
  shield:  { nm: '障壁', cat: '防御', type: 'shield',
             d: '向いている方に壁をはる。クリックで「広い（弱い）」と「集中（強い）」を切りかえ。左右の手の両方で起動すると全方位を守る（攻撃できない）。' },
  ryuheki: { nm: '隆壁', cat: '補助', type: 'wall', rng: 32, cd: 2.5, cost: 3.5, hp: 110, life: 30, len: 7.5, th: 0.45, up: 21, push: 12,   // 2026-12-21 ふっとばしを強く（up 19→21・push 7→12）、消費 2.5→3.5
             ledge: { out: 4.4, h: 0.5, push: 24, up: 8 },   // 棚も push 17→24・up 6→8   // 建物の壁から横に生やす棚（出る長さ・厚さ・押し出す速さ）
             d: '狙った場所にうすい壁を立てる。弾も人も通さないが、撃たれつづけると割れる。人の足もとに立てると、その人を空へはね上げる（下を向いて使うと自分の足もとに立ち、向いている方へ大きく飛べる）。建物の壁を狙うと、壁から横向きに棚が生えて、前にいる人を押し飛ばす（棚には乗れる）。' },
  gaitou:  { nm: '隠れ外套', cat: '補助', type: 'cloak', drain: 0.05,
             d: '着ている間はレーダーに映らない。姿は消えないので、目で見られれば見つかる。撃つと一瞬だけ反応が出る。' },
  tobiita: { nm: '跳板', cat: '補助', type: 'jump', spd: 27, cd: 0.22, cost: 0.7, chain: 5, rest: 1.5,
             d: '足もとに板を出して素早く跳ぶ。移動キーを押していればその向き（横・後ろも）、押していなければ見ている向き。見上げれば真上へ、見下ろせば低く速く、空中なら急降下。続けて5回まで使え、5回目のあとは1.5秒待つ。' },
  toumei:  { nm: '透明化', cat: '補助', type: 'invis', drain: 0.35,
             d: '姿が見えなくなる。そのあいだ反対の手も含め、ほかのギアは一切使えない。' },
  // rng：自分から置ける点までの距離・len：糸の長さの上限・pick：1点目を置いてから2点目を待つ秒・post：地面や屋根に置いたときの杭の高さ
  ito:     { nm: '糸', cat: '補助', type: 'wire', rng: 30, len: 18, pick: 15, post: 0.55, cd: 0.9, cost: 0.8, life: 90, max: 8, snare: 2.2, re: 1.0,
             d: '狙った2点のあいだに糸を張る（1回目で1点目、2回目で2点目。地面・屋根・建物の壁のどこにでも付けられる。長さは18mまで、8本まで）。敵が通ると足がからまってほとんど進めず、ジャンプもできない。糸は攻撃（弾・斬り・爆発）で切れる。' },
  omori:   { nm: '重り弾', cat: '補助', type: 'lead', needRanged: true,
             d: '反対の手で射撃ギアを起動しているときだけ使える。撃つと、その武器の弾のかわりに少し遅い重りの玉が1つだけ飛ぶ（連射できず、次まで1.2秒）。玉は障壁をすりぬけ、当たった敵に重りをつける（傷はつかない）。重りは4つまでつき、つくほど足が遅く、低くしか跳べなくなる（1つならまだ動ける・2つで6割ほど・3つで3分の1）。4つでほとんど動けなくなる（ゆっくり歩くだけで、跳べない）。' },
  // ---- 銃のなかま ----
  // fall：距離減衰 [近くの倍率, そこまでの距離, 遠くの距離, 遠くの倍率]。拳銃と散弾銃は近いほど強く遠くで大きく落ちる、突撃銃は中くらい、機関砲はなだらか
  kenjuu:  { nm: '拳銃', cat: '銃', type: 'gun', dmg: 8, spd: 160, rng: 40, spr: 0.005, cd: 0.28, cost: 0.2, smul: 1.0, fall: [1.3, 8, 30, 0.55],
             d: '近めの距離で、狙って一発ずつ撃つ。軽くて扱いやすい。近いと強く、遠いと弱い。' },
  sandan:  { nm: '散弾銃', cat: '銃', type: 'gun', n: 8, dmg: 5.3, spd: 130, rng: 24, spr: 0.08, cd: 0.8, cost: 0.55, smul: 1.3, fall: [1.35, 5, 20, 0.35],
             d: '大きめの弾をまとめて撃ち出す。近いほど強い。' },
  kikan:   { nm: '機関砲', cat: '銃', type: 'gun', dmg: 4.6, spd: 150, rng: 55, spr: 0.014, cd: 0.065, cost: 0.08, smul: 1.1, heavy: true, fall: [1.15, 15, 50, 0.75],
             d: '強い弾を速く連射する。遠くでも弱まりにくい。とても重いので、起動中は足が遅く、低くしか跳べない。' },
  tekidan: { nm: '擲弾銃', cat: '銃', type: 'gun', sub: 'lob', dmg: 9, spd: 40, rng: 62, spr: 0.03, cd: 1.5, cost: 1.4, smul: 1.0, rad: 6, bld: 22,
             d: '山なりに弾を飛ばし、壁ごしの場所で爆ぜさせる。煙が少し残る。' },
  // ---- 補助のなかま ----
  shunii:  { nm: '瞬移', cat: '補助', type: 'tele', rng: 28, cd: 4, cost: 2,
             d: '向いている方へ一瞬で移る（壁はこえられない）。使ったあと少し待つ。' },
  hyoushiki:{ nm: '標識弾', cat: '補助', type: 'mark', needRanged: true,
             d: '反対の手の射撃ギアの弾に目印をつける。当たった敵は12秒間、外套を着ていてもこちらのレーダーに映る。' },
  shikake: { nm: '仕掛け', cat: '補助', type: 'trap', rng: 24, cd: 1.0, cost: 1.3, dmg: 34, rad: 5.5, max: 6, trig: 3.3, arm: 0.6, snare: 3.2,
             d: '狙った地面に見えない罠を置く（6つまで）。敵が近づくと爆ぜ、3秒ほど足を止めてジャンプもさせない。' },
};
// 太刀の形（替刃）。書いていない値は GEARS.tachi のまま。hook：当たると相手をこの m だけ引き寄せ、刃の受けをすりぬける
const TACHI_FORMS = {
  katana:  { nm: '刀' },
  yari:    { nm: '槍',   rng: 7.2, arc: 0.45, dmg: 26, cd: 0.36, smul: 1.4 },   // 長く・続けて突ける（12/14 に 5.6m・0.7秒から）
  kama:    { nm: '鎌',   rng: 4.4, arc: 2.0, dmg: 27, cd: 0.6, smul: 1.2, hook: 2.0 },   // 大きく・振る範囲を広く（12/14 に 3.3m・1.6rad・22 から）
};
const TACHI_FORM_ORDER = ['katana', 'yari', 'kama'];
// いまの太刀の形（替刃を起動していなければ刀）
const tachiForm = u => (u.tform && u.tform !== 'katana' && u.has('kaeba')) ? u.tform : null;
// 変形刃の形（F で切りかえ、ほかのギアはいらない）。nobi：突くたびに刃が rng までのびて、すぐもどる（thrust）
const HARI_FORMS = {
  ha:   { nm: '刃' },
  nobi: { nm: '伸ばし突き', rng: 7.5, arc: 0.22, dmg: 22, cd: 0.55, smul: 1.1, thrust: true },
};
const HARI_FORM_ORDER = ['ha', 'nobi'];
const hariForm = u => u.hform === 'nobi' ? 'nobi' : null;
// 近接ギアのいまの中身（太刀は替刃の形、変形刃は変形の形をかさねる）
const meleeDef = (u, g) => {
  const tf = g === 'tachi' ? tachiForm(u) : g === 'hari' ? hariForm(u) : null;
  return tf ? { ...GEARS[g], ...(g === 'tachi' ? TACHI_FORMS : HARI_FORMS)[tf] } : GEARS[g];
};
// ギアのコスト。組めるのは合計 C.COST_MAX まで（両手に同じものを入れるとそれぞれ数える）
C.COST_MAX = 15;
// ギアを使うたびのエーテルの量（cost・技の opt.cost）を全部この倍率にする（12/14 に 1.2倍。合成弾は両ギアの cost から計算するので一緒に上がる）
C.USE_K = 1.2;
for (const k in GEARS) { const D = GEARS[k]; if (D.cost) D.cost *= C.USE_K; if (D.opt && D.opt.cost) D.opt.cost *= C.USE_K; }
// 障壁の耐久（広い・集中・両手の全方位。×エーテル量の強さ）。割れたあと張りなおせるまでの秒
C.SH_WIDE = 26; C.SH_FOCUS = 58; C.SH_FULL = 85; C.SH_BREAK = 5;
// 重り：つけられた数ごとの足の速さ LEAD_MOB・跳ぶ力 LEAD_JUMPK・飛び出しの長さ LEAD_DASHK（0〜LEAD_MAX 個）。
//  2026-12-21（ユーザー「4つでほとんど動けなく、1つでは比較的動けるように」）：最大 3→4 個。
//  前は1つごとに足×0.5・跳ぶ力−0.25・3つで足×0.08（1つでもう半分になって重すぎた）。4つ（最大）は足×0.08（およそ1m/秒）で、跳ぶ・飛び出し・瞬移はできない
C.LEAD_MAX = 4;
C.LEAD_MOB = [1, 0.8, 0.58, 0.34, 0.08];
C.LEAD_JUMPK = [1, 0.88, 0.68, 0.45, 0];
C.LEAD_DASHK = [1, 0.88, 0.7, 0.5, 0];
const leadK = (T, w) => T[Math.min(Math.max(0, w | 0), C.LEAD_MAX)];
// 重り弾は1回に玉1つだけ・連射できない（次まで LEAD_CD 秒）・速さは元の弾の LEAD_SPD 倍（12/14）
C.LEAD_CD = 1.2; C.LEAD_SPD = 0.75;
// 糸・仕掛けで足が止まっている間の速さ（このあいだはジャンプもできない）
C.SNARE_SLOW = 0.25;
// 刃で受ける：振っていない間に前からの攻撃を受ける角度（片側）・弾は刃で受けにくい（受けの減りが ×BLADE_GUN）
// はじき：振りはじめ PARRY_T 秒のうちに前から来た斬りは傷なしではじき返し、相手の手を PARRY_STUN 秒止める
C.BLADE_HALF = 0.6; C.BLADE_GUN = 1.6; C.PARRY_T = 0.2; C.PARRY_STUN = 0.8;
// 人の当たり判定：体の形（02-unit.js の BODY・ARM_POSE）に、これだけ余白を足す（2026-12-15 に 0.08→0.03。形を人形に合わせたので余白は小さく）
C.HIT_PAD = 0.03;
const GEAR_PT = { tachi: 3, nobiba: 2, kaeba: 2, hari: 2, tateken: 3, choku: 2, sakuretsu: 3, kyoku: 2, tsuibi: 3, juu: 2, kenjuu: 1, sandan: 2, kikan: 4, tekidan: 3,
  chou: 3, juu2: 4, soku: 2, shield: 1, ryuheki: 2, gaitou: 2, tobiita: 1, toumei: 4, ito: 1, omori: 2, shunii: 3, hyoushiki: 1, shikake: 2 };
for (const k in GEAR_PT) GEARS[k].pt = GEAR_PT[k];
const gearPt = g => g ? GEARS[g].pt || 0 : 0;
// ギアの重さ（kg）。手に持っている（起動している）ギアだけを数え、合計が WT_FREE をこえた分だけ
// 足の速さ ×(1−WT_SPD×こえた分)・跳ぶ力 ×(1−WT_JUMP×…)・ステップの距離 ×(1−WT_DASH×…) が下がる（下限 WT_MIN）
const GEAR_WT = { tachi: 4, nobiba: 0.5, kaeba: 0.5, hari: 1, tateken: 7, choku: 1, sakuretsu: 1.5, kyoku: 1, tsuibi: 1, juu: 4, kenjuu: 1.5, sandan: 4.5, kikan: 12, tekidan: 6,
  chou: 6, juu2: 10, soku: 4, shield: 0.5, ryuheki: 1, gaitou: 1.5, tobiita: 0.5, toumei: 0.5, ito: 1, omori: 0.5, shunii: 0.5, hyoushiki: 0.5, shikake: 1.5 };
for (const k in GEAR_WT) GEARS[k].wt = GEAR_WT[k];
C.CURVE_JL = 1.1; C.CURVE_JZ = 0.6;   // 曲射弾のばらけ（軌道から横・上下に最大何m。先頭の1発は軌道どおり）
C.WT_FREE = 4.5; C.WT_SPD = 0.028; C.WT_JUMP = 0.015; C.WT_DASH = 0.025; C.WT_MIN = 0.6;   // 機関砲＋障壁（12.5kg）で足×0.78
const gearWt = g => g ? GEARS[g].wt || 0 : 0;
const fmtKg = w => (Math.round(w * 10) / 10) + 'kg';
const loadCost = L => [...L.m, ...L.s].reduce((a, g) => a + gearPt(g), 0);
// 全員が持つ基本装備（コストなし・外せない）
const BASIC_GEAR = [
  { id: 'radar', nm: 'レーダー', d: `味方から${C.RADAR}mの範囲にいる戦闘体の位置を、作戦図にひし形で映す。高さはわからない。隠れ外套を着た相手は映らない。` },
  { id: 'hop', nm: 'ジャンプ', d: `だれでも最初から跳べる（スペース）。地面から1段だけで、空中ではもう跳べない。低い屋根やコンテナの上に乗れる。` },
  { id: 'bail', nm: '緊急離脱', d: `戦闘体がこわれると自動で働き、本部へ帰る。自分から使うこともできるが、${C.BAIL_LOCK}m以内に敵がいる・${C.BAIL_CALM}秒以内に傷を受けたか攻撃した・敵に姿を見られている、のどれかだとできない。` },
];
const GEAR_GROUPS = [
  ['近接', '斬りこむ人の刃'], ['射撃', '弾をつくって撃つ'], ['銃', '持って撃つ'], ['狙撃', '遠くから撃つ'], ['防御', '身を守る'], ['補助', '動く・隠れる・しかける'],
];
const GEAR_ORDER = ['tachi','nobiba','kaeba','hari','tateken','choku','sakuretsu','kyoku','tsuibi','juu','kenjuu','sandan','kikan','tekidan','chou','juu2','soku','shield','ryuheki','gaitou','tobiita','toumei','ito','omori','shunii','hyoushiki','shikake'];

// 弾をつくるギアの「威力・弾速・射程」の割り振り
const PRESETS = [
  { nm: '標準', d: 1.00, s: 1.00, r: 1.00 },
  { nm: '威力', d: 1.45, s: 0.80, r: 0.75 },
  { nm: '弾速', d: 0.80, s: 1.60, r: 1.00 },
  { nm: '射程', d: 0.85, s: 0.95, r: 1.55 },
];
// 弾の分割（T）：弾をk個に割る。数はk倍、1つの威力は割った数だけ減ってちょうど1/k（合計は同じ）。散らばりは広がり、爆ぜる範囲はせまく
const SPLITS = [1, 2, 3, 4];
const splitDmg = k => 1 / k;

// ===== 役割（初期の装備）=====
// エーテルの量は全員同じ（2026-12-21 ユーザー「すべてのキャラのエーテルの量を同じに」。前は役割ごとの幅 tr から試合ごとにくじ：アタッカー85〜110・砲手125〜155 など）
const TR_ALL = 115;
const ROLES = {
  attacker: { nm: 'アタッカー', m: ['tachi','hari',null,null],     s: ['shield','tobiita','gaitou','nobiba'], ai: 'melee',
              d: '刀で斬りこむ近接役。跳板で一気に間合いをつめ、伸刃で離れた敵も斬る。' },
  shooter:  { nm: 'シューター', m: ['choku','kyoku','sakuretsu',null], s: ['shield','tsuibi','gaitou','hyoushiki'], ai: 'mid',
              d: '弾をつくって撃ち分ける中距離役。曲射と追尾で物かげも狙え、標識弾で隠れた敵をあぶり出す。' },
  gunner:   { nm: 'ガンナー',   m: ['juu','kenjuu','ryuheki',null], s: ['shield','omori','gaitou','sakuretsu'], ai: 'gun',
              d: '銃で連射する中距離役。重り弾で相手の足を止める。' },
  sniper:   { nm: 'スナイパー', m: ['chou','juu2','soku',null],      s: ['gaitou','shield','tobiita',null],  ai: 'snipe',
              d: '外套で隠れて遠くから撃つ。撃つと位置がばれやすい。' },
  allround: { nm: '万能手',     m: ['tachi','choku',null,null],     s: ['shield','tsuibi','gaitou','tobiita'], ai: 'all',
              d: '刀と弾の両方を使う。距離を選ばない。' },
  stealth:  { nm: '奇襲手',     m: ['hari','tachi',null,null],      s: ['toumei','shield','gaitou','shunii'], ai: 'stealth',
              d: '透明化と瞬移で近づき、変形刃でしとめる。' },
  heavy:    { nm: '砲手',       m: ['kikan','tekidan',null,null],   s: ['shield','ryuheki','gaitou',null],   ai: 'heavy',
              d: '機関砲で押しこみ、擲弾銃で壁の向こうを焼く。足はおそい。' },
  trapper:  { nm: '罠師',       m: ['kenjuu','sandan',null,null],   s: ['shikake','shield','gaitou','ito'],  ai: 'trap',
              d: '通り道に仕掛けと糸を置いて待つ。近づかれたら散弾銃。' },
};
const ROLE_ORDER = ['attacker','shooter','gunner','sniper','allround','stealth','heavy','trapper'];
const COMPS = [
  ['attacker','shooter','sniper'], ['attacker','attacker','shooter'], ['allround','gunner','sniper'],
  ['stealth','attacker','shooter'], ['shooter','gunner','sniper'], ['allround','attacker','gunner'],
  ['attacker','stealth','sniper'], ['allround','shooter','sniper'],
  ['heavy','attacker','sniper'], ['trapper','attacker','shooter'], ['stealth','heavy','allround'], ['trapper','gunner','sniper'],
];

const TOD_JP = { day: '昼', dusk: '夕方', night: '夜' };
const WEATHER_JP = { clear: '晴', rain: '雨', snow: '雪' };
