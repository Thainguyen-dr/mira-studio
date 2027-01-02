// Mira Studio — tiến trình chính của Electron
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { pathToFileURL } = require('url');

// Phục vụ toàn bộ thư mục app qua app://local/... để WASM và mô hình AI tải được bằng fetch
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

const ROOT = __dirname;
const AI = require('./ai-proc');
const GEN = require('./gen-native'); const ERASE = require('./erase-native'), HQ = require('./hq-native');
const LEGAL = require('./legal');
const RAW = require('./raw-native'), VIEW = require('./view-native');
const UPD = require('./updater');
const DON = require('./donate');
const FBK = require('./feedback');
const SES = require('./session');
// tự kiểm thử: dùng thư mục dữ liệu riêng (không đụng phiên làm việc thật của người dùng); BS_USERDATA để thử khôi phục phiên
if (process.env.BS_SELFTEST) app.setPath('userData', process.env.BS_USERDATA || require('path').join(require('os').tmpdir(), 'mira-selftest-' + process.pid));
// chỉ cho một Mira chạy trên cùng dữ liệu: mở lần hai (Windows bấm đúp hai lần) thì gọi cửa sổ đang có ra, không để hai app ghi đè dự án của nhau
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
const rawOK = new Set(), srcOK = new Set(); // chỉ rửa lại những tệp RAW người dùng đã tự mở
const os = require('os');
const SIM = !!(process.env.BS_SELFTEST && process.env.MIRA_SIMWIN); // tự kiểm thử trên Mac: giả làm máy Windows (không có AI tạo sinh Core ML)
const { execFile } = require('child_process');
// Ảnh RAW của các hãng máy ảnh (Sony ARW, Canon CR2/CR3, Nikon NEF, Fujifilm RAF, Adobe DNG…)
const RAW_EXT = ['arw', 'srf', 'sr2', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'raf', 'dng', 'orf', 'rw2', 'rwl', 'pef', 'srw', '3fr', 'fff', 'iiq', 'erf', 'mos', 'mrw', 'x3f'];
const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'tif', 'tiff', 'bmp', 'gif', 'avif', ...RAW_EXT];
const NEED_CONVERT = new Set(['.heic', '.heif', '.tif', '.tiff', ...RAW_EXT.map(e => '.' + e)]);
// Dự phòng khi macOS chưa hỗ trợ RAW của máy ảnh mới: lấy ảnh JPEG xem trước lớn nhất nằm sẵn trong tệp RAW
function embeddedJpeg(buf) {
  let best = null;
  for (let i = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff])); i >= 0; i = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]), i + 3)) {
    // đọc kích thước ảnh từ khối SOF trong JPEG
    let k = i + 2, w = 0, h = 0, end = -1;
    while (k + 9 < buf.length && buf[k] === 0xff) {
      const m = buf[k + 1], L = buf.readUInt16BE(k + 2);
      if (m >= 0xc0 && m <= 0xc3) { h = buf.readUInt16BE(k + 5); w = buf.readUInt16BE(k + 7); }
      if (m === 0xda) { end = buf.indexOf(Buffer.from([0xff, 0xd9]), k + 2 + L); break; }
      k += 2 + L;
    }
    if (w && h && end > 0 && (!best || w * h > best.w * best.h)) best = { w, h, s: i, e: end + 2 };
  }
  return best && best.w >= 1000 ? best : null;
}

