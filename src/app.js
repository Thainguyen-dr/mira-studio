// Mira Studio — giao diện: dải ảnh, phóng to/kéo, bảng chỉnh chân dung & màu, LUT, phông nền, preset, xuất ảnh
import * as E from './engine.js';
import { loadAI, analyze } from './ai.js';
import { loadSelect, selectAt } from './ai-select.js';
import { samOK, samPrep, samAsk, probCanvas, maskStats, autoSubject } from './sam.js';
import { startI18n, setLang, LANGS, t, getLang } from './i18n.js';

const $ = id => document.getElementById(id);
const PREV = 2000, FULLMAX = 12000; // xuất ảnh: giữ nguyên độ phân giải gốc (tới 12000px)
const clone = o => structuredClone(o);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };

// ================= Định nghĩa bảng chỉnh =================
const FACE_ROWS = [['slim', 'Thon mặt', -100, 100, 1], ['vline', 'Gọt cằm V-line', -100, 100, 1], ['chin', 'Cằm ngắn ↔ dài', -100, 100, 1], ['eyes', 'Mắt to', -100, 100, 1], ['nose', 'Thon mũi', -100, 100, 1], ['lipsize', 'Môi đầy', -100, 100, 1], ['smile', 'Khóe môi cười', -100, 100, 1]];
const PORTRAIT = [
  ['clean', 'AI làm sạch da', [['acne', 'Xóa mụn AI', 0, 100], ['body', 'Xóa khuyết điểm da cơ thể', 0, 100], ['smooth', 'Mịn da', 0, 100], ['texture', 'Giữ kết cấu da', 0, 100], ['skinGrain', 'Hạt da tự nhiên', 0, 100], ['db', 'Đều sáng tối da (dodge & burn)', 0, 100], ['wrinkle', 'Xóa nếp nhăn, rãnh cười', 0, 100, 1], ['dark', 'Xóa quầng thâm', 0, 100, 1], ['even', 'Đều màu da', 0, 100], ['shine', 'Giảm bóng dầu', 0, 100]]],
  ['tone', 'Tông da', [['clear', 'Da trong (bớt vàng, sáng trong)', 0, 100], ['whiten', 'Trắng da', 0, 100], ['rosy', 'Hồng hào', 0, 100]]],
  ['face', 'Khuôn mặt', FACE_ROWS, 1],
  ['makeup', 'Bộ trang điểm', [], 1],
  ['mklip', 'Môi', [['mkLip', 'Son môi', 0, 100, 1], ['mkGloss', 'Độ bóng son (lì ↔ bóng)', 0, 100, 1], ['mkOmbre', 'Son lòng môi (ombre)', 0, 100, 1], ['mkLipLine', 'Viền môi', 0, 100, 1]], 1],
  ['mkeye', 'Mắt', [['mkShadow', 'Phấn mắt', 0, 100, 1], ['mkLiner', 'Kẻ mắt', 0, 100, 1], ['mkLash', 'Chuốt mi (mascara)', 0, 100, 1], ['mkAegyo', 'Bọng mắt cười', 0, 100, 1], ['mkBrow', 'Kẻ chân mày', 0, 100, 1]], 1],
  ['mkcheek', 'Má & tạo khối', [['mkBlush', 'Má hồng', 0, 100, 1], ['mkContour', 'Tạo khối', 0, 100, 1], ['mkHigh', 'Highlight (trán, sống mũi, cằm)', 0, 100, 1]], 1],
  ['feat', 'Mắt, răng, môi', [['eyebright', 'Mắt sáng', 0, 100, 1], ['teeth', 'Trắng răng', 0, 100, 1], ['lipcolor', 'Môi tươi', 0, 100, 1]], 1]
];
const COLOR = [
  ['basic', 'Ánh sáng', [['exposure', 'Phơi sáng', -100, 100], ['contrast', 'Tương phản', -100, 100], ['highlights', 'Vùng sáng', -100, 100], ['shadows', 'Vùng tối', -100, 100], ['whites', 'Điểm trắng', -100, 100], ['blacks', 'Điểm đen', -100, 100], ['dehaze', 'Khử mờ sương (dehaze)', -100, 100]]],
  ['wb', 'Màu', [['warm', 'Nhiệt độ (lạnh ↔ ấm)', -100, 100], ['tint', 'Sắc thái (xanh ↔ hồng)', -100, 100], ['vibrance', 'Độ rực', -100, 100], ['sat', 'Độ bão hòa', -100, 100]]],
  ['fx', 'Chi tiết & hiệu ứng', [['clarity', 'Độ trong (clarity)', -100, 100], ['sharp', 'Làm nét', 0, 100], ['glow', 'Lung linh', 0, 100], ['fade', 'Phai màu', 0, 100], ['vig', 'Viền tối', 0, 100], ['grain', 'Hạt phim', 0, 100]]],
  ['nr', 'Giảm nhiễu', [['nrL', 'Giảm nhiễu độ sáng (hạt sần)', 0, 100], ['nrC', 'Giảm nhiễu màu (đốm màu)', 0, 100]]]
];
// Các mục chỉnh chuyên sâu kiểu Capture One (đặt sau Đường cong / HSL)
const PRO = [
  ['skintone', 'Tông da đồng đều (Skin Tone)', [['stHue', 'Đều sắc da (bớt loang vàng / đỏ)', 0, 100], ['stSat', 'Đều độ đậm màu da', 0, 100], ['stLig', 'Đều độ sáng da', 0, 100]]],
  ['levels', 'Levels', [['lvB', 'Điểm đen đầu vào', 0, 100], ['lvW', 'Điểm trắng đầu vào', 0, 100], ['lvG', 'Trung tính (gamma)', -100, 100], ['lvOB', 'Nâng đen đầu ra (matte)', 0, 100], ['lvOW', 'Hạ trắng đầu ra', 0, 100]]]
];
const ALL_ROWS = [...PORTRAIT, ...COLOR, ...PRO].flatMap(s => s[2]);
const BEAUTY = [
  ['Gốc', {}],
  ['Tự nhiên', { acne: 50, smooth: 25, db: 45, dark: 30, wrinkle: 20, even: 25, clear: 25, whiten: 5, rosy: 5, sharp: 12, eyebright: 15, teeth: 20 }],
  ['Studio', { acne: 70, body: 40, smooth: 35, db: 65, clear: 35, wrinkle: 45, dark: 55, even: 35, shine: 40, whiten: 15, sharp: 22, contrast: 10, clarity: 10, eyebright: 30, teeth: 35, lipcolor: 15 }],
  ['Hàn Quốc', { acne: 70, smooth: 40, db: 60, wrinkle: 35, dark: 50, even: 40, clear: 50, whiten: 20, rosy: 15, glow: 20, exposure: 6, contrast: -8, sat: -8, warm: -5, slim: 8, vline: 6, eyes: 6, lut: 'kr-pastel', lutAmt: 60 }],
  ['Trong veo', { acne: 60, smooth: 45, dark: 35, whiten: 25, exposure: 10, contrast: 5, vibrance: 10, warm: -15, glow: 15, eyebright: 25 }],
  ['Cưới sang', { acne: 70, body: 50, smooth: 40, db: 65, clear: 40, wrinkle: 40, dark: 50, even: 40, shine: 50, whiten: 20, glow: 20, highlights: -20, shadows: 15, lut: 'cream', lutAmt: 70 }],
  ['Kỷ yếu', { acne: 60, smooth: 45, dark: 40, even: 30, whiten: 20, rosy: 10, vibrance: 15, exposure: 5, lut: 'jp-portrait', lutAmt: 60 }],
  ['Film ấm', { acne: 50, smooth: 30, lut: 'gold', lutAmt: 85, grain: 25, vig: 20 }],
  ['Đen trắng', { acne: 60, smooth: 35, lut: 'de-mono', lutAmt: 100, vig: 20, grain: 15 }]
];
// Tự động làm đẹp kiểu retouch Trung Quốc: da đều màu đều sáng tối, trong, giữ lỗ chân lông, không bóp méo khuôn mặt
const AUTO = { acne: 55, body: 35, smooth: 30, db: 55, wrinkle: 25, dark: 40, even: 30, shine: 30, clear: 35, whiten: 6, rosy: 6, sharp: 12, eyebright: 15, teeth: 20, lipcolor: 6, slim: 0, vline: 0, chin: 0, eyes: 0, nose: 0, lipsize: 0, smile: 0 };
const BG_SW = ['#ffffff', '#f4f1ee', '#e9eef5', '#d6e4f0', '#1f3a5f', '#2b2b2b', '#c9302c', '#7fb6a4'];

// ================= Dựng bảng chỉnh =================
const row = ([k, l, a, b, ai]) => `<div class="row" ${ai ? 'data-ai="1"' : ''}><label for="${k}">${l}<output id="o-${k}">0</output></label><input type="range" id="${k}" data-k="${k}" min="${a}" max="${b}" value="0"></div>`;
const sec = (id, title, body, ai) => `<div class="sec" id="s-${id}"><h4><span>${title}${ai ? `<small class="aitag">AI</small>` : ''}</span><button class="rst" data-reset="${id}" title="Đưa các thanh trong mục này về mặc định">Đặt lại</button></h4><div class="body">${body}</div></div>`;
$('p-portrait').innerHTML = `<div class="body"><button id="auto" class="primary big-btn" disabled>✦ Tự động làm đẹp</button><p class="hint" id="aiinfo">AI nhận diện khuôn mặt và vùng da trên từng ảnh.</p></div>` +
  PORTRAIT.map(([id, t, rows, ai]) => sec(id, t, (id === 'clean' ? '<button id="aiacne" class="big-btn" disabled title="AI tìm nốt mụn trên mọi khuôn mặt rồi vẽ lại da thật (LaMa)">✦ AI xóa mụn cao cấp</button><p class="hint" id="aiacnehint">Xóa sạch nốt mụn, thâm bằng AI vẽ lại da. Mất vài giây mỗi khuôn mặt.</p>' : '') + rows.map(row).join('') + (id === 'clean' ? '<label class="chk"><input type="checkbox" id="skinOnly" checked> Chỉ áp lên vùng da</label>' : ''), ai)).join('');
