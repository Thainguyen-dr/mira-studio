// Mira Studio — AI tạo sinh "giống ảnh chụp thật": Stable Diffusion 1.5 Inpainting (Core ML, chạy trên GPU chip Apple).
// Chạy chương trình phụ bin/mira-gen (Swift) một lần, giữ mô hình trong bộ nhớ; mỗi yêu cầu là một dòng JSON.
// Mô hình (~2,1 GB, giấy phép CreativeML OpenRAIL-M) tự tải về lần đầu dùng, lưu trong thư mục dữ liệu của app.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const { spawn } = require('child_process');
const crypto = require('crypto');
const sha256 = f => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });

const REPO = 'https://huggingface.co/jc-builds/sd-v1-5-inpainting-coreml/resolve/main/';
const PARTS = ['TextEncoder', 'Unet', 'VAEDecoder', 'VAEEncoder'];
// mã băm SHA-256 của từng tệp mô hình: tải xong phải khớp mới dùng (chống tệp hỏng / bị tráo)
const SHA = {"TextEncoder.mlmodelc/coremldata.bin": "a700f7ce331769a4015ef64103d3347c12fb78c83f7dc79259956f9d7e29e62a","Unet.mlmodelc/coremldata.bin": "7d98619511aaf555da3dba63f221ee227579f164a5f5f41aea743271313e081a","VAEDecoder.mlmodelc/coremldata.bin": "a29fa6aec131c36d32f8ec106db67db576c840905e975d82ba1a5d73091d2299","VAEEncoder.mlmodelc/coremldata.bin": "e46c66121242ae82cadd5d5c029b31f646eea3da8a42ad60745a8752f761c12d","TextEncoder.mlmodelc/metadata.json": "057e9ca9271bfcd7f22e0bf20a22da435497e21bbe5662a6e17d8829fb596441","Unet.mlmodelc/metadata.json": "d50824254e792f3d24f7df27439262ff8eaa42f0a0d572deeb614d4a086208da","VAEDecoder.mlmodelc/metadata.json": "5c11b0fb0830777d41b852e6494f1638f5c41c60831595396768551e30f5f7f3","VAEEncoder.mlmodelc/metadata.json": "07ec6f55dbc92d7a9628f9502ff5569371d70e49623b93871e25f1c84c947218","TextEncoder.mlmodelc/model.mil": "7a1ee19ef29b6a3073b573fee32d1e795f3a8a8b244fd8525badc21dde8100f1","Unet.mlmodelc/model.mil": "71baf9f8858c56924b4cdbd79c80a6f0fe4a971e87838cf07e2d96e4b320918b","VAEDecoder.mlmodelc/model.mil": "cc6b7f208c5dd25f4251e46633b771ba1bdb6fd1071cb6f23f52f0d46b8df1bd","VAEEncoder.mlmodelc/model.mil": "eb5e422388ced66471633f9875924496c1afb5a4c0dadbbd9b38e043a3387d6b","TextEncoder.mlmodelc/weights/weight.bin": "b3e8699e18a386ba82633384e0a6f5c090983f1c66b24a26fad3554fc2a12ddb","Unet.mlmodelc/weights/weight.bin": "0f6a88bcd1ae4f36c076d46d404373c2f5c44bf85975ed2737b23643b9040826","VAEDecoder.mlmodelc/weights/weight.bin": "ca45a093443d3a9719c5f7c61010315e94ffc8019eff27a0eeb52075a05ac752","VAEEncoder.mlmodelc/weights/weight.bin": "71bf826e5ee1b455462aff0b34e3a469f5f58955ae715708962b1d81db92dc64","TextEncoder.mlmodelc/analytics/coremldata.bin": "66c84098c4bc51dce2ee301a1d2f5a80b00a7064669cfe385c18824006522dfe","Unet.mlmodelc/analytics/coremldata.bin": "f15a626ca227c7f2229fa94d51f6ffc51548cff9feed28399f27029a25ab78bf","VAEDecoder.mlmodelc/analytics/coremldata.bin": "3e8795c9ebeac3a1096f60f9a7774e0b0ad673db9d2cd6fde7365bc4148d9e2b","VAEEncoder.mlmodelc/analytics/coremldata.bin": "11bc30df398e8193e785fc42f3f6044b057c12b00023cd8f7baa89709872b4ea"};
const FILES = PARTS.flatMap(m => ['coremldata.bin', 'metadata.json', 'model.mil', 'weights/weight.bin', 'analytics/coremldata.bin'].map(f => `${m}.mlmodelc/${f}`));
const dir = () => path.join(process.env.BS_SELFTEST ? path.join(app.getPath('appData'), 'Mira Studio') : app.getPath('userData'), 'models', 'sd-inpaint'); // tự kiểm thử vẫn dùng mô hình đã tải
const bin = () => path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), 'bin', 'mira-gen');
const ready = () => fs.existsSync(path.join(dir(), '.complete'));

