// Mira Studio — thông tin tác giả, bản quyền, điều khoản, quyền riêng tư, bảo mật (giống các app tải về chuyên nghiệp)
//   • Cửa sổ "Giới thiệu Mira Studio" (About) của macOS: tên, phiên bản, tác giả, bản quyền, trang dự án
//   • Thanh menu: Trợ giúp → Giấy phép sử dụng / Quyền riêng tư / Bảo mật / Ghi công mã nguồn mở / Báo lỗi bảo mật
//   • Lần đầu mở app (và mỗi khi điều khoản đổi phiên bản): hiện Điều khoản sử dụng để người dùng đồng ý
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const AUTHOR = 'Đỗ Quốc Thái Nguyên';
const YEAR = 2026;
const REPO = 'https://github.com/Thainguyen-dr/mira-studio';
const TERMS_VERSION = '1.2'; // tăng khi điều khoản thay đổi → người dùng được hỏi đồng ý lại
const COPYRIGHT = `© ${YEAR} ${AUTHOR}. Bảo lưu mọi quyền.`;
const DOCS = {
  license: ['LICENSE', 'Giấy phép sử dụng'],
  privacy: ['PRIVACY.md', 'Chính sách quyền riêng tư'],
  security: ['SECURITY.md', 'Chính sách bảo mật'],
  notices: ['THIRD_PARTY_NOTICES.md', 'Ghi công mã nguồn mở'],
  terms: ['TERMS.md', 'Điều khoản sử dụng']
};

// Markdown rất gọn → HTML (tiêu đề, danh sách, bảng, liên kết, chữ đậm, mã) — chỉ dùng cho tài liệu của chính app
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function md(src) {
  const inl = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/_([^_]+)_/g, '<i>$1</i>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>').replace(/(^|[\s(])(https?:\/\/[^\s)<]+)/g, '$1<a href="$2">$2</a>');
  const out = []; let list = false, table = null, pre = false;
  const flush = () => { if (list) { out.push('</ul>'); list = false; } if (table) { out.push('<table>' + table.map((r, i) => '<tr>' + r.map(c => i ? `<td>${inl(c)}</td>` : `<th>${inl(c)}</th>`).join('') + '</tr>').join('') + '</table>'); table = null; } };
  for (const line of src.split('\n')) {
    if (/^```/.test(line)) { flush(); out.push(pre ? '</pre>' : '<pre>'); pre = !pre; continue; }
    if (pre) { out.push(esc(line)); continue; }
    if (/^\s*\|/.test(line)) { if (/^\s*\|\s*-/.test(line)) continue; (table ||= []).push(line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())); continue; }
    if (/^\s*[-*] /.test(line)) { if (!list) { flush(); out.push('<ul>'); list = true; } out.push('<li>' + inl(line.replace(/^\s*[-*] /, '')) + '</li>'); continue; }
    flush();
    const h = line.match(/^(#{1,3}) (.*)/); if (h) { out.push(`<h${h[1].length}>${inl(h[2])}</h${h[1].length}>`); continue; }
    if (/^---+$/.test(line.trim())) { out.push('<hr>'); continue; }
    out.push(line.trim() ? `<p>${inl(line)}</p>` : '');
  }
  flush(); return out.join('\n');
}
const read = f => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch { return '(Không tìm thấy tài liệu ' + f + ')'; } };
const page = (title, body) => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${esc(title)}</title>
<style>:root{color-scheme:dark}body{font:14px/1.6 -apple-system,BlinkMacSystemFont,sans-serif;background:#0f1218;color:#dfe5ee;margin:0;padding:28px 34px 40px;max-width:820px}
h1,h2,h3{color:#fff;line-height:1.3}h1{font-size:22px}h2{font-size:17px;margin-top:26px}a{color:#6aa8ff}code{background:#1c2230;padding:1px 5px;border-radius:4px}
pre{background:#161b26;padding:12px;border-radius:8px;white-space:pre-wrap;font:12.5px/1.5 ui-monospace,Menlo,monospace}table{border-collapse:collapse;width:100%;margin:10px 0}td,th{border:1px solid #2a3242;padding:6px 8px;text-align:left;vertical-align:top}th{background:#161b26}hr{border:0;border-top:1px solid #2a3242;margin:22px 0}
.meta{color:#8d99ab;font-size:12.5px;margin-bottom:18px}</style><body><div class="meta">Mira Studio ${esc(app.getVersion())} · ${esc(COPYRIGHT)}</div>${body}</body>`;

const wins = {};
function showDoc(key, parent) {
  const [file, title] = DOCS[key] || DOCS.license;
  if (wins[key] && !wins[key].isDestroyed()) { wins[key].focus(); return wins[key]; }
  const w = wins[key] = new BrowserWindow({ width: 760, height: 720, title: `${title} — Mira Studio`, parent: parent || undefined, backgroundColor: '#0f1218',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
  const body = file === 'LICENSE' ? `<h1>${esc(title)}</h1><pre>${esc(read(file))}</pre>` : md(read(file));
  w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page(title, body)));
  // liên kết trong tài liệu mở bằng trình duyệt của máy, không mở trong app
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); });
  w.setMenuBarVisibility(false); w.on('page-title-updated', e => e.preventDefault());
  return w;
}