// ---- Trang điểm: bộ dựng sẵn + bảng màu son / má / phấn mắt ----
const MK0 = { mkLip: 0, mkGloss: 0, mkOmbre: 0, mkLipLine: 0, mkBlush: 0, mkShadow: 0, mkLiner: 0, mkLash: 0, mkAegyo: 0, mkBrow: 0, mkContour: 0, mkHigh: 0 };
const MK_LOOKS = [
  ['Không', MK0],
  ['Tự nhiên', { mkLash: 20, mkAegyo: 15, mkLip: 35, mkLipC: '#d0505c', mkGloss: 20, mkBlush: 28, mkBlushC: '#f39aa4', mkShadow: 15, mkShadowC: '#b98b78', mkLiner: 20, mkBrow: 20, mkContour: 18, mkHigh: 25 }],
  ['Trung Hoa', { mkLash: 40, mkAegyo: 35, mkLipLine: 20, mkLip: 65, mkLipC: '#c82a32', mkGloss: 35, mkBlush: 40, mkBlushC: '#f27f8a', mkShadow: 35, mkShadowC: '#b35e4c', mkLiner: 45, mkBrow: 35, mkContour: 35, mkHigh: 40 }],
  ['Hàn Quốc', { mkOmbre: 60, mkLash: 25, mkAegyo: 40, mkLip: 30, mkLipC: '#e8616a', mkGloss: 55, mkBlush: 35, mkBlushC: '#f6a08c', mkShadow: 20, mkShadowC: '#c99383', mkLiner: 25, mkBrow: 20, mkContour: 15, mkHigh: 35 }],
  ['Cô dâu', { mkLash: 45, mkAegyo: 25, mkLipLine: 15, mkLip: 55, mkLipC: '#d4485a', mkGloss: 40, mkBlush: 35, mkBlushC: '#f48b98', mkShadow: 30, mkShadowC: '#c08070', mkLiner: 40, mkBrow: 30, mkContour: 30, mkHigh: 45 }],
  ['Tiệc tối', { mkLash: 60, mkLipLine: 35, mkLip: 75, mkLipC: '#9e1f3a', mkGloss: 20, mkBlush: 35, mkBlushC: '#e3687a', mkShadow: 55, mkShadowC: '#7a4a3c', mkLiner: 70, mkBrow: 45, mkContour: 50, mkHigh: 45 }]
];
const SW = { mkBrowC: ['#4a3428', '#2e2420', '#6b4a36', '#7a5a48', '#3a3a3a'], mkLipC: ['#d0505c', '#c82a32', '#e8616a', '#9e1f3a', '#d4485a', '#b5525b', '#f07a74', '#8c2b2b'], mkBlushC: ['#f39aa4', '#f27f8a', '#f6a08c', '#e3687a', '#f4b2a0', '#ec8a9c'], mkShadowC: ['#b98b78', '#b35e4c', '#c99383', '#7a4a3c', '#a87c90', '#c4a07a'] };
{
  const body = $('s-makeup').querySelector('.body');
  body.insertAdjacentHTML('afterbegin', `<div class="seg mklooks" id="mklooks">${MK_LOOKS.map(([n], i) => `<button data-mk="${i}">${n}</button>`).join('')}</div><p class="hint">Màu son, phấn chỉ đổi sắc màu, giữ nguyên vân môi và kết cấu da. Chỉnh chi tiết ở các mục Môi, Mắt, Má & tạo khối bên dưới.</p>`);
  const sw = (id) => `<div class="sw mksw">${SW[id].map(c => `<button data-mkc="${id}" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}<input type="color" id="${id}" title="Chọn màu khác"></div>`;
  for (const [k, id] of [['mkLip', 'mkLipC'], ['mkBlush', 'mkBlushC'], ['mkShadow', 'mkShadowC'], ['mkBrow', 'mkBrowC']]) $(k).closest('.row').insertAdjacentHTML('afterend', sw(id));
  document.querySelectorAll('#mklooks button').forEach(b => b.onclick = () => { const x = im(); if (!x) return; Object.assign(x.params, MK0, MK_LOOKS[+b.dataset.mk][1]); loadParams(); commit(x, 'Trang điểm: ' + MK_LOOKS[+b.dataset.mk][0]); invalidateHi(); req(); });
  document.querySelectorAll('[data-mkc]').forEach(b => b.onclick = () => { const x = im(); if (!x) return; x.params[b.dataset.mkc] = b.dataset.c; $(b.dataset.mkc).value = b.dataset.c; commit(x, 'Màu trang điểm'); invalidateHi(); req(); });
}
// chọn khuôn mặt để chỉnh dáng riêng
$('s-face').querySelector('.body').insertAdjacentHTML('afterbegin', '<div class="fsel"><span>Áp dụng cho</span><div class="seg" id="fchips"></div></div><p class="hint" id="fhint">Bấm vào một khuôn mặt trên ảnh hoặc chọn ở đây để chỉnh riêng mặt đó.</p>');
$('p-color').innerHTML = `<div class="sec" id="s-layers"><h4><span>Lớp chỉnh màu (mask)</span></h4><div class="body"><div id="lyrs"></div><div class="grid2 lbtns"><button id="ly-add" title="Tạo lớp chỉnh màu chỉ áp lên vùng đang chọn ở thẻ Tách nền">+ Lớp từ vùng chọn</button><button id="ly-addinv" title="Tạo lớp chỉnh màu cho phần ngoài vùng chọn (nền)">+ Lớp cho nền</button></div><div id="ly-opw" class="row"><label>Độ mờ lớp</label><input type="range" id="ly-op" min="0" max="100" value="100"></div><p class="hint" id="ly-hint">Chọn vùng bằng công cụ chọn (thẻ Tách nền), rồi bấm “+ Lớp từ vùng chọn”. Mỗi lớp có mask và màu riêng — chỉnh các thanh bên dưới khi lớp đang sáng.</p></div></div>` + COLOR.map(([id, t, rows]) => sec(id, t, rows.map(row).join(''))).join('') +
  sec('curves', 'Đường cong (Curves)', `<div class="seg" id="cch">${[['rgb', 'RGB'], ['r', 'Đỏ'], ['g', 'Lục'], ['b', 'Lam']].map(([v, l], i) => `<button data-v="${v}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div><canvas id="curve" width="600" height="450"></canvas><p class="hint">Bấm để thêm điểm, kéo để uốn đường cong, nhấp đúp vào điểm để xóa.</p>`) +
  sec('hsl', 'HSL theo màu', `<div class="dots" id="hdots">${E.HSL_BANDS.map(([k, l, , c], i) => `<button data-i="${i}" title="${l}" style="background:${c}" class="${i ? '' : 'on'}"></button>`).join('')}</div><div id="hname" class="hint"></div>${row(['hslH', 'Sắc độ (Hue)', -100, 100])}${row(['hslS', 'Bão hòa', -100, 100])}${row(['hslL', 'Độ sáng', -100, 100])}`) +
  sec('grade', 'Tách tông (Color grading)', `<div class="hue">${row(['shH', 'Màu vùng tối', 0, 360])}</div>${row(['shS', 'Đậm nhạt vùng tối', 0, 100])}<div class="hue">${row(['hiH', 'Màu vùng sáng', 0, 360])}</div>${row(['hiS', 'Đậm nhạt vùng sáng', 0, 100])}${row(['bal', 'Cân bằng', -100, 100])}`) +
  sec('cbal', 'Cân bằng màu 3 vùng (Color Balance)', `<p class="hint">Như bánh xe màu của Capture One: chỉnh màu và độ sáng riêng cho vùng tối, vùng trung tính, vùng sáng và cả ảnh.</p>
    <div class="hue">${row(['maH', 'Màu tổng thể', 0, 360])}</div>${row(['maS', 'Đậm nhạt tổng thể', 0, 100])}
    ${row(['shL', 'Độ sáng vùng tối', -100, 100])}
    <div class="hue">${row(['mdH', 'Màu vùng trung tính', 0, 360])}</div>${row(['mdS', 'Đậm nhạt vùng trung tính', 0, 100])}${row(['mdL', 'Độ sáng vùng trung tính', -100, 100])}
    ${row(['hiL', 'Độ sáng vùng sáng', -100, 100])}`) +
  PRO.map(([id, t, rows]) => sec(id, t, rows.map(row).join(''))).join('');
$('p-lut').innerHTML = `<div class="body" style="padding-top:12px"><p class="hint">Phong cách màu kiểu máy ảnh và phim, tự pha sẵn. Có LUT chính hãng (tệp .cube) thì bấm <b>Nhập LUT</b>.</p>
  <div class="lsc">Áp LUT cho</div><div class="seg nw" id="lutscope"><button data-v="one">Ảnh đang xem</button><button data-v="sel">Ảnh đã tick</button><button data-v="all">Tất cả ảnh</button></div>
  <p class="hint" id="lutscopehint"></p>
  ${row(['lutAmt', 'Độ mạnh LUT', 0, 100])}
  <div class="grid2 lbtns"><button id="cubepick">+ Nhập LUT (.cube)</button><button id="lutsync" title="Chép LUT và độ mạnh LUT của ảnh đang xem sang các ảnh theo lựa chọn ở trên">⇉ Đồng bộ LUT này</button></div>
  <div class="grid3" id="luts"></div></div>`;
$('p-bg').innerHTML = `<div class="body" style="padding-top:12px"><p class="need" id="bgneed">AI tự tách người khỏi nền, không cần tô tay.</p></div>` +
  sec('sel', 'Chọn vùng', `<div class="tgrid">
      <button id="selsubj" title="Chỉ giữ người (các vùng có khuôn mặt), bỏ vật thể khác — Select Subject">✦ Chọn chủ thể</button>
      <button data-m="subject" class="tbtn" title="Bấm: thêm · ⌥ bấm: bỏ · ⇧ bấm: chỉ giữ — Object Selection (A)">◎ Chọn vật thể <kbd>A</kbd></button>
      <button data-m="maskadd" class="tbtn" title="Tô để thêm / ⌥ tô để bớt, tự bám mép — Quick Selection (W)">✎ Chọn nhanh <kbd>W</kbd></button>
      <button data-m="refine" class="tbtn" title="Tô dọc viền tóc để AI tính lại từng sợi — Refine Edge Brush (R)">≋ Tinh chỉnh viền <kbd>R</kbd></button>
      <button data-m="rect" class="tbtn" title="Kéo khung để chọn vùng — Rectangular Marquee (M)">▭ Quét khung <kbd>M</kbd></button>
      <button data-m="lasso" class="tbtn" title="Vẽ vòng tự do quanh vùng — Lasso (L)">◌ Quét tự do <kbd>L</kbd></button>
      <button data-m="pen" class="tbtn" title="Vẽ đường bao chính xác bằng điểm neo và đường cong — Pen Tool (P)">✒ Pen <kbd>P</kbd></button>
      <button data-m="glass" class="tbtn wide2" title="Tô lên voan, ren, kính… AI tính độ trong suốt thật (T)">◐ Vật liệu trong suốt (voan, ren, kính) <kbd>T</kbd></button></div>
    <label class="chk" style="margin:8px 0"><input type="checkbox" id="msmart" checked> Cọ chọn nhanh thông minh (tự bám mép vật thể)</label>
    <label class="chk" style="margin:0 0 8px"><input type="checkbox" id="msam" checked> AI nhận diện vật thể trong vùng khoanh (Marquee, Lasso, Pen, cọ)</label>
    <div class="msk" style="margin-top:4px"><b>Chủ thể AI nhận ra</b><span class="hint">tích = giữ lại</span></div>
    <div id="subjs" class="subjs"></div>
    <button id="mclear" class="big-btn">Xóa hết nét sửa & lựa chọn</button>`) +
  sec('refn', 'Tinh chỉnh vùng chọn', `<div class="seg" id="vmode">${[['red', 'Lớp đỏ'], ['black', 'Trên đen'], ['white', 'Trên trắng'], ['mask', 'Mặt nạ'], ['checker', 'Ô caro']].map(([v, l], i) => `<button data-v="${v}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div>
    <label class="chk" style="margin-bottom:10px"><input type="checkbox" id="vshow"> Hiện chế độ xem này (phím Q)</label>
    <label class="chk" style="margin-bottom:10px"><input type="checkbox" id="eai" checked> AI tính viền chi tiết theo màu (sợi tóc, mép voan)</label>
    ${row(['edge.smooth', 'Làm trơn viền', 0, 100])}${row(['feather', 'Làm mềm viền', 0, 100])}${row(['edge.contrast', 'Độ sắc viền', 0, 100])}${row(['edge.shift', 'Co ↔ giãn viền', -100, 100])}${row(['edge.decon', 'Khử màu nền cũ ở viền', 0, 100])}`) +
  sec('out', 'Nền mới & xuất', `<div class="seg" id="bgmode">${[['none', 'Giữ nguyên'], ['blur', 'Làm mờ'], ['color', 'Màu đơn'], ['image', 'Ảnh nền'], ['transparent', 'Xóa nền']].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div>
    <div id="bg-blur">${row(['bgblur', 'Độ mờ nền', 0, 100])}</div>
    <div id="bg-color" class="sw">${BG_SW.map(c => `<button data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}<input type="color" id="bgcolor" value="#f4f1ee" title="Chọn màu khác"></div>
    <div id="bg-image"><button id="bgpick" class="big-btn">Chọn ảnh nền…</button></div>
    <button id="cutpng" class="primary big-btn">⤓ Xuất PNG tách nền (nền trong suốt)</button>`);
$('p-preset').innerHTML = `<div class="body" style="padding-top:12px"><p class="hint">Bấm một preset để áp toàn bộ thông số. Có thể lưu thông số hiện tại thành preset của riêng anh.</p>
  <div class="inline"><input id="pname" placeholder="Tên preset mới"><button id="psave">Lưu</button></div>
  <div class="grid3" id="presets"></div></div>`;
document.querySelectorAll('.sec>h4').forEach(h => h.addEventListener('click', e => { if (!e.target.closest('.rst')) h.parentElement.classList.toggle('closed'); }));

// ================= Trạng thái =================
const images = []; let cur = -1, tool = 'move', showOrig = false, split = false, splitX = .5, showMarks = false, bgImg = null, clip = null, group = 0, hslBand = 0, curveCh = 'rgb';
let cubes = {}, userPresets = store.get('mira.presets', []);
const im = () => images[cur];
const env = () => ({ bgImg, cubes, lmasks: im()?.lmask });
const cv = $('cv'), ctx = cv.getContext('2d', { willReadFrequently: true }), ov = $('ov'), octx = ov.getContext('2d'), vp = $('vp'), layer = $('layer');
const cloneID = d => new ImageData(new Uint8ClampedArray(d.data), d.width, d.height);
const bandKey = () => E.HSL_BANDS[hslBand][0];
let selFace = -1, layerSel = -1; // layerSel: lớp chỉnh màu đang chọn (−1 = toàn ảnh)
const curLayer = (x = im()) => layerSel >= 0 ? x?.params.layers?.[layerSel] || null : null;
const cp = (x = im()) => curLayer(x)?.p || x.params; // nơi ghi thông số màu (toàn ảnh hoặc lớp)
const lkBase = k => k.startsWith('hsl') ? 'hsl' : k in E.DEFAULTS.grade ? 'grade' : k;
const toLayer = (p, k) => p === im()?.params && curLayer() && E.LAYER_KEYS.includes(lkBase(k)) ? curLayer().p : p;
const getK = (p, k) => (p = toLayer(p, k), 0) || k.startsWith('edge.') ? (p.edge?.[k.slice(5)] ?? E.DEFAULTS.edge[k.slice(5)]) : selFace >= 0 && E.FACE_KEYS.includes(k) ? (p.faceAdj?.[selFace]?.[k] ?? p[k]) : k === 'hslH' ? p.hsl[bandKey()][0] : k === 'hslS' ? p.hsl[bandKey()][1] : k === 'hslL' ? p.hsl[bandKey()][2] : k in E.DEFAULTS.grade ? (p.grade[k] ?? E.DEFAULTS.grade[k]) : p[k];
function setK(p, k, v) {
  p = toLayer(p, k);
  if (k.startsWith('edge.')) { p.edge = { ...E.DEFAULTS.edge, ...(p.edge || {}), [k.slice(5)]: v }; maskView = true; return; }
  if (selFace >= 0 && E.FACE_KEYS.includes(k)) { p.faceAdj = { ...(p.faceAdj || {}) }; const o = p.faceAdj[selFace] = { ...(p.faceAdj[selFace] || Object.fromEntries(E.FACE_KEYS.map(q => [q, p[q]]))) }; o[k] = v; return; } if (k === 'hslH' || k === 'hslS' || k === 'hslL') p.hsl[bandKey()]['HSL'.indexOf(k[3])] = v; else if (k in E.DEFAULTS.grade) p.grade[k] = v; else p[k] = v; }
const newParams = () => clone(E.DEFAULTS);

// LUT .cube đã nhập (lưu trên máy để lần sau mở app vẫn còn)
for (const c of store.get('mira.cubes', [])) { try { cubes[c.id] = E.parseCube(c.text, c.name); } catch {} }

// ================= Lịch sử (hoàn tác / làm lại) =================
const snap = (x, label) => ({ p: clone(x.params), ops: x.ops.slice(), label });
const OP_LABEL = { heal: 'Xóa mụn', patch: 'AI xóa', push: 'Đẩy dáng', bulge: 'Phóng to' };
const KEY_LABEL = { mkBrowC: 'Màu chân mày', mkLipC: 'Màu son', mkBlushC: 'Màu má hồng', mkShadowC: 'Màu phấn mắt', curves: 'Đường cong', hsl: 'HSL theo màu', grade: 'Tách tông / cân bằng màu', mask: 'Sửa vùng (cọ)', objSel: 'Chọn vật thể', subjOff: 'Chọn chủ thể', faceAdj: 'Chỉnh riêng khuôn mặt', lut: 'LUT', lutAmt: 'Độ mạnh LUT', bgmode: 'Đổi phông nền', bgcolor: 'Màu phông nền', bgblur: 'Độ mờ nền', feather: 'Làm mềm viền', edge: 'Tinh chỉnh vùng chọn', skinOnly: 'Chỉ áp lên vùng da' };
// tự đặt tên bước theo thứ vừa thay đổi (giống tên bước trong bảng History của Photoshop)
function autoLabel(a, x) {
  if (!a) return 'Mở ảnh';
  if (x.ops.length > a.ops.length) return OP_LABEL[x.ops.at(-1).t] || 'Thao tác';
  const keys = Object.keys(x.params).filter(k => JSON.stringify(x.params[k]) !== JSON.stringify(a.p[k]));
  if (!keys.length) return 'Thao tác';
  if (keys.length > 3) return 'Nhiều thay đổi';
  const k = keys[0];
  if (k === 'layers') { const l = curLayer(x); return l ? 'Chỉnh màu ' + l.name : 'Lớp chỉnh màu'; }
  if (k === 'mask') { const m = x.params.mask.at(-1); return m?.poly ? (m.m === 'glass' ? 'Vật liệu trong suốt' : 'Quét chọn') : m?.m === 'glass' ? 'Vật liệu trong suốt' : m?.m === 'refine' ? 'Tinh chỉnh viền' : 'Sửa vùng (cọ)'; }
  return KEY_LABEL[k] || ALL_ROWS.find(r => r[0] === k)?.[1] || 'Thao tác';
}
function commit(x = im(), label) { if (!x) return; const prev = x.hist[x.hi]; x.hist.length = x.hi + 1; x.hist.push(snap(x, label || autoLabel(prev, x))); if (x.hist.length > 100) x.hist.shift(); x.hi = x.hist.length - 1; histUI(); }
function jumpHist(i) { const x = im(); if (!x || i < 0 || i >= x.hist.length || i === x.hi) return; x.hi = i; restore(x, x.hist[i]); histUI(); }
function restore(x, s) { const opsChanged = s.ops.length !== x.ops.length || s.ops.some((o, i) => o !== x.ops[i]); x.params = clone(s.p); x.ops = s.ops.slice(); if (opsChanged) { rebuildPrev(x); x.hiCanvas = null; x.opsVer = (x.opsVer || 0) + 1; } loadParams(); invalidateHi(); req(); }
function undo() { const x = im(); if (!x || x.hi <= 0) return; x.hi--; restore(x, x.hist[x.hi]); histUI(); }
function redo() { const x = im(); if (!x || x.hi >= x.hist.length - 1) return; x.hi++; restore(x, x.hist[x.hi]); histUI(); }
function histUI() {
  const x = im(); $('undo').disabled = !x || x.hi <= 0; $('redo').disabled = !x || x.hi >= x.hist.length - 1;
  const L = $('hlist'); if (!L) return;
  L.innerHTML = x ? x.hist.map((h, i) => `<li data-i="${i}" class="${i === x.hi ? 'on' : i > x.hi ? 'fut' : ''}"><span class="hn">${i === 0 ? '▣' : '›'}</span>${esc(h.label || 'Thao tác')}</li>`).join('') : '';
  L.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
$('hlist').addEventListener('click', e => { const li = e.target.closest('li'); if (li) jumpHist(+li.dataset.i); });
$('undo').onclick = undo; $('redo').onclick = redo;

// ================= Nhập ảnh =================
const IMG_RE = /\.(jpe?g|png|webp|heic|heif|tiff?|bmp|gif|avif|arw|srf|sr2|cr2|cr3|crw|nef|nrw|raf|dng|orf|rw2|rwl|pef|srw|3fr|fff|iiq|erf|mos|mrw|x3f)$/i;
async function decode(f) {
  try { return { bmp: await createImageBitmap(f, { imageOrientation: 'from-image' }), file: f }; }
  catch (err) { const p = window.native?.pathFor(f); if (!p) throw err; if (/\.(arw|srf|sr2|cr[23w]|nef|nrw|raf|dng|orf|rw[2l]|pef|srw|3fr|fff|iiq|erf|mos|mrw|x3f)$/i.test(p)) status('Đang rửa ảnh RAW ' + f.name + '…'); const r = await window.native.readImage(p); status(''); if (r.note) toast(r.note); const blob = new Blob([r.data], { type: r.type }); return { bmp: await createImageBitmap(blob, { imageOrientation: 'from-image' }), file: blob }; }
}
async function importFiles(files, opt = {}) {
  const list = [...files].filter(f => f.type.startsWith('image/') || IMG_RE.test(f.name));
  if (!list.length) return toast('Không có tệp ảnh nào. Hỗ trợ JPG, PNG, HEIC, WEBP, TIFF và RAW (ARW, CR3, NEF, RAF, DNG…).');
  for (const f0 of list) {
    try {
      const { bmp, file: f } = await decode(f0);
      const s = Math.min(1, PREV / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h);
      const t = Object.assign(document.createElement('canvas'), { width: 152, height: 200 }), tx = t.getContext('2d'), ts = Math.max(152 / w, 200 / h);
      tx.drawImage(c, (152 - w * ts) / 2, (200 - h * ts) / 2, w * ts, h * ts);
      const item = { file: f, name: f0.name, fw: bmp.width, fh: bmp.height, orig: x.getImageData(0, 0, w, h), prev: null, ops: [], ai: null, aiState: 'wait', params: newParams(), cache: {}, thumb: t.toDataURL('image/jpeg', .8), sel: false, hist: [], hi: 0 };
      if (opt.layerOf) { item.layerOf = opt.layerOf; item.params.bgmode = 'transparent'; }
      item.hist = [snap(item, 'Mở ảnh')]; images.push(item); bmp.close();
    } catch (err) { console.error(err); toast('Không đọc được ' + f0.name); }
    await new Promise(r => setTimeout(r, 0));
  }
  renderList(); if (cur < 0 && images.length) select(0); runQueue();
}
async function pickImages() {
  if (!window.native) return $('file').click();
  const res = await window.native.openImages(); if (!res.length) return;
  res.filter(r => r.error).forEach(r => toast('Không đọc được ' + r.name));
  importFiles(res.filter(r => !r.error).map(r => new File([r.data], r.name.replace(/\.(heic|heif|tiff?)$/i, '.jpg'), { type: r.type })));
}
$('import').onclick = $('import2').onclick = pickImages;
$('file').onchange = e => { importFiles(e.target.files); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); $('drop').style.display = 'grid'; });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').style.display = 'none'; });
addEventListener('drop', e => { e.preventDefault(); $('drop').style.display = 'none'; importFiles(e.dataTransfer.files); });

// ================= Hàng đợi AI (chạy ở luồng riêng) =================
let busy = false;
async function runQueue() {
  if (busy) return; busy = true;
  try { for (;;) { const order = [cur, ...images.keys()].filter(i => i >= 0 && images[i]?.aiState === 'wait'); if (!order.length) break; await analyzeImg(images[order[0]]); } }
  finally { busy = false; }
}
async function analyzeImg(x) {
  if (x.ai) return x.ai;
  x.aiState = 'run'; renderList(); if (x === im()) refreshAI();
  try { const ai = await analyze(x.orig); ai.faces.sort((a, b) => a[4].x - b[4].x); if (aiNative) { try { ai.matte = await matteFor(x.orig, ai.seg); } catch (e) { console.error('MODNet', e); } }
    if (x.layerOf) ai.matte = alphaMatte(x.orig); // lớp tách từ ⌘J: vùng giữ lại = phần không trong suốt
    else if (ai.matte && samOK() && !ai.faces.length) { try { const m = await autoSubject(x, ai.matte); if (m) { ai.matte0 = ai.matte; ai.matte = m; ai.samKeep = m.samKeep; } } catch (e) { console.error('SAM', e); } }
    x.ai = ai; x.aiState = 'done'; if (samOK()) samPrep(x).catch(() => {}); }
  catch (err) { console.error(err); x.ai = { faces: [], seg: null }; x.aiState = 'error'; toast('AI không phân tích được ảnh ' + x.name); }
  x.cache = {}; x.draft = null; renderList();
  if (x === im()) { refreshAI(); invalidateHi(); thumbsSoon(); faceChips(); subjList(); statusLine(); req(); }
  return x.ai;
}

// ================= Dải ảnh =================
function renderList() {
  const n = images.filter(x => x.sel).length;
  $('count').textContent = n ? `${n}/${images.length} đã chọn` : `${images.length}`;
  $('list').innerHTML = images.map((x, i) => {
    const s = x.aiState === 'done' ? (x.ai.faces.length ? `<i>${x.ai.faces.length} mặt</i>` : '<i>0 mặt</i>') : x.aiState === 'error' ? 'Lỗi AI' : 'AI đang xem…';
    return `<li class="${i === cur ? 'cur' : ''}${x.sel ? ' sel' : ''}" data-i="${i}" title="${esc(x.name)}"><div class="th"><img src="${x.thumb}" alt=""><input type="checkbox" ${x.sel ? 'checked' : ''} aria-label="Chọn ảnh"><span class="st">${s}</span></div><span class="nm">${esc(x.name)}</span></li>`;
  }).join('');
  $('sync').disabled = !n || cur < 0; $('copy').disabled = cur < 0; $('paste').disabled = !clip || (!n && cur < 0);
  $('sync').textContent = n ? `Đồng bộ cho ${n} ảnh` : 'Đồng bộ thông số'; try { lutScopeUI(); } catch {}
  $('all').checked = images.length > 0 && n === images.length;
  $('export').disabled = $('auto').disabled = cur < 0;
  $('aiacne').disabled = cur < 0 || !aiNative || aiBusy || !(images[cur]?.ai?.faces?.length);
}
$('list').addEventListener('click', e => { const li = e.target.closest('li'); if (!li) return; const i = +li.dataset.i; if (e.target.type === 'checkbox') { images[i].sel = e.target.checked; renderList(); return; } select(i); });
$('all').onchange = e => { images.forEach(x => x.sel = e.target.checked); renderList(); };
$('sync').onclick = () => { const p = im().params, t = images.filter(x => x.sel && x !== im()); t.forEach(x => { const m = x.params.mask, o = x.params.objSel, so = x.params.subjOff; x.params = clone(p); x.params.mask = m; x.params.objSel = o; x.params.subjOff = so; x.cache = {}; commit(x); }); toast(`Đã đồng bộ thông số cho ${t.length} ảnh`); };
$('copy').onclick = () => { clip = clone(im().params); renderList(); toast('Đã sao chép thông số'); };
$('paste').onclick = () => { const t = images.filter(x => x.sel); (t.length ? t : [im()]).forEach(x => { const m = x.params.mask, o = x.params.objSel, so = x.params.subjOff; x.params = clone(clip); x.params.mask = m; x.params.objSel = o; x.params.subjOff = so; x.cache = {}; commit(x); }); loadParams(); invalidateHi(); req(); toast(`Đã dán thông số cho ${t.length || 1} ảnh`); };

function select(i) {
  const old = im(); if (old && old !== images[i]) { old.prev = null; old.cache = {}; old.draft = null; old.hiCanvas = null; }
  cur = i; selFace = -1; layerSel = -1; hover.c = null; const x = im();
  if (!x.prev) rebuildPrev(x);
  cv.width = ov.width = x.orig.width; cv.height = ov.height = x.orig.height;
  if (x.shot) ctx.drawImage(x.shot, 0, 0, cv.width, cv.height); else ctx.putImageData(x.orig, 0, 0); // hiện ngay bản đã vẽ lần trước
  layer.style.width = cv.width + 'px'; layer.style.height = cv.height + 'px';
  layer.style.display = 'block'; $('empty').style.display = 'none';
  statusLine();
  invalidateHi(); fit(); loadParams(); renderList(); refreshAI(); histUI(); thumbsSoon(); req(); runQueue();
  $('list').children[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function rebuildPrev(x) { x.prev = cloneID(x.orig); for (const op of x.ops) applyOp(x.prev, op); x.cache = {}; x.draft = null; }

// ================= Thanh trượt =================
function fillRange(el) {
  const a = +el.min, b = +el.max, v = +el.value, pos = (v - a) / (b - a) * 100, mid = a < 0 ? (-a) / (b - a) * 100 : 0;
  el.style.setProperty('--f0', Math.min(pos, mid) + '%'); el.style.setProperty('--f1', Math.max(pos, mid) + '%');
}
const fillAll = () => document.querySelectorAll('input[type=range]').forEach(fillRange);
function loadParams() {
  const x = im(); if (!x) return; const p = x.params; layersUI();
  document.querySelectorAll('input[data-k]').forEach(el => { const v = getK(p, el.dataset.k); el.value = v; const o = document.getElementById('o-' + el.dataset.k); if (o) o.textContent = v; });
  $('skinOnly').checked = !!p.skinOnly; $('bgcolor').value = p.bgcolor; for (const id of ['mkLipC', 'mkBlushC', 'mkShadowC', 'mkBrowC']) $(id).value = p[id] || E.DEFAULTS[id];
  $('hname').textContent = 'Đang chỉnh: ' + E.HSL_BANDS[hslBand][1];
  bgUI(); markTiles(); drawCurve(); fillAll(); faceChips(); subjList(); $('eai').checked = (p.edge?.ai ?? 1) !== 0;
}
function faceChips() {
  const x = im(), n = x?.ai?.faces?.length || 0; if (selFace >= n) selFace = -1;
  $('fchips').innerHTML = [`<button data-f="-1" class="${selFace < 0 ? 'on' : ''}">Tất cả</button>`, ...Array.from({ length: n }, (_, i) => `<button data-f="${i}" class="${selFace === i ? 'on' : ''}">Mặt ${i + 1}${x.params.faceAdj?.[i] ? ' •' : ''}</button>`)].join('');
  $('fhint').textContent = n < 2 ? 'Bấm vào khuôn mặt trên ảnh hoặc chọn ở đây để chỉnh riêng.' : selFace < 0 ? 'Đang chỉnh chung cho mọi khuôn mặt (trừ mặt có dấu • đã chỉnh riêng).' : `Đang chỉnh riêng Mặt ${selFace + 1} (khung sáng trên ảnh). Các mặt khác không đổi.`;
  document.querySelectorAll('#fchips button').forEach(b => b.onclick = () => { selFace = +b.dataset.f; loadParams(); req(); });
}
let lastInput = 0, sharpTimer = 0;
function interacting() { lastInput = performance.now(); invalidateHi(); clearTimeout(sharpTimer); sharpTimer = setTimeout(req, 230); }
document.addEventListener('input', e => {
  const t = e.target, x = im(); if (t.type === 'range') fillRange(t);
  if (t.id === 'bsize' || t.id === 'bstr') { $('o-' + t.id).textContent = t.value; return; }
  if (t.id === 'eq') { $('o-eq').textContent = t.value; return; }
  if (!x) return;
  if (t.id === 'skinOnly') x.params.skinOnly = t.checked ? 1 : 0;
  else if (t.id === 'bgcolor') { x.params.bgcolor = t.value; if (x.params.bgmode !== 'color') { x.params.bgmode = 'color'; bgUI(); } }
  else if (t.type === 'color' && t.id.startsWith('mk')) x.params[t.id] = t.value;
  else if (t.dataset.k) { setK(x.params, t.dataset.k, +t.value); const o = document.getElementById('o-' + t.dataset.k); if (o) o.textContent = t.value; }
  else return;
  markTiles(); interacting(); req();
});
document.addEventListener('change', e => { if (im() && (e.target.dataset.k || ['skinOnly', 'bgcolor'].includes(e.target.id) || (e.target.type === 'color' && e.target.id.startsWith('mk')))) commit(); });
document.addEventListener('dblclick', e => { const t = e.target; if (t.type === 'range' && t.dataset.k && im()) { const k = t.dataset.k; t.value = k in E.DEFAULTS ? E.DEFAULTS[k] : k in E.DEFAULTS.grade ? E.DEFAULTS.grade[k] : 0; t.dispatchEvent(new Event('input', { bubbles: true })); commit(); } });
document.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => {
  const x = im(); if (!x) return; const id = b.dataset.reset, D = E.DEFAULTS;
  const rows = [...PORTRAIT, ...COLOR, ...PRO].find(s => s[0] === id)?.[2];
  if (rows) rows.forEach(([k]) => (E.LAYER_KEYS.includes(k) ? cp(x) : x.params)[k] = D[k]);
  if (id === 'makeup') Object.assign(x.params, MK0);
  if (id === 'refn') { x.params.edge = clone(D.edge); x.params.feather = D.feather; } if (id === 'out') { x.params.bgmode = 'none'; } if (id === 'sel') { x.params.mask = []; x.params.objSel = []; x.params.subjOff = []; }
  if (id === 'curves') cp(x).curves = clone(D.curves); if (id === 'hsl') cp(x).hsl = clone(D.hsl); if (id === 'grade' || id === 'cbal') { const g = cp(x).grade = { ...D.grade, ...cp(x).grade }; for (const k of id === 'grade' ? ['shH', 'shS', 'hiH', 'hiS', 'bal'] : ['mdH', 'mdS', 'maH', 'maS', 'shL', 'mdL', 'hiL']) g[k] = D.grade[k]; }
  loadParams(); commit(); invalidateHi(); req();
});
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + b.dataset.t));
  thumbsSoon(); drawCurve(); subjList(); req();
});
function applyParams(obj) { const x = im(); if (!x) return; const p = newParams(); Object.assign(p, clone(obj)); for (const k of ['bgmode', 'bgblur', 'bgcolor', 'feather', 'mask', 'objSel', 'subjOff', 'edge']) p[k] = x.params[k]; x.params = p; loadParams(); commit(x, 'Áp preset'); invalidateHi(); req(); }
$('auto').onclick = () => { const x = im(); if (!x) return; Object.assign(x.params, AUTO); loadParams(); commit(x, 'Tự động làm đẹp'); invalidateHi(); req(); toast(x.ai?.faces.length ? 'Đã tự động làm đẹp' : 'Đã làm đẹp da · chưa thấy khuôn mặt nên bỏ qua chỉnh dáng'); };

