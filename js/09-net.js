'use strict';
/* ---------- 09-net：オンラインの通信路 ----------
   部屋を作った人（ホスト）にゲストがつなぐ。まず直接（PeerJS / WebRTC）を試し、だめなら公開MQTT中継（WSS）で運ぶ。
   中継の中身は部屋番号から作った鍵で暗号化する（AES-GCM）。トピック名も部屋番号のハッシュなので、番号を知らない人には読めない。
   NetConn（どちらの経路でも同じ形）：
     send(ch, obj)  ch 'r'＝欠けても送り直して順番どおり全部届く／'u'＝同じ obj.k は最新の1つだけ（古いのは捨てる）
     on(fn(ch,obj))・onClose(fn(why))  why：'bye'（相手が閉じた）／'lost'（切れた）
     close()・pid・kind（'direct'|'relay'|'loop'）・rtt（往復ミリ秒）・alive（3秒以内に何か届いた） */
const NET_VER = 1;
const NET_CODE_CHARS = 'ACDEFGHJKLMNPQRTUVWXY34679';   // まぎらわしい B8 I1 O0 S5 Z2 は使わない
const NET_LIBS = ['https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js', 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'];
const NET_STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
const NET_RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081'];
const RELAY_GAP = 130;          // 中継はためて、この間隔で1通にまとめて送る（公開ブローカーは短い間にたくさん送ると間引く）
const RELAY_BUDGET = 5900;      // 中継の1通の大きさの上限（netWireLen）。暗号化して base64 にしても 8KB 以下。大きい1通は分けて送り、向こうで組み立てる
const DIRECT_BUDGET = 60000;
const DIRECT_JOIN_MS = 8000, RELAY_JOIN_MS = 25000;
const NET = { all: new Set() };   // all：開いている NetConn（ページを閉じるとき「さよなら」を送る）

const netEnc = new TextEncoder(), netDec = new TextDecoder();
const netRid = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), v => 'abcdefghijklmnopqrstuvwxyz0123456789'[v % 36]).join('');
function netNewCode() { return Array.from(crypto.getRandomValues(new Uint8Array(6)), v => NET_CODE_CHARS[v % NET_CODE_CHARS.length]).join(''); }
async function netSha(s) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', netEnc.encode(s))), b => b.toString(16).padStart(2, '0')).join(''); }
const netPeerId = async code => 'ytdm-' + (await netSha(code)).slice(0, 20);
const netTopic = async code => 'ytdm/' + (await netSha('yotsudomoe-v1|' + code)).slice(0, 32);

/* ---- 暗号化（中継だけ） ---- */
const netKeys = new Map();
function netKey(code) {
  if (!netKeys.has(code)) netKeys.set(code, crypto.subtle.importKey('raw', netEnc.encode(code), 'PBKDF2', false, ['deriveKey'])
    .then(k => crypto.subtle.deriveKey({ name: 'PBKDF2', salt: netEnc.encode('yotsudomoe-v1-salt'), iterations: 100000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])));
  return netKeys.get(code);
}
function netB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
async function netSeal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, netEnc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return netB64(out);
}
async function netUnseal(key, text) {   // 開けなければ null（ちがう部屋・こわれた・関係ない人のメッセージ）
  try {
    const b = Uint8Array.from(atob(text), ch => ch.charCodeAt(0));
    if (b.length < 29) return null;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, key, b.subarray(12));
    return JSON.parse(netDec.decode(pt));
  } catch (e) { return null; }
}

/* ---- NetConn：経路の上の「順番どおり届く」と「最新だけ」 ----
   1通（パケット）＝ {"n":通し番号, "a":ここまで受け取った, "r":[[番号,文字列,続きあり]…], "u":[obj…], "p":ping, "q":pingの返事, "x":"bye"}
   o：{pid, kind, reliable（経路が欠けない＝送り直し不要）, budget, gap, kick()（送る機会がほしい）, raw(str)（すぐ1通送る）, done()（後かたづけ）} */
