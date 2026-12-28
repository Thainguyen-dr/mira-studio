// Mira Studio — rửa ảnh RAW bằng chương trình phụ bin/mira-raw (Swift, Core Image của macOS).
// Chạy thường trực, giữ tệp RAW đang mở trong bộ nhớ → chỉnh lại thông số RAW chỉ mất vài trăm mili-giây.
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const { spawn } = require('child_process');

// Windows: bin/mira-win.exe (LibRaw + WIC), cùng giao thức; thông tin chụp và tệp 16-bit do imgio.js lo
const WIN = process.platform === 'win32', IO = WIN ? require('./imgio') : null;
const bin = () => path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), 'bin', WIN ? 'mira-win.exe' : 'mira-raw');
const available = () => (WIN || process.platform === 'darwin') && fs.existsSync(bin());
let proc = null, buf = '', seq = 0; const wait = new Map();
function start() {
  if (proc) return proc;
  buf = ''; proc = spawn(bin(), [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }); proc.stdout.setEncoding('utf8'); proc.stdin.on('error', () => {}); proc.on('error', () => { proc = null; for (const w of wait.values()) w.rej(new Error('mira-raw không chạy được')); wait.clear(); });
  proc.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try { const m = JSON.parse(line); const w = wait.get(m.id); if (w) { wait.delete(m.id); m.ok ? w.res(m) : w.rej(new Error(m.error || 'raw')); } } catch {}
    }
  });
  proc.on('exit', () => { proc = null; for (const w of wait.values()) w.rej(new Error('mira-raw dừng')); wait.clear(); });
  return proc;
}
// Rửa RAW → { info, data (JPEG) }. max: cạnh dài tối đa (0 = độ phân giải gốc)
async function develop(file, p = {}, max = 0) {
  const out = path.join(os.tmpdir(), `mira-raw-${process.pid}-${++seq}.jpg`), id = seq;
  const info = await new Promise((res, rej) => { wait.set(id, { res, rej }); start().stdin.write(JSON.stringify({ id, path: file, out, max, p }) + '\n'); });
  try { const b = await fsp.readFile(out); return { info, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; }
  finally { fsp.unlink(out).catch(() => {}); }
}
const send = o => new Promise((res, rej) => { const id = ++seq; wait.set(id, { res, rej }); start().stdin.write(JSON.stringify({ ...o, id }) + '\n'); });
const tmpBin = () => path.join(os.tmpdir(), `mira-px-${process.pid}-${++seq}.bin`);
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
// Điểm ảnh RGB 16-bit: từ RAW (raw = true) hoặc từ TIFF / PNG / HEIC nhiều hơn 8-bit. Ảnh 8-bit → null
async function deep(file, p, raw) {
  if (!available()) return null; const out = tmpBin();
  try { const r = await send(raw ? { path: file, out, max: 0, p: { ...p, deep: true } } : { px16: file, out }); return r.w ? { w: r.w, h: r.h, data: ab(await fsp.readFile(out)) } : null; }
  finally { fsp.unlink(out).catch(() => {}); }
}
// Ghi TIFF / PNG 16-bit từ điểm ảnh thô
async function encode16(target, buf, w, h, ch, fmt, from) {
  if (WIN) return IO.encode16(target, Buffer.from(buf), w, h, ch, fmt, from);
  const px = tmpBin(); await fsp.writeFile(px, Buffer.from(buf));
  try { await send({ enc: px, w, h, ch, fmt, out: target, ...(from ? { from } : {}) }); } finally { fsp.unlink(px).catch(() => {}); }
}
// Chép thông tin chụp từ ảnh gốc sang ảnh xuất (không nén lại, bỏ GPS). Lỗi thì thôi — ảnh vẫn nguyên.
async function copyMeta(from, file) {
  if (WIN) return IO.copyMeta(from, file).catch(e => { console.error('meta', e.message); return 0; });
  if (!available()) return 0; const id = ++seq;
  try { const r = await Promise.race([new Promise((res, rej) => { wait.set(id, { res, rej }); start().stdin.write(JSON.stringify({ id, meta: from, file }) + '\n'); }), new Promise((_, rej) => setTimeout(() => rej(new Error('quá lâu')), 15000))]); return r.n; }
  catch (e) { wait.delete(id); console.error('meta', e.message); return 0; }
}
// Windows: đổi HEIC / TIFF sang JPEG (bản Mac dùng sips)
const convert = (file, out) => send({ conv: file, out });
module.exports = { WIN, convert, available, develop, deep, encode16, copyMeta, stop: () => proc?.kill() };
