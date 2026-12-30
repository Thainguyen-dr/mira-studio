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
const LENS = require('./lens-sony');
const withLens = async (file, p) => { if (!p?.lc) return p; const ld = await LENS.table(file); return ld ? { ...p, ld } : p; };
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
  p = await withLens(file, p);
  const out = path.join(os.tmpdir(), `mira-raw-${process.pid}-${++seq}.jpg`), id = seq;
  const info = await new Promise((res, rej) => { wait.set(id, { res, rej }); start().stdin.write(JSON.stringify({ id, path: file, out, max, p }) + '\n'); });
  try { const b = await fsp.readFile(out); return { info, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; }
  finally { fsp.unlink(out).catch(() => {}); }
}
// Mở nhiều ảnh RAW một lúc: vài tiến trình rửa song song (rửa cỡ xem trước), 8 giây không dùng thì tắt để trả bộ nhớ
const POOL = Math.max(1, Math.min(4, Math.floor(os.cpus().length / 3), Math.floor(os.totalmem() / 4e9))), pool = []; let idle = 0;
function mk() {
  const w = { n: 0, q: new Map() }, die = m => { const i = pool.indexOf(w); if (i >= 0) pool.splice(i, 1); for (const x of w.q.values()) x.rej(new Error(m)); w.q.clear(); }; let b = '';
  w.p = spawn(bin(), [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }); w.p.stdout.setEncoding('utf8'); w.p.stdin.on('error', () => {}); w.p.on('error', () => die('mira-raw không chạy được')); w.p.on('exit', () => die('mira-raw dừng'));
  w.p.stdout.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 1); try { const m = JSON.parse(l), x = w.q.get(m.id); if (x) { w.q.delete(m.id); m.ok ? x.res(m) : x.rej(new Error(m.error || 'raw')); } } catch {} } });
  pool.push(w); return w;
}
async function quick(file, p = {}, max = 2000) {
  clearTimeout(idle); let w = pool.reduce((a, c) => !a || c.n < a.n ? c : a, null); if ((!w || w.n) && pool.length < POOL) w = mk(); w.n++; const id = ++seq, out = path.join(os.tmpdir(), `mira-raw-${process.pid}-${id}.jpg`);
  try { const info = await new Promise((res, rej) => { w.q.set(id, { res, rej }); w.p.stdin.write(JSON.stringify({ id, path: file, out, max, p }) + '\n'); }), b = await fsp.readFile(out); return { info, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; }
  finally { w.n--; fsp.unlink(out).catch(() => {}); clearTimeout(idle); idle = setTimeout(() => { for (const x of [...pool]) if (!x.n) x.p.kill(); }, 8000); idle.unref?.(); }
}
const send = o => new Promise((res, rej) => { const id = ++seq; wait.set(id, { res, rej }); start().stdin.write(JSON.stringify({ ...o, id }) + '\n'); });
const tmpBin = () => path.join(os.tmpdir(), `mira-px-${process.pid}-${++seq}.bin`);
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
// Điểm ảnh RGB 16-bit: từ RAW (raw = true) hoặc từ TIFF / PNG / HEIC nhiều hơn 8-bit. Ảnh 8-bit → null
async function deep(file, p, raw) {
  if (!available()) return null; if (raw) p = await withLens(file, p); const out = tmpBin();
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
module.exports = { WIN, lensTable: LENS.table, convert, available, develop, quick, deep, encode16, copyMeta, stop: () => { proc?.kill(); for (const w of [...pool]) w.p.kill(); } };
