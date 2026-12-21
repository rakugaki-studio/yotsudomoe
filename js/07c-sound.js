'use strict';
// ===== 音：すべて Web Audio でその場で作る（音のファイルも、既存作品の音も使わない） =====
// 効果音は場所つき：聞き手（カメラが追う隊員）からの距離で小さく、左右に振り、遠いほど・壁の向こうほどこもる。
// 環境音（風・雨・虫・施設の空調）と、試合の盛り上がりで変わる BGM。設定は「音」の欄（全体・効果音・BGM・環境音）。
const SND_KEY = 'yotsudomoe_snd';
const SND = { ctx: null, vol: { all: 0.8, sfx: 1, bgm: 0.45, amb: 0.6 }, mute: false, voiceOn: true, voiceName: '', hold: false, voices: 0, last: {}, mode: '', steps: new Map(), whiz: new WeakSet() };
try { const o = JSON.parse(localStorage.getItem(SND_KEY) || '{}'); Object.assign(SND.vol, o.vol || {}); SND.mute = !!o.mute; if (o.voice === false) SND.voiceOn = false; SND.voiceName = typeof o.vname === 'string' ? o.vname : ''; } catch (e) { SND.voiceName = ''; }
function sndSave() { try { localStorage.setItem(SND_KEY, JSON.stringify({ vol: SND.vol, mute: SND.mute, voice: SND.voiceOn, vname: SND.voiceName })); } catch (e) {} }

// ---- 音の部品（out の context で作るので、確認用の OfflineAudioContext でも同じ音になる）----
const sRnd = (a, b) => a + Math.random() * (b - a);
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
let SND_NOISE = null;
function noiseBuf(ctx) {
  if (SND_NOISE) return SND_NOISE;
  const n = 44100 * 2, b = ctx.createBuffer(1, n, 44100), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return (SND_NOISE = b);
}
// 0 → peak（a 秒）→ 消える（d 秒）の音量の山
function envG(o, t, a, peak, d) {
  const g = o.context.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  g.connect(o); return g;
}
function tone(o, type, f0, f1, t, dur, peak, a = 0.004) {
  const s = o.context.createOscillator(); s.type = type;
  s.frequency.setValueAtTime(f0, t);
  if (f1 && f1 !== f0) s.frequency.exponentialRampToValueAtTime(f1, t + a + dur);
  s.connect(envG(o, t, a, peak, dur)); s.start(t); s.stop(t + a + dur + 0.05);
  return s;
}
function nz(o, t, dur, peak, ft, f0, f1, q = 1, a = 0.003) {
  const ctx = o.context, s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx);
  const f = ctx.createBiquadFilter(); f.type = ft; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + a + dur);
  s.connect(f); f.connect(envG(o, t, a, peak, dur));
  s.start(t, Math.random() * 1.6); s.stop(t + a + dur + 0.05);
  return s;
}

