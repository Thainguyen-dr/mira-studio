// Mira Studio — rửa ảnh RAW bằng chương trình phụ bin/mira-raw (Swift, Core Image của macOS).
// Chạy thường trực, giữ tệp RAW đang mở trong bộ nhớ → chỉnh lại thông số RAW chỉ mất vài trăm mili-giây.
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const { spawn } = require('child_process');

const bin = () => path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), 'bin', 'mira-raw');
const available = () => process.platform === 'darwin' && fs.existsSync(bin());
let proc = null, buf = '', seq = 0; const wait = new Map();
function start() {
  if (proc) return proc;
  proc = spawn(bin(), [], { stdio: ['pipe', 'pipe', 'ignore'] });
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
// Chép thông tin chụp từ ảnh gốc sang ảnh xuất (không nén lại, bỏ GPS). Lỗi thì thôi — ảnh vẫn nguyên.
async function copyMeta(from, file) {
  if (!available()) return 0; const id = ++seq;
  try { const r = await Promise.race([new Promise((res, rej) => { wait.set(id, { res, rej }); start().stdin.write(JSON.stringify({ id, meta: from, file }) + '\n'); }), new Promise((_, rej) => setTimeout(() => rej(new Error('quá lâu')), 15000))]); return r.n; }
  catch (e) { wait.delete(id); console.error('meta', e.message); return 0; }
}
module.exports = { available, develop, copyMeta, stop: () => proc?.kill() };
