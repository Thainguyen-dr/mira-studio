// Mira Studio — tự lưu phiên làm việc (danh sách ảnh + mọi chỉnh sửa) trên máy, mở lại app là còn nguyên
const { app } = require('electron');
const path = require('path'), fs = require('fs');
const dir = () => path.join(app.getPath('userData'), 'session'), bdir = () => path.join(dir(), 'blobs');
const okId = id => typeof id === 'string' && /^[a-z0-9]{6,40}$/.test(id);
function save(json, blobs = []) {
  fs.mkdirSync(bdir(), { recursive: true });
  for (const b of blobs) if (okId(b.id) && b.buf) { const f = path.join(bdir(), b.id + '.bin'); if (!fs.existsSync(f)) fs.writeFileSync(f, Buffer.from(b.buf)); }
  const f = path.join(dir(), 'session.json'), t = f + '.tmp'; fs.writeFileSync(t, json); fs.renameSync(t, f);
  let lost = []; try { const used = new Set((json.match(/"b:[a-z0-9]+"/g) || []).map(s => s.slice(3, -1))); for (const n of fs.readdirSync(bdir())) { const id = n.replace(/\.bin$/, ''); if (!used.has(id) && Date.now() - fs.statSync(path.join(bdir(), n)).mtimeMs > 60000) fs.rmSync(path.join(bdir(), n), { force: true }); } lost = [...used].filter(id => !fs.existsSync(path.join(bdir(), id + '.bin'))); } catch {}
  return lost;
}
function load() { try { return fs.readFileSync(path.join(dir(), 'session.json'), 'utf8'); } catch { return null; } }
function blob(id) { if (!okId(id)) return null; try { const b = fs.readFileSync(path.join(bdir(), id + '.bin')); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } catch { return null; } }
function has(id) { return okId(id) && fs.existsSync(path.join(bdir(), id + '.bin')); }
module.exports = { save, load, blob, has };
