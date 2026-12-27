// Mira Studio — AI xóa vật thế hệ mới (OSOR, xóa một bước trên nền SDXL Inpainting, Core ML, chạy trên GPU chip Apple).
// Chương trình phụ bin/mira-erase giữ mô hình trong bộ nhớ. Mô hình (~1,9 GB, giấy phép CreativeML Open RAIL++-M) tự tải lần đầu.
const { app } = require('electron');
const path = require('path'), fs = require('fs'), fsp = require('fs/promises'), os = require('os'), crypto = require('crypto');
const { spawn } = require('child_process');
const REPO = 'https://github.com/Thainguyen-dr/mira-studio/releases/download/ai-xoa-vat-1/';
const SHA = require('./erase-model.json'); // { "Unet.mlmodelc/weights/weight.bin": { sha, size }, … }
const N = 768;
const dir = () => path.join(process.env.BS_SELFTEST ? path.join(app.getPath('appData'), 'Mira Studio') : app.getPath('userData'), 'models', 'osor');
const bin = () => path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), 'bin', 'mira-erase');
const ready = () => fs.existsSync(path.join(dir(), '.complete'));
const available = () => process.platform === 'darwin' && process.arch === 'arm64' && +os.release().split('.')[0] >= 24 && os.totalmem() > 12e9 && fs.existsSync(bin()); // cần macOS 15 và từ 16 GB bộ nhớ
const sha256 = f => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
let dl = null;
// tải một bộ tệp (có mã kiểm tra, tải tiếp khi đứt mạng). files: [{ f: đường dẫn trong D, url, sha, size }]
async function fetchFiles(D, files, onProgress) {
  const total = files.reduce((s, v) => s + v.size, 0); let done = 0; await fsp.mkdir(D, { recursive: true });
  const sf = await fsp.statfs(D).catch(() => null); if (sf && sf.bavail * sf.bsize < total * 1.3) throw new Error(`Ổ đĩa không đủ chỗ (cần khoảng ${(total * 1.3 / 1e9).toFixed(1).replace('.', ',')} GB trống)`);
  for (const v of files) {
    const f = v.f, out = path.join(D, f), tmp = out + '.part'; await fsp.mkdir(path.dirname(out), { recursive: true });
    if (fs.existsSync(out) && fs.statSync(out).size === v.size && await sha256(out) === v.sha) { done += v.size; continue; }
    for (let k = 0; ; k++) {
      try {
        const have = fs.existsSync(tmp) ? fs.statSync(tmp).size : 0;
        if (have < v.size) {
          const r = await fetch(v.url, { redirect: 'follow', headers: have ? { Range: `bytes=${have}-` } : {} }); if (!r.ok) throw new Error('HTTP ' + r.status);
          const add = r.status === 206, ws = fs.createWriteStream(tmp, { flags: add ? 'a' : 'w' }); let got = add ? have : 0, bad = null; ws.on('error', e => { bad = e; });
          for await (const c of r.body) { if (bad) throw bad; if (!ws.write(c)) await new Promise(q => { const f = () => { ws.off('drain', f); ws.off('error', f); q(); }; ws.on('drain', f); ws.on('error', f); }); got += c.length; onProgress?.((done + got) / total); }
          await new Promise(q => ws.end(q)); if (bad) throw bad;
        }
        if (await sha256(tmp) !== v.sha) { await fsp.unlink(tmp).catch(() => {}); throw new Error('Tệp mô hình tải về không khớp mã kiểm tra (' + f + ')'); }
        await fsp.rename(tmp, out); break;
      } catch (e) { if (k >= 5) throw e; await new Promise(q => setTimeout(q, 2000 * (k + 1))); }
    }
    done += v.size;
  }
  fs.writeFileSync(path.join(D, '.complete'), String(Date.now())); return true;
}
function download(onProgress) {
  if (ready()) return Promise.resolve(true);
  return dl ??= fetchFiles(dir(), Object.entries(SHA).map(([f, v]) => ({ f, ...v, url: REPO + f.replaceAll('/', '--') })), onProgress).finally(() => { dl = null; });
}
let proc = null, wait = new Map(), seq = 0, readyP = null;
function start() {
  if (readyP) return readyP;
  return readyP = new Promise((res, rej) => {
    let buf = ''; const p = proc = spawn(bin(), [dir()], { stdio: ['pipe', 'pipe', 'pipe'] });
    p.stdin.on('error', () => {});
    p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(line); } catch { continue; }
      if ('ready' in m) { m.ready ? res(true) : rej(new Error(m.error || 'Không nạp được AI xóa vật')); continue; }
      const w = wait.get(m.id); if (!w) continue; wait.delete(m.id); m.ok ? w.res(m) : w.rej(new Error(m.error)); } });
    p.stderr.on('data', d => { const s = String(d); if (!/task_policy|Context leak/.test(s)) console.error('[mira-erase]', s.trim()); });
    const end = c => { if (proc !== p) return; for (const w of wait.values()) w.rej(new Error(p.huy ? 'đã hủy' : 'AI xóa vật dừng (' + c + ')')); wait.clear(); proc = null; readyP = null; rej(new Error('AI xóa vật dừng')); };
    p.on('exit', end); p.on('error', e => end(e.message));
  });
}
// img, mask, init: PNG 768×768 → PNG 768×768 đã xóa vật
async function erase(img, mask, seed, init) {
  if (!ready()) throw new Error('need-model'); touch(); await start(); touch();
  const id = ++seq, T = path.join(os.tmpdir(), `mira-erase-${process.pid}-${id}`), W = (s, b) => fsp.writeFile(T + s, Buffer.from(b));
  try {
    await Promise.all([W('-in.png', img), W('-mask.png', mask), init && W('-init.png', init)]);
    await new Promise((res, rej) => { if (!proc) return rej(new Error('AI xóa vật dừng')); wait.set(id, { res, rej }); proc.stdin.write(JSON.stringify({ id, img: T + '-in.png', mask: T + '-mask.png', out: T + '-out.png', seed: seed >>> 0, ...(init ? { init: T + '-init.png' } : {}) }) + '\n'); });
    touch(); return await fsp.readFile(T + '-out.png');
  } finally { for (const f of ['-in.png', '-mask.png', '-out.png', '-init.png']) fsp.unlink(T + f).catch(() => {}); }
}
// Không dùng một lúc thì tắt hẳn để trả ~5 GB bộ nhớ; lần sau tự nạp lại (~6 giây)
const IDLE = +process.env.BS_IDLE || (os.totalmem() < 24e9 ? 5 : 20) * 60e3; let idleT = 0;
const touch = () => { clearTimeout(idleT); idleT = setTimeout(() => { if (wait.size) return touch(); if (proc) { proc.huy = true; proc.kill(); } }, IDLE); idleT.unref?.(); };
const warm = () => { touch(); if (proc) return; if (available() && ready()) start().then(() => proc?.stdin.write('{"warm":1}\n')).catch(() => {}); };
function cancel() { if (!wait.size || !proc) return false; const p = proc; p.huy = true; p.kill(); setTimeout(warm, 300); return true; }
module.exports = { fetchFiles, N, available, ready, download, erase, cancel, warm, stop: () => proc?.kill() };