function refreshAI() {
  const x = im(), faces = x?.aiState === 'done' ? x.ai.faces.length : 0;
  $('aiinfo').textContent = !x ? '' : x.aiState === 'done' ? (faces ? `AI thấy ${faces} khuôn mặt trong ảnh.` : 'AI không thấy khuôn mặt rõ: các mục chỉnh mặt sẽ không có tác dụng.') : x.aiState === 'error' ? 'AI gặp lỗi với ảnh này.' : 'AI đang phân tích ảnh…';
  document.querySelectorAll('.row[data-ai]').forEach(r => r.classList.toggle('dim', !faces));
  document.querySelectorAll('.aitag').forEach(t => t.textContent = !x || x.aiState !== 'done' ? 'AI…' : faces ? `AI · ${faces} mặt` : 'AI · không thấy mặt');
  $('bgneed').textContent = !x ? '' : x.aiState === 'done' ? (x.ai.seg ? 'AI đã tách người khỏi nền, không cần tô tay.' : 'Không tách được nền ảnh này.') : 'AI đang phân tích ảnh…';
}

// ================= HSL =================
document.querySelectorAll('#hdots button').forEach(b => b.onclick = () => { hslBand = +b.dataset.i; document.querySelectorAll('#hdots button').forEach(x => x.classList.toggle('on', x === b)); loadParams(); });

// ================= Đường cong =================
const cc = $('curve'), cx2 = cc.getContext('2d'); let hist = null, cDrag = -1;
const CH_COL = { rgb: '#ffffff', r: '#ff5a5a', g: '#4cd964', b: '#4f8bff' };
const ID_CURVE = () => [[0, 0], [255, 255]];
function curveSamples(P) { // dùng đúng hàm nội suy của bộ xử lý (qua bảng màu) để đường vẽ khớp kết quả
  const p = clone(E.DEFAULTS); p.curves = { rgb: P, r: ID_CURVE(), g: ID_CURVE(), b: ID_CURVE() };
  const g = E.colorGrid(p), L = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const v = i / 255 * 32, k = Math.min(31, v | 0), f = v - k; L[i] = g ? g[k * 3] * (1 - f) + g[(k + 1) * 3] * f : i; }
  return L;
}
function drawCurve() {
  if (!$('p-color').classList.contains('on')) return;
  const W = cc.width, H = cc.height, x = im(); cx2.clearRect(0, 0, W, H);
  cx2.strokeStyle = '#2a2a31'; cx2.lineWidth = 1; for (let i = 1; i < 4; i++) { cx2.beginPath(); cx2.moveTo(i * W / 4, 0); cx2.lineTo(i * W / 4, H); cx2.moveTo(0, i * H / 4); cx2.lineTo(W, i * H / 4); cx2.stroke(); }
  if (hist) { let m = 0; for (let i = 2; i < 254; i++) m = Math.max(m, hist[i]); cx2.fillStyle = '#ffffff1c'; cx2.beginPath(); cx2.moveTo(0, H); for (let i = 0; i < 256; i++) cx2.lineTo(i / 255 * W, H - Math.min(1, hist[i] / (m || 1)) * H * .9); cx2.lineTo(W, H); cx2.fill(); }
  cx2.strokeStyle = '#ffffff33'; cx2.beginPath(); cx2.moveTo(0, H); cx2.lineTo(W, 0); cx2.stroke();
  if (!x) return; const P = [...cp(x).curves[curveCh]].sort((a, b) => a[0] - b[0]), L = curveSamples(P);
  cx2.strokeStyle = CH_COL[curveCh]; cx2.lineWidth = 2.5; cx2.beginPath(); for (let i = 0; i < 256; i++) { const X = i / 255 * W, Y = H - L[i] / 255 * H; i ? cx2.lineTo(X, Y) : cx2.moveTo(X, Y); } cx2.stroke();
  for (const p of P) { cx2.fillStyle = '#111'; cx2.strokeStyle = CH_COL[curveCh]; cx2.lineWidth = 2; cx2.beginPath(); cx2.arc(p[0] / 255 * W, H - p[1] / 255 * H, 8, 0, 7); cx2.fill(); cx2.stroke(); }
}
const cPos = e => { const b = cc.getBoundingClientRect(); return [Math.round(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * 255), Math.round(Math.max(0, Math.min(1, 1 - (e.clientY - b.top) / b.height)) * 255)]; };
const nearPt = (pts, px, py) => { const b = cc.getBoundingClientRect(), tx = 14 * 255 / b.width, ty = 14 * 255 / b.height; return pts.findIndex(p => Math.abs(p[0] - px) < tx && Math.abs(p[1] - py) < ty); };
cc.addEventListener('pointerdown', e => {
  const x = im(); if (!x) return; cc.setPointerCapture(e.pointerId);
  const pts = cp(x).curves[curveCh], [px, py] = cPos(e);
  cDrag = nearPt(pts, px, py);
  if (cDrag < 0) { pts.push([Math.max(1, Math.min(254, px)), py]); cDrag = pts.length - 1; }
  interacting(); drawCurve(); req();
});
cc.addEventListener('pointermove', e => {
  if (cDrag < 0) return; const p = im().params.curves[curveCh][cDrag], [px, py] = cPos(e);
  if (p[0] !== 0 && p[0] !== 255) p[0] = Math.max(1, Math.min(254, px)); p[1] = py; interacting(); drawCurve(); req();
});
cc.addEventListener('pointerup', () => { if (cDrag >= 0) { cDrag = -1; commit(); } });
cc.addEventListener('dblclick', e => {
  const x = im(); if (!x) return; const pts = cp(x).curves[curveCh], [px, py] = cPos(e), i = nearPt(pts, px, py);
  if (i >= 0 && pts[i][0] !== 0 && pts[i][0] !== 255) { pts.splice(i, 1); commit(); interacting(); drawCurve(); req(); }
});
document.querySelectorAll('#cch button').forEach(b => b.onclick = () => { curveCh = b.dataset.v; document.querySelectorAll('#cch button').forEach(x => x.classList.toggle('on', x === b)); drawCurve(); });

// ================= LUT & preset (ô có ảnh xem trước) =================
const lutList = () => [{ id: '', name: 'Không dùng' }, ...E.LOOKS, ...Object.entries(cubes).map(([id, c]) => ({ id, name: c.name, cube: 1 }))];
const allPresets = () => [...BEAUTY.map(([n, p]) => ({ n, p })), ...userPresets.map((u, i) => ({ n: u.name, p: u.params, u: i }))];
function renderTiles() {
  $('luts').innerHTML = lutList().map(l => `<button class="tile" data-lut="${esc(l.id)}" title="${esc(l.desc || (l.cube ? 'LUT đã nhập' : ''))}"><canvas width="90" height="120"></canvas>${esc(l.name)}${l.cube ? '<span class="x" title="Xóa LUT này">×</span>' : ''}</button>`).join('');
  $('presets').innerHTML = allPresets().map((t, i) => `<button class="tile" data-pi="${i}"><canvas width="90" height="120"></canvas>${esc(t.n)}${t.u !== undefined ? `<span class="x" data-del="${t.u}" title="Xóa preset">×</span>` : ''}</button>`).join('');
  markTiles(); thumbsSoon();
}
$('luts').addEventListener('click', e => {
  const b = e.target.closest('.tile'); if (!b) return; const id = b.dataset.lut;
  if (e.target.classList.contains('x')) { delete cubes[id]; store.set('mira.cubes', store.get('mira.cubes', []).filter(c => c.id !== id)); images.forEach(x => { if (cp(x).lut === id) cp(x).lut = ''; }); renderTiles(); req(); return; }
  const x = im(); if (!x) return; cp(x).lut = id; if (id && !cp(x).lutAmt) cp(x).lutAmt = 100;
  const n = syncLut(x); loadParams(); commit(x, 'LUT'); invalidateHi(); req(); if (n) toast(`Đã áp LUT cho ${n + 1} ảnh`);
});
// ---- Đồng bộ LUT sang nhiều ảnh: chọn phạm vi 1 lần, mỗi lần bấm LUT / kéo độ mạnh là áp cho cả loạt ----
let lutScope = store.get('mira.lutScope', 'one');
function lutTargets(x) { return lutScope === 'all' ? images.filter(y => y !== x) : lutScope === 'sel' ? images.filter(y => y.sel && y !== x) : []; }
function syncLut(x) { const t = lutTargets(x), lp = cp(x); for (const y of t) { y.params.lut = lp.lut; y.params.lutAmt = lp.lutAmt; commit(y, 'LUT (đồng bộ)'); } return t.length; }
function lutScopeUI() {
  document.querySelectorAll('#lutscope button').forEach(b => b.classList.toggle('on', b.dataset.v === lutScope));
  const n = images.filter(y => y.sel).length;
  $('lutscopehint').textContent = lutScope === 'one' ? 'LUT chỉ áp cho ảnh đang xem.' : lutScope === 'all' ? `Bấm LUT nào là áp ngay cho cả ${images.length} ảnh.` : n ? `Bấm LUT nào là áp ngay cho ảnh đang xem và ${n} ảnh đã tick ở dải ảnh bên dưới.` : 'Tick các ảnh ở dải ảnh bên dưới (hoặc “Chọn tất cả”), rồi bấm LUT.';
}
document.querySelectorAll('#lutscope button').forEach(b => b.onclick = () => { lutScope = b.dataset.v; store.set('mira.lutScope', lutScope); lutScopeUI(); });
$('lutsync').onclick = () => { const x = im(); if (!x) return; if (lutScope === 'one') { lutScope = images.some(y => y.sel && y !== x) ? 'sel' : 'all'; store.set('mira.lutScope', lutScope); lutScopeUI(); } const n = syncLut(x); toast(n ? `Đã đồng bộ LUT “${lutList().find(l => l.id === cp(x).lut)?.name || 'Không dùng'}” cho ${n} ảnh khác` : 'Không có ảnh nào khác để đồng bộ'); };
$('lutAmt').addEventListener('change', () => { const x = im(); if (x && lutScope !== 'one') syncLut(x); });
lutScopeUI();
$('presets').addEventListener('click', e => {
  const b = e.target.closest('.tile'); if (!b) return;
  if (e.target.dataset.del !== undefined) { userPresets.splice(+e.target.dataset.del, 1); store.set('mira.presets', userPresets); renderTiles(); return; }
  applyParams(allPresets()[+b.dataset.pi].p);
});
$('psave').onclick = () => { const x = im(); if (!x) return; const n = $('pname').value.trim() || `Preset ${userPresets.length + 1}`; userPresets.push({ name: n, params: clone(x.params) }); if (!store.set('mira.presets', userPresets)) toast('Không lưu được preset vào máy'); $('pname').value = ''; renderTiles(); toast('Đã lưu preset “' + n + '”'); };
$('cubepick').onclick = () => $('cubefile').click();
$('cubefile').onchange = async e => {
  const saved = store.get('mira.cubes', []);
  for (const f of e.target.files) {
    try { const text = await f.text(), base = f.name.replace(/\.cube$/i, ''), id = 'cube:' + base + ':' + Date.now().toString(36); cubes[id] = E.parseCube(text, base); saved.push({ id, name: cubes[id].name, text }); toast('Đã nhập LUT ' + cubes[id].name); }
    catch (err) { toast(f.name + ': ' + err.message); }
  }
  if (!store.set('mira.cubes', saved)) toast('LUT dùng được trong lần mở này nhưng quá lớn để lưu lại');
  e.target.value = ''; renderTiles();
};
function markTiles() {
  const p = im()?.params, lp = im() ? cp() : null;
  document.querySelectorAll('#luts .tile').forEach(b => b.classList.toggle('on', !!lp && b.dataset.lut === lp.lut));
  const ap = allPresets();
  document.querySelectorAll('#presets .tile').forEach((b, i) => b.classList.toggle('on', !!p && ALL_ROWS.every(([k]) => (ap[i].p[k] ?? E.DEFAULTS[k] ?? 0) === p[k]) && (ap[i].p.lut || '') === p.lut));
}
let thumbT = 0;
function thumbsSoon() { clearTimeout(thumbT); thumbT = setTimeout(thumbs, 150); }
function thumbs() {
  const x = im(); if (!x?.prev) return; const on = id => $('p-' + id).classList.contains('on'); if (!on('lut') && !on('preset')) return;
  const tw = 90, th = 120, s = Math.max(tw / x.prev.width, th / x.prev.height), ox = (tw - x.prev.width * s) / 2, oy = (th - x.prev.height * s) / 2;
  const c = Object.assign(document.createElement('canvas'), { width: x.prev.width, height: x.prev.height }); c.getContext('2d').putImageData(x.prev, 0, 0);
  const t = Object.assign(document.createElement('canvas'), { width: tw, height: th }), tx = t.getContext('2d', { willReadFrequently: true });
  tx.drawImage(c, ox, oy, x.prev.width * s, x.prev.height * s);
  const src = tx.getImageData(0, 0, tw, th), ai = x.ai?.faces ? { faces: x.ai.faces.map(f => f.map(q => ({ x: (q.x * x.prev.width * s + ox) / tw, y: (q.y * x.prev.height * s + oy) / th }))), seg: null } : null;
  if (on('lut')) document.querySelectorAll('#luts .tile').forEach(b => { const p = clone(E.DEFAULTS); p.lut = b.dataset.lut; b.querySelector('canvas').getContext('2d').putImageData(E.render(src, ai, p, env(), null), 0, 0); });
  if (on('preset')) { const ap = allPresets(); document.querySelectorAll('#presets .tile').forEach((b, i) => { const p = Object.assign(clone(E.DEFAULTS), clone(ap[i].p)); p.bgmode = 'none'; b.querySelector('canvas').getContext('2d').putImageData(E.render(src, ai, p, env(), null), 0, 0); }); }
}

// ================= Phông nền =================
function setBg(v) { const x = im(); if (!x) return; if (v === 'image' && !bgImg) { $('bgfile').click(); return; } x.params.bgmode = v; bgUI(); commit(); invalidateHi(); req(); }
function bgUI() { const m = im()?.params.bgmode || 'none'; document.querySelectorAll('#bgmode button').forEach(b => b.classList.toggle('on', b.dataset.v === m)); $('bg-blur').style.display = m === 'blur' ? '' : 'none'; $('bg-color').style.display = m === 'color' ? '' : 'none'; $('bg-image').style.display = m === 'image' ? '' : 'none'; }
document.querySelectorAll('#bgmode button').forEach(b => b.onclick = () => setBg(b.dataset.v));
document.querySelectorAll('#bg-color button').forEach(b => b.onclick = () => { if (!im()) return; im().params.bgcolor = b.dataset.c; $('bgcolor').value = b.dataset.c; commit(); invalidateHi(); req(); });
$('bgpick').onclick = () => $('bgfile').click();
$('bgfile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { bgImg = (await decode(f)).bmp; if (im()) { im().params.bgmode = 'image'; bgUI(); commit(); invalidateHi(); req(); } } catch { toast('Không đọc được ảnh nền'); } };

// ================= Phóng to / kéo ảnh =================
let zoom = 1, panX = 0, panY = 0, fitted = true;
function applyView() { layer.style.transform = `translate(${panX}px,${panY}px) scale(${zoom})`; const x = im(); $('zpct').textContent = x ? Math.round(zoom * cv.width / x.fw * 100) + '%' : '100%'; statusLine(); }
function fit() { if (!cv.width) return; const w = vp.clientWidth, h = vp.clientHeight; zoom = Math.min(w / cv.width, h / cv.height) * .94; panX = (w - cv.width * zoom) / 2; panY = (h - cv.height * zoom) / 2; fitted = true; applyView(); scheduleHi(); }
function zoomAt(z, cx, cy) { const x = im(); if (!x) return; const minZ = Math.min(vp.clientWidth / cv.width, vp.clientHeight / cv.height) * .2, maxZ = 8 * x.fw / cv.width; z = Math.max(minZ, Math.min(maxZ, z)); panX = cx - (cx - panX) * z / zoom; panY = cy - (cy - panY) * z / zoom; zoom = z; fitted = false; applyView(); scheduleHi(); }
const vpCenter = () => [vp.clientWidth / 2, vp.clientHeight / 2];
const to100 = () => { const x = im(); if (x) zoomAt(x.fw / cv.width, ...vpCenter()); };
$('zin').onclick = () => zoomAt(zoom * 1.4, ...vpCenter());
$('zout').onclick = () => zoomAt(zoom / 1.4, ...vpCenter());
$('zfit').onclick = fit;
$('zpct').onclick = () => fitted ? to100() : fit();
vp.addEventListener('wheel', e => {
  e.preventDefault(); if (!im()) return; const b = vp.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey || e.altKey) zoomAt(zoom * Math.exp(-(e.deltaY || e.deltaX) * .01), e.clientX - b.left, e.clientY - b.top); // chụm 2 ngón, ⌥ + lăn (như Photoshop) hoặc ⌘ + lăn
  else { panX -= e.deltaX; panY -= e.deltaY; fitted = false; applyView(); scheduleHi(); }
}, { passive: false });
addEventListener('resize', () => { if (fitted) fit(); else scheduleHi(); });

// ---- Khi phóng to: vẽ lại phần đang nhìn thấy ở độ phân giải gốc ----
let hiTimer = 0, hiToken = 0;
function invalidateHi() { $('hi').style.display = 'none'; hiToken++; clearTimeout(hiTimer); }
function scheduleHi() { clearTimeout(hiTimer); hiTimer = setTimeout(renderHi, 280); }
async function hiBase(x) {
  if (x.hiCanvas) return x.hiCanvas;
  const bmp = await createImageBitmap(x.file, { imageOrientation: 'from-image' }), s = Math.min(1, FULLMAX / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) }), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  if (x.ops.length) { const d = g.getImageData(0, 0, c.width, c.height); for (const op of x.ops) applyOp(d, op); g.putImageData(d, 0, 0); }
  return x.hiCanvas = c;
}
// Luồng vẽ riêng (render-worker.js): vẽ nét gốc khi phóng to & xuất ảnh, giao diện không bị khóa
const rw = (() => { const w = new Worker(new URL('./render-worker.js', import.meta.url), { type: 'module' }), wait = new Map(); let n = 0;
  w.onmessage = ({ data }) => { const p = wait.get(data.id); if (!p) return; wait.delete(data.id); data.ok ? p.res(data) : p.rej(new Error(data.error)); };
  w.onerror = e => { for (const p of wait.values()) p.rej(new Error(e.message || 'Luồng vẽ gặp lỗi')); wait.clear(); };
  return { call: msg => new Promise((res, rej) => { const id = ++n; wait.set(id, { res, rej }); w.postMessage({ ...msg, id }); }) }; })();
