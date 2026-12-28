// Tự cập nhật: hỏi GitHub xem có bản mới không; nếu anh đồng ý thì tải về, thay app cũ và tự mở lại.
const { app } = require('electron');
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
async function check() {
  const j = await askApi().catch(() => askPage()), latest = String(j.tag_name || '').replace(/^v/, ''), asset = (j.assets || []).find(a => a.name === ASSET);
  const bp = bundlePath(); let canInstall = !!(asset && bp);
  if (canInstall && !WIN) try { fs.accessSync(path.dirname(bp), fs.constants.W_OK); } catch { canInstall = false; }
  return { current: current(), latest, newer: newer(latest, current()), url: j.html_url, notes: String(j.body || '').slice(0, 3000), size: asset?.size || 0, canInstall };
}

let busy = null;
function install(onProgress) {
  return busy ??= (async () => {
    const info = await check(); if (!info.newer) throw new Error('Đang dùng bản mới nhất rồi');
    const bp = bundlePath(); if (!info.canInstall || !bp) throw new Error('Không tự thay được app ở vị trí hiện tại — hãy tải bản mới từ trang GitHub');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mira-update-')), zip = path.join(dir, ASSET);
    // tải về (có báo phần trăm)
    const r = await fetch(`https://github.com/${REPO}/releases/download/v${info.latest}/${ASSET}`, { redirect: 'follow', headers: { 'User-Agent': 'Mira-Studio-Updater' } });
    if (!r.ok || !r.body) throw new Error('Tải bản mới thất bại (' + r.status + ')');
    const total = +r.headers.get('content-length') || info.size, out = fs.createWriteStream(zip); let got = 0, last = 0;
    const rd = r.body.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; got += value.length; if (!out.write(value)) await new Promise(s => out.once('drain', s)); const now = Date.now(); if (now - last > 250) { last = now; onProgress?.({ phase: 'download', p: total ? got / total : 0 }); } }
    await new Promise((ok, no) => out.end(e => e ? no(e) : ok()));
    if (info.size && fs.statSync(zip).size !== info.size) throw new Error('Tệp tải về bị thiếu, hãy thử lại');
    if (WIN) { // Windows: chạy bộ cài mới ở chế độ im lặng, nó tự thay bản cũ rồi mở lại app
      if (fs.readFileSync(zip).toString('latin1', 0, 2) !== 'MZ') throw new Error('Gói cập nhật bị hỏng');
      onProgress?.({ phase: 'restart', p: 1 }); spawn(zip, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref(); setTimeout(() => app.quit(), 400); return true;
    }
    // giải nén + kiểm tra đúng là app Mira Studio bản mới
    onProgress?.({ phase: 'unpack', p: 1 });
    const x = path.join(dir, 'x'); fs.mkdirSync(x); await run('/usr/bin/ditto', ['-x', '-k', zip, x]); fs.rmSync(zip, { force: true });
    const nm = fs.readdirSync(x).find(f => f.endsWith('.app')); if (!nm) throw new Error('Gói cập nhật không có app');
    const neu = path.join(x, nm), ver = await run('/usr/bin/defaults', ['read', path.join(neu, 'Contents', 'Info'), 'CFBundleShortVersionString']).catch(() => '');
    if (ver !== info.latest) throw new Error('Gói cập nhật không đúng phiên bản');
    await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', neu]).catch(() => {});
    // sau khi app này thoát: thay app cũ bằng app mới, giữ bản cũ nếu có lỗi, rồi mở lại
    const sh = path.join(dir, 'swap.sh'), q = s => "'" + s.replace(/'/g, "'\\''") + "'";
    fs.writeFileSync(sh, `#!/bin/sh
OLD=${q(bp)}; NEW=${q(neu)}; BAK="$OLD.old-update"
while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done
rm -rf "$BAK"
if mv "$OLD" "$BAK" && mv "$NEW" "$OLD"; then rm -rf "$BAK"; else [ -d "$OLD" ] || mv "$BAK" "$OLD"; fi
open "$OLD"
rm -rf ${q(dir)}
`);
    onProgress?.({ phase: 'restart', p: 1 });
    spawn('/bin/sh', [sh], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 400);
    return true;
  })().finally(() => { busy = null; });
}
module.exports = { check, install, newer };