function setup() {
  app.setAboutPanelOptions({
    applicationName: 'Mira Studio', applicationVersion: app.getVersion(), version: '',
    copyright: COPYRIGHT, authors: [AUTHOR], website: REPO,
    credits: 'Chỉnh ảnh chân dung bằng AI chạy hoàn toàn trên máy — ảnh không gửi đi đâu.\nAI: MediaPipe, LaMa, MODNet, Segment Anything 2.1, tinylens gender / age classifier, Stable Diffusion 1.5 Inpainting, OSOR / SDXL Inpainting, FLUX.2 klein + erase_v1 (xem Ghi công mã nguồn mở).'
  });
  menu();
}

// thanh menu theo ngôn ngữ đang chọn trong app; lúc chưa biết thì theo ngôn ngữ của máy
const sysVi = () => /^vi/i.test(app.getPreferredSystemLanguages?.()[0] || app.getLocale() || '');
let vi = null;
const MENU_EN = {"Mở thư mục ảnh": "Open Photo Folder", "Mở": "Open", "Chọn thư mục lưu ảnh": "Choose a folder to save photos", "Lưu vào đây": "Save Here", "Nhập ảnh": "Import Photos", "Nhập": "Import", "Ảnh": "Photos", "Giới thiệu Mira Studio": "About Mira Studio", "Điều khoản sử dụng": "Terms of Use", "Giấy phép sử dụng": "License", "Chính sách quyền riêng tư": "Privacy Policy", "Ẩn Mira Studio": "Hide Mira Studio", "Ẩn ứng dụng khác": "Hide Others", "Hiện tất cả": "Show All", "Thoát Mira Studio": "Quit Mira Studio", "Sửa": "Edit", "Hoàn tác": "Undo", "Làm lại": "Redo", "Cắt": "Cut", "Sao chép": "Copy", "Dán": "Paste", "Chọn tất cả": "Select All", "Xem": "View", "Toàn màn hình": "Toggle Full Screen", "Cỡ chữ mặc định": "Default Text Size", "Chữ to hơn": "Larger Text", "Chữ nhỏ hơn": "Smaller Text", "Cửa sổ": "Window", "Trợ giúp": "Help", "Chính sách bảo mật": "Security Policy", "Ghi công mã nguồn mở": "Open Source Notices", "Trang dự án trên GitHub": "Project Page on GitHub", "Tải bản mới nhất": "Download the Latest Version", "Báo lỗi bảo mật (riêng tư)": "Report a Security Issue (Private)"};
const L = s => (vi ?? sysVi()) ? s : MENU_EN[s] || s;
function setLang(l) { const v = l === 'vi'; if (v === vi) return; vi = v; if (process.platform === 'darwin') menu(); }
function menu() {
  if (process.platform !== 'darwin') return Menu.setApplicationMenu(null); // Windows: không có thanh menu (Ctrl+W, Ctrl+R của menu mặc định sẽ đóng / nạp lại app)
  const open = k => () => showDoc(k, BrowserWindow.getFocusedWindow());
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Mira Studio', submenu: [
      { role: 'about', label: L('Giới thiệu Mira Studio') }, { type: 'separator' },
      { label: L('Điều khoản sử dụng'), click: open('terms') }, { label: L('Giấy phép sử dụng'), click: open('license') }, { label: L('Chính sách quyền riêng tư'), click: open('privacy') },
      { type: 'separator' }, { role: 'hide', label: L('Ẩn Mira Studio') }, { role: 'hideOthers', label: L('Ẩn ứng dụng khác') }, { role: 'unhide', label: L('Hiện tất cả') },
      { type: 'separator' }, { role: 'quit', label: L('Thoát Mira Studio') }] },
    { label: L('Sửa'), submenu: [{ role: 'undo', label: L('Hoàn tác') }, { role: 'redo', label: L('Làm lại') }, { type: 'separator' }, { role: 'cut', label: L('Cắt') }, { role: 'copy', label: L('Sao chép') }, { role: 'paste', label: L('Dán') }, { role: 'selectAll', label: L('Chọn tất cả') }] },
    { label: L('Xem'), submenu: [{ role: 'togglefullscreen', label: L('Toàn màn hình') }, { role: 'resetZoom', label: L('Cỡ chữ mặc định') }, { role: 'zoomIn', label: L('Chữ to hơn') }, { role: 'zoomOut', label: L('Chữ nhỏ hơn') }] },
    { role: 'windowMenu', label: L('Cửa sổ') },
    { role: 'help', label: L('Trợ giúp'), submenu: [
      { label: L('Giấy phép sử dụng'), click: open('license') }, { label: L('Điều khoản sử dụng'), click: open('terms') },
      { label: L('Chính sách quyền riêng tư'), click: open('privacy') }, { label: L('Chính sách bảo mật'), click: open('security') },
      { label: L('Ghi công mã nguồn mở'), click: open('notices') }, { type: 'separator' },
      { label: L('Trang dự án trên GitHub'), click: () => shell.openExternal(REPO) },
      { label: L('Tải bản mới nhất'), click: () => shell.openExternal(REPO + '/releases/latest') },
      { label: L('Báo lỗi bảo mật (riêng tư)'), click: () => shell.openExternal(REPO + '/security/advisories/new') }] }
  ]));
}