// 通る大きさ：中継では1通がもう一度文字列として包まれるので、" と \ は2バイト、ほかは UTF-8 のバイト数で数える
function netWireLen(s) {
  let n = s.length;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c === 34 || c === 92) n++; else if (c > 127) n += c > 2047 ? 2 : 1; }
  return n;
}
function netSplit(str, max) {   // 長い文字列を、JSONにしても max（netWireLen）以下の切れはしに分ける
  if (netWireLen(JSON.stringify(str)) <= max) return [[str, 0]];
  const out = [];
  for (let i = 0; i < str.length;) {
    let n = Math.min(max, str.length - i);
    while (n > 1 && netWireLen(JSON.stringify(str.substr(i, n))) > max) n >>= 1;
    out.push([str.substr(i, n), 1]); i += n;
  }
  out[out.length - 1][1] = 0;
  return out;
}
function netConn(o) {
  const hs = [], chs = [], q = [], u = new Map(), uSeen = new Map(), buf = new Map();
  let s = 0, next = 1, part = '', needAck = false, echo = null, pingAt = 0, pn = 0, closed = false;
  const rto = () => Math.max(400, c.rtt * 2 + (o.gap || 0) * 2);
  const emit = (ch, m) => { for (const fn of hs) { try { fn(ch, m); } catch (e) { console.error(e); } } };
  const finish = () => { closed = true; clearInterval(iv); NET.all.delete(c); if (o.done) o.done(); };
  const end = why => { if (closed) return; finish(); for (const fn of chs) { try { fn(why); } catch (e) { console.error(e); } } };
  const c = {
    pid: o.pid, kind: o.kind, rtt: 0, lastRecv: performance.now(), tap: null,
    get alive() { return !closed && performance.now() - c.lastRecv < 3000; },
    get closed() { return closed; },
    on(fn) { hs.push(fn); return c; },
    onClose(fn) { chs.push(fn); return c; },
    send(ch, obj) {
      if (closed || !obj) return;
      if (ch === 'u') u.set(obj.k, obj);
      else for (const [p, more] of netSplit(JSON.stringify(obj), o.budget - 120)) { const n = ++s, f = JSON.stringify([n, p, more]); q.push({ s: n, f, L: netWireLen(f), at: 0 }); }
      o.kick();
    },
    close() { if (closed) return; if (o.raw) o.raw('{"x":"bye"}'); finish(); },
    _lost(why) { end(why || 'lost'); },
    _due() {
      if (closed) return false;
      const now = performance.now();
      if (u.size || needAck || echo != null || now - pingAt > 1000) return true;
      for (const f of q) if (!f.at || (!o.reliable && now - f.at >= rto())) return true;
      return false;
    },
    _build() {   // 送る1通を作る（何もなければ null）。budget 文字をこえない（ただし 'u' 1つがそれより大きいときはそれだけで1通）
      if (closed) return null;
      const now = performance.now(), max = o.budget, r = [], us = [];
      let size = 60;
      for (const f of q) {
        if (f.at && (o.reliable || now - f.at < rto())) continue;
        if (size + f.L + 1 > max) break;
        r.push(f); size += f.L + 1;
      }
      for (const [k, obj] of u) {
        const str = JSON.stringify(obj), L = netWireLen(str);
        if (size + L + 1 > max && (r.length || us.length)) break;
        us.push(str); size += L + 1; u.delete(k);
      }
      const ping = now - pingAt > 1000;
      if (!r.length && !us.length && !needAck && echo == null && !ping) return null;
      let str = '{"n":' + (++pn);
      if (needAck) { str += ',"a":' + (next - 1); needAck = false; }
      if (echo != null) { str += ',"q":' + echo; echo = null; }
      if (ping) { pingAt = now; str += ',"p":' + Math.round(now); }
      if (r.length) { str += ',"r":[' + r.map(f => f.f).join(',') + ']'; for (const f of r) f.at = now; if (o.reliable) q.splice(0, r.length); }
      if (us.length) str += ',"u":[' + us.join(',') + ']';
      str += '}';
      if (c.tap) c.tap(str);
      return str;
    },
    _recv(str) {
      if (closed) return;
      let p; try { p = JSON.parse(str); } catch (e) { return; }
      if (!p || typeof p !== 'object') return;
      c.lastRecv = performance.now();
      if (p.x) { end(String(p.x)); return; }
      if (typeof p.a === 'number') while (q.length && q[0].s <= p.a) q.shift();
      if (typeof p.p === 'number') echo = p.p;
      if (typeof p.q === 'number') { const d = performance.now() - p.q; if (d >= 0 && d < 30000) c.rtt = c.rtt ? c.rtt * 0.8 + d * 0.2 : d; }
      if (Array.isArray(p.r)) {
        if (!o.reliable) needAck = true;
        for (const f of p.r) if (Array.isArray(f) && typeof f[0] === 'number' && f[0] >= next && f[0] < next + 20000 && typeof f[1] === 'string' && !buf.has(f[0])) buf.set(f[0], f);
        while (buf.has(next)) {
          const f = buf.get(next); buf.delete(next); next++;
          part += f[1];
          if (f[2]) continue;
          let m = null; try { m = JSON.parse(part); } catch (e) { }
          part = '';
          if (m && typeof m === 'object') emit('r', m);
          if (closed) return;
        }
      }
      if (Array.isArray(p.u)) for (const m of p.u) {
        if (!m || typeof m !== 'object') continue;
        if ((uSeen.get(m.k) ?? -1) > p.n) continue;   // 遅れて届いた古い状態
        uSeen.set(m.k, p.n); emit('u', m);
        if (closed) return;
      }
      if (needAck || echo != null) o.kick();
    },
  };
  const iv = setInterval(() => { if (c._due()) o.kick(); }, 250);
  NET.all.add(c);
  return c;
}
addEventListener('pagehide', () => { for (const c of [...NET.all]) c.close(); });

/* ---- テスト用：同じページの中で向かい合う2つの NetConn ----
   opt：{delay, jitter（ミリ秒）, drop（なくなる割合。relayLike のときだけ）, gap（まとめて送る間隔）, relayLike（中継のように欠け・入れかわりあり）} */
function netLoopPair(opt = {}) {
  const relay = !!opt.relayLike, gap = opt.gap || 0, delay = opt.delay || 0, jitter = opt.jitter || 0, drop = relay ? (opt.drop || 0) : 0;
  const mk = name => {
    let other = null, tm = null, last = 0, lastAt = 0;
    const deliver = str => {
      if (drop && Math.random() < drop) return;
      let at = performance.now() + delay + Math.random() * jitter;
      if (!relay) at = Math.max(at, lastAt);   // 直接は入れかわらない
      lastAt = at;
      setTimeout(() => { if (other) other._recv(str); }, at - performance.now());
    };
    const flush = () => { tm = null; last = performance.now(); const str = c._build(); if (str) deliver(str); if (c._due()) kick(); };
    const kick = () => { if (!tm) tm = setTimeout(flush, Math.max(0, gap - (performance.now() - last))); };
    const c = netConn({ pid: name, kind: 'loop', reliable: !relay, budget: relay ? RELAY_BUDGET : DIRECT_BUDGET, gap, kick: () => kick(), raw: deliver, done: () => clearTimeout(tm) });
    c._pair = x => { other = x; };
    return c;
  };
  const a = mk('a'), b = mk('b'); a._pair(b); b._pair(a);
  return [a, b];
}