let iidSeq = 0;
// Luồng vẽ bản xem trước (riêng, để xuất ảnh / nét gốc không làm chậm): giao diện không bao giờ bị đơ khi chuyển ảnh, kéo thanh trượt
const pw = (() => { try { const w = new Worker(new URL('./render-worker.js', import.meta.url), { type: 'module' }), wait = new Map(); let n = 0;
  w.onmessage = ({ data }) => { const p = wait.get(data.id); if (!p) return; wait.delete(data.id); data.ok ? p.res(data) : p.rej(new Error(data.error)); };
  w.onerror = e => { for (const p of wait.values()) p.rej(new Error(e.message || 'Luồng vẽ gặp lỗi')); wait.clear(); };
  return { call: (msg, tr) => new Promise((res, rej) => { const id = ++n; wait.set(id, { res, rej }); w.postMessage({ ...msg, id }, tr || []); }) }; } catch { return null; } })();
const baseOf = x => { if (x.prev) return x.prev; const b = cloneID(x.orig); for (const op of x.ops) applyOp(b, op); return b; };
async function pvCall(x, o = {}) {
  const job = await workerJob(x), bk = (x.opsVer || 0) + ':' + x.orig.width, ak = x.aiW?.k ?? 'none';
  const need = [x.params.lut, ...(x.params.layers || []).map(l => l.p?.lut)].filter(k => k && cubes[k]), sub = {}; for (const k of need) sub[k] = cubes[k]; // chỉ gửi LUT đang dùng
  const msg = { type: 'prev', iid: job.iid, bk, ak, p: x.params, env: { ...job.env, cubes: sub }, draft: !!o.draft, warm: !!o.warm };
  let r = await pw.call(x.pwBK === bk && x.pwAK === ak ? msg : { ...msg, base: baseOf(x), ai: job.ai });
  if (r.need) r = await pw.call({ ...msg, base: baseOf(x), ai: job.ai });
  x.pwBK = bk; x.pwAK = ak; return r;
}
let pvBusy = false, pvNext = null;
function prevRender(x, draft) { pvNext = { x, draft }; if (!pvBusy) pumpPrev(); }
async function pumpPrev() {
  pvBusy = true;
  while (pvNext) {
    const { x, draft } = pvNext; pvNext = null;
    try {
      const r = await pvCall(x, { draft });
      if (r.bmp) {
        if (x === im() && !showOrig) {
          ctx.clearRect(0, 0, cv.width, cv.height); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(r.bmp, 0, 0, cv.width, cv.height);
          if (split) { const w = Math.round(cv.width * splitX); if (w > 0) ctx.putImageData(x.orig, 0, 0, 0, 0, w, cv.height); }
          if (!draft) { x.shot?.close?.(); x.shot = r.bmp; hist = r.hist; clearTimeout(histT); histT = setTimeout(drawCurve, 60); scheduleHi(); } else r.bmp.close();
        } else r.bmp.close();
      }
    } catch (err) { console.error(err); }
    if (!pvNext && !draft) warmNext(x);
  }
  pvBusy = false;
}
// tính sẵn ảnh kế tiếp & ảnh trước đó khi rảnh → bấm sang là hiện ngay
let warmT = 0;
function warmNext(x) { clearTimeout(warmT); warmT = setTimeout(async () => { const i = images.indexOf(x); for (const j of [i + 1, i - 1]) { const y = images[j]; if (!y || y === im() || pvNext || pvBusy || y.aiState === 'run' || y.aiState === 'wait') continue; try { await pvCall(y, { warm: true }); } catch {} } }, 400); }
async function workerJob(x) {
  const ops = await Promise.all(x.ops.map(async op => op.t === 'patch' ? { ...op, bmp: op.ib || (op.ib = await createImageBitmap(op.bmp)) } : op));
  const ok = [!!x.ai?.seg, !!x.ai?.matte, Object.keys(x.ai?.obj || {}).join()].join();
  if (x.ai && x.aiW?.k !== ok) {
    const obj = {}; for (const [k, c] of Object.entries(x.ai.obj || {})) obj[k] = await createImageBitmap(c);
    x.aiW = { k: ok, v: { faces: x.ai.faces, seg: x.ai.seg ? await createImageBitmap(x.ai.seg) : null, matte: x.ai.matte ? await createImageBitmap(x.ai.matte) : null, obj } };
  }
  const lk = Object.keys(x.lmask || {}).join() + ':' + Object.values(x.lmask || {}).map(c => c.width).join();
  if (x.lmask && x.lmaskW?.k !== lk) { const v = {}; for (const [k, c] of Object.entries(x.lmask)) v[k] = await createImageBitmap(c); x.lmaskW = { k: lk, v }; }
  return { iid: x.iid ??= ++iidSeq, file: x.file, ops, opsKey: x.ops.length + ':' + (x.opsVer || 0), max: FULLMAX, ai: x.aiW?.v || null, p: x.params, env: { bgImg, cubes, lmasks: x.lmaskW?.v } };
}
let hiBusy = false, hiAgain = false;
async function renderHi() {
  const x = im(); if (!x || showOrig || split) return;
  if (zoom * devicePixelRatio <= 1.05 || x.fw / cv.width <= 1.01) { $('hi').style.display = 'none'; return; }
  const x0 = Math.max(0, -panX / zoom), y0 = Math.max(0, -panY / zoom), x1 = Math.min(cv.width, (vp.clientWidth - panX) / zoom), y1 = Math.min(cv.height, (vp.clientHeight - panY) / zoom);
  if (x1 - x0 < 4 || y1 - y0 < 4) return;
  if (hiBusy) { hiAgain = true; return; } // đang vẽ dở → vẽ lại 1 lần nữa khi xong (bỏ qua các yêu cầu cũ)
  hiBusy = true; const tok = ++hiToken; status('Đang vẽ nét gốc…');
  try {
    const r = await rw.call({ type: 'hi', ...(await workerJob(x)), prevW: cv.width, dpp: zoom * devicePixelRatio, n: [x0 / cv.width, y0 / cv.height, x1 / cv.width, y1 / cv.height] });
    if (tok === hiToken && x === im() && !showOrig && !split) {
      const hc = $('hi'); hc.width = r.bmp.width; hc.height = r.bmp.height; hc.getContext('2d').drawImage(r.bmp, 0, 0);
      Object.assign(hc.style, { display: 'block', left: r.rect[0] * cv.width + 'px', top: r.rect[1] * cv.height + 'px', width: (r.rect[2] - r.rect[0]) * cv.width + 'px', height: (r.rect[3] - r.rect[1]) * cv.height + 'px' });
    }
    r.bmp.close();
  } catch (err) { if (err.message !== 'empty') console.error(err); }
  hiBusy = false; status('');
  if (hiAgain) { hiAgain = false; renderHi(); }
}

// ================= Vẽ bản xem trước =================
let raf = 0, histT = 0;
let imgDirty = true;
const req = () => { imgDirty = true; if (!raf) raf = requestAnimationFrame(draw); }; // ảnh thay đổi → vẽ lại cả ảnh
const reqOv = () => { if (!raf) raf = requestAnimationFrame(draw); }; // chỉ vẽ lại lớp phủ (đường chọn, điểm neo…) — rất nhẹ
function draftOf(x) {
  if (x.draft) return x.draft;
  const c = Object.assign(document.createElement('canvas'), { width: x.prev.width, height: x.prev.height }); c.getContext('2d').putImageData(x.prev, 0, 0);
  const w = Math.round(x.prev.width / 2), h = Math.round(x.prev.height / 2), d = Object.assign(document.createElement('canvas'), { width: w, height: h }), dx = d.getContext('2d', { willReadFrequently: true });
  dx.imageSmoothingQuality = 'high'; dx.drawImage(c, 0, 0, w, h);
  return x.draft = { img: dx.getImageData(0, 0, w, h), cache: {}, canvas: d };
}
function draw() {
  raf = 0; const x = im(); if (!x) return;
  if (!x.prev) { rebuildPrev(x); imgDirty = true; }
  if (!imgDirty) {}
  else if ((imgDirty = false), showOrig) { ctx.putImageData(x.orig, 0, 0); $('hi').style.display = 'none'; }
  else if (pw) prevRender(x, performance.now() - lastInput < 200); // vẽ ở luồng riêng → giao diện luôn mượt
  else if (performance.now() - lastInput < 200) {
    const d = draftOf(x), o = E.render(d.img, x.ai, x.params, { ...env(), fast: true }, d.cache);
    d.canvas.getContext('2d').putImageData(o, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(d.canvas, 0, 0, cv.width, cv.height);
  } else {
    const o = E.render(x.prev, x.ai, x.params, env(), x.cache); ctx.putImageData(o, 0, 0);
    if (split) { const w = Math.round(cv.width * splitX); if (w > 0) ctx.putImageData(x.orig, 0, 0, 0, 0, w, cv.height); }
    clearTimeout(histT); histT = setTimeout(() => { hist = E.histogram(o); drawCurve(); }, 150);
    scheduleHi();
  }
  if (lastInput && performance.now() - lastInput < 200) imgDirty = true; // bản nháp → sẽ vẽ lại nét khi dừng tay
  $('handle').style.display = split && !showOrig ? 'block' : 'none'; $('handle').style.left = splitX * 100 + '%';
  octx.clearRect(0, 0, ov.width, ov.height);
  if (isMask() && !showOrig) {
    const A = E.personAlpha(x.prev, x.ai, x.params, x.cache);
    if (A) { if (A !== ovA.A || ovA.m !== viewMode) { const c = ovA.c || (ovA.c = document.createElement('canvas')); c.width = ov.width; c.height = ov.height; const g = c.getContext('2d'), id = g.createImageData(c.width, c.height), D = id.data, W = c.width;
      for (let j = 0; j < A.length; j++) { const o = j * 4, a = A[j], na = 255 - a;
        if (viewMode === 'mask') { D[o] = D[o + 1] = D[o + 2] = a; D[o + 3] = 255; }
        else if (viewMode === 'black') { D[o + 3] = na; }
        else if (viewMode === 'white') { D[o] = D[o + 1] = D[o + 2] = 255; D[o + 3] = na; }
        else if (viewMode === 'checker') { const x = j % W, y = (j / W) | 0, v = ((x >> 4) + (y >> 4)) & 1 ? 205 : 255; D[o] = D[o + 1] = D[o + 2] = v; D[o + 3] = na; }
        else { D[o] = 255; D[o + 1] = 40; D[o + 2] = 60; D[o + 3] = na * .55; } }
      g.putImageData(id, 0, 0); ovA.A = A; ovA.m = viewMode; } octx.drawImage(ovA.c, 0, 0); }
    if (mstroke?.poly) { octx.save(); octx.lineWidth = Math.max(1.5, ov.width / 800); octx.setLineDash([8, 6]); octx.strokeStyle = mstroke.m === 'sub' ? '#ff3b5c' : mstroke.m === 'glass' ? '#c9a6ff' : mstroke.m === 'gen' ? '#ffcc33' : '#3ddc84'; octx.fillStyle = octx.strokeStyle + '33'; octx.beginPath(); mstroke.pts.forEach(([a, b], i) => i ? octx.lineTo(a * ov.width, b * ov.height) : octx.moveTo(a * ov.width, b * ov.height)); octx.closePath(); octx.fill(); octx.stroke(); octx.restore(); }
    else if (mstroke) { octx.save(); octx.strokeStyle = mstroke.m === 'add' ? '#3ddc84' : mstroke.m === 'refine' ? '#4fb3ff' : mstroke.m === 'glass' ? '#c9a6ff' : '#ff3b5c'; octx.globalAlpha = .5; octx.lineCap = octx.lineJoin = 'round'; octx.lineWidth = mstroke.r * 2 * Math.max(ov.width, ov.height); octx.beginPath(); mstroke.pts.forEach(([a, b], i) => i ? octx.lineTo(a * ov.width, b * ov.height) : octx.moveTo(a * ov.width, b * ov.height)); if (mstroke.pts.length === 1) octx.lineTo(mstroke.pts[0][0] * ov.width + .1, mstroke.pts[0][1] * ov.height); octx.stroke(); octx.restore(); }
  }
  drawPen();
  if (hover.c && tool === 'subject' && !showOrig) octx.drawImage(hover.c, 0, 0, ov.width, ov.height);
  if (erase || aiBusy) { const st = erase || lastErase; if (st) { octx.save(); octx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim(); octx.globalAlpha = .45; octx.lineCap = octx.lineJoin = 'round'; octx.lineWidth = st.r * 2 * Math.max(ov.width, ov.height); octx.beginPath(); st.pts.forEach(([a, b], i) => i ? octx.lineTo(a * ov.width, b * ov.height) : octx.moveTo(a * ov.width, b * ov.height)); if (st.pts.length === 1) octx.lineTo(st.pts[0][0] * ov.width + .1, st.pts[0][1] * ov.height); octx.stroke(); octx.restore(); } }
  if (x.ai?.faces?.length && $('p-portrait').classList.contains('on') && !showOrig) {
    const acc = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#3b82f6', lw = Math.max(1.5, ov.width / 700);
    x.ai.faces.forEach((f, i) => { const [a, b, c, d] = faceBox(f), m = (c - a) * .08; if (selFace >= 0 && i !== selFace && x.ai.faces.length > 1) octx.globalAlpha = .35; octx.strokeStyle = acc; octx.lineWidth = i === selFace ? lw * 2 : lw; octx.setLineDash(i === selFace ? [] : [lw * 4, lw * 3]);
      octx.strokeRect((a - m) * ov.width, (b - m) * ov.height, (c - a + 2 * m) * ov.width, (d - b + 2 * m) * ov.height); octx.setLineDash([]);
      const fs = Math.max(12, ov.width / 70); octx.font = `600 ${fs}px -apple-system,sans-serif`; octx.fillStyle = acc; octx.fillText(`${t('Mặt')} ${i + 1}`, (a - m) * ov.width, (b - m) * ov.height - fs * .4); octx.globalAlpha = 1; });
  }
  if (showMarks && x.ai?.faces) { octx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#3b82f6'; const r = Math.max(1.2, ov.width / 900); for (const f of x.ai.faces) for (const p of f) { octx.beginPath(); octx.arc(p.x * ov.width, p.y * ov.height, r, 0, 7); octx.fill(); } }
}

// ================= So sánh =================
const cmpOn = v => { if (showOrig === v) return; showOrig = v; $('badge').style.display = v ? 'block' : 'none'; if (!v) scheduleHi(); req(); };
const cmp = $('cmp'); cmp.addEventListener('pointerdown', () => cmpOn(true)); for (const ev of ['pointerup', 'pointerleave']) cmp.addEventListener(ev, () => cmpOn(false));
$('split').onclick = () => { split = !split; $('split').setAttribute('aria-pressed', split); invalidateHi(); req(); };
$('marks').onclick = () => { showMarks = !showMarks; $('marks').setAttribute('aria-pressed', showMarks); req(); };
$('handle').addEventListener('pointerdown', e => { e.stopPropagation(); const h = $('handle'); h.setPointerCapture(e.pointerId); h.onpointermove = ev => { const b = cv.getBoundingClientRect(); splitX = Math.min(1, Math.max(0, (ev.clientX - b.left) / b.width)); req(); }; h.onpointerup = () => h.onpointermove = null; });

// ================= Công cụ (thanh bên trái) =================
const TOOL_NAMES = { pen: 'Pen — vẽ đường bao để tạo vùng chọn', zoom: 'Thu phóng', rect: 'Quét khung — kéo để chọn vùng', lasso: 'Quét tự do (Lasso) — vẽ vòng quanh vùng', glass: 'Vật liệu trong suốt — tô lên voan, ren, kính', refine: 'Tinh chỉnh viền — tô dọc viền tóc', subject: 'AI chọn vật thể — bấm: thêm · ⌥ bấm: bỏ · ⇧ bấm: chỉ giữ', maskadd: 'Thêm vùng người', masksub: 'Bớt vùng nền', heal: 'Xóa mụn thủ công', erase: 'Generative Fill — tô lên chỗ cần sửa', push: 'Đẩy dáng', bulge: 'Phóng to vùng' };
const isMask = () => tool === 'pen' || tool === 'maskadd' || tool === 'masksub' || tool === 'refine' || tool === 'rect' || tool === 'lasso' || tool === 'glass' || tool === 'subject' || maskView;
let maskView = false, lastMouse = null; vp.addEventListener('pointermove', e => lastMouse = e, true);
function setTool(m) { if (m !== 'pen' && pen.pts.length) { pen.pts = []; pen.hover = null; } tool = m; vp.classList.toggle('ztool', m === 'zoom'); document.querySelectorAll('#rail button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); document.querySelectorAll('.tbtn').forEach(b => b.classList.toggle('on', b.dataset.m === m)); optsBar();
  req(); vp.style.cursor = m === 'move' ? 'grab' : 'none'; if (m === 'move') $('cursor').style.display = 'none'; }
document.querySelectorAll('#rail button').forEach(b => b.onclick = () => setTool(b.dataset.m));
const applyOp = E.applyOp;
const rel = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
const brushR = () => .002 * Math.pow(125, +$('bsize').value / 100) * (tool === 'heal' ? .6 : 1);
const strength = () => +$('bstr').value / 100;
let drag = null, spaceDown = false;
function addOp(op, live) { const x = im(); x.ops.push(op); x.opsVer = (x.opsVer || 0) + 1; applyOp(x.prev, op); x.draft = null; x.hiCanvas = null; invalidateHi(); if (!live) x.cache.dirty = true; req(); }
vp.addEventListener('pointerdown', e => {
  if (!im() || e.target === $('handle')) return; vp.setPointerCapture(e.pointerId);
  if (tool === 'zoom' || (spaceDown && (e.metaKey || e.altKey))) { const b = vp.getBoundingClientRect(); zoomAt(zoom * (e.altKey ? 1 / 1.6 : 1.6), e.clientX - b.left, e.clientY - b.top); return; }
  if (e.ctrlKey && e.altKey && !['move', 'subject', 'rect', 'lasso', 'zoom'].includes(tool)) { drag = { resize: 1, sx: e.clientX, sy: e.clientY, s0: +$('bsize').value, h0: +$('bstr').value }; return; }
  if (tool === 'move' || spaceDown || e.button === 1) { drag = { pan: 1, sx: e.clientX, sy: e.clientY, px: panX, py: panY }; vp.style.cursor = 'grabbing'; return; }
  const [x, y] = rel(e); if (x < 0 || y < 0 || x > 1 || y > 1) return;
  if (tool === 'subject') { aiPick(e, x, y); return; }
  if (tool === 'pen') { penDown(e, x, y); return; }
  if (tool === 'rect' || tool === 'lasso') { if (selMode !== 'gen' && !e.altKey && !im().ai?.seg && !im().ai?.matte) return toast('AI chưa tách xong nền ảnh này'); const m = e.altKey ? 'sub' : selMode; mstroke = { m, poly: true, kind: tool, pts: [[x, y]], r: .004, soft: 0, smart: $('msmart').checked && m !== 'glass', ...(m === 'glass' ? { color: hexRGB($('gcolor').value) } : {}) }; req(); return; }
  if (tool === 'glass') { if (!im().ai?.seg && !im().ai?.matte) return toast('AI chưa tách xong nền ảnh này'); mstroke = { m: 'glass', pts: [[x, y]], r: brushR(), soft: +$('bstr').value / 100 * .8, color: hexRGB($('gcolor').value) }; req(); return; }
  if (tool === 'maskadd' || tool === 'masksub' || tool === 'refine') { if (!im().ai?.seg && !im().ai?.matte) return toast('AI chưa tách xong nền ảnh này'); mstroke = { m: tool === 'refine' ? 'refine' : (tool === 'maskadd') !== e.altKey ? 'add' : 'sub', pts: [[x, y]], r: brushR(), soft: +$('bstr').value / 100 * .8, smart: $('msmart').checked }; req(); return; }
  if (tool === 'erase') { if (aiBusy) return toast('AI đang xử lý, chờ chút…'); erase = { pts: [[x, y]], r: brushR() }; req(); return; }
  const g = ++group, s = strength();
  if (tool === 'heal') { addOp({ t: 'heal', x, y, r: brushR(), s, g }); commit(); }
  else if (tool === 'bulge') { addOp({ t: 'bulge', x, y, r: brushR(), s, g }); commit(); }
  else drag = { x, y, g };
});
const hover = { c: null, busy: false, next: null, key: '' };
async function hoverAsk(x, nx, ny) {
  if (hover.busy) { hover.next = [x, nx, ny]; return; } hover.busy = true;
  try {
    if (x.samReady && tool === 'subject') {
      const m = await samAsk(x, [[nx, ny, 1]], null, 640);
      if (tool === 'subject' && x === im()) { const c = hover.c?.width === m.w && hover.c?.height === m.h ? hover.c : Object.assign(document.createElement('canvas'), { width: m.w, height: m.h }), g = c.getContext('2d'), id = g.createImageData(m.w, m.h), D = id.data;
        for (let j = 0; j < m.prob.length; j++) { const a = m.prob[j]; if (a < .5) continue; const o = j * 4; D[o] = 60; D[o + 1] = 150; D[o + 2] = 255; D[o + 3] = 120; }
        g.putImageData(id, 0, 0); hover.c = c; reqOv(); }
    }
  } catch {}
  hover.busy = false; if (hover.next) { const n = hover.next; hover.next = null; hoverAsk(...n); }
}
vp.addEventListener('pointermove', e => {
  cursor(e);
  if (tool === 'subject' && !e.buttons && im()?.samReady && !picking) { const [nx, ny] = rel(e); if (nx >= 0 && ny >= 0 && nx <= 1 && ny <= 1) hoverAsk(im(), nx, ny); else if (hover.c) { hover.c = null; reqOv(); } }
  if (tool === 'pen' && pen.pts.length) { const [x, y] = rel(e); if (pen.drag) penMoveDrag(e, x, y); else { pen.hover = [x, y]; reqOv(); } return; }
  if (mstroke?.kind === 'rect') { const [x, y] = rel(e), a = mstroke.pts[0]; mstroke.pts = [a, [x, a[1]], [x, y], [a[0], y]]; reqOv(); return; }
  if (mstroke) { const [x, y] = rel(e), l = mstroke.pts.at(-1); if (Math.hypot((x - l[0]) * cv.width, (y - l[1]) * cv.height) > 2 / zoom) { mstroke.pts.push([x, y]); reqOv(); } return; }
  if (erase) { const [x, y] = rel(e), l = erase.pts.at(-1); if (Math.hypot((x - l[0]) * cv.width, (y - l[1]) * cv.height) > 2 / zoom) { erase.pts.push([x, y]); reqOv(); } return; }
  if (!drag) return;
  if (drag.resize) { const sz = $('bsize'), hd = $('bstr'); sz.value = Math.max(0, Math.min(100, drag.s0 + (e.clientX - drag.sx) / 4)); hd.value = Math.max(5, Math.min(100, drag.h0 - (e.clientY - drag.sy) / 3)); sz.dispatchEvent(new Event('input', { bubbles: true })); hd.dispatchEvent(new Event('input', { bubbles: true })); cursor({ clientX: drag.sx, clientY: drag.sy }); return; }
  if (drag.pan) { panX = drag.px + e.clientX - drag.sx; panY = drag.py + e.clientY - drag.sy; fitted = false; applyView(); return; }
  const [x, y] = rel(e), mx = x - drag.x, my = y - drag.y; if (Math.hypot(mx * cv.width, my * cv.height) < 1.5 / zoom) return;
  addOp({ t: 'push', x: drag.x, y: drag.y, r: brushR(), mx, my, s: strength(), g: drag.g }, true); drag.x = x; drag.y = y; drag.moved = true;
});
const endDrag = () => { if (pen.drag) { pen.drag = null; reqOv(); return; } if (drag?.resize) { drag = null; return; } if (mstroke) { const x = im(), st = mstroke; mstroke = null; if (st.poly && st.pts.length < 3) { reqOv(); return; } delete st.kind; if (x && useSam(st)) { samRegion(x, st); reqOv(); return; } if (st.m === 'gen') { genPoly(st.pts); reqOv(); return; } if (x) { x.params.mask = [...(x.params.mask || []), st]; commit(); invalidateHi(); x.draft = null; req(); } return; } if (erase) { const st = erase; erase = null; eraseStroke(st); return; } if (!drag) return; if (drag.pan) { vp.style.cursor = tool === 'move' ? 'grab' : 'none'; scheduleHi(); } if (drag.moved && im()) { im().cache.dirty = true; commit(); req(); } drag = null; };
const faceBox = f => { let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } return [a, b, c, d]; };
function pickFace(e) {
  const x = im(); if (!x?.ai?.faces?.length) return; const [px, py] = rel(e);
  const i = x.ai.faces.findIndex(f => { const [a, b, c, d] = faceBox(f), m = (c - a) * .15; return px > a - m && px < c + m && py > b - m && py < d + m; });
  if (i < 0) return;
  document.querySelector('.tabs [data-t=portrait]').click(); selFace = i; $('s-face').classList.remove('closed'); loadParams(); req();
  $('s-face').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); toast(`Đang chỉnh riêng Mặt ${i + 1}`);
}
vp.addEventListener('pointerup', e => { if (drag?.pan && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4 && !spaceDown) pickFace(e); endDrag(); }); vp.addEventListener('pointercancel', endDrag);
vp.addEventListener('pointerleave', () => { $('cursor').style.display = 'none'; if (hover.c) { hover.c = null; hover.next = null; reqOv(); } });
vp.addEventListener('dblclick', e => { if (tool !== 'move' || !im()) return; const b = vp.getBoundingClientRect(); fitted ? zoomAt(im().fw / cv.width, e.clientX - b.left, e.clientY - b.top) : fit(); });
const POINT_TOOLS = ['subject', 'rect', 'lasso', 'pen'], mods = { alt: false, shift: false };
// dấu hiện trong con trỏ: + thêm vùng · − bớt vùng · ◐ vật liệu trong suốt · ◎ chỉ giữ (giống Photoshop)
function signFor(alt, sh) {
  if (tool === 'maskadd') return alt ? '−' : '+';
  if (tool === 'masksub') return alt ? '+' : '−';
  if (tool === 'subject') return alt ? '−' : sh ? '◎' : '+';
  if (tool === 'pen' && lastMouse && pen.pts.length) { const h = penHit(lastMouse); if (h) return h.kind !== 'anchor' ? (alt ? '⌃' : '•') : h.i === 0 && pen.pts.length >= 3 && !alt ? '○' : alt ? '⌃' : '↔'; }
  if (tool === 'rect' || tool === 'lasso' || tool === 'pen') { const m = alt ? 'sub' : sh ? 'add' : selMode; return m === 'sub' ? '−' : m === 'glass' ? '◐' : m === 'gen' ? '✦' : '+'; }
  if (tool === 'glass') return '◐';
  if (tool === 'erase') return '✦';
  return '';
}
function cursor(e) {
  const c = $('cursor'); if (!im() || spaceDown || tool === 'move' || tool === 'zoom' || drag?.pan) { c.style.display = 'none'; return; }
  const b = cv.getBoundingClientRect(), vb = vp.getBoundingClientRect(), pt = POINT_TOOLS.includes(tool);
  const d = pt ? 28 : Math.max(6, brushR() * (tool === 'heal' ? 1.2 : 2) * Math.max(b.width, b.height));
  c.className = pt ? 'pt' : ''; c.dataset.sign = signFor(e.altKey ?? mods.alt, e.shiftKey ?? mods.shift);
  Object.assign(c.style, { display: 'block', width: d + 'px', height: d + 'px', left: e.clientX - vb.left + 'px', top: e.clientY - vb.top + 'px' });
}
// nhấn / nhả ⌥ ⇧ là đổi dấu ngay, không cần di chuột
for (const ev of ['keydown', 'keyup']) addEventListener(ev, e => { if (e.key === 'Alt' || e.key === 'Shift') { mods.alt = e.altKey; mods.shift = e.shiftKey; if (lastMouse) cursor({ clientX: lastMouse.clientX, clientY: lastMouse.clientY, altKey: mods.alt, shiftKey: mods.shift }); } }, true);
addEventListener('blur', () => { mods.alt = mods.shift = false; });

// ================= Xuất ảnh =================
const dlg = $('exp'); let ex = { which: 'cur', fmt: 'jpg', size: 0 }, lastPath = null, running = false;
const segPick = (id, key) => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => { if (running) return; ex[key] = b.dataset.v; document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); expUI(); });
segPick('e-which', 'which'); segPick('e-fmt', 'fmt'); segPick('e-size', 'size');
const expList = () => ex.which === 'cur' ? [im()] : ex.which === 'all' ? images : images.filter(x => x.sel);
function expUI() {
  $('e-n').textContent = images.filter(x => x.sel).length; $('e-qrow').style.display = ex.fmt === 'jpg' ? '' : 'none';
  const tr = expList().some(x => x.params.bgmode === 'transparent');
  $('e-note').textContent = ex.fmt === 'pngcut' ? 'PNG nền trong suốt: AI tách người khỏi nền, viền tóc trong suốt từng điểm ảnh, đã khử màu nền cũ, kèm các nét sửa vùng của anh. Tên tệp đuôi “-tachnen.png”.'
    : (tr ? 'Ảnh xóa nền luôn xuất PNG để giữ nền trong suốt. ' : '') + 'Ảnh xuất ra mang đuôi “-mira”, không ghi đè ảnh gốc.';
  $('e-go').disabled = !expList().length;
  const dir = store.get('mira.outdir', ''); $('e-dir').textContent = dir ? dir.split('/').slice(-2).join('/') : 'chưa có'; $('e-same').disabled = !dir;
  if (!$('e-suffix').dataset.touched) $('e-suffix').value = ex.fmt === 'pngcut' ? '-tachnen' : '-mira';
}
$('e-suffix').oninput = () => $('e-suffix').dataset.touched = 1;
function openExport(fmt) { if (!im()) return; if (fmt) { ex.fmt = fmt; document.querySelectorAll('#e-fmt button').forEach(b => b.classList.toggle('on', b.dataset.v === fmt)); } expUI(); $('e-msg').textContent = ''; $('e-prog').hidden = true; $('e-open').hidden = true; dlg.showModal(); }
$('export').onclick = () => openExport();
$('e-open').onclick = () => lastPath && window.native?.reveal(lastPath);
let stopExport = false;
$('e-cancel').onclick = () => { if (running) { stopExport = true; $('e-cancel').textContent = 'Đang dừng…'; } else dlg.close(); };
$('e-go').onclick = async () => {
  const list = expList(); if (!list.length) return;
  let dir = store.get('mira.outdir', '');
  if (!window.native) dir = 'browser'; else if (!($('e-same').checked && dir)) { dir = await window.native.pickDir(dir || undefined); if (!dir) return; store.set('mira.outdir', dir); }
  running = true; stopExport = false; $('e-go').disabled = true; $('e-cancel').textContent = 'Dừng'; $('e-prog').hidden = false; $('e-open').hidden = true;
  let ok = 0, done = 0; const t0 = performance.now(), cut = ex.fmt === 'pngcut', suf = ($('e-suffix').value || (cut ? '-tachnen' : '-mira')).replace(/[\\/:*?"<>|]/g, '_');
  for (let n = 0; n < list.length && !stopExport; n++) {
    const x = list[n], per = done ? (performance.now() - t0) / done : 0, left = per ? Math.round(per * (list.length - n) / 1000) : 0;
    $('e-msg').textContent = `Đang xử lý ${n + 1}/${list.length}: ${x.name}` + (left ? ` · còn khoảng ${left >= 60 ? Math.floor(left / 60) + ' phút ' : ''}${left % 60} giây` : '');
    $('e-bar').style.width = (n / list.length * 100) + '%';
    try {
      const ai = await analyzeImg(x), pp = cut ? { ...x.params, bgmode: 'transparent' } : x.params;
      if (cut && !ai?.seg && !ai?.matte) throw new Error('AI chưa tách được nền ảnh này');
      const png = ex.fmt !== 'jpg' || pp.bgmode === 'transparent', job = await workerJob(x);
      const r = await rw.call({ ...job, type: 'export', p: pp, max: +ex.size || FULLMAX, mime: png ? 'image/png' : 'image/jpeg', quality: +$('eq').value / 100 });
      const name = x.name.replace(/\.[^.]+$/, '') + suf + (png ? '.png' : '.jpg');
      if (window.native) lastPath = await window.native.writeFile(dir, name, r.buf);
      else { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.buf])), download: name }); a.click(); }
      ok++;
    } catch (err) { console.error(err); toast('Lỗi khi xuất ' + x.name + ': ' + err.message); }
    done++;
  }
  const secs = Math.round((performance.now() - t0) / 1000);
  $('e-bar').style.width = '100%'; $('e-msg').textContent = (stopExport ? `Đã dừng · ` : '') + `Đã xuất ${ok}/${list.length} ảnh trong ${secs >= 60 ? Math.floor(secs / 60) + ' phút ' : ''}${secs % 60} giây.`;
  running = false; $('e-go').disabled = false; $('e-cancel').textContent = 'Đóng'; $('e-open').hidden = !lastPath;
};

