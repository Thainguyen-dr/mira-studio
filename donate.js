// ☕ Ủng hộ nhà phát triển: mã VietQR (MB Bank) của tác giả — ảnh QR lấy từ img.vietqr.io rồi lưu trên máy (mất mạng vẫn hiện)
const { app } = require('electron');
const path = require('path'), fs = require('fs');

const INFO = { bank: 'MB Bank', bin: 'MB', account_no: '0397908014', account_name: 'DO QUOC THAI NGUYEN', note: 'Ung ho Mira Studio' };
const AMOUNTS = new Set([0, 20000, 50000, 100000]);
const dir = () => path.join(app.getPath('userData'), 'donate');
const url = amt => `https://img.vietqr.io/image/${INFO.bin}-${INFO.account_no}-compact2.png?${amt ? 'amount=' + amt + '&' : ''}addInfo=${encodeURIComponent(INFO.note)}&accountName=${encodeURIComponent(INFO.account_name)}`;

async function qr(amount) {
  const amt = AMOUNTS.has(+amount) ? +amount : 0, f = path.join(dir(), `qr-${amt}.png`);
  const asData = b => `data:${b.slice(0, 200).toString().includes('<svg') ? 'image/svg+xml' : b[0] === 0xff ? 'image/jpeg' : 'image/png'};base64,` + b.toString('base64'); // vietqr.io trả về SVG
  try { const b = fs.readFileSync(f); if (b.length > 1000) { if (Date.now() - fs.statSync(f).mtimeMs > 7 * 864e5) fetchTo(amt, f).catch(() => {}); return asData(b); } } catch {}
  return asData(await fetchTo(amt, f));
}
async function fetchTo(amt, f) {
  const r = await fetch(url(amt), { headers: { 'User-Agent': 'Mira-Studio' } });
  if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) throw new Error('Không tải được mã QR');
  const b = Buffer.from(await r.arrayBuffer()); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); return b;
}
// lấy sẵn khi mở app → bấm Ủng hộ là có mã ngay
function prefetch() { for (const a of AMOUNTS) qr(a).catch(() => {}); }
module.exports = { INFO, qr, prefetch };
