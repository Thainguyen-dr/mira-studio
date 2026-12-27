// Mira Studio — AI "vẽ thật hơn" (FLUX.2 klein 4B + erase_v1, Core ML, chạy trên GPU chip Apple). Apache-2.0.
// Vẽ lại phần nền vừa xóa cho giống ảnh chụp: ~36 giây trên M1 Max nên luôn chạy NỀN, từng việc một.
// Phần cấu trúc mô hình (nhỏ) nằm sẵn trong app (hq-model/), chỉ tải các tệp trọng số (~4,2 GB) một lần khi người dùng bật.
const { app } = require('electron');
const path = require('path'), fs = require('fs'), fsp = require('fs/promises'), os = require('os');
const { spawn } = require('child_process');
const { fetchFiles } = require('./erase-native');
const HF = 'https://huggingface.co/heypatkay/solume-flux2-erase-coreml/resolve/79b1f46f972729e871c4a465dcdd84e666b78914/flux2-erase/', W = '.mlpackage/Data/com.apple.CoreML/weights/weight.bin';
const FILES = [
  { f: 'prompts.bin', url: HF + 'prompts.bin', size: 15728640, sha: '42c40fb0e5c3f2900e4d8f1abb499b97d68888880178db3fafc088f0fd2760c6' },
  { f: 'VAEEncoder.mlmodelc/weights/weight.bin', url: HF + 'VAEEncoder' + W, size: 137719104, sha: 'dd0bfd6f0cd5ddacbaa8478ddb630dbe924403b78649305eb2a227fcbdcf2d78' },
  { f: 'VAEDecoder.mlmodelc/weights/weight.bin', url: HF + 'VAEDecoder' + W, size: 198498688, sha: 'd8f97888257fda7c21df8570087236a2d71540d722c7b7860c5b5e88dfe289e7' },
  { f: 'Net.mlmodelc/weights/weight.bin', url: HF + 'Transformer' + W, size: 3877734016, sha: '1c556d3a2863e29e4e6bcb1d16b61139eea25d811f584bdb29420c19dcac3292' },
];
const dir = () => path.join(process.env.BS_SELFTEST ? path.join(app.getPath('appData'), 'Mira Studio') : app.getPath('userData'), 'models', 'flux');
const bin = () => path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), 'bin', 'mira-hq');
const ready = () => fs.existsSync(path.join(dir(), '.complete'));
const available = () => process.platform === 'darwin' && process.arch === 'arm64' && +os.release().split('.')[0] >= 24 && os.totalmem() > 30e9 && fs.existsSync(bin()); // cần macOS 15 và từ 32 GB bộ nhớ (chạy chung với AI xóa vật)
let dl = null, spec = false;
const download = p => ready() ? Promise.resolve(true) : dl ??= fetchFiles(dir(), FILES, p).finally(() => { dl = null; });
async function specs() { // chép phần cấu trúc từ app ra cạnh trọng số (app cập nhật thì cấu trúc mới theo luôn)
  if (spec) return; const S = path.join(__dirname, 'hq-model');
  for (const m of ['Net', 'VAEEncoder', 'VAEDecoder']) for (const f of ['model.mil', 'coremldata.bin', 'analytics/coremldata.bin']) { const o = path.join(dir(), m + '.mlmodelc', f), b = await fsp.readFile(path.join(S, m + '.mlmodelc', f)); await fsp.mkdir(path.dirname(o), { recursive: true }); const c = await fsp.readFile(o).catch(() => null); if (!c || !c.equals(b)) await fsp.writeFile(o, b); }
  spec = true;
}
let proc = null, wait = new Map(), seq = 0, readyP = null;
function start() {
  if (readyP) return readyP;
  return readyP = specs().then(() => new Promise((res, rej) => {
    let buf = ''; const p = proc = spawn(bin(), [dir()], { stdio: ['pipe', 'pipe', 'pipe'] });
    p.stdin.on('error', () => {});
    p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(line); } catch { continue; }
      if ('ready' in m) { m.ready ? res(true) : rej(new Error(m.error || 'Không nạp được AI vẽ thật hơn')); continue; }
      const w = wait.get(m.id); if (!w) continue; if ('progress' in m) { w.prog?.(m.progress); continue; } wait.delete(m.id); m.ok ? w.res(m) : w.rej(new Error(m.error)); } });
    p.stderr.on('data', d => { const s = String(d); if (!/task_policy|Context leak/.test(s)) console.error('[mira-hq]', s.trim()); });
    const end = c => { if (proc !== p) return; for (const w of wait.values()) w.rej(new Error(p.huy ? 'đã hủy' : 'AI vẽ thật hơn dừng (' + c + ')')); wait.clear(); proc = null; readyP = null; rej(new Error(p.huy ? 'đã hủy' : 'AI vẽ thật hơn dừng')); };
    p.on('exit', end); p.on('error', e => end(e.message));
  })).catch(e => { readyP = null; throw e; });
}
// img: PNG 768×768 đã tô xám vùng cần vẽ → PNG 768×768
async function fill(img, seed, prog) {
  if (!ready()) throw new Error('need-model'); clearTimeout(idleT); await start();
  const id = ++seq, T = path.join(os.tmpdir(), `mira-hq-${process.pid}-${id}`);
  try {
    await fsp.writeFile(T + '-in.png', Buffer.from(img));
    await new Promise((res, rej) => { if (!proc) return rej(new Error('AI vẽ thật hơn dừng')); wait.set(id, { res, rej, prog }); proc.stdin.write(JSON.stringify({ id, img: T + '-in.png', out: T + '-out.png', seed: seed >>> 0 }) + '\n'); });
    return await fsp.readFile(T + '-out.png');
  } finally { touch(); for (const f of ['-in.png', '-out.png']) fsp.unlink(T + f).catch(() => {}); }
}
let idleT = 0; const touch = () => { clearTimeout(idleT); idleT = setTimeout(() => { if (wait.size) return touch(); stop(); }, 3 * 60e3); idleT.unref?.(); }; // nghỉ 3 phút thì trả bộ nhớ
function stop() { if (proc) { proc.huy = true; proc.kill(); } }
module.exports = { available, ready, download, fill, stop };
