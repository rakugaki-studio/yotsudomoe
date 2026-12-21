'use strict';
// 隊員の形のデータ（06m-cast.js の CHAR_MODEL）をもとにもどす。
//  06m-cast.js は小さくするために圧縮してある（CHAR_MODEL.pack：12.9MB → 約4MB）。最初に charModel が使うときに castUnpack で、
//  前と同じ「位置・向き・番号・くぼみの陰」のバイト列（Uint8Array）にもどす。もどした中身は1バイトもちがわない（試験 -suite packcast）。
//  圧縮のしかた：値ごとに前の値との差（位置・向きは同じ軸どうし）→ 正負を交互の番号に → 2バイトの値は下の位と上の位に分ける → deflate → base64
//  Blender の char_export.py で書き出しなおしたら、よつどもえ_test の run.ps1 -suite packcast で圧縮しなおす
const CAST_KIND = { p: [2, 3, 1], i: [2, 1, 0], n: [1, 3, 1], a: [1, 1, 0], limb: [1, 1, 0] };   // [1つの値のバイト数, 差をとる間隔, 正負あり]
// deflate（圧縮の決まり RFC 1951）をその場でとく。ブラウザの DecompressionStream は待ちが要るので、すぐ使えるように自前で
function inflateRaw(src, outLen) {
  const out = new Uint8Array(outLen);
  let ip = 0, op = 0, bb = 0, bc = 0;
  const bits = n => { while (bc < n) { bb |= src[ip++] << bc; bc += 8; } const v = bb & ((1 << n) - 1); bb >>>= n; bc -= n; return v; };
  const build = (lens, n) => {
    const cnt = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(n);
    for (let i = 0; i < n; i++) cnt[lens[i]]++;
    cnt[0] = 0;
    for (let i = 1; i < 15; i++) offs[i + 1] = offs[i] + cnt[i];
    for (let i = 0; i < n; i++) if (lens[i]) sym[offs[lens[i]]++] = i;
    return { cnt, sym };
  };
  const dec = t => {
    let code = 0, first = 0, idx = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const c = t.cnt[len];
      if (code - first < c) return t.sym[idx + code - first];
      idx += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error('inflate: bad code');
  };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const ORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  let fixL = null, fixD = null, fin;
  do {
    fin = bits(1);
    const type = bits(2);
    if (type === 0) {   // そのままの塊：のこりのビットを捨ててバイトにそろえる
      bb = 0; bc = 0;
      const len = src[ip] | src[ip + 1] << 8; ip += 4;
      out.set(src.subarray(ip, ip + len), op); ip += len; op += len;
      continue;
    }
    let lt, dt;
    if (type === 1) {
      if (!fixL) { const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288); fixL = build(l, 288); fixD = build(new Uint8Array(30).fill(5), 30); }
      lt = fixL; dt = fixD;
    } else if (type === 2) {
      const hl = bits(5) + 257, hd = bits(5) + 1, hc = bits(4) + 4, cl = new Uint8Array(19);
      for (let i = 0; i < hc; i++) cl[ORD[i]] = bits(3);
      const ct = build(cl, 19), lens = new Uint8Array(hl + hd);
      for (let i = 0; i < hl + hd;) {
        const s = dec(ct);
        if (s < 16) lens[i++] = s;
        else if (s === 16) { const pv = lens[i - 1]; for (let r = 3 + bits(2); r > 0; r--) lens[i++] = pv; }
        else if (s === 17) { for (let r = 3 + bits(3); r > 0; r--) lens[i++] = 0; }
        else { for (let r = 11 + bits(7); r > 0; r--) lens[i++] = 0; }
      }
      lt = build(lens.subarray(0, hl), hl); dt = build(lens.subarray(hl), hd);
    } else throw new Error('inflate: bad block');
    for (;;) {
      let s = dec(lt);
      if (s < 256) { out[op++] = s; continue; }
      if (s === 256) break;
      s -= 257;
      const L = LB[s] + bits(LE[s]), ds = dec(dt), D = DB[ds] + bits(DE[ds]);
      for (let k = 0; k < L; k++, op++) out[op] = out[op - D];
    }
  } while (!fin);
  return out;
}
// 差の列 → もとのバイト列（新しい ArrayBuffer。charModel は .buffer をそのまま Int16Array などにする）
function castUndelta(seg, key) {
  const [w, st, sg] = CAST_KIND[key];
  if (w === 2) {
    const n = seg.length >> 1, a = sg ? new Int16Array(n) : new Uint16Array(n);
    for (let k = 0; k < n; k++) {
      const zz = seg[k] | seg[n + k] << 8, d = (zz >>> 1) ^ -(zz & 1), pv = k >= st ? a[k - st] : 0;
      a[k] = pv + d;   // 型の配列が 16bit に丸める
    }
    return new Uint8Array(a.buffer);
  }
  const n = seg.length, a = new Uint8Array(n);
  for (let k = 0; k < n; k++) { const zz = seg[k], d = (zz >>> 1) ^ -(zz & 1); a[k] = (k >= st ? a[k - st] : 0) + d; }
  return a;
}
function castUnpack(M) {
  if (!M || !M.pack) return M;
  const P = M.pack, s = atob(P.z), bin = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
  const all = inflateRaw(bin, P.n);
  let o = 0;
  for (const [path, len] of P.L) {
    const ks = path.split('.'), last = ks.pop();
    let t = M.m; for (const k of ks) t = t[k];
    t[last] = castUndelta(all.subarray(o, o + len), last); o += len;
  }
  delete M.pack;
  return M;
}