// ---- 効果音の一覧。戻り値はだいたいの長さ（秒）----
const SFX = {
  // 弾をつくるギア：立方体がほどけて飛び出す。空気を押し出す太い音＋ガラスのきらめき
  shoot(o, t, p) {
    const curve = p.sub === 'curve', home = p.sub === 'homing', big = p.gid === 'sakuretsu';
    nz(o, t, 0.2, 0.75, 'bandpass', 900, curve ? 2600 : 5200, 1.1, 0.012);        // 押し出す風
    nz(o, t, 0.07, 0.45, 'lowpass', 1800, 400, 0.7);                              // 胴の厚み
    tone(o, 'sine', big ? 170 : 230, big ? 55 : 75, t, 0.14, 0.5);                // 低いドン
    tone(o, 'triangle', big ? 300 : 460, big ? 110 : 170, t, 0.1, 0.24);
    for (let i = 0; i < 3; i++) tone(o, 'sine', 1650 + i * 560 + sRnd(-90, 90), curve ? 1100 + i * 300 : 2500 + i * 520, t + i * 0.028, 0.16, 0.08);
    if (home) tone(o, 'sine', 900, 1500, t + 0.05, 0.22, 0.05);
    if (p.lead) tone(o, 'sine', 160, 120, t, 0.18, 0.2);
    return 0.4;
  },
  // 銃：エネルギーの弾。はじける破裂（広い帯の雑音）＋胸にくる低い音＋電気の短い音＋短い残り
  gun(o, t, p) {
    const g = p.gid;
    if (g === 'sandan') {
      nz(o, t, 0.26, 0.85, 'lowpass', 4200, 450, 0.7);
      nz(o, t, 0.06, 0.45, 'highpass', 2500, 2500);
      tone(o, 'sine', 130, 40, t, 0.24, 0.7);
      nz(o, t + 0.04, 0.5, 0.16, 'lowpass', 1200, 250, 0.6, 0.02);
      return 0.6;
    }
    const kk = g === 'kikan', hi = g === 'kenjuu' ? 1500 : kk ? 640 : 980;
    nz(o, t, kk ? 0.05 : 0.06, 0.62, 'lowpass', 7000, 900, 0.6);                   // はじける音の厚み
    nz(o, t, 0.03, 0.4, 'highpass', 2600, 2600);
    tone(o, 'square', hi, hi * 0.12, t, kk ? 0.05 : 0.065, 0.13);                  // 電気の音
    tone(o, 'sine', kk ? 120 : 165, 42, t, kk ? 0.09 : 0.12, kk ? 0.5 : 0.55);       // 胸にくる低い音
    if (!kk || Math.random() < 0.35) nz(o, t + 0.03, 0.22, 0.12, 'lowpass', 1400, 260, 0.6, 0.01);   // 街に返る短い残り
    return 0.35;
  },
  // 長銃：鋭い破裂・太い衝撃・街に長く響く余韻
  snipe(o, t) {
    nz(o, t, 0.05, 0.7, 'highpass', 2600, 2600);
    nz(o, t, 0.25, 0.75, 'lowpass', 5000, 260, 0.6);
    tone(o, 'sine', 2300, 280, t, 0.09, 0.16);
    tone(o, 'sine', 92, 30, t, 0.6, 0.7);
    nz(o, t + 0.03, 1.5, 0.26, 'lowpass', 1100, 220, 0.6, 0.03);
    return 1.7;
  },
  // 重銃：腹にひびく低い音と、長い地鳴りの余韻
  heavy(o, t) {
    nz(o, t, 0.06, 0.95, 'highpass', 1800, 1800);
    nz(o, t, 0.35, 0.8, 'lowpass', 4200, 180, 0.6);
    tone(o, 'sine', 72, 24, t, 1.1, 0.75);
    tone(o, 'sawtooth', 160, 45, t, 0.3, 0.16);
    nz(o, t + 0.05, 1.8, 0.36, 'lowpass', 900, 140, 0.5, 0.03);
    return 2.0;
  },
  // 速銃：光線。高くて細い音に、うすい胴
  laser(o, t) {
    nz(o, t, 0.035, 0.55, 'highpass', 3200, 3200);
    tone(o, 'sawtooth', 3200, 520, t, 0.11, 0.12);
    tone(o, 'sine', 1600, 300, t, 0.14, 0.2);
    tone(o, 'sine', 140, 50, t, 0.12, 0.3);
    nz(o, t + 0.02, 0.4, 0.1, 'bandpass', 2400, 900, 0.8, 0.01);
    return 0.5;
  },
  // 擲弾銃：ポンと打ち出す
  lob(o, t) {
    tone(o, 'sine', 280, 110, t, 0.12, 0.6);
    nz(o, t, 0.12, 0.35, 'lowpass', 700, 300);
    return 0.25;
  },
  // 刃をふる：一気に上がる風切り＋「シャン」と高く鳴る刃（倍音を少しずつずらす）
  slash(o, t, p) {
    const g = p.gid, fast = g === 'hari', heavy = g === 'tateken';
    nz(o, t, fast ? 0.13 : 0.2, 1.15, 'bandpass', fast ? 1100 : heavy ? 450 : 650, fast ? 6500 : heavy ? 3000 : 5200, 1.4, 0.03);
    nz(o, t + 0.02, 0.28, 0.16, 'highpass', 7000, 9000, 0.7, 0.02);                 // 光のきらめき
    const k = sRnd(0.97, 1.03);
    for (const [f, a, d] of [[3150, 0.07, 0.32], [4720, 0.05, 0.26], [6260, 0.035, 0.22], [8090, 0.02, 0.18]]) tone(o, 'sine', f * k, f * k * 1.004, t + 0.035, d, a);
    if (heavy) tone(o, 'sine', 150, 70, t + 0.05, 0.12, 0.25);
    return 0.45;
  },
  // 伸刃：大きく伸びて薙ぐ。太い風切りと長い光の鳴り
  bigslash(o, t) {
    nz(o, t, 0.46, 1.25, 'bandpass', 320, 6800, 1.6, 0.06);
    nz(o, t + 0.05, 0.6, 0.18, 'highpass', 6500, 9500, 0.7, 0.04);
    tone(o, 'sine', 2400, 2600, t + 0.05, 0.7, 0.1);
    tone(o, 'sine', 3600, 3900, t + 0.05, 0.6, 0.06);
    tone(o, 'sine', 110, 55, t + 0.08, 0.3, 0.35);
    return 0.9;
  },
  // 体に当たる：ドスッという衝撃＋ザシュッ＋戦闘体からエーテルが散る、シュワッという音
  hit(o, t, p) {
    tone(o, 'sine', 125, 45, t, 0.13, 0.62);
    nz(o, t, 0.06, 0.55, 'lowpass', 2600, 600, 0.7);
    nz(o, t, 0.1, 0.5, 'bandpass', 1900, 900, 0.8);
    nz(o, t + 0.02, 0.4, 0.13, 'highpass', 6000, 8500, 0.7, 0.03);                   // もやが漏れる音
    return 0.5;
  },
  // 障壁で止める：ガラスのような高い響き（倍音をずらす）と、受けとめる重い音
  shhit(o, t, p) {
    if (p && (p.blade || p.parry)) return SFX.clang(o, t, p);
    const k = sRnd(0.94, 1.06);
    for (const [f, a] of [[1480, 0.16], [2210, 0.12], [3330, 0.085], [4710, 0.05]]) tone(o, 'sine', f * k, f * k * 0.995, t, 0.45, a);
    nz(o, t, 0.04, 0.3, 'highpass', 6000, 6000);
    tone(o, 'sine', 150, 60, t, 0.12, 0.42);
    nz(o, t, 0.08, 0.3, 'bandpass', 2400, 1200, 0.9);
    return 0.6;
  },
  // 刃で受ける・はじく：金属が打ち合う「キィン」。ずれた倍音が1秒ほど鳴りつづける
  clang(o, t, p) {
    const f = sRnd(380, 450), big = p && p.parry;
    nz(o, t, 0.03, 0.7, 'highpass', 3000, 3000);
    nz(o, t, 0.07, 0.45, 'bandpass', 2600, 1400, 1);
    for (const [r, a, d] of [[1, 0.2, 0.9], [2.32, 0.13, 0.8], [4.25, 0.09, 0.6], [6.63, 0.055, 0.45], [9.38, 0.03, 0.3]]) tone(o, 'sine', f * r, f * r * 0.998, t, d * (big ? 1.25 : 1), a * (big ? 1.2 : 1), 0.002);
    tone(o, 'sine', 140, 60, t, 0.1, 0.35);
    return big ? 1.3 : 1.0;
  },
  // 障壁が割れる
  shbreak(o, t) {
    for (let i = 0; i < 9; i++) tone(o, 'sine', sRnd(1800, 6200), null, t + sRnd(0, 0.14), sRnd(0.05, 0.12), 0.1);
    nz(o, t, 0.35, 0.5, 'highpass', 3000, 1500);
    tone(o, 'triangle', 620, 150, t, 0.2, 0.3);
    return 0.6;
  },
  // 手足を落とされる：重い斬撃＋漏れ出す音
  limb(o, t) {
    nz(o, t, 0.18, 0.85, 'bandpass', 950, 500, 0.9);
    tone(o, 'sine', 230, 70, t, 0.2, 0.6);
    nz(o, t + 0.08, 1.2, 0.12, 'highpass', 4500, 6500, 1, 0.12);
    return 1.4;
  },
  // 緊急離脱：体が光へしぼむ吸いこみ（0.2秒）→ ドンと打ち上がる → 光の筋が高く遠ざかる
  bail(o, t) {
    nz(o, t, 0.02, 0.5, 'bandpass', 300, 4200, 1.6, 0.2);                           // 吸いこみ（だんだん大きく）
    tone(o, 'sine', 220, 900, t, 0.02, 0.18, 0.2);
    const t1 = t + 0.21;
    tone(o, 'sine', 115, 32, t1, 0.55, 0.85);                                        // 打ち上げの衝撃
    nz(o, t1, 0.45, 0.6, 'lowpass', 4500, 200, 0.6);
    nz(o, t1, 0.05, 0.4, 'highpass', 3000, 3000);
    tone(o, 'sine', 420, 2600, t1 + 0.02, 0.9, 0.16, 0.03);                          // 遠ざかる光の筋
    tone(o, 'triangle', 840, 5200, t1 + 0.02, 0.85, 0.05, 0.03);
    nz(o, t1 + 0.02, 1.1, 0.22, 'bandpass', 1500, 7000, 2, 0.05);
    return 1.9;
  },
  // 開始の転送：0.55秒かけて高くなるきらめきと風 → 現れる瞬間に、やわらかい「ドン」と2音の澄んだ鳴り
  warp(o, t) {
    nz(o, t, 0.5, 0.32, 'bandpass', 700, 5200, 2.2, 0.45);
    tone(o, 'sine', 380, 1500, t, 0.08, 0.1, 0.48);
    for (let i = 0; i < 6; i++) tone(o, 'sine', 2200 + i * 380 + sRnd(-60, 60), null, t + 0.08 * i, 0.06, 0.035);
    const t1 = t + 0.55;
    tone(o, 'sine', 170, 90, t1, 0.25, 0.5, 0.004);
    nz(o, t1, 0.18, 0.35, 'lowpass', 3000, 600, 0.7);
    tone(o, 'sine', 1568, null, t1 + 0.01, 0.7, 0.07); tone(o, 'sine', 2349, null, t1 + 0.06, 0.8, 0.05);
    nz(o, t1 + 0.02, 0.6, 0.08, 'highpass', 6000, 9000, 0.7, 0.05);
    return 1.5;
  },
  teleOut(o, t) { tone(o, 'sine', 480, 2700, t, 0.12, 0.32); nz(o, t, 0.1, 0.25, 'highpass', 3000, 7000); return 0.25; },
  teleIn(o, t) { tone(o, 'sine', 2700, 480, t, 0.15, 0.28); tone(o, 'sine', 120, 50, t + 0.08, 0.15, 0.35); return 0.3; },
  // 隆壁：地面からせり上がる
  wall(o, t) {
    tone(o, 'sine', 55, 95, t, 0.5, 0.65, 0.04);
    nz(o, t, 0.55, 0.45, 'lowpass', 300, 900, 0.7, 0.05);
    tone(o, 'square', 880, null, t + 0.45, 0.05, 0.04);
    return 0.7;
  },
  trap(o, t) { tone(o, 'square', 2100, null, t, 0.025, 0.12); tone(o, 'sine', 900, null, t + 0.06, 0.05, 0.1); return 0.15; },
  // 糸：点を打つ小さな音／張れたときのはじく音（ピンと張った弦）
  wpin(o, t, p) {
    tone(o, 'triangle', 1500, 1300, t, 0.04, 0.12); nz(o, t, 0.03, 0.12, 'highpass', 4000, 4000);
    if (p && p.set) { tone(o, 'sine', 740, 735, t + 0.03, 0.5, 0.16, 0.002); tone(o, 'sine', 1480, 1470, t + 0.03, 0.3, 0.06, 0.002); }
    return p && p.set ? 0.6 : 0.1;
  },
  // 糸が切れる：張った弦がはじけて、高い音が落ちる
  wcut(o, t) {
    nz(o, t, 0.04, 0.4, 'highpass', 3000, 3000);
    tone(o, 'sawtooth', 1900, 300, t, 0.18, 0.09, 0.002);
    tone(o, 'sine', 950, 420, t, 0.25, 0.14, 0.002);
    return 0.3;
  },
  // 跳板・推進：はずむ板
  pad(o, t) {
    tone(o, 'sine', 160, 560, t, 0.16, 0.5);
    tone(o, 'triangle', 320, 1100, t, 0.12, 0.13);
    nz(o, t, 0.08, 0.2, 'bandpass', 2000, 3500);
    return 0.25;
  },
  hop(o, t) { nz(o, t, 0.15, 0.5, 'bandpass', 600, 1900, 1.2, 0.02); tone(o, 'sine', 300, 720, t, 0.1, 0.16); return 0.2; },
  jump(o, t) { nz(o, t, 0.05, 0.45, 'lowpass', 800, 500); nz(o, t + 0.02, 0.14, 0.35, 'bandpass', 500, 1500, 1.2, 0.02); return 0.2; },
  land(o, t) { tone(o, 'sine', 110, 45, t, 0.15, 0.55); nz(o, t, 0.12, 0.38, 'lowpass', 650, 300); return 0.25; },
  // 弾が壁や地面に当たる
  spark(o, t) { nz(o, t, 0.05, 0.36, 'highpass', 3600, 3600); nz(o, t, 0.06, 0.25, 'lowpass', 2200, 600, 0.7); tone(o, 'sine', 2400 * sRnd(0.85, 1.15), 1700, t, 0.05, 0.07); return 0.15; },
  // 爆発：腹にくる低い衝撃＋広い帯の破裂＋はじける音＋長く転がる余韻
  blast(o, t, p) {
    const k = Math.min(1.4, (p.r || 5) / 5);
    tone(o, 'sine', 64, 24, t, 1.1 * k, 0.85);
    nz(o, t, 0.25, 0.7, 'lowpass', 6000, 900, 0.6, 0.003);
    nz(o, t, 1.4 * k, 0.6, 'lowpass', 2600, 120, 0.6, 0.004);
    for (let i = 0; i < 8; i++) nz(o, t + sRnd(0.03, 0.6), 0.03, 0.14, 'highpass', 2500, 2500);
    nz(o, t + 0.1, 2.0 * k, 0.2, 'lowpass', 500, 90, 0.5, 0.2);
    return 2.2 * k;
  },
  // 建物がくずれる：長い地鳴り
  collapse(o, t) {
    nz(o, t, 2.8, 0.9, 'lowpass', 320, 140, 0.6, 0.35);
    tone(o, 'sine', 48, 34, t, 2.5, 0.55, 0.3);
    for (let i = 0; i < 6; i++) nz(o, t + sRnd(0, 1.6), 0.4, 0.28, 'bandpass', sRnd(700, 2000), 400, 0.8);
    return 3.2;
  },
  // 重り弾：重い金属がくっつく
  lead(o, t) {
    tone(o, 'sine', 180, null, t, 0.5, 0.5); tone(o, 'sine', 473, null, t, 0.35, 0.2); tone(o, 'sine', 917, null, t, 0.22, 0.1);
    nz(o, t, 0.05, 0.3, 'lowpass', 1500, 1500);
    return 0.6;
  },
  // 停電：バチンと切れて、機械が止まっていく
  power(o, t) {
    nz(o, t, 0.1, 0.9, 'bandpass', 1500, 900, 0.7);
    tone(o, 'sawtooth', 120, 25, t + 0.05, 1.3, 0.16);
    tone(o, 'sine', 240, 50, t + 0.05, 1.1, 0.12);
    return 1.6;
  },
  // 弾がすぐそばをかすめる
  whiz(o, t) { nz(o, t, 0.16, 1.4, 'bandpass', 4200, 1400, 3, 0.03); tone(o, 'sine', 2600, 1300, t + 0.02, 0.12, 0.05); return 0.25; },
  // 足音（地面・床・雪・雨でちがう）：かかとの低い「ドッ」と、つま先のこすれ。走ると強く（p.k 0 歩き〜1 全力）
  step(o, t, p) {
    const k = p.k ?? 0.5, a = 0.75 + 0.55 * k, toe = t + 0.035 + 0.03 * (1 - k);
    if (p.floor === 'mall') {   // かたい床：はっきりした「コツ」と床の鳴り
      tone(o, 'sine', 150, 85, t, 0.06, 0.42 * a, 0.002); nz(o, t, 0.03, 0.5 * a, 'bandpass', 2600, 1900, 1.3, 0.001);
      nz(o, toe, 0.025, 0.2 * a, 'highpass', 3500, 3500);
    } else if (p.floor === 'snow') { nz(o, t, 0.11, 0.5 * a, 'bandpass', 2400, 1100, 0.9, 0.01); tone(o, 'sine', 90, 55, t, 0.07, 0.25 * a); }   // 雪をふむ
    else if (p.floor === 'water') { nz(o, t, 0.16, 0.55 * a, 'bandpass', 900, 1600, 0.8, 0.01); nz(o, t, 0.1, 0.3 * a, 'lowpass', 380, 300); tone(o, 'sine', 420, 180, t + 0.02, 0.07, 0.1 * a); }   // 水をはねる
    else if (p.floor === 'wet') { tone(o, 'sine', 100, 55, t, 0.06, 0.45 * a, 0.002); nz(o, t, 0.08, 0.38 * a, 'bandpass', 1900, 2600, 1.1); nz(o, toe, 0.05, 0.2 * a, 'bandpass', 3200, 2600, 1.2); }
    else {   // 地面（アスファルト）
      tone(o, 'sine', 105, 52, t, 0.07, 0.5 * a, 0.002); nz(o, t, 0.05, 0.5 * a, 'lowpass', sRnd(1100, 1500), 450, 0.7, 0.001);
      nz(o, toe, 0.04, 0.2 * a, 'bandpass', sRnd(2600, 3400), 2400, 1.1);
    }
    return 0.2;
  },  // ギアの起動（自分のときだけ鳴る）：短い2音のチャイム
  gearOn(o, t, p) {
    const k = p.kind === 'shield' ? 0.75 : p.kind === 'melee' ? 1.12 : 1;
    nz(o, t, 0.025, 0.12, 'highpass', 4500, 4500);
    tone(o, 'sine', 1320 * k, null, t, 0.07, 0.15);
    tone(o, 'sine', 1980 * k, null, t + 0.055, 0.14, 0.15);
    if (p.kind === 'melee') nz(o, t + 0.04, 0.28, 0.05, 'bandpass', 3000, 5200, 4, 0.06);
    if (p.kind === 'shield') { tone(o, 'sine', 880, null, t + 0.05, 0.35, 0.05, 0.08); tone(o, 'sine', 1318, null, t + 0.05, 0.35, 0.035, 0.08); }
    return 0.4;
  },
  gearOff(o, t) { tone(o, 'sine', 1320, 820, t, 0.09, 0.1); return 0.15; },
  // スコープをのぞく／はなす：金具のカチッと、レンズの小さなうなり
  scopeIn(o, t) { nz(o, t, 0.02, 0.4, 'bandpass', 3200, 3200, 2); tone(o, 'square', 2400, null, t, 0.012, 0.05); tone(o, 'sine', 600, 900, t + 0.02, 0.14, 0.06); return 0.25; },
  scopeOut(o, t) { nz(o, t, 0.02, 0.3, 'bandpass', 2600, 2600, 2); tone(o, 'sine', 900, 600, t + 0.01, 0.1, 0.04); return 0.2; },
};
// 同じ音を続けて鳴らす最短の間（秒）と、聞こえる距離（m）
const SFX_GAP = { gun: 0.028, spark: 0.025, hit: 0.03, step: 0, shoot: 0.04, whiz: 0.08, shhit: 0.04 };
const SFX_RANGE = { shoot: 150, gun: 200, snipe: 460, heavy: 560, laser: 260, lob: 150, blast: 460, collapse: 600, bail: 360, power: 500, wall: 140,
  slash: 90, bigslash: 120, hit: 110, shhit: 120, clang: 130, shbreak: 130, limb: 140, spark: 60, step: 46, jump: 40, hop: 60, land: 50, pad: 80, whiz: 12, lead: 90 };

