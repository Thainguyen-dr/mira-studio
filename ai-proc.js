// Mira Studio — đầu nối ở tiến trình chính tới các tiến trình AI. Cùng tên hàm với ai-native.js.
//   see  = MODNet + SAM (nhìn ảnh)      paint = LaMa (vẽ lại vùng xóa; nạp mất vài giây nên để riêng)
const { app, utilityProcess } = require('electron');
const path = require('path'), fs = require('fs');
const markOf = n => path.join(app.getPath('userData'), `gpu-ai-${n}.try`);
let quitting = false;
class Host {
  constructor(name) { this.name = name; this.p = null; this.wait = new Map(); this.seq = 0; this.fails = 0; this.local = null; }
  start() {
    if (this.p) return this.p;
    const p = utilityProcess.fork(path.join(__dirname, 'ai-host.js'), [], { serviceName: 'Mira AI ' + this.name, env: { ...process.env, MIRA_MARK: markOf(this.name), MIRA_VER: app.getVersion() } });
    p.on('message', m => { const w = this.wait.get(m.id); if (!w) return; this.wait.delete(m.id); this.fails = 0; m.ok ? w.res(m.v) : w.rej(new Error(m.error)); });
    p.on('exit', code => { if (this.p === p) this.p = null; if (!quitting) { this.fails++; console.error(`Tiến trình AI "${this.name}" dừng (mã ${code})`); } const W = [...this.wait.values()]; this.wait.clear(); for (const w of W) w.rej(Object.assign(new Error('Bộ AI vừa khởi động lại, hãy thử lại'), { gone: true })); });
    return this.p = p;
  }
  async call(fn, ...args) {
    for (let k = 0; ; k++) {
      if (this.local || this.fails > 3) { this.local ||= require('./ai-native'); return fn === 'available' ? this.local.available : this.local[fn](...args); } // tiến trình riêng không chạy được trên máy này → chạy tại chỗ như trước
      try { const p = this.start(); return await new Promise((res, rej) => { const id = ++this.seq; this.wait.set(id, { res, rej }); p.postMessage({ id, fn, args }); }); }
      catch (e) { if (!e.gone) { if (this.p) throw e; this.fails++; } if (quitting || k > 4) throw e; }
    }
  }
}
const see = new Host('see'), paint = new Host('paint');
// thoát app giữa lúc đang nạp không phải là "sập" → xóa dấu, để lần sau vẫn dùng chip đồ họa
app.on('will-quit', () => { quitting = true; for (const h of [see, paint]) { try { h.p?.kill(); } catch {} if (h.p || h.local) try { fs.rmSync(markOf(h.name), { force: true }); } catch {} } });
module.exports = {
  available: () => see.call('available').catch(() => false),
  matte: (...a) => see.call('matte', ...a), faceWho: (...a) => see.call('faceWho', ...a), samEncode: (...a) => see.call('samEncode', ...a), samDecode: (...a) => see.call('samDecode', ...a), samMulti: (...a) => see.call('samMulti', ...a), samDrop: k => { see.call('samDrop', k).catch(() => {}); },
  inpaint: (...a) => paint.call('inpaint', ...a),
  warm: () => { const w = (h, L) => h.call('warm', L).catch(e => console.error('nạp AI', e.message)); w(see, ['modnet.onnx']); setTimeout(() => w(see, ['sam21_bplus_encoder.onnx', 'sam21_bplus_decoder.onnx']), 2500); setTimeout(() => w(paint, ['lama_fp32.onnx']), 3000); },
  _hosts: { see, paint },
};