/* ---- PeerJS（直接）。オンラインを使うときだけ読み込む ---- */
let netLib = null;
function netLoadLib() {
  if (window.Peer) return Promise.resolve();
  if (!netLib) {
    netLib = NET_LIBS.reduce((p, url) => p.catch(() => new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = url;
      s.onload = () => { if (window.Peer) res(); else rej(new Error('peerjs')); }; s.onerror = () => rej(new Error('peerjs'));
      document.head.appendChild(s);
    })), Promise.reject()).catch(e => { netLib = null; throw e; });
  }
  return netLib;
}
const netCanDirect = () => typeof RTCPeerConnection !== 'undefined';
function netDcConn(dc, peer) {   // PeerJS の DataConnection（順番どおり・欠けない）の上の NetConn
  let tm = null;
  const flush = () => {
    tm = null;
    if (dc.dataChannel && dc.dataChannel.bufferedAmount > 262144) { tm = setTimeout(flush, 50); return; }   // つまっている：'u' は最新だけにまとまる
    for (let i = 0; i < 8; i++) { const str = c._build(); if (!str) break; try { dc.send(str); } catch (e) { break; } }
    if (c._due()) kick();
  };
  const kick = () => { if (!tm) tm = setTimeout(flush, 0); };
  const c = netConn({
    pid: dc.peer, kind: 'direct', reliable: true, budget: DIRECT_BUDGET, gap: 0, kick,
    raw: str => { try { dc.send(str); } catch (e) { } },
    done: () => { clearTimeout(tm); setTimeout(() => { try { dc.close(); } catch (e) { } if (peer) { try { peer.destroy(); } catch (e) { } } }, 200); },
  });
  dc.on('data', d => c._recv(typeof d === 'string' ? d : netDec.decode(d)));
  dc.on('close', () => c._lost('lost'));
  dc.on('error', e => console.warn('[net]', e));
  const pc = dc.peerConnection;
  if (pc) pc.addEventListener('iceconnectionstatechange', () => { if (pc.iceConnectionState === 'failed') c._lost('lost'); });
  return c;
}
function netDirectHost(hid, onConn) {   // 呼び出し用サーバーに部屋の名前（hid）で登録する。名前がもう使われていたら e.type==='unavailable-id'
  return new Promise((res, rej) => {
    let peer, opened = false;
    try { peer = new Peer(hid, { config: { iceServers: NET_STUN } }); } catch (e) { rej(e); return; }
    peer.on('open', () => { opened = true; res(peer); });
    peer.on('connection', dc => dc.on('open', () => onConn(netDcConn(dc, null))));
    peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch (e) { } } }, 2000));
    peer.on('error', e => { console.warn('[net]', e.type); if (!opened) { try { peer.destroy(); } catch (x) { } rej(e); } });
  });
}
function netJoinDirect(hid, ctl) {
  return new Promise((res, rej) => {
    let peer, done = false;
    const fail = why => { if (done) return; done = true; clearTimeout(t); try { peer.destroy(); } catch (e) { } rej(new Error(why)); };
    const t = setTimeout(() => fail('timeout'), DIRECT_JOIN_MS);
    ctl.fns.push(() => fail('cancel'));
    try { peer = new Peer({ config: { iceServers: NET_STUN } }); } catch (e) { fail('peer'); return; }
    peer.on('open', () => {
      if (done) return;
      const dc = peer.connect(hid, { reliable: true, serialization: 'raw' });
      dc.on('open', () => { if (done) return; done = true; clearTimeout(t); res(netDcConn(dc, peer)); });
      const pc = dc.peerConnection;
      if (pc) pc.addEventListener('iceconnectionstatechange', () => { if (pc.iceConnectionState === 'failed') fail('ice'); });
    });
    peer.on('error', e => fail(e.type || 'error'));
  });
}

