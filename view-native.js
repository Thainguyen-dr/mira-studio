// Mira Studio — gọi bộ đọc ảnh nhanh của macOS (bin/mira-view). Không có hoặc lỗi thì giao diện tự dùng bộ đọc thường.
const path = require('path'), os = require('os'), fs = require('fs'), { spawn } = require('child_process');
const bin = path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), 'bin', 'mira-view'), has = process.platform === 'darwin' && !process.env.MIRA_NOVIEW && fs.existsSync(bin);
let p = null, seq = 0, buf = '', bad = 0, idle = 0; const wait = new Map();
function up() {
  if (p) return p; buf = ''; const me = p = spawn(bin, [], { stdio: ['pipe', 'pipe', 'ignore'] }); me.stdout.setEncoding('utf8'); me.stdin.on('error', () => {});
  const die = () => { if (p === me) p = null; for (const [k, w] of wait) if (w.p === me) { wait.delete(k); w.rej(new Error('view stop')); } }; me.on('error', () => { bad++; die(); }); me.on('exit', c => { if (c) bad++; die(); });
  me.stdout.on('data', s => { buf += s; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let r; try { r = JSON.parse(l); } catch { continue; } const w = wait.get(r.id); if (!w) continue; wait.delete(r.id); r.ok ? w.res(r) : w.rej(new Error('view ' + r.error)); } }); return me;
}
async function view(file, o = {}) {
  if (!has || bad > 3) throw new Error('view off'); const id = ++seq, out = path.join(os.tmpdir(), `mira-view-${process.pid}-${id}.bin`); clearTimeout(idle);
  try { const me = up(), r = await new Promise((res, rej) => { wait.set(id, { res, rej, p: me }); me.stdin.write(JSON.stringify({ id, path: file, out, max: o.max || 2000, w: o.w || 0, h: o.h || 0 }) + '\n'); setTimeout(() => { if (wait.delete(id)) rej(new Error('view timeout')); }, 20000); }); const d = await fs.promises.readFile(out); return { w: r.w, h: r.h, fw: r.fw, fh: r.fh, thumb: r.thumb || null, data: d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) }; }
  finally { fs.promises.unlink(out).catch(() => {}); idle = setTimeout(() => { if (!wait.size) { const q = p; p = null; q?.stdin.end(); } }, 60000); idle.unref?.(); }
}
module.exports = { has, view, stop: () => { const q = p; p = null; q?.kill(); } };