// ---- 聞き手と、場所による聞こえ方 ----
function sndMe() { return typeof R !== 'undefined' && R.follow && S ? R.follow : null; }
function sndListener() {
  const f = sndMe();
  if (f) return { x: f.x, y: f.y, z: (f.z || 0) + 1.5, yaw: R.yaw || 0 };
  return { x: R.cam.x, y: R.cam.y, z: 2, yaw: R.yaw || 0 };
}
function sndSpot(x, y, z, range) {
  if (x === undefined || x === null) return { g: 1, pan: 0, lp: 20000, wet: 0.12 };
  const L = sndListener(), dx = x - L.x, dy = y - L.y, dz = (z || 0) - L.z, d = Math.hypot(dx, dy, dz * 0.6);
  if (d > range) return null;
  let g = 1 / (1 + Math.pow(d / 14, 1.35));
  g *= Math.min(1, (range - d) / (range * 0.3));
  const rel = Math.atan2(dy, dx) - L.yaw;
  const pan = Math.max(-1, Math.min(1, Math.sin(rel) * Math.min(1, d / 5))) * 0.85;
  let lp = Math.max(700, 20000 * Math.exp(-d / 120));
  if (Math.cos(rel) < 0 && d > 3) lp *= 0.65;   // うしろの音は少しこもる
  if (d > 6 && typeof rayFree === 'function' && !rayFree(L.x, L.y, x, y, L.z, (z || 0) + 0.5)) { g *= 0.55; lp = Math.min(lp, 1500); }   // 建物の向こう
  const indoor = typeof inMall === 'function' && M && M.mall && inMall(L.x, L.y);
  const wet = (indoor ? 0.32 : 0.14) + Math.min(0.45, d / 220);
  return { g, pan, lp, wet };
}