// ================= Phím tắt =================
// ================= Bấm vào số để gõ giá trị =================
document.addEventListener('click', e => {
  const o = e.target.closest('.row output'); if (!o) return; const r = o.closest('.row').querySelector('input[type=range]'); if (!r) return;
  const inp = Object.assign(document.createElement('input'), { type: 'number', value: r.value, min: r.min, max: r.max, className: 'numedit' });
  o.replaceWith(inp); inp.focus(); inp.select();
  const done = ok => { if (ok) { r.value = Math.max(+r.min, Math.min(+r.max, +inp.value || 0)); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); } inp.replaceWith(o); o.textContent = r.value; };
  inp.onkeydown = ev => { if (ev.key === 'Enter') done(true); else if (ev.key === 'Escape') done(false); ev.stopPropagation(); };
  inp.onblur = () => inp.isConnected && done(true);
});

// ================= Phím tắt (theo Photoshop) =================
const openSec = (tab, sec) => { document.querySelector(`.tabs [data-t=${tab}]`).click(); if (sec) { const el = $('s-' + sec); el.classList.remove('closed'); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } };
const nudge = (id, d) => { const el = $(id); el.value = Math.max(+el.min, Math.min(+el.max, +el.value + d)); el.dispatchEvent(new Event('input', { bubbles: true })); cursorRefresh(); };

const cursorRefresh = () => { if (lastMouse) cursor({ clientX: lastMouse.clientX, clientY: lastMouse.clientY, altKey: mods.alt, shiftKey: mods.shift }); };
addEventListener('keydown', e => {
  const tg = e.target, typing = tg.tagName === 'INPUT' && !['range', 'checkbox'].includes(tg.type);
  if (typing || dlg.open || $('keys').open) { if (e.key === 'Escape' && $('keys').open) $('keys').close(); return; }
  const m = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), code = e.code;
  const hit = (cond, fn) => { if (!cond) return false; e.preventDefault(); fn(); return true; };
  // ⌘ + phím
  if (m) {
    hit(e.key === 'Enter' && tool === 'pen', () => penMake(e.altKey ? 'sub' : null)) ||
    hit(code === 'KeyZ' && e.altKey && !e.shiftKey, () => { const x = im(); if (!x) return; x.hi === x.hist.length - 1 ? undo() : redo(); }) || hit(code === 'KeyZ' && !e.shiftKey && !e.altKey, undo) || hit(code === 'KeyZ' && e.shiftKey, redo) ||
    hit(code === 'KeyF' && e.shiftKey, () => $('auto').click()) ||
    hit(k === 'o', pickImages) || hit((k === 's' && e.shiftKey) || k === 'e' || (code === 'KeyW' && e.altKey && e.shiftKey), () => openExport()) ||
    hit(k === '=' || k === '+', () => $('zin').click()) || hit(k === '-', () => $('zout').click()) || hit(k === '0', fit) || hit(k === '1', to100) ||
    hit(k === 'm', () => openSec('color', 'curves')) || hit(k === 'u' && !e.shiftKey, () => openSec('color', 'hsl')) || hit(k === 'l', () => openSec('color', 'basic')) || hit(k === 'b', () => openSec('color', 'grade')) ||
    hit(k === 'a' && e.shiftKey, () => openSec('color')) || hit(code === 'KeyX' && e.shiftKey, () => setTool('push')) || hit(k === '/', () => $('keys').showModal()) ||
    hit(k === 'j' && e.shiftKey, () => $('aiacne').click()) || hit(k === 'j' && !e.shiftKey, layerViaCopy) || hit(k === 'd', () => { const x = im(); if (x?.params.mask?.length) $('mclear').click(); });
    return;
  }
  if (tool === 'pen' && pen.pts.length) { if (e.key === 'Enter') { e.preventDefault(); return penMake(e.altKey ? 'sub' : null); } if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); pen.pts.pop(); return req(); } if (e.key === 'Escape') { pen.pts = []; pen.hover = null; return req(); } }
  if (e.key === ' ' && !e.repeat) { e.preventDefault(); spaceDown = true; vp.style.cursor = 'grab'; $('cursor').style.display = 'none'; return; }
  if (e.key === '\\' && !e.repeat) return cmpOn(true);
  if (e.key === '?') return $('keys').showModal();
  if (e.key === 'Tab') { e.preventDefault(); document.body.classList.toggle('nopanel'); setTimeout(() => fitted ? fit() : scheduleHi(), 50); return; }
  if (k === '[' || k === ']') { e.preventDefault(); return e.shiftKey ? nudge('bstr', k === ']' ? 10 : -10) : nudge('bsize', k === ']' ? 4 : -4); }
  if (code === 'BracketLeft' || code === 'BracketRight') { e.preventDefault(); return e.shiftKey ? nudge('bstr', code === 'BracketRight' ? 10 : -10) : nudge('bsize', code === 'BracketRight' ? 4 : -4); }
  const tools = { p: 'pen', z: 'zoom', v: 'move', h: 'move', j: e.shiftKey ? 'erase' : 'heal', e: 'erase', w: 'maskadd', b: 'bulge', a: 'subject', r: 'refine', m: 'rect', l: 'lasso', t: 'glass' };
  if (tools[k]) { setTool(tools[k]); toast(TOOL_NAMES[tools[k]] || 'Di chuyển ảnh'); return; }
  if (k === 'x' && (tool === 'maskadd' || tool === 'masksub')) return setTool(tool === 'maskadd' ? 'masksub' : 'maskadd');
  if (k === 'q') { maskView = !maskView; $('vshow').checked = maskView; toast(maskView ? 'Đang hiện lớp đỏ vùng nền (Q để tắt)' : 'Đã tắt lớp đỏ'); return req(); }
  if (k === 'f') { document.body.classList.toggle('nopanel'); setTimeout(() => fitted ? fit() : scheduleHi(), 50); return; }
  if (k === 'escape') { setTool('move'); selFace = -1; loadParams(); return req(); }
  if (k === '=' || k === '+') return $('zin').click(); if (k === '-') return $('zout').click(); if (k === '0') return fit(); if (k === '1') return to100();
  if (tg.type !== 'range' && (e.key === 'ArrowRight' || e.key === 'ArrowDown') && cur < images.length - 1) return select(cur + 1);
  if (tg.type !== 'range' && (e.key === 'ArrowLeft' || e.key === 'ArrowUp') && cur > 0) return select(cur - 1);
  if (tg.type !== 'range' && /^[1-9]$/.test(e.key) && e.altKey) { const i = +e.key - 1; if (im()?.ai?.faces?.[i]) { selFace = i; openSec('portrait', 'face'); loadParams(); req(); } }
});
// Bảng tra phím tắt
const KEYS = [
  ['Công cụ', [['V / H', 'Di chuyển ảnh (giữ Space để kéo tạm)'], ['J', 'Xóa mụn thủ công (Spot Healing)'], ['⇧J  hoặc  E', 'AI xóa (Remove Tool) — tô lên chỗ cần xóa'], ['W', 'Chọn nhanh — thêm vùng người (Quick Selection)'], ['R', 'Tinh chỉnh viền tóc (Refine Edge Brush)'], ['P', 'Pen — đường bao chính xác, bấm + kéo tạo đường cong'], ['Enter  /  ⌘Enter', 'Biến đường Pen thành vùng chọn'], ['M', 'Quét khung chữ nhật (Rectangular Marquee)'], ['L', 'Quét tự do (Lasso)'], ['T', 'Vật liệu trong suốt (voan, ren, kính)'], ['⌥ khi tô  /  X', 'Đổi Thêm ↔ Bớt vùng'], ['A', 'Chọn chủ thể — bấm để giữ / bỏ (Object Selection)'], ['⇧⌘X', 'Đẩy dáng (Liquify)'], ['B', 'Phóng to vùng (Bloat)'], ['[  ]', 'Thu nhỏ / phóng to cọ'], ['⇧[  ⇧]', 'Giảm / tăng độ mềm, cường độ cọ'], ['Q', 'Bật/tắt lớp đỏ vùng nền (Quick Mask)'], ['Z', 'Thu phóng — bấm phóng to, ⌥ bấm thu nhỏ'], ['⌃⌥ + kéo', 'Đổi cỡ cọ (ngang) và độ mềm (dọc)'], ['Esc', 'Về công cụ Di chuyển, bỏ chọn khuôn mặt']]],
  ['Xem ảnh', [['⌘0  /  0', 'Vừa khung'], ['⌘1  /  1', 'Xem 100%'], ['⌘+  ⌘−', 'Phóng to / thu nhỏ'], ['Chụm 2 ngón, ⌥ + lăn, ⌘ + lăn', 'Phóng to tại chỗ con trỏ'], ['⌘Space / ⌥Space + bấm', 'Phóng to / thu nhỏ'], ['\\ (giữ)', 'Xem ảnh gốc'], ['Tab  /  F', 'Ẩn / hiện các bảng (chế độ màn hình)'], ['← →', 'Ảnh trước / ảnh sau'], ['⌥1…⌥9', 'Chọn khuôn mặt số 1…9']]],
  ['Chỉnh sửa', [['⌘Z', 'Hoàn tác'], ['⇧⌘Z', 'Làm lại'], ['⌥⌘Z', 'Bật/tắt bước cuối'], ['⇧⌘F', 'Tự động làm đẹp'], ['⌘J', 'Tách vùng chọn thành lớp mới (Layer via Copy)'], ['⇧⌘J', 'AI xóa mụn cao cấp'], ['⌘M', 'Đường cong (Curves)'], ['⌘U', 'HSL / Hue-Saturation'], ['⌘L', 'Ánh sáng (Levels)'], ['⌘B', 'Tách tông (Color Balance)'], ['⇧⌘A', 'Bảng màu (Camera Raw)'], ['⌘D', 'Xóa hết nét sửa vùng (Deselect)']]],
  ['Tệp', [['⌘O', 'Nhập ảnh'], ['⌘E  /  ⇧⌘S  /  ⌥⇧⌘W', 'Xuất ảnh (Export As)'], ['? hoặc ⌘/', 'Bảng phím tắt này']]]
];
$('keys').innerHTML = `<h3>Phím tắt <small>giống Photoshop</small></h3><div class="kgrid">${KEYS.map(([g, rows]) => `<div><h4>${g}</h4>${rows.map(([kk, d]) => `<div class="krow"><kbd>${kk}</kbd><span>${d}</span></div>`).join('')}</div>`).join('')}</div><div class="acts"><button onclick="this.closest('dialog').close()" class="primary">Đóng</button></div>`;
$('keybtn').onclick = () => $('keys').showModal();
addEventListener('keyup', e => { if (e.key === ' ') { cursorRefresh(); spaceDown = false; vp.style.cursor = tool === 'move' ? 'grab' : 'none'; } if (e.key === '\\') cmpOn(false); });

