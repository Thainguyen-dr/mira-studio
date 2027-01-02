// Mira Studio — giao diện: dải ảnh, phóng to/kéo, bảng chỉnh chân dung & màu, LUT, phông nền, preset, xuất ảnh
import { mkAgent } from './agent.js';
import * as E from './engine.js';
import { loadAI, analyze } from './ai.js';
import { loadSelect, selectAt } from './ai-select.js';
import { samOK, samPrep, samNeed, samAsk, samCrop, samMulti, samDrop, probCanvas, maskStats, autoSubject, pruneMatte } from './sam.js';
import * as O from './objsel.js';
import { whoFaces, maybeKid } from './who.js';
import { CAM_LOOKS } from './camlooks.js';
import { initPS, PSBOX, PSICO, PAINT, SHAPES } from './ps.js';
import { startI18n, setLang, LANGS, t, getLang } from './i18n.js';

const $ = id => document.getElementById(id);
const PREV = 2000, FULLMAX = 12000; // xuất ảnh: giữ nguyên độ phân giải gốc (tới 12000px)
const clone = o => structuredClone(o);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };

// ================= Định nghĩa bảng chỉnh =================
const FACE_G = [['f', 'Khuôn mặt', [['slim', 'Gọn mặt'], ['vline', 'Cằm V-line'], ['small', 'Mặt nhỏ hơn'], ['faceW', 'Chiều rộng khuôn mặt'], ['temple', 'Thái dương (hóp ↔ đầy)'], ['cheekb', 'Xương gò má (nở ↔ gọn)'], ['jawb', 'Hàm (nở ↔ gọn)'], ['hairline', 'Đường chân tóc (cao ↔ thấp)'], ['chin', 'Cằm ngắn ↔ dài'], ['foreW', 'Trán (hẹp ↔ rộng)']]],
  ['b', 'Lông mày', [['brow', 'Hạ ↔ nâng lông mày'], ['browT', 'Đuôi mày (xuôi ↔ xếch)'], ['browD', 'Khoảng cách lông mày']]], ['e', 'Mắt', [['eyes', 'Mắt to'], ['eyeH', 'Mắt mở cao'], ['eyeTilt', 'Đuôi mắt (xuôi ↔ xếch)'], ['eyeGap', 'Khoảng cách hai mắt'], ['eyeBal', 'Cân đối hai mắt', 0]]], ['n', 'Mũi', [['nose', 'Thon mũi'], ['noseL', 'Mũi ngắn ↔ dài'], ['noseB', 'Sống mũi thon'], ['noseTip', 'Đầu mũi nhỏ']]], ['w', 'Thân người', [['tallS', 'Tăng chiều cao', 0], ['bodyS', 'Thân người (đầy ↔ thon)'], ['waistS', 'Eo (đầy ↔ thon)'], ['armS', 'Cánh tay trần (đầy ↔ thon)'], ['legS', 'Chân (đầy ↔ thon)']]], ['m', 'Miệng', [['lipsize', 'Môi đầy'], ['lipU', 'Môi trên dày'], ['lipL', 'Môi dưới dày'], ['mouthW', 'Miệng hẹp ↔ rộng'], ['smile', 'Khóe môi cười']]]].map(g => [g[0], g[1], g[2].map(q => [q[0], q[1], q[2] ?? -100, 100, 1])]);
const FACE_ROWS = FACE_G.flatMap(g => g[2]);
const MK_G = [['theme', 'Trang điểm chủ đề', []], ['brow', 'Lông mày', [['mkBrow', 'Kẻ chân mày', 0, 100, 1]]], ['eye', 'Trang điểm mắt', [['mkShadow', 'Phấn mắt', 0, 100, 1], ['mkLiner', 'Kẻ mắt', 0, 100, 1]]], ['lash', 'Lông mi', [['mkLash', 'Chuốt mi (mascara)', 0, 100, 1]]], ['aegyo', 'Bọng mắt cười', [['mkAegyo', 'Bọng mắt cười', 0, 100, 1]]], ['cheek', 'Má hồng', [['mkBlush', 'Má hồng', 0, 100, 1]]], ['lip', 'Son môi', [['mkLip', 'Son môi', 0, 100, 1], ['mkGloss', 'Độ bóng son (lì ↔ bóng)', 0, 100, 1], ['mkOmbre', 'Son lòng môi (ombre)', 0, 100, 1], ['mkLipLine', 'Viền môi', 0, 100, 1]]], ['cont', 'Tạo khối', [['mkContour', 'Tạo khối', 0, 100, 1], ['mkHigh', 'Highlight (trán, sống mũi, cằm)', 0, 100, 1]]]];
// thứ tự và cách gom mục theo các app retouch hàng loạt: khuyết điểm → làm mịn → dáng mặt → mắt → răng môi → trang điểm
const PORTRAIT = [
  // thứ tự như các app retouch hàng loạt: vết trên da → sáng tối → nếp nhăn từ trán xuống cổ → cơ thể
  ['clean', 'Khuyết điểm', [['acne', 'Xóa khuyết điểm (mụn, thâm)', 0, 100], ['body', 'Xóa khuyết điểm da cơ thể', 0, 100], ['texture', 'Giữ kết cấu da', 0, 100], ['db', 'Làm mịn sáng tối (dodge & burn)', 0, 100], ['shine', 'Giảm bóng dầu', 0, 100], ['wrinkle', 'Xóa nếp nhăn toàn mặt', 0, 100, 1], ['wrFore', 'Xóa nếp nhăn trán', 0, 100, 1], ['wrFrown', 'Xóa nhăn giữa hai chân mày', 0, 100, 1], ['wrEye', 'Xóa nếp nhăn mắt', 0, 100, 1], ['eyeBag', 'Xóa bọng mắt', 0, 100, 1], ['dark', 'Xóa quầng thâm', 0, 100, 1], ['wrSmile', 'Xóa rãnh cười', 0, 100, 1], ['wrNeck', 'Xóa nếp nhăn cổ', 0, 100, 1], ['dblChin', 'Nọng cằm', 0, 100, 1], ['pitS', 'Giảm mỡ vùng nách', 0, 100, 1], ['strM', 'Xóa rạn da', 0, 100, 1]]],
  ['skin', 'Làm mịn da', [['smooth', 'Mịn da', 0, 100], ['skinFin', 'Bề mặt da (lì ↔ căng bóng)', -100, 100], ['skinGrain', 'Hạt da tự nhiên', 0, 100], ['even', 'Đều màu da', 0, 100], ['ivory', 'Da kem hồng (mặt, cổ, tay cùng một tông)', 0, 100], ['skinKeep', 'Màu da: kem ↔ giữ màu thật', -100, 100], ['clear', 'Da trong (bớt vàng, sáng trong)', 0, 100], ['whiten', 'Trắng da', 0, 100], ['rosy', 'Hồng hào', 0, 100], ['sculpt', 'Đánh khối da (gò má, sống mũi, quai hàm, cơ thể)', 0, 100]]],
  ['face', 'Định hình khuôn mặt', FACE_ROWS, 1],
  ['eyes', 'Mắt', [['eyebright', 'Mắt sáng', 0, 100, 1], ['irisL', 'Tròng đen trong và rõ', 0, 100, 1], ['eyeWhite', 'Lòng trắng sáng', 0, 100, 1], ['eyeVein', 'Xóa gân đỏ, ố vàng', 0, 100, 1], ['catchl', 'Đốm sáng trong mắt', 0, 100, 1], ['glare', 'Xóa phản chiếu mắt kính', 0, 100, 1]], 1],
  ['teeth', 'Răng, môi', [['teeth', 'Trắng răng', 0, 100, 1], ['teethFix', 'Khép khe răng, đều màu răng', 0, 100, 1], ['lipcolor', 'Môi tươi', 0, 100, 1]], 1],
  ['makeup', 'Trang điểm', MK_G.flatMap(g => g[2]), 1],
  ['hair', 'Tóc', [['hairShine', 'Bóng tóc', 0, 100], ['hairL', 'Tóc đậm ↔ sáng', -100, 100], ['hairD', 'Sợi tóc mềm ↔ rõ', -100, 100], ['hairGrey', 'Che tóc bạc', 0, 100], ['strayH', 'Dọn tóc con bay, lòa xòa', 0, 100], ['hairDye', 'Nhuộm màu tóc', 0, 100]]]
];
const COLOR = [
  ['wb', 'Cân bằng trắng', [['warm', 'Nhiệt độ', -100, 100], ['tint', 'Sắc thái', -100, 100]]],
  ['basic', 'Phơi sáng', [['exposure', 'Phơi sáng', -100, 100], ['contrast', 'Tương phản', -100, 100], ['bright', 'Độ sáng', -100, 100], ['sat', 'Độ bão hòa', -100, 100], ['vibrance', 'Độ rực', -100, 100]]],
  ['hdr', 'Dải sáng động (HDR)', [['highlights', 'Vùng sáng', -100, 100], ['shadows', 'Vùng tối', -100, 100], ['whites', 'Điểm trắng', -100, 100], ['blacks', 'Điểm đen', -100, 100]]],
  ['dhz', 'Khử mờ sương (Dehaze)', [['dehaze', 'Mức khử', -100, 100]]],
  ['shp', 'Làm nét', [['sharp', 'Độ nét', 0, 100]]],
  ['nr', 'Giảm nhiễu', [['nrL', 'Nhiễu sáng', 0, 100], ['nrC', 'Nhiễu màu', 0, 100]]],
  ['fx', 'Độ trong (Clarity)', [['clarity', 'Độ trong', -100, 100], ['structure', 'Chi tiết (Structure)', -100, 100], ['glow', 'Lung linh', 0, 100], ['fade', 'Phai màu', 0, 100]]],
  ['vigs', 'Viền tối (Vignetting)', [['vig', 'Tối viền', -100, 100]]],
  ['grn', 'Hạt phim (Film Grain)', [['grain', 'Lượng hạt', 0, 100]]]
];
// Các mục chỉnh chuyên sâu kiểu Capture One (đặt sau Đường cong / HSL)
const PRO = [
  ['skintone', 'Tông da đồng đều (Skin Tone)', [['skinGuard', 'Giữ màu da', 0, 100], ['stHue', 'Đều sắc da', 0, 100], ['stSat', 'Đều độ đậm', 0, 100], ['stLig', 'Đều độ sáng', 0, 100]]],
  ['levels', 'Levels', [['lvB', 'Điểm đen đầu vào', 0, 100], ['lvW', 'Điểm trắng đầu vào', 0, 100], ['lvG', 'Trung tính (gamma)', -100, 100], ['lvOB', 'Nâng đen đầu ra (matte)', 0, 100], ['lvOW', 'Hạ trắng đầu ra', 0, 100]]]
];
const ALL_ROWS = [...PORTRAIT, ...COLOR, ...PRO].flatMap(s => s[2]);
const BEAUTY = [
  ['Gốc', {}],
  ['Tự nhiên', { acne: 50, smooth: 25, db: 45, dark: 30, wrinkle: 20, even: 25, clear: 25, whiten: 5, rosy: 5, sharp: 12, eyebright: 15, teeth: 20 }],
  ['Studio', { acne: 70, body: 40, smooth: 35, db: 65, sculpt: 45, clear: 35, wrinkle: 45, dark: 55, even: 35, shine: 40, whiten: 15, sharp: 22, contrast: 10, clarity: 10, eyebright: 30, teeth: 35, lipcolor: 15 }],
  ['Hàn Quốc', { acne: 70, smooth: 40, db: 60, wrinkle: 35, dark: 50, even: 40, clear: 50, whiten: 20, rosy: 15, glow: 20, exposure: 6, contrast: -8, sat: -8, warm: -5, slim: 8, vline: 6, eyes: 6, lut: 'kr-pastel', lutAmt: 60, skinGuard: 100 }],
  ['Trong veo', { acne: 60, smooth: 45, dark: 35, whiten: 25, exposure: 10, contrast: 5, vibrance: 10, warm: -15, glow: 15, eyebright: 25 }],
  ['Cưới sang', { acne: 70, body: 50, smooth: 40, db: 65, sculpt: 45, clear: 40, wrinkle: 40, dark: 50, even: 40, shine: 50, whiten: 20, glow: 20, highlights: -20, shadows: 15, lut: 'cream', lutAmt: 70, skinGuard: 100 }],
  ['Kỷ yếu', { acne: 60, smooth: 45, dark: 40, even: 30, whiten: 20, rosy: 10, vibrance: 15, exposure: 5, lut: 'jp-portrait', lutAmt: 60, skinGuard: 100 }],
  ['Film ấm', { acne: 50, smooth: 30, lut: 'gold', lutAmt: 85, skinGuard: 70, grain: 25, vig: 20 }],
  ['Đen trắng', { acne: 60, smooth: 35, lut: 'de-mono', lutAmt: 100, vig: 20, grain: 15 }]
];
// Tự động làm đẹp kiểu retouch Trung Quốc: da đều màu đều sáng tối, trong, giữ lỗ chân lông, không bóp méo khuôn mặt
const AUTO = { acne: 55, body: 35, smooth: 30, db: 55, wrinkle: 25, dark: 40, even: 30, shine: 30, clear: 35, whiten: 6, rosy: 6, sharp: 12, eyebright: 15, teeth: 20, lipcolor: 6, slim: 0, vline: 0, chin: 0, eyes: 0, nose: 0, lipsize: 0, smile: 0 };
const BG_SW = ['#ffffff', '#f4f1ee', '#e9eef5', '#d6e4f0', '#1f3a5f', '#2b2b2b', '#c9302c', '#7fb6a4'];

// ================= Dựng bảng chỉnh =================
const row = ([k, l, a, b, ai]) => `<div class="row" ${ai ? 'data-ai="1"' : ''}><label for="${k}">${l}<output id="o-${k}">0</output></label><input type="range" id="${k}" data-k="${k}" min="${a}" max="${b}" value="0"></div>`;
const sec = (id, title, body, ai) => `<div class="sec" id="s-${id}"><h4><span>${title}${ai ? `<small class="aitag">AI</small>` : ''}</span><button class="rst" data-reset="${id}" title="Đưa các thanh trong mục này về mặc định"><span>Đặt lại</span></button></h4><div class="body">${body}</div></div>`;
// nhóm có hàng nút chọn (Khuôn mặt · Lông mày · Mắt…): mỗi lúc chỉ hiện các thanh của nút đang chọn
const chipG = (id, G) => `<div class="chg" data-cg="${id}">${G.map(([k, n], i) => `<button data-v="${k}" class="${i ? '' : 'on'}">${n}</button>`).join('')}</div>${G.map(([k, , R], i) => `<div class="cgp" data-cg="${id}" data-v="${k}"${i ? ' hidden' : ''}>${R.map(row).join('')}</div>`).join('')}`;
$('p-portrait').innerHTML = `<div class="pohead"><button id="pofold" class="sm">Thu gọn</button><button id="poreset" class="sm" title="Bỏ hết phần làm đẹp của ảnh đang xem">↺ Đặt lại tất cả</button></div><div class="body" id="poauto"><div class="lsc">Tự động làm đẹp cho</div><div class="seg nw scope"><button data-v="one">Ảnh đang xem</button><button data-v="sel">Ảnh đã tick</button><button data-v="all">Tất cả ảnh</button></div><p class="hint scopehint"></p><button id="auto" class="primary big-btn" disabled>✦ Tự động làm đẹp</button><button id="skinw" class="big-btn" title="Sạch mụn, đều sáng tối, đánh khối theo hướng sáng, mặt cổ tay cùng một tông kem hồng">✦ Da studio (kem hồng + đánh khối)</button><div id="begroup"></div><div id="befaces" hidden></div><p class="hint" id="aiinfo">AI nhận diện khuôn mặt và vùng da trên từng ảnh.</p></div>` +
  PORTRAIT.map(([id, t, rows, ai]) => sec(id, t, (id === 'clean' ? '<button id="aiacne" class="big-btn" disabled title="AI tìm nốt mụn trên mọi khuôn mặt rồi vẽ lại da thật (LaMa)">✦ AI xóa mụn cao cấp</button><p class="hint" id="aiacnehint">Xóa sạch nốt mụn, thâm bằng AI vẽ lại da. Mất vài giây mỗi khuôn mặt.</p>' : '') + (id === 'face' ? chipG('face', FACE_G) : id === 'makeup' ? chipG('mk', MK_G) : rows.map(row).join('')) + (id === 'clean' ? '<label class="chk"><input type="checkbox" id="skinOnly" checked> Chỉ áp lên vùng da</label><label class="chk"><input type="checkbox" id="keepMole" checked> Giữ nốt ruồi khi xóa mụn</label>' : ''), ai)).join('');
// ---- Trang điểm: bộ dựng sẵn + bảng màu son / má / phấn mắt ----
const MK0 = { mkLip: 0, mkGloss: 0, mkOmbre: 0, mkLipLine: 0, mkBlush: 0, mkShadow: 0, mkLiner: 0, mkLash: 0, mkAegyo: 0, mkBrow: 0, mkContour: 0, mkHigh: 0 };
const MK_LOOKS = [
  ['Không', MK0],
  ['Tự nhiên', { mkLash: 20, mkAegyo: 15, mkLip: 35, mkLipC: '#d0505c', mkGloss: 20, mkBlush: 28, mkBlushC: '#f39aa4', mkShadow: 15, mkShadowC: '#b98b78', mkLiner: 20, mkBrow: 20, mkContour: 18, mkHigh: 25 }],
  ['Tông đào', { mkOmbre: 25, mkLash: 25, mkAegyo: 25, mkLip: 45, mkLipC: '#ee7a68', mkGloss: 45, mkBlush: 45, mkBlushC: '#f7a488', mkShadow: 30, mkShadowC: '#e0a184', mkLiner: 18, mkBrow: 18, mkContour: 10, mkHigh: 30 }],
  ['Hàn Quốc', { mkOmbre: 60, mkLash: 25, mkAegyo: 40, mkLip: 30, mkLipC: '#e8616a', mkGloss: 55, mkBlush: 35, mkBlushC: '#f6a08c', mkShadow: 20, mkShadowC: '#c99383', mkLiner: 25, mkBrow: 20, mkContour: 15, mkHigh: 35 }],
  ['Nhật Bản', { mkOmbre: 40, mkLash: 35, mkAegyo: 45, mkLip: 32, mkLipC: '#d9586a', mkGloss: 35, mkBlush: 55, mkBlushC: '#f58f98', mkShadow: 22, mkShadowC: '#c98d80', mkLiner: 28, mkBrow: 12, mkContour: 6, mkHigh: 22 }],
  ['Âu Mỹ', { mkLash: 65, mkLipLine: 35, mkLip: 55, mkLipC: '#a8574f', mkGloss: 12, mkBlush: 28, mkBlushC: '#d98672', mkShadow: 55, mkShadowC: '#8a5a44', mkLiner: 55, mkBrow: 50, mkContour: 60, mkHigh: 50 }],
  ['Trung Hoa', { mkLash: 40, mkAegyo: 35, mkLipLine: 20, mkLip: 65, mkLipC: '#c82a32', mkGloss: 35, mkBlush: 40, mkBlushC: '#f27f8a', mkShadow: 35, mkShadowC: '#b35e4c', mkLiner: 45, mkBrow: 35, mkContour: 35, mkHigh: 40 }],
  ['Cô dâu', { mkLash: 45, mkAegyo: 25, mkLipLine: 15, mkLip: 55, mkLipC: '#d4485a', mkGloss: 40, mkBlush: 35, mkBlushC: '#f48b98', mkShadow: 30, mkShadowC: '#c08070', mkLiner: 40, mkBrow: 30, mkContour: 30, mkHigh: 45 }],
  ['Tiểu thư', { mkLash: 45, mkAegyo: 30, mkLipLine: 10, mkLip: 50, mkLipC: '#c4465c', mkGloss: 30, mkBlush: 38, mkBlushC: '#ee8fa0', mkShadow: 32, mkShadowC: '#b98190', mkLiner: 38, mkBrow: 28, mkContour: 24, mkHigh: 38 }],
  ['Trong trẻo', { mkLash: 12, mkAegyo: 20, mkLip: 22, mkLipC: '#e27a80', mkGloss: 60, mkBlush: 22, mkBlushC: '#f7aab0', mkShadow: 8, mkShadowC: '#d4a896', mkLiner: 8, mkBrow: 14, mkHigh: 35 }],
  ['Nắng hồng', { mkOmbre: 20, mkLash: 25, mkLip: 38, mkLipC: '#d9604e', mkGloss: 30, mkBlush: 60, mkBlushC: '#ee8468', mkShadow: 28, mkShadowC: '#c07f5c', mkLiner: 18, mkBrow: 22, mkContour: 26, mkHigh: 32 }],
  ['Quyến rũ', { mkLash: 55, mkLipLine: 30, mkLip: 65, mkLipC: '#a8283c', mkGloss: 45, mkBlush: 26, mkBlushC: '#dd6f7c', mkShadow: 45, mkShadowC: '#8e5348', mkLiner: 60, mkBrow: 38, mkContour: 42, mkHigh: 42 }],
  ['Tiệc tối', { mkLash: 60, mkLipLine: 35, mkLip: 75, mkLipC: '#9e1f3a', mkGloss: 20, mkBlush: 35, mkBlushC: '#e3687a', mkShadow: 55, mkShadowC: '#7a4a3c', mkLiner: 70, mkBrow: 45, mkContour: 50, mkHigh: 45 }],
  ['Cá tính', { mkLash: 50, mkLipLine: 25, mkLip: 60, mkLipC: '#8c2b2b', mkGloss: 5, mkBlush: 15, mkBlushC: '#c98474', mkShadow: 60, mkShadowC: '#6b4a40', mkLiner: 75, mkBrow: 50, mkContour: 55, mkHigh: 25 }],
  ['Trung niên', { mkLash: 20, mkLip: 45, mkLipC: '#b5525b', mkGloss: 10, mkBlush: 24, mkBlushC: '#e3907f', mkShadow: 15, mkShadowC: '#a87c6a', mkLiner: 22, mkBrow: 35, mkContour: 12, mkHigh: 12 }],
  ['Nam nhẹ', { mkLip: 14, mkLipC: '#b5525b', mkBrow: 30, mkContour: 28, mkHigh: 12 }]
];
// kiểu trang điểm × mức độ → các thanh son, phấn… (mức 100 = đúng công thức gốc của kiểu)
function mkSet(p, keepC) { const L = MK_LOOKS.find(l => l[0] === p.mkLook)?.[1], k = (p.mkAmt ?? 80) / 100; Object.assign(p, MK0); if (L) for (const [q, v] of Object.entries(L)) if (typeof v === 'number') p[q] = Math.round(v * k); else if (!keepC) p[q] = v; }
const SW = { mkBrowC: ['#4a3428', '#2e2420', '#6b4a36', '#7a5a48', '#3a3a3a'], mkLipC: ['#d0505c', '#c82a32', '#e8616a', '#9e1f3a', '#d4485a', '#b5525b', '#f07a74', '#8c2b2b'], mkBlushC: ['#f39aa4', '#f27f8a', '#f6a08c', '#e3687a', '#f4b2a0', '#ec8a9c'], mkShadowC: ['#b98b78', '#b35e4c', '#c99383', '#7a4a3c', '#a87c90', '#c4a07a'], hairC: ['#5a3a28', '#3a2620', '#7a4a2e', '#96683f', '#6e2b2b', '#5e5650', '#b08a5e', '#d8b070'] };
{
  const body = $('s-makeup').querySelector('.body');
  body.querySelector('.cgp[data-v=theme]').innerHTML = `${row(['mkAmt', 'Mức độ', 0, 100, 1])}<div class="mklooks" id="mklooks">${MK_LOOKS.map(([n], i) => `<button data-mk="${i}" title="${n}">${i ? '<canvas width="96" height="96"></canvas>' : '<i>⊘</i>'}<span>${n}</span></button>`).join('')}</div><p class="hint" id="mkno" hidden>Ảnh này AI chưa thấy khuôn mặt nên chưa xem thử được kiểu trang điểm.</p><p class="hint">Màu son, phấn chỉ đổi sắc màu, giữ nguyên vân môi và kết cấu da.</p>`;
  const sw = (id) => `<div class="sw mksw">${SW[id].map(c => `<button data-mkc="${id}" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}<input type="color" id="${id}" title="Chọn màu khác"></div>`;
  for (const [k, id] of [['mkLip', 'mkLipC'], ['mkBlush', 'mkBlushC'], ['mkShadow', 'mkShadowC'], ['mkBrow', 'mkBrowC'], ['hairDye', 'hairC']]) $(k).closest('.row').insertAdjacentHTML('afterend', sw(id));
  document.querySelectorAll('#mklooks button').forEach(b => b.onclick = () => { const x = im(); if (!x) return; const n = MK_LOOKS[+b.dataset.mk][0], c = batchDo('Trang điểm: ' + n, y => { y.params.mkLook = +b.dataset.mk ? n : ''; y.params.mkAmt = x.params.mkAmt ?? 80; mkSet(y.params); }); loadParams(); invalidateHi(); req(); if (c > 1) toast(`Đã trang điểm ${c} ảnh`); });
  document.querySelectorAll('.chg button').forEach(b => b.onclick = () => { const g = b.parentElement.dataset.cg; b.parentElement.querySelectorAll('button').forEach(q => q.classList.toggle('on', q === b)); document.querySelectorAll(`.cgp[data-cg=${g}]`).forEach(p => p.hidden = p.dataset.v !== b.dataset.v); if (b.dataset.v === 'theme') thumbsSoon(); });
  document.querySelectorAll('[data-mkc]').forEach(b => b.onclick = () => { const x = im(); if (!x) return; x.params[b.dataset.mkc] = b.dataset.c; $(b.dataset.mkc).value = b.dataset.c; commit(x, b.dataset.mkc === 'hairC' ? 'Màu tóc' : 'Màu trang điểm'); invalidateHi(); req(); });
  // ô chọn màu tự do: kéo tới đâu thấy tới đó, thả ra mới ghi vào lịch sử
  document.querySelectorAll('.mksw input[type=color]').forEach(c => { c.oninput = () => { const x = im(); if (!x) return; x.params[c.id] = c.value; invalidateHi(); req(); }; c.onchange = () => { const x = im(); if (!x) return; x.params[c.id] = c.value; commit(x, c.id === 'hairC' ? 'Màu tóc' : 'Màu trang điểm'); invalidateHi(); req(); }; });
}
// chọn khuôn mặt để chỉnh dáng riêng
$('s-hair').querySelector('.body').insertAdjacentHTML('afterbegin', '<div id="hrfaces" class="fpick" hidden></div>');
$('hrfaces').onclick = e => { const b = e.target.closest('button'), x = im(); if (!b || !x) return; const i = +b.dataset.f, o = x.params.hairOff || []; x.params.hairOff = o.includes(i) ? o.filter(k => k !== i) : [...o, i].sort((p, q) => p - q); commit(x, 'Chọn người chỉnh tóc'); faceChips(); invalidateHi(); req(); };
$('s-makeup').querySelector('.body').insertAdjacentHTML('afterbegin', '<div id="mkfaces" class="fpick" hidden></div>');
$('mkfaces').onclick = e => { const b = e.target.closest('button'), x = im(); if (!b || !x) return; const i = +b.dataset.f, p = x.params, on = E.mkIs(p, x.ai, i), del = L => (L || []).filter(k => k !== i), add = L => [...del(L), i].sort((u, v) => u - v);
  p.mkOff = on ? add(p.mkOff) : del(p.mkOff); p.mkOn = del(p.mkOn); if (!on && !E.mkIs(p, x.ai, i)) p.mkOn = add(p.mkOn); // người thuộc nhóm không trang điểm vẫn bật riêng được
  commit(x, 'Chọn mặt trang điểm'); faceChips(); invalidateHi(); req(); };
$('s-face').querySelector('.body').insertAdjacentHTML('afterbegin', '<div class="fsel"><span>Áp dụng cho</span><div class="seg" id="fchips"></div></div><p class="hint" id="fhint">Bấm vào một khuôn mặt trên ảnh hoặc chọn ở đây để chỉnh riêng mặt đó.</p>');
// ---- Các thẻ chỉnh kiểu phần mềm chuyên nghiệp: Ánh sáng · Màu · Chi tiết · Lớp (mỗi thẻ gồm các mục gập/mở được) ----
const SI = { pick: '<svg viewBox="0 0 24 24"><path d="m2 22 2-1 9-9-2-2-9 9zM14 4l6 6M17 2a2.8 2.8 0 0 1 4 4l-3 3-4-4z"/></svg>', wand: '<svg viewBox="0 0 24 24"><path d="m3 21 12-12M14 4l1-2 1 2 2 1-2 1-1 2-1-2-2-1zM20 11l.5-1 .5 1 1 .5-1 .5-.5 1-.5-1-1-.5z"/></svg>', copy: '<svg viewBox="0 0 24 24"><path d="M13 11 20 4M14 4h6v6M11 13l-7 7M10 20H4v-6"/></svg>', back: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>', list: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>', dots: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/></svg>', sl: '<svg viewBox="0 0 24 24"><path d="M3 8h9M18 8h3M3 16h3M12 16h9"/><circle cx="15" cy="8" r="2.5"/><circle cx="9" cy="16" r="2.5"/></svg>' };
const SDEF = Object.fromEntries([...COLOR, ...PRO].map(s => [s[0], s]));
const S = id => { const [, t, rows] = SDEF[id]; const R = (RAWIN[id] || []).map(rowR).join(''), pre = id === 'wb' ? `<div class="wbm">${pick('wbmode', 'Chế độ', [['shot', 'Như lúc chụp'], ['auto', 'Tự động'], ['day', 'Nắng'], ['cloud', 'Trời mây'], ['shade', 'Bóng râm'], ['tung', 'Đèn vàng'], ['fluo', 'Đèn huỳnh quang'], ['flash', 'Đèn flash'], ['custom', 'Tùy chỉnh']])}<button id="wbpick" class="ic" title="Ống hút: bấm vào chỗ trắng / xám trên ảnh để cân lại màu">${SI.pick}</button></div>` : id === 'fx' ? pick('clarM', 'Kiểu', [['nat', 'Tự nhiên'], ['pun', 'Nổi (Punch)'], ['neu', 'Trung tính'], ['cla', 'Cổ điển']]) : '', post = id === 'vigs' ? pick('vigM', 'Kiểu', [['elip', 'Elip theo ảnh'], ['crop', 'Elip theo khung cắt'], ['circ', 'Tròn']]) : ''; return sec(id, t, pre + (id === 'hdr' ? rows.map(row).join('') + R : R + rows.map(row).join('')) + post); };
const RAW_ROWS = [['raw.amt', 'Độ đậm hồ sơ', 0, 100], ['raw.boost', 'Đường cong gốc', 0, 100]], rowR = a => row(a).replace('class="row"', 'class="row rawr"');
// thanh RAW nằm đúng mục của nó như Capture One (Kelvin ở Cân bằng trắng, EV ở Phơi sáng…), ảnh JPEG thì không hiện
const RAWSEC = { raw: ['amt', 'boost'], wb: ['temp', 'tint'], basic: ['exp'], hdr: ['hl', 'sh'], shp: ['sharp'], nr: ['nrL', 'nrC'], lens: ['lens', 'lc'] };
const RAWIN = { wb: [['raw.temp', 'Kelvin', 2000, 12000], ['raw.tint', 'Sắc thái', -150, 150]], basic: [['raw.exp', 'Phơi sáng', -300, 300]], hdr: [['raw.hl', 'Cứu vùng cháy', 0, 100], ['raw.sh', 'Cứu vùng tối', 0, 100]], shp: [['raw.sharp', 'Nét từ RAW', 0, 100]], nr: [['raw.nrL', 'Nhiễu sáng RAW', 0, 100], ['raw.nrC', 'Nhiễu màu RAW', 0, 100]] };
const pick = (id, l, o) => `<div class="row lone sel"><label for="${id}">${l}</label><select id="${id}">${o.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>`;
const LYIND = '<div class="lyind"><span>Đang chỉnh:</span><b class="lyname">Toàn ảnh</b><button class="lygo sm" title="Chọn lớp khác ở bảng Lớp">Đổi lớp</button></div>';
// bánh xe màu: [khóa màu, khóa đậm nhạt, khóa độ sáng, tên]
const WHEELS = [['shH', 'shS', 'shL', 'Vùng tối'], ['mdH', 'mdS', 'mdL', 'Trung tính'], ['hiH', 'hiS', 'hiL', 'Vùng sáng'], ['maH', 'maS', null, 'Tổng thể']];
const hid = k => `<input type="range" class="hidk" id="${k}" data-k="${k}" min="0" max="${k.endsWith('H') ? 360 : 100}" value="0" hidden>`;
const wheelsHTML = `<p class="hint">Kéo chấm trong bánh xe để nhuộm màu cho từng vùng. Kéo càng xa tâm màu càng đậm. Nhấp đúp để đưa về giữa. Thanh dưới mỗi bánh xe chỉnh độ sáng của vùng đó.</p><div class="wheels">${WHEELS.map(([h, s, l, n]) => `<div class="wh"><div class="whn">${n}</div><canvas class="wc" data-h="${h}" data-s="${s}" width="260" height="260"></canvas>${hid(h)}${hid(s)}${l ? `<input type="range" class="wl" id="${l}" data-k="${l}" min="-100" max="100" value="0" title="Độ sáng ${n.toLowerCase()}">` : '<div class="wl"></div>'}</div>`).join('')}</div>${row(['bal', 'Tối ↔ sáng', -100, 100])}`;
const CE_ROWS = [['ce.w', 'Độ rộng vùng màu', 4, 90], ['ce.f', 'Độ mềm', 0, 100], ['ce.dh', 'Xoay sắc độ', -100, 100], ['ce.ds', 'Độ bão hòa', -100, 100], ['ce.dl', 'Độ sáng', -100, 100]];
const ceHTML = `<canvas id="cewh" width="520" height="520" title="Kéo trong vùng: xoay sang màu khác · kéo cạnh: rộng / hẹp"></canvas>
  <div class="cebar"><button data-m="cpick" class="tbtn" id="cepick">⌖ Hút màu trên ảnh <kbd>I</kbd></button><label class="chk"><input type="checkbox" id="ceview"> Xem vùng màu</label></div>
  <div id="celist" class="celist"></div><div id="cesl">${CE_ROWS.map(row).join('')}</div>`;
$('p-light').innerHTML = LYIND +
  sec('raw', 'Đặc tính gốc', pick('rawlook', 'Hồ sơ màu', [['1', 'Studio: trong, da ấm'], ['2', 'Theo máy ảnh'], ['0', 'Trung tính (macOS)']]) + RAW_ROWS.map(row).join('')) +
  S('wb') + S('basic') + S('hdr') + S('fx') + S('dhz') + sec('levels', 'Levels', `<div class="seg" id="lvch">${[['rgb', 'RGB'], ['r', 'Đỏ'], ['g', 'Lục'], ['b', 'Lam']].map(([v, l], i) => `<button data-v="${v}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div><div class="lvn"><input data-i="3" title="Đen đầu ra"><span></span><input data-i="4" title="Trắng đầu ra"></div><canvas id="lvc" width="640" height="250"></canvas><div class="lvn"><input data-i="0" title="Đen đầu vào"><input data-i="2" title="Trung tính (gamma)"><input data-i="1" title="Trắng đầu vào"></div><div hidden>${SDEF.levels[2].map(row).join('')}</div>`) +
  sec('curves', 'Đường cong (Curves)', `<div class="seg" id="cch">${[['rgb', 'RGB'], ['l', 'Độ sáng'], ['r', 'Đỏ'], ['g', 'Lục'], ['b', 'Lam']].map(([v, l], i) => `<button data-v="${v}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div><canvas id="curve" width="600" height="450"></canvas><p class="hint">Bấm để thêm điểm, kéo để uốn đường cong, nhấp đúp vào điểm để xóa. <b>Độ sáng</b>: đổi sáng tối mà không làm lệch màu.</p>`) +
  sec('cbal', 'Cân bằng màu (Color Balance)', wheelsHTML) + S('vigs') +
  sec('ced', 'Color Editor', `<div class="seg" id="cetab"><button data-v="hsl">Cơ bản</button><button data-v="adv" class="on">Nâng cao</button><button data-v="skintone">Màu da</button></div>
    <div class="ctab" data-ct="hsl" id="s-hsl" hidden><div class="dots" id="hdots">${E.HSL_BANDS.map(([k, l, , c], i) => `<button data-i="${i}" title="${l}" style="background:${c}" class="${i ? '' : 'on'}"></button>`).join('')}</div><div id="hname" class="hint"></div>${row(['hslH', 'Sắc độ (Hue)', -100, 100])}${row(['hslS', 'Bão hòa', -100, 100])}${row(['hslL', 'Độ sáng', -100, 100])}</div><div class="ctab" data-ct="adv">${ceHTML}</div><div class="ctab" data-ct="skintone" id="s-skintone" hidden><p class="hint">Kéo màu da trong ảnh về gần nhau: hết loang vàng, đỏ.</p>${SDEF.skintone[2].map(row).join('')}</div>`);
$('p-detail').innerHTML = LYIND + S('shp') + S('nr') + sec('lens', 'Ống kính (Lens)', `<label class="chk maconly"><input type="checkbox" id="rawlens" checked> Sửa méo & tối góc của ống kính</label><label class="chk" id="rawlcL" hidden><input type="checkbox" id="rawlc"> Sửa méo theo thông số máy Sony ghi trong ảnh</label><p class="hint maconly" id="nolens" hidden>macOS chưa có thông số của ống kính này nên không tự sửa được.</p>`) + S('grn');
const LI = { sub: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" opacity=".5"/><circle cx="12" cy="10" r="3" fill="currentColor"/><path d="M6 20c1-4 3-5 6-5s5 1 6 5z" fill="currentColor"/></svg>', bg: '<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z" fill="currentColor" opacity=".55"/><circle cx="12" cy="10" r="3" fill="var(--p2)"/><path d="M6 21c1-4 3-5 6-5s5 1 6 5z" fill="var(--p2)"/></svg>', face: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="7"/><path d="M5 12c1-7 13-7 14 0-4 0-6-1-7-3-1 2-3 3-7 3zM10 15h.1M14 15h.1"/></svg>', brush: '<svg viewBox="0 0 24 24"><path d="M18 2l4 4-10 10-4-4zM8 12c-3 0-5 2-5 5 0 1-1 3-2 3 2 1 5 1 7-1s2-5 0-7"/></svg>', quick: '<svg viewBox="0 0 24 24"><path d="M18 5l3 3-8 8-4-4zM9 12c-3 0-4 2-4 4 0 1-1 2-2 2 2 1 4 1 6-1s2-4 0-5"/><path d="M5 2v4M3 4h4M10 3v2M9 4h2"/></svg>', lin: '<svg viewBox="0 0 24 24"><defs><linearGradient id="lgA"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><rect x="4" y="4" width="16" height="16" fill="url(#lgA)" stroke-width="1"/></svg>', rad: '<svg viewBox="0 0 24 24"><defs><radialGradient id="lgB"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient></defs><circle cx="12" cy="12" r="9" fill="url(#lgB)" stroke="none"/></svg>', heal: '<svg viewBox="0 0 24 24"><rect x="2" y="8" width="20" height="8" rx="4" transform="rotate(-40 12 12)"/><path d="M11 11h.1M13 13h.1M13 11h.1M11 13h.1"/></svg>', clone: '<svg viewBox="0 0 24 24"><path d="M9 3h6v5l3 3H6l3-3zM5 13h14v4H5zM7 21h10"/></svg>', er: '<svg viewBox="0 0 24 24"><path d="m8 20-4-4 11-11 5 5-10 10zM4 21h16"/></svg>' };
$('p-layers').innerHTML = `<div class="sec" id="s-gen" hidden><h4><span>Lớp ảnh & lớp tạo sinh</span></h4><div class="body"><p class="hint">Mỗi lần Generative Fill là một lớp riêng đè lên ảnh gốc. Bấm ảnh nhỏ để chọn phương án, ● để ẩn/hiện, ↻ tạo thêm phương án, ✕ xóa lớp. Lớp ⧉ là lớp tách từ vùng chọn: bấm ✥ để dời, phóng to thu nhỏ.</p><div id="gllist"></div></div></div><div class="sec" id="s-layers"><h4><span>Lớp & Mask</span></h4><div class="body">
  <div class="lyq"><button id="lysub" title="AI tách người, tạo lớp chỉ áp cho người">${LI.sub}<span>Chủ thể</span></button><button id="lybg" title="Tạo lớp chỉ áp cho phông nền">${LI.bg}<span>Nền</span></button><button id="lyppl" title="Tạo lớp cho da, tóc, quần áo của từng người">${LI.face}<span>Người</span>▾</button></div>
  <div class="lyt"><button id="lyopt" title="Tùy chọn mask: giới hạn theo độ sáng, theo màu">${SI.sl}</button><span class="sp"></span><button id="lytb" title="Cọ vẽ mask (K)">${LI.brush}</button><button id="lytq" title="Chọn nhanh: cọ tự bám mép vật thể">${LI.quick}</button><button id="lytl" title="Gradient thẳng">${LI.lin}</button><button id="lytr" title="Gradient tròn">${LI.rad}</button><i></i><button id="lyth" title="Xóa mụn, khuyết điểm">${LI.heal}</button><button id="lytc" title="Chép vùng ảnh (Clone)">${LI.clone}</button><i></i><button id="lyte" title="Tẩy mask">${LI.er}</button></div>
  <div class="lyh"><span>Lớp</span><button id="lyplus" title="Thêm lớp">＋▾</button><button id="lyminus" title="Xóa lớp đang chọn">－</button></div>
  <div id="lyrs"></div>
  <div id="ly-opw" class="row"><label for="ly-op">Độ mờ<output id="o-ly-op">100</output></label><input type="range" id="ly-op" min="0" max="100" value="100"></div>
  <div class="lyq two"><button id="lycomb" title="Đảo, chép, cộng, trừ, giao mask với lớp khác">Gộp mask ▾</button><button id="lyref" title="Bám mép theo ảnh, làm mềm viền mask">Tinh chỉnh mask…</button></div>
  <div hidden><div class="lbtns l3"><button id="ly-add" title="Lớp chỉ áp lên vùng đang chọn (chủ thể, vật thể…) ở thẻ Tách nền">+ Từ vùng chọn</button><button id="ly-addinv" title="Lớp cho phần ngoài vùng chọn (nền)">+ Cho nền</button><button id="ly-brush" title="Lớp trống — tự tô mask bằng cọ">+ Cọ vẽ</button><button id="ly-glin" title="Gradient thẳng — vd. làm tối bầu trời">+ Gradient thẳng</button><button id="ly-grad" title="Gradient tròn — vd. làm sáng khuôn mặt, tối viền">+ Gradient tròn</button><button id="ly-full" title="Lớp cho cả ảnh — dùng kèm giới hạn độ sáng / màu bên dưới">+ Cả ảnh</button></div></div>
  <p class="hint" id="ly-hint">Mỗi lớp có mask và thông số màu riêng. Chọn một lớp rồi chỉnh ở các thẻ Ánh sáng / Màu / Chi tiết, chỉ vùng của lớp đó thay đổi.</p></div></div>
  <div class="sec" id="s-lmask"><h4><span>Mask của lớp</span></h4><div class="body">
   <div class="tgrid"><button data-m="lbrush" class="tbtn" title="Tô để thêm vùng vào mask · giữ ⌥ để xóa bớt (cọ dùng Cỡ cọ / Độ mềm ở thanh trên)">✎ Tô mask <kbd>K</kbd></button><button data-m="lgrad" class="tbtn" title="Kéo trên ảnh để đặt gradient của lớp">⇲ Đặt gradient <kbd>G</kbd></button></div>
   <div id="ly-gfw">${row(['ly.gf', 'Độ mềm gradient tròn', 2, 100])}</div>
   <label class="chk" style="margin:6px 0 10px"><input type="checkbox" id="ly-show"> Hiện mask của lớp (đỏ = vùng được chỉnh)</label>
   <div class="msk"><b>Giới hạn theo độ sáng (Luma Range)</b><label class="chk"><input type="checkbox" id="rl-on"> Bật</label></div>
   ${row(['ly.lo', 'Từ độ sáng', 0, 255])}${row(['ly.hi', 'Đến độ sáng', 0, 255])}${row(['ly.ls', 'Độ mềm', 1, 80])}
   <div class="msk"><b>Giới hạn theo màu</b><label class="chk"><input type="checkbox" id="rh-on"> Bật</label></div>
   <div class="cebar"><button id="rhpick">⌖ Hút màu cho lớp</button><span class="rhsw" id="rhsw"></span></div>
   ${row(['ly.hw', 'Độ rộng vùng màu', 4, 90])}</div></div>`;
$('p-lut').innerHTML = `<div class="body" style="padding-top:12px"><p class="hint">Phong cách màu kiểu máy ảnh và phim, tự pha sẵn. Có LUT chính hãng (tệp .cube) thì bấm <b>Nhập LUT</b>.</p>
  <div class="lsc">Áp LUT cho</div><div class="seg nw scope" id="lutscope"><button data-v="one">Ảnh đang xem</button><button data-v="sel">Ảnh đã tick</button><button data-v="all">Tất cả ảnh</button></div><p class="hint scopehint"></p>
  ${row(['lutAmt', 'Độ mạnh LUT', 0, 100])}
  <div class="grid2 lbtns"><button id="cubepick">+ Nhập LUT (.cube)</button><button id="lutsync" title="Chép LUT và độ mạnh LUT của ảnh đang xem sang các ảnh theo lựa chọn ở trên">⇉ Đồng bộ LUT này</button></div>
  <div class="seg nw lgrp" id="lutgrp"><button data-g="" class="on">Tất cả</button><button data-g="cam">Máy ảnh</button><button data-g="film">Phim màu</button><button data-g="bw">Đen trắng</button><button data-g="cine">Điện ảnh</button><button data-g="cube">Đã nhập</button></div>
  <div class="grid3" id="luts"></div><p class="hint">Phong cách máy ảnh &amp; phim do Mira tự pha theo đặc trưng màu (không phải LUT chính hãng). Các hãng máy ảnh có phát hành LUT chính thức (tệp .cube) — tải về rồi bấm <b>+ Nhập LUT</b> là dùng được.</p></div>`;
$('p-bg').innerHTML = `<div class="body" style="padding-top:12px"><p class="need" id="bgneed">AI tự tách người khỏi nền, không cần tô tay.</p></div>` +
  sec('sel', 'Chọn vùng', `<div class="tgrid">
      <button id="selsubj" title="Chỉ giữ người (các vùng có khuôn mặt), bỏ vật thể khác — Select Subject">✦ Chọn chủ thể</button>
      <button data-m="subject" class="tbtn" title="Bấm: chọn cả vật · quét: mọi vật nét đi qua · khoanh vòng: vật bên trong · ⌥: bỏ · ⇧: chỉ giữ — Object Selection (A)">◎ Chọn vật thể <kbd>A</kbd></button>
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
$('p-preset').innerHTML = `<div class="body" style="padding-top:12px"><p class="hint"><b>Preset</b> áp toàn bộ thông số. <b>Style màu</b> (cưới, Leica, Sony) và Style anh tự lưu chỉ chứa các nhóm anh chọn (vd. ánh sáng + màu) nên áp lên ảnh nào cũng giữ nguyên phần chỉnh da, nền của ảnh đó.</p>
  <div class="inline"><input id="pname" placeholder="Tên preset / style mới"><button id="psave" title="Lưu toàn bộ thông số">Lưu preset</button><button id="stsave" title="Chọn nhóm thông số để lưu thành Style">Lưu Style…</button></div>
  <div class="lsc">Áp Preset / Style cho</div><div class="seg nw scope"><button data-v="one">Ảnh đang xem</button><button data-v="sel">Ảnh đã tick</button><button data-v="all">Tất cả ảnh</button></div><p class="hint scopehint"></p>
  <label class="chk" id="tskl"><input type="checkbox" id="tskin"> Style cưới kèm luôn cách làm da studio</label>
  <div class="grid3" id="presets"></div></div>`;
document.querySelectorAll('.sec>h4').forEach(h => h.addEventListener('click', e => { if (!e.target.closest('.rst')) h.parentElement.classList.toggle('closed'); }));

// ================= Trạng thái =================
const images = []; let cur = -1, tool = 'move', showOrig = false, split = false, splitX = .5, showMarks = false, bgImg = null, clip = null, group = 0, hslBand = 0, curveCh = 'rgb';
let cubes = {}, userPresets = store.get('mira.presets', []);
// tv = phiên bản công thức sáng tối (xem engine.js). Thông số lưu từ bản cũ chưa có tv: nếu có dùng phần bị đổi công thức thì đánh dấu 1 để giữ nguyên màu cũ
const TV = E.DEFAULTS.tv, litOld = p => p.exposure > 0 || p.contrast > 0 || p.highlights < 0 || p.vibrance > 0 || Object.values(p.hsl || {}).some(v => v[2]) || (p.ce || []).some(c => c.dl) || p.stLig > 0, tvOld = p => { if (p && p.tv == null && (litOld(p) || p.lut)) p.tv = 1; return p; };
userPresets.forEach(u => tvOld(u.params));
const im = () => images[cur];
const env = () => ({ bgImg, cubes, lmasks: im()?.lmask });
const cv = $('cv'), ctx = cv.getContext('2d', { willReadFrequently: true }), ov = $('ov'), octx = ov.getContext('2d'), vp = $('vp'), layer = $('layer');
const cloneID = d => new ImageData(new Uint8ClampedArray(d.data), d.width, d.height);
const bandKey = () => E.HSL_BANDS[hslBand][0];
let selFace = -1, layerSel = -1; // layerSel: lớp chỉnh màu đang chọn (−1 = toàn ảnh)
const curLayer = (x = im()) => layerSel >= 0 ? x?.params.layers?.[layerSel] || null : null;
const cp = (x = im()) => curLayer(x)?.p || x.params; // nơi ghi thông số màu (toàn ảnh hoặc lớp)
const lkBase = k => k.startsWith('hsl') ? 'hsl' : k.startsWith('ce.') ? 'ce' : k in E.DEFAULTS.grade ? 'grade' : k;
const toLayer = (p, k) => p === im()?.params && curLayer() && E.LAYER_KEYS.includes(lkBase(k)) ? curLayer().p : p;
const getK0 = (p, k) => (p = toLayer(p, k), 0) || k.startsWith('edge.') ? (p.edge?.[k.slice(5)] ?? E.DEFAULTS.edge[k.slice(5)]) : selFace >= 0 && E.FACE_KEYS.includes(k) ? (p.faceAdj?.[selFace]?.[k] ?? p[k]) : k === 'hslH' ? p.hsl[bandKey()][0] : k === 'hslS' ? p.hsl[bandKey()][1] : k === 'hslL' ? p.hsl[bandKey()][2] : k in E.DEFAULTS.grade ? (p.grade[k] ?? E.DEFAULTS.grade[k]) : p[k];
// RAW, chỉnh màu nâng cao (ce.*), mask lớp (ly.*) — thêm vào getK / setK chung
const RAW0 = { exp: 0, temp: null, tint: null, hl: 0, sh: 0, boost: 100, nrL: 0, nrC: 0, sharp: 0, lens: 1, lc: 0, look: null, amt: 100 }, CE0 = { w: 24, f: 50, dh: 0, ds: 0, dl: 0 };
let ceSel = 0;
const LY_MAP = { lo: ['rl', 'lo', 0], hi: ['rl', 'hi', 255], ls: ['rl', 's', 20], hw: ['rh', 'w', 24], gf: ['g', 'f', 50] };
function getK(p, k) {
  if (k.startsWith('raw.')) { const q = k.slice(4), v = p.raw?.[q] ?? RAW0[q]; return v ?? (q === 'temp' ? Math.round(im()?.raw?.temp || 5500) : q === 'tint' ? Math.round(im()?.raw?.tint || 0) : 0); }
  if (k.startsWith('ce.')) { p = toLayer(p, k); return p.ce?.[ceSel]?.[k.slice(3)] ?? CE0[k.slice(3)]; }
  if (k.startsWith('ly.')) { const L = curLayer(), [o, f, d] = LY_MAP[k.slice(3)]; const v = L?.[o]?.[f]; return v == null ? d : o === 'g' ? Math.round(v * 100) : v; }
  return getK0(p, k);
}
function setK(p, k, v) {
  if (k.startsWith('raw.')) { p.raw = { ...RAW0, ...(p.raw || {}), [k.slice(4)]: v }; return; }
  if (k.startsWith('ce.')) { p = toLayer(p, k); const c = p.ce?.[ceSel]; if (c) c[k.slice(3)] = v; return; }
  if (k.startsWith('ly.')) { const L = curLayer(); if (!L) return; const [o, f] = LY_MAP[k.slice(3)]; if (o === 'g') { if (L.g) L.g.f = v / 100; return; } L[o] = { ...(o === 'rl' ? { lo: 0, hi: 255, s: 20 } : { h: 0, w: 24, f: 50 }), ...(L[o] || {}), [f]: v }; return; }
  p = toLayer(p, k);
  if (k.startsWith('edge.')) { p.edge = { ...E.DEFAULTS.edge, ...(p.edge || {}), [k.slice(5)]: v }; maskView = true; return; }
  if (selFace >= 0 && E.FACE_KEYS.includes(k)) { p.faceAdj = { ...(p.faceAdj || {}) }; const o = p.faceAdj[selFace] = { ...(p.faceAdj[selFace] || Object.fromEntries(E.FACE_KEYS.map(q => [q, p[q]]))) }; o[k] = v; return; } if (k === 'hslH' || k === 'hslS' || k === 'hslL') p.hsl[bandKey()]['HSL'.indexOf(k[3])] = v; else if (k in E.DEFAULTS.grade) p.grade[k] = v; else p[k] = v; }
const newParams = () => clone(E.DEFAULTS);

// LUT .cube đã nhập (lưu trên máy để lần sau mở app vẫn còn)
for (const c of store.get('mira.cubes', [])) { try { cubes[c.id] = E.parseCube(c.text, c.name); } catch {} }

// ================= Lịch sử (hoàn tác / làm lại) =================
const snap = (x, label) => ({ p: clone(x.params), ops: x.ops.slice(), label });
const OP_LABEL = { heal: 'Xóa mụn', patch: 'AI xóa', push: 'Đẩy dáng', bulge: 'Phóng to' };
const KEY_LABEL = { beF: 'Mức làm đẹp từng người', beG: 'Mức làm đẹp theo nhóm', mkG: 'Trang điểm theo nhóm', mkOn: 'Trang điểm từng người', beGo: 'Đổi nhóm người', lvc: 'Levels theo kênh', clarM: 'Kiểu Clarity', vigM: 'Kiểu viền', raw: 'Chỉnh RAW', hairC: 'Màu tóc', mkBrowC: 'Màu chân mày', mkLipC: 'Màu son', mkBlushC: 'Màu má hồng', mkShadowC: 'Màu phấn mắt', curves: 'Đường cong', hsl: 'HSL theo màu', grade: 'Tách tông / cân bằng màu', mask: 'Sửa vùng (cọ)', objSel: 'Chọn vật thể', subjOff: 'Chọn chủ thể', faceAdj: 'Chỉnh riêng khuôn mặt', lut: 'LUT', lutAmt: 'Độ mạnh LUT', bgmode: 'Đổi phông nền', bgcolor: 'Màu phông nền', bgblur: 'Độ mờ nền', feather: 'Làm mềm viền', edge: 'Tinh chỉnh vùng chọn', skinOnly: 'Chỉ áp lên vùng da', keepMole: 'Giữ nốt ruồi' };
// tự đặt tên bước theo thứ vừa thay đổi (giống tên bước trong bảng History của Photoshop)
function autoLabel(a, x) {
  if (!a) return 'Mở ảnh';
  if (x.ops.length > a.ops.length) return OP_LABEL[x.ops.at(-1).t] || 'Thao tác';
  const keys = Object.keys(x.params).filter(k => k !== 'tv' && JSON.stringify(x.params[k]) !== JSON.stringify(a.p[k]));
  if (!keys.length) return 'Thao tác';
  if (keys.length > 3) return 'Nhiều thay đổi';
  const k = keys[0];
  if (k === 'layers') { const l = curLayer(x); return l ? 'Chỉnh màu ' + l.name : 'Lớp chỉnh màu'; }
  if (k === 'mask') { const m = x.params.mask.at(-1); return m?.poly ? (m.m === 'glass' ? 'Vật liệu trong suốt' : 'Quét chọn') : m?.m === 'glass' ? 'Vật liệu trong suốt' : m?.m === 'refine' ? 'Tinh chỉnh viền' : 'Sửa vùng (cọ)'; }
  return KEY_LABEL[k] || ALL_ROWS.find(r => r[0] === k)?.[1] || 'Thao tác';
}
function commit(x = im(), label) { gone = null; if (!x) return; { const p = x.params; if (p.tv < TV && !litOld(p) && !p.lut) p.tv = TV; } sesSoon(); const prev = x.hist[x.hi]; x.hist.length = x.hi + 1; x.hist.push(snap(x, label || autoLabel(prev, x))); if (x.hist.length > 100) x.hist.shift(); x.hi = x.hist.length - 1; histUI(); stripSoon(x); if (batch) batchUI(); }
function jumpHist(i) { const x = im(); if (!x || i < 0 || i >= x.hist.length || i === x.hi) return; x.hi = i; restore(x, x.hist[i]); histUI(); }
function restore(x, s) { sesSoon(); queueMicrotask(() => x.raw && rawSoon(x)); const opsChanged = s.ops.length !== x.ops.length || s.ops.some((o, i) => o !== x.ops[i]); x.params = clone(s.p); x.ops = s.ops.slice(); if (opsChanged) { rebuildPrev(x); x.hiCanvas = null; x.opsVer = (x.opsVer || 0) + 1; } loadParams(); invalidateHi(); req(); stripSoon(x); if (batch) queueMicrotask(batchUI); }
function gselUndo(x) { const G = x.gsel; G.items = G.hist.pop().items; gselBuild(x); if (!G.n && !G.hist.length) x.gsel = null; gtaskUI(); req(); }
function undo() { if (gone) return ungone(); const x = im(); if (!x || aiBusy && gselBusy) return; const gh = x.gsel?.hist?.at(-1); if (gh?.hi === x.hi) return gselUndo(x); // ⌘Z: bỏ bước chọn vùng vừa rồi trước
  if (x.hi <= 0) return; if (gh?.pair && gh.hi === x.hi - 1) gselUndo(x); x.hi--; restore(x, x.hist[x.hi]); histUI(); }
function redo() { const x = im(); if (!x || x.hi >= x.hist.length - 1) return; x.hi++; restore(x, x.hist[x.hi]); histUI(); }
function histUI() {
  queueMicrotask(glUI);
  const x = im(); $('undo').disabled = !x || x.hi <= 0; $('redo').disabled = !x || x.hi >= x.hist.length - 1;
  const L = $('hlist'); if (!L) return;
  L.innerHTML = x ? x.hist.map((h, i) => `<li data-i="${i}" class="${i === x.hi ? 'on' : i > x.hi ? 'fut' : ''}"><span class="hn">${i === 0 ? '▣' : '›'}</span>${esc(h.label || 'Thao tác')}</li>`).join('') : '';
  L.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
$('hlist').addEventListener('click', e => { const li = e.target.closest('li'); if (li) jumpHist(+li.dataset.i); });
$('undo').onclick = undo; $('redo').onclick = redo;

// ================= Nhập ảnh =================
const IMG_RE = /\.(jpe?g|png|webp|heic|heif|tiff?|bmp|gif|avif|arw|srf|sr2|cr2|cr3|crw|nef|nrw|raf|dng|orf|rw2|rwl|pef|srw|3fr|fff|iiq|erf|mos|mrw|x3f)$/i;
const RAW_RE = /\.(arw|srf|sr2|cr[23w]|nef|nrw|raf|dng|orf|rw[2l]|pef|srw|3fr|fff|iiq|erf|mos|mrw|x3f)$/i;
// Mấy luồng mở ảnh dùng chung: giải mã song song, giao diện không đứng
const opW = [], opN = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1)), opWait = new Map(); let opSeq = 0;
function unpack(file, o) {
  if (!opW.length) for (let i = 0; i < opN; i++) { const w = new Worker(new URL('./open-worker.js', import.meta.url), { type: 'module' }); w.n = 0; w.onmessage = ({ data: d }) => { const p = opWait.get(d.id); if (!p) return; opWait.delete(d.id); w.n--; d.ok ? p.res(d) : p.rej(new Error(d.error)); };
    w.onerror = e => { for (const [k, p] of opWait) if (p.w === w) { opWait.delete(k); p.rej(new Error(e.message || 'Không đọc được ảnh')); } w.n = 0; }; opW.push(w); }
  const w = opW.reduce((a, b) => b.n < a.n ? b : a), id = ++opSeq; w.n++; return new Promise((res, rej) => { opWait.set(id, { res, rej, w }); w.postMessage({ id, file, ...o }); });
}
// tệp trình duyệt tự đọc được thì dùng luôn; HEIC, TIFF, RAW thì nhờ phần nền chuyển trước
// macOS: lấy thẳng bản xem 2000 điểm và hình nhỏ từ bộ đọc của máy; tệp gốc chỉ đọc khi cần (phóng to, xuất). Ảnh trong suốt, tệp lạ, máy Windows → cách thường
const NV = /\.(jpe?g|png|hei[cf]|tiff?)$/i, nview = async (p, o) => { const r = await window.native.viewImage(p, { max: PREV, ...o }); return { w: r.w, h: r.h, fw: r.fw, fh: r.fh, thumb: r.thumb, px: new ImageData(new Uint8ClampedArray(r.data), r.w, r.h) }; };
async function needF(x) { if (x.file) return x.file; return x.fP ??= (async () => { const r = await window.native.readImage(x.src); x.file = fileOf({ ...r, path: x.src }, x.name); return x.file; })().finally(() => x.fP = null); }
async function decode(f) {
  const np = window.native?.viewImage && !f.restoreRaw && NV.test(f.name) && (f.src || window.native.pathFor?.(f)); if (np) try { const p = await nview(np); return { p, file: f.load ? null : f, nv: np }; } catch (e) { if (!/alpha|view off/.test(e.message)) console.warn('view', f.name, e.message); }
  const go = (file, raw) => unpack(file, { max: PREV, thumb: true, fw: raw?.fw, fh: raw?.fh }).then(p => ({ p, file, raw }));
  if (f.load) f = await f.load(); let err = null; if (f.raw || !RAW_RE.test(f.name)) try { return await go(f, f.raw); } catch (e) { err = e; }
  const path = f.src || window.native?.pathFor?.(f); if (!path) throw err || new Error('Không đọc được ảnh'); const r = await window.native.readImage(path); if (r.note) toast(r.note); return go(new Blob([r.data], { type: r.type }), r.raw);
}
const fileOf = (r, name) => Object.assign(new File([r.data], (name || r.name).replace(/\.(heic|heif|tiff?)$/i, '.jpg'), { type: r.type }), { raw: r.raw, src: r.path, note: r.note });
// ---- Tiết kiệm bộ nhớ khi mở cả buổi chụp ----
// Chỉ giữ điểm ảnh, mặt nạ, bản vẽ của ảnh đang xem, các ảnh kế bên và vài ảnh vừa dùng (mỗi ảnh ~25 MB). Ảnh khác cất đi, cần tới thì needO(x) đọc lại từ tệp, ra đúng y như lúc mở.
const KEEPN = 14; let oTick = 0, trimT = 0;
const heavy = x => !!x.orig.data, whole1 = x => heavy(x) && !x.ai?.matte?.gone;
async function needO(x) {
  x.oT = ++oTick; if (whole1(x)) return x;
  return x.oP ??= (async () => {
    if (!heavy(x)) { const { width: w, height: h } = x.orig, d = typeof x.oSrc === 'string' ? await nview(x.oSrc, { w, h }).catch(async () => unpack(await needF(x), { w, h, max: PREV })) : await unpack(x.oSrc, { w, h, max: PREV }); if (!heavy(x)) x.orig = d.px; }
    const m = x.ai?.matte; if (m?.gone) { const bmp = await createImageBitmap(m.png), c = mkC(m.width, m.height); c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0); bmp.close(); c.png = m.png; if (x.ai?.matte === m) x.ai.matte = c; }
    return x; })().finally(() => { x.oP = null; trimSoon(); });
}
samNeed(needO);
async function stash(x) { // cất: mặt nạ nén không mất nét, điểm ảnh bỏ hẳn (có sẵn trong tệp)
  const m = x.ai?.matte, t = x.oT; if (m && !m.gone && !m.png) m.png = await new Promise(r => m.toBlob(r, 'image/png'));
  if (x.oT !== t || !canStash(x) || (m && x.ai?.matte !== m)) return; // vừa được dùng lại trong lúc nén
  if (m && m.png) x.ai.matte = { gone: true, width: m.width, height: m.height, png: m.png };
  x.orig = { width: x.orig.width, height: x.orig.height }; x.prev = null; x.cache = {}; x.draft = null; x.hiCanvas = null; x.sjS = x.sjC = x.sjO = null; x.objMap = null; x.shot?.close?.(); x.shot = null;
  if (x.aiW) { x.aiW.v.seg?.close(); x.aiW.v.matte?.close(); Object.values(x.aiW.v.obj || {}).forEach(b => b.close()); x.aiW = null; }
}
const canStash = x => { const i = images.indexOf(x); return i >= 0 && x.oSrc && heavy(x) && x.aiState !== 'run' && !x.oP && !(x.oHold > 0) && !x.objMap?.job && Math.abs(i - cur) > 4 && !cgOn; };
function trimSoon() { if (!trimT) trimT = setTimeout(async () => { trimT = 0; const L = images.filter(canStash).sort((a, b) => (b.oT || 0) - (a.oT || 0)).slice(KEEPN - 9); for (const x of L) await stash(x); }, 400); }
const nearO = i => { for (const j of [i + 1, i - 1, i + 2, i - 2, i + 3]) if (images[j] && !whole1(images[j])) needO(images[j]).catch(() => {}); };
async function holdO(x, go) { x.oHold = (x.oHold || 0) + 1; try { await needO(x); return await go(); } finally { x.oHold--; trimSoon(); } }
let importing = 0, imgNo = 0;
// files: tệp kéo thả / chọn, hoặc { name, src, load } (đọc khi tới lượt). Đọc vài ảnh cùng lúc, hiện dần theo đúng thứ tự: có tấm đầu là xem được ngay.
async function importFiles(files, opt = {}) {
  const list = [...files].filter(f => f.type?.startsWith('image/') || IMG_RE.test(f.name));
  if (!list.length) return toast('Không có tệp ảnh nào. Hỗ trợ JPG, PNG, HEIC, WEBP, TIFF và RAW (ARW, CR3, NEF, RAF, DNG…).');
  const n = list.length, got = new Array(n); let next = 0, at = 0, bad = 0, drawT = 0, wake = []; importing++; const many = n > 3;
  const add = async (f0, { p, file: f, raw, nv }) => {
    const item = { src: f0.src || window.native?.pathFor?.(f0) || null, file: f, oSrc: nv || f, name: f0.name, fw: p.fw, fh: p.fh, orig: p.px, prev: null, ops: [], ai: null, aiState: 'wait', params: newParams(), cache: {}, thumb: p.thumb, sel: false, hist: [], hi: 0 }, lay = f0.layerOf || opt.layerOf;
    if (lay) { item.layerOf = lay; item.params.bgmode = 'transparent'; }
    if (raw) { item.raw = raw; item.rawPK = rawKey(item); item.rawFK = ''; /* bản lúc mở là bản nhẹ để xem; phóng to / xuất sẽ rửa bản đủ màu */ }
    let rs = f0.restore || opt.restore; if (!rs && item.src) { const k = sesMiss.findIndex(m => m.src === item.src); if (k >= 0) { rs = sesMiss.splice(k, 1)[0]; delete rs.missAt; toast(`Đã lấy lại phần chỉnh sửa trước đây của “${item.name}”`); } }
    if (rs) await sesApply(item, rs);
    item.hist = [snap(item, rs ? 'Khôi phục phiên làm việc' : 'Mở ảnh')]; item.no = rs?.no ?? imgNo + 1; imgNo = Math.max(imgNo, item.no); images.push(item); trimSoon(); f0.done?.(item);
    if (cur < 0 && !opt.noSelect) { renderList(); select(images.length - 1); drawT = performance.now(); } else if (many && performance.now() - drawT > 250) { renderList(); drawT = performance.now(); }
    if (many) status(`Đang mở ảnh ${at + 1}/${n}…`);
  };
  const lane = async () => {
    while (next < n) { const i = next++; while (i - at > opN * 3) await new Promise(r => wake.push(r)); // không giải mã trước quá nhiều cho đỡ tốn bộ nhớ
      try { got[i] = { v: await decode(list[i]) }; } catch (e) { got[i] = { e }; } for (const r of wake.splice(0)) r(); pump(); } };
  let run = null; const pump = () => run ??= (async () => { while (at < n && got[at]) { const g = got[at], f0 = list[at]; got[at] = null; try { if (g.e) throw g.e; await add(f0, g.v); } catch (err) { console.error(err); bad++; f0.fail?.(); if (!opt.quiet) toast('Không đọc được ' + f0.name); } at++; for (const r of wake.splice(0)) r(); } })().finally(() => { run = null; if (at < n && got[at]) pump(); });
  try { await Promise.all(Array.from({ length: Math.min(window.native?.viewImage ? 8 : opN + 2, n) }, lane)); while (at < n) { await (pump() || 0); await new Promise(r => setTimeout(r, 0)); } }
  finally { importing--; if (many) status(''); if (!importing) { resort(); renderList(); } }
  renderList(); runQueue(); sesSoon();
}
const lazyFile = (path, name) => ({ name, src: path, load: async () => { const r = await window.native.readImage(path); if (r.note) toast(r.note); return fileOf({ ...r, path }, name); } });
async function pickImages() {
  if (!window.native) return $('file').click();
  const res = await window.native.openImages(); if (res.length) importFiles(res.map(r => lazyFile(r.path, r.name)));
}
$('import').onclick = $('import2').onclick = pickImages;
$('file').onchange = e => { importFiles(e.target.files); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); $('drop').style.display = 'grid'; });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').style.display = 'none'; });
addEventListener('drop', e => { e.preventDefault(); $('drop').style.display = 'none'; const F = [...e.dataTransfer.files]; if (homeOn && F.length) projOpen(null, '').then(ok => ok && importFiles(F)); else importFiles(F); });

// Thanh trên: đo thật rồi gọn dần cho vừa bề ngang (tiếng Việt / Anh, Mac / Windows, có báo bản mới… đều khác nhau)
{ const bar = $('bar'), ends = () => { const e = $('export'); return e.getBoundingClientRect().right <= bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight) + 1; }; let q = 0;
  const fit = () => { q = 0; for (let i = 1; i < 10; i++) bar.classList.remove('f' + i); for (let i = 1; i < 10 && !ends(); i++) bar.classList.add('f' + i); mo.takeRecords(); }, soon = () => { if (!q) q = requestAnimationFrame(fit); };
  const mo = new MutationObserver(soon), wo = new ResizeObserver(soon); mo.observe(bar, { subtree: true, childList: true, characterData: true, attributeFilter: ['hidden'] }); mo.observe(document.body, { attributeFilter: ['class'] }); wo.observe(bar); fit(); }

// ================= Tất cả dự án =================
const PJ = window.native?.projects; let homeOn = false, homeL = [];
function projUI() { const b = $('projbtn'); b.hidden = !PJ; b.querySelector('span').textContent = projName || 'Dự án'; b.title = projName ? `Dự án: ${projName} · bấm để xem tất cả dự án` : 'Tất cả dự án'; }
const homeAt = t => { const d = new Date(t), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`; };
async function homeDraw() {
  homeL = await PJ.list(); $('hcount').textContent = homeL.length ? `${homeL.length} dự án` : 'Chưa có dự án nào'; $('hback').hidden = !images.length;
  $('hgrid').querySelectorAll('.pj:not(.pjnew)').forEach(e => e.remove());
  $('hgrid').insertAdjacentHTML('beforeend', homeL.map(p => `<div class="pj${p.id === proj ? ' on' : ''}" data-p="${p.id}" tabindex="0" role="button"><div class="pjt">${[0, 1, 2, 3].map(i => p.thumbs[i] ? `<img src="${esc(p.thumbs[i])}" alt="">` : '<i></i>').join('')}</div><div class="pjb"><b${p.name ? ' data-raw="1"' : ''}>${esc(p.name || 'Dự án')}</b><button class="pjm" title="Đổi tên, nhân bản, xóa">⋯</button><small>${p.n} ảnh</small><small class="pjd"><span>Cập nhật: </span><span>${homeAt(p.at)}</span></small><button class="pjx" title="Mở và xuất ảnh">⤴</button></div></div>`).join(''));
}
async function homeShow(on = true) {
  if (!PJ) return; homeOn = on; $('home').hidden = !on; document.body.classList.toggle('home', on); $('pjmenu').hidden = true; if (!on) return;
  if (images.length && sesReady) { clearTimeout(sesT); await sesFlush(); } await homeDraw();
}
async function sesFlush() { for (let i = 0; i < 3; i++) { clearTimeout(sesT); while (sesBusy) await new Promise(r => setTimeout(r, 20)); clearTimeout(sesT); sesAgain = false; if (!await sesSave()) break; } clearTimeout(sesT); } // sesSave trả true: có tệp phải ghi lại, lưu thêm lượt nữa rồi mới chuyển
// có việc đang chạy dở trên bộ ảnh hiện tại thì chưa chuyển, để không mất kết quả
const projBusy = () => importing ? 'Đang mở ảnh, chờ xong rồi chuyển dự án nhé' : running ? 'Đang xuất ảnh, chờ xong rồi chuyển dự án nhé' : aiBusy || hq.now || hq.q.length ? 'AI đang làm dở trên ảnh này, chờ xong rồi chuyển dự án nhé' : '';
function projClear() {
  const L = images.splice(0); cur = -1; gone = null; batch = null; sesMiss = []; tickAt = -1; rangeOn = null; flt.r.clear(); flt.l.clear(); fltUI(); layerSel = -1; selFace = -1; rawFine.length = 0; imgNo = 0; beside = null; if (cgOn) toggleCg(false); loadParams();
  for (const x of L) { try { rw.call({ type: 'forget', iid: x.iid }).catch(() => {}); pw?.call({ type: 'forget', iid: x.iid }).catch(() => {}); } catch {} x.prev = x.hiCanvas = x.draft = null; x.cache = {}; }
  layer.style.display = 'none'; $('empty').style.display = ''; ctx.clearRect(0, 0, cv.width, cv.height); octx.clearRect(0, 0, ov.width, ov.height); setTool('move'); renderList(); histUI(); batchUI(); gtaskUI();
}
let projSw = false;
async function projOpen(id, name, after) { // id = null: dự án mới, trống
  if (projSw) return false; if (id && id === proj && images.length) { homeShow(false); after?.(); return true; }
  const why = projBusy(); if (why) { toast(why); return false; } projSw = true;
  try { if (images.length || proj) await sesFlush(); if (sesBad) { toast('Chưa lưu được dự án đang làm nên chưa chuyển, để anh không mất phần chỉnh. Hãy dọn bớt ổ cứng rồi thử lại', 9000); return false; } sesReady = false; projClear(); proj = id; projName = name || ''; projUI(); homeShow(false); if (id) await sesRestore(); }
  finally { sesReady = true; projSw = false; } if (id && !proj) { homeShow(); return false; } after?.(); return true;
}
async function homeNew(folder) {
  const why = projBusy(); if (why) return toast(why); let L, name = ''; if (folder) { const r = await window.native.openFolder(); if (!r) return; L = r.files; name = r.name; if (!L.length) return toast('Thư mục này không có ảnh nào mở được'); } else { L = await window.native.openImages(); if (!L.length) return; }
  if (await projOpen(null, name)) importFiles(L.map(r => lazyFile(r.path, r.name)));
}
if (PJ) {
  $('projbtn').onclick = () => homeShow(!homeOn); $('hback').onclick = () => homeShow(false); $('hfolder').onclick = () => homeNew(true); $('hfiles').onclick = () => homeNew(false);
  const menu = $('pjmenu'), byId = id => homeL.find(p => p.id === id); let mId = null;
  $('hgrid').addEventListener('click', e => { const c = e.target.closest('.pj'); if (!c || !c.dataset.p || e.target.closest('input')) return; const p = byId(c.dataset.p); if (!p) return;
    if (e.target.closest('.pjm')) { e.stopPropagation(); mId = p.id; const r = e.target.getBoundingClientRect(); menu.hidden = false; menu.style.left = Math.min(r.left, innerWidth - menu.offsetWidth - 8) + 'px'; menu.style.top = Math.min(r.bottom + 4, innerHeight - menu.offsetHeight - 8) + 'px'; return; }
    projOpen(p.id, p.name, e.target.closest('.pjx') ? () => { if (images.length) openExport(); } : null); });
  $('hgrid').addEventListener('contextmenu', e => { const m = e.target.closest('.pj')?.querySelector('.pjm'); if (m) { e.preventDefault(); m.click(); } });
  $('hgrid').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('pj') && e.target.dataset.p) { e.preventDefault(); e.target.click(); } });
  addEventListener('pointerdown', e => { if (!menu.hidden && !e.target.closest('#pjmenu')) menu.hidden = true; }, true);
  menu.onclick = async e => { const a = e.target.closest('button')?.dataset.a, p = byId(mId); menu.hidden = true; if (!a || !p) return;
    if (a === 'ren') { const b = $('hgrid').querySelector(`[data-p="${p.id}"] .pjb b`), inp = Object.assign(document.createElement('input'), { value: p.name, maxLength: 80, className: 'pjr' }); b.replaceWith(inp); inp.focus(); inp.select(); let end = false;
      const go = async ok => { if (end) return; end = true; if (ok && inp.value.trim()) { const n = await PJ.rename(p.id, inp.value); if (p.id === proj && n) { projName = n; projUI(); } } homeDraw(); }; inp.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Enter') go(true); else if (ev.key === 'Escape') go(false); }; inp.onblur = () => go(true); }
    if (a === 'dup') { if (p.id === proj && images.length) await sesFlush(); await PJ.copy(p.id, p.name + ' (2)'); await homeDraw(); toast('Đã nhân bản dự án'); }
    if (a === 'del') { $('pjname').textContent = p.name; $('pjdel').dataset.p = p.id; $('pjdel').showModal(); } };
  $('pjno').onclick = () => $('pjdel').close();
  $('pjyes').onclick = async () => { const id = $('pjdel').dataset.p; $('pjdel').close(); if (id === proj) { const why = projBusy(); if (why) return toast(why); clearTimeout(sesT); while (sesBusy) await new Promise(r => setTimeout(r, 20)); clearTimeout(sesT); sesAgain = false; sesReady = false; projClear(); proj = null; projName = ''; projUI(); sesReady = true; }
    try { await PJ.del(id); toast('Đã xóa dự án. Ảnh gốc vẫn còn nguyên trên máy'); } catch (err) { console.warn(err); toast('Không xóa được dự án này'); } homeDraw(); };
}

// ================= Hàng đợi AI (chạy ở luồng riêng) =================
let busy = false;
async function runQueue() {
  if (busy) return; busy = true;
  try { for (;;) { const order = (importing ? [cur] : [cur, ...images.keys()]).filter(i => i >= 0 && images[i]?.aiState === 'wait'); if (!order.length) break; await analyzeImg(images[order[0]]); } }
  finally { busy = false; }
}
let aiChain = Promise.resolve();
function analyzeImg(x) { if (x.ai) return Promise.resolve(x.ai); return x.aiP ??= aiChain = aiChain.catch(() => {}).then(() => analyzeOne(x)).finally(() => { x.aiP = null; }); }
// Không thấy mặt (quay nghiêng, quay lưng) nhưng hai AI tách người cùng nhận ra một vùng, và có tóc → vẫn là ảnh người
function looksPerson(ai) {
  if (!ai.seg || !ai.matte) return false; const S = 64, rd = c => { const t = mkC(S, S), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, S, S); return g.getImageData(0, 0, S, S).data; }, a = rd(ai.seg), b = rd(ai.matte);
  let p = 0, q = 0, m = 0, h = 0; for (let i = 0; i < a.length; i += 4) { p += a[i]; q += b[i]; m += Math.min(a[i], b[i]); h += a[i + 2]; } const n = S * S * 255; return p / n > .05 && m / Math.max(p, q, 1) > .85 && h / n > .012;
}
// Kiểm lại vùng người bằng AI thứ hai (xem pruneMatte): chạy ngầm 1 lần cho ảnh đang xem, và bắt buộc trước khi xuất ảnh có đổi nền
function fixMatte(x) {
  const ai = x.ai; if (!ai?.matte || x.layerOf || !samOK() || !(ai.faces.length || ai.who)) return Promise.resolve();
  return ai.mfP ??= holdO(x, () => pruneMatte(x, ai.matte, ai.faces)).then(m => {
    if (!m || x.ai !== ai || !images.includes(x)) return; ai.matte = m; x.matV = (x.matV || 0) + 1; x.cache = {}; x.draft = null;
    if (x === im()) { invalidateHi(); subjList(); req(); } if (x.params.bgmode !== 'none') stripSoon(x);
  }).catch(e => { ai.mfP = null; console.warn('fixMatte', e.message); });
}
// Sửa méo làm mọi điểm trong ảnh dời chỗ một chút → AI xem lại khuôn mặt, vùng người trên ảnh mới
function aiMoved(x) { if (!x.ai || (x.aiLc || 0) === (x.oLc || 0) || x.aiState === 'run') return; if (x.ai.obj) x.objR = x.ai.obj; x.ai = null; x.aiState = 'wait'; x.cache = {}; x.draft = null; runQueue(); }
async function analyzeOne(x) {
  if (x.ai) return x.ai; const lc0 = x.oLc || 0;
  x.aiState = 'run'; renderList(); if (x === im()) refreshAI();
  try { await needO(x); const ai = await analyze(x.orig); ai.faces.sort((a, b) => a[4].x - b[4].x); if (aiNative) { try { ai.matte = await matteFor(x.orig, ai.seg); } catch (e) { console.error('MODNet', e); } }
    if (aiNative && ai.faces.length) { try { const W = await whoFaces(x.orig, ai.faces, window.native.faceWho); ai.grp = W.map(q => q.g); ai.grpI = W; } catch (e) { console.error('nhóm người', e); } }
    if (x.layerOf) ai.matte = alphaMatte(x.orig); // lớp tách từ ⌘J: vùng giữ lại = phần không trong suốt
    else if (ai.matte && samOK() && !ai.faces.length && !(ai.who = looksPerson(ai))) { try { const m = await autoSubject(x, ai.matte); if (m) { ai.matte = m; ai.samKeep = m.samKeep; } } catch (e) { console.error('SAM', e); } }
    if (x.objR) { ai.obj = { ...(ai.obj || {}), ...x.objR }; x.objR = null; } x.ai = ai; x.aiState = 'done'; if (samOK() && x === im()) samPrep(x).then(() => fixMatte(x)).catch(() => {}); }
  catch (err) { console.error(err); x.ai = { faces: [], seg: null }; x.aiState = 'error'; toast('AI không phân tích được ảnh ' + x.name); }
  x.aiLc = lc0; if ((x.oLc || 0) !== lc0) setTimeout(() => aiMoved(x));
  x.cache = {}; x.draft = null; renderList(); trimSoon();
  stripSoon(x); if (x === im()) { refreshAI(); invalidateHi(); thumbsSoon(); faceChips(); subjList(); statusLine(); req(); }
  return x.ai;
}

// ================= Dải ảnh =================
let liH = [];
function renderList() {
  const n = images.filter(x => x.sel).length; document.body.classList.toggle('noimg', !images.length);
  fltUI(); { const v = images.filter(passFlt).length; $('count').textContent = n ? `${n}/${images.length} đã chọn` : v < images.length ? `${v}/${images.length}` : `${images.length}`; }
  const box = $('list'), H = images.map((x, i) => {
    const s = x.aiState === 'done' ? (x.ai.faces.length ? `<i>${x.ai.faces.length} mặt</i>` : '<i>0 mặt</i>') : x.aiState === 'error' ? 'Lỗi AI' : 'AI đang xem…';
    return `<li class="${i === cur ? 'cur' : ''}${x.sel ? ' sel' : ''}" data-i="${i}" title="${esc(x.name)}"${passFlt(x) ? '' : ' hidden'}><div class="th"${x.label ? ` style="--lb:${LBL[x.label]}"` : ''}><img src="${x.thumb}" alt=""><input type="checkbox" ${x.sel ? 'checked' : ''} aria-label="Chọn ảnh"><button class="rm" title="Bỏ ảnh này khỏi danh sách (ảnh gốc trên máy không bị xóa)">✕</button>${x.raw ? '<em class="rw">RAW</em>' : ''}<span class="st">${s}</span></div><span class="sr${x.rating ? ' has' : ''}">${[1, 2, 3, 4, 5].map(v => `<i data-s="${v}"${v <= (x.rating || 0) ? ' class="on"' : ''}>★</i>`).join('')}</span><span class="nm">${esc(x.name)}</span></li>`;
  });
  if (box.children.length !== liH.length) { box.replaceChildren(); liH = []; } // chỉ vẽ lại ô có thay đổi: mở cả nghìn ảnh vẫn nhẹ
  for (let i = 0; i < Math.min(H.length, liH.length); i++) if (H[i] !== liH[i]) box.children[i].outerHTML = H[i];
  if (H.length > liH.length) box.insertAdjacentHTML('beforeend', H.slice(liH.length).join('')); while (box.children.length > H.length) box.lastElementChild.remove(); liH = H;
  const nt = images.filter(x => x.sel && x !== images[cur]).length; $('sync').disabled = !nt || cur < 0; $('copy').disabled = cur < 0; $('paste').disabled = !clip || (!n && cur < 0);
  $('sync').textContent = nt ? (getLang() === 'vi' ? `Đồng bộ cho ${nt} ảnh` : `Sync to ${nt} photo${nt > 1 ? 's' : ''}`) : 'Đồng bộ thông số'; try { lutScopeUI(); } catch {}
  { const v = shown(); $('all').checked = v.length > 0 && v.every(x => x.sel); }
  $('export').disabled = $('auto').disabled = cur < 0;
  $('aiacne').disabled = cur < 0 || !aiNative || aiBusy || !(images[cur]?.ai?.faces?.length);
}
let listT = 0; const listSoon = () => { listT ||= setTimeout(() => { listT = 0; renderList(); }, 120); };
let tickAt = -1;
$('list').addEventListener('mousedown', e => { if (e.shiftKey) e.preventDefault(); });
$('list').addEventListener('click', e => {
  const li = e.target.closest('li'); if (!li) return; if (e.target.closest('.rm')) { e.stopPropagation(); return removeImg(+li.dataset.i); }
  const i = +li.dataset.i, box = e.target.type === 'checkbox'; if (e.target.dataset.s) { e.stopPropagation(); const y = images[i], v = +e.target.dataset.s === (y.rating || 0) ? 0 : +e.target.dataset.s, t = y.sel ? images.filter(z => z.sel && passFlt(z)) : [y]; return rateSet(t, 'rating', v, starMsg(v, t.length)); } // bấm thẳng vào sao dưới ảnh nhỏ
  if (e.shiftKey) { tickRange(tickAt >= 0 && tickAt < images.length ? tickAt : Math.max(0, cur), i, box ? e.target.checked : true, e.metaKey || e.ctrlKey || box); return; } // Shift + bấm: chọn cả dãy từ ảnh A tới ảnh B
  if (box || e.metaKey || e.ctrlKey) { const on = box ? e.target.checked : !images[i].sel; if (on && !box && i !== cur && im() && !images.some(x => x.sel)) im().sel = true; /* ⌘ + bấm lần đầu: tính luôn ảnh đang xem */ images[i].sel = on; tickAt = i; renderList(); sesSoon(); return; }
  tickAt = i; select(i);
});
// chọn dãy a → b (chỉ các ảnh đang hiện); add: giữ nguyên các ảnh đã chọn trước đó, không thì dãy mới thay dãy cũ
let rangeOn = null;
function tickRange(a, b, on = true, add = false) {
  if (!add && rangeOn?.a === a) for (const x of rangeOn.L) x.sel = false; const L = []; for (let k = Math.min(a, b); k <= Math.max(a, b); k++) if (passFlt(images[k])) { if (images[k].sel !== on) L.push(images[k]); images[k].sel = on; }
  rangeOn = { a, L: on ? L : [] }; tickAt = a; renderList(); sesSoon();
}
function tickAll() { const v = shown(); if (!v.length) return; const on = !v.every(x => x.sel); v.forEach(x => x.sel = on); renderList(); sesSoon(); toast(on ? `Đã chọn ${v.length} ảnh` : 'Đã bỏ chọn tất cả ảnh'); }
$('all').onchange = e => { images.forEach(x => x.sel = e.target.checked && passFlt(x)); renderList(); sesSoon(); };
const KEEP_OWN = ['mask', 'objSel', 'subjOff', 'crop']; // vùng chọn & khung cắt là của riêng từng ảnh — chỉ đồng bộ thông số ở các thẻ bên phải
const panelCopy = (x, p) => { const own = Object.fromEntries(KEEP_OWN.map(k => [k, x.params[k]])); x.params = { ...clone(p), ...own }; x.cache = {}; };
$('sync').onclick = () => { const p = im().params, t = images.filter(x => x.sel && x !== im()); if (!t.length) return toast('Tick thêm ảnh khác ở dải ảnh (hoặc “Chọn tất cả”) để đồng bộ'); t.forEach(x => { panelCopy(x, p); commit(x, 'Đồng bộ thông số'); }); toast(`Đã đồng bộ thông số các thẻ bên phải cho ${t.length} ảnh`); };
$('copy').onclick = () => { clip = clone(im().params); renderList(); toast('Đã sao chép thông số'); };
$('paste').onclick = () => { const t = images.filter(x => x.sel); (t.length ? t : [im()]).forEach(x => { panelCopy(x, clip); commit(x, 'Dán thông số'); }); loadParams(); invalidateHi(); req(); toast(`Đã dán thông số cho ${t.length || 1} ảnh`); };

let gone = null; // các ảnh vừa bỏ, ⌘Z ngay sau đó là lấy lại nguyên phần chỉnh
const removeImg = i => removeMany([images[i]]);
function removeMany(L) {
  const now = im(); L = L.filter(x => x && images.includes(x)); const lock = aiBusy && L.includes(now); if (lock) L = L.filter(x => x !== now); if (!L.length) { if (lock) toast('AI đang xử lý ảnh này, chờ xong rồi bỏ nhé'); return; }
  const out = new Set(L), was = cur; gone = { prev: gone, L: L.map(x => ({ x, i: images.indexOf(x) })).sort((a, b) => a.i - b.i), cur: now }; tickAt = -1; rangeOn = null;
  let to = now; if (out.has(now)) { to = null; for (let d = 1; d < images.length && !to; d++) for (const k of [was + d, was - d]) if (!to && images[k] && !out.has(images[k]) && passFlt(images[k])) to = images[k]; to ||= images.find(x => !out.has(x)); }
  for (const x of L) { images.splice(images.indexOf(x), 1); x.sel = false; const k = rawFine.indexOf(x); if (k >= 0) rawFine.splice(k, 1); try { rw.call({ type: 'forget', iid: x.iid }).catch(() => {}); pw?.call({ type: 'forget', iid: x.iid }).catch(() => {}); } catch {} x.prev = x.hiCanvas = x.draft = null; x.cache = {}; }
  const say = L.length === 1 ? `Đã bỏ “${L[0].name}” khỏi danh sách · ⌘Z để lấy lại` : `Đã bỏ ${L.length} ảnh khỏi danh sách · ⌘Z để lấy lại`;
  if (!images.length) { cur = -1; layer.style.display = 'none'; $('empty').style.display = ''; ctx.clearRect(0, 0, cv.width, cv.height); octx.clearRect(0, 0, ov.width, ov.height); renderList(); histUI(); sesSoon(); return toast(say); }
  if (to === now) { cur = images.indexOf(now); renderList(); } else { cur = -1; select(images.indexOf(to)); } sesSoon(); toast(say);
}
function ungone() { const g = gone; gone = g.prev || null; for (const { x, i } of g.L) images.splice(Math.min(i, images.length), 0, x); resort(); const k = images.indexOf(g.cur); cur = -1; renderList(); select(k >= 0 ? k : images.indexOf(g.L[0].x)); sesSoon(); toast(`Đã lấy lại ${g.L.length} ảnh`); }
// phím Delete: bỏ các ảnh đã tick (đang hiện), chưa tick thì bỏ ảnh đang xem. Tệp gốc trên máy không bị đụng tới
function delKey() {
  const x = im(); if (!x) return; const T = images.filter(y => y.sel && passFlt(y));
  if (x.gsel?.n || cropEd || lyCur()) return toast('Đang có vùng chọn trên ảnh. Bấm Esc trước, rồi Delete để bỏ ảnh'); removeMany(T.length ? T : [x]);
}
// ===== Tự lưu phiên làm việc theo thời gian thực (đóng app mở lại vẫn còn nguyên) =====
// ảnh chưa đọc được lúc mở app (ổ cứng rời chưa cắm…): giữ nguyên phần chỉnh sửa trong phiên, cắm ổ / nạp lại ảnh là có lại
let sesMiss = [], sesCv = new Map();
let sesWarn = 0, sesBad = false, sesT = 0, sesBusy = false, sesAgain = false, sesReady = false;
const sesId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
function sesSoon() { if (!sesReady || !window.native?.sessionSave) return; clearTimeout(sesT); sesT = setTimeout(sesSave, 1200); }
async function cvBlob(c, blobs) { // canvas / ảnh → id tệp lưu trên máy (mỗi ảnh chỉ ghi 1 lần)
  if (!c) return null; if (c._sid) { sesCv.set(c._sid, c); return 'b:' + c._sid; } const id = sesId(); let buf;
  if (c instanceof Blob) buf = await c.arrayBuffer(); else { const cc = c.toBlob ? c : (() => { const t = mkC(c.width, c.height); t.getContext('2d').drawImage(c, 0, 0); return t; })(); buf = await (await new Promise(r => cc.toBlob(r, 'image/png'))).arrayBuffer(); }
  blobs.push({ id, buf }); c._sid = id; sesCv.set(id, c); return 'b:' + id;
}
// dự án đang mở; null = chưa có (nhập ảnh vào là tự tạo dự án mới, đặt tên theo thư mục ảnh)
let proj = null, projName = '';
const folderOf = s => String(s || '').split(/[\\/]/).slice(-2, -1)[0] || '', dayName = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}-${z(d.getMonth() + 1)} ${z(d.getHours())}h${z(d.getMinutes())}`; };
async function sesSave() {
  if (sesBusy) { sesAgain = true; return; } if (!proj && !images.length) return; sesBusy = true;
  try {
    if (!proj) { proj = await window.native.projects.make(); projName ||= folderOf(images[0]?.src) || dayName(); projUI(); } const pid = proj;
    const blobs = [], items = []; sesCv.clear();
    for (const x of images) {
      const ops = [];
      for (const op of x.ops) { if (op.t !== 'patch') { ops.push(op); continue; } const { bmp, ib, gl, ...o } = op; o.bmp = await cvBlob(bmp, blobs);
        if (gl) { const vars = []; for (const v of gl.vars) vars.push(await cvBlob(v, blobs)); o.gl = { id: gl.id, name: gl.name, copy: gl.copy, n: gl.n, sc: gl.sc, best: gl.best, userPicked: gl.userPicked, vars, gid: gl.gid, ps: gl.ps, fx: gl.fx, mskOff: gl.mskOff, box: gl.box }; if (gl.px) o.gl.px = await cvBlob(gl.px, blobs); if (gl.msk) o.gl.msk = await cvBlob(gl.msk, blobs); if (gl.job?.m) { const { X0, Y0, cw, ch, mode, m } = gl.job; o.gl.job = { X0, Y0, cw, ch, mode, m: await cvBlob(m, blobs) }; } } ops.push(o); }
      const lmask = {}; for (const [k, c] of Object.entries(x.lmask || {})) lmask[k] = await cvBlob(c, blobs);
      const obj = {}; for (const [k, c] of Object.entries(x.ai?.obj || x.objR || {})) obj[k] = await cvBlob(c, blobs);
      items.push({ src: x.src, file: x.src ? null : await cvBlob(x.file, blobs), name: x.name, type: x.file?.type || (/png$/i.test(x.name) ? 'image/png' : 'image/jpeg'), layerOf: x.layerOf, params: x.params, rating: x.rating || 0, no: x.no, label: x.label || 0, rawlk: x.raw?.lk, sel: !!x.sel, glN: x.glN, lyN: x.lyN, ops, lmask, obj });
    }
    const lost = await window.native.sessionSave(pid, JSON.stringify({ v: 1, at: Date.now(), cur, items: [...items, ...sesMiss] }), blobs, { n: items.length + sesMiss.length, name: projName, thumbs: images.slice(0, 4).map(x => x.thumb) });
    sesBad = false; if (Array.isArray(lost)) for (const id of lost) { const c = sesCv.get(id); if (c) { c._sid = null; sesAgain = true; } } // tệp đã bị dọn khi hoàn tác, nay làm lại → ghi lại
  } catch (err) { console.warn('session', err); sesBad = true; if (Date.now() - sesWarn > 6e4) { sesWarn = Date.now(); toast('Chưa lưu được dự án: ổ cứng đầy hoặc bị khóa. Hãy dọn bớt ổ cứng, Mira sẽ tự lưu lại', 9000); } clearTimeout(sesT); sesT = setTimeout(sesSave, 15000); }
  sesBusy = false; if (sesAgain) { sesAgain = false; sesSoon(); return true; }
}
async function blobCanvas(ref) { const id = String(ref || '').slice(2); if (!id) return null; const buf = await window.native.sessionBlob(proj, id); if (!buf) return null; const bmp = await createImageBitmap(new Blob([buf])); const c = mkC(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0); bmp.close(); c._sid = id; return c; }
async function sesApply(x, r) {
  if (x.raw) x.raw.lk = r.rawlk ?? 0; // phiên cũ giữ nguyên màu cũ, không tự đổi
  tvOld(r.params); if (r.params && r.params.beG === undefined) Object.assign(r.params, { beG: {}, mkG: [] }); // dự án lưu từ bản chưa có nhóm: giữ nguyên như đã chỉnh
  x.params = { ...x.params, ...r.params }; x.rating = r.rating; x.label = r.label; x.sel = r.sel; x.glN = r.glN; x.lyN = r.lyN; if (r.layerOf) x.layerOf = r.layerOf;
  const ops = [];
  for (const o of r.ops || []) { if (o.t !== 'patch') { ops.push(o); continue; } const bmp = await blobCanvas(o.bmp); if (!bmp) continue; const op = { ...o, bmp };
    if (o.gl) { const vars = []; for (const v of o.gl.vars || []) { const c = v === o.bmp ? bmp : await blobCanvas(v); if (c) vars.push(c); } op.gl = { ...o.gl, vars: vars.length ? vars : [bmp] }; if (o.gl.job) { const m = await blobCanvas(o.gl.job.m); if (m) op.gl.job = { ...o.gl.job, m }; else delete op.gl.job; } if (o.gl.px) { const c = await blobCanvas(o.gl.px); if (c) op.gl.px = c; else delete op.gl.px; } if (o.gl.msk) { const c = await blobCanvas(o.gl.msk); if (c) op.gl.msk = c; else delete op.gl.msk; } if (op.sel >= op.gl.vars.length) op.sel = 0; } ops.push(op); }
  x.ops = ops; x.opsVer = 1;
  const lm = {}; for (const [k, v] of Object.entries(r.lmask || {})) { const c = await blobCanvas(v); if (c) lm[k] = c; } if (Object.keys(lm).length) x.lmask = lm;
  const ob = {}; for (const [k, v] of Object.entries(r.obj || {})) { const c = await blobCanvas(v); if (c) ob[k] = c; } if (Object.keys(ob).length) x.objR = ob;
}
async function sesRestore() {
  try {
    const raw = proj && window.native?.sessionLoad && await window.native.sessionLoad(proj); const S = raw && JSON.parse(raw); if (!S?.items?.length) return;
    status('Đang mở dự án…'); let miss = 0;
    await importFiles(S.items.map((r, i) => { const nm = r.name || 'anh.jpg'; return { name: nm, type: 'image/jpeg', src: r.src || null, restore: r, layerOf: r.layerOf,
      load: async () => { if (r.src) { const d = await window.native.readImage(r.src); return fileOf({ ...d, path: r.src }, nm); } const buf = r.file && await window.native.sessionBlob(proj, String(r.file).slice(2)); if (!buf) throw new Error('Thiếu tệp ' + nm); return Object.assign(new File([buf], nm, { type: r.type || 'image/png' }), { _sid: String(r.file).slice(2) }); },
      done: () => { delete r.missAt; if (i === (S.cur || 0)) { if (cur < 0) { renderList(); select(images.length - 1); } } }, fail: () => { miss++; if (r.src || r.file) sesMiss.push(r); } }; }), { noSelect: true, quiet: true });
    status(''); if (images.length && cur < 0) select(Math.min(Math.max(0, S.cur || 0), images.length - 1));
    toast(`Đã mở dự án: ${images.length} ảnh${miss ? ` · ${miss} ảnh chưa đọc được (ổ cứng chưa cắm?), phần chỉnh vẫn được giữ` : ''}`);
  } catch (err) { console.warn('restore', err); status(''); proj = null; projName = ''; projUI(); toast('Dự án này bị hỏng tệp nên chưa mở được. Phần đã lưu vẫn giữ nguyên trên máy', 9000); } // tách khỏi dự án hỏng để tự lưu không ghi đè lên nó
}
let samT = 0, selWant = null;
function select(i) {
  const nx = images[i]; selWant = nx; if (nx && !whole1(nx)) { needO(nx).then(() => { const k = images.indexOf(nx); if (selWant === nx && k >= 0) select(k); }).catch(e => { console.error('mở lại ảnh', e); toast('Không đọc lại được ảnh ' + nx.name); }); return; } // ảnh đang cất → đọc lại (~0,1 giây) rồi mới chuyển
  if (nx) { nx.oT = ++oTick; nearO(i); trimSoon(); }
  const old = im(); if (old && old !== images[i]) { old.prev = null; old.cache = {}; old.draft = null; old.hiCanvas = null; old.sjS = old.sjC = old.sjO = null; }
  cur = i; selFace = -1; layerSel = -1; objHide(); const x = im(); if (tool === 'subject' && samOK() && x?.orig) objMap(x);
  if (!x.prev) rebuildPrev(x); if (x.raw && rawKey(x) !== x.rawPK) rawSoon(x);
  cv.width = ov.width = x.orig.width; cv.height = ov.height = x.orig.height;
  if (x.shot) ctx.drawImage(x.shot, 0, 0, cv.width, cv.height); else ctx.putImageData(x.orig, 0, 0); // hiện ngay bản đã vẽ lần trước
  layer.style.width = cv.width + 'px'; layer.style.height = cv.height + 'px';
  layer.style.display = 'block'; $('empty').style.display = 'none';
  statusLine();
  invalidateHi(); fit(); loadParams(); renderList(); refreshAI(); histUI(); thumbsSoon(); req(); runQueue();
  clearTimeout(samT); if (samOK() && x.ai && !x.samP) samT = setTimeout(() => { if (x === im()) samPrep(x).then(() => fixMatte(x)).catch(() => {}); }, 700); // dừng lại ở ảnh này thì đọc sẵn vật thể
  $('list').children[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function rebuildPrev(x) { if (!heavy(x)) { x.prev = null; x.cache = {}; x.draft = null; return; } x.prev = cloneID(x.orig); E.applyOps(x.prev, x.ops); x.cache = {}; x.draft = null; }

// ================= Rửa ảnh RAW =================
// bản xem trước rửa lại ngay khi kéo thanh (≈0,3 giây), bản gốc độ phân giải đầy đủ chỉ rửa khi cần (phóng to / xuất ảnh)
const rawP = x => { const r = { ...RAW0, ...(x.params.raw || {}) }, o = { exp: r.exp / 100, hl: r.hl, sh: r.sh, boost: r.boost / 100, nrL: r.nrL, nrC: r.nrC, sharp: r.sharp, lens: r.lens, ...(r.lc && x.raw?.ld ? { lc: 1 } : {}), look: r.look ?? x.raw?.lk ?? 0, amt: r.amt }; if (r.temp != null) o.temp = r.temp; if (r.tint != null) o.tint = r.tint; return o; };
const rawKey = x => JSON.stringify(rawP(x));
let rawBusy = false; const rawQ = new Set();
function rawSoon(x) { if (!x?.raw || !window.native?.rawDevelop) return; rawQ.add(x); if (!rawBusy) rawPump(); }
async function rawPump() {
  rawBusy = true;
  while (rawQ.size) {
    const x = rawQ.values().next().value; rawQ.delete(x); const k = rawKey(x); if (k === x.rawPK) continue;
    try {
      status('Đang rửa RAW…'); const r = await window.native.rawDevelop(x.raw.path, rawP(x), PREV); if (r.info?.lens === false && !x.raw.nolens) { x.raw.nolens = true; if (x === im()) loadParams(); }
      const ob = new Blob([r.data], { type: 'image/jpeg' }), bmp = await createImageBitmap(ob), w = x.orig.width, h = x.orig.height, c = mkC(w, h), g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close();
      x.oSrc = ob; x.orig = g.getImageData(0, 0, w, h); x.oT = ++oTick; trimSoon(); x.rawPK = k; x.oLc = rawP(x).lc || 0; aiMoved(x); x.opsVer = (x.opsVer || 0) + 1; x.prev = null; x.cache = {}; x.draft = null; x.hiCanvas = null;
      if (x === im()) { rebuildPrev(x); invalidateHi(); req(); }
    } catch (err) { console.error(err); toast(rawErr(x, err)); x.rawPK = k; }
  }
  status(''); rawBusy = false;
}
const rawErr = (x, e) => /missing/.test(e.message) ? `Không thấy tệp gốc ${x.name}: tệp đã bị xóa, đổi tên hoặc ổ đĩa đã rút ra. Cắm lại ổ hoặc trả tệp về chỗ cũ rồi thử lại` : `Không rửa được ảnh RAW ${x.name}: tệp có thể bị hỏng hoặc chép dở`;
const rawFine = [];
async function rawFull(x, quiet) {
  if (!x.raw || !window.native?.rawDevelop) return; const k = rawKey(x); if (x.rawFK === k) return;
  if (!quiet) status('Đang rửa RAW độ phân giải gốc…');
  try { const r = await window.native.rawDevelop(x.raw.path, { ...rawP(x), fine: true }, 0); x.lite ||= x.file; x.file = new Blob([r.data], { type: 'image/jpeg' }); x.rawFK = k; x.fileV = (x.fileV || 0) + 1;
    const i = rawFine.indexOf(x); if (i >= 0) rawFine.splice(i, 1); rawFine.push(x); if (rawFine.length > 6) { const y = rawFine.shift(); y.file = y.lite; y.lite = null; y.rawFK = ''; } // bản đủ màu ~40 MB mỗi ảnh → chỉ giữ 6 ảnh gần nhất
    x.hiCanvas = null; } // chỉ tệp gốc đổi, bản xem trước vẫn đúng → không bắt vẽ lại
  finally { if (!quiet) status(''); }
}
window.native?.rawLook?.(store.get('rawlook', 1));
$('rawlook').onchange = e => { const x = im(); if (!x?.raw) return; const v = +e.target.value; setK(x.params, 'raw.look', v); store.set('rawlook', v); window.native?.rawLook?.(v); commit(x, 'RAW: đổi màu'); rawSoon(x); };
$('rawlens').onchange = e => { const x = im(); if (!x?.raw) return; setK(x.params, 'raw.lens', e.target.checked ? 1 : 0); commit(x, 'RAW: sửa ống kính'); rawSoon(x); };
$('rawlc').onchange = e => { const x = im(); if (!x?.raw?.ld) return; setK(x.params, 'raw.lc', e.target.checked ? 1 : 0); commit(x, 'RAW: sửa méo ống kính'); rawSoon(x); };

// ================= Thanh trượt =================
function fillRange(el) {
  const a = +el.min, b = +el.max, v = +el.value, pos = (v - a) / (b - a) * 100, mid = a < 0 ? (-a) / (b - a) * 100 : 0;
  el.style.setProperty('--f0', Math.min(pos, mid) + '%'); el.style.setProperty('--f1', Math.max(pos, mid) + '%');
}
const fillAll = () => document.querySelectorAll('input[type=range]').forEach(fillRange);
function loadParams() {
  const x = im(); if (!x) return; const p = x.params; layersUI();
  document.querySelectorAll('input[data-k]').forEach(el => { const v = getK(p, el.dataset.k); el.value = v; const o = document.getElementById('o-' + el.dataset.k); if (o) o.textContent = fmtK(el.dataset.k, v); });
  document.body.classList.toggle('israw', !!x.raw && !curLayer(x)); c1Load(x); $('rawlens').checked = !x.raw?.nolens && (p.raw?.lens ?? 1) !== 0; $('rawlens').disabled = !!x.raw?.nolens; $('rawlcL').hidden = !x.raw?.ld; $('rawlc').checked = !!p.raw?.lc; $('rawlens').parentElement.hidden = !!x.raw?.nolens && !!x.raw?.ld; $('nolens').hidden = !x.raw?.nolens; $('rawlook').value = p.raw?.look ?? x.raw?.lk ?? 0;
  drawWheels(); ceListUI(); lmaskUI(); rateUI();
  $('skinOnly').checked = !!p.skinOnly; $('keepMole').checked = (p.keepMole ?? 1) !== 0; $('bgcolor').value = p.bgcolor; for (const id of ['mkLipC', 'mkBlushC', 'mkShadowC', 'mkBrowC', 'hairC']) $(id).value = p[id] || E.DEFAULTS[id];
  $('hname').textContent = 'Đang chỉnh: ' + E.HSL_BANDS[hslBand][1];
  mkMark(p); bgUI(); markTiles(); drawCurve(); fillAll(); faceChips(); subjList(); $('eai').checked = (p.edge?.ai ?? 1) !== 0;
}
function faceChips() {
  const x = im(), n = x?.ai?.faces?.length || 0; if (selFace >= n) selFace = -1;
  $('fchips').innerHTML = [`<button data-f="-1" class="${selFace < 0 ? 'on' : ''}">Tất cả</button>`, ...Array.from({ length: n }, (_, i) => `<button data-f="${i}" class="${selFace === i ? 'on' : ''}">Mặt ${i + 1}${x.params.faceAdj?.[i] ? ' •' : ''}</button>`)].join('');
  $('fhint').textContent = n < 2 ? 'Bấm vào khuôn mặt trên ảnh hoặc chọn ở đây để chỉnh riêng.' : selFace < 0 ? 'Đang chỉnh chung cho mọi khuôn mặt (trừ mặt có dấu • đã chỉnh riêng).' : `Đang chỉnh riêng Mặt ${selFace + 1} (khung sáng trên ảnh). Các mặt khác không đổi.`;
  const mkI = i => E.mkIs(x.params, x.ai, i), mk1 = n === 1 && !mkI(0); $('mkfaces').hidden = n < 2 && !mk1; $('mkfaces').innerHTML = n < 2 && !mk1 ? '' : `<span>Trang điểm cho</span>${Array.from({ length: n }, (_, i) => `<button data-f="${i}" aria-pressed="${mkI(i)}" title="Bấm để bật / tắt trang điểm cho mặt này">Mặt ${i + 1}</button>`).join('')}`;
  const hoff = x?.params.hairOff || []; $('hrfaces').hidden = n < 2; $('hrfaces').innerHTML = n < 2 ? '' : `<span>Chỉnh tóc cho</span>${Array.from({ length: n }, (_, i) => `<button data-f="${i}" aria-pressed="${!hoff.includes(i)}" title="Bấm để bật / tắt chỉnh tóc cho người này">Mặt ${i + 1}</button>`).join('')}`;
  groupUI(x); personUI(x, n);
  document.querySelectorAll('#fchips button').forEach(b => b.onclick = () => { selFace = +b.dataset.f; loadParams(); req(); });
}
// Nhóm người: AI nhận nữ / nam / trẻ em, mỗi nhóm một mức làm đẹp và bật tắt trang điểm; áp theo lựa chọn “Tự động làm đẹp cho” ở trên
const GRP = [['f', 'Nữ'], ['m', 'Nam'], ['k', 'Trẻ em']];
function groupUI(x) {
  const box = $('begroup');
  if (!box.dataset.k) {
    box.dataset.k = 1; box.innerHTML = `<div class="lsc">Làm đẹp theo nhóm người</div>${GRP.map(([g, n]) => `<div class="beg" data-g="${g}"><span class="gn">${n}</span><small></small><input type="range" min="0" max="100" data-beg="${g}" aria-label="Mức làm đẹp nhóm ${n}"><output></output><button class="gm" title="Bật / tắt trang điểm cho nhóm này" aria-pressed="true">Trang điểm</button></div>`).join('')}<p class="hint" id="grhint"></p>`;
    const done = label => { const y = im(); if (!y) return; const T = lutTargets(y), p = y.params; if (T.length) { batchOn(label, z => { z.params.beG = { ...p.beG }; z.params.mkG = [...(p.mkG || [])]; }, [y, ...T], true); toast(`Đã đặt mức theo nhóm cho ${T.length + 1} ảnh`); } else commit(y, label); };
    box.querySelectorAll('.beg').forEach(d => { const g = d.dataset.g, q = d.querySelector('input'), o = d.querySelector('output');
      q.oninput = () => { const y = im(); if (!y) return; const v = { ...(y.params.beG || {}) }; if (+q.value >= 100) delete v[g]; else v[g] = +q.value; y.params.beG = v; o.textContent = q.value; fillRange(q); personUI(y, y.ai?.faces?.length || 0); invalidateHi(); req(); };
      q.onchange = () => done('Mức làm đẹp theo nhóm'); q.ondblclick = () => { q.value = E.DEFAULTS.beG[g] ?? 100; q.oninput(); q.onchange(); };
      d.querySelector('button').onclick = () => { const y = im(); if (!y) return; const L = y.params.mkG || []; y.params.mkG = L.includes(g) ? L.filter(k => k !== g) : [...L, g]; done('Trang điểm theo nhóm'); faceChips(); invalidateHi(); req(); }; });
  }
  const n = x?.ai?.faces?.length || 0, c = {}; let un = 0; for (let i = 0; i < n; i++) { const g = E.grpOf(x.params, x.ai, i); if (g) c[g] = (c[g] || 0) + 1; else un++; }
  box.querySelectorAll('.beg').forEach(d => { const g = d.dataset.g, q = d.querySelector('input'); q.value = x?.params.beG?.[g] ?? 100; q.disabled = !x; d.querySelector('output').textContent = q.value; fillRange(q); d.querySelector('small').textContent = c[g] || ''; d.classList.toggle('no', n > 0 && !c[g]); d.querySelector('button').setAttribute('aria-pressed', !x?.params.mkG?.includes(g)); });
  $('grhint').textContent = un && x.aiState === 'done' ? 'Có mặt AI chưa chắc: mặt đó chỉ được làm da, không trang điểm, không chỉnh dáng. Chọn nhóm cho mặt đó ở bên dưới để chỉnh đủ.' : 'AI tự nhận nhóm. Nhận nhầm thì đổi ở từng khuôn mặt bên dưới.';
}
// Từng người trong ảnh: nhóm (sửa được) và mức làm đẹp riêng: 100 = theo các thanh chung, 0 = để nguyên người đó
function personUI(x, n) {
  const box = $('befaces'); box.hidden = n < 1; if (n < 1) { box.innerHTML = ''; box.dataset.k = ''; return; }
  const F = x.ai.faces, ord = F.map((f, i) => i).sort((a, b) => F[a][4].x - F[b][4].x), k = x.iid + '|' + n + '|' + (x.prev?.data || x.orig?.data ? 1 : 0);
  if (box.dataset.k !== k) {
    box.dataset.k = k; box.innerHTML = `<div class="lsc">Mức làm đẹp từng người</div>${ord.map(i => `<div class="bef"><canvas width="64" height="64" title="Mặt ${i + 1}"></canvas><select data-grp="${i}" aria-label="Nhóm của Mặt ${i + 1}" title="Nhóm của người này. AI nhận nhầm thì chọn lại ở đây">${GRP.map(([g, t]) => `<option value="${g}">${t}</option>`).join('')}<option value="">Chưa chắc</option></select><button class="mk1" data-kid="${i}" hidden title="AI thấy người này có thể là trẻ em. Bấm để xếp vào nhóm Trẻ em">Trẻ em?</button><input type="range" min="0" max="100" data-bef="${i}" aria-label="Mức làm đẹp Mặt ${i + 1}"><output></output></div>`).join('')}<p class="hint">100 = theo các thanh bên dưới. 0 = để nguyên người đó. Nhấp đúp vào thanh = theo mức của nhóm.</p>`;
    box.querySelectorAll('canvas').forEach((c, j) => { const src = x.prev?.data ? x.prev : x.orig?.data ? x.orig : null, [a, b, d, e] = faceBox(F[ord[j]]); if (!src) return; const W = src.width, H = src.height, s = Math.max(8, Math.max((d - a) * W, (e - b) * H) * 1.15 | 0); createImageBitmap(src, (a + d) / 2 * W - s / 2 | 0, (b + e) / 2 * H - s / 2 | 0, s, s, { resizeWidth: 64, resizeHeight: 64, resizeQuality: 'high' }).then(q => c.getContext('2d').drawImage(q, 0, 0)).catch(() => {}); });
    box.querySelectorAll('input').forEach(q => { const i = q.dataset.bef, set = v => { const y = im(); if (!y) return; const o = { ...(y.params.beF || {}) }; delete o[i]; y.params.beF = o; if (v !== null && v !== E.beOf(y.params, y.ai, +i)) y.params.beF = { ...o, [i]: v }; q.value = E.beOf(y.params, y.ai, +i); q.nextElementSibling.textContent = q.value; fillRange(q); invalidateHi(); req(); }; q.oninput = () => set(+q.value); q.onchange = () => { const y = im(); if (y) commit(y, 'Mức làm đẹp từng người'); }; q.ondblclick = () => { set(null); q.onchange(); }; });
    box.querySelectorAll('.mk1').forEach(q => { q.onclick = () => { const s = box.querySelector(`select[data-grp="${q.dataset.kid}"]`); s.value = 'k'; s.onchange(); }; });
    box.querySelectorAll('select').forEach(q => { q.onchange = () => { const y = im(), i = +q.dataset.grp; if (!y) return; const o = { ...(y.params.beGo || {}) }; if (q.value === (y.ai?.grp?.[i] ?? '')) delete o[i]; else o[i] = q.value; y.params.beGo = o; commit(y, 'Đổi nhóm người'); faceChips(); invalidateHi(); req(); }; });
  }
  box.querySelectorAll('input').forEach(q => { q.value = E.beOf(x.params, x.ai, +q.dataset.bef); q.nextElementSibling.textContent = q.value; fillRange(q); });
  box.querySelectorAll('select').forEach(q => { q.value = E.grpOf(x.params, x.ai, +q.dataset.grp); q.classList.toggle('un', !q.value); });
  box.querySelectorAll('.mk1').forEach(q => { const i = +q.dataset.kid; q.hidden = x.params.beGo?.[i] !== undefined || !maybeKid(x.ai.grpI?.[i]); });
}
const mkSync = p => { for (const k in MK0) { const e = $(k), o = $('o-' + k); e.value = p[k]; fillRange(e); if (o) o.textContent = p[k]; } }; // kéo Mức độ thì các thanh chi tiết chạy theo
const mkMark = p => { const any = Object.keys(MK0).some(k => p[k]); document.querySelectorAll('#mklooks button').forEach((b, i) => b.classList.toggle('on', i ? p.mkLook === MK_LOOKS[i][0] : !p.mkLook && !any)); $('mkAmt').closest('.row').classList.toggle('dis', !p.mkLook); $('mkAmt').disabled = !p.mkLook; };
let lastInput = 0, sharpTimer = 0;
function interacting() { lastInput = performance.now(); invalidateHi(); clearTimeout(sharpTimer); sharpTimer = setTimeout(req, 230); }
document.addEventListener('input', e => {
  const t = e.target, x = im(); if (t.type === 'range') fillRange(t);
  if (t.id === 'bsize' || t.id === 'bstr') { $('o-' + t.id).textContent = t.value; return; }
  if (t.id === 'eq') { $('o-eq').textContent = t.value; return; }
  if (!x) return;
  if (t.id === 'skinOnly') x.params.skinOnly = t.checked ? 1 : 0;
  else if (t.id === 'keepMole') x.params.keepMole = t.checked ? 1 : 0;
  else if (t.id === 'bgcolor') { x.params.bgcolor = t.value; if (x.params.bgmode !== 'color') { x.params.bgmode = 'color'; bgUI(); } }
  else if (t.type === 'color' && t.id.startsWith('mk')) x.params[t.id] = t.value;
  else if (t.dataset.k) { const k = t.dataset.k; setK(x.params, k, +t.value); if (k === 'mkAmt') { if (x.params.mkLook) { mkSet(x.params, true); mkSync(x.params); } } else if (k in MK0 && x.params.mkLook) { x.params.mkLook = ''; mkMark(x.params); } const o = document.getElementById('o-' + k); if (o) o.textContent = fmtK(k, t.value);
    if (k.startsWith('raw.')) { rawSoon(x); return; }
    if (WHEEL_KEYS.has(k)) drawWheels(); if (k.startsWith('ce.')) ceListUI(); if (k.startsWith('ly.')) { x.draft = null; } }
  else return;
  markTiles(); interacting(); req();
});
document.addEventListener('change', e => { if (im() && (e.target.dataset.k || ['skinOnly', 'keepMole', 'bgcolor'].includes(e.target.id) || (e.target.type === 'color' && e.target.id.startsWith('mk')))) commit(); });
document.addEventListener('dblclick', e => { const t = e.target; if (t.type === 'range' && t.dataset.k && im()) { const k = t.dataset.k; t.value = k.startsWith('raw.') ? (RAW0[k.slice(4)] ?? (k === 'raw.temp' ? Math.round(im().raw?.temp || 5500) : Math.round(im().raw?.tint || 0))) : k.startsWith('ce.') ? CE0[k.slice(3)] : k.startsWith('ly.') ? LY_MAP[k.slice(3)][2] : k in E.DEFAULTS ? E.DEFAULTS[k] : k in E.DEFAULTS.grade ? E.DEFAULTS.grade[k] : 0; t.dispatchEvent(new Event('input', { bubbles: true })); commit(); } });
document.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => {
  const x = im(); if (!x) return; const id = b.dataset.reset, D = E.DEFAULTS;
  const rows = [...PORTRAIT, ...COLOR, ...PRO].find(s => s[0] === id)?.[2];
  if (rows) rows.forEach(([k]) => (E.LAYER_KEYS.includes(k) ? cp(x) : x.params)[k] = D[k]);
  if (id === 'hair') Object.assign(x.params, { hairC: D.hairC, hairOff: [] }); if (id === 'makeup') Object.assign(x.params, MK0, { mkLook: '', mkAmt: D.mkAmt, mkOff: [] }); if (id === 'face') { if (selFace < 0) x.params.faceAdj = {}; else if (x.params.faceAdj?.[selFace]) { const o = { ...x.params.faceAdj }; delete o[selFace]; x.params.faceAdj = o; } }
  if (id === 'refn') { x.params.edge = clone(D.edge); x.params.feather = D.feather; } if (id === 'out') { x.params.bgmode = 'none'; } if (id === 'sel') { x.params.mask = []; x.params.objSel = []; x.params.subjOff = []; }
  if (id === 'curves') cp(x).curves = clone(D.curves); if (id === 'hsl') cp(x).hsl = clone(D.hsl); if (id === 'cbal') cp(x).grade = clone(D.grade); if (id === 'ced' && $('cetab').querySelector('.on').dataset.v === 'adv') { cp(x).ce = []; ceSel = 0; } if (id === 'raw') { delete x.params.raw?.look; } if (id === 'ced') { const t = $('cetab').querySelector('.on').dataset.v; if (t === 'hsl') cp(x).hsl = clone(D.hsl); if (t === 'skintone') for (const [k] of SDEF.skintone[2]) (E.LAYER_KEYS.includes(k) ? cp(x) : x.params)[k] = D[k]; }
  if (id === 'levels') cp(x).lvc = null; if (id === 'fx') x.params.clarM = D.clarM; if (id === 'vigs') x.params.vigM = D.vigM; if (RAWSEC[id] && x.raw && !curLayer(x) && x.params.raw) { for (const k of RAWSEC[id]) x.params.raw[k] = RAW0[k]; rawSoon(x); }
  loadParams(); commit(); invalidateHi(); req();
});
// ===== Ba chế độ làm việc tách riêng: 'color' = Blend màu (sắp như Capture One), 'beauty' = Làm đẹp, 'ps' = Photoshop (vùng chọn, xóa vật, tách nền, lớp ảnh) =====
const WTAB = { color: ['light', 'detail', 'lut', 'preset', 'hist'], beauty: ['portrait', 'preset', 'hist'], ps: ['bg', 'light', 'pscol', 'hist'] }, WNAME = { color: 'Blend màu', beauty: 'Làm đẹp', ps: 'Photoshop' }, WORKS = Object.keys(WTAB);
const TOOLW = {}; for (const [w, L] of [['color', 'cpick lbrush lgrad subject maskadd wand'], ['beauty', 'heal patch redeye push bulge dodge burn'], ['ps', 'rect ellipse lasso plasso subject maskadd wand heal erase patch redeye clone blur sharpen push dodge burn sponge pen bulge glass refine eyedrop ruler mgeraser pgrad bucket type vtype psel dsel hand rotview rowm colm ' + PAINT.join(' ') + ' ' + SHAPES.join(' ')]]) for (const m of L.split(' ')) (TOOLW[m] ||= []).push(w);
const toolOK = (m, w = work) => !TOOLW[m] || TOOLW[m].includes(w); // công cụ không ghi trong bảng (di chuyển, cắt, thu phóng) dùng được ở mọi chế độ
let PS = null; let work = store.get('mira.work', 'color'); if (work === 'edit') work = 'ps'; if (!WTAB[work]) work = 'color';
function workUI() {
  for (const w of WORKS) document.body.classList.toggle('wk-' + w, work === w); document.body.classList.toggle('wk-edit', work !== 'color'); $('work').querySelectorAll('button').forEach(b => { const on = b.dataset.w === work; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  document.querySelectorAll('.tabs button').forEach(b => b.hidden = b.dataset.sub ? work !== 'beauty' : !WTAB[work].includes(b.dataset.t));
  if ((work === 'ps') !== ($('rail').dataset.box === 'ps') && $('flyout')) { railBuild0(); railMark(tool); }
  document.querySelectorAll('#rail button[data-g]').forEach(b => { const g = TB()[+b.dataset.g], L = g.tools.filter(t => toolOK(t[0])); b.hidden = !L.length; b.classList.toggle('multi', L.length > 1); if (L.length && !toolOK(b.dataset.m)) railMark(L[0][0]); });
  try { optsBar(); } catch {} PS?.optsUI(); PS?.ui(); applyView();
  const lp = $('p-layers'), home = work === 'color' ? $('panel') : $('lpanel'); if (lp.parentNode !== home) home.append(lp); // Blend màu: bảng Lớp nằm ngay trong cột công cụ như Capture One
}
function setWork(w, keep) { // keep: nơi gọi tự chọn thẻ / công cụ, chỉ đổi không gian
  if (w === work) return; if (!keep && drawing()) return; work = w; store.set('mira.work', w); workUI(); if (!toolOK(tool)) setTool('move');
  if (w !== 'color' && layerSel >= 0) { layerSel = -1; loadParams(); layersUI(); req(); } // sửa ảnh luôn làm trên toàn ảnh, không vướng lớp màu đang chọn
  if (keep !== 'tab') { const t = store.get('mira.tab.' + w, WTAB[w][0]); document.querySelector(`.tabs [data-t=${WTAB[w].includes(t) ? t : WTAB[w][0]}]`)?.click(); }
  requestAnimationFrame(() => { fitted ? fit() : scheduleHi(); document.querySelector('#list li.cur')?.scrollIntoView({ block: 'nearest', inline: 'center' }); });
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  if (!WTAB[work].includes(b.dataset.t)) setWork(WORKS.find(w => WTAB[w].includes(b.dataset.t)), 'tab'); store.set('mira.tab.' + work, b.dataset.t);
  document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + b.dataset.t)); $('ptitle').textContent = b.title; store.set('mira.tab', b.dataset.t);
  thumbsSoon(); drawCurve(); subjList(); req();
});
// Làm đẹp: chia nhóm như các app retouch hàng loạt (Da · Dáng mặt · Trang điểm · Mắt răng môi), mỗi nhóm một nút ở cột bên phải
const BSUB = [['skin', 'Da', 'clean', '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>'], ['shape', 'Dáng mặt', 'face', '<path d="M6 8a6 6 0 0 1 12 0c0 6-3 12-6 12S6 14 6 8z"/><path d="M3 10v4M21 10v4"/>'], ['eye', 'Mắt răng môi', 'eyes', '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>'], ['mk', 'Trang điểm', 'makeup', '<path d="M9 21h6v-8H9zM9 13l1-7 4-3v10"/>'], ['hair', 'Tóc', 'hair', '<path d="M5 20c-1-9 1-16 7-16s8 7 7 16"/><path d="M9 20c-1-5 0-9 3-11 3 2 4 6 3 11"/>']];
// Làm đẹp là một bảng cuộn dài; các nút ở cột phải nhảy tới đúng mục, cuộn tới đâu nút đó sáng
const PO = $('p-portrait'), poOn = () => document.querySelector('.tabs [data-t=portrait]').getAttribute('aria-selected') === 'true'; let poLock = 0;
const subMark = k => document.querySelectorAll('.tabs [data-sub]').forEach(b => b.setAttribute('aria-selected', poOn() && b.dataset.sub === k));
const poTop = id => $('s-' + id).getBoundingClientRect().top - PO.getBoundingClientRect().top + PO.scrollTop - PO.querySelector('.pohead').offsetHeight;
function subSpy() { if (!poOn()) return subMark(''); if (performance.now() < poLock) return; let k = 'skin'; for (const [n, , id] of BSUB) if (poTop(id) <= PO.scrollTop + 60) k = n; subMark(k); }
function subShow(k) { const c = BSUB.find(c => c[0] === k); if (!c) return; $('s-' + c[2]).classList.remove('closed'); PO.scrollTop = k === 'skin' ? 0 : poTop(c[2]); subMark(k); poLock = performance.now() + 250; if (k === 'mk') thumbsSoon(); }
document.querySelector('.tabs [data-t=portrait]').insertAdjacentHTML('afterend', BSUB.map(([k, n, , ic]) => `<button data-sub="${k}" title="${n}" aria-selected="false"><svg viewBox="0 0 24 24">${ic}</svg><span>${n}</span></button>`).join(''));
document.querySelectorAll('.tabs [data-sub]').forEach(b => b.onclick = () => { if (!poOn()) document.querySelector('.tabs [data-t=portrait]').click(); subShow(b.dataset.sub); });
document.querySelectorAll('.tabs [data-t]').forEach(b => b.addEventListener('click', subSpy)); PO.addEventListener('scroll', () => { subSpy(); mkSeen(); }, { passive: true });
const mkSeen = () => { const r = $('mklooks').getBoundingClientRect(), v = PO.getBoundingClientRect(); if (r.height && r.top < v.bottom && r.bottom > v.top && mkKey !== mkNow()) thumbsSoon(); }; // ô xem thử chỉ vẽ khi cuộn tới
$('pofold').onclick = () => { const S = [...PO.querySelectorAll('.sec')], shut = S.some(s => !s.classList.contains('closed')); S.forEach(s => s.classList.toggle('closed', shut)); $('pofold').textContent = shut ? 'Mở hết' : 'Thu gọn'; PO.scrollTop = 0; subSpy(); };
$('poreset').onclick = () => { const x = im(); if (!x) return; for (const k of [...PORTRAIT.flatMap(s => s[2].map(r => r[0])), ...Object.keys(MK0), 'mkLook', 'mkAmt', 'mkOff', 'hairC', 'hairOff', 'faceAdj', 'beF', 'beG', 'mkG', 'mkOn']) x.params[k] = clone(E.DEFAULTS[k]); commit(x, 'Đặt lại phần làm đẹp'); loadParams(); invalidateHi(); req(); toast('Đã bỏ hết phần làm đẹp của ảnh này'); };
$('bfsave').onclick = () => $('psave').onclick(); $('bfsync').onclick = () => $('sync').onclick(); $('addtile').onclick = pickImages;
// Photoshop: thanh việc nhanh dưới ảnh khi chưa chọn vùng nào (như Contextual Task Bar)
$('ctask').onclick = e => { const a = e.target.closest('button')?.dataset.a; if (!a || !im()) return; if (a === 'gen') { setTool('lasso'); document.querySelector('#og-sel [data-sm=gen]')?.click(); toast('Khoanh quanh vật cần xóa hoặc thay, rồi bấm ✦ Tạo sinh'); } else if (a === 'obj') setTool('subject'); else if (a === 'sub') $('selsubj').click(); else if (a === 'cut') document.querySelector('#bgmode [data-v=transparent]')?.click(); };
// Tự động cân sáng (nút A ở mục Phơi sáng, như Auto của Camera Raw): đo trên ảnh nhỏ rồi chỉnh phơi sáng, vùng sáng tối, điểm trắng đen; không đụng màu
function autoTone(y) { // trả về mức chỉnh; ảnh không phải ảnh đang xem thì tự dựng lại từ ảnh gốc + các bước đã sửa
  let src = y.prev; if (!src) { if (!heavy(y)) return null; src = y.orig; if (y.ops.length) { src = cloneID(y.orig); E.applyOps(src, y.ops); } } const k = 220 / Math.max(src.width, src.height), a = mkC(src.width, src.height), c = mkC(Math.max(8, src.width * k | 0), Math.max(8, src.height * k | 0)), g = c.getContext('2d', { willReadFrequently: true }); a.getContext('2d').putImageData(src, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, c.width, c.height);
  const im0 = g.getImageData(0, 0, c.width, c.height), T = { exposure: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0 }, cc = {}, base = { ...clone(y.params), ...T, layers: [], vig: 0, grain: 0, crop: undefined };
  const q = () => { const d = E.render(im0, { faces: [], seg: null }, { ...base, ...T }, env(), cc).data, H = new Uint32Array(256); for (let i = 0; i < d.length; i += 4) H[(d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) | 0]++; const n = d.length / 4, at = p => { let s = 0; for (let v = 0; v < 256; v++) { s += H[v]; if (s >= n * p) return v; } return 255; }; return { lo: at(.005), dk: at(.12), md: at(.5), br: at(.9), hi: at(.995) }; };
  let m = q(); const goal = clampN(m.md + (118 - m.md) * .42, 50, 165); for (let i = 0; i < 6; i++) { const e = goal - m.md; if (Math.abs(e) < 3) break; T.exposure = clampN(T.exposure + e * .35, -35, 35); m = q(); }
  T.highlights = -Math.round(clampN((m.br - 205) * .9, 0, 45)); T.shadows = Math.round(clampN((42 - m.dk) * .8, 0, 35)); m = q(); T.whites = Math.round(clampN((246 - m.hi) * .5, -15, 25)); T.blacks = -Math.round(clampN((m.lo - 5) * .9, -10, 25)); for (const v in T) T[v] = Math.round(T[v]); return T;
}
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
$('s-basic').querySelector('h4 .rst').insertAdjacentHTML('beforebegin', '<button class="rst" id="atone" title="Tự động cân sáng tối theo ảnh (không đụng màu)">✦ Tự động</button>');
let toneBusy = false;
$('atone').onclick = async e => { // ảnh đang xem + các ảnh đã tick, mỗi ảnh tự đo một mức riêng
  e.stopPropagation(); const x = im(); if (!x || toneBusy) return; toneBusy = true; const L = [x, ...images.filter(y => y.sel && y !== x && passFlt(y))], R = new Map();
  try {
    for (const y of L) { if (L.length > 1) { status(`Đang cân sáng ${R.size + 1}/${L.length}…`); await new Promise(q => setTimeout(q, 0)); } try { const T = await holdO(y, () => autoTone(y)); if (T) R.set(y, T); } catch (err) { console.warn('cân sáng', err); } }
    const D = [...R.keys()].filter(y => images.includes(y)); if (!D.length) return; const n = batchOn('Tự động cân sáng', y => Object.assign(y.params, R.get(y)), D); loadParams(); invalidateHi(); req(); toast(n > 1 ? `Đã cân sáng ${n} ảnh` : 'Đã cân sáng tự động');
  } finally { toneBusy = false; status(''); }
};
// Preset thay phần chỉnh da và màu; những gì là của riêng từng ảnh (nền, vùng chọn, khung cắt, rửa RAW, lớp tô tay, chỉnh riêng từng khuôn mặt) thì giữ
const PRESET_OWN = ['bgmode', 'bgblur', 'bgcolor', 'feather', 'mask', 'objSel', 'subjOff', 'edge', 'crop', 'faceAdj', 'mkOff', 'hairOff', 'beF', 'beG', 'mkG', 'mkOn', 'beGo'];
function putPreset(y, obj) {
  const p = newParams(), own = clone(y.params), o = clone(obj); Object.assign(p, o); for (const k of PRESET_OWN) if (own[k] === undefined) delete p[k]; else p[k] = own[k];
  if (!o.raw && own.raw) p.raw = own.raw;
  const glob = l => l.g || l.full, gs = (o.layers || []).filter(glob).map(l => ({ ...l, id: 'l' + Math.random().toString(36).slice(2, 9) })); p.layers = gs.length ? [...(own.layers || []).filter(l => !glob(l)), ...gs] : own.layers;
  if (p.layers === undefined) delete p.layers; y.params = p;
}
$('auto').onclick = () => { const x = im(); if (!x) return; const n = batchDo('Tự động làm đẹp', y => Object.assign(y.params, AUTO)); loadParams(); invalidateHi(); req(); toast(n > 1 ? `Đã tự động làm đẹp ${n} ảnh` : x.ai?.faces.length ? 'Đã tự động làm đẹp' : 'Đã làm đẹp da · chưa thấy khuôn mặt nên bỏ qua chỉnh dáng'); };

// Loại da từng người: AI đo một lần trên bản thu nhỏ, Da studio dựa vào đó để chỉnh riêng cho mỗi người
let kindT = 0;
function kindShow(x, faces) {
  const el = $('skkind') || (() => { $('aiinfo').insertAdjacentHTML('afterend', '<p class="hint" id="skkind" hidden></p>'); return $('skkind'); })(); clearTimeout(kindT);
  if (!faces) { el.hidden = true; return; }
  const draw = () => { const L = (x.kinds || []).map((k, i) => k && [i, k]).filter(Boolean); el.hidden = !L.length; el.innerHTML = '<span>Loại da AI nhận:</span> ' + L.slice(0, 6).map(([i, k]) => `<span>Mặt ${i + 1}</span> <b>${k.t < .25 ? 'da sáng' : k.t < .31 ? 'da trung bình' : 'da ngăm'}</b>${k.h < 40 ? ' <span>(ánh hồng)</span>' : k.h > 51 ? ' <span>(ánh vàng)</span>' : ''}`).join(' · ') + (L.length > 6 ? ' …' : ''); };
  if (x.kinds && x.kindF === x.ai.faces) return draw(); x.kinds = null; el.hidden = true;
  kindT = setTimeout(async () => { try { await needO(x); if (im() !== x || !x.orig || x.aiState !== 'done') return; const z = Math.min(1, 720 / Math.max(x.orig.width, x.orig.height)), w = Math.max(8, Math.round(x.orig.width * z)), h = Math.max(8, Math.round(x.orig.height * z)), a = mkC(x.orig.width, x.orig.height), b = mkC(w, h), g = b.getContext('2d', { willReadFrequently: true }); a.getContext('2d').putImageData(x.orig, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, w, h); const F = x.ai.faces; x.kinds = E.skinKinds(g.getImageData(0, 0, w, h), x.ai); x.kindF = F; if (im() === x) draw(); } catch (e) { console.error(e); } }, 350);
}
function refreshAI() {
  const x = im(), faces = x?.aiState === 'done' ? x.ai.faces.length : 0;
  $('aiinfo').textContent = !x ? '' : x.aiState === 'done' ? (faces ? `AI thấy ${faces} khuôn mặt trong ảnh.` : 'AI không thấy khuôn mặt rõ: các mục chỉnh mặt sẽ không có tác dụng.') : x.aiState === 'error' ? 'AI gặp lỗi với ảnh này.' : 'AI đang phân tích ảnh…';
  kindShow(x, faces); document.querySelectorAll('.row[data-ai]').forEach(r => r.classList.toggle('dim', !faces));
  document.querySelectorAll('.aitag').forEach(t => t.textContent = !x || x.aiState !== 'done' ? 'AI…' : faces ? `AI · ${faces} mặt` : 'AI · không thấy mặt');
  $('bgneed').textContent = !x ? '' : x.aiState === 'done' ? (x.ai.seg ? 'AI đã tách người khỏi nền, không cần tô tay.' : 'Không tách được nền ảnh này.') : 'AI đang phân tích ảnh…';
}

// ================= HSL =================
document.querySelectorAll('#hdots button').forEach(b => b.onclick = () => { hslBand = +b.dataset.i; document.querySelectorAll('#hdots button').forEach(x => x.classList.toggle('on', x === b)); loadParams(); });

// ================= Đường cong =================
const cc = $('curve'), cx2 = cc.getContext('2d'); let hist = null, cDrag = -1;
const CH_COL = { rgb: '#ffffff', l: '#d6d0c4', r: '#ff5a5a', g: '#4cd964', b: '#4f8bff' };
const ID_CURVE = () => [[0, 0], [255, 255]];
function curveSamples(P) { // dùng đúng hàm nội suy của bộ xử lý (qua bảng màu) để đường vẽ khớp kết quả
  const p = clone(E.DEFAULTS); p.curves = { rgb: P, r: ID_CURVE(), g: ID_CURVE(), b: ID_CURVE() };
  const g = E.colorGrid(p), L = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const v = i / 255 * 32, k = Math.min(31, v | 0), f = v - k; L[i] = g ? g[k * 3] * (1 - f) + g[(k + 1) * 3] * f : i; }
  return L;
}
function drawCurve() {
  drawPHist(); drawLv(); if (!$('p-light').classList.contains('on')) return;
  const W = cc.width, H = cc.height, x = im(); cx2.clearRect(0, 0, W, H);
  cx2.strokeStyle = '#2a2a31'; cx2.lineWidth = 1; for (let i = 1; i < 4; i++) { cx2.beginPath(); cx2.moveTo(i * W / 4, 0); cx2.lineTo(i * W / 4, H); cx2.moveTo(0, i * H / 4); cx2.lineTo(W, i * H / 4); cx2.stroke(); }
  if (hist) { let m = 0; for (let i = 2; i < 254; i++) m = Math.max(m, hist[i]); cx2.fillStyle = '#ffffff1c'; cx2.beginPath(); cx2.moveTo(0, H); for (let i = 0; i < 256; i++) cx2.lineTo(i / 255 * W, H - Math.min(1, hist[i] / (m || 1)) * H * .9); cx2.lineTo(W, H); cx2.fill(); }
  cx2.strokeStyle = '#ffffff33'; cx2.beginPath(); cx2.moveTo(0, H); cx2.lineTo(W, 0); cx2.stroke();
  if (!x) return; const P = [...(cp(x).curves[curveCh] ||= ID_CURVE())].sort((a, b) => a[0] - b[0]), L = curveSamples(P);
  cx2.strokeStyle = CH_COL[curveCh]; cx2.lineWidth = 2.5; cx2.beginPath(); for (let i = 0; i < 256; i++) { const X = i / 255 * W, Y = H - L[i] / 255 * H; i ? cx2.lineTo(X, Y) : cx2.moveTo(X, Y); } cx2.stroke();
  for (const p of P) { cx2.fillStyle = '#111'; cx2.strokeStyle = CH_COL[curveCh]; cx2.lineWidth = 2; cx2.beginPath(); cx2.arc(p[0] / 255 * W, H - p[1] / 255 * H, 8, 0, 7); cx2.fill(); cx2.stroke(); }
}
const cPos = e => { const b = cc.getBoundingClientRect(); return [Math.round(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * 255), Math.round(Math.max(0, Math.min(1, 1 - (e.clientY - b.top) / b.height)) * 255)]; };
const nearPt = (pts, px, py) => { const b = cc.getBoundingClientRect(), tx = 14 * 255 / b.width, ty = 14 * 255 / b.height; return pts.findIndex(p => Math.abs(p[0] - px) < tx && Math.abs(p[1] - py) < ty); };
cc.addEventListener('pointerdown', e => {
  const x = im(); if (!x) return; cc.setPointerCapture(e.pointerId);
  const pts = (cp(x).curves[curveCh] ||= ID_CURVE()), [px, py] = cPos(e);
  cDrag = nearPt(pts, px, py);
  if (cDrag < 0) { pts.push([Math.max(1, Math.min(254, px)), py]); cDrag = pts.length - 1; }
  interacting(); drawCurve(); req();
});
cc.addEventListener('pointermove', e => {
  if (cDrag < 0) return; const p = cp(im()).curves[curveCh][cDrag], [px, py] = cPos(e);
  if (p[0] !== 0 && p[0] !== 255) p[0] = Math.max(1, Math.min(254, px)); p[1] = py; interacting(); drawCurve(); req();
});
cc.addEventListener('pointerup', () => { if (cDrag >= 0) { cDrag = -1; commit(); } });
cc.addEventListener('dblclick', e => {
  const x = im(); if (!x) return; const pts = (cp(x).curves[curveCh] ||= ID_CURVE()), [px, py] = cPos(e), i = nearPt(pts, px, py);
  if (i >= 0 && pts[i][0] !== 0 && pts[i][0] !== 255) { pts.splice(i, 1); commit(); interacting(); drawCurve(); req(); }
});
document.querySelectorAll('#cch button').forEach(b => b.onclick = () => { curveCh = b.dataset.v; document.querySelectorAll('#cch button').forEach(x => x.classList.toggle('on', x === b)); drawCurve(); });

// ================= LUT & preset (ô có ảnh xem trước) =================
const lutList = () => [{ id: '', name: 'Không dùng' }, ...E.LOOKS, ...Object.entries(cubes).map(([id, c]) => ({ id, name: c.name, cube: 1 }))];
// Style màu dựng sẵn: chỉ đổi ánh sáng + màu, giữ nguyên phần da, nền, rửa RAW, khung cắt của ảnh. h = [sắc, rực, sáng] theo từng dải màu. Tự pha theo đặc trưng từng gu, không phải sản phẩm của hãng nào
const TONES = [
  ['Cưới kiểu studio', [
    ['Vườn trầm', { exposure: -3, contrast: 12, highlights: -16, blacks: -4, sat: -8, warm: 1, tint: -3, lvOW: 1 }, { green: [-6, -14, -40], yellow: [14, -26, -22], aqua: [0, -45, -20], blue: [0, -40, -12], orange: [2, -8, 6], red: [0, -8, 0] }, { shH: 120, shS: 5, hiH: 170, hiS: 3 }],
    ['Hoa hồng kem', { contrast: 8, highlights: -18, shadows: 6, sat: -8, warm: 4, tint: 3, lvOW: 1, glow: 6 }, { green: [-14, -34, -22], yellow: [8, -30, -4], aqua: [0, -45, -8], blue: [6, -34, 0], orange: [0, -8, 6], red: [4, -8, 4], magenta: [4, -10, 4] }, { shH: 30, shS: 4, hiH: 40, hiS: 3 }],
    ['Nắng cửa sổ', { contrast: 14, highlights: -14, blacks: -6, sat: -5, warm: 9, lvOW: 0, vig: 8 }, { green: [-16, -38, -15], yellow: [-10, -20, 4], blue: [0, -45, 0], aqua: [0, -45, 0], orange: [-2, -6, 2] }],
    ['Đêm tiệc', { contrast: 16, highlights: -20, blacks: -8, sat: -12, tint: 2, clarity: 6, lvOW: 1 }, { orange: [2, -12, 6], yellow: [-6, -26, 0], blue: [8, -28, -6], purple: [6, -22, 0], magenta: [0, -14, 0], green: [-15, -40, -20] }],
    ['Khói tím', { exposure: 2, contrast: 4, highlights: -18, shadows: 8, sat: -14, warm: -3, tint: 4, lvOW: 1, glow: 8 }, { green: [-10, -40, -18], yellow: [6, -36, 0], aqua: [10, -30, 0], blue: [18, -22, 6], purple: [0, -6, 6], magenta: [-4, -8, 6], orange: [0, -8, 6], red: [2, -10, 4] }, { shH: 275, shS: 5, hiH: 35, hiS: 3 }],
    ['Sảnh cổ điển', { contrast: 12, highlights: -20, shadows: 4, blacks: -4, sat: -8, warm: 6, lvOW: 1, vig: 6 }, { orange: [0, -10, 4], yellow: [-6, -26, 0], red: [2, -12, -4], green: [-16, -36, -26], aqua: [0, -45, -10], blue: [0, -38, -8] }, { shH: 25, shS: 5, hiH: 45, hiS: 4 }],
    ['Cưới đen trắng', { contrast: 16, highlights: -6, whites: 8, blacks: -8, lut: 'bw-100', lutAmt: 100 }, {}]]],
  ['Kiểu Leica', [
    ['Leica cổ điển', { contrast: 8, highlights: -12, clarity: 10, sat: -4, warm: 3, vig: 10, lut: 'de-classic', lutAmt: 70 }, { green: [-10, -18, -12], blue: [-6, -14, -14], red: [-3, 6, -6] }],
    ['Leica tự nhiên', { contrast: 8, highlights: -18, shadows: 6, clarity: 8, sat: -5, warm: 2 }, { green: [-8, -14, -8], blue: [-4, -8, -8], orange: [0, -5, 3] }],
    ['Leica đậm', { contrast: 6, highlights: -14, clarity: 12, lut: 'cam-de-deep', lutAmt: 80, vig: 8 }, { green: [-8, -10, -14], blue: [-6, 4, -18], yellow: [-6, -8, 0] }],
    ['Leica đen trắng', { clarity: 12, highlights: -10, lut: 'de-mono', lutAmt: 100, grain: 12, vig: 8 }, {}]]],
  ['Kiểu Sony', [
    ['Sony chuẩn (ST)', { contrast: 6, vibrance: 6, lut: 'cam-jp-std', lutAmt: 60 }, {}],
    ['Sony chân dung (PT)', { highlights: -10, shadows: 6, lut: 'cam-jp-portrait', lutAmt: 75 }, { orange: [2, -6, 6], green: [0, -10, 0] }],
    ['Sony phim (FL)', { contrast: 14, highlights: -14, sat: -8 }, { blue: [-14, -6, -12], aqua: [-6, -6, -8], green: [14, -18, -10], yellow: [6, -12, 0], orange: [0, -4, 4] }],
    ['Sony nhạt (IN)', { contrast: -6, highlights: -20, sat: -20, fade: 12 }, { green: [0, -12, 0], blue: [0, -10, 0] }],
    ['Sony trong sáng (SH)', { exposure: 10, contrast: -8, shadows: 14, highlights: -14, vibrance: 8, tint: 2 }, { orange: [2, -8, 8], green: [4, -10, 10] }]]],
  ...CAM_LOOKS
];
// Cách làm da của studio cưới: sạch mụn, đều sáng tối, đánh khối theo hướng sáng, mặt cổ tay về cùng một tông kem hồng, vẫn còn vân da. Không bóp mặt, không trang điểm
const SKIN_W = { acne: 70, body: 55, smooth: 42, texture: 52, db: 70, sculpt: 60, wrinkle: 40, dark: 50, even: 45, shine: 45, clear: 0, whiten: 0, rosy: 0, ivory: 75, eyebright: 20, teeth: 35, lipcolor: 10 };
let toneSkin = store.get('mira.toneskin', false);
const TONE_LIST = TONES.flatMap(([g, L], q) => L.map(([n, p, h, gd]) => ({ n, g, p, h, gd, wed: !q })));
function toneP(t) { const D = E.DEFAULTS, o = {}; for (const [k, , keys] of CPG) if (['light', 'wb', 'color', 'detail', 'lut'].includes(k)) for (const q of keys) if (q !== 'nrL' && q !== 'nrC' && q !== 'sharp' && D[q] !== undefined) o[q] = clone(D[q]); o.skinGuard = 100; const { curves, ...tp } = t.p; Object.assign(o, tp); if (curves) Object.assign(o.curves, clone(curves)); for (const k in t.h) o.hsl[k] = t.h[k].slice(); if (t.gd) Object.assign(o.grade, t.gd); return o; }
const allPresets = () => [{ n: 'Da cưới studio', p: SKIN_W, style: 1, tone: 'Làn da', skin: 1 }, ...TONE_LIST.map(t => { t.full ||= toneP(t); return { n: t.n, p: t.wed && toneSkin ? t.both ||= { ...t.full, ...SKIN_W } : t.full, style: 1, tone: t.g }; }), ...BEAUTY.map(([n, p]) => ({ n, p })), ...userPresets.map((u, i) => ({ n: u.name, p: u.params, u: i, style: u.style }))];
function renderTiles() {
  $('luts').innerHTML = lutList().map(l => `<button class="tile" data-g="${l.cube ? 'cube' : l.g || ''}" data-lut="${esc(l.id)}" title="${esc(l.desc || (l.cube ? 'LUT đã nhập' : ''))}"><canvas width="90" height="120"></canvas>${esc(l.name)}${l.cube ? '<span class="x" title="Xóa LUT này">×</span>' : ''}</button>`).join('');
  let hd = ''; $('presets').innerHTML = allPresets().map((t, i) => { const g = t.tone || (t.u !== undefined ? 'Của tôi' : t.n === 'Gốc' ? 'Về ảnh gốc' : 'Làm đẹp + màu'), wk = t.u !== undefined || t.n === 'Gốc' ? '' : t.skin || !t.tone ? 'beauty' : 'color', top = g === hd ? '' : `<b class="phd" data-wk="${wk}">${esc(hd = g)}</b>`; return top + `<button class="tile" data-pi="${i}" data-wk="${wk}"><canvas width="90" height="120"></canvas>${t.style && !t.tone ? '<small class="stg">STYLE</small>' : ''}${esc(t.n)}${t.u !== undefined ? `<span class="x" data-del="${t.u}" title="Xóa preset">×</span>` : ''}</button>`; }).join('');
  markTiles(); lutFilter(); thumbsSoon();
}
let lutG = '';
function lutFilter() { document.querySelectorAll('#luts .tile').forEach(b => b.hidden = !!lutG && b.dataset.lut !== '' && b.dataset.g !== lutG); document.querySelectorAll('#lutgrp button').forEach(b => b.classList.toggle('on', b.dataset.g === lutG)); }
document.querySelectorAll('#lutgrp button').forEach(b => b.onclick = () => { lutG = b.dataset.g; lutFilter(); });
$('luts').addEventListener('click', e => {
  const b = e.target.closest('.tile'); if (!b) return; const id = b.dataset.lut;
  if (e.target.classList.contains('x')) { delete cubes[id]; store.set('mira.cubes', store.get('mira.cubes', []).filter(c => c.id !== id)); images.forEach(x => { if (cp(x).lut === id) cp(x).lut = ''; }); renderTiles(); req(); return; }
  const x = im(); if (!x) return; if (!litOld(cp(x))) cp(x).tv = TV; cp(x).lut = id; if (id && !cp(x).lutAmt) cp(x).lutAmt = 100;
  const n = syncLut(x, true); loadParams(); invalidateHi(); req(); if (n > 1) toast(`Đã áp LUT cho ${n} ảnh`);
});
// ---- Áp hàng loạt: LUT, Preset, Style, Tự động làm đẹp dùng chung 1 lựa chọn “áp cho ảnh nào” ----
let lutScope = store.get('mira.lutScope', 'one'), batch = null;
const shown = () => images.filter(y => passFlt(y)); // đang lọc theo sao / nhãn thì “tất cả” = các ảnh đang hiện ở dải ảnh
function lutTargets(x) { return lutScope === 'all' ? shown().filter(y => y !== x) : lutScope === 'sel' ? images.filter(y => y.sel && y !== x) : []; }
// fn(y, x): đổi thông số của từng ảnh; mỗi ảnh có 1 bước riêng trong Lịch sử, và cả loạt lùi được bằng 1 nút
function batchDo(label, fn, self = true) {
  const x = im(); if (!x) return 0; const T = lutTargets(x), L = self ? [x, ...T] : T; batchOn(label, y => fn(y, x), L, T.length > 0, !self && x); return L.length;
}
function batchOn(label, fn, L, many = L.length > 1, from) {
  for (const y of L) { fn(y); y.cache = {}; y.draft = null; commit(y, label); if (y.raw) rawSoon(y); }
  if (many) { batch = { label, L: L.map(y => ({ y, s: y.hist[y.hi] })) }; if (from && from.hist[from.hi]) batch.x = from; }
  batchUI(); return L.length;
}
const batchLive = () => batch ? batch.L.filter(({ y, s }) => images.includes(y) && y.hi > 0 && y.hist[y.hi] === s) : []; // ảnh nào đã sửa tiếp thì để yên
function batchUI() { const b = $('bundo'); if (!b) return; const n = batchLive().length; b.hidden = n < 2; b.textContent = `↶ Lùi cả ${n} ảnh`; if (batch) b.title = `Bỏ bước “${batch.label}” vừa áp cho ${n} ảnh. Ảnh nào đã chỉnh tiếp thì được giữ nguyên.`; }
function batchUndo() {
  const L = batchLive(), n = L.length; batch = null; if (!n) return batchUI();
  for (const { y } of L) { y.hi--; const s = y.hist[y.hi]; if (y === im()) restore(y, s); else { y.params = clone(s.p); y.cache = {}; y.draft = null; stripSoon(y); if (y.raw) rawSoon(y); } }
  sesSoon(); histUI(); batchUI(); toast(`Đã lùi lại ${n} ảnh`);
}
$('bundo').onclick = batchUndo;
function syncLut(x, self) { const lp = cp(x), l = lp.lut, a = lp.lutAmt; return batchDo('LUT', y => { if (y !== x) { if (!litOld(y.params)) y.params.tv = lp.tv || 1; y.params.lut = l; y.params.lutAmt = a; } }, self); }
function lutScopeUI() {
  document.querySelectorAll('.scope button').forEach(b => b.classList.toggle('on', b.dataset.v === lutScope));
  const n = images.filter(y => y.sel).length, m = lutScope === 'all' ? shown().length : 0;
  const h = lutScope === 'one' ? '' : lutScope === 'all' ? `Bấm một lần là áp cho cả ${m} ảnh${m < images.length ? ' đang hiện ở dải ảnh' : ''}.` : n ? `Bấm một lần là áp cho ảnh đang xem và ${n} ảnh đã tick.` : 'Tick các ảnh ở dải ảnh bên dưới (hoặc “Chọn tất cả”) trước.';
  document.querySelectorAll('.scopehint').forEach(p => { p.textContent = h; p.hidden = !h; });
  const k = im() ? 1 + lutTargets(im()).length : 0; $('auto').textContent = k > 1 ? `✦ Tự động làm đẹp ${k} ảnh` : '✦ Tự động làm đẹp'; batchUI();
}
document.querySelectorAll('.scope button').forEach(b => b.onclick = () => { lutScope = b.dataset.v; store.set('mira.lutScope', lutScope); lutScopeUI(); });
$('lutsync').onclick = () => { const x = im(); if (!x) return; if (lutScope === 'one') { lutScope = images.some(y => y.sel && y !== x) ? 'sel' : 'all'; store.set('mira.lutScope', lutScope); lutScopeUI(); } const n = syncLut(x, false); toast(n ? `Đã đồng bộ LUT “${lutList().find(l => l.id === cp(x).lut)?.name || 'Không dùng'}” cho ${n} ảnh khác` : 'Không có ảnh nào khác để đồng bộ'); };
$('lutAmt').addEventListener('change', () => { const x = im(); if (x && lutTargets(x).length) syncLut(x, false); });
// ---- Dải ảnh hiện luôn ảnh sau chỉnh (vẽ nhỏ, làm lúc máy rảnh) ----
const stripQ = new Set(); let stripT = 0;
function stripSoon(y) { if (!y) return; stripQ.delete(y); stripQ.add(y); if (!stripT) stripT = setTimeout(stripPump, 350); }
async function stripPump() {
  while (stripQ.size) {
    const y = stripQ.values().next().value; stripQ.delete(y); if (!images.includes(y) || y.aiState === 'wait' || y.aiState === 'run') continue; // AI xem xong sẽ gọi lại
    try {
      const q = y.params, k = JSON.stringify([q, y.ops.length, y.opsVer || 0, y.lmaskV || 0]); if (k === y.thK) continue; y.thK = k;
      y.th0 ??= y.thumb; let url = y.th0; if (y.ops.length || JSON.stringify(q) !== JSON.stringify(E.DEFAULTS)) await needO(y);
      if (y.ops.length || JSON.stringify(q) !== JSON.stringify(E.DEFAULTS)) {
        const W = y.orig.width, H = y.orig.height, s = Math.max(152 / W, 200 / H), w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s)), big = mkC(W, H), c = mkC(w, h), g = c.getContext('2d', { willReadFrequently: true });
        big.getContext('2d').putImageData(y === im() && y.prev ? y.prev : y.ops.length ? baseOf(y) : y.orig, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, w, h);
        g.putImageData(E.render(g.getImageData(0, 0, w, h), y.ai, q, { bgImg, cubes, lmasks: y.lmask }, {}), 0, 0);
        const t = mkC(152, 200), tx = t.getContext('2d'), cr = q.crop; tx.fillStyle = '#23262d'; tx.fillRect(0, 0, 152, 200);
        const X = cr ? cr.x0 * w : 0, Y = cr ? cr.y0 * h : 0, cw = cr ? Math.max(1, (cr.x1 - cr.x0) * w) : w, ch = cr ? Math.max(1, (cr.y1 - cr.y0) * h) : h, z = Math.max(152 / cw, 200 / ch); tx.drawImage(c, X, Y, cw, ch, (152 - cw * z) / 2, (200 - ch * z) / 2, cw * z, ch * z);
        url = t.toDataURL('image/jpeg', .8);
      }
      if (url !== y.thumb) { y.thumb = url; listSoon(); }
    } catch (e) { console.warn('strip', e.message); }
    await new Promise(r => setTimeout(r, 12));
  }
  stripT = 0;
}
$('presets').addEventListener('click', e => {
  const b = e.target.closest('.tile'); if (!b) return;
  if (e.target.dataset.del !== undefined) { userPresets.splice(+e.target.dataset.del, 1); store.set('mira.presets', userPresets); renderTiles(); return; }
  const t = allPresets()[+b.dataset.pi];
  const n = batchDo(t.style ? 'Style: ' + t.n : 'Preset: ' + t.n, y => t.style ? putGroups(y, t.p) : putPreset(y, t.p)); if (!n) return;
  loadParams(); invalidateHi(); req(); if (n > 1) toast(`Đã áp “${t.n}” cho ${n} ảnh`);
});
$('tskin').checked = toneSkin; $('tskin').onchange = e => { toneSkin = e.target.checked; store.set('mira.toneskin', toneSkin); renderTiles(); };
$('skinw').onclick = () => { if (!im()) return; const n = batchDo('Da studio', y => Object.assign(y.params, SKIN_W)); loadParams(); invalidateHi(); req(); toast(n > 1 ? `Đã làm da studio cho ${n} ảnh` : 'Đã làm da studio'); };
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
  document.querySelectorAll('#presets .tile').forEach((b, i) => b.classList.toggle('on', !!p && !!ap[i] && (ap[i].tone ? Object.entries(ap[i].p).every(([k, v]) => k === 'tv' || JSON.stringify(v) === JSON.stringify(p[k])) : ALL_ROWS.every(([k]) => (ap[i].p[k] ?? E.DEFAULTS[k] ?? 0) === p[k]) && (ap[i].p.lut || '') === p.lut)));
}
let thumbT = 0;
function thumbsSoon() { clearTimeout(thumbT); thumbT = setTimeout(thumbs, 150); }
let thumbN = 0;
async function thumbs() {
  const my = ++thumbN; let t9 = performance.now(); const rest = async () => { if (performance.now() - t9 > 14) { await new Promise(r => setTimeout(r, 0)); t9 = performance.now(); } return my === thumbN; }; // vẽ từng ô, nhường máy cho giao diện
  const x = im(); if (!x?.prev) return; const on = id => $('p-' + id).classList.contains('on'); if (on('portrait')) return mkThumbs(x, rest); if (!on('lut') && !on('preset')) return;
  const tw = 90, th = 120, s = Math.max(tw / x.prev.width, th / x.prev.height), ox = (tw - x.prev.width * s) / 2, oy = (th - x.prev.height * s) / 2;
  const c = Object.assign(document.createElement('canvas'), { width: x.prev.width, height: x.prev.height }); c.getContext('2d').putImageData(x.prev, 0, 0);
  const t = Object.assign(document.createElement('canvas'), { width: tw, height: th }), tx = t.getContext('2d', { willReadFrequently: true });
  tx.drawImage(c, ox, oy, x.prev.width * s, x.prev.height * s);
  const src = tx.getImageData(0, 0, tw, th), ai = x.ai?.faces ? { faces: x.ai.faces.map(f => f.map(q => ({ x: (q.x * x.prev.width * s + ox) / tw, y: (q.y * x.prev.height * s + oy) / th }))), seg: null, grp: x.ai.grp } : null;
  const put = (b, p) => b.querySelector('canvas').getContext('2d').putImageData(E.render(src, ai, p, env(), null), 0, 0);
  if (on('lut')) for (const b of [...document.querySelectorAll('#luts .tile')].sort((a, c) => a.hidden - c.hidden)) { if (!await rest()) return; const p = clone(E.DEFAULTS); p.lut = b.dataset.lut; put(b, p); }
  if (on('preset')) { const ap = allPresets(); for (const [i, b] of [...document.querySelectorAll('#presets .tile')].entries()) { if (!await rest() || !ap[i]) return; const p = Object.assign(clone(E.DEFAULTS), clone(ap[i].p)); p.bgmode = 'none'; put(b, p); } }
}

// ô xem thử trang điểm: vẽ ngay trên khuôn mặt của ảnh đang xem (mặt đang chọn, không thì mặt to nhất)
let mkKey = ''; const mkNow = () => { const x = im(); return x ? [x.iid, x.opsVer || 0, x.ops.length, x.aiState, selFace].join() : ''; };
async function mkThumbs(x, rest) {
  const r0 = $('mklooks').getBoundingClientRect(), v = PO.getBoundingClientRect(); if (!r0.height || r0.top > v.bottom || r0.bottom < v.top) return; // chưa cuộn tới thì chưa vẽ
  const key = mkNow(); if (key === mkKey) return; const F = x.ai?.faces || [], W = x.prev.width, H = x.prev.height, fw = f => Math.hypot((f[234].x - f[454].x) * W, (f[234].y - f[454].y) * H); $('mkno').hidden = !(x.aiState === 'done' && !F.length);
  const f = F[selFace] || [...F].sort((a, b) => fw(b) - fw(a))[0], T = 96, B = [...document.querySelectorAll('#mklooks canvas')]; if (!f) { B.forEach(c => c.getContext('2d').clearRect(0, 0, T, T)); if (x.aiState === 'done') mkKey = key; return; }
  const xs = E.LM.oval.map(i => f[i].x * W), ys = E.LM.oval.map(i => f[i].y * H), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, S = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.3, x0 = cx - S / 2, y0 = cy - S / 2, Q = 192;
  const c = mkC(W, H); c.getContext('2d').putImageData(x.prev, 0, 0); const t = mkC(Q, Q), g = t.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#222'; g.fillRect(0, 0, Q, Q); g.imageSmoothingQuality = 'high'; g.drawImage(c, x0, y0, S, S, 0, 0, Q, Q);
  const src = g.getImageData(0, 0, Q, Q), ai = { faces: [f.map(q => ({ x: (q.x * W - x0) / S, y: (q.y * H - y0) / S }))], seg: null }, o = mkC(Q, Q), og = o.getContext('2d');
  for (const [i, b] of B.entries()) { if (!await rest() || x !== im()) return; const p = clone(E.DEFAULTS); p.mkLook = MK_LOOKS[i + 1][0]; p.mkAmt = 100; mkSet(p); og.putImageData(E.render(src, ai, p, env(), null), 0, 0); const d = b.getContext('2d'); d.imageSmoothingQuality = 'high'; d.drawImage(o, 0, 0, T, T); }
  mkKey = key;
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
let viewT = 0, slT = 0, glT = 0, docT = 0;
const viewRot = () => work === 'ps' && PS ? PS.S.rot : 0; // góc xoay khung nhìn (Rotate View Tool)
const unrot = (x, y) => { const r = viewRot(); if (!r) return [x, y]; const cx = vp.clientWidth / 2, cy = vp.clientHeight / 2, a = -r * Math.PI / 180, dx = x - cx, dy = y - cy; return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]; };
// Chỉ đổi vị trí lớp ảnh (card màn hình tự phóng), gom mọi nấc lăn chuột trong cùng một khung hình; chữ trạng thái ghi sau cùng
function applyView(glide) { if (PS) { PS.textPlace(); PS.drawRulers(); clearTimeout(docT); docT = setTimeout(() => work === 'ps' && PS.docsUI(), 60); }
  const rt = viewRot();
  if (glide) { layer.classList.add('gl'); clearTimeout(glT); glT = setTimeout(() => layer.classList.remove('gl'), 190); } else if (layer.classList.contains('gl')) layer.classList.remove('gl');
  layer.style.transform = (rt ? `translate(${vp.clientWidth / 2}px,${vp.clientHeight / 2}px) rotate(${rt}deg) translate(${-vp.clientWidth / 2}px,${-vp.clientHeight / 2}px) ` : '') + `translate(${panX}px,${panY}px) scale(${zoom})`; if (viewT) return;
  viewT = requestAnimationFrame(() => { viewT = 0; const x = im(); $('zpct').textContent = x ? Math.round(zoom * cv.width / x.fw * 100) + '%' : '100%'; clearTimeout(slT); slT = setTimeout(statusLine, 90); });
}
function fit() { if (!cv.width || !vp.clientWidth || !vp.clientHeight) return; const w = vp.clientWidth, h = vp.clientHeight; zoom = Math.min(w / cv.width, h / cv.height) * .94; panX = (w - cv.width * zoom) / 2; panY = (h - cv.height * zoom) / 2; fitted = true; applyView(); scheduleHi(1); }
function zoomAt(z, cx, cy, glide) { [cx, cy] = unrot(cx, cy); const x = im(); if (!x || !vp.clientWidth) return; if (!(zoom > 0) || !isFinite(panX + panY)) fit(); const minZ = Math.min(vp.clientWidth / cv.width, vp.clientHeight / cv.height) * .2, maxZ = 8 * x.fw / cv.width; z = Math.max(minZ, Math.min(maxZ, z)); panX = cx - (cx - panX) * z / zoom; panY = cy - (cy - panY) * z / zoom; zoom = z; fitted = false; applyView(glide); scheduleHi(1); }
const vpCenter = () => [vp.clientWidth / 2, vp.clientHeight / 2];
const to100 = () => { const x = im(); if (x) zoomAt(x.fw / cv.width, ...vpCenter(), 1); };
$('zin').onclick = () => zoomAt(zoom * 1.4, ...vpCenter(), 1);
$('zout').onclick = () => zoomAt(zoom / 1.4, ...vpCenter(), 1);
$('zfit').onclick = fit;
$('zpct').onclick = () => fitted ? to100() : fit();
vp.addEventListener('wheel', e => {
  e.preventDefault(); if (!im()) return; const b = vp.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey || e.altKey) zoomAt(zoom * Math.exp(-(e.deltaY || e.deltaX) * .01), e.clientX - b.left, e.clientY - b.top, Math.abs(e.deltaY || e.deltaX) > 30 || e.deltaMode); // chụm 2 ngón, ⌥ + lăn (như Photoshop) hoặc ⌘ + lăn
  else { panX -= e.deltaX; panY -= e.deltaY; fitted = false; applyView(); scheduleHi(1); }
}, { passive: false });
addEventListener('resize', () => { if (fitted) fit(); else scheduleHi(1); });

// ---- Khi phóng to: vẽ lại phần đang nhìn thấy ở độ phân giải gốc ----
let hiTimer = 0, hiToken = 0;
let hiT = null, qTimer = 0, qBusy = false, qAgain = false, hiVer = 0; // hiT: mảnh đang hiện { x, n, dpp, q: 1 nét nhanh · 2 đủ, v }
function invalidateHi() { $('hi').style.display = 'none'; hiT = null; hiVer++; hiToken++; clearTimeout(hiTimer); clearTimeout(qTimer); qTimer = 0; }
// view = 1: chỉ đổi khung nhìn (phóng, kéo) → mảnh đang có vẫn đúng, đủ rộng và đủ nét thì khỏi vẽ lại
function scheduleHi(view) { if (view !== 1) hiVer++; clearTimeout(hiTimer); hiTimer = setTimeout(() => { renderQuick(.92); renderHi(); }, view === 1 ? 110 : 160); /* tay dừng: nét hẳn */ if (!qTimer) qTimer = setTimeout(() => { qTimer = 0; renderQuick(); }, 45); }
function hiView(pad) { const ra = viewRot() * Math.PI / 180, vw = vp.clientWidth, vh = vp.clientHeight, ex = ra ? (vw * Math.abs(Math.cos(ra)) + vh * Math.abs(Math.sin(ra)) - vw) / 2 : 0, ey = ra ? (vh * Math.abs(Math.cos(ra)) + vw * Math.abs(Math.sin(ra)) - vh) / 2 : 0, x0 = Math.max(0, (-ex - panX) / zoom), y0 = Math.max(0, (-ey - panY) / zoom), x1 = Math.min(cv.width, (vw + ex - panX) / zoom), y1 = Math.min(cv.height, (vh + ey - panY) / zoom), a = (x1 - x0) * pad, b = (y1 - y0) * pad; return { prevW: cv.width, dpp: zoom * devicePixelRatio, see: [x0 / cv.width, y0 / cv.height, x1 / cv.width, y1 / cv.height], n: [Math.max(0, x0 - a) / cv.width, Math.max(0, y0 - b) / cv.height, Math.min(cv.width, x1 + a) / cv.width, Math.min(cv.height, y1 + b) / cv.height] }; }
const hiHas = (x, v, min) => { const t = hiT; if (!t || t.x !== x || $('hi').style.display === 'none' || t.v !== hiVer) return false; const top = x.fw / cv.width; return t.n[0] <= v.see[0] + 1e-4 && t.n[1] <= v.see[1] + 1e-4 && t.n[2] >= v.see[2] - 1e-4 && t.n[3] >= v.see[3] - 1e-4 && t.dpp >= Math.min(v.dpp, top) * min; };
function hiPut(x, r, v, q) { const hc = $('hi'); hc.width = r.bmp.width; hc.height = r.bmp.height; hc.getContext('bitmaprenderer').transferFromImageBitmap(r.bmp); /* trao thẳng cho card màn hình, không chép lại điểm ảnh → không khựng */ hc.dataset.q = q; hiT = { x, n: r.rect, dpp: Math.min(v.dpp, x.fw / cv.width), q, v: v.ver };
  Object.assign(hc.style, { display: 'block', left: r.rect[0] * cv.width + 'px', top: r.rect[1] * cv.height + 'px', width: (r.rect[2] - r.rect[0]) * cv.width + 'px', height: (r.rect[3] - r.rect[1]) * cv.height + 'px' }); }
const shaped = p => p.bgmode !== 'none'; // thay nền: chi tiết gốc không còn khớp chỗ (đổi dáng thì luồng vẽ tự dời chi tiết theo)
async function renderQuick(min = .6) {
  const x = im(); if (!x || showOrig || split || !zw || shaped(x.params) || zoom * devicePixelRatio <= 1.05 || x.fw / cv.width <= 1.01) return; const v = hiView(.1); if (!(v.see[2] > v.see[0] && v.see[3] > v.see[1]) || hiHas(x, v, min)) return;
  if (qBusy) { qAgain = Math.max(qAgain || 0, min); return; } qBusy = true; v.ver = hiVer;
  try { if (zst.x === x && zst.shot) { const r = await zw.call({ type: 'zq', iid: x.iid, ...v }); if (x === im() && !showOrig && !split && v.ver === hiVer && !(hiT?.q === 2 && hiHas(x, hiView(0), min))) hiPut(x, r, { ...v, dpp: Math.min(v.dpp, r.top) }, 1); r.bmp.close(); } }
  catch (e) { if (e.message !== 'empty') console.error('nét nhanh', e); }
  qBusy = false; if (qAgain) { const k = qAgain; qAgain = false; renderQuick(k); }
}
// Luồng riêng chỉ để làm nét: vừa mở ảnh là nạp sẵn bản đủ độ phân giải (RAW thì rửa nhanh ~0,5 giây), phóng to lúc nào cũng có ngay, không phải xếp hàng sau các việc nặng
const zw = (() => { try { return mkWorker(); } catch { return null; } })(), zst = { x: null, key: '', bk: '', shot: false }; let zT = 0;
function zSync(x, fld) { clearTimeout(zT); if (!zw || x.fw / cv.width <= 1.01) return; zT = setTimeout(async () => {
  if (x !== im() || !x.shot) return; const job = await workerJob(x, false), rk = x.raw ? rawKey(x) : '', key = job.opsKey.replace(/:\d+$/, '') + '|' + rk, bk = (x.opsVer || 0) + ':' + x.orig.width, same = zst.x === x, m = { type: 'zset', iid: job.iid, fld };
  try { if (!same || zst.key !== key) { let file = await needF(x); if (x.raw && x.rawFK !== rk && window.native?.rawDevelop) file = new Blob([(await window.native.rawDevelop(x.raw.path, rawP(x), 0)).data], { type: 'image/jpeg' }); if (x !== im()) return; Object.assign(m, { key, file, max: FULLMAX, ops: job.ops }); }
    if (!same || zst.bk !== bk) m.base = await createImageBitmap(baseOf(x)); m.shot = await createImageBitmap(x.shot); { const T = dispP(x).tallS ? E.tallMap(x.ai, cv.width, cv.height, x.params) : null; if (T) m.tall = Float32Array.from({ length: 1025 }, (_, i) => T(i / 1024)); }
    if (x !== im()) return; zst.x = x; zst.key = key; zst.bk = bk; zst.shot = true; const p = zw.call(m, [m.base, m.shot].filter(Boolean)); renderQuick(); await p; renderQuick(); preFull(x);
  } catch (e) { console.error('nạp sẵn bản nét', e); } }, zoom * devicePixelRatio > 1.05 ? 0 : 90); }
// đứng lại lâu hơn ở một ảnh: nạp sẵn cho luồng làm đẹp đủ độ phân giải
let preT = 0; function preFull(x) { clearTimeout(preT); preT = setTimeout(async () => { if (x !== im() || x.fw / cv.width <= 1.01 || pvBusy || hiBusy || document.hidden) return; try { if (x.raw) { await rawFull(x, true); if (x !== im()) return; } const j = await workerJob(x, false); await rw.call({ type: 'load', iid: j.iid, file: x.file, max: FULLMAX, ops: j.ops, opsKey: j.opsKey }); } catch {} }, x.raw ? 1200 : 400); }
async function hiBase(x, skip) {
  if (x.raw) await rawFull(x);
  if (x.hiCanvas && !skip) return x.hiCanvas;
  const bmp = await createImageBitmap(await needF(x), { imageOrientation: 'from-image' }), s = Math.min(1, FULLMAX / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) }), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  if (x.ops.length) { const d = g.getImageData(0, 0, c.width, c.height); E.applyOps(d, x.ops.filter(op => op !== skip)); g.putImageData(d, 0, 0); }
  if (skip) return c;
  return x.hiCanvas = c;
}
// Luồng vẽ riêng (render-worker.js): vẽ nét gốc khi phóng to & xuất ảnh, giao diện không bị khóa
function mkWorker() { const w = new Worker(new URL('./render-worker.js', import.meta.url), { type: 'module' }), wait = new Map(); let n = 0; const drop = m => { for (const p of wait.values()) p.rej(new Error(m)); wait.clear(); };
  w.onmessage = ({ data }) => { const p = wait.get(data.id); if (!p) return; wait.delete(data.id); data.ok ? p.res(data) : p.rej(new Error(data.error)); };
  w.onerror = e => drop(e.message || 'Luồng vẽ gặp lỗi');
  return { end() { w.terminate(); drop('Đã dừng'); }, call: (msg, tr) => new Promise((res, rej) => { const id = ++n; wait.set(id, { res, rej }); try { w.postMessage({ ...msg, id }, tr || []); } catch (e) { wait.delete(id); rej(e); } }) }; }
const rw = mkWorker();
let iidSeq = 0;
// Luồng vẽ bản xem trước (riêng, để xuất ảnh / nét gốc không làm chậm): giao diện không bao giờ bị đơ khi chuyển ảnh, kéo thanh trượt
const pw = (() => { try { return mkWorker(); } catch { return null; } })();
const baseOf = x => { if (x.prev) return x.prev; const b = cloneID(x.orig); E.applyOps(b, x.ops); return b; };
async function pvCall(x, o = {}) {
  const job = await workerJob(x, false), bk = (x.opsVer || 0) + ':' + x.orig.width, ak = x.aiW?.k ?? 'none';
  const need = [x.params.lut, ...(x.params.layers || []).map(l => l.p?.lut)].filter(k => k && cubes[k]), sub = {}; for (const k of need) sub[k] = cubes[k]; // chỉ gửi LUT đang dùng
  const msg = { type: 'prev', iid: job.iid, bk, ak, p: dispP(x), env: { ...job.env, cubes: sub }, draft: !!o.draft, warm: !!o.warm, tint: o.tint };
  let r = await pw.call(x.pwBK === bk && x.pwAK === ak ? msg : { ...msg, base: baseOf(x), ai: job.ai });
  if (r.need) await needO(x); if (r.need) r = await pw.call({ ...msg, base: baseOf(x), ai: job.ai });
  x.pwBK = bk; x.pwAK = ak; return r;
}
let pvBusy = false, pvNext = null;
// Tăng chiều cao làm ảnh dời chỗ; đang cầm cọ, chọn vùng thì hiện dáng gốc để tô đúng chỗ, xong lại kéo cao
const srcView = () => !['move', 'zoom', 'crop'].includes(tool) || isMask(), dispP = x => x.params.tallS && srcView() ? { ...x.params, tallS: 0 } : x.params, tallOf = x => x?.params.tallS && !srcView() && !showOrig ? E.tallMap(x.ai, cv.width, cv.height, x.params) : null;
const outY = (x, v) => { const T = tallOf(x); if (!T) return v; let a = 0, b = 1; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; T(m) < v ? a = m : b = m; } return (a + b) / 2; };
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
          if (!draft) { x.shot?.close?.(); x.shot = r.bmp; x.shotV = (x.shotV || 0) + 1; reqOv(); hist = r.hist; clearTimeout(histT); histT = setTimeout(drawCurve, 60); scheduleHi(); zSync(x, r.fld); } else r.bmp.close();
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
// điểm ảnh 16-bit gốc của ảnh (RAW, TIFF, PNG / HEIC trên 8-bit); ảnh 8-bit → null
async function px16(x) { const p = x.raw?.path || x.src; if (!p || !window.native?.px16 || (!x.raw && !/\.(tiff?|png|hei[cf]|avif)$/i.test(p))) return null; try { return await window.native.px16(p, x.raw ? rawP(x) : null); } catch (e) { console.error('px16', e.message); return null; } }
async function workerJob(x, full = true) {
  await needO(x);
  if (full) await needF(x); if (full && x.raw) await rawFull(x); // xuất ảnh / phóng to: dùng bản rửa RAW độ phân giải gốc mới nhất
  const ops = await Promise.all(x.ops.filter(op => !op.off).map(async op => { if (op.t !== 'patch') return op; const { gl, ...o } = op; return { ...o, ib: undefined, bmp: op.ib || (op.ib = await createImageBitmap(op.bmp)) }; }));
  const ok = [!!x.ai?.seg, !!x.ai?.matte, Object.keys(x.ai?.obj || {}).join(), x.matV || 0, x.ai?.grp?.join('.')].join();
  if (x.ai && x.aiW?.k !== ok) {
    const obj = {}; for (const [k, c] of Object.entries(x.ai.obj || {})) obj[k] = await createImageBitmap(c);
    x.aiW = { k: ok, v: { faces: x.ai.faces, heads: x.ai.heads, grp: x.ai.grp, seg: x.ai.seg ? await createImageBitmap(x.ai.seg) : null, matte: x.ai.matte ? await createImageBitmap(x.ai.matte) : null, obj } };
  }
  const lk = Object.keys(x.lmask || {}).join() + ':' + Object.values(x.lmask || {}).map(c => c.width).join() + ':' + (x.lmaskV || 0);
  if (x.lmask && x.lmaskW?.k !== lk) { const v = {}; for (const [k, c] of Object.entries(x.lmask)) v[k] = await createImageBitmap(c); x.lmaskW = { k: lk, v }; }
  return { iid: x.iid ??= ++iidSeq, file: x.file, ops, opsKey: x.ops.length + ':' + (x.opsVer || 0) + ':' + (x.fileV || 0), max: FULLMAX, ai: x.aiW?.v || null, p: x.params, env: { bgImg, cubes, lmasks: x.lmaskW?.v } };
}
let hiBusy = false, hiAgain = false;
async function renderHi() {
  const x = im(); if (!x || showOrig || split) return;
  if (zoom * devicePixelRatio <= 1.05 || x.fw / cv.width <= 1.01) { $('hi').style.display = 'none'; hiT = null; return; }
  const see = hiView(0).see;
  if (!isFinite(see[0] + see[1] + see[2] + see[3]) && zoom !== 0) { console.error('khung nhìn hỏng', JSON.stringify([zoom, panX, panY, cv.width, cv.height, x.fw, vp.clientWidth, vp.clientHeight].map(String))); fit(); return; } // tự chữa: đưa ảnh về vừa màn hình
  if (!((see[2] - see[0]) * cv.width >= 4 && (see[3] - see[1]) * cv.height >= 4)) return;
  const view = hiView(.12); view.ver = hiVer; if (hiT?.q === 2 && hiHas(x, view, .9)) return; // mảnh đang hiện vẫn đủ
  if (hiBusy) { hiAgain = true; return; } // đang vẽ dở → vẽ lại 1 lần nữa khi xong (bỏ qua các yêu cầu cũ)
  hiBusy = true; const tok = ++hiToken; status('Đang vẽ nét gốc…'); // chụp lại khung nhìn trước khi chờ (đang chờ có thể đã sang ảnh khác)
  try {
    const r = await rw.call({ type: 'hi', ...(await workerJob(x)), p: dispP(x), ...view });
    if (tok === hiToken && x === im() && !showOrig && !split && view.ver === hiVer) hiPut(x, r, view, 2);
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
// Lớp phủ xem vùng người: tính và tô ở luồng riêng (trước đây tính ngay tại giao diện, khựng 0,5–0,9 giây mỗi lần đổi mép viền)
const idOf = (m => o => o && typeof o === 'object' ? m.get(o) || (m.set(o, ++m.n), m.n) : 0)(Object.assign(new WeakMap(), { n: 0 }));
const tintKey = x => { const p = x.params; return [idOf(x), x.opsVer || 0, x.ops.length, idOf(x.prev), idOf(x.ai), x.matV || 0, Object.keys(x.ai?.obj || {}).join(), p.feather, JSON.stringify(p.edge || 0), idOf(p.mask), p.mask?.length, idOf(p.objSel), p.objSel?.length, idOf(p.subjOff), p.subjOff?.length, viewMode].join('|'); };
async function tintAsk(x, k) {
  if (ovA.busy || !(x.ai?.seg || x.ai?.matte)) return; ovA.busy = true;
  try { const vm = viewMode; let bmp;
    if (pw) bmp = (await pvCall(x, { tint: vm })).bmp;
    else { const A = E.personAlpha(x.prev, x.ai, x.params, x.cache); if (A) bmp = await createImageBitmap(E.tintAlpha(A, x.prev.width, x.prev.height, vm)); }
    ovA.bmp?.close?.(); ovA.bmp = bmp; ovA.x = x; ovA.k = k; }
  catch (e) { console.error('lớp phủ', e); ovA.k = k; }
  ovA.busy = false; reqOv(); // trong lúc tính mà thông số đã đổi tiếp → lần vẽ này sẽ hỏi lại
}
function draw() {
  raf = 0; const x = im(); if (!x) return;
  if (!x.prev) { rebuildPrev(x); imgDirty = true; if (!x.prev) return void needO(x).then(req); }
  if (!imgDirty) {}
  else if ((imgDirty = false), showOrig) { ctx.putImageData(x.orig, 0, 0); $('hi').style.display = 'none'; }
  else if (pw) prevRender(x, performance.now() - lastInput < 200); // vẽ ở luồng riêng → giao diện luôn mượt
  else if (performance.now() - lastInput < 200) {
    const d = draftOf(x), o = E.render(d.img, x.ai, dispP(x), { ...env(), fast: true }, d.cache);
    d.canvas.getContext('2d').putImageData(o, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(d.canvas, 0, 0, cv.width, cv.height);
  } else {
    const o = E.render(x.prev, x.ai, dispP(x), env(), x.cache); ctx.putImageData(o, 0, 0);
    if (split) { const w = Math.round(cv.width * splitX); if (w > 0) ctx.putImageData(x.orig, 0, 0, 0, 0, w, cv.height); }
    clearTimeout(histT); histT = setTimeout(() => { hist = E.histogram(o); drawCurve(); }, 150);
    scheduleHi();
  }
  if (lastInput && performance.now() - lastInput < 200) imgDirty = true; // bản nháp → sẽ vẽ lại nét khi dừng tay
  $('handle').style.display = split && !showOrig ? 'block' : 'none'; $('handle').style.left = splitX * 100 + '%';
  octx.clearRect(0, 0, ov.width, ov.height);
  if (isMask() && !showOrig) {
    const k = tintKey(x); if (ovA.k !== k) tintAsk(x, k);
    if (ovA.x === x && ovA.bmp && (x.ai?.seg || x.ai?.matte)) octx.drawImage(ovA.bmp, 0, 0, ov.width, ov.height); // đang tính bản mới thì tạm giữ lớp phủ cũ của chính ảnh này
  }
  if (!showOrig) {
    if (mstroke?.poly) { octx.save(); octx.lineWidth = Math.max(1.5, ov.width / 800); octx.setLineDash([8, 6]); octx.strokeStyle = mstroke.m === 'sub' || mstroke.gsub ? '#ff3b5c' : mstroke.m === 'glass' ? '#c9a6ff' : mstroke.m === 'gen' ? '#ffcc33' : '#3ddc84'; octx.fillStyle = octx.strokeStyle + '33'; octx.beginPath(); mstroke.pts.forEach(([a, b], i) => i ? octx.lineTo(a * ov.width, b * ov.height) : octx.moveTo(a * ov.width, b * ov.height)); octx.closePath(); octx.fill(); octx.stroke(); octx.restore(); }
    else if (mstroke) { octx.save(); octx.strokeStyle = mstroke.m === 'add' ? '#3ddc84' : mstroke.m === 'refine' ? '#4fb3ff' : mstroke.m === 'glass' ? '#c9a6ff' : '#ff3b5c'; octx.globalAlpha = .5; octx.lineCap = octx.lineJoin = 'round'; octx.lineWidth = mstroke.r * 2 * Math.max(ov.width, ov.height); octx.beginPath(); mstroke.pts.forEach(([a, b], i) => i ? octx.lineTo(a * ov.width, b * ov.height) : octx.moveTo(a * ov.width, b * ov.height)); if (mstroke.pts.length === 1) octx.lineTo(mstroke.pts[0][0] * ov.width + .1, mstroke.pts[0][1] * ov.height); octx.stroke(); octx.restore(); }
  }
  if (!showOrig) { if ($('ceview').checked && work === 'color' && $('p-light').classList.contains('on') && cp(x).ce?.length) drawCeView(x); drawLayerGuides(x); }
  drawPen();
  if (hover.c && tool === 'subject' && !showOrig) octx.drawImage(hover.c, 0, 0, ov.width, ov.height);
  if (objSt?.moved && !showOrig) { octx.save(); octx.strokeStyle = objSt.alt ? '#ff3b5c' : '#3c96ff'; octx.globalAlpha = .75; octx.lineCap = octx.lineJoin = 'round'; octx.lineWidth = Math.max(3, 7 / zoom); octx.beginPath(); objSt.pts.forEach(([a, b], i) => i ? octx.lineTo(a * ov.width, b * ov.height) : octx.moveTo(a * ov.width, b * ov.height)); octx.stroke(); octx.restore(); }
  gselDraw(x); lyDraw(x); toolDraw(x);
  if (erase || aiBusy) { const st = erase || lastErase; if (st) { octx.save(); octx.strokeStyle = st.sub ? '#ff3b5c' : getComputedStyle(document.documentElement).getPropertyValue('--acc').trim(); octx.globalAlpha = .45; octx.lineCap = octx.lineJoin = 'round'; octx.lineWidth = st.r * 2 * Math.max(ov.width, ov.height); octx.beginPath(); st.pts.forEach(([a, b], i) => i ? octx.lineTo(a * ov.width, b * ov.height) : octx.moveTo(a * ov.width, b * ov.height)); if (st.pts.length === 1) octx.lineTo(st.pts[0][0] * ov.width + .1, st.pts[0][1] * ov.height); octx.stroke(); if (st.holes) { const H = st.holes; octx.drawImage(H.c, H.x0 * ov.width, H.y0 * ov.height, (H.x1 - H.x0) * ov.width, (H.y1 - H.y0) * ov.height); } octx.restore(); } }
  if (x.ai?.faces?.length && $('p-portrait').classList.contains('on') && !showOrig) {
    const acc = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#3b82f6', lw = Math.max(1.5, ov.width / 700);
    x.ai.faces.forEach((f, i) => { const [a, b0, c, d0] = faceBox(f), b = outY(x, b0), d = outY(x, d0), m = (c - a) * .08; if (selFace >= 0 && i !== selFace && x.ai.faces.length > 1) octx.globalAlpha = .35; octx.strokeStyle = acc; octx.lineWidth = i === selFace ? lw * 2 : lw; octx.setLineDash(i === selFace ? [] : [lw * 4, lw * 3]);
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
const TOOL_NAMES = { cpick: 'Hút màu — bấm vào màu cần chỉnh trên ảnh', lbrush: 'Tô mask lớp — ⌥ để xóa bớt', lgrad: 'Đặt gradient — kéo trên ảnh', pen: 'Pen — vẽ đường bao để tạo vùng chọn', zoom: 'Thu phóng', rect: 'Quét khung — kéo để chọn vùng', lasso: 'Quét tự do (Lasso) — vẽ vòng quanh vùng', glass: 'Vật liệu trong suốt — tô lên voan, ren, kính', refine: 'Tinh chỉnh viền — tô dọc viền tóc', subject: 'AI chọn vật thể — bấm: thêm · ⌥ bấm: bỏ · ⇧ bấm: chỉ giữ', maskadd: 'Thêm vùng người', masksub: 'Bớt vùng nền', heal: 'Xóa mụn thủ công', erase: 'Generative Fill — tô lên chỗ cần sửa', push: 'Đẩy dáng', bulge: 'Phóng to vùng' };
const SELT = ['rect', 'ellipse', 'lasso', 'plasso'];
const isMask = () => maskView || (tool === 'subject' && objCutMode()) || (SELT.includes(tool) ? selMode !== 'gen' : false) || // Pen (giống Photoshop): chỉ vẽ đường, không phủ màu lên ảnh
  tool === 'maskadd' || tool === 'masksub' || tool === 'refine' || tool === 'glass';
let maskView = false, lastMouse = null; vp.addEventListener('pointermove', e => lastMouse = e, true);
let eraseWarmed = 0;
function setTool(m) { if (!toolOK(m)) setWork(TOOLW[m][0], TOOLW[m][0] === 'color' ? 'tool' : undefined); if (Date.now() - eraseWarmed > 60e3 && ['erase', 'subject', 'maskadd', 'wand', 'rect', 'ellipse', 'lasso', 'plasso', 'pen'].includes(m)) { eraseWarmed = Date.now(); window.native?.eraseWarm?.(); } if (m !== 'move' && lyEdit) lyDone(); if (tool === 'crop' && m !== 'crop') cropEd = null; if (m === 'crop' && tool !== 'crop') cropStart(); if (tool === 'plasso' && m !== 'plasso' && mstroke?.kind === 'plasso') mstroke = null; if (tool === 'patch' && m !== 'patch') patchSt = null; railMark(m); if (!['pen', 'psel', 'dsel'].includes(m) && penAny() && !(work === 'ps' && ['hand', 'zoom', 'rotview'].includes(m))) { pen.subs = []; pen.hover = null; } tool = m; vp.classList.toggle('ztool', m === 'zoom'); document.querySelectorAll('#rail button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); document.querySelectorAll('.tbtn').forEach(b => b.classList.toggle('on', b.dataset.m === m)); optsBar();
  if (m === 'subject' && samOK() && im()?.orig) objMap(im()); else if (m !== 'subject' && hover.c) objHide();
  if (im()?.params.tallS) invalidateHi(); req(); vp.style.cursor = m === 'move' ? 'grab' : 'none'; if (work === 'ps') { const c = { move: 'default', hand: 'grab', rotview: 'grab', type: 'text', vtype: 'vertical-text', psel: 'default', dsel: 'default', eyedrop: 'crosshair', ruler: 'crosshair', pgrad: 'crosshair', bucket: 'crosshair', mgeraser: 'crosshair', rowm: 'crosshair', colm: 'crosshair' }[m] || (SHAPES.includes(m) ? 'crosshair' : ''); if (c) { vp.style.cursor = c; $('cursor').style.display = 'none'; } PS?.setTool(m); if (PS && im()) psSize(); } else if (m === 'move') $('cursor').style.display = 'none'; }

const applyOp = E.applyOp;
const rel = e => { if (viewRot()) { const v = vp.getBoundingClientRect(), [X, Y] = unrot(e.clientX - v.left, e.clientY - v.top); return [(X - panX) / zoom / cv.width, (Y - panY) / zoom / cv.height]; } const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
const psBrush = () => work === 'ps' && PS && !['move', 'zoom'].includes(tool) && im();
const brushR = () => psBrush() ? Math.max(.5, PS.S.size / 2) / Math.max(im().fw, im().fh) : .002 * Math.pow(125, +$('bsize').value / 100) * (tool === 'heal' ? .6 : 1);
const strength = () => +$('bstr').value / 100;
let drag = null, spaceDown = false;
function addOp(op, live, x = im()) { x.ops.push(op); x.opsVer = (x.opsVer || 0) + 1; if (x.prev) applyOp(x.prev, op); x.draft = null; x.hiCanvas = null; invalidateHi(); if (!live) x.cache.dirty = true; req(); }
vp.addEventListener('pointerdown', e => {
  if (!im() || e.target === $('handle')) return; $('vmenu').hidden = true; if (e.button === 2 || (e.ctrlKey && !e.altKey && !e.metaKey && !spaceDown && window.native?.platform === 'darwin')) return; /* chuột phải: mở menu, không tô */ vp.setPointerCapture(e.pointerId);
  if (PS && work === 'ps' && e.button === 0 && !(e.ctrlKey && e.altKey) && PS.down(e, rel(e))) return;
  if (tool === 'zoom' || (spaceDown && (e.metaKey || e.ctrlKey || e.altKey))) { const b = vp.getBoundingClientRect(); zoomAt(zoom * (e.altKey ? 1 / 1.6 : 1.6), e.clientX - b.left, e.clientY - b.top, 1); return; }
  if (e.ctrlKey && e.altKey && !['move', 'subject', 'zoom', 'crop', 'wand', ...SELT].includes(tool)) { drag = { resize: 1, sx: e.clientX, sy: e.clientY, s0: +$('bsize').value, h0: +$('bstr').value, ps0: PS?.S.size, ph0: PS?.S.hard }; return; }
  if (tool === 'move' && !spaceDown && e.button === 0 && lyDown(e)) return;
  if (tool === 'move' || spaceDown || e.button === 1) { drag = { pan: 1, sx: e.clientX, sy: e.clientY, px: panX, py: panY }; vp.style.cursor = 'grabbing'; return; }
  const [x, y] = rel(e); if (x < 0 || y < 0 || x > 1 || y > 1) return;
  if (tool === 'subject') { if (!picking) { objSt = { pts: [[x, y]], alt: e.altKey, sh: e.shiftKey }; } return; } // bấm = 1 vật · đè chuột quét = mọi vật nét quét đi qua
  if (tool === 'cpick') { cePick(x, y); return; }
  if (tool === 'lbrush') { const xx = im(); if (!xx.lmask?.[curLayer()?.id]) return toast('Hãy chọn một lớp cọ vẽ ở bảng Lớp'); lstroke = { er: e.altKey, last: [x, y] }; lbrushDot(xx, x, y, e.altKey); lbrushMove(xx, x, y); return; }
  if (tool === 'lgrad') { if (!curLayer()?.g) return toast('Hãy chọn một lớp gradient ở bảng Lớp'); lgr = [x, y]; return; }
  if (tool === 'pen') { penDown(e, x, y); return; }
  if (tool === 'crop') { cropDown(e, x, y); return; }
  if (tool === 'wand') { wandAt(x, y, e.altKey ? 'sub' : 'add'); return; }
  if (tool === 'redeye') { redEye(x, y); return; }
  if (tool === 'patch') { patchDown(x, y); return; }
  if (BRUSH_OPS[tool]) { if (tool === 'clone' && e.altKey) { cloneSrc = [x, y]; cloneOff = null; reqOv(); return toast('Đã đặt điểm lấy mẫu — giờ tô lên chỗ cần sửa'); } if (tool === 'clone' && !cloneSrc) return toast('Giữ ⌥ và bấm để chọn chỗ lấy mẫu trước (giống Photoshop)'); bstroke = { kind: tool, pts: [[x, y]], r: brushR(), s: strength() }; if (tool === 'clone') { if (!cloneOff || !$('caligned').checked) cloneOff = [cloneSrc[0] - x, cloneSrc[1] - y]; bstroke.off = cloneOff.slice(); } reqOv(); return; }
  if (tool === 'plasso') { plassoDown(e, x, y); return; }
  if (tool === 'rect' || tool === 'ellipse' || tool === 'lasso') { if (selMode === 'glass' && !im().ai?.seg && !im().ai?.matte) return toast('AI chưa tách xong nền ảnh này'); const gs = selMode === 'gen' && e.altKey, m = e.altKey && !gs ? 'sub' : selMode; mstroke = { m, gsub: gs, poly: true, kind: tool, sq: e.shiftKey, pts: [[x, y]], r: .004, soft: 0, smart: $('msmart').checked && m !== 'glass', ...(m === 'glass' ? { color: hexRGB($('gcolor').value) } : {}) }; req(); return; }
  if (tool === 'glass') { if (!im().ai?.seg && !im().ai?.matte) return toast('AI chưa tách xong nền ảnh này'); mstroke = { m: 'glass', pts: [[x, y]], r: brushR(), soft: +$('bstr').value / 100 * .8, color: hexRGB($('gcolor').value) }; req(); return; }
  if (tool === 'maskadd' || tool === 'masksub' || tool === 'refine') { if (!im().ai?.seg && !im().ai?.matte) return toast('AI chưa tách xong nền ảnh này'); mstroke = { m: tool === 'refine' ? 'refine' : (tool === 'maskadd') !== e.altKey ? 'add' : 'sub', pts: [[x, y]], r: brushR(), soft: +$('bstr').value / 100 * .8, smart: $('msmart').checked }; req(); return; }
  if (tool === 'erase') { if (aiBusy) return toast('AI đang xử lý, chờ chút…'); erase = { pts: [[x, y]], r: brushR(), sub: e.altKey && gpre() }; req(); return; }
  const g = ++group, s = strength();
  if (tool === 'heal') { addOp({ t: 'heal', x, y, r: brushR(), s, g }); commit(); }
  else if (tool === 'bulge') { addOp({ t: 'bulge', x, y, r: brushR(), s, g }); commit(); }
  else drag = { x, y, g };
});
let objSt = null; // nét quét của công cụ Chọn vật thể
const hover = { c: null, key: '', r: null, x: null, t: 0 };
vp.addEventListener('pointermove', e => {
  cursor(e); if (PS && work === 'ps' && PS.move(e, rel(e))) return;
  if (tool === 'subject' && !e.buttons && !picking) { const [nx, ny] = rel(e); if (nx >= 0 && ny >= 0 && nx <= 1 && ny <= 1) objHover([nx, ny], e.altKey); else objHide(); }
  if (objSt) { const [x, y] = rel(e), l = objSt.pts.at(-1), nx = Math.min(1, Math.max(0, x)), ny = Math.min(1, Math.max(0, y));
    if (!objSt.moved && Math.hypot((nx - l[0]) * cv.width, (ny - l[1]) * cv.height) * zoom < 6) return; // rung tay khi bấm ≠ quét
    if (Math.hypot((nx - l[0]) * cv.width, (ny - l[1]) * cv.height) > 2 / zoom) { objSt.moved = true; objSt.pts.push([nx, ny]); if (!picking) objPeek(); reqOv(); } return; }
  if (lyDrag) { lyMove(e); return; }
  if (lstroke) { const [x, y] = rel(e); lbrushMove(im(), x, y); return; }
  if (lgr) { const [x, y] = rel(e); lgradSet(im(), lgr, [x, y]); return; }
  if (tool === 'pen' && (pen.drag || penAct())) { const [x, y] = rel(e); if (pen.drag) penMoveDrag(e, x, y); else { pen.hover = [x, y]; reqOv(); } return; }
  if (cropEd?.drag) { cropMove(e); return; }
  if (patchSt?.phase === 'draw' || patchSt?.phase === 'drag') { patchMove(e); return; }
  if (bstroke) { const [x, y] = rel(e), l = bstroke.pts.at(-1); if (Math.hypot((x - l[0]) * cv.width, (y - l[1]) * cv.height) > 2 / zoom) { bstroke.pts.push([x, y]); reqOv(); } return; }
  if (tool === 'clone' && cloneSrc) reqOv();
  if (mstroke?.kind === 'plasso') { const [x, y] = rel(e); mstroke.pts[mstroke.pts.length - 1] = [x, y]; reqOv(); return; }
  if (mstroke?.kind === 'rect' || mstroke?.kind === 'ellipse') { let [x, y] = rel(e); const a = mstroke.a ||= mstroke.pts[0]; if (e.shiftKey) { const d = Math.max(Math.abs(x - a[0]) * cv.width, Math.abs(y - a[1]) * cv.height); x = a[0] + Math.sign(x - a[0] || 1) * d / cv.width; y = a[1] + Math.sign(y - a[1] || 1) * d / cv.height; }
    if (mstroke.kind === 'rect') mstroke.pts = [a, [x, a[1]], [x, y], [a[0], y]]; else { const cx = (a[0] + x) / 2, cy = (a[1] + y) / 2, rx = Math.abs(x - a[0]) / 2, ry = Math.abs(y - a[1]) / 2; mstroke.pts = Array.from({ length: 72 }, (_, k) => [cx + rx * Math.cos(k / 72 * Math.PI * 2), cy + ry * Math.sin(k / 72 * Math.PI * 2)]); } reqOv(); return; }
  if (mstroke) { const [x, y] = rel(e), l = mstroke.pts.at(-1); if (Math.hypot((x - l[0]) * cv.width, (y - l[1]) * cv.height) > 2 / zoom) { mstroke.pts.push([x, y]); reqOv(); } return; }
  if (erase) { const [x, y] = rel(e), l = erase.pts.at(-1); if (Math.hypot((x - l[0]) * cv.width, (y - l[1]) * cv.height) > 2 / zoom) { erase.pts.push([x, y]); reqOv(); } return; }
  if (!drag) return;
  if (drag.resize && psBrush()) { PS.S.size = Math.round(Math.max(1, Math.min(5000, drag.ps0 + (e.clientX - drag.sx) * im().fw / (cv.width * zoom) * 2))); PS.S.hard = Math.round(Math.max(0, Math.min(100, drag.ph0 - (e.clientY - drag.sy) / 2))); PS.optsUI(); psSize(); cursor({ clientX: drag.sx, clientY: drag.sy }); return; }
  if (drag.resize) { const sz = $('bsize'), hd = $('bstr'); sz.value = Math.max(0, Math.min(100, drag.s0 + (e.clientX - drag.sx) / 4)); hd.value = Math.max(5, Math.min(100, drag.h0 - (e.clientY - drag.sy) / 3)); sz.dispatchEvent(new Event('input', { bubbles: true })); hd.dispatchEvent(new Event('input', { bubbles: true })); cursor({ clientX: drag.sx, clientY: drag.sy }); return; }
  if (drag.pan) { const ra = -viewRot() * Math.PI / 180, mx = e.clientX - drag.sx, my = e.clientY - drag.sy; panX = drag.px + mx * Math.cos(ra) - my * Math.sin(ra); panY = drag.py + mx * Math.sin(ra) + my * Math.cos(ra); fitted = false; applyView(); return; }
  const [x, y] = rel(e), mx = x - drag.x, my = y - drag.y; if (Math.hypot(mx * cv.width, my * cv.height) < 1.5 / zoom) return;
  addOp({ t: 'push', x: drag.x, y: drag.y, r: brushR(), mx, my, s: strength(), g: drag.g }, true); drag.x = x; drag.y = y; drag.moved = true;
});
const endDrag = () => { if (PS && work === 'ps' && (PS.S.st || PS.S.tr?.d)) { PS.up().catch(err => { console.error('PS', err); toast('Thao tác gặp lỗi: ' + err.message); }); return; } if (objSt) { const st = objSt; objSt = null; reqOv(); objDo(st.moved ? st.pts : [st.pts[0]], st.alt, st.sh); return; } if (lyDrag) { lyUp(); return; } if (cropEd?.drag) { cropEd.drag = null; reqOv(); return; } if (patchSt?.phase === 'draw' || patchSt?.phase === 'drag') { patchUp(); return; } if (bstroke) { const st = bstroke; bstroke = null; brushOp(st); return; } if (mstroke?.kind === 'plasso') return; if (lstroke) { lstroke = null; const x = im(), L = curLayer(x); if (L && x.lmask?.[L.id]) { const c = mkC(x.lmask[L.id].width, x.lmask[L.id].height); c.getContext('2d').drawImage(x.lmask[L.id], 0, 0); x.lmask[L.id] = c; x.lmaskV = (x.lmaskV || 0) + 1; } commit(x, 'Tô mask lớp'); layersUI(); invalidateHi(); req(); return; } if (lgr) { lgr = null; commit(im(), 'Đặt gradient'); invalidateHi(); req(); return; } if (pen.drag) { penUp(); return; } if (drag?.resize) { drag = null; return; } if (mstroke) { const st = mstroke; mstroke = null; finishSel(st); return; } if (erase) { const st = erase; erase = null; gpre() ? gselStroke(st) : eraseStroke(st); return; } if (!drag) return; if (drag.pan) { vp.style.cursor = tool === 'move' ? 'grab' : 'none'; scheduleHi(); } if (drag.moved && im()) { im().cache.dirty = true; commit(); req(); } drag = null; };
function finishSel(st) { // kết thúc một vùng khoanh (khung, elip, lasso, lasso đa giác)
  const x = im(); if (st.poly && st.pts.length < 3) { reqOv(); return; } const kind = st.kind; delete st.kind; delete st.a; delete st.sq;
  if (x && useSam(st) && kind !== 'ellipse' && kind !== 'rect') { samRegion(x, st); reqOv(); return; }
  if (st.m === 'gen') { genPoly(st.pts, null, st.gsub); reqOv(); return; }
  if (x) { if (st.m === 'glass' || x.ai?.seg || x.ai?.matte) x.params.mask = [...(x.params.mask || []), st]; gselMirror(st); commit(); invalidateHi(); x.draft = null; req(); }
}
const faceBox = f => { let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } return [a, b, c, d]; };
function pickFace(e) {
  const x = im(); if (!x?.ai?.faces?.length) return; const [px, py0] = rel(e), T = tallOf(x), py = T ? T(py0) : py0;
  const i = x.ai.faces.findIndex(f => { const [a, b, c, d] = faceBox(f), m = (c - a) * .15; return px > a - m && px < c + m && py > b - m && py < d + m; });
  if (i < 0 || work === 'color') return; // Blend màu: bấm vào mặt không nhảy sang chế độ khác
  if (work !== 'beauty') setWork('beauty', 'tab'); document.querySelector('.tabs [data-t=portrait]').click(); selFace = i; subShow('shape'); $('s-face').classList.remove('closed'); loadParams(); req();
  $('s-face').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); toast(`Đang chỉnh riêng Mặt ${i + 1}`);
}
vp.addEventListener('pointerup', e => { if (drag?.pan && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4 && !spaceDown) pickFace(e); endDrag(); }); vp.addEventListener('pointercancel', () => { if (objSt) { objSt = null; objHide(); reqOv(); return; } endDrag(); });
vp.addEventListener('pointerleave', () => { $('cursor').style.display = 'none'; objHide(); });
// Chuột phải trên ảnh: về cỡ vừa khung, xem 100% / 200% ngay chỗ bấm
{ const m = $('vmenu'), hide = () => { m.hidden = true; }; let at = null;
  vp.addEventListener('contextmenu', e => { e.preventDefault(); if (!im() || drawing()) return; const b = vp.getBoundingClientRect(); at = [e.clientX - b.left, e.clientY - b.top]; const z = zoom * cv.width / im().fw;
    for (const q of m.querySelectorAll('button')) q.classList.toggle('on', q.dataset.z === 'fit' ? fitted : !fitted && Math.abs(z - +q.dataset.z) < .005); m.hidden = false; m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 8) + 'px'; });
  m.addEventListener('click', e => { const q = e.target.closest('button'), x = im(); hide(); if (!q || !x) return; q.dataset.z === 'fit' ? fit() : zoomAt(+q.dataset.z * x.fw / cv.width, ...at); });
  addEventListener('pointerdown', e => { if (!m.hidden && !e.target.closest('#vmenu')) hide(); }, true); addEventListener('keydown', e => { if (!m.hidden) { hide(); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } } }, true); addEventListener('blur', hide); addEventListener('wheel', hide, { passive: true }); m.addEventListener('contextmenu', e => e.preventDefault()); }
vp.addEventListener('dblclick', e => { if (tool !== 'move' || !im()) return; const b = vp.getBoundingClientRect(); fitted ? zoomAt(im().fw / cv.width, e.clientX - b.left, e.clientY - b.top, 1) : fit(); });
const POINT_TOOLS = ['subject', 'rect', 'ellipse', 'lasso', 'plasso', 'wand', 'crop', 'patch', 'pen', 'cpick', 'lgrad'], mods = { alt: false, shift: false };
// dấu hiện trong con trỏ: + thêm vùng · − bớt vùng · ◐ vật liệu trong suốt · ◎ chỉ giữ (giống Photoshop)
function signFor(alt, sh) {
  if (tool === 'maskadd') return alt ? '−' : '+';
  if (tool === 'masksub') return alt ? '+' : '−';
  if (tool === 'subject') return alt ? '−' : sh ? '◎' : '+';
  if (tool === 'pen' && lastMouse && penAny()) { const h = penHit(lastMouse), act = penAct(), cmd = mods.meta; if (h) { if (cmd) return '↖'; if (h.kind === 'out' || h.kind === 'in') return alt ? '⌃' : '•'; if (h.kind === 'seg') return alt ? '⌃' : '+'; const S = pen.subs[h.s]; if (S === act && h.i === 0 && S.pts.length >= 2 && !alt) return '○'; if (S === act && h.i === S.pts.length - 1) return '⌃'; return alt ? '⌃' : '−'; } }
  if (tool === 'wand') return alt ? '−' : sh ? '+' : '';
  if (tool === 'clone') return alt ? '◎' : '';
  if (SELT.includes(tool) || tool === 'pen') { const m = alt ? 'sub' : sh ? 'add' : selMode; return m === 'sub' ? '−' : m === 'glass' ? '◐' : m === 'gen' ? '✦' : '+'; }
  if (tool === 'glass') return '◐';
  if (tool === 'erase') return '✦';
  return '';
}
function cursor(e) {
  const c = $('cursor'); if (!im() || spaceDown || tool === 'move' || tool === 'zoom' || drag?.pan || (PS?.PSNEW.includes(tool) && !PAINT.includes(tool)) || PS?.S.tr || PS?.S.txt) { c.style.display = 'none'; return; }
  const b = cv.getBoundingClientRect(), vb = vp.getBoundingClientRect(), pt = POINT_TOOLS.includes(tool);
  const d = pt ? 28 : Math.max(6, brushR() * (tool === 'heal' ? 1.2 : 2) * Math.max(b.width, b.height));
  c.className = pt ? 'pt' : ''; c.dataset.sign = signFor(e.altKey ?? mods.alt, e.shiftKey ?? mods.shift);
  Object.assign(c.style, { display: 'block', width: d + 'px', height: d + 'px', left: e.clientX - vb.left + 'px', top: e.clientY - vb.top + 'px' });
}
// nhấn / nhả ⌥ ⇧ là đổi dấu ngay, không cần di chuột
for (const ev of ['keydown', 'keyup']) addEventListener(ev, e => { if (e.key === 'Alt' || e.key === 'Shift' || e.key === 'Meta' || e.key === 'Control') { mods.alt = e.altKey; mods.shift = e.shiftKey; mods.meta = e.metaKey || e.ctrlKey; if (lastMouse) cursor({ clientX: lastMouse.clientX, clientY: lastMouse.clientY, altKey: mods.alt, shiftKey: mods.shift }); } }, true);
addEventListener('blur', () => { mods.alt = mods.shift = mods.meta = false; });

// ================= Xuất ảnh =================
const dlg = $('exp'), EX0 = { fmt: 'jpg', size: '0', px: 3000, q: 92, dst: 'pick', sub: '', suf: '-mira', mode: 'num' };
let ex = { which: 'cur', ...EX0, ...store.get('mira.exp', {}) }, lastPath = null, running = false, stopExport = false, exFail = [];
const exSave = () => { const { which, ...o } = ex; if (o.fmt === 'pngcut') o.fmt = 'jpg'; store.set('mira.exp', o); };
for (const [id, key] of [['e-which', 'which'], ['e-fmt', 'fmt'], ['e-size', 'size'], ['e-dst', 'dst']]) document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => { if (running) return; ex[key] = b.dataset.v; exSave(); expUI(); if (b.dataset.v === 'x') $('e-px').focus(); });
const expList = () => ex.which === 'cur' ? [im()].filter(Boolean) : ex.which === 'all' ? shown() : images.filter(x => x.sel);
const exMax = () => { const v = ex.size === 'x' ? Math.max(200, Math.min(FULLMAX, Math.round(+ex.px) || 0)) : +ex.size; return v || FULLMAX; };
const exSuf = () => (ex.fmt === 'pngcut' ? '-tachnen' : ex.suf).replace(/[\\/:*?"<>|]/g, '_');
const srcOf = x => x.src || images.find(y => y.name === x.layerOf)?.src || null;
function expUI() {
  for (const [id, key] of [['e-which', 'which'], ['e-fmt', 'fmt'], ['e-size', 'size'], ['e-dst', 'dst']]) document.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle('on', b.dataset.v === String(ex[key])));
  const L = expList(), cut = ex.fmt === 'pngcut', dir = store.get('mira.outdir', ''), nat = !!window.native;
  $('e-n').textContent = images.filter(x => x.sel).length; $('e-na').textContent = shown().length;
  $('e-qrow').style.display = ex.fmt === 'jpg' || ex.fmt === 'both' ? '' : 'none'; $('eq').value = ex.q; $('o-eq').textContent = ex.q;
  $('e-px').hidden = ex.size !== 'x'; if (document.activeElement !== $('e-px')) $('e-px').value = ex.px;
  $('e-where').hidden = !nat; $('e-dirrow').hidden = ex.dst !== 'pick'; $('e-dir').textContent = dir ? '\u200e' + dir : 'Chưa chọn thư mục'; $('e-dir').title = dir; $('e-pick').textContent = dir ? 'Đổi…' : 'Chọn thư mục…';
  if (document.activeElement !== $('e-sub')) $('e-sub').value = ex.sub; if (document.activeElement !== $('e-suffix')) $('e-suffix').value = cut ? '-tachnen' : ex.suf; $('e-suffix').disabled = cut; $('e-mode').value = ex.mode;
  const tr = !cut && ex.fmt !== 'png' && ex.fmt !== 'tif' && L.some(x => x.params.bgmode === 'transparent'), lost = nat && ex.dst === 'src' ? L.filter(x => !srcOf(x)).length : 0;
  $('e-note').textContent = (lost ? `${lost} ảnh không rõ nằm ở đâu trên máy nên sẽ lưu vào thư mục tự chọn. ` : '') + (cut ? 'PNG nền trong suốt: AI tách người khỏi nền, viền tóc trong suốt từng điểm ảnh, kèm các nét sửa vùng của anh.'
    : ex.fmt === 'tif' ? 'TIFF 16-bit giữ trọn độ sâu màu để chỉnh tiếp trong Photoshop, Capture One. Tệp nặng, ảnh 33 triệu điểm khoảng 150–200 MB.'
    : tr ? 'Ảnh xóa nền luôn xuất PNG để giữ nền trong suốt.' : '') + (ex.mode === 'over' ? ' Chỉ ghi đè bản xuất cũ, ảnh gốc đang mở không bao giờ bị ghi đè.' : '');
  $('e-go').disabled = running || !L.length; $('e-go').textContent = L.length > 1 ? `Xuất ${L.length} ảnh` : 'Xuất ảnh';
}
$('eq').oninput = e => { ex.q = +e.target.value; $('o-eq').textContent = ex.q; }; $('eq').onchange = exSave;
$('e-px').oninput = e => { ex.px = +e.target.value || EX0.px; exSave(); }; $('e-px').onblur = () => { ex.px = ex.size === 'x' ? exMax() : ex.px; exSave(); expUI(); };
$('e-sub').oninput = e => { ex.sub = e.target.value; exSave(); }; $('e-suffix').oninput = e => { ex.suf = e.target.value; exSave(); }; $('e-mode').onchange = e => { ex.mode = e.target.value; exSave(); expUI(); };
async function pickOut() { const d = await window.native.pickDir(store.get('mira.outdir', '') || undefined); if (d) { store.set('mira.outdir', d); expUI(); } return d; }
$('e-pick').onclick = () => pickOut();
function openExport(fmt) { if (!im() || dlg.open) return; const n = images.filter(x => x.sel).length; ex.which = n ? 'sel' : 'cur'; ex.fmt = fmt || (ex.fmt === 'pngcut' ? 'jpg' : ex.fmt); expUI(); $('e-msg').textContent = ''; $('e-prog').hidden = true; $('e-open').hidden = $('e-retry').hidden = $('e-fail').hidden = true; dlg.showModal(); $('e-go').focus(); }
$('export').onclick = () => openExport();
$('e-open').onclick = () => lastPath && window.native?.reveal(lastPath);
const exStop = () => { stopExport = true; $('e-cancel').textContent = 'Đang dừng…'; };
$('e-cancel').onclick = () => running ? exStop() : dlg.close();
dlg.addEventListener('cancel', e => { if (running) e.preventDefault(); }); // đang xuất thì Esc không đóng hộp thoại
$('e-go').onclick = () => runExport(expList()); $('e-retry').onclick = () => runExport(exFail.map(f => f.x).filter(x => images.includes(x)));
// Luồng xuất ảnh riêng: 2 ảnh cùng lúc khi máy đủ mạnh, không đụng tới luồng vẽ của màn hình
const xws = []; // 3 luồng nhanh hơn 2 luồng khoảng 25% với ảnh tới 36 triệu điểm; RAW và ảnh lớn hơn thì 2 (đã đo: 4 luồng thì hết bộ nhớ)
const xwN = L => { if (ex.parT) return ex.parT; const c = navigator.hardwareConcurrency || 4, m = navigator.deviceMemory || 8; return Math.min(ex.par || 9, c >= 8 && m >= 8 ? (c >= 10 && !L.some(x => x.raw || (x.fw || 0) * (x.fh || x.fw * 1.5 || 0) > 36.5e6) ? 3 : 2) : 1); };
const fmtT = s => `${s >= 60 ? Math.floor(s / 60) + ' phút ' : ''}${s % 60} giây`;
async function runExport(list) {
  if (running || !list.length) return; let dir = 'browser'; const nat = window.native;
  if (nat) { dir = store.get('mira.outdir', ''); if ((ex.dst === 'pick' || list.some(x => !srcOf(x))) && (!dir || (await nat.outCheck(dir, 'a', null, {})).err)) { if (dir) toast('Không thấy thư mục lưu lần trước, anh chọn lại nhé'); dir = await pickOut(); if (!dir) return; } }
  running = true; stopExport = false; dlg.classList.add('run'); $('e-go').disabled = true; $('e-cancel').textContent = 'Dừng'; $('e-prog').hidden = false; $('e-bar').style.width = '0%'; $('e-open').hidden = $('e-retry').hidden = $('e-fail').hidden = true; lastPath = null; exFail = []; agExport('start', 0, list.length);
  const cut = ex.fmt === 'pngcut', suf = exSuf(), max = exMax(), quality = ex.q / 100, made = [], keep = images.map(x => x.src).filter(Boolean), opt = () => ({ sub: ex.sub, mode: ex.mode, keep, made });
  let ok = 0, skip = 0, done = 0, dead = ''; const fmts = ex.fmt === 'both' ? ['jpg', 'png'] : [ex.fmt];
  try {
    let noWait = false; $('e-now').hidden = true; $('e-now').onclick = () => { noWait = true; $('e-now').hidden = true; }; // không chờ bản AI vẽ nét: xuất bản tạo sinh đang thấy trên màn hình, AI vẫn vẽ tiếp
    const rest = [...list], wx = x => !noWait && !!(hq.now && !hq.now.off && hq.now.x === x) || !noWait && hq.q.some(j => !j.off && j.x === x); // ảnh nào AI còn đang vẽ nét thì xuất sau, ảnh khác xuất luôn
    hq.q.sort((a, b) => list.includes(b.x) - list.includes(a.x)); // ảnh cần xuất được vẽ nét trước
    const t0 = performance.now(), prog = name => { const left = done ? Math.round((performance.now() - t0) / done * (list.length - done) / 1000) : 0; $('e-msg').textContent = `Đang xuất ${Math.min(done + 1, list.length)}/${list.length}: ${name}` + (left ? ` · còn khoảng ${fmtT(left)}` : ''); $('e-bar').style.width = done / list.length * 100 + '%'; nat?.outBusy?.(done / list.length); agExport('step', done, list.length); };
    const one = async (x, w) => {
      const src = srcOf(x), to = nat && ex.dst === 'src' && src ? '@src' : dir, stem = x.name.replace(/\.[^.]+$/, '') + suf, pp = cut ? { ...x.params, bgmode: 'transparent' } : x.params;
      const todo = []; for (const f of fmts) { const t16 = f === 'tif' && !!nat, png = !t16 && (f !== 'jpg' || pp.bgmode === 'transparent'), name = stem + (t16 ? '.tif' : png ? '.png' : '.jpg'); if (todo.some(t => t.name === name)) continue; if (nat) { const c = await nat.outCheck(to, name, src, opt()); if (c.err) throw new Error(c.err); if (ex.mode === 'skip' && c.has) continue; } todo.push({ f, t16, png, name }); }
      if (!todo.length) { skip++; return; }
      const ai = await analyzeImg(x); if (cut && !ai?.seg && !ai?.matte) throw new Error('AI chưa tách được nền ảnh này'); if (cut || x.params.bgmode !== 'none') await fixMatte(x);
      for (const { f, t16, png, name } of todo) {
        const deep = f === 'png' || cut ? null : await px16(x), job = await workerJob(x, !deep);
        const r = await w.call({ ...job, type: 'export', p: pp, max, mime: png ? 'image/png' : 'image/jpeg', quality, px16: deep, bits: t16 ? 16 : 8 }, deep ? [deep.data] : []);
        if (t16) lastPath = await nat.writeImage16(to, name, r.buf, { w: r.w, h: r.h, ch: r.ch, fmt: 'tif' }, src, opt());
        else if (nat) lastPath = await nat.writeFile(to, name, r.buf, src, opt());
        else { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.buf])), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }
        if (nat) made.push(lastPath);
      }
      ok++;
    };
    let lanes = 1; const again = new Set(); // ảnh gặp cảnh thiếu bộ nhớ: bớt một luồng rồi làm lại, không báo lỗi
    const lane = async w => { while (rest.length && !stopExport && !dead) { const k = rest.findIndex(x => !wx(x)); if (k < 0) { $('e-msg').textContent = `Đang xuất ${done}/${list.length}: chờ AI vẽ thật hơn xong ${rest.length} ảnh cuối…`; if (!noWait) $('e-now').hidden = false; await new Promise(r => setTimeout(r, 300)); continue; } const x = rest.splice(k, 1)[0]; prog(x.name); try { await one(x, w); } catch (err) { if (/allocation failed|out of memory/i.test(String(err?.message || err)) && !again.has(x)) { again.add(x); rest.push(x); if (lanes > 1) { lanes--; w.end(); return; } continue; } console.error('xuất', x.name, err); let m = String(err?.message || err).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''); if (m.startsWith('STOP:')) { m = m.slice(5); dead = m; } exFail.push({ x, m }); } if (x !== im()) { x.aiW = null; x.lmaskW = null; for (const op of x.ops) if (op.ib) { op.ib.close?.(); op.ib = null; } } done++; prog(x.name); } };
    const N = Math.min(xwN(list), list.length); lanes = N; while (xws.length < N) xws.push(mkWorker()); await Promise.all(xws.slice(0, N).map(lane));
    if (dead) for (const x of rest.splice(0)) exFail.push({ x, m: dead });
    const secs = Math.round((performance.now() - t0) / 1000); $('e-bar').style.width = '100%';
    $('e-msg').textContent = (stopExport ? 'Đã dừng · ' : '') + `Đã xuất ${ok}/${list.length} ảnh trong ${fmtT(secs)}.` + (skip ? ` Bỏ qua ${skip} ảnh đã có sẵn.` : '') + (exFail.length ? ` ${exFail.length} ảnh chưa xuất được:` : '');
  } catch (err) { console.error(err); $('e-msg').textContent = 'Lỗi khi xuất: ' + err.message; }
  $('e-now').hidden = true; for (const w of xws.splice(0)) w.end(); // trả bộ nhớ
  agExport('end', ok > 0 && !stopExport, !exFail.length); nat?.outBusy?.(null); running = false; dlg.classList.remove('run'); expUI(); $('e-cancel').textContent = 'Đóng'; $('e-open').hidden = !lastPath || !nat;
  if (exFail.length) { $('e-fail').hidden = false; $('e-fail').replaceChildren(...exFail.slice(0, 200).map(f => Object.assign(document.createElement('li'), { textContent: `${f.x.name}: ${f.m}` }))); $('e-retry').hidden = false; $('e-retry').textContent = `Làm lại ${exFail.length} ảnh lỗi`; }
}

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
const openSec = (tab, sec) => { if (sec === 'hsl' || sec === 'skintone' || sec === 'ced') { ceTab(sec === 'ced' ? 'adv' : sec); sec = 'ced'; } const pn = sec && $('s-' + sec)?.closest('.pane'); document.querySelector(`.tabs [data-t=${pn ? pn.id.slice(2) : tab === 'color' ? 'light' : tab}]`).click(); if (sec) { const el = $('s-' + sec); if (!el) return; el.classList.remove('closed'); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } };
const nudge = (id, d) => { const el = $(id); el.value = Math.max(+el.min, Math.min(+el.max, +el.value + d)); el.dispatchEvent(new Event('input', { bubbles: true })); cursorRefresh(); };

const cursorRefresh = () => { if (lastMouse) cursor({ clientX: lastMouse.clientX, clientY: lastMouse.clientY, altKey: mods.alt, shiftKey: mods.shift }); };
// Bộ gõ tiếng Việt (OpenKey, EVKey, UniKey…) bỏ dấu bằng cách tự gửi phím Xóa lùi rồi gõ lại chữ: bấm [ ] đổi cỡ cọ, hay bấm e e, a a là Mira nhận được một phím Xóa lùi “ma”
// → từng làm ảnh biến khỏi danh sách. Phím Xóa lùi thật thì đứng một mình: chờ 0,13 giây, có chữ nào gõ sát trước hoặc sát sau thì là của bộ gõ
let keyAt = -1e9, bsT = 0, bsAt = 0;
addEventListener('keydown', e => { if (e.key === 'Backspace' || ['Shift', 'Meta', 'Control', 'Alt', 'CapsLock'].includes(e.key)) return; keyAt = performance.now(); clearTimeout(bsT); bsT = 0; }, true);
addEventListener('keyup', e => { if (e.key === 'Backspace' && bsT && performance.now() - bsAt < 6 && e.isTrusted) { clearTimeout(bsT); bsT = 0; } }, true); // nhả ngay lập tức: tay người không bấm nhanh vậy
function quickMask() { maskView = !maskView; $('vshow').checked = maskView; $('psqm')?.classList.toggle('on', maskView); toast(maskView ? 'Đang hiện lớp đỏ vùng nền (Q để tắt)' : 'Đã tắt lớp đỏ'); return req(); }
const bsWait = fn => { const t = performance.now(); if (t - keyAt < 130) return; clearTimeout(bsT); bsAt = t; bsT = setTimeout(() => { bsT = 0; if (!dlg.open && !homeOn) fn(); }, 130); };
const bsDel = () => { const t = performance.now(); if (t - keyAt < 130) return; clearTimeout(bsT); bsAt = t; bsT = setTimeout(() => { bsT = 0; if (!dlg.open && !homeOn) delKey(); }, 130); };
addEventListener('keydown', e => {
  const tg = e.target, typing = (tg.tagName === 'INPUT' && !['range', 'checkbox', 'button', 'radio'].includes(tg.type)) || tg.tagName === 'TEXTAREA' || tg.isContentEditable;
  if (e.key === 'Escape' && aiBusy && lastGen && !dlg.open && genCancel()) { e.preventDefault(); return; }
  if (typing || dlg.open || $('keys').open || document.querySelector('dialog.about[open],dialog.donate[open],dialog.fb[open]')) { if (e.key === 'Escape' && $('keys').open) $('keys').close(); return; }
  if (homeOn) { if (e.key === 'Escape' && images.length) homeShow(false); return; } // đang xem danh sách dự án: phím tắt chỉnh ảnh không chạy
  if (work === 'ps' && PS && !(e.key === 'Escape' && aiBusy) && PS.key(e)) return;
  const m = e.metaKey || e.ctrlKey, k0 = e.key.toLowerCase(), code = e.code, brushy = !['move', 'zoom', 'crop', 'subject'].includes(tool), k = k0 === 'ơ' ? '[' : k0 === 'ư' && (brushy || code === 'BracketRight') ? ']' : k0; // Telex: phím [ ra “ơ”, phím ] ra “ư”
  const hit = (cond, fn) => { if (!cond) return false; e.preventDefault(); fn(); return true; };
  // ⌘ + phím
  if (m) {
    hit(e.key === 'Enter' && tool === 'pen', () => penMake(e.altKey ? 'sub' : null)) || hit(code === 'KeyZ' && !e.shiftKey && !e.altKey && tool === 'pen' && pen.hist.length > 0 && penAny(), penUndo) ||
    hit(code === 'KeyZ' && e.altKey && !e.shiftKey, () => { const x = im(); if (!x) return; x.hi === x.hist.length - 1 ? undo() : redo(); }) || hit(code === 'KeyZ' && !e.shiftKey && !e.altKey, undo) || hit(code === 'KeyZ' && e.shiftKey, redo) ||
    hit(code === 'KeyF' && e.shiftKey, () => $('auto').click()) ||
    hit(k === 'o', pickImages) || hit((k === 's' && e.shiftKey) || k === 'e' || (code === 'KeyW' && e.altKey && e.shiftKey), () => openExport()) ||
    hit(k === '=' || k === '+', () => $('zin').click()) || hit(k === '-', () => $('zout').click()) || hit(k === '0', fit) || hit(k === '1', to100) ||
    hit(k === 'm', () => openSec('color', 'curves')) || hit(k === 'u' && !e.shiftKey, () => openSec('color', 'hsl')) || hit(k === 'l', () => openSec('color', 'basic')) || hit(k === 'b', () => openSec('color', 'cbal')) ||
    hit(k === 'a' && !e.shiftKey && !e.altKey, tickAll) || hit(k === 'a' && e.shiftKey, () => openSec('color')) || hit(code === 'KeyX' && e.shiftKey, () => setTool('push')) || hit(k === '/', () => $('keys').showModal()) ||
    hit(k === 'j' && e.shiftKey, () => $('aiacne').click()) || hit(k === 'j' && !e.shiftKey, () => im()?.gsel?.n ? gselLayer() : layerViaCopy()) || hit(k === 'd', () => { if (im()?.gsel?.n) return gselClear(); const x = im(); if (x?.params.mask?.length) $('mclear').click(); });
    return;
  }
  if (tool === 'pen' && penAny()) { if (e.key === 'Enter') { e.preventDefault(); return penMake(e.altKey ? 'sub' : null); } if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); const a = penAct(); penSnap(); if (a) { a.pts.pop(); if (!a.pts.length) pen.subs.splice(pen.subs.indexOf(a), 1); } else pen.subs.pop(); ptaskUI(); return reqOv(); } if (e.key === 'Escape') { e.preventDefault(); const a = penAct(); if (a && a.pts.length >= 3) { penSnap(); a.closed = true; ptaskUI(); return reqOv(); } return penClear(); } }
  if (e.key === 'Enter' && im()?.gsel?.n && !aiBusy) { e.preventDefault(); return gselRun(); }
  if (e.key === 'Enter' && cropEd) { e.preventDefault(); return cropApply(); }
  if (mstroke?.kind === 'plasso') { if (e.key === 'Enter') { e.preventDefault(); return plassoClose(); } if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); if (mstroke.pts.length > 2) mstroke.pts.splice(-2, 1); else mstroke = null; return reqOv(); } }
  if ((e.key === 'Escape' || e.key === 'Enter') && lyCur()) { e.preventDefault(); return lyDone(); }
  if (e.key === 'Escape' && im()?.gsel?.n && !aiBusy) { e.preventDefault(); return gselClear(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && tg.tagName !== 'SELECT' && tg.tagName !== 'TEXTAREA' && !tg.isContentEditable) { e.preventDefault(); if (!e.repeat) e.key === 'Delete' ? delKey() : bsDel(); return; }
  if (e.key === ' ' && !e.repeat) { e.preventDefault(); spaceDown = true; vp.style.cursor = 'grab'; $('cursor').style.display = 'none'; return; }
  if (e.key === '\\' && !e.repeat) return cmpOn(true);
  if (e.key === '?') return $('keys').showModal();
  if (k === 'd' && !e.shiftKey && !e.altKey && !e.repeat) { setWork(WORKS[(WORKS.indexOf(work) + 1) % WORKS.length]); return toast(WNAME[work]); }
  if (e.key === 'Tab') { e.preventDefault(); document.body.classList.toggle('nopanel'); setTimeout(() => fitted ? fit() : scheduleHi(), 50); return; }
  if (tool === 'subject' && objLast(im()?.gsel) && ['[', ']', '-', '=', '+'].includes(k)) { e.preventDefault(); return objSize(k === '[' || k === '-' ? -1 : 1); }
  if (k === '[' || k === ']') { e.preventDefault(); return e.shiftKey ? nudge('bstr', k === ']' ? 10 : -10) : nudge('bsize', k === ']' ? 4 : -4); }
  if (code === 'BracketLeft' || code === 'BracketRight') { e.preventDefault(); return e.shiftKey ? nudge('bstr', code === 'BracketRight' ? 10 : -10) : nudge('bsize', code === 'BracketRight' ? 4 : -4); }
  if (k === 'escape' && cgOn) return toggleCg(false);
  if (tg.type !== 'range' && /^[1-5]$/.test(e.key) && !e.altKey) return setRating(+e.key);
  if (tg.type !== 'range' && /^[6-9]$/.test(e.key) && !e.altKey) return setLabel(+e.key - 5);
  if (k === 'i') { pickFor = 'ce'; setTool('cpick'); return toast(TOOL_NAMES.cpick); }
  if (k === 'k' && curLayer() && im()?.lmask?.[curLayer().id]) { setTool('lbrush'); return toast(TOOL_NAMES.lbrush); }
  if (k === 'g' && curLayer()?.g) { setTool('lgrad'); return toast(TOOL_NAMES.lgrad); }
  if (k === 'c' && e.shiftKey && !e.repeat) return toggleCg();
  { const gk = TOOLBOX.find(g => g.k === k); if (gk) { const ix = gk.tools.findIndex(t => t[0] === tool), nt = e.shiftKey && ix >= 0 ? gk.tools[(ix + 1) % gk.tools.length][0] : ix >= 0 ? tool : gk.cur || gk.tools[0][0]; setTool(nt); return toast(toolInfo(nt)?.[1] || ''); } }
  const tools = { e: 'erase', a: 'subject', r: 'refine', t: 'glass' };
  if (tools[k]) { setTool(tools[k]); toast(TOOL_NAMES[tools[k]] || toolInfo(tools[k])?.[1] || ''); return; }
  if (k === 'x' && (tool === 'maskadd' || tool === 'masksub')) return setTool(tool === 'maskadd' ? 'masksub' : 'maskadd');
  if (k === 'q') return quickMask();
  if (k === 'f') { document.body.classList.toggle('nopanel'); setTimeout(() => fitted ? fit() : scheduleHi(), 50); return; }
  if (k === 'l' && !e.shiftKey) return work === 'color' ? $('s-layers').classList.toggle('closed') : lpShow(document.body.classList.contains('lpoff'));
  if (k === 'escape' && cropEd) return cropCancel();
  if (k === 'escape' && mstroke?.kind === 'plasso') { mstroke = null; return reqOv(); }
  if (k === 'escape' && patchSt) { patchSt = null; return reqOv(); }
  if (k === 'escape') { setTool('move'); selFace = -1; loadParams(); return req(); }
  if (k === '=' || k === '+') return $('zin').click(); if (k === '-') return $('zout').click(); if (k === '0' || code === 'Numpad0') return setRating(0);
  if (tg.type !== 'range' && (e.key === 'ArrowRight' || e.key === 'ArrowDown')) return stepTo(1, e.shiftKey);
  if (tg.type !== 'range' && (e.key === 'ArrowLeft' || e.key === 'ArrowUp')) return stepTo(-1, e.shiftKey);
  if (tg.type !== 'range' && /^[1-9]$/.test(e.key) && e.altKey) { const i = +e.key - 1; if (im()?.ai?.faces?.[i]) { selFace = i; openSec('portrait', 'face'); loadParams(); req(); } }
});
// Bảng tra phím tắt
const KEYS = [
  ['Công cụ (như Photoshop · ⇧ + phím = đổi công cụ trong nhóm · chuột phải vào nút = danh sách)', [['V / H', 'Di chuyển ảnh, dời lớp (giữ Space để kéo tạm)'], ['M', 'Khung chữ nhật / elip (⇧ = vuông, tròn)'], ['L', 'Lasso / Lasso đa giác'], ['W', 'Chọn vật thể AI / Chọn nhanh / Đũa thần'], ['C', 'Cắt ảnh (Enter áp dụng, Esc hủy)'], ['I', 'Hút màu'], ['J', 'Xóa mụn / Gen Fill / Patch / Mắt đỏ'], ['S', 'Clone Stamp (⌥ bấm = chọn chỗ lấy mẫu)'], ['O', 'Dodge / Burn / Sponge'], ['B', 'Cọ tô mask lớp'], ['G', 'Gradient lớp'], ['P', 'Pen'], ['Z', 'Thu phóng'], ['⇧C', 'So sánh nhiều ảnh'], ['J', 'Xóa mụn thủ công (Spot Healing)'], ['⇧J  hoặc  E', 'AI xóa (Remove Tool) — tô lên chỗ cần xóa'], ['W', 'Chọn nhanh — thêm vùng người (Quick Selection)'], ['R', 'Tinh chỉnh viền tóc (Refine Edge Brush)'], ['P', 'Pen — đường bao chính xác, bấm + kéo tạo đường cong'], ['Enter  /  ⌘Enter', 'Biến đường Pen thành vùng chọn'], ['M', 'Quét khung chữ nhật (Rectangular Marquee)'], ['L', 'Quét tự do (Lasso)'], ['T', 'Vật liệu trong suốt (voan, ren, kính)'], ['⌥ khi tô  /  X', 'Đổi Thêm ↔ Bớt vùng'], ['A', 'Chọn chủ thể — bấm để giữ / bỏ (Object Selection)'], ['⇧⌘X', 'Đẩy dáng (Liquify)'], ['B', 'Phóng to vùng (Bloat)'], ['[  ]', 'Thu nhỏ / phóng to cọ'], ['⇧[  ⇧]', 'Giảm / tăng độ mềm, cường độ cọ'], ['Q', 'Bật/tắt lớp đỏ vùng nền (Quick Mask)'], ['Z', 'Thu phóng — bấm phóng to, ⌥ bấm thu nhỏ'], ['⌃⌥ + kéo', 'Đổi cỡ cọ (ngang) và độ mềm (dọc)'], ['Esc', 'Về công cụ Di chuyển, bỏ chọn khuôn mặt']]],
  ['Xem ảnh', [['⌘0', 'Vừa khung'], ['⌘1', 'Xem 100%'], ['C', 'So sánh nhiều ảnh cạnh nhau'], ['⌘+  ⌘−', 'Phóng to / thu nhỏ'], ['Chụm 2 ngón, ⌥ + lăn, ⌘ + lăn', 'Phóng to tại chỗ con trỏ'], ['⌘Space / ⌥Space + bấm', 'Phóng to / thu nhỏ'], ['\\ (giữ)', 'Xem ảnh gốc'], ['Tab  /  F', 'Ẩn / hiện các bảng (chế độ màn hình)'], ['← →', 'Ảnh trước / ảnh sau'], ['⌥1…⌥9', 'Chọn khuôn mặt số 1…9']]],
  ['Chỉnh sửa', [['⌘Z', 'Hoàn tác'], ['⇧⌘Z', 'Làm lại'], ['⌥⌘Z', 'Bật/tắt bước cuối'], ['⇧⌘F', 'Tự động làm đẹp'], ['⌘J', 'Tách vùng chọn thành lớp mới (Layer via Copy)'], ['⇧⌘J', 'AI xóa mụn cao cấp'], ['⌘M', 'Đường cong (Curves)'], ['⌘U', 'HSL / Hue-Saturation'], ['⌘L', 'Ánh sáng (Levels)'], ['⌘B', 'Tách tông (Color Balance)'], ['⇧⌘A', 'Bảng màu (Camera Raw)'], ['⌘D', 'Xóa hết nét sửa vùng (Deselect)']]],
  ['Chỉnh màu & chấm điểm', [['D', 'Đổi chế độ: Blend màu → Làm đẹp → Photoshop'], ['1 – 5', 'Chấm sao'], ['0', 'Bỏ sao'], ['⌘A', 'Chọn / bỏ chọn tất cả ảnh'], ['Delete', 'Bỏ ảnh đang chọn khỏi danh sách (tệp gốc vẫn còn)'], ['Shift + bấm', 'Chọn cả dãy từ ảnh A tới ảnh B'], ['⌘ + bấm', 'Chọn thêm từng ảnh'], ['6 / 7 / 8 / 9', 'Nhãn đỏ / vàng / xanh lá / xanh dương'], ['I', 'Hút màu trên ảnh (Color Editor)'], ['K', 'Tô mask lớp cọ vẽ'], ['G', 'Đặt gradient của lớp'], ['⌘B', 'Bánh xe màu']]],
  ['Tệp', [['⌘O', 'Nhập ảnh'], ['⌘E  /  ⇧⌘S  /  ⌥⇧⌘W', 'Xuất ảnh (Export As)'], ['? hoặc ⌘/', 'Bảng phím tắt này']]]
];
$('keys').innerHTML = `<h3>Phím tắt <small>giống Photoshop</small></h3><div class="kgrid">${KEYS.map(([g, rows]) => `<div><h4>${g}</h4>${rows.map(([kk, d]) => `<div class="krow"><kbd>${kk}</kbd><span>${d}</span></div>`).join('')}</div>`).join('')}</div><div class="acts"><button onclick="this.closest('dialog').close()" class="primary">Đóng</button></div>`;
const keyGrid = $('keys').querySelector('.kgrid'), keyGrid0 = keyGrid.innerHTML; $('keybtn').onclick = () => { keyGrid.innerHTML = work === 'ps' && PS ? PS.keysHTML() : keyGrid0; $('keys').showModal(); };
addEventListener('keyup', e => { if (e.key === ' ') { cursorRefresh(); spaceDown = false; vp.style.cursor = work === 'ps' ? (setCur(), vp.style.cursor) : tool === 'move' ? 'grab' : 'none'; } if (e.key === '\\') cmpOn(false); });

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
  return { call: (msg, tr) => { const t0 = performance.now(); return new Promise((res, rej) => { const id = ++n; wait.set(id, { res, rej }); w.postMessage({ ...msg, id }, tr); }).finally(() => window.__tm?.push([msg.guide ? 'detail' : 'patch', performance.now() - t0])); } }; })();
async function texFill(out, full, X0, Y0, cw, ch, maskC, haveInit, cap = 1.5e6) {
  // giới hạn ~1,5 triệu điểm ảnh mỗi lần để nhanh; vùng nhỏ chạy đúng độ phân giải gốc
  const s = Math.min(1, Math.sqrt(cap / (cw * ch))), pw = Math.max(8, Math.round(cw * s)), ph = Math.max(8, Math.round(ch * s));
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
// đắp chi tiết thật (hạt, gân, mép sắc) từ ảnh xung quanh lên vùng AI tạo sinh đã vẽ — xem detail() trong fill-worker.js
async function detailFill(out, full, X0, Y0, cw, ch, maskC) {
  if (sdc().d1) await detailCore(out, full, X0, Y0, cw, ch, maskC, false); // 1) hạt & nét nhỏ: lấy ngay sát vùng xóa
  // 2) vân cỡ lớn: lấy thêm ảnh thật ở xa hơn (vùng cắt hẹp thì không đủ mẫu)
  const P = Math.round(Math.min(700, Math.max(250, Math.max(cw, ch) * .3))), ax = Math.max(0, X0 - P), ay = Math.max(0, Y0 - P), aw = Math.min(full.width, X0 + cw + P) - ax, ah = Math.min(full.height, Y0 + ch + P) - ay;
  const o2 = mkC(aw, ah), g2 = o2.getContext('2d'), m2 = mkC(aw, ah); g2.drawImage(full, ax, ay, aw, ah, 0, 0, aw, ah); g2.drawImage(out, X0 - ax, Y0 - ay); m2.getContext('2d').drawImage(maskC, X0 - ax, Y0 - ay);
  await detailCore(o2, full, ax, ay, aw, ah, m2, true); out.getContext('2d').drawImage(o2, X0 - ax, Y0 - ay, cw, ch, 0, 0, cw, ch);
}
async function detailCore(out, full, X0, Y0, cw, ch, maskC, quilt) {
  const s = Math.min(1, Math.sqrt(3.5e6 / (cw * ch))), pw = Math.max(8, Math.round(cw * s)), ph = Math.max(8, Math.round(ch * s));
  const grab = (c, sx, sy) => { const t = mkC(pw, ph), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, sx, sy, cw, ch, 0, 0, pw, ph); return g.getImageData(0, 0, pw, ph).data; };
  const rgba = grab(full, X0, Y0), guide = grab(out, 0, 0);
  const mc = mkC(pw, ph), mg = mc.getContext('2d', { willReadFrequently: true }); mg.drawImage(maskC, 0, 0, cw, ch, 0, 0, pw, ph);
  const md = mg.getImageData(0, 0, pw, ph).data, mask = new Uint8Array(pw * ph); let any = 0; for (let i = 0; i < mask.length; i++) if (md[i * 4 + 3] > 8 && md[i * 4] > 8) { mask[i] = 1; any++; }
  if (!any) return; status('Đang đắp chi tiết thật…');
  const r = await fillW.call({ rgba: rgba.buffer, guide: guide.buffer, w: pw, h: ph, mask: mask.buffer, sig: sdc().dsig, quilt }, [rgba.buffer, guide.buffer, mask.buffer]);
  const rc = mkC(pw, ph); rc.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.rgba), pw, ph), 0, 0);
  const piece = mkC(cw, ch), pg = piece.getContext('2d'); pg.imageSmoothingQuality = 'high'; pg.drawImage(rc, 0, 0, cw, ch);
  pg.globalCompositeOperation = 'destination-in'; pg.drawImage(soft(maskC, 0, 0, cw, ch, cw, ch, Math.max(1, cw / 600)), 0, 0);
  out.getContext('2d').drawImage(piece, 0, 0); status('');
}
// mode: 'auto' = LaMa dựng bố cục + tổng hợp kết cấu chi tiết · 'lama' = chỉ LaMa (nhanh) · 'patch' = chỉ tổng hợp kết cấu (Content-Aware)
// ===== AI tạo sinh giống ảnh chụp thật (Stable Diffusion Inpainting, Core ML trên GPU) =====
const gen = { ok: false, ready: false, dl: null };
if (window.native?.platform && window.native.platform !== 'darwin') document.documentElement.classList.add('win');
window.native?.genStatus?.().then(v => { gen.ok = v.available; gen.ready = v.ready; fillModes(); }).catch(() => {});
window.native?.onGenProgress?.(d => d.kind === 'hq' ? hqUI(d.p) : d.kind === 'hq-dl' ? hqUI(d.p, true) : status(d.kind === 'download' ? `Đang tải mô hình AI tạo sinh (2,1 GB, chỉ tải 1 lần)… ${Math.round(d.p * 100)}%` : `AI tạo sinh đang vẽ… ${Math.round(d.p * 100)}%`));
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
function blurF(src, w, h, sg) { // làm mờ Gauss gần đúng (3 lần lọc hộp), số thực. Lọc dọc đi theo từng hàng cho hợp bộ nhớ đệm: nhanh gấp nhiều lần
  if (sg < .5) return src.slice(); const r = Math.max(1, Math.round(Math.sqrt(12 * sg * sg / 3 + 1) / 2 - .5)), t = new Float32Array(src.length), a = Float32Array.from(src), S = new Float64Array(w), d = 1 / (2 * r + 1), wr = Math.min(r + 1, w), we = Math.max(wr, w - r - 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) { const o = y * w, e = o + w - 1, A = a[o], Z = a[e]; let s = A * (r + 1); for (let i = 1; i <= r; i++) s += i < w ? a[o + i] : Z; let x = 0;
      for (; x < wr; x++) { t[o + x] = s * d; s += (x + r + 1 < w ? a[o + x + r + 1] : Z) - (x - r > 0 ? a[o + x - r] : A); }
      for (; x < we; x++) { t[o + x] = s * d; s += a[o + x + r + 1] - a[o + x - r]; }
      for (; x < w; x++) { t[o + x] = s * d; s += Z - (x - r > 0 ? a[o + x - r] : A); } }
    const lo = (h - 1) * w; for (let x = 0; x < w; x++) S[x] = t[x] * (r + 1); for (let i = 1; i <= r; i++) { const o = Math.min(h - 1, i) * w; for (let x = 0; x < w; x++) S[x] += t[o + x]; }
    for (let y = 0; y < h; y++) { const o = y * w, p = Math.min(lo, o + (r + 1) * w), q = Math.max(0, o - r * w); for (let x = 0; x < w; x++) { a[o + x] = S[x] * d; S[x] += t[p + x] - t[q + x]; } }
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
  // chỉ dùng khi xung quanh là NỀN PHẲNG (tường trơn, phông, da…): nếu cạnh vùng có vật nhiều màu / tương phản mạnh
  // (vd. hoa đỏ sát tường) thì giữ nguyên kết quả AI — làm mịn lúc đó sẽ kéo màu vật xung quanh vào thành vệt loang
  { let sn = 0; const s1 = [0, 0, 0], s2 = [0, 0, 0]; for (let i = 0; i < n; i += 2) if (dist[i] > 3 && dist[i] < 48) { sn++; for (let c = 0; c < 3; c++) { const v = O[i * 4 + c]; s1[c] += v; s2[c] += v * v; } }
    if (sn < 50) return; let sd = 0; for (let c = 0; c < 3; c++) sd = Math.max(sd, Math.sqrt(Math.max(0, s2[c] / sn - (s1[c] / sn) ** 2))); window.__lastSD = sd; if (sd > 16 && !window.__noGate) return; }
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
  if (window.__noDeghost) return;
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
const SDC = { rm: true, trust: true, leftcc: .93, leftmin: .01, hs: true, hse: .65, smart: true, ghost: .33, sgrow: .009, sleft: true, sdil: .025, score: .02, tx: true, txmin: 3, /* dưới mức này bản vẽ đầu đã đủ nét, vẽ lại vân chỉ thêm thời gian và làm nền mịn đi */ txscale: 2.4, txmax: 9, txlock: 40, rctx: 2.5, hctx: 1.5, hqmin: 320, htx: false, hkeep: true, hsame: true, tedge: true, hfix: true, hseam: true, hshadow: 9, rrim: true, rgrow: .035, rshadow: true, rkeep: 1, rgrain: 1, rretry: true, rrough: 2.5, ctx: 1.6, smax: Infinity, det: true, /* đắp chi tiết thật */ tile: 0, tscale: 1.6, tctx: 1.25, tstr: .7, tlc: true, tlcb: 14, dsig: 2.5, lcb: 14, d1: false, /* lượt đắp nét nhỏ: TẮT — làm gãy mép mái, gân tường */ /* vẽ lại theo ô: TẮT — làm mất hạt bề mặt + chậm; vân thật (quilt) cho kết quả tốt hơn */ K: 3, thin: { tscale: 2.6, tctx: 1.25, tlcb: 14, tstr: .45, tK: 2, tsteps: 6 }, /* vật dài mảnh: chia đoạn, mỗi đoạn 2 bản nhanh, giữ bản sạch hơn */ heal: 5, wctx: 2.6, wmax: 1200, /* vật nhỏ, vừa: AI nhìn rộng hơn để hiểu đây là mái / vách gì mà vẽ tiếp cho đúng */ lctx: 2.8, /* vùng nhỏ: LaMa nhìn rộng hơn để nối đúng gân / mép */ dlo: 1.2, dhi: 2.4, /* đắp chi tiết theo mức phóng to: ≤1,2 lần thì thôi, ≥2,4 lần thì đắp đủ */ dsteps: 6, tsteps: 8, mblur: 3, steps: 14, guidance: 5, strength: .62, kind: 'remove', /* xóa vật: lời dặn riêng "chỉ vẽ tiếp nền" + bớt sáng tác → không bịa que gỗ, chai lọ, bóng mờ */ cm: true, lc: true, tex: true, dg: true, grain: true };
const sdc = () => ({ ...SDC, ...(window.__sdCfg || {}) }); // window.__sdCfg: chỉ dùng khi đo thử
// AI có bịa vật lạ không: so các bản phác VỚI NHAU. Nền thật thì bản nào cũng vẽ gần giống nhau; vật bịa (lưới, que, bóng xám…)
// chỉ hiện ở một bản. Đo ở phần 10% tệ nhất của vùng xóa: nét dày hơn hẳn các bản khác + màu lệch với MỌI bản khác. Thấp = đáng tin.
function oddScores(cs, m) {
  const s = Math.min(1, 256 / Math.max(m.width, m.height)), w = Math.max(8, Math.round(m.width * s)), h = Math.max(8, Math.round(m.height * s)), n = w * h, N = cs.length;
  const rd = c => { const t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  const M = rd(m), ix = []; for (let i = 0; i < n; i++) if (M[i * 4 + 3] > 127 && M[i * 4] > 127) ix.push(i); if (!ix.length || N < 2) return cs.map(() => 0);
  const F = cs.map(c => { const d = rd(c), ch = [0, 1, 2].map(k => Float32Array.from({ length: n }, (_, i) => d[i * 4 + k])), l = ch[0].map((v, i) => v * .3 + ch[1][i] * .59 + ch[2][i] * .11), b = blurF(l, w, h, 2.5); return { e: blurF(l.map((v, i) => Math.abs(v - b[i])), w, h, 4), c: ch.map(v => blurF(v, w, h, 4)) }; });
  const top = v => { v.sort((a, b) => b - a); const k = Math.max(3, v.length / 10 | 0); let t = 0; for (let i = 0; i < k; i++) t += v[i] || 0; return t / k; };
  const ex = (f, i) => { const q = F.map(p => p.e[i]).sort((a, b) => a - b); return Math.max(0, f.e[i] - (q[(N - 1) >> 1] + q[N >> 1]) / 2); };
  const cd = (f, j, i) => { let mn = 1e9; F.forEach((p, k) => { if (k !== j) mn = Math.min(mn, Math.hypot(f.c[0][i] - p.c[0][i], f.c[1][i] - p.c[1][i], f.c[2][i] - p.c[2][i]) / 1.732); }); return mn; };
  const out = F.map((f, j) => top(ix.map(i => ex(f, i))) + .5 * top(ix.map(i => cd(f, j, i))));
  out.map = j => { const v = new Float32Array(n); for (const i of ix) v[i] = ex(F[j], i) + .5 * cd(F[j], j, i); return { v, w, h, ix }; }; // bản đồ "chỗ đáng ngờ"
  return out;
}
// Vá riêng chỗ đáng ngờ của bản được chọn bằng bản phác khác không có vật lạ ở đó (mép mềm). D đã xếp tốt → xấu.
function healOdd(D, m, cw, ch, T) {
  const od = oddScores(D.map(d => d.o), m); if (!od.map) return 0; const A = od.map(0), O = D.slice(1).map((_, k) => od.map(k + 1)), { w, h, ix } = A, n = w * h; let sum = 0;
  const seed = new Uint8Array(n), lab = new Int32Array(n); for (const i of ix) if (A.v[i] > T * .55) seed[i] = 1; const g = D[0].o.getContext('2d');
  for (let s = 0; s < n; s++) if (seed[s] && !lab[s]) { const Q = [s]; lab[s] = 1; let pk = 0; for (let a = 0; a < Q.length; a++) { const i = Q[a], x = i % w; pk = Math.max(pk, A.v[i]); for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && seed[j] && !lab[j]) { lab[j] = 1; Q.push(j); } }
    if (pk < T || Q.length < 12 || Q.length > ix.length * .3) continue; // quá lớn = khác bố cục, không vá
    const av = v => Q.reduce((t, i) => t + v[i], 0) / Q.length, sc = O.map(o => av(o.v)), k = sc.indexOf(Math.min(...sc)); if (sc[k] > av(A.v) * .5) continue;
    const t = mkC(w, h), tg = t.getContext('2d'), id = tg.createImageData(w, h); for (const i of Q) id.data[i * 4 + 3] = 255; tg.putImageData(id, 0, 0);
    const t2 = mkC(w, h), g2 = t2.getContext('2d'); for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y < 18) g2.drawImage(t, x, y); // nới rộng 4 ô
    const pc = mkC(cw, ch), pg = pc.getContext('2d'); pg.imageSmoothingQuality = 'high'; pg.filter = `blur(${2 * cw / w}px)`; pg.drawImage(t2, 0, 0, cw, ch); pg.filter = 'none'; pg.globalCompositeOperation = 'source-in'; pg.drawImage(D[k + 1].o, 0, 0); g.drawImage(pc, 0, 0); sum += Q.length; }
  return sum / Math.max(1, ix.length);
}
async function sdFill(out, full, X0, Y0, cw, ch, maskC, seed, strength = .5, initCrop = null, ov = null) {
  const C = { ...sdc(), ...ov };
  const mk = maskC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data;
  let a = cw, b = ch, c = -1, d = -1; for (let y = 0; y < ch; y++) for (let xx = 0; xx < cw; xx++) if (mk[(y * cw + xx) * 4] > 20) { if (xx < a) a = xx; if (xx > c) c = xx; if (y < b) b = y; if (y > d) d = y; }
  if (c < 0) return;
  const W = full.width, H = full.height, bw = c - a + 1, bh = d - b + 1;
  const S = Math.min(Math.max(W, H), Math.max(Math.round(Math.min(Math.max(bw, bh) * C.ctx, Math.max(C.smax, Math.max(bw, bh) * 1.3))), ov?.ctx ? 0 : Math.round(Math.min(Math.max(bw, bh) * C.wctx, C.wmax)), 320)); // khung vuông ≈ 1,6 lần vật để AI hiểu bối cảnh
  const cx = X0 + (a + c) / 2, cy = Y0 + (b + d) / 2, SX = Math.round(Math.min(Math.max(0, cx - S / 2), Math.max(0, W - S))), SY = Math.round(Math.min(Math.max(0, cy - S / 2), Math.max(0, H - S)));
  const sw = Math.min(S, W), sh = Math.min(S, H);
  const im5 = mkC(512, 512), ig = im5.getContext('2d'); ig.imageSmoothingQuality = 'high'; ig.drawImage(full, SX, SY, sw, sh, 0, 0, 512, 512);
  // mặt nạ trong khung vuông (phần nằm ngoài khung làm việc = 0), nới 1 chút
  const m5 = mkC(512, 512), mg = m5.getContext('2d', { willReadFrequently: true }); mg.fillStyle = '#000'; mg.fillRect(0, 0, 512, 512); mg.filter = `blur(${C.mblur}px)`;
  mg.drawImage(maskC, (X0 - SX) * 512 / sw, (Y0 - SY) * 512 / sh, cw * 512 / sw, ch * 512 / sh);
  const md = mg.getImageData(0, 0, 512, 512); for (let i = 0; i < md.data.length; i += 4) { const v = md.data[i] > 10 ? 255 : 0; md.data[i] = md.data[i + 1] = md.data[i + 2] = v; md.data[i + 3] = 255; } mg.filter = 'none'; mg.putImageData(md, 0, 0);
  let init = null, lc = null;
  if (strength < 1 && initCrop) { // ảnh nháp đã xóa vật (bố cục + kết cấu thật) → SD chỉ vẽ lại một phần cho giống ảnh chụp
    lc = mkC(512, 512); const lg = lc.getContext('2d'); lg.imageSmoothingQuality = 'high'; lg.drawImage(full, SX, SY, sw, sh, 0, 0, 512, 512);
    lg.drawImage(initCrop, (X0 - SX) * 512 / sw, (Y0 - SY) * 512 / sh, cw * 512 / sw, ch * 512 / sh); init = await toPng(lc);
  } else strength = 1;
  const tG = performance.now(), res = await window.native.genFill(await toPng(im5), await toPng(m5), seed, init, strength, { steps: C.steps, guidance: C.guidance, kind: C.kind });
  window.__tm?.push(['sd', performance.now() - tG]);
  const bmp0 = await createImageBitmap(new Blob([res], { type: 'image/png' }));
  // khớp màu: đo chênh lệch (ảnh gốc − ảnh AI) ở phần không bị che, lan mượt vào trong vùng che rồi cộng lại → không lộ ô vuông lệch màu
  const sc = mkC(512, 512), sgc = sc.getContext('2d', { willReadFrequently: true }); sgc.drawImage(bmp0, 0, 0); bmp0.close();
  if (C.cm) { const A = sgc.getImageData(0, 0, 512, 512), O = ig.getImageData(0, 0, 512, 512).data, M = md.data, n = 512 * 512;
    for (let c = 0; c < 3; c++) {
      const v0 = new Float32Array(n), kn = new Uint8Array(n); for (let i = 0; i < n; i++) if (M[i * 4] < 128) { v0[i] = O[i * 4 + c] - A.data[i * 4 + c]; kn[i] = 1; }
      const sm = blurF(pushPull(v0, kn, 512), 512, 512, 10), lv = v0.map((v, i) => kn[i] ? v : sm[i]); // lan mượt, không để lại ô vuông màu
      for (let i = 0; i < n; i++) A.data[i * 4 + c] += lv[i];
    }
    sgc.putImageData(A, 0, 0); }
  if (lc && C.lc) { // màu & sáng tối tổng thể theo ảnh nháp (đúng màu thật), chi tiết nhỏ theo SD (như ảnh chụp) → không lệch màu
    const bl = c => { const t = mkC(512, 512), g = t.getContext('2d', { willReadFrequently: true }); g.filter = `blur(${C.lcb || 6}px)`; g.drawImage(c, 0, 0); return g.getImageData(0, 0, 512, 512).data; };
    const bs = bl(sc), bL = bl(lc), A = sgc.getImageData(0, 0, 512, 512), M = bl(m5); // mặt nạ làm mềm → không lộ đường viền
    for (let i = 0; i < A.data.length; i += 4) { const w = M[i] / 255; if (w > .01) for (let c = 0; c < 3; c++) A.data[i + c] += (bL[i + c] - bs[i + c]) * w; }
    sgc.putImageData(A, 0, 0);
  }
  if (strength < 1 && C.tex) matchTexture(sgc, ig.getImageData(0, 0, 512, 512).data, md.data); // chỉ khi sửa / xóa (chế độ "Tạo mới" được phép vẽ vật mới)
  const bmp = sc;
  // phóng về cỡ thật; nếu phải phóng to nhiều thì bù hạt ảnh (nhiễu) theo vùng xung quanh để không bị "mịn giả"
  const big = mkC(sw, sh), bg = big.getContext('2d', { willReadFrequently: true }); bg.imageSmoothingQuality = 'high'; bg.drawImage(bmp, 0, 0, sw, sh);
  if (sw / 512 > 1.3 && C.grain) {
    const src = mkC(sw, sh), sg = src.getContext('2d', { willReadFrequently: true }); sg.drawImage(full, SX, SY, sw, sh, 0, 0, sw, sh);
    const o = sg.getImageData(0, 0, sw, sh).data; let n = 0, e2 = 0; for (let y = 1; y < sh - 1; y += 3) for (let xx = 1; xx < sw - 1; xx += 3) { const i = (y * sw + xx) * 4, l = o[i + 1], m4 = (o[i - 3] + o[i + 5] + o[i - sw * 4 + 1] + o[i + sw * 4 + 1]) / 4; e2 += (l - m4) ** 2; n++; }
    const sd = Math.min(12, Math.sqrt(e2 / Math.max(1, n)) * .8), gd = bg.getImageData(0, 0, sw, sh), D = gd.data;
    if (sd > .5) for (let i = 0; i < D.length; i += 4) { const z = (Math.random() + Math.random() + Math.random() - 1.5) * sd * 1.4; D[i] += z; D[i + 1] += z; D[i + 2] += z; }
    bg.putImageData(gd, 0, 0);
  }
  if (C.clip) { const t = mkC(cw, ch), tg = t.getContext('2d'); tg.drawImage(big, SX - X0, SY - Y0); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(C.clip, 0, 0); out.getContext('2d').drawImage(t, 0, 0); } // chỉ dán phần ô đang vẽ (mép mềm)
  else out.getContext('2d').drawImage(big, SX - X0, SY - Y0);
  return sw / 512; // mức phóng to so với cỡ AI vẽ
}
function longMask(m, C) { // vùng xóa dài gấp ≥2,2 lần bề ngang và lớn hơn hẳn cỡ AI vẽ
  const g = m.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, m.width, m.height).data; let a = m.width, b = m.height, c = -1, d = -1;
  for (let y = 0; y < m.height; y += 2) for (let x = 0; x < m.width; x += 2) { const i = (y * m.width + x) * 4; if (g[i] > 20 && g[i + 3] > 20) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } }
  const L = Math.max(c - a, d - b), M = Math.max(1, Math.min(c - a, d - b)); return c >= 0 && L / M > 2.2 && L * C.ctx / 512 > C.thin.tscale * 1.35;
}
// Lượt 2 — vẽ lại CHI TIẾT theo từng ô: lượt 1 nhìn cả vùng rộng ở 512 điểm (hiểu bố cục) nên vùng xóa lớn bị phóng to → mờ nhòe, "giả".
// Chia vùng xóa thành các ô nhỏ chồng mép, mỗi ô AI vẽ lại ở gần độ phân giải thật; màu & mảng lớn giữ theo lượt 1 nên không đổi bố cục.
async function refineTiles(out, full, X0, Y0, cw, ch, maskC, seed, C) {
  const mk = maskC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data; let a = cw, b = ch, c = -1, d = -1;
  for (let y = 0; y < ch; y += 2) for (let x = 0; x < cw; x += 2) if (mk[(y * cw + x) * 4] > 20) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
  if (c < 0) return; const bw = c - a + 1, bh = d - b + 1, L = Math.max(bw, bh);
  const T = Math.round(512 * C.tscale / C.tctx); if (L * C.ctx / 512 < C.tscale * 1.35) return; // vùng nhỏ: lượt 1 đã đủ nét
  const nx = Math.max(1, Math.ceil((bw - T * .25) / (T * .75))), ny = Math.max(1, Math.ceil((bh - T * .25) / (T * .75)));
  const tw = Math.min(bw, T), th = Math.min(bh, T), F = Math.round(T * .1);
  const f2 = mkC(full.width, full.height), fg = f2.getContext('2d'); fg.drawImage(full, 0, 0); fg.drawImage(out, X0, Y0); // ảnh đã xóa vật ở lượt 1 làm bối cảnh
  let k = 0; const tot = nx * ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const tx = Math.round(a + (nx > 1 ? (bw - tw) * i / (nx - 1) : (bw - tw) / 2)), ty = Math.round(b + (ny > 1 ? (bh - th) * j / (ny - 1) : (bh - th) / 2));
    const hm = mkC(cw, ch), hg = hm.getContext('2d'); hg.drawImage(maskC, 0, 0); hg.globalCompositeOperation = 'destination-in'; hg.fillStyle = '#fff'; hg.fillRect(tx, ty, tw, th);
    const any = hg.getImageData(tx, ty, tw, th).data; let on = false; for (let q = 0; q < any.length; q += 64) if (any[q] > 20 && any[q + 3] > 20) { on = true; break; } if (!on) continue;
    const sm = mkC(cw, ch), smg = sm.getContext('2d'); smg.filter = `blur(${F / 2}px)`; smg.fillStyle = '#fff'; // ô mép mềm, nằm gọn trong ô vẽ
    smg.fillRect(tx + (tx > a ? F : -F), ty + (ty > b ? F : -F), tw - (tx > a ? F : -F) - (tx + tw < c ? F : -F), th - (ty > b ? F : -F) - (ty + th < d ? F : -F)); smg.filter = 'none';
    smg.globalCompositeOperation = 'destination-in'; smg.drawImage(maskC, 0, 0);
    status(`AI đang vẽ chi tiết… ${++k}/${tot}`);
    const ic = mkC(cw, ch); ic.getContext('2d').drawImage(out, 0, 0);
const nk = C.tK || 1, ds = [];
    for (let q = 0; q < nk; q++) { const o = mkC(cw, ch); o.getContext('2d').drawImage(ic, 0, 0); await sdFill(o, f2, X0, Y0, cw, ch, hm, seed + 13 + k + q * 101, C.tstr, ic, { steps: C.tsteps, ctx: C.tctx, clip: sm, tex: false, lc: C.tlc, lcb: C.tlcb }); ds.push(o); }
    let bi = 0; if (nk > 1) { const od = oddScores(ds, sm); for (let q = 1; q < nk; q++) if (od[q] < od[bi]) bi = q; } // mỗi đoạn: giữ bản ít vật lạ nhất
    { const g = out.getContext('2d'); g.clearRect(0, 0, cw, ch); g.drawImage(ds[bi], 0, 0); }
    fg.drawImage(out, X0, Y0);
  }
}
// ===== AI xóa vật thế hệ mới (OSOR): nhìn vật + bối cảnh rồi vẽ nền phía sau trong MỘT bước (~2 giây), hiểu người/vật đứng trước nên không vẽ lan sang =====
const rm = { ok: false, ready: false, dl: null, fail: 0 };
window.native?.eraseStatus?.().then(v => { rm.ok = v.available; rm.ready = v.ready; }).catch(() => {});
function rmDownload() {
  if (rm.ready || rm.dl || !rm.ok) return rm.dl;
  toast('Lần đầu dùng: đang tải AI xóa vật mới (2 GB, chỉ tải 1 lần). Trong lúc chờ, app dùng cách cũ.');
  return rm.dl = window.native.eraseDownload().then(() => { rm.ready = true; toast('Đã tải xong AI xóa vật mới: nhanh và thật hơn'); status(''); })
    .catch(e => { toast('Tải AI xóa vật lỗi: ' + e.message + ' (sẽ thử lại lần sau)'); status(''); }).finally(() => { rm.dl = null; });
}
// Đo "bóng mờ" của vật cũ còn sót: ở chỗ màu đã đổi, nét của bản xóa có trùng nét của vật cũ không. 0 = sạch, 1 = còn nguyên hình vật.
function ghostOf(res, orig, m) {
  const s = Math.min(1, 256 / Math.max(m.width, m.height)), w = Math.max(16, Math.round(m.width * s)), h = Math.max(16, Math.round(m.height * s)), n = w * h;
  const rd = c => { const t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  const R = rd(res), O = rd(orig), M = rd(m), ch = (d, k) => Float32Array.from({ length: n }, (_, i) => d[i * 4 + k]), df = new Float32Array(n);
  const hp = [R, O].map(d => [0, 1, 2].map(k => { const v = ch(d, k), b = blurF(v, w, h, 4); return { b, h: blurF(v.map((x, i) => x - b[i]), w, h, .8) }; }));
  for (let i = 0; i < n; i++) df[i] = Math.hypot(hp[0][0].b[i] - hp[1][0].b[i], hp[0][1].b[i] - hp[1][1].b[i], hp[0][2].b[i] - hp[1][2].b[i]);
  let a = 0, b = 0, c = 0, k = 0, tot = 0; for (let i = 0; i < n; i++) if (M[i * 4 + 3] > 200) { tot++; if (df[i] > 14) { k++; for (let q = 0; q < 3; q++) { const x = hp[0][q].h[i], y = hp[1][q].h[i]; a += x * y; b += x * x; c += y * y; } } }
  return { g: k < tot * .04 ? 0 : Math.max(0, a / Math.sqrt(b * c + 1e-6)), k: Math.min(1, Math.sqrt(b / (c + 1e-6))), part: k / Math.max(1, tot) };
}
// Người đã xóa có bị AI vẽ lại không: ở đúng chỗ từng mảnh cơ thể (mặt, tay, áo), màu trong bản xóa còn ngả về màu của mảnh cũ hay đã ngả về nền xung quanh. 0 = nền, 1 = y như cũ
function bodyLeft(res, org, m) {
  const Q = 256, n = Q * Q, rd = c => { const t = mkC(Q, Q), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, Q, Q); return g.getImageData(0, 0, Q, Q).data; }, R = rd(res), O = rd(org), M = rd(m);
  const chr = (d, f) => { let r = 0, g = 0, b = 0, c = 0; for (let j = 0; j < n; j++) if (f(j)) { c++; r += d[j * 4]; g += d[j * 4 + 1]; b += d[j * 4 + 2]; } const s = r + g + b + 30; return [r / s, g / s, b / s, c]; };
  return (m.__body || []).map(u => { const o = chr(O, j => u[j]), v = chr(R, j => u[j]), nr = blurF(Float32Array.from(u), Q, Q, 9), b = chr(O, j => !u[j] && nr[j] > .05 && M[j * 4 + 3] < 20), D = [0, 1, 2].map(k => o[k] - b[k]), l = Math.hypot(...D); return { u, l, t: l < .06 || b[3] < 60 ? 0 : D.reduce((a, d, k) => a + d * (v[k] - b[k]), 0) / l / l }; });
}
// Nới vùng xóa ra vài điểm ảnh: vùng chọn ôm sát thường chừa lại viền tóc, viền áo → lộ đường viền theo dáng vật
function growMask(m, k, px = 0) {
  const w = m.width, h = m.height, d = m.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data; let a = w, b = h, c = -1, e = -1; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 40) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > e) e = y; }
  if (c < 0 || !k) return m; const r = Math.max(2, px || Math.min(Math.sqrt((c - a + 1) * (e - b + 1)) * k, Math.max(w, h) * .02)), o = mkC(w, h), g = o.getContext('2d');
  for (const q of [r, r * .5]) for (let i = 0; i < 20; i++) g.drawImage(m, Math.cos(i * .31416) * q, Math.sin(i * .31416) * q); g.drawImage(m, 0, 0); return o;
}
// Bù hạt ảnh: đo độ nhiễu thật ở chỗ phẳng quanh vùng xóa theo từng mức sáng, thêm đúng phần còn thiếu vào vùng vừa vẽ
function grainMatch(tg, full, X0, Y0, cw, ch, maskC) {
  const src = mkC(cw, ch), sg = src.getContext('2d', { willReadFrequently: true }); sg.drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch);
  const O = sg.getImageData(0, 0, cw, ch).data, P = tg.getImageData(0, 0, cw, ch), D = P.data, M = maskC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data;
  const bins = () => Array.from({ length: 6 }, () => []), so = bins(), sr = bins(), st = Math.max(8, Math.round(Math.sqrt(cw * ch / 14000)));
  const hf = (d, x, y) => { let s = 0, m = 0; for (let b = 0; b < 6; b++) for (let a = 0; a < 6; a++) { const i = ((y + b) * cw + x + a) * 4, l = d[i + 1], q = (d[i - 3] + d[i + 5] + d[i + 1 - cw * 4] + d[i + 1 + cw * 4]) / 4; s += (l - q) ** 2; m += l; } return [Math.sqrt(s / 36 / 1.25), m / 36]; };
  for (let y = 2; y < ch - 9; y += st) for (let x = 2; x < cw - 9; x += st) { const i = ((y + 3) * cw + x + 3) * 4, inP = D[i + 3] > 250 && D[((y + 7) * cw + x + 7) * 4 + 3] > 250 && D[(y * cw + x) * 4 + 3] > 250; if (inP) { const [s, m] = hf(D, x, y); sr[Math.min(5, m / 43 | 0)].push(s); } else if (M[i + 3] < 5 && D[i + 3] < 5) { const [s, m] = hf(O, x, y); so[Math.min(5, m / 43 | 0)].push(s); } }
  const q = v => { if (v.length < 25) return null; v.sort((a, b) => a - b); return v[v.length * .25 | 0]; }, a = so.map(q), b = sr.map(q), all = q(so.flat()); if (all == null) return;
  const add = a.map((v, i) => { const t = Math.min(v ?? all, 9), r = b[i] ?? 0; return Math.sqrt(Math.max(0, t * t - r * r)); }); if (Math.max(...add) < .35) return;
  let s = 987654321; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }, T = 1 << 14, Z = new Float32Array(T); for (let i = 0; i < T; i++) Z[i] = (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;
  for (let i = 0; i < D.length; i += 4) if (D[i + 3]) { const f = Math.min(5, Math.max(0, D[i + 1] / 43 - .5)), k = f | 0, w = f - k, g = add[k] * (1 - w) + add[Math.min(5, k + 1)] * w; if (g < .2) continue; const z = Z[(rnd() * T) | 0] * g; D[i] += z + Z[(rnd() * T) | 0] * g * .35; D[i + 1] += z; D[i + 2] += z + Z[(rnd() * T) | 0] * g * .35; }
  tg.putImageData(P, 0, 0);
}
// Mẩu vật cũ còn nguyên trong vùng phải xóa: chỗ bản AI vẽ gần như trùng ảnh gốc, có nét rõ, gom thành mảng đáng kể
function leftMask(res, org, m, core) { // core: đúng vật cần xóa; mảnh sót phải dính vào vật (viền nới trúng người đứng cạnh thì bỏ qua)
  const s = Math.min(1, 512 / Math.max(m.width, m.height)), w = Math.round(m.width * s), h = Math.round(m.height * s), n = w * h, rd = c => { const t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  const A = rd(res), B = rd(org), M = rd(m), I = core && rd(core), d = new Float32Array(n), e = new Float32Array(n); let area = 0;
  for (let i = 0; i < n; i++) { if (M[i * 4 + 3] > 200) area++; let v = 0; for (let k = 0; k < 3; k++) v = Math.max(v, Math.abs(A[i * 4 + k] - B[i * 4 + k])); d[i] = v; const x = i % w, y = i / w | 0; if (x > 1 && y > 1 && x < w - 2 && y < h - 2) e[i] = Math.max(Math.abs(B[i * 4 + 1] - B[(i - 2) * 4 + 1]), Math.abs(B[i * 4 + 1] - B[(i + 2) * 4 + 1]), Math.abs(B[i * 4 + 1] - B[(i - 2 * w) * 4 + 1]), Math.abs(B[i * 4 + 1] - B[(i + 2 * w) * 4 + 1])); }
  const ds = blurF(d, w, h, 1.5), es = blurF(e, w, h, 2), on = new Uint8Array(n); for (let i = 0; i < n; i++) on[i] = M[i * 4 + 3] > 200 && ds[i] < 9 ? 1 : 0;
  // mẩu sót thật thì nét nhỏ bên trong còn y như cũ; nền mới chỉ tình cờ trùng màu với vật thì nét khác hẳn
  const hp = D => { const g = new Float32Array(n); for (let i = 0; i < n; i++) g[i] = D[i * 4] * .3 + D[i * 4 + 1] * .59 + D[i * 4 + 2] * .11; const a = blurF(g, w, h, .8), b = blurF(g, w, h, 4); for (let i = 0; i < n; i++) a[i] -= b[i]; return a; }, ha = hp(A), hb = hp(B);
  const seen = new Uint8Array(n), keep = new Uint8Array(n); let tot = 0;
  for (let i = 0; i < n; i++) if (on[i] && !seen[i]) { const q = [i]; seen[i] = 1; let ed = 0, ic = 0, ab = 0, aa = 0, bb = 0; for (let p = 0; p < q.length; p++) { const j = q[p], x = j % w; ed += es[j]; ab += ha[j] * hb[j]; aa += ha[j] * ha[j]; bb += hb[j] * hb[j]; if (I && I[j * 4 + 3] > 128) ic++; for (const t of [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (t >= 0 && t < n && on[t] && !seen[t]) { seen[t] = 1; q.push(t); } } if (q.length > Math.max(30, area * .003) && ed / q.length > 6 && ab > sdc().leftcc * Math.sqrt(aa * bb) && (!I || ic > q.length * sdc().score)) { for (const j of q) keep[j] = 1; tot += q.length; } }
  window.__leftN = [tot, area]; if (!tot || tot > area * .5) return null;
  const c = mkC(w, h), g = c.getContext('2d'), id = g.createImageData(w, h); for (let i = 0; i < n; i++) if (keep[i]) id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = id.data[i * 4 + 3] = 255; g.putImageData(id, 0, 0);
  const o = mkC(m.width, m.height), og = o.getContext('2d'), R = Math.max(m.width, m.height) * sdc().sdil; for (let i = 0; i < 20; i++) og.drawImage(c, Math.cos(i * .31416) * R, Math.sin(i * .31416) * R, m.width, m.height); og.drawImage(c, 0, 0, m.width, m.height); og.globalCompositeOperation = 'destination-in'; og.drawImage(m, 0, 0); og.globalCompositeOperation = 'source-over'; return o;
}
// Vùng khoanh thô (khung chữ nhật, elip) thường trùm cả người đứng trước cần giữ → không được ép xóa sạch bên trong
function looseMask(m) {
  const s = Math.min(1, 200 / Math.max(m.width, m.height)), w = Math.max(4, Math.round(m.width * s)), h = Math.max(4, Math.round(m.height * s)), t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(m, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0; const on = (x, y) => d[(y * w + x) * 4 + 3] > 127; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (!n) return false;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1; if (n / (bw * bh) > .92) return true; let diff = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const e = ((x + .5 - x0) / bw * 2 - 1) ** 2 + ((y + .5 - y0) / bh * 2 - 1) ** 2 <= 1; if (e !== on(x, y)) diff++; } return diff / (bw * bh) < .05;
}
// Độ thô của nền quanh vùng xóa (trung vị nét nhỏ): vải, da, trời ≈ 1–3 · cỏ, mái tôn, đất đá > 5
function roughOf(full, X0, Y0, cw, ch, maskC) {
  const c = mkC(cw, ch), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch); const O = g.getImageData(0, 0, cw, ch).data, M = maskC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data, v = [], st = Math.max(3, Math.round(Math.sqrt(cw * ch / 20000)));
  for (let y = 4; y < ch - 4; y += st) for (let x = 4; x < cw - 4; x += st) { const i = (y * cw + x) * 4; if (M[i + 3] < 5) { const k = 4; v.push(Math.abs(O[i + 1] - (O[i + 1 - k * 4] + O[i + 1 + k * 4] + O[i + 1 - k * cw * 4] + O[i + 1 + k * cw * 4]) / 4)); } }
  v.sort((a, b) => a - b); return v[v.length >> 1] || 0;
}
// Vẽ vào out phần đã xóa. o: { ctx: khung nhìn gấp mấy lần vật, init: canvas nền lót sẵn (cỡ vùng cắt) }. Trả về mức phóng to so với cỡ AI vẽ.
// ===== Vẽ thật hơn (FLUX.2 klein): sau khi xóa xong, AI lớn vẽ lại phần nền trong lúc người dùng làm việc khác, xong thì tự thay vào =====
const hq = { ok: false, ready: false, dl: null, q: [], now: null, fail: 0 };
const hqOn = () => hq.ok && hq.ready && $('hqon')?.checked;
window.native?.hqStatus?.().then(v => { hq.ok = v.available; hq.ready = v.ready; const b = $('hqbox'), c = $('hqon'); if (!b) return; b.hidden = !hq.ok; c.checked = hq.ready && store.get('mira.hq') !== '0';
  c.onchange = () => { store.set('mira.hq', c.checked ? '1' : '0'); hq.fail = 0; if (c.checked && !hq.ready) hqDownload(); if (!c.checked) hqClear(); }; }).catch(() => {});
function hqDownload() {
  if (hq.ready || hq.dl || !hq.ok) return hq.dl; toast('Đang tải AI vẽ thật hơn (4,2 GB, chỉ tải 1 lần). Anh cứ làm việc bình thường, tải xong app tự dùng.');
  return hq.dl = window.native.hqDownload().then(() => { hq.ready = true; toast('Đã tải xong AI vẽ thật hơn'); }).catch(e => { $('hqon').checked = false; toast('Tải AI vẽ thật hơn lỗi: ' + e.message + ' (bật lại để tải tiếp)'); }).finally(() => { hq.dl = null; hqUI(); });
}
function hqUI(p, dl) { const s = $('hqst'); if (!s) return; const n = hq.q.length + (hq.now ? 1 : 0); s.textContent = dl ? `Đang tải ${Math.round(p * 100)}%` : n ? `Đang vẽ thật hơn${n > 1 ? ' (' + n + ' vùng)' : ''}${p ? ' ' + Math.round(p * 100) + '%' : '…'}` : ''; }
function hqClear() { for (const j of hq.q) j.gl.hq = 0; hq.q = []; if (hq.now) { hq.now.off = true; hq.now.gl.hq = 0; window.native.hqStop(); } hqUI(); glUI(); }
const drawing = () => !!(erase || mstroke || bstroke || drag); // đang tô / kéo chuột
const hqIdle = async tell => { while (hq.now || hq.q.length) { tell?.(hq.q.length + (hq.now ? 1 : 0)); await new Promise(r => setTimeout(r, 300)); } };
// chép sẵn phần ảnh cần thiết (ảnh có thể đã sửa tiếp khi tới lượt)
function hqAdd(x, gl, full, bmp) {
  const J = gl.job, C = sdc(); if (!hqOn() || J.mode !== 'sd' || !J.m) return;
  // bít các khe mảnh trong vùng đã vẽ (kẻo vệt ảnh cũ còn lại giữa hai mảng mới)
  { const s = Math.min(1, 1024 / Math.max(J.cw, J.ch)), w = Math.max(8, Math.round(J.cw * s)), h = Math.max(8, Math.round(J.ch * s)), c = mkC(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); const d = g.getImageData(0, 0, w, h), inv = Uint8Array.from({ length: w * h }, (_, i) => d.data[i * 4 + 3] < 128 ? 1 : 0), k = blurF(openB(inv, w, h, 7).map(v => 1 - v), w, h, 1); for (let i = 0; i < w * h; i++) d.data[i * 4 + 3] = k[i] * 255; g.putImageData(d, 0, 0); var close = c; }
  let ks = null, m = mkC(J.cw, J.ch); { const g = m.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(close, 0, 0, J.cw, J.ch); g.drawImage(bmp, 0, 0); } // đúng vùng AI nhanh đã vẽ lại, gồm cả phần bóng đổ
  const org = mkC(J.cw, J.ch); org.getContext('2d').drawImage(full, -J.X0, -J.Y0);
  if (C.hkeep) { const o = org, z = mkC(J.cw, J.ch); z.getContext('2d').drawImage(o, 0, 0); z.getContext('2d').drawImage(bmp, 0, 0); let who = null; { const W = x.ai?.matte || x.ai?.seg; if (W) { who = mkC(256, 256); const a = W.width / full.width, b = W.height / full.height; who.getContext('2d').drawImage(W, J.X0 * a, J.Y0 * b, J.cw * a, J.ch * b, 0, 0, 256, 256); } }
    m = keepEdge(m, J.m, o, z, who); if (C.hsame) { fillGaps(m, who); ks = sameShape(o, z, m); if (ks) { const g = m.getContext('2d', { willReadFrequently: true }); g.globalCompositeOperation = 'destination-out'; g.drawImage(ks, 0, 0); g.globalCompositeOperation = 'source-over'; } } }
  const arm = J.m.__arm; if (arm) { m.getContext('2d', { willReadFrequently: true }).drawImage(J.m, 0, 0); if (ks) { const g = ks.getContext('2d'); g.globalCompositeOperation = 'destination-out'; g.drawImage(J.m, 0, 0); } }
  const d = m.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, J.cw, J.ch).data; let a = J.cw, b = J.ch, c = -1, e = -1; for (let y = 0; y < J.ch; y += 2) for (let q = 0; q < J.cw; q += 2) if (d[(y * J.cw + q) * 4 + 3] > 20) { if (q < a) a = q; if (q > c) c = q; if (y < b) b = y; if (y > e) e = y; }
  const L = Math.max(c - a, e - b); if (c < 0 || L < C.hqmin) return; // vật nhỏ: AI nhanh đã đủ nét
  const R = Math.ceil(Math.max(L * C.hctx, 800)) + 40, cx = J.X0 + (a + c) / 2, cy = J.Y0 + (b + e) / 2, W = full.width, H = full.height;
  const x0 = Math.floor(Math.max(0, Math.min(J.X0, cx - R))), y0 = Math.floor(Math.max(0, Math.min(J.Y0, cy - R))), x1 = Math.ceil(Math.min(W, Math.max(J.X0 + J.cw, cx + R))), y1 = Math.ceil(Math.min(H, Math.max(J.Y0 + J.ch, cy + R)));
  const f = mkC(x1 - x0, y1 - y0), g = f.getContext('2d', { willReadFrequently: true }); g.drawImage(full, -x0, -y0); g.drawImage(bmp, J.X0 - x0, J.Y0 - y0);
  gl.hq = (gl.hq || 0) + 1; { const W = x.ai?.matte || x.ai?.seg; var whoF = null; if (W) { const a = W.width / full.width, b = W.height / full.height, w = Math.min(1, 1024 / Math.max(f.width, f.height)); whoF = mkC(Math.round(f.width * w), Math.round(f.height * w)); whoF.getContext('2d').drawImage(W, x0 * a, y0 * b, f.width * a, f.height * b, 0, 0, whoF.width, whoF.height); } }
  hq.q.push({ x, gl, f, m, ks, org, arm, keep: J.m, who: whoF, X0: J.X0 - x0, Y0: J.Y0 - y0, cw: J.cw, ch: J.ch, seed: (Math.random() * 2 ** 31) | 0 }); hqUI(); glUI(); hqNext();
}
// Sát mép vật đứng cạnh, bản nhanh biết đúng đâu là vật đâu là nền; AI lớn hay ăn mất viền (đường viền trắng của bảng hình…).
// Chỗ bản nhanh giữ gần y ảnh gốc và hợp màu vật kế bên mà AI lớn vẽ khác hẳn → lấy lại bản nhanh.
function edgeFix(org, now, res, m, R0) {
  const s = Math.min(1, 1024 / Math.max(m.width, m.height)), w = Math.max(8, Math.round(m.width * s)), h = Math.max(8, Math.round(m.height * s)), n = w * h, rd = c => { const q = mkC(w, h), g = q.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  const r = Math.max(8, Math.round(R0 * s)), M = rd(m), A = rd(org), Z = rd(now), R = rd(res), B = Uint8Array.from({ length: n }, (_, i) => M[i * 4 + 3] > 60 ? 1 : 0), I = erodeB(B, w, h, r), O = Float32Array.from(B, x => 1 - x), sg = r * .45, ow = blurF(O, w, h, sg), K = [0, 1, 2].map(k => blurF(O.map((x, i) => x * A[i * 4 + k]), w, h, sg)), F = new Uint8Array(n);
  let eat = 0, all = 0; for (let i = 0; i < n; i++) if (B[i] && !I[i]) { all++; let a = 0, b = 0, v = 0; const W = Math.max(ow[i], 1e-4); for (let k = 0; k < 3; k++) { const c = K[k][i] / W; a = Math.max(a, Math.abs(R[i * 4 + k] - c)); b = Math.max(b, Math.abs(Z[i * 4 + k] - c)); v = Math.max(v, Math.abs(A[i * 4 + k] - Z[i * 4 + k])); }
    if (v < 26 && a > 50 && a > b * 1.6) { F[i] = 1; eat++; } }
  window.__edge = [eat / Math.max(1, all)]; if (eat < 30) return null;
  const G = linkOut(openB(F, w, h, 1), B, w, h), D = erodeB(Uint8Array.from(G, x => 1 - x), w, h, 2), k = blurF(Float32Array.from(D, (x, i) => !x && B[i] ? 1 : 0), w, h, 1.2), c = mkC(w, h), g = c.getContext('2d'), id = g.createImageData(w, h); for (let i = 0; i < n; i++) id.data[i * 4 + 3] = Math.min(1, k[i] * 1.2) * 255; g.putImageData(id, 0, 0);
  const o = mkC(m.width, m.height), og = o.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(c, 0, 0, m.width, m.height); og.globalCompositeOperation = 'source-in'; og.drawImage(now, 0, 0); return o;
}
// chấm cánh tay vừa vẽ: vải có liền từ vai xuống cổ tay không, có mảng áo thừa nào ngoài cánh tay không
function armScore(p, a, m) {
  const s = 256 / Math.max(p.width, p.height), w = Math.round(p.width * s), h = Math.round(p.height * s), rd = c => { const t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; }, D = rd(p), M = rd(m), tone = (d, i) => { const l = Math.max(d[i], d[i + 1], d[i + 2]) + 8; return [d[i] / l, d[i + 1] / l, d[i + 2] / l]; }, tc = tone(a.c, 0), lc = Math.max(...a.c), is = i => { const t = tone(D, i), l = Math.max(D[i], D[i + 1], D[i + 2]); return l > lc * .3 && Math.max(...[0, 1, 2].map(k => Math.abs(t[k] - tc[k]))) < .17; };
  const x0 = a.sx * s, y0 = a.sy * s, x1 = (a.x + a.w / 2) * s, y1 = Math.min(h - 2, (a.y + a.h * .7) * s), hw = Math.max(1.5, a.w * s / 2), dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy; let on = 0, all = 0, ex = 0;
  for (let y = 0; y < 24; y++) { const t = y / 23; let k = 0; for (let u = -2; u <= 2; u++) { const X = Math.round(x0 + dx * t + u * hw * .45), Y = Math.round(y0 + dy * t); if (X >= 0 && X < w && Y >= 0 && Y < h && is((Y * w + X) * 4)) k++; } all++; if (k >= 3) on++; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (M[i + 3] < 128 || (x - x0) * Math.sign(a.sd) < 0) continue; const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L)); if (Math.hypot(x - x0 - dx * t, y - y0 - dy * t) > hw * 2.6 && is(i)) ex++; }
  return on / all - Math.max(0, ex / (2 * hw * Math.sqrt(L)) - .1);
}
async function hqMake(j) {
  let best = null; const { f, m, X0, Y0, cw, ch } = j, C = sdc(); let p = mkC(cw, ch); const p0 = mkC(cw, ch); for (const q of [p, p0]) q.getContext('2d').drawImage(f, X0, Y0, cw, ch, 0, 0, cw, ch);
  const hx = { hq: true, ctx: C.hctx, shadow: C.hshadow, who: j.who, arm: j.arm }, u = await rmFill(p, f, X0, Y0, cw, ch, m, j.seed, hx); if (C.htx && u > C.txmin) await rmTexture(p, f, X0, Y0, cw, ch, m, j.seed, u, C);
  if (j.arm) { best = { p, v: armScore(p, j.arm, m), ext: hx.ext }; window.__as = [+best.v.toFixed(2)]; for (let k = 1; k < 4 && best.v < .85 && !j.off; k++) { const q = mkC(cw, ch), h2 = { ...hx, ext: null, alt: 0 }; q.getContext('2d').drawImage(p0, 0, 0); try { await rmFill(q, f, X0, Y0, cw, ch, m, j.seed + k * 101, h2); } catch { continue; } const v = armScore(q, j.arm, m); window.__as.push(+v.toFixed(2)); if (v > best.v) best = { p: q, v, ext: h2.ext }; } p = best.p; hx.ext = best.ext; if (best.v < .3 && !j.off) { p = mkC(cw, ch); p.getContext('2d').drawImage(p0, 0, 0); hx.arm = null; hx.ext = null; await rmFill(p, f, X0, Y0, cw, ch, m, j.seed + 7, hx); } /* không ra được cánh tay → vẽ như bình thường */ }
  if (C.hfix && !j.arm) { const e = edgeFix(j.org, p0, p, m, u * 15); if (e) p.getContext('2d').drawImage(e, 0, 0); }
  const o = mkC(cw, ch), g = o.getContext('2d'); g.drawImage(p, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(soft(hx.ext || m, 0, 0, cw, ch, cw, ch, Math.max(1.5, cw / 500)), 0, 0);
  if (j.ks) { const k = mkC(cw, ch), kg = k.getContext('2d'); kg.drawImage(j.ks, 0, 0); kg.globalCompositeOperation = 'source-in'; kg.drawImage(p0, 0, 0); g.globalCompositeOperation = 'destination-over'; g.drawImage(k, 0, 0); g.globalCompositeOperation = 'source-over'; } // chỗ bản nhanh đã đúng họa tiết gốc
  cutKeep(o, j.keep);
  return o; // không chồng lên bản nhanh: vệt nứt ở mép bản nhanh sẽ lộ ra; chỗ được giữ thì hiện thẳng ảnh gốc
}
async function hqNext() {
  if (hq.now || !hq.q.length) return; const j = hq.now = hq.q.shift(); hqUI();
  const live = () => !j.off && images.includes(j.x) && j.x.hist.some(h => h.ops.some(o => o.gl === j.gl)); // lớp đã xóa hẳn thì thôi
  try {
    if (live()) { const t0 = performance.now(), r = await hqMake(j); window.__tm?.push(['hq', performance.now() - t0]); hq.fail = 0;
      while (!j.off && (aiBusy || drawing())) await new Promise(q => setTimeout(q, 200)); // không thay ảnh giữa lúc đang tô hoặc AI khác đang chạy
      if (live()) { const { x, gl } = j, k = gl.vars.push(r) - 1; gl.sc.push(scoreVar(j.f, { X0: j.X0, Y0: j.Y0, cw: j.cw, ch: j.ch, m: j.m }, r)); gl.best = gl.hqk = k; const cur = x.ops.find(o => o.gl === gl); // người dùng đã chọn bản khác, hoặc đang lùi bước → chỉ thêm vào hàng ảnh nhỏ
        if (cur && !gl.userPicked && x.hi === x.hist.length - 1) { glSet(x, cur, { bmp: r, sel: k }, 'AI vẽ thật hơn'); if (x === im()) toast('Đã vẽ xong bản thật hơn (★). Bấm ảnh nhỏ để so với bản nhanh.'); } } }
  } catch (e) { if (!j.off) { console.warn('hq', e.message); if (!j.again) { j.again = true; j.seed += 977; hq.now = null; hq.q.unshift(j); return hqNext(); } /* lỗi lần đầu: tự chạy lại một lần */ ++hq.fail; if (j.x === im()) toast('Lần này AI chưa vẽ được bản thật hơn, app giữ bản nhanh. Bấm ↻ ở lớp Tạo sinh để thử lại.'); } }
  if (!j.off) j.gl.hq = Math.max(0, (j.gl.hq || 0) - 1); hq.now = null; hqUI(); glUI(); hqNext();
}
// Dọn nét viền mảnh (quầng sáng, vệt nứt) chạy dọc mép vùng xóa: hai bên mép đều là nền trơn giống nhau thì dải mép cũng phải giống hai bên
function rimClean(out, cw, ch, maskC, o) {
  const s = Math.min(1, 1024 / Math.max(cw, ch)), FW = Math.max(8, Math.round(cw * s)), FH = Math.max(8, Math.round(ch * s)), sg = 8, src = o.ext || maskC;
  const small = c => { const q = mkC(FW, FH), g = q.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, FW, FH); return g; };
  const grow = () => { const e = mkC(cw, ch), eg = e.getContext('2d'), r = 7 / s; for (let i = 0; i < 12; i++) eg.drawImage(src, Math.cos(i * .5236) * r, Math.sin(i * .5236) * r); eg.drawImage(src, 0, 0); o.ext = e; };
  // chỉ tính quanh vùng vừa vẽ (chừa đủ rộng cho các phép làm mờ), không tính cả khung
  const mg = small(src), F0 = mg.getImageData(0, 0, FW, FH).data; let a = FW, b = FH, c1 = -1, d1 = -1; for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (F0[(y * FW + x) * 4 + 3] > 100) { if (x < a) a = x; if (x > c1) c1 = x; if (y < b) b = y; if (y > d1) d1 = y; } window.__rim = 0; if (c1 < 0) return;
  const PD = 60, bx = Math.max(0, a - PD), by = Math.max(0, b - PD), w = Math.min(FW, c1 + 1 + PD) - bx, h = Math.min(FH, d1 + 1 + PD) - by, n = w * h, D = small(out).getImageData(bx, by, w, h).data;
  const B = new Uint8Array(n), nB = new Uint8Array(n); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { B[i] = F0[((by + y) * FW + bx + x) * 4 + 3] > 100 ? 1 : 0; nB[i] = 1 - B[i]; }
  const I = erodeB(B, w, h, 7), O = erodeB(nB, w, h, 6), W = new Float32Array(n), Wi = Float32Array.from(I), Wo = Float32Array.from(O), V = [0, 1, 2].map(() => new Float32Array(n)), L = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) { W[i] = I[i] || O[i] ? 1 : 0; V[0][i] = D[p]; V[1][i] = D[p + 1]; V[2][i] = D[p + 2]; L[i] = D[p] * .3 + D[p + 1] * .59 + D[p + 2] * .11; }
  const avg = (f, m, k) => { const t = new Float32Array(n); for (let i = 0; i < n; i++) t[i] = f[i] * m[i]; const r = blurF(t, w, h, sg); for (let i = 0; i < n; i++) r[i] = k[i] > .02 ? r[i] / k[i] : 0; return r; }, kw = blurF(W, w, h, sg), ml = avg(L, W, kw), dv = new Float32Array(n); for (let i = 0; i < n; i++) dv[i] = (L[i] - ml[i]) ** 2; const hv = avg(dv, W, kw); // độ gồ ghề sau khi trừ chuyển sắc mượt
  // phải có nền ở cả hai phía, sáng gần bằng nhau
  const ki = blurF(Wi, w, h, sg), ko = blurF(Wo, w, h, sg), li = avg(L, Wi, ki), lo = avg(L, Wo, ko), q = new Float32Array(n); let cnt = 0;
  for (let i = 0; i < n; i++) if (!W[i] && ki[i] > .02 && ko[i] > .02 && kw[i] > .05) { const a = Math.max(0, 1 - hv[i] / 50) * Math.max(0, 1 - Math.abs(li[i] - lo[i]) / 22); if (a > 0) { q[i] = Math.min(1, a * 1.8); cnt++; } }
  window.__rim = cnt; if (cnt < 30) return;
  const qs = blurF(q, w, h, 1), c = mkC(w, h), g = c.getContext('2d'), id = g.createImageData(w, h); id.data.fill(255);
  for (let k = 0; k < 3; k++) { const m = avg(V[k], W, kw), l = blurF(V[k], w, h, .6); for (let i = 0; i < n; i++) id.data[i * 4 + k] = 128 + (kw[i] > .02 ? Math.max(-31, Math.min(31, (m[i] - l[i]) * qs[i])) : 0) * 4; } g.putImageData(id, 0, 0);
  const kx = cw / FW, ky = ch / FH, x0 = Math.floor(bx * kx), y0 = Math.floor(by * ky), uw = Math.min(cw, Math.ceil((bx + w) * kx)) - x0, uh = Math.min(ch, Math.ceil((by + h) * ky)) - y0;
  const u = mkC(uw, uh), ug = u.getContext('2d', { willReadFrequently: true }); ug.fillStyle = 'rgb(128,128,128)'; ug.fillRect(0, 0, uw, uh); ug.imageSmoothingQuality = 'high'; ug.drawImage(c, bx * kx - x0, by * ky - y0, w * kx, h * ky); const E = ug.getImageData(0, 0, uw, uh).data, og = out.getContext('2d'), Z = og.getImageData(x0, y0, uw, uh), P = Z.data;
  for (let i = 0; i < P.length; i += 4) if (E[i] !== 128 || E[i + 1] !== 128 || E[i + 2] !== 128) for (let k = 0; k < 3; k++) P[i + k] += (E[i + k] - 128) / 4; og.putImageData(Z, x0, y0);
  grow();
}
async function rmFill(out, full, X0, Y0, cw, ch, maskC, seed, o = {}) {
  const N = 768, C = sdc(), mk = maskC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data;
  let a = cw, b = ch, c = -1, d = -1; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (mk[(y * cw + x) * 4 + 3] > 20) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
  if (c < 0) return 1;
  const W = full.width, H = full.height, bw = c - a + 1, bh = d - b + 1, S = Math.max(Math.min(Math.max(bw, bh) * (o.ctx || C.rctx), Math.min(W, H)), Math.min(448, W, H));
  const sw = Math.round(Math.min(W, Math.max(S, bw * 1.12 + 40))), sh = Math.round(Math.min(H, Math.max(S, bh * 1.12 + 40)));
  const SX = Math.round(Math.min(Math.max(0, X0 + (a + c) / 2 - sw / 2), W - sw)), SY = Math.round(Math.min(Math.max(0, Y0 + (b + d) / 2 - sh / 2), H - sh)), kx = N / sw, ky = N / sh;
  const im = mkC(N, N), ig = im.getContext('2d', { willReadFrequently: true }); ig.imageSmoothingQuality = 'high'; ig.drawImage(full, SX, SY, sw, sh, 0, 0, N, N);
  const m = mkC(N, N), mg = m.getContext('2d', { willReadFrequently: true }); mg.fillStyle = '#000'; mg.fillRect(0, 0, N, N); mg.filter = 'blur(1.5px)'; mg.drawImage(maskC, (X0 - SX) * kx, (Y0 - SY) * ky, cw * kx, ch * ky); mg.filter = 'none';
  const md = mg.getImageData(0, 0, N, N); for (let i = 0; i < md.data.length; i += 4) { const v = md.data[i] > 30 ? 255 : 0; md.data[i] = md.data[i + 1] = md.data[i + 2] = v; } mg.putImageData(md, 0, 0);
  let ip = null; if (o.init) { const t = mkC(N, N), g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0); g.drawImage(o.init, (X0 - SX) * kx, (Y0 - SY) * ky, cw * kx, ch * ky); ip = await toPng(t); }
  const t0 = performance.now(), res = o.hq ? await window.native.hqFill(await toPng(grayHole(im, m, o, o.arm && { ...o.arm, x: (o.arm.x + X0 - SX) * kx, w: o.arm.w * kx, y: (o.arm.y + Y0 - SY) * ky, h: o.arm.h * ky })), seed) : await window.native.eraseFill(await toPng(im), await toPng(m), seed, ip); window.__tm?.push(['rm', performance.now() - t0]);
  const bmp = await createImageBitmap(new Blob([res], { type: 'image/png' })), r = mkC(N, N), rg = r.getContext('2d', { willReadFrequently: true }); rg.drawImage(bmp, 0, 0); bmp.close();
  if (o.hq) { deGrid(rg, N); deGrid(rg, N, 8, 2); }
  if (o.hq) { // AI để sót màu đánh dấu (ám xanh / hồng)? → thử màu kia, vẫn sót thì bỏ, dùng bản nhanh
    const A = rg.getImageData(0, 0, N, N).data, H = o.hole.getContext('2d').getImageData(0, 0, N, N).data, I = ig.getImageData(0, 0, N, N).data, G = o.fill[1] > 0, f = (d, i) => G ? d[i + 1] - Math.max(d[i], d[i + 2]) : Math.min(d[i], d[i + 2]) - d[i + 1]; let k = 0, s = 0, q = 0, qn = 0; for (let i = 0; i < I.length; i += 4) if (!H[i]) { q += Math.max(0, f(I, i)); qn++; } q = qn ? q / qn : 0;
    for (let i = 0; i < H.length; i += 4) if (H[i]) { k++; if (f(A, i) > Math.max(14, q * 3)) s++; } window.__leak = s / Math.max(1, k); const tr = o.tr || 0; if (s > k * .03 && !(tr >= 2 && s < k * .1)) { if (tr >= 2) throw new Error('còn sót màu đánh dấu'); o.tr = tr + 1; o.alt = !o.alt; return rmFill(out, full, X0, Y0, cw, ch, maskC, seed + 5, o); }
    if (s) { const Z = rg.getImageData(0, 0, N, N), D = Z.data, lim = Math.max(10, q * 2.5); for (let i = 0; i < H.length; i += 4) { const x = f(D, i) - lim; if (x > 0) { if (G) D[i + 1] -= x; else { D[i] -= x; D[i + 2] -= x; } } } rg.putImageData(Z, 0, 0); } // còn lem rất ít: khử ám màu
    { // ám nhẹ cả mảng (nền ngả hồng, ngả xanh theo màu đánh dấu): so với bản nhanh ở cùng chỗ, phần ám dư ra thì trừ đi
      const Z = rg.getImageData(0, 0, N, N), D = Z.data, n = N * N, h = new Float32Array(n), v = new Float32Array(n); for (let i = 0; i < n; i++) if (H[i * 4]) { h[i] = 1; v[i] = f(D, i * 4) - f(I, i * 4); } const hb = blurF(h, N, N, 14), vb = blurF(v, N, N, 14); let mx = 0;
      for (let i = 0; i < n; i++) if (h[i]) { const x = Math.min(vb[i] / Math.max(.05, hb[i]) - 2, f(D, i * 4)); if (x > 0) { mx = Math.max(mx, x); if (G) D[i * 4 + 1] -= x; else { D[i * 4] -= x; D[i * 4 + 2] -= x; } } } window.__cast = mx; if (mx > 0) rg.putImageData(Z, 0, 0); }
  }
  { // khớp màu theo phần ảnh không bị che: đo chênh lệch ở cỡ 256, lan mượt vào vùng xóa rồi bù lại
    const Q = 256, sm = (c, bl) => { const t = mkC(Q, Q), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, Q, Q); return g.getImageData(0, 0, Q, Q).data; };
    const O = sm(im), R = sm(r), M = sm(o.hole || m) /* AI lớn: dải sát mép cũng là ảnh đã biết → khớp màu ngay tại mép */, n = Q * Q, L = [], kn = new Uint8Array(n);
    const lo = [0, 1, 2].map(k => { const v = new Float32Array(n), w = new Float32Array(n); for (let i = 0; i < n; i++) if (M[i * 4] < 2) { v[i] = O[i * 4 + k] - R[i * 4 + k]; w[i] = 1; } const a = blurF(v, Q, Q, 3), b = blurF(w, Q, Q, 3); return a.map((x, i) => b[i] > .15 ? x / b[i] : 0); });
    const med = lo.map(v => { const q = []; for (let i = 0; i < n; i += 3) if (M[i * 4] < 2) q.push(v[i]); q.sort((x, y) => x - y); return q[q.length >> 1] || 0; }), dl = i => (lo[0][i] - med[0]) * .3 + (lo[1][i] - med[1]) * .59 + (lo[2][i] - med[2]) * .11;
    for (let i = 0; i < n; i++) kn[i] = M[i * 4] < 2 && Math.abs(lo[0][i] - med[0]) + Math.abs(lo[1][i] - med[1]) + Math.abs(lo[2][i] - med[2]) < 15 ? 1 : 0; // chỗ AI đổi nhiều (xóa bóng đổ) không dùng để khớp màu
    if (o.shadow) { // bóng đổ: chỗ dính liền vùng xóa mà ảnh gốc tối hơn hẳn bản AI vẽ → xóa luôn
      let P = null; if (o.who) { const t = mkC(Q, Q), g = t.getContext('2d', { willReadFrequently: true }), a = o.who.width / W, b = o.who.height / H; g.drawImage(o.who, SX * a, SY * b, sw * a, sh * b, 0, 0, Q, Q); P = g.getImageData(0, 0, Q, Q).data; } // người được giữ lại: không coi nếp tối trên áo họ là bóng đổ
      // bóng đổ chỉ làm TỐI đi, không đổi màu: ba kênh màu phải giảm cùng một tỉ lệ (kẻo xóa nhầm chữ, hoa văn mà AI vẽ lại khác màu)
      // bóng ám màu (bóng của bóng bay cam…) chỉ chấp nhận ở chỗ ảnh gốc mịn; chỗ nhiều nét (bảng chữ, hoa văn) phải thật đúng tỉ lệ
      const lum = Float32Array.from({ length: n }, (_, i) => O[i * 4] * .3 + O[i * 4 + 1] * .59 + O[i * 4 + 2] * .11), lm = blurF(lum, Q, Q, 2), lq = blurF(lum.map(v => v * v), Q, Q, 2), smooth = j => lq[j] - lm[j] * lm[j] < 60;
      const dimmed = j => { const q = [0, 1, 2].map(k => { const b = O[j * 4 + k] - lo[k][j] + med[k]; return (O[j * 4 + k] + 6) / (Math.max(1, b) + 6); }); const a = Math.max(...q), b = Math.min(...q); return a < 1.02 && b > .35 && a - b < (smooth(j) ? .34 : .16); };
      const S = new Uint8Array(n), q = []; for (let i = 0; i < n; i++) if (M[i * 4] >= 2) { S[i] = 2; q.push(i); } let cnt = 0;
      for (let p = 0; p < q.length; p++) { const i = q[p], x = i % Q; for (const j of [x ? i - 1 : -1, x < Q - 1 ? i + 1 : -1, i - Q, i + Q]) if (j >= 0 && j < n && !S[j] && dl(j) < -o.shadow && dimmed(j) && !(P && P[j * 4] > 128 && P[j * 4 + 3] > 128)) { S[j] = 1; q.push(j); cnt++; } }
      if (cnt > 60 && cnt < n * .2) { const t = mkC(Q, Q), g = t.getContext('2d'), id = g.createImageData(Q, Q); for (let i = 0; i < n; i++) if (S[i] === 1) id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = id.data[i * 4 + 3] = 255; g.putImageData(id, 0, 0);
        const e = mkC(cw, ch), eg = e.getContext('2d'); eg.imageSmoothingQuality = 'high'; eg.filter = `blur(${(sw / Q * 1.6).toFixed(1)}px)`; const dx = SX - X0, dy = SY - Y0; for (const [p, r] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) eg.drawImage(t, dx + p * sw / Q, dy + r * sh / Q, sw, sh); eg.filter = 'none'; eg.drawImage(maskC, 0, 0); o.ext = e; window.__shadow = [cnt, !!o.hq]; }
    }
    for (let k = 0; k < 3; k++) { const v = new Float32Array(n); for (let i = 0; i < n; i++) if (kn[i]) v[i] = O[i * 4 + k] - R[i * 4 + k]; L.push(blurF(pushPull(v, kn, Q), Q, Q, 5)); }
    const A = rg.getImageData(0, 0, N, N), D = A.data; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, j = (y / 3 | 0) * Q + (x / 3 | 0); for (let k = 0; k < 3; k++) D[i + k] += L[k][j]; } rg.putImageData(A, 0, 0);
    if (o.arm) { // vải của cánh tay vẽ mới phải đúng màu chiếc áo thật: đo lệch màu trên phần áo còn thấy rồi bù lại
      const I = ig.getImageData(0, 0, N, N).data, Z = rg.getImageData(0, 0, N, N), D = Z.data, H = o.hole.getContext('2d').getImageData(0, 0, N, N).data, c = o.arm.c, tone = (d, i) => { const l = Math.max(d[i], d[i + 1], d[i + 2]) + 8; return [d[i] / l, d[i + 1] / l, d[i + 2] / l]; }, far = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])), tc = tone(c, 0), a = [0, 0, 0], b = [0, 0, 0]; let k = 0;
      for (let i = 0; i < I.length; i += 4) if (!H[i] && far(tone(I, i), tc) < .13 && I[i] + I[i + 1] + I[i + 2] > 90) { k++; for (let q = 0; q < 3; q++) { a[q] += I[i + q]; b[q] += D[i + q]; } }
      window.__cloth = [k, a.map(v => v / k | 0), b.map(v => v / k | 0)]; if (k > 300) { const tr = tone(b.map(v => v / k), 0), gn = a.map((v, q) => (v / k + 4) / (b[q] / k + 4)), w = new Float32Array(N * N); for (let i = 0; i < N * N; i++) w[i] = Math.max(0, Math.min(1, 2 - far(tone(D, i * 4), tr) / .11)); const ws = blurF(w, N, N, 1.5); for (let i = 0; i < N * N; i++) if (ws[i] > 0) for (let q = 0; q < 3; q++) D[i * 4 + q] *= 1 + (gn[q] - 1) * ws[i]; rg.putImageData(Z, 0, 0); } }
    if (C.hseam) { // nền trơn (trời, tường, phông): phần vẽ mới lệch sáng vài mức là hiện "bóng ma" hình người → đo lệch ngay hai bên mép rồi san đều vào trong
      const R2 = sm(r), M0 = sm(m), h = Float32Array.from({ length: n }, (_, i) => M0[i * 4] < 2 ? 0 : 1), u = Float32Array.from(erodeB(Uint8Array.from(h, x => 1 - x), Q, Q, 2)) /* chừa 2 ô sát mép: có thể còn viền của vật vừa xóa */, wi = blurF(h, Q, Q, 3.5), wo = blurF(u, Q, Q, 3.5), ks = new Uint8Array(n), av = (d, w, W2, k, p) => blurF(w.map((x, i) => x * (p ? d[i * 4 + k] ** 2 : d[i * 4 + k])), Q, Q, 3.5).map((x, i) => W2[i] > .02 ? x / W2[i] : 0);
      const ao = [0, 1, 2].map(k => av(O, u, wo, k)), ai = [0, 1, 2].map(k => av(R2, h, wi, k)), so = av(O, u, wo, 1, 1), si = av(R2, h, wi, 1, 1), V = [0, 1, 2].map(() => new Float32Array(n)); let cnt = 0;
      for (let i = 0; i < n; i++) if (h[i] && wo[i] > .12) { ks[i] = 1; const f = [0, 1, 2].map(k => ao[k][i] - ai[k][i]); if (so[i] - ao[1][i] ** 2 < 12 && si[i] - ai[1][i] ** 2 < 12 && Math.max(...f.map(Math.abs)) < 16) { cnt++; for (let k = 0; k < 3; k++) V[k][i] = f[k]; } }
      window.__seam = cnt; if (cnt > 25) { const F = V.map(v => blurF(pushPull(v, ks, Q), Q, Q, 3)), c = mkC(Q, Q), g = c.getContext('2d', { willReadFrequently: true }), id = g.createImageData(Q, Q); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) id.data[i * 4 + k] = 128 + F[k][i] * 4; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0);
        const b = mkC(N, N), bg2 = b.getContext('2d', { willReadFrequently: true }); bg2.imageSmoothingQuality = 'high'; bg2.drawImage(c, 0, 0, N, N); const E = bg2.getImageData(0, 0, N, N).data, HM = m.getContext('2d').getImageData(0, 0, N, N).data, hs = blurF(Float32Array.from({ length: N * N }, (_, i) => HM[i * 4] ? 1 : 0), N, N, 2.5), Z = rg.getImageData(0, 0, N, N); for (let i = 0; i < N * N; i++) if (hs[i] > .01) { const q = Math.random() - .5; for (let k = 0; k < 3; k++) Z.data[i * 4 + k] = Math.round(Z.data[i * 4 + k] + (E[i * 4 + k] - 128) / 4 * hs[i] + q); } rg.putImageData(Z, 0, 0); }
    }
  }
  const big = mkC(sw, sh), bg = big.getContext('2d'); bg.imageSmoothingQuality = 'high'; bg.drawImage(r, 0, 0, sw, sh);
  const g = out.getContext('2d'), t = mkC(cw, ch), tg = t.getContext('2d'); tg.drawImage(big, SX - X0, SY - Y0); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(soft(o.ext || maskC, 0, 0, cw, ch, cw, ch, Math.max(1.5, cw / 500)), 0, 0);
  if (C.rkeep && !o.hq) { // chỗ AI vẽ ra y như ảnh gốc (người, vật đứng trước được giữ lại) → dùng luôn điểm ảnh gốc cho nét tuyệt đối
    const A = ig.getImageData(0, 0, N, N).data, B = rg.getImageData(0, 0, N, N).data, n = N * N, v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = Math.max(Math.abs(A[i * 4] - B[i * 4]), Math.abs(A[i * 4 + 1] - B[i * 4 + 1]), Math.abs(A[i * 4 + 2] - B[i * 4 + 2]));
    const e = blurF(v, N, N, 2.5), k = blurF(e.map(x => x < 9 ? 1 : 0), N, N, 5).map(x => x > .8 ? 1 : 0), w = blurF(openB(k, N, N, 7), N, N, 2), kc = mkC(N, N), kg = kc.getContext('2d'), id = kg.createImageData(N, N); let any = 0;
    for (let i = 0; i < n; i++) { const q = Math.max(0, w[i] * 2 - 1); any += q; id.data[i * 4 + 3] = q * 255; } kg.putImageData(id, 0, 0); if (any > 50) { tg.globalCompositeOperation = 'destination-out'; tg.imageSmoothingQuality = 'high'; tg.drawImage(kc, SX - X0, SY - Y0, sw, sh); }
  }
  if (C.rgrain) grainMatch(tg, full, X0, Y0, cw, ch, maskC);
  g.drawImage(t, 0, 0); if (C.rrim) { for (let k = 0; k < 2 && o.ext; k++) rimClean(out, cw, ch, maskC, {}); /* mép vật nằm lọt trong vùng bóng đổ */ rimClean(out, cw, ch, maskC, { ext: o.ext }); rimClean(out, cw, ch, maskC, o); }
  return Math.max(sw, sh) / N;
}
// CHẤT LIỆU: vật lớn thì lượt đầu AI chỉ vẽ ở 768 điểm rồi phóng to → mềm. Lượt hai vẽ lại từng ô ở gần độ phân giải thật,
// bám bố cục + màu của lượt đầu (chỉ nhận chi tiết mới, khóa mảng màu), các ô chồng mép mềm lên nhau.
// co mặt nạ B (w×h, 0/1) vào r điểm; mép ảnh không tính là viền
function erodeB(B, w, h, r) {
  const n = w * h, t = new Uint8Array(n), o = new Uint8Array(n);
  for (const [s, q, a, len, b, m] of [[B, t, 1, w, w, h], [t, o, w, h, 1, w]]) for (let l = 0; l < m; l++) { const e = l * b; let last = -1e9; const ok = new Uint8Array(len);
    for (let i = 0; i < len; i++) { if (!s[e + i * a]) last = i; ok[i] = i - last > r ? 1 : 0; } last = 1e9; for (let i = len - 1; i >= 0; i--) { if (!s[e + i * a]) last = i; if (ok[i] && last - i > r) q[e + i * a] = 1; } }
  return o;
}
// bỏ các vệt mảnh hơn 2r trong mặt nạ (giữ mảng dày): giữ vệt mảnh ảnh cũ giữa hai mảng mới sẽ thành "vết nứt"
function openB(B, w, h, r) { const e = erodeB(B, w, h, r), v = Uint8Array.from(e, x => 1 - x), d = erodeB(v, w, h, r + 1); return Float32Array.from(d, (x, i) => !x && B[i] ? 1 : 0); }
// chỉ giữ phần của F nối liền với bên ngoài vùng vẽ B (đốm lẻ nằm lơ lửng bên trong là mẩu vật cũ còn sót)
function linkOut(F, B, w, h) { const n = w * h, o = new Uint8Array(n), q = []; for (let i = 0; i < n; i++) if (!B[i]) { const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && B[j] && F[j] && !o[j]) { o[j] = 1; q.push(j); } }
  for (let p = 0; p < q.length; p++) { const i = q[p], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && B[j] && F[j] && !o[j]) { o[j] = 1; q.push(j); } } return o; }
// chỗ sát mép mà AI nhanh đã giữ y ảnh gốc (viền mũ, tay áo người đứng cạnh) → không vẽ lại, giữ điểm ảnh thật
function keepEdge(m, core, org, now, who) {
  const s = Math.min(1, 1024 / Math.max(m.width, m.height)), w = Math.max(8, Math.round(m.width * s)), h = Math.max(8, Math.round(m.height * s)), n = w * h;
  const rd = c => { const q = mkC(w, h), g = q.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; }, A = rd(org), Z = rd(now), K = rd(core), MM = Uint8Array.from(rd(m).filter((_, i) => i % 4 === 3), x => x > 60 ? 1 : 0), B = new Uint8Array(n), v = new Float32Array(n);
  for (let i = 0; i < n; i++) { B[i] = K[i * 4 + 3] > 127 ? 1 : 0; v[i] = Math.max(Math.abs(A[i * 4] - Z[i * 4]), Math.abs(A[i * 4 + 1] - Z[i * 4 + 1]), Math.abs(A[i * 4 + 2] - Z[i * 4 + 2])); }
  const l = blurF(Float32Array.from({ length: n }, (_, i) => (A[i * 4] - Z[i * 4]) * .3 + (A[i * 4 + 1] - Z[i * 4 + 1]) * .59 + (A[i * 4 + 2] - Z[i * 4 + 2]) * .11), w, h, 1.5);
  // ảnh gốc tối hơn bản đã xóa = bóng đổ → phải vẽ lại; ngoài vật mà không tối hơn = viền vật đứng cạnh → giữ
  // viền mảnh (đường viền trắng của bảng hình, gọng, dây…) mà bản nhanh vẽ lại đúng y nét cũ → giữ, dù mỏng hơn mức lọc bên dưới
  const lu = d => Float32Array.from({ length: n }, (_, i) => d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11), La = lu(A), Lz = lu(Z), T0 = new Uint8Array(n), T = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, ax = La[i + 1] - La[i - 1], ay = La[i + w] - La[i - w], zx = Lz[i + 1] - Lz[i - 1], zy = Lz[i + w] - Lz[i - w], gz = Math.hypot(zx, zy); if (gz > 11 && Math.hypot(ax - zx, ay - zy) < gz * .3 && v[i] < 16) T0[i] = 1; }
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (v[i] >= 16) continue; let s = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) s += T0[i + b * w + a]; if (s >= 6) T[i] = 1; }
  // chỉ có lý do để giữ ảnh gốc khi ở đó CÓ vật khác (nét của vật nằm gần, hoặc là người khác). Nền trống thì vẽ lại hết: giữ lại là lộ quầng sáng mảnh chạy theo dáng người vừa xóa
  const hx = new Uint8Array(n); { const H = who && rd(who), T2 = openB(T, w, h, 1), nr = blurF(Float32Array.from(T2), w, h, 6); for (let i = 0; i < n; i++) hx[i] = T[i] || nr[i] > .06 || (H && !B[i] && H[i * 4] > 140 && H[i * 4 + 3] > 128) ? 1 : 0; }
  const I = erodeB(B, w, h, 5), I2 = erodeB(B, w, h, 16), e = blurF(v, w, h, .8), k = blurF(Float32Array.from(linkOut(openB(Uint8Array.from({ length: n }, (_, i) => hx[i] && (I[i] ? !I2[i] && l[i] > -3 && e[i] < 8 : l[i] < -4 ? e[i] < 7 : e[i] < 10) ? 1 : 0), w, h, 2).map((x, i) => x || T[i] ? 1 : 0), MM, w, h), (x, i) => x || !MM[i] ? 1 : 0), w, h, 1.2), c = mkC(w, h), g = c.getContext('2d'), id = g.createImageData(w, h); for (let i = 0; i < n; i++) id.data[i * 4 + 3] = Math.max(0, Math.min(1, k[i] * 2 - .6)) * 255; g.putImageData(id, 0, 0);
  const o = mkC(m.width, m.height), og = o.getContext('2d', { willReadFrequently: true }); og.drawImage(m, 0, 0); og.globalCompositeOperation = 'destination-out'; og.imageSmoothingQuality = 'high'; og.drawImage(c, 0, 0, m.width, m.height); og.globalCompositeOperation = 'source-over'; return o;
}
// khe hở nhỏ nằm lọt giữa vùng vẽ (khoảng trống giữa hai người đứng sát) → vẽ lại luôn, kẻo còn một mẩu cũ lơ lửng. Có người ở đó thì chừa ra
function fillGaps(m, who) {
  const s = Math.min(1, 1024 / Math.max(m.width, m.height)), w = Math.max(8, Math.round(m.width * s)), h = Math.max(8, Math.round(m.height * s)), n = w * h, rd = c => { const q = mkC(w, h), g = q.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  const M = rd(m), P = who && rd(who), L = new Uint8Array(n), add = new Uint8Array(n); let all = 0, got = 0; for (let i = 0; i < n; i++) if (M[i * 4 + 3] > 60) { L[i] = 1; all++; }
  for (let i0 = 0; i0 < n; i0++) if (!L[i0]) { const q = [i0]; L[i0] = 2; let edge = false, ppl = 0; for (let p = 0; p < q.length; p++) { const i = q[p], x = i % w; if (!x || x === w - 1 || i < w || i >= n - w) edge = true; if (P && P[i * 4] > 140 && P[i * 4 + 3] > 128) ppl++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !L[j]) { L[j] = 2; q.push(j); } }
    if (!edge && q.length < all * .03 && ppl < q.length * .4) { for (const i of q) add[i] = 1; got += q.length; } }
  window.__gaps = got; if (!got) return; const k = blurF(Float32Array.from(erodeB(Uint8Array.from(add, x => 1 - x), w, h, 2), x => 1 - x), w, h, .7), c = mkC(w, h), g = c.getContext('2d'), id = g.createImageData(w, h); for (let i = 0; i < n; i++) id.data[i * 4 + 3] = k[i] * 255; g.putImageData(id, 0, 0);
  const mg = m.getContext('2d', { willReadFrequently: true }); mg.imageSmoothingQuality = 'high'; mg.drawImage(c, 0, 0, m.width, m.height);
}
// Chỗ bản nhanh vẽ lại ĐÚNG HỌA TIẾT của ảnh gốc (chiếc lá, chữ trên bảng nằm sát người vừa xóa), dù màu lệch chút ít → lấy luôn bản nhanh, không cho AI lớn vẽ lại.
// So hình dáng nét chứ không so từng điểm màu. Trả về mặt nạ các chỗ đó, chỉ nhận mảng dính với phần ảnh bên ngoài.
function sameShape(org, now, m) {
  const s = Math.min(1, 1024 / Math.max(m.width, m.height)), w = Math.max(8, Math.round(m.width * s)), h = Math.max(8, Math.round(m.height * s)), n = w * h, sg = 4, rd = c => { const q = mkC(w, h), g = q.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  const A = rd(org), Z = rd(now), M = rd(m), B = Uint8Array.from({ length: n }, (_, i) => M[i * 4 + 3] > 60 ? 1 : 0), co = new Float32Array(n), va = new Float32Array(n), vz = new Float32Array(n), md = new Float32Array(n), F = new Uint8Array(n);
  for (let k = 0; k < 3; k++) { const a = Float32Array.from({ length: n }, (_, i) => A[i * 4 + k]), z = Float32Array.from({ length: n }, (_, i) => Z[i * 4 + k]), ma = blurF(a, w, h, sg), mz = blurF(z, w, h, sg), aa = blurF(a.map(x => x * x), w, h, sg), zz = blurF(z.map(x => x * x), w, h, sg), az = blurF(a.map((x, i) => x * z[i]), w, h, sg);
    for (let i = 0; i < n; i++) { co[i] += az[i] - ma[i] * mz[i]; va[i] += aa[i] - ma[i] ** 2; vz[i] += zz[i] - mz[i] ** 2; md[i] = Math.max(md[i], Math.abs(ma[i] - mz[i])); } }
  for (let i = 0; i < n; i++) F[i] = B[i] && va[i] > 200 && vz[i] > va[i] * .3 && vz[i] < va[i] * 3 && md[i] < 45 && co[i] > .75 * Math.sqrt(va[i] * vz[i]) ? 1 : 0;
  let K = linkOut(openB(F, w, h, 3), B, w, h);
  // mảng chỉ dính ra ngoài bằng một cái cổ hẹp (mẩu bảng lấp ló giữa hai người) → bỏ, giữ lại là thành mẩu lơ lửng
  { const L = new Uint8Array(n); for (let i0 = 0; i0 < n; i0++) if (K[i0] && !L[i0]) { const q = [i0]; L[i0] = 1; let per = 0, con = 0; for (let p = 0; p < q.length; p++) { const i = q[p], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n) { if (!K[j]) { per++; if (!B[j]) con++; } else if (!L[j]) { L[j] = 1; q.push(j); } } } let ok = con >= per * .24;
    if (ok) { // vật trong mảng phải còn thấy ở phần ảnh ngay bên ngoài (cùng màu); chỉ nằm trọn trong vùng vẽ thì AI có thể không vẽ nối → bỏ
      const seen = new Set(), cs = new Uint8Array(4096); let f = []; const at = i => (A[i * 4] >> 4) * 256 + (A[i * 4 + 1] >> 4) * 16 + (A[i * 4 + 2] >> 4); for (const i of q) { const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !B[j] && !seen.has(j)) { seen.add(j); f.push(j); } }
      for (let d = 0; d < 14; d++) { const g = []; for (const i of f) { const c = at(i), r = c >> 8, a = c >> 4 & 15, b = c & 15; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (let o = -1; o < 2; o++) if (r + u >= 0 && r + u < 16 && a + v >= 0 && a + v < 16 && b + o >= 0 && b + o < 16) cs[(r + u) * 256 + (a + v) * 16 + b + o] = 1; const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !B[j] && !seen.has(j)) { seen.add(j); g.push(j); } } f = g; }
      let s = 0; for (const i of q) s += cs[at(i)]; ok = s > q.length * .7; }
    if (!ok) for (const i of q) K[i] = 0; } }
  // lan tới hết phần rìa còn giống ảnh gốc (viền trắng ngoài cùng của mũ, của bảng)
  for (let z = 0; z < 7; z++) { const E = K.slice(); for (let i = w; i < n - w; i++) if (B[i] && !K[i] && (K[i - 1] || K[i + 1] || K[i - w] || K[i + w]) && Math.max(Math.abs(A[i * 4] - Z[i * 4]), Math.abs(A[i * 4 + 1] - Z[i * 4 + 1]), Math.abs(A[i * 4 + 2] - Z[i * 4 + 2])) < 40) E[i] = 1; K = E; }
  let c = 0; for (let i = 0; i < n; i++) c += K[i]; window.__same = c; if (c < 40) return null;
  const k = blurF(Float32Array.from(erodeB(Uint8Array.from(K, x => 1 - x), w, h, 2), x => 1 - x), w, h, 1), o = mkC(w, h), g = o.getContext('2d'), id = g.createImageData(w, h); for (let i = 0; i < n; i++) id.data[i * 4 + 3] = k[i] * 255; g.putImageData(id, 0, 0);
  const u = mkC(m.width, m.height), ug = u.getContext('2d'); ug.imageSmoothingQuality = 'high'; ug.drawImage(o, 0, 0, m.width, m.height); ug.globalCompositeOperation = 'destination-in'; ug.drawImage(m, 0, 0); return u;
}
// AI lớn để lại vân ô vuông lặp đúng 4 điểm ảnh (thấy rõ trên cỏ, lá). Lấy trung bình riêng từng vị trí trong ô 4×4 ở vùng lân cận: chi tiết thật thì triệt tiêu, chỉ vân lặp còn lại → trừ đi
function deGrid(g, N, P = 4, r = 1) { // P: chu kỳ vân (4, rồi 8 điểm); r: lấy trung bình bao nhiêu ô kế bên
  const q = N / P | 0, n = N * N, Z = g.getImageData(0, 0, N, N), D = Z.data; if (q * P !== N) return;
  const side = P === 4 ? 1 / 1.3 : 1, avg = s => { let a = s; for (const [st, len, ot] of [[1, q, q], [q, q, 1]]) { const o = new Float32Array(q * q); for (let l = 0; l < q; l++) for (let x = 0; x < len; x++) { let v = 0, w = 0; for (let d = -r; d <= r; d++) { const k = d ? side : 1; v += a[l * ot + Math.max(0, Math.min(len - 1, x + d)) * st] * k; w += k; } o[l * ot + x * st] = v / w; } a = o; } return a; }; // blurF chỉ gần đúng, quá rộng cho ô nhỏ thế này
  for (let k = 0; k < 3; k++) { const v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = D[i * 4 + k]; const b = blurF(v, N, N, P / 2), F = [];
    for (let py = 0; py < P; py++) for (let px = 0; px < P; px++) { const s = new Float32Array(q * q); for (let y = 0; y < q; y++) for (let x = 0; x < q; x++) { const i = (y * P + py) * N + x * P + px; s[y * q + x] = Math.max(-40, Math.min(40, v[i] - b[i])); } F.push(avg(s)); }
    const m = new Float32Array(q * q); for (const s of F) for (let i = 0; i < m.length; i++) m[i] += s[i] / (P * P);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = (y / P | 0) * q + (x / P | 0); D[(y * N + x) * 4 + k] = v[y * N + x] - (F[(y % P) * P + x % P][c] - m[c]); } }
  g.putImageData(Z, 0, 0);
}
// tô xám vùng cần vẽ lại, chừa một dải nền mỏng sát mép: AI thấy nền kề người đứng cạnh nên không vẽ nối thêm áo, tay của họ
function grayHole(im, m, o, arm) {
  const N = im.width, d = m.getContext('2d').getImageData(0, 0, N, N).data, n = N * N, B = new Uint8Array(n); let k0 = 0; for (let i = 0; i < n; i++) if (d[i * 4] > 127) { B[i] = 1; k0++; }
  let E = B; for (const r of arm ? [2] : [11, 7, 4, 2]) { const o = erodeB(B, N, N, r); let k = 0; for (let i = 0; i < n; i++) k += o[i]; if (k > k0 * .45) { E = o; break; } }
  // màu đánh dấu: xanh lá hoặc hồng tím, chọn màu ít có trong ảnh. (Màu xám, trắng, đen hay bị AI tưởng là nền thật rồi để nguyên)
  { const p = im.getContext('2d').getImageData(0, 0, N, N).data; let gr = 0, mg = 0; for (let i = 0; i < n; i += 5) { const a = p[i * 4], b = p[i * 4 + 1], c = p[i * 4 + 2]; if (b > a + 40 && b > c + 40) gr++; if (a > b + 40 && c > b + 40) mg++; } o.fill = (gr > mg + n * .002) !== !!o.alt ? [255, 0, 255] : [0, 255, 0]; }
  const hc = mkC(N, N), hg = hc.getContext('2d'), hd = hg.createImageData(N, N); for (let i = 0; i < n; i++) { hd.data[i * 4] = hd.data[i * 4 + 1] = hd.data[i * 4 + 2] = E[i] * 255; hd.data[i * 4 + 3] = 255; } hg.putImageData(hd, 0, 0); o.hole = hc;
  const c = mkC(N, N), g = c.getContext('2d'); g.drawImage(im, 0, 0); const q = g.getImageData(0, 0, N, N); 
  const w = blurF(Float32Array.from(B), N, N, 2); // dải sát mép lấy từ bản nhanh: làm mịn trước (chỉ trong vùng xóa) để AI không chép lại vết nứt, vết nhòe
  for (let k = 0; k < 3; k++) { const v = new Float32Array(n); for (let i = 0; i < n; i++) if (B[i]) v[i] = q.data[i * 4 + k]; const s = blurF(v, N, N, 2); for (let i = 0; i < n; i++) if (B[i]) q.data[i * 4 + k] = E[i] ? o.fill[k] : s[i] / Math.max(.01, w[i]); }
  if (arm) for (let y = Math.max(0, Math.round(arm.y)); y < Math.min(N, arm.y + arm.h); y++) for (let x = Math.max(0, Math.round(arm.x)); x < Math.min(N, arm.x + arm.w); x++) { const i = y * N + x; if (!E[i]) continue; const t = (x - arm.x) / arm.w * 2 - 1, v = 1.03 - .4 * t * t; for (let k = 0; k < 3; k++) q.data[i * 4 + k] = arm.c[k] * v; } // miếng vải dẫn đường cho cánh tay buông xuống
   g.putImageData(q, 0, 0); return c;
}
async function rmTexture(p, full, X0, Y0, cw, ch, maskC, seed, up, C) {
  const N = 768, T = Math.round(Math.min(full.width, full.height, N * Math.max(1, Math.min(C.txscale, up / 1.5)))), mk = maskC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data;
  let a = cw, b = ch, c = -1, d = -1; for (let y = 0; y < ch; y += 2) for (let x = 0; x < cw; x += 2) if (mk[(y * cw + x) * 4 + 3] > 20) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } if (c < 0) return 0;
  const W = full.width, H = full.height, f2 = mkC(W, H), fg = f2.getContext('2d', { willReadFrequently: true }); fg.drawImage(full, 0, 0); fg.drawImage(p, X0, Y0);
  const ov = Math.round(T * .22), n1 = (len) => len <= T - ov ? 1 : Math.ceil((len - ov) / (T - 2 * ov)), nx = n1(c - a + 1), ny = n1(d - b + 1); if (nx * ny > C.txmax) return 0;
  const acc = mkC(cw, ch), ag = acc.getContext('2d'), at = (lo, hi, n, i, lim) => Math.round(Math.min(lim - T, Math.max(0, n === 1 ? (lo + hi) / 2 - T / 2 : lo - ov / 2 + (hi - lo + ov - T) * i / (n - 1)))); let done = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const SX = at(X0 + a, X0 + c, nx, i, W), SY = at(Y0 + b, Y0 + d, ny, j, H), k = N / T, im = mkC(N, N), ig = im.getContext('2d', { willReadFrequently: true }); ig.imageSmoothingQuality = 'high'; ig.drawImage(f2, SX, SY, T, T, 0, 0, N, N);
    const m = mkC(N, N), mg = m.getContext('2d', { willReadFrequently: true }); mg.fillStyle = '#000'; mg.fillRect(0, 0, N, N); mg.drawImage(maskC, (X0 - SX) * k, (Y0 - SY) * k, cw * k, ch * k); const md = mg.getImageData(0, 0, N, N); let on = 0; for (let q = 0; q < md.data.length; q += 4) { const v = md.data[q] > 60 ? 255 : 0; on += v ? 1 : 0; md.data[q] = md.data[q + 1] = md.data[q + 2] = v; } if (on < 40) continue; mg.putImageData(md, 0, 0);
    status(`AI đang dựng chất liệu ${++done}/${nx * ny}…`); const t0 = performance.now(), res = await window.native.eraseFill(await toPng(im), await toPng(m), seed + 97 * done, null); window.__tm?.push(['vân', performance.now() - t0]);
    const bmp = await createImageBitmap(new Blob([res], { type: 'image/png' })), r = mkC(N, N), rg = r.getContext('2d', { willReadFrequently: true }); rg.drawImage(bmp, 0, 0); bmp.close();
    { const A = rg.getImageData(0, 0, N, N), O = ig.getImageData(0, 0, N, N).data, D = A.data, n = N * N, wm = blurF(Float32Array.from({ length: n }, (_, z) => md.data[z * 4] ? 1 : 0), N, N, C.txlock); /* chỉ đo màu bên trong vùng xóa, kẻo viền vật kế bên lem thành quầng */ for (let q = 0; q < 3; q++) { const v = new Float32Array(n); for (let z = 0; z < n; z++) v[z] = O[z * 4 + q] - D[z * 4 + q]; for (let z = 0; z < n; z++) if (!md.data[z * 4]) v[z] = 0; const l = blurF(v, N, N, C.txlock); for (let z = 0; z < n; z++) if (wm[z] > .02) D[z * 4 + q] += l[z] / wm[z]; } rg.putImageData(A, 0, 0); }
    // viền ô mềm: chỉ mờ dần ở cạnh có ô bên cạnh nối tiếp
    const w = mkC(N, N), wg = w.getContext('2d'), ox = i ? at(X0 + a, X0 + c, nx, i - 1, W) + T - SX : 0, oy = j ? at(Y0 + b, Y0 + d, ny, j - 1, H) + T - SY : 0, ex = Math.max(4, ox * k * .9), ey = Math.max(4, oy * k * .9); /* mờ dần đúng bằng phần chồng nhau thật */ wg.fillStyle = '#fff'; wg.fillRect(0, 0, N, N); wg.globalCompositeOperation = 'destination-in'; const G = (x0, y0, x1, y1) => { const g = wg.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000'); wg.fillStyle = g; wg.fillRect(0, 0, N, N); }; if (i) G(0, 0, ex, 0); if (j) G(0, 0, 0, ey);
    rg.globalCompositeOperation = 'destination-in'; rg.drawImage(w, 0, 0); ag.imageSmoothingQuality = 'high'; ag.drawImage(r, SX - X0, SY - Y0, T, T); fg.save(); fg.imageSmoothingQuality = 'high'; { const z = 40; if (i < nx - 1) G(N, 0, N - z, 0); if (j < ny - 1) G(0, N, 0, N - z); rg.drawImage(w, 0, 0); } /* cạnh sẽ nối tiếp: mờ dần, kẻo ô sau vẽ theo vết cắt */ const t = mkC(cw, ch), tg = t.getContext('2d'); tg.imageSmoothingQuality = 'high'; tg.drawImage(r, SX - X0, SY - Y0, T, T); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(maskC, 0, 0); fg.drawImage(t, X0, Y0); fg.restore(); // ô sau nhìn thấy ô trước đã nét
  }
  if (!done) return 0; ag.globalCompositeOperation = 'destination-in'; ag.drawImage(soft(maskC, 0, 0, cw, ch, cw, ch, Math.max(1.5, cw / 500)), 0, 0);
  { // chỗ lượt đầu giữ nguyên ảnh gốc (mép áo, tay người đứng cạnh…) → không vẽ đè
    const s = Math.min(1, 640 / Math.max(cw, ch)), w = Math.round(cw * s), h = Math.round(ch * s), rd = (c, x, y) => { const q = mkC(w, h), g = q.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, x, y, cw, ch, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; }, A = rd(p, 0, 0), B = rd(full, X0, Y0), v = new Float32Array(w * h); for (let q = 0; q < v.length; q++) v[q] = Math.max(Math.abs(A[q * 4] - B[q * 4]), Math.abs(A[q * 4 + 1] - B[q * 4 + 1]), Math.abs(A[q * 4 + 2] - B[q * 4 + 2]));
    const e = blurF(v, w, h, 1.5), kc = mkC(w, h), kg = kc.getContext('2d'), id = kg.createImageData(w, h); for (let q = 0; q < e.length; q++) id.data[q * 4 + 3] = Math.max(0, Math.min(1, (e[q] - 1.5) / 3)) * 255; kg.putImageData(id, 0, 0); ag.imageSmoothingQuality = 'high'; ag.drawImage(kc, 0, 0, cw, ch); }
  p.getContext('2d').drawImage(acc, 0, 0); return T / N;
}
// CỌ CHỮA LÀNH cho nét nhỏ (nguyên lý phím J của Photoshop): tìm một mảng ảnh thật gần đó có viền khớp nhất với viền chỗ cần xóa,
// chép nguyên mảng (giữ trọn vân, hạt) rồi hòa màu theo viền. Trả về { c: canvas vá, e: sai số viền } — e lớn = chỗ khó, để AI lo.
function healSpot(full, X0, Y0, cw, ch, maskC, lim = Infinity) {
  const md = maskC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data; let a = cw, b = ch, c = -1, d = -1; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (md[(y * cw + x) * 4 + 3] > 20) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } if (c < 0) return null;
  const rg = Math.max(6, Math.round(Math.max(c - a, d - b) * .22)), g0 = 3, bx = X0 + a - rg - g0, by = Y0 + b - rg - g0, bw = c - a + 1 + 2 * (rg + g0), bh = d - b + 1 + 2 * (rg + g0), D = Math.max(bw, bh), W = full.width, H = full.height; if (D > lim) return null;
  const R = Math.round(Math.max(D * 3, 160)), wx = Math.max(0, bx - R), wy = Math.max(0, by - R), ww = Math.min(W, bx + bw + R) - wx, wh = Math.min(H, by + bh + R) - wy, t = mkC(ww, wh), tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(full, wx, wy, ww, wh, 0, 0, ww, wh); const S = tg.getImageData(0, 0, ww, wh).data;
  // m: 1 = cần vá (nới 3 điểm), 2 = viền dùng để so khớp
  const n = bw * bh, h0 = new Float32Array(n); for (let y = b; y <= d; y++) for (let x = a; x <= c; x++) if (md[(y * cw + x) * 4 + 3] > 20) h0[(y + rg + g0 - b) * bw + x + rg + g0 - a] = 1;
  const dil = (m, r) => { const v = blurBox(m, bw, bh, r); return v.map(q => q > 1e-4 ? 1 : 0); }, h1 = dil(h0, g0), h2 = dil(h1, rg), ox = bx - wx, oy = by - wy, inside = (x, y) => x >= 0 && y >= 0 && x < ww && y < wh; let ring = []; for (let i = 0; i < n; i++) if (h2[i] && !h1[i] && inside(ox + i % bw, oy + (i / bw | 0))) ring.push(i); if (ring.length < 40) return null;
  const st = Math.max(1, Math.floor(ring.length / 260)), P = []; for (let k = 0; k < ring.length; k += st) { const i = ring[k], x = i % bw, y = i / bw | 0, q = ((oy + y) * ww + ox + x) * 4; P.push(x, y, S[q], S[q + 1], S[q + 2]); } const np = P.length / 5;
  // mảng nguồn không được chạm vào vùng đang xóa: tra nhanh bằng bảng cộng dồn
  const I = new Int32Array((ww + 1) * (wh + 1)); for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) { const u = x - ox, v = y - oy, on = u >= 0 && v >= 0 && u < bw && v < bh && h1[v * bw + u] ? 1 : 0; I[(y + 1) * (ww + 1) + x + 1] = on + I[y * (ww + 1) + x + 1] + I[(y + 1) * (ww + 1) + x] - I[y * (ww + 1) + x]; }
  const hit = (x, y) => I[(y + bh) * (ww + 1) + x + bw] - I[y * (ww + 1) + x + bw] - I[(y + bh) * (ww + 1) + x] + I[y * (ww + 1) + x] > 0;
  const cost = (x, y, best) => { if (x < 0 || y < 0 || x + bw > ww || y + bh > wh || hit(x, y)) return Infinity; let r = 0, g = 0, b = 0, e = 0; const far = 1 + .15 * Math.hypot(x - ox, y - oy) / D; for (let k = 0; k < np; k++) { const o = k * 5, q = ((y + P[o + 1]) * ww + x + P[o]) * 4, u = P[o + 2] - S[q], v = P[o + 3] - S[q + 1], w = P[o + 4] - S[q + 2]; r += u; g += v; b += w; e += u * u + v * v + w * w; } const mm = (r * r + g * g + b * b) / np; return ((e - mm) / np + mm / np * .25) * far; };
  let B = Infinity, sx = -1, sy = -1; const top = [], stp = Math.max(2, Math.round(D / 14)); for (let y = 0; y + bh <= wh; y += stp) for (let x = 0; x + bw <= ww; x += stp) { const e = cost(x, y); if (e < Infinity) { top.push([e, x, y]); } } if (!top.length) return null; top.sort((p, q) => p[0] - q[0]);
  for (const [, x0, y0] of top.slice(0, 10)) for (let y = y0 - stp; y <= y0 + stp; y++) for (let x = x0 - stp; x <= x0 + stp; x++) { const e = cost(x, y); if (e < B) { B = e; sx = x; sy = y; } }
  // hòa màu: chênh lệch ở viền lan mượt vào trong
  const Q = Math.max(16, Math.min(96, D)), K = Q / D, vs = [0, 1, 2].map(() => new Float32Array(Q * Q)), ct = new Float32Array(Q * Q); for (const i of ring) { const x = i % bw, y = i / bw | 0, q = ((oy + y) * ww + ox + x) * 4, p = ((sy + y) * ww + sx + x) * 4, j = Math.min(Q - 1, y * K | 0) * Q + Math.min(Q - 1, x * K | 0); ct[j]++; for (let k = 0; k < 3; k++) vs[k][j] += S[q + k] - S[p + k]; }
  const kn = new Uint8Array(Q * Q); for (let j = 0; j < Q * Q; j++) if (ct[j]) { kn[j] = 1; for (let k = 0; k < 3; k++) vs[k][j] /= ct[j]; } const F = vs.map(v => blurF(pushPull(v, kn, Q), Q, Q, 2)), at = (f, x, y) => { const u = Math.min(Q - 1.001, Math.max(0, (x + .5) * K - .5)), v = Math.min(Q - 1.001, Math.max(0, (y + .5) * K - .5)), i = u | 0, j = v | 0, p = u - i, q = v - j; return (f[j * Q + i] * (1 - p) + f[j * Q + i + 1] * p) * (1 - q) + (f[(j + 1) * Q + i] * (1 - p) + f[(j + 1) * Q + i + 1] * p) * q; };
  const o = mkC(bw, bh), og = o.getContext('2d'), id = og.createImageData(bw, bh), al = blurBox(h1, bw, bh, 1), E = [new Float32Array(n), new Float32Array(n)]; for (let i = 0; i < n; i++) { const x = i % bw, y = i / bw | 0, p = ((sy + y) * ww + sx + x) * 4; let e = 0; for (let k = 0; k < 3; k++) { const v = S[p + k] + at(F[k], x, y); id.data[i * 4 + k] = v; if (h2[i] && !h1[i] && inside(ox + x, oy + y)) e += (v - S[((oy + y) * ww + ox + x) * 4 + k]) * [.3, .59, .11][k]; } id.data[i * 4 + 3] = al[i] * 255; if (h2[i] && !h1[i]) { E[0][i] = e; E[1][i] = 1; } } og.putImageData(id, 0, 0);
  // sai số viền đo sau khi làm mờ nhẹ: hạt ngẫu nhiên không tính, chỉ tính lệch hình
  const r2 = Math.max(1, Math.round(D / 40)), e1 = blurBox(E[0], bw, bh, r2), e2 = blurBox(E[1], bw, bh, r2); let s2 = 0, sn = 0, mx = []; for (const i of ring) if (e2[i] > .2) { const v = e1[i] / e2[i]; s2 += v * v; sn++; mx.push(Math.abs(v)); } mx.sort((p, q) => p - q);
  const out = mkC(cw, ch); out.getContext('2d').drawImage(o, bx - X0, by - Y0); return { c: out, e: Math.sqrt(s2 / sn), p95: mx[mx.length * .95 | 0], D };
}
function blurBox(s, w, h, r) { const o = new Float32Array(w * h), t = new Float32Array(w * h), k = 1 / (2 * r + 1); for (let y = 0; y < h; y++) { let a = 0; for (let x = 0; x < Math.min(w, r); x++) a += s[y * w + x]; for (let x = 0; x < w; x++) { if (x + r < w) a += s[y * w + x + r]; if (x - r - 1 >= 0) a -= s[y * w + x - r - 1]; t[y * w + x] = a * k; } } for (let x = 0; x < w; x++) { let a = 0; for (let y = 0; y < Math.min(h, r); y++) a += t[y * w + x]; for (let y = 0; y < h; y++) { if (y + r < h) a += t[(y + r) * w + x]; if (y - r - 1 >= 0) a -= t[(y - r - 1) * w + x]; o[y * w + x] = a * k; } } return o; }
// mode: 'sd' = AI tạo sinh giống ảnh thật · 'auto' = LaMa + tổng hợp kết cấu · 'lama' = nhanh · 'patch' = Content-Aware
async function aiFill(x, full, X0, Y0, cw, ch, maskC, mode = 'lama', seed = (Math.random() * 2 ** 31) | 0, K = sdc().K, alt = 0, old = false) {
  const m00 = maskC;
  if (mode === 'sd' && rm.ok && !rm.ready) rmDownload();
  const useRm = mode === 'sd' && rm.ready && sdc().rm && aiNative && !old;
  if (!useRm && (mode === 'sd' || mode === 'sdnew') && !(gen.ok && gen.ready)) { if (mode === 'sdnew' || !rm.ok) genDownload(); mode = 'auto'; } // đang tải AI xóa vật mới thì không tải thêm mô hình cũ
  if (!aiNative) mode = 'patch';
  if (mode === 'sd' || mode === 'sdnew') {
    const out = mkC(cw, ch); out.getContext('2d').drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch);
    const C = sdc(); let up = 1;
    if (useRm) try {
      const smart = !!m00.__smart; maskC = smart ? growMask(maskC, 1, Math.max(cw, ch) * C.sgrow) : growMask(maskC, C.rgrow); // mặt nạ AI đã ôm sát vật → chỉ nới vài điểm ảnh
      const org = mkC(cw, ch); org.getContext('2d').drawImage(out, 0, 0);
      const lay = async () => { const o = await aiFill(x, full, X0, Y0, cw, ch, maskC, 'lama', 0), c = mkC(cw, ch), g = c.getContext('2d'); g.drawImage(org, 0, 0); g.drawImage(o.bmp, 0, 0); return c; };
      // phương án 1: cách tốt nhất. Các lần ↻ sau dùng cách nhìn khác nhau để ra kết quả thật sự khác, không chỉ đổi số ngẫu nhiên
      const how = [{}, { lay: true }, { ctx: 4 }, { ctx: 1.7 }, { lay: true, ctx: 1.7 }][alt % 5], m0 = maskC, sh = C.rshadow ? 7 : 0;
      const go = async (w, sd) => { const p = mkC(cw, ch); p.getContext('2d').drawImage(org, 0, 0); const o = { init: w.lay || C.rinit ? await lay() : null, ctx: w.ctx, shadow: sh, who: x.ai?.matte || x.ai?.seg }; const u = await rmFill(p, full, X0, Y0, cw, ch, m0, sd, o); return { p, u, m: o.ext || m0, g: ghostOf(p, org, m0) }; };
      let r = await go(how, seed);
      if (!alt && C.rretry && !looseMask(m00) && r.g.part < .3 && r.g.g > .75 && how.lay !== true) { const q = await go({ lay: true }, seed + 7); window.__tm?.push(['rm-lai', r.g.part]); if (q.g.part > r.g.part * 1.5) r = q; } // AI giữ nguyên gần hết vùng chọn = chưa xóa → lót nền trước rồi vẽ lại
      // AI chép lại y vật cũ (còn mảng nguyên vẹn, hoặc nét vẽ ra trùng với nét của vật cũ) → lót nền sạch trước rồi vẽ lại, giữ bản ít bóng nhất
      if (smart && !alt && how.lay !== true) { const sc = q => { leftMask(q.p, org, m00); const [t, a] = window.__leftN || [0, 1]; return Math.max(q.g.g * q.g.k, t / Math.max(1, a)) + (q.g.k > .68 ? .1 : 0); }; let b = sc(r); window.__tm?.push(['bong=' + b.toFixed(2), 0]);
        for (const [k, w] of [{ lay: true }, { lay: true, ctx: 4 }].entries()) { if (b < C.ghost) break; const q = await go(w, seed + 7 + k), v = sc(q); window.__tm?.push(['lai=' + v.toFixed(2), 0]); if (v < b - .03) { r = q; b = v; } } }
      if (smart && m00.__body?.length) { // AI vẽ lại khuôn mặt, cánh tay của người vừa xóa → dọn riêng phần đó trên nền sạch
        const bl = bodyLeft(r.p, org, m00); if (bl.some(b => b.l > .22 && b.t > .42)) { const Q = 256, c = mkC(Q, Q), cg = c.getContext('2d'), id = cg.createImageData(Q, Q); for (const b of bl) if (b.l > .05 && b.t > .3) for (let i = 0; i < Q * Q; i++) if (b.u[i]) id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = id.data[i * 4 + 3] = 255; cg.putImageData(id, 0, 0);
          const q = mkC(cw, ch), qg = q.getContext('2d', { willReadFrequently: true }), R = Math.max(cw, ch) * C.sdil; qg.imageSmoothingQuality = 'high'; for (let i = 0; i < 20; i++) qg.drawImage(c, Math.cos(i * .31416) * R, Math.sin(i * .31416) * R, cw, ch); qg.drawImage(c, 0, 0, cw, ch); qg.globalCompositeOperation = 'destination-in'; qg.drawImage(m0, 0, 0); qg.globalCompositeOperation = 'source-over';
          const f2 = mkC(full.width, full.height), fg = f2.getContext('2d'); fg.drawImage(full, 0, 0); fg.drawImage(r.p, X0, Y0); const la = await aiFill(x, f2, X0, Y0, cw, ch, q, 'lama', 0), b0 = mkC(cw, ch); b0.getContext('2d').drawImage(r.p, 0, 0); b0.getContext('2d').drawImage(la.bmp, 0, 0);
          await rmFill(r.p, f2, X0, Y0, cw, ch, q, seed + 53, { init: b0 }); window.__tm?.push(['nguoi ' + bl.filter(b => b.t > .5 && b.l > .05).length + ' con ' + bodyLeft(r.p, org, m00).filter(b => b.l > .22 && b.t > .42).length, 0]); } }
      if (smart && C.sleft) for (let k = 0; k < 2; k++) { // mặt nạ chắc chắn: AI còn chừa lại mẩu nào của vật (dao, đồ đang cầm…) thì dọn riêng mẩu đó trên nền vừa vẽ
        const q = leftMask(r.p, org, m0, m00); if (!q || window.__leftN[0] < window.__leftN[1] * C.leftmin) break; window.__tm?.push(['ls=' + (window.__leftN[0] / window.__leftN[1]).toFixed(3), 0]); const f2 = mkC(full.width, full.height), fg = f2.getContext('2d'); fg.drawImage(full, 0, 0); fg.drawImage(r.p, X0, Y0);
        const la = await aiFill(x, f2, X0, Y0, cw, ch, q, 'lama', 0), b0 = mkC(cw, ch); b0.getContext('2d').drawImage(r.p, 0, 0); b0.getContext('2d').drawImage(la.bmp, 0, 0); if (window.__left) window.__left.push(q); const more = window.__leftN[0] > window.__leftN[1] * .02;
        await rmFill(r.p, f2, X0, Y0, cw, ch, q, seed + 31 + k, { init: b0 }); window.__tm?.push(['sot', k]); if (!more) break; }
      window.__tm?.push(['ls-u=' + r.u.toFixed(1), 0]); if (C.tx && r.u > C.txmin) { const u = await rmTexture(r.p, full, X0, Y0, cw, ch, r.m, seed, r.u, C); if (u) { r.u = u; if (C.rgrain) { const t = mkC(cw, ch), tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(r.p, 0, 0); tg.globalCompositeOperation = 'destination-in'; tg.drawImage(r.m, 0, 0); tg.globalCompositeOperation = 'source-over'; grainMatch(tg, full, X0, Y0, cw, ch, r.m); r.p.getContext('2d').drawImage(t, 0, 0); } } }
      out.getContext('2d').drawImage(r.p, 0, 0); up = r.u; maskC = r.m;
      window.__gh = ghostOf(out, org, maskC);
    } catch (e) { // AI mới gặp lỗi (thiếu bộ nhớ…) → làm bằng cách cũ, không để anh mất công tô lại
      if (/đã hủy/.test(e.message)) throw e; console.warn('AI xóa vật:', e.message); if (++rm.fail >= 2) rm.ready = false;
      return aiFill(x, full, X0, Y0, cw, ch, m00, gen.ready ? 'sd' : 'auto', seed, K, 0, true);
    }
    else if (mode === 'sd') { // NHÁP NHANH nhiều bản trên cùng nền LaMa đã xóa vật → AI tự so các bản với nhau → chỉ làm kỹ bản đẹp nhất
      const nb = Math.max(1, K), B = maskC.__base?.full === full ? maskC.__base : maskC.__base = { full };
      const ini = await (B.p ||= aiFill(x, full, X0, Y0, cw, ch, maskC, 'lama', 0).then(o => { const c = mkC(cw, ch), g = c.getContext('2d'); g.drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch); g.drawImage(o.bmp, 0, 0); return c; }).catch(e => { delete B.p; throw e; }));
      if (C.thin && longMask(maskC, C)) { // vật cao mảnh (cột, cây, dây): vẽ từng đoạn ở gần cỡ thật trên nền nháp sạch
        out.getContext('2d').drawImage(ini, 0, 0); await refineTiles(out, full, X0, Y0, cw, ch, maskC, seed, { ...C, ...C.thin }); up = 99; window.__drafts?.push({ o: out, s: 0, ini });
      } else {
      const D = [];
      for (let i = 0; i < nb; i++) {
        if (nb > 1) status(`AI đang phác thảo ${i + 1}/${nb}…`);
        const o = mkC(cw, ch); o.getContext('2d').drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch);
        up = await sdFill(o, full, X0, Y0, cw, ch, maskC, seed + i * 101, C.strength, ini, { steps: C.dsteps }) || 1; D.push({ o });
      }
      if (nb > 1) { const od = oddScores(D.map(d => d.o), maskC); D.forEach((d, i) => { d.s = od[i] + .3 * scoreVar(full, { X0, Y0, cw, ch, m: maskC }, d.o).score; }); D.sort((p, q) => p.s - q.s); }
      if (nb > 2 && C.heal) { if (window.__drafts) { const c = mkC(cw, ch); c.getContext('2d').drawImage(D[0].o, 0, 0); window.__pre = c; } window.__heal = healOdd(D, maskC, cw, ch, C.heal); }
      window.__drafts?.push(...D.map(d => ({ ...d, ini }))); out.getContext('2d').drawImage(D[0].o, 0, 0); }
    } else await sdFill(out, full, X0, Y0, cw, ch, maskC, seed, 1, null, { kind: '', guidance: 7 });
    if (mode === 'sd' && C.tile) await refineTiles(out, full, X0, Y0, cw, ch, maskC, seed, C);
    status(''); if (mode === 'sd' && C.dg && !useRm) deghost(out, full, X0, Y0, cw, ch, maskC);
    // vùng nhỏ: AI đã vẽ gần đúng độ nét thật → đắp thêm chỉ làm gãy gân, mép; vùng lớn bị phóng to nhiều → cần đắp vân thật
    const kd = useRm && (window.__rough = roughOf(full, X0, Y0, cw, ch, maskC)) < C.rrough ? 0 : Math.min(1, (up - C.dlo) / (C.dhi - C.dlo)); // AI mới vẽ nền mịn đã đúng hạt; chỉ nền thô (cỏ, mái, đất) mới cần đắp vân
    if (mode === 'sd' && C.det && kd > 0) { const o2 = mkC(cw, ch); o2.getContext('2d').drawImage(out, 0, 0); await detailFill(o2, full, X0, Y0, cw, ch, maskC); const g = out.getContext('2d'); g.globalAlpha = kd; g.drawImage(o2, 0, 0); g.globalAlpha = 1; }
    window.__up = up;
    const patch = mkC(cw, ch), ptg = patch.getContext('2d'); ptg.drawImage(out, 0, 0); ptg.globalCompositeOperation = 'destination-in'; ptg.drawImage(soft(maskC, 0, 0, cw, ch, cw, ch, Math.max(1.5, cw / 500)), 0, 0);
    return { t: 'patch', x0: X0 / full.width, y0: Y0 / full.height, x1: (X0 + cw) / full.width, y1: (Y0 + ch) / full.height, bmp: patch };
  }
  const out = mkC(cw, ch), og = out.getContext('2d', { willReadFrequently: true }); og.drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch);
  if (mode !== 'patch') {
  // LaMa nhìn MỘT khung vuông đặt giữa vùng cần xóa (≈1,8 lần vật, lấy cả ảnh ngoài khung cắt làm bối cảnh).
  // Không chia ô: chia ô làm vùng xóa chạm mép ô → AI vẽ ra mảng xám lấm tấm + đường nối, rồi màu xám đó lan sang bước tạo sinh (mờ đục).
  const mk = maskC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data; let a = cw, b = ch, c = -1, d = -1;
  for (let y = 0; y < ch; y += 2) for (let xx = 0; xx < cw; xx += 2) if (mk[(y * cw + xx) * 4] > 20) { if (xx < a) a = xx; if (xx > c) c = xx; if (y < b) b = y; if (y > d) d = y; }
  if (c >= 0) {
    const FW = full.width, FH = full.height, Lm = Math.max(c - a, d - b) + 3, S = Math.min(Math.max(FW, FH), Math.max(Math.round(Lm * 1.8), Math.round(Math.min(Lm * sdc().lctx, 1024)), 384));
    const cx = X0 + (a + c) / 2, cy = Y0 + (b + d) / 2, SX = Math.round(Math.min(Math.max(0, cx - S / 2), Math.max(0, FW - S))), SY = Math.round(Math.min(Math.max(0, cy - S / 2), Math.max(0, FH - S)));
    const sw = Math.min(S, FW), sh = Math.min(S, FH), kx = 512 / sw, ky = 512 / sh, dx = (X0 - SX) * kx, dy = (Y0 - SY) * ky, dw = cw * kx, dh = ch * ky;
    // mặt nạ 512 (nới rộng nhẹ để AI lấy cả viền vật)
    const m5 = mkC(512, 512), mg = m5.getContext('2d', { willReadFrequently: true }); mg.fillStyle = '#000'; mg.fillRect(0, 0, 512, 512); mg.filter = 'blur(2px)'; mg.drawImage(maskC, dx, dy, dw, dh);
    const md = mg.getImageData(0, 0, 512, 512).data, mask = new Uint8Array(512 * 512); let any = 0;
    for (let i = 0; i < mask.length; i++) if (md[i * 4] > 12) { mask[i] = 255; any++; }
    if (any) {
      const s5 = mkC(512, 512), sg = s5.getContext('2d', { willReadFrequently: true }); sg.imageSmoothingQuality = 'high'; sg.drawImage(full, SX, SY, sw, sh, 0, 0, 512, 512); sg.drawImage(out, dx, dy, dw, dh);
      const tL = performance.now(), res = await window.native.inpaint(sg.getImageData(0, 0, 512, 512).data, mask);
      window.__tm?.push(['lama', performance.now() - tL]);
      const r5 = mkC(512, 512); r5.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(res.buffer || res), 512, 512), 0, 0);
      // chỉ dán phần trong mặt nạ (làm mềm viền) lên ảnh
      const piece = mkC(cw, ch), pg = piece.getContext('2d'); pg.imageSmoothingQuality = 'high'; pg.drawImage(r5, SX - X0, SY - Y0, sw, sh);
      pg.globalCompositeOperation = 'destination-in'; pg.drawImage(soft(maskC, 0, 0, cw, ch, cw, ch, Math.max(1, Math.max(cw, ch) / 700)), 0, 0);
      og.drawImage(piece, 0, 0);
    }
  }
  }
  if (mode !== 'lama') await texFill(out, full, X0, Y0, cw, ch, maskC, mode === 'auto');
  deghost(out, full, X0, Y0, cw, ch, maskC);
  // bản vá = phần đã vẽ lại, chỉ giữ trong mặt nạ
  const patch = mkC(cw, ch), ptg = patch.getContext('2d'); ptg.drawImage(out, 0, 0); ptg.globalCompositeOperation = 'destination-in'; ptg.drawImage(soft(maskC, 0, 0, cw, ch, cw, ch, Math.max(1, cw / 700)), 0, 0);
  return { t: 'patch', x0: X0 / full.width, y0: Y0 / full.height, x1: (X0 + cw) / full.width, y1: (Y0 + ch) / full.height, bmp: patch };
}
// Tô kín phần bên trong nét cọ: vùng không tô nào bị nét cọ (hoặc nét cọ + mép ảnh) bao kín → coi như đã tô.
// m: mặt nạ vùng cắt (X0,Y0,cw,ch) trong ảnh W×H. Làm trên bản thu nhỏ ≤1024 cho nhanh rồi phóng lên.
function fillHoles(m, X0, Y0, cw, ch, W, H) {
  const s = Math.min(1, 1024 / Math.max(cw, ch)), w = Math.max(2, Math.round(cw * s)), h = Math.max(2, Math.round(ch * s));
  const t = mkC(w, h), tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(m, 0, 0, w, h);
  const D = tg.getImageData(0, 0, w, h).data, N = w * h, M = new Uint8Array(N); let ink = 0;
  for (let i = 0; i < N; i++) if (D[i * 4 + 3] > 100 && D[i * 4] > 100) { M[i] = 1; ink++; }
  if (!ink) return null;
  const run = closeEdges => {
    const out = new Uint8Array(N), Q = new Int32Array(N); let qh = 0, qt = 0;
    const seed = i => { if (!M[i] && !out[i]) { out[i] = 1; Q[qt++] = i; } };
    // mép vùng cắt: mép nào trùng mép ảnh thì đoạn giữa hai chỗ nét cọ chạm mép được coi là "tường" (khép kín)
    const sides = [[X0 === 0, h, k => k * w], [X0 + cw >= W, h, k => k * w + w - 1], [Y0 === 0, w, k => k], [Y0 + ch >= H, w, k => (h - 1) * w + k]];
    const iv = sides.map(([img, n, at]) => { if (!closeEdges || !img) return null; let a = -1, b = -1; for (let k = 0; k < n; k++) if (M[at(k)]) { if (a < 0) a = k; b = k; } return a < 0 ? null : [a, b]; });
    // hai mép kề nhau cùng có nét cọ chạm → kéo "tường" tới góc chung
    if (iv[0] && iv[2]) { iv[0][0] = 0; iv[2][0] = 0; } if (iv[1] && iv[2]) { iv[1][0] = 0; iv[2][1] = w - 1; }
    if (iv[0] && iv[3]) { iv[0][1] = h - 1; iv[3][0] = 0; } if (iv[1] && iv[3]) { iv[1][1] = h - 1; iv[3][1] = w - 1; }
    sides.forEach(([, n, at], j) => { for (let k = 0; k < n; k++) if (!iv[j] || k < iv[j][0] || k > iv[j][1]) seed(at(k)); });
    while (qh < qt) { const i = Q[qh++], x = i % w, y = (i / w) | 0; if (x > 0) seed(i - 1); if (x < w - 1) seed(i + 1); if (y > 0) seed(i - w); if (y < h - 1) seed(i + w); }
    let n = 0; for (let i = 0; i < N; i++) if (!M[i] && !out[i]) n++; return { out, n };
  };
  let r = run(true);
  // khép theo mép ảnh mà phần tô thêm quá lớn (hơn 55% vùng cắt và gấp 6 lần nét cọ) → có lẽ không phải ý anh, chỉ lấp lỗ kín hẳn
  if (r.n > N * .55 && r.n > ink * 6) r = run(false);
  if (!r.n) return null;
  const hc = mkC(w, h), hg = hc.getContext('2d'), id = hg.createImageData(w, h);
  for (let i = 0; i < N; i++) if (!M[i] && !r.out[i]) { const o = i * 4; id.data[o] = id.data[o + 1] = id.data[o + 2] = id.data[o + 3] = 255; }
  hg.putImageData(id, 0, 0);
  const g = m.getContext('2d'); g.save(); g.filter = `blur(${(1.5 / s).toFixed(1)}px)`; g.drawImage(hc, 0, 0, cw, ch); g.filter = 'none'; g.drawImage(hc, 0, 0, cw, ch); g.restore();
  return hc;
}
// Hủy Generative Fill đang chạy: bỏ kết quả, dừng AI tạo sinh ngay
let genTok = 0;
function genCancel() {
  if (!aiBusy || !lastGen) return false;
  genTok++; aiBusy = false; lastErase = null; if (gselBusy) { const G = gselBusy; gselBusy = null; if (G.x === im() && !G.x.gsel) G.x.gsel = G.g; } status(''); glOps(im()).forEach(o => o.gl.pending = 0); glUI(); window.native?.genCancel?.(); fillBtns(); req(); toast('Đã hủy Generative Fill'); return true;
}
function fillBtns() { const b = $('gencancel'); if (b) b.hidden = !(aiBusy && lastGen); gtaskUI(); }
// Tô cọ lẹm mất một mẩu của vật → AI nhận ra vật dưới nét cọ và nới vùng xóa cho trọn vật (chỉ khi phần lớn vật đã được tô)
async function wholeObj(x, st, m, X0, Y0, cw, ch, W, H) {
  const g = m.getContext('2d', { willReadFrequently: true }), s = Math.min(1, 384 / Math.max(cw, ch)), w = Math.round(cw * s), h = Math.round(ch * s), rd = c => { const t = mkC(w, h), q = t.getContext('2d', { willReadFrequently: true }); q.drawImage(c, 0, 0, w, h); const d = q.getImageData(0, 0, w, h).data; return Uint8Array.from({ length: w * h }, (_, i) => d[i * 4 + 3] > 100 ? 1 : 0); };
  const B = rd(m), P = []; let nb = 0; for (let i = 0; i < B.length; i++) nb += B[i]; if (nb < 40) return 0;
  // vài điểm nằm sâu trong vùng tô, rải đều → mỗi điểm hỏi AI một vật
  const D = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const i = y * w + q; D[i] = B[i] ? Math.min(y ? D[i - w] : 0, q ? D[i - 1] : 0) + 1 : 0; } for (let y = h - 1; y >= 0; y--) for (let q = w - 1; q >= 0; q--) { const i = y * w + q; if (B[i]) D[i] = Math.min(D[i], (y < h - 1 ? D[i + w] : 0) + 1, (q < w - 1 ? D[i + 1] : 0) + 1); }
  const E = D.slice(); for (let k = 0; k < 5; k++) { let b = 0; for (let i = 1; i < E.length; i++) if (E[i] > E[b]) b = i; if (E[b] < 3) break; const px = b % w, py = b / w | 0, R = Math.max(6, D[b] * 1.1); P.push([px, py]); for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) if (Math.hypot(q - px, y - py) < R) E[y * w + q] = 0; }
  let add = 0; for (const [px, py] of P) {
    const pt = [(X0 + px / s) / W, (Y0 + py / s) / H], r = await samSweep(x, [pt], 6); if (!r?.prob || r.iou < .7) continue;
    const o = mkC(r.w, r.h), og = o.getContext('2d'), id = og.createImageData(r.w, r.h); let tot = 0; for (let i = 0; i < r.prob.length; i++) if (r.prob[i] >= .5) { tot++; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = id.data[i * 4 + 3] = 255; } og.putImageData(id, 0, 0);
    const c = mkC(cw, ch), cg = c.getContext('2d'); cg.imageSmoothingQuality = 'high'; cg.drawImage(o, -X0, -Y0, W, H); const M = rd(c); let a = 0, n = 0; for (let i = 0; i < M.length; i++) if (M[i]) { n++; a += B[i]; }
    const all = tot * (W / r.w) * (H / r.h) * s * s, inside = a / Math.max(1, all); if (inside > .6 && inside < .995) { g.drawImage(c, 0, 0); add++; }
  }
  return window.__whole = add;
}
// Hiểu vùng tô: cọ to thường trùm cả người lẫn đồ xung quanh. AI tách từng vật dưới vùng tô rồi quyết định:
//  · vật chính nằm trọn trong vùng tô + mọi thứ dính liền với nó (nón, túi, đồ đang cầm) → xóa trọn
//  · vật chỉ bị cọ quẹt trúng một phần (bàn, tủ kính, người đứng cạnh) → giữ nguyên điểm ảnh gốc
// Trả về mặt nạ mới, hoặc null khi không chắc (xóa vết bẩn trên tường, xóa một phần vật…) → dùng đúng vùng đã tô.
// Sợi tóc bay quanh đầu: quá mảnh nên AI chọn vùng bỏ sót. Trong phần đã tô, ngay cạnh vật → tìm nét mảnh sẫm hơn nền và xóa theo
function strands(out, m, img, kept) {
  const N = 1024, n = N * N, rd = o => { const t = mkC(N, N), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(o, 0, 0, N, N); return g.getImageData(0, 0, N, N).data; }, I = rd(img), A = rd(out), B = rd(m), L = new Float32Array(n), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = .3 * I[i * 4] + .59 * I[i * 4 + 1] + .11 * I[i * 4 + 2]; o[i] = A[i * 4 + 3] > 127 ? 1 : 0; }
  const near = blurF(o, N, N, 34), b = blurF(L, N, N, 5), on = new Uint8Array(n); let ring = 0, k = 0;
  for (let i = 0; i < n; i++) { if (o[i] || B[i * 4 + 3] < 128 || near[i] < .015) continue; const q = ((i / N | 0) >> 2) * 256 + ((i % N) >> 2); if (kept.some(s => s.L[q] > -2 && s.k > 200)) continue; ring++; if (b[i] - L[i] > 7) { on[i] = 1; k++; } }
  window.__str = [k, ring]; if (!k || k > ring * .1) return; // nền vốn nhiều vân (cỏ, gạch) thì không đoán được đâu là tóc
  const plain = k < ring * .025, nr = blurF(o, N, N, 4); // nền không trơn (lá cây…): chỉ nhận sợi mọc ra từ chính vật đang xóa
  const seen = new Uint8Array(n), c = mkC(N, N), g = c.getContext('2d'), id = g.createImageData(N, N); for (let i = 0; i < n; i++) if (on[i] && !seen[i]) { const q = [i]; seen[i] = 1; for (let p = 0; p < q.length; p++) { const x = q[p] % N, y = q[p] / N | 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const X = x + u, Y = y + v, t = Y * N + X; if (X >= 0 && Y >= 0 && X < N && Y < N && on[t] && !seen[t]) { seen[t] = 1; q.push(t); } } } if (q.length > 7 && (plain || q.some(t => near[t] > .3 || o[t] || nr[t] > .02))) for (const t of q) id.data[t * 4] = id.data[t * 4 + 1] = id.data[t * 4 + 2] = id.data[t * 4 + 3] = 255; }
  g.putImageData(id, 0, 0); const h = out.getContext('2d'), R = Math.max(1.5, out.width / N * 3), S2 = out.height / N * 3; for (let i = 0; i < 12; i++) h.drawImage(c, Math.cos(i * .5236) * R, Math.sin(i * .5236) * S2, out.width, out.height);
}
// Vật được giữ nằm sát người bị xóa (mũ, bảng hình): dò đúng đường mép giữa hai bên theo màu, phần của vật thì giữ nguyên điểm ảnh gốc, không cho AI nào vẽ lại
// keep, rm: bản đồ 256×256 (1 = chắc chắn). Hai bên cùng "loang" vào dải chưa rõ, đi qua chỗ đổi màu mạnh thì tốn công → gặp nhau đúng ở mép vật
function trueEdge(full, X0, Y0, cw, ch, keep, rmv) {
  const Q = 256, s = Math.min(1, 1024 / Math.max(cw, ch)), w = Math.round(cw * s), h = Math.round(ch * s), n = w * h, t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(full, X0, Y0, cw, ch, 0, 0, w, h); const D = g.getImageData(0, 0, w, h).data;
  const E0 = erodeB(keep, Q, Q, 2), E1 = erodeB(rmv, Q, Q, 2), L = new Uint8Array(n), dist = new Uint16Array(n).fill(65535), B = Array.from({ length: 4096 }, () => []); let any = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = Math.min(Q - 1, y * Q / h | 0) * Q + Math.min(Q - 1, x * Q / w | 0), i = y * w + x; if (E0[j]) { L[i] = 1; any++; } else if (E1[j]) L[i] = 2; if (L[i]) dist[i] = 0; }
  if (any < 50) return null; const near = blurF(Float32Array.from(rmv), Q, Q, 5); for (let i = 0; i < n; i++) if (L[i]) B[0].push(i);
  for (let d = 0; d < 4096; d++) for (let p = 0; p < B[d].length; p++) { const i = B[d][p]; if (dist[i] !== d) continue; const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n) { const c = d + 1 + Math.max(Math.abs(D[i * 4] - D[j * 4]), Math.abs(D[i * 4 + 1] - D[j * 4 + 1]), Math.abs(D[i * 4 + 2] - D[j * 4 + 2])) * 2; if (c < dist[j] && c < 4096) { dist[j] = c; L[j] = L[i]; B[c].push(j); } } }
  const K = new Uint8Array(n); let c = 0; for (let i = 0; i < n; i++) if (L[i] === 1) { const j = Math.min(Q - 1, (i / w | 0) * Q / h | 0) * Q + Math.min(Q - 1, (i % w) * Q / w | 0); if (near[j] > .005) { K[i] = 1; c++; } } if (c < 40) return null;
  // chỉ giữ chỗ có màu giống hẳn vật được giữ hơn là giống người bị xóa (sợi tóc, quầng sáng của người bị xóa thì không giữ)
  { const W = [0, 1].map(z => Float32Array.from({ length: n }, (_, i) => { const j = Math.min(Q - 1, (i / w | 0) * Q / h | 0) * Q + Math.min(Q - 1, (i % w) * Q / w | 0); return (z ? E1 : E0)[j] ? 1 : 0; })), B2 = W.map(v => blurF(v, w, h, 9)), C2 = W.map((v, z) => [0, 1, 2].map(k => blurF(v.map((x, i) => x * D[i * 4 + k]), w, h, 9))), ok = new Uint8Array(n), df = (z, i) => B2[z][i] < .004 ? 999 : Math.max(...[0, 1, 2].map(k => Math.abs(D[i * 4 + k] - C2[z][k][i] / B2[z][i])));
    for (let i = 0; i < n; i++) if (K[i]) { const a = df(0, i), b = df(1, i); if (a < 999 && (b === 999 ? !!W[0][i] : a < b * .3 && a < 45)) ok[i] = 1; } const cl = erodeB(Uint8Array.from(erodeB(Uint8Array.from(ok, x => 1 - x), w, h, 4), x => 1 - x), w, h, 4); /* lấp nét kẻ mảnh trên mũ, bảng */ c = 0; for (let i = 0; i < n; i++) { K[i] = K[i] && cl[i] ? 1 : 0; c += K[i]; } if (c < 40) return null; }
  const e = openB(erodeB(K, w, h, 2), w, h, 2), k = blurF(e, w, h, 1), o = mkC(w, h), og = o.getContext('2d'), id = og.createImageData(w, h); for (let i = 0; i < n; i++) id.data[i * 4 + 3] = Math.min(1, k[i] * 1.15) * 255; og.putImageData(id, 0, 0);
  const u = mkC(cw, ch), ug = u.getContext('2d'); ug.imageSmoothingQuality = 'high'; ug.drawImage(o, 0, 0, cw, ch); return u;
}
const cutKeep = (b, m) => { if (m?.__keep && b) { const g = b.getContext('2d'); g.save(); g.globalCompositeOperation = 'destination-out'; g.drawImage(m.__keep, 0, 0); g.restore(); } return b; };
async function smartMask(full, X0, Y0, cw, ch, m, who, faces) {
  if (!samOK()) return null; const t0 = performance.now(), Q = 256, n = Q * Q;
  const bc = mkC(Q, Q), bg = bc.getContext('2d', { willReadFrequently: true }); bg.drawImage(m, 0, 0, Q, Q); const bd = bg.getImageData(0, 0, Q, Q).data, BM = new Uint8Array(n); let nb = 0; for (let i = 0; i < n; i++) nb += BM[i] = bd[i * 4 + 3] > 127 ? 1 : 0;
  if (nb < 250) return null;
  const c = mkC(1024, 1024), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(full, X0, Y0, cw, ch, 0, 0, 1024, 1024);
  const key = 'sm' + Date.now().toString(36); await window.native.samEncode(key, g.getImageData(0, 0, 1024, 1024).data);
  const cov = new Uint8Array(n), S = [];
  for (const st of [28, 14, 8]) for (let y = st >> 1; y < Q; y += st) for (let q = st >> 1; q < Q; q += st) {
    const i = y * Q + q; if (!BM[i] || cov[i] || S.length > 90) continue; cov[i] = 1;
    const r = await window.native.samDecode(key, [[(q + .5) / Q, (y + .5) / Q, 1]], null, false); if (r.iou < .7) continue;
    const L = r.logits; let k = 0, a = 0; for (let j = 0; j < n; j++) if (L[j] > 0) { k++; a += BM[j]; cov[j] = 1; } if (k > 12) S.push({ L, k, f: a / k, x: q, y });
  }
  let pd = null; if (who) { const pc = mkC(Q, Q), pg = pc.getContext('2d', { willReadFrequently: true }), kx = who.width / full.width, ky = who.height / full.height; pg.drawImage(who, X0 * kx, Y0 * ky, cw * kx, ch * ky, 0, 0, Q, Q); pd = pg.getImageData(0, 0, Q, Q).data; }
  const pf = s => { let a = 0; if (pd) for (let j = 0; j < n; j++) if (s.L[j] > 0) a += pd[j * 4] > 128 ? 1 : 0; return a / s.k; }, cx = s => { let a = 0; for (let j = 0; j < n; j++) if (s.L[j] > 0) a += j % Q; return a / s.k; }, cy = s => { let a = 0; for (let j = 0; j < n; j++) if (s.L[j] > 0) a += j / Q | 0; return a / s.k; };
  // các khuôn mặt trong khung: tâm, cằm, chiều cao → biết tóc / mũ nào là của ai
  const heads = (faces || []).map(f => { const P = i => [(f[i].x * full.width - X0) / cw * Q, (f[i].y * full.height - Y0) / ch * Q], c = P(4), t = P(10), b = P(152); return { c, chin: b[1], h: Math.hypot(t[0] - b[0], t[1] - b[1]) }; });
  const inFace = (f, hit) => { let a = 0, k = 0; for (let y = Math.max(0, Math.ceil(f.c[1] - f.h * .35)); y < Math.min(Q, f.c[1] + f.h * .35); y++) for (let q = Math.max(0, Math.ceil(f.c[0] - f.h * .25)); q < Math.min(Q, f.c[0] + f.h * .25); q++) { k++; if (hit(y * Q + q)) a++; } return k < 9 ? -1 : a / k; };
  const atHead = (f, s, d) => s.k < f.h * f.h * 1.6 && cy(s) < f.chin && Math.hypot(cx(s) - f.c[0], cy(s) - f.c[1]) < f.h * d;
  // một PHẦN của vật lớn hơn chỉ bị quẹt trúng (búi tóc của người được giữ…) → không xóa riêng phần đó
  for (const s of S) s.part = s.f > .5 && S.some(p => { if (p === s || p.f > .7 || p.k < s.k * 1.3 || p.k > s.k * (p.f < .5 && pf(p) < .3 && pf(s) < .3 ? 400 : 12)) return false; let a = 0; for (let j = 0; j < n; j++) if (s.L[j] > 0 && p.L[j] > 0) a++; return a > s.k * .85; });
  for (const f of heads) { const v = inFace(f, i => BM[i]); if (v >= 0 && v < .4) for (const s of S) if (atHead(f, s, 1.1) && pf(s) > .6) s.part = true; } // tóc của người KHÔNG bị xóa
  // Tóc, mặt, áo là các mảnh riêng: chấm một điểm vào mỗi mảnh rồi hỏi AI "cả người" → biết hai mảnh có cùng một người không
  const same = new Map(), pin = s => { let bx = 0, by = 0, bd = -1; const X = cx(s), Y = cy(s); for (let j = 0; j < n; j++) if (s.L[j] > 2) { const d = -Math.hypot(j % Q - X, (j / Q | 0) - Y); if (bd === -1 || d > bd) { bd = d; bx = j % Q; by = j / Q | 0; } } return [(bx + .5) / Q, (by + .5) / Q, 1]; };
  const share = (s, L) => { let a = 0; for (let j = 0; j < n; j++) if (s.L[j] > 0 && L[j] > 0) a++; return a / s.k; };
  const whole = async (s, t) => { const k = S.indexOf(s) < S.indexOf(t) ? S.indexOf(s) * 99 + S.indexOf(t) : S.indexOf(t) * 99 + S.indexOf(s); if (same.has(k)) return same.get(k); if (same.size > 24) return null;
    const q = await window.native.samDecode(key, [pin(s), pin(t)], null, false); let W = null; if (q.iou > .955 && share(s, q.logits) > .8 && share(t, q.logits) > .8) { let k2 = 0, a = 0; for (let j = 0; j < n; j++) if (q.logits[j] > 0) { k2++; a += BM[j]; } if (k2 < (s.k + t.k) * 1.6) W = { L: q.logits, k: k2, f: a / k2 }; }
    (window.__whole ||= []).push([S.indexOf(s), S.indexOf(t), +q.iou.toFixed(2), W && +W.f.toFixed(2)]); same.set(k, W); return W; };
  const beside = (s, t) => { let a = 0; for (let y = 3; y < Q - 3; y++) for (let q = 3; q < Q - 3; q++) if (s.L[y * Q + q] > 0 && (t.L[y * Q + q + 3] > 0 || t.L[y * Q + q - 3] > 0 || t.L[(y + 3) * Q + q] > 0 || t.L[(y - 3) * Q + q] > 0) && ++a > 14) return true; return false; };
  window.__whole = [];
  // cọ trùm mái tóc nhưng phần lớn người đó nằm ngoài vùng tô → người đó được giữ, không xóa riêng mái tóc
  if (who) for (const s of S) if (!s.part && s.f > .6 && s.k > nb * .06 && s.k < nb * .55 && pf(s) > .6) {
    let mx = -1; for (const t of S) if (t !== s && t.k > 250 && pf(t) > .6 && share(s, t.L) < .5 && share(t, s.L) < .5 && beside(s, t)) { const w = await whole(s, t); if (w) mx = Math.max(mx, w.f); } if (mx >= 0 && mx < .6) { s.part = true; for (const t of S) if (t !== s && t.k < s.k * 1.2 && share(t, s.L) > .85) t.part = true; } }
  // khoanh cả NHÓM người: người nào nằm trọn trong vùng khoanh (theo bản đồ tách người) thì phải xóa trọn người đó
  let G = null, ng = 0, seenP = 0; if (pd) { const H = Uint8Array.from({ length: n }, (_, j) => pd[j * 4] > 128 && pd[j * 4 + 3] > 128 ? 1 : 0), seen = new Uint8Array(n), g = new Uint8Array(n); let part = 0;
    // khung cắt hơi hụt (mất vai, mất tay) mà phần lớn người đó nằm trong → vẫn là muốn xóa trọn người. Có khuôn mặt nào của cụm người đó nằm ngoài khung thì thôi
    const whole1 = q => { const s = new Set(q), on = f => s.has(Math.round(f.c[1]) * Q + Math.round(f.c[0])); return heads.some(on) && !heads.some(f => { const i = Math.round(f.c[1]) * Q + Math.round(f.c[0]); return s.has(i) && inFace(f, j => BM[j]) < .6; }); };
    for (let s = 0; s < n; s++) if (H[s] && !seen[s]) { const q = [s]; seen[s] = 1; let a = 0; for (let p = 0; p < q.length; p++) { const i = q[p], x = i % Q; a += BM[i]; for (const j of [x ? i - 1 : -1, x < Q - 1 ? i + 1 : -1, i - Q, i + Q]) if (j >= 0 && j < n && H[j] && !seen[j]) { seen[j] = 1; q.push(j); } } if (q.length < 60 || !a) continue; seenP += a; if (a > q.length * .85 || (a > q.length * .6 && q.length > nb * .15 && whole1(q))) { ng += q.length; for (const i of q) g[i] = 1; } else part += a; }
    if (ng > nb * .08 && part < ng * .25) G = g;
    // người quay lưng: bản đồ người hay sai (chỉ thấy cái mũ, hoặc tưởng mái nhà là người). Có vật to nằm trọn trong khung mà bản đồ không coi là người, hoặc không thấy mặt ai mà vùng "người" tràn khắp → không tin
    if (G && (S.some(s => !s.part && s.f > .85 && s.k > nb * .1 && pf(s) < .3) || (!heads.some(f => inFace(f, j => G[j]) > .5) && ng > nb * .5))) G = null; }
  const people = () => { // mặt nạ = người theo bản đồ + mảnh AI nhìn rõ dính liền (tóc, ba lô, giày…)
    const F = new Float32Array(n).fill(-8), g2 = blurF(Float32Array.from(G), Q, Q, 1.5); for (let j = 0; j < n; j++) if (g2[j] > .12) F[j] = Math.max(2, 0); const use = S.filter(s => s.f > .6 && s.k < ng * 1.3 && (() => { let a = 0; for (let j = 0; j < n; j++) if (s.L[j] > 0) a += G[j]; return a > s.k * .55; })()); for (const s of use) for (let j = 0; j < n; j++) if (s.L[j] > 0) F[j] = Math.max(F[j], s.L[j]); return { F, use }; };
  // vật to nhất tràn nhiều ra ngoài vùng khoanh (mái nhà, bức tường) mà bên trong có nhiều vật nằm trọn → người dùng muốn xóa các vật đó, không phải bức tường
  const spill = () => { const M = S.filter(s => !s.part && s.f >= .6).sort((a, b) => b.k - a.k)[0]; if (!M || M.f > .8 || M.k * (1 - M.f) < nb * .05) return false; let a = 0; for (let j = 0; j < n; j++) if (BM[j] && M.L[j] <= 0 && S.some(s => s.f > .9 && s.L[j] > 0)) a++; return a > nb * .12; };
  // khoanh một lúc nhiều vật đứng rời nhau
  const many = () => { const L = S.filter(s => !s.part && s.f > .9 && s.k > nb * .02).map(cx).sort((a, b) => a - b); return L.length > 3 && L.some((v, i) => i && v - L[i - 1] > 22); };
  const big = S.filter(s => !s.part && s.f > .9).sort((a, b) => b.k - a.k)[0], blind = !G && !heads.length, sp = spill() || (blind && many()), T = big && (big.k > nb * .12 || sp) ? .88 : .6, inn = S.filter(s => !s.part && s.f >= T).sort((a, b) => b.k - a.k); if (!inn.length && !G) return null;
  // gom vật chính: bắt đầu từ vật lớn nhất, nhận thêm vật chạm vào nó, hoặc vật lớn đáng kể
  const near = new Uint8Array(n), grow = s => { for (let y = 2; y < Q - 2; y++) for (let q = 2; q < Q - 2; q++) if (s.L[y * Q + q] > 0) for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) near[(y + v) * Q + q + u] = 1; };
  if (!sp) for (const s of S) if (!s.part && !inn.includes(s) && s.f > .78 && s.k > nb * .15 && s.k * (1 - s.f) < nb * .08) inn.push(s); // vật to chỉ thò ra ngoài khung một chút (vai áo…)
  inn.sort((a, b) => b.k - a.k);
  const held = s => !blind && S.some(p => p !== s && !inn.includes(p) && p.f < .7 && p.k > s.k * 1.3 && share(s, p.L) > .8); // chi tiết nằm gọn trong một vật được giữ (lưỡi, mắt của bảng hình…)
  if (sp && inn.length > 2) { // mảng tường, mái nhà lộ ra giữa hai người: cùng màu, cùng độ vân với mảng tràn ra ngoài khung → là nền, không xóa
    const pc = mkC(Q, Q), pg = pc.getContext('2d', { willReadFrequently: true }); pg.imageSmoothingQuality = 'high'; pg.drawImage(full, X0, Y0, cw, ch, 0, 0, Q, Q); const C = pg.getImageData(0, 0, Q, Q).data;
    const H = new Map(), key8 = j => (C[j * 4] >> 4) * 256 + (C[j * 4 + 1] >> 4) * 16 + (C[j * 4 + 2] >> 4); let no = 0; if (blind) { const ob = erodeB(Uint8Array.from(BM, x => 1 - x), Q, Q, 3); for (let j = 0; j < n; j++) if (ob[j]) { no++; const k = key8(j); H.set(k, (H.get(k) || 0) + 1); } }
    const outside = s => { if (no < 2000) return 0; let a = 0; for (let j = 0; j < n; j++) if (s.L[j] > 0) { if ((H.get(key8(j)) || 0) > no * .004) a++; } return a / s.k; }; // bao nhiêu phần của mảnh có màu y như cảnh ngoài khung
    const st = s => { const m = [0, 0, 0]; let q = 0, k = 0; for (let j = 0; j < n; j++) if (s.L[j] > 0) { k++; for (let c = 0; c < 3; c++) m[c] += C[j * 4 + c]; q += C[j * 4 + 1] ** 2; } return { m: m.map(v => v / k), d: Math.sqrt(Math.max(0, q / k - (m[1] / k) ** 2)) }; };
    const bg = S.filter(s => s.f < .85 && s.k * (1 - s.f) > nb * .012 && pf(s) < .5).map(st), keep = inn.filter(s => { const a = st(s), b = bg.reduce((v, x) => Math.min(v, Math.hypot(...a.m.map((c, i) => c - x.m[i])) + Math.abs(a.d - x.d)), 999); return a.m[1] < 34 || (b > 11 && outside(s) < .75); });
    if (keep.length && keep.reduce((v, s) => v + s.k, 0) > nb * .12) { inn.length = 0; inn.push(...keep); }
    // người bị khung cắt dọc: đầu lọt trọn trong khung còn áo, ba lô thì không. Phần lớn người nằm trong khung → xóa cả người, không thì giữ cả cái đầu
    const cut = S.filter(t => !t.part && !inn.includes(t) && t.f > .25 && t.f < .85 && t.k > 250 && t.k < nb * .12), out2 = [], above = (s, t) => { let a = 0; for (let y = 0; y < Q - 18; y++) for (let q = 0; q < Q; q++) if (s.L[y * Q + q] > 0) for (let d = 2; d < 18; d += 3) if (t.L[(y + d) * Q + q] > 0) { a++; break; } return a > 14; }; /* cách nhau một khe nhỏ (khăn quàng) vẫn tính */
    for (const t of cut) { const a = t.k * t.f; for (const s of [...inn]) if (s.k < t.k * 4 && cy(s) < cy(t) + 4 && Math.abs(cx(s) - cx(t)) < 30 && above(s, t)) { const q = await window.native.samDecode(key, [pin(s), pin(t)], null, false), L = q.logits, one = q.iou > .6 && share(s, L) > .75 && share(t, L) > .75; let k2 = 0, a2 = 0; for (let j = 0; j < n; j++) if (L[j] > 0) { k2++; a2 += BM[j]; } if (one && k2 < (s.k + t.k) * 3) out2.push({ s, t, W: { L, k: k2, f: a2 / k2 } }); } }
    for (const o of out2) { if (o.W.f > .55) { if (!inn.includes(o.t)) inn.push(o.t); for (const u of S) if (!inn.includes(u) && !u.part && share(u, o.W.L) > .85) inn.push(u);
      for (const u of cut) if (!inn.includes(u) && u.k < o.W.k) { let e = 0, a = 0; for (let y = 4; y < Q - 4; y++) for (let q = 4; q < Q - 4; q++) { const j = y * Q + q; if (u.L[j] > 0) for (const v of [j - 4, j + 4, j - 4 * Q, j + 4 * Q]) if (u.L[v] <= 0) { e++; if (o.W.L[v] > 0 || inn.some(s => s.L[v] > 0)) a++; } } if (e && a > e * .55) inn.push(u); } /* ba lô, túi nằm lọt trong người */ } else { const i = inn.indexOf(o.s); if (i >= 0) inn.splice(i, 1); } }
    if (blind) for (let r = 0; r < 2; r++) for (const u of S) if (!inn.includes(u) && !u.part && u.f > .5 && u.k > 40 && u.k < nb * .12) { // tay áo, cổ áo, ba lô kẹt giữa các mảnh đang xóa
      let e = 0, a = 0; for (let y = 4; y < Q - 4; y++) for (let q = 4; q < Q - 4; q++) { const j = y * Q + q; if (u.L[j] > 0) for (const v of [j - 4, j + 4, j - 4 * Q, j + 4 * Q]) if (u.L[v] <= 0) { e++; if (inn.some(s => s.L[v] > 0)) a++; } } const dark = st(u).m[1] < 34; if (e && ((a > e * .6 && outside(u) < .75) || (u.k < nb * .01 && a > e * .2 && outside(u) < .5) || (dark && a > e * .22 && inn.filter(s => s.k > 60 && beside(s, u)).length > 1))) inn.push(u); } }
  const rm = [], main = inn[0] || S[0] || { L: new Float32Array(n).fill(-20), k: 1, f: 1, x: 0, y: 0 }; grow(main); const touch = s => { let a = 0; for (let j = 0; j < n; j++) if (s.L[j] > 0) a += near[j]; return a; };
  for (const s of inn) if (s === main || s.k > nb * .04 || (sp && s.k > nb * .006 && !held(s))) { rm.push(s); if (s.k > main.k * .15 && s !== main && touch(s) > 6) grow(s); }
  for (const s of inn) if (!rm.includes(s) && touch(s) > 6 && !(sp && held(s))) rm.push(s);
  // xóa NGƯỜI mà cọ lẹm mất chỏm tóc, mũ…: phần nào thuộc lớp người, dính vào người đang xóa, đã tô kha khá → xóa luôn (kẻo AI vẽ lại nguyên người dưới chiếc mũ)
  if (who) { const my = cy(main);
    if (pf(main) > .6) for (const s of S) if (!rm.includes(s) && !s.part && s.f > .6 && s.k < main.k * 1.2 && (pf(s) > .6 || cy(s) < my) && touch(s) > 12) { rm.push(s); s.add = 1; }
    // mảnh chưa tô (mái tóc, cánh tay…) nhưng AI xác nhận là cùng một người với phần đang xóa → xóa trọn người
    const body = rm.filter(s => pf(s) > .6 && s.f > .75 && s.k > nb * .04).sort((a, b) => b.k - a.k).slice(0, 4);
    for (let i = 0; i < body.length; i++) for (let j = i + 1; j < body.length; j++) { if (!beside(body[i], body[j])) continue; const w = await whole(body[i], body[j]); if (!w || w.f < .6) continue; for (const s of S) if (!rm.includes(s) && !s.part && pf(s) > .6 && share(s, w.L) > .85) { rm.push(s); s.add = 3; } }
    // dò thêm phần thân thể nằm ngay ngoài vùng tô (gấu quần, giày, bàn tay…) mà nét cọ chưa chạm tới
    const nx = blurF(Float32Array.from({ length: n }, (_, j) => rm.some(s => s.L[j] > 0) ? 1 : 0), Q, Q, 7); let ex = 0;
    for (let y = 2; y < Q; y += 4) for (let q = 2; q < Q; q += 4) { const i = y * Q + q; if (cov[i] || BM[i] || nx[i] < .06 || !pd || pd[i * 4] < 128 || ex > 14) continue; cov[i] = 1; ex++;
      const o = await window.native.samDecode(key, [[(q + .5) / Q, (y + .5) / Q, 1]], null, false); if (o.iou < .7) continue; const L = o.logits; let k = 0, a = 0; for (let j = 0; j < n; j++) if (L[j] > 0) { k++; a += BM[j]; cov[j] = 1; } if (k > 12) S.push({ L, k, f: a / k, x: q, y, ex: 1 }); }
    // mảnh người nhỏ bị vây quanh bởi phần đang xóa (hoặc kẹt giữa phần đó và mép ảnh) → không thể là của người khác
    for (let t = 0; t < 2; t++) for (const s of S) if (!rm.includes(s) && !s.part && s.k < main.k * .15 && pf(s) > .5) { let e = 0, a = 0; for (let y = 0; y < Q; y++) for (let q = 0; q < Q; q++) if (s.L[y * Q + q] > 0) for (const [u, v] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) { const X = q + u, Y = y + v; if (X < 0 || Y < 0 || X >= Q || Y >= Q) { continue; } const j = Y * Q + X; if (s.L[j] > 0) continue; e++; if (rm.some(o => o.L[j] > 0)) a++; } if (e && a > e * .5) { rm.push(s); s.add = 4; } }
    // giày, bàn tay… nằm trọn trong vùng khoanh và nối tiếp phần đang xóa
    if (pf(main) > .6) for (let t = 0; t < 2; t++) { for (const s of rm) if (pf(s) > .5) grow(s); for (const s of S) if (!rm.includes(s) && !s.part && s.f > .9 && s.k < main.k * .15 && pf(s) > .5 && touch(s) > 6 && !S.some(p => p !== s && !rm.includes(p) && p.f < .7 && p.k > s.k * 1.3 && share(s, p.L) > .8)) { rm.push(s); s.add = 5; } }
    // áo của người có MẶT nằm trong khung: khung cắt hụt một bên tay vẫn xóa trọn áo, miễn là áo nằm dưới mặt người đó chứ không dưới mặt người khác
    if (pf(main) > .5 || heads.length) for (const s of S) if (!rm.includes(s) && s.f > .5 && s.k > 60 && s.k < nb * .7 && pf(s) > .6) { const X = cx(s), Y = cy(s), D = heads.map(f => ({ f, d: Math.abs(f.c[0] - X), in: inFace(f, i => BM[i]) })).filter(o => o.in >= 0 && o.f.chin < Y + o.f.h * .3 && Y - o.f.chin < o.f.h * 4).sort((a, b) => a.d - b.d); if (D[0] && D[0].in > .85 && D[0].d < D[0].f.h * 1.3 && (!D[1] || D[1].in > .85 || D[1].d > D[0].d * 1.8) && inFace(D[0].f, i => rm.some(q => q.L[i] > 0)) > .6) { rm.push(s); s.add = 6; } }
    // mặt ai đã nằm trong phần xóa thì tóc, mũ, tai quanh mặt đó cũng xóa theo
    for (const f of heads) if (inFace(f, i => rm.some(s => s.L[i] > 0)) > .6) for (const s of S) if (!rm.includes(s) && s.f > .2 && (atHead(f, s, 1.3) || (s.f > .5 && atHead(f, s, 2.2)))) { rm.push(s); s.add = 2; } }
  // đồ người đó đang CẦM (món hàng, túi, điện thoại…) mà nét cọ chưa quét tới: vật nhỏ, viền phần lớn dính vào người đang xóa, không thuộc vật lớn hay người khác → xóa theo, kẻo lơ lửng
  // bàn tay, chiếc giày của chính người bị xóa mà nét cọ không quét tới: mẩu "người" nhỏ dính vào phần đang xóa, không nối với ai khác → xóa theo
  if (pd && !sp && pf(main) > .5) { const U = new Uint8Array(n), L = new Uint8Array(n), kp = j => pd[j * 4] > 128 && pd[j * 4 + 3] > 128 && !U[j]; for (const s of rm) for (let j = 0; j < n; j++) if (s.L[j] > 0) U[j] = 1; let ur = 0; for (let j = 0; j < n; j++) ur += U[j]; window.__orph = [];
    for (let i0 = 0; i0 < n; i0++) if (kp(i0) && !L[i0]) { const q = [i0]; L[i0] = 1; let e = 0, a = 0, b = 0; for (let p = 0; p < q.length; p++) { const i = q[p], x = i % Q; if (!x || x === Q - 1 || i < Q || i >= n - Q) b++; for (const j of [x ? i - 1 : -1, x < Q - 1 ? i + 1 : -1, i - Q, i + Q]) if (j >= 0 && j < n) { if (kp(j)) { if (!L[j]) { L[j] = 1; q.push(j); } } else { e++; if (U[j]) a++; } } }
      if (q.length < 30) continue; window.__orph.push([q.length, e, a, b, q[0] % Q, q[0] / Q | 0]); if (q.length < ur * .1 && a > Math.max(5, e * .12) && b < 6 && !heads.some(f => q.some(i => Math.hypot(i % Q - f.c[0], (i / Q | 0) - f.c[1]) < f.h * .6))) { const M = new Float32Array(n).fill(-20); let bm = 0; for (const i of q) { M[i] = 3; bm += BM[i]; } const o = { L: M, k: q.length, f: bm / q.length, x: q[0] % Q, y: q[0] / Q | 0, add: 8 }; S.push(o); rm.push(o); } } }
  window.__held = []; if (pd && !sp && pf(main) > .5) { const U = Float32Array.from({ length: n }, (_, j) => rm.some(s => s.L[j] > 0) ? 1 : 0), nx = blurF(U, Q, Q, 4), H = Uint8Array.from({ length: n }, (_, j) => pd[j * 4] > 128 && pd[j * 4 + 3] > 128 ? 1 : 0); let c = 0;
    for (let y = 2; y < Q; y += 4) for (let q = 2; q < Q; q += 4) { const i = y * Q + q; if (cov[i] || U[i] || nx[i] < .12 || c > 40) continue; c++; const o = await window.native.samDecode(key, [[(q + .5) / Q, (y + .5) / Q, 1]], null, false); cov[i] = 1; if (o.iou < .8) continue; const L = o.logits; let k = 0, a = 0; for (let j = 0; j < n; j++) if (L[j] > 0) { k++; a += BM[j]; cov[j] = 1; } if (k > 30) S.push({ L, k, f: a / k, x: q, y, ex: 2 }); }
    for (const s of S) { if (rm.includes(s) || s.part || s.k < 40 || s.k > main.k * .1) continue; let e = 0, a = 0, o = 0, b = 0; for (let y = 0; y < Q; y++) for (let q = 0; q < Q; q++) { const j = y * Q + q; if (s.L[j] <= 0) continue; if (!y || !q || y === Q - 1 || q === Q - 1) b++; for (const [u, v] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) { const X = q + u, Y = y + v; if (X < 0 || Y < 0 || X >= Q || Y >= Q) continue; const t = Y * Q + X; if (s.L[t] > 0) continue; e++; if (U[t]) a++; else if (H[t]) o++; } }
      const big = S.some(p => p !== s && !rm.includes(p) && p.k > s.k * 1.3 && share(s, p.L) > .8); window.__held.push([s.k, +s.f.toFixed(2), +(a / e).toFixed(2), +(o / e).toFixed(2), big, s.x, s.y]); if (!big && !b && a > e * (s.f > .7 && s.k < main.k * .05 ? .26 : .36) && o < e * .15) { rm.push(s); s.add = 7; } } }
  // khung chữ nhật: hỏi thêm AI "vật chính trong khung là gì". Rất chắc chắn thì bỏ các mảnh lạc ra ngoài vật đó (quần áo của người đứng cạnh, hoa văn ở xa…)
  let bb = null; { let x0 = Q, y0 = Q, x1 = 0, y1 = 0; for (let j = 0; j < n; j++) if (BM[j]) { const x = j % Q, y = j / Q | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (nb > (x1 - x0 + 1) * (y1 - y0 + 1) * .9) bb = [x0 / Q, y0 / Q, (x1 + 1) / Q, (y1 + 1) / Q]; }
  let BX = null; if (bb) { const q = await window.native.samDecode(key, [], bb, false), L = q.logits; let k = 0, a = 0; for (let j = 0; j < n; j++) if (L[j] > 0) { k++; a += BM[j]; } BX = { L, k, f: k ? a / k : 0, iou: q.iou }; }
  const nh = heads.filter(f => inFace(f, i => BM[i]) > .6).length; // khoanh từ hai mặt người trở lên thì vật chính trong khung không chỉ có một
  if (BX && !sp && nh < 2 && BX.iou > .94 && BX.f > .93 && BX.k > nb * .3) { const out = s => { if (share(s, BX.L) > .25 || (s.f > .9 && pf(s) > .6 && s.k > BX.k * .06)) return false; let e = 0, a = 0; for (let y = 4; y < Q - 4; y++) for (let q = 4; q < Q - 4; q++) { const j = y * Q + q; if (s.L[j] > 0) for (const v of [j - 4, j + 4, j - 4 * Q, j + 4 * Q]) if (s.L[v] <= 0) { e++; if (BX.L[v] > 0) a++; } } return !e || a < e * .4; }, far = rm.filter(out), left = rm.filter(s => !far.includes(s)); let c = 0, d = 0; for (let j = 0; j < n; j++) if (BX.L[j] > 0) { c++; if (left.some(s => s.L[j] > 0)) d++; }
    if (left.length && far.length && d > c * .7) { rm.length = 0; rm.push(...left); } }
  if (blind) { // người nhỏ ở xa, không thấy mặt: hỏi lại AI theo khung của từng người đã chọn để lấy đủ tay áo, chân tối màu còn sót
    const U = new Uint8Array(n), L = new Uint8Array(n), add = []; for (const s of rm) for (let j = 0; j < n; j++) if (s.L[j] > 0) U[j] = 1;
    const O1 = U.slice(); U.set(erodeB(Uint8Array.from(U, x => 1 - x), Q, Q, 2).map(x => 1 - x)); // gộp đầu, khăn, áo của cùng một người
    for (let i0 = 0; i0 < n; i0++) if (U[i0] && !L[i0]) { const q = [i0]; L[i0] = 1; let x0 = Q, y0 = Q, x1 = 0, y1 = 0; for (let p = 0; p < q.length; p++) { const i = q[p], x = i % Q, y = i / Q | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const j of [x ? i - 1 : -1, x < Q - 1 ? i + 1 : -1, i - Q, i + Q]) if (j >= 0 && j < n && U[j] && !L[j]) { L[j] = 1; q.push(j); } }
      { const o = q.filter(i => O1[i]); q.length = 0; for (const i of o) q.push(i); }
      if (q.length < 60 || add.length > 7) continue; const e = await window.native.samDecode(key, [], [Math.max(0, x0 - 2) / Q, Math.max(0, y0 - 2) / Q, Math.min(Q, x1 + 3) / Q, Math.min(Q, y1 + 3) / Q], false); let k = 0, a = 0, h = 0; for (let j = 0; j < n; j++) if (e.logits[j] > 0) { k++; a += BM[j]; } for (const i of q) if (e.logits[i] > 0) h++;
      if (e.iou > .8 && h > q.length * .85 && k < q.length * 3 && a > k * .9) add.push({ L: e.logits, k, f: a / k }); }
    rm.push(...add); }
  const R = new Float32Array(n).fill(-20), K = new Float32Array(n).fill(-20); for (const s of rm) for (let j = 0; j < n; j++) R[j] = Math.max(R[j], s.L[j]); for (const s of S) if (!rm.includes(s)) for (let j = 0; j < n; j++) K[j] = Math.max(K[j], s.L[j]);
  let grp = null; if (G) { let a = 0, bg = 0, rr = 0; for (let j = 0; j < n; j++) { if (R[j] > 0) { rr++; if (!G[j]) bg++; else a++; } } if (a < ng * .93 || bg > ng * .6) { grp = people(); rm.length = 0; rm.push(...grp.use); R.set(grp.F); } }
  let nr = 0; for (let j = 0; j < n; j++) nr += R[j] > 0 ? 1 : 0; let np = 0; for (let j = 0; j < n; j++) if (BM[j] && S.some(s => s.part && !rm.includes(s) && s.L[j] > 0)) np++; if (!grp && nr < (nb - np) * .3) { // vật rất nhiều chi tiết (robot, xe…): từng mảnh không ghép nổi → hỏi AI theo cả khung
    if (!BX || BX.iou < .7 || BX.k < nb * .25 || BX.k > nb * .92 || BX.f < .85) return null; const { L } = BX, W = BX; for (let j = 0; j < n; j++) { R[j] = Math.max(R[j], L[j]); if (R[j] > 0) K[j] = -20; } rm.push(W); nr = 0; for (let j = 0; j < n; j++) nr += R[j] > 0 ? 1 : 0; } // phần của người được giữ thì không tính
  // Người ĐƯỢC GIỮ khoác vai người bị xóa: mẩu tay áo cùng màu áo họ nằm trên vai người bị xóa. Xóa mỗi mẩu đó thì AI vẽ ra cánh tay cụt
  // → bỏ luôn phần bắp tay đang giơ, rồi đặt một miếng vải cùng màu ở chỗ cổ tay buông xuống để AI vẽ lại cả cánh tay
  let arm = null; if (pd && !grp && hqOn() && heads.length > 1) { const cd = g.getImageData(0, 0, 1024, 1024).data, col = j => { const i = ((j / Q | 0) * 4 + 2) * 1024 * 4 + (j % Q * 4 + 2) * 4; return [cd[i], cd[i + 1], cd[i + 2]]; }, C = Array.from({ length: n }, (_, j) => col(j));
    const like = (a, b) => { const la = Math.max(...a) + 8, lb = Math.max(...b) + 8, r = la / lb; return r > .45 && r < 2.2 && Math.max(...[0, 1, 2].map(k => Math.abs(a[k] / la - b[k] / lb))) < .13; }; // cùng màu vải, sáng tối khác nhau vẫn tính
    const kp = j => pd[j * 4] > 128 && pd[j * 4 + 3] > 128 && R[j] <= 0, nrR = blurF(Float32Array.from(R, v => v > 0 ? 1 : 0), Q, Q, 3); window.__arm = [];
    for (const s of S.filter(s => rm.includes(s) && s.k > 40 && s.k < nr * .12).sort((a, b) => b.k - a.k)) { const v = []; for (let j = 0; j < n; j++) if (s.L[j] > 1) v.push(C[j]); if (v.length < 20) continue; const c = [0, 1, 2].map(k => v.map(a => a[k]).sort((a, b) => a - b)[v.length >> 1]); if (Math.max(...c) - Math.min(...c) < 45 && Math.min(...c) < 150) continue; // áo tối, xám: dễ nhầm với áo của chính người bị xóa
      let inR = 0, edge = 0; for (let j = 0; j < n; j++) if (like(C[j], c)) { if (R[j] > 0) inR++; else if (kp(j) && nrR[j] > .04) edge++; } const X = cx(s), Y = cy(s);
      const f = heads.filter(f => inFace(f, i => R[i] > 0) < .3 && Y > f.chin - f.h * .8 && Y < f.chin + f.h * 1.6 && Math.abs(X - f.c[0]) < f.h * 4 * ch / cw).map(f => { const sd = Math.sign(X - f.c[0]); let a = 0; for (let j = 0; j < n; j++) if (kp(j) && like(C[j], c) && nrR[j] > .04 && ((j % Q) - f.c[0]) * sd > 0 && Math.abs((j / Q | 0) - f.chin - f.h * .5) < f.h * .9 && Math.abs(j % Q - f.c[0]) < f.h * 1.6 * ch / cw) a++; return { f, a, sd }; }).filter((o, _, l) => o.a >= 25 && o.a > Math.max(...l.map(v => v.a)) * .4).sort((a, b) => Math.abs(X - a.f.c[0]) - Math.abs(X - b.f.c[0]))[0]; // gần nhất, kẻo nhầm sang người đứng xa hơn
      window.__arm.push([s.k, c, inR, edge, f?.a]); if (!f || f.a < 25 || inR > s.k * 2.2 + 40) continue;
      const own = []; for (let j = 0; j < n; j++) if (kp(j) && like(C[j], c) && (j / Q | 0) > f.f.chin && Math.abs(j % Q - f.f.c[0]) < f.f.h * 1.4 * ch / cw) own.push(C[j]); if (own.length < Math.max(40, f.f.h * f.f.h * ch / cw * .8)) continue; /* phải là màu của cả chiếc áo, không phải khăn quàng, quai ba lô */ const c2 = [0, 1, 2].map(k => own.map(a => a[k]).sort((a, b) => a - b)[own.length >> 1]); /* màu áo thật (mẩu trên vai hay nằm trong bóng) */ const y0 = f.f.chin - f.f.h * .02, y1 = f.f.chin + f.f.h * 1.35, near = []; for (let j = 0; j < n; j++) { const x = j % Q, y = j / Q | 0; if (!kp(j) || y < y0 || y > y1 || (x - f.f.c[0]) * f.sd < f.f.h * .15 * ch / cw || !(like(C[j], c2) || like(C[j], c))) continue; const rx = f.f.h * (y < f.f.chin + f.f.h * .75 ? .34 : .14) * ch / cw; let ok = false; for (let u = 0; u <= rx && !ok; u++) { const q = x + u * f.sd; if (q < 0 || q >= Q) break; if (R[y * Q + q] > 0) ok = true; } if (ok) near.push(j); }
      if (near.length < 25) continue; { const u = new Uint8Array(n); for (const j of near) u[j] = 1; for (let j = 0; j < n; j++) if (R[j] > 0) u[j] = 1; const o = openB(u, Q, Q, 2); for (let i = near.length; i--;) if (!o[near[i]]) near.splice(i, 1); } let ex = f.sd > 0 ? 0 : Q; for (const j of near) { R[j] = 3; K[j] = -20; if ((j / Q | 0) < f.f.chin + f.f.h * .5) ex = f.sd > 0 ? Math.max(ex, j % Q) : Math.min(ex, j % Q); } if (ex <= 0 || ex >= Q) continue;
      const hw = f.f.h * .17 * ch / cw, mx = ex - f.sd * f.f.h * .115 * ch / cw, end = Math.min(Q, f.f.chin + f.f.h * 2.35), top = Math.min(f.f.chin + f.f.h * 1.75, end - f.f.h * .5);
      arm = { x: (mx - hw) / Q * cw, w: 2 * hw / Q * cw, y: top / Q * ch, h: (end - top) / Q * ch, c: own.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])[own.length * .85 | 0], sx: (ex - f.sd * hw * .9) / Q * cw, sy: (f.f.chin + f.f.h * .5) / Q * ch, sd: f.sd }; break; } }
  // chỗ đã tô, sát vật chính mà AI chưa rõ là gì → vẫn xóa; chỗ đã tô mà ở xa hoặc thuộc vật được giữ → thôi
  const nr2 = new Float32Array(n); for (let j = 0; j < n; j++) nr2[j] = R[j] > 0 ? 1 : 0; const nd = blurF(nr2, Q, Q, 3), P = new Float32Array(n);
  const fl = grp ? new Uint8Array(n) : openB(Uint8Array.from({ length: n }, (_, j) => R[j] > 0 || (BM[j] && nd[j] > .12 && K[j] <= 0 && !(cov[j] && K[j] > -1)) ? 1 : 0), Q, Q, 2); // mở hình: bỏ các đốm li ti rải trên nền lá cây
  for (let j = 0; j < n; j++) P[j] = R[j] > 0 ? R[j] : fl[j] ? 2 : Math.max(R[j], -8);
  if (!rm.ok) { // máy không có AI tạo sinh: tự tìm bóng đổ trong vùng đã tô (cùng màu nền nhưng tối hơn hẳn nền chưa tô ở quanh), LaMa không tự xóa bóng được
    if (pd) { const V = new Uint8Array(n), on = j => (pd[j * 4] > 128 && pd[j * 4 + 3] > 128) || P[j] > 0; for (let i = 0; i < n; i++) if (!V[i] && on(i)) { const q = [i]; V[i] = 1; let a = 0; for (let k = 0; k < q.length; k++) { const j = q[k], x = j % Q; a += BM[j]; for (const o of [x ? j - 1 : -1, x < Q - 1 ? j + 1 : -1, j - Q, j + Q]) if (o >= 0 && o < n && !V[o] && on(o)) { V[o] = 1; q.push(o); } } if (a > q.length * .88) for (const j of q) P[j] = Math.max(P[j], 2); } } // người nằm trọn trong vùng tô → xóa cả người, không chừa mảng áo nào
    const cd = g.getImageData(0, 0, 1024, 1024).data, C = [0, 1, 2].map(k => { const v = new Float32Array(n); for (let y = 0; y < Q; y++) for (let x = 0; x < Q; x++) { let t = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) t += cd[((y * 4 + b) * 1024 + x * 4 + a) * 4 + k]; v[y * Q + x] = t / 16; } return v; });
    const free = Float32Array.from({ length: n }, (_, j) => BM[j] || R[j] > -1 ? 0 : 1), sd = new Uint8Array(n), wf = new Float32Array(n), ref = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let y = 0; y < Q; y++) for (const D of [1, -1]) { let q = -1; for (let i = 0; i < Q; i++) { const x = D > 0 ? i : Q - 1 - i, j = y * Q + x; if (free[j]) q = q < 0 || Math.abs(q - x) > 9 ? x : q; if (q < 0) continue; if (free[j]) { let a = 0; for (let t = 0; t < 10 && x - D * t >= 0 && x - D * t < Q; t++) { const o = y * Q + x - D * t; if (!free[o]) break; a++; } q = x - D * (a >> 1); continue; } let c = [0, 0, 0], a = 0; for (let t = -5; t <= 5; t++) { const o = y * Q + q + t; if (q + t < 0 || q + t >= Q || !free[o]) continue; a++; for (let k = 0; k < 3; k++) c[k] += C[k][o]; } if (!a) continue; const w = 1 / (Math.abs(x - q) + 1); wf[j] += w; for (let k = 0; k < 3; k++) ref[k][j] += c[k] / a * w; } } // nền cùng hàng, hai bên vùng tô
    for (let j = 0; j < n; j++) { if (!BM[j] || P[j] > 0 || !wf[j] || (pd && pd[j * 4] > 100 && pd[j * 4 + 3] > 100)) continue; const v = C.map(c => c[j] + 6), r = ref.map(c => c[j] / wf[j] + 6), a = v[0] + v[1] + v[2], b = r[0] + r[1] + r[2]; if (a < b * .86 && v.every((t, k) => Math.abs(t / a - r[k] / b) < .07)) sd[j] = 1; }
    { const add = []; for (const [st, len, ot, gap] of [[Q, Q, 1, 24], [1, Q, Q, 8]]) for (let l = 0; l < Q; l++) for (let i = 0, last = -1; i < len; i++) { const j = l * ot + i * st; if (P[j] <= 0) continue; if (last >= 0 && i - last > 1 && i - last <= gap) for (let k = last + 1; k < i; k++) if (BM[l * ot + k * st]) add.push(l * ot + k * st); last = i; } for (const j of add) P[j] = Math.max(P[j], 2); } // khe hẹp kẹp giữa hai phần của vật (thân áo giữa đầu và chân) → xóa luôn
    const so = openB(sd, Q, Q, 1), q = []; for (let j = 0; j < n; j++) if (P[j] > 0) q.push(j); for (let k = 0; k < q.length; k++) { const j = q[k], x = j % Q; for (const o of [x ? j - 1 : -1, x < Q - 1 ? j + 1 : -1, j - Q, j + Q]) if (o >= 0 && o < n && P[o] <= 0 && so[o]) { P[o] = 2; q.push(o); } } } // chỉ lấy bóng, giày dính liền vật
  // vật chạm mép ảnh → kéo mặt nạ ra sát mép (kẻo chừa lại một vệt mỏng)
  for (let j = 0; j < Q; j++) for (let e = 7; e > 0; e--) for (const [a, b] of [[e, e - 1], [Q - 1 - e, Q - e]]) { if (P[a * Q + j] > 0) P[b * Q + j] = Math.max(P[b * Q + j], P[a * Q + j]); if (P[j * Q + a] > 0) P[j * Q + b] = Math.max(P[j * Q + b], P[j * Q + a]); }
  const lift = (F, thr) => { const o = mkC(Q, Q), og = o.getContext('2d'), id = og.createImageData(Q, Q); for (let j = 0; j < n; j++) { id.data[j * 4] = id.data[j * 4 + 1] = id.data[j * 4 + 2] = 255; id.data[j * 4 + 3] = Math.max(0, Math.min(255, 127.5 + (F[j] - thr) * 32)); } og.putImageData(id, 0, 0); const b = mkC(cw, ch), h = b.getContext('2d', { willReadFrequently: true }); h.imageSmoothingQuality = 'high'; h.drawImage(o, 0, 0, cw, ch); const A = h.getImageData(0, 0, cw, ch); for (let i = 3; i < A.data.length; i += 4) { A.data[i - 3] = A.data[i - 2] = A.data[i - 1] = 255; A.data[i] = A.data[i] > 127 ? 255 : 0; } h.putImageData(A, 0, 0); return b; };
  const out = lift(P, 0); if (pd && (grp || pf(main) > .6)) strands(out, m, c, S.filter(s => !rm.includes(s) && (pf(s) > .4 || (s.f < .9 && s.k < 9000)))); out.__smart = true; if (arm) out.__arm = arm;
  if (sdc().tedge && !grp) { const sides = s => { const t = [0, 0, 0, 0]; for (let j = 0; j < Q; j++) { if (s.L[j * Q] > 0) t[0]++; if (s.L[j * Q + Q - 1] > 0) t[1]++; if (s.L[j] > 0) t[2]++; if (s.L[n - Q + j] > 0) t[3]++; } return t.filter(v => v > 5).length; }; /* trời, tường, sàn trải ra nhiều cạnh khung thì là nền, không phải vật */ const kp = new Uint8Array(n), rv = new Uint8Array(n); for (const s of S) if (!rm.includes(s) && !s.part && s.k > 150 && s.k < n * .22 && s.f < .5 && pf(s) > .4 && sides(s) < 3) for (let j = 0; j < n; j++) if (s.L[j] > 0 && P[j] <= 0) kp[j] = 1; for (let j = 0; j < n; j++) rv[j] = P[j] > 0 ? 1 : 0; const k = trueEdge(full, X0, Y0, cw, ch, kp, rv); if (k) out.__keep = k; } out.__body = rm.filter(s => pf(s) > .6 && s.k > nb * .015).map(s => { const u = new Uint8Array(n); for (let j = 0; j < n; j++) u[j] = s.L[j] > 0 ? 1 : 0; return u; });
  window.__smart = { grp: !!grp, sp, ng, ms: Math.round(performance.now() - t0), heads: heads.map(f => +inFace(f, i => BM[i]).toFixed(2)), segs: S.length, rm: rm.length, add: S.filter(s => s.add).map(s => +s.f.toFixed(2)), kept: S.filter(s => !rm.includes(s) && s.f > .2).map(s => [s.k, +s.f.toFixed(2)]), nb, nr, T }; return out;
}
async function eraseStroke(st) {
  const x = im(); if (!x || aiBusy) return; aiBusy = true; const tok = ++genTok; lastErase = st; lastGen = { k: 'stroke', st, x }; fillBtns(); req(); toast('AI đang vẽ lại vùng đã tô… (Esc để hủy)');
  try {
    const full = await hiBase(x), W = full.width, H = full.height, L = Math.max(W, H), r = st.r * L;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [px, py] of st.pts) { a = Math.min(a, px * W); b = Math.min(b, py * H); c = Math.max(c, px * W); d = Math.max(d, py * H); }
    const pad = Math.max(r * 3, (Math.max(c - a, d - b) + 2 * r) * .6, L * .02);
    const X0 = Math.max(0, Math.floor(a - r - pad)), Y0 = Math.max(0, Math.floor(b - r - pad)), X1 = Math.min(W, Math.ceil(c + r + pad)), Y1 = Math.min(H, Math.ceil(d + r + pad)), cw = X1 - X0, ch = Y1 - Y0;
    const m = mkC(cw, ch), mg = m.getContext('2d'); mg.strokeStyle = mg.fillStyle = '#fff'; mg.lineCap = mg.lineJoin = 'round'; mg.lineWidth = r * 2;
    mg.beginPath(); st.pts.forEach(([px, py], i) => i ? mg.lineTo(px * W - X0, py * H - Y0) : mg.moveTo(px * W - X0, py * H - Y0)); if (st.pts.length === 1) mg.lineTo(st.pts[0][0] * W - X0 + .1, st.pts[0][1] * H - Y0); mg.stroke();
    if (!st.noFill) { const hc = fillHoles(m, X0, Y0, cw, ch, W, H); if (hc && tok === genTok) { st.holes = { c: hc, x0: X0 / W, y0: Y0 / H, x1: X1 / W, y1: Y1 / H }; req(); } }
    if ($('fillmode').value === 'sd' && rm.ready && !st.noFill) await wholeObj(x, st, m, X0, Y0, cw, ch, W, H).catch(e => console.warn('wholeObj', e.message)); if (tok !== genTok) return;
    await genRun(x, full, X0, Y0, cw, ch, m, tok);
  } catch (err) { if (tok !== genTok) return; console.error(err); toast('AI xóa gặp lỗi: ' + err.message); }
  aiBusy = false; lastErase = null; fillBtns(); glUI(); req(); if (glOps(x).length) setTool('move');
}
// ===== AI tự chấm điểm bản vẽ lại (không cần ảnh thật) =====
// res, orig: canvas vùng cắt (cùng cỡ mặt nạ m). Điểm càng THẤP càng tốt. Đo 4 lỗi:
//  seam  – lộ viền: chênh màu ngay hai bên mép vùng vá so với độ chênh bình thường của ảnh
//  bleed – màu lạ: độ đậm màu trong vùng vá vượt quá mức đậm nhất của vùng xung quanh
//  tex   – mịn giả / nhòe hoặc sạn: độ chi tiết trong vùng vá khác vùng xung quanh
//  ghost – vật cũ hiện lại: vùng vá gần như giống hệt ảnh gốc
const NR_LAB = new Float32Array(256).map((_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
function nrScore(res, orig, m) {
  const s = Math.min(1, 320 / Math.max(m.width, m.height)), w = Math.max(8, Math.round(m.width * s)), h = Math.max(8, Math.round(m.height * s)), n = w * h;
  const rd = (c, bl) => { const t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); if (bl) g.filter = `blur(${bl}px)`; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  const R = rd(res), Rb = rd(res, 2), Ob = orig ? rd(orig, 2) : null, M = rd(m);
  const lab = (d, i) => { const r = NR_LAB[d[i]], g = NR_LAB[d[i + 1]], b = NR_LAB[d[i + 2]], f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, fx = f((r * .4124 + g * .3576 + b * .1805) / .9505), fy = f(r * .2126 + g * .7152 + b * .0722), fz = f((r * .0193 + g * .1192 + b * .9505) / 1.089); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
  // khoảng cách tới mép mặt nạ (cả trong lẫn ngoài)
  const inm = new Uint8Array(n); for (let i = 0; i < n; i++) inm[i] = (M[i * 4 + 3] > 127 && M[i * 4] > 127) ? 1 : 0;
  const dist = new Float32Array(n).fill(1e9); for (let i = 0; i < n; i++) { const x = i % w; if ((x > 0 && inm[i - 1] !== inm[i]) || (x < w - 1 && inm[i + 1] !== inm[i]) || (i >= w && inm[i - w] !== inm[i]) || (i < n - w && inm[i + w] !== inm[i])) dist[i] = 0; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) dist[i] = Math.min(dist[i], dist[i - 1] + 1); if (y) dist[i] = Math.min(dist[i], dist[i - w] + 1); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) dist[i] = Math.min(dist[i], dist[i + 1] + 1); if (y < h - 1) dist[i] = Math.min(dist[i], dist[i + w] + 1); }
  const band = Math.max(3, Math.min(w, h) * .08);
  const L = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const v = lab(Rb, i * 4); L[i * 3] = v[0]; L[i * 3 + 1] = v[1]; L[i * 3 + 2] = v[2]; }
  const gmag = i => { const x = i % w; if (x < 1 || x >= w - 1 || i < w || i >= n - w) return 0; let s2 = 0; for (let c = 0; c < 3; c++) { const gx = L[(i + 1) * 3 + c] - L[(i - 1) * 3 + c], gy = L[(i + w) * 3 + c] - L[(i - w) * 3 + c]; s2 += gx * gx + gy * gy; } return Math.sqrt(s2) / 2; };
  let gs = 0, gn = 0, gr = 0, grn = 0, chMaxArr = [], inCh = [], hfI = 0, hfIn = 0, hfO = 0, hfOn = 0, gh = 0, ghn = 0, area = 0;
  const hfAt = i => { const x = i % w; if (x < 1 || x >= w - 1 || i < w || i >= n - w) return -1; const g = k => R[k * 4 + 1]; return Math.abs(4 * g(i) - g(i - 1) - g(i + 1) - g(i - w) - g(i + w)); };
  for (let i = 0; i < n; i++) {
    const d = dist[i]; if (inm[i]) area++;
    if (d <= 1) { gs += gmag(i); gn++; } else if (!inm[i] && d <= band) { gr += gmag(i); grn++; }
    const ch = Math.hypot(L[i * 3 + 1], L[i * 3 + 2]);
    if (!inm[i] && d <= band * 2) chMaxArr.push(ch); else if (inm[i] && d > 1) inCh.push(ch);
    const hv = hfAt(i); if (hv >= 0) { if (inm[i] && d > 1) { hfI += hv; hfIn++; } else if (!inm[i] && d <= band * 2) { hfO += hv; hfOn++; } }
    if (Ob && inm[i] && d > 1) { const o = lab(Ob, i * 4); gh += Math.hypot(L[i * 3] - o[0], L[i * 3 + 1] - o[1], L[i * 3 + 2] - o[2]); ghn++; }
  }
  if (!area || !gn || !grn) return { score: 0, seam: 0, bleed: 0, tex: 0, ghost: 0 };
  chMaxArr.sort((a, b) => a - b); const chLim = (chMaxArr[(chMaxArr.length * .98) | 0] || 0) + 3;
  let bl = 0; for (const c of inCh) bl += Math.max(0, c - chLim); bl /= Math.max(1, inCh.length);
  const seam = Math.max(0, gs / gn - gr / grn) / 4, tex = hfIn && hfOn ? Math.abs(Math.log((hfI / hfIn + 1) / (hfO / hfOn + 1))) : 0, ghost = ghn ? Math.max(0, 1 - (gh / ghn) / 5) : 0;
  return { score: seam + 2 * bl + 8 * tex + 6 * ghost, seam, bleed: bl, tex, ghost };
}
// chấm một phương án: dựng lại vùng cắt (ảnh nền + bản vá)
function scoreVar(full, job, bmp) {
  const { X0, Y0, cw, ch, m } = job, res = mkC(cw, ch), g = res.getContext('2d'); g.drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch); g.drawImage(bmp, 0, 0);
  const o = mkC(cw, ch); o.getContext('2d').drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch); return nrScore(res, o, m);
}
let NR_BAD = 6; // ngưỡng "chưa đạt" → AI tự vẽ thêm (hiệu chỉnh bằng bộ đo)
// ===== Lớp tạo sinh (giống Generative Layer của Photoshop) =====
// Mỗi lần Generative Fill = một lớp riêng đè lên ảnh gốc: ẩn/hiện, xóa, và 3 phương án để chọn.
async function genRun(x, full, X0, Y0, cw, ch, m, tok) {
  const gl = await genFirst(x, full, X0, Y0, cw, ch, m, tok); if (gl) await moreVars(x, gl, full, gl.n - 1, tok, true);
}
async function genFirst(x, full, X0, Y0, cw, ch, m, tok, tag = '') {
  // nét nhỏ (vết bẩn, mụn, sợi tóc, rác) trên nền đều: chữa lành bằng mảng ảnh thật kế bên — tức thì, giữ trọn vân. Viền không khớp thì để AI làm
  const lite = !rm.ok && aiNative && $('fillmode').value === 'auto', aim = lite || ($('fillmode').value === 'sd' && rm.ready); // lite: máy không có AI tạo sinh (Windows) → vẫn tìm trọn vật rồi xóa bằng LaMa
  let hs = null; if (aim && sdc().hs) { try { hs = healSpot(full, X0, Y0, cw, ch, m, Math.min(300, Math.max(full.width, full.height) * .06)); } catch (e) { console.warn('healSpot', e.message); } window.__hs = hs && { e: hs.e, p95: hs.p95, D: hs.D }; if (hs && (hs.e > sdc().hse || hs.p95 > sdc().hse * 2.1)) hs = null; }
  if (!hs && aim && sdc().smart && !m.__ai) { const s = await smartMask(full, X0, Y0, cw, ch, m, x.ai?.matte || x.ai?.seg, x.ai?.faces).catch(e => (console.warn('smartMask', e.message), null)); if (tok !== genTok) return null; if (s) m = lite ? Object.assign(growMask(s, 1, Math.max(cw, ch) * sdc().sgrow), { __keep: s.__keep }) : s; }
  const mode = $('fillmode').value, n = mode === 'lama' || (mode === 'sd' && ((gen.ok && gen.ready) || rm.ready)) ? 1 : 3; // LaMa: luôn cùng một kết quả · tạo sinh: AI đã tự phác nhiều bản và chỉ đưa ra bản đẹp nhất
  status('Generative Fill' + tag + (n > 1 ? ': phương án 1/' + n : '') + '…');
  const op = hs ? { t: 'patch', x0: X0 / full.width, y0: Y0 / full.height, x1: (X0 + cw) / full.width, y1: (Y0 + ch) / full.height, bmp: hs.c } : await aiFill(x, full, X0, Y0, cw, ch, m, mode); if (!hs) cutKeep(op.bmp, m); op.g = ++group;
  if (tok !== genTok || x !== im()) return null;
  x.glN = (x.glN || 0) + 1;
  const job = { X0, Y0, cw, ch, m, mode, under: x.ops.slice(), file: x.file };
  op.gl = { id: 'g' + Date.now().toString(36), name: 'Tạo sinh ' + x.glN, best: 0, vars: [op.bmp], sc: [scoreVar(full, job, op.bmp)], n, job }; op.sel = 0;
  lastErase = null; addOp(op); commit(x, 'Generative Fill'); glUI(); if (!hs) hqAdd(x, op.gl, full, op.bmp);
  if (!tag) toast(n > 1 ? 'Xong phương án 1 — đang tạo thêm 2 phương án (Esc để dừng)' : 'Đã xong Generative Fill');
  return op.gl;
}
async function moreVars(x, gl, full, k, tok, auto) {
  const { X0, Y0, cw, ch, m, mode } = gl.job;
  // nền bên dưới không đổi → dùng lại bản nháp LaMa đã tính (đỡ 2–5 giây mỗi lần bấm ↻)
  { const J = gl.job, U = x.ops.filter(o => o.gl !== gl), i = J.under; if (m.__base?.p && i && J.file === x.file && U.length === i.length && U.every((o, k) => o === i[k])) m.__base.full = full; }
  let want = gl.vars.length + k, extra = 0;
  const best = () => { if (gl.hqk != null) return gl.hqk; const od = oddScores(gl.vars, m), r = gl.sc.map((s, i) => s.score * (mode === 'sd' ? .3 : 1) + od[i]); return r.indexOf(Math.min(...r)); };
  while (gl.vars.length < want) {
    if (tok !== genTok) return; gl.pending = want - gl.vars.length; glUI(); status(`Generative Fill: phương án ${gl.vars.length + 1}/${want}${extra ? ' (AI tự vẽ lại vì chưa đạt)' : ''}…`);
    const v = await aiFill(x, full, X0, Y0, cw, ch, m, mode, undefined, 1, gl.vars.length);
    if (tok !== genTok) { gl.pending = 0; return; }
    gl.vars.push(cutKeep(v.bmp, m)); gl.sc.push(scoreVar(full, gl.job, v.bmp)); gl.best = best(); glUI();
    // AI tự cân đo: cả loạt đều chưa đạt → tự vẽ thêm (tối đa 3 lần)
    if (auto && gl.vars.length === want && gl.sc[gl.best].score > NR_BAD && extra < 3) { want++; extra++; }
  }
  gl.pending = 0; gl.best = best(); status('');
  // tự chọn phương án AI chấm cao nhất (nếu anh chưa tự chọn phương án khác)
  const cur = x.ops.find(o => o.gl === gl); if (cur && (cur.sel === 0 || auto) && !gl.userPicked && cur.sel !== gl.best) glSet(x, cur, { bmp: gl.vars[gl.best], sel: gl.best, off: false }, 'AI chọn phương án ' + (gl.best + 1));
  glUI(); if (k > 0) toast(`Đã có ${gl.vars.length} phương án — AI chọn sẵn phương án ${gl.best + 1} (★)${extra ? `, đã tự vẽ lại ${extra} lần` : ''}. Bấm ảnh nhỏ để đổi.`);
}
const glOps = x => (x?.ops || []).filter(o => o.gl);
function opsChanged(x) { rebuildPrev(x); x.hiCanvas = null; x.opsVer = (x.opsVer || 0) + 1; invalidateHi(); req(); }
function glSet(x, op, ch, label) { const i = x.ops.indexOf(op); if (i < 0) return; const n = { ...op, ...ch }; delete n.ib; x.ops = x.ops.slice(); x.ops[i] = n; opsChanged(x); commit(x, label); glUI(); }
const glPick = (x, op, k) => { op.gl.userPicked = true; if (op.sel !== k && op.gl.vars[k]) glSet(x, op, { bmp: op.gl.vars[k], sel: k, off: false }, `Chọn phương án ${k + 1}`); };
const glEye = (x, op) => glSet(x, op, { off: !op.off }, op.off ? 'Hiện lớp tạo sinh' : 'Ẩn lớp tạo sinh');
function glDel(x, op) { x.ops = x.ops.filter(o => o !== op); opsChanged(x); commit(x, 'Xóa lớp tạo sinh'); glUI(); }
function glThumbs(op) {
  const g = op.gl; let h = g.vars.map((_, k) => `<span class="glw">${g.best === k ? '<i class="glstar" title="AI chấm phương án này đẹp nhất">★</i>' : ''}<canvas class="glv ${op.sel === k ? 'on' : ''}" data-v="${k}" width="64" height="44" title="Phương án ${k + 1}${g.sc?.[k] ? ' · AI chấm ' + Math.max(0, Math.round(100 - g.sc[k].score * 8)) + '/100' : ''}"></canvas></span>`).join('');
  for (let k = 0; k < (g.pending || 0) + (g.hq || 0); k++) h += '<span class="glv wait" title="AI đang tạo phương án này…"></span>';
  return h;
}
function glPaint(root, op) {
  root.querySelectorAll('canvas.glv').forEach(c => { const v = op.gl.vars[+c.dataset.v], gg = c.getContext('2d'); gg.fillStyle = '#222'; gg.fillRect(0, 0, 64, 44); const s = Math.min(64 / v.width, 44 / v.height); gg.drawImage(v, (64 - v.width * s) / 2, (44 - v.height * s) / 2, v.width * s, v.height * s); });
}
function glUI() { PS?.ui();
  gtaskUI(); ltaskUI();
  const x = im(), ops = glOps(x), box = $('gllist'), bar = $('glbar');
  if (box) {
    $('s-gen').hidden = !ops.length;
    $('lpn').textContent = ops.length || '';
    box.innerHTML = ops.map((op, i) => `<div class="glrow ${op.off ? 'off' : ''}" data-i="${i}"><div class="glh"><button data-a="eye" class="sm" title="Ẩn / hiện lớp">${op.off ? '◌' : '●'}</button><span class="lname">${op.gl.copy ? '⧉' : '✦'} ${op.gl.name}</span>${op.gl.copy ? '<button data-a="mv" class="sm" title="Dời / phóng to thu nhỏ lớp">✥</button>' : '<button data-a="more" class="sm" title="Tạo thêm 3 phương án cho lớp này">↻</button>'}<button data-a="del" class="sm" title="Xóa lớp">✕</button></div><div class="glvs">${glThumbs(op)}</div></div>`).reverse().join('');
    box.querySelectorAll('.glrow').forEach(r => { const op = ops[+r.dataset.i]; glPaint(r, op); r.onclick = e => { const a = e.target.closest('button')?.dataset.a, v = e.target.closest('canvas.glv'); if (a === 'eye') glEye(x, op); else if (a === 'del') glDel(x, op); else if (a === 'more') glMore(x, op); else if (a === 'mv') lyEditOn(op); else if (v) glPick(x, op, +v.dataset.v); }; });
  }
  if (bar) { const op = ops.filter(o => o.gl.job).at(-1); bar.innerHTML = op ? `<span class="glt">${op.gl.name}:</span>${glThumbs(op)}` : ''; if (op) { glPaint(bar, op); bar.onclick = e => { const v = e.target.closest('canvas.glv'); if (v) glPick(x, op, +v.dataset.v); }; } }
}
// tạo thêm 3 phương án cho một lớp tạo sinh (ảnh nền = ảnh không có lớp này)
async function glMore(x, op) {
  if (aiBusy) return toast('AI đang xử lý, chờ chút…'); if (!op.gl.job) return;
  aiBusy = true; const tok = ++genTok; lastGen = { k: 'var', x }; fillBtns(); toast('Đang tạo thêm 3 phương án… (Esc để dừng)');
  try { const full = await hiBase(x, op); hqAdd(x, op.gl, full, op.gl.vars[0]); await moreVars(x, op.gl, full, 3, tok); }
  catch (err) { if (tok === genTok) { console.error(err); toast('Generative Fill gặp lỗi: ' + err.message); } }
  if (tok === genTok) { aiBusy = false; status(''); fillBtns(); glUI(); }
}
let lastGen = null;
// ===== Vùng chọn tạo sinh: chọn trước (nhiều vùng), bấm ✦ Tạo sinh sau — giống thanh tác vụ của Photoshop =====
// x.gsel = { c: mặt nạ trắng ≤2048 px, n: số lần tô / khoanh }. ⌥ = bớt vùng. Enter = tạo sinh, Esc = bỏ chọn.
const gpre = () => $('gpre')?.checked !== false;
let gselBusy = null;
function gselGet(x) {
  if (!x.gsel) { const W = x.orig.width, H = x.orig.height, s = Math.min(1, 2048 / Math.max(W, H)); x.gsel = { c: mkC(Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s))), n: 0, items: [], hist: [] }; }
  return x.gsel;
}
// Vùng chọn = danh sách mảnh (G.items) vẽ chồng lên nhau theo thứ tự: tô thêm, bớt, đảo. Nhờ vậy sửa / bỏ riêng từng vật được và ⌘Z nhẹ.
// mảnh: { c: canvas trắng, X0, Y0, sub, inv, brush, o: vật AI, list, at }
function gselBuild(x) { const G = x.gsel, g = G.c.getContext('2d'), W = G.c.width, H = G.c.height; g.clearRect(0, 0, W, H);
  for (const it of G.items) { g.save(); if (it.inv) { g.globalCompositeOperation = 'source-out'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); } else { g.globalCompositeOperation = it.sub ? 'destination-out' : 'source-over'; g.drawImage(it.c, it.X0, it.Y0); } g.restore(); }
  G.brush = G.items.some(it => it.brush); G.tint = G.ants = null; G.n = G.items.length && gselComps(G, 256).length ? G.items.filter(it => !it.sub).length || 1 : 0; }
function gselSet(x, items) { const G = gselGet(x); G.hist.push({ items: G.items, hi: x.hi }); if (G.hist.length > 40) G.hist.shift(); G.items = items; gselBuild(x); gtaskUI(); req(); }
function gselTrim(c) { // bỏ phần trống quanh mảnh cho nhẹ bộ nhớ
  const w = c.width, h = c.height, D = new Uint32Array(c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data.buffer); let a = w, b = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) if (D[y * w + q] >>> 24) { if (q < a) a = q; if (q > x1) x1 = q; if (y < b) b = y; y1 = y; }
  if (x1 < 0) return null; const o = mkC(x1 - a + 1, y1 - b + 1); o.getContext('2d').drawImage(c, -a, -b); return { c: o, X0: a, Y0: b }; }
function gselPut(x, piece, X0, Y0, sub, brush) { // dán một mảnh mặt nạ (trắng) vào vùng chọn
  const G = gselGet(x), t = piece.width >= G.c.width && piece.height >= G.c.height ? gselTrim(piece) : { c: piece, X0, Y0 }; if (!t) return; gselSet(x, [...G.items, { ...t, sub: !!sub, brush: !!brush }]);
}
function gselStroke(st) {
  const x = im(); if (!x) return; const G = gselGet(x), W = G.c.width, H = G.c.height, L = Math.max(W, H), r = Math.max(1, st.r * L);
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [px, py] of st.pts) { a = Math.min(a, px * W); b = Math.min(b, py * H); c = Math.max(c, px * W); d = Math.max(d, py * H); }
  const pad = r * 2 + 4, X0 = Math.max(0, Math.floor(a - pad)), Y0 = Math.max(0, Math.floor(b - pad)), X1 = Math.min(W, Math.ceil(c + pad)), Y1 = Math.min(H, Math.ceil(d + pad)), cw = Math.max(1, X1 - X0), ch = Math.max(1, Y1 - Y0);
  const m = mkC(cw, ch), mg = m.getContext('2d'); mg.strokeStyle = '#fff'; mg.lineCap = mg.lineJoin = 'round'; mg.lineWidth = r * 2;
  mg.beginPath(); st.pts.forEach(([px, py], i) => i ? mg.lineTo(px * W - X0, py * H - Y0) : mg.moveTo(px * W - X0, py * H - Y0)); if (st.pts.length === 1) mg.lineTo(st.pts[0][0] * W - X0 + .1, st.pts[0][1] * H - Y0); mg.stroke();
  if (!st.sub && !st.noFill) fillHoles(m, X0, Y0, cw, ch, W, H); // tô kín phần bên trong viền
  gselPut(x, m, X0, Y0, st.sub, !st.sub);
  if (!st.sub && x.gsel?.n === 1) toast('Đã chọn vùng — tô / khoanh thêm nếu cần (⌥ để bớt), rồi bấm ✦ Tạo sinh (Enter)');
}
function gselPoly(pts, aiMask, sub) {
  const x = im(); if (!x) return; const G = gselGet(x), W = G.c.width, H = G.c.height, m = mkC(W, H), mg = m.getContext('2d', { willReadFrequently: true });
  if (aiMask) { // AI đã nhận đúng vật thể → lấy đúng vật đó (nới nhẹ cho hết viền)
    mg.filter = `blur(${Math.max(1, Math.max(W, H) * .004).toFixed(1)}px)`; mg.drawImage(aiMask, 0, 0, W, H); mg.filter = 'none';
    const td = mg.getImageData(0, 0, W, H); for (let i = 0; i < td.data.length; i += 4) { const v = td.data[i] > 8 ? 255 : 0; td.data[i] = td.data[i + 1] = td.data[i + 2] = 255; td.data[i + 3] = v; } mg.putImageData(td, 0, 0);
  } else { mg.fillStyle = '#fff'; mg.beginPath(); pts.forEach(([px, py], i) => i ? mg.lineTo(px * W, py * H) : mg.moveTo(px * W, py * H)); mg.closePath(); mg.fill(); }
  gselPut(x, m, 0, 0, sub);
  if (!sub && x.gsel?.n === 1) toast('Đã chọn vùng — khoanh thêm nếu cần (⌥ để bớt), rồi bấm ✦ Tạo sinh (Enter)');
}
const gselMirror = (st, mc) => { if (st.poly && (st.m === 'add' || (st.m === 'sub' && im()?.gsel?.n))) { gselPoly(st.pts, mc, st.m === 'sub'); const h = im()?.gsel?.hist.at(-1); if (h) h.pair = true; } }; // đi kèm một bước trong lịch sử → ⌘Z bỏ cả hai
function gselClear() { const x = im(); if (x) x.gsel = null; gtaskUI(); req(); }
// tách vùng chọn thành các vùng rời nhau (mỗi vùng tạo sinh riêng → AI tập trung, chi tiết rõ hơn)
function gselComps(G, max = 1024) {
  const s = Math.min(1, max / Math.max(G.c.width, G.c.height)), w = Math.max(1, Math.round(G.c.width * s)), h = Math.max(1, Math.round(G.c.height * s));
  const t = mkC(w, h), tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(G.c, 0, 0, w, h); const D = tg.getImageData(0, 0, w, h).data, N = w * h;
  const lab = new Int32Array(N), Q = new Int32Array(N), comps = [];
  for (let i = 0; i < N; i++) { if (lab[i] || D[i * 4 + 3] < 100) continue; const id = comps.length + 1; let qh = 0, qt = 0, a = w, b = h, c = 0, d = 0, n = 0; lab[i] = id; Q[qt++] = i;
    while (qh < qt) { const k = Q[qh++], x = k % w, y = (k / w) | 0; n++; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y;
      for (const j of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, y > 0 ? k - w : -1, y < h - 1 ? k + w : -1]) if (j >= 0 && !lab[j] && D[j * 4 + 3] >= 100) { lab[j] = id; Q[qt++] = j; } }
    if (n >= 3) comps.push({ id, a: a / w, b: b / h, c: (c + 1) / w, d: (d + 1) / h, n }); }
  return comps.map(cp => ({ ...cp, w, h, lab }));
}
function gselDraw(x) {
  const G = x?.gsel || (gselBusy?.x === x ? gselBusy.g : null); if (!G || showOrig) return;
  if (!G.brush) { // vùng khoanh (Pen, Marquee, Lasso): viền "kiến bò" đen–trắng như Photoshop
    if (!G.ants) { const s = Math.min(1, Math.max(ov.width, ov.height) / Math.max(G.c.width, G.c.height)), w = Math.max(1, Math.round(G.c.width * s)), h = Math.max(1, Math.round(G.c.height * s)), t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(G.c, 0, 0, w, h);
      const A = g.getImageData(0, 0, w, h).data, id = g.createImageData(w, h), r = Math.max(1, Math.round(w / 1400)), on = (X, Y) => X >= 0 && Y >= 0 && X < w && Y < h && A[(Y * w + X) * 4 + 3] > 127;
      for (let y = 0; y < h; y++) for (let x2 = 0; x2 < w; x2++) if (on(x2, y) && !(on(x2 - r, y) && on(x2 + r, y) && on(x2, y - r) && on(x2, y + r))) { const o = (y * w + x2) * 4; id.data[o] = id.data[o + 1] = id.data[o + 2] = ((x2 + y) / (r * 5) | 0) & 1 ? 255 : 0; id.data[o + 3] = 255; }
      g.putImageData(id, 0, 0); G.ants = t; }
    octx.drawImage(G.ants, 0, 0, ov.width, ov.height); return; }
  if (!G.tint) { const t = mkC(G.c.width, G.c.height), g = t.getContext('2d'); g.drawImage(G.c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#3b82f6'; g.fillRect(0, 0, t.width, t.height); G.tint = t; }
  octx.save(); octx.globalAlpha = gselBusy ? .3 : .45; octx.drawImage(G.tint, 0, 0, ov.width, ov.height); octx.restore();
}
function tbarCls() { const n = ['gtask', 'ptask', 'ltask'].filter(id => $(id) && !$(id).hidden).length; document.body.classList.toggle('tbar1', n === 1); document.body.classList.toggle('tbar2', n === 2); }
function gtaskUI() {
  const b = $('gtask'); if (!b) return; const x = im(), G = x?.gsel, run = aiBusy && gselBusy?.x === x, on = run || (!!G?.n && !aiBusy); b.hidden = !on; tbarCls(); if (!on) return;
  b.classList.toggle('run', !!run); if (run) { $('gtn').textContent = 'AI đang tạo sinh…'; return; }
  const k = G.items.filter(it => it.o && !it.sub).length, all = G.items.every(it => it.o) && k, r = all || gselComps(G, 256).length; $('gtn').textContent = r + (all ? ' vật đã chọn' : ' vùng đã chọn');
  const it = objLast(G), lv = !!it && it.list.length > 1; $('gtsz').hidden = !lv; if (lv) { $('gtless').disabled = it.at <= 0; $('gtmore').disabled = it.at >= it.list.length - 1; }
}
// ===== ⧉ Tách lớp từ vùng chọn (Layer via Copy của Photoshop): chép phần ảnh trong vùng chọn thành lớp mới nằm ngay trên ảnh gốc =====
let lyEdit = null, lyDrag = null; // lyEdit: mã lớp đang dời / phóng
const lyCur = () => lyEdit ? glOps(im()).find(o => o.gl.id === lyEdit) || null : null;
async function gselLayer() {
  const x = im(), G = x?.gsel; if (!G?.n || aiBusy) return; const cs = gselComps(G); if (!cs.length) return gselClear();
  status('Đang tách lớp…');
  try {
    const full = await hiBase(x), W = full.width, H = full.height; if (x !== im()) return status('');
    const a = Math.min(...cs.map(c => c.a)), b = Math.min(...cs.map(c => c.b)), c = Math.max(...cs.map(c => c.c)), d = Math.max(...cs.map(c => c.d)), pad = Math.ceil(Math.max(W, H) * .002);
    const X0 = Math.max(0, Math.floor(a * W) - pad), Y0 = Math.max(0, Math.floor(b * H) - pad), X1 = Math.min(W, Math.ceil(c * W) + pad), Y1 = Math.min(H, Math.ceil(d * H) + pad), cw = X1 - X0, ch = Y1 - Y0;
    const bmp = mkC(cw, ch), g = bmp.getContext('2d'); g.drawImage(full, X0, Y0, cw, ch, 0, 0, cw, ch); g.globalCompositeOperation = 'destination-in'; g.imageSmoothingQuality = 'high';
    g.drawImage(G.c, X0 / W * G.c.width, Y0 / H * G.c.height, cw / W * G.c.width, ch / H * G.c.height, 0, 0, cw, ch);
    x.lyN = (x.lyN || 0) + 1; const id = 'c' + Date.now().toString(36);
    const op = { t: 'patch', x0: X0 / W, y0: Y0 / H, x1: X1 / W, y1: Y1 / H, bmp, sel: 0, g: ++group, gl: { id, name: 'Lớp ' + x.lyN, copy: true, vars: [bmp], sc: [], n: 1 } };
    x.gsel = null; addOp(op, false, x); commit(x, 'Tách lớp từ vùng chọn'); lpShow(true); lyEditOn(op);
    toast(`Đã tách thành “${op.gl.name}” — kéo để dời, kéo góc để phóng to / thu nhỏ`);
  } catch (err) { console.error(err); toast('Không tách được lớp: ' + err.message); }
  status('');
}
function lyEditOn(op) { lyEdit = op.gl.id; setTool('move'); ltaskUI(); reqOv(); }
function lyDone() { lyEdit = null; ltaskUI(); reqOv(); }
function ltaskUI() { const b = $('ltask'); if (!b) return; const op = lyCur(); b.hidden = !op; tbarCls(); if (op) $('ltn').textContent = op.gl.name; }
async function lyPng() { // mở lớp thành ảnh PNG nền trong suốt ở dải ảnh
  const x = im(), op = lyCur(); if (!op) return; const blob = await new Promise(r => op.bmp.toBlob(r, 'image/png'));
  await importFiles([new File([blob], x.name.replace(/\.[^.]+$/, '') + ` - ${op.gl.name}.png`, { type: 'image/png' })], { layerOf: x.name }); toast('Đã mở lớp thành ảnh riêng ở dải ảnh (nền trong suốt)');
}
function lyDown(e) {
  const op = lyCur(); if (!op || op.off) return false; const b = cv.getBoundingClientRect(), [x, y] = rel(e), near = (a, c) => Math.hypot(e.clientX - b.left - a * b.width, e.clientY - b.top - c * b.height) < 12;
  const o = { x0: op.x0, y0: op.y0, x1: op.x1, y1: op.y1 }; let k = null;
  for (const [cx, cy] of [['x0', 'y0'], ['x1', 'y0'], ['x0', 'y1'], ['x1', 'y1']]) if (near(op[cx], op[cy])) k = [cx, cy];
  if (!k && !(x > op.x0 && x < op.x1 && y > op.y0 && y < op.y1)) return false;
  lyDrag = { op, o, r: { ...o }, k, sx: x, sy: y, moved: false }; return true;
}
function lyMove(e) {
  const d = lyDrag, [x, y] = rel(e), o = d.o; if (!d.moved && Math.hypot((x - d.sx) * cv.width, (y - d.sy) * cv.height) * zoom < 3) return;
  if (!d.moved) { d.moved = true; const X = im(), i = X.ops.indexOf(d.op); X.ops = X.ops.slice(); X.ops[i] = { ...d.op, off: true }; d.tmp = X.ops[i]; opsChanged(X); }
  if (!d.k) { let dx = x - d.sx, dy = y - d.sy; if (e.shiftKey) Math.abs(dx * cv.width) > Math.abs(dy * cv.height) ? dy = 0 : dx = 0; d.r = { x0: o.x0 + dx, x1: o.x1 + dx, y0: o.y0 + dy, y1: o.y1 + dy }; }
  else { // phóng đều, giữ góc đối diện
    const ax = d.k[0] === 'x0' ? o.x1 : o.x0, ay = d.k[1] === 'y0' ? o.y1 : o.y0, vx = (o[d.k[0]] - ax) * cv.width, vy = (o[d.k[1]] - ay) * cv.height, f = Math.min(8, Math.max(.05, ((x - ax) * cv.width * vx + (y - ay) * cv.height * vy) / (vx * vx + vy * vy)));
    const w = (o.x1 - o.x0) * f, h = (o.y1 - o.y0) * f, x0 = d.k[0] === 'x0' ? ax - w : ax, y0 = d.k[1] === 'y0' ? ay - h : ay; d.r = { x0, y0, x1: x0 + w, y1: y0 + h }; }
  reqOv();
}
function lyUp() { const d = lyDrag; lyDrag = null; if (d.moved) glSet(im(), d.tmp, { ...d.r, off: false }, d.k ? 'Phóng lớp' : 'Dời lớp'); reqOv(); }
function lyDraw() {
  const op = lyDrag?.op || lyCur(); if (!op || showOrig) return; const r = lyDrag?.r || op, X = r.x0 * ov.width, Y = r.y0 * ov.height, w = (r.x1 - r.x0) * ov.width, h = (r.y1 - r.y0) * ov.height, lw = Math.max(1.2, ov.width / 1100);
  octx.save(); if (lyDrag?.moved) octx.drawImage(op.bmp, X, Y, w, h);
  octx.strokeStyle = '#33a6ff'; octx.lineWidth = lw; octx.strokeRect(X, Y, w, h); octx.fillStyle = '#fff'; for (const [a, b] of [[X, Y], [X + w, Y], [X, Y + h], [X + w, Y + h]]) { octx.fillRect(a - lw * 3, b - lw * 3, lw * 6, lw * 6); octx.strokeRect(a - lw * 3, b - lw * 3, lw * 6, lw * 6); }
  octx.restore();
}
// ===================== Bộ công cụ kiểu Photoshop =====================
// nhóm công cụ (giống thanh công cụ Photoshop): bấm phím = công cụ đang chọn của nhóm, ⇧ + phím = đổi công cụ trong nhóm,
// bấm chuột phải / giữ chuột vào nút = mở danh sách công cụ của nhóm
const TOOLBOX = [
  { k: 'v', tools: [['move', 'Di chuyển', 'move']] },
  { k: 'm', tools: [['rect', 'Khung chữ nhật', 'rect'], ['ellipse', 'Khung elip', 'ellipse']] },
  { k: 'l', tools: [['lasso', 'Lasso', 'lasso'], ['plasso', 'Lasso đa giác', 'plasso']] },
  { k: 'w', tools: [['subject', 'Chọn vật thể (AI)', 'subject'], ['maskadd', 'Chọn nhanh', 'quick'], ['wand', 'Đũa thần', 'wand']] },
  { k: 'c', tools: [['crop', 'Cắt ảnh', 'crop']] },
  { k: 'i', tools: [['cpick', 'Hút màu', 'pick']] },
  { k: 'j', tools: [['heal', 'Xóa mụn (Spot Healing)', 'heal'], ['erase', 'Gen Fill / Remove', 'gen'], ['patch', 'Patch (vá vùng)', 'patch'], ['redeye', 'Mắt đỏ', 'redeye']] },
  { k: 's', tools: [['clone', 'Clone Stamp (nhân bản)', 'clone']] },
  { k: 'b', tools: [['lbrush', 'Cọ tô mask lớp', 'brush']] },
  { k: 'g', tools: [['lgrad', 'Gradient lớp', 'grad']] },
  { k: '', tools: [['blur', 'Làm mờ', 'blur'], ['sharpen', 'Làm nét', 'sharp'], ['push', 'Smudge / Đẩy dáng', 'push']] },
  { k: 'o', tools: [['dodge', 'Dodge (làm sáng)', 'dodge'], ['burn', 'Burn (làm tối)', 'burn'], ['sponge', 'Sponge (bão hòa màu)', 'sponge']] },
  { k: 'p', tools: [['pen', 'Pen', 'pen']] },
  { k: '', tools: [['bulge', 'Phóng to vùng (Liquify)', 'bulge']] },
  { k: 'z', tools: [['zoom', 'Thu phóng', 'zoom']] }
];
const ICO = { move: '<path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/>', rect: '<rect x="4" y="5" width="16" height="14" stroke-dasharray="3 2"/>', ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6.5" stroke-dasharray="3 2"/>',
  lasso: '<path d="M7 18c-3-2-4-6-1-9s10-4 13 0-1 9-6 9c-2 0-3 1-3 3"/>', plasso: '<path d="M5 17 4 8l8-4 8 5-3 9-7 1"/><path d="M10 19v3" />', subject: '<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 2"/><path d="M12 7a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM7 19c1-3 3-4 5-4s4 1 5 4"/>',
  quick: '<path d="M4 20c4-1 6-3 7-6"/><circle cx="15" cy="9" r="5" stroke-dasharray="3 2"/>', wand: '<path d="m3 21 12-12"/><path d="m14 4 1-2 1 2 2 1-2 1-1 2-1-2-2-1zM19 10l.6-1.3L21 8l-1.4-.7L19 6l-.6 1.3L17 8l1.4.7z"/>', crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2"/>',
  pick: '<path d="m2 22 2-1 9-9-2-2-9 9zM14 4l6 6M17 2a2.8 2.8 0 0 1 4 4l-3 3-4-4z"/>', heal: '<circle cx="12" cy="12" r="7"/><path d="M12 8v8M8 12h8"/>', gen: '<path d="m7 21-4-4 10-10 8 8-6 6z"/><path d="M7 21h12"/><path d="M18 2v4M16 4h4"/>',
  patch: '<path d="M4 15c-1-4 2-8 7-8s8 3 7 7"/><path d="M8 19h12M17 16l3 3-3 3"/>', redeye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/>', clone: '<path d="M9 3h6v5l3 3H6l3-3zM5 13h14v4H5zM7 21h10"/>',
  brush: '<path d="M18 2l4 4-10 10-4-4zM8 12c-3 0-5 2-5 5 0 1-1 3-2 3 2 1 5 1 7-1s2-5 0-7"/>', grad: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18" opacity=".5"/>', blur: '<path d="M12 2c4 5 7 9 7 13a7 7 0 0 1-14 0c0-4 3-8 7-13z"/>',
  sharp: '<path d="M12 2 4 22h16z"/>', push: '<path d="M4 18c3-8 8-12 16-12"/><path d="m15 3 5 3-3 5"/>', dodge: '<circle cx="9" cy="9" r="6"/><path d="m13 13 8 8"/>', burn: '<path d="M8 22c0-5 4-6 4-10M6 12a6 6 0 1 1 12 0c0 3-2 6-6 6"/>', sponge: '<rect x="4" y="6" width="16" height="12" rx="4"/><circle cx="9" cy="11" r="1"/><circle cx="14" cy="13" r="1"/><circle cx="16" cy="9" r="1"/>',
  pen: '<path d="M12 19 19 12l3 3-7 7z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18z"/><path d="M2 2l7.6 7.6"/><circle cx="11" cy="11" r="2"/>', bulge: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>', zoom: '<circle cx="10" cy="10" r="7"/><path d="m21 21-6-6M7 10h6M10 7v6"/>' };
const SHORT = { move: 'Di chuyển', rect: 'Khung', ellipse: 'Elip', lasso: 'Lasso', plasso: 'Đa giác', subject: 'Vật thể', maskadd: 'Chọn nhanh', wand: 'Đũa thần', crop: 'Cắt', cpick: 'Hút màu', heal: 'Xóa mụn', erase: 'Gen Fill', patch: 'Patch', redeye: 'Mắt đỏ', clone: 'Clone', lbrush: 'Cọ mask', lgrad: 'Gradient', blur: 'Làm mờ', sharpen: 'Làm nét', push: 'Đẩy dáng', dodge: 'Dodge', burn: 'Burn', sponge: 'Sponge', pen: 'Pen', bulge: 'Phóng to', zoom: 'Thu phóng' };
const TB = () => work === 'ps' ? PSBOX : TOOLBOX, TICO = n => PSICO[n] || ICO[n];
const toolInfo = m => { for (const g of TB()) { const t = g.tools.find(t => t[0] === m); if (t) return [...t, g]; } return null; };
function railBuild0() {
  const r = $('rail'), old = $('pstools'); r.dataset.box = work === 'ps' ? 'ps' : ''; r.innerHTML = TB().map((g, i) => { const t = g.tools.find(q => q[0] === g.cur) || g.tools[0]; g.cur = t[0]; return `<button data-g="${i}" data-m="${t[0]}" class="${g.tools.length > 1 ? 'multi' : ''}" title="${t[1]}${g.k ? ' (' + g.k.toUpperCase() + ')' : ''}${t[3] && getLang() === 'vi' ? ' · ' + t[3] : ''}"><svg viewBox="0 0 24 24">${TICO(t[2])}</svg><span>${SHORT[t[0]] || t[1]}</span></button>`; }).join('') + '<div id="flyout" hidden></div>'; if (old) r.append(old);
  const fly = $('flyout'); let hold = 0;
  const openFly = b => { const g = TB()[+b.dataset.g]; if (g.tools.filter(t => toolOK(t[0])).length < 2) return; fly.innerHTML = g.tools.filter(t => toolOK(t[0])).map(t => `<button data-m="${t[0]}" class="${t[0] === tool ? 'on' : ''}" title="${getLang() === 'vi' ? t[3] || '' : ''}"><svg viewBox="0 0 24 24">${TICO(t[2])}</svg><span>${t[1]}</span><kbd>${g.k ? (g.tools.length > 1 && work !== 'ps' ? '⇧' : '') + g.k.toUpperCase() : ''}</kbd></button>`).join(''); const rr = b.getBoundingClientRect(); fly.style.top = rr.top + 'px'; fly.style.left = rr.right + 4 + 'px'; fly.hidden = false; };
  r.querySelectorAll('button[data-g]').forEach(b => {
    b.onclick = () => { if (!fly.hidden && fly.dataset.g === b.dataset.g) return; setTool(b.dataset.m); };
    b.oncontextmenu = e => { e.preventDefault(); fly.dataset.g = b.dataset.g; openFly(b); };
    b.onpointerdown = () => { clearTimeout(hold); hold = setTimeout(() => { fly.dataset.g = b.dataset.g; openFly(b); }, 380); };
    b.onpointerup = b.onpointerleave = () => clearTimeout(hold);
  });
  fly.onclick = e => { const b = e.target.closest('button'); if (!b) return; fly.hidden = true; setTool(b.dataset.m); };
}
function railBuild() { railBuild0(); addEventListener('pointerdown', e => { const fly = $('flyout'); if (fly && !fly.hidden && !e.target.closest('#flyout') && !e.target.closest('#rail')) fly.hidden = true; }, true); workUI(); }
function railMark(m) { try { railMark0(m); } catch {} }
function railMark0(m) {
  const info = toolInfo(m); if (info) { const g = info.at(-1), i = TB().indexOf(g), b = document.querySelector(`#rail button[data-g="${i}"]`); g.cur = m; if (b) { b.dataset.m = m; b.title = info[1] + (g.k ? ` (${g.k.toUpperCase()}${g.tools.length > 1 && work !== 'ps' ? ' · ⇧' + g.k.toUpperCase() + ' đổi' : ''})` : '') + (work === 'ps' && info[3] && getLang() === 'vi' ? ' · ' + info[3] : ''); b.querySelector('svg').innerHTML = TICO(info[2]); b.querySelector('span').textContent = SHORT[m] || info[1]; } }
  queueMicrotask(() => document.querySelectorAll('#rail button[data-g]').forEach(b => b.classList.toggle('on', b.dataset.m === tool)));
}
// ---------- Lasso đa giác: bấm từng điểm, bấm đúp / bấm điểm đầu / Enter để khép ----------
function plassoDown(e, x, y) {
  if (!mstroke || mstroke.kind !== 'plasso') { const gs = selMode === 'gen' && e.altKey, m = e.altKey && !gs ? 'sub' : selMode; mstroke = { m, gsub: gs, poly: true, kind: 'plasso', pts: [[x, y], [x, y]], r: .004, soft: 0, smart: $('msmart').checked && m !== 'glass', ...(m === 'glass' ? { color: hexRGB($('gcolor').value) } : {}), t: performance.now() }; return reqOv(); }
  const P = mstroke.pts, f = P[0], b = cv.getBoundingClientRect(), nearFirst = P.length > 3 && Math.hypot((x - f[0]) * b.width, (y - f[1]) * b.height) < 10, dbl = performance.now() - mstroke.t < 330;
  mstroke.t = performance.now(); if (nearFirst || dbl) return plassoClose(); P[P.length - 1] = [x, y]; P.push([x, y]); reqOv();
}
function plassoClose() { const st = mstroke; if (!st) return; st.pts.pop(); if (st.pts.length > 2 && Math.hypot((st.pts.at(-1)[0] - st.pts.at(-2)[0]) * cv.width, (st.pts.at(-1)[1] - st.pts.at(-2)[1]) * cv.height) < 2) st.pts.pop(); mstroke = null; finishSel(st); setTool('move'); }
// ---------- Đũa thần (Magic Wand): chọn vùng cùng màu ----------
function wandAt(nx, ny, mode) {
  const x = im(); if (!x) return; const src = x.prev, w = src.width, h = src.height, D = src.data, tol = +$('wtol').value * 2.55, cont = $('wcont').checked;
  const sx = Math.min(w - 1, (nx * w) | 0), sy = Math.min(h - 1, (ny * h) | 0), o = (sy * w + sx) * 4, R = D[o], G = D[o + 1], B = D[o + 2], ok = i => Math.max(Math.abs(D[i] - R), Math.abs(D[i + 1] - G), Math.abs(D[i + 2] - B)) <= tol;
  const M = new Uint8Array(w * h);
  if (cont) { const Q = new Int32Array(w * h); let qh = 0, qt = 0; Q[qt++] = sy * w + sx; M[sy * w + sx] = 1; while (qh < qt) { const k = Q[qh++], px = k % w; for (const j of [px > 0 ? k - 1 : -1, px < w - 1 ? k + 1 : -1, k - w, k + w]) if (j >= 0 && j < w * h && !M[j] && ok(j * 4)) { M[j] = 1; Q[qt++] = j; } } }
  else for (let j = 0; j < w * h; j++) if (ok(j * 4)) M[j] = 1;
  const c = mkC(w, h), g = c.getContext('2d'), id = g.createImageData(w, h); for (let j = 0; j < M.length; j++) if (M[j]) { id.data[j * 4] = id.data[j * 4 + 1] = id.data[j * 4 + 2] = id.data[j * 4 + 3] = 255; } g.putImageData(id, 0, 0);
  const G2 = gselGet(x), m = mkC(G2.c.width, G2.c.height); m.getContext('2d').drawImage(c, 0, 0, m.width, m.height);
  const t = gselTrim(m), fresh = mode !== 'sub' && !mods.shift && !mods.alt; if (!t) return; // bấm thường = vùng mới; ⇧ = thêm; ⌥ = bớt (như Photoshop)
  gselSet(x, [...(fresh ? [] : G2.items), { ...t, sub: mode === 'sub' }]); toast('Đã chọn vùng cùng màu — ⇧ bấm thêm · ⌥ bấm bớt · rồi chọn ✦ Tạo sinh hoặc ⧉ Tách lớp');
}
// ---------- Cắt ảnh (Crop) ----------
let cropEd = null;
const CROP_R = { free: 0, orig: -1, '1:1': 1, '4:5': .8, '5:4': 1.25, '2:3': 2 / 3, '3:2': 1.5, '9:16': 9 / 16, '16:9': 16 / 9 };
function cropStart() { const x = im(); const c = x?.params.crop; cropEd = c ? { ...c } : { x0: 0, y0: 0, x1: 1, y1: 1 }; reqOv(); }
function cropRatio() { const v = CROP_R[$('cratio').value]; const x = im(); return v === -1 ? 1 : v ? v / (x.fw / x.fh) : 0; } // tỉ lệ trên tọa độ 0..1
function cropFit(r, k) { // giữ tỉ lệ khi kéo góc
  const q = cropRatio(); if (!q) return r; let w = r.x1 - r.x0, h = r.y1 - r.y0; if (Math.abs(w) / Math.abs(h || 1e-6) > q) w = Math.sign(w || 1) * Math.abs(h) * q; else h = Math.sign(h || 1) * Math.abs(w) / q;
  if (k?.[0] === 'x0') r.x0 = r.x1 - w; else r.x1 = r.x0 + w; if (k?.[1] === 'y0') r.y0 = r.y1 - h; else r.y1 = r.y0 + h; return r;
}
function cropDown(e, x, y) {
  if (!cropEd) cropStart(); const c = cropEd, b = cv.getBoundingClientRect(), near = (a, d) => Math.hypot(e.clientX - b.left - a * b.width, e.clientY - b.top - d * b.height) < 14; let k = null;
  for (const kk of [['x0', 'y0'], ['x1', 'y0'], ['x0', 'y1'], ['x1', 'y1']]) if (near(c[kk[0]], c[kk[1]])) k = kk;
  if (k) c.drag = { k, o: { ...c } }; else if (x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1) c.drag = { move: 1, sx: x, sy: y, o: { ...c } }; else c.drag = { make: 1, sx: x, sy: y };
}
function cropMove(e) {
  const c = cropEd, d = c.drag, [x, y] = rel(e).map(v => Math.min(1, Math.max(0, v)));
  if (d.move) { const w = d.o.x1 - d.o.x0, h = d.o.y1 - d.o.y0; c.x0 = Math.min(1 - w, Math.max(0, d.o.x0 + x - d.sx)); c.y0 = Math.min(1 - h, Math.max(0, d.o.y0 + y - d.sy)); c.x1 = c.x0 + w; c.y1 = c.y0 + h; }
  else if (d.make) { const r = cropFit({ x0: d.sx, y0: d.sy, x1: x, y1: y }); c.x0 = Math.min(r.x0, r.x1); c.x1 = Math.max(r.x0, r.x1); c.y0 = Math.min(r.y0, r.y1); c.y1 = Math.max(r.y0, r.y1); }
  else { const r = { ...d.o }; r[d.k[0]] = x; r[d.k[1]] = y; cropFit(r, d.k); c.x0 = Math.max(0, Math.min(r.x0, r.x1)); c.x1 = Math.min(1, Math.max(r.x0, r.x1)); c.y0 = Math.max(0, Math.min(r.y0, r.y1)); c.y1 = Math.min(1, Math.max(r.y0, r.y1)); }
  reqOv();
}
function cropApply() { const x = im(), c = cropEd; if (!x || !c) return; const full = c.x1 - c.x0 > .999 && c.y1 - c.y0 > .999, tiny = c.x1 - c.x0 < .01 || c.y1 - c.y0 < .01; if (tiny) return toast('Khung cắt quá nhỏ');
  x.params.crop = full ? null : { x0: +c.x0.toFixed(5), y0: +c.y0.toFixed(5), x1: +c.x1.toFixed(5), y1: +c.y1.toFixed(5) }; commit(x, full ? 'Bỏ cắt ảnh' : 'Cắt ảnh'); cropEd = null; setTool('move'); req();
  toast(full ? 'Đã bỏ cắt ảnh' : `Đã cắt ảnh còn ${Math.round((c.x1 - c.x0) * x.fw)}×${Math.round((c.y1 - c.y0) * x.fh)} px — ảnh xuất ra theo khung này`); }
function cropCancel() { cropEd = null; setTool('move'); reqOv(); }
$('cratio')?.addEventListener('change', () => { if (!cropEd) return; const q = cropRatio(); if (!q) return reqOv(); const c = cropEd, cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2; let w = c.x1 - c.x0, h = c.y1 - c.y0; if (w / h > q) w = h * q; else h = w / q; // khung lớn nhất theo tỉ lệ, giữ tâm
  const x0 = Math.min(1 - w, Math.max(0, cx - w / 2)), y0 = Math.min(1 - h, Math.max(0, cy - h / 2)); cropEd = { x0, y0, x1: x0 + w, y1: y0 + h }; reqOv(); });
$('capply')?.addEventListener('click', cropApply); $('ccancel')?.addEventListener('click', cropCancel); $('creset')?.addEventListener('click', () => { cropEd = { x0: 0, y0: 0, x1: 1, y1: 1 }; reqOv(); });
// ---------- Cọ chỉnh trực tiếp (Clone Stamp, Blur, Sharpen, Dodge, Burn, Sponge) ----------
// tô xong là tính ở độ phân giải gốc rồi dán thành một bước chỉnh (hoàn tác được, xuất ảnh đúng nét)
let bstroke = null, cloneSrc = null, cloneOff = null;
const BRUSH_OPS = { clone: 'Clone Stamp', blur: 'Làm mờ', sharpen: 'Làm nét', dodge: 'Dodge', burn: 'Burn', sponge: 'Sponge' };
function boxBlurImg(D, w, h, r) { const out = new Float32Array(D.length), t = new Float32Array(D.length); for (let c = 0; c < 3; c++) { for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += D[(y * w + Math.min(w - 1, Math.max(0, x))) * 4 + c]; for (let x = 0; x < w; x++) { t[(y * w + x) * 4 + c] = s / (2 * r + 1); s += D[(y * w + Math.min(w - 1, x + r + 1)) * 4 + c] - D[(y * w + Math.max(0, x - r)) * 4 + c]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[(Math.min(h - 1, Math.max(0, y)) * w + x) * 4 + c]; for (let y = 0; y < h; y++) { out[(y * w + x) * 4 + c] = s / (2 * r + 1); s += t[(Math.min(h - 1, y + r + 1) * w + x) * 4 + c] - t[(Math.max(0, y - r) * w + x) * 4 + c]; } } } return out; }
async function brushOp(st) {
  const x = im(); if (!x || st.pts.length < 1) return; status(BRUSH_OPS[st.kind] + '…');
  try {
    const full = await hiBase(x), W = full.width, H = full.height, L = Math.max(W, H), r = Math.max(1, st.r * L);
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [px, py] of st.pts) { a = Math.min(a, px * W); b = Math.min(b, py * H); c = Math.max(c, px * W); d = Math.max(d, py * H); }
    const pad = r * 1.6 + 4, X0 = Math.max(0, Math.floor(a - pad)), Y0 = Math.max(0, Math.floor(b - pad)), X1 = Math.min(W, Math.ceil(c + pad)), Y1 = Math.min(H, Math.ceil(d + pad)), cw = X1 - X0, ch = Y1 - Y0; if (cw < 2 || ch < 2) return status('');
    const m = mkC(cw, ch), mg = m.getContext('2d', { willReadFrequently: true }); mg.filter = `blur(${(r * .28).toFixed(1)}px)`; mg.strokeStyle = '#fff'; mg.lineCap = mg.lineJoin = 'round'; mg.lineWidth = r * 1.55;
    mg.beginPath(); st.pts.forEach(([px, py], i) => i ? mg.lineTo(px * W - X0, py * H - Y0) : mg.moveTo(px * W - X0, py * H - Y0)); if (st.pts.length === 1) mg.lineTo(st.pts[0][0] * W - X0 + .1, st.pts[0][1] * H - Y0); mg.stroke();
    const M = mg.getImageData(0, 0, cw, ch).data, fg = full.getContext('2d', { willReadFrequently: true }), I = fg.getImageData(X0, Y0, cw, ch), D = I.data, out = new ImageData(cw, ch), O = out.data, s = st.s;
    let SRC = null; if (st.kind === 'clone') { const ox = Math.round(st.off[0] * W), oy = Math.round(st.off[1] * H), t = mkC(cw, ch); t.getContext('2d').drawImage(full, X0 + ox, Y0 + oy, cw, ch, 0, 0, cw, ch); SRC = t.getContext('2d').getImageData(0, 0, cw, ch).data; }
    const BL = st.kind === 'blur' ? boxBlurImg(D, cw, ch, Math.max(1, Math.round(r * .18))) : st.kind === 'sharpen' ? boxBlurImg(D, cw, ch, Math.max(1, Math.round(L / 1500))) : null;
    const rng = $('trange')?.value || 'mid', spm = $('spmode')?.value || 'sat';
    for (let i = 0; i < D.length; i += 4) {
      const mk = M[i + 3] / 255 * (M[i] / 255); if (mk <= .003) continue; let R = D[i], G = D[i + 1], Bc = D[i + 2];
      if (st.kind === 'clone') { if (!SRC[i + 3]) continue; R = SRC[i]; G = SRC[i + 1]; Bc = SRC[i + 2]; }
      else if (st.kind === 'blur') { R = BL[i]; G = BL[i + 1]; Bc = BL[i + 2]; }
      else if (st.kind === 'sharpen') { const k = 1.6; R += (R - BL[i]) * k; G += (G - BL[i + 1]) * k; Bc += (Bc - BL[i + 2]) * k; }
      else if (st.kind === 'dodge' || st.kind === 'burn') { const l = (.299 * R + .587 * G + .114 * Bc) / 255, wgt = rng === 'sh' ? (1 - l) ** 2 : rng === 'hi' ? l * l : Math.max(0, 1 - Math.abs(l - .5) * 2) ** .7, e = .9 * wgt; // giữ màu: nhân đều 3 kênh
        const f = st.kind === 'dodge' ? 1 + e : 1 / (1 + e); R *= f; G *= f; Bc *= f; }
      else if (st.kind === 'sponge') { const y = .299 * R + .587 * G + .114 * Bc, f = spm === 'sat' ? 1.6 : .35; R = y + (R - y) * f; G = y + (G - y) * f; Bc = y + (Bc - y) * f; }
      O[i] = R; O[i + 1] = G; O[i + 2] = Bc; O[i + 3] = Math.round(255 * Math.min(1, mk * s * (st.kind === 'clone' ? 1 : st.kind === 'dodge' || st.kind === 'burn' ? .55 : 1)));
    }
    const pc = mkC(cw, ch); pc.getContext('2d').putImageData(out, 0, 0);
    addOp({ t: 'patch', x0: X0 / W, y0: Y0 / H, x1: X1 / W, y1: Y1 / H, bmp: pc, g: ++group }, false, x); commit(x, BRUSH_OPS[st.kind]);
  } catch (err) { console.error(err); toast(BRUSH_OPS[st.kind] + ' gặp lỗi: ' + err.message); }
  status('');
}
// ---------- Mắt đỏ ----------
async function redEye(nx, ny) {
  const x = im(); if (!x) return; const full = await hiBase(x), W = full.width, H = full.height, r = Math.max(4, brushR() * Math.max(W, H)), X0 = Math.max(0, Math.floor(nx * W - r)), Y0 = Math.max(0, Math.floor(ny * H - r)), cw = Math.min(W - X0, Math.ceil(r * 2)), ch = Math.min(H - Y0, Math.ceil(r * 2));
  const I = full.getContext('2d', { willReadFrequently: true }).getImageData(X0, Y0, cw, ch), D = I.data, out = new ImageData(cw, ch), O = out.data; let n = 0;
  for (let y = 0; y < ch; y++) for (let xx = 0; xx < cw; xx++) { const i = (y * cw + xx) * 4, dd = Math.hypot(X0 + xx - nx * W, Y0 + y - ny * H) / r; if (dd > 1) continue; const R = D[i], G = D[i + 1], B = D[i + 2], red = R - (G + B) / 2; if (red < 25 || R < 50) continue; const a = Math.min(1, red / 60) * Math.min(1, (1 - dd) * 3), v = (G + B) / 2 * .8; O[i] = v; O[i + 1] = G * .85; O[i + 2] = B * .85; O[i + 3] = 255 * a; n++; }
  if (!n) return toast('Không thấy màu đỏ ở chỗ bấm — bấm đúng vào con ngươi bị đỏ (đổi cỡ bằng [ ])');
  const pc = mkC(cw, ch); pc.getContext('2d').putImageData(out, 0, 0); addOp({ t: 'patch', x0: X0 / W, y0: Y0 / H, x1: (X0 + cw) / W, y1: (Y0 + ch) / H, bmp: pc, g: ++group }, false, x); commit(x, 'Sửa mắt đỏ');
}
// ---------- Patch: khoanh vùng hỏng rồi kéo tới chỗ da / nền sạch để lấy mẫu (màu tự hòa theo vùng cũ) ----------
let patchSt = null;
const inPoly = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
function patchDown(x, y) { if (patchSt?.phase === 'ready' && inPoly(patchSt.pts, x, y)) { patchSt.phase = 'drag'; patchSt.sx = x; patchSt.sy = y; patchSt.dx = patchSt.dy = 0; return; } patchSt = { phase: 'draw', pts: [[x, y]] }; reqOv(); }
function patchMove(e) { const [x, y] = rel(e); if (patchSt.phase === 'draw') { const l = patchSt.pts.at(-1); if (Math.hypot((x - l[0]) * cv.width, (y - l[1]) * cv.height) > 2 / zoom) patchSt.pts.push([x, y]); } else { patchSt.dx = x - patchSt.sx; patchSt.dy = y - patchSt.sy; } reqOv(); }
async function patchUp() {
  const P = patchSt; if (P.phase === 'draw') { if (P.pts.length < 3) { patchSt = null; return reqOv(); } P.phase = 'ready'; toast('Kéo vùng vừa khoanh tới chỗ sạch để lấy mẫu'); return reqOv(); }
  if (Math.hypot(P.dx * cv.width, P.dy * cv.height) < 3) { P.phase = 'ready'; return reqOv(); }
  const x = im(); patchSt = null; reqOv(); status('Patch…');
  try {
    const full = await hiBase(x), W = full.width, H = full.height; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [px, py] of P.pts) { a = Math.min(a, px * W); b = Math.min(b, py * H); c = Math.max(c, px * W); d = Math.max(d, py * H); }
    const pad = Math.max(6, (c - a + d - b) * .08), X0 = Math.max(0, Math.floor(a - pad)), Y0 = Math.max(0, Math.floor(b - pad)), X1 = Math.min(W, Math.ceil(c + pad)), Y1 = Math.min(H, Math.ceil(d + pad)), cw = X1 - X0, ch = Y1 - Y0, ox = Math.round(P.dx * W), oy = Math.round(P.dy * H);
    const g = full.getContext('2d', { willReadFrequently: true }), T = g.getImageData(X0, Y0, cw, ch).data, sc = mkC(cw, ch); sc.getContext('2d').drawImage(full, X0 + ox, Y0 + oy, cw, ch, 0, 0, cw, ch); const S = sc.getContext('2d').getImageData(0, 0, cw, ch).data;
    const rb = Math.max(2, Math.round(Math.max(cw, ch) / 10)), BT = boxBlurImg(T, cw, ch, rb), BS = boxBlurImg(S, cw, ch, rb);
    const m = mkC(cw, ch), mg = m.getContext('2d', { willReadFrequently: true }); mg.filter = `blur(${Math.max(1.5, pad * .45).toFixed(1)}px)`; mg.fillStyle = '#fff'; mg.beginPath(); P.pts.forEach(([px, py], i) => i ? mg.lineTo(px * W - X0, py * H - Y0) : mg.moveTo(px * W - X0, py * H - Y0)); mg.closePath(); mg.fill();
    const M = mg.getImageData(0, 0, cw, ch).data, out = new ImageData(cw, ch), O = out.data;
    for (let i = 0; i < O.length; i += 4) { const k = M[i + 3] / 255; if (!k || !S[i + 3]) continue; for (let q = 0; q < 3; q++) O[i + q] = S[i + q] + (BT[i + q] - BS[i + q]); O[i + 3] = 255 * k; } // chi tiết từ chỗ lấy mẫu + màu, sáng tối của chỗ cũ
    const pc = mkC(cw, ch); pc.getContext('2d').putImageData(out, 0, 0); addOp({ t: 'patch', x0: X0 / W, y0: Y0 / H, x1: X1 / W, y1: Y1 / H, bmp: pc, g: ++group }, false, x); commit(x, 'Patch');
  } catch (err) { console.error(err); toast('Patch gặp lỗi: ' + err.message); }
  status('');
}
// ---------- vẽ lớp phủ của các công cụ mới ----------
function toolDraw(x) { PS?.draw();
  if (showOrig) return; const W = ov.width, H = ov.height, lw = Math.max(1.2, W / 1000);
  const c = cropEd || (tool !== 'crop' ? x.params.crop : null);
  if (c) { octx.save(); octx.fillStyle = cropEd ? 'rgba(0,0,0,.55)' : 'rgba(11,12,15,.94)'; octx.beginPath(); octx.rect(0, 0, W, H); octx.rect(c.x0 * W, c.y0 * H, (c.x1 - c.x0) * W, (c.y1 - c.y0) * H); octx.fill('evenodd');
    if (cropEd) { const X = c.x0 * W, Y = c.y0 * H, w = (c.x1 - c.x0) * W, h = (c.y1 - c.y0) * H; octx.strokeStyle = 'rgba(255,255,255,.45)'; octx.lineWidth = lw; for (const t of [1 / 3, 2 / 3]) { octx.beginPath(); octx.moveTo(X + w * t, Y); octx.lineTo(X + w * t, Y + h); octx.moveTo(X, Y + h * t); octx.lineTo(X + w, Y + h * t); octx.stroke(); }
      octx.strokeStyle = '#fff'; octx.lineWidth = lw * 1.5; octx.strokeRect(X, Y, w, h); const L = Math.min(w, h) * .08 + lw * 6; octx.lineWidth = lw * 4; for (const [px, py, sx, sy] of [[X, Y, 1, 1], [X + w, Y, -1, 1], [X, Y + h, 1, -1], [X + w, Y + h, -1, -1]]) { octx.beginPath(); octx.moveTo(px + sx * L, py); octx.lineTo(px, py); octx.lineTo(px, py + sy * L); octx.stroke(); } }
    octx.restore(); }
  if (bstroke) { octx.save(); octx.strokeStyle = { clone: '#7fd0ff', blur: '#9aa6ff', sharpen: '#ffd34d', dodge: '#ffffff', burn: '#000000', sponge: '#ff7ad9' }[bstroke.kind]; octx.globalAlpha = .35; octx.lineCap = octx.lineJoin = 'round'; octx.lineWidth = bstroke.r * 2 * Math.max(W, H); octx.beginPath(); bstroke.pts.forEach(([a, b], i) => i ? octx.lineTo(a * W, b * H) : octx.moveTo(a * W, b * H)); if (bstroke.pts.length === 1) octx.lineTo(bstroke.pts[0][0] * W + .1, bstroke.pts[0][1] * H); octx.stroke(); octx.restore(); }
  if (tool === 'clone' && cloneSrc) { const m = lastMouse ? rel(lastMouse) : null, p = bstroke ? [bstroke.pts.at(-1)[0] + bstroke.off[0], bstroke.pts.at(-1)[1] + bstroke.off[1]] : m && cloneOff && $('caligned').checked ? [m[0] + cloneOff[0], m[1] + cloneOff[1]] : cloneSrc; octx.save(); octx.strokeStyle = '#fff'; octx.lineWidth = lw * 1.4; octx.shadowColor = '#000'; octx.shadowBlur = 3; const R = brushR() * Math.max(W, H), px = p[0] * W, py = p[1] * H; octx.beginPath(); octx.arc(px, py, R, 0, 7); octx.moveTo(px - R * .4, py); octx.lineTo(px + R * .4, py); octx.moveTo(px, py - R * .4); octx.lineTo(px, py + R * .4); octx.stroke(); octx.restore(); }
  if (patchSt) { octx.save(); octx.lineWidth = lw * 1.4; octx.setLineDash([lw * 5, lw * 4]); const draw = (dx, dy, col) => { octx.strokeStyle = col; octx.beginPath(); patchSt.pts.forEach(([a, b], i) => i ? octx.lineTo((a + dx) * W, (b + dy) * H) : octx.moveTo((a + dx) * W, (b + dy) * H)); if (patchSt.phase !== 'draw') octx.closePath(); octx.stroke(); };
    draw(0, 0, '#fff'); if (patchSt.phase === 'drag') draw(patchSt.dx, patchSt.dy, '#33a6ff'); octx.restore(); }
  if (mstroke?.kind === 'plasso') { const f = mstroke.pts[0]; octx.save(); octx.fillStyle = '#fff'; octx.fillRect(f[0] * W - lw * 3, f[1] * H - lw * 3, lw * 6, lw * 6); octx.restore(); }
}
function gselGrow(G) { const W = G.c.width, H = G.c.height, c = mkC(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.filter = `blur(${Math.max(1, Math.max(W, H) * .004).toFixed(1)}px)`; g.drawImage(G.c, 0, 0); g.filter = 'none';
  const d = g.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) { const v = d.data[i + 3] > 8 ? 255 : 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = v; } g.putImageData(d, 0, 0); return { ...G, c, tint: null, ants: null }; }
// Vùng do AI chọn sẵn đã ôm đúng vật → xóa luôn, khỏi dò lại từ đầu (đỡ 2–4 giây). Người thì ghi lại các mảnh cơ thể để soát xem AI có vẽ lại không
function trustMask(x, m, x0, y0, w, h) {
  m.__smart = m.__ai = true; const who = x.ai?.matte || x.ai?.seg, Q = 256; if (!who) return; const rd = (c, ...r) => { const t = mkC(Q, Q), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, ...r, 0, 0, Q, Q); return g.getImageData(0, 0, Q, Q).data; };
  const M = rd(m, 0, 0, m.width, m.height), P = rd(who, x0 * who.width, y0 * who.height, w * who.width, h * who.height), u = new Uint8Array(Q * Q); let a = 0, b = 0; for (let i = 0; i < u.length; i++) if (M[i * 4 + 3] > 127) { a++; if (P[i * 4] > 128 && P[i * 4 + 3] > 128) { b++; u[i] = 1; } } if (b > a * .5) m.__body = [u];
}
async function gselRun() {
  const x = im(); let G = x?.gsel; if (!G?.n || aiBusy) return;
  const G0 = G; if (G.items.some(it => it.o)) G = gselGrow(G); // vật do AI chọn có mép sát → nới nhẹ cho hết viền
  let comps = gselComps(G); if (!comps.length) return gselClear();
  // vùng nào nằm sát nhau (khung lấy mẫu chồng lên nhau) → gộp làm một
  const grow = (r, k) => ({ a: r.a - k, b: r.b - k, c: r.c + k, d: r.d + k }), hit = (p, q) => p.a < q.c && q.a < p.c && p.b < q.d && q.b < p.d;
  let groups = comps.map(c => ({ ids: [c.id], a: c.a, b: c.b, c: c.c, d: c.d })), merged = true;
  while (merged) { merged = false; for (let i = 0; i < groups.length && !merged; i++) for (let j = i + 1; j < groups.length; j++) if (hit(grow(groups[i], .01), grow(groups[j], .01))) { const p = groups[i], q = groups[j]; groups[i] = { ids: [...p.ids, ...q.ids], a: Math.min(p.a, q.a), b: Math.min(p.b, q.b), c: Math.max(p.c, q.c), d: Math.max(p.d, q.d) }; groups.splice(j, 1); merged = true; break; } }
  const { w, h, lab } = comps[0];
  aiBusy = true; const tok = ++genTok; lastErase = null; lastGen = { k: 'gsel', x }; gselBusy = { x, g: G0 }; x.gsel = null; fillBtns(); req();
  toast(`AI đang tạo sinh ${groups.length > 1 ? groups.length + ' vùng' : 'vùng đã chọn'}… (Esc để hủy)`);
  const done = [];
  try {
    const full = await hiBase(x), W = full.width, H = full.height, L = Math.max(W, H);
    // lượt 1: phương án đầu tiên cho mọi vùng (thấy kết quả sớm) · lượt 2: các phương án còn lại
    for (const [gi, gr] of groups.entries()) {
      if (tok !== genTok) break;
      const a = gr.a * W, b = gr.b * H, c = gr.c * W, d = gr.d * H, pad = Math.max(Math.max(c - a, d - b) * .6, L * .02);
      const X0 = Math.max(0, Math.floor(a - pad)), Y0 = Math.max(0, Math.floor(b - pad)), X1 = Math.min(W, Math.ceil(c + pad)), Y1 = Math.min(H, Math.ceil(d + pad)), cw = X1 - X0, ch = Y1 - Y0;
      // mặt nạ riêng của vùng này (ở độ phân giải nhãn) → phóng lên khung cắt
      const lm = mkC(w, h), lg = lm.getContext('2d'), id = lg.createImageData(w, h), set = new Set(gr.ids); for (let i = 0; i < w * h; i++) if (set.has(lab[i])) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = id.data[i * 4 + 3] = 255; } lg.putImageData(id, 0, 0);
      const src = mkC(G.c.width, G.c.height), sg = src.getContext('2d'); sg.drawImage(G.c, 0, 0); sg.globalCompositeOperation = 'destination-in'; sg.drawImage(lm, 0, 0, src.width, src.height); // giữ nét gốc 2048 px, chỉ trong vùng này
      const m = mkC(cw, ch), mg = m.getContext('2d', { willReadFrequently: true }); mg.imageSmoothingQuality = 'high'; mg.drawImage(src, X0 / W * src.width, Y0 / H * src.height, cw / W * src.width, ch / H * src.height, 0, 0, cw, ch);
      const md = mg.getImageData(0, 0, cw, ch); for (let i = 0; i < md.data.length; i += 4) { const v = md.data[i + 3] > 60 ? 255 : 0; md.data[i] = md.data[i + 1] = md.data[i + 2] = 255; md.data[i + 3] = v; } mg.putImageData(md, 0, 0); if (sdc().trust && G0.items.length && G0.items.every(it => it.o)) trustMask(x, m, X0 / W, Y0 / H, cw / W, ch / H);
      const gl = await genFirst(x, full, X0, Y0, cw, ch, m, tok, groups.length > 1 ? ` vùng ${gi + 1}/${groups.length}` : ''); if (gl) done.push(gl);
    }
    for (const gl of done) { if (tok !== genTok) break; await moreVars(x, gl, full, gl.n - 1, tok, true); }
  } catch (err) { if (tok === genTok) { console.error(err); toast('Generative Fill gặp lỗi: ' + err.message); if (!x.gsel && !done.length) x.gsel = G0; } }
  if (tok === genTok) { gselBusy = null; aiBusy = false; status(''); fillBtns(); glUI(); req(); if (done.length) setTool('move'); if (done.length > 1) toast(`Đã tạo sinh ${done.length} vùng — mỗi vùng một lớp, AI chọn sẵn phương án đẹp nhất (★)`); }
}
function genPoly(pts, aiMask, sub) { return gpre() ? gselPoly(pts, aiMask, sub) : genPolyNow(pts, aiMask); }
async function genPolyNow(pts, aiMask) {
  const x = im(); if (!x || aiBusy) return; aiBusy = true; const tok = ++genTok; lastErase = null; lastGen = { k: 'poly', pts, aiMask, x }; fillBtns(); toast('AI đang tạo nội dung cho vùng đã khoanh… (Esc để hủy)'); status('Generative Fill…');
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
    await genRun(x, full, X0, Y0, cw, ch, m, tok);
  } catch (err) { if (tok !== genTok) return; console.error(err); toast('Generative Fill gặp lỗi: ' + err.message); }
  aiBusy = false; status(''); fillBtns(); glUI(); req(); if (glOps(x).length) setTool('move');
}
// AI nhận diện vật thể trong vùng anh khoanh (Segment Anything): vùng khoanh chỉ là "gợi ý", AI tự tìm đúng mép vật thể
const useSam = st => samOK() && $('msam')?.checked !== false && (st.poly ? ['add', 'sub', 'gen'].includes(st.m) : ['add', 'sub'].includes(st.m) && st.smart);
function plainCommit(x, st) { // cách cũ: lấy đúng vùng khoanh
  if (st.m === 'gen') return genPoly(st.pts, null, st.gsub);
  x.params.mask = [...(x.params.mask || []), st]; gselMirror(st); commit(x, st.pen ? 'Pen' : undefined); invalidateHi(); x.draft = null; req();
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
    if (st.m === 'gen') { picking = false; status(''); return genPoly(st.pts, mc, st.gsub); }
    const id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    if (!x.ai) { await analyzeImg(x); if (!x.ai) { picking = false; status(''); return plainCommit(x, st); } } // vừa mở ảnh, AI chưa đọc xong → chờ một chút
    x.ai.obj = x.ai.obj || {}; x.ai.obj[id] = mc;
    x.params.objSel = [...(x.params.objSel || []), { m: st.m, x: (a + c) / 2, y: (b + d) / 2, id }];
    gselMirror(st, mc); commit(x, st.m === 'sub' ? 'Bỏ vật thể (AI)' : 'Chọn vật thể (AI)'); invalidateHi(); x.draft = null; x.cache.dirty = false; req();
    toast(st.m === 'sub' ? 'AI đã bỏ đúng vật thể trong vùng khoanh' : 'AI đã chọn đúng vật thể trong vùng khoanh');
  } catch (err) { console.error(err); picking = false; status(''); return plainCommit(x, st); }
  picking = false; status('');
}
// ↻ Tạo phương án khác cho lần Generative Fill vừa rồi (giống nút Variations của Photoshop)
function regen() {
  const x = im(), gop = glOps(x).filter(o => o.gl.job).at(-1); if (gop && !aiBusy) return glMore(x, gop);
  if (!lastGen || lastGen.x !== x || aiBusy || lastGen.k === 'var') return toast('Chưa có lần Generative Fill nào để tạo lại');
  if (x.hist[x.hi]?.label === 'Generative Fill') undo();
  lastGen.k === 'poly' ? genPolyNow(lastGen.pts, lastGen.aiMask) : eraseStroke(lastGen.st);
}
$('regen')?.addEventListener('click', regen);
$('gencancel')?.addEventListener('click', genCancel);
$('gtgo')?.addEventListener('click', () => gselRun());
$('ptsel')?.addEventListener('click', () => penMake(null)); $('ptgen')?.addEventListener('click', () => penMake(null, true)); $('ptsub')?.addEventListener('click', () => penMake('sub')); $('ptclr')?.addEventListener('click', penClear); $('gtclr')?.addEventListener('click', gselClear); $('gtlay')?.addEventListener('click', () => work === 'ps' ? PS.viaCopy() : gselLayer()); $('gtcut')?.addEventListener('click', gselCut); $('gtcol')?.addEventListener('click', () => { addLayer(false); gselClear(); openSec('color'); }); $('gtinv')?.addEventListener('click', gselInvert); $('gtless')?.addEventListener('click', () => objSize(-1)); $('gtmore')?.addEventListener('click', () => objSize(1)); $('gtstop')?.addEventListener('click', genCancel); $('ptlay')?.addEventListener('click', () => penMake(null, 'layer')); $('ltpng')?.addEventListener('click', lyPng); $('ltdone')?.addEventListener('click', lyDone);
if ($('gpre')) { $('gpre').checked = store.get('mira.gpre') !== '0'; $('gpre').onchange = () => { store.set('mira.gpre', $('gpre').checked ? '1' : '0'); if (!$('gpre').checked) gselClear(); optsBar(); }; }
// ===== Lớp chỉnh màu có mask =====
function gselGray(x, w, h) { const c = mkC(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(x.gsel.c, 0, 0, w, h); c.nz = true; return c; } // vùng chọn → canvas xám
function selAlpha(x) { // vùng chọn hiện tại (vùng đang khoanh, không có thì lấy chủ thể đã tách) → canvas xám
  if (x.gsel?.n) return gselGray(x, x.prev.width, x.prev.height);
  const A = x.ai ? E.personAlpha(x.prev, x.ai, x.params, x.cache) : null; if (!A) return null;
  const w = x.prev.width, h = x.prev.height, c = mkC(w, h), g = c.getContext('2d'), id = g.createImageData(w, h), D = id.data;
  let nz = 0; for (let j = 0; j < A.length; j++) { const o = j * 4; D[o] = D[o + 1] = D[o + 2] = A[j]; D[o + 3] = 255; if (A[j] > 127) nz++; } g.putImageData(id, 0, 0); c.nz = nz > A.length * .001; return c;
}
function addLayer(inv) { setWork('color', 'layer');
  const x = im(); if (!x) return; const m = selAlpha(x); if (!m || !m.nz) return toast('Chưa có vùng chọn — hãy bấm phím A rồi chọn vật thể trên ảnh trước');
  const id = 'l' + Date.now().toString(36), n = (x.params.layers?.length || 0) + 1; (x.lmask ||= {})[id] = m;
  x.params.layers = [...(x.params.layers || []), { id, name: (inv ? 'Nền ' : 'Lớp ') + n, on: true, inv: !!inv, op: 100, p: E.layerDefaults() }];
  layerSel = x.params.layers.length - 1; commit(x, inv ? 'Thêm lớp cho nền' : 'Thêm lớp chỉnh màu'); loadParams(); req();
  toast(`Đã tạo ${x.params.layers[layerSel].name} — giờ các thanh màu chỉ chỉnh vùng này`);
}
function layersUI() {
  const x = im(), box = $('lyrs'); if (!box) return; const L = x?.params.layers || [];
  if (layerSel >= L.length) layerSel = -1;
  const used = l => JSON.stringify({ ...E.layerDefaults(), ...l.p, tv: 0 }) !== JSON.stringify({ ...E.layerDefaults(), tv: 0 });
  box.innerHTML = [...L.map((l, i) => `<div class="lrow ${layerSel === i ? 'on' : ''} ${l.on ? '' : 'off'}" data-i="${i}"><button data-a="eye" class="lck ${l.on ? 'on' : ''}" title="Ẩn / hiện lớp" aria-pressed="${!!l.on}">${l.on ? '✓' : ''}</button><canvas class="lthumb" width="40" height="28"></canvas><span class="lname" title="Nhấp đúp để đổi tên">${esc(l.name)}</span>${used(l) ? `<i class="lad" title="Lớp này đã có chỉnh màu">${SI.sl}</i>` : ''}<span class="lpc">${l.op ?? 100}%</span></div>`).reverse(), `<div class="lrow base ${layerSel < 0 ? 'on' : ''}" data-i="-1"><span class="lname">Lớp ảnh gốc</span></div>`].join('');
  box.querySelectorAll('.lrow').forEach(r => {
    const i = +r.dataset.i, l = L[i], cv2 = r.querySelector('canvas');
    if (cv2 && !x.lmask?.[l.id] && (l.g || l.full)) { const W = E.layerWeight({ width: 40, height: 28, data: new Uint8ClampedArray(40 * 28 * 4).fill(128) }, { ...l, rl: null, rh: null, op: 100 }, null), g = cv2.getContext('2d'), id = g.createImageData(40, 28); W.forEach((v, j) => { id.data[j * 4] = id.data[j * 4 + 1] = id.data[j * 4 + 2] = v * 255; id.data[j * 4 + 3] = 255; }); g.putImageData(id, 0, 0); }
    if (cv2 && x.lmask?.[l.id]) { const g = cv2.getContext('2d'); g.drawImage(x.lmask[l.id], 0, 0, 40, 28); if (l.inv) { g.globalCompositeOperation = 'difference'; g.fillStyle = '#fff'; g.fillRect(0, 0, 40, 28); } }
    r.ondblclick = e => { if (!l || !e.target.closest('.lname')) return; const n = r.querySelector('.lname'), q = document.createElement('input'); q.className = 'lren'; q.value = l.name; n.replaceWith(q); q.focus(); q.select(); let end = false; const go = ok => { if (end) return; end = true; if (ok && q.value.trim()) { l.name = q.value.trim().slice(0, 40); commit(x, 'Đổi tên lớp'); } loadParams(); }; q.onclick = ev => ev.stopPropagation(); q.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Enter') go(true); if (ev.key === 'Escape') go(false); }; q.onblur = () => go(true); };
    r.onclick = e => { if (e.detail > 1) return;
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'eye') { l.on = !l.on; commit(x, l.on ? 'Hiện lớp' : 'Ẩn lớp'); }
      else if (a === 'inv') { l.inv = !l.inv; commit(x, 'Đảo mask lớp'); }
      else if (a === 'upd') { const m = selAlpha(x); if (!m?.nz) return toast('Chưa có vùng chọn'); (x.lmask ||= {})[l.id] = m; x.lmaskW = null; commit(x, 'Cập nhật mask lớp'); toast('Đã thay mask của ' + l.name); }
      else if (a === 'del') { x.params.layers = L.filter((_, k) => k !== i); layerSel = -1; commit(x, 'Xóa lớp'); }
      else layerSel = i;
      invalidateHi(); loadParams(); req();
    };
  });
  const lay = curLayer(x); document.querySelectorAll('.lyname').forEach(b => b.textContent = lay ? lay.name : 'Toàn ảnh'); document.querySelectorAll('.lyind').forEach(d => d.classList.toggle('on', !!lay)); $('ly-op').disabled = !lay; $('ly-opw').classList.toggle('dis', !lay); $('ly-op').value = lay ? lay.op ?? 100 : 100; $('o-ly-op').textContent = $('ly-op').value; fillRange($('ly-op')); for (const b of ['lyminus', 'lycomb', 'lyref', 'lyopt']) $(b).disabled = !lay;
  // thanh không áp được cho lớp (vùng sáng/tối, độ trong, làm nét…) tạm khóa khi đang chỉnh một lớp
  document.querySelectorAll('#p-light input[data-k], #p-detail input[data-k]').forEach(el => { const off = !!lay && !E.LAYER_KEYS.includes(lkBase(el.dataset.k)); el.disabled = off; el.closest('.row')?.classList.toggle('dis', off); });
}
$('ly-add').onclick = () => addLayer(false); $('ly-addinv').onclick = () => addLayer(true);
$('ly-op').oninput = () => { const l = curLayer(); if (!l) return; l.op = +$('ly-op').value; $('o-ly-op').textContent = l.op; const pc = $('lyrs').querySelector('.lrow.on .lpc'); if (pc) pc.textContent = l.op + '%'; interacting(); req(); };
$('ly-op').onchange = () => { commit(im(), 'Độ mờ lớp'); invalidateHi(); };

// ===== ⌘J: tách vùng đang chọn thành một lớp riêng (giống Layer via Copy của Photoshop) =====
async function layerViaCopy() {
  const x = im(); if (!x) return; if (!x.ai || !E.personAlpha(x.prev, x.ai, x.params, x.cache)) return toast('Chưa có vùng chọn — hãy chọn chủ thể / vật thể trước khi bấm ⌘J');
  toast('Đang tách vùng chọn thành lớp mới…'); status('⌘J: đang tạo lớp…');
  try {
    await fixMatte(x); const job = await workerJob(x), r = await rw.call({ ...job, type: 'export', p: { ...x.params, bgmode: 'transparent' }, max: FULLMAX, mime: 'image/png', quality: 1 });
    const n = images.filter(q => q.layerOf === x.name).length + 1, name = x.name.replace(/\.[^.]+$/, '') + ` - Lớp ${n}.png`;
    await importFiles([new File([r.buf], name, { type: 'image/png' })], { layerOf: x.name });
    toast(`Đã tạo “${name}” ở dải ảnh — nền trong suốt, đổi nền / chỉnh màu / xuất PNG như một lớp riêng`);
  } catch (err) { console.error(err); toast('Không tách được lớp: ' + err.message); }
  status('');
}
// Thông tin tác giả, bản quyền, chính sách (menu Giao diện)
if (window.native?.showDoc) {
  document.querySelectorAll('#docs button').forEach(b => b.onclick = () => b.dataset.doc === 'about' ? window.native.showAbout() : window.native.showDoc(b.dataset.doc));
  window.native.appInfo().then(i => { $('appinfo').textContent = `Mira Studio ${i.version} · ${i.copyright}`; $('ver').textContent = 'v' + i.version; }).catch(() => {});
} else $('docs-w').style.display = 'none';
// ===== Thông tin (tác giả, điều khoản, quyền riêng tư, bản quyền) & ☕ Ủng hộ nhà phát triển (giống Download Driver AI) =====
if (window.native?.showDoc) {
  $('infobtn').onclick = () => { window.native.appInfo().then(i => { $('abver').textContent = (getLang() === 'vi' ? 'Phiên bản ' : 'Version ') + i.version; $('abcopy').textContent = i.copyright; }).catch(() => {}); $('about').showModal(); };
  $('about').querySelectorAll('.ab-docs button[data-doc]').forEach(b => b.onclick = () => window.native.showDoc(b.dataset.doc));
  $('abupd').onclick = () => { $('about').close(); $('ver').click(); };
  $('abclose').onclick = () => $('about').close(); $('abdon').onclick = () => { $('about').close(); openDonate(); };
} else { $('infobtn').hidden = true; }
// ===== 💬 Góp ý cho tác giả (giống Download Driver AI) =====
const LOGS = []; { const push = (k, a) => { LOGS.push(new Date().toISOString().slice(11, 19) + ' ' + k + ' ' + [...a].map(v => v?.stack || v?.message || (typeof v === 'object' ? (() => { try { return JSON.stringify(v); } catch { return String(v); } })() : String(v))).join(' ').slice(0, 300)); if (LOGS.length > 40) LOGS.shift(); };
  const ce = console.error.bind(console), cw = console.warn.bind(console); console.error = (...a) => { push('ERR', a); ce(...a); }; console.warn = (...a) => { push('WARN', a); cw(...a); };
  addEventListener('error', e => push('ERR', [e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno])); addEventListener('unhandledrejection', e => push('ERR', [e.reason])); }
const FB = { type: 'idea', imgs: [], folder: null };
function fbImgs() { $('fbThumbs').innerHTML = FB.imgs.map((u, i) => `<div class="fb-th"><img src="${u}" alt=""><button type="button" data-i="${i}" title="Bỏ ảnh này">✕</button></div>`).join(''); $('fbThumbs').querySelectorAll('button').forEach(b => b.onclick = () => { FB.imgs.splice(+b.dataset.i, 1); fbImgs(); }); }
async function fbAdd(files) {
  for (const f of [...files].filter(f => f.type.startsWith('image/')).slice(0, 6 - FB.imgs.length)) {
    const bmp = await createImageBitmap(f), s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = mkC(Math.round(bmp.width * s), Math.round(bmp.height * s)); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    FB.imgs.push(c.toDataURL(f.type === 'image/png' && s === 1 ? 'image/png' : 'image/jpeg', .88));
  }
  fbImgs();
}
if (window.native?.feedbackSend) {
  document.querySelectorAll('#fbType button').forEach(b => b.onclick = () => { FB.type = b.dataset.v; document.querySelectorAll('#fbType button').forEach(q => q.classList.toggle('on', q === b)); });
  $('fbbtn').onclick = () => { $('fbAfter').hidden = true; $('fb').showModal(); $('fbText').focus(); };
  $('fbShot').hidden = !window.native.feedbackShot; $('fbShot').onclick = async () => { if (FB.imgs.length >= 6) return toast('Tối đa 6 ảnh'); $('fb').close(); try { await new Promise(r => setTimeout(r, 350)); const u = await window.native.feedbackShot(); if (u) await fbAdd([await (await fetch(u)).blob()]); } catch (e) { console.error('chụp cửa sổ', e); toast('Chưa chụp được cửa sổ, bạn thêm ảnh bằng nút bên cạnh nhé'); } $('fb').showModal(); }; // tạm đóng hộp thoại để chụp đúng màn hình đang lỗi
  $('fbAdd').onclick = () => $('fbFile').click(); $('fbFile').onchange = e => { fbAdd(e.target.files); e.target.value = ''; };
  const dz = $('fbDrop'); dz.ondragover = e => { e.preventDefault(); e.stopPropagation(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = e => { e.preventDefault(); e.stopPropagation(); dz.classList.remove('over'); fbAdd(e.dataTransfer.files); };
  $('fb').addEventListener('paste', e => { const fs = [...(e.clipboardData?.items || [])].filter(i => i.type.startsWith('image/')).map(i => i.getAsFile()).filter(Boolean); if (fs.length) { e.preventDefault(); e.stopPropagation(); fbAdd(fs); } });
  $('fbCancel').onclick = () => $('fb').close(); $('fbDone').onclick = () => { $('fbAfter').hidden = true; $('fb').close(); };
  $('fbRecopy').onclick = async () => { if (await window.native.feedbackCopy(FB.folder)) toast('Đã chép ảnh — nhấn ⌘V trên trang GitHub'); };
  $('fbOpenImgs').onclick = () => window.native.feedbackOpen(FB.folder);
  $('fbSend').onclick = async () => {
    const text = $('fbText').value.trim(); if (!text) { $('fbText').focus(); return toast('Hãy viết nội dung góp ý'); }
    $('fbSend').disabled = true; $('fbSend').textContent = 'Đang gửi…';
    try {
      const r = await window.native.feedbackSend({ type: FB.type, text, contact: $('fbContact').value.trim(), log: $('fbLog').checked, logText: LOGS.join('\n'), lang: getLang(), images: FB.imgs });
      FB.folder = r.folder; $('fbText').value = ''; FB.imgs = []; fbImgs(); toast('Đã mở trang GitHub — bấm “Submit new issue” để gửi. Cảm ơn bạn! ❤');
      if (r.images) { $('fbRecopy').hidden = !r.copied; $('fbAfter').hidden = false; $('fbAfter').scrollIntoView({ block: 'nearest' }); } else $('fb').close();
    } catch (err) { toast('Chưa gửi được: ' + err.message); }
    $('fbSend').disabled = false; $('fbSend').textContent = 'Gửi góp ý';
  };
} else $('fbbtn').hidden = true;
let dnSeq = 0;
async function dnPick(btn) {
  document.querySelectorAll('#dnAmts button').forEach(b => b.classList.toggle('on', b === btn));
  const amt = +btn.dataset.amt || 0, img = $('dnQr'), box = $('dnBox'), my = ++dnSeq;
  $('dnAmtNote').textContent = amt ? 'Quét bằng app ngân hàng, MoMo hoặc ZaloPay — số tiền đã điền sẵn, chỉ cần bấm Xác nhận.' : 'Quét mã rồi tự nhập số tiền bạn muốn.';
  box.classList.add('loading');
  try { const src = await window.native.donateQr(amt); if (my !== dnSeq) return; img.src = src; img.hidden = false; $('dnOffline').hidden = true; }
  catch { if (my !== dnSeq) return; if (!img.src) { img.hidden = true; $('dnOffline').hidden = false; } }
  box.classList.remove('loading');
}
document.querySelectorAll('#dnAmts button').forEach(b => b.onclick = () => dnPick(b));
function openDonate() {
  if (!window.native?.donateQr) return; const done = !!store.get('mira.donated');
  $('dnThanks').hidden = !done; $('dnDone').hidden = done; if (!$('donate').open) $('donate').showModal();
  dnPick(document.querySelector('#dnAmts button.on') || document.querySelector('#dnAmts button'));
}
$('donbtn').onclick = openDonate; if (!window.native?.donateQr) $('donbtn').hidden = true;
$('dnClose').onclick = () => $('donate').close();
$('dnDone').onclick = () => { store.set('mira.donated', Date.now()); $('donate').close(); toast('❤ Cảm ơn anh/chị đã ủng hộ! App sẽ không tự hiện bảng này nữa.'); };
$('dnCopy').onclick = () => navigator.clipboard?.writeText($('dnAcc').textContent).then(() => toast('Đã chép số tài khoản')).catch(() => {});
// tự mời ủng hộ (giống DDA) — nhẹ nhàng hơn: tối đa 1 lần/ngày, sau khi mở app 1 phút, chưa ủng hộ, không đang bận
// đợi người dùng ngừng tay 8 giây mới hiện, không bật lên giữa lúc đang tô, kéo hay bấm chọn
if (window.native?.donateQr) { let act = Date.now(), held = false; for (const e of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel']) addEventListener(e, ev => { act = Date.now(); held = !!ev.buttons; }, { capture: true, passive: true });
  const ask = () => { const last = +store.get('mira.donAsk', 0); if (store.get('mira.donated') || Date.now() - last < 864e5) return; if (held || aiBusy || Date.now() - act < 8000 || document.querySelector('dialog[open]')) return setTimeout(ask, 3000); store.set('mira.donAsk', Date.now()); openDonate(); }; setTimeout(ask, 60000); }
// ===== Thông báo cập nhật: hỏi GitHub lúc mở app, mỗi giờ và khi quay lại app; có bản mới → khung thông báo ở mọi màn hình (đang ở app khác thì thêm thông báo của máy) =====
let updInfo = null, updRun = false, updAt = 0;
const updErr = e => 'Cập nhật chưa được: ' + String(e.message).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
const updLines = t => String(t || '').split('\n').filter(l => /^[-*] /.test(l)).slice(0, 3).map(l => { l = l.slice(2).replace(/[*`]/g, '').trim(); return l.length > 110 ? l.slice(0, 108).trimEnd() + '…' : l; });
const updReady = () => { $('upds').textContent = 'Bản mới đã sẵn sàng. Dự án được lưu lại rồi app tự mở lại.'; $('updgo').textContent = 'Mở lại ngay'; $('updgo').hidden = false; };
function updShow(i, manual) {
  if (updRun) return; updInfo = i; const v = $('ver'); if (v && i) { v.textContent = 'v' + i.current + (i.newer ? ` → ${i.latest}` : ''); v.classList.toggle('new', !!i.newer); v.title = i.newer ? `Có bản mới ${i.latest} — bấm để cập nhật` : 'Phiên bản đang dùng — bấm để kiểm tra cập nhật'; }
  const b = $('upd'); if (!i?.newer) { b.hidden = true; return; }
  const lt = store.get('mira.updLater', {}); if (!manual && (store.get('mira.updOn', true) === false || lt.v === i.latest && Date.now() - lt.t < 864e5)) return; // Để sau: nhắc lại sau một ngày
  $('updt').textContent = `Đã có Mira Studio ${i.latest}`; $('upds').textContent = `Anh đang dùng bản ${i.current}.` + (i.canInstall ? ' App tải ngầm, anh vẫn làm việc bình thường.' : ' Bấm Có gì mới để tải bản mới.');
  $('updgo').textContent = 'Cập nhật ngay'; $('updgo').hidden = !i.canInstall; if (i.ready) updReady();
  const L = updLines(i.notes); $('updl').hidden = !L.length; $('updl').replaceChildren(...L.map(t => { const li = document.createElement('li'); li.dataset.raw = '1'; li.textContent = t; return li; }));
  b.querySelector('.ub').hidden = false; b.querySelector('.ubar').hidden = true; b.hidden = false;
  if (!manual && !document.hasFocus() && store.get('mira.updNote', '') !== i.latest) { store.set('mira.updNote', i.latest); window.native.updateNotify?.({ title: `Đã có Mira Studio ${i.latest}`, body: L[0] || 'Bấm để mở Mira và cập nhật.' }).catch(() => {}); } // mỗi bản chỉ báo một lần
}
async function updCheck(manual) {
  if (!window.native?.updateCheck) return; if (manual) $('updst').textContent = 'Đang kiểm tra…'; updAt = Date.now();
  try { const i = await window.native.updateCheck(); if (manual) { store.set('mira.updLater', {}); $('updst').textContent = i.newer ? `Có bản mới ${i.latest}` : `Đang dùng bản mới nhất (${i.current})`; } updShow(i, manual); return true; }
  catch (err) { updAt = 0; if (manual) $('updst').textContent = 'Không kiểm tra được (mạng?)'; return false; }
}
if (window.native?.updateCheck) {
  $('updchk').onclick = () => updCheck(true);
  $('updon').checked = store.get('mira.updOn', true) !== false; $('updon').onchange = e => { store.set('mira.updOn', e.target.checked); if (e.target.checked) updCheck(false); else if (!updRun) $('upd').hidden = true; };
  $('ver').onclick = async () => { const ok = await updCheck(true); if (!ok) toast('Không kiểm tra được cập nhật (mạng?)'); else if (!updInfo.newer) toast(`Anh đang dùng bản mới nhất (${updInfo.current})`); };
  $('updlater').onclick = () => { store.set('mira.updLater', { v: updInfo?.latest || '', t: Date.now() }); $('upd').hidden = true; };
  $('updnotes').onclick = () => { if (updInfo?.url?.startsWith('https://github.com/')) window.open(updInfo.url); };
  $('updgo').onclick = async () => {
    const b = $('upd'), ub = b.querySelector('.ub'), bar = b.querySelector('.ubar'); if (updRun) return;
    if (updInfo?.ready) { // đã có sẵn bản mới: lưu rồi mở lại
      if (projBusy()) return toast('Đang xử lý hoặc xuất ảnh, chờ xong rồi mở lại nhé');
      try { if (sesReady && (images.length || proj)) await sesFlush(); if (sesBad) return toast('Chưa lưu được dự án nên chưa mở lại. Hãy dọn bớt ổ cứng rồi thử lại', 9000); ub.hidden = true; $('upds').textContent = 'App đang mở lại…'; await window.native.updateRestart(); }
      catch (err) { ub.hidden = false; $('upds').textContent = updErr(err); }
      return;
    }
    updRun = true; ub.hidden = true; bar.hidden = false; $('updbar').style.width = '0'; $('upds').textContent = 'Đang tải bản mới… 0%';
    try { await window.native.updateInstall(); updInfo.ready = true; updReady(); }
    catch (err) { $('upds').textContent = updErr(err); }
    updRun = false; ub.hidden = false; bar.hidden = true;
  };
  window.native.onUpdateProgress(p => { if (!updRun) return; $('updbar').style.width = Math.round(p.p * 100) + '%'; $('upds').textContent = p.phase === 'download' ? `Đang tải bản mới… ${Math.round(p.p * 100)}%` : 'Đang kiểm tra bản mới…'; });
  window.native.onUpdateOpen?.(() => { if (updInfo?.newer) updShow(updInfo, true); });
  const again = async () => { if (!await updCheck(false)) setTimeout(() => updCheck(false), 5 * 60e3); }; // mất mạng: 5 phút sau thử lại
  setTimeout(again, 5000); setInterval(again, 3600e3);
  addEventListener('focus', () => { if (updAt && Date.now() - updAt > 18e5) updCheck(false); }); addEventListener('online', () => setTimeout(() => updCheck(false), 3000));
}
let aiAcneOn = false;
async function aiAcne() {
  const x = im(); if (!x || aiBusy) return; if (!x.ai?.faces?.length) return toast('AI chưa thấy khuôn mặt nào trong ảnh');
  aiBusy = aiAcneOn = true; $('aiacne').disabled = true; const ops = [];
  try {
    const full = await hiBase(x), W = full.width, H = full.height, fg = full.getContext('2d', { willReadFrequently: true }), g = ++group;
    for (let n = 0; n < x.ai.faces.length; n++) {
      const f = x.ai.faces[n]; toast(`AI đang xóa mụn khuôn mặt ${n + 1}/${x.ai.faces.length}…`); await new Promise(r => setTimeout(r, 30));
      let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
      const px = (c - a) * W * .12, py = (d - b) * H * .12;
      const X0 = Math.max(0, Math.floor(a * W - px)), Y0 = Math.max(0, Math.floor(b * H - py)), X1 = Math.min(W, Math.ceil(c * W + px)), Y1 = Math.min(H, Math.ceil(d * H + py)), cw = X1 - X0, ch = Y1 - Y0;
      if (cw < 24 || ch < 24) continue;
      const mask = E.blemishMask(fg.getImageData(X0, Y0, cw, ch), x.ai, { W, H, ox: X0, oy: Y0 }, .75, x.params.keepMole ?? 1); if (!mask) continue;
      // vá bằng màu da sạch xung quanh + kết cấu da thật lấy từ vùng bên cạnh (độ phân giải gốc) → không nhòe, không mất lỗ chân lông
      const fwF = E.faceWidth([f], { W, H, ox: 0, oy: 0 }) || cw * .8, healed = E.healPatch(fg.getImageData(X0, Y0, cw, ch), mask, fwF);
      const m = mkC(cw, ch); m.getContext('2d').putImageData(healed, 0, 0);
      const op = { t: 'patch', x0: X0 / W, y0: Y0 / H, x1: (X0 + cw) / W, y1: (Y0 + ch) / H, bmp: m, g }; ops.push(op);
    }
    if (x === im()) { if (ops.length) { ops.forEach(op => addOp(op)); commit(); setTool('move'); toast(`Đã xóa mụn bằng AI trên ${ops.length} khuôn mặt`); } else toast('AI không thấy nốt mụn rõ nào'); }
  } catch (err) { console.error(err); toast('AI xóa mụn gặp lỗi: ' + err.message); }
  aiBusy = aiAcneOn = false; renderList();
}
$('aiacne').onclick = aiAcne;
document.querySelectorAll('.tbtn').forEach(b => b.onclick = () => setTool(tool === b.dataset.m ? 'move' : b.dataset.m));
$('selsubj').onclick = () => { const x = im(); if (!x?.ai) return toast('AI chưa phân tích xong'); x.subjL = subjOf(x); if (!x.subjL.some(o => o.faces)) return toast('AI chưa thấy người nào có khuôn mặt'); x.subjL.forEach(o => o.on = o.faces > 0); x.params.subjOff = x.subjL.filter(o => !o.on).map(o => [o.cx, o.cy]); commit(); invalidateHi(); x.draft = null; maskView = true; req(); subjList(); toast('Đã chọn chủ thể: chỉ giữ người'); };
let viewMode = 'red';
document.querySelectorAll('#vmode button').forEach(b => b.onclick = () => { viewMode = b.dataset.v; document.querySelectorAll('#vmode button').forEach(q => q.classList.toggle('on', q === b)); maskView = true; $('vshow').checked = true; ovA.A = null; req(); });
$('vshow').onchange = e => { maskView = e.target.checked; req(); };
$('cutpng').onclick = () => openExport('pngcut');
// ================= Pen Tool (giống Photoshop) =================
// Một "đường" gồm nhiều đường con (subpath); mỗi đường con: điểm neo theo tỉ lệ 0..1, tay nắm ra (hx, hy) / vào (ix, iy) tính từ điểm neo.
// Bấm: điểm góc · kéo: điểm cong · ⇧: thẳng 45° · ⌥: bẻ / đổi điểm · Space khi kéo: dời điểm · bấm lên đường: thêm điểm · bấm điểm: xóa
// ⌘ kéo: dời điểm / tay nắm / cả đường · bấm điểm đầu: khép đường (đường vẫn sửa được) · ⌘↵ hoặc ↵: tạo vùng chọn · ⌘Z: hoàn tác bước Pen
const pen = { subs: [], drag: null, hover: null, hist: [] };
const penAct = () => pen.subs.find(s => !s.closed) || null; // đường con đang vẽ dở
const penAny = () => pen.subs.some(s => s.pts.length);
const penClosed = () => pen.subs.filter(s => s.closed && s.pts.length >= 2);
function penSnap() { pen.hist.push(JSON.stringify(pen.subs)); if (pen.hist.length > 80) pen.hist.shift(); }
function penUndo() { if (!pen.hist.length) return false; pen.subs = JSON.parse(pen.hist.pop()); pen.drag = null; ptaskUI(); reqOv(); return true; }
function penClear() { if (penAny()) penSnap(); pen.subs = []; pen.drag = null; pen.hover = null; ptaskUI(); reqOv(); }
const bez = (a, b, t) => { const c1x = a.x + a.hx, c1y = a.y + a.hy, c2x = b.x + b.ix, c2y = b.y + b.iy, u = 1 - t; return [u * u * u * a.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * b.y]; };
const segs = s => { const n = s.pts.length, out = []; for (let i = 0; i < n - 1 + (s.closed ? 1 : 0); i++) out.push([i, (i + 1) % n]); return out; };
// tìm thứ dưới con trỏ: tay nắm > điểm neo > đoạn đường (đơn vị điểm ảnh màn hình)
function penHit(e) {
  const b = cv.getBoundingClientRect(), X = e.clientX, Y = e.clientY, sx = v => b.left + v * b.width, sy = v => b.top + v * b.height, R = 9;
  for (let s = pen.subs.length - 1; s >= 0; s--) for (let i = pen.subs[s].pts.length - 1; i >= 0; i--) {
    const p = pen.subs[s].pts[i];
    if ((p.hx || p.hy) && Math.hypot(X - sx(p.x + p.hx), Y - sy(p.y + p.hy)) < R) return { s, i, kind: 'out' };
    if ((p.ix || p.iy) && Math.hypot(X - sx(p.x + p.ix), Y - sy(p.y + p.iy)) < R) return { s, i, kind: 'in' };
  }
  for (let s = 0; s < pen.subs.length; s++) for (let i = 0; i < pen.subs[s].pts.length; i++) { const p = pen.subs[s].pts[i]; if (Math.hypot(X - sx(p.x), Y - sy(p.y)) < R) return { s, i, kind: 'anchor' }; }
  let best = null;
  for (let s = 0; s < pen.subs.length; s++) for (const [i, j] of segs(pen.subs[s])) {
    const a = pen.subs[s].pts[i], c = pen.subs[s].pts[j];
    for (let k = 1; k < 40; k++) { const t = k / 40, [qx, qy] = bez(a, c, t), d = Math.hypot(X - sx(qx), Y - sy(qy)); if (d < 6 && (!best || d < best.d)) best = { s, i, t, d, kind: 'seg' }; }
  }
  return best;
}
// tách đoạn Bezier tại t (de Casteljau) → thêm điểm mà đường không đổi dáng
function penSplit(s, i, t) {
  const S = pen.subs[s], a = S.pts[i], j = (i + 1) % S.pts.length, b = S.pts[j], L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const P0 = [a.x, a.y], P1 = [a.x + a.hx, a.y + a.hy], P2 = [b.x + b.ix, b.y + b.iy], P3 = [b.x, b.y];
  const A = L(P0, P1), Bm = L(P1, P2), C = L(P2, P3), D = L(A, Bm), E2 = L(Bm, C), M = L(D, E2);
  const straight = !a.hx && !a.hy && !b.ix && !b.iy;
  if (!straight) { a.hx = A[0] - a.x; a.hy = A[1] - a.y; b.ix = C[0] - b.x; b.iy = C[1] - b.y; }
  const n = { x: M[0], y: M[1], ix: straight ? 0 : D[0] - M[0], iy: straight ? 0 : D[1] - M[1], hx: straight ? 0 : E2[0] - M[0], hy: straight ? 0 : E2[1] - M[1] };
  S.pts.splice(i + 1, 0, n); return i + 1;
}
// ⇧: giữ góc 45° so với điểm trước (tính trên điểm ảnh thật để không lệch theo tỉ lệ ảnh)
function snap45(ox, oy, x, y) { const W = cv.width, H = cv.height, dx = (x - ox) * W, dy = (y - oy) * H, a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4, r = Math.hypot(dx, dy) * Math.cos(Math.atan2(dy, dx) - a); return [ox + Math.cos(a) * r / W, oy + Math.sin(a) * r / H]; }
function penDown(e, x, y) {
  if (selMode === 'glass' && !im().ai?.seg && !im().ai?.matte) return toast('AI chưa tách xong nền ảnh này');
  const now = performance.now(), lc = pen.lastClick; pen.lastClick = { t: now, cx: e.clientX, cy: e.clientY };
  const act = penAct();
  // bấm đúp = khép đường đang vẽ
  if (lc && now - lc.t < 380 && Math.hypot(e.clientX - lc.cx, e.clientY - lc.cy) < 8 && !e.altKey && !e.metaKey && act) { pen.lastClick = null; pen.drag = null; if (act.pts.length >= 3) { const last = act.pts.at(-1), prev = act.pts.at(-2); if (prev && Math.hypot((last.x - prev.x) * cv.width, (last.y - prev.y) * cv.height) < 2 && !last.hx && !last.hy) act.pts.pop(); act.closed = true; } ptaskUI(); reqOv(); return; }
  const h = penHit(e);
  if (e.metaKey || e.ctrlKey) { // ⌘ = chọn trực tiếp: dời điểm neo, tay nắm, hoặc cả đường con
    if (!h) return; penSnap();
    if (h.kind === 'anchor') { const p = pen.subs[h.s].pts[h.i]; pen.drag = { s: h.s, i: h.i, mode: 'move', sx: x, sy: y, ox: p.x, oy: p.y }; return; }
    if (h.kind === 'seg') { pen.drag = { s: h.s, mode: 'all', sx: x, sy: y, orig: pen.subs[h.s].pts.map(p => [p.x, p.y]) }; return; }
    pen.drag = { s: h.s, i: h.i, mode: h.kind, sym: false }; return;
  }
  if (h?.kind === 'out' || h?.kind === 'in') { penSnap(); pen.drag = { s: h.s, i: h.i, mode: h.kind, sym: !e.altKey }; return; } // kéo tay nắm (⌥ = bẻ riêng)
  if (h?.kind === 'anchor') {
    const S = pen.subs[h.s], p = S.pts[h.i];
    if (act && S === act && h.i === 0 && S.pts.length >= 2 && !e.altKey) { penSnap(); S.closed = true; pen.drag = { s: h.s, i: 0, mode: 'out', sym: true, fresh: 1, close: 1 }; ptaskUI(); reqOv(); return; } // bấm điểm đầu = khép (kéo để uốn)
    if (act && S === act && h.i === S.pts.length - 1 && !e.altKey) { penSnap(); pen.drag = { s: h.s, i: h.i, mode: 'out', sym: false, fresh: 1 }; return; } // bấm điểm cuối: kéo tay nắm ra cho đoạn tiếp
    penSnap();
    if (e.altKey) { // ⌥ bấm: điểm cong ↔ góc nhọn; ⌥ kéo trên điểm nhọn: kéo ra tay nắm mới
      if (p.hx || p.hy || p.ix || p.iy) { p.hx = p.hy = p.ix = p.iy = 0; reqOv(); return; }
      pen.drag = { s: h.s, i: h.i, mode: 'out', sym: true }; return;
    }
    pen.drag = { s: h.s, i: h.i, mode: 'move', sx: x, sy: y, ox: p.x, oy: p.y, del: 1 }; return; // bấm = xóa điểm, kéo = dời điểm
  }
  if (h?.kind === 'seg' && !e.altKey) { penSnap(); const k = penSplit(h.s, h.i, h.t); const p = pen.subs[h.s].pts[k]; pen.drag = { s: h.s, i: k, mode: 'move', sx: x, sy: y, ox: p.x, oy: p.y }; ptaskUI(); reqOv(); return; } // bấm lên đường = thêm điểm
  // thêm điểm mới vào đường đang vẽ (hoặc bắt đầu đường con mới)
  penSnap();
  let S = act; if (!S) { S = { pts: [], closed: false }; pen.subs.push(S); }
  if (e.shiftKey && S.pts.length) [x, y] = snap45(S.pts.at(-1).x, S.pts.at(-1).y, x, y);
  S.pts.push({ x, y, hx: 0, hy: 0, ix: 0, iy: 0 }); pen.drag = { s: pen.subs.indexOf(S), i: S.pts.length - 1, mode: 'out', sym: true, fresh: 1, lx: x, ly: y }; pen.hover = null; ptaskUI(); reqOv();
}
function penMoveDrag(e, x, y) {
  const d = pen.drag, S = pen.subs[d.s]; if (!S) return; const p = S.pts[d.i];
  if (d.mode === 'all') { S.pts.forEach((q, k) => { q.x = d.orig[k][0] + x - d.sx; q.y = d.orig[k][1] + y - d.sy; }); d.moved = 1; reqOv(); return; }
  if (spaceDown && d.fresh) { p.x += x - (d.lx ?? x); p.y += y - (d.ly ?? y); d.lx = x; d.ly = y; reqOv(); return; } // giữ Space: dời điểm đang đặt
  d.lx = x; d.ly = y;
  if (d.mode === 'move') { if (d.del && Math.hypot((x - d.sx) * cv.width, (y - d.sy) * cv.height) < 3 / zoom) return; d.del = 0; let nx = d.ox + x - d.sx, ny = d.oy + y - d.sy; const q = S.pts[d.i - 1]; if (e.shiftKey && q) [nx, ny] = snap45(q.x, q.y, nx, ny); p.x = nx; p.y = ny; }
  else if (d.mode === 'out') { let [hx, hy] = e.shiftKey ? snap45(p.x, p.y, x, y) : [x, y]; p.hx = hx - p.x; p.hy = hy - p.y; if (d.sym && !(d.fresh && e.altKey)) { p.ix = -p.hx; p.iy = -p.hy; } }
  else { let [ix, iy] = e.shiftKey ? snap45(p.x, p.y, x, y) : [x, y]; p.ix = ix - p.x; p.iy = iy - p.y; if (d.sym) { p.hx = -p.ix; p.hy = -p.iy; } }
  reqOv();
}
function penUp() { // nhả chuột
  const d = pen.drag; pen.drag = null; if (!d) return;
  if (d.mode === 'move' && d.del) { const S = pen.subs[d.s]; S.pts.splice(d.i, 1); if (S.pts.length < 2 && S.closed) S.closed = false; if (!S.pts.length) pen.subs.splice(d.s, 1); }
  if (d.close) toast('Đã khép đường — sửa tiếp được, rồi bấm Tạo vùng chọn (⌘↵)');
  ptaskUI(); reqOv();
}
// lấy mẫu đường cong Bezier thành đa giác (đường con đang vẽ dở coi như khép lại)
function penPoly(S) {
  const P = S.pts, out = [], n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n]; if (i === n - 1 && n < 3) break;
    const straight = !a.hx && !a.hy && !b.ix && !b.iy, N = straight ? 1 : 24;
    for (let k = 0; k < N; k++) out.push(bez(a, b, k / N));
  }
  return out;
}
function penMake(force, run) {
  const x = im(); if (!x) return;
  const subs = pen.subs.filter(s => s.pts.length >= 3); if (!subs.length) return toast('Cần ít nhất 3 điểm để tạo vùng chọn');
  const m = force || selMode, gsub = m === 'sub';
  const polys = subs.map(penPoly); penSnap(); pen.subs = []; pen.drag = null; pen.hover = null; ptaskUI();
  if (m !== 'glass') { // đường Pen là vùng chọn chính xác, độc lập với chủ thể AI đã tách → sau đó chọn Tạo sinh / Tách lớp
    if (gsub && !x.gsel?.n) return toast('Chưa có vùng chọn để bớt');
    for (const pts of polys) gselPoly(pts, null, gsub);
    setTool('move'); if (run === 'layer') gselLayer(); else if (run || (m === 'gen' && !gpre())) gselRun(); else toast(gsub ? 'Đã bớt vùng theo đường Pen' : 'Đã tạo vùng chọn — chọn ✦ Tạo sinh hoặc ⧉ Tách lớp');
    reqOv(); return;
  }
  const sts = polys.map(pts => ({ m, poly: true, pts, r: .004, soft: 0, smart: false, ...(m === 'glass' ? { color: hexRGB($('gcolor').value) } : {}) }));
  x.params.mask = [...(x.params.mask || []), ...sts];
  commit(x, 'Pen'); invalidateHi(); x.draft = null; req(); toast('Đã đặt vùng vật liệu trong suốt');
}
// thanh tác vụ của đường Pen (giống thanh ngữ cảnh Photoshop)
function ptaskUI() {
  const b = $('ptask'); if (!b) return; const on = tool === 'pen' && pen.subs.some(s => s.pts.length >= 3); b.hidden = !on; tbarCls(); if (!on) return;
  const n = pen.subs.filter(s => s.pts.length >= 3).length, k = pen.subs.reduce((a, s) => a + s.pts.length, 0);
  $('ptn').textContent = getLang() === 'vi' ? `Đường Pen: ${k} điểm${n > 1 ? ' · ' + n + ' đường' : ''}` : `Pen path: ${k} points${n > 1 ? ' · ' + n + ' paths' : ''}`; $('ptgen').hidden = $('ptlay').hidden = selMode === 'glass'; $('ptsub').hidden = selMode === 'glass' || !im()?.gsel;
}
function drawPen() {
  if (tool !== 'pen') return;
  if (!penAny()) return;
  const W = ov.width, H = ov.height, lw = Math.max(1.2, W / 900), acc = '#33a6ff', act = penAct();
  octx.save(); octx.lineWidth = lw * 1.4; octx.strokeStyle = acc;
  for (const S of pen.subs) {
    const P = S.pts; if (!P.length) continue;
    octx.beginPath(); octx.moveTo(P[0].x * W, P[0].y * H);
    for (const [i, j] of segs(S)) { const a = P[i], p = P[j]; octx.bezierCurveTo((a.x + a.hx) * W, (a.y + a.hy) * H, (p.x + p.ix) * W, (p.y + p.iy) * H, p.x * W, p.y * H); }
    if (S.closed) { octx.closePath(); octx.fillStyle = acc + '1a'; octx.fill(); } octx.stroke();
  }
  // đường chun: đoạn tiếp theo theo con trỏ
  if (act && act.pts.length && pen.hover && !pen.drag) { const a = act.pts.at(-1); let [hx, hy] = pen.hover; if (mods.shift) [hx, hy] = snap45(a.x, a.y, hx, hy); octx.setLineDash([lw * 4, lw * 3]); octx.beginPath(); octx.moveTo(a.x * W, a.y * H); octx.bezierCurveTo((a.x + a.hx) * W, (a.y + a.hy) * H, hx * W, hy * H, hx * W, hy * H); octx.stroke(); octx.setLineDash([]); }
  for (const S of pen.subs) for (const p of S.pts) { // tay nắm + điểm neo
    for (const [hx, hy] of [[p.hx, p.hy], [p.ix, p.iy]]) if (hx || hy) { octx.lineWidth = lw; octx.beginPath(); octx.moveTo(p.x * W, p.y * H); octx.lineTo((p.x + hx) * W, (p.y + hy) * H); octx.stroke(); octx.beginPath(); octx.arc((p.x + hx) * W, (p.y + hy) * H, lw * 2.6, 0, 7); octx.fillStyle = acc; octx.fill(); }
    const r = lw * 3.2, first = S === act && p === S.pts[0] && S.pts.length > 1; octx.fillStyle = first ? '#fff' : p === S.pts.at(-1) && S === act ? acc : '#fff'; octx.strokeStyle = acc; octx.lineWidth = lw * 1.2; octx.fillRect(p.x * W - r, p.y * H - r, r * 2, r * 2); octx.strokeRect(p.x * W - r, p.y * H - r, r * 2, r * 2);
  }
  octx.restore();
}

// AI chọn vật thể bằng 1 cú bấm: bấm = thêm, ⌥ bấm = bỏ, ⇧ bấm = chỉ giữ vật thể này
let picking = false;
// Đè chuột quét: hỏi AI cả nét quét, rồi hỏi riêng từng đoạn chưa được phủ → gộp mọi vật mà nét quét đi qua.
// Nét khép vòng (điểm cuối gần điểm đầu) = khoanh quanh vật → AI tìm vật nằm trong vòng.
// Chỉ giữ những phần mà nét quét thật sự đi qua: AI hay gom các mảng cùng màu (quét cánh tay → dính cả mặt).
// Làm mỏng mặt nạ để cắt các chỗ nối nhỏ → tách thành từng mảng → bỏ mảng lớn không có điểm quét nào.
function sweptOnly(m, S) {
  const k = Math.max(1, Math.round(Math.max(m.w, m.h) / 320)), w = Math.ceil(m.w / k), h = Math.ceil(m.h / k), n = w * h, B = new Uint8Array(n); let tot = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m.prob[Math.min(m.h - 1, y * k + (k >> 1)) * m.w + Math.min(m.w - 1, x * k + (k >> 1))] >= .5) { B[y * w + x] = 1; tot++; }
  const lab = new Int32Array(n), R = Math.max(1, Math.min(4, Math.round(Math.sqrt(tot) * .03))); // khoảng cách tới mép > R mới là "lõi"
  const d = new Uint8Array(n); for (let i = 0; i < n; i++) d[i] = B[i] ? 255 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], (x ? d[i - 1] : 254) + 1, (y ? d[i - w] : 254) + 1); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], (x < w - 1 ? d[i + 1] : 254) + 1, (y < h - 1 ? d[i + w] : 254) + 1); }
  const Q = new Int32Array(n), area = [0]; let L = 0;
  for (let s = 0; s < n; s++) if (d[s] > R && !lab[s]) { let a = 0, b = 0; lab[s] = ++L; Q[b++] = s; while (a < b) { const i = Q[a++], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && d[j] > R && !lab[j]) { lab[j] = L; Q[b++] = j; } } area.push(b); }
  if (!L) return m;
  { let a = 0, b = 0; for (let i = 0; i < n; i++) if (lab[i]) Q[b++] = i; while (a < b) { const i = Q[a++], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && B[j] && !lab[j]) { lab[j] = lab[i]; Q[b++] = j; } } }
  const on = new Set(); for (const p of S) { const cx = Math.min(w - 1, (p[0] * w) | 0), cy = Math.min(h - 1, (p[1] * h) | 0), l = lab[cy * w + cx]; if (l) on.add(l); }
  if (!on.size) return m; // mảnh vụn rời hẳn (lab = 0 hoặc không chạm mảng đã quét) cũng bỏ
  const near = new Uint8Array(L + 1); for (let i = 0; i < n; i++) if (lab[i]) for (const j of [i % w < w - 1 ? i + 1 : i, i + w < n ? i + w : i]) if (lab[j] && lab[j] !== lab[i]) { if (on.has(lab[i])) near[lab[j]] = 1; if (on.has(lab[j])) near[lab[i]] = 1; }
  const drop = new Uint8Array(L + 1); drop[0] = 1; for (let l = 1; l <= L; l++) if (!on.has(l) && (area[l] > tot * .03 || !near[l])) drop[l] = 1;
  const prob = Float32Array.from(m.prob); for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (drop[lab[Math.min(h - 1, (y / k) | 0) * w + Math.min(w - 1, (x / k) | 0)]]) prob[y * m.w + x] = 0;
  return { ...m, prob };
}
// khử lấm tấm: AI lưỡng lự ở vật nhỏ, nhiều màu → trung bình mức chắc chắn với xung quanh rồi mới lấy ngưỡng
const calm = m => m.iou > .9 ? m : { ...m, prob: blurF(m.prob, m.w, m.h, Math.max(m.w, m.h) / 300) };
async function samSweep(x, pts, max = 10, long = 1024) {
  const m = await samSweep1(x, pts, max, long); if (!m || m.iou >= .85) return m;
  // AI chưa chắc + nét quét ngắn = đồ nhỏ, nhiều màu → phóng to quanh nét rồi hỏi lại
  const W = x.orig.width, H = x.orig.height; let a = 1, b = 1, c = 0, d = 0; for (const p of pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
  const len = Math.max((c - a) * W, (d - b) * H), Z = Math.round(Math.min(W, H, Math.max(len * 2.4, Math.max(W, H) * .16))); if (len > Math.max(W, H) * .4 || Z >= Math.min(W, H) * .95) return m;
  const cl = (v, hi) => Math.round(Math.min(hi, Math.max(0, v))), X0 = cl((a + c) / 2 * W - Z / 2, W - Z), Y0 = cl((b + d) / 2 * H - Z / 2, H - Z), key = X0 + ',' + Y0 + ',' + Z;
  const sub = x.samSub?.key === key ? x.samSub.x : samCrop(x, X0, Y0, Z); x.samSub = { key, x: sub };
  const r = await samSweep1(sub, pts.map(p => [(p[0] * W - X0) / Z, (p[1] * H - Y0) / Z]), max, 1024); if (!r) return m;
  let n = 0, rim = 0; for (let y = 0; y < r.h; y++) for (let q = 0; q < r.w; q++) if (r.prob[y * r.w + q] >= .5) { n++; if ((q < 3 && X0 > 0) || (q > r.w - 4 && X0 + Z < W) || (y < 3 && Y0 > 0) || (y > r.h - 4 && Y0 + Z < H)) rim++; }
  window.__sw?.push(['zoom', +m.iou.toFixed(2), +r.iou.toFixed(2), +(rim / 3 / r.w).toFixed(2)]);
  if (!n || rim / 3 > r.w * .25 || r.iou < m.iou - .05) return m; // vật tràn ra ngoài ô → giữ kết quả nhìn cả ảnh
  const o = { ...m, iou: r.iou, prob: new Float32Array(m.w * m.h) };
  for (let y = 0; y < o.h; y++) { const v = ((y + .5) / o.h * H - Y0) / Z * r.h; if (v < 0 || v >= r.h) continue; for (let q = 0; q < o.w; q++) { const u = ((q + .5) / o.w * W - X0) / Z * r.w; if (u >= 0 && u < r.w) o.prob[y * o.w + q] = r.prob[(v | 0) * r.w + (u | 0)]; } }
  return o;
}
async function samSweep1(x, pts, max, long) {
  const W = x.orig.width, H = x.orig.height, D = (p, q) => Math.hypot((p[0] - q[0]) * W, (p[1] - q[1]) * H);
  let len = 0; const at = [0]; for (let i = 1; i < pts.length; i++) at.push(len += D(pts[i - 1], pts[i]));
  let a = 1, b = 1, c = 0, d = 0, ar = 0; pts.forEach((p, i) => { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); const q = pts[(i + 1) % pts.length]; ar += p[0] * q[1] - q[0] * p[1]; });
  if (pts.length > 8 && D(pts[0], pts.at(-1)) < len * .15 && Math.abs(ar) / 2 > (c - a) * (d - b) * .45) return samAsk(x, [], [a, b, c, d], long);
  const n = Math.max(2, Math.min(max, Math.round(len / (Math.max(W, H) * .03)) + 1)), S = Array.from({ length: n }, (_, k) => { const t = len * k / (n - 1); let i = at.findIndex(v => v >= t); if (i < 0) i = pts.length - 1; return [pts[i][0], pts[i][1], 1]; });
  const hit = (m, p) => m.prob[Math.min(m.h - 1, (p[1] * m.h) | 0) * m.w + Math.min(m.w - 1, (p[0] * m.w) | 0)] >= .5;
  const N = m => { let n = 0; for (let i = 0; i < m.prob.length; i++) n += m.prob[i] >= .5; return n; };
  let u = null; const add = m => { if (!u) { u = { ...m, prob: Float32Array.from(m.prob) }; return; } for (let i = 0; i < u.prob.length; i++) if (m.prob[i] > u.prob[i]) u.prob[i] = m.prob[i]; };
  // mảng quá lớn (phông, tường…) mà nét quét chỉ lướt qua mép → lỡ tay kéo ra ngoài vật, bỏ qua
  const stray = m => N(m) > m.prob.length * .25 && S.filter(p => hit(m, p)).length < n * .5; let left = null;
  const all = await samAsk(x, S, null, long, true); if (all.iou > .6 && S.filter(p => hit(all, p)).length >= n * .6 && N(all) < all.prob.length * .5) add(all);
  for (const p of S.slice().sort((p, q) => Math.abs(S.indexOf(p) - (n - 1) / 2) - Math.abs(S.indexOf(q) - (n - 1) / 2))) { if (u && hit(u, p)) continue; const m = await samAsk(x, [p], null, long); if (stray(m)) { left ||= m; continue; } if (m.iou > .6 || !u) add(m); }
  if (!u) return left;
  // vật nhỏ hơn nằm gọn quanh nét quét? (cánh tay so với cả mảng da) → hỏi lại trong khung quanh nét; chỉ nhận khi vật kết thúc tự nhiên bên trong khung
  { const r = len * .35, bx = [Math.max(0, a - r / W), Math.max(0, b - r / H), Math.min(1, c + r / W), Math.min(1, d + r / H)], m = sweptOnly(await samAsk(x, S, bx, long), S);
    let cnt = 0, out = 0, rim = 0; const X0 = bx[0] * m.w, X1 = bx[2] * m.w, Y0 = bx[1] * m.h, Y1 = bx[3] * m.h, e = Math.max(2, len / Math.max(W, H) * m.w * .03);
    for (let y = 0; y < m.h; y++) for (let q = 0; q < m.w; q++) if (m.prob[y * m.w + q] >= .5) { cnt++; if (q < X0 || q > X1 || y < Y0 || y > Y1) out++; else if ((q - X0 < e && bx[0] > 0) || (X1 - q < e && bx[2] < 1) || (y - Y0 < e && bx[1] > 0) || (Y1 - y < e && bx[3] < 1)) rim++; }
    window.__sw?.push([m.iou, cnt / N(u), out / cnt, rim / e / (X1 - X0 + Y1 - Y0)].map(v => +v.toFixed(2)));
    if (m.iou > .85 && cnt && cnt < N(u) * .8 && out < cnt * .03 && rim / e < (X1 - X0 + Y1 - Y0) * .11 && S.filter(p => hit(m, p)).length >= n * .7) return m; }
  // làm sạch: hỏi lại AI bằng khung bao quanh vùng vừa gộp → lấp lỗ rỗ ở tóc, nếp áo; chỉ nhận khi đúng là vật đó
  const boxed = async v => { const { w, h, prob } = v; let x0 = w, y0 = h, x1 = -1, y1 = -1; const rows = new Uint32Array(h), cols = new Uint32Array(w); for (let i = 0; i < prob.length; i++) if (prob[i] >= .5) { rows[(i / w) | 0]++; cols[i % w]++; }
    const T = Math.max(2, Math.min(w, h) * .008); for (let i = 0; i < w; i++) if (cols[i] > T) { x0 = Math.min(x0, i); x1 = i; } for (let i = 0; i < h; i++) if (rows[i] > T) { y0 = Math.min(y0, i); y1 = i; }
    if (x1 <= x0 || y1 <= y0) return null; const m = await samAsk(x, [], [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h], long); let both = 0; for (let i = 0; i < prob.length; i++) both += m.prob[i] >= .5 && prob[i] >= .5;
    const nu = N(v); return m.iou > .8 && both > nu * .92 && N(m) < nu * 1.35 ? sweptOnly(m, S) : null; };
  const q = sweptOnly(calm(u), S), r = await boxed(u), r2 = N(q) < N(u) * .97 ? await boxed(q) : null;
  if (r2 && (!r || N(r2) < N(r) * .7)) return r2; // khung rộng kéo theo vật khác (quét mặt → dính tay) → lấy khung hẹp
  return r || q;
}
// ===== Chọn vật thể =====
// AI đọc trước mọi vật trong ảnh (chạy ngầm ~2–3 giây), rồi rê chuột / bấm / quét đều ra ngay.
// Bấm = cả vật · bấm lại = bỏ vật đó · quét = mọi vật nét đi qua · khoanh vòng = vật bên trong · ⌥ = bớt · ⇧ = chỉ lấy vật này · − / + = nhỏ lại / lớn ra.
// Đang mở thẻ Tách nền: kết quả vào thẳng vùng tách. Ở thẻ khác: thành vùng chọn, thanh nút bên dưới cho dùng ngay.
const objCutMode = () => $('p-bg').classList.contains('on'), objAsp = x => x.orig.width / x.orig.height;
// cho bộ chọn biết đâu là người, da, tóc và màu ảnh → bấm vào ba lô, túi đang đeo thì lấy túi kèm quai chứ không lấy cả người
function objHum(x, m) { if (m.humA === x.ai?.seg || !x.ai?.seg || !x.prev) return; m.humA = x.ai.seg;
  const rd = c => { const t = mkC(256, 256), g = t.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, 256, 256); return g.getImageData(0, 0, 256, 256).data; };
  const p = mkC(x.prev.width, x.prev.height); p.getContext('2d').putImageData(x.prev, 0, 0); m.hum = O.human(rd(x.ai.seg), rd(p), objAsp(x)); }
const objAsk = (map, l, p) => !objOK(l) || (O.onPerson(map, l) && !O.asked(map, p)); // chưa rõ, hoặc đang ở trên người mà chưa hỏi đúng điểm này
function objMap(x) { const m = x.objMap ||= O.newMap(); objHum(x, m); if (m.ready || m.job) return m;
  const mine = () => x === im() && tool === 'subject', show = () => { if (mine() && hover.p && !objSt) objHover(hover.p, hover.alt); }, ask = samMulti(x);
  m.job = (async () => { await new Promise(s => setTimeout(s, 200)); await O.buildMap(async qs => { if (!mine()) throw new Error('tạm dừng'); return ask(qs); }, show, m); })() // chuyển sang ảnh / công cụ khác → dừng, quay lại thì đọc tiếp
    .then(show).catch(e => { if (e.message !== 'tạm dừng') console.error('objMap', e); }).finally(() => { m.job = null; }); return m; }
const objLast = G => { const it = G?.items.at(-1); return it?.o && !it.inv ? it : null; };
const objAt = (x, p) => x.gsel?.items.findLast(it => it.o && !it.sub && O.has(it.o.bits, p[0], p[1])); // vật đã chọn nằm dưới con trỏ
const objOK = l => l.list.length && !l.list[l.def].bg; // đã chắc là một vật → khỏi hỏi thêm AI
function objHide() { clearTimeout(hover.t); hover.p = hover.r = null; hover.key = ''; if (hover.c) { hover.c = null; reqOv(); } }
function objHover(p, alt) { // rê chuột: hiện ngay vật sẽ được chọn; đứng yên một chút ở chỗ chưa rõ thì hỏi thêm AI
  const x = im(); if (!x || !samOK() || !x.orig) return; const map = objMap(x); hover.p = p; hover.alt = alt; hover.x = x;
  const on = !objCutMode() && !alt && objAt(x, p); if (on) { objTint([{ list: [on.o], at: 0 }], true); return; }
  const l = O.levels(map, p[0], p[1]); hover.r = l.list.length ? [{ list: l.list, at: l.def, p }] : null; objTint(hover.r, alt); clearTimeout(hover.t);
  if (objAsk(map, l, p) && x.samReady) hover.t = setTimeout(async () => { try { await O.probeAt(map, samMulti(x), p); } catch { return; } if (hover.p === p && x === im() && tool === 'subject' && !objSt) { const l = O.levels(map, p[0], p[1]); hover.r = l.list.length ? [{ list: l.list, at: l.def, p }] : null; objTint(hover.r, alt); } }, 90);
}
let objPeekT = 0; function objPeek() { if (objPeekT) return; objPeekT = requestAnimationFrame(async () => { objPeekT = 0; const x = im(), st = objSt; if (!x || !st || !samOK()) return; const r = await O.pick(objMap(x), null, st.pts, objAsp(x)); if (objSt === st) objTint(r, st.alt); }); }
function objTint(r, off) { // tô nhẹ + viền sáng vật sắp chọn (đỏ = sắp bỏ)
  const x = im(); if (!r?.length) { if (hover.c) { hover.c = null; hover.key = ''; reqOv(); } return; } const os = r.map(i => i.list[i.at]), key = os.map(o => o.uid ||= ++objUid).join() + (off ? '-' : '+') + x.name; if (key === hover.key && hover.c) return; hover.key = key;
  const k = 900 / Math.max(x.orig.width, x.orig.height), W = Math.round(x.orig.width * k), H = Math.round(x.orig.height * k), c = mkC(W, H), g = c.getContext('2d'), id = g.createImageData(W, H), D = id.data, M = new Uint8Array(W * H), [R, G, B] = off ? [255, 59, 92] : [60, 150, 255];
  for (const o of os) { const m = O.paint(O.viewOf(o), o.box, W, H); for (let y = 0; y < m.h; y++) for (let q = 0; q < m.w; q++) if (m.d[y * m.w + q] > 127) M[(y + m.Y0) * W + q + m.X0] = 1; }
  for (let y = 0, i = 0; y < H; y++) for (let q = 0; q < W; q++, i++) if (M[i]) { const e = (q && !M[i - 1]) || (q < W - 1 && !M[i + 1]) || (y && !M[i - W]) || (y < H - 1 && !M[i + W]) || (q > 1 && !M[i - 2]) || (y > 1 && !M[i - 2 * W]), j = i * 4; D[j] = R; D[j + 1] = G; D[j + 2] = B; D[j + 3] = e ? 255 : 76; }
  g.putImageData(id, 0, 0); hover.c = c; reqOv();
}
let objUid = 0;
function objPiece(o, W, H) { const v = o.fine || O.viewOf(o), m = O.paint(v, o.fine?.box || o.box, W, H), c = mkC(m.w, m.h), g = c.getContext('2d'), id = g.createImageData(m.w, m.h), D = new Uint32Array(id.data.buffer); for (let i = 0; i < D.length; i++) if (m.d[i]) D[i] = (m.d[i] << 24 | 0xffffff) >>> 0; g.putImageData(id, 0, 0); return { c, X0: m.X0, Y0: m.Y0 }; }
const objItem = (x, i, sub) => { const G = gselGet(x), o = i.list[i.at]; return { ...objPiece(o, G.c.width, G.c.height), o, list: i.list, at: i.at, sub: !!sub }; };
const objSame = (a, b) => a === b || O.inter(a.bits, b.bits) / (a.area + b.area - O.inter(a.bits, b.bits)) > .8;
async function objDo(P, alt, sh) {
  const x = im(); if (!x || picking) return; if (!samOK()) return aiPick({ altKey: alt, shiftKey: sh }, P[0][0], P[0][1]);
  const cut = objCutMode(); if (cut && !x.ai?.seg && !x.ai?.matte) return toast('AI chưa tách xong nền ảnh này');
  const click = P.length < 2; picking = true;
  try {
    if (click && !cut && !sh) { const it = objAt(x, P[0]); if (it) { gselSet(x, x.gsel.items.filter(q => q !== it)); objHide(); toast('Đã bỏ vật này khỏi vùng chọn'); return; } }
    const map = objMap(x); let r = click && hover.x === x && hover.r && hover.p && Math.hypot(hover.p[0] - P[0][0], hover.p[1] - P[0][1]) < .004 && !objAsk(map, { list: hover.r[0].list, def: hover.r[0].at }, hover.p) ? hover.r : null; // thấy sao chọn vậy
    if (!r) { const slow = setTimeout(() => status('AI đang nhận diện vật thể…'), 250); try { const l = click && O.levels(map, ...P[0]); r = await O.pick(map, map.ready && (click ? !objAsk(map, l, P[0]) : !O.isLoop(P, objAsp(x))) ? null : samMulti(x), P, objAsp(x)); } finally { clearTimeout(slow); status(''); } }
    if (x !== im()) return; if (!r.length) return toast('Chưa thấy vật rõ ở đây — thử quét dài hơn hoặc khoanh một vòng quanh vật');
    cut ? objCut(x, r, alt ? 'sub' : sh ? 'only' : 'add') : objAdd(x, r, alt, sh);
  } catch (err) { console.error(err); toast('AI chọn vật thể gặp lỗi: ' + err.message); }
  finally { picking = false; objHide(); }
}
function objAdd(x, r, alt, sh) {
  const G = gselGet(x); let items = sh ? [] : G.items.slice();
  if (alt) { if (!G.n) return toast('Chưa có vùng chọn để bớt'); for (const i of r) { const o = i.list[i.at], q = items.find(k => k.o && !k.sub && objSame(k.o, o)); if (q) items = items.filter(k => k !== q); else items.push(objItem(x, i, true)); } }
  else { const add = r.filter(i => !items.some(k => k.o && !k.sub && objSame(k.o, i.list[i.at]))); if (!add.length) return toast('Vật này đã được chọn rồi');
    for (const i of add) { const o = i.list[i.at]; items = items.filter(k => !(k.o && !k.sub && O.inter(k.o.bits, o.bits) > k.o.area * .92)); items.push(objItem(x, i)); } } // vật lớn hơn thay cho mảnh nằm trong nó
  const first = !G.n; gselSet(x, items); objFine(x);
  if (first && !alt) toast(x.gsel?.items.length > 1 ? 'Đã chọn các vật nét quét đi qua — chọn việc cần làm ở thanh bên dưới' : 'Đã chọn vật — bấm vật khác để thêm, bấm lại để bỏ, − / + để đổi cỡ');
}
function objSize(d) { // − / +: mảnh nhỏ hơn ↔ cả vật
  const x = im(), G = x?.gsel, it = objLast(G); if (!it || aiBusy) return; const at = it.at + d; if (at < 0 || at >= it.list.length) return; gselSet(x, [...G.items.slice(0, -1), objItem(x, { list: it.list, at }, it.sub)]); objFine(x); }
function gselInvert() { const x = im(), G = x?.gsel; if (!G?.n || aiBusy) return; const l = G.items.at(-1); gselSet(x, l.inv ? G.items.slice(0, -1) : [...G.items, { inv: true }]); toast('Đã đảo vùng chọn'); }
function gselCut() { // vùng chọn → chủ thể của Tách nền
  const x = im(), G = x?.gsel; if (!G?.n || aiBusy) return; if (!x.ai?.seg && !x.ai?.matte) return toast('AI chưa tách xong nền ảnh này');
  const k = Math.min(1, 2000 / Math.max(G.c.width, G.c.height)); objPush(x, gselGray(x, Math.round(G.c.width * k), Math.round(G.c.height * k)), 'only', .5, .5, 'Tách nền từ vùng chọn'); x.gsel = null; gtaskUI(); document.querySelector('.tabs [data-t=bg]')?.click(); toast('Đã đưa vùng chọn sang Tách nền'); }
function objPush(x, mc, m, nx, ny, label) { const id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); (x.ai.obj ||= {})[id] = mc; x.params.objSel = [...(x.params.objSel || []), { m, x: nx, y: ny, id }]; commit(x, label || 'Chọn vật thể (AI)'); invalidateHi(); x.draft = null; x.cache.dirty = false; req(); return id; }
function objGray(x, os) { const k = 1400 / Math.max(x.orig.width, x.orig.height), W = Math.round(x.orig.width * k), H = Math.round(x.orig.height * k), c = mkC(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); for (const o of os) { const q = objPiece(o, W, H); g.drawImage(q.c, q.X0, q.Y0); } return c; }
async function objCut(x, r, m) { const os = r.map(i => i.list[i.at]); if (os.length < 4) { const slow = setTimeout(() => status('AI đang làm nét viền…'), 300); for (const o of os) await objSharp(x, o).catch(() => {}); clearTimeout(slow); status(''); }
  const p = r[0].p || O.boxOf([[os[0].box[0], os[0].box[1]], [os[0].box[2], os[0].box[3]]]); objPush(x, objGray(x, os), m, p[0], p[1]); toast(m === 'add' ? 'Đã thêm vật thể vào vùng tách' : m === 'sub' ? 'Đã bỏ vật thể khỏi vùng tách' : 'Chỉ giữ vật thể này'); }
// làm nét viền (chạy ngầm): AI nhìn lại riêng ô quanh vật ở độ nét đầy đủ; chỉ nhận khi vẫn đúng vật đó
async function objSharp(x, o) { if (o.fine !== undefined) return false; const W = x.orig.width, H = x.orig.height, z = O.cropFor(o.box, W, H); o.fine = null; if (!z) return false; const [X0, Y0, Z] = z, sub = samCrop(x, X0, Y0, Z), b = O.grow(o.box, .015);
  try { const r = await samMulti(sub)([{ box: [(b[0] * W - X0) / Z, (b[1] * H - Y0) / Z, (b[2] * W - X0) / Z, (b[3] * H - Y0) / Z].map(v => Math.min(1, Math.max(0, v))) }]); o.fine = O.closeUp(o, r, z, W, H); } finally { samDrop(sub); } return !!o.fine; }
let objFineBusy = false;
async function objFine(x) { if (objFineBusy) return; objFineBusy = true; await new Promise(s => setTimeout(s, 250)); // chờ người dùng bấm xong đã
  try { for (let n = 0; n < 12; n++) { const G = x.gsel, it = G?.items.findLast(i => i.o && i.o.fine === undefined); if (!it || x !== im() || aiBusy) break; if (await objSharp(x, it.o).catch(() => false)) { const W = G.c.width, H = G.c.height; for (const L of [G.items, ...G.hist.map(h => h.items)]) for (const q of L) if (q.o === it.o && !q.fine) { Object.assign(q, objPiece(it.o, W, H)); q.fine = true; } if (x.gsel === G) { gselBuild(x); req(); } } } } finally { objFineBusy = false; } }
async function aiPick(e, nx, ny) { // máy không chạy được bộ nhận diện mới → dùng AI nhỏ, chọn thẳng vào vùng tách
  const x = im(); if (!x || picking) return; if (!x.ai?.seg && !x.ai?.matte) return toast('AI chưa tách xong nền ảnh này');
  const m = e.altKey ? 'sub' : e.shiftKey ? 'only' : 'add'; picking = true; toast('AI đang khoanh vật thể…');
  try { objPush(x, await selectAt(x.orig, nx, ny), m, nx, ny); }
  catch (err) {
    console.error(err); // dự phòng: bật / tắt cả cụm như cũ
    const id = E.subjectAt(subjSrc(x), x.ai, x.params, x.sjC, nx, ny); if (!x.subjL) x.subjL = subjOf(x);
    const o = x.subjL.find(q => q.id === id); if (o) setSubj(id, !o.on); else toast('AI chọn vật thể gặp lỗi: ' + err.message);
  }
  picking = false;
}
loadSelect().catch(() => {});
// danh sách chủ thể: tính trên ảnh thu nhỏ và nhớ theo từng ảnh (tính trên ảnh lớn làm khựng ~0,5 giây mỗi lần mở thẻ Phông nền / hoàn tác)
function subjSrc(x) { if (x.sjO !== x.orig) { const k = Math.min(1, 700 / Math.max(x.orig.width, x.orig.height)), w = Math.max(1, Math.round(x.orig.width * k)), h = Math.max(1, Math.round(x.orig.height * k)), t = mkC(x.orig.width, x.orig.height); t.getContext('2d').putImageData(x.orig, 0, 0); const g = mkC(w, h).getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, w, h); x.sjS = g.getImageData(0, 0, w, h); x.sjO = x.orig; x.sjC = {}; } return x.sjS; }
const subjOf = x => { const s = subjSrc(x); return E.subjects(s, x.ai, x.params, x.sjC); };
function subjList() {
  const x = im(), box = $('subjs'); if (!box) return;
  if (!x?.ai || !$('p-bg').classList.contains('on')) { if (!x?.ai) box.innerHTML = '<p class="hint">AI đang phân tích ảnh…</p>'; return; }
  const L = x.subjL = subjOf(x);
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

const OHINT = { pen: 'Bấm: điểm góc · kéo: điểm cong (⇧ 45°, ⌥ bẻ tay nắm, giữ Space dời điểm) · bấm lên đường: thêm điểm · bấm điểm: xóa · ⌘ kéo: dời · bấm điểm đầu: khép · ⌘Z: hoàn tác · ↵: tạo vùng chọn', zoom: 'Bấm để phóng to · ⌥ bấm để thu nhỏ', rect: 'Kéo khung · ⌥ khi kéo = bớt · chọn chế độ Thêm / Bớt / Trong suốt ở đây', lasso: 'Giữ chuột vẽ vòng quanh vùng, buông tay để chọn · ⌥ = bớt', glass: 'Tô lên khăn voan / ren / kính — AI tính độ trong suốt từ màu nền phía sau và màu vật liệu', move: 'Kéo để di chuyển · chụm 2 ngón / ⌘ + lăn để phóng to · bấm vào khuôn mặt để chỉnh riêng mặt đó', heal: 'Chấm lên nốt mụn, vết thâm', erase: 'Tô lên chỗ cần sửa, buông tay để AI vẽ lại', push: 'Kéo ngắn nhiều lần theo hướng muốn đẩy', bulge: 'Chấm vào vùng muốn làm to',
  maskadd: 'Tô để thêm vùng · giữ ⌥ để bớt · X đổi Thêm/Bớt', masksub: 'Tô để bớt vùng · giữ ⌥ để thêm · X đổi Thêm/Bớt', refine: 'Tô dọc viền tóc — AI tính lại từng sợi tóc', subject: 'Bấm: chọn cả vật, bấm lại: bỏ · quét qua nhiều vật · khoanh vòng · ⌥: bớt · ⇧: chỉ vật này · [ ]: nhỏ lại / lớn ra' };
function optsBar() {
  queueMicrotask(ptaskUI);
  $('tname').textContent = tool === 'move' ? 'Di chuyển' : (TOOL_NAMES[tool] || '').split(' — ')[0];
  $('ohint').textContent = ([...SELT, 'pen'].includes(tool) && selMode === 'gen' ? (gpre() ? 'Khoanh một hay nhiều vùng (⌥ để bớt) — rồi bấm ✦ Tạo sinh (Enter)' : 'Khoanh quanh chỗ cần sửa — AI tự nhận vật thể và vẽ lại') : tool === 'erase' && gpre() ? 'Tô một hay nhiều vùng (⌥ để bớt) — rồi bấm ✦ Tạo sinh (Enter)' : tool === 'move' && work !== 'beauty' ? 'Kéo để di chuyển · chụm 2 ngón / ⌘ + lăn để phóng to' : OHINT[tool]) || ''; $('ohint').title = $('ohint').textContent;
  $('og-brush').style.display = ['move', 'subject', 'zoom', 'pen', 'cpick', 'lgrad', 'wand', 'crop', 'patch', ...SELT].includes(tool) ? 'none' : '';
  for (const [id, on] of [['og-wand', tool === 'wand'], ['og-crop', tool === 'crop'], ['og-tone', tool === 'dodge' || tool === 'burn'], ['og-sponge', tool === 'sponge'], ['og-clone', tool === 'clone']]) if ($(id)) $(id).style.display = on ? '' : 'none';
  const selT = SELT.includes(tool) || tool === 'pen'; $('og-fill').style.display = tool === 'erase' || (selT && selMode === 'gen') || (tool === 'pen' && selMode !== 'glass') ? '' : 'none'; $('og-sel').style.display = selT ? '' : 'none'; $('og-glass').style.display = tool === 'glass' || (selT && selMode === 'glass') ? '' : 'none';
  $('og-mode').style.display = tool === 'maskadd' || tool === 'masksub' ? '' : 'none';
  $('bstrl').textContent = ['maskadd', 'masksub', 'refine', 'glass', 'lbrush'].includes(tool) ? 'Độ mềm' : tool === 'dodge' || tool === 'burn' ? 'Độ phơi sáng' : tool === 'clone' ? 'Độ đục' : 'Cường độ';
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
let tt; function toast(m, ms = 2600) { const t = $('toast'); t.textContent = m; t.style.opacity = 1; clearTimeout(tt); tt = setTimeout(() => t.style.opacity = 0, ms); }
// ================= Công cụ chuyên sâu (kiểu Capture One) =================
const fmtK = (k, v) => k === 'raw.exp' ? (v > 0 ? '+' : '') + (v / 100).toFixed(2) : String(v);
// ---- Biểu đồ histogram RGB luôn hiện ở đầu bảng chỉnh ----
let phData = null, phT = 0;
function drawPHist() {
  const c = $('phist'), g = c.getContext('2d'), W = c.width, H = c.height, x = im(); g.clearRect(0, 0, W, H);
  g.strokeStyle = '#ffffff12'; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * W / 4, 0); g.lineTo(i * W / 4, H); g.stroke(); }
  if (!x) { $('pinfo').textContent = ''; return; }
  clearTimeout(phT); phT = setTimeout(() => { // đọc lại từ ảnh đang hiển thị (đã chỉnh)
    try { const s = Math.min(1, 480 / Math.max(cv.width, cv.height)), w = Math.max(1, cv.width * s | 0), h = Math.max(1, cv.height * s | 0), t = mkC(w, h), tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(cv, 0, 0, w, h);
      const d = tg.getImageData(0, 0, w, h).data, R = new Uint32Array(256), G = new Uint32Array(256), B = new Uint32Array(256); let clipH = 0, clipS = 0;
      for (let i = 0; i < d.length; i += 4) { R[d[i]]++; G[d[i + 1]]++; B[d[i + 2]]++; const m = Math.max(d[i], d[i + 1], d[i + 2]); if (m >= 254) clipH++; if (m <= 1) clipS++; }
      phData = { R, G, B, clipH: clipH / (d.length / 4), clipS: clipS / (d.length / 4) }; paintPH(); } catch {}
  }, 120);
  if (phData) paintPH();
}
function paintPH() {
  const c = $('phist'), g = c.getContext('2d'), W = c.width, H = c.height, x = im(); if (!phData || !x) return; g.clearRect(0, 0, W, H);
  g.strokeStyle = '#ffffff12'; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * W / 4, 0); g.lineTo(i * W / 4, H); g.stroke(); }
  let m = 1; for (const A of [phData.R, phData.G, phData.B]) for (let i = 3; i < 253; i++) m = Math.max(m, A[i]);
  g.globalCompositeOperation = 'lighter';
  for (const [A, col] of [[phData.R, '#e0484880'], [phData.G, '#3fbf5a80'], [phData.B, '#4a7fff80']]) { g.fillStyle = col; g.beginPath(); g.moveTo(0, H); for (let i = 0; i < 256; i++) g.lineTo(i / 255 * W, H - Math.min(1, Math.sqrt(A[i] / m)) * H * .95); g.lineTo(W, H); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  if (phData.clipS > .002) { g.fillStyle = '#4a7fff'; g.fillRect(0, 0, 8, 8); } if (phData.clipH > .002) { g.fillStyle = '#ff4a4a'; g.fillRect(W - 8, 0, 8, 8); }
  drawLv(); $('pinfo').textContent = `${x.raw ? 'RAW · ' : ''}${x.fw}×${x.fh}px` + (phData.clipH > .002 ? ` · cháy sáng ${(phData.clipH * 100).toFixed(1)}%` : '') + (phData.clipS > .002 ? ` · mất chi tiết tối ${(phData.clipS * 100).toFixed(1)}%` : '');
}

// ---- Bánh xe màu ----
const WHEEL_KEYS = new Set(WHEELS.flatMap(w => [w[0], w[1]]));
let wheelBase = null;
function wheelImg(S) {
  if (wheelBase?.width === S) return wheelBase; const c = mkC(S, S), g = c.getContext('2d'), id = g.createImageData(S, S), D = id.data, R = S / 2 - 3;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const dx = x - S / 2 + .5, dy = y - S / 2 + .5, r = Math.hypot(dx, dy); if (r > R + 1) continue; const h = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360, s = Math.min(1, r / R);
    const q = h / 60, X = 1 - Math.abs(q % 2 - 1), [a, b, c2] = q < 1 ? [1, X, 0] : q < 2 ? [X, 1, 0] : q < 3 ? [0, 1, X] : q < 4 ? [0, X, 1] : q < 5 ? [X, 0, 1] : [1, 0, X], o = (y * S + x) * 4, base = 52, amp = 150 * s;
    D[o] = base + (a - .45) * amp; D[o + 1] = base + (b - .45) * amp; D[o + 2] = base + (c2 - .45) * amp; D[o + 3] = 255 * Math.min(1, R + 1 - r); }
  g.putImageData(id, 0, 0); return wheelBase = c;
}
function drawWheels() {
  const x = im(); document.querySelectorAll('.wc').forEach(c => { const g = c.getContext('2d'), S = c.width, R = S / 2 - 3; g.clearRect(0, 0, S, S); g.drawImage(wheelImg(S), 0, 0);
    g.strokeStyle = '#ffffff22'; g.lineWidth = 1; g.beginPath(); g.arc(S / 2, S / 2, R * .5, 0, 7); g.moveTo(S / 2 - 6, S / 2); g.lineTo(S / 2 + 6, S / 2); g.moveTo(S / 2, S / 2 - 6); g.lineTo(S / 2, S / 2 + 6); g.stroke();
    if (!x) return; const p = cp(x), h = getK(p, c.dataset.h), s = getK(p, c.dataset.s) / 100, a = h * Math.PI / 180, px = S / 2 + Math.sin(a) * s * R, py = S / 2 - Math.cos(a) * s * R;
    g.lineWidth = 3; g.strokeStyle = '#000a'; g.beginPath(); g.arc(px, py, 9, 0, 7); g.stroke(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.beginPath(); g.arc(px, py, 9, 0, 7); g.stroke(); });
}
document.querySelectorAll('.wc').forEach(c => {
  const set = (e, fine) => { const b = c.getBoundingClientRect(), S = b.width, R = S / 2 - 3 * S / c.width, dx = e.clientX - b.left - S / 2, dy = e.clientY - b.top - S / 2;
    const h = Math.round((Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360), s = Math.round(Math.min(1, Math.hypot(dx, dy) / R) * 100 * (fine ? .5 : 1));
    for (const [k, v] of [[c.dataset.h, h], [c.dataset.s, s]]) { const el = $(k); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } };
  c.addEventListener('pointerdown', e => { if (!im()) return; c.setPointerCapture(e.pointerId); c.dataset.drag = 1; set(e, e.shiftKey); });
  c.addEventListener('pointermove', e => { if (c.dataset.drag) set(e, e.shiftKey); });
  c.addEventListener('pointerup', () => { if (!c.dataset.drag) return; delete c.dataset.drag; commit(im(), 'Bánh xe màu'); invalidateHi(); });
  c.addEventListener('dblclick', () => { const el = $(c.dataset.s); el.value = 0; el.dispatchEvent(new Event('input', { bubbles: true })); commit(im(), 'Bánh xe màu'); });
});

// ---- Chỉnh màu nâng cao: hút màu trên ảnh ----
const hslCss = c => `hsl(${Math.round(c.h)},70%,50%)`;
function ceListUI() { drawCeW();
  const x = im(), L = x ? cp(x).ce || [] : []; if (ceSel >= L.length) ceSel = Math.max(0, L.length - 1);
  $('celist').innerHTML = L.length ? L.map((c, i) => `<button class="cechip ${i === ceSel ? 'on' : ''}" data-i="${i}" title="Sắc độ ${Math.round(c.h)}°"><i style="background:${hslCss(c)}"></i>Màu ${i + 1}<span data-del="${i}" title="Bỏ màu này">×</span></button>`).join('') : '<span class="hint" style="margin:0">Chưa hút màu nào.</span>';
  $('cesl').style.display = L.length ? '' : 'none';
}
$('celist').addEventListener('click', e => { const x = im(); if (!x) return; const d = e.target.dataset.del; if (d !== undefined) { cp(x).ce.splice(+d, 1); ceSel = 0; commit(x, 'Bỏ màu đã hút'); loadParams(); invalidateHi(); req(); return; } const b = e.target.closest('.cechip'); if (b) { ceSel = +b.dataset.i; loadParams(); req(); } });
$('ceview').onchange = () => req();
let pickFor = 'ce';
function samplePx(nx, ny) { const X = Math.round(nx * cv.width), Y = Math.round(ny * cv.height), r = 3, d = ctx.getImageData(Math.max(0, X - r), Math.max(0, Y - r), r * 2 + 1, r * 2 + 1).data; let a = 0, b = 0, c = 0, n = 0; for (let i = 0; i < d.length; i += 4) { a += d[i]; b += d[i + 1]; c += d[i + 2]; n++; } return E.rgb2hsl(a / n / 255, b / n / 255, c / n / 255); }
function cePick(nx, ny) {
  const x = im(); if (!x) return; if (pickFor === 'wb') { pickFor = 'ce'; setTool('move'); return wbPick(x, nx, ny); } const [h, s, l] = samplePx(nx, ny);
  if (s < .06) { toast('Màu này gần như xám — hãy bấm vào chỗ có màu rõ hơn'); return; }
  if (pickFor === 'layer') { const L = curLayer(x); if (L) { L.rh = { on: true, h, w: L.rh?.w ?? 24, f: 50 }; commit(x, 'Lớp: giới hạn theo màu'); x.draft = null; } pickFor = 'ce'; setTool('move'); loadParams(); invalidateHi(); req(); return; }
  const p = cp(x); p.ce = [...(p.ce || []), { h, w: 24, f: 50, dh: 0, ds: 0, dl: 0 }]; ceSel = p.ce.length - 1;
  commit(x, 'Hút màu'); setTool('move'); openSec('color', 'ced'); $('ceview').checked = true; loadParams(); req();
  toast(`Đã hút màu (sắc độ ${Math.round(h)}°) — chỉnh các thanh bên dưới. Đang hiện vùng màu bị ảnh hưởng.`);
}
// xem vùng màu đang chọn: ngoài vùng hiện xám
const ceOv = { k: '', c: null };
function drawCeView(x) {
  const c0 = cp(x).ce?.[ceSel]; if (!c0) return; const k = JSON.stringify(c0) + (x.shotV || 0) + cv.width;
  if (ceOv.k !== k) { const w = cv.width >> 1, h = cv.height >> 1, t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0, w, h); const id = g.getImageData(0, 0, w, h), D = id.data;
    for (let i = 0; i < D.length; i += 4) { const [hh, ss, ll] = E.rgb2hsl(D[i] / 255, D[i + 1] / 255, D[i + 2] / 255), a = E.ceWeight(c0, hh, ss, ll), y = .3 * D[i] + .59 * D[i + 1] + .11 * D[i + 2]; D[i] = D[i + 1] = D[i + 2] = y * .8; D[i + 3] = (1 - a) * 235; }
    g.putImageData(id, 0, 0); ceOv.c = t; ceOv.k = k; }
  octx.drawImage(ceOv.c, 0, 0, ov.width, ov.height);
}

// ---- Lớp: cọ vẽ mask, gradient, giới hạn độ sáng / màu ----
function newLayer(x, extra, name, mask) {
  const id = 'l' + Date.now().toString(36), n = (x.params.layers?.length || 0) + 1; if (mask) (x.lmask ||= {})[id] = mask;
  x.params.layers = [...(x.params.layers || []), { id, name: `${name} ${n}`, on: true, inv: false, op: 100, p: E.layerDefaults(), ...extra }];
  layerSel = x.params.layers.length - 1; return x.params.layers[layerSel];
}
$('ly-brush').onclick = () => { const x = im(); if (!x) return; const m = mkC(x.prev.width, x.prev.height); m.getContext('2d').fillRect(0, 0, m.width, m.height); newLayer(x, {}, 'Cọ', m); commit(x, 'Thêm lớp cọ vẽ'); setTool('lbrush'); loadParams(); req(); toast('Tô lên ảnh để chọn vùng cho lớp này (giữ ⌥ để xóa bớt), rồi chỉnh ở thẻ Ánh sáng / Màu'); };
$('ly-glin').onclick = () => { const x = im(); if (!x) return; newLayer(x, { g: { t: 'lin', a: [.5, .05], b: [.5, .55] } }, 'Gradient', null); commit(x, 'Thêm gradient thẳng'); setTool('lgrad'); loadParams(); req(); toast('Kéo trên ảnh: điểm bắt đầu là chỗ chỉnh mạnh nhất, điểm thả là chỗ hết tác dụng'); };
$('ly-grad').onclick = () => { const x = im(); if (!x) return; newLayer(x, { g: { t: 'rad', c: [.5, .45], r: [.28, .28 * x.prev.width / x.prev.height], f: .5 } }, 'Gradient tròn', null); commit(x, 'Thêm gradient tròn'); setTool('lgrad'); loadParams(); req(); toast('Kéo từ tâm ra ngoài để đặt vùng tròn. Bấm ⇄ để chỉnh phần ngoài vòng tròn.'); };
$('ly-full').onclick = () => { const x = im(); if (!x) return; newLayer(x, { full: true, rl: { on: true, lo: 0, hi: 90, s: 25 } }, 'Dải sáng', null); commit(x, 'Thêm lớp cả ảnh'); loadParams(); req(); toast('Lớp áp cho cả ảnh, giới hạn theo độ sáng: kéo “Từ / Đến độ sáng” để chọn vùng tối, trung tính hay vùng sáng'); };
$('rhpick').onclick = () => { if (!curLayer()) return toast('Hãy chọn một lớp trước'); pickFor = 'layer'; setTool('cpick'); toast('Bấm vào màu trên ảnh — lớp chỉ áp cho màu đó'); };
for (const [id, o] of [['rl-on', 'rl'], ['rh-on', 'rh']]) $(id).onchange = e => { const x = im(), L = curLayer(x); if (!L) return; L[o] = { ...(o === 'rl' ? { lo: 0, hi: 255, s: 20 } : { h: 0, w: 24, f: 50 }), ...(L[o] || {}), on: e.target.checked }; if (o === 'rh' && e.target.checked && L.rh.h === 0 && !L.rh.picked) { pickFor = 'layer'; setTool('cpick'); toast('Bấm vào màu trên ảnh — lớp chỉ áp cho màu đó'); } commit(x, 'Giới hạn vùng áp của lớp'); x.draft = null; invalidateHi(); req(); };
$('ly-show').onchange = () => req();
function lmaskUI() {
  const L = curLayer(), box = $('s-lmask'); if (!box) return; box.style.display = L ? '' : 'none'; if (!L) return;
  $('rl-on').checked = !!L.rl?.on; $('rh-on').checked = !!L.rh?.on; $('rhsw').innerHTML = L.rh ? `<i style="background:${hslCss(L.rh)}"></i>` : '';
  $('ly-gfw').style.display = L.g?.t === 'rad' ? '' : 'none';
  document.querySelector('[data-m=lbrush]').style.display = im()?.lmask?.[L.id] ? '' : 'none'; document.querySelector('[data-m=lgrad]').style.display = L.g ? '' : 'none';
}
let lstroke = null, lyErase = false;
function lbrushDot(x, nx, ny, er) {
  const L = curLayer(x), m = x.lmask?.[L?.id]; if (!m) return; er = er || lyErase; const g = m.getContext('2d'), R = brushR() * Math.max(m.width, m.height), hard = 1 - +$('bstr').value / 100 * .9, X = nx * m.width, Y = ny * m.height;
  const gr = g.createRadialGradient(X, Y, R * hard, X, Y, R); gr.addColorStop(0, er ? '#000' : '#fff'); gr.addColorStop(1, er ? '#0000' : '#fff0'); g.fillStyle = gr; g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill();
}
function lbrushMove(x, nx, ny) { const st = lstroke, [ax, ay] = st.last, d = Math.hypot((nx - ax) * cv.width, (ny - ay) * cv.height), step = Math.max(1, brushR() * Math.max(cv.width, cv.height) * .3), n = Math.ceil(d / step); for (let i = 1; i <= n; i++) lbrushDot(x, ax + (nx - ax) * i / n, ay + (ny - ay) * i / n, st.er); st.last = [nx, ny]; x.lmaskV = (x.lmaskV || 0) + 1; x.draft = null; interacting(); req(); }
let lgr = null;
function lgradSet(x, a, b) { const L = curLayer(x); if (!L?.g) return; if (L.g.t === 'lin') { L.g.a = a; L.g.b = b; } else { L.g.c = a; const d = Math.hypot(b[0] - a[0], (b[1] - a[1]) * x.prev.height / x.prev.width); L.g.r = [Math.max(.02, d), Math.max(.02, d * x.prev.width / x.prev.height)]; } x.draft = null; interacting(); req(); }
function drawLayerGuides(x) {
  const L = curLayer(x); if (!L) return; const W = ov.width, H = ov.height, lw = Math.max(1.5, W / 700);
  if ($('ly-show').checked) { const w = W >> 1, h = H >> 1, Wt = E.layerWeight({ width: w, height: h, data: lowData(x, w, h) }, L, x.lmask?.[L.id]), t = mkC(w, h), g = t.getContext('2d'), id = g.createImageData(w, h); for (let j = 0; j < Wt.length; j++) { const o = j * 4; id.data[o] = 255; id.data[o + 1] = 40; id.data[o + 2] = 60; id.data[o + 3] = Wt[j] * 150; } g.putImageData(id, 0, 0); octx.drawImage(t, 0, 0, W, H); }
  if (!L.g || (tool !== 'lgrad' && document.body.classList.contains('lpoff'))) return;
  octx.save(); octx.lineWidth = lw; octx.strokeStyle = '#fff'; octx.shadowColor = '#000'; octx.shadowBlur = 3; octx.setLineDash([lw * 5, lw * 4]);
  if (L.g.t === 'lin') { const [ax, ay] = [L.g.a[0] * W, L.g.a[1] * H], [bx, by] = [L.g.b[0] * W, L.g.b[1] * H], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l * W, ny = dx / l * W;
    for (const [px, py] of [[ax, ay], [bx, by]]) { octx.beginPath(); octx.moveTo(px - nx, py - ny); octx.lineTo(px + nx, py + ny); octx.stroke(); } octx.setLineDash([]); octx.beginPath(); octx.moveTo(ax, ay); octx.lineTo(bx, by); octx.stroke(); }
  else { const cx = L.g.c[0] * W, cy = L.g.c[1] * H, rx = L.g.r[0] * W, ry = L.g.r[1] * H; octx.beginPath(); octx.ellipse(cx, cy, rx, ry, 0, 0, 7); octx.stroke(); octx.beginPath(); octx.ellipse(cx, cy, rx * (1 - (L.g.f ?? .5)), ry * (1 - (L.g.f ?? .5)), 0, 0, 7); octx.stroke(); }
  octx.restore();
}
const lowC = { k: '', d: null };
function lowData(x, w, h) { const k = (x.shotV || 0) + ':' + w; if (lowC.k !== k) { const t = mkC(w, h), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0, w, h); lowC.d = g.getImageData(0, 0, w, h).data; lowC.k = k; } return lowC.d; }

// ---- Chấm sao, nhãn màu, lọc ảnh ----
const LBL = ['', '#e5484d', '#e8c62e', '#3fae5a', '#3c72e0'], LBLN = ['', 'đỏ', 'vàng', 'xanh lá', 'xanh dương'];
const rateTargets = () => { const t = images.filter(y => y.sel); return t.length && t.includes(im()) ? t : im() ? [im()] : []; };
// Thứ tự dải ảnh. 'star': 5 sao → 1 sao rồi mới tới ảnh chưa chấm; trong cùng mức sao giữ thứ tự chụp / nhập
let sortBy = store.get('mira.sort', 'star'), beside = null;
const sortKey = { star: (a, b) => (b.rating || 0) - (a.rating || 0) || a.no - b.no, name: (a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }) || a.no - b.no, no: (a, b) => a.no - b.no };
function resort() { const c = im(), t = images[tickAt], f = sortKey[sortBy] || sortKey.star; let ok = true; for (let i = 1; i < images.length && ok; i++) ok = f(images[i - 1], images[i]) <= 0; if (ok) return; images.sort(f); if (c) cur = images.indexOf(c); if (t) tickAt = images.indexOf(t); }
function rateSet(t, key, v, msg) { // chấm sao / nhãn rồi xếp lại. Nhớ ảnh đứng cạnh lúc chưa xếp, để bấm mũi tên vẫn sang đúng ảnh kế đang duyệt
  if (!t.length) return; sesSoon(); const x = im(), near = d => { for (let k = cur + d; k >= 0 && k < images.length; k += d) if (passFlt(images[k])) return images[k]; }, nb = beside?.x === x ? beside : { x, n: near(1), p: near(-1) }; t.forEach(y => { y[key] = v; if (!passFlt(y)) y.sel = false; }); // rời bộ lọc thì bỏ tick, không để ảnh ẩn bị sửa ngầm
  const go = v && t.length === 1 && t[0] === x && store.get('mira.next', 0); beside = nb; resort(); if (!passFlt(x) || go) { const to = [nb.n, nb.p].find(y => y && images.includes(y) && passFlt(y)); renderList(); if (to) select(images.indexOf(to)); else keepShown(); } else renderList();
  document.querySelector('#list li.cur')?.scrollIntoView({ block: 'nearest', inline: 'center' }); rateUI(); cgridUI(); toast(msg);
}
const starMsg = (v, n) => v ? `${'★'.repeat(v)} cho ${n} ảnh` : 'Đã bỏ chấm sao';
function setRating(n) { const t = rateTargets(); rateSet(t, 'rating', n, starMsg(n, t.length)); }
function setLabel(n) { const t = rateTargets(); if (!t.length) return; const v = t.every(y => (y.label || 0) === n) ? 0 : n; rateSet(t, 'label', v, v ? `Nhãn ${LBLN[v]} cho ${t.length} ảnh` : 'Đã bỏ nhãn màu'); }
$('sortby').value = sortBy; $('sortby').onchange = e => { sortBy = e.target.value; store.set('mira.sort', sortBy); beside = null; resort(); renderList(); sesSoon(); document.querySelector('#list li.cur')?.scrollIntoView({ block: 'nearest', inline: 'center' }); };
function rateUI() { const x = im(), r = x?.rating || 0; $('rate').innerHTML = [1, 2, 3, 4, 5].map(i => `<button data-r="${i}" class="${i <= r ? 'on' : ''}">★</button>`).join('') + LBL.slice(1).map((c, i) => `<button data-l="${i + 1}" class="lb ${x?.label === i + 1 ? 'on' : ''}" style="--c:${c}" title="Nhãn ${LBLN[i + 1]} (phím ${i + 6})"></button>`).join(''); }
$('rate').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; b.dataset.r ? setRating(+b.dataset.r === (im()?.rating || 0) ? 0 : +b.dataset.r) : setLabel(+b.dataset.l); }); // bấm lại đúng ngôi sao đang có = bỏ sao
// Bộ lọc kiểu Capture One: đúng từng mức sao (kể cả chưa chấm) và từng nhãn; ⌘ / ⇧ + bấm để lấy nhiều mức; sao và nhãn cùng bật thì ảnh phải khớp cả hai
const flt = { r: new Set(), l: new Set() }, fltOn = () => flt.r.size + flt.l.size > 0;
const passFlt = y => (!flt.r.size || flt.r.has(y.rating || 0)) && (!flt.l.size || flt.l.has(y.label || 0));
function fltUI() {
  const on = fltOn(), nm = [...flt.r].sort((a, b) => b - a).map(v => v ? (flt.r.size > 1 ? '★' + v : '★'.repeat(v)) : '☆').join(' '), b = $('flt'); b.classList.toggle('on', on);
  b.innerHTML = `<span>${on ? nm : 'Tất cả ảnh'}</span>${[...flt.l].sort().map(v => `<i class="fd" style="--c:${v ? LBL[v] : 'transparent'}"></i>`).join('')}`; $('fltx').hidden = !on; const nr = [0, 0, 0, 0, 0, 0], nl = [0, 0, 0, 0, 0]; for (const y of images) { nr[y.rating || 0]++; nl[y.label || 0]++; }
  $('fq').innerHTML = [5, 4, 3, 2, 1, 0].map(v => `<button data-v="${v}" class="${flt.r.has(v) ? 'on' : ''}${nr[v] ? '' : ' no'}" title="${v ? `Chỉ hiện ảnh ${v} sao` : 'Chỉ hiện ảnh chưa chấm sao'} · ⌘ + bấm: thêm mức"><b>${v ? v + '★' : '☆'}</b><em>${nr[v]}</em></button>`).join(''); const p = $('fltp'); if (p.hidden) return;
  const row = (g, v, h, n) => `<button data-g="${g}" data-v="${v}" class="${flt[g].has(v) ? 'on' : ''}"><i class="fr"></i>${h}<em>${n}</em></button>`;
  p.innerHTML = `<b>Đánh giá</b>${[5, 4, 3, 2, 1].map(v => row('r', v, `<span class="fs">${'★'.repeat(v)}</span>`, nr[v])).join('')}${row('r', 0, '<span>Chưa chấm sao</span>', nr[0])}<b>Nhãn màu</b>${[1, 2, 3, 4].map(v => row('l', v, `<i class="fd" style="--c:${LBL[v]}"></i><span>${'Nhãn ' + LBLN[v]}</span>`, nl[v])).join('')}${row('l', 0, '<i class="fd" style="--c:transparent"></i><span>Chưa có nhãn</span>', nl[0])}<p>⌘ + bấm: lọc nhiều mức cùng lúc</p><label class="chk"><input type="checkbox" id="fltnext" ${store.get('mira.next', 0) ? 'checked' : ''}> Chấm xong tự sang ảnh kế</label>`;
}
function fltGo() { images.forEach(x => { if (!passFlt(x)) x.sel = false; }); keepShown(); renderList(); fltUI(); const n = shown().length; if (fltOn()) toast(n ? `Đang hiện ${n}/${images.length} ảnh` : 'Không có ảnh nào khớp bộ lọc'); document.querySelector('#list li.cur')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
function fltPick(g, v, add) { const S = flt[g], had = S.has(v), one = S.size === 1; if (add) had ? S.delete(v) : S.add(v); else { S.clear(); if (!had || !one) S.add(v); } fltGo(); }
// phím mũi tên: đi tới ảnh kế tiếp trong các ảnh đang hiện (đang lọc thì bỏ qua ảnh bị ẩn)
function stepTo(d, ext) { const nb = beside; beside = null; if (nb && !ext && nb.x === im()) { const y = d > 0 ? nb.n : nb.p; if (y && images.includes(y) && passFlt(y)) { tickAt = images.indexOf(y); return select(tickAt); } } for (let k = cur + d; k >= 0 && k < images.length; k += d) if (passFlt(images[k])) { if (ext) tickRange(tickAt >= 0 && tickAt < images.length ? tickAt : cur, k); else tickAt = k; return select(k); } } // giữ Shift: nới dãy đang chọn
// ảnh đang xem vừa bị lọc ra → chuyển sang ảnh gần nhất còn hiện
function keepShown() { const x = im(); if (!x || passFlt(x)) return; for (let d = 1; d < images.length; d++) for (const k of [cur + d, cur - d]) if (images[k] && passFlt(images[k])) return select(k); }
$('flt').onclick = () => { const p = $('fltp'); p.hidden = !p.hidden; if (p.hidden) return; fltUI(); const b = $('flt').getBoundingClientRect(); p.style.left = Math.min(b.left, innerWidth - p.offsetWidth - 8) + 'px'; const up = b.top > p.offsetHeight + 60; p.style.bottom = up ? innerHeight - b.top + 6 + 'px' : 'auto'; p.style.top = up ? 'auto' : b.bottom + 6 + 'px'; }; // dải ảnh nằm trên cao (Blend màu) thì mở xuống dưới
$('fltp').onclick = e => { const b = e.target.closest('button[data-g]'); if (b) fltPick(b.dataset.g, +b.dataset.v, e.metaKey || e.ctrlKey || e.shiftKey); };
$('fq').onclick = e => { const b = e.target.closest('button'); if (b) fltPick('r', +b.dataset.v, e.metaKey || e.ctrlKey || e.shiftKey); };
$('fltp').onchange = e => { if (e.target.id === 'fltnext') { store.set('mira.next', e.target.checked ? 1 : 0); e.target.blur(); } };
$('fltx').onclick = () => { flt.r.clear(); flt.l.clear(); fltGo(); toast('Đang hiện tất cả ảnh'); };
addEventListener('pointerdown', e => { if (!$('fltp').hidden && !e.target.closest('#fltp,#flt')) $('fltp').hidden = true; }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('fltp').hidden) { $('fltp').hidden = true; e.preventDefault(); e.stopPropagation(); } }, true);
// chọn xong trong ô xổ xuống thì trả bàn phím lại cho ảnh (không thì phím số, mũi tên lại đổi ô đó)
document.addEventListener('change', e => { if (e.target.tagName === 'SELECT' && !e.target.closest('dialog')) e.target.blur(); });

// ---- So sánh nhiều ảnh cạnh nhau ----
let cgOn = false; $('stage').appendChild($('cgrid'));
function cgList() { const t = images.filter(y => y.sel && passFlt(y)); const base = t.length >= 2 ? t : [im(), images[cur + 1] || images[cur - 1]].filter(Boolean); return base.slice(0, 6); }
let cgV = 0; async function cgridUI() {
  const my = ++cgV, g = $('cgrid'); if (!cgOn) { g.hidden = true; return; } const L = cgList(); g.hidden = false; g.style.setProperty('--n', L.length > 4 ? 3 : L.length > 1 ? 2 : 1);
  g.innerHTML = L.map(y => `<div class="cg ${y === im() ? 'cur' : ''}" data-i="${images.indexOf(y)}"><canvas></canvas><div class="cgi"><span>${esc(y.name)}</span><b>${'★'.repeat(y.rating || 0)}</b>${y.label ? `<i style="background:${LBL[y.label]}"></i>` : ''}</div></div>`).join('') + '<button id="cgx" class="sm">✕ Đóng so sánh (C)</button>';
  $('cgx').onclick = () => toggleCg(false);
  for (const [k, el] of [...g.querySelectorAll('.cg')].entries()) { const y = L[k], c = el.querySelector('canvas'); if (my !== cgV) return; if (!images.includes(y)) continue; /* ảnh vừa bị bỏ, hoặc bảng đã vẽ lại trong lúc chờ */ el.onclick = () => { const i = images.indexOf(y); if (i >= 0) select(i); cgridUI(); };
    let bmp = y.shot; if (!bmp && pw) { try { const r = await pvCall(y); if (r.bmp) { y.shot = r.bmp; y.shotV = (y.shotV || 0) + 1; bmp = r.bmp; } } catch {} }
    if (my !== cgV) return; if (!bmp) await needO(y); const src = bmp || (() => { const t = mkC(y.orig.width, y.orig.height); t.getContext('2d').putImageData(y.orig, 0, 0); return t; })(); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); }
}
function toggleCg(v = !cgOn) { cgOn = v; $('cmpv').setAttribute('aria-pressed', v); if (v && !images.filter(y => y.sel).length) toast('Tick 2–6 ảnh ở dải ảnh để so sánh; chưa tick thì so sánh ảnh đang xem với ảnh kế bên'); cgridUI(); }
$('cmpv').onclick = () => toggleCg();

// ---- Sao chép / đồng bộ có chọn lọc + Style ----
const CPG = [['raw', 'Rửa RAW', ['raw']], ['light', 'Ánh sáng, Levels, Đường cong', ['tv', 'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'bright', 'dehaze', 'lvc', 'lvB', 'lvW', 'lvG', 'lvOB', 'lvOW', 'curves']], ['wb', 'Cân bằng trắng', ['warm', 'tint']],
  ['color', 'Màu: độ rực, HSL, Color Editor, bánh xe màu, tông da', ['vibrance', 'sat', 'hsl', 'ce', 'grade', 'skinGuard', 'stHue', 'stSat', 'stLig']], ['detail', 'Chi tiết & giảm nhiễu', ['clarity', 'clarM', 'structure', 'sharp', 'glow', 'fade', 'vig', 'vigM', 'grain', 'nrL', 'nrC']], ['lut', 'LUT', ['tv', 'lut', 'lutAmt']],
  ['portrait', 'Chân dung & trang điểm', [...PORTRAIT.flatMap(s => s[2].map(r => r[0])), ...Object.keys(MK0), 'mkLook', 'mkAmt', 'mkLipC', 'mkBlushC', 'mkShadowC', 'mkBrowC', 'hairC', 'skinOnly', 'keepMole', 'beG', 'mkG']], ['layers', 'Lớp gradient / cả ảnh', ['layers']], ['bg', 'Phông nền', ['bgmode', 'bgblur', 'bgcolor', 'feather', 'edge']]];
let cpSel = new Set(store.get('mira.cpg', CPG.map(g => g[0]))), cpMode = 'copy';
$('cpg').innerHTML = CPG.map(([k, n]) => `<label class="chk"><input type="checkbox" data-g="${k}"> ${n}</label>`).join('');
function pickGroups(p, groups) { const o = {}; for (const [k, , keys] of CPG) if (groups.has(k)) for (const q of keys) if (q === 'layers') o.layers = (p.layers || []).filter(l => l.g || l.full); else if (p[q] !== undefined) o[q] = clone(p[q]); return o; }
function putGroups(y, part) { const keep = (y.params.layers || []).filter(l => !l.g && !l.full); { const { raw, _raw, ...o } = clone(part); Object.assign(y.params, o); if (raw) { y.params.raw = _raw ? { ...RAW0, ...(y.params.raw || {}), ...raw } : raw; if (y.raw) rawSoon(y); } } if (part.layers) y.params.layers = [...keep, ...clone(part.layers).map(l => ({ ...l, id: 'l' + Math.random().toString(36).slice(2, 9) }))]; }
function openCpd(mode) { cpMode = mode; document.querySelectorAll('#cpg input').forEach(i => i.checked = cpSel.has(i.dataset.g)); $('cpd-ok').textContent = mode === 'copy' ? 'Sao chép' : mode === 'style' ? 'Lưu Style' : `Đồng bộ cho ${images.filter(y => y.sel && y !== im()).length} ảnh`; $('cpd').showModal(); }
$('cpd-x').onclick = () => $('cpd').close();
$('cpd-ok').onclick = () => {
  cpSel = new Set([...document.querySelectorAll('#cpg input')].filter(i => i.checked).map(i => i.dataset.g)); store.set('mira.cpg', [...cpSel]); $('cpd').close(); const x = im(); if (!x) return;
  const part = pickGroups(x.params, cpSel);
  if (cpMode === 'copy') { clip = part; renderList(); toast(`Đã sao chép ${cpSel.size} nhóm thông số — tick ảnh rồi bấm Dán`); }
  else if (cpMode === 'sync') { const t = images.filter(y => y.sel && y !== x); batchOn('Đồng bộ thông số', y => putGroups(y, part), t); toast(`Đã đồng bộ ${cpSel.size} nhóm thông số cho ${t.length} ảnh`); }
  else { const n = $('pname').value.trim() || `Style ${userPresets.filter(u => u.style).length + 1}`; userPresets.push({ name: n, params: part, style: true }); store.set('mira.presets', userPresets); $('pname').value = ''; renderTiles(); toast(`Đã lưu Style “${n}”`); }
};
$('copy').onclick = () => openCpd('copy');
$('sync').onclick = () => { if (!images.some(y => y.sel && y !== im())) return toast('Tick các ảnh cần đồng bộ ở dải ảnh trước'); openCpd('sync'); };
$('stsave').onclick = () => openCpd('style');
$('paste').onclick = () => { if (!clip) return; const t = images.filter(y => y.sel); batchOn('Dán thông số', y => putGroups(y, clip), t.length ? t : [im()]); loadParams(); invalidateHi(); req(); toast(`Đã dán thông số cho ${t.length || 1} ảnh`); };

fltUI(); workUI(); $('work').onclick = e => { const b = e.target.closest('button'); if (b) setWork(b.dataset.w); }; setTool('move'); renderList(); renderTiles(); bgUI(); histUI(); fillAll();
{ const t = store.get('mira.tab.' + work, WTAB[work][0]); document.querySelector(`.tabs [data-t=${WTAB[work].includes(t) ? t : WTAB[work][0]}]`)?.click(); }
document.querySelectorAll('.lygo').forEach(b => b.onclick = () => lpShow(true, true));
// bảng Lớp riêng (cột cạnh bảng chỉnh): gập/mở bằng nút hoặc phím L, nhớ trạng thái
function lpShow(on, flash) { document.body.classList.toggle('lpoff', !on); store.set('mira.lp', on ? 1 : 0); setTimeout(() => { fitted ? fit() : scheduleHi(); req(); }, 30);
  if (flash && on) { const p = $('lpanel'); p.classList.add('flash'); setTimeout(() => p.classList.remove('flash'), 700); } }
$('lptog').onclick = () => lpShow(true); $('lpclose').onclick = () => lpShow(false);
if (!store.get('mira.lp', 1)) document.body.classList.add('lpoff');
loadAI().catch(err => { console.error(err); toast('Không tải được AI: ' + err.message); });
startI18n();
// mở app: hiện danh sách dự án (dự án vừa làm nằm đầu); máy chưa có dự án nào thì vào thẳng màn hình nhập ảnh
projUI(); (async () => { const L = PJ ? await PJ.list().catch(() => []) : []; sesReady = true; if (L.length && !images.length) homeShow(true); })();
addEventListener('beforeunload', () => { if (sesReady) { clearTimeout(sesT); sesSave(); } });
window.native?.onFlush?.(async () => { if (!sesReady) return; if (images.length || proj) await sesFlush(); }); // app sắp đóng: lưu nốt
// ================= Cột chỉnh màu kiểu Capture One =================
// ---- Menu nhỏ dùng chung ----
let popEl = null;
const popOff = () => { popEl?.remove(); popEl = null; };
addEventListener('pointerdown', e => { if (popEl && !popEl.contains(e.target) && !popEl.src?.contains(e.target)) popOff(); }, true);
addEventListener('keydown', e => { if (popEl && e.key === 'Escape') { popOff(); e.stopPropagation(); e.preventDefault(); } }, true);
function pop(btn, items) { // items: [chữ, hàm, mờ?] · '-' = vạch · phần tử DOM = chèn thẳng
  if (popEl?.src === btn) return popOff(); popOff(); const d = popEl = document.createElement('div'); d.className = 'cpop'; d.src = btn; d.setAttribute('role', 'menu');
  for (const it of items) { if (it === '-') d.append(document.createElement('hr')); else if (it instanceof Node) d.append(it); else { const b = document.createElement('button'); b.textContent = it[0]; b.disabled = !!it[2]; b.setAttribute('role', 'menuitem'); b.onclick = () => { popOff(); it[1](); }; d.append(b); } }
  document.body.append(d); const r = btn.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight; d.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.right - w)) + 'px'; d.style.top = (r.bottom + h + 6 > innerHeight ? Math.max(6, r.top - h - 4) : r.bottom + 4) + 'px'; return d;
}
const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
// ---- Chép / dán / lưu riêng từng mục ----
const SECK = { raw: [], wb: ['warm', 'tint'], basic: ['exposure', 'contrast', 'bright', 'sat', 'vibrance'], hdr: ['highlights', 'shadows', 'whites', 'blacks'], fx: ['clarity', 'clarM', 'structure', 'glow', 'fade'], dhz: ['dehaze'], levels: ['lvB', 'lvW', 'lvG', 'lvOB', 'lvOW', 'lvc'], curves: ['curves'], cbal: ['grade'], ced: ['ce', 'hsl', 'skinGuard', 'stHue', 'stSat', 'stLig'], vigs: ['vig', 'vigM'], shp: ['sharp'], nr: ['nrL', 'nrC'], lens: [], grn: ['grain'] };
let secClip = null, secP = store.get('mira.secp', {});
const secTake = (x, id) => { const o = { tv: x.params.tv }; for (const k of SECK[id]) o[k] = clone((E.LAYER_KEYS.includes(k) ? cp(x) : x.params)[k] ?? E.DEFAULTS[k]); if (RAWSEC[id] && x.raw && !curLayer(x)) { o.raw = {}; for (const k of [...RAWSEC[id], ...(id === 'raw' ? ['look'] : [])]) o.raw[k] = x.params.raw?.[k] ?? RAW0[k]; } return o; };
const secPut = (y, o) => { const { raw, tv, ...q } = clone(o), one = y === im() && curLayer(y); for (const k in q) (one && E.LAYER_KEYS.includes(k) ? one.p : y.params)[k] = q[k]; if (raw && y.raw && !one) { y.params.raw = { ...RAW0, ...(y.params.raw || {}), ...raw }; rawSoon(y); } };
const secDo = (label, o, L) => { const n = batchOn(label, y => secPut(y, o), L); loadParams(); invalidateHi(); req(); return n; };
const secName = id => $('s-' + id).querySelector('h4 > span').textContent.trim();
function secPresets(id, btn) {
  const x = im(); if (!x) return; const L = secP[id] ||= [], save = () => { store.set('mira.secp', secP); };
  const inp = el('input', { placeholder: 'Tên preset', className: 'pin' }), add = () => { const n = inp.value.trim() || `${secName(id)} ${L.length + 1}`; L.push({ n: n.slice(0, 40), p: secTake(x, id) }); save(); popOff(); toast(`Đã lưu “${n}” cho mục ${secName(id)}`); };
  inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') add(); if (e.key === 'Escape') popOff(); };
  const rows = L.map((q, i) => { const a = el('button', { textContent: q.n, onclick: () => { popOff(); secDo('Preset ' + q.n, q.p, [x]); } }), d = el('button', { textContent: '✕', className: 'x', title: 'Xóa preset này', onclick: () => { L.splice(i, 1); save(); popOff(); } }); a.dataset.raw = '1'; return el('div', { className: 'prow' }, a, d); });
  pop(btn, [...(rows.length ? rows : [el('p', { className: 'hint', textContent: 'Chưa có preset riêng cho mục này.' })]), '-', el('div', { className: 'prow' }, inp, el('button', { textContent: 'Lưu', onclick: add }))]);
}
function secMenu(id, btn) {
  const x = im(); if (!x) return; const T = images.filter(y => y.sel && y !== x), c = secClip?.id === id ? secClip : null;
  pop(btn, [['Chép mục này', () => { secClip = { id, p: secTake(x, id) }; toast(`Đã chép ${secName(id)}`); }], ['Dán vào ảnh này', () => secDo('Dán ' + secName(id), c.p, [x]), !c], [`Áp cho ${T.length} ảnh đã tick`, () => { const n = secDo('Áp ' + secName(id), secTake(x, id), T); toast(`Đã áp ${secName(id)} cho ${n} ảnh`); }, !T.length], '-', ['Đặt lại mục này', () => $('s-' + id).querySelector('[data-reset]').click()], ['Thu gọn các mục khác', () => { const p = $('s-' + id).parentElement; p.querySelectorAll(':scope > .sec').forEach(s => s.classList.toggle('closed', s.id !== 's-' + id)); }]]);
}
for (const id in SECK) {
  const h = $('s-' + id)?.querySelector('h4'); if (!h) continue; const rst = h.querySelector('[data-reset]'), box = el('span', { className: 'sic' });
  rst.innerHTML = SI.back; rst.title = 'Đặt lại mục này'; const cpb = el('button', { className: 'rst', title: 'Chép mục này (bấm khi đã tick ảnh khác: áp luôn cho các ảnh đó)', innerHTML: SI.copy }), pr = el('button', { className: 'rst', title: 'Preset riêng của mục', innerHTML: SI.list }), mo = el('button', { className: 'rst', title: 'Thêm', innerHTML: SI.dots });
  cpb.onclick = () => { const x = im(); if (!x) return; secClip = { id, p: secTake(x, id) }; const T = images.filter(y => y.sel && y !== x); if (T.length) { const n = secDo('Áp ' + secName(id), secClip.p, T); toast(`Đã áp ${secName(id)} cho ${n} ảnh`); } else toast(`Đã chép ${secName(id)}. Sang ảnh khác, mở … rồi chọn Dán`); };
  pr.onclick = () => secPresets(id, pr); mo.onclick = () => secMenu(id, mo);
  const W = { wb: () => wbAuto(), hdr: () => hdrAuto(), levels: () => lvAuto() }[id], at = h.querySelector('#atone'); if (at) at.innerHTML = SI.wand; const wd = at || (W ? el('button', { className: 'rst', title: 'Tự động', innerHTML: SI.wand, onclick: () => { if (im()) W(); } }) : null);
  h.append(box); box.append(...[wd, cpb, rst, pr, mo].filter(Boolean));
}
// ---- Hiện đúng thanh cho RAW / JPEG ----
const DUP = { warm: 'Bù nhiệt độ', tint: 'Bù sắc thái', exposure: 'Bù phơi sáng' }, DUP0 = { warm: 'Nhiệt độ', tint: 'Sắc thái', exposure: 'Phơi sáng' };
function c1Load(x) {
  const raw = !!x.raw && !curLayer(x), p = cp(x); for (const k in DUP) { const r = $(k).closest('.row'), l = r.querySelector('label'); r.classList.toggle('dup', raw && !p[k]); const t = raw ? DUP[k] : DUP0[k]; if (l.dataset.t !== t) { l.dataset.t = t; l.firstChild.nodeValue = t; } }
  $('clarM').value = x.params.clarM || 'nat'; $('vigM').value = x.params.vigM || 'elip'; for (const id of ['clarM', 'vigM']) $(id).disabled = !!curLayer(x);
  const r = x.params.raw, same = raw ? r?.temp == null && r?.tint == null : !p.warm && !p.tint; $('wbmode').value = same ? 'shot' : 'custom'; for (const o of $('wbmode').options) o.hidden = !raw && !['shot', 'auto', 'custom'].includes(o.value);
  drawLv();
}
for (const id of ['clarM', 'vigM']) $(id).onchange = e => { const x = im(); if (!x) return; x.params[id] = e.target.value; commit(x, id === 'clarM' ? 'Kiểu Clarity' : 'Kiểu viền'); invalidateHi(); x.draft = null; req(); };
// ---- Cân bằng trắng: chế độ, tự động, ống hút ----
const WBK = { day: [5200, 5], cloud: [6000, 5], shade: [7500, 8], tung: [2850, 0], fluo: [4000, 18], flash: [5600, 0] };
function wbSet(x, o, label) { if (x.raw && !curLayer(x)) { x.params.raw = { ...RAW0, ...(x.params.raw || {}), ...o }; rawSoon(x); } else Object.assign(cp(x), { warm: Math.round(clampN(o.warm, -100, 100)), tint: Math.round(clampN(o.tint, -100, 100)) }); commit(x, label); loadParams(); invalidateHi(); req(); }
$('wbmode').onchange = e => { const x = im(); if (!x) return; const v = e.target.value, raw = x.raw && !curLayer(x); if (v === 'auto') return wbAuto(); if (v === 'custom') return; if (v === 'shot') return wbSet(x, raw ? { temp: null, tint: null } : { warm: 0, tint: 0 }, 'Cân bằng trắng: như lúc chụp'); if (raw) wbSet(x, { temp: WBK[v][0], tint: WBK[v][1] }, 'Cân bằng trắng: ' + e.target.selectedOptions[0].textContent); };
$('wbpick').onclick = () => { if (!im()) return; pickFor = 'wb'; setTool('cpick'); toast('Bấm vào chỗ vốn là trắng hoặc xám trên ảnh (áo trắng, tường, giấy)'); };
// màu trung bình của ảnh gốc quanh một điểm, hoặc của các điểm gần xám trong cả ảnh (tự động)
const rgbAt = (d, w, h, nx, ny) => { const R = Math.max(2, Math.round(Math.min(w, h) * .006)), X = Math.round(nx * w), Y = Math.round(ny * h); let a = 0, b = 0, c = 0, n = 0; for (let y = Math.max(0, Y - R); y <= Math.min(h - 1, Y + R); y++) for (let x = Math.max(0, X - R); x <= Math.min(w - 1, X + R); x++) { const i = (y * w + x) * 4; a += d[i]; b += d[i + 1]; c += d[i + 2]; n++; } return [a / n, b / n, c / n]; };
const rgbGray = (d, w, h) => { const st = Math.max(1, Math.round(Math.sqrt(w * h / 60000))), P = []; for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) { const i = (y * w + x) * 4, m = Math.max(d[i], d[i + 1], d[i + 2]), l = Math.min(d[i], d[i + 1], d[i + 2]); if (m > 245 || m < 40) continue; P.push([(m - l) / m, d[i], d[i + 1], d[i + 2]]); } if (P.length < 50) return null; P.sort((a, b) => a[0] - b[0]); const n = Math.max(40, P.length * .12 | 0), s = [0, 0, 0]; for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) s[c] += P[k][c + 1]; return P[n - 1][0] > .45 ? null : s.map(v => v / n); };
let wbBusy = false;
async function wbSolve(x, get, label, amt = 1) { // get(d, w, h) → [r, g, b] của chỗ cần thành xám
  if (wbBusy) return; await needO(x);
  if (!x.raw || curLayer(x)) { const c = get(x.orig.data, x.orig.width, x.orig.height); if (!c) return toast('Không tìm thấy chỗ xám rõ trong ảnh. Dùng ống hút bấm vào chỗ trắng nhé'); const [R, G, B] = c.map(v => v / 255 + .002), q = R / B, t = clampN((1 - q) / (.12 * (1 + q)), -1, 1), m = R * (1 + .12 * t), ti = clampN((G - m) / (.04 * m + .08 * G), -1, 1); return wbSet(x, { warm: t * 100 * amt, tint: ti * 100 * amt }, label); }
  wbBusy = true; status('Đang cân màu…');
  try { // RAW: thử vài mức Kelvin rồi nội suy, vì mỗi máy ảnh đáp ứng khác nhau
    const ev = async (u, ti) => { const r = await window.native.rawDevelop(x.raw.path, { ...rawP(x), temp: 1e6 / u, tint: ti }, 480), b = await createImageBitmap(new Blob([r.data], { type: 'image/jpeg' })), c = mkC(b.width, b.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close(); const v = get(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height); return v && [Math.log((v[0] + 2) / (v[2] + 2)), Math.log((v[1] + 2) / Math.sqrt((v[0] + 2) * (v[2] + 2)))]; };
    const u0 = 1e6 / getK(x.params, 'raw.temp'), t0 = getK(x.params, 'raw.tint'); let u = u0, ti = t0, e = await ev(u, ti); if (!e) return toast('Không tìm thấy chỗ xám rõ trong ảnh. Dùng ống hút bấm vào chỗ trắng nhé');
    const a = await ev(u + 25, ti), b = await ev(u, ti + 15), J = [[(a[0] - e[0]) / 25, (b[0] - e[0]) / 15], [(a[1] - e[1]) / 25, (b[1] - e[1]) / 15]], det = J[0][0] * J[1][1] - J[0][1] * J[1][0]; if (Math.abs(det) < 1e-9) return toast('Chỗ này không cân màu được, thử chỗ khác nhé');
    for (let k = 0; k < 3 && Math.hypot(e[0], e[1]) > .012; k++) { const du = -(J[1][1] * e[0] - J[0][1] * e[1]) / det, dt = -(-J[1][0] * e[0] + J[0][0] * e[1]) / det; u = clampN(u + clampN(du, -140, 140), 1e6 / 12000, 1e6 / 2000); ti = clampN(ti + clampN(dt, -90, 90), -150, 150); e = await ev(u, ti); }
    u = u0 + (u - u0) * amt; ti = t0 + (ti - t0) * amt; if (images.includes(x)) wbSet(x, { temp: Math.round(1e6 / u), tint: Math.round(ti) }, label);
  } catch (err) { console.error(err); toast('Chưa cân màu được: ' + err.message); } finally { wbBusy = false; status(''); }
}
const wbPick = (x, nx, ny) => wbSolve(x, (d, w, h) => rgbAt(d, w, h, nx, ny), 'Cân bằng trắng: ống hút');
const wbAuto = () => wbSolve(im(), rgbGray, 'Cân bằng trắng tự động', .8);
async function hdrAuto() { const x = im(); await needO(x); const T = await holdO(x, () => autoTone(x)); if (!T) return; for (const k of SECK.hdr) (E.LAYER_KEYS.includes(k) ? cp(x) : x.params)[k] = T[k]; commit(x, 'Tự động dải sáng'); loadParams(); invalidateHi(); req(); }
// ---- Levels kéo ngay trên biểu đồ, có từng kênh màu ----
const LVK = ['lvB', 'lvW', 'lvG', 'lvOB', 'lvOW'], lv = { ch: 'rgb', drag: -1 };
const lvGet = (p, i) => lv.ch === 'rgb' ? p[LVK[i]] || 0 : p.lvc?.[lv.ch]?.[i] || 0;
function lvSet(x, i, v) { const p = cp(x); v = Math.round(clampN(v, i === 2 ? -100 : 0, 100) * 10) / 10; if (lv.ch === 'rgb') { p[LVK[i]] = Math.round(v); const e2 = $(LVK[i]); e2.value = v; fillRange(e2); } else { const a = [...(p.lvc?.[lv.ch] || [0, 0, 0, 0, 0])]; a[i] = v; p.lvc = { ...(p.lvc || {}), [lv.ch]: a }; } interacting(); drawLv(); req(); }
const lvPos = p => { const b = lvGet(p, 0) / 200, w = 1 - lvGet(p, 1) / 200; return [b, w, b + (w - b) * Math.pow(.5, Math.pow(2, lvGet(p, 2) / 100 * 1.1)), lvGet(p, 3) / 200, 1 - lvGet(p, 4) / 200]; };
function drawLv() {
  const c = $('lvc'); if (!c || !c.offsetParent) return; const g = c.getContext('2d'), W = c.width, H = c.height, x = im(), T = 26, B = H - 26; g.clearRect(0, 0, W, H); g.fillStyle = '#0003'; g.fillRect(0, T, W, B - T); g.strokeStyle = '#ffffff12'; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * W / 4, T); g.lineTo(i * W / 4, B); g.stroke(); } if (!x) return;
  if (phData) { let m = 1; for (const A of [phData.R, phData.G, phData.B]) for (let i = 3; i < 253; i++) m = Math.max(m, A[i]); for (const [A, col, k] of [[phData.R, '#e8685f', 'r'], [phData.G, '#79d67f', 'g'], [phData.B, '#6f8ff5', 'b']]) { if (lv.ch !== 'rgb' && lv.ch !== k) continue; g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 256; i++) { const X = i / 255 * W, Y = B - Math.min(1, Math.sqrt(A[i] / m)) * (B - T) * .95; i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.stroke(); } }
  const P = lvPos(cp(x)), tag = (X, Y, up, col) => { g.fillStyle = col; g.strokeStyle = '#8d93a3'; g.lineWidth = 2; g.beginPath(); if (up) { g.moveTo(X, Y - 12); g.lineTo(X + 9, Y - 2); g.lineTo(X + 9, Y + 11); g.lineTo(X - 9, Y + 11); g.lineTo(X - 9, Y - 2); } else { g.moveTo(X, Y + 12); g.lineTo(X + 9, Y + 2); g.lineTo(X + 9, Y - 11); g.lineTo(X - 9, Y - 11); g.lineTo(X - 9, Y + 2); } g.closePath(); g.fill(); g.stroke(); }, cl = v => Math.max(10, Math.min(W - 10, v * W));
  g.strokeStyle = '#c9cdd8'; g.lineWidth = 1.5; for (const i of [0, 2, 1]) { g.beginPath(); g.moveTo(cl(P[i]), T); g.lineTo(cl(P[i]), B); g.stroke(); }
  tag(cl(P[3]), 13, false, '#111'); tag(cl(P[4]), 13, false, '#f2f3f5'); tag(cl(P[0]), H - 13, true, '#111'); tag(cl(P[2]), H - 13, true, '#8d8f96'); tag(cl(P[1]), H - 13, true, '#f2f3f5');
  document.querySelectorAll('.lvn input').forEach(q => { if (document.activeElement === q) return; const i = +q.dataset.i; q.value = i === 2 ? (lvGet(cp(x), 2) / 100).toFixed(2) : Math.round(P[i] * 255); });
}
{ const c = $('lvc'), at = e => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; }, put = X => { const x = im(), p = cp(x), i = lv.drag, P = lvPos(p); if (i === 2) { const t = clampN((X - P[0]) / Math.max(.02, P[1] - P[0]), .06, .94); lvSet(x, 2, Math.log2(Math.log(t) / Math.log(.5)) / 1.1 * 100); } else lvSet(x, i, (i === 0 || i === 3 ? X : 1 - X) * 200); };
  c.addEventListener('pointerdown', e => { const x = im(); if (!x) return; const [X, Y] = at(e), P = lvPos(cp(x)), C = Y < .18 ? [3, 4] : [0, 2, 1]; let b = -1, d = .09; for (const i of C) { const q = Math.abs(P[i] - X); if (q < d) { d = q; b = i; } } if (b < 0) return; lv.drag = b; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', e => { if (lv.drag >= 0) put(at(e)[0]); }); c.addEventListener('pointerup', () => { if (lv.drag < 0) return; lv.drag = -1; commit(im(), 'Levels'); invalidateHi(); });
  c.addEventListener('dblclick', e => { const x = im(); if (!x) return; const [X, Y] = at(e), P = lvPos(cp(x)); let b = -1, d = .06; for (const i of Y < .18 ? [3, 4] : [0, 2, 1]) if (Math.abs(P[i] - X) < d) { d = Math.abs(P[i] - X); b = i; } if (b >= 0) { lvSet(x, b, 0); commit(x, 'Levels'); } });
  document.querySelectorAll('.lvn input').forEach(q => { q.onchange = () => { const x = im(), i = +q.dataset.i, v = parseFloat(q.value.replace(',', '.')); if (!x || !isFinite(v)) return drawLv(); lvSet(x, i, i === 2 ? v * 100 : (i === 0 || i === 3 ? v / 255 : 1 - v / 255) * 200); commit(x, 'Levels'); q.blur(); drawLv(); }; q.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') q.blur(); }; });
  document.querySelectorAll('#lvch button').forEach(b => b.onclick = () => { lv.ch = b.dataset.v; document.querySelectorAll('#lvch button').forEach(q => q.classList.toggle('on', q === b)); drawLv(); }); }
function lvAuto() { const x = im(); if (!phData) return; const p = cp(x), n = phData.R.reduce((a, b) => a + b, 0), S = lv.ch === 'rgb' ? [phData.R, phData.G, phData.B] : [phData[lv.ch.toUpperCase()]], q = f => { let r = f < .5 ? 255 : 0; for (const A of S) { let c = 0, i = 0; while (i < 255 && (c += A[i]) < n * f) i++; r = f < .5 ? Math.min(r, i) : Math.max(r, i); } return r; }; lvSet(x, 0, clampN(lvGet(p, 0) + q(.002) / 255 * 200, 0, 60)); lvSet(x, 1, clampN(lvGet(p, 1) + (1 - q(.998) / 255) * 200, 0, 60)); commit(x, 'Levels tự động'); loadParams(); invalidateHi(); }
// ---- Color Editor: 3 thẻ và vòng màu ----
function ceTab(v) { document.querySelectorAll('#cetab button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); document.querySelectorAll('.ctab').forEach(d => d.hidden = d.dataset.ct !== v); drawCeW(); }
document.querySelectorAll('#cetab button').forEach(b => b.onclick = () => ceTab(b.dataset.v));
const ceA = h => (h - 90) * Math.PI / 180; // 0° (đỏ) ở trên, đi theo chiều kim đồng hồ như vòng màu của bánh xe màu
function drawCeW() {
  const c = $('cewh'); if (!c || !c.offsetParent) return; const g = c.getContext('2d'), S = c.width, R = S / 2 - 26, C = S / 2, x = im(); g.clearRect(0, 0, S, S);
  const cg = g.createConicGradient(-Math.PI / 2, C, C); for (let i = 0; i <= 12; i++) cg.addColorStop(i / 12, `hsl(${i * 30},95%,55%)`); g.strokeStyle = cg; g.lineWidth = 8; g.beginPath(); g.arc(C, C, R, 0, 7); g.stroke(); if (!x) return;
  const L = cp(x).ce || []; L.forEach((e, i) => { const on = i === ceSel, w = e.w ?? 24, F = (e.f ?? 50) / 100, ex = w * (1 + .6 * F), sh = (e.dh || 0) * .6;
    if (on) { const f = g.createConicGradient(ceA(e.h - ex), C, C), k = ex / 180; f.addColorStop(0, `hsla(${e.h - ex},85%,55%,0)`); f.addColorStop(Math.min(.499, k / 2 + 1e-4), `hsla(${e.h},85%,55%,.75)`); f.addColorStop(Math.min(.999, k), `hsla(${e.h + ex},85%,55%,0)`); g.fillStyle = f; g.beginPath(); g.moveTo(C, C); g.arc(C, C, R - 8, ceA(e.h - ex), ceA(e.h + ex)); g.fill(); }
    const wed = (d, col, lw, r) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.arc(C, C, r, ceA(e.h + d - w), ceA(e.h + d + w)); g.arc(C, C, 26, ceA(e.h + d + w), ceA(e.h + d - w), true); g.closePath(); g.stroke(); }; if (on) wed(sh, '#ffffff88', 2, (R - 14) * clampN(1 + (e.ds || 0) / 500, .8, 1.06)); wed(0, on ? '#fff' : '#ffffff55', on ? 3 : 1.5, R - 18);
    g.strokeStyle = `hsl(${e.h},95%,58%)`; g.lineWidth = 6; const a = ceA(e.h); g.beginPath(); g.moveTo(C + Math.cos(a) * (R + 6), C + Math.sin(a) * (R + 6)); g.lineTo(C + Math.cos(a) * (R + 20), C + Math.sin(a) * (R + 20)); g.stroke();
    if (on) for (const [d, col] of [[0, '#fff'], [sh, `hsl(${e.h + sh},90%,65%)`]]) { g.fillStyle = col; g.beginPath(); g.arc(C + Math.cos(ceA(e.h + d)) * R * .55, C + Math.sin(ceA(e.h + d)) * R * .55, 8, 0, 7); g.fill(); } });
  if (!L.length) { g.fillStyle = '#8a90a0'; g.font = '24px -apple-system,sans-serif'; g.textAlign = 'center'; g.fillText(getLang() === 'vi' ? 'Bấm Hút màu rồi chọn màu trên ảnh' : 'Click Pick, then a color in the photo', C, C + 8); }
}
{ const c = $('cewh'); let md = null; const ang = e => { const b = c.getBoundingClientRect(); return (Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180 / Math.PI + 450) % 360; }, df = (a, b) => ((a - b + 540) % 360) - 180;
  c.addEventListener('pointerdown', e => { const x = im(), L = x && cp(x).ce; if (!L?.length) return; const a = ang(e); let i = L.findIndex((q, k) => k === ceSel && Math.abs(df(a, q.h)) < (q.w ?? 24) + 8); if (i < 0) i = L.findIndex(q => Math.abs(df(a, q.h)) < (q.w ?? 24) + 8); if (i < 0) return; if (i !== ceSel) { ceSel = i; loadParams(); } const q = L[i], d = df(a, q.h), w = q.w ?? 24; md = Math.abs(Math.abs(d) - w) < 8 ? { k: 'w' } : { k: 'h', d }; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', e => { if (!md) return; const x = im(), q = cp(x).ce[ceSel], a = ang(e); if (md.k === 'w') q.w = Math.round(clampN(Math.abs(df(a, q.h)), 4, 90)); else q.h = (a - md.d + 360) % 360; const o = $('ce.w'); o.value = q.w; fillRange(o); $('o-ce.w').textContent = q.w; ceListUI(); interacting(); req(); });
  c.addEventListener('pointerup', () => { if (md) { md = null; commit(im(), 'Color Editor'); invalidateHi(); } }); }
// ---- Lớp: chủ thể, nền, từng người ----
const grayC = (w, h, f) => { const c = mkC(w, h), g = c.getContext('2d', { willReadFrequently: true }), id = g.createImageData(w, h), D = id.data; let nz = 0; for (let j = 0, i = 0; j < w * h; j++, i += 4) { const v = f(j) * 255; D[i] = D[i + 1] = D[i + 2] = v; D[i + 3] = 255; if (v > 127) nz++; } g.putImageData(id, 0, 0); c.nz = nz > w * h * .0004; return c; };
const needAI = x => { if (x?.ai) return true; toast('AI đang đọc ảnh này, chờ vài giây rồi bấm lại nhé'); return false; };
function subjLayer(inv) { const x = im(); if (!x || !needAI(x)) return; const w = x.prev.width, h = x.prev.height, A = E.personAlpha(x.prev, x.ai, { ...x.params, mask: [], objSel: [], subjOff: [] }, {}); const m = A && grayC(w, h, j => A[j] / 255); if (!m?.nz) return toast('AI không thấy người trong ảnh này'); const L = newLayer(x, { inv: !!inv }, inv ? 'Nền' : 'Chủ thể', m); commit(x, 'Thêm lớp ' + L.name); loadParams(); invalidateHi(); req(); toast(`Đã tạo lớp ${L.name}. Các thanh màu giờ chỉ chỉnh vùng này`); }
$('lysub').onclick = () => subjLayer(false); $('lybg').onclick = () => subjLayer(true);
async function peopleLayer(kind, who) { // kind: skin | hair | cloth | all · who: số thứ tự mặt, −1 = mọi người
  const x = im(); if (!x || !needAI(x)) return; const w = x.prev.width, h = x.prev.height, sg = x.ai.seg, c = mkC(w, h), g = c.getContext('2d', { willReadFrequently: true }); if (!sg) return toast('AI chưa tách được người trong ảnh này');
  g.imageSmoothingQuality = 'high'; const src = sg.data ? await createImageBitmap(new ImageData(new Uint8ClampedArray(sg.data), sg.width, sg.height)) : sg; g.drawImage(src, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, F = (x.ai.faces || []).map(f => { const X = (f[234].x + f[454].x) / 2 * w, Y = (f[10].y + f[152].y) / 2 * h, s = Math.max(Math.hypot((f[454].x - f[234].x) * w, (f[454].y - f[234].y) * h), Math.hypot((f[152].x - f[10].x) * w, (f[152].y - f[10].y) * h) * .74); return [X, Y, s]; });
  const M = new Float32Array(w * h); for (let j = 0, i = 0; j < M.length; j++, i += 4) { const P = d[i] / 255, sk = d[i + 1] / 255, hr = d[i + 2] / 255; let v = kind === 'skin' ? sk : kind === 'hair' ? hr : kind === 'cloth' ? Math.max(0, P - sk - hr) : P; if (v > .02 && who >= 0 && F.length > 1) { const X = j % w, Y = j / w | 0; let a = 1e9, b = 1e9; F.forEach((q, k) => { const dx = X - q[0], dy = Y - q[1], t = Math.hypot(dx, dy * (dy > 0 ? .45 : 1)) / q[2]; if (k === who) a = t; else b = Math.min(b, t); }); v *= clampN((b - a) / .25 + .5, 0, 1); } M[j] = v; }
  const R = E.refineMask({ width: w, height: h, data: x.prev.data }, M, Math.max(2, Math.min(w, h) * .006), 0), m = grayC(w, h, j => R[j]); if (!m.nz) return toast('AI không thấy vùng này trong ảnh'); const nm = { skin: 'Da', hair: 'Tóc', cloth: 'Quần áo', all: 'Người' }[kind] + (who >= 0 ? ` mặt ${who + 1} ·` : ''), L = newLayer(x, {}, nm, m); commit(x, 'Thêm lớp ' + L.name); loadParams(); invalidateHi(); req(); toast(`Đã tạo lớp ${L.name}. Các thanh màu giờ chỉ chỉnh vùng này`);
}
$('lyppl').onclick = e => { const x = im(); if (!x || !needAI(x)) return; const n = Math.min(8, x.ai.faces?.length || 0), R = (t, who) => el('div', { className: 'ppl' }, el('span', { textContent: t }), ...[['skin', 'Da'], ['hair', 'Tóc'], ['cloth', 'Quần áo'], ['all', 'Cả người']].map(([k, l]) => el('button', { textContent: l, onclick: () => { popOff(); peopleLayer(k, who); } }))); pop($('lyppl'), [R('Mọi người', -1), ...(n > 1 ? Array.from({ length: n }, (_, i) => R(`Mặt ${i + 1}`, i)) : [])]); };
$('lyplus').onclick = () => { if (!im()) return; pop($('lyplus'), [['Lớp trống (tô bằng cọ)', () => $('ly-brush').click()], ['Lớp phủ cả ảnh', () => { const x = im(); newLayer(x, { full: true }, 'Cả ảnh', null); commit(x, 'Thêm lớp cả ảnh'); loadParams(); req(); }], ['Lớp theo độ sáng', () => $('ly-full').click()], '-', ['Gradient thẳng', () => $('ly-glin').click()], ['Gradient tròn', () => $('ly-grad').click()], '-', ['Từ vùng đang chọn', () => $('ly-add').click()], ['Ngoài vùng đang chọn', () => $('ly-addinv').click()], ['Nhân đôi lớp này', () => { const x = im(), L = curLayer(x), id = 'l' + Date.now().toString(36); if (x.lmask?.[L.id]) x.lmask[id] = x.lmask[L.id]; x.params.layers = [...x.params.layers, { ...clone(L), id, name: L.name + ' (2)' }]; layerSel = x.params.layers.length - 1; commit(x, 'Nhân đôi lớp'); loadParams(); req(); }, !curLayer()]]); };
$('lyminus').onclick = () => { const x = im(); if (!curLayer(x)) return; const k = layerSel; x.params.layers = x.params.layers.filter((_, i) => i !== k); layerSel = Math.min(k, x.params.layers.length - 1); commit(x, 'Xóa lớp'); invalidateHi(); loadParams(); req(); };
// ---- Cọ, tẩy, gradient trên hàng công cụ ----
const lyPaint = er => { const x = im(); if (!x) return; if (!x.lmask?.[curLayer(x)?.id]) { if (curLayer(x)) maskBake(x); else if (er) return toast('Hãy chọn một lớp có mask trước'); else $('ly-brush').click(); } lyErase = er; setTool('lbrush'); lyMark(); toast(er ? 'Tẩy bớt mask của lớp' : 'Tô để thêm vùng cho lớp · giữ ⌥ để tẩy'); };
const lyMark = () => { $('lytb').classList.toggle('on', tool === 'lbrush' && !lyErase); $('lyte').classList.toggle('on', tool === 'lbrush' && lyErase); $('lytq').classList.toggle('on', tool === 'maskadd'); };
$('lytb').onclick = () => lyPaint(false); $('lyte').onclick = () => lyPaint(true); $('lytq').onclick = () => { if (!im()) return; setTool('maskadd'); lyMark(); toast('Quét lên vật cần chọn, rồi bấm ＋ và chọn Từ vùng đang chọn'); };
$('lytl').onclick = () => $('ly-glin').click(); $('lytr').onclick = () => $('ly-grad').click(); $('lyth').onclick = () => setTool('heal'); $('lytc').onclick = () => setTool('clone');
$('lyopt').onclick = () => { const s = $('s-lmask'); s.classList.toggle('show'); $('lyopt').classList.toggle('on', s.classList.contains('show')); if (s.classList.contains('show')) s.scrollIntoView({ block: 'nearest' }); };
new MutationObserver(lyMark).observe($('rail'), { subtree: true, attributes: true, attributeFilter: ['class', 'aria-pressed'] });
// ---- Gộp mask, tinh chỉnh mask. Mask mới nhận mã mới nên Hoàn tác trả lại được mask cũ ----
const maskOf = (x, L) => { const w = x.prev.width, h = x.prev.height; return E.layerWeight({ width: w, height: h, data: x.prev.data }, { ...L, rl: null, rh: null, op: 100 }, x.lmask?.[L.id]); };
function maskPut(x, L, M, w = x.prev.width, h = x.prev.height) { const id = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); (x.lmask ||= {})[id] = grayC(w, h, j => M[j]); L.id = id; L.inv = false; delete L.g; delete L.full; x.lmaskV = (x.lmaskV || 0) + 1; x.lmaskW = null; x.draft = null; }
const maskBake = x => { const L = curLayer(x); if (L) maskPut(x, L, maskOf(x, L)); };
function maskCombine(op, k) { const x = im(), L = curLayer(x), O = x.params.layers[k], a = maskOf(x, L), b = O && maskOf(x, O), M = new Float32Array(a.length); for (let j = 0; j < M.length; j++) M[j] = op === 'inv' ? 1 - a[j] : op === 'copy' ? b[j] : op === 'add' ? Math.max(a[j], b[j]) : op === 'sub' ? a[j] * (1 - b[j]) : op === 'and' ? Math.min(a[j], b[j]) : 1; maskPut(x, L, M); commit(x, 'Gộp mask'); invalidateHi(); loadParams(); req(); }
$('lycomb').onclick = () => { const x = im(), L = curLayer(x); if (!L) return; const O = x.params.layers.map((l, i) => [l, i]).filter(([l]) => l !== L), G = O.flatMap(([l, i]) => ['-', el('p', { className: 'hint', textContent: 'Với ' + l.name }), ['Chép mask', () => maskCombine('copy', i)], ['Cộng thêm', () => maskCombine('add', i)], ['Trừ đi', () => maskCombine('sub', i)], ['Chỉ giữ phần chung', () => maskCombine('and', i)]]); pop($('lycomb'), [['Đảo mask', () => maskCombine('inv')], ['Phủ kín mask', () => maskCombine('fill')], ...G]); };
$('lyref').onclick = () => { const x = im(), L = curLayer(x); if (!L) return; const M0 = maskOf(x, L), w = x.prev.width, h = x.prev.height, img = { width: w, height: h, data: x.prev.data }, u = Math.min(w, h) / 100, V = { r: 0, f: 0 }; let t = 0, dirty = false; const go = () => { clearTimeout(t); t = setTimeout(() => { if (curLayer(x) !== L) return; maskPut(x, L, E.refineMask(img, M0, V.r / 100 * 4 * u, V.f / 100 * 6 * u)); dirty = true; invalidateHi(); layersUI(); req(); }, 60); }, S = (k, l) => { const o = el('output', { textContent: '0' }), r = el('input', { type: 'range', min: 0, max: 100, value: 0 }); r.oninput = e => { e.stopPropagation(); V[k] = +r.value; o.textContent = r.value; fillRange(r); go(); }; fillRange(r); return el('div', { className: 'row' }, el('label', {}, l, o), r); }; const d = pop($('lyref'), [S('r', 'Bám mép'), S('f', 'Làm mềm'), ['Xong', () => {}]]); if (d) { d.classList.add('wide'); const rm = d.remove.bind(d); d.remove = () => { rm(); if (dirty) commit(x, 'Tinh chỉnh mask'); }; } };
// ---- Kéo mép để đổi cỡ cột công cụ, khung Lớp, dải ảnh ----
{ const root = document.documentElement.style, Z = store.get('mira.c1size', {}), put = () => { for (const [k, v, a, b] of [['cw', '--cw', 300, 620], ['lh', '--lh', 150, 720], ['sw', '--sw', 150, 520]]) if (Z[k]) root.setProperty(v, clampN(Z[k], a, Math.min(b, k === 'lh' ? innerHeight * .62 : innerWidth * .42)) + 'px'); else root.removeProperty(v); };
  const grip = (id, host, k, get) => { const g = el('div', { id, className: 'grip', title: 'Kéo để đổi cỡ · nhấp đúp để về mặc định' }); host.append(g); let on = false; g.addEventListener('pointerdown', e => { on = true; g.setPointerCapture(e.pointerId); g.classList.add('on'); e.preventDefault(); }); g.addEventListener('pointermove', e => { if (!on) return; Z[k] = Math.round(get(e)); put(); dispatchEvent(new Event('resize')); }); g.addEventListener('pointerup', () => { on = false; g.classList.remove('on'); store.set('mira.c1size', Z); drawCurve(); }); g.addEventListener('dblclick', () => { delete Z[k]; put(); store.set('mira.c1size', Z); dispatchEvent(new Event('resize')); }); return g; };
  grip('gripw', $('panel'), 'cw', e => e.clientX - $('panel').getBoundingClientRect().left); const gl = grip('gripl', $('panel'), 'lh', e => e.clientY - $('p-layers').getBoundingClientRect().top); grip('grips', $('strip'), 'sw', e => innerWidth - e.clientX); put(); addEventListener('resize', put); void gl; }

// ================= Mira Bot làm việc trong lúc AI chạy =================
// Chỉ theo dõi trạng thái có sẵn của app mỗi 200 ms, không xen vào việc của AI. Việc xong dưới 1/4 giây thì không hiện, đỡ chớp nháy
const agSt = { cur: null, want: '', since: 0, skin: 0 }, agOn = () => store.get('mira.agent', true) !== false;
const agSkin = () => { agSt.skin = performance.now(); }; // vừa bấm làm da: hiện tới khi ảnh nét vẽ xong
for (const id of ['skinw', 'auto']) $(id).addEventListener('click', () => { if (im()) agSkin(); });
$('presets')?.addEventListener('click', e => { if (e.target.closest('.tile') && im() && work === 'beauty') agSkin(); });
function agKind() { // việc đang chạy → cảnh
  if (running || dlg.open) return ''; const s = $('st-work').textContent; if (aiAcneOn) return 'skin'; if (/tách|nét viền/i.test(s)) return 'cut'; if (picking || /nhận diện/i.test(s)) return 'scan'; if (aiBusy || /Generative|chi tiết|Patch|Đang tải mô hình|AI đang vẽ/i.test(s)) return 'paint'; if (wbBusy || toneBusy) return 'scan';
  const x = im(); if (x?.aiState === 'run' || x?.aiState === 'wait') return 'scan'; if (agSt.skin) { const t = performance.now() - agSt.skin; if (t < 1500 || (hiBusy && t < 15000)) return 'skin'; agSt.skin = 0; } if (hq.now && !hq.now.off && hq.now.x === x) return 'paint mini'; return '';
}
function agTick() {
  const k = agOn() && !document.hidden && !document.body.classList.contains('home') ? agKind() : '', now = performance.now(), c = agSt.cur; if (k !== agSt.want) { agSt.want = k; agSt.since = now; }
  if (c && c.job !== k) { if (now - c.born > 700 && now - agSt.since > (k && !k.includes('mini') ? 0 : 250)) { agSt.cur = null; k && !k.includes('mini') ? c.off() : c.job.includes('mini') ? c.off() : c.end(true); } }
  if (!agSt.cur && k && now - agSt.since > (k.includes('mini') ? 1800 : 250)) { document.querySelectorAll('#stage > .agent').forEach(q => q.remove()); const [a, m] = k.split(' '); agSt.cur = mkAgent(a, $('stage'), m || ''); agSt.cur.job = k; }
  agSt.cur?.el.classList.toggle('up', ['gtask', 'ptask', 'ltask'].some(i => $(i) && !$(i).hidden));
  if (agSt.cur) { const m = $('st-work').textContent.match(/(\d+)\s*%/); agSt.cur.say(m ? +m[1] / 100 : null); }
}
setInterval(agTick, 200);
// Xuất ảnh: xưởng đóng gói ngay trong bảng xuất
let agPack = null;
const agExport = (on, done, all) => { if (on === 'start') { agPack?.off(); agPack = agOn() ? mkAgent('pack', $('exag'), 'inl') : null; agPack?.say(null, '0/' + all); } else if (on === 'step') agPack?.say(null, done + '/' + all); else if (on === 'end' && agPack) { const a = agPack; agPack = null; if (done) { a.say(null, 'OK'); a.end(true, all ? 'Hoàn tất, sẵn sàng giao khách!' : 'Xong, còn vài ảnh cần làm lại'); } else a.end(false); } };
$('agon').checked = agOn(); $('agon').onchange = e => { store.set('mira.agent', e.target.checked); if (!e.target.checked) { agSt.cur?.off(); agSt.cur = null; agPack?.off(); agPack = null; } };

window.__bs = { get PS() { return PS; }, rel, viewRot, unrot, env, presetP: n => allPresets().find(t => t.n === n)?.p, projOpen, homeShow, homeDraw, sesFlush, get proj() { return proj; }, fltPick, flt, setWork, get work() { return work; }, stepTo, lazyFile, get cur() { return cur; }, needO, stash, heavy, ex, runExport, openExport, expList, batchDo, batchUndo, stripSoon, get exFail() { return exFail; }, setScope(v) { lutScope = v; lutScopeUI(); }, hq, hqIdle, hqAdd, sesSave, sesRestore, get sesMiss() { return sesMiss; }, redo, removeImg, setTool, get tool() { return tool; }, brushOp, wandAt, cropApply, get cropEd() { return cropEd; }, set cropEd(v) { cropEd = v; }, redEye, TOOLBOX, gselLayer, lyCur, lyDone, commitX: commit, undo, pen, penMake, get selMode() { return selMode; }, isMask: () => isMask(), gselStroke, gselPoly, gselRun, gselClear, gselComps, get gpre() { return gpre(); }, nrScore, scoreVar, get NR_BAD() { return NR_BAD; }, set NR_BAD(v) { NR_BAD = v; }, glPick, glEye, glMore, glDel, genCancel, glOps, get aiBusy() { return aiBusy; }, images, importFiles, select, fit, zoomAt, hiBase, aiAcne, pen, genPoly, samRegion, samSweep, O, hover, get picking() { return picking; }, objMap, objDo, objSize, objHover, gselCut, gselInvert, layerViaCopy, addLayer, regen, gen, workerJob, px16, rw: () => rw, rawSoon, rawFull, eraseStroke, matchTexture, aiFill, healSpot, smartMask, wholeObj, mkC, setRating, setLabel, toggleCg, cePick, newLayer, loadParams, commit, openCpd, setTool, layersUI, st: () => ({ rawBusy, cur }) }; // để tự kiểm thử

// ===== Chế độ Photoshop (ps.js) =====
const psSize = () => { const x = im(); if (!x) return; const v = 100 * Math.log(Math.max(.002, PS.S.size / 2 / Math.max(x.fw, x.fh)) / .002) / Math.log(125); $('bsize').value = Math.max(0, Math.min(100, v)); $('o-bsize').textContent = PS.S.size + ' px'; };
const setCur = () => { vp.style.cursor = { move: 'default', hand: 'grab', rotview: 'grab', type: 'text', vtype: 'vertical-text', psel: 'default', dsel: 'default' }[tool] || (PS?.PSNEW.includes(tool) && !PAINT.includes(tool) ? 'crosshair' : 'none'); };
PS = initPS({ $, cv, vp, octx, ov, mkC, E, store, toast, im, images, get work() { return work; }, get tool() { return tool; }, get zoom() { return zoom; }, get panX() { return panX; }, get panY() { return panY; }, get fitted() { return fitted; }, get aiBusy() { return aiBusy; }, get space() { return spaceDown; }, get showOrig() { return showOrig; }, get layerSel() { return layerSel; }, get cropEd() { return cropEd; }, get plasso() { return mstroke?.kind === 'plasso'; }, get pen() { return pen; }, mods, win: window.native?.platform !== 'darwin' && !!window.native,
  setPan(x, y) { panX = x; panY = y; fitted = false; applyView(); }, setTool, applyOp, glOps, glPick, opsChanged, commit, req, reqOv, applyView, scheduleHi, invalidateHi, fit, to100, zoomAt, select, hiBase, needF, undo, redo, jumpHist, pickImages, openExport(k) { openExport(); if (k === 'size') document.querySelector('#e-size [data-v=x]')?.click(); }, sesSave, openSec, lyPng: op => { if (op) { lyEdit = op.gl.id; lyPng().finally(() => { lyEdit = null; ltaskUI(); }); } }, lyCur, gselGet, gselSet, gselTrim, gselClear, gselInvert, gselRun, gtaskUI, penMake, quickMask, bsWait, cursorRefresh, psBrush: () => psBrush(), sizeUI: () => psSize(),
  newAdj(x, n, sel) { const L = newLayer(x, sel ? {} : { full: true }, n, sel ? selAlpha(x) : null); L.name = n + ' ' + x.params.layers.length; commit(x, 'New Adjustment Layer'); loadParams(); invalidateHi(); req(); }, pickAdj(i) { layerSel = i; loadParams(); layersUI(); req(); }, delAdj() { const x = im(); x.params.layers = x.params.layers.filter((_, k) => k !== layerSel); layerSel = -1; commit(x, 'Delete Layer'); loadParams(); invalidateHi(); req(); PS.ui(); }, adjOp(v) { const l = curLayer(); if (!l) return; l.op = v; commit(im(), 'Opacity Change'); loadParams(); invalidateHi(); req(); PS.ui(); },
  bgThumb(x) { if (!x.orig) return null; if (!x.psTh || x.psTh.of !== x.orig) { const k = 80 / Math.max(x.orig.width, x.orig.height), a = mkC(x.orig.width, x.orig.height), c = mkC(Math.max(1, x.orig.width * k | 0), Math.max(1, x.orig.height * k | 0)); a.getContext('2d').putImageData(x.orig, 0, 0); c.getContext('2d').drawImage(a, 0, 0, c.width, c.height); c.of = x.orig; x.psTh = c; } return x.psTh; } });
$('bsize').addEventListener('input', () => { const x = im(); if (work === 'ps' && x) { PS.S.size = Math.max(1, Math.round(.004 * Math.pow(125, +$('bsize').value / 100) * Math.max(x.fw, x.fh))); PS.optsUI(); queueMicrotask(() => { if (work === 'ps') $('o-bsize').textContent = PS.S.size + ' px'; }); } });
new ResizeObserver(() => PS.drawRulers()).observe(vp);
railBuild(); railMark(tool); PS.build(); PS.optsUI();
$('wtol')?.addEventListener('input', e => $('o-wtol').textContent = e.target.value);