// ---- 鳴らす ----
function sndOk() { return SND.ctx && SND.ctx.state === 'running' && !SND.mute && !SND.hold && S && !S.sim; }
function sndVoice(sp) {
  const ctx = SND.ctx, g = ctx.createGain(); g.gain.value = sp.g;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = sp.lp; lp.Q.value = 0.4;
  g.connect(lp);
  let last = lp, pn = null;
  if (ctx.createStereoPanner) { pn = ctx.createStereoPanner(); pn.pan.value = sp.pan; lp.connect(pn); last = pn; }
  last.connect(SND.sfx);
  const ws = ctx.createGain(); ws.gain.value = sp.wet; last.connect(ws); ws.connect(SND.rev);
  return { in: g, nodes: [g, lp, pn, ws] };
}
// 同時に鳴らす音の数。いっぱいのときは、いま鳴っている中でいちばん小さい音をすっと消して、大きい（近い）音をゆずる。
//  前は「数が多いときは小さい音を鳴らさない」だけで、鳴り終わってからも 0.8 秒数えていたため、撃ち合いでは
//  足音と連射が枠を埋め、近くの爆発や命中の音まで半分ほど捨てていた（＝途中で音が鳴らなくなる）。
const VOICE_CAP = 36, VOICE_PER = { step: 8, gun: 12, spark: 6, whiz: 3, hit: 8, shhit: 6 };
SND.act = [];
function voiceFree(v) { for (const n of v.nodes) if (n) try { n.disconnect(); } catch (e) {} }
function voiceKill(v, now) { try { v.in.gain.cancelScheduledValues(now); v.in.gain.setTargetAtTime(0, now, 0.012); } catch (e) {} setTimeout(() => voiceFree(v), 120); }
function voiceSweep(now) {   // 鳴り終わった音をはずす（毎コマ）
  const A = SND.act; let j = 0;
  for (const v of A) { if (v.end > now) A[j++] = v; else voiceFree(v); }
  A.length = j; SND.voices = j;
}
function sndPlay(name, x, y, z, p) {
  p = p || {};
  const def = SFX[name]; if (!def) return;
  const now = SND.ctx.currentTime, key = name + (p.gid || '');
  if (now - (SND.last[key] ?? -9) < (SFX_GAP[name] ?? 0.02)) return;
  const sp = sndSpot(x, y, z, SFX_RANGE[name] || 110);
  if (!sp) return;
  if (p.vol) sp.g *= p.vol;
  if (sp.g < 0.012) return;
  voiceSweep(now);
  const A = SND.act, per = VOICE_PER[name];
  const same = per ? A.filter(v => v.name === name) : null;
  const pool = same && same.length >= per ? same : A.length >= VOICE_CAP ? A : null;
  if (pool) {   // いっぱい：いちばん小さい音より大きければ、それを消して鳴らす
    let q = null; for (const v of pool) if (!q || v.g < q.g) q = v;
    if (!q || q.g >= sp.g) { SND.drop = (SND.drop || 0) + 1; return; }
    A.splice(A.indexOf(q), 1); voiceKill(q, now);
  }
  SND.last[key] = now; SND.count = (SND.count || 0) + 1; (SND.by = SND.by || {})[name] = (SND.by[name] || 0) + 1;
  const v = sndVoice(sp);
  let dur = 0.5;
  try { dur = def(v.in, now + 0.004, p) || 0.5; } catch (e) { voiceFree(v); return; }   // こけても数え残りを作らない
  v.name = name; v.g = sp.g; v.end = now + 0.004 + dur + 0.2;
  A.push(v); SND.voices = A.length; SND.peak = Math.max(SND.peak || 0, A.length);
}
// 試合の演出（addFx）から呼ばれる
function sndFx(f) {
  if (!sndOk()) return;
  const z = (f.z || 0) + 1.2;
  switch (f.k) {
    case 'muz': {
      const D = GEARS[f.gid]; if (!D) return;
      const nm = D.type === 'shoot' ? 'shoot' : D.type === 'snipe' ? (f.gid === 'juu2' ? 'heavy' : D.hitscan ? 'laser' : 'snipe') : D.sub === 'lob' ? 'lob' : 'gun';
      return sndPlay(nm, f.x, f.y, z, { gid: f.gid, sub: D.sub, lead: f.lead });
    }
    case 'slash': return sndPlay(f.big ? 'bigslash' : 'slash', f.x, f.y, z, { gid: f.gid });
    case 'shhit': return sndPlay('shhit', f.x, f.y, z, { blade: f.blade, parry: f.parry, gid: f.blade || f.parry ? 'm' : '' });   // 刃で受けたら金属の音
    case 'hit': case 'limb': case 'bail': case 'pad': case 'hop': case 'land': case 'lead': return sndPlay(f.k, f.x, f.y, z);
    case 'tele': return sndPlay(f.arrive ? 'teleIn' : 'teleOut', f.x, f.y, z);
    case 'warp': return sndPlay('warp', f.x, f.y, z, { gid: f.id });   // gid：同時に何人も転送されても、人ごとに鳴らす
    case 'rise': return sndPlay(f.trap ? 'trap' : 'wall', f.x, f.y, 0.5);
    case 'wbreak': sndPlay('shbreak', f.x, f.y, 2); return sndPlay('land', f.x, f.y, 1);
    case 'spark': return sndPlay('spark', f.x, f.y, (f.z || 0) + 1);
    case 'wpin': return sndPlay('wpin', f.x, f.y, f.z || 0, { set: f.set, gid: f.set ? 's' : 'p' });
    case 'wcut': return sndPlay('wcut', f.x, f.y, f.z || 0);
    case 'blast': return sndPlay('blast', f.x, f.y, f.z || 0, { r: f.r });
    case 'collapse': return sndPlay('collapse', f.x + (f.w || 0) / 2, f.y + (f.h || 0) / 2, 4);
    case 'tracer': {   // 速銃の光線が自分のそばを通った
      const L = sndListener();
      if (typeof segDist === 'function' && segDist(L.x, L.y, f.x, f.y, f.x2, f.y2) < 4 && Math.hypot(f.x - L.x, f.y - L.y) > 5) sndPlay('whiz', L.x, L.y, L.z);
      return;
    }
  }
}
// 試合中のそのほかの出来事
function sndEv(name, x, y, z, o) {
  if (S && S.net === 'host' && typeof netEvAll === 'function') netEvAll(['se', name, netRound(x || 0), netRound(y || 0), netRound(z || 0), o && o.far ? 1 : 0]);   // オンライン：参加者でも鳴らす
  if (!sndOk()) return;
  if (name === 'jump') return sndPlay('jump', x, y, z, { vol: o && o.me ? 0.7 : 1 });
  sndPlay(name, x, y, z, o);
}
// ギアの起動・解除（自分か、観戦で追っている隊員のときだけ）
function sndGear(u, g) {
  if (!sndOk() || u !== sndMe()) return;
  if (!g) return sndPlay('gearOff', null);
  const t = GEARS[g].type;
  sndPlay('gearOn', null, null, null, { kind: t === 'melee' ? 'melee' : t === 'shield' ? 'shield' : 'other', vol: 0.8 });
}