// ================= AI nặng: LaMa (vẽ lại vùng) & MODNet (tách nền) =================
let aiNative = false, aiBusy = false, erase = null, lastErase = null, mstroke = null; const ovA = {};
window.native?.aiAvailable?.().then(v => { aiNative = !!v; renderList(); if (!aiNative) $('aiacnehint').textContent = 'Cần bản app Mac để dùng AI xóa mụn cao cấp.'; }).catch(() => {});
const mkC = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
// mặt nạ làm mềm viền (vẽ ở bước riêng rồi mới ghép — trình duyệt bỏ qua làm mờ khi đang ghép lớp)
function soft(src, sx, sy, sw, sh, w, h, px) { const c = mkC(w, h), g = c.getContext('2d'); g.filter = `blur(${px.toFixed(1)}px)`; g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h); return c; }
// Tách nền MODNet (kích thước là bội số của 32)
function alphaMatte(orig) { const c = mkC(orig.width, orig.height), g = c.getContext('2d'), id = g.createImageData(orig.width, orig.height), D = id.data, S = orig.data; for (let i = 0; i < D.length; i += 4) { D[i] = D[i + 1] = S[i + 3]; D[i + 3] = 255; } g.putImageData(id, 0, 0); return c; }
async function matteFor(orig, seg) {
  // độ phân giải cao (cạnh ngắn ~1024) để bắt được sợi tóc nhỏ
  let k = Math.min(1, 1024 / Math.min(orig.width, orig.height)); if (Math.max(orig.width, orig.height) * k > 1600) k = 1600 / Math.max(orig.width, orig.height);
  const w = Math.max(32, Math.round(orig.width * k / 32) * 32), h = Math.max(32, Math.round(orig.height * k / 32) * 32);
  const t = mkC(orig.width, orig.height); t.getContext('2d').putImageData(orig, 0, 0);
  const c = mkC(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, w, h);
  const a = await window.native.matte(g.getImageData(0, 0, w, h).data, w, h), id = g.createImageData(w, h);
  // lấp lỗ bên trong người (quần áo tối màu…) bằng phần lõi chắc chắn của mặt nạ MediaPipe; viền vẫn theo MODNet
  let core = null;
  if (seg) { const sc = mkC(w, h), sg2 = sc.getContext('2d', { willReadFrequently: true }); sg2.filter = `blur(${Math.max(1, Math.round(Math.min(w, h) / 260))}px)`; sg2.drawImage(seg, 0, 0, w, h); core = sg2.getImageData(0, 0, w, h).data; }
  for (let i = 0; i < a.length; i++) { const c = core ? Math.max(0, Math.min(255, (core[i * 4] - 185) * 3.7)) : 0, v = Math.max(a[i], c); id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0); return c;
}
// Vẽ lại một vùng của ảnh gốc độ phân giải cao bằng LaMa.
// rect: khung vùng (điểm ảnh của ảnh gốc), maskC: canvas cùng cỡ khung, nét trắng = chỗ cần xóa. Trả về thao tác "patch" để hoàn tác / áp lại khi xuất.
// Luồng tổng hợp kết cấu (fill-worker.js — PatchMatch nhiều tầng, tự phát triển)
const fillW = (() => { const w = new Worker(new URL('./fill-worker.js', import.meta.url), { type: 'module' }), wait = new Map(); let n = 0;
  w.onmessage = ({ data }) => { if (data.progress !== undefined && !data.id) { status('Đang tạo chi tiết… ' + Math.round(data.progress * 100) + '%'); return; } const p = wait.get(data.id); if (!p) return; wait.delete(data.id); data.ok ? p.res(data) : p.rej(new Error(data.error)); };
  w.onerror = e => { for (const p of wait.values()) p.rej(new Error(e.message || 'Luồng tạo chi tiết gặp lỗi')); wait.clear(); };
  return { call: (msg, tr) => new Promise((res, rej) => { const id = ++n; wait.set(id, { res, rej }); w.postMessage({ ...msg, id }, tr); }) }; })();