/* ---- 中継（MQTT 3.1.1 over WebSocket）。ブローカー1か所への接続。切れたら自動でつなぎ直す。ready：最初の接続の成否 ---- */
function netRelayLink(url) {
  const subs = new Map();
  const str = s => { const b = netEnc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  const pkt = (type, body) => {
    const len = []; let n = body.length;
    do { const d = n & 127; n >>= 7; len.push(n ? d | 128 : d); } while (n);
    const out = new Uint8Array(1 + len.length + body.length); out[0] = type; out.set(len, 1); out.set(body, 1 + len.length);
    return out;
  };
  const subPkt = topic => pkt(0x82, [0, 1, ...str(topic), 0]);
  let ws = null, ok = false, alive = true, buf = new Uint8Array(0), ping = null, backoff = 1000, rt = null, done, bad;
  const ready = new Promise((res, rej) => { done = res; bad = rej; });
  ready.catch(() => { });
  const send = p => { if (ws && ws.readyState === 1) { try { ws.send(p); } catch (e) { } } };
  const handle = (h, p) => {
    const type = h >> 4;
    if (type === 2) {   // CONNACK
      if (p[1] !== 0) { ws.close(); return; }
      ok = true; backoff = 1000; done();
      for (const t of subs.keys()) send(subPkt(t));
      clearInterval(ping); ping = setInterval(() => send(new Uint8Array([0xc0, 0])), 30000);
    } else if (type === 3) {   // PUBLISH
      const tl = (p[0] << 8) | p[1], fn = subs.get(netDec.decode(p.subarray(2, 2 + tl)));
      if (fn) fn(netDec.decode(p.subarray(2 + tl + (h & 6 ? 2 : 0))));
    }
  };
  const feed = data => {   // WebSocketの1通に複数のパケットが入っていたり、途中で分かれていたりしてもよいようにためて読む
    const b = new Uint8Array(buf.length + data.length); b.set(buf); b.set(data, buf.length); buf = b;
    for (;;) {
      let len = 0, mul = 1, i = 1, d;
      do { if (i >= buf.length) return; d = buf[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
      if (buf.length < i + len) return;
      const h = buf[0], body = buf.slice(i, i + len);
      buf = buf.slice(i + len);
      handle(h, body);
    }
  };
  const retry = () => {
    bad(new Error('relay ' + url));
    if (!alive) return;
    clearTimeout(rt); rt = setTimeout(() => { rt = null; if (alive) open(); }, backoff);
    backoff = Math.min(backoff * 2, 15000);
  };
  const open = () => {
    ok = false; buf = new Uint8Array(0);
    let me;
    try { me = ws = new WebSocket(url, 'mqtt'); } catch (e) { retry(); return; }
    me.binaryType = 'arraybuffer';
    me.onopen = () => me.send(pkt(0x10, [...str('MQTT'), 4, 2, 0, 120, ...str('ytdm' + netRid(16))]));   // clean session・keepalive 120秒
    me.onmessage = e => { if (ws === me && e.data instanceof ArrayBuffer) feed(new Uint8Array(e.data)); };
    me.onclose = () => { if (ws !== me) return; ok = false; clearInterval(ping); retry(); };
    me.onerror = () => { };
    setTimeout(() => { if (ws === me && !ok) me.close(); }, 6000);
  };
  open();
  return {
    ready, url,
    get up() { return ok; },
    kick() { if (alive && !ok && rt) { clearTimeout(rt); rt = null; backoff = 1000; open(); } },   // スマホでほかのアプリからもどってきた：すぐつなぎ直す
    sub(topic, fn) { subs.set(topic, fn); if (ok) send(subPkt(topic)); },
    unsub(topic) { if (!subs.delete(topic)) return; if (ok) send(pkt(0xa2, [0, 2, ...str(topic)])); },
    pub(topic, text) { if (ok) send(pkt(0x30, [...str(topic), ...netEnc.encode(text)])); },
    close() {
      alive = false; clearInterval(ping); clearTimeout(rt); bad(new Error('closed'));
      const w = ws; ws = null;
      if (w) { try { if (w.readyState === 1) w.send(new Uint8Array([0xe0, 0])); w.close(); } catch (e) { } }
    },
  };
}
// 中継の送り口：RELAY_GAP ごとに1回、ためた分を1通にして送る。build() が null なら何も送らない
function netRelayPump(build, gap) {
  let tm = null, last = 0;
  const flush = async () => { tm = null; last = performance.now(); if (await build()) kick(); };
  const kick = () => { if (!tm) tm = setTimeout(flush, Math.max(0, gap - (performance.now() - last))); };
  return { kick, stop() { clearTimeout(tm); tm = null; } };
}
/* ホスト：全部のブローカーで待ち受ける。ゲストの「はじめまして」は base/h に {f:ゲストID, d:パケット}。
   つながったあとは、ゲスト→ホスト base/h/ゲストID、ホスト→ゲスト base/g/ゲストID に {b:{ゲストID:パケット}}。どちらも暗号化。
   公開ブローカーは1接続で毎秒10通くらいまでなので、ホストはゲスト1人ごとに同じブローカーへ別の接続を作って使う（できるまでは待ち受けの接続で） */
function netRelayHost(base, key, onConn) {
  const conns = new Map();   // ゲストID → {c, link（はじめまして が来た接続）, out（いま使う接続）, own（その人専用の接続）}
  const links = NET_RELAYS.map(url => {
    const link = netRelayLink(url);
    link.sub(base + '/h', async text => {
      const env = await netUnseal(key, text);
      if (!env || typeof env.f !== 'string' || !/^g[a-z0-9]{16}$/.test(env.f) || typeof env.d !== 'string') return;
      let e = conns.get(env.f);
      if (e && e.c.closed) { conns.delete(env.f); e = null; }
      if (e) { if (e.link === link) e.c._recv(env.d); return; }
      let first = null; try { first = JSON.parse(env.d); } catch (x) { }
      if (!first || first.hi !== 1) return;   // 知らない人は「はじめまして」からだけ
      const gid = env.f, up = base + '/h/' + gid, down = base + '/g/' + gid;
      const recv = async t => { const v = await netUnseal(key, t); if (v && v.f === gid && typeof v.d === 'string' && !c.closed) c._recv(v.d); };
      const pump = netRelayPump(async () => {
        const str = c._build();
        if (str) e.out.pub(down, await netSeal(key, { b: { [gid]: str } }));
        return c._due();
      }, RELAY_GAP);
      const own = netRelayLink(url);
      const c = netConn({
        pid: gid, kind: 'relay', reliable: false, budget: RELAY_BUDGET, gap: RELAY_GAP, kick: pump.kick,
        raw: str => netSeal(key, { b: { [gid]: str } }).then(t => e.out.pub(down, t)),
        done: () => { pump.stop(); link.unsub(up); setTimeout(() => own.close(), 300); if (conns.get(gid) && conns.get(gid).c === c) conns.delete(gid); },
      });
      e = { c, link, out: link, own }; conns.set(gid, e);
      link.sub(up, recv);
      own.sub(up, recv);
      own.ready.then(() => { if (c.closed) return; e.out = own; link.unsub(up); }, () => { });
      pump.kick(); onConn(c);
    });
    return link;
  });
  return {
    links,
    close() { for (const e of conns.values()) e.own.close(); links.forEach(l => l.close()); },
    kick() { links.forEach(l => l.kick()); for (const e of conns.values()) e.own.kick(); },
  };
}
/* ゲスト：全部のブローカーに同時につないで「はじめまして」をくり返し送り、ホストから最初に返事が来たブローカーを使う */
function netJoinRelay(base, key, ctl, st) {
  return new Promise((res, rej) => {
    const gid = 'g' + netRid(16);
    let won = null, conn = null;
    const closeAll = keep => tries.forEach(t => { clearTimeout(t.hiT); if (t !== keep) t.link.close(); });
    const fail = msg => { if (won) return; won = 'x'; clearTimeout(timer); closeAll(null); rej(new Error(msg)); };
    const timer = setTimeout(() => fail(tries.some(t => t.up)
      ? '部屋が見つかりません。部屋番号と、部屋を作った人がゲームの画面を開いたままか確かめてください'
      : 'このネットワークから中継サーバーにつながりませんでした。ほかのWi-Fiやモバイル回線で試してください'), RELAY_JOIN_MS);
    ctl.fns.push(() => fail('cancel'));
    const tries = NET_RELAYS.map(url => {
      const t = { link: netRelayLink(url), up: false, hiT: null };
      t.link.ready.then(() => {
        if (won) return;
        t.up = true; st('relay', tries.filter(x => x.up).length);
        const hi = async () => { if (won) return; t.link.pub(base + '/h', await netSeal(key, { f: gid, d: '{"n":0,"hi":1}' })); t.hiT = setTimeout(hi, 1500); };
        hi();
      }, () => { });   // つながらなかったブローカー（ほかで入れればよい）
      t.link.sub(base + '/g/' + gid, async text => {
        if (won && won !== t) return;
        const env = await netUnseal(key, text);
        const d = env && env.b && typeof env.b === 'object' ? env.b[gid] : null;
        if (typeof d !== 'string') return;
        if (!won) {
          won = t; clearTimeout(timer); closeAll(t);
          const pump = netRelayPump(async () => {
            const str = conn._build();
            if (str) t.link.pub(base + '/h/' + gid, await netSeal(key, { f: gid, d: str }));
            return conn._due();
          }, RELAY_GAP);
          conn = netConn({
            pid: 'host', kind: 'relay', reliable: false, budget: RELAY_BUDGET, gap: RELAY_GAP, kick: pump.kick,
            raw: str => netSeal(key, { f: gid, d: str }).then(x => t.link.pub(base + '/h/' + gid, x)),
            done: () => { pump.stop(); setTimeout(() => t.link.close(), 300); },
          });
          conn.relayLink = t.link;
          res(conn);
        }
        if (won === t) conn._recv(d);
      });
      return t;
    });
  });
}

/* ---- 入口 ---- */
// ホスト：部屋を開く。onConn(NetConn) は新しいゲストがつながるたび。部屋番号がもう使われていたら Error（.taken）
async function netHostOpen(code, onConn) {
  const [hid, base, key] = await Promise.all([netPeerId(code), netTopic(code), netKey(code)]);
  const h = { code, peer: null, relay: netRelayHost(base, key, onConn) };
  const vis = () => {
    if (document.hidden) return;
    h.relay.kick();
    if (h.peer && h.peer.disconnected && !h.peer.destroyed) { try { h.peer.reconnect(); } catch (e) { } }
  };
  h.close = () => { document.removeEventListener('visibilitychange', vis); h.relay.close(); if (h.peer) { try { h.peer.destroy(); } catch (e) { } } };
  if (netCanDirect()) {
    try { await netLoadLib(); h.peer = await netDirectHost(hid, onConn); }
    catch (e) {
      if (e && e.type === 'unavailable-id') { h.close(); throw Object.assign(new Error('taken'), { taken: true }); }
      console.warn('[net] 直接は使えません。中継だけで待ちます', e && (e.type || e.message));
    }
  }
  if (!h.peer) {
    try { await Promise.any(h.relay.links.map(l => l.ready)); }
    catch (e) { h.close(); throw new Error('インターネットにつながりませんでした'); }
  }
  document.addEventListener('visibilitychange', vis);
  return h;
}
// ゲスト：部屋に入る。直接を8秒試し、だめなら中継を25秒。onStatus('direct'|'relay', 中継のつながった数)。戻り値の .cancel() でやめる
function netJoin(code, onStatus) {
  const ctl = { stopped: false, fns: [] };
  const st = (k, n) => { if (!ctl.stopped && onStatus) onStatus(k, n); };
  const p = (async () => {
    const [hid, base, key] = await Promise.all([netPeerId(code), netTopic(code), netKey(code)]);
    if (netCanDirect()) {
      try {
        st('direct');
        await netLoadLib();
        if (ctl.stopped) throw new Error('cancel');
        return await netJoinDirect(hid, ctl);
      } catch (e) { if (ctl.stopped) throw new Error('cancel'); }
    }
    st('relay', 0);
    return await netJoinRelay(base, key, ctl, st);
  })();
  p.cancel = () => { if (ctl.stopped) return; ctl.stopped = true; ctl.fns.forEach(f => f()); };
  return p;
}

/* ===================== 部屋と待合室 =====================
   ホストの端末が部屋の顔ぶれ（members）を持ち、変わるたびに {k:'room'} を全員へ送る。
   参加者→ホスト {k:'hello', ver, name} → {k:'welcome', pid, seat} か {k:'deny', why:'ver'|'full'|'playing'}
   参加者→ホスト {k:'pick', role, m, s, setNm}（役割とギア） */
const NET_MAX = { squad: 4, duel: 2, monster: 4 };   // monster：討伐の協力（2026-12-21）。人間はみんな部隊0、足りない分は NPC
const NET_TEAMS_SEG = [[2, '2（対決）', '2部隊'], ...TSEG.teams];
Object.assign(NET, { on: false, host: false, busy: false, me: '', code: '', name: '', mode: 'squad', phase: 'lobby', set: null,
  members: [], pidN: 0, h: null, hc: null, room: null, joining: null, pingT: 0, msg: '' });
const NET_KEYS = { squad: ['teams', 'size', 'dur', 'stage', 'tod', 'weather'], duel: ['bo', 'rdur', 'stage', 'tod', 'weather'], monster: ['mwave', 'stage', 'tod', 'weather'] };
const netModeOf = mode => mode === 'duel' || mode === 'monster' ? mode : 'squad';
const netSegOf = (k, mode) => k === 'teams' ? NET_TEAMS_SEG : k === 'stage' && mode === 'duel' ? TSEG.stage.filter(x => x[0] !== 'river') : TSEG[k];

function netLoadName() { try { return String(JSON.parse(localStorage.getItem('yotsudomoe_net') || '{}').name || ''); } catch (e) { return ''; } }
function netSaveName(n) { try { localStorage.setItem('yotsudomoe_net', JSON.stringify({ name: n })); } catch (e) { } }
const netClip = s => [...String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, '').trim()].slice(0, 12).join('');
function netUniqName(raw, seat, others) {   // 空なら「隊長」＋席の番号、同じ名前があれば (2)(3)…
  const base = netClip(raw) || '隊長' + (seat + 1);
  let nm = base, k = 2;
  while (others.some(m => m.name === nm)) nm = base + '(' + k++ + ')';
  return nm;
}
function netDenyText(why) {
  return why === 'ver' ? 'ゲームの版がちがいます。ページを読みなおしてください'
    : why === 'full' ? 'この部屋は満員です'
    : why === 'playing' ? '試合中なので入れません。終わるまで待ってください' : '入れませんでした';
}
function netDefaultSet(mode) {
  const set = {};
  for (const k of NET_KEYS[mode]) { const seg = netSegOf(k, mode), v = CFG[k]; set[k] = seg.some(x => x[0] === v) ? v : seg[0][0]; }
  return set;
}
function netPickOk(o) {   // 届いた役割・ギアを確かめる。おかしければ役割の初期
  const role = o && ROLES[o.role] ? o.role : ROLE_ORDER[0], R0 = ROLES[role];
  const hand = (a, d) => Array.isArray(a) && a.length === d.length && a.every(g => g == null || GEARS[g])
    && new Set(a.filter(Boolean)).size === a.filter(Boolean).length ? a.map(g => g || null) : null;
  let m = hand(o && o.m, R0.m), s = hand(o && o.s, R0.s);
  if (!m || !s || loadCost({ m, s }) > C.COST_MAX) { m = R0.m.slice(); s = R0.s.slice(); }
  return { role, m, s, setNm: netClip(o && o.setNm) };
}
function netMyPick() {   // タイトルでえらんでいる役割・ギア・マイセット
  const L = loadout(), cur = CFG.sets[CFG.cur];
  const clean = cur && cur.role === CFG.role && sameLo(cur, L);
  return { role: CFG.role, m: L.m.slice(), s: L.s.slice(), setNm: clean ? cur.nm : '' };
}
const netLobbyMembers = () => NET.host ? NET.members : NET.room ? NET.room.members : [];
const netRoomSettings = () => NET.host ? NET.set : NET.room ? NET.room.set : null;
function netCanStart() { const n = NET.members.length; return NET.on && NET.host && NET.phase === 'lobby' && (NET.mode === 'duel' ? n === 2 : n >= 2 && n <= NET_MAX[NET.mode]); }
function netRoomMsg() {
  return { k: 'room', code: NET.code, mode: NET.mode, set: NET.set, phase: NET.phase,
    members: NET.members.map(m => ({ pid: m.pid, name: m.name, seat: m.seat, team: m.team, role: m.role, setNm: m.setNm, link: m.link, ping: m.ping })) };
}
function netBroadcast(obj, ch) { for (const m of NET.members) if (m.c) m.c.send(ch || 'r', obj); }
function netRoomChanged() {
  if (!NET.host) return;
  NET.members.forEach((m, i) => { m.team = NET.mode === 'monster' ? 0 : i; });   // 部隊は席の順（ホスト0、入った順に1・2・3。抜けた席はつめる）。討伐はみんな部隊0
  if (NET.mode === 'squad' && NET.set.teams < NET.members.length) NET.set.teams = NET.members.length;   // 部隊数は人間の数以上
  NET.room = netRoomMsg(); netBroadcast(NET.room); netLobbyDraw();
}
function netSetRoom(k, v) {
  if (!NET.host || NET.phase !== 'lobby' || !NET_KEYS[NET.mode].includes(k)) return;
  const o = netSegOf(k, NET.mode).find(x => String(x[0]) === String(v)); if (!o) return;
  NET.set[k] = k === 'teams' ? Math.max(o[0], NET.members.length) : o[0];
  netRoomChanged();
}
// ホスト：通信なしで部屋の中身だけ作る（netCreate とテストから）
function netRoomOpen(mode, name) {
  netLeave(null, true);
  Object.assign(NET, { on: true, host: true, busy: false, me: 'host', mode: netModeOf(mode), phase: 'lobby', pidN: 0, msg: '' });
  NET.set = netDefaultSet(NET.mode);
  NET.name = netUniqName(name, 0, []);
  NET.members = [Object.assign({ pid: 'host', seat: 0, team: 0, name: NET.name, link: 'host', ping: 0, c: null }, netPickOk(netMyPick()))];
  NET.room = netRoomMsg();
  NET.pingT = setInterval(() => {   // 遅れの目安を2秒ごとに配りなおす（大きく変わったときだけ）。20秒返事のない人を外す（待合室・結果の画面でも）
    if (!NET.host) return;
    if (typeof netHostWatch === 'function') netHostWatch(performance.now());
    if (NET.phase !== 'lobby') return;
    let ch = false;
    for (const m of NET.members) if (m.c) { const p = Math.round(m.c.rtt); if (Math.abs(p - m.ping) > 15) { m.ping = p; ch = true; } }
    if (ch) netRoomChanged();
  }, 2000);
}
// ホスト：新しくつながった人を受けつける
function netHostAccept(c) {
  let mem = null;
  const t = setTimeout(() => { if (!mem) c.close(); }, 20000);
  c.on((ch, o) => {
    if (!NET.on || !NET.host) return;
    if (!mem) {
      if (o.k !== 'hello') return;
      clearTimeout(t);
      const why = o.ver !== NET_VER ? 'ver' : NET.phase !== 'lobby' ? 'playing' : NET.members.length >= NET_MAX[NET.mode] ? 'full' : '';
      if (why) { c.send('r', { k: 'deny', why }); setTimeout(() => c.close(), 1500); return; }
      let seat = 1; while (NET.members.some(m => m.seat === seat)) seat++;
      mem = Object.assign({ pid: 'p' + (++NET.pidN), seat, team: seat, name: netUniqName(o.name, seat, NET.members), link: c.kind === 'relay' ? 'relay' : 'direct', ping: Math.round(c.rtt), c }, netPickOk(null));
      NET.members.push(mem); NET.members.sort((a, b) => a.seat - b.seat);
      c.send('r', { k: 'welcome', pid: mem.pid, seat });
      netRoomChanged();
      return;
    }
    if (o.k === 'pick') { if (NET.phase === 'lobby' && ROLES[o.role]) { Object.assign(mem, netPickOk(o)); netRoomChanged(); } return; }
    if (typeof netGameHostMsg === 'function') netGameHostMsg(mem, ch, o);
  });
  c.onClose(why => {
    clearTimeout(t);
    if (!mem || !NET.members.includes(mem)) return;
    NET.members.splice(NET.members.indexOf(mem), 1);
    if (NET.phase === 'lobby') netRoomChanged();
    else if (typeof netDropPeer === 'function') netDropPeer(mem, why);
  });
}
// 参加者：ホストへの接続ができたら名乗る
function netGuestBegin(c) {
  Object.assign(NET, { on: true, host: false, busy: false, hc: c, phase: 'lobby', room: null, me: '', members: [] });
  c.on((ch, o) => {
    if (NET.hc !== c) return;
    if (o.k === 'welcome') { NET.me = o.pid; c.send('r', Object.assign({ k: 'pick' }, netMyPick())); }
    else if (o.k === 'deny') netLeave(netDenyText(o.why));
    else if (o.k === 'room') { NET.room = o; NET.mode = o.mode; NET.set = o.set; NET.code = o.code || NET.code; netLobbyDraw(); }
    else if (typeof netGameGuestMsg === 'function') netGameGuestMsg(ch, o);
  });
  c.onClose(why => { if (NET.hc === c) netLeave(why === 'bye' ? '部屋を作った人が部屋を閉じました' : '部屋を作った人との通信が切れました'); });
  clearInterval(NET.pingT);
  NET.pingT = setInterval(() => { if (NET.hc === c && typeof netGuestLinkWatch === 'function') netGuestLinkWatch(performance.now()); }, 1000);   // 何も届かなくなったら抜ける（どの画面でも）
  c.send('r', { k: 'hello', ver: NET_VER, name: NET.name });
}
// 部屋を出る（全部閉じてタイトルへ）。msg はタイトルに出す文。quiet：画面を変えない
function netLeave(msg, quiet) {
  if (NET.joining) { const j = NET.joining; NET.joining = null; j.cancel(); }
  for (const m of NET.members) if (m.c) m.c.close();
  if (NET.hc) { const c = NET.hc; NET.hc = null; c.close(); }
  if (NET.h) { const h = NET.h; NET.h = null; setTimeout(() => h.close(), 300); }
  clearInterval(NET.pingT);
  Object.assign(NET, { on: false, host: false, busy: false, me: '', code: '', members: [], room: null, phase: 'lobby', set: null, msg: msg || '' });
  if (typeof netGameLeave === 'function') netGameLeave();
  if (quiet) return;
  const lb = $('#lobby'); if (lb) lb.classList.add('hide');
  if ($('#title') && (!lb || !S)) $('#title').classList.remove('hide');
  netTitleMsg(msg || '');
}

/* ---- 入口（タイトルのオンラインの欄から） ---- */
function netTitleMsg(t) {
  const el = $('#onMsg'); if (!el) return;
  el.textContent = t || '';
  const cb = $('#onCancel'); if (cb) cb.classList.toggle('hide', !NET.busy);
}
function netTakeName() { const el = $('#onName'), n = netClip(el ? el.value : netLoadName()); if (el) netSaveName(n); return n; }
async function netCreate(mode) {
  if (NET.on || NET.busy) return;
  const name = netTakeName();
  NET.busy = true; netTitleMsg('部屋を作っています…');
  for (let i = 0; i < 5; i++) {
    const code = netNewCode();
    try {
      const h = await netHostOpen(code, c => netHostAccept(c));
      if (!NET.busy) { h.close(); return; }   // 待っている間に「やめる」
      netRoomOpen(mode, name); NET.h = h; NET.code = code; NET.room = netRoomMsg();
      netLobbyOpen(true);
      return;
    } catch (e) {
      if (!e || !e.taken) { NET.busy = false; netTitleMsg('部屋を作れませんでした。' + (e && e.message ? e.message : '')); return; }
    }
  }
  NET.busy = false; netTitleMsg('部屋を作れませんでした。もう一度ためしてください');
}
function netJoinRoom(raw) {
  if (NET.on || NET.busy) return;
  const code = String(raw || '').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) { netTitleMsg('部屋番号は6文字です'); return; }
  NET.name = netTakeName();
  NET.busy = true; netTitleMsg('直接つないでいます…');
  const p = netJoin(code, (k, n) => netTitleMsg(k === 'direct' ? '直接つないでいます…' : '中継でつないでいます…' + (n ? '（中継サーバー ' + n + ' か所につながりました。部屋の返事を待っています）' : '')));
  NET.joining = p;
  p.then(c => {
    if (NET.joining !== p) { c.close(); return; }
    NET.joining = null; NET.code = code;
    netGuestBegin(c); netLobbyOpen(false);
  }, e => {
    if (NET.joining !== p) return;
    NET.joining = null; NET.busy = false;
    netTitleMsg(e && e.message !== 'cancel' ? e.message : '');
  });
}
function netCancel() { if (NET.joining) { const j = NET.joining; NET.joining = null; j.cancel(); } NET.busy = false; netTitleMsg(''); }

/* ---- 待合室の画面 ---- */
function netLobbyOpen() {
  $('#title').classList.add('hide');
  $('#lobby').classList.remove('hide');
  netLobbyDraw();
}
function netSendPick() {
  const p = netMyPick();
  if (NET.host) { Object.assign(NET.members[0], netPickOk(p)); netRoomChanged(); }
  else if (NET.hc) NET.hc.send('r', Object.assign({ k: 'pick' }, p));
  netLobbyDraw();
}
function netLinkText(m) {
  return m.link === 'host' ? '部屋を作った人' : m.link === 'relay' ? '中継・少し遅れます ' + (m.ping ? m.ping + 'ms' : '') : '直接 ' + (m.ping ? m.ping + 'ms' : '');
}
function netLobbyDraw() {
  const el = $('#lobby'); if (!el || el.classList.contains('hide') || !NET.on) return;
  const R = NET.host ? netRoomMsg() : NET.room;
  if (!R) { el.innerHTML = `<div class="sheet lob"><header class="lh"><span class="live">オンライン対戦</span><h1>待合室</h1></header><p class="lwait">部屋に入っています…</p><div class="go"><button id="lLeave">部屋を出る</button></div></div>`; $('#lLeave').onclick = () => netLeave(); return; }
  const max = NET_MAX[R.mode], me = NET.host ? 'host' : NET.me;
  const seats = [];
  for (let i = 0; i < max; i++) {
    const m = R.members.find(x => x.seat === i);
    if (!m) { seats.push(`<li class="empty"><i class="tc"></i><b>空き</b></li>`); continue; }
    const T = TEAMS[m.team] || TEAMS[0];
    seats.push(`<li style="--tc:${T.col}"><i class="tc"></i><span class="tn">${T.nm}</span><b>${esc(m.name)}</b>${m.pid === me ? '<em class="you">あなた</em>' : ''}` +
      `<span class="rl">${esc(ROLES[m.role] ? ROLES[m.role].nm : '')}${m.setNm ? '<small>' + esc(m.setNm) + '</small>' : ''}</span><span class="lk${m.link === 'relay' ? ' slow' : ''}">${netLinkText(m)}</span></li>`);
  }
  const seg = k => `<div class="row"><label>${({ teams: '部隊の数', size: '1部隊の人数', dur: '試合時間', bo: '勝負', rdur: '1本の時間', mwave: '波の数', stage: 'ステージ', tod: '時間帯', weather: '天気' })[k]}</label><div class="seg" data-k="${k}">` +
    netSegOf(k, R.mode).map(([v, t]) => `<b data-v="${v}" class="${String(R.set[k]) === String(v) ? 'on' : ''}">${t}</b>`).join('') + '</div></div>';
  const short = k => { const o = netSegOf(k, R.mode).find(x => String(x[0]) === String(R.set[k])); return o ? o[2] || o[1] : ''; };
  const setH = NET.host ? `<section class="cfg">${NET_KEYS[R.mode].map(seg).join('')}</section>`
    : `<div class="msum"><span>${NET_KEYS[R.mode].map(short).filter(Boolean).map(x => `<em>${x}</em>`).join('<i>・</i>')}</span></div>`;
  const pk = netMyPick();
  const sets = CFG.sets.map((st, i) => `<button class="chip set${pk.setNm && i === CFG.cur ? ' on' : ''}" type="button" data-i="${i}">${esc(st.nm)}</button>`).join('') || '<span class="none">タイトルの「装備」で保存したセットがここに並びます</span>';
  const roles = ROLE_ORDER.map(r => `<button class="chip${!pk.setNm && r === pk.role ? ' on' : ''}" type="button" data-r="${r}">${ROLES[r].nm}</button>`).join('');
  const n = R.members.length, can = netCanStart();
  const why = NET.host && !can ? (R.mode === 'duel' ? '相手が入るのを待っています' : 'もうひとり入ると始められます') : '';
  const tch = typeof tchDevice === 'function' && tchDevice();
  el.innerHTML = `<div class="sheet lob">
    <header class="lh"><span class="live">オンライン対戦</span><h1>待合室</h1><p class="sub">${R.mode === 'duel' ? '1対1' : R.mode === 'monster' ? '討伐（協力）― 人間はみんな同じ部隊。4人にたりない分はNPC。敵性体の波を勝ちぬく' : '部隊戦 ― 人間はそれぞれ別の部隊の隊長。ほかの隊員はNPC'}</p></header>
    <div class="lcode"><label>部屋番号</label><b id="lCode">${esc(R.code || '')}</b><button class="chip" id="lCopy" type="button">写す</button>${/^https?:$/.test(location.protocol) ? '<button class="chip" id="lLink" type="button">招待リンクを写す</button>' : ''}</div>
    <p class="lnote">${NET.host ? 'この番号を友だちに伝えてね。友だちはタイトルの「オンライン」から番号を打って入る。' : 'ホストが試合を始めるのを待っています。'}</p>
    <h2>顔ぶれ <small>${n} / ${max} 人</small></h2>
    <ol class="lmem">${seats.join('')}</ol>
    <h2>試合の設定 <small>${NET.host ? '' : '部屋を作った人が決めます'}</small></h2>
    ${setH}
    <h2>自分の装備 <small>${esc(ROLES[pk.role].nm)}${pk.setNm ? '「' + esc(pk.setNm) + '」' : 'の初期の組み合わせ'}</small></h2>
    <div class="prow"><label>マイセット</label><div class="chips" id="lSets">${sets}</div></div>
    <div class="prow"><label>役割</label><div class="chips" id="lRoles">${roles}</div></div>
    ${NET.host ? `<p class="lwarn">この画面を切りかえると、全員の試合が止まります。</p>${tch ? '<p class="lwarn">ホストはパソコンがおすすめ（スマホは別のアプリを開くと止まります）。</p>' : ''}` : ''}
    <div class="go">${NET.host ? `<button id="lStart" class="main"${can ? '' : ' disabled'}>開始</button>` : ''}<button id="lLeave">部屋を出る</button></div>
    <p class="lmsg" id="lMsg">${why}</p>
  </div>`;
  el.querySelectorAll('.cfg .seg').forEach(sg => sg.querySelectorAll('b').forEach(b => b.onclick = () => netSetRoom(sg.dataset.k, b.dataset.v)));
  el.querySelectorAll('#lSets .chip.set').forEach(b => b.onclick = () => { useSet(+b.dataset.i); netSendPick(); });
  el.querySelectorAll('#lRoles .chip').forEach(b => b.onclick = () => { CFG.role = b.dataset.r; CFG.m = null; CFG.s = null; CFG.cur = -1; saveCfg(); if (typeof refreshTitle === 'function') refreshTitle(); netSendPick(); });
  $('#lCopy').onclick = () => netCopy(R.code, $('#lCopy'));
  if ($('#lLink')) $('#lLink').onclick = () => netCopy(location.href.split('#')[0] + '#room=' + R.code, $('#lLink'));
  $('#lLeave').onclick = () => netLeave();
  if ($('#lStart')) $('#lStart').onclick = () => { if (netCanStart() && typeof netHostStart === 'function') netHostStart(); };
}
function netCopy(text, btn) {
  const lab = btn.textContent, ok = () => { btn.textContent = '写しました'; setTimeout(() => { btn.textContent = lab; }, 1200); };
  const fb = () => { const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(ta); ta.select(); try { if (document.execCommand('copy')) ok(); } catch (e) { } ta.remove(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fb); else fb();
}
// 招待リンク（#room=番号）で開いたら、オンラインの欄に番号を入れておく
(function () {
  if ($('#onName') && !$('#onName').value) $('#onName').value = netLoadName();
  const m = /room=([A-Za-z0-9]{6})/.exec(location.hash || '');
  if (!m || !$('#onCode')) return;
  TT.online = true; refreshTitle(); $('#onCode').value = m[1].toUpperCase();
})();