// ---- 画面の音（オペレーターの無線・中継のチャイム・時間・開始と終了）----
function uiOut() { return SND.ui; }
const UI_SFX = {
  click(o, t) { tone(o, 'square', 1700, null, t, 0.018, 0.04); tone(o, 'sine', 1150, null, t, 0.03, 0.05); },
  // 無線：短い雑音＋2つの電子音。良い知らせは上がり、悪い知らせは下がる
  op(o, t, kind) {
    const bp = o.context.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 1.2; bp.connect(o);
    nz(bp, t, 0.05, 0.3, 'highpass', 900, 900);
    const [a, b] = kind === 'good' ? [1320, 1760] : kind === 'bad' ? [1180, 880] : kind === 'warn' ? [1400, 1400] : [1250, 1250];
    tone(bp, 'square', a, null, t + 0.04, 0.045, 0.16);
    tone(bp, 'square', b, null, t + 0.11, kind === 'warn' ? 0.045 : 0.07, 0.16);
    if (kind === 'warn') tone(bp, 'square', 1400, null, t + 0.18, 0.045, 0.16);
  },
  // 中継の知らせ（離脱・停電）：2音のチャイム
  banner(o, t) { tone(o, 'triangle', 988, null, t, 0.28, 0.13); tone(o, 'triangle', 1319, null, t + 0.12, 0.45, 0.12); tone(o, 'sine', 1976, null, t + 0.12, 0.3, 0.03); },
  // システムの知らせ：離脱は下がる3音、警告は2回くり返す低めの警報
  sys(o, t, kind) {
    const bp = o.context.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.8; bp.connect(o);
    if (kind === 'warn') for (let i = 0; i < 2; i++) { tone(bp, 'square', 880, 660, t + i * 0.3, 0.16, 0.12); tone(bp, 'square', 660, null, t + i * 0.3 + 0.16, 0.1, 0.1); }
    else { for (const [m, d] of [[83, 0], [79, 0.11], [74, 0.22]]) tone(bp, 'triangle', mtof(m), null, t + d, 0.14, 0.14); nz(bp, t, 0.06, 0.12, 'highpass', 3000, 3000); }
  },
  time(o, t) { for (let i = 0; i < 2; i++) tone(o, 'sine', 880, null, t + i * 0.22, 0.14, 0.14); },
  time3(o, t) { for (let i = 0; i < 3; i++) tone(o, 'sine', 1046, null, t + i * 0.18, 0.12, 0.15); },
  // 試合開始：上がっていく音と和音
  start(o, t) {
    tone(o, 'sine', 300, 1200, t, 0.5, 0.12, 0.3);
    for (const m of [69, 73, 76, 81]) tone(o, 'triangle', mtof(m), null, t + 0.5, 1.1, 0.07, 0.01);
    tone(o, 'sine', 140, 45, t + 0.5, 0.3, 0.4);
  },
  // 試合終了：長いホーン
  end(o, t) {
    const lp = o.context.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.connect(o);
    for (const m of [57, 64, 69]) { tone(lp, 'sawtooth', mtof(m), null, t, 1.5, 0.07, 0.03); tone(lp, 'sawtooth', mtof(m) * 1.004, null, t, 1.5, 0.05, 0.03); }
    tone(o, 'sine', 55, null, t, 1.4, 0.25, 0.03);
  },
};
function sndUi(name, arg) {
  if (!SND.ctx || SND.ctx.state !== 'running' || SND.mute || SND.hold || (S && S.sim)) return;
  const now = SND.ctx.currentTime, key = 'ui' + name;
  if (now - (SND.last[key] ?? -9) < (name === 'op' ? 0.5 : 0.05)) return;
  SND.last[key] = now;
  UI_SFX[name](uiOut(), now + 0.005, arg);
}
function sndOp(kind) { if (kind !== 'end') sndUi('op', kind); }
function sndMatchStart() { sndUi('start'); BGM.step = 0; BGM.next = 0; }
// 声：端末の読み上げで短く知らせる（ゲームの言葉だけ。音の設定の「声」で切れる）
//  端末にある日本語の声から、いちばん人に近いものをえらぶ。Edge の「七海 Online (Natural)」・iPhone/Mac の拡張版・Chrome の「Google 日本語」は自然、
//  Windows に昔から入っている Ayumi/Haruka/Ichiro/Sayaka はいかにも機械の声なので最後にまわす（前は「最初に見つかった日本語の声」＝Chrome では Ayumi だった）。
//  音の設定の「声の種類」で自分でもえらべる（SND.voiceName、保存は yotsudomoe_snd の vname。'' は自動）
function voiceScore(v) {
  const n = v.name || '';
  let s = 0;
  if (/Natural|Neural|Premium|Enhanced|拡張|高品質|Siri/i.test(n)) s += 100;
  else if (/Google/i.test(n)) s += 70;
  else if (!v.localService) s += 50;                                            // Android などのネットの声
  if (/O-?ren|Kyoko|Otoya|Hattori/i.test(n)) s += 30;                           // Apple の声はふつう版でもなめらか
  if (/Microsoft (Ayumi|Haruka|Ichiro|Sayaka)\b|Desktop/i.test(n)) s -= 40;     // Windows の古い声
  if (/七海|Nanami|Kyoko|O-?ren|Google/i.test(n)) s += 5;                       // 同じくらいなら落ち着いた女性の声（オペレーターらしい）
  return s;
}
function jaVoices() {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter(v => /^ja/i.test(v.lang) || /日本語|Japanese/i.test(v.name)).sort((a, b) => voiceScore(b) - voiceScore(a));
}
function pickVoice(localOnly) {
  const vs = jaVoices().filter(v => !localOnly || v.localService);
  return (SND.voiceName && vs.find(v => v.name === SND.voiceName)) || vs[0] || null;
}
// セリフ：sndSay('@キー') でこの表から。r は話す速さのくせ（あせる場面は速め）
//  ユーザーの「ボイスの種類は前のままで」で、セリフは前の1通りずつにもどした（言いかえ・撃破と試合終了の一言はやめた）。
//  言いかえを足すなら t に文を足せば、前回と同じ文をさけてえらぶ
const VOICE_LINES = {
  start: { r: 1.0, t: ['転送、開始します。'] },
  bail: { r: 1.08, t: ['戦闘続行不能。緊急離脱します。'] },
  bailSelf: { r: 1.0, t: ['緊急離脱します。'] },
  low: { r: 1.1, t: ['エーテル残量、わずかです。'] },
  boss: { r: 1.08, t: ['ひとがたの反応です。残響が出ました。'] },   // 画面には「人型」と表示し、読み上げの誤読を防ぐ
  voiceOn: { r: 1.0, t: ['声でお知らせします。'] },
};
const VOICE_LAST = {};
function voiceLine(key) {
  const L = VOICE_LINES[key]; if (!L) return null;
  let i = Math.floor(Math.random() * L.t.length);
  if (L.t.length > 1 && i === VOICE_LAST[key]) i = (i + 1 + Math.floor(Math.random() * (L.t.length - 1))) % L.t.length;   // 前回と同じ文はさける
  VOICE_LAST[key] = i;
  return { text: L.t[i], r: L.r };
}
// 無線の音：話しはじめに送信ボタンの「カチッ」と短い雑音、話し終わりに受信の切れる「ザッ」。人が無線で話している感じを出す
function radioSfx(o, t, end) {
  const bp = o.context.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 0.9; bp.connect(o);
  if (!end) { tone(bp, 'square', 2600, 1800, t, 0.012, 0.07); nz(bp, t + 0.01, 0.09, 0.09, 'bandpass', 2400, 1600, 0.8); }
  else { nz(bp, t, 0.16, 0.11, 'bandpass', 1800, 3200, 0.7, 0.002); tone(bp, 'square', 1500, null, t + 0.02, 0.01, 0.05); }
}
function radioTick(end) {
  if (!SND.ctx || SND.ctx.state !== 'running' || SND.mute || SND.hold || (S && S.sim)) return;
  radioSfx(uiOut(), SND.ctx.currentTime + 0.005, end);
}
// しゃべり方：自然な声は少しだけ速め。人は毎回同じ速さ・高さでは話さないので、ほんの少しゆらす（前の pitch 0.8 は声をこもらせて機械っぽくしていた）
function sayOne(text, v, retry, rk = 1) {
  const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP';
  const jit = () => 1 + (Math.random() * 2 - 1) * 0.035;
  u.rate = Math.max(0.8, Math.min(1.3, (v && voiceScore(v) >= 50 ? 1.04 : 1) * rk * jit()));
  u.pitch = Math.max(0.9, Math.min(1.1, jit())); u.volume = Math.min(1, SND.vol.all * 1.1);
  u.onstart = () => radioTick(false);
  u.onend = () => radioTick(true);
  if (v) u.voice = v;
  // ネットの声（Google・Online）がつながらないときは、端末の中の声で一度だけ言いなおす
  if (retry && v && !v.localService) u.onerror = e => {
    if (e && /interrupted|canceled/.test(e.error)) return;
    const w = pickVoice(true); if (w) try { speechSynthesis.speak(sayOne(text, w, false, rk)); } catch (er) {}
  };
  return u;
}
// text：ふつうの文か '@キー'（VOICE_LINES）。low：ほかの声が鳴っていたら言わない（撃破の確認など、なくてもいい一言）
function sndSay(text, force, low) {
  if (!force && (!SND.voiceOn || SND.mute || SND.hold || (S && S.sim))) return;
  if (!('speechSynthesis' in window)) return;
  let rk = 1;
  if (typeof text === 'string' && text[0] === '@') { const L = voiceLine(text.slice(1)); if (!L) return; text = L.text; rk = L.r; }
  try {
    const ss = speechSynthesis;
    if (low && (ss.speaking || ss.pending)) return;
    if (ss.speaking || ss.pending) ss.cancel();   // Chrome は何も鳴っていないときの cancel の直後の speak を落とすことがある
    if (ss.paused) ss.resume();
    ss.speak(sayOne(text, pickVoice(false), true, rk));
  } catch (e) {}
}
// 声の一覧はあとから届く端末があるので、届いたら設定の選択肢を作りなおす
function voiceLabel(v) {
  let n = v.name.replace(/^Microsoft\s+/, '').replace(/\s*-\s*Japanese.*$/i, '').replace(/\s*Online\s*\(Natural\)/i, '（自然）').replace(/\s*\((Enhanced|Premium)\)/i, '（高品質）');
  return n + (v.localService ? '' : '・ネット');
}
function fillVoiceSel(sel) {
  const vs = jaVoices(), cur = SND.voiceName;
  sel.innerHTML = '<option value="">自動（いちばん自然な声）</option>' + vs.map(v => `<option value="${v.name.replace(/"/g, '&quot;')}">${voiceLabel(v)}</option>`).join('');
  sel.value = cur && vs.some(v => v.name === cur) ? cur : '';
  const hint = sel.closest('.sndp') && sel.closest('.sndp').querySelector('.sndVhint');
  if (hint) hint.hidden = !vs.length || voiceScore(vs[0]) >= 50;
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', () => document.querySelectorAll('.sndVsel').forEach(fillVoiceSel));
// システムの知らせ：警報の音のあとに声
function sndAlert(kind, text) { sndUi('sys', kind); if (text) setTimeout(() => sndSay(text), kind === 'warn' ? 520 : 330); }

// ---- 環境音：風・雨・夜の虫・施設の空調。場所と時間帯と天気で混ぜる ----
function loopNoise(ctx, ft, f, q, out, src) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx); s.loop = true; src.push(s);
  const fl = ctx.createBiquadFilter(); fl.type = ft; fl.frequency.value = f; fl.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0;
  s.connect(fl); fl.connect(g); g.connect(out); s.start();
  return { g, fl };
}
function buildAmb() {
  const ctx = SND.ctx, out = SND.amb;
  const A = { src: [] };
  A.wind = loopNoise(ctx, 'lowpass', 420, 0.6, out, A.src);
  A.rain = loopNoise(ctx, 'bandpass', 2600, 0.5, out, A.src);
  A.rainLo = loopNoise(ctx, 'lowpass', 600, 0.5, out, A.src);
  A.room = loopNoise(ctx, 'lowpass', 260, 0.5, out, A.src);
  // 空調のうなり
  A.hum = ctx.createGain(); A.hum.gain.value = 0; A.hum.connect(out);
  for (const [f, a] of [[100, 1], [200, 0.45], [300, 0.2]]) { const o = ctx.createOscillator(); o.frequency.value = f; const g = ctx.createGain(); g.gain.value = a * 0.05; o.connect(g); g.connect(A.hum); o.start(); A.src.push(o); }
  // 遠くの街のうなり
  A.city = ctx.createGain(); A.city.gain.value = 0; A.city.connect(out);
  { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 52; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140; const g = ctx.createGain(); g.gain.value = 0.02; o.connect(lp); lp.connect(g); g.connect(A.city); o.start(); A.src.push(o); }
  A.chirpT = 0; A.gustT = 0;
  return A;
}
function ambTick(dt) {
  const A = SND.ambN; if (!A) return;
  const ctx = SND.ctx, now = ctx.currentTime, set = (p, v, k = 0.6) => p.setTargetAtTime(v, now, k);
  const inMatch = S && !S.sim && SND.mode === 'match' || SND.mode === 'end';
  if (!inMatch) { for (const k of ['wind', 'rain', 'rainLo', 'room']) set(A[k].g.gain, 0); set(A.hum.gain, 0); set(A.city.gain, 0); return; }
  const L = sndListener(), indoor = M && M.mall && typeof inMall === 'function' && inMall(L.x, L.y);
  const out = indoor ? 0.22 : 1, w = S.weather;
  // 風はときどき強く吹く
  A.gustT -= dt || 0; if (!(A.gustT > 0) || !(A.gust > 0)) { A.gustT = sRnd(3, 8); A.gust = sRnd(0.6, 1.4); }
  set(A.wind.g.gain, (w === 'snow' ? 0.16 : 0.09) * A.gust * out, 1.5);
  set(A.wind.fl.frequency, (w === 'snow' ? 300 : 420) * (0.8 + A.gust * 0.3), 1.5);
  set(A.rain.g.gain, w === 'rain' ? (indoor ? 0.02 : 0.11) : 0, 1);
  set(A.rainLo.g.gain, w === 'rain' ? (indoor ? 0.09 : 0.06) : 0, 1);
  set(A.city.gain, (S.tod === 'night' ? 0.5 : 1) * out, 1);
  set(A.room.g.gain, indoor ? 0.07 : 0, 0.8);
  set(A.hum.gain, indoor && !S.dark ? 1 : 0, S.dark ? 0.5 : 0.8);
  // 夜（と夕方）の外は虫の声
  if ((S.tod === 'night' || S.tod === 'dusk') && !indoor && w !== 'rain' && w !== 'snow') {
    A.chirpT -= dt;
    if (A.chirpT <= 0) {
      A.chirpT = sRnd(0.25, 0.9);
      const f = sRnd(3900, 4700), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null, g = ctx.createGain();
      g.gain.value = S.tod === 'night' ? 0.05 : 0.025;
      if (pan) { pan.pan.value = sRnd(-0.9, 0.9); g.connect(pan); pan.connect(SND.amb); } else g.connect(SND.amb);
      for (let i = 0; i < 3; i++) tone(g, 'sine', f, null, now + 0.02 + i * 0.045, 0.025, 0.5, 0.004);
      setTimeout(() => { try { g.disconnect(); pan && pan.disconnect(); } catch (e) {} }, 600);
    }
  }
}

