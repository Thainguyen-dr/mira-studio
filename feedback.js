// 💬 Góp ý cho tác giả (giống Download Driver AI): mở trang GitHub "New issue" đã điền sẵn nội dung.
// Ảnh chụp lỗi: lưu vào thư mục Tải về + chép ảnh đầu tiên vào bộ nhớ tạm để dán (⌘V) lên trang GitHub.
const { app, shell, clipboard, nativeImage } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');

const REPO = 'Thainguyen-dr/mira-studio';
const KINDS = { idea: '💡 Ý tưởng mới', bug: '🐞 Báo lỗi', other: '💬 Khen / khác' };

function saveImages(images) {
  if (!images?.length) return null;
  const t = new Date(), pad = n => String(n).padStart(2, '0');
  const dir = path.join(app.getPath('downloads'), `Mira-gop-y-${t.getFullYear()}${pad(t.getMonth() + 1)}${pad(t.getDate())}-${pad(t.getHours())}${pad(t.getMinutes())}${pad(t.getSeconds())}`);
  fs.mkdirSync(dir, { recursive: true });
  images.slice(0, 6).forEach((u, i) => { const m = String(u).match(/^data:image\/(png|jpeg|webp);base64,(.+)$/); if (m) fs.writeFileSync(path.join(dir, `anh-loi-${i + 1}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`), Buffer.from(m[2], 'base64')); });
  return dir;
}
function copyFirst(dir) {
  try { const f = fs.readdirSync(dir).filter(n => /^anh-loi-/.test(n)).sort()[0]; if (!f) return false; const im = nativeImage.createFromPath(path.join(dir, f)); if (im.isEmpty()) return false; clipboard.writeImage(im); return true; } catch { return false; }
}
async function send(fb = {}) {
  const text = String(fb.text || '').trim(); if (!text) throw new Error('Hãy viết nội dung góp ý');
  const osname = `${process.platform === 'win32' ? 'Windows' : 'macOS'} ${process.getSystemVersion?.() || os.release()} (${process.arch})`;
  const lines = [`${KINDS[fb.type] || '💬 Góp ý'} — Mira Studio ${app.getVersion()}`, `Máy: ${osname} · Ngôn ngữ: ${fb.lang || ''}`, `Liên hệ: ${String(fb.contact || '').trim() || '(không để lại)'}`, '', text];
  if (fb.log && fb.logText) lines.push('', '— Nhật ký gần đây —', '```', String(fb.logText).slice(-1500), '```');
  const folder = saveImages(fb.images), copied = folder ? copyFirst(folder) : false;
  if (folder) lines.push('', `_(${fb.images.length} ảnh chụp lỗi — dán vào đây bằng ${process.platform === 'win32' ? 'Ctrl+V' : '⌘V'})_`);
  const title = `${KINDS[fb.type] || 'Góp ý'}: ${text.replace(/\s+/g, ' ').slice(0, 70)}`;
  await shell.openExternal(`https://github.com/${REPO}/issues/new?` + new URLSearchParams({ title, body: lines.join('\n').slice(0, 6000) }));
  return { ok: true, folder, copied, images: fb.images?.length || 0 };
}
module.exports = { send, copyFirst, openFolder: dir => dir && shell.openPath(dir) };
