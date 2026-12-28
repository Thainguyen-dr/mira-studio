// Mira Studio — dự án: mỗi bộ ảnh là một dự án riêng (danh sách ảnh + mọi chỉnh sửa), tự lưu liên tục trên máy. Ảnh gốc không bị chép hay sửa
const { app } = require('electron');
const path = require('path'), fs = require('fs');
const LEG = 'session'; // phiên làm việc của các bản trước: giữ nguyên chỗ cũ, coi như một dự án
const okP = p => p === LEG || (typeof p === 'string' && /^p[a-z0-9]{6,40}$/.test(p)), okId = id => typeof id === 'string' && /^[a-z0-9]{6,40}$/.test(id);
const root = () => path.join(app.getPath('userData'), 'projects'), dir = p => { if (!okP(p)) throw new Error('project'); return p === LEG ? path.join(app.getPath('userData'), LEG) : path.join(root(), p); }, bdir = p => path.join(dir(p), 'blobs');
// ghi ra tệp tạm, ép xuống ổ cứng rồi mới thay tệp cũ: mất điện giữa chừng vẫn còn nguyên bản trước
const put = (f, s) => { const h = fs.openSync(f + '.tmp', 'w'); try { fs.writeFileSync(h, s); try { fs.fsyncSync(h); } catch {} } finally { fs.closeSync(h); } fs.renameSync(f + '.tmp', f); }, read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const meta = p => read(path.join(dir(p), 'meta.json')) || {}, setMeta = (p, o) => put(path.join(dir(p), 'meta.json'), JSON.stringify({ ...meta(p), ...o }));
const cut = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
function save(p, json, blobs = [], info = {}) {
  fs.mkdirSync(bdir(p), { recursive: true });
  for (const b of blobs) if (okId(b.id) && b.buf) { const f = path.join(bdir(p), b.id + '.bin'); if (!fs.existsSync(f)) put(f, Buffer.from(b.buf)); }
  const main = path.join(dir(p), 'session.json'), bak = path.join(dir(p), 'session.bak');
  try { let t = 0; try { t = fs.statSync(bak).mtimeMs; } catch {} if (Date.now() - t > 6e5 && fs.existsSync(main)) put(bak, fs.readFileSync(main)); } catch {} // bản dự phòng, làm mới mỗi 10 phút
  put(main, json);
  try { const old = meta(p), th = (info.thumbs || []).filter(t => /^data:image\//.test(t)).slice(0, 4); setMeta(p, { n: info.n | 0, at: Date.now(), thumbs: th.length || !(info.n > 0) ? th : old.thumbs || [], name: old.name || cut(info.name) }); } catch {}
  const refs = s => new Set((s.match(/"b:[a-z0-9]+"/g) || []).map(q => q.slice(3, -1)));
  let lost = []; try { const used = refs(json); let old = new Set(); try { old = refs(fs.readFileSync(bak, 'utf8')); } catch {} for (const n of fs.readdirSync(bdir(p))) { const id = n.replace(/\.bin$/, ''); if (!used.has(id) && !old.has(id) && Date.now() - fs.statSync(path.join(bdir(p), n)).mtimeMs > 60000) fs.rmSync(path.join(bdir(p), n), { force: true }); } lost = [...used].filter(id => !fs.existsSync(path.join(bdir(p), id + '.bin'))); } catch {}
  return lost;
}
// tệp dự án hỏng (mất điện, ổ lỗi) thì lấy bản dự phòng; hỏng cả hai thì báo lỗi, tuyệt đối không coi như dự án trống
function load(p) {
  const main = path.join(dir(p), 'session.json'), bak = path.join(dir(p), 'session.bak'); let any = false;
  for (const f of [main, bak]) { let s; try { s = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') any = true; continue; } any = true;
    try { if (!Array.isArray(JSON.parse(s).items)) continue; } catch { continue; }
    if (f === bak) { try { if (fs.existsSync(main)) fs.renameSync(main, main + '.hong'); put(main, s); } catch {} } return s; }
  if (any) throw new Error('project-damaged'); return null;
}
function blob(p, id) { if (!okId(id)) return null; try { const b = fs.readFileSync(path.join(bdir(p), id + '.bin')); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } catch { return null; } }
function list() {
  let L = []; try { L = fs.readdirSync(root()).filter(p => okP(p) && p !== LEG); } catch {} const out = [];
  for (const p of [LEG, ...L]) { const f = path.join(dir(p), 'session.json'); let st; try { st = fs.statSync(f); } catch { continue; } let m = meta(p); if (m.n === undefined) { const S = read(f); m = { ...m, n: S?.items?.length || 0, at: S?.at || st.mtimeMs, first: S?.items?.find(x => x.src)?.src }; if (p === LEG && !m.n) continue; }
    out.push({ id: p, name: m.name || (m.first ? path.basename(path.dirname(m.first)) : ''), n: m.n, at: m.at || st.mtimeMs, thumbs: m.thumbs || [] }); }
  return out.sort((a, b) => b.at - a.at);
}
const make = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function rename(p, name) { const n = cut(name); if (n) setMeta(p, { name: n }); return n; }
function copy(p, name) { const q = make(); fs.mkdirSync(root(), { recursive: true }); fs.cpSync(dir(p), dir(q), { recursive: true }); setMeta(q, { name: cut(name), at: Date.now() }); return q; }
module.exports = { save, load, blob, list, make, rename, copy, dir, okP };