// ---- BGM：張りつめた中継風の曲。交戦が近いと太鼓と細かい刻みが増え、残り1分で速くなる ----
const BGM = { next: 0, step: 0, int: 0.25, late: false };
const CHORDS = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];   // ラ短調：Am F Dm E
function bgmPad(o, t, f, dur, a) {
  const ctx = o.context, lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1300;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + Math.min(0.5, dur * 0.3));
  g.gain.setValueAtTime(a, t + dur * 0.75); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  lp.connect(g); g.connect(o);
  for (const d of [-6, 6]) { const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = f; s.detune.value = d; s.connect(lp); s.start(t); s.stop(t + dur + 0.05); }
}
function bassNote(o, t, f, dur, a, cut) {
  const ctx = o.context, lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4;
  lp.frequency.setValueAtTime(cut, t); lp.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.3), t + dur);
  lp.connect(envG(o, t, 0.005, a, dur));
  const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = f; s.connect(lp); s.start(t); s.stop(t + dur + 0.05);
}
function kick(o, t, a) { tone(o, 'sine', 150, 42, t, 0.24, a, 0.002); nz(o, t, 0.02, a * 0.25, 'lowpass', 3000, 1200); }   // 頭のアタックを少し足して太く
// 弦の刻み：のこぎり波を2本ずらして、短く切る
function strNote(o, t, f, dur, a) {
  const ctx = o.context, lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 0.7;
  lp.connect(envG(o, t, 0.012, a, dur));
  for (const d of [-8, 7]) { const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = f; s.detune.value = d; s.connect(lp); s.start(t); s.stop(t + dur + 0.06); }
}
// 金管のような和音の一撃：明るく開いて、すぐ閉じる
function stab(o, t, notes, a) {
  const ctx = o.context, lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
  lp.frequency.setValueAtTime(600, t); lp.frequency.exponentialRampToValueAtTime(3200, t + 0.04); lp.frequency.exponentialRampToValueAtTime(700, t + 0.35);
  lp.connect(envG(o, t, 0.02, a, 0.38));
  for (const n of notes) for (const d of [-5, 5]) { const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = mtof(n); s.detune.value = d; s.connect(lp); s.start(t); s.stop(t + 0.5); }
}
function tom(o, t, f, a) { tone(o, 'sine', f, f * 0.5, t, 0.22, a, 0.002); nz(o, t, 0.05, a * 0.25, 'lowpass', 1500, 500); }
function snare(o, t, a) { nz(o, t, 0.14, a, 'bandpass', 1900, 1500, 0.8); tone(o, 'triangle', 230, 170, t, 0.07, a * 0.6); }
function hat(o, t, a) { nz(o, t, 0.03, a, 'highpass', 7500, 7500); }
function bgmStep(t, s, mode, st) {
  const o = SND.bgm, bar = s >> 4, i = s & 15, ch = CHORDS[bar], k = BGM.int;
  if (i === 0) for (const n of ch) bgmPad(o, t, mtof(n - 12), st * 16, mode === 'title' ? 0.03 : 0.022);
  if (mode === 'title') {   // タイトル：静かな作戦室
    if (i === 0) bassNote(o, t, mtof(ch[0] - 24), st * 14, 0.12, 500);
    if (i % 4 === 0) tone(o, 'triangle', mtof(ch[(i / 4) % 3] + 12), null, t, st * 3, 0.035);
    return;
  }
  const root = ch[0] - 24;
  if (i % 2 === 0) bassNote(o, t, mtof(root + (i % 8 === 6 ? 12 : 0)), st * 1.7, 0.13, 280 + k * 1300);
  if (i === 0 || i === 8 || (k > 0.55 && (i === 11 || (i === 14 && bar === 3)))) kick(o, t, 0.42 + k * 0.15);
  if (k > 0.3 && (i === 4 || i === 12)) snare(o, t, 0.08 + 0.17 * k);
  if (i % 2 === 0 || k > 0.65) hat(o, t, (i % 4 === 2 ? 0.045 : 0.025) * (0.4 + k));
  if (k > 0.6 && i % 2 === 1) tone(o, 'square', mtof(ch[((i - 1) / 2) % 3] + 12), null, t, st * 0.9, 0.018 * k);
  // 盛り上がると、弦の細かい刻み・金管の一撃・太鼓の連打がかさなる（緊迫した中継の音の厚み）
  if (k > 0.45) strNote(o, t, mtof([ch[0], ch[1], ch[2], ch[1]][i % 4] + (i >= 8 ? 12 : 0)), st * 0.7, 0.016 * k);
  if (k > 0.7 && (bar === 1 || bar === 3) && (i === 0 || i === 6 || i === 10)) stab(o, t, ch.map(n => n), 0.035 * k);
  if (k > 0.75 && bar === 3 && i >= 12) tom(o, t, [190, 160, 135, 110][i - 12], 0.3 * k);
  if (BGM.late && i % 4 === 0) tone(o, 'sine', i % 8 ? 1500 : 2000, null, t, 0.03, 0.04);   // 残りわずか：時計の音
}
function bgmTick() {
  const ctx = SND.ctx; if (!ctx || ctx.state !== 'running') return;
  const mode = SND.mode;
  if (mode !== 'match' && mode !== 'title') { BGM.next = 0; return; }
  const bpm = mode === 'title' ? 84 : BGM.late ? 144 : 132, st = 60 / bpm / 4;
  if (BGM.next < ctx.currentTime) BGM.next = ctx.currentTime + 0.06;
  while (BGM.next < ctx.currentTime + 0.3) { bgmStep(BGM.next, BGM.step, mode, st); BGM.next += st; BGM.step = (BGM.step + 1) % 64; }
}

