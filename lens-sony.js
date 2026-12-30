// Bảng sửa méo ống kính mà máy Sony ghi sẵn trong từng tệp ARW (thẻ 0x7037): 16 mức theo khoảng cách tới tâm ảnh.
// macOS chưa có thông số ống kính cho các máy mới (A7 V…), LibRaw trên Windows cũng không tự sửa → app đọc bảng này và tự sửa.
// Bảng tối góc (0x7032) không dùng: đo với ảnh JPEG của chính máy thì phần tối góc đã đúng sẵn, bù thêm sẽ sáng quá.
const fsp = require('fs/promises');
const memo = new Map();
async function read(file) {
  const h = await fsp.open(file, 'r');
  try {
    const at = async (o, n) => { const b = Buffer.alloc(n); await h.read(b, 0, n, o); return b; }, b0 = await at(0, 8), le = b0.toString('latin1', 0, 2) === 'II'; if (!le && b0.toString('latin1', 0, 2) !== 'MM') return null;
    const u16 = (b, o) => le ? b.readUInt16LE(o) : b.readUInt16BE(o), i16 = (b, o) => le ? b.readInt16LE(o) : b.readInt16BE(o), u32 = (b, o) => le ? b.readUInt32LE(o) : b.readUInt32BE(o), Q = [u32(b0, 4)], seen = new Set();
    while (Q.length && seen.size < 24) { const o = Q.shift(); if (!o || seen.has(o)) continue; seen.add(o); const n = u16(await at(o, 2), 0); if (!n || n > 400) continue; const d = await at(o + 2, n * 12 + 4);
      for (let i = 0; i < n; i++) { const e = i * 12, tag = u16(d, e), c = u32(d, e + 4);
        if (tag === 0x7037 && u16(d, e + 2) === 8 && c >= 12 && c <= 40) { const b = await at(u32(d, e + 8), c * 2), k = i16(b, 0), v = []; for (let j = 1; j < c && j <= k; j++) v.push(i16(b, j * 2)); return v.length === k && k >= 11 && v.every(x => Math.abs(x) < 6000) && v.some(x => Math.abs(x) > 4) ? v : null; }
        if (tag === 330 && c > 0 && c < 9) { if (c === 1) Q.push(u32(d, e + 8)); else { const b = await at(u32(d, e + 8), c * 4); for (let j = 0; j < c; j++) Q.push(u32(b, j * 4)); } } }
      Q.push(u32(d, n * 12)); }
    return null;
  } finally { await h.close(); }
}
const table = file => { if (!/\.arw$/i.test(file)) return Promise.resolve(null); let q = memo.get(file); if (!q) { memo.set(file, q = read(file).catch(() => null)); if (memo.size > 3000) memo.delete(memo.keys().next().value); } return q; };
module.exports = { table };