// Trả về { name, type, data } — HEIC/TIFF được chuyển sang JPEG bằng công cụ sips có sẵn trên macOS
let rawLook = 1; // màu RAW mặc định cho ảnh mới mở: 0 trung tính · 1 Studio · 2 theo máy ảnh
async function readImage(p) {
  const ext = path.extname(p).toLowerCase();
  if (!IMG_EXT.includes(ext.slice(1))) throw new Error('Không phải tệp ảnh');
  if (['.png', '.tif', '.tiff', '.heic', '.heif', '.avif'].includes(ext)) srcOK.add(p);
  if (!NEED_CONVERT.has(ext)) {
    const buf = await fs.readFile(p);
    return { name: path.basename(p), type: ext === '.png' ? 'image/png' : 'image/' + ext.slice(1).replace('jpg', 'jpeg'), data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
  }
  const raw = RAW_EXT.includes(ext.slice(1));
  // RAW: rửa bằng bộ xử lý RAW riêng của Mira (số thực, giữ được vùng cháy / vùng tối) — chỉnh lại được ở mục RAW
  if (raw && RAW.available()) {
    try { const lk = rawLook, [r, ld] = await Promise.all([RAW.quick(p, { look: lk }, 2000), RAW.lensTable(p)]); rawOK.add(p); return { name: path.basename(p), type: 'image/jpeg', data: r.data, raw: { path: p, temp: r.info.temp, tint: r.info.tint, fw: r.info.fw, fh: r.info.fh, lk, ...(ld ? { ld: true } : {}), ...(r.info.lens === false ? { nolens: true } : {}) } }; }
    catch (err) { console.error('mira-raw', err.message); }
  }
  const tmp = path.join(os.tmpdir(), `mira-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`);
  // RAW: macOS "rửa" ảnh bằng bộ xử lý RAW có sẵn (giống app Ảnh / Xem trước), giữ đủ độ phân giải, chất lượng JPEG cao nhất
  const ok = RAW.WIN ? !raw && await RAW.convert(p, tmp).then(() => true, () => false) : await new Promise(res => execFile('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', raw ? '100' : '95', p, '--out', tmp], { timeout: 120000 }, err => res(!err)));
  if (!ok || !(await fs.stat(tmp).then(s => s.size > 1000).catch(() => false))) {
    if (raw) { // macOS chưa đọc được RAW này → dùng ảnh xem trước nhúng sẵn
      const buf = await fs.readFile(p), j = embeddedJpeg(buf);
      if (j) { const b = buf.subarray(j.s, j.e); return { name: path.basename(p), type: 'image/jpeg', note: `Không rửa được ${path.basename(p)} (tệp chép dở, bị hỏng, hoặc máy ảnh quá mới). Đang tạm dùng ảnh xem trước ${j.w}×${j.h} nằm sẵn trong tệp`, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; }
    }
    throw new Error('Không đọc được ảnh ' + path.basename(p) + (raw ? ' (tệp bị hỏng, chép dở, hoặc máy ảnh quá mới, app chưa đọc được)' : RAW.WIN && /\.hei[cf]$/.test(ext) ? ': Windows cần thêm bộ đọc ảnh HEIC. Mở Microsoft Store, cài "HEIF Image Extensions" và "HEVC Video Extensions" rồi nhập lại' : ''));
  }
  try { const buf = await fs.readFile(tmp); return { name: path.basename(p), type: 'image/jpeg', data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }; }
  finally { fs.unlink(tmp).catch(() => {}); }
}

if (process.platform === 'win32') app.setAppUserModelId('local.mirastudio.app'); // Windows cần mã này mới hiện được thông báo
let quitting = false; app.on('before-quit', () => { quitting = true; });
function createWindow() {
  const win = new BrowserWindow({
    width: 1560, height: 960, minWidth: 1180, minHeight: 720, show: !process.env.BS_HIDE, // chạy thử ngầm: không hiện cửa sổ
    backgroundColor: '#0e0e11', title: 'Mira Studio',
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 14 } } : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#b9b9c4', height: 44 }, autoHideMenuBar: true }),
    webPreferences: { preload: path.join(ROOT, 'preload.js'), additionalArguments: SIM ? ['--mira-sim-win'] : [], contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !!process.env.BS_THROTTLE /* tắt hãm tốc độ khi cửa sổ bị che / thu nhỏ: đang tạo sinh mà mở app khác vẫn chạy nhanh */ }
  });
  // đóng cửa sổ / thoát app: chờ giao diện lưu xong phiên rồi mới tắt, để không mất thao tác vừa làm
  let saved = false; win.on('close', e => {
    if (saved || win.webContents.isCrashed() || win.webContents.isLoading()) return; e.preventDefault(); if (win._closing) return; win._closing = true;
    const quit = quitting, done = () => { if (saved) return; saved = true; clearTimeout(t); ipcMain.removeListener('flushed', on); if (win.isDestroyed()) return; win.destroy(); if (quit || quitting) app.quit(); }, on = ev => { if (ev.sender === win.webContents) done(); }, t = setTimeout(done, 3000);
    ipcMain.on('flushed', on); win.webContents.send('flush');
  });
  win.loadURL('app://local/src/index.html');
  // Chế độ tự kiểm tra: BS_SELFTEST=1 npm start → tải AI, in kết quả rồi thoát
  if (process.env.BS_SELFTEST) {
    win.webContents.on('console-message', (e) => console.log('[renderer]', e.message));
    win.webContents.once('did-finish-load', async () => {
      const r = await win.webContents.executeJavaScript(`import('./ai.js').then(async m => { await m.loadAI(); const a = await m.analyze(new ImageData(320, 400)); return 'AI OK, faces=' + a.faces.length + ', seg=' + !!a.seg; }).catch(e => 'AI FAIL: ' + e.message)`);
      console.log('[selftest]', r, '| native:', await win.webContents.executeJavaScript('typeof window.native'));
      const imp = await win.webContents.executeJavaScript(`(async () => { if (!window.__bs) return 'app.js NOT LOADED'; const c = document.createElement('canvas'); c.width = 400; c.height = 500; const g = c.getContext('2d'); g.fillStyle = '#d9a'; g.fillRect(0,0,400,500); const b = await new Promise(r => c.toBlob(r, 'image/jpeg')); await window.__bs.importFiles([new File([b], 't.jpg', { type: 'image/jpeg' })]); return 'imported=' + window.__bs.images.length; })().catch(e => 'IMPORT FAIL: ' + e.message)`);
      console.log('[selftest]', imp);
      // BS_TESTSAM=1 BS_TESTOUT=<thư mục>: thử AI nhận diện vật thể (SAM), AI tạo sinh (SD), lớp màu, ⌘J trên ảnh tự vẽ
      if (process.env.BS_TESTSAM && process.env.BS_TESTOUT) {
        const OUT = JSON.stringify(process.env.BS_TESTOUT);
        const r3 = await win.webContents.executeJavaScript(`(async () => {
          const B = window.__bs, log = [], T = () => performance.now(), save = (n, b) => window.native.writeFile(${OUT}, n, b);
          const c = document.createElement('canvas'); c.width = 2400; c.height = 1600; const g = c.getContext('2d');
          g.fillStyle = '#b8323c'; g.fillRect(0, 0, 2400, 1600);
          for (let i = 0; i < 4; i++) { g.save(); g.translate(1150 + i * 120, 800 + i * 40); g.rotate(-.5 + i * .18); g.fillStyle = '#f2f0ec'; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 30; g.fillRect(-330, -480, 660, 960); g.fillStyle = '#8a7a5a'; g.font = '60px serif'; g.fillText('THE WEDDING', -250, -200); g.restore(); }
          g.fillStyle = '#ddd'; g.beginPath(); g.moveTo(300, 60); g.lineTo(700, 120); g.lineTo(560, 360); g.lineTo(260, 300); g.fill(); g.fillStyle = '#222'; g.fillRect(2100, 1000, 180, 260);
          const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)); B.images.length = 0; await B.importFiles([new File([b], 'thiep.jpg', { type: 'image/jpeg' })]);
          const x = B.images.at(-1); B.select(B.images.length - 1); let t = T();
          while (x.aiState !== 'done' && x.aiState !== 'error') await new Promise(s => setTimeout(s, 200));
          while (!x.samReady) await new Promise(s => setTimeout(s, 200));
          log.push('AI+SAM ' + ((T() - t) / 1000).toFixed(1) + 's, matte0=' + !!x.ai.matte0 + ' keep=' + x.ai.samKeep);
          const exp = async (name, p, mime = 'image/png', xx = x) => { const job = await B.workerJob(xx); const r = await B.rw().call({ ...job, type: 'export', p, max: 1600, mime, quality: .9 }); await save(name, r.buf); };
          await exp('s1-tachnen.png', { ...x.params, bgmode: 'transparent' });
          t = T(); await B.samRegion(x, { m: 'add', poly: true, pts: [[.08, 0], [.32, 0], [.32, .25], [.08, .25]], r: .004, soft: 0, smart: true });
          log.push('Marquee+AI ' + Math.round(T() - t) + 'ms objSel=' + (x.params.objSel || []).length);
          await exp('s2-chon-manh-vo.png', { ...x.params, bgmode: 'transparent' });
          x.params.objSel = []; x.cache = {};
          document.getElementById('fillmode').value = 'sd'; t = T();
          await B.genPoly([[.86, .6], [.97, .6], [.97, .82], [.86, .82]]); log.push('GenFill SD ' + ((T() - t) / 1000).toFixed(1) + 's ops=' + x.ops.length + ' gen.ready=' + B.gen.ready);
          await exp('s3-genfill.jpg', x.params, 'image/jpeg');
          if (${!!process.env.BS_TESTAUTOFILL}) { x.ops.pop(); x.cache = {}; document.getElementById('fillmode').value = 'auto'; await B.genPoly([[.86, .6], [.97, .6], [.97, .82], [.86, .82]]); await exp('s3b-auto.jpg', x.params, 'image/jpeg'); }
          B.addLayer(false); const L = x.params.layers?.[0]; if (L) { L.p.exposure = -50; L.p.warm = 60; } log.push('layer=' + !!L);
          await exp('s4-lop-mau.jpg', x.params, 'image/jpeg');
          t = T(); { const job = await B.workerJob(x); await B.rw().call({ ...job, type: 'export', p: { ...x.params, bgmode: 'transparent' }, max: 12000, mime: 'image/png', quality: 1 }); } log.push('exportPNG ' + Math.round(T() - t) + 'ms');
          t = T(); await B.layerViaCopy(); const ly = B.images.at(-1); log.push('Cmd+J ' + Math.round(T() - t) + 'ms → ' + ly.name + ' layerOf=' + ly.layerOf);
          while (ly.aiState !== 'done' && ly.aiState !== 'error') await new Promise(s => setTimeout(s, 200));
          await exp('s5-lop-cmdj.png', ly.params, 'image/png', ly);
          return log.join(' | ');
        })().catch(e => 'TEST FAIL: ' + e.message + ' ' + e.stack)`);
        console.log('[selftest] sam:', r3);
      }
      // BS_TESTSWITCH=<ảnh1>|<ảnh2>|…: đo độ giật khi chuyển qua lại giữa các ảnh
      if (process.env.BS_TESTSWITCH) {
        const r4 = await win.webContents.executeJavaScript(`(async () => {
          const B = window.__bs, paths = ${JSON.stringify(process.env.BS_TESTSWITCH.split('|'))}; B.images.length = 0;
          for (const p of paths) { const r = await window.native.readImage(p); await B.importFiles([new File([r.data], r.name, { type: r.type })]); }
          for (const x of B.images) while (x.aiState !== 'done' && x.aiState !== 'error') await new Promise(s => setTimeout(s, 200));
          if (${JSON.stringify(process.env.BS_SWITCHP || '')}) for (const x of B.images) Object.assign(x.params, JSON.parse(${JSON.stringify(process.env.BS_SWITCHP || '{}')}));
          const longs = []; new PerformanceObserver(l => l.getEntries().forEach(e => longs.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] });
          const raf = () => new Promise(r => requestAnimationFrame(() => r()));
          const out = [];
          for (let k = 0; k < 8; k++) { const i = (k + 1) % B.images.length; longs.length = 0; const y = B.images[i], s0 = y.shot; const t = performance.now(); B.select(i); const t1 = performance.now(); await raf(); await raf(); const t2 = performance.now(); while (y.shot === s0 && performance.now() - t < 8000) await new Promise(s => setTimeout(s, 10)); const t3 = performance.now(); await new Promise(s => setTimeout(s, 1500)); out.push('sel=' + Math.round(t1 - t) + ' frame=' + Math.round(t2 - t) + ' ready=' + Math.round(t3 - t) + ' long=[' + longs.join(',') + ']'); }
          // kéo thanh Phơi sáng liên tục 1 giây: đo khung hình bị khựng
          const el = document.getElementById('exposure'), x = B.images[B.images.length - 1]; B.select(B.images.length - 1); await new Promise(s => setTimeout(s, 3000)); longs.length = 0; let fr = 0, worst = 0, last = performance.now(); const s0 = x.shot;
          const t0 = performance.now(); while (performance.now() - t0 < 1000) { el.value = String(Math.round(Math.sin((performance.now() - t0) / 150) * 60)); el.dispatchEvent(new Event('input', { bubbles: true })); await raf(); const n = performance.now(); worst = Math.max(worst, n - last); last = n; fr++; }
          await new Promise(s => setTimeout(s, 1500)); out.push('drag fps=' + fr + ' worst=' + Math.round(worst) + 'ms long=[' + longs.join(',') + '] final=' + (x.shot !== s0) + ' exp=' + x.params.exposure);
          return out.join(' | ');
        })().catch(e => 'TEST FAIL: ' + e.message + ' ' + e.stack)`);
        console.log('[selftest] switch:', r4);
      }
      // BS_TESTPRO=<ảnh1>|<ảnh2>… BS_TESTOUT=<thư mục>: thử chỉnh màu chuyên sâu + LUT đồng bộ, chụp giao diện
      if (process.env.BS_TESTPRO && process.env.BS_TESTOUT) {
        const OUT = JSON.stringify(process.env.BS_TESTOUT);
        const r5 = await win.webContents.executeJavaScript(`(async () => {
          const B = window.__bs, save = (n, b) => window.native.writeFile(${OUT}, n, b), paths = ${JSON.stringify((process.env.BS_TESTPRO || '').split('|'))}; B.images.length = 0;
          for (const p of paths) { const r = await window.native.readImage(p); await B.importFiles([new File([r.data], r.name, { type: r.type })]); }
          for (const x of B.images) while (x.aiState !== 'done' && x.aiState !== 'error') await new Promise(s => setTimeout(s, 200));
          B.select(0); const x = B.images[0], log = [];
          const exp = async (name, p, xx = x) => { const job = await B.workerJob(xx); const r = await B.rw().call({ ...job, type: 'export', p, max: 1400, mime: 'image/jpeg', quality: .9 }); await save(name, r.buf); };
          await exp('p0-goc.jpg', x.params);
          const P = (o, g) => { const p = structuredClone(x.params); Object.assign(p, o); if (g) Object.assign(p.grade, g); return p; };
          await exp('p1-skintone.jpg', P({ stHue: 80, stSat: 60, stLig: 40 }));
          await exp('p2-dehaze.jpg', P({ dehaze: 50 }));
          await exp('p3-nr.jpg', P({ nrL: 70, nrC: 80 }));
          await exp('p4-levels.jpg', P({ lvB: 20, lvG: 25, lvOB: 15 }));
          await exp('p5-cbal.jpg', P({}, { maH: 30, maS: 20, mdH: 200, mdS: 30, shL: 20, hiL: -20 }));
          // LUT đồng bộ cho tất cả ảnh
          document.querySelector('.tabs [data-t=lut]').click(); await new Promise(s => setTimeout(s, 300));
          document.querySelector('#lutscope [data-v=all]').click();
          const tile = [...document.querySelectorAll('#luts .tile')].find(b => b.dataset.lut); tile.click();
          log.push('lut=' + tile.dataset.lut + ' → ' + B.images.map(y => y.params.lut).join(','));
          await new Promise(s => setTimeout(s, 1500));
          return log.join(' | ');
        })().catch(e => 'TEST FAIL: ' + e.message + ' ' + e.stack)`);
        console.log('[selftest] pro:', r5);
        const fs2 = require('fs'), path2 = require('path');
        fs2.writeFileSync(path2.join(process.env.BS_TESTOUT, 'ui-lut.png'), (await win.webContents.capturePage()).toPNG());
        await win.webContents.executeJavaScript(`document.querySelector('.tabs [data-t=color]').click(); document.getElementById('s-cbal').scrollIntoView(); 1`); await new Promise(s => setTimeout(s, 600));
        fs2.writeFileSync(path2.join(process.env.BS_TESTOUT, 'ui-color.png'), (await win.webContents.capturePage()).toPNG());
      }
      // BS_TESTC1=<ảnh RAW>|<ảnh 2> BS_TESTOUT=<thư mục>: thử rửa RAW, bánh xe màu, hút màu, lớp gradient, chấm sao, so sánh, chụp giao diện
      if (process.env.BS_TESTC1 && process.env.BS_TESTOUT) {
        const OUT = JSON.stringify(process.env.BS_TESTOUT), fs2 = require('fs'), path2 = require('path');
        const shot = async n => { await new Promise(s => setTimeout(s, 900)); fs2.writeFileSync(path2.join(process.env.BS_TESTOUT, n), (await win.webContents.capturePage()).toPNG()); };
        const ev = c => win.webContents.executeJavaScript(`(async () => { const B = window.__bs, W = ms => new Promise(s => setTimeout(s, ms)), save = (n, b) => window.native.writeFile(${OUT}, n, b); ${c} })().catch(e => 'TEST FAIL: ' + e.message + ' ' + e.stack)`);
        console.log('[selftest] c1 import:', await ev(`const paths = ${JSON.stringify((process.env.BS_TESTC1 || '').split('|'))}; B.images.length = 0; const t0 = performance.now();
          for (const p of paths) { const r = await window.native.readImage(p); await B.importFiles([Object.assign(new File([r.data], r.name, { type: r.type }), { raw: r.raw })]); }
          for (const x of B.images) while (x.aiState !== 'done' && x.aiState !== 'error') await W(200);
          B.select(0); return 'n=' + B.images.length + ' raw=' + !!B.images[0].raw + ' size=' + B.images[0].fw + 'x' + B.images[0].fh + ' ms=' + Math.round(performance.now() - t0);`));
        await shot('c1-light.png');
        console.log('[selftest] c1 raw:', await ev(`const x = B.images[0], exp = async (n, p = x.params) => { const job = await B.workerJob(x); const r = await B.rw().call({ ...job, type: 'export', p, max: 1600, mime: 'image/jpeg', quality: .9 }); await save(n, r.buf); };
          await exp('r0-default.jpg');
          const t0 = performance.now(); for (const [k, v] of [['raw.hl', 85], ['raw.sh', 60], ['raw.exp', -20]]) { const el = document.getElementById(k); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }
          await W(30); while (B.st().rawBusy) await W(20); const tp = performance.now() - t0;
          const t1 = performance.now(); await B.rawFull(x); const tf = performance.now() - t1; await exp('r1-recover.jpg');
          return 'preview ms=' + Math.round(tp) + ' full ms=' + Math.round(tf) + ' key=' + x.rawFK;`));
        await shot('c1-raw.png');
        console.log('[selftest] c1 color:', await ev(`const x = B.images[0]; document.querySelector('.tabs [data-t=color]').click(); await W(200);
          const set = (k, v) => { const el = document.getElementById(k); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
          set('shH', 210); set('shS', 35); set('hiH', 40); set('hiS', 30); set('mdL', 10); B.commit(x, 'test');
          B.cePick(.4, .75); await W(300); set('ce.dh', 60); set('ce.ds', 40); B.commit(x, 'ce');
          return 'grade=' + JSON.stringify(x.params.grade) + ' ce=' + JSON.stringify(x.params.ce);`));
        await shot('c1-color.png');
        console.log('[selftest] c1 layer:', await ev(`const x = B.images[0]; document.querySelector('.tabs [data-t=layers]').click(); document.getElementById('ly-glin').click(); await W(200);
          const L = x.params.layers.at(-1); L.p.exposure = -60; L.p.warm = -30; B.commit(x, 'lay'); document.getElementById('ly-show').checked = true; B.loadParams(); await W(600);
          const job = await B.workerJob(x); const r = await B.rw().call({ ...job, type: 'export', p: x.params, max: 1600, mime: 'image/jpeg', quality: .9 }); await save('r2-color-layer.jpg', r.buf);
          return 'layers=' + x.params.layers.length + ' g=' + JSON.stringify(L.g);`));
        await shot('c1-layers.png');
        console.log('[selftest] c1 rate:', await ev(`B.setRating(4); B.setLabel(3); B.images.forEach(y => y.sel = true); B.toggleCg(true); await W(2500); return 'r=' + B.images.map(y => y.rating + '/' + y.label).join(',');`));
        await shot('c1-compare.png');
        console.log('[selftest] c1 copy:', await ev(`B.toggleCg(false); B.select(0); B.openCpd('sync'); await W(200); return document.getElementById('cpd').open;`));
        await shot('c1-copy.png');
        console.log('[selftest] c1 sync:', await ev(`document.getElementById('cpd-ok').click(); await W(1500); const y = B.images[1]; return 'y.grade.shS=' + y.params.grade.shS + ' y.ce=' + (y.params.ce || []).length + ' y.layers=' + (y.params.layers || []).length;`));
      }
      // BS_TESTFILL=<ảnh> BS_FILLPTS='[[x,y],…]' BS_FILLR=<r> BS_FILLMODE=sd|auto BS_TESTOUT=<thư mục>: thử Generative Fill bằng cọ
      if (process.env.BS_TESTFILL && process.env.BS_TESTOUT) {
        const OUT = JSON.stringify(process.env.BS_TESTOUT);
        console.log('[selftest] fill:', await win.webContents.executeJavaScript(`(async () => { const B = window.__bs, W = ms => new Promise(s => setTimeout(s, ms)); B.images.length = 0; window.__noDeghost = ${!!process.env.BS_NODEGHOST};
          const r = await window.native.readImage(${JSON.stringify(process.env.BS_TESTFILL)}); await B.importFiles([Object.assign(new File([r.data], r.name, { type: r.type }), { raw: r.raw })]);
          const x = B.images[0]; while (x.aiState !== 'done' && x.aiState !== 'error') await W(200); B.select(0);
          while (!B.gen.ready && B.gen.ok) await W(300);
          document.getElementById('fillmode').value = ${JSON.stringify(process.env.BS_FILLMODE || 'sd')}; const out = [];
          for (let k = 0; k < ${+(process.env.BS_FILLN || 1)}; k++) { x.ops.length = 0; x.opsVer = (x.opsVer || 0) + 1; x.prev = null; x.hiCanvas = null; x.cache = {};
            const t0 = performance.now(); await B.eraseStroke({ pts: ${process.env.BS_FILLPTS || '[[.5,.5]]'}, r: ${+(process.env.BS_FILLR || .05)} }); out.push(Math.round(performance.now() - t0) + 'ms ops=' + x.ops.length);
            const job = await B.workerJob(x); const res = await B.rw().call({ ...job, type: 'export', p: x.params, max: 2000, mime: 'image/png', quality: 1 }); await window.native.writeFile(${OUT}, 'fill-' + k + '.png', res.buf); }
          return out.join(' | ') + ' gen=' + B.gen.ok + '/' + B.gen.ready; })().catch(e => 'TEST FAIL: ' + e.message + ' ' + e.stack)`));
      }
      // BS_BENCH=<tệp .js> BS_TESTOUT=<thư mục>: chạy bộ đo hàng loạt (thân hàm async, trả về chuỗi kết quả)
      if (process.env.BS_BENCH) {
        if (process.env.BS_MIN) win.minimize();
        // nhiều tệp cách nhau bằng dấu phẩy: chạy lần lượt, chụp màn hình sau mỗi tệp (bench-shot-<k>.png)
        for (const [k, f] of process.env.BS_BENCH.split(',').entries()) {
          const code = require('fs').readFileSync(f, 'utf8');
          console.log('[selftest] bench:', await win.webContents.executeJavaScript(`(async () => { const OUT = ${JSON.stringify(process.env.BS_TESTOUT || '')}; ${code} })().catch(e => 'BENCH FAIL: ' + e.message + ' ' + e.stack)`));
          if (process.env.BS_TESTOUT) { await new Promise(s => setTimeout(s, 900)); require('fs').writeFileSync(require('path').join(process.env.BS_TESTOUT, 'bench-shot-' + k + '.png'), (await win.webContents.capturePage()).toPNG()); }
        }
      }
      // BS_TESTIMG=<ảnh> BS_TESTOUT=<thư mục>: thử AI xóa mụn + AI xóa + tách nền trên ảnh thật, lưu ảnh trước/sau
      if (process.env.BS_TESTIMG && process.env.BS_TESTOUT) {
        const r2 = await win.webContents.executeJavaScript(`(async () => {
          const t0 = performance.now(), r = await window.native.readImage(${JSON.stringify(process.env.BS_TESTIMG)});
          const B = window.__bs; B.images.length = 0; await B.importFiles([new File([r.data], r.name, { type: r.type })]);
          const x = B.images.at(-1); B.select(B.images.length - 1);
          while (x.aiState !== 'done' && x.aiState !== 'error') await new Promise(s => setTimeout(s, 200));
          const tAI = performance.now() - t0, f = [...x.ai.faces].sort((a, b) => (b[454].x - b[234].x) - (a[454].x - a[234].x))[0];
          const snap = async (name) => { const full = await B.hiBase(x); let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } const W = full.width, H = full.height, X0 = Math.max(0, a * W - (c - a) * W * .2) | 0, Y0 = Math.max(0, b * H - (d - b) * H * .2) | 0, cw = Math.min(W - X0, (c - a) * W * 1.4) | 0, ch = Math.min(H - Y0, (d - b) * H * 1.4) | 0; const cc = Object.assign(document.createElement('canvas'), { width: cw, height: ch }); cc.getContext('2d').drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch); const blob = await new Promise(s => cc.toBlob(s, 'image/jpeg', .92)); await window.native.writeFile(${JSON.stringify(process.env.BS_TESTOUT)}, name, await blob.arrayBuffer()); };
          await snap('1-truoc.jpg');
          const t1 = performance.now(); await B.aiAcne(); const tAcne = performance.now() - t1; x.hiCanvas = null; await snap('2-sau-ai-xoa-mun.jpg');
          const matte = x.ai.matte ? x.ai.matte.width + 'x' + x.ai.matte.height : 'none';
          if (matte !== 'none') { const blob = await new Promise(s => x.ai.matte.toBlob(s, 'image/png')); await window.native.writeFile(${JSON.stringify(process.env.BS_TESTOUT)}, '3-tach-nen.png', await blob.arrayBuffer()); }
          // ghép nền mới lên vùng tóc ở độ phân giải gốc để soi viền tóc
          const E = await import('./engine.js'), full = await B.hiBase(x), W = full.width, H = full.height;
          let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
          const fwp = (c - a) * W, X0 = Math.max(0, a * W - fwp * 1.1) | 0, Y0 = Math.max(0, b * H - fwp * .9) | 0, cw = Math.min(W - X0, fwp * 3.2) | 0, ch = Math.min(H - Y0, fwp * 3.2) | 0;
          const g0 = full.getContext('2d', { willReadFrequently: true }), crop = g0.getImageData(X0, Y0, cw, ch);
          for (const [nm, mode, col] of [['4-nen-trang.jpg', 'color', '#ffffff'], ['5-nen-xanh-dam.jpg', 'color', '#1f3a5f']]) {
            const p = structuredClone(E.DEFAULTS); p.bgmode = mode; p.bgcolor = col;
            const t1 = performance.now(), o = E.render(crop, x.ai, p, {}, null, { W, H, ox: X0, oy: Y0 }), tt = performance.now() - t1;
            const cc = Object.assign(document.createElement('canvas'), { width: cw, height: ch }); cc.getContext('2d').putImageData(o, 0, 0);
            const blob = await new Promise(s => cc.toBlob(s, 'image/jpeg', .92)); await window.native.writeFile(${JSON.stringify(process.env.BS_TESTOUT)}, nm, await blob.arrayBuffer());
            console.log('[selftest] ' + nm + ' ' + cw + 'x' + ch + ' ' + (tt | 0) + 'ms');
          }
          // thử cọ "Bớt vùng nền" (thông minh) dọc bên phải đầu, nơi hay sót mảng rèm
          {
            const p = structuredClone(E.DEFAULTS); p.bgmode = 'color'; p.bgcolor = '#1f3a5f';
            const fx = c + (c - a) * .45, st = { m: 'sub', pts: [], r: (c - a) * W * .09 / Math.max(W, H), soft: .3, smart: true };
            for (let t = 0; t <= 10; t++) st.pts.push([fx, b + (d - b) * (t / 10) * 1.3]);
            const meanA = (pp) => { const A = E.personAlpha(crop, x.ai, pp, {}, { W, H, ox: X0, oy: Y0 }); let s = 0, n = 0; for (const [px, py] of st.pts) { const X = Math.round(px * W - X0), Y = Math.round(py * H - Y0); if (X < 0 || Y < 0 || X >= cw || Y >= ch) continue; s += A[Y * cw + X]; n++; } return n ? (s / n / 255).toFixed(2) : 'n/a'; };
            const cnt = (pp) => { const A = E.personAlpha(crop, x.ai, pp, {}, { W, H, ox: X0, oy: Y0 }); let n = 0; const rr = st.r * Math.max(W, H); for (const [px, py] of st.pts) { const X = Math.round(px * W - X0), Y = Math.round(py * H - Y0); for (let dy = -rr; dy <= rr; dy += 2) for (let dx = -rr; dx <= rr; dx += 2) { const xx = X + dx | 0, yy = Y + dy | 0; if (xx >= 0 && yy >= 0 && xx < cw && yy < ch && A[yy * cw + xx] > 76) n++; } } return n; };
            const before = meanA(p) + ' px>0.3:' + cnt(p); p.mask = [st]; const after = meanA(p) + ' px>0.3:' + cnt(p);
            const o = E.render(crop, x.ai, p, {}, null, { W, H, ox: X0, oy: Y0 }), cc = Object.assign(document.createElement('canvas'), { width: cw, height: ch }); cc.getContext('2d').putImageData(o, 0, 0);
            const blob = await new Promise(s => cc.toBlob(s, 'image/jpeg', .92)); await window.native.writeFile(${JSON.stringify(process.env.BS_TESTOUT)}, '6-sau-co-bot.jpg', await blob.arrayBuffer());
            console.log('[selftest] co-bot alpha truoc=' + before + ' sau=' + after);
          }
          // Đo tốc độ vẽ bản xem trước (bật / tắt tách nền), để tìm chỗ lag
          if (${!!process.env.BS_TESTPERF}) {
            const T = (label, p, cache) => { const t = performance.now(); E.render(x.prev, x.ai, p, {}, cache); return label + '=' + (performance.now() - t | 0) + 'ms'; };
            const base = structuredClone(x.params), c1 = {}, out = [];
            out.push(T('lanh-dau', base, c1), T('keo-thanh', { ...base, smooth: 50 }, c1));
            const bg = { ...base, bgmode: 'color', bgcolor: '#ffffff' }, c2 = {};
            out.push(T('nen-lanh-dau', bg, c2), T('nen-keo-thanh', { ...bg, smooth: 40 }, c2), T('nen-keo-thanh2', { ...bg, smooth: 30 }, c2));
            const tp = { ...base, bgmode: 'transparent' }, c3 = {}; out.push(T('xoanen-lanh', tp, c3), T('xoanen-keo', { ...tp, smooth: 20 }, c3));
            console.log('[selftest] perf ' + x.prev.width + 'x' + x.prev.height + ' ' + out.join(' '));
          }
          // AI chọn vật thể: ⇧ bấm vào mẹ = chỉ giữ mẹ (bỏ bé) → PNG
          if (${!!process.env.BS_TESTPICK}) {
            const S = await import('./ai-select.js'), fs2 = [...x.ai.faces].sort((p, q) => q[4].x - p[4].x), mom = fs2[0], baby = fs2.at(-1), hat = ${JSON.stringify(process.env.BS_PICK || '')} === 'hat';
            const px = hat ? baby[10].x : mom[152].x, py = hat ? Math.max(.01, baby[10].y - (baby[152].y - baby[10].y) * .55) : Math.min(.98, mom[152].y + (mom[152].y - mom[10].y) * .8);
            const t3 = performance.now(), mc = await S.selectAt(x.orig, px, py), tp = performance.now() - t3;
            x.ai.obj = { t1: mc }; const pp = structuredClone(E.DEFAULTS); pp.bgmode = 'transparent'; pp.objSel = [{ m: hat ? 'add' : 'only', x: px, y: py, id: 't1' }];
            const o = E.render(x.prev, x.ai, pp, {}, null), c3 = Object.assign(document.createElement('canvas'), { width: o.width, height: o.height }); c3.getContext('2d').putImageData(o, 0, 0);
            const b3 = await new Promise(s => c3.toBlob(s, 'image/png')); await window.native.writeFile(${JSON.stringify(process.env.BS_TESTOUT)}, '9-chi-giu-me.png', await b3.arrayBuffer());
            const mb = await new Promise(s => mc.toBlob(s, 'image/png')); await window.native.writeFile(${JSON.stringify(process.env.BS_TESTOUT)}, '9-mask-me.png', await mb.arrayBuffer());
            console.log('[selftest] AI chon vat the ' + mc.width + 'x' + mc.height + ' ' + (tp | 0) + 'ms');
          }
          // Tự động làm đẹp: lưu ảnh mặt trước / sau ở độ phân giải gốc
          if (${!!process.env.BS_TESTAUTO}) {
            document.getElementById('auto').click(); await new Promise(s => setTimeout(s, 300));
            const pa = structuredClone(x.params); pa.bgmode = 'none';
            const fc = Math.max(0, a * W - fwp * .15) | 0, fr = Math.max(0, b * H - fwp * .15) | 0, fwd = Math.min(W - fc, fwp * 1.3) | 0, fht = Math.min(H - fr, (d - b) * H * 1.3) | 0;
            const fcrop = g0.getImageData(fc, fr, fwd, fht);
            for (const [nm, pp] of [['7-mat-goc.jpg', structuredClone(E.DEFAULTS)], ['8-mat-tu-dong.jpg', pa]]) {
              const o = E.render(fcrop, x.ai, pp, {}, null, { W, H, ox: fc, oy: fr }), c2 = Object.assign(document.createElement('canvas'), { width: fwd, height: fht }); c2.getContext('2d').putImageData(o, 0, 0);
              const bl = await new Promise(s => c2.toBlob(s, 'image/jpeg', .93)); await window.native.writeFile(${JSON.stringify(process.env.BS_TESTOUT)}, nm, await bl.arrayBuffer());
            }
            console.log('[selftest] auto params ' + JSON.stringify(Object.fromEntries(Object.entries(pa).filter(([k, v]) => typeof v === 'number' && v && !['bgblur', 'feather', 'lutAmt', 'skinOnly'].includes(k)))));
          }
          // xuất PNG tách nền ở độ phân giải gốc (giống nút Xuất → PNG tách nền)
          if (${!!process.env.BS_TESTCUT}) {
            const t2 = performance.now(), bmp = await createImageBitmap(x.file, { imageOrientation: 'from-image' }), w = bmp.width, h = bmp.height;
            const cc = Object.assign(document.createElement('canvas'), { width: w, height: h }), cx = cc.getContext('2d', { willReadFrequently: true });
            cx.drawImage(bmp, 0, 0); bmp.close(); const fullD = cx.getImageData(0, 0, w, h);
            const pp = { ...x.params, bgmode: 'transparent' }; cx.putImageData(E.render(fullD, x.ai, pp, {}, null), 0, 0);
            const blob = await new Promise(s => cc.toBlob(s, 'image/png')); await window.native.writeFile(${JSON.stringify(process.env.BS_TESTOUT)}, 'tachnen.png', await blob.arrayBuffer());
            console.log('[selftest] PNG tach nen ' + w + 'x' + h + ' ' + ((performance.now() - t2) / 1000).toFixed(1) + 's ' + (blob.size / 1e6).toFixed(1) + 'MB');
          }
          return 'faces=' + x.ai.faces.length + ' matte=' + matte + ' tAI=' + (tAI | 0) + 'ms aiAcne=' + (tAcne | 0) + 'ms ops=' + x.ops.length;
        })().catch(e => 'TEST FAIL: ' + e.message + ' ' + e.stack)`);
        console.log('[selftest]', r2);
      }
      app.quit();
    });
  }
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
}