async function texFill(out, full, X0, Y0, cw, ch, maskC, haveInit) {
  // giới hạn ~1,5 triệu điểm ảnh mỗi lần để nhanh; vùng nhỏ chạy đúng độ phân giải gốc
  const s = Math.min(1, Math.sqrt(1.5e6 / (cw * ch))), pw = Math.max(8, Math.round(cw * s)), ph = Math.max(8, Math.round(ch * s));
  const src = mkC(pw, ph), sg = src.getContext('2d', { willReadFrequently: true }); sg.imageSmoothingQuality = 'high'; sg.drawImage(full, X0, Y0, cw, ch, 0, 0, pw, ph);
  const ini = haveInit ? (() => { const c = mkC(pw, ph), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(out, 0, 0, pw, ph); return g.getImageData(0, 0, pw, ph).data; })() : null;
  const mc = mkC(pw, ph), mg = mc.getContext('2d', { willReadFrequently: true }); mg.filter = 'blur(1.5px)'; mg.drawImage(maskC, 0, 0, cw, ch, 0, 0, pw, ph);
  const md = mg.getImageData(0, 0, pw, ph).data, mask = new Uint8Array(pw * ph); let any = 0; for (let i = 0; i < mask.length; i++) if (md[i * 4 + 3] > 20 && md[i * 4] > 20) { mask[i] = 1; any++; }
  if (!any) return;
  const rgba = sg.getImageData(0, 0, pw, ph).data, tr = [rgba.buffer, mask.buffer]; if (ini) tr.push(ini.buffer);
  const r = await fillW.call({ rgba: rgba.buffer, w: pw, h: ph, mask: mask.buffer, init: ini ? ini.buffer : null, quality: 2 }, tr);
  const rc = mkC(pw, ph); rc.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.rgba), pw, ph), 0, 0);
  const piece = mkC(cw, ch), pg = piece.getContext('2d'); pg.imageSmoothingQuality = 'high'; pg.drawImage(rc, 0, 0, cw, ch);
  pg.globalCompositeOperation = 'destination-in'; pg.drawImage(soft(maskC, 0, 0, cw, ch, cw, ch, Math.max(1, cw / 600)), 0, 0);
  out.getContext('2d').drawImage(piece, 0, 0); status('');
}
// mode: 'auto' = LaMa dựng bố cục + tổng hợp kết cấu chi tiết · 'lama' = chỉ LaMa (nhanh) · 'patch' = chỉ tổng hợp kết cấu (Content-Aware)
// ===== AI tạo sinh giống ảnh chụp thật (Stable Diffusion Inpainting, Core ML trên GPU) =====
const gen = { ok: false, ready: false, dl: null };
window.native?.genStatus?.().then(v => { gen.ok = v.available; gen.ready = v.ready; fillModes(); }).catch(() => {});
window.native?.onGenProgress?.(d => status(d.kind === 'download' ? `Đang tải mô hình AI tạo sinh (2,1 GB, chỉ tải 1 lần)… ${Math.round(d.p * 100)}%` : `AI tạo sinh đang vẽ… ${Math.round(d.p * 100)}%`));
function fillModes() { const s = $('fillmode'); if (!s) return; if (!gen.ok) { s.querySelectorAll('option[value^=sd]').forEach(o => o.remove()); if (!s.value) s.value = 'auto'; } }
function genDownload() {
  if (gen.ready || gen.dl || !gen.ok) return gen.dl;
  toast('Lần đầu dùng: đang tải mô hình AI tạo sinh (2,1 GB). Trong lúc chờ, app dùng AI xóa thường.');
  return gen.dl = window.native.genDownload().then(() => { gen.ready = true; toast('Đã tải xong AI tạo sinh — từ giờ Generative Fill vẽ như ảnh thật'); status(''); })
    .catch(e => { toast('Tải AI tạo sinh lỗi: ' + e.message + ' — sẽ thử lại lần sau'); status(''); }).finally(() => { gen.dl = null; });
}
const toPng = c => new Promise(r => c.toBlob(b => b.arrayBuffer().then(r), 'image/png'));
// vẽ lại vùng mặt nạ bằng SD: cắt khung vuông có đủ bối cảnh quanh vật → 512×512 → AI → dán lại + bù hạt ảnh cho khớp
// Chống "bóng ma": AI đôi khi vẽ lại mờ mờ hình vật cũ (viền, mảng sẫm). Tách ảnh thành nhiều tầng chi tiết
// (nét nhỏ → mảng lớn), đo độ "gồ ghề" thật của vùng xung quanh ở từng tầng, rồi trong vùng vẽ lại chỉ cho phép
// chi tiết mạnh tối đa ngang mức đó. Nền trơn → vùng vẽ lại cũng trơn; nền có kết cấu (cỏ, vải, gỗ) → giữ kết cấu.
function blurF(src, w, h, sg) { // làm mờ Gauss gần đúng (3 lần lọc hộp), số thực
  if (sg < .5) return src.slice(); const r = Math.max(1, Math.round(Math.sqrt(12 * sg * sg / 3 + 1) / 2 - .5)), t = new Float32Array(src.length); let a = src.slice();
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let i = -r; i <= r; i++) s += a[o + Math.min(w - 1, Math.max(0, i))]; for (let x = 0; x < w; x++) { t[o + x] = s / (2 * r + 1); s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += t[Math.min(h - 1, Math.max(0, i)) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
  }
  return a;
}
function pushPull(v0, dist, S) { // điền vùng dist==0 từ các điểm đã biết (kim tự tháp đẩy–kéo)
  const pyr = [[Float32Array.from(v0, (v, i) => dist[i] ? v : 0), Float32Array.from(dist, d => d ? 1 : 0), S]];
  while (pyr.at(-1)[2] > 2) { const [v, w, s] = pyr.at(-1), h = s >> 1, v2 = new Float32Array(h * h), w2 = new Float32Array(h * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { let sv = 0, sw = 0; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = (y * 2 + dy) * s + x * 2 + dx; sv += v[k] * w[k]; sw += w[k]; } w2[y * h + x] = Math.min(1, sw); v2[y * h + x] = sw ? sv / sw : 0; }
    pyr.push([v2, w2, h]); }
  for (let L = pyr.length - 2; L >= 0; L--) { const [v, w, s] = pyr[L], [vu, , su] = pyr[L + 1]; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const k = y * s + x, fy = Math.min(su - 1, Math.max(0, (y - .5) / 2)), fx = Math.min(su - 1, Math.max(0, (x - .5) / 2)), y0 = fy | 0, x0 = fx | 0, y1 = Math.min(su - 1, y0 + 1), x1 = Math.min(su - 1, x0 + 1), ty = fy - y0, tx = fx - x0, u = (vu[y0 * su + x0] * (1 - tx) + vu[y0 * su + x1] * tx) * (1 - ty) + (vu[y1 * su + x0] * (1 - tx) + vu[y1 * su + x1] * tx) * ty; v[k] = v[k] * w[k] + u * (1 - w[k]); w[k] = 1; } }
  return pyr[0][0];
}
function matchTexture(g, O, M, k = 1.25) {
  const S = 512, n = S * S, A = g.getImageData(0, 0, S, S), D = A.data;
  // khoảng cách (điểm ảnh) từ mỗi điểm tới vùng vẽ lại → chọn "vành" xung quanh để đo kết cấu thật
  const dist = new Float32Array(n).fill(1e9); for (let i = 0; i < n; i++) if (M[i * 4] >= 128) dist[i] = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; if (x) dist[i] = Math.min(dist[i], dist[i - 1] + 1); if (y) dist[i] = Math.min(dist[i], dist[i - S] + 1); if (x && y) dist[i] = Math.min(dist[i], dist[i - S - 1] + 1.414); if (y && x < S - 1) dist[i] = Math.min(dist[i], dist[i - S + 1] + 1.414); }
  for (let y = S - 1; y >= 0; y--) for (let x = S - 1; x >= 0; x--) { const i = y * S + x; if (x < S - 1) dist[i] = Math.min(dist[i], dist[i + 1] + 1); if (y < S - 1) dist[i] = Math.min(dist[i], dist[i + S] + 1); if (x < S - 1 && y < S - 1) dist[i] = Math.min(dist[i], dist[i + S + 1] + 1.414); if (y < S - 1 && x) dist[i] = Math.min(dist[i], dist[i + S - 1] + 1.414); }
  let inside = 0; for (let i = 0; i < n; i++) inside += !dist[i]; if (!inside) return;
  const W = blurF(Float32Array.from(dist, d => d === 0 ? 1 : 0), S, S, 3); // biên mềm
  const SG = [1, 2, 4, 8, 16, 32, 64]; let prevRing = 1e9;
  for (let c = 0; c < 3; c++) {
    const C = new Float32Array(n); for (let i = 0; i < n; i++) C[i] = dist[i] ? O[i * 4 + c] : D[i * 4 + c]; // ngoài vùng = ảnh gốc, trong = AI
    const G = [C]; for (const sg of SG) G.push(blurF(C, S, S, sg));
    // tầng mảng lớn nhất: lấy theo vùng xung quanh nội suy mượt vào trong (không để AI làm lệch sáng tối cả mảng)
    const base = G[G.length - 1], res = blurF(pushPull(C, dist, S), S, S, SG.at(-1)); for (let i = 0; i < n; i++) res[i] = base[i] * (1 - W[i]) + res[i] * W[i];
    for (let L = 0; L < SG.length; L++) {
      const band = new Float32Array(n); for (let i = 0; i < n; i++) band[i] = G[L][i] - G[L + 1][i];
      const sq = new Float32Array(n); for (let i = 0; i < n; i++) sq[i] = band[i] * band[i];
      const loc = blurF(sq, S, S, 2 * SG[L] + 2);
      // mức kết cấu "thường gặp" quanh vùng (trung vị, không bị một mép vật sắc nét gần đó làm sai lệch)
      const lo = Math.min(6 * SG[L] + 4, 150), hi = lo + 40, rv = []; for (let i = 0; i < n; i += 3) if (dist[i] > lo && dist[i] < hi) rv.push(Math.abs(band[i]));
      rv.sort((p, q) => p - q); const ring = rv.length > 50 ? rv[(rv.length * .6) | 0] * 1.5 : prevRing; prevRing = ring;
      for (let i = 0; i < n; i++) { let v = band[i]; if (W[i] > .001) { const gain = Math.min(1, ((k * ring + .15) / (Math.sqrt(Math.max(0, loc[i])) + 1e-3)) ** 2); v *= 1 - W[i] + W[i] * gain; } res[i] += v; }
    }
    for (let i = 0; i < n; i++) if (W[i] > .001) D[i * 4 + c] = res[i];
  }
  g.putImageData(A, 0, 0);
}
// Xóa "bóng ma" cho kết quả xóa vật thể (LaMa / kết cấu): đo & sửa ở cỡ 512, rồi cộng phần chênh lệch lên ảnh cỡ thật
function deghost(out, full, X0, Y0, cw, ch, maskC) {
  const o5 = mkC(512, 512), og = o5.getContext('2d', { willReadFrequently: true }); og.imageSmoothingQuality = 'high'; og.drawImage(full, X0, Y0, cw, ch, 0, 0, 512, 512);
  const r5 = mkC(512, 512), rg = r5.getContext('2d', { willReadFrequently: true }); rg.imageSmoothingQuality = 'high'; rg.drawImage(out, 0, 0, cw, ch, 0, 0, 512, 512);
  const m5 = mkC(512, 512), mg = m5.getContext('2d', { willReadFrequently: true }); mg.fillStyle = '#000'; mg.fillRect(0, 0, 512, 512); mg.drawImage(maskC, 0, 0, cw, ch, 0, 0, 512, 512);
  const md = mg.getImageData(0, 0, 512, 512).data; for (let i = 0; i < md.length; i += 4) md[i] = md[i] > 60 ? 255 : 0;
  const before = rg.getImageData(0, 0, 512, 512).data.slice();
  matchTexture(rg, og.getImageData(0, 0, 512, 512).data, md);
  const after = rg.getImageData(0, 0, 512, 512).data, dc = mkC(512, 512), dg = dc.getContext('2d'), di = dg.createImageData(512, 512); let any = 0;
  for (let i = 0; i < after.length; i += 4) { for (let c = 0; c < 3; c++) { const d = after[i + c] - before[i + c]; di.data[i + c] = 128 + Math.max(-127, Math.min(127, d)); any |= d; } di.data[i + 3] = 255; }
  if (!any) return; dg.putImageData(di, 0, 0);
  const big = mkC(cw, ch), bg = big.getContext('2d', { willReadFrequently: true }); bg.imageSmoothingQuality = 'high'; bg.filter = 'blur(1px)'; bg.drawImage(dc, 0, 0, cw, ch);
  const dd = bg.getImageData(0, 0, cw, ch).data, mm = soft(maskC, 0, 0, cw, ch, cw, ch, Math.max(1, cw / 700)).getContext('2d').getImageData(0, 0, cw, ch).data;
  const g = out.getContext('2d', { willReadFrequently: true }), A = g.getImageData(0, 0, cw, ch), D = A.data;
  for (let i = 0; i < D.length; i += 4) { const w = mm[i + 3] / 255; if (w > .001) for (let c = 0; c < 3; c++) D[i + c] += (dd[i + c] - 128) * w; }
  g.putImageData(A, 0, 0);
}
async function sdFill(out, full, X0, Y0, cw, ch, maskC, seed, strength = .5, initCrop = null) {
  const mk = maskC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data;
  let a = cw, b = ch, c = -1, d = -1; for (let y = 0; y < ch; y++) for (let xx = 0; xx < cw; xx++) if (mk[(y * cw + xx) * 4] > 20) { if (xx < a) a = xx; if (xx > c) c = xx; if (y < b) b = y; if (y > d) d = y; }
  if (c < 0) return;
  const W = full.width, H = full.height, bw = c - a + 1, bh = d - b + 1;
  const S = Math.min(Math.max(W, H), Math.max(Math.round(Math.max(bw, bh) * 1.6), 320)); // khung vuông ≈ 1,6 lần vật để AI hiểu bối cảnh
  const cx = X0 + (a + c) / 2, cy = Y0 + (b + d) / 2, SX = Math.round(Math.min(Math.max(0, cx - S / 2), Math.max(0, W - S))), SY = Math.round(Math.min(Math.max(0, cy - S / 2), Math.max(0, H - S)));
  const sw = Math.min(S, W), sh = Math.min(S, H);
  const im5 = mkC(512, 512), ig = im5.getContext('2d'); ig.imageSmoothingQuality = 'high'; ig.drawImage(full, SX, SY, sw, sh, 0, 0, 512, 512);
  // mặt nạ trong khung vuông (phần nằm ngoài khung làm việc = 0), nới 1 chút
  const m5 = mkC(512, 512), mg = m5.getContext('2d', { willReadFrequently: true }); mg.fillStyle = '#000'; mg.fillRect(0, 0, 512, 512); mg.filter = 'blur(3px)';
  mg.drawImage(maskC, (X0 - SX) * 512 / sw, (Y0 - SY) * 512 / sh, cw * 512 / sw, ch * 512 / sh);
  const md = mg.getImageData(0, 0, 512, 512); for (let i = 0; i < md.data.length; i += 4) { const v = md.data[i] > 10 ? 255 : 0; md.data[i] = md.data[i + 1] = md.data[i + 2] = v; md.data[i + 3] = 255; } mg.filter = 'none'; mg.putImageData(md, 0, 0);
  let init = null, lc = null;
  if (strength < 1 && initCrop) { // ảnh nháp đã xóa vật (bố cục + kết cấu thật) → SD chỉ vẽ lại một phần cho giống ảnh chụp
    lc = mkC(512, 512); const lg = lc.getContext('2d'); lg.imageSmoothingQuality = 'high'; lg.drawImage(full, SX, SY, sw, sh, 0, 0, 512, 512);
    lg.drawImage(initCrop, (X0 - SX) * 512 / sw, (Y0 - SY) * 512 / sh, cw * 512 / sw, ch * 512 / sh); init = await toPng(lc);
  } else strength = 1;
  const res = await window.native.genFill(await toPng(im5), await toPng(m5), seed, init, strength);
  const bmp0 = await createImageBitmap(new Blob([res], { type: 'image/png' }));
  // khớp màu: đo chênh lệch (ảnh gốc − ảnh AI) ở phần không bị che, lan mượt vào trong vùng che rồi cộng lại → không lộ ô vuông lệch màu
  const sc = mkC(512, 512), sgc = sc.getContext('2d', { willReadFrequently: true }); sgc.drawImage(bmp0, 0, 0); bmp0.close();
  { const A = sgc.getImageData(0, 0, 512, 512), O = ig.getImageData(0, 0, 512, 512).data, M = md.data, n = 512 * 512;
    for (let c = 0; c < 3; c++) {
      let lv = new Float32Array(n), wv = new Float32Array(n); for (let i = 0; i < n; i++) if (M[i * 4] < 128) { lv[i] = O[i * 4 + c] - A.data[i * 4 + c]; wv[i] = 1; }
      const pyr = [[lv, wv, 512]]; while (pyr.at(-1)[2] > 4) { const [v, w, s] = pyr.at(-1), h = s >> 1, v2 = new Float32Array(h * h), w2 = new Float32Array(h * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { let sv = 0, sw = 0; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = (y * 2 + dy) * s + x * 2 + dx; sv += v[k] * w[k]; sw += w[k]; } w2[y * h + x] = Math.min(1, sw); v2[y * h + x] = sw ? sv / sw : 0; }
        pyr.push([v2, w2, h]); }
      for (let L = pyr.length - 2; L >= 0; L--) { const [v, w, s] = pyr[L], [vu, , su] = pyr[L + 1]; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const k = y * s + x, u = vu[Math.min(su - 1, y >> 1) * su + Math.min(su - 1, x >> 1)]; v[k] = v[k] * w[k] + u * (1 - w[k]); w[k] = 1; } }
      for (let i = 0; i < n; i++) A.data[i * 4 + c] += lv[i];
    }
    sgc.putImageData(A, 0, 0); }
  if (lc) { // màu & sáng tối tổng thể theo ảnh nháp (đúng màu thật), chi tiết nhỏ theo SD (như ảnh chụp) → không lệch màu
    const bl = c => { const t = mkC(512, 512), g = t.getContext('2d', { willReadFrequently: true }); g.filter = 'blur(6px)'; g.drawImage(c, 0, 0); return g.getImageData(0, 0, 512, 512).data; };
    const bs = bl(sc), bL = bl(lc), A = sgc.getImageData(0, 0, 512, 512), M = bl(m5); // mặt nạ làm mềm → không lộ đường viền
    for (let i = 0; i < A.data.length; i += 4) { const w = M[i] / 255; if (w > .01) for (let c = 0; c < 3; c++) A.data[i + c] += (bL[i + c] - bs[i + c]) * w; }
    sgc.putImageData(A, 0, 0);
  }
  if (strength < 1) matchTexture(sgc, ig.getImageData(0, 0, 512, 512).data, md.data); // chỉ khi sửa / xóa (chế độ "Tạo mới" được phép vẽ vật mới)
  const bmp = sc;
  // phóng về cỡ thật; nếu phải phóng to nhiều thì bù hạt ảnh (nhiễu) theo vùng xung quanh để không bị "mịn giả"
  const big = mkC(sw, sh), bg = big.getContext('2d', { willReadFrequently: true }); bg.imageSmoothingQuality = 'high'; bg.drawImage(bmp, 0, 0, sw, sh);
  if (sw / 512 > 1.3) {
    const src = mkC(sw, sh), sg = src.getContext('2d', { willReadFrequently: true }); sg.drawImage(full, SX, SY, sw, sh, 0, 0, sw, sh);
    const o = sg.getImageData(0, 0, sw, sh).data; let n = 0, e2 = 0; for (let y = 1; y < sh - 1; y += 3) for (let xx = 1; xx < sw - 1; xx += 3) { const i = (y * sw + xx) * 4, l = o[i + 1], m4 = (o[i - 3] + o[i + 5] + o[i - sw * 4 + 1] + o[i + sw * 4 + 1]) / 4; e2 += (l - m4) ** 2; n++; }
    const sd = Math.min(12, Math.sqrt(e2 / Math.max(1, n)) * .8), gd = bg.getImageData(0, 0, sw, sh), D = gd.data;
    if (sd > .5) for (let i = 0; i < D.length; i += 4) { const z = (Math.random() + Math.random() + Math.random() - 1.5) * sd * 1.4; D[i] += z; D[i + 1] += z; D[i + 2] += z; }
    bg.putImageData(gd, 0, 0);
  }
  out.getContext('2d').drawImage(big, SX - X0, SY - Y0);
}
// mode: 'sd' = AI tạo sinh giống ảnh thật · 'auto' = LaMa + tổng hợp kết cấu · 'lama' = nhanh · 'patch' = Content-Aware
async function aiFill(x, full, X0, Y0, cw, ch, maskC, mode = 'lama', seed = (Math.random() * 2 ** 31) | 0) {
  if ((mode === 'sd' || mode === 'sdnew') && !(gen.ok && gen.ready)) { genDownload(); mode = 'auto'; }
  if (!aiNative) mode = 'patch';
  if (mode === 'sd' || mode === 'sdnew') {
    const out = mkC(cw, ch); out.getContext('2d').drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch);
    let initCrop = null;
    if (mode === 'sd') { const base = await aiFill(x, full, X0, Y0, cw, ch, maskC, 'auto'); initCrop = mkC(cw, ch); const ig2 = initCrop.getContext('2d'); ig2.drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch); ig2.drawImage(base.bmp, 0, 0); }
    await sdFill(out, full, X0, Y0, cw, ch, maskC, seed, mode === 'sdnew' ? 1 : .5, initCrop); status(''); if (mode === 'sd') deghost(out, full, X0, Y0, cw, ch, maskC);
    const patch = mkC(cw, ch), ptg = patch.getContext('2d'); ptg.drawImage(out, 0, 0); ptg.globalCompositeOperation = 'destination-in'; ptg.drawImage(soft(maskC, 0, 0, cw, ch, cw, ch, Math.max(1.5, cw / 500)), 0, 0);
    return { t: 'patch', x0: X0 / full.width, y0: Y0 / full.height, x1: (X0 + cw) / full.width, y1: (Y0 + ch) / full.height, bmp: patch };
  }
  const out = mkC(cw, ch), og = out.getContext('2d', { willReadFrequently: true }); og.drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch);
  if (mode !== 'patch') {
  // LaMa nhìn CẢ vùng một lần (bố cục liền mạch, không ranh giới ô); chi tiết độ phân giải gốc do bước tổng hợp kết cấu vẽ sau
  const T = mode === 'lama' ? Math.min(1024, Math.max(cw, ch)) : Math.max(cw, ch), nx = Math.ceil(cw / T), ny = Math.ceil(ch / T);
  const tiles = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const tx = Math.min(i * T, Math.max(0, cw - T)), ty = Math.min(j * T, Math.max(0, ch - T)); tiles.push([tx, ty, Math.min(T, cw), Math.min(T, ch)]); }
  for (const [tx, ty, tw, th] of tiles) {
    // mặt nạ 512 (nới rộng nhẹ để AI lấy cả viền nốt)
    const m5 = mkC(512, 512), mg = m5.getContext('2d', { willReadFrequently: true }); mg.fillStyle = '#000'; mg.fillRect(0, 0, 512, 512); mg.filter = 'blur(2px)'; mg.drawImage(maskC, tx, ty, tw, th, 0, 0, 512, 512);
    const md = mg.getImageData(0, 0, 512, 512).data, mask = new Uint8Array(512 * 512); let any = 0;
    for (let i = 0; i < mask.length; i++) if (md[i * 4] > 12 || md[i * 4 + 3] > 12 && md[i * 4] > 12) { mask[i] = 255; any++; }
    if (!any) continue;
    const s5 = mkC(512, 512), sg = s5.getContext('2d', { willReadFrequently: true }); sg.imageSmoothingQuality = 'high'; sg.drawImage(out, tx, ty, tw, th, 0, 0, 512, 512);
    const res = await window.native.inpaint(sg.getImageData(0, 0, 512, 512).data, mask);
    const r5 = mkC(512, 512); r5.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(res.buffer || res), 512, 512), 0, 0);
    // chỉ dán phần trong mặt nạ (làm mềm viền) lên ảnh
    const piece = mkC(tw, th), pg = piece.getContext('2d'); pg.imageSmoothingQuality = 'high'; pg.drawImage(r5, 0, 0, tw, th);
    pg.globalCompositeOperation = 'destination-in'; pg.drawImage(soft(maskC, tx, ty, tw, th, tw, th, Math.max(1, tw / 512)), 0, 0);
    og.drawImage(piece, tx, ty);
  }
  }
  if (mode !== 'lama') await texFill(out, full, X0, Y0, cw, ch, maskC, mode === 'auto');
  deghost(out, full, X0, Y0, cw, ch, maskC);
  // bản vá = phần đã vẽ lại, chỉ giữ trong mặt nạ
  const patch = mkC(cw, ch), ptg = patch.getContext('2d'); ptg.drawImage(out, 0, 0); ptg.globalCompositeOperation = 'destination-in'; ptg.drawImage(soft(maskC, 0, 0, cw, ch, cw, ch, Math.max(1, cw / 700)), 0, 0);
  return { t: 'patch', x0: X0 / full.width, y0: Y0 / full.height, x1: (X0 + cw) / full.width, y1: (Y0 + ch) / full.height, bmp: patch };
}
async function eraseStroke(st) {
  const x = im(); if (!x || aiBusy) return; aiBusy = true; lastErase = st; lastGen = { k: 'stroke', st, x }; req(); toast('AI đang vẽ lại vùng đã tô…');
  try {
    const full = await hiBase(x), W = full.width, H = full.height, L = Math.max(W, H), r = st.r * L;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [px, py] of st.pts) { a = Math.min(a, px * W); b = Math.min(b, py * H); c = Math.max(c, px * W); d = Math.max(d, py * H); }
    const pad = Math.max(r * 3, (Math.max(c - a, d - b) + 2 * r) * .6, L * .02);
    const X0 = Math.max(0, Math.floor(a - r - pad)), Y0 = Math.max(0, Math.floor(b - r - pad)), X1 = Math.min(W, Math.ceil(c + r + pad)), Y1 = Math.min(H, Math.ceil(d + r + pad)), cw = X1 - X0, ch = Y1 - Y0;
    const m = mkC(cw, ch), mg = m.getContext('2d'); mg.strokeStyle = mg.fillStyle = '#fff'; mg.lineCap = mg.lineJoin = 'round'; mg.lineWidth = r * 2;
    mg.beginPath(); st.pts.forEach(([px, py], i) => i ? mg.lineTo(px * W - X0, py * H - Y0) : mg.moveTo(px * W - X0, py * H - Y0)); if (st.pts.length === 1) mg.lineTo(st.pts[0][0] * W - X0 + .1, st.pts[0][1] * H - Y0); mg.stroke();
    const op = await aiFill(x, full, X0, Y0, cw, ch, m, $('fillmode').value); op.g = ++group;
    if (x === im()) { addOp(op); commit(x, 'Generative Fill'); toast('Đã xong Generative Fill'); }
  } catch (err) { console.error(err); toast('AI xóa gặp lỗi: ' + err.message); }
  aiBusy = false; lastErase = null; req();
}
let lastGen = null;
async function genPoly(pts, aiMask) {
  const x = im(); if (!x || aiBusy) return; aiBusy = true; lastErase = null; lastGen = { k: 'poly', pts, aiMask, x }; toast('AI đang tạo nội dung cho vùng đã khoanh…'); status('Generative Fill…');
  try {
    const full = await hiBase(x), W = full.width, H = full.height, L = Math.max(W, H);
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [px, py] of pts) { a = Math.min(a, px * W); b = Math.min(b, py * H); c = Math.max(c, px * W); d = Math.max(d, py * H); }
    const pad = Math.max((Math.max(c - a, d - b)) * 1.1, L * .06); // vùng lấy mẫu rộng → nhiều kết cấu thật để học
    const X0 = Math.max(0, Math.floor(a - pad)), Y0 = Math.max(0, Math.floor(b - pad)), X1 = Math.min(W, Math.ceil(c + pad)), Y1 = Math.min(H, Math.ceil(d + pad)), cw = X1 - X0, ch = Y1 - Y0;
    const m = mkC(cw, ch), mg = m.getContext('2d'); mg.fillStyle = mg.strokeStyle = '#fff'; mg.lineJoin = 'round'; mg.lineWidth = Math.max(4, Math.max(c - a, d - b) * .05); // nới vùng xóa để không sót viền vật thể
    if (aiMask) { // AI đã tìm đúng vật thể trong vùng khoanh → chỉ tạo lại vật đó (nới 1,5% cho hết bóng viền)
      const sx = aiMask.width / W, t = mkC(cw, ch), tg = t.getContext('2d', { willReadFrequently: true }); tg.filter = `blur(${Math.max(2, L * .006).toFixed(1)}px)`; tg.drawImage(aiMask, X0 * sx, Y0 * sx, cw * sx, ch * sx, 0, 0, cw, ch);
      const td = tg.getImageData(0, 0, cw, ch); for (let i = 0; i < td.data.length; i += 4) { const v = td.data[i] > 8 ? 255 : 0; td.data[i] = td.data[i + 1] = td.data[i + 2] = v; td.data[i + 3] = v; }
      mg.putImageData(td, 0, 0);
    } else { mg.beginPath(); pts.forEach(([px, py], i) => i ? mg.lineTo(px * W - X0, py * H - Y0) : mg.moveTo(px * W - X0, py * H - Y0)); mg.closePath(); mg.fill(); mg.stroke(); }
    const op = await aiFill(x, full, X0, Y0, cw, ch, m, $('fillmode').value); op.g = ++group;
    if (x === im()) { addOp(op); commit(x, 'Generative Fill'); toast('Đã xong Generative Fill'); }
  } catch (err) { console.error(err); toast('Generative Fill gặp lỗi: ' + err.message); }
  aiBusy = false; status(''); req();
}
// AI nhận diện vật thể trong vùng anh khoanh (Segment Anything): vùng khoanh chỉ là "gợi ý", AI tự tìm đúng mép vật thể
const useSam = st => samOK() && $('msam')?.checked !== false && (st.poly ? ['add', 'sub', 'gen'].includes(st.m) : ['add', 'sub'].includes(st.m) && st.smart);
function plainCommit(x, st) { // cách cũ: lấy đúng vùng khoanh
  if (st.m === 'gen') return genPoly(st.pts);
  x.params.mask = [...(x.params.mask || []), st]; commit(x, st.pen ? 'Pen' : undefined); invalidateHi(); x.draft = null; req();
}
async function samRegion(x, st) {
  if (picking) return; picking = true; status('AI đang nhận diện vật thể…');
  try {
    let a = 1, b = 1, c = 0, d = 0; for (const [px, py] of st.pts) { a = Math.min(a, px); b = Math.min(b, py); c = Math.max(c, px); d = Math.max(d, py); }
    const L = Math.max(x.orig.width, x.orig.height), padN = (st.poly ? 0 : st.r * 1.5);
    let m, clip;
    if (st.poly) { m = await samAsk(x, [], [a, b, c, d]); clip = { pts: st.pts, grow: .008 }; }
    else { // cọ: các điểm trên nét cọ là gợi ý "thuộc vật thể"; giới hạn trong vùng quanh nét cọ
      const step = Math.max(1, Math.floor(st.pts.length / 8)), P = st.pts.filter((_, i) => i % step === 0).slice(0, 10).map(p => [p[0], p[1], 1]);
      m = await samAsk(x, P, null); clip = { pts: st.pts, grow: Math.max(st.r * 4, .03), line: true };
    }
    const sx = maskStats(m, st.poly ? null : st.pts), boxA = Math.max(1e-4, (c - a + padN) * (d - b + padN));
    if (m.iou < .5 || sx.area < boxA * .03 || (!st.poly && sx.hit < .5)) { picking = false; status(''); return plainCommit(x, st); } // AI không chắc → làm như cũ
    const mc = probCanvas(m, clip);
    if (st.m === 'gen') { picking = false; status(''); return genPoly(st.pts, mc); }
    const id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    x.ai.obj = x.ai.obj || {}; x.ai.obj[id] = mc;
    x.params.objSel = [...(x.params.objSel || []), { m: st.m, x: (a + c) / 2, y: (b + d) / 2, id }];
    commit(x, st.m === 'sub' ? 'Bỏ vật thể (AI)' : 'Chọn vật thể (AI)'); invalidateHi(); x.draft = null; x.cache.dirty = false; req();
    toast(st.m === 'sub' ? 'AI đã bỏ đúng vật thể trong vùng khoanh' : 'AI đã chọn đúng vật thể trong vùng khoanh');
  } catch (err) { console.error(err); picking = false; status(''); return plainCommit(x, st); }
  picking = false; status('');
}
// ↻ Tạo phương án khác cho lần Generative Fill vừa rồi (giống nút Variations của Photoshop)
function regen() {
  const x = im(); if (!lastGen || lastGen.x !== x || aiBusy) return toast('Chưa có lần Generative Fill nào để tạo lại');
  if (x.hist[x.hi]?.label === 'Generative Fill') undo();
  lastGen.k === 'poly' ? genPoly(lastGen.pts, lastGen.aiMask) : eraseStroke(lastGen.st);
}
$('regen')?.addEventListener('click', regen);
// ===== Lớp chỉnh màu có mask =====
function selAlpha(x) { // vùng chọn hiện tại (độ trong suốt của chủ thể) → canvas xám
  const A = x.ai ? E.personAlpha(x.prev, x.ai, x.params, x.cache) : null; if (!A) return null;
  const w = x.prev.width, h = x.prev.height, c = mkC(w, h), g = c.getContext('2d'), id = g.createImageData(w, h), D = id.data;
  let nz = 0; for (let j = 0; j < A.length; j++) { const o = j * 4; D[o] = D[o + 1] = D[o + 2] = A[j]; D[o + 3] = 255; if (A[j] > 127) nz++; } g.putImageData(id, 0, 0); c.nz = nz > A.length * .001; return c;
}
function addLayer(inv) {
  const x = im(); if (!x) return; const m = selAlpha(x); if (!m || !m.nz) return toast('Chưa có vùng chọn — hãy chọn chủ thể / vật thể ở thẻ Tách nền trước');
  const id = 'l' + Date.now().toString(36), n = (x.params.layers?.length || 0) + 1; (x.lmask ||= {})[id] = m;
  x.params.layers = [...(x.params.layers || []), { id, name: (inv ? 'Nền ' : 'Lớp ') + n, on: true, inv: !!inv, op: 100, p: E.layerDefaults() }];
  layerSel = x.params.layers.length - 1; commit(x, inv ? 'Thêm lớp cho nền' : 'Thêm lớp chỉnh màu'); loadParams(); req();
  toast(`Đã tạo ${x.params.layers[layerSel].name} — giờ các thanh màu chỉ chỉnh vùng này`);
}
function layersUI() {
  const x = im(), box = $('lyrs'); if (!box) return; const L = x?.params.layers || [];
  if (layerSel >= L.length) layerSel = -1;
  box.innerHTML = [`<div class="lrow ${layerSel < 0 ? 'on' : ''}" data-i="-1"><span class="lname">▣ Toàn ảnh</span></div>`, ...L.map((l, i) => `<div class="lrow ${layerSel === i ? 'on' : ''} ${l.on ? '' : 'off'}" data-i="${i}"><button data-a="eye" title="Ẩn / hiện lớp">${l.on ? '◉' : '○'}</button><canvas class="lthumb" width="40" height="28"></canvas><span class="lname">${esc(l.name)}</span><button data-a="inv" class="${l.inv ? 'on' : ''}" title="Đảo mask (áp cho phần ngoài)">⇄</button><button data-a="upd" title="Thay mask bằng vùng chọn hiện tại">⟳</button><button data-a="del" title="Xóa lớp">✕</button></div>`)].join('');
  box.querySelectorAll('.lrow').forEach(r => {
    const i = +r.dataset.i, l = L[i], cv2 = r.querySelector('canvas');
    if (cv2 && x.lmask?.[l.id]) { const g = cv2.getContext('2d'); g.drawImage(x.lmask[l.id], 0, 0, 40, 28); if (l.inv) { g.globalCompositeOperation = 'difference'; g.fillStyle = '#fff'; g.fillRect(0, 0, 40, 28); } }
    r.onclick = e => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'eye') { l.on = !l.on; commit(x, l.on ? 'Hiện lớp' : 'Ẩn lớp'); }
      else if (a === 'inv') { l.inv = !l.inv; commit(x, 'Đảo mask lớp'); }
      else if (a === 'upd') { const m = selAlpha(x); if (!m?.nz) return toast('Chưa có vùng chọn'); x.lmask[l.id] = m; x.lmaskW = null; commit(x, 'Cập nhật mask lớp'); toast('Đã thay mask của ' + l.name); }
      else if (a === 'del') { x.params.layers = L.filter((_, k) => k !== i); layerSel = -1; commit(x, 'Xóa lớp'); }
      else layerSel = i;
      invalidateHi(); loadParams(); req();
    };
  });
  const lay = curLayer(x); $('ly-opw').style.display = lay ? '' : 'none'; if (lay) $('ly-op').value = lay.op ?? 100;
  // thanh không áp được cho lớp (vùng sáng/tối, độ trong, làm nét…) tạm khóa khi đang chỉnh một lớp
  document.querySelectorAll('#p-color input[data-k]').forEach(el => { const off = !!lay && !E.LAYER_KEYS.includes(lkBase(el.dataset.k)); el.disabled = off; el.closest('.row')?.classList.toggle('dis', off); });
}
$('ly-add').onclick = () => addLayer(false); $('ly-addinv').onclick = () => addLayer(true);
$('ly-op').oninput = () => { const l = curLayer(); if (!l) return; l.op = +$('ly-op').value; interacting(); req(); };
$('ly-op').onchange = () => { commit(im(), 'Độ mờ lớp'); invalidateHi(); };