let dl = null; // đang tải
function download(onProgress) {
  if (ready()) return Promise.resolve(true);
  return dl ??= (async () => {
    const D = dir(); await fsp.mkdir(D, { recursive: true });
    // kích thước để tính phần trăm (Unet ~1,7 GB là phần lớn)
    let total = 0, done = 0; const sizes = {};
    for (const f of FILES) { const r = await fetch(REPO + f, { method: 'HEAD', redirect: 'follow' }); sizes[f] = +r.headers.get('content-length') || 0; total += sizes[f]; }
    for (const f of FILES) {
      const out = path.join(D, f); await fsp.mkdir(path.dirname(out), { recursive: true });
      if (fs.existsSync(out) && fs.statSync(out).size === sizes[f]) { done += sizes[f]; continue; }
      for (let attempt = 0; ; attempt++) {
        try {
          const have = fs.existsSync(out) ? fs.statSync(out).size : 0;
          const r = await fetch(REPO + f, { redirect: 'follow', headers: have ? { Range: `bytes=${have}-` } : {} });
          if (!r.ok && r.status !== 206) throw new Error('HTTP ' + r.status);
          const ws = fs.createWriteStream(out, { flags: have && r.status === 206 ? 'a' : 'w' }); let got = r.status === 206 ? have : 0;
          for await (const chunk of r.body) { ws.write(chunk); got += chunk.length; onProgress?.((done + got) / total); }
          await new Promise(res => ws.end(res)); break;
        } catch (e) { if (attempt >= 4) throw e; await new Promise(r => setTimeout(r, 2000)); }
      }
      if (await sha256(out) !== SHA[f]) { await fsp.unlink(out).catch(() => {}); throw new Error('Tệp mô hình tải về không khớp mã kiểm tra (' + f + '), đã xóa để an toàn — hãy thử lại'); }
      done += sizes[f];
    }
    fs.writeFileSync(path.join(D, '.complete'), String(Date.now())); return true;
  })().finally(() => { dl = null; });
}

let proc = null, wait = new Map(), seq = 0, buf = '', readyP = null;
function start() {
  if (readyP) return readyP;
  readyP = new Promise((res, rej) => {
    proc = spawn(bin(), [dir()], { env: { ...process.env, MIRA_CU: 'gpu' }, stdio: ['pipe', 'pipe', 'pipe'] });
    proc.stdout.on('data', d => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(line); } catch { continue; }
        if ('ready' in m) { m.ready ? res(true) : rej(new Error(m.error || 'Không nạp được mô hình tạo sinh')); continue; }
        const w = wait.get(m.id); if (!w) continue;
        if ('progress' in m) { w.onProgress?.(m.progress); continue; }
        wait.delete(m.id); m.ok ? w.res(m) : w.rej(new Error(m.error));
      }
    });
    proc.stderr.on('data', d => console.error('[mira-gen]', String(d).trim()));
    proc.on('exit', code => { for (const w of wait.values()) w.rej(new Error('AI tạo sinh dừng (' + code + ')')); wait.clear(); proc = null; readyP = null; rej(new Error('AI tạo sinh dừng')); });
  });
  return readyP;
}
// img, mask: PNG 512×512 → PNG 512×512 đã tạo lại vùng mặt nạ
async function fill(imgPng, maskPng, seed, onProgress, initPng, strength = 1, opts = {}) {
  if (!ready()) throw new Error('need-model');
  touch(); await start(); touch();
  const id = ++seq, T = path.join(os.tmpdir(), `mira-gen-${process.pid}-${id}`);
  await fsp.writeFile(T + '-in.png', Buffer.from(imgPng)); await fsp.writeFile(T + '-mask.png', Buffer.from(maskPng)); if (initPng) await fsp.writeFile(T + '-init.png', Buffer.from(initPng));
  try {
    await new Promise((res, rej) => { wait.set(id, { res, rej, onProgress }); proc.stdin.write(JSON.stringify({ id, img: T + '-in.png', mask: T + '-mask.png', out: T + '-out.png', steps: Math.round(+opts?.steps || 20), seed: seed >>> 0, guidance: +(opts?.guidance ?? 7), ...(opts?.kind ? { kind: String(opts.kind) } : {}), ...(initPng ? { init: T + '-init.png', strength } : {}) }) + '\n'); });
    touch(); return await fsp.readFile(T + '-out.png');
  } finally { for (const f of ['-in.png', '-mask.png', '-out.png', '-init.png']) fsp.unlink(T + f).catch(() => {}); }
}
// Không dùng một lúc thì tắt để trả bộ nhớ; lần sau tự nạp lại
let idleT = 0; const touch = () => { clearTimeout(idleT); idleT = setTimeout(() => { if (wait.size) return touch(); proc?.kill(); }, +process.env.BS_IDLE || (os.totalmem() < 24e9 ? 5 : 20) * 60e3); idleT.unref?.(); };
const available = () => process.platform === 'darwin' && process.arch === 'arm64' && fs.existsSync(bin());
// Hủy: dừng chương trình tạo sinh đang chạy (lần sau tự khởi động lại), nạp sẵn lại mô hình cho lần dùng kế tiếp
function cancel() { if (!wait.size || !proc) return false; proc.kill(); setTimeout(() => { if (available() && ready()) start().catch(() => {}); }, 300); return true; }
module.exports = { available, ready, download, fill, cancel, warm: () => { touch(); if (available() && ready()) start().catch(() => {}); }, stop: () => proc?.kill() };