// ---- 毎フレーム：モード・音量・足音・かすめる弾・BGMの盛り上がり ----
// 音が止まったままにならないように：(1) 画面が出ているのに止まっていたら（スマホで電話・読み上げのあとなど）起こし直す
//  (2) どこかの音の計算がこわれて NaN が流れると、圧縮器がそのまま無音になる。2秒ごとに出口を見て、こわれていたら作り直す
//  2026-12-21「途中で音がなくなったりする」で足した：(3) 'running' なのに音の時計が2.5秒進まない（イヤホンの抜きさし・出力の機器が変わったとき）
//  → AudioContext ごと作り直す（sndRecreate） (4) 音を鳴らしているのに出口が6秒（3回続けて）まったく無音 → 出口を作り直す（圧縮器が止まったとき）
function sndWatch() {
  const ctx = SND.ctx; if (!ctx || document.hidden) { SND.ctT = 0; return; }
  const t = performance.now();
  if (ctx.state !== 'running') { SND.ctT = 0; if (t - (SND.wakeT || 0) > 1500) { SND.wakeT = t; try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {} } return; }
  const offline = 'startRendering' in ctx;   // 動画の道具のにせの音（OfflineAudioContext）は見張らない
  if (!offline) {
    if (!SND.ctT || ctx.currentTime !== SND.ctLast) { SND.ctLast = ctx.currentTime; SND.ctT = t; }
    else if (t - SND.ctT > 2500 && t - (SND.recT || -1e9) > 10000) { SND.recT = t; sndRecreate('clock stopped'); return; }
  }
  if (!SND.mon || t - (SND.monT || 0) < 2000) return;
  SND.monT = t;
  const b = SND.monBuf || (SND.monBuf = new Float32Array(SND.mon.fftSize));
  SND.mon.getFloatTimeDomainData(b);
  let mx = 0;
  for (let i = 0; i < b.length; i++) { const v = b[i]; if (!isFinite(v)) { sndRebuild('NaN'); return; } mx = Math.max(mx, Math.abs(v)); }
  const c = SND.count || 0, played = c - (SND.monC ?? c); SND.monC = c;
  const live = !offline && SND.mode === 'match' && !SND.mute && SND.vol.all > 0.05 && SND.vol.sfx > 0.05 && played >= 6 && !(S && S.paused);
  SND.silent = live && mx === 0 ? (SND.silent || 0) + 1 : 0;
  if (SND.silent >= 3) { SND.silent = 0; sndRebuild('silent'); }
}
// AudioContext ごと作り直す。古い時計の時刻（BGM の次の音・同じ音の間かく）も消す
function sndRecreate(why) {
  console.warn('sound: ' + why + ', new AudioContext');
  for (const v of SND.act) voiceFree(v); SND.act.length = 0; SND.voices = 0;
  if (SND.ambN) for (const s of SND.ambN.src) try { s.stop(); } catch (e) {}
  try { SND.ctx.close(); } catch (e) {}
  SND.ctx = null; SND.last = {}; BGM.next = 0; SND.ctT = 0; SND.monC = undefined; SND.silent = 0;
  sndUnlock(); SND.rebuilt = (SND.rebuilt || 0) + 1;
}
function sndRebuild(why) {
  const ctx = SND.ctx; console.warn('sound: output broke (' + (why || 'NaN') + '), rebuilding');
  try { SND.out.disconnect(); } catch (e) {}
  for (const v of SND.act) voiceFree(v); SND.act.length = 0; SND.voices = 0;
  if (SND.ambN) for (const s of SND.ambN.src) try { s.stop(); } catch (e) {}
  sndGraph(ctx); SND.ambN = buildAmb(); SND.rebuilt = (SND.rebuilt || 0) + 1;
}
function sndTick(dt) {
  sndWatch();
  if (!SND.ctx || SND.ctx.state !== 'running') return;
  const now = SND.ctx.currentTime;
  voiceSweep(now);
  const mode = !S ? 'title' : S.sim || (typeof LOAD !== 'undefined' && LOAD.on) ? 'off' : S.over ? 'end' : 'match';   // 読み込み中は静かに
  SND.mode = mode;
  const v = SND.vol, m = SND.mute ? 0 : v.all;
  SND.master.gain.setTargetAtTime(m, now, 0.05);
  SND.sfx.gain.setTargetAtTime(v.sfx, now, 0.05);
  SND.ui.gain.setTargetAtTime(v.sfx * 0.9, now, 0.05);
  SND.amb.gain.setTargetAtTime(v.amb * (S && S.paused ? 0.4 : 1), now, 0.2);
  SND.bgm.gain.setTargetAtTime(v.bgm * (mode === 'title' ? 0.8 : mode === 'match' ? (S.paused ? 0.35 : 1) : 0), now, mode === 'end' ? 0.6 : 0.2);
  if (SND.rvg) SND.rvg.gain.setTargetAtTime(M && M.mall && S && inMall(sndListener().x, sndListener().y) ? 0.9 : 0.55, now, 0.5);
  ambTick(dt);
  if (mode !== 'match' || S.paused || SND.mute) return;
  const L = sndListener(), me = sndMe();
  if (!!R.scope !== !!SND.scope) { SND.scope = R.scope; sndPlay(R.scope ? 'scopeIn' : 'scopeOut', null); }
  // 盛り上がり：近くで交戦中・残り1分
  const left = S.dur - S.t;
  let tgt = 0.2;
  if (S.hot.some(h => S.t - h.t < 5)) tgt = 0.45;
  if (S.hot.some(h => S.t - h.t < 5 && Math.hypot(h.x - L.x, h.y - L.y) < 80)) tgt = 0.85;
  if (left < 60) tgt = Math.max(tgt, 0.6);
  BGM.int += (tgt - BGM.int) * Math.min(1, dt * (tgt > BGM.int ? 1.5 : 0.25));
  BGM.late = left <= 60;
  // 足音：近い順に8人まで（敵の足音は位置を知る手がかり）。歩きの周期（gaitFreq）に合わせて1周期に2歩。透明化中の相手は鳴らない
  const near = S.units.filter(u => u.alive && !u.air && Math.hypot(u.x - L.x, u.y - L.y) < 46 && !(u !== me && u.has('toumei')))
    .sort((a, b) => Math.hypot(a.x - L.x, a.y - L.y) - Math.hypot(b.x - L.x, b.y - L.y)).slice(0, 8);
  const floor = M.mall && inMall(L.x, L.y) ? 'mall' : S.weather === 'snow' ? 'snow' : S.weather === 'rain' ? 'wet' : 'ground';
  for (const u of near) {
    const sp = Math.hypot(u.vx || 0, u.vy || 0);
    if (sp < 0.6) { SND.steps.set(u, 0.85); continue; }
    let ph = (SND.steps.get(u) || 0) + dt * S.speed * 2 * (typeof gaitFreq === 'function' ? gaitFreq(sp) : sp / 4.6);
    if (ph >= 1) { ph -= 1; sndPlay('step', u.x, u.y, u.z, { floor: M.mall && inMall(u.x, u.y) ? 'mall' : u.z < 0.1 && (inWater(u.x, u.y) || (M.river && inFlood(u.x, u.y))) ? 'water' : floor === 'mall' ? 'ground' : floor, vol: (u === me ? 0.22 : 1.0) * (0.55 + 0.45 * Math.min(1, sp / 6)), k: Math.min(1, sp / 10) * (u === me ? 0.6 : 1) }); }   // 自分の足音は小さく軽く（敵の足音を聞き分けられるように）
    SND.steps.set(u, ph);
  }
  // 敵の弾がすぐそばを通る
  if (me && me.alive) for (const b of S.bullets) {
    if (b.team === me.team || SND.whiz.has(b)) continue;
    const d = Math.hypot(b.x - L.x, b.y - L.y);
    if (d < 3.2 && d > 0.9) { SND.whiz.add(b); sndPlay('whiz', b.x, b.y, b.z === undefined ? L.z : b.z); }
  }
}

