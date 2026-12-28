// Tự tạo ảnh thử cho bài kiểm tra bản Windows (không dùng ảnh thật): test.dng (RAW giả lập, bảng màu đã biết) và scene.tif (TIFF 16-bit)
const fs = require('fs'), path = require('path'), IO = require('../imgio');
const PATCH = [[.45,.32,.26],[.77,.58,.51],[.38,.48,.61],[.34,.42,.26],[.52,.5,.69],[.4,.74,.67],[.85,.48,.17],[.31,.36,.65],[.76,.35,.38],[.36,.24,.42],[.62,.74,.25],[.88,.64,.18],[.22,.24,.58],[.27,.58,.29],[.69,.2,.23],[.92,.78,.12],[.73,.33,.58],[.2,.52,.63],[.95,.95,.95],[.78,.78,.78],[.63,.63,.63],[.47,.47,.47],[.33,.33,.33],[.2,.2,.2]];
const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, mul = (M, v) => M.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const CM = [[.7374, -.2389, -.0551], [-.5435, 1.3162, .2519], [-.1006, .1795, .6552]], S2X = [[.4124564, .3575761, .1804375], [.2126729, .7151522, .072175], [.0193339, .119192, .9503041]];
// ma trận màu Sony A7 V (ILCE-7M5) trong LibRaw: tệp .arw giả lập không kèm bảng màu, bộ rửa phải tự nhận ra máy
const CM0 = CM, CM5 = [[.9089, -.3577, -.0787], [-.3563, 1.1326, .2557], [-.0114, .0928, .5904]];
function dng(file, sony) {
  const CM = sony ? CM5 : CM0;
  const W = 1600, H = 1200, wp = mul(CM, mul(S2X, [1, 1, 1])), mx = Math.max(...wp), N = wp.map(v => v / mx), px = Buffer.alloc(W * H * 2), cam = PATCH.map(p => mul(CM, mul(S2X, p.map(lin))).map(v => Math.max(0, v / mx)));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = cam[(y * 4 / H | 0) * 6 + (x * 6 / W | 0)], k = (y & 1) + (x & 1); px.writeUInt16LE(sony ? 512 + Math.round(Math.min(1, c[k]) * 15871) : Math.min(65535, Math.round(c[k] * 65535)), (y * W + x) * 2); }
  const T = [], ext = [], at = 8 + 2 + 23 * 12 + 4; let ep = at; const add = (t, type, cnt, d) => { T.push([t, type, cnt, d]); };
  const sh = (...v) => { const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeUInt16LE(x, i * 2)); return b; }, lg = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; }, rt = (v, s) => { const b = Buffer.alloc(v.length * 8); v.forEach((x, i) => { s ? b.writeInt32LE(Math.round(x * 1e4), i * 8) : b.writeUInt32LE(Math.round(x * 1e6), i * 8); b.writeUInt32LE(s ? 1e4 : 1e6, i * 8 + 4); }); return b; }, as = s => Buffer.from(s + '\0');
  add(254, 4, 1, lg(0)); add(256, 4, 1, lg(W)); add(257, 4, 1, lg(H)); add(258, 3, 1, sh(16)); add(259, 3, 1, sh(1)); add(262, 3, 1, sh(32803)); add(271, 2, 5, as('Mira')); add(272, 2, 5, as('Test')); add(273, 4, 1, null); add(274, 3, 1, sh(1)); add(277, 3, 1, sh(1)); add(278, 4, 1, lg(H)); add(279, 4, 1, lg(px.length)); add(284, 3, 1, sh(1));
  add(33421, 3, 2, sh(2, 2)); add(33422, 1, 4, Buffer.from([0, 1, 1, 2])); add(50706, 1, 4, Buffer.from([1, 4, 0, 0])); add(50708, 2, 10, as('Mira Test')); add(50714, 3, 1, sh(0)); add(50717, 4, 1, lg(65535)); add(50721, 10, 9, rt(CM.flat(), true)); add(50728, 5, 3, rt(N)); add(50778, 3, 1, sh(21));
  if (sony) { const no = new Set([50706, 50708, 50714, 50717, 50721, 50728, 50778]); T.splice(0, T.length, ...T.filter(t => !no.has(t[0]))); const m = T.find(t => t[0] === 271), o = T.find(t => t[0] === 272); m[3] = as('SONY'); m[2] = 5; o[3] = as(sony); o[2] = sony.length + 1; add(0x7310, 3, 4, sh(512, 512, 512, 512)); add(0x7313, 8, 4, sh(...[0, 1, 1, 2].map(k => Math.round(1024 / N[k])))); T.sort((a, b) => a[0] - b[0]); }
  for (const t of T) if (t[3] && t[3].length > 4) { const o = ep; ext.push(t[3]); if (t[3].length & 1) ext.push(Buffer.alloc(1)); ep += t[3].length + (t[3].length & 1); t[3] = lg(o); }
  T.find(t => t[0] === 273)[3] = lg(ep); const h = Buffer.alloc(at); h.write('II'); h.writeUInt16LE(42, 2); h.writeUInt32LE(8, 4); h.writeUInt16LE(T.length, 8); T.forEach(([t, ty, c, d], i) => { const o = 10 + i * 12; h.writeUInt16LE(t, o); h.writeUInt16LE(ty, o + 2); h.writeUInt32LE(c, o + 4); d.copy(h, o + 8); });
  if (T.length !== (sony ? 18 : 23)) throw new Error('đếm thẻ ' + T.length); fs.writeFileSync(file, Buffer.concat([h, ...ext, px]));
}
// cảnh vẽ tay: trời chuyển màu, bãi cỏ, quả bóng đỏ có bóng đổ
function scene(W, H) {
  const b = Buffer.alloc(W * H * 6); let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, hz = H * .55, cx = W * .5, cy = H * .62, R = H * .16;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let c; if (y < hz) { const t = y / hz; c = [.45 + .35 * t, .62 + .24 * t, .86 + .08 * t]; } else { const n = (rnd() - .5) * .16 + Math.sin(x * .21 + y * .13) * .03; c = [.3 + n, .46 + n, .2 + n * .7]; const e = ((x - cx) / (R * 1.3)) ** 2 + ((y - cy - R) / (R * .28)) ** 2; if (e < 1) c = c.map(v => v * (.45 + .55 * e)); }
    const d = Math.hypot(x - cx, y - cy) / R; if (d < 1) { const l = 1 - .55 * Math.hypot(x - cx + R * .35, y - cy + R * .4) / R / 1.5; c = [.86 * l, .14 * l, .13 * l]; } const o = (y * W + x) * 6; for (let k = 0; k < 3; k++) b.writeUInt16LE(Math.max(0, Math.min(65535, Math.round((c[k] + (rnd() - .5) * .012) * 65535))), o + k * 2); }
  return b;
}
(async () => { const D = process.argv[2]; fs.mkdirSync(D, { recursive: true }); dng(path.join(D, 'test.dng')); dng(path.join(D, 'sony.arw'), 'ILCE-7M5'); dng(path.join(D, 'la.arw'), 'ILCE-9999'); await IO.encode16(path.join(D, 'cảnh thử.tif'), scene(2400, 1600), 2400, 1600, 3, 'tif'); await IO.encode16(path.join(D, 'scene.png'), scene(1500, 1000), 1500, 1000, 3, 'png'); fs.writeFileSync(path.join(D, 'patch.json'), JSON.stringify(PATCH)); console.log('ok'); })();