// Điều khoản lần đầu mở app — trả về false nếu người dùng không đồng ý (app sẽ thoát)
async function ensureTerms(win) {
  if (process.env.BS_SELFTEST) return true;
  const f = path.join(app.getPath('userData'), 'terms-accepted.json');
  try { if (JSON.parse(fs.readFileSync(f, 'utf8')).version === TERMS_VERSION) return true; } catch {}
  for (;;) {
    const V = sysVi(), r = await dialog.showMessageBox(win, {
      type: 'info', title: V ? 'Điều khoản sử dụng' : 'Terms of Use', message: V ? 'Chào mừng đến với Mira Studio' : 'Welcome to Mira Studio',
      detail: V ? `${COPYRIGHT}\n\n• Ảnh của bạn được xử lý hoàn toàn trên máy này, không tải lên mạng.\n• Bạn được dùng app để chỉnh ảnh cá nhân và công việc. Không sao chép, bán lại hay đổi tên phần mềm.\n• Không dùng AI để tạo ảnh vi phạm pháp luật, lừa đảo, xúc phạm hoặc chỉnh ảnh người khác khi chưa được đồng ý.\n• Phần mềm được cung cấp "nguyên trạng", không kèm bảo hành.\n\nBấm "Đồng ý" nghĩa là bạn chấp nhận Điều khoản sử dụng, Giấy phép và Chính sách quyền riêng tư.`
        : `© ${YEAR} ${AUTHOR}. All rights reserved.\n\n• Your photos are processed entirely on this computer and are never uploaded.\n• You may use the app to edit personal and professional photos. Do not copy, resell or rename the software.\n• Do not use the AI to create images that are illegal, deceptive or insulting, or to edit photos of other people without their consent.\n• The software is provided "as is", without warranty.\n\nClicking "Agree" means you accept the Terms of Use, the License and the Privacy Policy.`,
      buttons: V ? ['Đồng ý', 'Xem đầy đủ…', 'Thoát'] : ['Agree', 'Read in full…', 'Quit'], defaultId: 0, cancelId: 2, noLink: true
    });
    if (r.response === 0) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ version: TERMS_VERSION, at: new Date().toISOString() })); return true; }
    if (r.response === 1) { showDoc('terms', win); continue; }
    return false;
  }
}

module.exports = { L, setup, setLang, ensureTerms, showDoc, AUTHOR, COPYRIGHT };