// ---- はじめて操作したときに音を用意する（ブラウザは操作の前に音を出せない）----
function makeReverb(ctx, sec) {
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) { const k = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, 3.2) * (i < ctx.sampleRate * 0.012 ? 0.3 : 1); }
  }
  return b;
}
// 音の出口：全体の音量 → 入る前に下げる pre → ゆっくり軽い圧縮 → 下げる post → 上限 → スピーカー。
//  前は圧縮（-14dB・比5・立ち上がり4ms）だけ。ブラウザの圧縮は音量を自動で持ち上げるので、撃ち合いでは全体がずっと 0dB 近くに
//  はりつき、音量「全体100%」では +1.2dB まで出て割れた。いまは上限で止めて余白を残す（撃ち合いの山 約-2dB、どの音量でも 0dB をこえない）。
//  圧縮はゆっくり（12ms）で低い「ドン」の波形をゆがめない。静かな場面の大きさは前より約2dB小さいだけ（scratchpad の sndmix.js で測った）
//  2回目（同じ日・「まだ音割れがひどい」）：出口は 0dB に届いていなかった（実際の試合で山 0.75）。割れて聞こえたのは
//  40Hz 前後まで下がる低い「ドン」が何十も重なり、ノートやスマホのスピーカーが出せない低音でびりつく分と、それに押されて
//  圧縮と上限がずっと効きっぱなしになる分（撃ち合いの間ずっと上限 -2dB にはりつき、2ms で押さえるのでびりつく）。
//  入口で 80Hz より下を切り、160Hz より下を下げ（hp・lsh）、圧縮に入れる量も下げた（pre 0.7→0.45）。
//  いまは音量「全体100%」の撃ち合いでも山 -4.6dB で、上限は念のためだけ（sndmix.js で lth=6 にして上限なしの山を測った）
const MIX = { hp: 80, lsh: 160, lshg: -6, pre: 0.45, th: -20, knee: 12, ratio: 3, att: 0.012, rel: 0.3, post: 1, lth: -2, latt: 0.002, lrel: 0.1, out: 0.84 };
function sndGraph(ctx) {
  const X = MIX, G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  SND.master = ctx.createGain(); SND.master.gain.value = SND.mute ? 0 : SND.vol.all;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = X.hp; hp.Q.value = 0.7;
  const lsh = ctx.createBiquadFilter(); lsh.type = 'lowshelf'; lsh.frequency.value = X.lsh; lsh.gain.value = X.lshg;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = X.th; comp.knee.value = X.knee; comp.ratio.value = X.ratio; comp.attack.value = X.att; comp.release.value = X.rel;
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = X.lth; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = X.latt; lim.release.value = X.lrel;
  const pre = G(X.pre), post = G(X.post), out = G(X.out);
  SND.master.connect(hp); hp.connect(lsh); lsh.connect(pre); pre.connect(comp); comp.connect(post); post.connect(lim); lim.connect(out); out.connect(ctx.destination);
  SND.comp = comp; SND.lim = lim; SND.out = out;
  SND.mon = ctx.createAnalyser(); SND.mon.fftSize = 512; out.connect(SND.mon);   // 見張り：音が NaN でこわれていないか（sndWatch）
  SND.sfx = ctx.createGain(); SND.sfx.connect(SND.master);
  SND.ui = ctx.createGain(); SND.ui.connect(SND.master);
  SND.amb = ctx.createGain(); SND.amb.gain.value = 0; SND.amb.connect(SND.master);
  SND.bgm = ctx.createGain(); SND.bgm.gain.value = 0; SND.bgm.connect(SND.master);
  SND.rev = ctx.createConvolver(); SND.rev.buffer = makeReverb(ctx, 2.4);
  SND.rvg = ctx.createGain(); SND.rvg.gain.value = 0.55; SND.rev.connect(SND.rvg); SND.rvg.connect(SND.master);
  const bgmRev = ctx.createGain(); bgmRev.gain.value = 0.25; SND.bgm.connect(bgmRev); bgmRev.connect(SND.rev);
}
function sndUnlock() {
  try {
    if (!SND.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ctx = SND.ctx = new AC({ latencyHint: 'balanced' });   // 少し長めのバッファ（ふつうは最短）：重い場面でも音が途切れにくい
      sndGraph(ctx);
      SND.ambN = buildAmb();
      if (!SND.bgmIv) SND.bgmIv = setInterval(bgmTick, 60);
    }
    if (SND.ctx.state !== 'running' && SND.ctx.state !== 'closed') { const p = SND.ctx.resume(); if (p && p.catch) p.catch(() => {}); }   // iPhone の通知などのあとは 'interrupted'（前は 'suspended' だけ起こしていた）
    if (!SND.sayOk && 'speechSynthesis' in window) { SND.sayOk = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); }   // iPhone：声は最初のタップの中で一度（無音で）鳴らしておかないと、あとで出ない
  } catch (e) { console.warn('sound', e); }
}
for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, sndUnlock, { passive: true });
document.addEventListener('visibilitychange', () => { if (!SND.ctx) return; if (document.hidden) SND.ctx.suspend(); else SND.ctx.resume(); });
// ボタンを押したときの小さな音
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button, .seg b, .role, .gcard, #spec b')) sndUi('click'); });

// ---- 音の設定（タイトルと一時停止の画面に出す）----
const SND_LABEL = { all: '全体', sfx: '効果音', bgm: 'BGM', amb: '環境音' };
function sndPanel() {
  return `<div class="sndp"><button class="sndMute${SND.mute ? ' off' : ''}" type="button">${SND.mute ? '音：切' : '音：入'}</button>` +
    `<button class="sndVoice${SND.voiceOn ? '' : ' off'}" type="button" title="離脱や残量わずかを、端末の声で知らせる">${SND.voiceOn ? '声：入' : '声：切'}</button>` +
    Object.keys(SND_LABEL).map(k => `<label><span>${SND_LABEL[k]}</span><input type="range" min="0" max="100" step="5" value="${Math.round(SND.vol[k] * 100)}" data-snd="${k}"></label>`).join('') +
    `<label class="sndVl"><span>声の種類</span><select class="sndVsel" title="えらぶと試しに鳴る"></select></label>` +
    `<p class="sndVhint" hidden>この端末には自然な声が入っていません。Edge かスマホのブラウザなら人に近い声で鳴ります</p></div>`;
}
const VOICE_SAMPLE = '@start';
function sndBind(root) {
  if (!root) return;
  root.querySelectorAll('input[data-snd]').forEach(el => el.oninput = () => { SND.vol[el.dataset.snd] = el.value / 100; sndSave(); });
  root.querySelectorAll('.sndMute').forEach(b => b.onclick = () => { sndToggle(); root.querySelectorAll('.sndMute').forEach(x => { x.textContent = SND.mute ? '音：切' : '音：入'; x.classList.toggle('off', SND.mute); }); });
  root.querySelectorAll('.sndVoice').forEach(b => b.onclick = () => {
    SND.voiceOn = !SND.voiceOn; sndSave();
    root.querySelectorAll('.sndVoice').forEach(x => { x.textContent = SND.voiceOn ? '声：入' : '声：切'; x.classList.toggle('off', !SND.voiceOn); });
    if (SND.voiceOn) sndSay('@voiceOn');
  });
  root.querySelectorAll('.sndVsel').forEach(sel => {
    fillVoiceSel(sel);
    sel.onchange = () => {
      SND.voiceName = sel.value; sndSave();
      root.querySelectorAll('.sndVsel').forEach(x => { if (x !== sel) x.value = sel.value; });
      sndSay(VOICE_SAMPLE, true);   // 「声：切」のときも試しには鳴らす
    };
  });
}
function sndToggle() {
  SND.mute = !SND.mute; sndSave();
  if (SND.ctx) SND.master.gain.setTargetAtTime(SND.mute ? 0 : SND.vol.all, SND.ctx.currentTime, 0.03);
  if (typeof toast === 'function' && S) toast(SND.mute ? '音を消した（Vでもどす）' : '音を出す');
}
addEventListener('keydown', e => { if ((typeof kmMap === 'function' ? kmMap(e.code).includes('KeyV') : e.code === 'KeyV') && !e.repeat && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) sndToggle(); });
// 確認用：?snd=1 で操作なしに音を用意し、5秒ごとに鳴った数を出す（ヘッドレスは --autoplay-policy=no-user-gesture-required と使う）
if (new URLSearchParams(location.search).get('snd')) {
  sndUnlock();
  if (new URLSearchParams(location.search).get('snd') === '2') setInterval(() => { if (S && !S.over) { for (let k = 0; k < 3; k++) step(STEP); sndTick(STEP * 3); } }, 100);   // ?snd=2：描画が遅いヘッドレスでも試合を進める
  setInterval(() => console.log('SNDSTAT state=' + (SND.ctx && SND.ctx.state) + ' mode=' + SND.mode + ' played=' + (SND.count || 0) + ' peak=' + (SND.peak || 0) + ' voices=' + SND.voices + ' int=' + BGM.int.toFixed(2) + ' ok=' + sndOk() + ' hold=' + SND.hold + ' mute=' + SND.mute + ' fx=' + (S ? S.fx.length : -1) + ' t=' + (S ? S.t.toFixed(1) : '-') + ' by=' + JSON.stringify(SND.by || {})), 5000);
}