// ===== ⌘J: tách vùng đang chọn thành một lớp riêng (giống Layer via Copy của Photoshop) =====
async function layerViaCopy() {
  const x = im(); if (!x) return; if (!x.ai || !E.personAlpha(x.prev, x.ai, x.params, x.cache)) return toast('Chưa có vùng chọn — hãy chọn chủ thể / vật thể trước khi bấm ⌘J');
  toast('Đang tách vùng chọn thành lớp mới…'); status('⌘J: đang tạo lớp…');
  try {
    const job = await workerJob(x), r = await rw.call({ ...job, type: 'export', p: { ...x.params, bgmode: 'transparent' }, max: FULLMAX, mime: 'image/png', quality: 1 });
    const n = images.filter(q => q.layerOf === x.name).length + 1, name = x.name.replace(/\.[^.]+$/, '') + ` - Lớp ${n}.png`;
    await importFiles([new File([r.buf], name, { type: 'image/png' })], { layerOf: x.name });
    toast(`Đã tạo “${name}” ở dải ảnh — nền trong suốt, đổi nền / chỉnh màu / xuất PNG như một lớp riêng`);
  } catch (err) { console.error(err); toast('Không tách được lớp: ' + err.message); }
  status('');
}
// Thông tin tác giả, bản quyền, chính sách (menu Giao diện)
if (window.native?.showDoc) {
  document.querySelectorAll('#docs button').forEach(b => b.onclick = () => b.dataset.doc === 'about' ? window.native.showAbout() : window.native.showDoc(b.dataset.doc));
  window.native.appInfo().then(i => { $('appinfo').textContent = `Mira Studio ${i.version} · ${i.copyright}`; }).catch(() => {});
} else $('docs-w').style.display = 'none';
async function aiAcne() {
  const x = im(); if (!x || aiBusy) return; if (!x.ai?.faces?.length) return toast('AI chưa thấy khuôn mặt nào trong ảnh');
  aiBusy = true; $('aiacne').disabled = true; const ops = [];
  try {
    const full = await hiBase(x), W = full.width, H = full.height, fg = full.getContext('2d', { willReadFrequently: true }), g = ++group;
    for (let n = 0; n < x.ai.faces.length; n++) {
      const f = x.ai.faces[n]; toast(`AI đang xóa mụn khuôn mặt ${n + 1}/${x.ai.faces.length}…`); await new Promise(r => setTimeout(r, 30));
      let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
      const px = (c - a) * W * .12, py = (d - b) * H * .12;
      const X0 = Math.max(0, Math.floor(a * W - px)), Y0 = Math.max(0, Math.floor(b * H - py)), X1 = Math.min(W, Math.ceil(c * W + px)), Y1 = Math.min(H, Math.ceil(d * H + py)), cw = X1 - X0, ch = Y1 - Y0;
      if (cw < 24 || ch < 24) continue;
      const mask = E.blemishMask(fg.getImageData(X0, Y0, cw, ch), x.ai, { W, H, ox: X0, oy: Y0 }, .75); if (!mask) continue;
      const m = mkC(cw, ch), mg = m.getContext('2d'), id = mg.createImageData(cw, ch); for (let i = 0; i < mask.length; i++) if (mask[i]) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = id.data[i * 4 + 3] = 255; } mg.putImageData(id, 0, 0);
      const op = await aiFill(x, full, X0, Y0, cw, ch, m); op.g = g; ops.push(op);
    }
    if (x === im()) { if (ops.length) { ops.forEach(op => addOp(op)); commit(); toast(`Đã xóa mụn bằng AI trên ${ops.length} khuôn mặt`); } else toast('AI không thấy nốt mụn rõ nào'); }
  } catch (err) { console.error(err); toast('AI xóa mụn gặp lỗi: ' + err.message); }
  aiBusy = false; renderList();
}
$('aiacne').onclick = aiAcne;
document.querySelectorAll('.tbtn').forEach(b => b.onclick = () => setTool(tool === b.dataset.m ? 'move' : b.dataset.m));
$('selsubj').onclick = () => { const x = im(); if (!x?.ai) return toast('AI chưa phân tích xong'); x.subjL = E.subjects(x.prev, x.ai, x.params, x.cache); if (!x.subjL.some(o => o.faces)) return toast('AI chưa thấy người nào có khuôn mặt'); x.subjL.forEach(o => o.on = o.faces > 0); x.params.subjOff = x.subjL.filter(o => !o.on).map(o => [o.cx, o.cy]); commit(); invalidateHi(); x.draft = null; maskView = true; req(); subjList(); toast('Đã chọn chủ thể: chỉ giữ người'); };
let viewMode = 'red';
document.querySelectorAll('#vmode button').forEach(b => b.onclick = () => { viewMode = b.dataset.v; document.querySelectorAll('#vmode button').forEach(q => q.classList.toggle('on', q === b)); maskView = true; $('vshow').checked = true; ovA.A = null; req(); });
$('vshow').onchange = e => { maskView = e.target.checked; req(); };
$('cutpng').onclick = () => openExport('pngcut');
// ================= Pen Tool (giống Photoshop) =================
// Điểm neo lưu theo tỉ lệ 0..1; tay nắm ra (hx, hy) và tay nắm vào (ix, iy) tính từ điểm neo
const pen = { pts: [], drag: null, hover: null };
// tìm điểm neo / đầu tay nắm gần con trỏ (đơn vị điểm ảnh màn hình)
function penHit(e) {
  const b = cv.getBoundingClientRect(), X = e.clientX, Y = e.clientY, sx = v => b.left + v * b.width, sy = v => b.top + v * b.height, R = 9;
  for (let i = pen.pts.length - 1; i >= 0; i--) {
    const p = pen.pts[i];
    if ((p.hx || p.hy) && Math.hypot(X - sx(p.x + p.hx), Y - sy(p.y + p.hy)) < R) return { i, kind: 'out' };
    if ((p.ix || p.iy) && Math.hypot(X - sx(p.x + p.ix), Y - sy(p.y + p.iy)) < R) return { i, kind: 'in' };
  }
  for (let i = 0; i < pen.pts.length; i++) { const p = pen.pts[i]; if (Math.hypot(X - sx(p.x), Y - sy(p.y)) < R) return { i, kind: 'anchor' }; }
  return null;
}
function penNearFirst(e) { const h = penHit(e); return pen.pts.length >= 3 && h?.kind === 'anchor' && h.i === 0; }
function penDown(e, x, y) {
  if (selMode !== 'gen' && !im().ai?.seg && !im().ai?.matte) return toast('AI chưa tách xong nền ảnh này');
  // bấm đúp = nối điểm cuối với điểm đầu, tạo vùng chọn (không thêm điểm trùng)
  const now = performance.now(), lc = pen.lastClick; pen.lastClick = { t: now, cx: e.clientX, cy: e.clientY };
  if (lc && now - lc.t < 380 && Math.hypot(e.clientX - lc.cx, e.clientY - lc.cy) < 8 && !e.altKey) { pen.lastClick = null; pen.drag = null; if (pen.pts.length >= 3) return penMake(null); return; }
  const h = penHit(e);
  if (h) {
    const p = pen.pts[h.i];
    if (h.kind === 'anchor') {
      if (h.i === 0 && pen.pts.length >= 3 && !e.altKey && !e.metaKey) return penMake(null); // bấm điểm đầu = khép đường
      if (e.altKey) { // ⌥ bấm: điểm cong → góc nhọn; ⌥ kéo trên điểm nhọn: kéo ra tay nắm mới
        if (p.hx || p.hy || p.ix || p.iy) { p.hx = p.hy = p.ix = p.iy = 0; reqOv(); return; }
        pen.drag = { i: h.i, mode: 'out', sym: true }; return;
      }
      pen.drag = { i: h.i, mode: 'move', sx: x, sy: y, ox: p.x, oy: p.y }; return; // kéo để dời điểm neo
    }
    pen.drag = { i: h.i, mode: h.kind, sym: !e.altKey }; return; // kéo tay nắm (⌥ = bẻ riêng)
  }
  pen.pts.push({ x, y, hx: 0, hy: 0, ix: 0, iy: 0 }); pen.drag = { i: pen.pts.length - 1, mode: 'out', sym: true, fresh: 1 }; pen.hover = null; reqOv();
}
function penMoveDrag(e, x, y) {
  const d = pen.drag, p = pen.pts[d.i];
  if (d.mode === 'move') { p.x = d.ox + x - d.sx; p.y = d.oy + y - d.sy; }
  else if (d.mode === 'out') { p.hx = x - p.x; p.hy = y - p.y; if (d.sym && !(d.fresh && e.altKey)) { p.ix = -p.hx; p.iy = -p.hy; } }
  else { p.ix = x - p.x; p.iy = y - p.y; if (d.sym) { p.hx = -p.ix; p.hy = -p.iy; } }
  reqOv();
}
// lấy mẫu đường cong Bezier thành đa giác
function penPoly() {
  const P = pen.pts, out = [], n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n]; if (i === n - 1 && n < 3) break;
    const c1 = [a.x + a.hx, a.y + a.hy], c2 = [b.x + b.ix, b.y + b.iy], straight = !a.hx && !a.hy && !b.ix && !b.iy, N = straight ? 1 : 24;
    for (let k = 0; k < N; k++) { const t = k / N, u = 1 - t; out.push([u * u * u * a.x + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b.y]); }
  }
  return out;
}
function penMake(force) {
  const x = im(); if (!x || pen.pts.length < 3) return toast('Cần ít nhất 3 điểm để tạo vùng chọn');
  const m = force || (mods.alt ? 'sub' : selMode);
  if (m === 'gen' && !useSam({ m, poly: true })) { const pts = penPoly(); pen.pts = []; pen.drag = null; pen.hover = null; genPoly(pts); return; }
  if (useSam({ m, poly: true })) { const st = { m, poly: true, pts: penPoly(), r: .004, soft: 0, smart: false, pen: true }; pen.pts = []; pen.drag = null; pen.hover = null; samRegion(x, st); reqOv(); return; }
  const st = { m, poly: true, pts: penPoly(), r: .004, soft: 0, smart: false, ...(m === 'glass' ? { color: hexRGB($('gcolor').value) } : {}) };
  x.params.mask = [...(x.params.mask || []), st]; pen.pts = []; pen.drag = null; pen.hover = null;
  commit(x, 'Pen'); invalidateHi(); x.draft = null; req(); toast(m === 'sub' ? 'Đã bớt vùng theo đường Pen' : m === 'glass' ? 'Đã đặt vùng vật liệu trong suốt' : 'Đã thêm vùng theo đường Pen');
}
function drawPen() {
  if (tool !== 'pen' || !pen.pts.length) return;
  const W = ov.width, H = ov.height, lw = Math.max(1.2, W / 900), P = pen.pts, acc = '#33a6ff';
  octx.save(); octx.lineWidth = lw * 1.4; octx.strokeStyle = acc;
  octx.beginPath(); P.forEach((p, i) => { if (!i) return octx.moveTo(p.x * W, p.y * H); const a = P[i - 1]; octx.bezierCurveTo((a.x + a.hx) * W, (a.y + a.hy) * H, (p.x + p.ix) * W, (p.y + p.iy) * H, p.x * W, p.y * H); }); octx.stroke();
  if (pen.hover && !pen.drag) { const a = P.at(-1); octx.setLineDash([lw * 4, lw * 3]); octx.beginPath(); octx.moveTo(a.x * W, a.y * H); octx.quadraticCurveTo((a.x + a.hx) * W, (a.y + a.hy) * H, pen.hover[0] * W, pen.hover[1] * H); octx.stroke(); octx.setLineDash([]); }
  for (const p of P) { // tay nắm + điểm neo
    for (const [hx, hy] of [[p.hx, p.hy], [p.ix, p.iy]]) if (hx || hy) { octx.lineWidth = lw; octx.beginPath(); octx.moveTo(p.x * W, p.y * H); octx.lineTo((p.x + hx) * W, (p.y + hy) * H); octx.stroke(); octx.beginPath(); octx.arc((p.x + hx) * W, (p.y + hy) * H, lw * 2.6, 0, 7); octx.fillStyle = acc; octx.fill(); }
    const r = lw * 3.2; octx.fillStyle = p === P[0] && P.length > 2 ? '#fff' : acc; octx.strokeStyle = '#fff'; octx.lineWidth = lw; octx.fillRect(p.x * W - r, p.y * H - r, r * 2, r * 2); octx.strokeRect(p.x * W - r, p.y * H - r, r * 2, r * 2); octx.strokeStyle = acc;
  }
  octx.restore();
}

// AI chọn vật thể bằng 1 cú bấm: bấm = thêm, ⌥ bấm = bỏ, ⇧ bấm = chỉ giữ vật thể này
let picking = false;
async function aiPick(e, nx, ny) {
  const x = im(); if (!x || picking) return;
  if (!x.ai?.seg && !x.ai?.matte) return toast('AI chưa tách xong nền ảnh này');
  const m = e.altKey ? 'sub' : e.shiftKey ? 'only' : 'add'; picking = true; toast('AI đang khoanh vật thể…');
  try {
    const mc = samOK() ? probCanvas(await samAsk(x, [[nx, ny, 1]], null)) : await selectAt(x.orig, nx, ny), id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    x.ai.obj = x.ai.obj || {}; x.ai.obj[id] = mc;
    x.params.objSel = [...(x.params.objSel || []), { m, x: nx, y: ny, id }]; hover.c = null; commit(x, 'Chọn vật thể (AI)'); invalidateHi(); x.draft = null; x.cache.dirty = false; req();
    toast(m === 'add' ? 'Đã thêm vật thể vào vùng tách' : m === 'sub' ? 'Đã bỏ vật thể khỏi vùng tách' : 'Chỉ giữ vật thể này');
  } catch (err) {
    console.error(err); // dự phòng: bật / tắt cả cụm như cũ
    const id = E.subjectAt(x.prev, x.ai, x.params, x.cache, nx, ny); if (!x.subjL) x.subjL = E.subjects(x.prev, x.ai, x.params, x.cache);
    const o = x.subjL.find(q => q.id === id); if (o) setSubj(id, !o.on); else toast('AI chọn vật thể gặp lỗi: ' + err.message);
  }
  picking = false;
}
loadSelect().catch(() => {});
function subjList() {
  const x = im(), box = $('subjs'); if (!box) return;
  if (!x?.ai || !$('p-bg').classList.contains('on')) { if (!x?.ai) box.innerHTML = '<p class="hint">AI đang phân tích ảnh…</p>'; return; }
  const L = x.subjL = E.subjects(x.prev, x.ai, x.params, x.cache);
  let nObj = 0; box.innerHTML = L.length ? L.map(o => `<label class="chk srow"><input type="checkbox" data-id="${o.id}" ${o.on ? 'checked' : ''}> <span>${o.faces ? `Người (${o.faces} khuôn mặt)` : `Vật thể ${++nObj}`}</span><small>${(o.share * 100).toFixed(o.share < .01 ? 1 : 0)}%</small></label>`).join('') : '<p class="hint">Chưa nhận ra chủ thể nào.</p>';
  box.querySelectorAll('input').forEach(c => c.onchange = () => setSubj(+c.dataset.id, c.checked));
}
function setSubj(id, on) {
  const x = im(); if (!x?.subjL) return; const o = x.subjL.find(q => q.id === id); if (!o) return; o.on = on;
  x.params.subjOff = x.subjL.filter(q => !q.on).map(q => [q.cx, q.cy]); commit(); invalidateHi(); x.draft = null; req(); subjList();
  toast(on ? 'Đã giữ chủ thể' : 'Đã bỏ chủ thể khỏi vùng tách');
}
$('mclear').onclick = () => { const x = im(); if (!x || !(x.params.mask?.length || x.params.objSel?.length || x.params.subjOff?.length)) return; x.params.mask = []; x.params.objSel = []; x.params.subjOff = []; commit(); invalidateHi(); x.draft = null; req(); toast('Đã xóa hết nét sửa và lựa chọn vật thể'); subjList(); };

// ================= Tông màu giao diện =================
const UI_THEMES = [['blue', 'Xanh dương', '#3b82f6'], ['violet', 'Tím', '#8b5cf6'], ['teal', 'Ngọc lục', '#14b8a6'], ['amber', 'Cam vàng', '#f59e0b'], ['pink', 'Hồng', '#f2557e'], ['graphite', 'Xám than', '#d4d4d8']];
function setUI(t) { document.documentElement.dataset.ui = t; store.set('mira.ui', t); document.querySelectorAll('#uiopts button').forEach(b => b.classList.toggle('on', b.dataset.ui === t)); req(); drawCurve(); }
$('langs').innerHTML = LANGS.map(([k, l]) => `<button data-lang="${k}" class="${k === getLang() ? 'on' : ''}" translate="no">${l}</button>`).join('');
document.querySelectorAll('#langs button').forEach(b => b.onclick = () => { setLang(b.dataset.lang); document.querySelectorAll('#langs button').forEach(q => q.classList.toggle('on', q === b)); req(); });
$('uiopts').innerHTML = UI_THEMES.map(([k, l, c]) => `<button data-ui="${k}"><i style="background:${c}"></i>${l}</button>`).join('');
document.querySelectorAll('#uiopts button').forEach(b => b.onclick = () => setUI(b.dataset.ui));
$('uibtn').onclick = e => { e.stopPropagation(); $('uimenu').classList.toggle('on'); };
addEventListener('pointerdown', e => { if (!e.target.closest('#uimenu,#uibtn')) $('uimenu').classList.remove('on'); });
setUI(store.get('mira.ui', 'blue'));

const OHINT = { pen: 'Bấm: đặt điểm · kéo: đường cong · kéo điểm / tay nắm để sửa (⌥ bẻ riêng) · bấm đúp / bấm điểm đầu / Enter: tạo vùng chọn · Esc: hủy', zoom: 'Bấm để phóng to · ⌥ bấm để thu nhỏ', rect: 'Kéo khung · ⌥ khi kéo = bớt · chọn chế độ Thêm / Bớt / Trong suốt ở đây', lasso: 'Giữ chuột vẽ vòng quanh vùng, buông tay để chọn · ⌥ = bớt', glass: 'Tô lên khăn voan / ren / kính — AI tính độ trong suốt từ màu nền phía sau và màu vật liệu', move: 'Kéo để di chuyển · chụm 2 ngón / ⌘ + lăn để phóng to · bấm vào khuôn mặt để chỉnh riêng mặt đó', heal: 'Chấm lên nốt mụn, vết thâm', erase: 'Tô lên chỗ cần sửa, buông tay để AI vẽ lại', push: 'Kéo ngắn nhiều lần theo hướng muốn đẩy', bulge: 'Chấm vào vùng muốn làm to',
  maskadd: 'Tô để thêm vùng · giữ ⌥ để bớt · X đổi Thêm/Bớt', masksub: 'Tô để bớt vùng · giữ ⌥ để thêm · X đổi Thêm/Bớt', refine: 'Tô dọc viền tóc — AI tính lại từng sợi tóc', subject: 'Bấm: thêm vật thể · ⌥ bấm: bỏ · ⇧ bấm: chỉ giữ vật thể đó' };
function optsBar() {
  $('tname').textContent = tool === 'move' ? 'Di chuyển' : (TOOL_NAMES[tool] || '').split(' — ')[0];
  $('ohint').textContent = (['rect', 'lasso', 'pen'].includes(tool) && selMode === 'gen' ? 'Khoanh quanh chỗ cần sửa — AI tự nhận vật thể và vẽ lại' : OHINT[tool]) || ''; $('ohint').title = $('ohint').textContent;
  $('og-brush').style.display = ['move', 'subject', 'rect', 'lasso', 'zoom', 'pen'].includes(tool) ? 'none' : '';
  const selT = tool === 'rect' || tool === 'lasso' || tool === 'pen'; $('og-fill').style.display = tool === 'erase' || (selT && selMode === 'gen') ? '' : 'none'; $('og-sel').style.display = selT ? '' : 'none'; $('og-glass').style.display = tool === 'glass' || (selT && selMode === 'glass') ? '' : 'none';
  $('og-mode').style.display = tool === 'maskadd' || tool === 'masksub' ? '' : 'none';
  $('bstrl').textContent = ['maskadd', 'masksub', 'refine', 'glass'].includes(tool) ? 'Độ mềm' : 'Cường độ';
  document.querySelectorAll('#og-mode button').forEach(b => b.classList.toggle('on', b.dataset.om === tool));
}
document.querySelectorAll('#og-mode button').forEach(b => b.onclick = () => setTool(b.dataset.om));
let selMode = 'add';
document.querySelectorAll('#og-sel button').forEach(b => b.onclick = () => { selMode = b.dataset.sm; document.querySelectorAll('#og-sel button').forEach(q => q.classList.toggle('on', q === b)); optsBar(); });
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
$('eai').onchange = e => { const x = im(); if (!x) return; x.params.edge = { ...E.DEFAULTS.edge, ...(x.params.edge || {}), ai: e.target.checked ? 1 : 0 }; commit(); invalidateHi(); x.draft = null; req(); };
function statusLine() {
  const x = im(); if (!x) { $('st-main').textContent = ''; return; }
  const faces = x.ai?.faces?.length, ai = x.aiState === 'done' ? `${faces || 0} khuôn mặt · ${x.ai.matte ? 'đã tách nền AI' : x.ai.seg ? 'đã tách nền' : 'chưa tách nền'}` : 'AI đang phân tích…';
  $('st-main').textContent = `${x.name} · ${x.fw}×${x.fh}px · ${ai} · ${$('zpct').textContent}`;
}
function status(m) { const el = $('st-work'); if (el) el.textContent = m; }
let tt; function toast(m) { const t = $('toast'); t.textContent = m; t.style.opacity = 1; clearTimeout(tt); tt = setTimeout(() => t.style.opacity = 0, 2600); }
setTool('move'); renderList(); renderTiles(); bgUI(); histUI(); fillAll();
loadAI().catch(err => { console.error(err); toast('Không tải được AI: ' + err.message); });
startI18n();
window.__bs = { images, importFiles, select, fit, zoomAt, hiBase, aiAcne, pen, genPoly, samRegion, layerViaCopy, addLayer, regen, gen, workerJob, rw: () => rw }; // để tự kiểm thử
