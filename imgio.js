// Mira Studio (bản Windows): chép thông tin chụp (EXIF) sang ảnh xuất và ghi TIFF / PNG 16-bit, thuần JavaScript.
// Bản Mac dùng bin/mira-raw cho các việc này. Không chép GPS (riêng tư khi giao ảnh cho khách), hướng xoay, ghi chú riêng của máy.
const fsp = require('fs/promises'), zlib = require('zlib'), { promisify } = require('util');
const deflate = promisify(zlib.deflate);
const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
const KEEP0 = new Set([0x010e, 0x010f, 0x0110, 0x0132, 0x013b, 0x8298]); // mô tả, hãng, máy, ngày, tác giả, bản quyền
const SKIP = new Set([0x927c, 0x9286, 0xa001, 0x9101, 0xa000, 0x9000, 0xa002, 0xa003, 0xa005, 0x9102, 0x9217]);
// Đọc một khối kiểu TIFF: get(vị trí, số byte) → Buffer
async function readTiff(get, wantIfd = null) {
  const h = await get(0, 8); if (h.length < 8) return null; const le = h[0] === 0x49; if (!(le ? h[1] === 0x49 : h[0] === 0x4d && h[1] === 0x4d)) return null;
  const u16 = (b, o) => le ? b.readUInt16LE(o) : b.readUInt16BE(o), u32 = (b, o) => le ? b.readUInt32LE(o) : b.readUInt32BE(o);
  const dir = async off => { const out = new Map(); if (!off) return out; const n = (await get(off, 2)); if (n.length < 2) return out; const c = u16(n, 0); if (c > 600) return out; const b = await get(off + 2, c * 12);
    for (let i = 0; i + 12 <= b.length; i += 12) { const tag = u16(b, i), type = u16(b, i + 2), cnt = u32(b, i + 4), sz = SIZE[type]; if (!sz || cnt * sz > 4096) continue; const len = cnt * sz; let d = len <= 4 ? b.subarray(i + 8, i + 8 + len) : await get(u32(b, i + 8), len); if (d.length < len) continue; d = Buffer.from(d);
      if (!le) { const w = type === 5 || type === 10 ? 4 : sz; if (w === 2) d.swap16(); else if (w === 4) d.swap32(); else if (w === 8) d.swap64(); } out.set(tag, { type, cnt, d }); } return out; };
  const r = await dir(u32(h, 4)); if (wantIfd) return r; const ep = r.get(0x8769), ex = ep ? await dir(ep.d.readUInt32LE(0)) : new Map(); return { a: r, e: ex };
}
const sub = (get, base) => (o, n) => get(base + o, n);
async function readExif(file) {
  const fh = await fsp.open(file, 'r');
  try { return await scan(fh); } finally { await fh.close(); }
}
async function scan(fh) {
    const size = (await fh.stat()).size, get = async (o, n) => { if (o < 0 || o >= size || n <= 0) return Buffer.alloc(0); const b = Buffer.alloc(Math.min(n, size - o)); const { bytesRead } = await fh.read(b, 0, b.length, o); return b.subarray(0, bytesRead); };
    const h = await get(0, 16);
    const jpeg = async base => { let p = base + 2; for (let i = 0; i < 40; i++) { const m = await get(p, 10); if (m.length < 10 || m[0] !== 0xff || m[1] === 0xda) return null; if (m[1] === 0xe1 && m.toString('latin1', 4, 8) === 'Exif') return readTiff(sub(get, p + 10)); p += 2 + m.readUInt16BE(2); } return null; };
    if (h[0] === 0xff && h[1] === 0xd8) return jpeg(0);
    if (h.toString('latin1', 0, 8) === 'FUJIFILM') return jpeg((await get(84, 4)).readUInt32BE(0));
    if (h.toString('latin1', 1, 4) === 'PNG') { let p = 8; for (let i = 0; i < 60; i++) { const c = await get(p, 8); if (c.length < 8) return null; const n = c.readUInt32BE(0), t = c.toString('latin1', 4, 8); if (t === 'eXIf') return readTiff(sub(get, p + 8)); if (t === 'IDAT' || t === 'IEND') return null; p += 12 + n; } return null; }
    if (h.toString('latin1', 4, 8) === 'ftyp') { const head = await get(0, 1 << 21); // CR3: khối CMT1 (máy) + CMT2 (thông số) · HEIC: khối Exif
      const c1 = head.indexOf('CMT1'), c2 = head.indexOf('CMT2'); if (c1 > 0 && c2 > 0) return { a: await readTiff(sub(get, c1 + 4), 1) || new Map(), e: await readTiff(sub(get, c2 + 4), 1) || new Map() };
      for (let i = head.indexOf('Exif\0\0'); i >= 0; i = head.indexOf('Exif\0\0', i + 6)) { const r = await readTiff(sub(get, i + 6)); if (r) return r; } return null; }
    return readTiff(get);
}
// Danh sách thẻ sẽ ghi (số kiểu little-endian)
async function shot(file) {
  const r = file ? await readExif(file).catch(() => null) : null; if (!r) return null;
  const a = new Map([...r.a].filter(([t]) => KEEP0.has(t))), e = new Map([...r.e].filter(([t, v]) => !SKIP.has(t) && v.d.length)); if (!a.size && !e.size) return null;
  const sw = Buffer.from('Mira Studio\0'); a.set(0x0131, { type: 2, cnt: sw.length, d: sw }); e.set(0x9000, { type: 7, cnt: 4, d: Buffer.from('0232') }); e.set(0xa001, { type: 3, cnt: 1, d: Buffer.from([1, 0]) }); return { a, e, n: a.size + e.size };
}
// Xếp các bảng thẻ thành khối TIFF; base: vị trí khối trong tệp
function ifds(a, e, base) {
  if (e?.size) a = new Map(a).set(0x8769, { type: 4, cnt: 1, d: Buffer.alloc(4) });
  const put = (m, at) => { const T = [...m].sort((p, q) => p[0] - q[0]), h = Buffer.alloc(2 + T.length * 12 + 4), ext = []; let x = at + h.length; h.writeUInt16LE(T.length, 0); T.forEach(([t, v], i) => { const o = 2 + i * 12; h.writeUInt16LE(t, o); h.writeUInt16LE(v.type, o + 2); h.writeUInt32LE(v.cnt, o + 4); if (v.d.length <= 4) v.d.copy(h, o + 8); else { h.writeUInt32LE(x, o + 8); const b = v.d.length & 1 ? Buffer.concat([v.d, Buffer.alloc(1)]) : v.d; ext.push(b); x += b.length; } }); return Buffer.concat([h, ...ext]); };
  const A = put(a, base); if (!e?.size) return A; a.get(0x8769).d.writeUInt32LE(base + A.length); return Buffer.concat([put(a, base), put(e, base + A.length)]);
}
const blob = s => Buffer.concat([Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0]), ifds(s.a, s.e, 8)]);
function chunk(type, d) { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(type, 4, 'latin1'); d.copy(o, 8); o.writeUInt32BE(zlib.crc32(o.subarray(4, 8 + d.length)), 8 + d.length); return o; }
async function copyMeta(from, file) {
  const s = await shot(from); if (!s) return 0; const b = await fsp.readFile(file), x = blob(s); let o;
  if (b[0] === 0xff && b[1] === 0xd8) { if (x.length > 65000) return 0; let p = 2; if (b[p + 1] === 0xe0) p += 2 + b.readUInt16BE(p + 2); const h = Buffer.from([0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0]); h.writeUInt16BE(x.length + 8, 2); o = [b.subarray(0, p), h, x, b.subarray(p)]; }
  else if (b.toString('latin1', 1, 4) === 'PNG') { const p = 8 + 12 + b.readUInt32BE(8); o = [b.subarray(0, p), chunk('eXIf', x), b.subarray(p)]; }
  else return 0;
  const tmp = file + '.meta.tmp'; try { await fsp.writeFile(tmp, Buffer.concat(o)); await fsp.rename(tmp, file); } finally { fsp.unlink(tmp).catch(() => {}); } return s.n;
}
// buf: điểm ảnh 16-bit little-endian, ch = 3 hoặc 4
async function encode16(target, buf, w, h, ch, fmt, from) {
  if (buf.length !== w * h * ch * 2) throw new Error('Sai cỡ ảnh'); const s = await shot(from), row = w * ch * 2;
  if (fmt === 'png') { const out = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])], ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 16; ih[9] = ch === 4 ? 6 : 2; out.push(chunk('IHDR', ih), chunk('sRGB', Buffer.from([0]))); if (s) out.push(chunk('eXIf', blob(s)));
    const z = zlib.createDeflate({ level: 4 }), parts = []; z.on('data', d => parts.push(d)); const end = new Promise((ok, no) => { z.on('end', ok); z.on('error', no); });
    for (let y = 0; y < h; y++) { const o = Buffer.alloc(row + 1); o[0] = 1; for (let i = 0; i < row; i += 2) { const hi = buf[y * row + i + 1], lo = buf[y * row + i], p = i - ch * 2; o[i + 1] = hi - (p < 0 ? 0 : buf[y * row + p + 1]); o[i + 2] = lo - (p < 0 ? 0 : buf[y * row + p]); } if (!z.write(o)) await new Promise(r => z.once('drain', r)); }
    z.end(); await end; for (const d of parts) out.push(chunk('IDAT', d)); out.push(chunk('IEND', Buffer.alloc(0))); return fsp.writeFile(target, Buffer.concat(out)); }
  // TIFF: nén Deflate + dự đoán theo hàng (Photoshop, Lightroom, Windows đều mở được), không mất chi tiết
  const RS = 128, n = Math.ceil(h / RS), strips = new Array(n); let k = 0;
  const work = async () => { while (k < n) { const i = k++, y0 = i * RS, y1 = Math.min(h, y0 + RS), d = Buffer.alloc((y1 - y0) * row), S = new Uint16Array(buf.buffer.slice(buf.byteOffset + y0 * row, buf.byteOffset + y1 * row)), D = new Uint16Array(d.buffer, d.byteOffset, d.length / 2), q = w * ch; for (let y = 0; y < y1 - y0; y++) for (let x = 0; x < q; x++) D[y * q + x] = S[y * q + x] - (x < ch ? 0 : S[y * q + x - ch]); strips[i] = await deflate(d, { level: 4 }); } };
  await Promise.all([work(), work(), work(), work()]);
  const sh = (...v) => { const d = Buffer.alloc(v.length * 2); v.forEach((x, i) => d.writeUInt16LE(x, i * 2)); return { type: 3, cnt: v.length, d }; }, lg = v => { const d = Buffer.alloc(v.length * 4); v.forEach((x, i) => d.writeUInt32LE(x, i * 4)); return { type: 4, cnt: v.length, d }; };
  const A = new Map(s?.a || []), at = []; let p = 8; for (const b of strips) { at.push(p); p += b.length + (b.length & 1); } const c = Array(ch).fill(0);
  for (const [t, v] of [[256, lg([w])], [257, lg([h])], [258, sh(...c.map(() => 16))], [259, sh(8)], [262, sh(2)], [273, lg(at)], [277, sh(ch)], [278, lg([RS])], [279, lg(strips.map(b => b.length))], [284, sh(1)], [317, sh(2)], ...(ch === 4 ? [[338, sh(2)]] : []), [339, sh(...c.map(() => 1))]]) A.set(t, v);
  const hd = Buffer.from([0x49, 0x49, 42, 0, 0, 0, 0, 0]); hd.writeUInt32LE(p, 4); await fsp.writeFile(target, Buffer.concat([hd, ...strips.flatMap(b => b.length & 1 ? [b, Buffer.alloc(1)] : [b]), ifds(A, s?.e, p)]));
}
module.exports = { copyMeta, encode16, readExif, shot };