if (process.env.BS_HIDE) app.dock?.hide();
app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    const p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
    if (!p.startsWith(ROOT + path.sep)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(p).toString());
  });

  // Chọn thư mục xuất ảnh
  ipcMain.handle('pick-dir', async (e, def) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: LEGAL.L('Chọn thư mục lưu ảnh'), properties: ['openDirectory', 'createDirectory'], buttonLabel: LEGAL.L('Lưu vào đây'), defaultPath: typeof def === 'string' ? def : undefined
    });
    return r.canceled ? null : r.filePaths[0];
  });

  // Ghi một ảnh vào thư mục đã chọn, không ghi đè: tự thêm số nếu trùng tên
  const okSrc = src => typeof src === 'string' && path.isAbsolute(src) && IMG_EXT.includes(path.extname(src).slice(1).toLowerCase());
  // opt: { sub: thư mục con, mode: 'num' | 'over' | 'skip', keep: đường dẫn các ảnh gốc đang mở, made: tệp vừa xuất trong loạt này }
  const fold = p => path.normalize(p).normalize('NFC').toLowerCase(), busyOut = new Set();
  const has = p => fs.access(p).then(() => true, () => false);
  const badName = s => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 120);
  const outDir = async (dir, src, opt = {}) => {
    const base = dir === '@src' ? (okSrc(src) ? path.dirname(src) : null) : dir;
    if (typeof base !== 'string' || !path.isAbsolute(base)) throw new Error('NODIR');
    if (!await has(base)) throw new Error('NODIR'); // ổ rời đã rút: báo ngay, không tự tạo thư mục ma
    const sub = badName(String(opt.sub || '').trim()); if (!sub || sub === '..') return base;
    const d = path.join(base, sub); await fs.mkdir(d, { recursive: true }); return d;
  };
  // tệp này có phải ảnh gốc đang mở không (cả khi khác hoa thường hoặc qua lối tắt)
  const isOrig = async (t, keep = []) => { const b = fold(path.basename(t)); for (const k of keep) { if (fold(path.basename(k)) !== b) continue; if (fold(k) === fold(t)) return true; try { const [a, c] = await Promise.all([fs.stat(k), fs.stat(t)]); if (a.ino === c.ino && a.dev === c.dev) return true; } catch {} } return false; };
  const outErr = e => { const c = e?.code || e?.message; return new Error(c === 'ENOSPC' ? 'STOP:Ổ đĩa đã đầy' : c === 'NODIR' || c === 'ENOENT' ? 'STOP:Không thấy thư mục lưu (ổ rời đã rút?)' : c === 'EACCES' || c === 'EPERM' || c === 'EROFS' ? 'STOP:Không được phép ghi vào thư mục này, anh chọn thư mục khác nhé' : e.message); };
  const saveTo = async (dir, name, src, write, opt = {}, meta = src) => {
    let hold = null, tmp = null;
    try {
      const d = await outDir(dir, src, opt), safe = path.basename(badName(name)), ext = path.extname(safe), stem = safe.slice(0, safe.length - ext.length), made = new Set((opt.made || []).map(fold));
      let target = path.join(d, safe), n = 1;
      while (busyOut.has(fold(target)) || await has(target) && !(opt.mode === 'over' && !made.has(fold(target)) && !await isOrig(target, opt.keep))) target = path.join(d, `${stem}-${n++}${ext}`);
      busyOut.add(hold = fold(target)); tmp = path.join(d, `.${stem}.${process.pid}-${Date.now().toString(36)}.dang-ghi${ext}`); // ghi ra tệp tạm rồi mới đổi tên: mất điện / tắt app giữa chừng không để lại ảnh hỏng
      await write(tmp); if (okSrc(meta)) await RAW.copyMeta(meta, tmp); // giữ máy ảnh, ống kính, ngày chụp
      await fs.rename(tmp, target); tmp = null; return target;
    } catch (e) { throw outErr(e); }
    finally { if (hold) busyOut.delete(hold); if (tmp) fs.unlink(tmp).catch(() => {}); }
  };
  ipcMain.handle('write-file', (_e, dir, name, buf, src, opt) => saveTo(dir, name, src, t => fs.writeFile(t, Buffer.from(buf)), opt));
  ipcMain.handle('write-image16', (_e, dir, name, buf, { w, h, ch, fmt }, src, opt) => saveTo(dir, name, src, t => RAW.encode16(t, buf, w, h, ch, fmt === 'png' ? 'png' : 'tif', okSrc(src) ? src : null), opt, null));
  // trước khi xử lý từng ảnh: thư mục còn đó không, ảnh này đã có sẵn (chế độ bỏ qua) chưa
  ipcMain.handle('out-check', async (_e, dir, name, src, opt = {}) => { try { const t = path.join(await outDir(dir, src, opt), path.basename(badName(name))); return { has: await has(t) && !(opt.made || []).map(fold).includes(fold(t)) }; } catch (e) { return { err: outErr(e).message }; } });
  let awake = null; ipcMain.handle('out-busy', (e, v) => { const w = BrowserWindow.fromWebContents(e.sender); w?.setProgressBar(v == null ? -1 : v); if (v != null && awake == null) awake = powerSaveBlocker.start('prevent-app-suspension'); if (v == null && awake != null) { powerSaveBlocker.stop(awake); awake = null; } });
  // điểm ảnh 16-bit của ảnh đã mở (RAW, TIFF, PNG, HEIC) — chỉ dùng lúc xuất
  ipcMain.handle('px16', (_e, p, params) => rawOK.has(p) ? RAW.deep(p, params || {}, true) : srcOK.has(p) ? RAW.deep(p, null, false) : null);

  ipcMain.handle('reveal', (_e, p) => shell.showItemInFolder(p));

  // Mở ảnh bằng hộp thoại của macOS
  ipcMain.handle('open-images', async (e) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: LEGAL.L('Nhập ảnh'), buttonLabel: LEGAL.L('Nhập'), properties: ['openFile', 'multiSelections'],
      filters: [{ name: LEGAL.L('Ảnh'), extensions: IMG_EXT }]
    });
    if (r.canceled) return [];
    return r.filePaths.map(p => ({ name: path.basename(p), path: p })); // giao diện tự đọc từng ảnh, có tấm nào hiện tấm đó
  });
  // AI nặng (LaMa vẽ lại vùng, MODNet tách nền)
  ipcMain.handle('ai-available', () => AI.available());
  ipcMain.handle('ai-inpaint', async (_e, rgba, mask) => AI.inpaint(new Uint8Array(rgba), new Uint8Array(mask)));
  ipcMain.handle('ai-matte', async (_e, rgba, w, h) => AI.matte(new Uint8Array(rgba), w, h));
  // AI nhận diện vật thể (Segment Anything 2.1)
  ipcMain.handle('ai-who', async (_e, rgba, n) => AI.faceWho(new Uint8Array(rgba), n));
  ipcMain.handle('sam-encode', async (_e, key, rgba) => AI.samEncode(key, new Uint8Array(rgba)));
  ipcMain.handle('sam-drop', (_e, key) => { AI.samDrop(key); });
  ipcMain.handle('sam-multi', async (_e, key, qs) => AI.samMulti(key, qs));
  ipcMain.handle('sam-decode', async (_e, key, pts, box, tight) => AI.samDecode(key, pts, box, tight));
  // AI tạo sinh giống ảnh thật (Stable Diffusion Inpainting, Core ML)
  ipcMain.handle('gen-status', () => ({ available: !SIM && GEN.available(), ready: !SIM && GEN.ready() }));
  ipcMain.handle('gen-download', async (e) => GEN.download(p => { if (!e.sender.isDestroyed()) e.sender.send('gen-progress', { kind: 'download', p }); }));
  ipcMain.handle('gen-cancel', () => { const a = GEN.cancel(), b = ERASE.cancel(); return a || b; });
  ipcMain.handle('erase-status', () => ({ available: !SIM && ERASE.available(), ready: !SIM && ERASE.ready() }));
  ipcMain.handle('erase-download', async (e) => ERASE.download(p => { if (!e.sender.isDestroyed()) e.sender.send('gen-progress', { kind: 'download', p }); }));
  ipcMain.handle('erase-fill', async (e, img, mask, seed, init) => ERASE.erase(img, mask, seed, init));
  ipcMain.handle('gen-fill', async (e, img, mask, seed, init, strength, opts) => GEN.fill(img, mask, seed, p => { if (!e.sender.isDestroyed()) e.sender.send('gen-progress', { kind: 'fill', p }); }, init, strength, opts));
  // AI vẽ thật hơn (FLUX.2 klein): chạy nền sau khi xóa vật
  ipcMain.handle('hq-status', () => ({ available: !SIM && HQ.available(), ready: !SIM && HQ.ready() }));
  ipcMain.handle('hq-download', async (e) => HQ.download(p => { if (!e.sender.isDestroyed()) e.sender.send('gen-progress', { kind: 'hq-dl', p }); }));
  ipcMain.handle('hq-fill', async (e, img, seed) => HQ.fill(img, seed, p => { if (!e.sender.isDestroyed()) e.sender.send('gen-progress', { kind: 'hq', p }); }));
  ipcMain.handle('hq-stop', () => HQ.stop());
  app.on('will-quit', () => { GEN.stop(); ERASE.stop(); HQ.stop(); });
  AI.warm(); // AI tạo sinh chiếm ~5 GB bộ nhớ → chỉ nạp khi người dùng chọn công cụ cần tới (erase-warm)

  // Đọc một ảnh theo đường dẫn (dùng khi kéo thả ảnh HEIC / TIFF mà trình duyệt không tự đọc được)
  ipcMain.handle('view-image', async (_e, p, o) => { const ext = path.extname(p).toLowerCase(); if (!IMG_EXT.includes(ext.slice(1)) || RAW_EXT.includes(ext.slice(1))) throw new Error('view kind'); const r = await VIEW.view(p, o); if (['.png', '.tif', '.tiff', '.heic', '.heif', '.avif'].includes(ext)) srcOK.add(p); return r; });
  app.on('will-quit', () => VIEW.stop());
  ipcMain.handle('read-image', async (_e, p) => ({ ...(await readImage(p)), path: p }));
  ipcMain.handle('session-save', (_e, p, json, blobs, info) => SES.save(p, String(json), blobs, info));
  ipcMain.handle('session-load', (_e, p) => SES.load(p));
  ipcMain.handle('session-blob', (_e, p, id) => SES.blob(p, id));
  ipcMain.handle('project-list', () => SES.list());
  ipcMain.handle('project-make', () => SES.make());
  ipcMain.handle('project-rename', (_e, p, name) => SES.rename(p, name));
  ipcMain.handle('project-copy', (_e, p, name) => SES.copy(p, name));
  ipcMain.handle('project-del', async (_e, p) => { if (!SES.okP(p)) return false; await shell.trashItem(SES.dir(p)); return true; }); // vào Thùng rác, lỡ tay vẫn lấy lại được
  ipcMain.handle('open-folder', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: LEGAL.L('Mở thư mục ảnh'), buttonLabel: LEGAL.L('Mở'), properties: ['openDirectory'] }); if (r.canceled) return null;
    const d = r.filePaths[0], L = (await fs.readdir(d)).filter(n => n[0] !== '.' && IMG_EXT.includes(path.extname(n).slice(1).toLowerCase())).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    return { name: path.basename(d), files: L.map(n => ({ name: n, path: path.join(d, n) })) };
  });
  // Rửa lại ảnh RAW với thông số mới (phơi sáng, cân bằng trắng, kéo vùng sáng / tối, giảm nhiễu…)
  ipcMain.handle('erase-warm', () => { if (ERASE.ready()) ERASE.warm(); else if (GEN.available()) GEN.warm(); });
  ipcMain.handle('raw-look', (_e, v) => { rawLook = [0, 1, 2].includes(v) ? v : 1; });
  ipcMain.handle('raw-develop', async (_e, p, params, max) => { if (!rawOK.has(p)) throw new Error('Tệp RAW chưa được mở'); const r = await RAW.develop(p, params || {}, Math.max(0, +max || 0)); return { data: r.data, info: r.info }; });
  app.on('will-quit', () => RAW.stop());

  // tác giả, bản quyền, điều khoản, quyền riêng tư, bảo mật
  LEGAL.setup();
  ipcMain.handle('show-doc', (e, key) => LEGAL.showDoc(key, BrowserWindow.fromWebContents(e.sender)));
  ipcMain.on('ui-lang', (_e, l) => LEGAL.setLang(String(l)));
  ipcMain.handle('update-check', () => UPD.check());
  ipcMain.handle('donate-info', () => DON.INFO);
  const fbDirOK = d => typeof d === 'string' && path.dirname(d) === app.getPath('downloads') && path.basename(d).startsWith('Mira-gop-y-');
  ipcMain.handle('feedback-send', (_e, fb) => FBK.send(fb));
  ipcMain.handle('feedback-shot', async e => { const im = await e.sender.capturePage(); return im.isEmpty() ? null : 'data:image/jpeg;base64,' + im.toJPEG(88).toString('base64'); }); // chỉ chụp đúng cửa sổ Mira, không chụp màn hình máy
  ipcMain.handle('feedback-copy', (_e, d) => fbDirOK(d) && FBK.copyFirst(d));
  ipcMain.handle('feedback-open', (_e, d) => fbDirOK(d) && FBK.openFolder(d));
  ipcMain.handle('donate-qr', (_e, amt) => DON.qr(amt));
  setTimeout(() => DON.prefetch(), 8000);
  ipcMain.handle('update-install', (e) => UPD.install(p => { if (!e.sender.isDestroyed()) e.sender.send('update-progress', p); }));
  ipcMain.handle('update-restart', () => UPD.restart());
  ipcMain.handle('update-notify', (e, t) => UPD.notify(BrowserWindow.fromWebContents(e.sender), t || {}));
  ipcMain.handle('app-info', () => ({ version: app.getVersion(), copyright: LEGAL.COPYRIGHT, author: LEGAL.AUTHOR }));
  ipcMain.handle('show-about', () => app.showAboutPanel());
  createWindow();
  const first = BrowserWindow.getAllWindows()[0];
  first.webContents.once('did-finish-load', async () => { if (!(await LEGAL.ensureTerms(first))) app.quit(); }); // lần đầu mở: đồng ý điều khoản
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
