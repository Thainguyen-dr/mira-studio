// Tự cập nhật: hỏi GitHub xem có bản mới không; nếu anh đồng ý thì tải về, thay app cũ và tự mở lại.
const { app, Notification } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const { execFile, spawn } = require('child_process');

const REPO = 'Thainguyen-dr/mira-studio', WIN = process.platform === 'win32', ASSET = WIN ? 'Mira-Studio-win-x64-setup.exe' : 'Mira-Studio-mac-arm64.zip';
const current = () => process.env.MIRA_FAKE_VERSION || app.getVersion(); // MIRA_FAKE_VERSION: chỉ để tự kiểm thử
const num = s => String(s).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
const newer = (a, b) => { const A = num(a), B = num(b); for (let i = 0; i < 3; i++) if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) > (B[i] || 0); return false; };
const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { maxBuffer: 1 << 20 }, (e, out) => e ? no(e) : ok(String(out).trim())));
// đường dẫn gói .app đang chạy (chỉ khi app đã đóng gói)
function bundlePath() { if (WIN) return app.isPackaged ? path.dirname(process.execPath) : null; const m = process.execPath.match(/^(.*?\.app)\//); return app.isPackaged && m ? m[1] : null; }

const UA = { 'User-Agent': 'Mira-Studio-Updater' };
async function askApi() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json', ...UA } });
  if (!r.ok) throw new Error('GitHub trả về ' + r.status);
  return r.json();
}
// GitHub chỉ cho hỏi 60 lần mỗi giờ từ một địa chỉ mạng (nhiều máy chung mạng là hết lượt) → hỏi qua trang tải về, không bị giới hạn
async function askPage() {
  const p = await fetch(`https://github.com/${REPO}/releases/latest`, { method: 'HEAD', headers: UA }), tag = (p.url.match(/\/releases\/tag\/(v?\d+\.\d+\.\d+)$/) || [])[1];
  if (!p.ok || !tag) throw new Error('GitHub trả về ' + p.status);
  const f = await fetch(`https://github.com/${REPO}/releases/download/${tag}/${ASSET}`, { method: 'HEAD', headers: UA });
  return { tag_name: tag, html_url: p.url, body: '', assets: f.ok ? [{ name: ASSET, size: +f.headers.get('content-length') || 0 }] : [] };
}
// Bản nằm sẵn trên ổ đĩa có thể đã mới hơn bản đang chạy (vừa cài đè trong lúc app mở) → chỉ cần mở lại, khỏi tải
async function onDisk() { const bp = bundlePath(); if (WIN || !bp) return ''; return run('/usr/bin/defaults', ['read', path.join(bp, 'Contents', 'Info'), 'CFBundleShortVersionString']).catch(() => ''); }
let pend = null; // bản đã tải xong, chờ mở lại: { ver, dir, neu, exe }
// Nội dung bản mới: lấy từ nguồn tin công khai của trang Releases, không bị giới hạn lượt hỏi
let nt = {};
async function notesOf(tag) {
  if (nt.tag === tag) return nt.t; try {
    const r = await fetch(`https://github.com/${REPO}/releases.atom`, { headers: UA }); if (!r.ok) return '';
    const en = (await r.text()).split('<entry>').find(x => x.includes(`/releases/tag/${tag}"`)) || '', un = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    const t = [...un((en.match(/<content[^>]*>([\s\S]*?)<\/content>/) || [])[1] || '').matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => '- ' + un(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()).join('\n'); if (t) nt = { tag, t }; return t;
  } catch { return ''; }
}
async function check() {
  const j = await askPage().catch(() => askApi()), latest = String(j.tag_name || '').replace(/^v/, ''), asset = (j.assets || []).find(a => a.name === ASSET);
  const bp = bundlePath(); let canInstall = !!(asset && bp);
  if (canInstall && !WIN) try { fs.accessSync(path.dirname(bp), fs.constants.W_OK); } catch { canInstall = false; }
  const isNew = newer(latest, current()), disk = isNew ? await onDisk() : ''; if (pend && newer(latest, pend.ver)) drop();
  return { current: current(), latest, newer: isNew, ready: !!pend || !!(disk && !newer(latest, disk)), url: j.html_url, notes: isNew ? String(j.body || await notesOf(j.tag_name)).slice(0, 3000) : '', size: asset?.size || 0, canInstall };
}
function drop() { if (pend) try { fs.rmSync(pend.dir, { recursive: true, force: true }); } catch {} pend = null; }

// Tải và kiểm tra bản mới. Chưa đụng tới app đang chạy, người dùng vẫn làm việc bình thường
let busy = null;
function install(onProgress) {
  return busy ??= (async () => {
    const info = await check(); if (!info.newer) throw new Error('Đang dùng bản mới nhất rồi'); if (info.ready) return true;
    const bp = bundlePath(); if (!info.canInstall || !bp) throw new Error('Không tự thay được app ở vị trí hiện tại — hãy tải bản mới từ trang GitHub');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mira-update-')), zip = path.join(dir, ASSET);
    try {
      const r = await fetch(`https://github.com/${REPO}/releases/download/v${info.latest}/${ASSET}`, { redirect: 'follow', headers: UA });
      if (!r.ok || !r.body) throw new Error('Tải bản mới thất bại (' + r.status + ')');
      const total = +r.headers.get('content-length') || info.size, out = fs.createWriteStream(zip); let got = 0, last = 0, bad = null; out.on('error', e => { bad = e; });
      const rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (bad) throw bad; if (done) break; got += value.length; if (!out.write(value)) await new Promise(s => { out.once('drain', s); out.once('error', s); }); const now = Date.now(); if (now - last > 250) { last = now; onProgress?.({ phase: 'download', p: total ? got / total : 0 }); } }
      await new Promise((ok, no) => out.end(e => e ? no(e) : ok()));
      if (total && fs.statSync(zip).size !== total) throw new Error('Tệp tải về bị thiếu, hãy thử lại');
      if (WIN) { const h = Buffer.alloc(2), fd = fs.openSync(zip, 'r'); fs.readSync(fd, h, 0, 2, 0); fs.closeSync(fd); if (h.toString('latin1') !== 'MZ') throw new Error('Gói cập nhật bị hỏng'); pend = { ver: info.latest, dir, exe: zip }; return true; }
      // giải nén + kiểm tra đúng là app Mira Studio bản mới
      onProgress?.({ phase: 'unpack', p: 1 });
      const x = path.join(dir, 'x'); fs.mkdirSync(x); await run('/usr/bin/ditto', ['-x', '-k', zip, x]); fs.rmSync(zip, { force: true });
      const nm = fs.readdirSync(x).find(f => f.endsWith('.app')); if (!nm) throw new Error('Gói cập nhật không có app');
      const neu = path.join(x, nm), ver = await run('/usr/bin/defaults', ['read', path.join(neu, 'Contents', 'Info'), 'CFBundleShortVersionString']).catch(() => '');
      if (ver !== info.latest) throw new Error('Gói cập nhật không đúng phiên bản');
      await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', neu]).catch(() => {});
      pend = { ver, dir, neu }; return true;
    } catch (e) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} throw e; }
  })().finally(() => { busy = null; });
}
// Kịch bản chạy sau khi app thoát (Mac): thay app cũ bằng app mới, giữ bản cũ nếu có lỗi, rồi mở lại
function script(bp, p, pid) {
  const q = s => "'" + s.replace(/'/g, "'\\''") + "'";
  return `#!/bin/sh
OLD=${q(bp)}; BAK="$OLD.old-update"
while kill -0 ${pid} 2>/dev/null; do sleep 0.3; done
` + (p ? `NEW=${q(p.neu)}
rm -rf "$BAK"
if mv "$OLD" "$BAK" && mv "$NEW" "$OLD"; then rm -rf "$BAK"; else [ -d "$OLD" ] || mv "$BAK" "$OLD"; fi
` : '') + `open "$OLD"
rm -rf ${q(p ? p.dir : '')} "$0"
`;
}
// Người dùng bấm Mở lại: app lưu dự án, thoát, thay bản mới rồi tự mở
async function restart() {
  const bp = bundlePath(); if (!bp) throw new Error('Không tự thay được app ở vị trí hiện tại — hãy tải bản mới từ trang GitHub');
  if (WIN) { if (!pend) throw new Error('Gói cập nhật bị hỏng'); spawn(pend.exe, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref(); }
  else { if (!pend && !newer(await onDisk(), current())) throw new Error('Gói cập nhật bị hỏng'); const sh = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mira-swap-')), 'swap.sh'); fs.writeFileSync(sh, script(bp, pend, process.pid)); spawn('/bin/sh', [sh], { detached: true, stdio: 'ignore' }).unref(); }
  pend = null; setTimeout(() => app.quit(), 400); return true;
}
app.on?.('will-quit', drop); // đã tải mà không mở lại: dọn tệp tạm, lần sau hỏi lại

// Thông báo của máy (Notification Center / Windows) khi đang ở app khác
let note = null;
function notify(win, t) {
  if (process.env.BS_SELFTEST) return 'test'; if (!win || !Notification.isSupported()) return false;
  note?.close(); note = new Notification({ title: String(t.title).slice(0, 120), body: String(t.body).slice(0, 240) });
  note.on('click', () => { if (win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send('update-open'); }); note.show(); return true;
}
module.exports = { check, install, restart, notify, newer, script };
