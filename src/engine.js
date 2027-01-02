import { TRI, UV } from './facemesh.js';
// Mira Studio — bộ xử lý ảnh.
// Một ảnh đi qua 3 tầng:
//   1) Làm đẹp tại chỗ (cần biết vị trí: da, mắt, môi…): xóa mụn AI, mịn da, quầng thâm, bóng dầu, độ trong…
//   2) Màu toàn ảnh (giống Photoshop/Lightroom): gom hết vào MỘT bảng màu 3D 33×33×33 rồi tra bảng — nhanh dù có nhiều thanh trượt.
//   3) Hình học và nền: chỉnh dáng mặt bằng trường dịch chuyển, rồi ghép phông nền.
// "view" cho phép xử lý một mảnh của ảnh lớn (khi phóng to) mà vẫn khớp vị trí với cả ảnh:
//   { W, H } = kích thước cả ảnh ở độ phân giải này, { ox, oy } = góc trên trái của mảnh.

export const LM = {
  oval: [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109],
  eyeA: [33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],
  eyeB: [263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249],
  lowA: [33,7,163,144,145,153,154,155,133], lowB: [263,249,390,373,374,380,381,382,362],
  browA: [70,63,105,66,107,55,65,52,53,46], browB: [300,293,334,296,336,285,295,282,283,276],
  lipOut: [61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146],
  lipIn: [78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95],
  jawA: [93,132,58,172,136], jawB: [323,361,288,397,365], vA: [172,136,150,149,176], vB: [397,365,379,378,400]
};

export const HSL_BANDS = [['red', 'Đỏ', 0, '#e5484d'], ['orange', 'Cam', 30, '#f08c2e'], ['yellow', 'Vàng', 60, '#e8c62e'], ['green', 'Lục', 120, '#3fae5a'],
  ['aqua', 'Ngọc', 180, '#2bb3b8'], ['blue', 'Lam', 225, '#3c72e0'], ['purple', 'Tím', 270, '#8a5be0'], ['magenta', 'Hồng', 315, '#d64fa8']];
const curve0 = () => [[0, 0], [255, 255]];
export const DEFAULTS = {
  // chân dung
  acne: 0, body: 0, smooth: 0, db: 0, sculpt: 0, ivory: 0, skinKeep: 0, /* giữ màu da thật: 0 = AI tự theo loại da */ wrinkle: 0, dark: 0, even: 0, shine: 0, clear: 0, whiten: 0, rosy: 0, skinOnly: 1, keepMole: 1,
  texture: 60, skinGrain: 0, // giữ kết cấu da khi làm mịn (%), hạt da tự nhiên
  mkLip: 0, mkLipC: '#c8324a', mkGloss: 0, mkBlush: 0, mkBlushC: '#f2788c', mkShadow: 0, mkShadowC: '#b46e5a', mkLiner: 0, mkBrow: 0, mkContour: 0, mkHigh: 0, // trang điểm
  mkOmbre: 0, mkLipLine: 0, mkLash: 0, mkAegyo: 0, mkBrowC: '#4a3428', mkLook: '', mkAmt: 80, mkOff: [], /* mặt không trang điểm (số thứ tự) */ // kiểu trang điểm đang chọn và mức độ
  wrFore: 0, wrFrown: 0, wrEye: 0, wrSmile: 0, wrNeck: 0, eyeBag: 0, dblChin: 0, // nếp nhăn từng vùng, bọng mắt, nọng cằm
  irisL: 0, eyeWhite: 0, eyeVein: 0, catchl: 0, skinFin: 0, // tròng đen, lòng trắng, gân đỏ, đốm sáng; bề mặt da: lì (−) ↔ căng bóng (+)
  strayH: 0, // dọn tóc con bay quanh đầu và lòa xòa trên mặt
  beF: {}, // mức làm đẹp riêng từng người: { [số thứ tự mặt]: 0…100 }, không ghi = theo nhóm
  beG: { k: 30 }, mkG: ['m', 'k'], beGo: {}, mkOn: [], // theo nhóm f nữ, m nam, k trẻ em: mức làm đẹp (không ghi = 100); nhóm không trang điểm; nhóm do người dùng sửa lại { [mặt]: 'f'|'m'|'k'|'' }; mặt vẫn trang điểm dù nhóm tắt
  glare: 0, teethFix: 0, // khử lóa trên tròng kính; khép khe răng, răng sứt, đều màu răng
  pitS: 0, strM: 0, tallS: 0, // mỡ vùng nách, rạn da, tăng chiều cao
  waistS: 0, armS: 0, legS: 0, // eo, cánh tay trần, chân (đầy − ↔ thon +)
  eyeH: 0, eyeTilt: 0, eyeBal: 0, browT: 0, browD: 0, noseB: 0, noseTip: 0, lipU: 0, lipL: 0, foreW: 0, bodyS: 0,
  faceAdj: {}, // chỉnh dáng riêng từng khuôn mặt: { [số thứ tự mặt]: { slim, vline, … } }
  hairL: 0, hairShine: 0, hairD: 0, hairGrey: 0, hairDye: 0, hairC: '#5a3a28', hairOff: [], // tóc; hairOff = người không chỉnh tóc
  slim: 0, vline: 0, chin: 0, eyes: 0, nose: 0, lipsize: 0, smile: 0, temple: 0, cheekb: 0, jawb: 0, faceW: 0, small: 0, hairline: 0, brow: 0, eyeGap: 0, noseL: 0, mouthW: 0, eyebright: 0, teeth: 0, lipcolor: 0,
  // ánh sáng & màu
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, warm: 0, tint: 0, vibrance: 0, sat: 0,
  clarity: 0, sharp: 0, glow: 0, fade: 0, vig: 0, grain: 0,
  tv: 4, dehaze: 0, nrL: 0, nrC: 0, // khử mờ sương, giảm nhiễu (độ sáng / màu)
  skinGuard: 0, // giữ màu da khi đổi màu (style, preset tự bật)
  stHue: 0, stSat: 0, stLig: 0, // tông da đồng đều (kiểu Skin Tone của Capture One)
  bright: 0, structure: 0, clarM: 'nat', vigM: 'elip', lvc: null, // Độ sáng (vùng trung tính), Structure, kiểu Clarity, kiểu viền tối, Levels riêng từng kênh { r|g|b: [đen vào, trắng vào, gamma, đen ra, trắng ra] }
  lvB: 0, lvW: 0, lvG: 0, lvOB: 0, lvOW: 0, // Levels: đen vào, trắng vào, trung tính (gamma), đen ra, trắng ra
  curves: { rgb: curve0(), r: curve0(), g: curve0(), b: curve0(), l: curve0() }, // l: đường cong độ sáng (giữ màu)
  ce: [], // chỉnh màu nâng cao (Color Editor): [{ h: sắc độ tâm, w: độ rộng (°), f: độ mềm, dh, ds, dl }]
  hsl: Object.fromEntries(HSL_BANDS.map(b => [b[0], [0, 0, 0]])),
  grade: { shH: 210, shS: 0, hiH: 40, hiS: 0, bal: 0, mdH: 30, mdS: 0, maH: 30, maS: 0, shL: 0, mdL: 0, hiL: 0 }, // cân bằng màu 3 vùng + tổng thể (Color Balance)
  lut: '', lutAmt: 100,
  // phông nền
  bgmode: 'none', bgblur: 50, bgcolor: '#f4f1ee', feather: 30,
  objSel: [], // vật thể AI chọn bằng 1 cú bấm: { m: 'add'|'sub'|'only', x, y, id } (mặt nạ lưu ở ai.obj[id])
  subjOff: [], // các chủ thể/vật thể đã bỏ khỏi vùng tách (lưu bằng điểm giữa, tọa độ 0..1)
  edge: { smooth: 0, contrast: 0, shift: 0, decon: 100, ai: 1 }, // ai: AI tính độ trong suốt theo màu ở viền (tóc, voan) // tinh chỉnh vùng chọn: làm trơn, độ sắc viền, co/giãn viền, khử màu nền (%)
  mask: [] // nét cọ sửa vùng tách nền: { m: 'add'|'sub', pts: [[x,y]…] (0..1), r (theo cạnh dài), soft, smart }
};
export const FACE_KEYS = ['slim', 'vline', 'chin', 'eyes', 'nose', 'lipsize', 'smile', 'temple', 'cheekb', 'jawb', 'faceW', 'small', 'hairline', 'brow', 'eyeGap', 'noseL', 'mouthW', 'eyeH', 'eyeTilt', 'eyeBal', 'browT', 'browD', 'noseB', 'noseTip', 'lipU', 'lipL', 'foreW', 'bodyS', 'waistS', 'armS', 'legS'];
// các mức làm đẹp tắt đi khi một người đặt mức 0 (dáng mặt có phần chỉnh riêng)
export const PERSON_KEYS = ['acne', 'body', 'pitS', 'strM', 'shine', 'wrinkle', 'dark', 'db', 'smooth', 'skinGrain', 'even', 'ivory', 'clear', 'whiten', 'rosy', 'sculpt', 'eyebright', 'teeth', 'teethFix', 'glare', 'lipcolor', 'wrFore', 'wrFrown', 'wrEye', 'wrSmile', 'wrNeck', 'eyeBag', 'dblChin', 'irisL', 'eyeWhite', 'eyeVein', 'catchl', 'skinFin', 'mkLip', 'mkGloss', 'mkOmbre', 'mkLipLine', 'mkBlush', 'mkShadow', 'mkLiner', 'mkLash', 'mkAegyo', 'mkBrow', 'mkContour', 'mkHigh', 'hairL', 'hairShine', 'hairD', 'hairGrey', 'hairDye', 'strayH'];
const COLOR_KEYS = ['stHue', 'stSat', 'stLig', 'lvB', 'lvW', 'lvG', 'lvOB', 'lvOW', 'bright', 'lvc', 'exposure', 'contrast', 'whites', 'blacks', 'warm', 'tint', 'vibrance', 'sat', 'fade', 'curves', 'hsl', 'ce', 'grade', 'lut', 'lutAmt'];

const mkCanvas = (w, h) => { if (typeof document === 'undefined') return new OffscreenCanvas(Math.max(1, w), Math.max(1, h)); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const fullView = (w, h) => ({ W: w, H: h, ox: 0, oy: 0 });
const ref = V => Math.min(V.W, V.H);

// ---------- Làm mờ hộp 2 lượt (xấp xỉ Gauss) ----------
function boxH(s, d, w, h, r) { // chia ba đoạn (mép trái, giữa, mép phải) để đoạn giữa khỏi phải kiểm mép ở từng điểm
  const k = 1 / (r + r + 1), m = w - 1, q = r * 4, A = Math.min(w, r + 1), Z = Math.max(A, w - r);
  for (let y = 0; y < h; y++) { const o = y * w * 4; let a = s[o] * (r + 1), b = s[o + 1] * (r + 1), c = s[o + 2] * (r + 1); for (let x = 0; x < r; x++) { const i = o + Math.min(x, m) * 4; a += s[i]; b += s[i + 1]; c += s[i + 2]; }
    const step = (x, p, n) => { a += s[p] - s[n]; b += s[p + 1] - s[n + 1]; c += s[p + 2] - s[n + 2]; const i = o + x * 4; d[i] = a * k; d[i + 1] = b * k; d[i + 2] = c * k; };
    for (let x = 0; x < A; x++) step(x, o + Math.min(x + r, m) * 4, o);
    for (let i = o + A * 4, e = o + Z * 4; i < e; i += 4) { const p = i + q, n = p - q - q - 4; a += s[p] - s[n]; b += s[p + 1] - s[n + 1]; c += s[p + 2] - s[n + 2]; d[i] = a * k; d[i + 1] = b * k; d[i + 2] = c * k; }
    for (let x = Z; x < w; x++) step(x, o + m * 4, o + Math.max(x - r - 1, 0) * 4); } }
function boxV(s, d, w, h, r) { // đi theo HÀNG (giữ tổng của từng cột) → nhanh gấp nhiều lần so với đi dọc từng cột, kết quả y hệt
  const k = 1 / (r + r + 1), m = h - 1, st = w * 4, A = new Float64Array(st);
  for (let i = 0; i < st; i++) A[i] = s[i] * (r + 1);
  for (let y = 0; y < r; y++) { const o = Math.min(y, m) * st; for (let i = 0; i < st; i++) A[i] += s[o + i]; }
  for (let y = 0; y < h; y++) { const p = Math.min(y + r, m) * st, q = Math.max(y - r - 1, 0) * st, o = y * st; for (let i = 0; i < st; i += 4) { d[o + i] = (A[i] += s[p + i] - s[q + i]) * k; d[o + i + 1] = (A[i + 1] += s[p + i + 1] - s[q + i + 1]) * k; d[o + i + 2] = (A[i + 2] += s[p + i + 2] - s[q + i + 2]) * k; } }
}
// Ảnh 16-bit: dữ liệu là số thực 0..255 (Float16Array) thay vì số nguyên 8-bit → các bước chỉnh không làm tròn, chuyển màu mịn
export const isDeep = d => !(d instanceof Uint8ClampedArray);
const likeArr = (s, n) => isDeep(s) ? new Float16Array(n) : new Uint8ClampedArray(n), likeImg = (s, w, h) => isDeep(s) ? { width: w, height: h, data: new Float16Array(w * h * 4) } : new ImageData(w, h);
const F16 = { pixelFormat: 'rgba-float16' }, ctx2 = (c, deep) => c.getContext('2d', deep ? { willReadFrequently: true, colorType: 'float16' } : { willReadFrequently: true });
export const toF16 = img => { const d = new Float16Array(img.data.length), s = img.data; for (let i = 0; i < d.length; i++) d[i] = s[i] / 255; for (let i = 3; i < d.length; i += 4) d[i] = 1; return new ImageData(d, img.width, img.height, F16); };
export const getDeep = (g, w, h) => { const d = g.getImageData(0, 0, w, h, F16).data; for (let i = 0; i < d.length; i++) d[i] *= 255; return d; };
// Làm mờ bán kính lớn: kết quả rất mượt nên tính trên bản thu nhỏ q lần rồi nội suy lên, khác bản tính đủ dưới 1 mức sáng mà nhanh gấp 3–4 lần
function lowQ(r, k) { const m = Math.max(1, Math.floor(r / k)); let b = 1, e = 9; for (let q = m; q >= Math.max(1, m - 2); q--) { const z = Math.abs(r / q - Math.round(r / q)) / (r / q); if (z < e - .01) { e = z; b = q; } } return Math.min(b, 12); }
function blurLow(s, w, h, r) {
  const q = lowQ(r, 4), gw = Math.ceil(w / q), gh = Math.ceil(h / q), g = new Float32Array(gw * gh * 4), rr = Math.max(1, Math.round(r / q));
  for (let y = 0; y < gh; y++) { const y1 = Math.min(h, y * q + q), y0 = y * q; for (let x = 0; x < gw; x++) { const x0 = x * q, x1 = Math.min(w, x0 + q), n = (x1 - x0) * (y1 - y0); let a = 0, b = 0, c = 0; for (let v = y0; v < y1; v++) for (let i = (v * w + x0) * 4, e = (v * w + x1) * 4; i < e; i += 4) { a += s[i]; b += s[i + 1]; c += s[i + 2]; } const o = (y * gw + x) * 4; g[o] = a / n; g[o + 1] = b / n; g[o + 2] = c / n; } }
  const t = new Float32Array(g.length); boxH(g, t, gw, gh, rr); boxV(t, g, gw, gh, rr); boxH(g, t, gw, gh, rr); boxV(t, g, gw, gh, rr);
  const d = likeArr(s, s.length), R = new Float32Array(gw * 4), X = new Int32Array(w), T = new Float32Array(w); for (let x = 0; x < w; x++) { const f = clamp((x + .5) / q - .5, 0, gw - 1), a = Math.min(gw - 2 < 0 ? 0 : gw - 2, f | 0); X[x] = a * 4; T[x] = gw > 1 ? f - a : 0; } const up = gw > 1 ? 4 : 0;
  for (let y = 0; y < h; y++) { const f = clamp((y + .5) / q - .5, 0, gh - 1), a = f | 0, b = Math.min(gh - 1, a + 1), v = f - a, p = a * gw * 4, n = b * gw * 4; for (let i = 0; i < R.length; i++) R[i] = g[p + i] + (g[n + i] - g[p + i]) * v; for (let x = 0, i = y * w * 4; x < w; x++, i += 4) { const o = X[x], t1 = T[x]; d[i] = R[o] + (R[o + up] - R[o]) * t1; d[i + 1] = R[o + 1] + (R[o + up + 1] - R[o + 1]) * t1; d[i + 2] = R[o + 2] + (R[o + up + 2] - R[o + 2]) * t1; } }
  return d;
}
// như hai lần blur1() liên tiếp
function soft2(m, w, h, r) {
  const q = lowQ(r, 4); if (q < 2) return blur1(blur1(m, w, h, r), w, h, r); const gw = Math.ceil(w / q), gh = Math.ceil(h / q), g = new Float32Array(gw * gh), rr = Math.max(1, Math.round(r / q));
  for (let y = 0; y < gh; y++) { const y0 = y * q, y1 = Math.min(h, y0 + q); for (let x = 0; x < gw; x++) { const x0 = x * q, x1 = Math.min(w, x0 + q); let a = 0; for (let v = y0; v < y1; v++) for (let j = v * w + x0, e = v * w + x1; j < e; j++) a += m[j]; g[y * gw + x] = a / ((x1 - x0) * (y1 - y0)); } }
  const G = blur1(blur1(g, gw, gh, rr), gw, gh, rr), d = new Float32Array(w * h), R = new Float32Array(gw + 1);
  for (let y = 0; y < h; y++) { const f = clamp((y + .5) / q - .5, 0, gh - 1), a = f | 0, b = Math.min(gh - 1, a + 1), v = f - a; for (let x = 0; x < gw; x++) R[x] = G[a * gw + x] + (G[b * gw + x] - G[a * gw + x]) * v; R[gw] = R[gw - 1]; for (let x = 0, j = y * w; x < w; x++, j++) { const u = clamp((x + .5) / q - .5, 0, gw - 1), o = u | 0; d[j] = R[o] + (R[o + 1] - R[o]) * (u - o); } }
  return d;
}
export function blur(s,w,h,r){if(r>=10&&w>64&&h>64)return blurLow(s,w,h,r);const a=likeArr(s,s.length),b=likeArr(s,s.length);boxH(s,a,w,h,r);boxV(a,b,w,h,r);boxH(b,a,w,h,r);boxV(a,b,w,h,r);return b}
function blur1(m, w, h, r) { // làm mờ một kênh Float32
  const t = new Float32Array(m.length), o = new Float32Array(m.length), k = 1 / (2 * r + 1);
  const A0 = Math.min(w, r), Z0 = Math.max(A0, w - r - 1);
  for (let y = 0; y < h; y++) { let a = 0; const b = y * w; for (let x = -r; x <= r; x++) a += m[b + clamp(x, 0, w - 1)]; for (let x = 0; x < A0; x++) { t[b + x] = a * k; a += m[b + Math.min(x + r + 1, w - 1)] - m[b]; } for (let i = b + A0, e = b + Z0; i < e; i++) { t[i] = a * k; a += m[i + r + 1] - m[i - r]; } for (let x = Z0; x < w; x++) { t[b + x] = a * k; a += m[b + Math.min(x + r + 1, w - 1)] - m[b + Math.max(x - r, 0)]; } }
  const A = new Float64Array(w); for (let y = -r; y <= r; y++) { const q = clamp(y, 0, h - 1) * w; for (let x = 0; x < w; x++) A[x] += t[q + x]; }
  for (let y = 0; y < h; y++) { const p = Math.min(y + r + 1, h - 1) * w, q = Math.max(y - r, 0) * w, b = y * w; for (let x = 0; x < w; x++) { o[b + x] = A[x] * k; A[x] += t[p + x] - t[q + x]; } }
  return o;
}
const band = (v, a, b, f) => clamp((v - a + f) / f, 0, 1) * clamp((b + f - v) / f, 0, 1);
// Hai lớp làm mờ: B (≈ cỡ vết sần trên da) và Sm (rất nhẹ, tách lỗ chân lông/kết cấu da).
// Bán kính tính theo bề ngang khuôn mặt (fw) để ảnh cận mặt hay toàn thân đều cho kết quả như nhau.
export function caches(src, w, h, V = fullView(w, h), fw = 0, faces = null) {
  const r = fw ? clamp(Math.round(fw * .025), 2, 48) : Math.max(2, Math.round(ref(V) / 140));
  const rs = Math.max(1, Math.round(fw ? fw * .004 : ref(V) / 900));
  const C = { B: blur(src, w, h, r), Sm: blur(src, w, h, rs), r, rs, fw: fw || r / .025, odd: oddFaces(faces, V, w, h, fw) };
  perFace(src, C.B, w, h, C.odd, f => clamp(Math.round(f * .025), 2, 48)); perFace(src, C.Sm, w, h, C.odd, f => Math.max(1, Math.round(f * .004)));
  return C;
}
// Ảnh nhóm: mặt ở gần to gấp mấy lần mặt ở xa → mỗi mặt lệch cỡ được tính lại bằng bán kính của chính nó, rồi hòa mềm vào ảnh chung.
// Trả về ô ảnh quanh từng mặt lệch cỡ (mặt to trước, mặt nhỏ sau)
function oddFaces(faces, V, w, h, fw) {
  const o = []; if (!fw || !(faces?.length > 1)) return o;
  for (const f of faces) { const F = faceWidth([f], V); if (F / fw < 1.2 && F / fw > .84) continue;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of f) { const X = q.x * V.W - V.ox, Y = q.y * V.H - V.oy; a = Math.min(a, X); b = Math.min(b, Y); c = Math.max(c, X); d = Math.max(d, Y); }
    const e = F * .4, x0 = Math.max(0, Math.floor(a - e)), y0 = Math.max(0, Math.floor(b - e)), x1 = Math.min(w, Math.ceil(c + e)), y1 = Math.min(h, Math.ceil(d + e)); if (x1 - x0 < 8 || y1 - y0 < 8) continue;
    o.push({ F, x0, y0, w: x1 - x0, h: y1 - y0, a, b, c, d, e }); }
  return o.sort((p, q) => q.F - p.F);
}
const oddW = (o, x, y) => { const X = x + o.x0, Y = y + o.y0, dx = Math.max(o.a - X, X - o.c, 0), dy = Math.max(o.b - Y, Y - o.d, 0), q = clamp(1.05 - Math.hypot(dx, dy) / o.e, 0, 1); return q * q * (3 - 2 * q); };
const cutTile = (s, w, o) => { const t = likeArr(s, o.w * o.h * 4); for (let y = 0; y < o.h; y++) { const a = ((o.y0 + y) * w + o.x0) * 4; t.set(s.subarray(a, a + o.w * 4), y * o.w * 4); } return t; };
function perFace(src, D, w, h, odd, rad) {
  for (const o of odd || []) { const b = blur(cutTile(src, w, o), o.w, o.h, rad(o.F));
    for (let y = 0, k = 0; y < o.h; y++) for (let x = 0, i = ((o.y0 + y) * w + o.x0) * 4; x < o.w; x++, i += 4, k += 4) { const q = oddW(o, x, y); if (q > 0) for (let c = 0; c < 3; c++) D[i + c] += (b[k + c] - D[i + c]) * q; } }
}
export function faceWidth(faces, V) {
  if (!faces?.length) return 0;
  const ws = faces.map(f => Math.hypot((f[234].x - f[454].x) * V.W, (f[234].y - f[454].y) * V.H)).sort((a, b) => a - b);
  return ws[ws.length >> 1];
}

// ---------- Điểm mốc khuôn mặt ----------
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const norm = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
function geo(f, V) {
  const P = i => [f[i].x * V.W - V.ox, f[i].y * V.H - V.oy];
  const fw = dist(P(234), P(454)), down = norm([P(152)[0] - P(168)[0], P(152)[1] - P(168)[1]]);
  const cen = a => [a.reduce((s, p) => s + p[0], 0) / a.length, a.reduce((s, p) => s + p[1], 0) / a.length];
  return { P, fw, down, eyeAc: cen(LM.eyeA.map(P)), eyeBc: cen(LM.eyeB.map(P)), eyeW: (dist(P(33), P(133)) + dist(P(263), P(362))) / 2,
    mouthW: dist(P(61), P(291)), noseW: dist(P(129), P(358)), nose: P(4) };
}

// Mặt quay ngang: bề ngang đo được bị hẹp lại → lấy theo chiều cao. sA, sB: độ tin của từng bên mặt (bên khuất và mặt nghiêng gần 90° thì lưới điểm lệch khỏi mắt, môi thật → thôi vẽ)
function turned(g) {
  const A = g.P(234), B = g.P(454), n = g.P(1), dn = g.down, lat = P => (P[0] - n[0]) * dn[1] - (P[1] - n[1]) * dn[0], a = lat(A), b = lat(B), la = Math.abs(a), lb = Math.abs(b), q = a * b > 0 ? Math.min(la, lb) / Math.max(la, lb, 1) : 0;
  const near = 1 - clamp((q - .5) / .07, 0, 1), far = near * (1 - clamp((q - .08) / .2, 0, 1)), wa = dist(g.P(33), g.P(133)), wb = dist(g.P(263), g.P(362));
  return { ...g, q, fw: Math.max(g.fw, dist(g.P(10), g.P(152)) * .7), eyeW: q > .05 ? Math.max(wa, wb) : g.eyeW, sA: la >= lb ? near : far, sB: la >= lb ? far : near };
}

// ---------- Chỉnh dáng mặt: trường dịch chuyển tính trước, lấy mẫu song tuyến ----------
export function buildField(w, h, faces, p, V = fullView(w, h), chinOK, skinW) {
  if (!faces?.length) return null;
  const regions = [], HC = faces.length > 1 ? faces.map(f => { const g = geo(f, V), a = g.P(10), b = g.P(152); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(g.fw, dist(a, b) * .74)]; }) : null;
  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi], pf = p.faceAdj?.[fi] ? { ...p, ...p.faceAdj[fi] } : p;
    if (!FACE_KEYS.some(k => pf[k]) && !p.dblChin) continue;
    const g = geo(f, V), prim = [];
    const push = (c, r, v) => prim.push([0, c[0], c[1], r, v[0], v[1]]);
    const bulge = (c, r, k) => prim.push([1, c[0], c[1], r, k, 0]);
    const out2 = (P, o, k) => { const v = norm([P[0] - o[0], P[1] - o[1]]); return [v[0] * k, v[1] * k]; };
    // trục dọc của chính khuôn mặt (đầu nghiêng vẫn bóp đúng hai bên hàm); mặt quay ngang thì bớt lực ở phía bị khuất
    const A = g.P(234), B = g.P(454), nz = g.P(1), dn = g.down, sx = [dn[1], -dn[0]], lat = (P, O) => (P[0] - O[0]) * sx[0] + (P[1] - O[1]) * sx[1];
    const la = Math.abs(lat(A, nz)), lb = Math.abs(lat(B, nz)), lm = Math.max(la, lb, 1), ka = clamp((la / lm - .12) / .48, 0, 1), kb = clamp((lb / lm - .12) / .48, 0, 1), M0 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    const jaw = (ids, k, r, up, amt) => { for (const i of ids) { const P = g.P(i), t = (P[0] - M0[0]) * dn[0] + (P[1] - M0[1]) * dn[1] - g.fw * up; push(P, g.fw * r, out2(P, [M0[0] + dn[0] * t, M0[1] + dn[1] * t], g.fw * amt * k)); } };
    if (pf.slim) { const v = pf.slim / 100; jaw(LM.jawA, ka * v, .28, .1, .02); jaw(LM.jawB, kb * v, .28, .1, .02); }
    if (pf.vline) { const v = pf.vline / 100; jaw(LM.vA, ka * v, .27, .25, .0165); jaw(LM.vB, kb * v, .27, .25, .0165); }
    if (pf.chin) { const k = -g.fw * .07 * pf.chin / 100; push(g.P(152), g.fw * .38, [g.down[0] * k, g.down[1] * k]); }
    if (pf.eyes) { bulge(g.eyeAc, g.eyeW * 1.15, .32 * pf.eyes / 100); bulge(g.eyeBc, g.eyeW * 1.15, .32 * pf.eyes / 100); }
    if (pf.nose) for (const i of [129, 358, 48, 278]) { const P = g.P(i), k = clamp(((i === 129 || i === 48 ? la : lb) / lm + .02) / .3, 0, 1); push(P, g.noseW * .55, out2(P, g.nose, g.noseW * .1 * k * .52 * Math.tanh(pf.nose / 52))); } // bên khuất: gần như giữ nguyên, không làm lõm sống mũi
    if (pf.lipsize) { const c = [(g.P(13)[0] + g.P(14)[0]) / 2, (g.P(13)[1] + g.P(14)[1]) / 2]; bulge(c, g.mouthW * .7, .22 * pf.lipsize / 100); }
    if (pf.smile) { const k = g.mouthW * .07 * pf.smile / 100; for (const i of [61, 291]) push(g.P(i), g.mouthW * .35, [g.down[0] * k, g.down[1] * k]); }
    // thái dương / gò má / hàm: kéo = gọn vào, đẩy = đầy ra; tính riêng từng bên nên mặt quay nghiêng không bị méo phía khuất
    const side = (a, b, v, r, up, amt) => { jaw(a, ka * v, r, up, amt); jaw(b, kb * v, r, up, amt); };
    if (pf.temple) side([21, 162], [251, 389], -pf.temple / 100, .2, 0, .022);
    if (pf.cheekb) side([234, 227, 93], [454, 447, 323], pf.cheekb / 100, .2, 0, .014);
    if (pf.jawb) side([58, 172], [288, 397], pf.jawb / 100, .22, .06, .024);
    if (pf.faceW) side([162, 234, 93, 58, 172], [389, 454, 323, 288, 397], -pf.faceW / 100, .3, 0, .012);
    if (pf.small) { const a = g.P(168), b = g.P(152); bulge([(a[0] + b[0]) / 2 - dn[0] * g.fw * .08, (a[1] + b[1]) / 2 - dn[1] * g.fw * .08], g.fw * .92, -.16 * pf.small / 100); }
    if (pf.hairline) { const k = -g.fw * .032 * pf.hairline / 100; for (const i of [10, 109, 338]) push(g.P(i), g.fw * .3, [dn[0] * k, dn[1] * k]); }
    if (pf.brow) { const k = g.fw * .022 * pf.brow / 100; for (const L of [LM.browA, LM.browB]) { const Q = L.map(g.P), m = Q.reduce((s, q) => [s[0] + q[0] / Q.length, s[1] + q[1] / Q.length], [0, 0]); for (const q of [m, g.P(L[0])]) push(q, g.fw * .17, [dn[0] * k, dn[1] * k]); } }
    if (pf.eyeGap) { const k = -g.eyeW * .1 * pf.eyeGap / 100, v = norm([g.eyeAc[0] - g.eyeBc[0], g.eyeAc[1] - g.eyeBc[1]]); push(g.eyeAc, g.eyeW * 1.15, [v[0] * k, v[1] * k]); push(g.eyeBc, g.eyeW * 1.15, [-v[0] * k, -v[1] * k]); }
    if (pf.noseL) { const k = -g.noseW * .16 * pf.noseL / 100; const q = g.P(4); push([q[0] - dn[0] * g.noseW * .05, q[1] - dn[1] * g.noseW * .05], g.noseW * .78, [dn[0] * k, dn[1] * k]); /* gọn trong mũi, không kéo môi trên theo */ }
    if (pf.mouthW) { const A1 = g.P(61), B1 = g.P(291), v = norm([A1[0] - B1[0], A1[1] - B1[1]]), k = -g.mouthW * .07 * pf.mouthW / 100; push(A1, g.mouthW * .42, [v[0] * k, v[1] * k]); push(B1, g.mouthW * .42, [-v[0] * k, -v[1] * k]); }
    const eA = clamp((la / lm + .02) / .3, 0, 1), eB = clamp((lb / lm + .02) / .3, 0, 1), dir = (P, k) => [P[0] * k, P[1] * k], T = q => (pf[q] || 0) / 100;
    if (T('eyeH')) for (const [u, l, k] of [[159, 145, eA], [386, 374, eB]]) { push(g.P(u), g.eyeW * .62, dir(dn, g.eyeW * .11 * T('eyeH') * k)); push(g.P(l), g.eyeW * .55, dir(dn, -g.eyeW * .045 * T('eyeH') * k)); }
    if (T('eyeTilt')) for (const [i, k] of [[33, eA], [263, eB]]) push(g.P(i), g.eyeW * .62, dir(dn, g.eyeW * .13 * T('eyeTilt') * k));
    if (T('eyeBal') && Math.min(la, lb) / lm > .55) { const oa = dist(g.P(159), g.P(145)), ob = dist(g.P(386), g.P(374)), m = Math.max(oa, ob), low = oa < ob ? [159, 145] : [386, 374], d = clamp(m - Math.min(oa, ob), 0, m * .45); if (m > g.eyeW * .14 && d > m * .05) { push(g.P(low[0]), g.eyeW * .62, dir(dn, d * .85 * T('eyeBal'))); push(g.P(low[1]), g.eyeW * .55, dir(dn, -d * .3 * T('eyeBal'))); } } // mắt nhỏ mở bằng mắt to; mặt quay nghiêng hay nháy mắt thì thôi
    if (T('browT')) for (const [i, j, k] of [[70, 63, eA], [300, 293, eB]]) { push(g.P(i), g.fw * .13, dir(dn, g.fw * .022 * T('browT') * k)); push(g.P(j), g.fw * .12, dir(dn, g.fw * .01 * T('browT') * k)); }
    if (T('browD')) for (const [L, z, k] of [[LM.browA, 1, eA], [LM.browB, -1, eB]]) { const Q = L.map(g.P), m = Q.reduce((s, q) => [s[0] + q[0] / Q.length, s[1] + q[1] / Q.length], [0, 0]), o = norm([g.P(454)[0] - g.P(234)[0], g.P(454)[1] - g.P(234)[1]]); push(m, g.fw * .17, dir(o, g.fw * .02 * z * T('browD') * k)); }
    if (T('noseB')) for (const [i, o, k] of [[193, 168, eA], [417, 168, eB], [122, 6, eA], [351, 6, eB], [196, 197, eA], [419, 197, eB]]) { const P = g.P(i); push(P, g.noseW * .42, out2(P, g.P(o), g.noseW * .05 * T('noseB') * k)); }
    if (T('noseTip')) bulge(g.P(4), g.noseW * .55, -.24 * T('noseTip') * Math.min(eA, eB));
    const mo = 1 - .8 * clamp(dist(g.P(13), g.P(14)) / g.mouthW / .12, 0, 1); /* há miệng cười: nhẹ tay, không kéo giãn răng */ if (T('lipU')) for (const i of [0, 37, 267]) push(g.P(i), g.mouthW * .24, dir(dn, g.mouthW * .04 * mo * T('lipU')));
    if (T('lipL')) for (const i of [17, 84, 314]) push(g.P(i), g.mouthW * .26, dir(dn, -g.mouthW * .04 * mo * T('lipL')));
    if (T('foreW')) side([54, 103], [284, 332], -T('foreW'), .24, 0, .018);
    { const dc = (p.dblChin || 0) / 100 * (p.beF?.[fi] ?? 100) / 100 * (chinOK ? chinOK(f) : 1); if (dc) { const c = g.P(152), a = g.P(149), b = g.P(378); const n0 = prim.length; for (const [q, z] of [[c, 1], [a, .6 * ka], [b, .6 * kb]]) push([q[0] + dn[0] * g.fw * .2, q[1] + dn[1] * g.fw * .2], g.fw * .29, dir(dn, g.fw * .086 * dc * z)); push(c, g.fw * .13, dir(dn, -g.fw * .024 * dc)); for (let z = n0; z < prim.length; z++) Object.assign(prim[z], { skin: 1, cx: c[0], cy: c[1] }); } } // nọng: thu khối da thừa dưới cằm lên, cằm gần như đứng yên
    const xs = LM.oval.map(i => g.P(i)[0]), ys = LM.oval.map(i => g.P(i)[1]), pad = g.fw * (pf.small ? .9 : .45);
    const x0 = clamp(Math.floor(Math.min(...xs) - pad), 0, w - 1), x1 = clamp(Math.ceil(Math.max(...xs) + pad), 0, w - 1);
    const y0 = clamp(Math.floor(Math.min(...ys) - pad), 0, h - 1), y1 = clamp(Math.ceil(Math.max(...ys) + pad), 0, h - 1);
    if (x1 <= x0 || y1 <= y0) continue;
    const rw = x1 - x0 + 1, DX = new Float32Array(rw * (y1 - y0 + 1)), DY = new Float32Array(DX.length);
    for (const q of prim) {
      const r = q[3], r2 = r * r;
      const qx0 = Math.max(x0, Math.floor(q[1] - r)), qx1 = Math.min(x1, Math.ceil(q[1] + r)), qy0 = Math.max(y0, Math.floor(q[2] - r)), qy1 = Math.min(y1, Math.ceil(q[2] + r));
      for (let y = qy0; y <= qy1; y++) { const ey = y - q[2], ey2 = ey * ey; if (ey2 >= r2) continue; let k = (y - y0) * rw + (qx0 - x0);
        for (let x = qx0; x <= qx1; x++, k++) { const ex = x - q[1], qq = (ex * ex + ey2) / r2; if (qq >= 1) continue; let f2 = (1 - qq) * (1 - qq); if (q.skin && skinW) { const t = clamp((((x - q.cx) * dn[0] + (y - q.cy) * dn[1]) / g.fw - .14) / .1, 0, 1); f2 *= skinW[y * w + x]; if (t > 0) { let v = 1; for (const e of [.06, .13]) { const X = Math.round(x + dn[0] * g.fw * e), Y = Math.round(y + dn[1] * g.fw * e); if (X >= 0 && Y >= 0 && X < w && Y < h) v = Math.min(v, skinW[Y * w + X]); } f2 *= 1 - t * (1 - v); } } /* nọng: chỉ thu phần da, cổ áo và đồ cầm trước ngực đứng yên */
          if (q[0] === 0) { DX[k] += q[4] * f2; DY[k] += q[5] * f2; } else { DX[k] -= ex * q[4] * f2; DY[k] -= ey * q[4] * f2; } } }
    }
    // người đứng sát nhau: lực nắn của mỗi mặt nhạt dần về phía mặt kia (mặt kia có nắn hay không cũng vậy), nếu không thì kéo lệch hoặc rách ở chỗ giáp nhau
    if (HC) { const C = HC[fi], O = HC.filter((q, i) => i !== fi && Math.hypot(q[0] - C[0], q[1] - C[1]) < 2.4 * (q[2] + C[2])); if (O.length) for (let y = y0, k = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, k++) { if (DX[k] === 0 && DY[k] === 0) continue; const d = Math.hypot(x - C[0], y - C[1]) / C[2]; let e = 1; for (const q of O) e += Math.exp((d - Math.hypot(x - q[0], y - q[1]) / q[2]) * 9); DX[k] /= e; DY[k] /= e; } }
    regions.push({ x0, y0, x1, y1, rw, DX, DY });
  }
  // chỗ các khung chồng nhau: khung nào cũng giữ TỔNG lực của mọi khung, để khung vẽ sau không xóa kết quả của khung vẽ trước
  const over = (A, B, fn) => { const a = Math.max(A.x0, B.x0), b = Math.max(A.y0, B.y0), c = Math.min(A.x1, B.x1), d = Math.min(A.y1, B.y1); for (let y = b; y <= d; y++) { let i = (y - A.y0) * A.rw + a - A.x0, j = (y - B.y0) * B.rw + a - B.x0; for (let x = a; x <= c; x++, i++, j++) fn(i, j); } };
  for (let j = 1; j < regions.length; j++) for (let i = 0; i < j; i++) { const A = regions[i], B = regions[j]; over(A, B, (a, b) => { A.DX[a] += B.DX[b]; A.DY[a] += B.DY[b]; }); }
  for (let j = regions.length - 1; j > 0; j--) for (let i = j - 1; i >= 0; i--) { const A = regions[i], B = regions[j]; over(A, B, (a, b) => { B.DX[b] = A.DX[a]; B.DY[b] = A.DY[a]; }); }
  return regions.length ? regions : null;
}
// Thon người: tìm bề ngang thân của từng người theo vùng tách nền (đọc cả ảnh ở cỡ nhỏ → phóng to hay xuất ảnh đều ra như nhau), ép đều vào trục thân, phông hai bên giãn êm. Người đứng sát nhau: chỗ chạm nhau đứng yên
const segSm = new WeakMap();
function buildBody(w, h, faces, p, V, seg) {
  if (!faces?.length || !seg) return null; const am = faces.map((_, i) => clamp((p.faceAdj?.[i]?.bodyS ?? p.bodyS ?? 0) / 100, -1, 1)); if (!am.some(a => a)) return null;
  let q = segSm.get(seg); if (!q) { const gw = 360, gh = Math.max(8, Math.round(gw * V.H / V.W)), c = mkCanvas(gw, gh), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(seg, 0, 0, gw, gh); const d = x.getImageData(0, 0, gw, gh).data, m = new Uint8Array(gw * gh); for (let j = 0; j < m.length; j++) m[j] = d[j * 4] > 120 ? 1 : 0; segSm.set(seg, q = { gw, gh, m }); }
  const { gw, gh, m } = q, sc = gw / V.W, FV = { W: V.W, H: V.H, ox: 0, oy: 0 }, H = faces.map(f => { const g = geo(f, FV), a = g.P(10), b = g.P(152); return { x: b[0] * sc, y: b[1] * sc, F: Math.max(g.fw, dist(a, b) * .74) * sc, up: g.down[1] }; }), DX = new Float32Array(w * h); let any = false;
  H.forEach((o, i) => {
    if (!am[i] || o.up < .7 || o.F < 4) return; const y0 = Math.max(0, Math.round(o.y + o.F * .3)), y1 = Math.min(gh - 1, Math.round(o.y + o.F * 11.5)), n = y1 - y0 + 1; if (n < o.F * .8) return;
    const lim = [o.x - o.F * 2.6, o.x + o.F * 2.6], hard = [0, 0]; H.forEach((z, k) => { if (k === i || Math.abs(z.y - o.y) > Math.max(o.F, z.F) * 3) return; const mid = (z.x * o.F + o.x * z.F) / (z.F + o.F); if (z.x < o.x) lim[0] = Math.max(lim[0], mid); else lim[1] = Math.min(lim[1], mid); });
    const A = new Float32Array(n), B = new Float32Array(n), CA = new Float32Array(n), CB = new Float32Array(n), PR = new Float32Array(n), gap = Math.max(1, o.F * .1); let ax = o.x, pa = o.x - o.F * .5, pb = o.x + o.F * .5;
    for (let k = 0; k < n; k++) { const r = (y0 + k) * gw, go = s => { let last = ax, miss = 0; for (let x = Math.round(ax); s < 0 ? x >= Math.max(0, lim[0]) : x <= Math.min(gw - 1, lim[1]); x += s) { if (m[r + x]) { last = x; miss = 0; } else if (++miss > gap) break; } return last; }; let a = go(-1), b = go(1); PR[k] = b - a < o.F * .35 ? 0 : 1; if (b - a < o.F * .5) { a = pa; b = pb; } pa = a; pb = b; A[k] = a; B[k] = b; CA[k] = a <= lim[0] + 1.5 || a <= 1 ? 1 : 0; CB[k] = b >= lim[1] - 1.5 || b >= gw - 2 ? 1 : 0; ax = clamp(ax * .92 + (a + b) / 2 * .08, a + 1, b - 1); }
    const S = (T, rr) => { const o2 = new Float32Array(n); let s = 0, c = 0; for (let k = -rr; k < n + rr; k++) { const a = Math.min(n - 1, k + rr), z = k - rr - 1; if (k + rr < n && k + rr >= 0) { s += T[a]; c++; } if (z >= 0) { s -= T[z]; c--; } if (k >= 0 && k < n) o2[k] = s / Math.max(1, c); } return o2; }, rr = Math.max(1, Math.round(o.F * .45)), a1 = S(S(A, rr), rr), b1 = S(S(B, rr), rr), ca = S(CA, rr), cb = S(CB, rr); { let end = n; for (let k = 0, c = 0; k < n; k++) { c = PR[k] ? 0 : c + 1; if (c > o.F * .6) { end = k - c; break; } } for (let k = 0; k < n; k++) PR[k] = k <= end ? 1 : clamp(1 - (k - end) / (o.F * .8), 0, 1); } // hết người (dưới chân) thì thôi
    for (let y = 0; y < h; y++) { const gy = (y + V.oy + .5) * sc - .5 - y0; if (gy < 0 || gy > n - 1) { if (gy < 0 || y1 < gh - 1) continue; } const k0 = clamp(gy | 0, 0, n - 1), k1 = Math.min(n - 1, k0 + 1), t = clamp(gy - k0, 0, 1), at = T => T[k0] + (T[k1] - T[k0]) * t, L = at(a1) / sc, R = at(b1) / sc, mid = (L + R) / 2, hw = Math.max(1, (R - L) / 2), za = at(ca), zb = at(cb); let f = clamp((gy + o.F * .3 - o.F * .5) / (o.F * .9), 0, 1); f = f * f * (3 - 2 * f); f *= at(PR); if (y1 < gh - 1) f *= clamp((n - gy) / (o.F * 1.5), 0, 1); const kk = am[i] * .2 * f * hw; if (Math.abs(kk) < .02) continue;
      const xa = Math.max(0, Math.floor(mid - hw * 1.8 - V.ox)), xb = Math.min(w - 1, Math.ceil(mid + hw * 1.8 - V.ox)); for (let x = xa; x <= xb; x++) { const u = (x + V.ox - mid) / hw, a = Math.abs(u), cl = u < 0 ? za : zb; let g = a <= 1 ? a : a < 1.8 ? (1 - (a - 1) / .8) ** 2 * (1 + (a - 1) * .5) : 0; if (cl > 0) { const g2 = a < 1 ? a * (1 - a * a) : 0; g += (g2 - g) * cl; } DX[y * w + x] += kk * g * (u < 0 ? -1 : 1); any = true; } }
  });
  return any ? [{ x0: 0, y0: 0, x1: w - 1, y1: h - 1, rw: w, DX, DY: new Float32Array(w * h) }] : null;
}
export function applyField(src, field, dst) {
  const { width: w, height: h, data: s } = src;
  dst = dst && dst.width === w && dst.height === h && isDeep(dst.data) === isDeep(s) ? dst : likeImg(s, w, h);
  const d = dst.data; d.set(s);
  for (const R of field) for (let y = R.y0; y <= R.y1; y++) for (let x = R.x0; x <= R.x1; x++) {
    const k = (y - R.y0) * R.rw + (x - R.x0), dx = R.DX[k], dy = R.DY[k];
    if (dx !== 0 || dy !== 0) sampleTo(s, w, h, x + dx, y + dy, d, (y * w + x) * 4);
  }
  return dst;
}
function sampleTo(s, w, h, x, y, d, o) {
  x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001);
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * w + x0) * 4, j = i + w * 4;
  for (let c = 0; c < 3; c++) d[o + c] = (s[i + c] * (1 - fx) + s[i + 4 + c] * fx) * (1 - fy) + (s[j + c] * (1 - fx) + s[j + 4 + c] * fx) * fy;
}

// ---------- Mặt nạ vùng ----------
function poly(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); }
// vẽ mặt nạ AI (kích thước nhỏ) vào đúng vị trí của mảnh ảnh
const drawSeg = (x, seg, V) => x.drawImage(seg, -V.ox, -V.oy, V.W, V.H);

// Mặt nạ vẽ theo điểm mốc: chỉ vẽ trong khung ôm các khuôn mặt (ngoài khung chắc chắn là 0) → ảnh lớn nhanh hơn nhiều, kết quả y hệt
// Vẽ mặt nạ mềm quanh từng khuôn mặt: vẽ trên khung nhỏ (mặt ~360 điểm ảnh) rồi phóng lên → ảnh 33 megapixel nhanh gấp nhiều lần,
// viền mềm theo cỡ TỪNG mặt (kf × bề ngang mặt) nên mặt nhỏ không bị lem, mặt to không bị cứng
function faceLayer(w, h, G, kf, draw, soft = false) {
  const m = new Float32Array(w * h);
  for (const g of G) {
    const so = soft && g.soft || 0, k = Math.min(1, 360 / g.fw), f = (so ? Math.hypot(kf * g.fw, so) : kf * g.fw) * k, e = g.fw * (.3 + kf * 3) + 4 + so * 3, P = LM.oval.map(g.P), X = P.map(p => p[0]), Y = P.map(p => p[1]);
    const x0 = clamp(Math.floor(Math.min(...X) - e), 0, w), y0 = clamp(Math.floor(Math.min(...Y) - e), 0, h), x1 = clamp(Math.ceil(Math.max(...X) + e), 0, w), y1 = clamp(Math.ceil(Math.max(...Y) + e), 0, h); if (x1 - x0 < 2 || y1 - y0 < 2) continue;
    const cw = Math.max(2, Math.ceil((x1 - x0) * k)), ch = Math.max(2, Math.ceil((y1 - y0) * k)), c = mkCanvas(cw, ch), x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#000'; x.fillRect(0, 0, cw, ch); x.scale(k, k); x.translate(-x0, -y0); if (f > .4) x.filter = `blur(${f.toFixed(2)}px)`; x.fillStyle = x.strokeStyle = '#fff'; draw(x, g);
    const d = x.getImageData(0, 0, cw, ch).data;
    for (let y = y0; y < y1; y++) { const fy = clamp((y - y0 + .5) * k - .5, 0, ch - 1.001), cy = fy | 0, ty = fy - cy, r = cy * cw; for (let u = x0, j = y * w + x0; u < x1; u++, j++) {
      const fx = clamp((u - x0 + .5) * k - .5, 0, cw - 1.001), cx = fx | 0, q = (r + cx) * 4, a = d[q], b = d[q + 4], a2 = d[q + cw * 4], b2 = d[q + cw * 4 + 4]; if (!(a | b | a2 | b2)) continue; const tx = fx - cx, v = ((a * (1 - tx) + b * tx) * (1 - ty) + (a2 * (1 - tx) + b2 * tx) * ty) / 255; if (v > m[j]) m[j] = v; } }
  }
  return m;
}

// Vùng trang điểm theo điểm mốc khuôn mặt (má hồng, phấn mắt, kẻ mắt, chân mày, tạo khối, highlight) — viền mềm
const UPA = [33, 246, 161, 160, 159, 158, 157, 173, 133], UPB = [263, 466, 388, 387, 386, 385, 384, 398, 362];
// Mặt nằm ngoài nét: đo bề rộng mép quanh mắt (chênh sáng tối / độ dốc lớn nhất) → nét kẻ mắt, mi, mày cũng phải mềm đúng chừng ấy, không thì nhìn như dán lên
function eyeSoft(img, g) {
  const { width: w, height: h, data: d } = img, fh = Math.max(g.fw, dist(g.P(10), g.P(152))), L = (x, y) => { const i = (y * w + x) * 4; return .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]; }; let best = Infinity;
  for (const [a, b] of [[33, 133], [263, 362]]) { const A = g.P(a), B = g.P(b), cx = (A[0] + B[0]) / 2, cy = (A[1] + B[1]) / 2, r = Math.max(fh * .07, dist(A, B) * .7), x0 = cx - r | 0, x1 = cx + r | 0, y0 = cy - r * .7 | 0, y1 = cy + r * .7 | 0; if (x0 < 1 || y0 < 1 || x1 >= w - 1 || y1 >= h - 1 || x1 - x0 < 6) continue;
    const st = Math.max(1, (x1 - x0) / 120 | 0), Q = [], D = []; for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) Q.push(L(x, y)); Q.sort((p, q) => p - q);
    const n = Q.length, top = Q[n * .6 | 0], C = (x, y) => Math.min(top, L(x, y)); // chỉ xét phần tối (mi, mày, tròng mắt): đốm đèn, lóa kính có mép sắc dù mặt đang mờ
    for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) D.push(Math.hypot(C(x + 1, y) - C(x - 1, y), C(x, y + 1) - C(x, y - 1)) / 2);
    D.sort((p, q) => p - q); const m = D[n * .985 | 0]; if (m > 0) best = Math.min(best, (top - Q[n * .02 | 0]) / m); }
  if (best === Infinity) return 0; const b0 = Math.max(2.8, fh * .0095); return best > b0 ? Math.min(Math.sqrt(best * best - b0 * b0) / 1.6, fh * .025) : 0;
}
export function buildMakeup(w, h, faces, V, img) {
  const all = faces.map(f => { const g = turned(geo(f, V)); if (img) g.soft = eyeSoft(img, g); return g; }); let G = all;
  const layer = (draw, kf, soft) => faceLayer(w, h, all, kf, (x, g) => { G = [g]; x.lineCap = x.lineJoin = 'round'; draw(x); }, soft), on = (x, k) => { x.globalAlpha = k; return k > .02; }; // on: mờ dần theo độ tin của bên mặt đó
  const sd = (g, i) => i ? g.sB : g.sA;
  const ell = (x, c, rx, ry, rot = 0) => { x.beginPath(); x.ellipse(c[0], c[1], Math.max(1, rx), Math.max(1, ry), rot, 0, 7); x.fill(); };
  const line = (x, pts, wd) => { x.lineWidth = Math.max(1, wd); x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke(); };
  const mid = (a, b, t = .5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const up = (g, p, k) => [p[0] - g.down[0] * k, p[1] - g.down[1] * k];
  return {
    // má hồng: gò má, hơi cao về phía thái dương
    blush: layer(x => G.forEach(g => { for (const [c, o, i] of [[g.P(50), g.P(234), 0], [g.P(280), g.P(454), 1]]) { if (!on(x, sd(g, i))) continue; const ctr = up(g, mid(c, o, .25), g.fw * .03); ell(x, ctr, g.fw * .12, g.fw * .08, Math.atan2(g.down[1], g.down[0]) - Math.PI / 2 + (i ? .35 : -.35)); } }), .07),
    // phấn mắt: mí trên đến gần chân mày, trừ con mắt
    shadow: layer(x => { G.forEach(g => { for (const U of [UPA, UPB]) { if (!on(x, sd(g, U === UPB))) continue; const a = U.map(g.P), b = a.map(p => up(g, p, g.eyeW * .5)).reverse(); poly(x, [...a, ...b]); x.fill(); } }); x.globalAlpha = 1; x.filter = 'none'; x.fillStyle = '#000'; G.forEach(g => { for (const E of [LM.eyeA, LM.eyeB]) { poly(x, E.map(g.P)); x.fill(); } }); }, .025),
    // kẻ mắt: đường mí trên + đuôi mắt hất nhẹ
    liner: layer(x => G.forEach(g => { for (const [U, outer, inner] of [[UPA, 33, 133], [UPB, 263, 362]]) { if (!on(x, sd(g, U === UPB))) continue; const a = U.map(g.P), o = g.P(outer), n = g.P(inner), dir = norm([o[0] - n[0], o[1] - n[1]]), N = a.length - 1, tip = [o[0] + dir[0] * g.eyeW * .2 - g.down[0] * g.eyeW * .085, o[1] + dir[1] * g.eyeW * .2 - g.down[1] * g.eyeW * .085]; // nét thon: mảnh ở khóe trong, dày dần ra ngoài rồi vuốt nhọn ở đuôi
      const top = a.map((p, i) => up(g, p, g.eyeW * (.018 + .062 * (1 - i / N) ** .8))), low = a.map(p => up(g, p, -g.eyeW * .012)); x.beginPath(); x.moveTo(tip[0], tip[1]); x.quadraticCurveTo(mid(top[0], tip, .35)[0], mid(top[0], tip, .35)[1], top[1][0], top[1][1]); for (const q of top.slice(2)) x.lineTo(q[0], q[1]); for (const q of low.reverse()) x.lineTo(q[0], q[1]); x.closePath(); x.fill(); } }), .003, true),
    brow: layer(x => G.forEach(g => { for (const B of [LM.browA, LM.browB]) { if (!on(x, sd(g, B === LM.browB))) continue; poly(x, B.map(g.P)); x.fill(); } }), .012, true),
    // lòng môi: vùng giữa môi (son loang kiểu Hàn), viền ngoài môi (lip liner)
    lipin: layer(x => G.forEach(g => { const c = [(g.P(13)[0] + g.P(14)[0]) / 2, (g.P(13)[1] + g.P(14)[1]) / 2]; ell(x, c, g.mouthW * .3, g.mouthW * .14, Math.atan2(g.down[1], g.down[0]) - Math.PI / 2); }), .03),
    lipline: layer(x => G.forEach(g => { x.lineWidth = Math.max(1, g.mouthW * .035); poly(x, LM.lipOut.map(g.P)); x.stroke(); }), .004, true),
    // chuốt mi: dọc mí trên (đậm ở đuôi) + mí dưới nhẹ
    lash: layer(x => G.forEach(g => { for (const [U, L] of [[UPA, LM.lowA], [UPB, LM.lowB]]) { const kk = sd(g, U === UPB); if (!on(x, kk)) continue; const a = U.map(g.P), o = a[0], n = a[a.length - 1], dir = norm([o[0] - n[0], o[1] - n[1]]); line(x, a, g.eyeW * .045);
      for (let q = 0, N = 22; q < N; q++) { const t = q / (N - 1) * .86 * (a.length - 1), c = Math.min(a.length - 2, t | 0), p = mid(a[c], a[c + 1], t - c), k = 1 - q / (N - 1), ln = g.eyeW * (.07 + .12 * k) * (q % 3 ? 1 : .8), out = (k - .35) * .9; // từng sợi mi, dài dần về đuôi mắt
        x.lineWidth = Math.max(.8, g.eyeW * .02); x.beginPath(); x.moveTo(p[0], p[1]); x.quadraticCurveTo(p[0] + dir[0] * ln * out * .7 - g.down[0] * ln * .35, p[1] + dir[1] * ln * out * .7 - g.down[1] * ln * .35, p[0] + dir[0] * ln * out - g.down[0] * ln, p[1] + dir[1] * ln * out - g.down[1] * ln); x.stroke(); }
      x.globalAlpha = .4 * kk; line(x, L.map(g.P), g.eyeW * .03); x.globalAlpha = 1; } }), .0025, true),
    // bọng mắt cười (aegyo-sal): dải mảnh ngay dưới mí dưới
    aegyo: layer(x => G.forEach(g => { for (const L of [LM.lowA, LM.lowB]) { if (!on(x, sd(g, L === LM.lowB))) continue; const a = L.map(g.P).map(p => [p[0] + g.down[0] * g.eyeW * .1, p[1] + g.down[1] * g.eyeW * .1]); line(x, a.slice(1, -1), g.eyeW * .16); } }), .012),
    // tạo khối: dưới gò má, quai hàm, hai bên sống mũi
    contour: layer(x => G.forEach(g => {
      for (const [e, m] of [[234, 61], [454, 291]]) { if (!on(x, sd(g, e === 454) * (1 - g.q * .7))) continue; const a = g.P(e), b = g.P(m); line(x, [mid(a, b, .05), up(g, mid(a, b, .55), g.fw * .06)], g.fw * .09); }
      if (on(x, g.sA * (1 - g.q * .7))) line(x, [93, 132, 58, 172, 136, 150].map(g.P), g.fw * .07); if (on(x, g.sB * (1 - g.q * .7))) line(x, [323, 361, 288, 397, 365, 379].map(g.P), g.fw * .07);
      for (const [a, b] of [[193, 129], [417, 358]]) if (on(x, sd(g, a === 417) * (1 - clamp(g.q * 3, 0, 1)))) line(x, [g.P(a), g.P(b)], g.noseW * .2);
    }), .05),
    // highlight: giữa trán, sống mũi, cằm, dưới mắt
    high: layer(x => G.forEach(g => { if (!on(x, 1 - clamp((g.q - .15) / .3, 0, 1))) return;
      ell(x, mid(g.P(10), g.P(151), .55), g.fw * .12, g.fw * .06, Math.atan2(g.down[1], g.down[0]) - Math.PI / 2);
      line(x, [g.P(168), g.P(197), g.P(5)], g.noseW * .2);
      ell(x, up(g, g.P(152), g.fw * .07), g.fw * .06, g.fw * .035, Math.atan2(g.down[1], g.down[0]) - Math.PI / 2);
      for (const c of [g.eyeAc, g.eyeBc]) ell(x, [c[0] + g.down[0] * g.eyeW * .75, c[1] + g.down[1] * g.eyeW * .75], g.eyeW * .45, g.eyeW * .22, Math.atan2(g.down[1], g.down[0]) - Math.PI / 2);
    }), .045)
  };
}
// Vùng cho các thanh chỉnh nhỏ: nếp nhăn từng chỗ, bọng mắt, bóng dưới cằm, tròng đen. Chỉ dựng vùng nào đang dùng
// Mỗi điểm da quanh mặt (trán tới chân tóc, tai, sát hàm) theo mức da của khuôn mặt gần nhất, xuống cổ và vai thì nhạt dần → bớt bóng không lộ ranh giới khung mặt
// Móng tay sơn, nhẫn, băng dán: mảng nhỏ gọn, mép sắc, sắc màu khác hẳn da bàn tay quanh nó → bỏ khỏi vùng da, không thì bị nhuộm thành màu da
function nailOff(C, M, w, h, F) {
  if (!M.segSkin || !(F > 90)) return; const q = Math.max(1, Math.round(F / 120), Math.ceil(Math.sqrt(w * h / 3e6))), gw = Math.floor(w / q), gh = Math.floor(h / q), n = gw * gh; if (gw < 16 || gh < 16) return; const S = C.Sm, f = F / q, K = new Float32Array(n), A = new Float32Array(n), D = new Float32Array(n), Y = new Float32Array(n); let any = 0;
  for (let y = 0, c = 0; y < gh; y++) for (let x = 0; x < gw; x++, c++) { const j = (y * q + (q >> 1)) * w + x * q + (q >> 1); if (M.segSkin[j] < .9 || M.oval && M.oval[j] > .03) continue; const i = j * 4, l = .299 * S[i] + .587 * S[i + 1] + .114 * S[i + 2] + 2; if (l < 24) continue; K[c] = 1; Y[c] = l; A[c] = (S[i] - S[i + 2]) / l; D[c] = (S[i] - S[i + 1]) / l; any++; } if (any < 60) return;
  const r = Math.max(2, Math.round(f * .11)), b2 = a => blur1(blur1(a, gw, gh, r), gw, gh, r), mul = (a, k) => { const o = new Float32Array(n); for (let c = 0; c < n; c++) o[c] = a[c] * k[c]; return o; }; let Wt = K, a0, d0, y0, k0;
  for (let t = 0; t < 2; t++) { k0 = b2(Wt); a0 = b2(mul(A, Wt)); d0 = b2(mul(D, Wt)); y0 = b2(mul(Y, Wt)); if (t) break; Wt = new Float32Array(n); for (let c = 0; c < n; c++) if (K[c]) { const e = Math.hypot(A[c] - a0[c] / (k0[c] + 1e-4), D[c] - d0[c] / (k0[c] + 1e-4)); Wt[c] = Math.exp(-(e * e) / .006) + .02; } }
  const bad = new Uint8Array(n); for (let c = 0; c < n; c++) if (K[c] && k0[c] > .03) { const a = a0[c] / k0[c], d = d0[c] / k0[c], l = y0[c] / k0[c]; if (a > .14 && (A[c] < a * .5 && a - A[c] > .12 && Y[c] > l * .85 || D[c] - d > .3 && Y[c] > Math.max(70, l * .5) || D[c] < d * .2 - .03 && Y[c] > l * .8)) bad[c] = 1; }
  const id = new Int32Array(n), N = new Float32Array(n), lo = Math.max(5, (f * .028) ** 2), hi = (f * .2) ** 2; let got = 0;
  for (let c = 0, m = 0; c < n; c++) { if (!bad[c] || id[c]) continue; m++; const z = [c], L = []; id[c] = m; let x0 = 1e9, x1 = 0, y0b = 1e9, y1 = 0; while (z.length) { const u = z.pop(), x = u % gw, y = (u - x) / gw; L.push(u); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0b = Math.min(y0b, y); y1 = Math.max(y1, y); for (const v of [x ? u - 1 : -1, x < gw - 1 ? u + 1 : -1, u - gw, u + gw]) if (v >= 0 && v < n && bad[v] && !id[v]) { id[v] = m; z.push(v); } }
    if (L.length < lo || L.length > hi || Math.max(x1 - x0, y1 - y0b) > f * .3) continue; { let th = 0; for (const u of L) { const x = u % gw; if (x < 1 || x > gw - 2 || u < gw || u >= n - gw) continue; let a = 1; for (let e = -1; e < 2 && a; e++) for (let g = -1; g < 2; g++) if (id[u + e * gw + g] !== m) { a = 0; break; } th += a; } if (th < Math.max(2, L.length * .2)) continue; } /* dải mỏng dọc mép tay, sợi tóc, dây chuyền: không phải móng */ let sk = 0, tot = 0, ed = 0, en = 0; // mép: cách 2 ô ra ngoài phải là da, và sắc màu nhảy hẳn (vệt bóng trên da thì chuyển từ từ)
    for (const u of L) { const x = u % gw, y = (u - x) / gw; for (const [e, g] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const X = x + e, Yy = y + g; if (X < 0 || Yy < 0 || X >= gw || Yy >= gh || id[Yy * gw + X] === m) continue; tot++; const X2 = x + e * 2, Y2 = y + g * 2, v = X2 >= 0 && Y2 >= 0 && X2 < gw && Y2 < gh ? Y2 * gw + X2 : -1, i2 = x - e, j2 = y - g, t = i2 >= 0 && j2 >= 0 && i2 < gw && j2 < gh && id[j2 * gw + i2] === m ? j2 * gw + i2 : u; if (v >= 0 && K[v]) { sk++; ed += Math.hypot(A[v] - A[t], D[v] - D[t]); en++; } } }
    if (sk < tot * .4 || !en || ed / en < .13) continue; for (const u of L) N[u] = 1; got = 1; (M.nail ||= []).push([x0 * q, y0b * q, (x1 - x0 + 1) * q, (y1 - y0b + 1) * q]); }
  if (!got) return; const G = blur1(N, gw, gh, 1).map(v => clamp(v * 2.2, 0, 1));
  for (let y = 0; y < h; y++) { const fy = clamp((y + .5) / q - .5, 0, gh - 1.001), b = fy | 0, v = fy - b; for (let x = 0, j = y * w; x < w; x++, j++) { const fx = clamp((x + .5) / q - .5, 0, gw - 1.001), a = fx | 0, c = b * gw + a; if (!(G[c] || G[c + 1] || G[c + gw] || G[c + gw + 1])) continue; const u = fx - a, k = 1 - ((G[c] * (1 - u) + G[c + 1] * u) * (1 - v) + (G[c + gw] * (1 - u) + G[c + gw + 1] * u) * v); M.skin[j] *= k; if (M.tone) M.tone[j] *= k; } }
}
function shineMap(M, faces, V, w, h) {
  const I = M.shI = new Uint8Array(w * h), W = M.shW = new Float32Array(w * h), FI = M.faceI; if (!FI || !M.faceRef?.length || !faces?.length) return;
  for (const f of faces) { const g = geo(f, V), a = g.P(10), b = g.P(152), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], F = Math.max(g.fw, dist(a, b) * .74), R = F * 1.1; let id = 0; for (const i of [4, 50, 280, 205, 425, 151]) { const z = g.P(i), X = z[0] | 0, Y = z[1] | 0; if (X >= 0 && Y >= 0 && X < w && Y < h && (id = FI[Y * w + X])) break; } if (!id) continue;
    for (let y = Math.max(0, c[1] - R | 0); y < Math.min(h, c[1] + R); y++) for (let x = Math.max(0, c[0] - R | 0), j = y * w + x; x < Math.min(w, c[0] + R); x++, j++) { const t = 1 - clamp((Math.hypot(x - c[0], y - c[1]) / F - .74) / .34, 0, 1), v = t * t * (3 - 2 * t); if (v > W[j]) { W[j] = v; I[j] = id; } } }
  for (let j = 0; j < I.length; j++) { const o = FI[j] || M.faceW[j]; if (o && (o === I[j] || M.oval[j] > .5)) { const v = clamp(M.oval[j] * 1.15, 0, 1); if (o !== I[j]) { I[j] = o; W[j] = v; } else if (v > W[j]) W[j] = v; } }
}
const chinSeen = M => f => clamp(((M?.lipV?.get(f) ?? 1) - .14) * 6, 0, 1); // tay, vật che mất miệng cằm (môi không thấy đâu) → không đụng tới nọng
const chinSkin = (M, w, h, F) => { if (!M?.segSkin || !F) return null; if (!M.chinW) { M.chinW = soft2(M.segSkin, w, h, Math.max(1, Math.round(F * .035))); for (let j = 0; j < M.chinW.length; j++) M.chinW[j] = clamp((M.chinW[j] - .12) / .6, 0, 1); } return M.chinW; };
const FXW = ['wrFore', 'wrFrown', 'wrEye', 'wrSmile', 'wrNeck'];
function buildFx(src, faces, V, M, p) {
  const { width: w, height: h } = src, n = w * h, all = faces.map(f => ({ ...turned(geo(f, V)), f })), fx = { L: M.fx?.L || {} }, lay = (k, kf, draw) => fx.L[k] ||= faceLayer(w, h, all, kf, draw), jaw = [172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397], sh = (g, i, k) => { const P = g.P(i); return [P[0] + g.down[0] * g.fw * k, P[1] + g.down[1] * g.fw * k]; };
  const D = {
    wrFore: () => lay('wrFore', .025, (x, g) => { x.globalAlpha = 1 - clamp((g.q - .3) / .2, 0, 1); poly(x, [54, 103, 67, 109, 10, 338, 297, 332, 284, 293, 334, 296, 336, 9, 107, 66, 105, 63].map(g.P)); x.fill(); }),
    wrFrown: () => lay('wrFrown', .018, (x, g) => { x.globalAlpha = 1 - clamp((g.q - .2) / .2, 0, 1); poly(x, [107, 108, 151, 337, 336, 285, 417, 168, 193, 55].map(g.P)); x.fill(); }),
    wrEye: () => lay('wrEye', .02, (x, g) => { for (const [o, i, k] of [[33, 133, g.sA], [263, 362, g.sB]]) { x.globalAlpha = k; const a = g.P(o), b = g.P(i), d = norm([a[0] - b[0], a[1] - b[1]]); x.beginPath(); x.ellipse(a[0] + d[0] * g.eyeW * .36 + g.down[0] * g.eyeW * .1, a[1] + d[1] * g.eyeW * .36 + g.down[1] * g.eyeW * .1, g.eyeW * .3, g.eyeW * .5, Math.atan2(d[1], d[0]), 0, 7); x.fill(); } }),
    wrSmile: () => lay('wrSmile', .02, (x, g) => { x.lineCap = x.lineJoin = 'round'; for (const [a, b, c, k] of [[129, 61, 150, g.sA], [358, 291, 379, g.sB]]) { x.globalAlpha = k; const A = g.P(a), B = g.P(b), o = norm([A[0] - g.nose[0], A[1] - g.nose[1]]), C = g.P(c); x.lineWidth = g.mouthW * .24; x.beginPath(); x.moveTo(A[0] + o[0] * g.noseW * .12, A[1] + o[1] * g.noseW * .12); x.quadraticCurveTo(B[0] + o[0] * g.mouthW * .2, (A[1] + B[1]) / 2, B[0] + o[0] * g.mouthW * .12, B[1]); x.lineTo(B[0] + (C[0] - B[0]) * .55, B[1] + (C[1] - B[1]) * .55); x.stroke(); } }),
    wrNeck: () => { if (fx.L.wrNeck) return fx.L.wrNeck; const m = lay('wrNeck', .035, (x, g) => { poly(x, [...jaw.map(i => sh(g, i, .1)), sh(g, 397, .75), sh(g, 152, .62), sh(g, 172, .75)]); x.fill(); }); for (let j = 0; j < n; j++) if (m[j]) m[j] *= (M.segSkin ? M.segSkin[j] : M.skin[j]) * (1 - M.oval[j]); return m; }
  };
  const on = FXW.filter(k => p[k] > 0); if (on.length) { const X = fx.wx = new Float32Array(n); for (const k of on) { const m = D[k](), a = p[k] / 100; for (let j = 0; j < n; j++) { const v = m[j] * a; if (v > X[j]) X[j] = v; } } }
  if (p.eyeBag > 0) fx.bag = lay('bag', .016, (x, g) => { for (const [L, k] of [[LM.lowA, g.sA], [LM.lowB, g.sB]]) { x.globalAlpha = k; const a = L.map(g.P), at = z => a.map(q => [q[0] + g.down[0] * g.eyeW * z, q[1] + g.down[1] * g.eyeW * z]); poly(x, [...at(.14), ...at(.95).reverse()]); x.fill(); } });
  if (p.dblChin > 0) { const had = fx.L.chin, ok = chinSeen(M), dep = (i, N) => Math.sin(Math.PI * (i + .6) / (N + .2)) ** .8;
    // vùng mềm từ viền hàm xuống cổ: sâu nhất ở giữa cằm, thuôn hết về hai góc hàm (không có đầu tù → không thành vệt lem)
    fx.chin = lay('chin', .03, (x, g) => { const q = jaw.map(i => g.P(i)), a = (1 - clamp((g.q - .3) / .2, 0, 1)) * ok(g.f); if (a < .02) return; x.globalAlpha = .17 * a; for (let t = 1; t > .05; t -= .1) { poly(x, [...q, ...q.map((z, i) => { const d = g.fw * .3 * t * dep(i, q.length); return [z[0] + g.down[0] * d, z[1] + g.down[1] * d]; }).reverse()]); x.fill(); } x.globalAlpha = 1; });
    if (!had) { for (let j = 0; j < n; j++) if (fx.chin[j]) fx.chin[j] *= (M.segSkin ? M.segSkin[j] : M.skin[j]) * (1 - M.oval[j]);
      const at = all.map(g => { const c = g.P(152); let id = 0; for (const i of [4, 50, 280, 205, 425]) { const z = g.P(i), X = z[0] | 0, Y = z[1] | 0; if (X >= 0 && Y >= 0 && X < w && Y < h && (id = M.faceI[Y * w + X])) break; } return [c[0], c[1], g.fw, id]; }), R = fx.L.chinI = new Uint8Array(n);
      for (let j = 0; j < n; j++) if (fx.chin[j] > 0) { const x = j % w, y = (j - x) / w; let b = 1e9; for (const c of at) { const d = ((x - c[0]) ** 2 + (y - c[1]) ** 2) / c[2] ** 2; if (d < b) { b = d; R[j] = c[3]; } } } }
    fx.chinI = fx.L.chinI; }
  if (p.skinFin > 0) fx.glow = lay('glow', .04, (x, g) => { const rot = Math.atan2(g.down[1], g.down[0]) - Math.PI / 2, el = (c, a, b, t = 0) => { x.beginPath(); x.ellipse(c[0], c[1], g.fw * a, g.fw * b, rot + t, 0, 7); x.fill(); }, m = (a, b, t) => { const A = g.P(a), B = g.P(b); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; }, F = 1 - clamp((g.q - .1) / .25, 0, 1);
    for (const [a, b, k, t] of [[117, 50, g.sA, -.5], [346, 280, g.sB, .5]]) { x.globalAlpha = k; el(m(a, b, .3), .085, .04, t); } x.globalAlpha = .75 * F; el(m(10, 9, .52), .13, .06); x.globalAlpha = F; x.lineCap = 'round'; x.lineWidth = g.fw * .035; x.beginPath(); x.moveTo(...g.P(168)); x.lineTo(...g.P(195)); x.stroke(); el(g.P(4), .028, .024); x.globalAlpha = .7 * F; el(m(152, 17, .4), .05, .03); x.globalAlpha = .6 * F; el(g.P(164), .02, .012); });
  if (p.irisL > 0 || p.eyeWhite > 0 || p.eyeVein > 0 || p.catchl > 0) {
    const eyes = g => g.f.length < 478 ? [] : [[468, LM.eyeA, 159, 145, g.sA], [473, LM.eyeB, 386, 374, g.sB]].map(([c, E, u, l, k]) => { const P = g.P(c), rr = [1, 2, 3, 4].reduce((s, i) => s + dist(P, g.P(c + i)), 0) / 4; return { P, rr, E, k: k * clamp((dist(g.P(u), g.P(l)) / rr - .7) / .3, 0, 1) }; }); // mắt nhắm: bỏ
    fx.iris = lay('iris', .0025, (x, g) => { for (const e of eyes(g)) { x.save(); poly(x, e.E.map(g.P)); x.clip(); x.globalAlpha = 1; x.beginPath(); x.arc(e.P[0], e.P[1], e.rr * 1.02, 0, 7); x.fill(); x.restore(); } });
    fx.eye = lay('eye', .004, (x, g) => { for (const e of eyes(g)) { x.globalAlpha = e.k; poly(x, e.E.map(g.P)); x.fill(); } });
    if (p.catchl > 0) fx.cin = lay('cin', .004, (x, g) => { for (const e of eyes(g)) { x.save(); poly(x, e.E.map(g.P)); x.clip(); x.globalAlpha = e.k; x.beginPath(); x.arc(e.P[0], e.P[1], e.rr * .62, 0, 7); x.fill(); x.restore(); } });
    if (p.catchl > 0) fx.cat = lay('cat', .003, (x, g) => { // đốm sáng: chỉ thêm khi trong tròng đen chưa có; hai mắt cùng một phía
      const L = eyes(g), S = src.data, lit = e => { let c = 0, t = 0; const V9 = []; for (let v = -8; v <= 8; v++) for (let u = -8; u <= 8; u++) { if (u * u + v * v > 49) continue; const X = Math.round(e.P[0] + u * e.rr / 9), Y = Math.round(e.P[1] + v * e.rr / 9); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const i = (Y * w + X) * 4; t++; V9.push(.299 * S[i] + .587 * S[i + 1] + .114 * S[i + 2]); } V9.sort((a, b) => a - b); const m9 = V9[V9.length * .4 | 0] || 0; for (const v of V9) if (v > m9 + 48) c++; return t && c / t > .008; };
      const sx = [g.down[1], -g.down[0]]; for (const e of L) { if (e.k < .8 || lit(e)) continue; x.save(); poly(x, e.E.map(g.P)); x.clip(); x.globalAlpha = e.k; const q = (a, b, r) => { x.beginPath(); x.arc(e.P[0] + sx[0] * e.rr * a - g.down[0] * e.rr * b, e.P[1] + sx[1] * e.rr * a - g.down[1] * e.rr * b, Math.max(.6, e.rr * r), 0, 7); x.fill(); }; q(-.3, .3, .17); x.globalAlpha *= .35; q(.28, -.34, .1); x.restore(); } });
  }
  return fx;
}
const FXK = [...FXW, 'eyeBag', 'dblChin', 'irisL', 'eyeWhite', 'eyeVein', 'catchl', 'skinFin'];
// Nhóm người: nhóm người dùng chọn > nhóm AI nhận; '' = chưa chắc, coi như không thuộc nhóm nào
export const grpOf = (p, ai, i) => p.beGo?.[i] ?? ai?.grp?.[i] ?? '';
export const beOf = (p, ai, i) => p.beF?.[i] ?? p.beG?.[grpOf(p, ai, i)] ?? 100;
export const mkIs = (p, ai, i) => { if (p.mkOff?.includes(i)) return false; if (p.mkOn?.includes(i)) return true; const g = grpOf(p, ai, i); return g ? !p.mkG?.includes(g) : !(ai?.grp && p.mkG?.length); };
// đổi mức theo nhóm thành mức riêng từng mặt (da, tóc, trang điểm, dáng mặt), để phần còn lại của bộ máy không cần biết về nhóm
export function groupP(p, ai) {
  const n = ai?.faces?.length; if (!n || !(ai.grp || p.beGo)) return p; let be = null, off = null, fa = null;
  for (let i = 0; i < n; i++) { const g = grpOf(p, ai, i);
    // mặt AI chưa chắc thường là mặt bị che, quay đi hoặc AI đặt nhầm chỗ (vào tai, vào vật khác) → chỉ làm da, không trang điểm, không chỉnh dáng
    if (!g && ai.grp && p.mkG?.length && !p.faceAdj?.[i] && FACE_KEYS.some(k => p[k])) (fa ||= { ...p.faceAdj })[i] = Object.fromEntries(FACE_KEYS.map(k => [k, 0]));
    const v = g ? p.beG?.[g] ?? 100 : 100; if (v < 100 && p.beF?.[i] === undefined) { (be ||= { ...p.beF })[i] = v; if (!p.faceAdj?.[i] && FACE_KEYS.some(k => p[k])) (fa ||= { ...p.faceAdj })[i] = Object.fromEntries(FACE_KEYS.map(k => [k, (p[k] || 0) * v / 100])); }
    if (!p.mkOff?.includes(i) && !mkIs(p, ai, i)) (off ||= [...(p.mkOff || [])]).push(i); }
  return be || off || fa ? { ...p, ...(be && { beF: be }), ...(off && { mkOff: off }), ...(fa && { faceAdj: fa }) } : p;
}
// Mức làm đẹp riêng từng người: mỗi điểm ảnh theo người gần nhất (thân nằm dưới đầu), chuyển tiếp êm giữa hai người
function personMix(out, plain, faces, V, beF) {
  const { width: w, height: h } = out, A = out.data, B = plain.data, H = faces.map((f, i) => { const g = geo(f, V), a = g.P(10), b = g.P(152); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(g.fw, dist(a, b) * .74), (beF[i] ?? 100) / 100]; }), st = Math.max(2, Math.min(...H.map(q => q[2])) / 14 | 0), gw = Math.ceil(w / st) + 2, gh = Math.ceil(h / st) + 2, G = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0, t = 0; for (const q of H) { const dx = (x * st - q[0]) / q[2], dy = (y * st - q[1]) / q[2], d = dx * dx + dy * dy * (dy > 0 ? .12 : 1) + .02, k = 1 / d ** 5; s += k * q[3]; t += k; } G[y * gw + x] = s / t; }
  for (let y = 0, i = 0; y < h; y++) { const Y = y / st, y0 = Y | 0, v = Y - y0, r0 = y0 * gw, r1 = r0 + gw; for (let x = 0; x < w; x++, i += 4) { const X = x / st, x0 = X | 0, u = X - x0, k = 1 - ((G[r0 + x0] * (1 - u) + G[r0 + x0 + 1] * u) * (1 - v) + (G[r1 + x0] * (1 - u) + G[r1 + x0 + 1] * u) * v); if (k > .002) for (let c = 0; c < 3; c++) A[i + c] += (B[i + c] - A[i + c]) * k; } }
}
const hex3 = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const dimBox = (a, w, [x0, y0, x1, y1, v]) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] *= v; };
export function buildMasks(src, C, faces, seg, V = fullView(src.width, src.height)) {
  const { width: w, height: h } = src, n = w * h;
  const layer = (draw, kf, soft) => faceLayer(w, h, G, kf, draw, soft);
  const G = (faces || []).map(f => { const g = geo(f, V); g.soft = eyeSoft(src, g); return g; }).sort((p, q) => p.fw - q.fw);
  const M = { oval: null, face: null, under: null, naso: null, teeth: null, eyes: null, lips: null, skin: null, tone: null }; if (faces?.length) M.heads = faces.map(f => { const g = geo(f, V), a = g.P(10), b = g.P(152); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(g.fw, dist(a, b) * .74)]; });
  if (faces?.length) {
    M.oval = layer((x, g) => { poly(x, LM.oval.map(g.P)); x.fill(); }, .012);
    // vẽ khuôn mặt màu trắng, rồi tô ĐEN lên mắt, lông mày, môi, lỗ mũi (không phải da)
    M.face = layer((x, g) => {
      poly(x, LM.oval.map(g.P)); x.fill();
      x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineJoin = 'round';
      // nới rộng: mắt (gồm mi, nếp mí) · lông mày · môi
      for (const [a, lw] of [[LM.eyeA, .75], [LM.eyeB, .75], [LM.browA, .4], [LM.browB, .4], [LM.lipOut, .25]]) { x.lineWidth = g.eyeW * lw; poly(x, a.map(g.P)); x.fill(); x.stroke(); }
      for (const i of [98, 327, 2]) { const q = g.P(i); x.beginPath(); x.arc(q[0], q[1], g.noseW * .2, 0, 7); x.fill(); }
      // rãnh cánh mũi và đuôi mắt: chi tiết tối tự nhiên, không phải khuyết điểm
      for (const [i, rr] of [[64, g.noseW * .16], [294, g.noseW * .16], [48, g.noseW * .14], [278, g.noseW * .14], [33, g.eyeW * .22], [263, g.eyeW * .22], [133, g.eyeW * .16], [362, g.eyeW * .16]]) { const q = g.P(i); x.beginPath(); x.arc(q[0], q[1], rr, 0, 7); x.fill(); }
    }, .012);
    // như M.face nhưng chừa lề hẹp hơn: để tìm mụn sát chân mày, quanh mắt, mép môi
    M.faceSp = layer((x, g) => { poly(x, LM.oval.map(g.P)); x.fill(); x.fillStyle = x.strokeStyle = '#000'; x.lineJoin = 'round'; for (const [a, lw] of [[LM.eyeA, .22], [LM.eyeB, .22], [LM.browA, .04], [LM.browB, .04], [LM.lipOut, .07]]) { x.lineWidth = g.eyeW * lw; poly(x, a.map(g.P)); x.fill(); x.stroke(); } for (const [i, rr] of [[98, .15], [327, .15], [2, .1], [64, .1], [294, .1]]) { const q = g.P(i); x.beginPath(); x.arc(q[0], q[1], g.noseW * rr, 0, 7); x.fill(); } }, .008);
    M.brow = layer((x, g) => { x.lineJoin = 'round'; x.lineWidth = g.eyeW * .14; for (const a of [LM.browA, LM.browB]) { poly(x, a.map(g.P)); x.fill(); x.stroke(); } }, .01);
    // hai bên sống mũi: bóng tạo khối của mũi (và phấn tạo khối) nhìn rất giống vết thâm → chỉ nhận nốt nhỏ, sắc nét
    M.nwall = layer((x, g) => { x.lineCap = x.lineJoin = 'round'; x.lineWidth = g.noseW * .34; for (const L of [[55, 193, 122, 196, 236, 198, 209], [285, 417, 351, 419, 456, 420, 429]]) { x.beginPath(); L.map(g.P).forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke(); } }, .01);
    // cả cái mũi: khối sáng tối ở đây là dáng mũi, mịn da và đều sáng tối chỉ san nhẹ
    M.nose = layer((x, g) => { poly(x, [168, 193, 122, 196, 236, 198, 209, 129, 98, 2, 327, 358, 429, 420, 456, 419, 351, 417].map(g.P)); x.fill(); x.lineJoin = 'round'; x.lineWidth = g.noseW * .3; x.stroke(); }, .025);
    // vùng da để chỉnh TÔNG (sáng, trong, hồng): cả quanh mắt, quanh miệng, chân mày — chỉ chừa con mắt và môi → không lộ quầng khác màu quanh mắt
    M.tone = layer((x, g) => { poly(x, LM.oval.map(g.P)); x.fill(); x.fillStyle = '#000'; for (const a of [LM.eyeA, LM.eyeB, LM.lipOut]) { poly(x, a.map(g.P)); x.fill(); } }, .012);
    M.under = layer((x, g) => {
      const dv = g.eyeW * .6;
      for (const low of [LM.lowA, LM.lowB]) { const a = low.map(g.P), b = a.map(p => [p[0] + g.down[0] * dv, p[1] + g.down[1] * dv]).reverse(); poly(x, [...a.map(p => [p[0] + g.down[0] * g.eyeW * .12, p[1] + g.down[1] * g.eyeW * .12]), ...b]); x.fill(); }
      x.fillStyle = '#999'; for (const [up, low] of [[UPA, [55, 65, 52, 53, 46]], [UPB, [285, 295, 282, 283, 276]]]) { const mv = (i, k) => { const p = g.P(i); return [p[0] - g.down[0] * g.eyeW * k, p[1] - g.down[1] * g.eyeW * k]; }; poly(x, [...up.map(i => mv(i, .07)), ...low.map(i => mv(i, -.06))]); x.fill(); } // mí trên (dưới chân mày) tối xỉn: nâng nhẹ bằng khoảng nửa mức của quầng thâm
    }, .018);
    // màu da má ngay dưới mỗi mắt = đích để san quầng thâm (chỉ nâng phần tối hơn má, không tô trắng)
    M.underI = new Uint8Array(n); M.underRef = [];
    for (const g of G) for (const [low, c] of [[LM.lowA, g.eyeAc], [LM.lowB, g.eyeBc]]) {
      const px = [], q0 = [c[0] + g.down[0] * g.eyeW * .95, c[1] + g.down[1] * g.eyeW * .95], q = [clamp(q0[0], 0, w - 1), clamp(q0[1], 0, h - 1)], rr = g.eyeW * .32, st = Math.max(1, rr / 6 | 0); if (Math.hypot(q[0] - q0[0], q[1] - q0[1]) > g.eyeW) continue;
      for (let y = Math.max(0, q[1] - rr | 0); y < Math.min(h, q[1] + rr); y += st) for (let x = Math.max(0, q[0] - rr | 0); x < Math.min(w, q[0] + rr); x += st) { const i = (y * w + x) * 4; px.push([C.B[i], C.B[i + 1], C.B[i + 2]]); }
      if (!px.length) continue; px.sort((a, b) => a[1] - b[1]); const md = px[px.length * .6 | 0], id = M.underRef.push(md); if (id > 255) break;
      const pd = g.eyeW * 1.1; for (let y = Math.max(0, c[1] - pd | 0); y < Math.min(h, c[1] + pd); y++) for (let x = Math.max(0, c[0] - pd | 0); x < Math.min(w, c[0] + pd); x++) { const j = y * w + x; if (M.under[j] > 0) M.underI[j] = id; }
    }
    M.naso = layer((x, g) => {
      x.lineCap = 'round'; x.strokeStyle = '#fff'; x.lineWidth = g.mouthW * .22;
      for (const [a, b] of [[129, 61], [358, 291]]) { const A = g.P(a), B = g.P(b), o = norm([A[0] - g.nose[0], A[1] - g.nose[1]]); x.beginPath(); x.moveTo(A[0] + o[0] * g.noseW * .12, A[1] + o[1] * g.noseW * .12); x.quadraticCurveTo(B[0] + o[0] * g.mouthW * .18, (A[1] + B[1]) / 2, B[0] + o[0] * g.mouthW * .1 + g.down[0] * g.mouthW * .15, B[1] + g.down[1] * g.mouthW * .15); x.stroke(); }
    }, .018);
    M.teeth = layer((x, g) => { x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.lineWidth = dist(g.P(13), g.P(14)) * .5; if (x.lineWidth < g.mouthW * .03) return; poly(x, LM.lipIn.map(g.P)); x.fill(); x.stroke(); }, .006); // nới ra một chút vì mốc hay lệch khi cười; chỗ là môi thì tự loại theo màu; ngậm miệng thì bỏ
    M.eyes = layer((x, g) => { for (const a of [LM.eyeA, LM.eyeB]) { poly(x, a.map(g.P)); x.fill(); } }, .005);
    M.lips = layer((x, g) => { x.beginPath(); for (const a of [LM.lipOut, LM.lipIn]) { a.map(g.P).forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); } x.fill('evenodd'); }, .006, true); // mặt ngoài nét thì viền môi cũng mềm theo
  }
  // mặt nghiêng nhiều: khung môi lệch khỏi môi thật → chỉ giữ chỗ đỏ hơn hẳn da má của chính người đó
  if (faces?.length) M.nosB = faces.map(f => turned(geo(f, V))).flatMap(t => [2, 98, 327, 1].map(i => [...t.P(i), t.fw * .17, t.q > .12 ? .84 : .5])); // quanh đáy mũi của mặt quay ngang: đốm tối ở đây là lỗ mũi
  let lipX = null; const found = new Set(); if (M.lips) for (const f of faces) {
    const g = geo(f, V), t = turned(g); if (t.q < .2) continue; const k = clamp((t.q - .2) / .15, 0, 1), rd = i => (C.B[i] + .6 * C.B[i + 2] - 1.6 * C.B[i + 1]) / (C.B[i] + C.B[i + 1] + C.B[i + 2] + 1) /* đỏ + hồng: môi nhạt trên da ngăm hồng hơn chứ không đỏ hơn, bóng râu thì đỏ mà không hồng */, ref = [], near = t.sA >= t.sB ? [50, 205, 207, 187] : [280, 425, 427, 411];
    for (const i of near) { const p = g.P(i), x = p[0] | 0, y = p[1] | 0; if (x >= 0 && y >= 0 && x < w && y < h) ref.push(rd((y * w + x) * 4)); } if (!ref.length) continue; ref.sort((a, b) => a - b); const r0 = ref[ref.length >> 1];
    const L = LM.lipOut.map(g.P), X = L.map(p => p[0]), Y = L.map(p => p[1]), e = t.fw * .05, x0 = Math.max(0, Math.min(...X) - e | 0), x1 = Math.min(w, Math.max(...X) + e), y0 = Math.max(0, Math.min(...Y) - e | 0), y1 = Math.min(h, Math.max(...Y) + e);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const j = y * w + x; if (M.lips[j] > 0) M.lips[j] *= 1 - k * (1 - clamp((rd(j * 4) - r0 - .015) / .03, 0, 1)); }
    // môi thật nằm lệch ngoài khung: lan từ phần môi đã chắc chắn ra chỗ cùng sắc đỏ nối liền với nó → coi là môi, không làm da lên son
    const S = C.Sm, rs = j => (S[j * 4] + .6 * S[j * 4 + 2] - 1.6 * S[j * 4 + 1]) / (S[j * 4] + S[j * 4 + 1] + S[j * 4 + 2] + 1), cx = (Math.min(...X) + Math.max(...X)) / 2, cy = (Math.min(...Y) + Math.max(...Y)) / 2, R = t.fw * .2, X0 = Math.max(0, cx - R | 0), X1 = Math.min(w, cx + R | 0), Y0 = Math.max(0, cy - R | 0), Y1 = Math.min(h, cy + R | 0), bw = X1 - X0, bh = Y1 - Y0; if (bw < 4 || bh < 4) continue;
    const seen = new Uint8Array(bw * bh), Q = []; let top = 0; for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const j = y * w + x; if (M.lips[j] > .5) { const v = rs(j); if (v - r0 > .035) { seen[(y - Y0) * bw + x - X0] = 1; Q.push(j, v); } } } if (Q.length < 24) continue;
    { const v = Q.filter((_, i) => i & 1).sort((a, b) => a - b); top = v[v.length * .6 | 0] - r0; } if (top < .075) continue; const lo = top * .36, q = Q.filter((_, i) => !(i & 1)), mx = q.length * (2.7 + 3.3 * clamp((top - .13) / .04, 0, 1)) /* son đậm khác hẳn da: tin được, cho lan rộng hơn */; let m = q.length;
    while (q.length && m <= mx) { const j = q.pop(), x = j % w, y = (j - x) / w; for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (a < X0 || b < Y0 || a >= X1 || b >= Y1 || Math.hypot(a - cx, b - cy) > R) continue; const o = (b - Y0) * bw + a - X0; if (seen[o] || rs(b * w + a) - r0 < lo) continue; seen[o] = 1; m++; q.push(b * w + a); } }
    if (m > mx) continue; // môi nhạt gần màu da, vùng lan ra tới má: không chắc đâu là môi thì để nguyên
    { const id = new Int32Array(bw * bh), sz = [0]; for (let o = 0; o < seen.length; o++) { if (!seen[o] || id[o]) continue; const c = sz.length, z = [o]; let a = 0; id[o] = c; while (z.length) { const u = z.pop(), x = u % bw; a++; for (const v of [x ? u - 1 : -1, x < bw - 1 ? u + 1 : -1, u - bw, u + bw]) if (v >= 0 && v < seen.length && seen[v] && !id[v]) { id[v] = c; z.push(v); } } sz.push(a); }
      const big = Math.max(...sz); for (let o = 0; o < seen.length; o++) if (seen[o] && sz[id[o]] < big * .12) { seen[o] = 0; const j = (Y0 + (o / bw | 0)) * w + X0 + o % bw; M.lips[j] = 0; } } // mẩu lẻ tách rời: không phải môi, giữ lại thì thành một đốm khác màu
    const lv = blur1(Float32Array.from(seen), bw, bh, Math.max(1, Math.round(t.fw * (.008 + .016 * clamp((.14 - top) / .03, 0, 1))) /* môi nhạt: ranh giới không chắc thì chuyển thật mềm */)).map(v => clamp((v - .3) / .4, 0, 1)); for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const v = lv[(y - Y0) * bw + x - X0] * k; if (v < .02) continue; const j = y * w + x; for (const a of [M.face, M.faceSp, M.tone, M.naso]) if (a) a[j] *= 1 - v; if (v > M.lips[j]) M.lips[j] = v; if (v > (lipX ||= new Float32Array(n))[j]) lipX[j] = v; }
    if (k > .5) found.add(f);
  }
  // khung môi rơi hẳn ra ngoài môi thật (mặt mờ, bị che, AI bắt lệch): trong khung không đỏ hơn da quanh nó → bỏ, không tô son lên má, lên răng
  if (M.lips) for (const f of faces) {
    const g = geo(f, V), A = g.P(13), B = g.P(14), c = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], S = C.Sm, rd = (x, y) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= w || y >= h) return null; const i = (y * w + x) * 4; return (S[i] - S[i + 1]) / (S[i] + S[i + 1] + S[i + 2] + 1); }, D = [];
    for (const i of [61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91]) { const p = g.P(i), a = rd(p[0] + (c[0] - p[0]) * .22, p[1] + (c[1] - p[1]) * .22), b = rd(p[0] - (c[0] - p[0]) * .35, p[1] - (c[1] - p[1]) * .35); if (a !== null && b !== null) D.push(a - b); }
    if (D.length < 9) continue; D.sort((a, b) => a - b); const v = clamp((D[D.length >> 1] + .002) / .018, 0, 1); if (v >= 1) continue; (M.lipV ||= new Map()).set(f, v);
    const X = LM.lipOut.map(i => g.P(i)[0]), Y = LM.lipOut.map(i => g.P(i)[1]), e = g.fw * .06, bx = [Math.max(0, Math.min(...X) - e | 0), Math.max(0, Math.min(...Y) - e | 0), Math.min(w, Math.max(...X) + e), Math.min(h, Math.max(...Y) + e), v]; (M.lipBad ||= []).push(bx); if (!found.has(f)) dimBox(M.lips, w, bx);
    if (eyeSoft(src, g) > .8) { const E = [...LM.browA, ...LM.browB, ...LM.eyeA, ...LM.eyeB].map(g.P), U = E.map(p => p[0]), T = E.map(p => p[1]), z = g.fw * .15; (M.eyeBad ||= []).push([Math.max(0, Math.min(...U) - z | 0), Math.max(0, Math.min(...T) - z | 0), Math.min(w, Math.max(...U) + z), Math.min(h, Math.max(...T) + z), v]); } // mặt vừa mờ vừa lệch môi: cả khung mặt không đáng tin
  }
  if (M.teeth && M.lips) teethGate(C, M, G, w, h);
  let hair = null;
  if (seg) {
    const c = mkCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; drawSeg(x, seg, V);
    const d = x.getImageData(0, 0, w, h).data; M.skin = new Float32Array(n); M.segSkin = new Float32Array(n); hair = new Uint8Array(n); const cloP = new Uint8Array(n); // cloP: quần áo, phụ kiện trên người
    for (let i = 0, j = 0; j < n; i += 4, j++) { M.skin[j] = M.segSkin[j] = clamp((d[i + 1] / 255 - .1) / .8, 0, 1); hair[j] = d[i + 2]; cloP[j] = Math.max(0, d[i] - d[i + 1] - d[i + 2]); }
    M.cloP = cloP; if (faces?.length) skinEdge(C, M, hair, w, h);
  } else {
    const B = C.B; M.skin = new Float32Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) {
      const r = B[i], g = B[i + 1], b = B[i + 2], Y = .299 * r + .587 * g + .114 * b, cb = 128 - .168736 * r - .331264 * g + .5 * b, cr = 128 + .5 * r - .418688 * g - .081312 * b;
      M.skin[j] = band(cr, 136, 172, 8) * band(cb, 80, 125, 8) * (Y > 45 ? 1 : 0);
    }
  }
  M.hairP = hair;
  // trong khuôn mặt chỉ coi là da phần đã khoét mắt/môi/lông mày; ngoài mặt dùng da AI tách được
  if (M.face) {
    const sl = skinLike(C, w, h, G, M, hair); // tóc mái, gọng kính, bóng tối trên mặt không phải là da
    if (M.segSkin) notSkin(C, M, sl, hair, w, h, G); // khẩu trang, vành mũ, khăn che mặt
    // môi thò ra ngoài khung mặt (mặt hơi nghiêng): AI gọi đó là da, phải chừa ra, không thì xóa vết sẽ ăn mất mép môi
    const lo = layer((x, g) => { if (turned(g).q >= .3) return; poly(x, LM.lipOut.map(g.P)); x.fill(); x.lineJoin = 'round'; x.lineWidth = g.mouthW * .09; x.stroke(); }, .006);
    for (let j = 0; j < n; j++) { const b = M.skin[j] * (1 - M.oval[j]) * (1 - lo[j]), q = sl[j]; if (M.edgeD) M.edgeD[j] *= (1 - lo[j]) * (lipX ? 1 - lipX[j] : 1); M.skin[j] = M.face[j] * q + b; M.tone[j] = M.tone[j] * q + b; /* cộng (không lấy max) → viền khuôn mặt liền mạch, không có đường nối */ M.under[j] *= q; M.naso[j] *= q; }
    if (lipX) for (let j = 0; j < n; j++) if (lipX[j] > 0) { M.skin[j] *= 1 - lipX[j]; M.tone[j] *= 1 - lipX[j]; } // môi thò ra ngoài khung mặt khi nhìn nghiêng
  }
  nailOff(C, M, w, h, C.fw);
  return M;
}

// Viền da do AI tách ra bị nhòe (lưới thô) nên lấn sang phông, làm phông sáng lên thành quầng quanh sống mũi, má. Quanh từng đầu người: lấy màu da chắc chắn và màu nền
// chắc chắn ở gần đó, điểm nào nằm trong dải nhòe thì xét nó giống bên nào hơn. Da và nền gần cùng màu thì để nguyên
function skinEdge(C, M, hair, w, h) {
  const S = M.segSkin, B = C.Sm;
  for (const [hx, hy, F] of M.heads || []) { if (F < 40) continue; const e = F * 1.05, x0 = Math.max(0, hx - e | 0), y0 = Math.max(0, hy - e | 0), x1 = Math.min(w, hx + e | 0), y1 = Math.min(h, hy + e | 0), st = Math.max(1, F / 56), gw = Math.ceil((x1 - x0) / st) + 1, gh = Math.ceil((y1 - y0) / st) + 1; if (x1 - x0 < 8 || y1 - y0 < 8) continue;
    const A = Array.from({ length: 8 }, () => new Float32Array(gw * gh)), q = Math.max(1, st / 4 | 0); let edge = 0;
    for (let y = y0; y < y1; y += q) { const gy = ((y - y0) / st | 0) * gw; for (let x = x0; x < x1; x += q) { const j = y * w + x, v = S[j], k = v > .97 ? 0 : v < .03 ? 4 : -1; if (k < 0) { edge++; continue; } const g = gy + ((x - x0) / st | 0), i = j * 4; A[k][g] += B[i]; A[k + 1][g] += B[i + 1]; A[k + 2][g] += B[i + 2]; A[k + 3][g]++; } }
    if (!edge) continue; const G = A.map(a => blur1(blur1(a, gw, gh, 2), gw, gh, 2)), c = new Float32Array(8);
    for (let y = y0; y < y1; y++) { const fy = clamp((y - y0) / st - .5, 0, gh - 1.001), cy = fy | 0, ty = fy - cy; for (let x = x0; x < x1; x++) { const j = y * w + x, v = S[j]; if (v <= .004 || v >= .996) continue;
      const fx = clamp((x - x0) / st - .5, 0, gw - 1.001), cx = fx | 0, tx = fx - cx, g = cy * gw + cx; for (let k = 0; k < 8; k++) c[k] = (G[k][g] * (1 - tx) + G[k][g + 1] * tx) * (1 - ty) + (G[k][g + gw] * (1 - tx) + G[k][g + gw + 1] * tx) * ty;
      if (c[3] < .02 || c[7] < .02) continue; const i = j * 4; let d = 0, p = 0, m = 0; for (let k = 0; k < 3; k++) { const b = c[4 + k] / c[7], z = c[k] / c[3] - b, t = B[i + k] - b; d += z * z; p += t * z; m += t * t; } const rs = Math.sqrt(Math.max(0, m - p * p / (d + 1))); // rs: lệch khỏi cả hai màu (áo, tóc, trang sức chen vào) → không kết luận
      const a = clamp((p / (d + 1) - .12) / .6, 0, 1); if (a >= v) continue; /* chỉ thu bớt phần lấn ra nền, không bao giờ nới thêm */ const u = clamp((Math.sqrt(d) - 16) / 26, 0, 1) * clamp((34 - rs) / 16, 0, 1) * Math.min(1, v * (1 - v) * 20) * clamp((e - Math.max(Math.abs(x - hx), Math.abs(y - hy))) / (F * .18), 0, 1); /* hết dần ở rìa khung: không lộ đường cắt */ const z = (a - v) * u; (M.edgeD ||= new Float32Array(w * h))[j] = Math.max(M.edgeD?.[j] || 0, -z); S[j] = M.skin[j] = v + z; } } }
}
// Trong miệng chỗ nào là răng: so với sắc môi và chiếc răng sáng nhất của chính người đó. Ngưỡng cố định thì răng ố vàng dưới đèn ấm bị tưởng là lợi, còn lại vàng lốm đốm
function teethGate(C, M, G, w, h) {
  const S = C.Sm, T = M.teeth, pc = (a, q) => a.length ? a.sort((x, y) => x - y)[Math.min(a.length - 1, a.length * q | 0)] : 0;
  for (const g of G) { /* mặt mờ hẳn (đứng xa phía sau): răng cũng phải mờ, tô trắng rõ hàm sẽ lộ */ const L = LM.lipOut.map(g.P), X = L.map(p => p[0]), Y = L.map(p => p[1]), e = g.mouthW * .14, x0 = Math.max(0, Math.min(...X) - e | 0), x1 = Math.min(w, Math.max(...X) + e | 0), y0 = Math.max(0, Math.min(...Y) - e | 0), y1 = Math.min(h, Math.max(...Y) + e | 0); if (x1 - x0 < 6 || y1 - y0 < 4) continue;
    // miệng mờ tới đâu: mép môi, mép răng rõ thì độ sáng đổi gần hết trong một quãng ngắn (2% bề ngang mặt), mờ thì đổi từ từ
    let see = 1; { const d = Math.max(1, Math.round(g.fw * .01)), Lm = [], Gr = [], q = Math.max(1, (x1 - x0) / 90 | 0), l = (x, y) => { const i = (y * w + x) * 4; return .299 * S[i] + .587 * S[i + 1] + .114 * S[i + 2]; }; for (let y = y0 + d; y < y1 - d; y += q) for (let x = x0 + d; x < x1 - d; x += q) { Lm.push(l(x, y)); Gr.push(Math.max(Math.abs(l(x + d, y) - l(x - d, y)), Math.abs(l(x, y + d) - l(x, y - d)))); } if (Lm.length > 40) { const a = pc(Lm, .04), b = pc(Lm, .96), v = pc(Gr, .97) / (b - a + 6); see = clamp((v - .23) / .09, 0, 1); } }
    if (see < 1) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) T[y * w + x] *= see; if (!see) continue;
    const st = Math.max(1, (x1 - x0) / 120 | 0), lr = [], A = []; for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) { const j = y * w + x, i = j * 4, l = .299 * S[i] + .587 * S[i + 1] + .114 * S[i + 2] + 1, rd = (S[i] - S[i + 1]) / l; if (T[j] > .6) A.push([l, rd]); else if (M.lips[j] > .6) lr.push(rd); }
    if (A.length < 12) continue; const rL = lr.length > 8 ? pc(lr, .5) : .36, br = A.filter(a => a[1] < rL * .8); if (br.length < 8) { continue; } const top = pc(br.map(a => a[0]), .9), t0 = pc(br.filter(a => a[0] > top * .6).map(a => a[1]), .25), dr = rL - t0; if (dr < .05) continue;
    const th = Math.max(.2, t0 + dr * .66), wd = Math.max(.07, dr * .3), lo = Math.max(26, top * .3), lw = Math.max(18, top * .22); (M.teethOK ||= new Float32Array(w * h));
    // da quanh miệng cũng “không đỏ bằng môi”: chỗ nào nối liền ra tới rìa khung thì là da, không phải răng (răng nằm trong vành môi)
    const bw = x1 - x0, bh = y1 - y0, K = new Float32Array(bw * bh), out = new Float32Array(bw * bh), q = []; for (let y = 0, o = 0; y < bh; y++) for (let x = 0; x < bw; x++, o++) { const i = ((y + y0) * w + x + x0) * 4, l = .299 * S[i] + .587 * S[i + 1] + .114 * S[i + 2] + 1; K[o] = clamp((l - lo) / lw, 0, 1) * clamp((th - (S[i] - S[i + 1]) / l) / wd, 0, 1) * clamp((.2 - (S[i + 2] - S[i]) / l) / .1, 0, 1); /* xanh hẳn: lon nước, khăn che miệng */ }
    const inn = mkCanvas(bw, bh), ix = inn.getContext('2d', { willReadFrequently: true }); ix.fillStyle = '#fff'; poly(ix, LM.lipIn.map(g.P).map(p => [p[0] - x0, p[1] - y0])); ix.fill(); ix.strokeStyle = '#000'; ix.lineJoin = 'round'; ix.lineWidth = g.mouthW * .05; ix.stroke(); const im = ix.getImageData(0, 0, bw, bh).data; // giữa miệng chắc chắn không phải da
    const push = o => { if (K[o] > .12 && !out[o] && im[o * 4 + 3] * im[o * 4] < 16000) { out[o] = 1; q.push(o); } }; for (let x = 0; x < bw; x++) { push(x); push((bh - 1) * bw + x); } for (let y = 0; y < bh; y++) { push(y * bw); push(y * bw + bw - 1); } while (q.length) { const o = q.pop(), x = o % bw; if (x) push(o - 1); if (x < bw - 1) push(o + 1); if (o >= bw) push(o - bw); if (o < (bh - 1) * bw) push(o + bw); }
    const so = blur1(out, bw, bh, Math.max(1, Math.round(g.mouthW * .012))); for (let y = 0, o = 0; y < bh; y++) for (let x = 0; x < bw; x++, o++) { const j = (y + y0) * w + x + x0; if (T[j] > 0) M.teethOK[j] = K[o] * clamp(1 - so[o] * 2.5, 0, 1); } }
}
// Khẩu trang, vành mũ, khăn nằm trong khung mặt: AI nói không phải da VÀ màu cũng khác hẳn da của chính người đó → không làm đẹp chỗ ấy.
// Cần đủ hai dấu hiệu: AI tách da hay hụt trên mặt nhỏ, ngược sáng, nên một mình nó thì chưa tin
function notSkin(C, M, sl, hair, w, h, G) {
  const n = w * h; let cl = null;
  const N = M.faceRef.length + 1, T = Array.from({ length: N }, () => [0, 0, 0, 0]), B = C.Sm, FI = M.faceI, S = M.segSkin, ch = i => { const y = .299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2] + 4; return [(B[i] + 4) / y, (B[i + 2] + 4) / y]; };
  for (let j = 0; j < n; j += 3) { const f = FI[j]; if (!f || M.face[j] < .8 || sl[j] < .6 || hair[j] > 110) continue; T[f][3]++; if (S[j] > .7) { const c = ch(j * 4); T[f][0] += c[0]; T[f][1] += c[1]; T[f][2]++; } }
  for (const t of T) { t[4] = t[2] > 12 && t[2] > t[3] * .035; t[0] /= t[2] || 1; t[1] /= t[2] || 1; }
  for (let j = 0; j < n; j++) { const f = M.faceW[j], t = T[f]; if (!f || !t[4]) continue; const s = clamp(S[j] * 1.8, 0, 1); if (S[j] >= .85) continue; const c = ch(j * 4), d = Math.hypot(c[0] - t[0], c[1] - t[1]), sa = (t[0] - t[1]) || 1, k = Math.max(t[2] > t[3] * .12 ? (1 - s) * clamp((d - .1) / .12, 0, 1) : 0, clamp((.85 - S[j]) / .3, 0, 1) * clamp((.68 - (c[0] - c[1]) / sa) / .15, 0, 1) * clamp((sa - .2) / .1, 0, 1)); /* vải trắng, xám: nhạt màu hơn hẳn da của người đó */ if (k > .02) { (cl ||= new Float32Array(n))[j] = k; sl[j] *= 1 - k; } }
  // quanh mắt: màu khác hẳn da (vành mũ xanh, khẩu trang màu) thì là vải, dù AI phân vùng tưởng là da
  for (const g of G) { const t = T[g.fid]; if (!g.fid || !t?.[4]) continue; for (const c of [g.eyeAc, g.eyeBc]) { const r = g.eyeW * 1.1; for (let y = Math.max(0, c[1] - r | 0); y < Math.min(h, c[1] + r); y++) for (let x = Math.max(0, c[0] - r | 0); x < Math.min(w, c[0] + r); x++) { const j = y * w + x; if (M.faceW[j] && M.faceW[j] !== g.fid) continue; const q = ch(j * 4), k = clamp((q[1] - t[1] - .4) / .15, 0, 1) * clamp((t[0] - q[0] - .2) / .1, 0, 1); if (k > (cl ? cl[j] : .02)) (cl ||= new Float32Array(n))[j] = k; } } }
  if (!cl) return; M.cloth = cl; M.w = w;
  // miệng / mắt bị che (khẩu trang, mũ sụp): không tô son, không kẻ mắt lên vải. Xét da quanh miệng, quanh mắt chứ không xét chính môi (môi vốn khác màu da)
  M.hideMouth = new Float32Array(N).fill(1); M.hideEye = new Float32Array(N).fill(1);
  for (const g of G) { if (!g.fid) continue; const see = (c, r, eye) => { let a = 0, m = 0; for (let y = Math.max(0, c[1] - r | 0); y < Math.min(h, c[1] + r); y++) for (let x = Math.max(0, c[0] - r | 0); x < Math.min(w, c[0] + r); x++) { const j = y * w + x; if (M.face[j] > .8 || eye && !M.faceW[j] && cl[j] > .5) { m++; a += cl[j]; } } return m ? 1 - clamp((a / m - .35) / .3, 0, 1) : 1; }, p = g.P(13), q = g.P(14);
    M.hideMouth[g.fid] = see([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], g.mouthW * .75); const ring = c => { const r = g.eyeW * .9, r0 = g.eyeW * .5; let a = 0, m = 0; for (let y = Math.max(0, c[1] - r | 0); y < Math.min(h, c[1] + r); y++) for (let x = Math.max(0, c[0] - r | 0); x < Math.min(w, c[0] + r); x++) { const d = Math.hypot(x - c[0], y - c[1]), j = y * w + x; if (d < r0 || d > r || M.faceW[j] && M.faceW[j] !== g.fid) continue; m++; a += M.faceW[j] ? cl[j] : S[j] < .25 ? 1 : cl[j]; } return m ? 1 - clamp((a / m - .5) / .25, 0, 1) : 1; };
      let va = Math.min(see(g.eyeAc, g.eyeW * .9), ring(g.eyeAc)), vb = Math.min(see(g.eyeBc, g.eyeW * .9), ring(g.eyeBc)); { const N0 = g.P(1), dA = Math.hypot(N0[0] - g.eyeAc[0], N0[1] - g.eyeAc[1]), dB = Math.hypot(N0[0] - g.eyeBc[0], N0[1] - g.eyeBc[1]), lo = Math.min(va, vb); if (lo < .5 && (M.hideMouth[g.fid] < .5 || Math.min(dA, dB) > Math.max(dA, dB) * .72)) va = vb = lo * lo; } // miệng cũng là vải, hoặc mặt nhìn thẳng mà một mắt bị che (kính râm, AI nhận nhầm mặt) → bỏ cả hai mắt
      M.hideEye[g.fid] = Math.min(va, vb); (M.eyeCut ||= [])[g.fid] = [[g.eyeAc, va * va, g.eyeW * 1.8], [g.eyeBc, vb * vb, g.eyeW * 1.8]]; }
  hideOn(M, { lips: M.lips, teeth: M.teeth }, 'hideMouth'); hideOn(M, { eyes: M.eyes }, 'hideEye');
}
function hideOn(M, L, k) { // che một phần: chừa đúng chỗ là vải
  const F = M.faceW, H = M[k], h = M.faceW.length / M.w;
  if (k === 'hideEye') { for (const e of M.eyeCut || []) if (e) for (const [c, v, r] of e) if (v < .95) for (let y = Math.max(0, c[1] - r | 0); y < Math.min(h, c[1] + r); y++) for (let x = Math.max(0, c[0] - r | 0); x < Math.min(M.w, c[0] + r); x++) { const j = y * M.w + x, m = v * (1 - M.cloth[j]); if (Math.min(...e.map(q => Math.hypot(x - q[0][0], y - q[0][1]))) < Math.hypot(x - c[0], y - c[1])) continue; for (const a of Object.values(L)) if (a?.[j]) a[j] *= m; } return; } // từng mắt tính riêng, kể cả mắt nằm sát ngoài viền mặt khi quay nghiêng
  for (const a of Object.values(L)) if (a) for (let j = 0; j < a.length; j++) if (a[j] && F[j]) { const v = H[F[j]]; if (v < .95) a[j] *= v * (1 - M.cloth[j]); }
}

// Trong khung mặt: chỗ tối hẳn so với da quanh đó (tóc vắt, gọng kính, lông mi) → 0; da (kể cả da trong bóng) → 1
function skinLike(C, w, h, G, M, hair) {
  M.faceI = new Uint8Array(w * h); M.faceW = new Uint8Array(w * h); /* như faceI, tính cả viền mờ */ M.faceRef = []; M.browI = new Uint16Array(w * h); /* người chủ của từng lông mày: mặt quay ngang thì mày nằm ngoài khung mặt */
  const o = new Float32Array(w * h).fill(1), Y = i => .299 * C.Sm[i] + .587 * C.Sm[i + 1] + .114 * C.Sm[i + 2];
  for (const g of G) {
    const P = LM.oval.map(g.P), e = g.fw * .06, x0 = clamp(Math.floor(Math.min(...P.map(p => p[0])) - e), 0, w), y0 = clamp(Math.floor(Math.min(...P.map(p => p[1])) - e), 0, h), x1 = clamp(Math.ceil(Math.max(...P.map(p => p[0])) + e), 0, w), y1 = clamp(Math.ceil(Math.max(...P.map(p => p[1])) + e), 0, h);
    if (x1 - x0 < 4 || y1 - y0 < 4) continue; const st = Math.max(1, g.fw / 72), gw = Math.ceil((x1 - x0) / st) + 1, gh = Math.ceil((y1 - y0) / st) + 1, A = new Float32Array(gw * gh), W = new Float32Array(gw * gh), all = [];
    const at = (x, y) => Math.min(h - 1, Math.round(y0 + y * st)) * w + Math.min(w - 1, Math.round(x0 + x * st));
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const j = at(x, y); if (M.face[j] > .8 && !(hair && hair[j] > 110)) all.push(Y(j * 4)); }
    if (all.length < 20) continue; all.sort((a, b) => a - b); const mid = all[all.length * .6 | 0];
    { const t = [0, 0, 0]; let c = 0; for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const j = at(x, y), l = Y(j * 4); if (M.face[j] > .8 && Math.abs(l - mid) < mid * .15) { for (let k = 0; k < 3; k++) t[k] += C.Sm[j * 4 + k]; c++; } } if (c > 5 && M.faceRef.length < 250) { const id = g.fid = M.faceRef.push([t[0] / c, t[1] / c, t[2] / c, mid]); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const j = y * w + x; if (M.oval[j] > .3) M.faceI[j] = id; if (M.oval[j] > 0) M.faceW[j] = id; } const e = Math.round(g.fw * .3) + 2, bA = g.P(105), bB = g.P(334), bi = (M.browRef ||= []).length + 1;
      // độ sáng của da ngay trên từng lông mày: để phân biệt sợi lông mày với da nằm trong bóng (lông mày thưa, em bé)
      if (M.brow) for (const L of [[69, 104, 68, 108], [299, 333, 298, 337]]) { let b = 0; for (const i of L) { const [u, v] = g.P(i).map(Math.round), r = Math.max(1, Math.round(g.fw * .012)); let a = 0, n = 0; for (let y = v - r; y <= v + r; y++) for (let x = u - r; x <= u + r; x++) { if (x < 0 || y < 0 || x >= w || y >= h) continue; const j = y * w + x; if (M.face[j] > .6) { a += .299 * C.Sm[j * 4] + .587 * C.Sm[j * 4 + 1] + .114 * C.Sm[j * 4 + 2]; n++; } } if (n > 2) b = Math.max(b, a / n); } M.browRef.push(b ? clamp(b, mid * .78, mid) : mid); }
      (M.browF ||= []).length = M.browRef.length; { const S = [[], []]; if (M.brow) for (let y = Math.max(0, y0 - e); y < Math.min(h, y1 + e); y += 2) for (let x = Math.max(0, x0 - e); x < Math.min(w, x1 + e); x += 2) { const j = y * w + x; if (M.brow[j] > .7 && M.oval[j] > .3) S[Math.hypot(x - bA[0], y - bA[1]) < Math.hypot(x - bB[0], y - bB[1]) ? 0 : 1].push(Y(j * 4)); } S.forEach((q, i) => { q.sort((a, b) => a - b); const d = q.length > 8 ? q[q.length * .12 | 0] / M.browRef[bi - 1 + i] : 0; M.browF[bi - 1 + i] = 1 - .95 * clamp((d - .44) / .12, 0, 1); }); } // lông mày thưa, không có sợi đậm nào: gần như da, giữ nhẹ tay thôi
      if (M.brow) for (let y = Math.max(0, y0 - e); y < Math.min(h, y1 + e); y++) for (let x = Math.max(0, x0 - e); x < Math.min(w, x1 + e); x++) { const j = y * w + x; if (M.brow[j] > .02 && (!M.browI[j] || M.oval[j] > .3)) M.browI[j] = Math.hypot(x - bA[0], y - bA[1]) < Math.hypot(x - bB[0], y - bB[1]) ? bi : bi + 1; } } }
    for (let y = 0, k = 0; y < gh; y++) for (let x = 0; x < gw; x++, k++) { const j = at(x, y), l = Y(j * 4); if (M.face[j] > .8 && l > mid * .45 && !(hair && hair[j] > 110)) { W[k] = 1; A[k] = l; } W[k] += .002; A[k] += mid * .002; } // chỗ không có da để so thì dùng độ sáng chung của mặt
    const r = 7, a = blur1(blur1(A, gw, gh, r), gw, gh, r), b = blur1(blur1(W, gw, gh, r), gw, gh, r); for (let k = 0; k < a.length; k++) a[k] /= b[k];
    for (let y = y0; y < y1; y++) { const fy = (y - y0) / st, cy = Math.min(gh - 2, fy | 0), ty = fy - cy; for (let x = x0; x < x1; x++) { const j = y * w + x; if (!(M.oval[j] > 0)) continue;
      const fx = (x - x0) / st, cx = Math.min(gw - 2, fx | 0), tx = fx - cx, k = cy * gw + cx, L = (a[k] * (1 - tx) + a[k + 1] * tx) * (1 - ty) + (a[k + gw] * (1 - tx) + a[k + gw + 1] * tx) * ty, q = Y(j * 4) / (L + 1), hp = hair ? hair[j] / 255 : .3;
      const hi = .42 + .3 * clamp((hp - .15) / .4, 0, 1), v = clamp((q - hi + .2) / .2, 0, 1); o[j] = Math.min(o[j], v * v * (3 - 2 * v)); } }
  }
  return o;
}

// ---------- AI xóa mụn / khuyết điểm da ----------
// Tìm các đốm nhỏ tối hơn hoặc đỏ hơn vùng da xung quanh (lọc dải: mờ nhẹ trừ mờ vừa),
// rồi lấp bằng màu da của vùng xung quanh đã được làm sạch.
// Mỗi nốt là MỘT đốm riêng có độ nổi riêng: thanh trượt quyết định xóa nốt nào, đã xóa thì xóa sạch hẳn (không để lại bóng mờ).
//   cov = độ phủ của đốm (0..1) · con = độ nổi của đốm · nốt ruồi (tối đậm) mang dấu âm để có thể giữ lại
// Các khung chữ nhật rời nhau bao hết chỗ a > t, nới thêm pad; khung nào chạm nhau thì gộp
function areas(As, t, w, h, F, pad, q) {
  const Al = Array.isArray(As) ? As : [As];
  const c = Math.max(8, Math.round(F * .5)), W = Math.ceil(w / c), H = Math.ceil(h / c), m = new Uint8Array(W * H), box = [];
  for (let y = 0; y < h; y++) { const r = (y / c | 0) * W, o = y * w; for (let X = 0; X < W; X++) { if (m[r + X]) continue; const e = Math.min(w, (X + 1) * c); for (const a of Al) for (let x = X * c; x < e; x++) if (a[o + x] > t) { m[r + X] = 1; break; } } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) box.push([Math.max(0, x * c - pad), Math.max(0, y * c - pad), Math.min(w, (x + 1) * c + pad), Math.min(h, (y + 1) * c + pad)]);
  for (let ch = true; ch;) { ch = false; for (let i = 0; i < box.length; i++) for (let k = i + 1; k < box.length; k++) { const A = box[i], B = box[k]; if (A[0] < B[2] && B[0] < A[2] && A[1] < B[3] && B[1] < A[3]) { box[i] = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[2], B[2]), Math.max(A[3], B[3])]; box.splice(k, 1); k = i; ch = true; } } }
  const L = box.map(([x0, y0, x1, y1]) => { x0 -= x0 % q; y0 -= y0 % q; return { x0, y0, w: x1 - x0, h: y1 - y0 }; }); return L.reduce((s, o) => s + o.w * o.h, 0) > w * h * .85 ? [{ x0: 0, y0: 0, w, h }] : L;
}
// Làm mờ chỉ trong các khung L (nới 2r nên kết quả trong khung y hệt làm mờ cả ảnh); from = giá trị cho chỗ ngoài khung
function blurIn(s, w, h, r, L, from) {
  if (!L || (L.length === 1 && L[0].w === w && L[0].h === h)) return blur(s, w, h, r); const D = from ? from.slice() : likeArr(s, s.length), e = 2 * r + 2;
  for (const b of L) { const x0 = Math.max(0, b.x0 - e), y0 = Math.max(0, b.y0 - e), t = { x0, y0, w: Math.min(w, b.x0 + b.w + e) - x0, h: Math.min(h, b.y0 + b.h + e) - y0 }, T = blur(cutTile(s, w, t), t.w, t.h, r); for (let y = 0; y < b.h; y++) { const o = ((b.y0 - y0 + y) * t.w + b.x0 - x0) * 4; D.set(T.subarray(o, o + b.w * 4), ((b.y0 + y) * w + b.x0) * 4); } }
  return D;
}
function blemishData(src, C, w, h, F, M) {
  const n = w * h, cov = new Float32Array(n), con = new Float32Array(n), K = new Float32Array(n), SS = M.segSkin, ED = M.edgeD;
  if (M.face && !M.faceIn) { M.faceIn = faceInner(M.face, M.oval, w, h, F); M.faceNr = faceInner(M.faceSp || M.face, M.oval, w, h, F, .006, .62, .3); } const Zn = M.faceNr ? new Float32Array(n) : null; // Zn: 1 = da thoáng, 0 = sát chân mày / mắt / mũi / môi → chỉ nhận nốt thật rõ
  // mặt nào AI tách da bị hụt (mặt nhỏ, ngược sáng, tranh vẽ) thì tin vào khung khuôn mặt, không để sót cả mặt
  const sum = new Float64Array(256), cnt = new Float64Array(256), FI = M.faceI; if (SS && FI) for (let j = 0; j < n; j++) if (FI[j] && M.face[j] > .8) { sum[FI[j]] += SS[j]; cnt[FI[j]]++; }
  for (let j = 0; j < n; j++) { if (Zn) { Zn[j] = M.oval[j] > .02 ? M.faceIn[j] : 1; if (M.nwall && M.nwall[j] > .35) Zn[j] = .2; } K[j] = M.oval && M.oval[j] > .02 ? M.faceNr[j] * (SS && !(FI && FI[j] && sum[FI[j]] < cnt[FI[j]] * .6) ? clamp((SS[j] + (ED ? ED[j] : 0)) * 1.6, 0, 1) : 1) : M.skin[j] + (ED ? ED[j] * (1 - (M.oval ? M.oval[j] : 0)) : 0); } // dò mụn theo vùng da gốc: viền đã thu gọn làm khuyên tai, mép tai trông như vết đen trên da
  const nbO = o => M.nosB?.map(b => [b[0] - o.x0, b[1] - o.y0, b[2], b[3]]);
  const cutO = (a, o) => { const t = new Float32Array(o.w * o.h); for (let y = 0; y < o.h; y++) t.set(a.subarray((o.y0 + y) * w + o.x0, (o.y0 + y) * w + o.x0 + o.w), y * o.w); return t; };
  // chỉ quét quanh chỗ có da (ảnh lớn mà người nhỏ thì nhanh gấp nhiều lần); ô bắt đầu đúng bội số q để lưới thu nhỏ trùng với khi quét cả ảnh
  for (const o of areas(K, .3, w, h, F, Math.round(F * .3) + 8, Math.max(1, Math.floor(F / 340)))) { if (o.w === w && o.h === h) { findSpots(src.data, w, h, F, K, M.naso, cov, con, M.oval, Zn, false, M.nosB); break; }
    const c = new Float32Array(o.w * o.h), e = new Float32Array(o.w * o.h); findSpots(cutTile(src.data, w, o), o.w, o.h, F, cutO(K, o), M.naso && cutO(M.naso, o), c, e, M.oval && cutO(M.oval, o), Zn && cutO(Zn, o), false, nbO(o));
    for (let y = 0; y < o.h; y++) { cov.set(c.subarray(y * o.w, (y + 1) * o.w), (o.y0 + y) * w + o.x0); con.set(e.subarray(y * o.w, (y + 1) * o.w), (o.y0 + y) * w + o.x0); } }
  for (const o of C.odd || []) {
    const cut = a => { const t = new Float32Array(o.w * o.h); for (let y = 0; y < o.h; y++) t.set(a.subarray((o.y0 + y) * w + o.x0, (o.y0 + y) * w + o.x0 + o.w), y * o.w); return t; }, c2 = new Float32Array(o.w * o.h), n2 = new Float32Array(o.w * o.h);
    findSpots(cutTile(src.data, w, o), o.w, o.h, o.F, cut(K), M.naso && cut(M.naso), c2, n2, M.oval && cut(M.oval), Zn && cut(Zn), false, nbO(o));
    for (let y = 0, k = 0; y < o.h; y++) for (let x = 0; x < o.w; x++, k++) if (oddW(o, x, y) > .5) { const j = (o.y0 + y) * w + o.x0 + x; cov[j] = c2[k]; con[j] = n2[k]; }
  }
  // lượt 2: nốt to (mụn bọc, cục đỏ, sẹo thâm) chỉ tìm trên khuôn mặt, ở tỉ lệ thô gấp đôi
  if (M.oval) for (const g of M.heads || []) { const bf = g[2], e = bf * .85, x0 = Math.max(0, Math.floor(g[0] - e)), y0 = Math.max(0, Math.floor(g[1] - e)), o = { x0, y0, w: Math.min(w, Math.ceil(g[0] + e)) - x0, h: Math.min(h, Math.ceil(g[1] + e)) - y0 }; if (o.w < 24 || o.h < 24 || bf < 60) continue;
    const c = new Float32Array(o.w * o.h), d = new Float32Array(o.w * o.h), Ko = cutO(K, o), Oo = cutO(M.oval, o); for (let j = 0; j < Ko.length; j++) Ko[j] *= Oo[j]; findSpots(cutTile(src.data, w, o), o.w, o.h, bf * 2.1, Ko, M.naso && cutO(M.naso, o), c, d, Oo, Zn && cutO(Zn, o), true, nbO(o));
    for (let y = 0, k = 0; y < o.h; y++) for (let x = 0; x < o.w; x++, k++) if (c[k] > 0) { const j = (o.y0 + y) * w + o.x0 + x; cov[j] = Math.max(cov[j], c[k]); if (con[j] >= 0 && (d[k] < 0 || d[k] > con[j])) con[j] = d[k]; } } // một trong hai lượt nói là nốt ruồi thì giữ
  // chỉ vá trong khung bao từng cụm nốt
  const box = areas(cov, 0, w, h, F, Math.round(F * .12) + 8, 1); if (!box.length) return { cov, con, heal: src.data, box };
  const H = likeArr(src.data, src.data.length); for (const bo of box) { const q = healCore(cutTile(src.data, w, bo), bo.w, bo.h, cutO(cov, bo), F, null, cutO(K, bo)); for (let y = 0; y < bo.h; y++) H.set(q.subarray(y * bo.w * 4, (y + 1) * bo.w * 4), ((bo.y0 + y) * w + bo.x0) * 4); }
  for (const o of C.odd || []) { const q = healCore(cutTile(src.data, w, o), o.w, o.h, cutO(cov, o), o.F, null, cutO(K, o)); for (let y = 0, k = 0; y < o.h; y++) for (let x = 0; x < o.w; x++, k += 4) if (oddW(o, x, y) > .5) { const i = ((o.y0 + y) * w + o.x0 + x) * 4; H[i] = q[k]; H[i + 1] = q[k + 1]; H[i + 2] = q[k + 2]; } }
  return { cov, con, heal: H, box };
}
// Dò đốm trên ảnh thu về cỡ mặt ~340–680 điểm ảnh (đủ thấy mụn cám, nhanh với ảnh lớn)
function findSpots(s, w, h, F, K0, naso, cov, con, oval, zone, big, nb) {
  const q = Math.max(1, Math.floor(F / 340)), W = Math.floor(w / q), H = Math.floor(h / q), f = F / q, n = W * H; if (W < 12 || H < 12) return;
  const L = new Float32Array(n), R = new Float32Array(n), K = new Float32Array(n), N = naso ? new Float32Array(n) : null, Fa = oval ? new Float32Array(n) : null, iq = 1 / (q * q);
  let any = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0, b = 0, k = 0, z = 0; for (let v = 0; v < q; v++) { let j = (y * q + v) * w + x * q; for (let u = 0; u < q; u++, j++) { const i = j * 4, r = s[i], g = s[i + 1], bb = s[i + 2]; a += .299 * r + .587 * g + .114 * bb; b += r - (g + bb) / 2; k += K0[j]; if (N) z += naso[j]; } } const j = y * W + x; L[j] = a * iq; R[j] = b * iq; K[j] = k * iq; if (N) N[j] = z * iq; if (Fa) Fa[j] = oval[Math.min(h - 1, y * q + (q >> 1)) * w + Math.min(w - 1, x * q + (q >> 1))]; if (K[j] > .5) any++; }
  if (any < 30) return;
  // nền da sạch: trung bình có trọng số chỉ trên da; vòng 2 bỏ chính các đốm ra khỏi nền
  const r1 = Math.max(2, Math.round(f * .014)), rs = Math.max(0, Math.round(f * .003)), wt = new Float32Array(n), S = new Float32Array(n), LB = new Float32Array(n), RB = new Float32Array(n);
  const bl = a => soft2(a, W, H, r1), Ls = rs ? blur1(L, W, H, rs) : L, Rs = rs ? blur1(R, W, H, rs) : R; let tex = null, tm = 0;
  for (let it = 0; it < 3; it++) {
    for (let j = 0; j < n; j++) wt[j] = K[j] > .3 ? K[j] * (it && S[j] > 4 + tm ? .04 : 1) + 1e-5 : 1e-5;
    const a = new Float32Array(n), b = new Float32Array(n); for (let j = 0; j < n; j++) { a[j] = L[j] * wt[j]; b[j] = R[j] * wt[j]; }
    const W0 = bl(wt), A = bl(a), B = bl(b); let sm = 0, sn = 0;
    for (let j = 0; j < n; j++) { LB[j] = A[j] / W0[j]; RB[j] = B[j] / W0[j]; S[j] = Math.max(0, LB[j] - Ls[j]) + .9 * Math.max(0, Rs[j] - RB[j]); if (K[j] > .8) { sm += Math.min(S[j], 12); sn++; } }
    tm = sm / Math.max(1, sn);
  }
  { const a = new Float32Array(n), rt = Math.max(4, Math.round(f * .08)); for (let j = 0; j < n; j++) a[j] = Math.min(S[j], 14) * (K[j] > .5 ? 1 : 0); const c = new Float32Array(n); for (let j = 0; j < n; j++) c[j] = K[j] > .5 ? 1 : 0; const x = blur1(a, W, H, rt), y = blur1(c, W, H, rt); tex = x; for (let j = 0; j < n; j++) tex[j] = x[j] / (y[j] + .02); }
  // sợi tóc vắt ngang da: đường mảnh, bỏ qua
  const rgba = new Float32Array(n * 4); for (let j = 0, i = 0; j < n; j++, i += 4) rgba[i] = rgba[i + 1] = rgba[i + 2] = L[j]; const HM = hairMask(rgba, W, H, f, K);
  const cand = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const j = y * W + x, v = S[j]; if (K[j] < .6 || v < 2.2 * clamp(LB[j] / 150, .4, 1) || v < tex[j] * (zone && zone[Math.min(h - 1, y * q) * w + Math.min(w - 1, x * q)] < .5 ? 1.15 : 1.7)) continue; if (v >= S[j - 1] && v > S[j + 1] && v >= S[j - W] && v > S[j + W] && v >= S[j - W - 1] && v > S[j + W + 1] && v >= S[j - W + 1] && v > S[j + W - 1]) cand.push(j); }
  cand.sort((a, b) => S[b] - S[a]); const lab = new Uint8Array(n), C1 = new Float32Array(n), C2 = new Float32Array(n), rm = Math.max(2, f * .045), kept = [];
  for (const j0 of cand) {
    if (lab[j0]) continue; const pk = S[j0], cut = Math.max(pk * .46, Math.min(tex[j0] * 1.15, pk * .62)), px = [j0], x0 = j0 % W, y0 = j0 / W | 0; lab[j0] = 2; let over = 0;
    for (let k = 0; k < px.length; k++) { const j = px[k], x = j % W, y = j / W | 0; for (const u of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W]) { if (u < 0 || u >= n || lab[u] || S[u] < cut) continue; if (Math.hypot(u % W - x0, (u / W | 0) - y0) > rm) { over++; continue; } lab[u] = 2; px.push(u); } }
    let mx = 0, my = 0, sw = 0, hs = 0, kmin = 1, lmin = 1e9, nz = 0; for (const j of px) { const x = j % W, y = j / W | 0, v = S[j]; mx += x * v; my += y * v; sw += v; hs += HM[j]; kmin = Math.min(kmin, K[j]); lmin = Math.min(lmin, L[j]); if (N) nz = Math.max(nz, N[j]); } mx /= sw; my /= sw;
    let xx = .08, yy = .08, xy = 0; for (const j of px) { const x = j % W - mx, y = (j / W | 0) - my, v = S[j] / sw; xx += x * x * v; yy += y * y * v; xy += x * y * v; }
    const t = xx + yy, dd = Math.sqrt(Math.max(0, t * t / 4 - (xx * yy - xy * xy))), el = Math.sqrt((t / 2 + dd) / Math.max(.02, t / 2 - dd)), re = Math.sqrt(px.length / Math.PI);
    // vành quanh đốm phải là da sạch: nếu quanh nó cũng tối thì đó là nếp gấp, viền bóng, không phải nốt
    let ring = 0, rn = 0, rk = 0, sm = 0, br = 0; const RR = re * 1.35 + 1.5; for (let a = 0; a < 16; a++) { const x = Math.round(mx + Math.cos(a * Math.PI / 8) * RR * Math.max(1, Math.sqrt(el))), y = Math.round(my + Math.sin(a * Math.PI / 8) * RR * Math.max(1, Math.sqrt(el))); if (x < 0 || y < 0 || x >= W || y >= H) continue; const j = y * W + x; ring += Math.min(S[j], pk); rn++; if (K[j] < .4) rk++; if (S[j] > pk * .5) sm++; if (L[j] - LB[j] > Math.max(9, pk * .45)) br++; }
    ring /= Math.max(1, rn);
    // sợi tóc bị cắt khúc: vệt tối chạy tiếp về CẢ HAI phía đối nhau
    let line = false, l3 = false; { const at = (a, k) => { let m = 0; for (let e = -1; e <= 1; e++) { const t = (a + e * .5) * Math.PI / 8, x = Math.round(mx + Math.cos(t) * RR * k), y = Math.round(my + Math.sin(t) * RR * k); if (x < 0 || y < 0 || x >= W || y >= H) return 0; m = Math.max(m, S[y * W + x]); } return m; }; for (let a = 0; a < 8 && !line; a++) { const c = pk * .41; line = at(a, 1.15) > c && at(a + 8, 1.15) > c && at(a, 1.9) > c * .8 && at(a + 8, 1.9) > c * .8; }
      // đầu / đuôi sợi tóc: từ đốm có vệt liền mạch chạy dài về một phía
      const N1 = Math.max(5, Math.round(f * .115)), c1 = pk * .30; for (let a = 0; a < 24 && !line; a++) { const t = a * Math.PI / 12, ux = Math.cos(t), uy = Math.sin(t); let hit = 0; for (let k = 0; k < N1; k++) { const d1 = re * 1.2 + 1 + k, tol = 1 + (k > N1 / 2 ? 1 : 0); let m = 0; for (let e = -tol; e <= tol; e++) { const x = Math.round(mx + ux * d1 - uy * e), y = Math.round(my + uy * d1 + ux * e); if (x >= 0 && y >= 0 && x < W && y < H) m = Math.max(m, S[y * W + x]); } if (m > c1) hit++; else if (k - hit > N1 * .12) break; } line = l3 = hit >= N1 * .98; } } if (l3 && zone && el < 1.45 && ring < pk * .3 && zone[Math.min(h - 1, (j0 / W | 0) * q + (q >> 1)) * w + Math.min(w - 1, (j0 % W) * q + (q >> 1))] < .5) line = false; /* nốt tròn nằm cạnh nếp mí, viền môi: vệt dài là của mí / môi, không phải sợi tóc */
    const u0 = ((j0 / W | 0) * q * w + (j0 % W) * q) * 4, c0 = s[u0], c1 = s[u0 + 1], c2 = s[u0 + 2], iso = ring < pk * .1 && el < 2.2 && !line, rnd = !line && el < 1.3 && ring < pk * .24 && pk > 24 * clamp(LB[j0] / 150, .5, 1), wine = iso && pk > 10 && c0 - c1 > 22 && c1 - c2 < .2 * (c0 - c1) && c1 - c2 > -.35 * (c0 - c1) && Rs[j0] / (Ls[j0] + 1) > 1.25 * RB[j0] / (LB[j0] + 1) + .02; // mụn bọc, cục đỏ tím: sẫm hơn da nhưng đỏ hẳn (nốt ruồi thì nâu)
    const red = wine ? .6 : (Rs[j0] - RB[j0]) * .9 / pk, elM = red > .45 && nz < .2 ? 4.5 : (nz > .25 ? 1.55 : 2.9) + (re < f * .008 ? .3 : 0), ok = !line && rn > 10 && re < f * (Fa && Fa[j0] < .5 ? .02 : .034) && br < 3 && /* cạnh vệt sáng mảnh = gọng kính, trang sức; đốm to trên tay = móng tay */ over < px.length * .25 && el < elM && ring < pk * .37 && sm <= 4 && rk <= (iso || rnd ? 8 : 2) && (kmin > .35 || iso && el < 1.6 || rnd) && (hs / px.length < .35 || el < 3.6 || red > .5);
    if (!ok) continue; const zx = zone ? zone[Math.min(h - 1, (j0 / W | 0) * q + (q >> 1)) * w + Math.min(w - 1, (j0 % W) * q + (q >> 1))] : 1, tight = zx < .5, wall = zx > .15 && zx < .25, sure = !line && el < 1.3 && pk > (wall ? 26 : 21) * clamp(LB[j0] / 150, .5, 1) && ring < pk * .24 && sm <= 2 && rk <= 8 && re < f * (big ? .0085 : .019); /* tròn đều, nổi rõ, quanh nó là da: chắc chắn là nốt, dù sát mắt / mũi / miệng */ if (wall && !sure && !(re < f * (big ? .0045 : .0095) && pk > 9 * clamp(LB[j0] / 150, .5, 1) || wine && pk > 26 && ring < pk * .06)) continue;
    if (big && !(sure && tight) && (pk < 11 * clamp(LB[j0] / 150, .5, 1) || red < .42 && lmin > LB[j0] * .72 || el > 1.9 || ring > pk * (red > .5 ? .34 : .24) || sm > 2 || nz > .3 || re < f * .008 || re > f * .02)) continue; // nốt to phải nổi rõ, gọn, quanh nó là da sạch: mảng nám, bóng má không tính
    if (tight && !sure && !(iso && pk > 6 * clamp(LB[j0] / 150, .5, 1) && sm < 2 && nz < .3 && re < f * .016) && (el > 2 || ring > pk * (red > .5 ? .37 : .25) || sm > (red > .5 ? 4 : 1) || rk > (iso ? 8 : 2) || red < .3 && !(iso && pk > 20 && el < 1.5) || pk < 5.5 * clamp(LB[j0] / 150, .5, 1) || nz > .25)) continue; // sát chân mày, mắt, cánh mũi, môi: chỉ nhận nốt đỏ, tròn, tách rời
    // đốm tối (không đỏ) dính liền một vật tối lớn = đầu lọn tóc, gọng kính, đuôi mắt → không phải mụn. Mụn / nốt ruồi thì vùng tối dừng ngay quanh nó
    if ((red < 0.35 || tight && red < .5) && lmin < LB[j0] * 0.8 || lmin < LB[j0] * .62 && !wine /* rất tối dù có ngả đỏ: gọng kính nằm cạnh bóng hồng của nó, sợi tóc nhuộm */) {
      const th = LB[j0] - (LB[j0] - lmin) * 0.65, far = Math.max(re * 2.6, f * .05), q = [j0], seen = new Set(q); let out = false;
      for (let k = 0; k < q.length && !out && k < 6000; k++) { const j = q[k], x = j % W, y = j / W | 0; if (Math.hypot(x - mx, y - my) > far) { out = true; break; } for (const u of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W]) if (u >= 0 && u < n && L[u] < th && !seen.has(u)) { seen.add(u); q.push(u); } }
      if (out) continue;
    }
    if (el > 2.1 && red < .45 && !wine && re > f * .013 && pk > 24 * clamp(LB[j0] / 150, .5, 1)) continue; // vệt dài, to mà sẫm hẳn: một đoạn gọng kính, dây, sợi tóc. Mụn to thì tròn
    const dark = lmin / (LB[j0] + 1), mole = !wine && dark < .57 && red < .2 && el < 1.8 && re < f * (big ? .02 : .03) && (big || re > f * .0058), /* nốt ruồi phải sẫm hẳn; chấm li ti (đầu đen) và vết thâm nâu thì xóa */ d = mole ? re * .21 + 1 : re * .5 + 1.3, /* vá rộng ra hết quầng mờ quanh nốt */ Rm = Math.ceil(d);
    if (mole) kept.push([mx, my, re]); else if (kept.some(k => Math.hypot(mx - k[0], my - k[1]) < k[2] * 1.5 + re)) continue; // mảnh rìa của nốt ruồi, lúm má được giữ lại: vá riêng nó thì mép lởm chởm
    if (dark < .84 && re > f * .005 && (dark < .45 || !(red > .5 && el < 1.6)) /* đỏ mà tối đen: lỗ mũi bị đèn rọi, không phải mụn đỏ */ && nb?.some(b => dark < b[3] && Math.hypot(mx * q - b[0], my * q - b[1]) < b[2])) continue;
    if (!mole && red < .2 && dark < .62 && re > f * .012) continue; // rất đen mà to: mắt / lỗ mũi của người đứng sát (AI không nhận ra mặt đó), không phải mụn
    for (const j of px) { const x = j % W, y = j / W | 0; for (let b = -Rm; b <= Rm; b++) for (let a = -Rm; a <= Rm; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const dq = Math.hypot(a, b); if (dq > d + .7) continue; const u = Y * W + X, c = clamp(d + .42 - dq, 0, 1) * (K[u] > .3 ? 1 : 0); if (c > C1[u]) C1[u] = c; if (pk / clamp(LB[j0] / 150, .5, 1.1) > Math.abs(C2[u])) C2[u] = pk / clamp(LB[j0] / 150, .5, 1.1) * (mole ? -1 : 1); } }
  }
  const cs = blur1(C1, W, H, 1); for (let j = 0; j < n; j++) C1[j] = Math.min(1, Math.max(C1[j], cs[j] * .72));
  if (q === 1) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { cov[y * w + x] = C1[y * W + x]; con[y * w + x] = C2[y * W + x]; } return; }
  const cn = Float32Array.from(C2); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const j = y * W + x; if (!cn[j]) for (const u of [j - 1, j + 1, j - W, j + W, j - W - 1, j - W + 1, j + W - 1, j + W + 1]) if (Math.abs(C2[u]) > Math.abs(cn[j])) cn[j] = C2[u]; }
  for (let y = 0; y < h; y++) { const fy = clamp((y + .5) / q - .5, 0, H - 1.001), cy = fy | 0, ty = fy - cy; for (let x = 0; x < w; x++) { const fx = clamp((x + .5) / q - .5, 0, W - 1.001), cx = fx | 0, k = cy * W + cx, a = C1[k], b = C1[k + 1], c = C1[k + W], d = C1[k + W + 1]; if (!(a || b || c || d)) continue; const tx = fx - cx, j = y * w + x; cov[j] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty; con[j] = cn[Math.min(H - 1, Math.round(fy)) * W + Math.min(W - 1, Math.round(fx))]; } }
}
// Sợi tóc / lông mày lòa xòa: đường mảnh TỐI hơn xung quanh (một chiều cong mạnh, chiều kia gần như phẳng) → mặt nạ tóc (nới rộng)
function hairMask(Sm, w, h, F, K) {
  const n = w * h, L = new Float32Array(n); for (let j = 0, i = 0; j < n; j++, i += 4) L[j] = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2];
  const out = new Float32Array(n); let G = null, gw = 0; if (K) { gw = (w >> 4) + 1; const gh = (h >> 4) + 1, g = new Uint8Array(gw * gh); for (let y = 0; y < h; y += 2) for (let x = 0, j = y * w; x < w; x += 2, j += 2) if (K[j] > 0) g[(y >> 4) * gw + (x >> 4)] = 1; const R = Math.ceil(F * .016 / 16) + 1; G = new Uint8Array(gw * gh); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (g[y * gw + x]) for (let b = Math.max(0, y - R); b <= Math.min(gh - 1, y + R); b++) for (let a = Math.max(0, x - R); a <= Math.min(gw - 1, x + R); a++) G[b * gw + a] = 1; } // dò mụn: chỉ cần biết tóc ở quanh vùng da
  for (const sc of [Math.max(1, Math.round(F * .002)), Math.max(2, Math.round(F * .005))]) {
    const Lb = sc > 1 ? blur1(L, w, h, sc >> 1) : L, d = sc;
    for (let y = d; y < h - d; y++) for (let x = d; x < w - d; x++) { if (G && !G[(y >> 4) * gw + (x >> 4)]) { x |= 15; continue; } const j = y * w + x, c = Lb[j];
      const xx = Lb[j + d] + Lb[j - d] - 2 * c, yy = Lb[j + d * w] + Lb[j - d * w] - 2 * c, xy = (Lb[j + d + d * w] + Lb[j - d - d * w] - Lb[j + d - d * w] - Lb[j - d + d * w]) / 4;
      const tr = xx + yy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - (xx * yy - xy * xy))), l1 = tr / 2 + disc, l2 = tr / 2 - disc;
      const v = l1 > 0 ? (l1 - Math.abs(l2) * 1.5) / 4 : 0; if (v > out[j]) out[j] = v; } // đường tối: l1 lớn dương, l2 ≈ 0
  }
  for (let j = 0; j < n; j++) out[j] = clamp(out[j] - .6, 0, 1);
  const g = blur1(out, w, h, clamp(Math.round(F * .008), 2, 24)); for (let j = 0; j < n; j++) out[j] = clamp(Math.max(out[j], g[j] * 4), 0, 1);
  return out;
}
// da mặt cách xa mắt / lỗ mũi / môi / lông mày một khoảng (~2,5% bề rộng mặt) → xóa mụn không đụng vào các chi tiết đó
function faceInner(Fm, Ov, w, h, F, rr = .025, lim = .16, sf = .12) { const n = Fm.length, hole = new Float32Array(n); for (let j = 0; j < n; j++) hole[j] = Ov ? Math.max(0, Ov[j] - Fm[j]) : 0; const b = blur1(hole, w, h, clamp(Math.round(F * rr), 2, 60)), o = new Float32Array(n); for (let j = 0; j < n; j++) o[j] = Fm[j] * clamp((lim - b[j]) / sf, 0, 1); return o; } // chỉ lùi xa các "lỗ" (mắt, mũi, môi), không lùi khỏi viền mặt
// Vá da kiểu thợ retouch: màu nền lấy từ da sạch xung quanh (bỏ qua chính nốt mụn),
// kết cấu (lỗ chân lông, vân da) chép từ vùng da sạch bên cạnh → chỗ vá vẫn có da thật, không bị nhòe.
export function healCore(s, w, h, ex, F, hair, skin) {
  const n = w * h, rn = clamp(Math.round(F * .0065), 2, 40), rt = clamp(Math.round(F * .011), 1, 30), d = clamp(Math.round(F * .03), 3, 90);
  const wt = new Float32Array(n), ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0, j = 0; j < n; i += 4, j++) { const q = (1 - ex[j]) * (hair ? 1 - hair[j] * .9 : 1) * (skin ? clamp(skin[j] * 1.4 - .3, 0, 1) : 1); wt[j] = q; /* màu nền chỉ lấy từ da sạch */ ch[0][j] = s[i] * q; ch[1][j] = s[i + 1] * q; ch[2][j] = s[i + 2] * q; }
  // màu nền quanh nốt là thứ rất mờ: tính trên lưới thu nhỏ rồi nội suy, kết quả như nhau mà nhẹ hơn nhiều lần
  const soft = r => { const q = Math.max(1, Math.floor(r / 5)); if (q === 1) { const L = [wt, ...ch].map(a => blur1(blur1(a, w, h, r), w, h, r)); return (c, x, y) => L[c][y * w + x]; }
    const gw = Math.ceil(w / q), gh = Math.ceil(h / q), rr = Math.max(1, Math.round(r / q)), L = [wt, ...ch].map(a => { const o = new Float32Array(gw * gh); for (let y = 0; y < gh; y++) { const y1 = Math.min(h, y * q + q); for (let x = 0; x < gw; x++) { const x1 = Math.min(w, x * q + q); let t = 0; for (let v = y * q; v < y1; v++) for (let u = x * q, j = v * w + u; u < x1; u++, j++) t += a[j]; o[y * gw + x] = t / ((y1 - y * q) * (x1 - x * q)); } } return blur1(blur1(o, gw, gh, rr), gw, gh, rr); });
    return (c, x, y) => { const X = clamp((x + .5) / q - .5, 0, gw - 1), Y = clamp((y + .5) / q - .5, 0, gh - 1), a = X | 0, b = Y | 0, a1 = Math.min(gw - 1, a + 1), b1 = Math.min(gh - 1, b + 1) * gw, b0 = b * gw, t = X - a, z = Y - b, o = L[c]; return (o[b0 + a] * (1 - t) + o[b0 + a1] * t) * (1 - z) + (o[b1 + a] * (1 - t) + o[b1 + a1] * t) * z; }; };
  const S1 = soft(rn), S2 = soft(rn * 3), S3 = soft(Math.max(1, Math.min(rn * 8, Math.min(w, h) >> 2)));
  const T = blur(s, w, h, rt), out = likeArr(s, s.length);
  // chọn chỗ lấy kết cấu theo từng ô (không đổi giữa các điểm ảnh liền nhau → không lộ đường nối)
  const cs = Math.max(4, d >> 1), gw = Math.ceil(w / cs), gh = Math.ceil(h / cs), OFF = [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d], [d * 3, 0], [-d * 3, 0], [0, d * 3], [0, -d * 3], [d * 2, d * 2], [-d * 2, -d * 2], [d * 2, -d * 2], [-d * 2, d * 2]], pick = new Int8Array(gw * gh).fill(-1), pic2 = new Int8Array(gw * gh).fill(-1); // hai nguồn da khác nhau cho mỗi ô, trộn lại thì không còn bản sao y hệt
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let need = 0; const x0 = gx * cs, y0 = gy * cs;
    for (let y = y0; y < Math.min(h, y0 + cs) && !need; y += 2) for (let x = x0; x < Math.min(w, x0 + cs); x += 2) if (ex[y * w + x] > .02) { need = 1; break; }
    if (!need) continue; let best = -1, bs = 1e9, b2k = -1, bs2 = 1e9;
    const rs = Math.imul(gx * 73856093 ^ gy * 19349663, 1274126177) >>> 0; for (let k = 0; k < 16; k++) { const [ox, oy] = OFF[k]; let bad = 0, cnt = 0, dirt = 0;
      for (let y = y0; y < y0 + cs; y += 2) for (let x = x0; x < x0 + cs; x += 2) { const X = x + ox, Y = y + oy; if (X < 0 || Y < 0 || X >= w || Y >= h) { bad += 9; cnt++; continue; } bad += ex[Y * w + X] * 4 + (hair ? hair[Y * w + X] * 6 : 0) + (skin ? (1 - skin[Y * w + X]) * 8 : 0); const u = (Y * w + X) * 4; dirt += Math.max(0, Math.abs(s[u + 1] - T[u + 1]) - 7); cnt++; } // không lấy kết cấu từ chỗ có tóc
      const b0 = bad / Math.max(1, cnt), sc = b0 + ((rs >>> k) & 3) * .035 + (k > 7 ? .03 : 0) + dirt / Math.max(1, cnt) * .3; if (b0 < .5) { if (sc < bs) { bs2 = bs; b2k = best; bs = sc; best = k; } else if (sc < bs2) { bs2 = sc; b2k = k; } } } // tránh chép nhầm sợi tóc, viền kính vào chỗ vá
    if (best >= 0) { pick[gy * gw + gx] = best; pic2[gy * gw + gx] = b2k; }
  }
  for (let y = 0, j = 0; y < h; y++) for (let x = 0; x < w; x++, j++) {
    const i = j * 4; if (ex[j] <= 0) { out[i] = s[i]; out[i + 1] = s[i + 1]; out[i + 2] = s[i + 2]; out[i + 3] = 255; continue; }
    // gần nốt lấy da sạch sát bên; càng ít da sạch thì càng dựa vào vùng rộng hơn (chuyển mềm, không giật màu)
    const e3 = .03 / Math.max(1e-4, S3(0, x, y)), d2 = S2(0, x, y) + .03, q2 = c => (S2(c + 1, x, y) + S3(c + 1, x, y) * e3) / d2, dn = S1(0, x, y) + .04; let r = (S1(1, x, y) + q2(0) * .04) / dn, g = (S1(2, x, y) + q2(1) * .04) / dn, b = (S1(3, x, y) + q2(2) * .04) / dn;
    // kết cấu: trộn mềm giữa 4 ô lân cận (song tuyến) → không lộ ô vuông
    const fx = x / cs - .5, fy = y / cs - .5, cx0 = Math.floor(fx), cy0 = Math.floor(fy), tx = fx - cx0, ty = fy - cy0; let tr = 0, tg = 0, tb = 0, tw = 0, t2 = 0;
    for (const [ddx, ddy, wq0] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
      const gx = Math.min(gw - 1, Math.max(0, cx0 + ddx)), gy = Math.min(gh - 1, Math.max(0, cy0 + ddy)); if (wq0 <= 0) continue;
      for (let e = 0; e < 2; e++) { const k = (e ? pic2 : pick)[gy * gw + gx], wq = wq0 * (e ? .62 : .78); if (k < 0) continue;
      const X = (gx * 5 + gy * 3 + e) % 2 ? Math.round((2 * gx + 1) * cs) - 1 - x + OFF[k][0] : x + OFF[k][0], Y = y + OFF[k][1]; /* ô cạnh nhau lấy da từ hướng khác nhau, xen kẽ soi gương: lỗ chân lông không lặp thành cặp */ if (X < 0 || Y < 0 || X >= w || Y >= h || ex[Y * w + X] > .3) continue; const q = (Y * w + X) * 4; const c0 = (s[q + 1] - T[q + 1]), cf = Math.abs(c0) > 14 ? 14 / Math.abs(c0) : 1; tr += (s[q] - T[q]) * wq * cf; tg += c0 * wq * cf; tb += (s[q + 2] - T[q + 2]) * wq * cf; tw += wq; t2 += wq * wq; } }
    if (tw > 0) { const z = Math.sqrt(t2); r += tr / z; g += tg / z; b += tb / z; } else { r += (s[i] - T[i]) * .35; g += (s[i + 1] - T[i + 1]) * .35; b += (s[i + 2] - T[i + 2]) * .35; }
    out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
  }
  return out;
}
// Vá một vùng (mặt nạ 0/1) — dùng cho nút "AI xóa mụn cao cấp": trả về ảnh đã vá, kênh alpha = mặt nạ làm mềm
export function healPatch(img, mask, F) {
  const w = img.width, h = img.height, n = w * h, m = new Float32Array(n); for (let j = 0; j < n; j++) m[j] = mask[j] ? 1 : 0;
  const soft = blur1(m, w, h, Math.max(1, Math.round(F * .003))), ex = new Float32Array(n); for (let j = 0; j < n; j++) ex[j] = Math.min(1, Math.max(m[j], soft[j] * 1.6));
  const hair = hairMask(blur(img.data, w, h, Math.max(1, Math.round(F * .004))), w, h, F); for (let j = 0; j < n; j++) ex[j] *= 1 - hair[j];
  const H = healCore(img.data, w, h, ex, F, hair), out = new ImageData(w, h);
  for (let j = 0; j < n; j++) { const i = j * 4; out.data[i] = H[i]; out.data[i + 1] = H[i + 1]; out.data[i + 2] = H[i + 2]; out.data[i + 3] = Math.round(ex[j] * 255); }
  return out;
}

// ---------- Bảng màu 3D (toàn bộ chỉnh màu toàn ảnh) ----------
function curveLUT(pts) {
  // nội suy đơn điệu (Fritsch–Carlson) qua các điểm của đường cong
  const P = [...pts].sort((a, b) => a[0] - b[0]), n = P.length, L = new Float32Array(256);
  if (n < 2) { for (let i = 0; i < 256; i++) L[i] = i; return L; }
  const dx = [], dy = [], m = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = Math.max(1e-6, P[i + 1][0] - P[i][0]); dy[i] = (P[i + 1][1] - P[i][1]) / dx[i]; }
  m[0] = dy[0]; m[n - 1] = dy[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = dy[i - 1] * dy[i] <= 0 ? 0 : 3 * (dx[i - 1] + dx[i]) / ((2 * dx[i] + dx[i - 1]) / dy[i - 1] + (dx[i] + 2 * dx[i - 1]) / dy[i]);
  for (let x = 0; x < 256; x++) {
    if (x <= P[0][0]) { L[x] = P[0][1]; continue; } if (x >= P[n - 1][0]) { L[x] = P[n - 1][1]; continue; }
    let k = 0; while (x > P[k + 1][0]) k++;
    const h = dx[k], t = (x - P[k][0]) / h, t2 = t * t, t3 = t2 * t;
    L[x] = (2 * t3 - 3 * t2 + 1) * P[k][1] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * P[k + 1][1] + (t3 - t2) * h * m[k + 1];
  }
  return L;
}
const isIdent = pts => pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 255 && pts[1][1] === 255;
const lerpL = (L, v) => { v = clamp(v, 0, 1) * 255; const i = Math.min(254, v | 0), f = v - i; return (L[i] * (1 - f) + L[i + 1] * f) / 255; };
function rgb2hsl(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; if (mx === mn) return [0, 0, l]; const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, s, l]; }
function hsl2rgb(h, s, l) { if (s <= 0) return [l, l, l]; h = ((h % 360) + 360) % 360 / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; }
const hueRGB = h => { const c = hsl2rgb(h, 1, .5); return [c[0] - .5, c[1] - .5, c[2] - .5]; };

// Bộ "phong cách máy ảnh & phim" dựng sẵn (tự pha, không phải LUT của hãng nào)
export const LOOKS = [
  { id: 'de-classic', g: 'cam', name: 'Cổ điển Đức', desc: 'Đen sâu, màu trầm ấm, tương phản đậm', con: .22, sat: -.08, warm: .03, toe: .05, sh: [.0, .0, .01], reds: .12 },
  { id: 'de-mono', g: 'bw', name: 'Đơn sắc Đức', desc: 'Đen trắng tương phản cao, đen sâu', mono: [.35, .5, .15], con: .3, toe: .05 },
  { id: 'jp-chrome', g: 'cam', name: 'Chrome dịu', desc: 'Màu dịu, trời xanh trầm, tương phản mềm', con: .08, sat: -.22, blueDark: .12, fade: .02 },
  { id: 'jp-slide', g: 'film', name: 'Phim dương bản', desc: 'Màu rực, xanh lá và lam đậm', con: .16, sat: .25, warm: -.03, greens: .1 },
  { id: 'jp-portrait', g: 'film', name: 'Âm bản chân dung', desc: 'Da mịn hồng ấm, tương phản thấp', con: -.1, sat: -.05, warm: .05, fade: .04, hi: [.03, .015, -.01] },
  { id: 'gold', g: 'film', name: 'Phim vàng ấm', desc: 'Vàng ấm hoài niệm, hơi bạc màu', con: .05, sat: .05, warm: .12, fade: .06, hi: [.04, .02, -.04] },
  { id: 'cream', g: 'cam', name: 'Chân dung kem', desc: 'Pastel nhẹ, da kem mịn', con: -.15, sat: -.1, fade: .03, hi: [.03, .01, -.01], sh: [0, .01, .02] },
  { id: 'teal', g: 'cine', name: 'Điện ảnh xanh–cam', desc: 'Bóng tối xanh ngọc, vùng sáng cam', con: .12, sat: .02, sh: [-.04, .02, .05], hi: [.05, .015, -.04] },
  { id: 'nordic', g: 'cine', name: 'Bắc Âu lạnh', desc: 'Lạnh, nhạt màu, mờ sương', con: -.05, sat: -.25, warm: -.08, fade: .07 },
  { id: 'kr-pastel', g: 'cam', name: 'Pastel Hàn', desc: 'Sáng trong, hồng nhẹ, tương phản thấp', con: -.12, sat: -.05, lift: .05, hi: [.02, .0, .02], warm: -.02 },
  { id: 'hk', g: 'cine', name: 'Phim Hồng Kông', desc: 'Bóng tối xanh lục, vùng sáng vàng ấm', con: .1, sat: .1, sh: [-.02, .04, .0], hi: [.04, .02, -.03] },
  { id: 'matte', g: 'film', name: 'Matte nâu', desc: 'Bạc màu, bóng tối nâu ấm', con: -.05, sat: -.12, fade: .1, sh: [.03, .01, -.02] },
  { id: 'bw-soft', g: 'bw', name: 'Đen trắng mềm', desc: 'Đen trắng dịu, xám mịn', mono: [.3, .55, .15], con: -.05, fade: .05 },
  // —— Phong cách màu máy ảnh (tự pha theo đặc trưng từng trường phái, không phải LUT chính hãng) ——
  { id: 'cam-jp-std', g: 'cam', name: 'Máy Nhật · Chuẩn', desc: 'Màu chân thực, da sáng hồng, tương phản vừa', con: .08, sat: .06, skin: .12 },
  { id: 'cam-jp-vivid', g: 'cam', name: 'Máy Nhật · Rực rỡ', desc: 'Màu đậm, trời xanh sâu, lá xanh tươi', con: .14, sat: .28, greens: .08, blueDark: .05 },
  { id: 'cam-jp-portrait', g: 'cam', name: 'Máy Nhật · Chân dung', desc: 'Da mịn hồng ấm, tương phản mềm', con: -.04, sat: -.04, skin: .22, warm: .02, hi: [.015, .008, 0] },
  { id: 'cam-jp-land', g: 'cam', name: 'Máy Nhật · Phong cảnh', desc: 'Xanh lá và xanh dương rực, nét sâu', con: .12, sat: .2, greens: .14, blueDark: .1, gHue: -.05 },
  { id: 'cam-jp-neutral', g: 'cam', name: 'Máy Nhật · Trung tính', desc: 'Màu dịu, tương phản thấp — hợp hậu kỳ', con: -.1, sat: -.12 },
  { id: 'cam-jp-nostalgic', g: 'cam', name: 'Máy Nhật · Hoài niệm', desc: 'Ấm vàng, bóng tối nâu, hơi bạc màu', con: .06, sat: -.1, warm: .06, sh: [.03, .015, -.01], fade: .03, gHue: .1 },
  { id: 'cam-jp-chromeblue', g: 'cam', name: 'Máy Nhật · Chrome xanh', desc: 'Trời xanh đậm sâu, màu dịu, tương phản cứng', con: .16, sat: -.12, blueDark: .22, toe: .03 },
  { id: 'cam-jp-eterna', g: 'cam', name: 'Máy Nhật · Phim điện ảnh', desc: 'Màu nhạt kiểu phim chiếu rạp, bóng tối xanh nhẹ', con: -.08, sat: -.3, sh: [-.01, .01, .02], sho: .3 },
  { id: 'cam-jp-acros', g: 'bw', name: 'Máy Nhật · Đen trắng sắc nét', desc: 'Đen trắng mịn, chi tiết, đen sâu', mono: [.28, .6, .12], con: .2, toe: .04 },
  { id: 'cam-se-natural', g: 'cam', name: 'Máy Thụy Điển · Tự nhiên', desc: 'Chuyển sắc mượt, da trung thực, vùng sáng mềm', con: .04, sat: .02, sho: .35, skin: .08 },
  { id: 'cam-de-deep', g: 'cam', name: 'Máy Đức · Tương phản sâu', desc: 'Đen sâu, màu đậm đà, khối 3D', con: .26, sat: .04, toe: .06, reds: .08 },
  { id: 'cam-us-cine', g: 'cam', name: 'Máy điện ảnh · Rec709', desc: 'Màu điện ảnh chuẩn, vùng sáng cuộn mềm', con: .1, sat: .04, sho: .45 },
  // —— Phim màu ——
  { id: 'film-neg160', g: 'film', name: 'Âm bản 160 · Da mịn', desc: 'Phim chân dung: da hồng mịn, tương phản thấp', con: -.12, sat: -.08, skin: .18, warm: .02, sho: .4, lift: .02 },
  { id: 'film-neg400', g: 'film', name: 'Âm bản 400 · Ấm hạt', desc: 'Ấm, da đẹp, bóng tối hơi xanh', con: -.04, sat: .02, skin: .14, warm: .04, sh: [-.01, .01, .02], sho: .35 },
  { id: 'film-neg800', g: 'film', name: 'Âm bản 800 · Đêm ấm', desc: 'Ấm vàng, tương phản cao, đèn đêm đẹp', con: .1, sat: .08, warm: .07, sh: [.0, .01, .03], toe: .03 },
  { id: 'film-cons200', g: 'film', name: 'Phim phổ thông 200 · Vàng', desc: 'Vàng ấm, trời nhạt, hoài niệm', con: .08, sat: .04, warm: .08, gHue: .12, hi: [.03, .02, -.03] },
  { id: 'film-cons400', g: 'film', name: 'Phim phổ thông 400 · Lá xanh', desc: 'Lá xanh lục, bóng tối xanh, màu tươi', con: .1, sat: .1, tint: .03, gHue: -.08, sh: [-.02, .02, .01] },
  { id: 'film-slide50', g: 'film', name: 'Dương bản 50 · Rực', desc: 'Màu cực đậm, tương phản cao, lá và trời rực', con: .22, sat: .38, greens: .12, blueDark: .08, toe: .04 },
  { id: 'film-slide100', g: 'film', name: 'Dương bản 100 · Trung thực', desc: 'Sạch, trung thực, đen sâu', con: .16, sat: .14, toe: .03 },
  { id: 'film-cross', g: 'film', name: 'Xử lý chéo (Cross)', desc: 'Lệch màu vàng–xanh, tương phản gắt', con: .2, sat: .2, rgbG: [.95, .92, 1.15], hi: [.02, .03, -.04] },
  { id: 'film-instant', g: 'film', name: 'Phim chụp lấy liền', desc: 'Nhạt màu, ngả xanh, vùng sáng kem', con: -.1, sat: -.18, fade: .07, sh: [-.01, .02, .03], hi: [.03, .02, -.01] },
  { id: 'film-expired', g: 'film', name: 'Phim hết hạn · Hồng', desc: 'Ngả hồng tím, bạc màu, mộng mơ', con: -.06, sat: -.1, fade: .06, rgbG: [.94, 1.04, .97], hi: [.03, 0, .02] },
  { id: 'film-travel', g: 'film', name: 'Phim du lịch 400 · Sáng trong', desc: 'Sáng, trong, màu tươi nhẹ', con: .02, sat: .1, lift: .03, sho: .3, skin: .08 },
  { id: 'film-90s', g: 'film', name: 'Ảnh thập niên 90', desc: 'Ấm, hơi đỏ, đen bạc, góc mềm', con: .06, sat: .06, warm: .05, reds: .1, fade: .05 },
  // —— Đen trắng ——
  { id: 'bw-400', g: 'bw', name: 'Đen trắng 400 · Cổ điển', desc: 'Xám giàu, tương phản vừa', mono: [.3, .59, .11], con: .14, toe: .03 },
  { id: 'bw-3200', g: 'bw', name: 'Đen trắng 3200 · Gắt', desc: 'Tương phản rất cao, đen đặc', mono: [.33, .55, .12], con: .38, toe: .08, crush: .03 },
  { id: 'bw-100', g: 'bw', name: 'Đen trắng 100 · Mịn', desc: 'Mịn màng, chuyển xám mượt', mono: [.25, .62, .13], con: .06, sho: .3 },
  { id: 'bw-red', g: 'bw', name: 'Đen trắng kính lọc đỏ', desc: 'Trời tối đậm, da sáng, kịch tính', mono: [.75, .25, 0], con: .24 },
  { id: 'bw-ir', g: 'bw', name: 'Đen trắng hồng ngoại', desc: 'Lá cây trắng sáng, trời đen', mono: [.2, 1.05, -.25], con: .25, sho: .2 },
  { id: 'bw-sepia', g: 'bw', name: 'Nâu đỏ cổ (Sepia)', desc: 'Đơn sắc nâu ấm', mono: [.3, .59, .11], con: .08, sh: [.05, .02, -.03], hi: [.04, .02, -.03] },
  { id: 'bw-selenium', g: 'bw', name: 'Đen trắng lạnh (Selenium)', desc: 'Đơn sắc ngả lạnh tím', mono: [.3, .59, .11], con: .12, sh: [-.01, -.005, .03] },
  // —— Điện ảnh ——
  { id: 'cine-500t', g: 'cine', name: 'Phim điện ảnh 500T · Đèn đêm', desc: 'Bóng tối xanh lạnh, đèn vàng ấm, quầng sáng', con: .08, sat: -.04, sh: [-.03, .0, .05], hi: [.05, .02, -.03], sho: .4 },
  { id: 'cine-250d', g: 'cine', name: 'Phim điện ảnh 250D · Ban ngày', desc: 'Màu tự nhiên kiểu phim nhựa, vùng sáng mềm', con: .04, sat: -.06, skin: .1, sho: .45, toe: .02 },
  { id: 'cine-bleach', g: 'cine', name: 'Bleach bypass', desc: 'Bạc màu, tương phản gắt, lạnh lùng', con: .3, sat: -.45, toe: .04 },
  { id: 'cine-to', g: 'cine', name: 'Xanh ngọc – Cam đậm', desc: 'Da cam ấm, nền xanh ngọc mạnh', con: .14, sat: .06, sh: [-.06, .03, .07], hi: [.07, .02, -.05], skin: .1 },
  { id: 'cine-noir', g: 'cine', name: 'Noir xanh đêm', desc: 'Tối, lạnh, tương phản cao', con: .22, sat: -.3, warm: -.06, sh: [-.02, 0, .04], crush: .02 },
  { id: 'cine-70s', g: 'cine', name: 'Phim thập niên 70', desc: 'Vàng nâu, bạc màu, hạt ấm', con: -.02, sat: -.06, warm: .1, gHue: .15, fade: .06, sh: [.03, .02, 0] },
  { id: 'cine-desert', g: 'cine', name: 'Sa mạc vàng cam', desc: 'Cam vàng nóng, trời nhạt', con: .12, sat: .04, warm: .12, hi: [.05, .03, -.04] },
  { id: 'cine-cold', g: 'cine', name: 'Lạnh xanh hiện đại', desc: 'Xanh lạnh sạch, da trung tính', con: .1, sat: -.1, warm: -.07, skin: .1, sh: [-.01, .01, .03] }
];
const kCache = new Map();
function conK(con) { let k = kCache.get(con); if (k) return k; k = Math.sqrt(3 * con) || .01; for (let i = 0; i < 12; i++) { const t = Math.tanh(k), f = k / t - 1 - con, d = 1 / t - k * (1 - t * t) / (t * t); k -= f / d; } kCache.set(con, k); return k; } // độ dốc ở giữa đúng bằng 1 + con
function applyLook(L, r, g, b, nw = true) {
  if (L.rgbG) { r = Math.max(0, r) ** L.rgbG[0]; g = Math.max(0, g) ** L.rgbG[1]; b = Math.max(0, b) ** L.rgbG[2]; } // xử lý chéo / lệch kênh kiểu phim
  if (L.tint) { g += L.tint * .5; r -= L.tint * .25; b -= L.tint * .25; }
  if (L.warm) { r += L.warm * .5; b -= L.warm * .5; }
  if (L.gHue) { const e = Math.max(0, g - Math.max(r, b)); r += e * Math.max(0, L.gHue); b += e * Math.max(0, -L.gHue); g -= e * Math.abs(L.gHue) * .3; } // lá xanh ngả vàng (+) / ngả lam (−)
  if (L.skin) { const e = Math.max(0, Math.min(r - g, g - b)); r += e * L.skin * .5; g += e * L.skin * .15; } // da cam ấm, hồng hào
  let y = .299 * r + .587 * g + .114 * b;
  if (L.reds) { const e = Math.max(0, r - Math.max(g, b)); r += e * L.reds; }
  if (L.greens) { const e = Math.max(0, g - Math.max(r, b)); g += e * L.greens; }
  if (L.blueDark) { const e = Math.max(0, b - Math.max(r, g)); r -= e * L.blueDark; g -= e * L.blueDark; b -= e * L.blueDark * .5; }
  if (L.sat) { y = .299 * r + .587 * g + .114 * b; const s = 1 + L.sat; r = y + (r - y) * s; g = y + (g - y) * s; b = y + (b - y) * s; }
  if (L.mono) { y = L.mono[0] * r + L.mono[1] * g + L.mono[2] * b; r = g = b = y; }
  // tương phản theo đường cong chữ S (như phim, máy ảnh): dốc ở giữa, mềm hai đầu → vùng tối không bết đen, vùng sáng không cháy
  const K = nw && L.con > 0 ? conK(L.con) : 0, S = v => { v = clamp(v, 0, 1); let c = K ? .5 + .5 * Math.tanh(K * (2 * v - 1)) / Math.tanh(K) : .5 + (v - .5) * (1 + (L.con || 0)); if (L.toe) c -= nw ? 5 * L.toe * v * (1 - v) ** 4 : L.toe * (1 - v) ** 4; if (L.sho) { const k = clamp((c - .62) / .38, 0, 1); c -= L.sho * k * k * (c - .62); } if (L.crush) c = nw ? c * c * (1 + L.crush) / (c + L.crush + 1e-6) : Math.max(0, (c - L.crush) / (1 - L.crush)); return c; };
  r = S(r); g = S(g); b = S(b);
  y = .299 * r + .587 * g + .114 * b;
  if (L.sh) { const w = (1 - y) ** 2, q = (v, a) => v + a * w * (nw && a < 0 ? Math.min(1, v / .15) : 1); r = q(r, L.sh[0]); g = q(g, L.sh[1]); b = q(b, L.sh[2]); }
  if (L.hi) { const w = y * y; r += L.hi[0] * w; g += L.hi[1] * w; b += L.hi[2] * w; }
  const f = (L.fade || 0) + (L.lift || 0);
  if (f) { r = f + r * (1 - f); g = f + g * (1 - f); b = f + b * (1 - f); }
  return [r, g, b];
}

// Đọc tệp LUT .cube (định dạng chuẩn của Photoshop, Premiere, DaVinci, các hãng máy ảnh)
export function parseCube(text, name) {
  let size = 0, dmin = [0, 0, 0], dmax = [1, 1, 1], title = name; const vals = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line[0] === '#') continue;
    const t = line.split(/\s+/);
    if (/^TITLE/i.test(t[0])) { title = line.replace(/^TITLE\s*/i, '').replace(/"/g, '') || name; continue; }
    if (/^LUT_3D_SIZE/i.test(t[0])) { size = +t[1]; continue; }
    if (/^LUT_1D_SIZE/i.test(t[0])) throw new Error('Chỉ hỗ trợ LUT 3D');
    if (/^DOMAIN_MIN/i.test(t[0])) { dmin = t.slice(1, 4).map(Number); continue; }
    if (/^DOMAIN_MAX/i.test(t[0])) { dmax = t.slice(1, 4).map(Number); continue; }
    if (/^[-+.\d]/.test(t[0]) && t.length >= 3) vals.push(+t[0], +t[1], +t[2]);
  }
  if (!size || vals.length !== size ** 3 * 3) throw new Error('Tệp .cube không hợp lệ');
  return { name: title, size, dmin, dmax, data: Float32Array.from(vals) };
}
function sampleCube(c, r, g, b) {
  const N = c.size, d = c.data, f = (v, k) => clamp((v - c.dmin[k]) / (c.dmax[k] - c.dmin[k]), 0, 1) * (N - 1);
  const x = f(r, 0), y = f(g, 1), z = f(b, 2), x0 = Math.min(N - 2, x | 0), y0 = Math.min(N - 2, y | 0), z0 = Math.min(N - 2, z | 0), fx = x - x0, fy = y - y0, fz = z - z0, out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const at = (i, j, l) => d[((l * N + j) * N + i) * 3 + k];
    const c00 = at(x0, y0, z0) * (1 - fx) + at(x0 + 1, y0, z0) * fx, c10 = at(x0, y0 + 1, z0) * (1 - fx) + at(x0 + 1, y0 + 1, z0) * fx;
    const c01 = at(x0, y0, z0 + 1) * (1 - fx) + at(x0 + 1, y0, z0 + 1) * fx, c11 = at(x0, y0 + 1, z0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1, z0 + 1) * fx;
    out[k] = (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz;
  }
  return out;
}

// ===== Lớp chỉnh màu có mask (giống Adjustment Layer + Layer Mask của Photoshop) =====
// Mỗi lớp: { id, name, on, inv, op (độ mờ %), p: thông số màu riêng }. Mask là ảnh xám (kênh R) lưu ngoài thông số.
export const LAYER_KEYS = ['tv', 'stHue', 'stSat', 'stLig', 'lvB', 'lvW', 'lvG', 'lvOB', 'lvOW', 'bright', 'lvc', 'exposure', 'contrast', 'whites', 'blacks', 'warm', 'tint', 'vibrance', 'sat', 'fade', 'curves', 'hsl', 'ce', 'grade', 'lut', 'lutAmt'];
export const layerDefaults = () => JSON.parse(JSON.stringify(Object.fromEntries(LAYER_KEYS.map(k => [k, DEFAULTS[k]]))));
// mask dạng gradient: thẳng (a → b: 1 → 0) hoặc tròn (tâm c, bán kính r, độ mềm f) — tọa độ 0..1 theo cả ảnh
function gradW(g, w, h, V) {
  if (!g) return null; const G = new Float32Array(w * h);
  for (let y = 0, j = 0; y < h; y++) { const Y = (y + V.oy) / V.H; for (let x = 0; x < w; x++, j++) { const X = (x + V.ox) / V.W; let v;
    if (g.t === 'lin') { const dx = g.b[0] - g.a[0], dy = (g.b[1] - g.a[1]) * V.H / V.W, L2 = dx * dx + dy * dy || 1e-6, t = ((X - g.a[0]) * dx + (Y - g.a[1]) * V.H / V.W * dy) / L2; v = 1 - clamp(t, 0, 1); v = v * v * (3 - 2 * v); }
    else { const rx = Math.max(1e-4, g.r[0]), ry = Math.max(1e-4, g.r[1]), q = Math.hypot((X - g.c[0]) / rx, (Y - g.c[1]) / ry), f = clamp(g.f ?? .5, .02, 1); v = 1 - clamp((q - (1 - f)) / f, 0, 1); v = v * v * (3 - 2 * v); }
    G[j] = v; } }
  return G;
}
// độ phủ (0..1) của một lớp trên ảnh nhỏ — để hiện mask của lớp lên màn hình
export function refineMask(img, mask, R, feather) { // mask: Float32 0..1. R = tầm bám mép theo ảnh, feather = làm mềm
  const w = img.width, h = img.height, n = w * h; let M = mask;
  if (R > 0) { const I = new Float32Array(n); for (let j = 0, i = 0; j < n; j++, i += 4) I[j] = (.299 * img.data[i] + .587 * img.data[i + 1] + .114 * img.data[i + 2]) / 255; const g = guided(I, M, w, h, Math.max(1, Math.round(R)), 1e-4), o = new Float32Array(n); for (let j = 0; j < n; j++) { const v = clamp((g[j] - .08) / .84, 0, 1); o[j] = v; } M = o; }
  if (feather > 0) { const f = Math.max(1, Math.round(feather)); M = blur1(blur1(M, w, h, f), w, h, f); }
  return M;
}
export function layerWeight(img, L, mc) {
  const w = img.width, h = img.height, d = img.data, V = fullView(w, h), out = new Float32Array(w * h); let M = null;
  if (mc) { const cn = mkCanvas(w, h), g = cn.getContext('2d', { willReadFrequently: true }); g.drawImage(mc, 0, 0, w, h); const md = g.getImageData(0, 0, w, h).data; M = new Float32Array(w * h); for (let j = 0; j < M.length; j++) M[j] = md[j * 4] / 255; }
  else if (!L.g && !L.full) return out;
  const G = gradW(L.g, w, h, V), rl = L.rl?.on ? L.rl : null, rh = L.rh?.on ? L.rh : null;
  for (let j = 0, i = 0; j < w * h; j++, i += 4) { let a = M ? M[j] : 1; if (G) a *= G[j]; if (L.inv) a = 1 - a;
    if (rl && a > .004) { const y = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2], sf = Math.max(1, rl.s ?? 20); a *= clamp((y - rl.lo + sf) / sf, 0, 1) * clamp((rl.hi + sf - y) / sf, 0, 1); }
    if (rh && a > .004) { const [hh, ss, ll] = rgb2hsl(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255); a *= ceWeight(rh, hh, ss, ll); }
    out[j] = a * (L.op ?? 100) / 100; }
  return out;
}
function applyLayers(img, layers, masks, V, cubes, c) {
  const w = img.width, h = img.height, d = img.data, vk = [V.W, V.H, V.ox, V.oy, w, h].join(); c.lm = c.lm?.vk === vk ? c.lm : { vk };
  for (const L of layers) {
    const mc = masks?.[L.id]; if (!L.on || (!mc && !L.g && !L.full)) continue;
    let M = mc ? c.lm[L.id] : null;
    if (mc && (!M || M.src !== mc)) {
      const cn = mkCanvas(w, h), g = cn.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(mc, -V.ox, -V.oy, V.W, V.H);
      const md = g.getImageData(0, 0, w, h).data; M = new Uint8Array(w * h); for (let j = 0; j < M.length; j++) M[j] = md[j * 4]; M.src = mc; c.lm[L.id] = M;
    }
    const grid = colorGrid({ ...DEFAULTS, ...L.p }, cubes), op = (L.op ?? 100) / 100, inv = !!L.inv, S = GN - 1, oz = GN * GN * 3, oy = GN * 3;
    if (!grid) continue; // lớp chưa chỉnh gì
    const G = gradW(L.g, w, h, V), rl = L.rl?.on ? L.rl : null, rh = L.rh?.on ? L.rh : null;
    for (let j = 0, i = 0; j < w * h; j++, i += 4) {
      let a = M ? M[j] / 255 : 1; if (G) a *= G[j]; if (inv) a = 1 - a; a *= op;
      if (rl && a > .004) { const y = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2], sf = Math.max(1, rl.s ?? 20); a *= clamp((y - rl.lo + sf) / sf, 0, 1) * clamp((rl.hi + sf - y) / sf, 0, 1); }
      if (rh && a > .004) { const [hh, ss, ll] = rgb2hsl(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255); a *= ceWeight(rh, hh, ss, ll); }
      if (a < .004) continue;
      const fr = d[i] / 255 * S, fg = d[i + 1] / 255 * S, fb = d[i + 2] / 255 * S, r0 = Math.min(S - 1, fr | 0), g0 = Math.min(S - 1, fg | 0), b0 = Math.min(S - 1, fb | 0), tr = fr - r0, tg = fg - g0, tb = fb - b0;
      const o = b0 * oz + g0 * oy + r0 * 3;
      for (let k = 0; k < 3; k++) {
        const q = o + k, c00 = grid[q] + (grid[q + 3] - grid[q]) * tr, c10 = grid[q + oy] + (grid[q + oy + 3] - grid[q + oy]) * tr, c01 = grid[q + oz] + (grid[q + oz + 3] - grid[q + oz]) * tr, c11 = grid[q + oz + oy] + (grid[q + oz + oy + 3] - grid[q + oz + oy]) * tr;
        const v = (c00 + (c10 - c00) * tg) * (1 - tb) + (c01 + (c11 - c01) * tg) * tb; d[i + k] = d[i + k] + (v - d[i + k]) * a;
      }
    }
  }
}
// độ thuộc của một màu (h 0..360, s, l 0..1) vào vùng màu đã hút: 1 = đúng màu, 0 = ngoài vùng
export function ceWeight(c, h, s, l) {
  let d = Math.abs(h - c.h); d = Math.min(d, 360 - d); const F = (c.f ?? 50) / 100, w = c.w ?? 30, a = w * (1 - .75 * F), b = w * (1 + .6 * F);
  const t = d <= a ? 1 : d >= b ? 0 : 1 - (d - a) / (b - a);
  return t * t * (3 - 2 * t) * clamp((s - .04) / .1, 0, 1) * clamp(l / .06, 0, 1) * clamp((1 - l) / .04, 0, 1);
}
export { rgb2hsl };
// đổi độ sáng của một màu: nhẹ dần ở chỗ rất tối / rất sáng → không bết đen, không cháy, không nổi nhiễu trong bóng tối
// Độ sáng theo màu (tv 4): tính theo độ đậm màu THẬT của điểm đó. Gần trắng, gần đen thì màu gần như không còn → không đụng tới, váy trắng và mây không bị xám
const lumW = (s, l, d) => Math.min(1, s * (1 - Math.abs(2 * l - 1)) / .24) * (d < 0 ? Math.min(1, 2 * l) : Math.min(1, 2 * (1 - l)) * Math.min(1, l / .2));
const endSoft = (l, d) => d < 0 ? Math.min(1, 2 * l) : Math.min(1, 2 * (1 - l)) * Math.min(1, l / .2);
const GN = 33, gridCache = new Map();
export function colorGrid(p, cubes) {
  const nw = (p.tv || 1) >= 2, n3 = (p.tv || 1) >= 3, n4 = (p.tv || 1) >= 4, key = nw + '' + n3 + n4 + JSON.stringify(COLOR_KEYS.map(k => p[k])); // tv: phiên bản công thức sáng tối. Ảnh đã chỉnh từ bản cũ (tv 1) giữ nguyên màu
  if (gridCache.has(key)) return gridCache.get(key);
  const cv = p.curves, Ll = cv.l && !isIdent(cv.l) ? curveLUT(cv.l) : null, ceL = (p.ce || []).filter(c => c.dh || c.ds || c.dl), Lrgb = isIdent(cv.rgb) ? null : curveLUT(cv.rgb), Lr = isIdent(cv.r) ? null : curveLUT(cv.r), Lg = isIdent(cv.g) ? null : curveLUT(cv.g), Lb = isIdent(cv.b) ? null : curveLUT(cv.b);
  const hslOn = HSL_BANDS.some(([k]) => p.hsl[k].some(v => v)), G = p.grade, gr = G.shS || G.hiS || G.mdS || G.maS || G.shL || G.mdL || G.hiL;
  const mdC = hueRGB(G.mdH ?? 30), maC = hueRGB(G.maH ?? 30), stU = [(p.stHue || 0) / 100, (p.stSat || 0) / 100, (p.stLig || 0) / 100], stOn = stU.some(v => v);
  const lvOn = !!(p.lvB || p.lvW || p.lvG || p.lvOB || p.lvOW), lib = (p.lvB || 0) / 200, liw = 1 - (p.lvW || 0) / 200, lgm = Math.pow(2, (p.lvG || 0) / 100 * 1.1), lob = (p.lvOB || 0) / 200, low = 1 - (p.lvOW || 0) / 200;
  const brt = Math.pow(2, -(p.bright || 0) / 100 * .85), LC = p.lvc ? ['r', 'g', 'b'].map(k => { const v = p.lvc[k]; return v && v.some(q => q) ? [v[0] / 200, 1 - v[1] / 200, Math.pow(2, v[2] / 100 * 1.1), v[3] / 200, 1 - v[4] / 200] : null; }) : null, lcOn = !!LC?.some(v => v), lv1 = (v, L) => L ? L[3] + (L[4] - L[3]) * Math.pow(clamp((v - L[0]) / Math.max(.01, L[1] - L[0]), 0, 1), 1 / L[2]) : v;
  const shC = hueRGB(G.shH), hiC = hueRGB(G.hiH);
  const look = p.lut ? (p.lut.startsWith('cube:') ? cubes?.[p.lut] : LOOKS.find(l => l.id === p.lut)) : null, la = p.lutAmt / 100;
  const ex = Math.pow(2, p.exposure / 100 * 2), con = p.contrast >= 0 ? 1 + p.contrast / 100 * .8 : 1 + p.contrast / 100 * .6;
  const t = p.warm / 100, ti = p.tint / 100, wh = p.whites / 100, bl = p.blacks / 100, vib = p.vibrance / 100, sat = 1 + p.sat / 100, fd = p.fade / 100 * .2;
  const eA = Math.pow(ex, 1 / 2.2), eB = eA ** 6 - 1, expo = v => { v = clamp(v, 0, 1); return eA * v / Math.pow(1 + eB * v ** 6, 1 / 6); }, cK = nw && con > 1 ? conK(con - 1) : 0, cT = Math.tanh(cK);
  const grid = new Float32Array(GN * GN * GN * 3);
  for (let bi = 0, o = 0; bi < GN; bi++) for (let gi = 0; gi < GN; gi++) for (let ri = 0; ri < GN; ri++, o += 3) {
    let r = ri / (GN - 1), g = gi / (GN - 1), b = bi / (GN - 1);
    // cân bằng trắng
    r *= 1 + .12 * t + .04 * ti; b *= 1 - .12 * t + .04 * ti; g *= 1 - .08 * ti;
    // phơi sáng (tính trong không gian tuyến tính)
    if (ex > 1 && nw) { r = expo(r); g = expo(g); b = expo(b); } // tăng sáng: vùng gần trắng nén lại từ từ, không cháy bệt
    else if (ex !== 1) { r = Math.pow(Math.pow(clamp(r, 0, 1), 2.2) * ex, 1 / 2.2); g = Math.pow(Math.pow(clamp(g, 0, 1), 2.2) * ex, 1 / 2.2); b = Math.pow(Math.pow(clamp(b, 0, 1), 2.2) * ex, 1 / 2.2); }
    // tương phản, điểm trắng, điểm đen
    const tone = v => { v = clamp(v, 0, 1); v = cK ? .5 + .5 * Math.tanh(cK * (2 * v - 1)) / cT : .5 + (v - .5) * con; if (wh) v += wh * .25 * v * v; if (bl) v += bl * .18 * (1 - v) ** 3; return v; };
    r = tone(r); g = tone(g); b = tone(b);
    if (brt !== 1) { r = Math.pow(clamp(r, 0, 1), brt); g = Math.pow(clamp(g, 0, 1), brt); b = Math.pow(clamp(b, 0, 1), brt); } // độ sáng: nâng / hạ vùng trung tính, đen và trắng đứng yên
    // Levels: kéo điểm đen / trắng đầu vào, trung tính (gamma), giới hạn đầu ra
    if (lvOn) { const lv = v => lob + (low - lob) * Math.pow(clamp((v - lib) / Math.max(.01, liw - lib), 0, 1), 1 / lgm); r = lv(r); g = lv(g); b = lv(b); }
    if (lcOn) { r = lv1(r, LC[0]); g = lv1(g, LC[1]); b = lv1(b, LC[2]); }
    // đường cong
    if (Lrgb) { r = lerpL(Lrgb, r); g = lerpL(Lrgb, g); b = lerpL(Lrgb, b); }
    if (Lr) r = lerpL(Lr, r); if (Lg) g = lerpL(Lg, g); if (Lb) b = lerpL(Lb, b);
    if (Ll) { const y = clamp(.2126 * r + .7152 * g + .0722 * b, 0, 1), d = lerpL(Ll, y) - y; r += d; g += d; b += d; } // đường cong độ sáng: đổi sáng tối, giữ nguyên màu
    // HSL theo từng dải màu, độ rực, bão hòa
    if (hslOn || vib || sat !== 1 || stOn || ceL.length) {
      let [h, s, l] = rgb2hsl(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1));
      if (hslOn && s > .02) {
        let dh = 0, ds = 0, dl = 0;
        for (const [k, , c] of HSL_BANDS) { let d = Math.abs(h - c); d = Math.min(d, 360 - d); const w = Math.max(0, 1 - d / 45); if (!w) continue; const v = p.hsl[k]; dh += v[0] * w; ds += v[1] * w; dl += v[2] * w; }
        const s0 = s; h += dh * .3; s = clamp(s * (1 + ds / 100), 0, 1); l = clamp(l + dl / 100 * .25 * (n4 ? lumW(s0, l, dl) : Math.min(1, s * 3) * (n3 ? endSoft(l, dl) : 1)), 0, 1);
      }
      // chỉnh màu nâng cao: từng màu đã hút trên ảnh, độ rộng & độ mềm tùy chỉnh
      for (const c of ceL) { const w = ceWeight(c, h, s, l); if (w <= 0) continue; h = (h + (c.dh || 0) * .6 * w + 360) % 360; const s0 = s; s = clamp(s * (1 + (c.ds || 0) / 100 * w), 0, 1); l = clamp(l + (c.dl || 0) / 100 * .3 * w * (n4 ? lumW(s0, l, c.dl) : Math.min(1, s * 3) * (n3 ? endSoft(l, c.dl) : 1)), 0, 1); }
      // tông da đồng đều: kéo các màu da (cam – hồng – vàng) về gần một màu da chuẩn → da đều màu, hết loang vàng / đỏ
      if (stOn && s > .05) { let d = h - 25; d = ((d + 540) % 360) - 180; const w = Math.max(0, 1 - Math.abs(d) / 38) * clamp((s - .05) / .12, 0, 1) * clamp(l / (n4 ? .4 : .15), 0, 1) * clamp((.97 - l) / .12, 0, 1);
        if (w > 0) { h -= d * stU[0] * w * .85; s += (.42 - s) * stU[1] * w * .8; l += (.63 - l) * stU[2] * w * .45; h = (h + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1); } }
      if (vib) s = clamp(s + vib * (vib > 0 ? (1 - s) * s * 1.2 * (n3 ? 1 - .6 * Math.max(0, 1 - Math.abs(((h - 25 + 540) % 360) - 180) / 35) : 1) : s * .8), 0, 1); // tăng độ rực thì chừa màu da
      s = clamp(s * sat, 0, 1);
      [r, g, b] = hsl2rgb(h, s, l);
    }
    // tách tông (color grading)
    if (gr) { const y = .299 * r + .587 * g + .114 * b, bal = G.bal / 100, ws = clamp(1 - y - bal * .5, 0, 1) ** 2, wl = clamp(y - bal * .5, 0, 1) ** 2, a = G.shS / 100 * .35 * ws, c = G.hiS / 100 * .35 * wl;
      r += shC[0] * a + hiC[0] * c; g += shC[1] * a + hiC[1] * c; b += shC[2] * a + hiC[2] * c;
      // cân bằng màu kiểu Capture One: vùng trung tính + tổng thể + độ sáng riêng từng vùng
      const s2 = (1 - y) ** 2, h2 = y * y, m2 = Math.max(0, 1 - s2 - h2), md = (G.mdS || 0) / 100 * .35 * m2, ma = (G.maS || 0) / 100 * .25, lt = ((G.shL || 0) * s2 + (G.mdL || 0) * m2 + (G.hiL || 0) * h2) / 100 * .3;
      r += mdC[0] * md + maC[0] * ma + lt; g += mdC[1] * md + maC[1] * ma + lt; b += mdC[2] * md + maC[2] * ma + lt; }
    if (fd) { r = fd + r * (1 - fd); g = fd + g * (1 - fd); b = fd + b * (1 - fd); }
    // LUT / phong cách máy ảnh
    if (look && la > 0) { const q = look.data ? sampleCube(look, clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)) : applyLook(look, r, g, b, nw); r += (q[0] - r) * la; g += (q[1] - g) * la; b += (q[2] - b) * la; }
    grid[o] = clamp(r, 0, 1) * 255; grid[o + 1] = clamp(g, 0, 1) * 255; grid[o + 2] = clamp(b, 0, 1) * 255;
  }
  const ident = !Lrgb && !Lr && !Lg && !Lb && !Ll && !ceL.length && !hslOn && !vib && sat === 1 && !gr && !stOn && !lvOn && !lcOn && brt === 1 && !fd && !(look && la > 0) && ex === 1 && con === 1 && !t && !ti && !wh && !bl;
  const res = ident ? null : grid;
  if (gridCache.size > 40) gridCache.delete(gridCache.keys().next().value);
  gridCache.set(key, res); return res;
}

// ---------- Viền tối & hạt phim theo vị trí trong cả ảnh ----------
let vigC = null;
function vigTable(w, h, V, m = 'elip', cr) { // elip theo ảnh · tròn · elip theo khung cắt
  cr = m === 'crop' && cr ? cr : null; const k = [w, h, V.W, V.H, V.ox, V.oy, m, cr && [cr.x0, cr.y0, cr.x1, cr.y1]].join();
  if (vigC && vigC.k === k) return vigC.T;
  const T = new Float32Array(w * h), cx = cr ? (cr.x0 + cr.x1) / 2 * V.W : V.W / 2, cy = cr ? (cr.y0 + cr.y1) / 2 * V.H : V.H / 2, hx = cr ? Math.max(1, (cr.x1 - cr.x0) / 2 * V.W) : cx, hy = cr ? Math.max(1, (cr.y1 - cr.y0) / 2 * V.H) : cy, rd = Math.hypot(hx, hy) / 1.414, rx = m === 'circ' ? rd : hx, ry = m === 'circ' ? rd : hy;
  for (let y = 0, j = 0; y < h; y++) { const dy = (y + V.oy - cy) / ry; for (let x = 0; x < w; x++, j++) { const dx = (x + V.ox - cx) / rx, q = Math.max(0, (Math.sqrt(dx * dx + dy * dy) / 1.414 - .3) / .7); T[j] = Math.min(1.3, q * q); } }
  vigC = { k, T }; return T;
}

// ---------- Đánh khối da (macro dodge & burn) ----------
// Bản vẽ sáng / tối của thợ trang điểm trên khuôn mặt nhìn thẳng, sau đó dán lên lưới mặt 3D → mặt nghiêng, cúi, ngước thì khối vẫn nằm đúng gò má, sống mũi, hàm
const RW = 176, RH = 208, RX = -.62, RY = -.46, RS = 1.24 / RW; let RT = null;
function reliefTex() {
  if (RT) return RT; const P = i => [UV[i * 2] / 1000, UV[i * 2 + 1] / 1000], mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], up = (p, k) => [p[0], p[1] - k], hi = new Float32Array(RW * RH), lo = new Float32Array(RW * RH);
  const add = (T, pts, sg, am, fade = 0) => { for (let y = 0, j = 0; y < RH; y++) for (let x = 0; x < RW; x++, j++) { const X = RX + (x + .5) * RS, Y = RY + (y + .5) * RS; let v = 0, L = 0, tot = 0; for (let i = 1; i < pts.length; i++) tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = clamp(((X - a[0]) * dx + (Y - a[1]) * dy) / l2, 0, 1), d2 = (X - a[0] - dx * t) ** 2 + (Y - a[1] - dy * t) ** 2, l = Math.sqrt(l2), q = Math.exp(-d2 / (2 * sg * sg)) * (1 - fade * (L + l * t) / tot); if (q > v) v = q; L += l; }
      v *= am; T[j] = T[j] + v - T[j] * v; } };
  const dot = (T, c, sx, sy, am) => { for (let y = 0, j = 0; y < RH; y++) for (let x = 0; x < RW; x++, j++) { const X = (RX + (x + .5) * RS - c[0]) / sx, Y = (RY + (y + .5) * RS - c[1]) / sy, v = am * Math.exp(-(X * X + Y * Y) / 2); T[j] = T[j] + v - T[j] * v; } };
  for (const [e, m, jaw, tmp, z] of [[234, 61, [93, 132, 58, 172, 136, 150, 149], [127, 162, 21, 54, 103], -1], [454, 291, [323, 361, 288, 397, 365, 379, 378], [356, 389, 251, 284, 332], 1]]) {
    add(lo, [mid(P(e), P(m), .04), up(mid(P(e), P(m), .3), .005), up(mid(P(e), P(m), .62), .03)], .07, .78, .6); // hõm má: từ tai chạy chéo xuống, nhạt dần về phía miệng
    add(lo, jaw.map(P), .052, .74); add(lo, tmp.map(P), .058, .5); // viền hàm, thái dương
    add(lo, [[.075 * z, .03], [.07 * z, .13], [.085 * z, .19]], .017, .5); // hai bên sống mũi
    const c = z < 0 ? [50, 117, 116] : [280, 346, 345]; add(hi, [mid(P(c[0]), P(c[1]), .45), mid(mid(P(c[0]), P(c[1]), .6), P(c[2]), .75)], .054, .82); } // gò má
  add(lo, [67, 109, 10, 338, 297].map(P), .04, .4); dot(lo, [0, P(17)[1] + .055], .085, .018, .45); // sát chân tóc, dưới môi
  dot(hi, mid(P(10), P(168), .48), .16, .07, .85); add(hi, [[0, -.02], [0, .1], [0, .19]], .019, .95); dot(hi, P(4), .03, .026, .75); dot(hi, [0, P(152)[1] - .1], .06, .035, .75); dot(hi, P(164), .022, .018, .4);
  return RT = { hi, lo };
}
// Dán bản vẽ lên từng khuôn mặt: dựng lưới tam giác theo điểm mốc 3D, phần quay khuất thì bỏ; trả thêm hướng mặt da từng điểm để tính ánh sáng
function faceRelief(faces, V, gw, gh, st) {
  const n = gw * gh, o = { hi: new Float32Array(n), lo: new Float32Array(n), vis: new Float32Array(n), nx: new Float32Array(n), ny: new Float32Array(n), nz: new Float32Array(n), id: new Uint8Array(n) }, { hi, lo } = reliefTex(), Z = new Float32Array(n).fill(1e9), sg = Math.sign(1);
  const tx = (T, u, v) => { const x = clamp((u - RX) / RS - .5, 0, RW - 1.001), y = clamp((v - RY) / RS - .5, 0, RH - 1.001), i = x | 0, j = y | 0, a = x - i, b = y - j, k = j * RW + i; return (T[k] * (1 - a) + T[k + 1] * a) * (1 - b) + (T[k + RW] * (1 - a) + T[k + RW + 1] * a) * b; };
  faces.forEach((f, fi) => { if (f.length < 468) return; const N = 468, p = new Float32Array(N * 3), m = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { p[i * 3] = (f[i].x * V.W - V.ox) / st - .5; p[i * 3 + 1] = (f[i].y * V.H - V.oy) / st - .5; p[i * 3 + 2] = (f[i].z || 0) * V.W / st; }
    for (let t = 0; t < TRI.length; t += 3) { const a = TRI[t] * 3, b = TRI[t + 1] * 3, c = TRI[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { m[q] += x; m[q + 1] += y; m[q + 2] += z; } }
    for (let i = 0; i < N * 3; i += 3) { const l = Math.hypot(m[i], m[i + 1], m[i + 2]) || 1; m[i] /= l; m[i + 1] /= l; m[i + 2] /= l; } // mặt trước: nz âm (hướng về máy ảnh)
    for (let t = 0; t < TRI.length; t += 3) { const A = TRI[t], B = TRI[t + 1], C = TRI[t + 2], a = A * 3, b = B * 3, c = C * 3, x0 = p[a], y0 = p[a + 1], x1 = p[b], y1 = p[b + 1], x2 = p[c], y2 = p[c + 1], ar = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0); if (ar >= -1e-6) continue;
      const X0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2))), X1 = Math.min(gw - 1, Math.floor(Math.max(x0, x1, x2))), Y0 = Math.max(0, Math.ceil(Math.min(y0, y1, y2))), Y1 = Math.min(gh - 1, Math.floor(Math.max(y0, y1, y2)));
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const w1 = ((x - x0) * (y2 - y0) - (y - y0) * (x2 - x0)) / ar, w2 = ((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / ar, w0 = 1 - w1 - w2; if (w0 < -.001 || w1 < -.001 || w2 < -.001) continue;
        const z = p[a + 2] * w0 + p[b + 2] * w1 + p[c + 2] * w2, j = y * gw + x; if (z >= Z[j]) continue; Z[j] = z; const nz = m[a + 2] * w0 + m[b + 2] * w1 + m[c + 2] * w2, u = (UV[A * 2] * w0 + UV[B * 2] * w1 + UV[C * 2] * w2) / 1000, v = (UV[A * 2 + 1] * w0 + UV[B * 2 + 1] * w1 + UV[C * 2 + 1] * w2) / 1000;
        o.vis[j] = clamp((-nz - .02) / .22, 0, 1); o.hi[j] = tx(hi, u, v); o.lo[j] = tx(lo, u, v); o.nx[j] = m[a] * w0 + m[b] * w1 + m[c] * w2; o.ny[j] = m[a + 1] * w0 + m[b + 1] * w1 + m[c + 1] * w2; o.nz[j] = nz; o.id[j] = fi + 1; } } });
  return o;
}
// Ánh sáng thật trên mặt: tìm hướng sáng khớp nhất giữa độ sáng da và hướng mặt da (bình phương tối thiểu), để tăng khối đúng theo chiều nắng trong ảnh
function fitLight(R, L, K, id) {
  const A = Array.from({ length: 4 }, () => new Float64Array(5)); let c = 0; for (let g = 0; g < L.length; g++) { if (R.id[g] !== id || K[g] < .5 || R.vis[g] < .5) continue; const w = K[g] * R.vis[g], v = [1, R.nx[g], R.ny[g], R.nz[g]], y = L[g] / K[g]; c++; for (let i = 0; i < 4; i++) { for (let k = 0; k < 4; k++) A[i][k] += w * v[i] * v[k]; A[i][4] += w * v[i] * y; } }
  if (c < 60) return null; const e = A[0][0] * .02; for (let i = 1; i < 4; i++) A[i][i] += e;
  for (let i = 0; i < 4; i++) { let q = i; for (let k = i + 1; k < 4; k++) if (Math.abs(A[k][i]) > Math.abs(A[q][i])) q = k; [A[i], A[q]] = [A[q], A[i]]; if (Math.abs(A[i][i]) < 1e-9) return null; for (let k = 0; k < 4; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j < 5; j++) A[k][j] -= f * A[i][j]; } }
  return A.map((a, i) => a[4] / a[i]);
}
// Trả về bản đồ sáng/tối khổ nhỏ (đơn vị log): > 0 = nâng, < 0 = hạ. Khối có sẵn theo hướng sáng thật của ảnh được làm rõ thêm
// (chỉ so da với da, nên phông và tóc không ảnh hưởng), cộng thêm nhấn nhẹ đúng chỗ thợ hay đánh trên mặt. Tần số thấp → không đụng lỗ chân lông
function sculptMap(s, w, h, M, faces, V, fw) {
  const F = fw || Math.min(V.W, V.H) * .16, st = Math.max(1, F / 48), gw = Math.max(2, Math.ceil(w / st)), gh = Math.max(2, Math.ceil(h / st)), n = gw * gh, L = new Float32Array(n), K = new Float32Array(n), sk = M.skin, q = Math.max(1, Math.floor(st / 4));
  for (let y = 0; y < h; y += q) { const gy = Math.min(gh - 1, y / st | 0) * gw; for (let x = 0; x < w; x += q) { const j = y * w + x, k = sk ? sk[j] : 0; if (k < .05) continue; const i = j * 4, l = Math.log(.299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2] + 6), g = gy + Math.min(gw - 1, x / st | 0); L[g] += l * k; K[g] += k; } }
  let top = 0; for (let g = 0; g < n; g++) if (K[g] > top) top = K[g]; const D = new Float32Array(n); if (!top) return { D, gw, gh, st }; for (let g = 0; g < n; g++) { L[g] /= top; K[g] /= top; }
  const r1 = 2, r2 = Math.max(4, Math.round(F * .17 / st)), b2 = (a, r) => blur1(blur1(a, gw, gh, r), gw, gh, r), L1 = b2(L, r1), K1 = b2(K, r1), L2 = b2(L, r2), K2 = b2(K, r2);
  for (let g = 0; g < n; g++) if (K1[g] > .02) { const d = L1[g] / K1[g] - L2[g] / (K2[g] + 1e-6); D[g] = .2 * Math.tanh(d * .75 / .2) * clamp(K2[g] / .25, 0, 1); }
  if (faces?.length) {
    const gv = { W: V.W / st, H: V.H / st, ox: V.ox / st, oy: V.oy / st }, all = faces.map(f => geo(f, gv)), at = p => { const x = Math.round(p[0]), y = Math.round(p[1]); if (x < 0 || y < 0 || x >= gw || y >= gh) return null; const g = y * gw + x; return K1[g] > .1 ? L1[g] / K1[g] : null; };
    const fz = faceLayer(gw, gh, all, .05, (x, g) => { poly(x, LM.oval.map(g.P)); x.fill(); }), R = faceRelief(faces, gv, gw, gh, 1), sm = (a, q) => { const o = new Float32Array(n), w = new Float32Array(n); for (let g = 0; g < n; g++) { w[g] = R.id[g] ? 1 : 0; o[g] = a[g] * w[g]; } const A = b2(o, q), W = b2(w, q); for (let g = 0; g < n; g++) { const e = clamp((W[g] - .06) / .5, 0, 1); o[g] = W[g] > .02 ? A[g] / W[g] * e * e * (3 - 2 * e) : 0; } return o; }; // ra ngoài lưới mặt (sát tai, dưới hàm) thì nhạt dần, không có ranh giới
    for (let g = 0; g < n; g++) { D[g] *= fz[g] * .3 + (1 - fz[g]) * (D[g] > 0 ? .5 : .12); R.hi[g] *= R.vis[g]; R.lo[g] *= .35 + .65 * R.vis[g]; } // tay, cổ, ngực chỉ nâng khối sáng, gần như không tô thêm bóng (dễ thành vết bầm)
    const T = new Float32Array(n);
    faces.forEach((f, fi) => { const c = fitLight(R, L1, K1, fi + 1); let a = 0, b = 0, q = 0; const E = new Float32Array(n), g0 = all[fi], ux = -g0.down[0], uy = -g0.down[1], sx = c ? clamp(c[1] * 3, -.6, .6) : 0;
      for (let g = 0; g < n; g++) if (R.id[g] === fi + 1 && K1[g] > .3) { const v = c ? c[1] * R.nx[g] + c[2] * R.ny[g] + c[3] * R.nz[g] : 0, w = K1[g]; E[g] = v; a += v * w; b += v * v * w; q += w; } if (!q) return;
      const m = a / q, sd = Math.sqrt(Math.max(0, b / q - m * m)); let ka = 0, kb = 0; const F2 = new Float32Array(n); for (let g = 0; g < n; g++) if (R.id[g] === fi + 1) { F2[g] = R.nx[g] * (ux * .55 + sx) + R.ny[g] * uy * .55 - R.nz[g] * .8; if (K1[g] > .3) { ka += F2[g] * K1[g]; kb += F2[g] ** 2 * K1[g]; } } ka /= q; const sf = Math.sqrt(Math.max(1e-6, kb / q - ka * ka)), fl = clamp(1 - sd / .16, 0, 1); // ánh sáng phẳng thì mượn thêm một nguồn sáng ảo từ trên cao, chéo trước mặt
      for (let g = 0; g < n; g++) if (R.id[g] === fi + 1) T[g] = clamp((E[g] - m) * .45, -.16, .13) * R.vis[g] + clamp((F2[g] - ka) / sf, -1.6, 1.4) * .055 * fl * R.vis[g]; });
    const hi = sm(R.hi, 2), low = sm(R.lo, 3), tl = sm(T, 3), dk = new Float32Array(n), W4 = b2(K, 9), B4 = b2(L, 9);
    for (let g = 0; g < n; g++) dk[g] = K1[g] > .1 ? L1[g] / K1[g] - B4[g] / (W4[g] + 1e-6) : 0; // da vốn đã sạm hơn quanh nó (nám, bóng sẵn có) thì không tô tối thêm, tránh thành vết bầm
    // chỗ đã tối hơn hẳn mức da chung của chính khuôn mặt đó (má hóp, bên khuất sáng) thì không tô tối thêm; mặt quay ngang bóng cũng nhẹ hơn
    const NG = new Float32Array(n).fill(1); faces.forEach((f, fi) => { let a = 0, b = 0; for (let g = 0; g < n; g++) if (R.id[g] === fi + 1 && K1[g] > .3) { a += L1[g] / K1[g]; b++; } if (!b) return; const m = a / b, tq = 1 - .72 * clamp(turned(all[fi]).q / .4, 0, 1); for (let g = 0; g < n; g++) if (R.id[g] === fi + 1) NG[g] = K1[g] > .1 ? tq * clamp(1.05 + (L1[g] / K1[g] - m) / .3, .12, 1) : tq; }); const ng = blur1(NG, gw, gh, 3);
    // không đi ngược ánh sáng: chỗ đang sáng hẳn thì bớt hạ, chỗ đang khuất hẳn thì bớt nâng
    for (let g = 0; g < n; g++) { const d = dk[g]; D[g] += hi[g] * .21 * clamp(1 + d / .2, .3, 1) - low[g] * .25 * clamp(1 - d / .25, .4, 1) * clamp(1 + d / .08, 0, 1) + (tl[g] < 0 ? tl[g] * clamp(1.15 + d / .2, .3, 1) : tl[g]); if (D[g] < 0) D[g] = -.14 * Math.tanh(-D[g] * ng[g] / .14); }
    // sống mũi: khối thật đang nổi về phía nào thì bản đồ khối không được kéo ngược lại; ngược thì san bản đồ ở vùng mũi về một mức (khối thật giữ nguyên)
    const NP = [168, 193, 122, 196, 236, 198, 209, 129, 98, 2, 327, 358, 429, 420, 456, 419, 351, 417], dv = (A, p) => { const x = clamp(p[0], 0, gw - 1.001), y = clamp(p[1], 0, gh - 1.001), i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * gw + i; return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + gw] * (1 - u) + A[o + gw + 1] * u) * v; }, lv = p => { const k = dv(K1, p); return k > .1 ? dv(L1, p) / k : null; };
    const post = []; all.forEach(g0 => { let t = 0, up = 0, un = 0; const tu = turned(g0), wA = tu.sA + 1e-3, wB = tu.sB + 1e-3; /* mặt quay ngang: chỉ so với bên nhìn thấy */ for (const [m, a, b] of [[5, 126, 355], [195, 196, 419], [4, 129, 358]]) { const l0 = lv(g0.P(m)), la = lv(g0.P(a)), lb = lv(g0.P(b)); if (l0 === null || la === null && tu.sA > .3 || lb === null && tu.sB > .3) continue; const n0 = l0 - ((la ?? l0) * wA + (lb ?? l0) * wB) / (wA + wB), d0 = dv(D, g0.P(m)) - (dv(D, g0.P(a)) * wA + dv(D, g0.P(b)) * wB) / (wA + wB); if (m !== 195) { up += n0; un++; } if (n0 > 0 && d0 < 0) t = Math.max(t, clamp(Math.abs(d0) / .012, 0, 1)); }
      // các thanh khác (da kem, mịn da) luôn làm mũi phẳng đi một chút → bắt sáng nhẹ dọc sống mũi thật để bù, chỉ khi sống mũi vốn sáng hơn hai bên
      const lift = un && up / un > .015 ? Math.min(.055, up / un * .6) : 0; if (lift) { const R1 = faceLayer(gw, gh, [g0], .035, (x, g) => { x.lineCap = x.lineJoin = 'round'; x.lineWidth = g.noseW * .3; x.beginPath(); [6, 197, 195, 5, 4].map(g.P).forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.stroke(); }); post.push([R1, lift]); }
      if (!t) return; const N1 = faceLayer(gw, gh, [g0], .05, (x, g) => { poly(x, NP.map(g.P)); x.fill(); x.lineJoin = 'round'; x.lineWidth = g.noseW * .55; x.stroke(); }); let m = 0, w = 0; for (let g = 0; g < n; g++) if (N1[g] > .05) { m += D[g] * N1[g]; w += N1[g]; } if (!w) return; m /= w; for (let g = 0; g < n; g++) if (N1[g] > 0) D[g] += (m - D[g]) * Math.min(1, N1[g] * 1.15) * t; }); for (const [R1, l] of post) for (let g = 0; g < n; g++) if (R1[g] > 0) D[g] += R1[g] * l;
    // soát lại cả bản đồ: mảng tối nằm lọt giữa má (không phải viền hàm, thái dương) mà vượt mức cho phép thì san bớt; chỗ da vốn đã có bóng thì mức cho phép càng nhỏ
    { const kf = new Float32Array(n), a = new Float32Array(n); for (let g = 0; g < n; g++) kf[g] = K1[g] > .1 ? K1[g] * fz[g] : 0; const NO = faceLayer(gw, gh, all, .05, (x, g) => { poly(x, NP.map(g.P)); x.fill(); x.lineJoin = 'round'; x.lineWidth = g.noseW * .4; x.stroke(); }), kn = b2(kf, 1), kw = b2(kf, 7), dog = v => { for (let g = 0; g < n; g++) a[g] = v[g] * kf[g]; const N = b2(a, 1), W = b2(a, 7), o = new Float32Array(n); for (let g = 0; g < n; g++) o[g] = kn[g] > .05 ? N[g] / kn[g] - W[g] / (kw[g] + 1e-6) : 0; return o; };
      const l1 = new Float32Array(n); for (let g = 0; g < n; g++) l1[g] = K1[g] > .1 ? L1[g] / K1[g] : 0; const nb = dog(l1);
      for (let it = 0; it < 3; it++) { const b = dog(D), u = new Float32Array(n); for (let g = 0; g < n; g++) if (kf[g] > 0) u[g] = Math.max(0, -b[g] - .018 * clamp(1 + nb[g] / .09, .1, 1)) * clamp((kw[g] - .35) / .25, 0, 1) * fz[g]; for (let g = 0; g < n; g++) if (kf[g] > 0) u[g] -= Math.max(0, b[g] - .05 * clamp(1 - nb[g] / .1, .15, 1)) * fz[g]; /* đốm sáng bệt ở gò má, trán: cũng san bớt */ const q = b2(u, 1); for (let g = 0; g < n; g++) D[g] += q[g] * 1.1 * (1 - NO[g]); } }
  }
  return { D: blur1(blur1(D, gw, gh, 1), gw, gh, 1), gw, gh, st };
}

// ---------- Da kem hồng (cách làm da của studio cưới) ----------
const IV_L = 78;
// Quy luật đo trên ảnh cưới studio: da CÀNG SÁNG thì càng nhạt (kem), càng tối thì càng ấm và đậm hơn (không bao giờ xám);
// tay, cổ, ngực sáng ngang mặt; má vẫn còn chút hồng. Tính trên lưới nhỏ rồi trả về hệ số nhân cho từng vùng, nên khối nhỏ và lỗ chân lông giữ nguyên
const lin1 = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, gam1 = v => 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);
const labF = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, labI = t => t > .206897 ? t * t * t : (t - 16 / 116) / 7.787;
export function toLab(r, g, b) { r = lin1(r); g = lin1(g); b = lin1(b); const x = labF((.4124 * r + .3576 * g + .1805 * b) / .95047), y = labF(.2126 * r + .7152 * g + .0722 * b), z = labF((.0193 * r + .1192 * g + .9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
function fromLab(L, a, b) { const y = (L + 16) / 116, X = labI(y + a / 500) * .95047, Y = labI(y), Z = labI(y - b / 200) * 1.08883; return [3.2406 * X - 1.5372 * Y - .4986 * Z, -.9689 * X + 1.8758 * Y + .0415 * Z, .0557 * X - .204 * Y + 1.057 * Z].map(v => gam1(clamp(v, 1e-4, 1))); }
const lerpT = (T, v) => { if (v <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (v < T[i][0]) { const [a, p] = T[i - 1], [b, q] = T[i]; return p + (q - p) * (v - a) / (b - a); } return T[T.length - 1][1]; };
const KEEP0 = .5, KEEP1 = .36; // phần màu da thật được giữ: da sáng 50%, da ngăm 86%
const headsOf = (faces, V, back) => [...(faces || []).map(f => { const g = geo(f, V), p = g.P(4); return [p[0], p[1], g.fw]; }), ...(back || []).map(b => [b[0] * V.W - V.ox, b[1] * V.H - V.oy, b[2] * V.W, 1])]; // back: người quay lưng, thấy gáy hoặc tai chứ không thấy mặt
const SKC = [[35, 20.5], [50, 21], [62, 19.2], [72, 17], [80, 14.6], [90, 9.6]]; // độ sáng → độ đậm màu của da studio
// Loại da của một người, đo ở phần da được chiếu sáng trên mặt. t = độ đậm màu so với độ sáng: gần như không đổi khi ảnh thiếu sáng, nên da trắng trong bóng râm không bị nhầm là da ngăm
const skinKind = (L, a, b, oa, ob) => { const t = Math.hypot(a - oa, b - ob) / (L + 16), q = clamp((t - .235) / .085, 0, 1); return { L, a, b, t, g: q * q * (3 - 2 * q), h: Math.atan2(b - ob, Math.max(1, a - oa)) * 57.2958 }; };
// Màu đèn của cảnh, đo ở những chỗ sáng nhất ngoài da (váy, tường, đèn). Trả về mức lệch của từng kênh (log); trong khoảng ánh sáng thường gặp thì coi như không lệch
function lightTint(s, w, h, T) {
  const q = Math.max(1, Math.round(Math.min(w, h) / 200)), m = [0, 0, 0]; let k = 0, n = 0;
  for (let y = 0; y < h; y += q) for (let x = 0; x < w; x += q) { const j = y * w + x, i = j * 4; if (T[j] > .05 || Math.max(s[i], s[i + 1], s[i + 2]) > 252) continue; const r = lin1(s[i]), g = lin1(s[i + 1]), b = lin1(s[i + 2]), e = (.2126 * r + .7152 * g + .0722 * b) ** 3; m[0] += r * e; m[1] += g * e; m[2] += b * e; k += e; n++; }
  if (n < 400 || !(k > 0)) return null; const r = Math.log((m[0] + 1e-9) / (m[1] + 1e-9)), b = Math.log((m[2] + 1e-9) / (m[1] + 1e-9)); const v = clamp(Math.hypot(r - clamp(r, -.1, .24), b - clamp(b, -.3, .14)) / .12, 0, 1), k1 = v * v * (3 - 2 * v); return [(r - .05) * k1, 0, (b + .06) * k1];
}
// Loại da sau khi trừ màu đèn. Trừ tới đâu da ra khỏi màu da người thì dừng ở đó (nền đỏ, nền xanh không phải là đèn)
// Da vừa ngả vàng hẳn vừa đậm màu: đó là đèn vàng hoặc màu phim đã phủ lên cả cảnh, không phải da vàng úa → giữ sắc của cảnh
const warmCast = k => { const v = clamp((k.h - 54) / 7, 0, 1) * clamp((k.t - .225) / .06, 0, 1); return v * v * (3 - 2 * v); };
function skinKindLit(L, a, b, oa, ob, tint) {
  const k0 = skinKind(L, a, b, oa, ob), w0 = warmCast(k0); k0.lit = w0; if (!tint || Math.hypot(tint[0], tint[2]) < .02) return k0;
  const c = fromLab(L, a, b).map(lin1), y0 = .2126 * c[0] + .7152 * c[1] + .0722 * c[2], away = k => Math.max(0, .17 - k.t) * 8 + Math.max(0, k.t - .36) * 8 + Math.max(0, 34 - k.h) / 12 + Math.max(0, k.h - 58) / 12; let best = k0, m = away(k0), f1 = 0;
  for (let i = 1; i <= 10; i++) { const f = i / 10, q = c.map((v, j) => v * Math.exp(-tint[j] * f)), y = y0 / (.2126 * q[0] + .7152 * q[1] + .0722 * q[2]), l = toLab(...q.map(v => gam1(Math.min(1, v * y)))), k = skinKind(...l, oa * (1 - f), ob * (1 - f)), w = away(k); if (w > m + .02 && w > .15) break; best = k; m = Math.min(m, w); f1 = f; }
  return { ...best, L, a, b, lit: Math.max(w0, clamp(Math.hypot(tint[0], tint[2]) * f1 / .45, 0, 1)) };
}
function ivoryMap(s, w, h, M, F, heads, keep = 0) {
  const T = M.tone || M.skin, st = Math.max(1, F / 24), gw = Math.max(2, Math.ceil(w / st)), gh = Math.max(2, Math.ceil(h / st)), n = gw * gh, A = [0, 1, 2, 3, 4].map(() => new Float32Array(n)), q = Math.max(1, Math.floor(st / 4)), ov = M.oval; if (!T) return null;
  for (let y = 0; y < h; y += q) { const gy = Math.min(gh - 1, y / st | 0) * gw; for (let x = 0; x < w; x += q) { const j = y * w + x, k = T[j]; if (k < .3) continue; const i = j * 4, r = s[i], g = s[i + 1], b = s[i + 2], l = .299 * r + .587 * g + .114 * b; if (l < 30 || l > 250 || r < b * .8) continue; const u = k * clamp((r / b - .8) / .2, 0, 1); /* da ngả tím (đèn màu, ảnh in) tính ít dần, không cắt ngang: cắt thì ô có ô không, lộ ranh giới */ if (!(u > 0)) continue; const c = gy + Math.min(gw - 1, x / st | 0); A[0][c] += r * u; A[1][c] += g * u; A[2][c] += b * u; A[3][c] += u; if (ov) A[4][c] += u * ov[j]; } }
  let tot = 0; const S = [0, 0, 0]; for (let c = 0; c < n; c++) { tot += A[3][c]; for (let v = 0; v < 3; v++) S[v] += A[v][c]; } if (!(tot > 0)) return null; for (let v = 0; v < 3; v++) S[v] /= tot;
  const bl = (r) => A.map(a => blur1(blur1(a, gw, gh, r), gw, gh, r)), Bs = bl(Math.max(1, Math.round(F * .07 / st))), Bb = bl(Math.max(3, Math.round(F * .42 / st))), eps = 1e-3 * tot / n, at = (B, c) => { const k = B[3][c] + eps; return [0, 1, 2].map(v => (B[v][c] + eps * S[v]) / k); };
  // màu ánh sáng của cảnh: đo ở vùng trắng / xám sáng ngoài da (váy, rèm, tường). Cảnh ánh vàng thì da đích cũng vàng theo, không thì nhìn thành xám như sáp
  const wa = [], wb = [], wl = []; let seen = 0; for (let y = 0, qs = Math.max(1, Math.round(Math.min(w, h) / 160)); y < h; y += qs) for (let x = 0; x < w; x += qs) { const j = y * w + x; seen++; if (T[j] > .05) continue; const a = toLab(s[j * 4], s[j * 4 + 1], s[j * 4 + 2]); if (a[0] > 40 && a[0] < 97 && Math.hypot(a[1], a[2]) < 16) wl.push(a); }
  { const q = wl.map(v => v[0]).sort((x, y) => x - y), hi = clamp((q[q.length * .95 | 0] || 0) * .8, 45, 70); for (const v of wl) if (v[0] > hi) { wa.push(v[1]); wb.push(v[2]); } } // ảnh thiếu sáng: vùng trắng cũng tối đi, ngưỡng hạ theo
  const med = a => a.sort((x, y) => x - y)[a.length >> 1] || 0, wk = clamp(wa.length / seen / .1, 0, 1) * .62, oa = clamp(med(wa) + 1, -1, 4) * wk, ob = clamp(med(wb) - 2.2, -1, 9) * wk; // trời lạnh ngả xanh: da không lạnh theo
  const tint = lightTint(s, w, h, T), G = [0, 1, 2].map(() => new Float32Array(n)), W = new Float32Array(n), Kg = new Float32Array(n), Sp = new Float32Array(n), Wt = new Float32Array(n);
  // mỗi người một đích riêng: gom các ô da mặt theo người gần nhất, lấy phần được chiếu sáng để biết loại da
  const HD = heads?.length ? heads : [null], near = c => { if (HD.length < 2) return 0; const X = (c % gw + .5) * st, Y = ((c / gw | 0) + .5) * st; let b = 0, m = 1e9; HD.forEach((q, i) => { const d = Math.hypot(X - q[0], Y - q[1]) / q[2]; if (d < m) { m = d; b = i; } }); return b; };
  const all = [], per = HD.map(() => []), body = HD.map(() => []);
  for (let c = 0; c < n; c++) if (A[3][c] > 0) { const v = [...toLab(A[0][c] / A[3][c], A[1][c] / A[3][c], A[2][c] / A[3][c]), A[3][c]], i = near(c); all.push(v); if (A[4][c] > A[3][c] * .8 || HD[i]?.[3] && Math.hypot((c % gw + .5) * st - HD[i][0], ((c / gw | 0) + .5) * st - HD[i][1]) < HD[i][2] * .75) per[i].push(v); else if (A[4][c] < A[3][c] * .1) body[i].push(v); }
  const mid = (a, k) => { const b = a.map(v => v[k]).sort((x, y) => x - y); return b[b.length >> 1]; }, kind = a => { const b = [...a].sort((x, y) => x[0] - y[0]).slice(a.length * .45 | 0, Math.max(1, Math.ceil(a.length * .9))); return skinKindLit(mid(b, 0), mid(b, 1), mid(b, 2), oa, ob, tint); }, any = kind(all);
  const sum = a => a.reduce((t, v) => t + v[3], 0), PP = per.map((a, i) => { const k = a.length > 3 ? kind(a) : any; k.up = clamp((IV_L - k.L) * (k.L < 73 ? .36 : .5), -2, 5) * (1 - .3 * k.g); // da ngăm: sáng lên vừa phải, không trắng bệch
    k.lift = (L, face) => { const df = k.L - L, q = .06 + .44 * (1 - face); return L + k.up + (df > 0 ? q * (df < 20 ? df : 20 + (df - 20) * .15) : .15 * df) + (1 - face) * 1.2; }; // thu hẹp khoảng cách sáng tối; trên mặt thu ít (giữ khối), ở tay / cổ / ngực thu nhiều hơn
    k.more = a.length > 3 && sum(body[i]) > tot * .02 ? clamp((k.lift(mid(a, 0), 1) - k.lift(mid(body[i], 0), 0) - 1) * .8, 0, 5) : 0; // tay, cổ vẫn tối hơn mặt thì nâng thêm phần còn thiếu
    k.ob = ob > 0 ? Math.min(ob, Math.max(0, k.b - lerpT(SKC, clamp(k.L, 0, 95)) * Math.sin(46 / 57.2958) + 1)) : ob; /* hoa, phông vàng nhưng mặt không ngả vàng: đó là màu đồ vật, không phải màu đèn */ k.C = Math.hypot(k.a, k.b); k.turn = Math.max(-6.3, (clamp(k.h, 42, 50) - k.h) * .7) * (k.h > 50 ? 1 - .85 * k.lit : 1) / 57.2958; // da đỏ gắt bớt đỏ, da vàng úa bớt vàng, da bình thường giữ nguyên sắc
    k.pink = clamp(.145 * (k.L + 16) - (k.a - oa), 0, 3) * (k.h > 50 ? 1 - k.lit : 1); return k; }); // da xanh xao: thêm chút hồng
  for (let c = 0; c < n; c++) { if (!(Bb[3][c] > 0)) continue; const m = at(Bs, c), z = at(Bb, c), a = toLab(...m), d = toLab(...z), face = Bs[3][c] > 0 ? clamp(Bs[4][c] / (Bs[3][c] + 1e-6) * 1.2, 0, 1) : 0;
    // ranh giới giữa hai người đứng sát nhau: hòa mềm
    let K = PP[0]; if (HD.length > 1) { const X = (c % gw + .5) * st, Y = ((c / gw | 0) + .5) * st, D = HD.map(q => Math.hypot(X - q[0], Y - q[1]) / q[2]), m0 = Math.min(...D); let W0 = 0; const P = { h: 0, up: 0, L: 0, g: 0, C: 0, a: 0, b: 0, turn: 0, pink: 0, more: 0, lit: 0, ob: 0, y: 0 }; D.forEach((q, i) => { const e = Math.exp((m0 - q) * 9); if (e < .02) return; const k = PP[i]; W0 += e; for (const v of ['h', 'up', 'L', 'g', 'C', 'a', 'b', 'turn', 'pink', 'more', 'lit', 'ob']) P[v] += k[v] * e; P.y += k.lift(a[0], face) * e; }); for (const v in P) P[v] /= W0; K = P; } else K = { ...K, y: K.lift(a[0], face) };
    Kg[c] = K.g; const L = clamp(K.y + K.more * (1 - face) * clamp((a[0] - 22) / 25, 0, 1) + clamp(d[0] - a[0] - 2, 0, 13) * .36 * face * clamp((a[0] - 24) / 14, 0, 1), 0, 95);
    // đích studio (kem hồng): độ đậm theo độ sáng, còn giữ một phần hồng của má
    const f = clamp((a[0] + 16) / (K.L + 16), .6, 1.15), sp = face * clamp((Math.hypot(a[1] - oa, a[2] - ob) / (K.C * f + 1) - 1.35) / .5, 0, 1) /* màu áo, phông hắt lên da: không phải màu da, kéo về màu da của chính người đó */;
    const sd = face * clamp((K.L - 5 - a[0]) / 16, 0, 1), WM = 1 + .25 * sd; // da trong bóng vốn đậm màu hơn da ngoài sáng: giữ độ ấm đó, không thì bóng xám
    const cold = face * clamp((.12 - a[2] / Math.max(4, a[1])) / .25, 0, 1) * clamp((K.h - 25) / 10, 0, 1); // đèn tím, xanh hắt lên một phần mặt (người đó chỗ khác vẫn đúng màu da): không phải má hồng, không giữ sắc đỏ ấy
    const Lm = K.L + (K.up || 0), Lc = L < Lm ? L + (Lm - L) * .6 * face : L, C = lerpT(SKC, Lc), H = (49 - 5.5 * face) / 57.2958, sa = C * Math.cos(H) + oa + clamp(a[1] - d[1], -3, 11) * .72 * (1 - .85 * cold), sb = C * Math.sin(H) + K.ob + clamp(a[2] - d[2], -4, 4) * .25;
    // màu da thật của chính người đó: trên mặt theo từng chỗ, ở tay / cổ kéo về gần màu mặt; người càng ngăm càng giữ nhiều
    const q = (.8 * face + .5 * (1 - face)) * (1 - .75 * sp) * (1 - .85 * cold), ds = face * clamp((K.L - 6 - a[0]) / 14, 0, 1) * clamp((Math.hypot(a[1] - oa, a[2] - ob) / (K.C * f * WM + 1) - .95) / .25, 0, 1) * .75, q1 = q * (1 - ds), pa = a[1] * q1 + K.a * f * WM * (1 - q1), pb = a[2] * q1 + K.b * f * WM * (1 - q1), cs = Math.cos(K.turn), sn = Math.sin(K.turn), ka = (pa * cs - pb * sn) * .97, kb = (pa * sn + pb * cs) * .97, k0 = KEEP0 + KEEP1 * K.g, k = clamp(k0 + (.95 - k0) * clamp(K.lit, 0, 1) + keep * .5, 0, 1);
    const wc = 1 + .14 * sd * (1 - sp), ta = (sa + (ka - sa) * k) * wc + K.pink, tb = (sb + (kb - sb) * k) * wc;
    Sp[c] = sp; let da = ta - a[1], db = Math.max(tb, ta * (.8 + .25 * sp)) - a[2]; /* không để da ngả tím */ const l2 = Math.hypot(da, db); const own = clamp((a[2] / Math.max(1, a[1]) - .2) / .4, 0, 1), mx = Math.min(l2 > 7 ? 7 + (l2 - 7) * .85 : l2, 16), lim = l2 > 0 ? 1 - own * (1 - mx / l2) : 1; da *= lim; db *= lim; /* da hồng tím vì đèn sân khấu: không giới hạn, đó là màu đèn chứ không phải màu da */
    let o = fromLab(L, a[1] + da, a[2] + db); /* một kênh màu chạm trần thì giảm đều cả ba, không thì da đỏ cam ngả thành vệt vàng */ for (let z = .85; z > .1 && o.some((v, i) => Math.abs(Math.log(v / Math.max(4, m[i]))) > .5); z -= .15) o = fromLab(L, a[1] + da * z, a[2] + db * z);
    for (let v = 0; v < 3; v++) G[v][c] = clamp(Math.log(o[v] / Math.max(4, m[v])), -.5, .5); W[c] = (m[0] - m[2]) / (.299 * m[0] + .587 * m[1] + .114 * m[2]); { const e = [0, 1, 2].map(v => m[v] * Math.exp(G[v][c])); Wt[c] = (e[0] - e[2]) / (.299 * e[0] + .587 * e[1] + .114 * e[2]); } }
  return { G, W, Kg, Sp, Wt, gw, gh, st, kinds: per.filter((_, i) => !HD[i]?.[3]).map((a, i) => a.length > 3 ? { t: PP[i].t, h: PP[i].h, L: PP[i].L, lit: PP[i].lit } : null) };
}

// Phóng to chỉ vẽ một ô của ảnh: bản đồ khối vẫn phải tính từ CẢ ảnh, nếu không khối sẽ khác lúc xem toàn ảnh
// Loại da từng khuôn mặt (để hiện cho người dùng xem)
export const skinKinds = (base, ai) => sculptOf(base, ai).iv?.kinds || [];
export function hairLitOf(base, ai) { const w = base.width, h = base.height, V = fullView(w, h), M = buildMasks(base, caches(base.data, w, h, V, faceWidth(ai?.faces, V), ai?.faces), ai?.faces, ai?.seg, V); return M.skin ? skinLit(base.data, M.skin) : .85; }
// Mảng loang cỡ má (nám, đỏ, vàng không đều): chênh lệch giữa màu da tại chỗ và màu da vùng rộng quanh nó, tính trên lưới thô, chỉ lấy điểm là da
function blotchMap(s, w, h, M, F) {
  const st = Math.max(1, F / 60), gw = Math.max(2, Math.ceil(w / st)), gh = Math.max(2, Math.ceil(h / st)), n = gw * gh, S = [0, 1, 2, 3].map(() => new Float32Array(n)), q = Math.max(1, Math.floor(st / 4)), NC = new Float32Array(n); let any = 0;
  for (let y = 0; y < h; y += q) { const gy = Math.min(gh - 1, y / st | 0) * gw; for (let x = 0; x < w; x += q) { NC[gy + Math.min(gw - 1, x / st | 0)]++; const j = y * w + x, ov = M.oval ? M.oval[j] : 0, k = (M.skin ? M.skin[j] : 0) * (M.faceSp ? 1 - clamp(ov - M.faceSp[j], 0, 1) : 1); if (k < .7) continue; const i = j * 4, g = gy + Math.min(gw - 1, x / st | 0); S[0][g] += s[i] * k; S[1][g] += s[i + 1] * k; S[2][g] += s[i + 2] * k; S[3][g] += k; any++; } }
  if (any < 60) return null; for (const a of S) for (let g = 0; g < n; g++) a[g] /= NC[g] || 1; // chia theo số điểm thật của từng ô: ô to ô nhỏ xen kẽ không thành sọc
  const b = (a, r, k) => { for (let i = 0; i < k; i++) a = blur1(a, gw, gh, r); return a; }, f = S.map(a => b(a, 1, 1)), W = S.map(a => b(a, 11, 2)), D = [0, 1, 2].map(() => new Float32Array(n));
  for (let g = 0; g < n; g++) { if (f[3][g] < .04) continue; const e0 = clamp((f[3][g] - .55) / .35, 0, 1), e = e0 * e0 * (3 - 2 * e0) * clamp(W[3][g] / .22, 0, 1); /* sát mép da (môi, áo, tóc, phông) thì không san: ở đó màu bị lẫn */ for (let c = 0; c < 3; c++) D[c][g] = Math.log((f[c][g] / f[3][g] + 4) / (W[c][g] / (W[3][g] + 1e-6) + 4)) * e; }
  for (let g = 0; g < n; g++) { const l = .3 * D[0][g] + .59 * D[1][g] + .11 * D[2][g]; for (let c = 0; c < 3; c++) D[c][g] = .13 * Math.tanh((D[c][g] - l) / .13); const z = D[3] ||= new Float32Array(n); z[g] = l < 0 ? .3 * Math.tanh(l / .3) : l; } // D[0..2]: lệch sắc, D[3]: lệch sáng
  // D[4]: phần độ sáng được san. Tính sẵn trên lưới rồi làm mềm: tính theo từng điểm thì ranh giới “nám hay bóng” đổi đột ngột, cạnh rãnh cười hiện thành đường gờ sáng
  { const q = new Float32Array(n); for (let g = 0; g < n; g++) { const d0 = D[0][g], d1 = D[1][g], d2 = D[2][g], l = D[3][g], pg = clamp((Math.abs(d0 - d2) + Math.abs(d0 - d1) * .6 - .025 - .3 * Math.abs(l)) * 9, 0, 1); /* sẫm mà đậm sắc = nám, thâm; sẫm mà không đổi sắc = bóng khối */ q[g] = l < 0 ? l * (.06 + .94 * pg) : 0; } D[4] = b(q, 2, 2); }
  return { D, gw, gh, st };
}
export function sculptOf(base, ai, keep = 0) { const w = base.width, h = base.height, V = fullView(w, h), fw = faceWidth(ai?.faces, V), C = caches(base.data, w, h, V, fw, ai?.faces), M = buildMasks(base, C, ai?.faces, ai?.seg, V); const bt = blotchMap(base.data, w, h, M, fw || Math.min(w, h) * .16); return { ...sculptMap(base.data, w, h, M, ai?.faces, V, fw), w, bt, iv: ivoryMap(base.data, w, h, M, fw || Math.min(w, h) * .16, headsOf(ai?.faces, V, ai?.heads), keep) }; }

// Da sần tới đâu (0…1) theo từng vùng: biên độ trung bình của lớp vân cỡ vừa (to hơn lỗ chân lông, nhỏ hơn mảng loang).
// Da vốn mịn thì bằng 0 → giữ y nguyên; da thô, lỗ chân lông to thì làm mịn lớp này mạnh tay hơn, lỗ chân lông li ti vẫn để nguyên
function roughMap(Sm, M2, skin, w, h, F, V) {
  const st = Math.max(2, F / 36), ox = ((V.ox % st) + st) % st, oy = ((V.oy % st) + st) % st, gw = Math.ceil((w + ox) / st) + 1, gh = Math.ceil((h + oy) / st) + 1, A = new Float32Array(gw * gh), W = new Float32Array(gw * gh), q = Math.max(1, F / 400 | 0);
  for (let y = 0; y < h; y += q) { const gy = ((y + oy) / st | 0) * gw; for (let x = 0; x < w; x += q) { const j = y * w + x; if (skin[j] < .9) continue; const i = j * 4, d = Math.abs(.299 * (Sm[i] - M2[i]) + .587 * (Sm[i + 1] - M2[i + 1]) + .114 * (Sm[i + 2] - M2[i + 2])); if (d > 11) continue; /* mép, nếp gấp */ const g = gy + ((x + ox) / st | 0), l = clamp((.299 * M2[i] + .587 * M2[i + 1] + .114 * M2[i + 2]) / 150, .35, 1); A[g] += d / l; W[g]++; } }
  const b = a => blur1(blur1(a, gw, gh, 3), gw, gh, 3), a = b(A), c = b(W); let any = false; for (let g = 0; g < a.length; g++) { a[g] = c[g] > .5 ? clamp((a[g] / c[g] - .85) / 1.5, 0, 1) : 0; if (a[g] > .02) any = true; }
  return any ? { D: a, gw, gh, st, ox, oy } : null;
}
let ruU = 0; // độ sần tại điểm roughA() vừa tính
// Lỗ chân lông: da mịn giữ nguyên 100%. Da sần thì dịu bớt một phần; kéo "Giữ kết cấu" xuống dưới 50 thì mờ dần theo ý người chỉnh. Nét mạnh (lông mi, tóc, mép) không đụng
const poreA = (R, d, sm, tex) => Math.min(.75, sm * ((R ? ruU * .36 * Math.min(1, 2 * (1 - tex)) : 0) + Math.max(0, .5 - tex) * 1.3)) * Math.exp(-(d * d) / (800 + 4000 * Math.max(0, .5 - tex)));
function roughA(R, x, y, d, k1, sm, tex) {
  const X = clamp((x + .5 + R.ox) / R.st - .5, 0, R.gw - 1.001), Y = clamp((y + .5 + R.oy) / R.st - .5, 0, R.gh - 1.001), q = X | 0, z = Y | 0, t = X - q, v = Y - z, o = z * R.gw + q, D = R.D, u = (D[o] * (1 - t) + D[o + 1] * t) * (1 - v) + (D[o + R.gw] * (1 - t) + D[o + R.gw + 1] * t) * v;
  ruU = u; return Math.min(.92, k1 + u * sm * .95 * Math.min(1, 2 * (1 - tex))) * Math.exp(-(d * d) / (72 + 110 * u));
}

// ---------- Vòng lặp điểm ảnh ----------
const spotThr = v => 15 - 12.5 * v ** .7; // thanh trượt → độ nổi tối thiểu của nốt bị xóa
// Trang điểm cho một điểm ảnh. Tách khỏi process(): hàm đó dài quá thì trình duyệt không tối ưu nữa, kéo thanh chậm gấp nhiều lần
const PX = new Float64Array(3);
function mkPix(o, i, j, lpv, mk, MK, Lp, s, Sm, B) {
      let r = o[0], g = o[1], b = o[2];
      const tint = (C, q, ls) => { if (q <= 0) return; const l = .299 * r + .587 * g + .114 * b, lc = .299 * C[0] + .587 * C[1] + .114 * C[2] + 1, s = l * ls / lc; r += (C[0] * s - r) * q; g += (C[1] * s - g) * q; b += (C[2] * s - b) * q; };
      const lpm = MK.lipOff ? lpv * (1 - MK.lipOff[j]) : lpv;
      if (mk.lip && Lp) { const q = lpm * mk.lip; tint(mk.L, q * .9, .92 * mk.ld); }
      const gq = lpm * mk.gl;
      if (mk.om && Lp) tint(mk.L, lpm * MK.lipin[j] * mk.om * .9, .78 + .1 * Math.max(0, 1 - mk.ld));
      // bóng môi: vệt sáng ướt mọc từ chỗ môi vốn bắt sáng (so với vùng môi quanh nó, không theo ngưỡng cứng) → môi sẫm hay sáng đều có
      if (gq > 0) { const l0 = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2], lb = .299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2], l1 = .299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2], t = clamp((l0 * .6 + l1 * .4 - lb * .86) / (lb * .36 + 1), 0, 1), sp = t * t * gq * .5, dp = (1 - t) * gq * .06; r += (255 - r) * sp - r * dp; g += (255 - g) * sp - g * dp; b += (255 - b) * sp - b * dp; }
      if (mk.ll) { const q = MK.lipline[j] * mk.ll * .7; tint(mk.L, q, .62); }
      if (mk.bl) tint(mk.Bc, MK.blush[j] * mk.bl * .42, 1);
      if (mk.la) { const q = MK.lash[j] * mk.la; r *= 1 - q * .85; g *= 1 - q * .86; b *= 1 - q * .85; }
      if (mk.ae) { const q = MK.aegyo[j] * mk.ae * .5; r += (255 - r) * q * .32; g += (255 - g) * q * .26; b += (255 - b) * q * .28; }
      if (mk.sh) tint(mk.Sc, MK.shadow[j] * mk.sh * .9, .9 * mk.sd);
      if (mk.li) { const q = MK.liner[j] * mk.li * 1.05; r *= 1 - q * .85; g *= 1 - q * .87; b *= 1 - q * .87; }
      if (mk.br) { const q = MK.brow[j] * mk.br; tint(mk.Br, q * .6, .74); r *= 1 - q * .22; g *= 1 - q * .24; b *= 1 - q * .24; }
      if (mk.co) { const q = MK.contour[j] * mk.co * .2; r *= 1 - q * .9; g *= 1 - q; b *= 1 - q * 1.05; }
      if (mk.hi) { const q = MK.high[j] * mk.hi * .16; r += (255 - r) * q; g += (255 - g) * q; b += (255 - b) * q * .95; }
      o[0] = r; o[1] = g; o[2] = b;
}
// Tra bảng màu 3D cho một điểm
function gridAt(G, r, g, b, o) {
  const N1 = GN - 1, sc = N1 / 255, fr = r * sc, fg = g * sc, fb = b * sc, x0 = fr >= N1 ? N1 - 1 : fr | 0, y0 = fg >= N1 ? N1 - 1 : fg | 0, z0 = fb >= N1 ? N1 - 1 : fb | 0, ax = fr - x0, ay = fg - y0, az = fb - z0, a = ((z0 * GN + y0) * GN + x0) * 3, Y = GN * 3, Z = GN * GN * 3;
  for (let c = 0; c < 3; c++) { const q = a + c; o[c] = ((G[q] * (1 - ax) + G[q + 3] * ax) * (1 - ay) + (G[q + Y] * (1 - ax) + G[q + Y + 3] * ax) * ay) * (1 - az) + ((G[q + Z] * (1 - ax) + G[q + Z + 3] * ax) * (1 - ay) + (G[q + Y + Z] * (1 - ax) + G[q + Y + Z + 3] * ax) * ay) * az; }
}
// Điểm nào có dính tới da, môi, mắt, trang điểm… Ngoài những chỗ này thì các thanh làm đẹp không đổi gì → khỏi tính, kéo thanh mượt hơn nhiều
function actMask(M, n, HR) {
  const FX = M.fxOn, MK = M.mk, k = (FX ? M.fxk : '') + '|' + (MK ? MK.k : '-') + (HR ? 'h' + M.hairK : ''); if (M.act && M.actK === k && M.act.length === n && M.actFX === FX && M.actMK === MK) return M.act;
  const a = new Uint8Array(n), L = [M.skin, M.tone, M.face, M.oval, M.under, M.naso, M.teeth, M.eyes, M.lips, M.brow, HR, ...(FX ? Object.values(FX) : []), ...(MK ? Object.values(MK) : [])].filter(q => q?.length === n && typeof q !== 'string');
  for (const q of L) for (let j = 0; j < n; j++) if (q[j]) a[j] = 1; M.actK = k; M.actFX = FX; M.actMK = MK; return M.act = a;
}
// Chép sẵn các điểm không phải tính (có đổi màu cả ảnh thì tra bảng màu), trả về: từ mỗi điểm, điểm cần tính kế tiếp trong hàng
function actSkip(M, w, h, s, D, grid) {
  const a = M.act, n = w * h; if (!M.actN || M.actN.of !== a) { const q = new Int32Array(n); for (let y = h - 1; y >= 0; y--) for (let j = (y + 1) * w - 1, z = (y + 1) * w, e = y * w; j >= e; j--) { if (a[j]) z = j; q[j] = z; } M.actN = q; q.of = a; }
  if (!grid) { D.set(s); for (let i = 3; i < D.length; i += 4) D[i] = 255; } else gridFill(grid, a, s, D, n); return M.actN;
}
function gridFill(grid, a, s, D, n) { const P = [0, 0, 0]; let last = -1; for (let j = 0, i = 0; j < n; j++, i += 4) { if (a && a[j]) continue; const c = s[i] << 16 | s[i + 1] << 8 | s[i + 2]; if (c !== last) { last = c; gridAt(grid, s[i], s[i + 1], s[i + 2], P); } D[i] = P[0]; D[i + 1] = P[1]; D[i + 2] = P[2]; D[i + 3] = 255; } }
// Da kem hồng cho một điểm. Tách khỏi vòng lặp chính: hàm process dài quá ~60 nghìn mã lệnh thì trình duyệt KHÔNG tối ưu nữa, chậm gấp 6 lần
function ivPix(o, IV, x, y, i, kt, kl, ivA, s, Sm, B) {
  let r = o[0], g = o[1], b = o[2]; const X = clamp((x + .5 + (IV.ox || 0)) / IV.st - .5, 0, IV.gw - 1), Y0 = clamp((y + .5 + (IV.oy || 0)) / IV.st - .5, 0, IV.gh - 1), q = X | 0, z = Y0 | 0, q1 = Math.min(IV.gw - 1, q + 1), z0 = z * IV.gw, z1 = Math.min(IV.gh - 1, z + 1) * IV.gw, t = X - q, v = Y0 - z, a00 = (1 - t) * (1 - v), a10 = t * (1 - v), a01 = (1 - t) * v, a11 = t * v, at = D => D[z0 + q] * a00 + D[z0 + q1] * a10 + D[z1 + q] * a01 + D[z1 + q1] * a11;
      const l = .299 * r + .587 * g + .114 * b + .5, eg = kt < .97 ? 1 - kt : 0, o0 = Math.abs((B[i] - B[i + 2]) / (.299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2] + 1) - at(IV.W)), off = eg ? o0 + (Math.abs((Sm[i] - Sm[i + 2]) / (.299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2] + 1) - at(IV.W)) - o0) * Math.min(1, eg * 2) : o0, a = ivA * kt * clamp(3 - 1.3 * Math.min(1, eg * 2) - off / (.22 + .3 * at(IV.Sp)), 0, 1), hi = clamp((255 - Math.max(r, g, b) + (.299 * (s[i] - Sm[i]) + .587 * (s[i + 1] - Sm[i + 1]) + .114 * (s[i + 2] - Sm[i + 2])) * .8) / 40, 0, 1);
      if (a > 0) { // đèn màu lạnh (tím, xanh) chỉ hắt một phần mặt: điểm nào ám nhiều thì bù nhiều, điểm không ám thì thôi. Bù đều cả ô thì mí mắt, thái dương ngả vàng
        const w0 = at(IV.W), dw = at(IV.Wt) - w0, cz = clamp((dw - .1) / .14, 0, 1); let cf = 1, gm = 0; if (cz > 0) { const wp = (Sm[i] - Sm[i + 2]) / (.299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2] + 1); cf = 1 + (clamp((w0 + dw - wp) / dw, 0, 1.4) - 1) * cz; gm = .299 * at(IV.G[0]) + .587 * at(IV.G[1]) + .114 * at(IV.G[2]); }
        const e = v => { const t = (cz > 0 ? gm + (at(IV.G[v]) - gm) * cf : at(IV.G[v])) * a; return Math.exp(t > 0 ? t * hi : t); }; r = Math.min(255, r * e(0)); g = Math.min(255, g * e(1)); b = Math.min(255, b * e(2)); }
      if (kl > .02) { const t0 = at(IV.G[0]), t1 = at(IV.G[1]), t2 = at(IV.G[2]), m = .299 * t0 + .587 * t1 + .114 * t2, k = ivA * kl * .7 * clamp((m - t2) / .05, 0, 1); /* chỉ khi da được khử ám lạnh; ảnh bình thường môi giữ nguyên độ thắm */ r = Math.min(255, r * Math.exp((t0 - m) * k)); g = Math.min(255, g * Math.exp((t1 - m) * k)); b = Math.min(255, b * Math.exp((t2 - m) * k)); }
  o[0] = r; o[1] = g; o[2] = b;
}
// răng càng ố vàng thì khử càng mạnh; răng vốn trắng chỉ đổi nhẹ như cũ
// Bớt bóng dầu cho một điểm. Hai việc tách riêng: trả sắc da cho chỗ bóng bị nhợt (làm gần đủ), và hạ sáng (theo mức kéo, vẫn chừa lại ánh bóng tự nhiên).
// Trước đây gộp làm một nên kéo vừa phải thì mảng bóng trên da ngăm hạ sáng mà vẫn nhợt hồng, nhìn như miếng dán
function shinePix(o, R3, i, shn, k, s, Sm, B, BB) {
  let r = o[0], g = o[1], b = o[2]; const l = .299 * r + .587 * g + .114 * b;
  if (R3) { const lw = .299 * BB[i] + .587 * BB[i + 1] + .114 * BB[i + 2], hi = clamp((shn - .5) * 2, 0, 1), th = R3[3] * (1.12 - .07 * hi), t = Math.min(th + Math.max(0, lw - th) * (.7 - .25 * hi), 235), ex = l - t; if (!(ex > 0)) return;
    const c0 = (R3[0] - R3[2]) / R3[3], sp = clamp((c0 - (Sm[i] - Sm[i + 2]) / (l + 1)) / (Math.abs(c0) * .35 + .02), 0, 1), /* bóng dầu = sáng gắt và nhạt màu; nắng chiếu vẫn đậm sắc da thì giữ */ q = k * clamp(ex / (34 - 14 * hi), 0, 1), a = shn * q * (.25 + .65 * sp), l2 = l + (t + ex * .42 - l) * a, z = l2 / l, hf = (.299 * (s[i] - Sm[i]) + .587 * (s[i + 1] - Sm[i + 1]) + .114 * (s[i + 2] - Sm[i + 2])) * a * (1 - z) * clamp(1 - Math.abs(s[i + 1] - Sm[i + 1]) / 24, 0, 1);
    const u = clamp((255 - l2) / (255 - R3[3] + 1), 0, 1), f = l2 / R3[3], m = l2, w = Math.min(.9, shn * 1.9) * (1 - .25 * hi) * sp * k * clamp(ex / 20, 0, 1), sat = .35 + .65 * u; // càng sáng thì da càng nhạt màu một cách tự nhiên
    r = r * z + (m + (R3[0] * f - m) * sat - r * z) * w + hf; g = g * z + (m + (R3[1] * f - m) * sat - g * z) * w + hf; b = b * z + (m + (R3[2] * f - m) * sat - b * z) * w + hf; }
  else if (l > 165) { // da ngoài khung mặt (trán sát tóc, cổ, ngực): chỉ hạ đốm sáng hơn hẳn da quanh nó, không kéo về bản mờ → vân da còn nguyên, mép không nhòe
    const ls = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2], lw = .299 * BB[i] + .587 * BB[i + 1] + .114 * BB[i + 2], ex = Math.max(0, ls - Math.max(165, lw * 1.02)), d = shn * k * ex * .75 * (1 - .7 * clamp((ls - 222) / 26, 0, 1)) /* cháy trắng thì không còn sắc da, hạ xuống chỉ thành xám */, z = clamp(1 - d / (ls + 1), .7, 1); r *= z; g *= z; b *= z; } else return;
  o[0] = r; o[1] = g; o[2] = b;
}
// Nọng cằm: nọng lộ ra vì nó là một gờ sáng nằm giữa hai nếp tối → san gờ và nếp về một mức, rồi hạ cả vùng xuống độ tối tự nhiên của gầm hàm.
// Cổ vốn đã tối thì không tô thêm (trước đây cứ vẽ một vệt bóng nên thành vết lem)
function chinPix(o, m, R3, i, B, BB) {
  if (!BB) return; const lb = .299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2] + 6, lw = .299 * BB[i] + .587 * BB[i + 1] + .114 * BB[i + 2] + 6, e = Math.log(lw / lb), a = Math.min(.9, m * 1.15) * clamp((.5 - Math.abs(e)) / .2, 0, 1);
  const d = Math.max(0, Math.log(lw / ((R3 ? R3[3] : lw) * .66 + 6))), z = e * a - .34 * Math.tanh(d * .9 / .34) * m;
  o[0] *= Math.exp(z * (z < 0 ? .9 : 1)); o[1] *= Math.exp(z); o[2] *= Math.exp(z * (z < 0 ? 1.06 : 1));
}
function teethPix(o, q, i, Sm, ok) {
  const r = o[0], g = o[1], b = o[2], l = .299 * r + .587 * g + .114 * b; if (b - r > l * .18) return; const ls = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2] + 1, rd = (Sm[i] - Sm[i + 1]) / ls, m = q * Math.max(ok, clamp((l - 55) / 55, 0, 1) * clamp((.24 - rd) / .1, 0, 1)); if (!(m > 0)) return;
  const ex = clamp(((Sm[i] + Sm[i + 1]) / 2 - Sm[i + 2]) / ls / .3 - .55, 0, 1), d = Math.min(.83, m * (.66 + 1.1 * ex)), db = Math.min(.85, m * (.72 + 1.1 * ex)), t = l + Math.min((238 - l) * .22, l * .24) * m;
  o[0] = t + (r - l) * (1 - d) + 2.5 * m; o[1] = t + (g - l) * (1 - d) + .5 * m; o[2] = t + (b - l) * (1 - db) - 3.5 * m;
}
export function process(src, C, M, p, dst, grid, V) {
  const { width: w, height: h, data: s } = src, D = dst.data, { B, Sm } = C, deep = isDeep(D);
  const tex = (p.texture ?? 60) / 100, sgr = (p.skinGrain || 0) / 100 * 14, MK = M.mk, mk = MK ? { lip: p.mkLip / 100, gl: p.mkGloss / 100, bl: p.mkBlush / 100, sh: p.mkShadow / 100, li: p.mkLiner / 100, br: p.mkBrow / 100, co: p.mkContour / 100, hi: p.mkHigh / 100, L: hex3(p.mkLipC || '#c8324a'), Bc: hex3(p.mkBlushC || '#f2788c'), Sc: hex3(p.mkShadowC || '#b46e5a'), Br: hex3(p.mkBrowC || '#4a3428'), om: (p.mkOmbre || 0) / 100, ll: (p.mkLipLine || 0) / 100, la: (p.mkLash || 0) / 100, ae: (p.mkAegyo || 0) / 100 } : null, /* màu son, phấn mắt trầm thì phải tối theo, không thì thành hồng chói */ mkDk = (C, a, e, lo, up) => clamp((.299 * C[0] + .587 * C[1] + .114 * C[2]) / a, lo, up) ** e,
    dbA = (p.db || 0) / 100 * .75, clr = (p.clear || 0) / 100, BB = C.BB, sm = p.smooth / 100, wr = p.wrinkle / 100, dk = p.dark / 100, ev = p.even / 100, sf = (p.skinFin || 0) / 100, shn = Math.max(p.shine / 100, -sf * .85), FX = M.fxOn, WX = FX?.wx, BG = FX?.bag, bga = (p.eyeBag || 0) / 100, CH = FX?.chin, cha = (p.dblChin || 0) / 100, IR = FX?.iris, EY = FX?.eye, CT = FX?.cat, irA = (p.irisL || 0) / 100, ewA = (p.eyeWhite || 0) / 100, evA = (p.eyeVein || 0) / 100, caA = (p.catchl || 0) / 100,
    ws = p.whiten / 100, ro = p.rosy / 100, gl = p.glow / 100 * .45, sh = p.sharp / 100 * 1.6, cl = p.clarity / 100 * .9,
    hl = p.highlights / 100, sd = p.shadows / 100, dh = (p.dehaze || 0) / 100, nl = (p.nrL || 0) / 100, nc = (p.nrC || 0) / 100, eb = p.eyebright / 100, tw = p.teeth / 100, lc = p.lipcolor / 100,
    vg = p.vig / 100 * .75, gn = p.grain / 100 * 28, sig = 2 * (10 + sm * 8) ** 2, sigW = 2 * 22 ** 2, XS = new Float32Array(256), XW = new Float32Array(256);
  for (let v = 0; v < 256; v++) { XS[v] = sm * .92 * Math.exp(-(v * v) / sig); XW[v] = wr * .95 * Math.exp(-(v * v) / sigW); }
  const ST = p.structure ? C.ST : null, stA = (p.structure || 0) / 100 * 1.3, clM = p.clarM || 'nat';
  const NS = M.nose, BI = M.browI, BR = M.browRef, BFA = M.browF, BW = M.brow, tn = ws > 0 || ro > 0 || clr > 0;
  const BT = (sm > 0 || ev > 0) ? C.BT : null, btC = Math.min(.92, sm * 1.05 + ev * .45), btL = Math.min(.95, sm * 1.15 + ev * .3);
  const VT = vg ? vigTable(w, h, V, p.vigM, p.crop) : null, Sk = M.skin, Tn = M.tone || M.skin, UI = M.underI, UR = M.underRef, FI = M.faceI, FR = M.faceRef, F = M.face, U = M.under, N = M.naso, T = M.teeth, E = M.eyes, TO = M.teethOK, Lp = M.lips, only = p.skinOnly;
  const N1 = GN - 1, sc = N1 / 255, M2 = C.M2, FW = C.fw || 800;
  // tách tần số: HF = lỗ chân lông (luôn giữ) · M1 = vân / sần nhỏ · MB = loang màu, mảng sáng tối nhỏ · B = khối mặt (giữ)
  const HR = M.hair && (p.hairL || p.hairShine || p.hairD || p.hairGrey || p.hairDye) ? M.hair : null, hrL = (p.hairL || 0) / 100, hrS = (p.hairShine || 0) / 100, hrD = (p.hairD || 0) / 100, hrG = (p.hairGrey || 0) / 100, hrT = (p.hairDye || 0) / 100, hrC = hex3(p.hairC || '#5a3a28'), hrY = .299 * hrC[0] + .587 * hrC[1] + .114 * hrC[2] + 1, hrG0 = HR && hrT ? HR.lum : null, hrE = hrG0 && hrY > 80 ? hrG0 : null, hrX = .45 * hrY * (M.hairLit || 1); // hrX: tóc tối hơn mức này thì nâng lên cho ra đúng màu nhuộm (tóc đen lên được vàng, nâu sáng)
  if (mk) { mk.ld = mkDk(mk.L, 108, .85, .5, 1.35); mk.sd = mkDk(mk.Sc, 140, .7, .5, 1); }
  const RU = sm > 0 ? C.RU : null; const smT = 2 * (8 + 7 * sm) ** 2, k1max = .7 * sm * (1 - tex), kBmax = .85 * sm, dbT = 2 * 14 ** 2, dbM = (p.db || 0) / 100;
  const hk = hl < 0 && (p.tv || 1) >= 2 ? (1 / (1 + .33 * hl)) ** 4 - 1 : 0; // hạ vùng sáng: nén mềm, chỗ sáng hơn luôn vẫn sáng hơn (không thành mảng xám)
  const lam = Math.max(1, FW * .0028), gAmp = sgr > 0 ? (p.skinGrain || 0) / 100 * 2.4 : 0;
  const vn = (X, Y) => { const xi = Math.floor(X), yi = Math.floor(Y), fx = X - xi, fy = Y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), H2 = (a, b) => { let t = Math.imul(a, 374761393) + Math.imul(b, 668265263) | 0; t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) & 1023) / 511.5 - 1; };
    const a = H2(xi, yi), b = H2(xi + 1, yi), c = H2(xi, yi + 1), d = H2(xi + 1, yi + 1); return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy; };
  const GR = gn > 0 ? grainOf(w, V) : null, SC = (p.sculpt || 0) > 0 ? C.SC : null, scA = (p.sculpt || 0) / 100 * 1.75, IV = (p.ivory || 0) > 0 ? C.IV : null, KG = (p.whiten > 0 || p.skinGuard > 0) && C.IV ? C.IV : null, sgd = KG ? (p.skinGuard || 0) / 100 : 0, ivA = 1 - (1 - Math.min(100, p.ivory || 0) / 100) ** 1.3; const AC = only && Sk && !(HR && hrT) && !ST && !deep && !(nl > 0 || nc > 0 || cl !== 0 || sh > 0 || hl || sd || dh || gl > 0 || VT || gn > 0) ? actMask(M, w * h, HR) : null;
  let sy0 = 0, sy1 = 0, sty = 0;
  // MỘT vòng chạy liền cả ảnh (không lồng hàng / cột): vòng lồng thì mỗi hàng máy lại phải bỏ bản đã tối ưu, chậm gấp nhiều lần
  const NX = AC ? actSkip(M, w, h, s, D, grid) : null;
  for (let y = 0, x = 0, i = 0, j = 0, n = w * h; j < n; x++, i += 4, j++) { if (x === w) { x = 0; y++; } if (x === 0) { if (GR) GR.row(y); if (SC) { const Y = clamp((y + .5 + (SC.oy || 0)) / SC.st - .5, 0, SC.gh - 1), q = Math.min(SC.gh - 1, Y | 0); sy0 = q * SC.gw; sy1 = Math.min(SC.gh - 1, q + 1) * SC.gw; sty = Y - q; } }
    if (NX && NX[j] > j) { const z = NX[j] - j - 1; x += z; i += z * 4; j += z; continue; } // nhảy thẳng tới điểm kế tiếp cần tính
    const k = only ? Sk[j] : 1; let kt = only ? Tn[j] : 1, r = s[i], g = s[i + 1], b = s[i + 2], kb = 1;
    if (BW && (kt > 0 || k > 0) && BW[j] > .02 && BI && BI[j]) { const R3 = BR[BI[j] - 1], l = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2]; const bw = BFA[BI[j] - 1] * Math.min(1, BW[j] * 1.4) * clamp((R3 * .86 - l) / (R3 * .26), 0, 1); kt *= 1 - .88 * bw; kb = 1 - .8 * bw; } // sợi lông mày giữ độ đậm thật, da giữa các sợi vẫn đổi theo mặt
    const mx0 = tn ? Math.max(r, g, b) : 0;
    // giảm nhiễu: độ sáng (làm mịn chỗ phẳng, giữ mép) và màu (bỏ đốm màu lấm tấm, giữ độ sáng)
    if (nl > 0) { const d = (.299 * (r - Sm[i]) + .587 * (g - Sm[i + 1]) + .114 * (b - Sm[i + 2])), sg = 4 + nl * 12, wn = nl * .9 * Math.exp(-d * d / (2 * sg * sg)); r += (Sm[i] - r) * wn; g += (Sm[i + 1] - g) * wn; b += (Sm[i + 2] - b) * wn; }
    if (nc > 0) { const Y = .299 * r + .587 * g + .114 * b, Yb = .299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2], dl = Y - Yb, wc = nc * .85 * Math.exp(-dl * dl / 1800); r += (Y + B[i] - Yb - r) * wc; g += (Y + B[i + 1] - Yb - g) * wc; b += (Y + B[i + 2] - Yb - b) * wc; }
    // Mịn da kiểu tách tần số: làm phẳng vết sần/loang màu (tần số vừa) nhưng giữ lỗ chân lông (tần số cao) → không bị bệt, không nhòe
    // Mịn da kiểu tách tần số (như thợ retouch): làm phẳng loang màu / sần (MB, M1) theo mức, KHÔNG đụng lỗ chân lông (HF)
    // chỗ có cấu trúc rõ (mép mũi, nếp mí, viền môi) tự giảm làm mịn → không bị bệt, không lem
    if (sm > 0 && k > 0 && M2) { const mb0 = M2[i] - B[i], mb1 = M2[i + 1] - B[i + 1], mb2 = M2[i + 2] - B[i + 2], ml = .299 * mb0 + .587 * mb1 + .114 * mb2, we = Math.exp(-(ml * ml) / smT) * k * kb;
      const m0 = Sm[i] - M2[i], m1 = Sm[i + 1] - M2[i + 1], m2 = Sm[i + 2] - M2[i + 2], m1l = .299 * m0 + .587 * m1 + .114 * m2, aB = kBmax * we, a1 = (RU ? roughA(RU, x, y, m1l, k1max, sm, tex) : k1max * Math.exp(-(m1l * m1l) / 72)) * k * kb;
      const nb = (1 - .45 * clamp(Math.abs(ml) / 7, 0, 1)) * (NS ? 1 - .7 * NS[j] : 1), /* gợn sáng tối càng mạnh càng giống khối thật → san nhẹ tay phần sáng, phần sắc vẫn san đủ */ mk = ml * (1 - nb); const ph = 1 - .85 * clamp(((mb2 - mb1) - .4) / 2.2, 0, 1) * clamp((ml + 3) / 3, 0, 1); /* má hồng, sắc hồng nhẹ: giữ */ r -= (mb0 - mk) * aB * ph + m0 * a1; g -= (mb1 - mk) * aB * ph + m1 * a1; b -= (mb2 - mk) * aB * ph + m2 * a1; if (RU || tex < .5) { const h0 = s[i] - Sm[i], h1 = s[i + 1] - Sm[i + 1], h2 = s[i + 2] - Sm[i + 2], aH = poreA(RU, .299 * h0 + .587 * h1 + .114 * h2, sm, tex) * k * kb; r -= h0 * aH; g -= h1 * aH; b -= h2 * aH; } }
    // xóa nếp nhăn / rãnh cười: chỉ nâng phần TỐI của nếp (dải vừa), giữ lỗ chân lông
    if (wr > 0 && F && BB && (F[j] > 0 || U[j] > 0 || N[j] > 0)) { const nu = Math.max(U[j], N[j]), m = Math.max(F[j] * .6, nu) * Math.max(k, U[j]); if (m > 0) { const wq = .3 + .45 * nu, t0 = B[i] + (BB[i] - B[i]) * wq - Sm[i], t1 = B[i + 1] + (BB[i + 1] - B[i + 1]) * wq - Sm[i + 1], t2 = B[i + 2] + (BB[i + 2] - B[i + 2]) * wq - Sm[i + 2], dl = .299 * t0 + .587 * t1 + .114 * t2; if (dl > 0) { const q = wr * m * .9 * Math.min(1, 40 / dl) * clamp((80 - dl) / 35, 0, 1); /* quá tối = gọng kính, tóc */ r += t0 * q; g += t1 * q; b += t2 * q; if (nu > .1) { const e = Math.max(0, .299 * (Sm[i] - s[i]) + .587 * (Sm[i + 1] - s[i + 1]) + .114 * (Sm[i + 2] - s[i + 2]) - 2) * Math.min(.85, wr * 1.9) * nu * clamp((55 - dl) / 25, 0, 1); r += e; g += e; b += e; } } } } // kéo cả màu về da quanh nếp → không bị vệt cam
    // nếp nhăn từng vùng: nâng rãnh tối về màu da quanh nó, hạ nhẹ gờ sáng cạnh rãnh; tóc mái, chân mày (quá tối) không đụng
    if (WX && WX[j] > 0) { const m = WX[j] * Math.max(Tn[j], Sk[j]); if (m > 0) { const t0 = B[i] + (BB[i] - B[i]) * .75 - Sm[i], t1 = B[i + 1] + (BB[i + 1] - B[i + 1]) * .75 - Sm[i + 1], t2 = B[i + 2] + (BB[i + 2] - B[i + 2]) * .75 - Sm[i + 2], dl = .299 * t0 + .587 * t1 + .114 * t2, q = m * (dl > 0 ? .92 * clamp((75 - dl) / 30, 0, 1) : .45 * clamp((30 + dl) / 15, 0, 1)); r += t0 * q; g += t1 * q; b += t2 * q; } }
    // bọng mắt: san chỗ phồng sáng và rãnh tối dưới nó về cùng độ sáng (nhân tỉ lệ, giữ sắc da và vân da)
    if (BG && BG[j] > 0) { const m = BG[j] * bga * Math.max(Tn[j], Sk[j]); if (m > 0) { const lb = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2] + 2, lw = .299 * BB[i] + .587 * BB[i + 1] + .114 * BB[i + 2] + 2, f = clamp(lw / lb, .86, 1.35), z = 1 + (f - 1) * m * .85 * clamp((lb / lw - .45) / .15, 0, 1); r *= z; g *= z; b *= z; } }
    if (CH && CH[j] > 0) { PX[0] = r; PX[1] = g; PX[2] = b; chinPix(PX, CH[j] * cha, FX.chinI[j] ? FR[FX.chinI[j] - 1] : null, i, B, BB); r = PX[0]; g = PX[1]; b = PX[2]; }
    // quầng thâm: nâng mảng tối dưới mắt về đúng màu da má bên dưới (chỉ phần mảng, giữ nguyên vân da)
    if (dk > 0 && U && U[j] > 0 && UI[j]) { const R3 = UR[UI[j] - 1], u = U[j] * dk * .9 * kb, d0 = R3[0] - B[i], d1 = R3[1] - B[i + 1], d2 = R3[2] - B[i + 2], dl = .299 * d0 + .587 * d1 + .114 * d2; if (dl > 0) { const q = u * Math.min(1, 42 / dl) * clamp(((.299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2]) / (.299 * R3[0] + .587 * R3[1] + .114 * R3[2] + 1) - .4) / .2, 0, 1); /* tối hẳn = lông mi, kẻ mắt: giữ nguyên */ r += clamp(d0, -8, 90) * q; g += clamp(d1, -8, 90) * q; b += clamp(d2, -8, 90) * q; } }
    // san mảng loang cỡ má: kéo sắc da về màu chung quanh, độ sáng chỉ san một phần để giữ khối
    if (BT && k > 0) { const kf = M.faceSp ? k * (1 - clamp(M.oval[j] - M.faceSp[j], 0, 1)) : k, X = clamp((x + .5 + (BT.ox || 0)) / BT.st - .5, 0, BT.gw - 1.001), Y = clamp((y + .5 + (BT.oy || 0)) / BT.st - .5, 0, BT.gh - 1.001), q = X | 0, z = Y | 0, t = X - q, v = Y - z, o = z * BT.gw + q, at = A => (A[o] * (1 - t) + A[o + 1] * t) * (1 - v) + (A[o + BT.gw] * (1 - t) + A[o + BT.gw + 1] * t) * v, d0 = at(BT.D[0]), d1 = at(BT.D[1]), d2 = at(BT.D[2]), l = at(BT.D[3]), L = l < 0 ? at(BT.D[4]) * btL * (N ? 1 - .7 * N[j] : 1) : l * btL * .1 + at(BT.D[4]) * btL * (N ? 1 - .7 * N[j] : 1), pk = clamp((d2 - d1 - .003) * 42, 0, 1) * clamp((l + .05) / .04, 0, 1), a = btC * kf * (1 - .96 * pk) * (N ? 1 - .6 * N[j] : 1); /* má hồng trang điểm (hồng, không sẫm) thì giữ */
      r *= Math.exp(-d0 * a - L * kf); g *= Math.exp(-d1 * a - L * kf); b *= Math.exp(-d2 * a - L * kf); }
    // Dodge & burn tự động (kiểu retouch Trung Quốc): san phẳng loang sáng/tối cỡ vừa trên da, giữ khối mặt lớn và kết cấu da
    // Dodge & burn tự động (micro D&B kiểu retouch cao cấp): san phẳng ĐỘ SÁNG của các mảng sáng/tối nhỏ (MB) — giữ màu, giữ kết cấu, giữ khối mặt
    if (dbM > 0 && k > 0 && M2) { const ml = .299 * (M2[i] - B[i]) + .587 * (M2[i + 1] - B[i + 1]) + .114 * (M2[i + 2] - B[i + 2]), kn = (NS ? k * (1 - .7 * NS[j]) : k) * kb, q = ml * .75 * dbM * kn * Math.exp(-(ml * ml) / dbT); let d = -q;
      if (BB) d += ((.299 * BB[i] + .587 * BB[i + 1] + .114 * BB[i + 2]) - (.299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2])) * .2 * dbM * kn; const l = .299 * r + .587 * g + .114 * b + 4, f = clamp(1 + d / l, .6, 1.6); r *= f; g *= f; b *= f; } // nhân tỉ lệ (không cộng) → vùng bóng giữ đúng sắc da, không bị xám
    // đánh khối da: nhân tỉ lệ theo bản đồ khối; chỗ đã rất sáng thì nâng ít, chỗ hạ xuống ấm và đậm lên một chút như bóng da thật
    if (SC && Sk[j] > 0) { const X = clamp((x + .5 + (SC.ox || 0)) / SC.st - .5, 0, SC.gw - 1), q = Math.min(SC.gw - 1, X | 0), q1 = Math.min(SC.gw - 1, q + 1), t = X - q, D0 = SC.D; let d = (D0[sy0 + q] * (1 - t) + D0[sy0 + q1] * t) * (1 - sty) + (D0[sy1 + q] * (1 - t) + D0[sy1 + q1] * t) * sty;
      d *= scA * Sk[j] * kb; if (d < 0 && U) d *= 1 - .8 * Math.max(U[j], N ? N[j] : 0); /* không làm đậm bọng mắt, rãnh cười */ { const id = FI ? FI[j] || M.faceW[j] : 0, R3 = id ? 150 + (FR[id - 1][3] - 150) * clamp(M.oval[j] * 1.15, 0, 1) : 150, fr = clamp((R3 - 150) / 60, 0, 1), c = d < 0 ? .27 - .1 * fr : .22 + .08 * fr; d = c * Math.tanh(d / c); if (d < 0) d *= (1 - .22 * fr) * clamp((258 - Math.max(Sm[i], Sm[i + 1], Sm[i + 2])) / 34, .15, 1); } /* vùng cháy sáng không còn màu da: tô bóng lên đó sẽ thành mảng xám */ /* da càng trắng bóng khối càng phải nhẹ, không thì thành mảng bẩn */ if (d > 0) { const l = Math.max(r, g, b) - (.299 * (s[i] - Sm[i]) + .587 * (s[i + 1] - Sm[i + 1]) + .114 * (s[i + 2] - Sm[i + 2])); d *= clamp((248 - l) / 60, 0, 1); const f = Math.exp(d), q = (.299 * r + .587 * g + .114 * b) * f, z = f * Math.exp(-d * .9); r = q + (r - q / f) * z; g = q + (g - q / f) * z; b = q + (b - q / f) * z; /* sáng lên thì nhạt màu đi một chút như da thật, không thành mảng cam */ } else { const f = Math.exp(d), hf = (.299 * (s[i] - Sm[i]) + .587 * (s[i + 1] - Sm[i + 1]) + .114 * (s[i + 2] - Sm[i + 2])) * (1 - f) * clamp(1 - Math.abs(s[i + 1] - Sm[i + 1]) / 24, 0, 1); r = r * Math.exp(d * .78) + hf; g = g * f + hf; b = b * Math.exp(d * 1.14) + hf; /* bóng trên da thật ấm và đậm màu hơn, không xám */ } }
    if (ev > 0 && k > 0) { const l = .299 * r + .587 * g + .114 * b, lb = .299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2], a = ev * k * .8; r += (B[i] - lb + l - r) * a; g += (B[i + 1] - lb + l - g) * a; b += (B[i + 2] - lb + l - b) * a; }
    // bớt bóng dầu: chỗ sáng gắt hơn hẳn da mặt đó → hạ về gần độ sáng da và trả lại sắc da (không để mảng xám)
    if (shn > 0 && k > 0) { PX[0] = r; PX[1] = g; PX[2] = b; const id = M.shI ? M.shI[j] : 0, ov = id ? M.shW[j] : 0; if (ov > 0) shinePix(PX, FR[id - 1], i, shn, k, s, Sm, B, BB); if (ov < 1) { const a = PX[0], c = PX[1], e = PX[2]; PX[0] = r; PX[1] = g; PX[2] = b; shinePix(PX, null, i, shn, k, s, Sm, B, BB); /* rìa khung mặt (trán sát tóc, tay che mặt): hòa dần hai cách tính, không để lộ đường viền */ PX[0] += (a - PX[0]) * ov; PX[1] += (c - PX[1]) * ov; PX[2] += (e - PX[2]) * ov; } r = PX[0]; g = PX[1]; b = PX[2]; }
    // bề mặt da căng bóng: sáng ướt nhẹ ở chỗ thợ hay bắt sáng (gò má, sống mũi, trán, cằm), chỗ da vốn đã sáng thì rõ hơn; giữ sắc da
    if (sf > 0 && FX && FX.glow[j] > 0) { const lb = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2] + 1, lw = .299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2] + 1, l0 = .299 * r + .587 * g + .114 * b, mx = Math.max(r, g, b), q = sf * FX.glow[j] * Math.max(Tn[j], Sk[j]) * clamp((250 - mx) / 50, 0, 1) * clamp((lw - 45) / 50, 0, 1), f = 1 + q * (.13 + .55 * clamp((lb - lw) / lw, -.1, .16)), hf = (l0 - lb) * .25 * q, m = l0 * f; r = m + (r * f - m) * (1 - .1 * q) + hf; g = m + (g * f - m) * (1 - .1 * q) + hf; b = m + (b * f - m) * (1 - .1 * q) + hf; }
    if (ST) { const a = stA * (1 - .7 * k), d = .299 * (s[i] - ST[i]) + .587 * (s[i + 1] - ST[i + 1]) + .114 * (s[i + 2] - ST[i + 2]), q = a > 0 ? a * d / (1 + Math.abs(d) / 38) : a * d; r += q; g += q; b += q; } // Structure: nổi / dịu chi tiết nhỏ, mép mạnh không bị viền
    if (cl !== 0 && clM !== 'nat') { const l = .299 * r + .587 * g + .114 * b, mid = clM === 'cla' ? .75 : 1 - Math.abs(l - 128) / 128, a = cl * mid * (1 - .6 * k) * (clM === 'pun' ? 1.35 : 1), d = (.299 * (r - B[i]) + .587 * (g - B[i + 1]) + .114 * (b - B[i + 2])) * a;
      if (clM === 'neu') { r += d; g += d; b += d; } else { const f = (l + d + 1) / (l + 1), z = l + d, q = clM === 'pun' ? 1 + .22 * cl * mid : 1; r = z + (r * f - z) * q; g = z + (g * f - z) * q; b = z + (b * f - z) * q; } }
    else if (cl !== 0) { const l = .299 * r + .587 * g + .114 * b, mid = 1 - Math.abs(l - 128) / 128, a = cl * mid * (1 - .6 * k); r += (r - B[i]) * a; g += (g - B[i + 1]) * a; b += (b - B[i + 2]) * a; }
    if (sh > 0) { const a = sh * (1 - .75 * k); r += (s[i] - Sm[i]) * a; g += (s[i + 1] - Sm[i + 1]) * a; b += (s[i + 2] - Sm[i + 2]) * a; }
    // răng: bớt ố vàng, sáng lên vừa phải, giữ chút ấm tự nhiên; môi và lợi (đỏ) tự loại
    if (tw > 0 && T && T[j] > 0) { PX[0] = r; PX[1] = g; PX[2] = b; teethPix(PX, T[j] * tw, i, Sm, TO ? TO[j] : -1); r = PX[0]; g = PX[1]; b = PX[2]; }
    // mắt: tròng trắng sáng và bớt đỏ, tròng đen thêm sâu và long lanh; da mí / khóe mắt (nhiều sắc đỏ) thì không đụng
    if (eb > 0 && E && E[j] > 0) { const l = .299 * r + .587 * g + .114 * b, ls = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2] + 1, q = E[j] * eb * (ls > 60 ? clamp((.3 - (Sm[i] - Sm[i + 2]) / ls) / .15, 0, 1) : 1); if (q > 0) { const wt = clamp((l - 95) / 60, 0, 1), t = l + ((l - 70) * .22 + 8) * q, c = 1 + (.18 * (1 - wt) - .4 * wt) * q, z = t; r = z + (r - l) * c; g = z + (g - l) * c; b = z + (b - l) * c; } }
    if (EY && EY[j] > 0) { const e = EY[j], ir = IR[j], ls = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2] + 1, wh = e * (1 - ir) * clamp((ls - 55) / 45, 0, 1), rb = (Sm[i] - Sm[i + 2]) / ls;
      if (evA > 0 && wh > 0) { const q = wh * evA * clamp((.5 - rb) / .15, 0, 1), l = .299 * r + .587 * g + .114 * b, l2 = l + Math.max(0, ls - l) * .8 * q, c = 1 - .62 * q; r = l2 + (r - l) * c + 2.5 * q; g = l2 + (g - l) * c + 1 * q; b = l2 + (b - l) * c + .5 * q; } // gân đỏ, ố vàng: về trắng ấm nhẹ
      if (ewA > 0 && wh > 0) { const q = wh * ewA * clamp((.34 - rb) / .15, 0, 1), l = .299 * r + .587 * g + .114 * b, l2 = l + (l * .17 + 5) * q * clamp((240 - l) / 60, 0, 1), c = 1 - .35 * q; r = l2 + (r - l) * c; g = l2 + (g - l) * c; b = l2 + (b - l) * c; }
      if (irA > 0 && ir > 0) { const q = e * ir * irA, l = .299 * r + .587 * g + .114 * b, l2 = l + (l * .5 + 1.5) * q * clamp((l - 14) / 26, 0, 1) * clamp((150 - l) / 80, 0, 1) * clamp((125 - ls) / 40, 0, 1), c = Math.min(1.3, Math.sqrt(l2 / (l + .5))); r = l2 + (r - l) * c; g = l2 + (g - l) * c; b = l2 + (b - l) * c; } // con ngươi giữ đen, vân tròng sáng và đậm màu hơn
      if (caA > 0) { const l = .299 * r + .587 * g + .114 * b, q = caA * Math.max(CT[j] * .8, FX.cin[j] * clamp((l - 85) / 70, 0, 1) * .7); r += (255 - r) * q; g += (255 - g) * q; b += (255 - b) * q; } }
    // độ phủ môi: mốc khuôn mặt hay lệch khi cười → chỗ kém đỏ hẳn so với da quanh miệng là răng, không tô son lên đó
    let lpv = 0; if (Lp && Lp[j] > 0 && (lc > 0 || mk)) { lpv = Lp[j]; const lb = .299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2] + 1, rb = (B[i] - B[i + 1]) / lb; if (rb > .05) { const l0 = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2] + 1, t = clamp(((Sm[i] - Sm[i + 1]) / l0 / rb - .6) / .35, 0, 1); lpv *= t * t * (3 - 2 * t); } }
    if (lc > 0 && Lp) { const q = lpv * lc; if (q > 0) { const l = .299 * r + .587 * g + .114 * b, f = 1 + .38 * q; r = l + (r - l) * f + 3 * q; g = l + (g - l) * f - 2 * q; b = l + (b - l) * f + 1 * q; const mx = Math.max(r, g, b); if (mx > 250) { const z = (250 - l) / (mx - l); r = l + (r - l) * z; g = l + (g - l) * z; b = l + (b - l) * z; } } }
    // da kem hồng: sắc da kéo về tông đích theo từng vùng, sáng nâng theo đường cong êm; màu lạ lọt vào vùng da (khăn, hoa…) thì không đụng
    const kl = IV && M.lips && kt < 1 ? M.lips[j] * (1 - kt) : 0;
    if (IV && (kt > .002 || kl > .02)) { PX[0] = r; PX[1] = g; PX[2] = b; ivPix(PX, IV, x, y, i, kt, kl, ivA, s, Sm, B); r = PX[0]; g = PX[1]; b = PX[2]; } // môi đi theo sắc của da quanh nó (da ấm lên mà môi đứng yên thì nhìn thành môi tím), độ sáng giữ nguyên
    // Da trong (透亮): bớt ngả vàng, nâng sáng nhẹ vùng trung tính, giảm bão hòa da một chút
    if (clr > 0 && kt > 0) { const q = clr * kt; if (b < g) b += (g - b) * .16 * q; const l = .299 * r + .587 * g + .114 * b, lift = Math.max(0, 1 - Math.abs(l - 150) / 110) * 14 * q, m = (l + 1 + lift) / (l + 1); r *= m; g *= m; b *= m; }
    // trắng da: nâng sáng, giữ phần lớn sắc da (không bạc màu)
    const ks = sgd > 0 && Lp ? Math.max(kt, Lp[j]) : kt; let kg = 0; if (KG && ks > 0) { const X = clamp((x + .5 + (KG.ox || 0)) / KG.st - .5, 0, KG.gw - 1), Y = clamp((y + .5 + (KG.oy || 0)) / KG.st - .5, 0, KG.gh - 1), q = X | 0, z = Y | 0, q1 = Math.min(KG.gw - 1, q + 1), z0 = z * KG.gw, z1 = Math.min(KG.gh - 1, z + 1) * KG.gw, t = X - q, v = Y - z; kg = (KG.Kg[z0 + q] * (1 - t) + KG.Kg[z0 + q1] * t) * (1 - v) + (KG.Kg[z1 + q] * (1 - t) + KG.Kg[z1 + q1] * t) * v; } // da ngăm tới mức nào (0…1)
    if (ws > 0) { const a = ws * .38 * kt * (1 - .35 * kg); if (a > 0) { const l = .299 * r + .587 * g + .114 * b, l2 = l + (255 - l) * a * Math.min(1, l / 110), c = (1 - a * .55 * (1 - .8 * kg)) * (l2 / (l + 1)) ** (.4 + .35 * kg); /* da càng ngăm càng giữ màu, sáng vừa phải */ r = l2 + (r - l) * c; g = l2 + (g - l) * c; b = l2 + (b - l) * c; }
      const al = M.lips && kt < 1 ? ws * .2 * M.lips[j] * (1 - kt) : 0; if (al > .004) { const l = .299 * r + .587 * g + .114 * b, z = 1 + (255 - l) * al * Math.min(1, l / 80) / (l + 1); r = Math.min(255, r * z); g *= z; b *= z; } } // da trắng lên mà môi đứng yên thì môi thành thâm: môi sáng theo một phần, giữ nguyên độ thắm
    if (ro > 0) { const a = ro * kt * Math.min(1, (.299 * r + .587 * g + .114 * b) / 120); r += a * 9.500; g -= a * 3; b += a * 3.500; }
    if (tn && kt > 0) { const mx = Math.max(r, g, b), lim = Math.max(247, mx0); if (mx > lim) { const l = .299 * r + .587 * g + .114 * b, z = l < lim ? (lim - l) / (mx - l) : 0, l2 = Math.min(l, lim); r = l2 + (r - l) * z; g = l2 + (g - l) * z; b = l2 + (b - l) * z; } } // sáng lên, hồng lên nhưng không cháy kênh nào
    // hạt da tự nhiên: thêm lại vi kết cấu cho da đã làm mịn (theo vị trí trong cả ảnh nên không nhấp nháy)
    // hạt da tự nhiên: vi kết cấu cỡ lỗ chân lông (theo cỡ khuôn mặt, không phải nhiễu điện tử), nhẹ ở vùng quá sáng / quá tối,
    // cộng thêm chút chi tiết lỗ chân lông thật của ảnh gốc → da có "hạt" như ảnh chụp
    if (gAmp > 0 && k > 0) { const X = (x + V.ox) / lam, Y = (y + V.oy) / lam, nz = vn(X, Y) * .7 + vn(X * 2.03 + 17.1, Y * 2.03 + 5.3) * .3, l = (.299 * r + .587 * g + .114 * b) / 255, mid = 4 * l * (1 - l), q = gAmp * k * mid;
      const hf = (.299 * (s[i] - Sm[i]) + .587 * (s[i + 1] - Sm[i + 1]) + .114 * (s[i + 2] - Sm[i + 2])) * .25 * (p.skinGrain || 0) / 100 * k; const dz = nz * q + hf; r += dz; g += dz * .98; b += dz * .96; }
    // TRANG ĐIỂM — tô màu giữ độ sáng điểm ảnh (giữ nguyên vân môi, lỗ chân lông), chỉ đổi sắc màu
    if (mk) { PX[0] = r; PX[1] = g; PX[2] = b; mkPix(PX, i, j, lpv, mk, MK, Lp, s, Sm, B); r = PX[0]; g = PX[1]; b = PX[2]; }
    // TÓC: nhân tỉ lệ nên từng sợi vẫn còn nguyên
    if (HR && (HR[j] > 0 || hrE && hrE.e[Math.min(hrE.h - 1, y / hrE.st | 0) * hrE.w + Math.min(hrE.w - 1, x / hrE.st | 0)] > .02)) { const q = HR[j], l0 = .299 * Sm[i] + .587 * Sm[i + 1] + .114 * Sm[i + 2], lb = .299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2];
      if (hrD) { if (hrD > 0) { const d = (.299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2] - lb) * hrD * q * .55, f = clamp(1 + d / (lb + 12), .55, 1.7); r *= f; g *= f; b *= f; } else { const a = -hrD * q * .42; r += (B[i] - s[i]) * a; g += (B[i + 1] - s[i + 1]) * a; b += (B[i + 2] - s[i + 2]) * a; } }
      let l = .299 * r + .587 * g + .114 * b + 1;
      if (hrG) { const mx = Math.max(r, g, b), gy = clamp(1.35 - (mx - Math.min(r, g, b)) / l / .3, 0, 1) * q * hrG, t = 42, l2 = l > t ? (t + (l - t) * (1 - .83 * gy)) * (1 + gy * (clamp(((l + 4) / (lb + 4)) ** .5, .72, 1.3) - 1)) : l, f = l2 / l; r *= f * (1 + .05 * gy); g *= f; b *= f * (1 - .06 * gy); l = l2; } // tóc bạc: sợi sáng không màu hạ về gần tóc đen, giữ chênh sáng tối giữa các sợi
      if (hrL) { const f = hrL < 0 ? 1 + hrL * .6 * q : 1 + hrL * 1.1 * q * (1 - Math.min(1, lb / 255)) ** 2; r *= f; g *= f; b *= f; l *= f; }
      if (hrT) { const lh = hrG0 ? hairLum(hrG0, x, y) + 6 : 0, up = lh ? clamp(hrX / lh, 1, 3) - 1 : 0, u1 = Math.min(1, up), lu = l + up * l / (1 + (l / (1.7 * lh + 1)) ** 2); /* chỉ nâng phần tối của tóc */ let q2 = q, lT = hrY * (1.7 * lu / (lu + .7 * hrY) + .06);
        if (up > 0) { const e = hairLum(hrG0, x, y, hrG0.e), ei = clamp((e - .77) / .2, 0, 1), /* 1 = trong lòng mái tóc, 0 = mép */ D = hrY * (1.7 * lh * (1 + up) / (lh * (1 + up) + .7 * hrY) + .06); if (ei > 0) lT *= 1 + u1 * ei * (clamp(((l + 4) / (lb + 4)) ** .55, .7, 1.35) - 1); /* giữ độ sâu giữa các lọn */
          if (ei < 1) { const hd = hairLum(hrG0, x, y, hrG0.d) + 4, bg = hairLum(hrG0, x, y, hrG0.b), ct = clamp((bg - hd - 12) / 25, 0, 1) * clamp((1 - ei) * 2.5, 0, 1) * u1, al = clamp((bg - l) / (bg - hd + 1), 0, 1) * clamp(e / .25, 0, 1); // mép và tóc mái: mỗi điểm là tóc pha với da / phông, chỉ thay đúng phần tóc trong đó → không viền, không cắt dán
            q2 += (Math.min(1, q * 2.5) - q) * u1 * clamp(2.6 - 1.6 * l / lh, 0, 1); q2 += (al - q2) * ct; if (lT > D) lT -= (Math.min(lT, lT - Math.max(l, D)) > 0 ? lT - Math.max(l, D) : 0) * .7 * (1 - ei) * (1 - ct); if (l > hd) lT += (l + D - hd - lT) * ct; } }
        const a = q2 * hrT, or = r, og = g, ob = b, l2 = l + a * .9 * (lT - l), /* tóc đen sáng lên, tóc bạc sẫm xuống, cùng về độ sáng của màu nhuộm */ k = a * (.8 + .1 * u1) * (1 - .4 * clamp(l / 255, 0, 1) * (1 - .7 * u1)), m = l2 / l, z = l2 / hrY, dk = clamp(1 - z, 0, 1); r = r * m + (hrC[0] * z * (1 + .12 * dk) - r * m) * k; g = g * m + (hrC[1] * z * (1 - .1 * dk) - g * m) * k; b = b * m + (hrC[2] * z - b * m) * k;
        if (u1 > 0) { const w = a * .92, tz = lT / hrY, tk = clamp(1 - tz, 0, 1), mx = (o, c, wa) => o + (c * tz * (1 + wa * tk) - o) * w; r += (mx(or, hrC[0], .12) - r) * u1; g += (mx(og, hrC[1], -.1) - g) * u1; b += (mx(ob, hrC[2], 0) - b) * u1; } } /* tóc được nâng sáng: pha thẳng màu nhuộm vào phần tóc, không khuếch đại sắc cũ (hết viền cam) */ // phần tối của tóc vàng ngả nâu ấm, không ngả rêu
      if (hrS) { const t = clamp((l0 - lb * .92) / (lb * .35 + 8), 0, 1), f = 1 + hrS * q * (t * .75 - .12); r *= f; g *= f; b *= f; } }
    const g0 = sgd > 0 && ks > 0 ? .299 * r + .587 * g + .114 * b + 1 : 0, gr0 = g0 ? r / g0 - 1 : 0, gg0 = g0 ? g / g0 - 1 : 0, gb0 = g0 ? b / g0 - 1 : 0;
    // vùng sáng / vùng tối (theo độ sáng vùng lân cận, giống Lightroom)
    if (hl || sd) { const lb = (.299 * B[i] + .587 * B[i + 1] + .114 * B[i + 2]) / 255;
      if (sd) { const gsd = 1 + sd * .9 * (1 - lb) ** 2; r *= gsd; g *= gsd; b *= gsd; }
      if (hl) { const wl = lb * lb; if (hl < 0) { const f = hk ? 1 / Math.sqrt(Math.sqrt(1 + hk * wl * wl)) : 1 + hl * .45 * wl; r *= f; g *= f; b *= f; } else { r += (255 - r) * hl * .35 * wl; g += (255 - g) * hl * .35 * wl; b += (255 - b) * hl * .35 * wl; } } }
    // khử mờ sương (dehaze): bớt lớp "màn sương" ước lượng từ kênh tối cục bộ → trong, sâu màu; kéo âm = thêm sương mờ
    if (dh) { if (dh > 0) { const veil = Math.min(B[i], B[i + 1], B[i + 2]) * dh * .5, q = 1 / (1 - veil / 255); r = (r - veil) * q; g = (g - veil) * q; b = (b - veil) * q; } else { const a = -dh * .35; r += (218 - r) * a; g += (220 - g) * a; b += (224 - b) * a; } }
    if (gl > 0) { r += ((255 - (255 - r) * (255 - B[i]) / 255) - r) * gl; g += ((255 - (255 - g) * (255 - B[i + 1]) / 255) - g) * gl; b += ((255 - (255 - b) * (255 - B[i + 2]) / 255) - b) * gl; }
    // tra bảng màu 3D
    if (grid) {
      const fr = clamp(r, 0, 255) * sc, fg = clamp(g, 0, 255) * sc, fb = clamp(b, 0, 255) * sc;
      const x0 = fr >= N1 ? N1 - 1 : fr | 0, y0 = fg >= N1 ? N1 - 1 : fg | 0, z0 = fb >= N1 ? N1 - 1 : fb | 0, ax = fr - x0, ay = fg - y0, az = fb - z0;
      const o000 = ((z0 * GN + y0) * GN + x0) * 3, o100 = o000 + 3, o010 = o000 + GN * 3, o110 = o010 + 3, oz = GN * GN * 3;
      const w000 = (1 - ax) * (1 - ay) * (1 - az), w100 = ax * (1 - ay) * (1 - az), w010 = (1 - ax) * ay * (1 - az), w110 = ax * ay * (1 - az), w001 = (1 - ax) * (1 - ay) * az, w101 = ax * (1 - ay) * az, w011 = (1 - ax) * ay * az, w111 = ax * ay * az;
      r = grid[o000] * w000 + grid[o100] * w100 + grid[o010] * w010 + grid[o110] * w110 + grid[o000 + oz] * w001 + grid[o100 + oz] * w101 + grid[o010 + oz] * w011 + grid[o110 + oz] * w111;
      g = grid[o000 + 1] * w000 + grid[o100 + 1] * w100 + grid[o010 + 1] * w010 + grid[o110 + 1] * w110 + grid[o000 + oz + 1] * w001 + grid[o100 + oz + 1] * w101 + grid[o010 + oz + 1] * w011 + grid[o110 + oz + 1] * w111;
      b = grid[o000 + 2] * w000 + grid[o100 + 2] * w100 + grid[o010 + 2] * w010 + grid[o110 + 2] * w110 + grid[o000 + oz + 2] * w001 + grid[o100 + oz + 2] * w101 + grid[o010 + oz + 2] * w011 + grid[o110 + oz + 2] * w111;
    }
    // giữ màu da khi đổi màu: style vẫn đổi sắc cả ảnh, nhưng da không bị rút màu thành xám hay bị đẩy thành cam gắt. Ảnh đen trắng thì để nguyên
    if (g0) { const l = Math.max(1, .299 * r + .587 * g + .114 * b), a = r / l - 1, e = g / l - 1, c = b / l - 1, s0 = Math.hypot(gr0, gg0, gb0), s1 = Math.hypot(a, e, c); if (s0 > .04 && s1 > .01) { const R = s1 / s0, lo = .74 + .16 * kg, hi = 1.24 - .12 * kg, q = sgd * ks * clamp((R - .2) / .25, 0, 1) * (gr0 > gb0 ? clamp((1.5 - s0) / .35, 0, 1) : 0); /* rèm đỏ, hoa sát viền da: đậm màu hơn da nhiều nên bỏ qua */
      const s2 = s0 * (R < lo ? R + (lo - R) * q * .85 : R > hi ? R + (hi - R) * q * .8 : R), m = .35 * q; let x1 = a / s1 * (1 - m) + gr0 / s0 * m, y1 = e / s1 * (1 - m) + gg0 / s0 * m, z1 = c / s1 * (1 - m) + gb0 / s0 * m; const nn = s2 / (Math.hypot(x1, y1, z1) || 1); r = l * (1 + x1 * nn); g = l * (1 + y1 * nn); b = l * (1 + z1 * nn); } }
    if (VT) { if (vg > 0) { const f = 1 - vg * VT[j]; r *= f; g *= f; b *= f; } else { const a = -vg * VT[j] * .8; r += (255 - r) * a; g += (255 - g) * a; b += (255 - b) * a; } }
    if (gn > 0) { const nz = GR.at(x) * gn; r += nz; g += nz; b += nz; }
    if (deep) { r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255); }
    D[i] = r; D[i + 1] = g; D[i + 2] = b; D[i + 3] = 255;
  }
}

// ---------- Phông nền ----------
// Guided filter (He et al.): làm mịn mặt nạ P nhưng giữ mép theo ảnh hướng dẫn I (độ sáng) → mép bám đúng vật thể
function guided(I, P, w, h, r, eps) {
  const n = w * h, mI = blur1(I, w, h, r), mP = blur1(P, w, h, r), II = new Float32Array(n), IP = new Float32Array(n);
  for (let j = 0; j < n; j++) { II[j] = I[j] * I[j]; IP[j] = I[j] * P[j]; }
  const cII = blur1(II, w, h, r), cIP = blur1(IP, w, h, r), A = new Float32Array(n), B = new Float32Array(n);
  for (let j = 0; j < n; j++) { const v = cII[j] - mI[j] * mI[j], c = cIP[j] - mI[j] * mP[j]; A[j] = c / (v + eps); B[j] = mP[j] - A[j] * mI[j]; }
  const mA = blur1(A, w, h, r), mB = blur1(B, w, h, r), Q = new Float32Array(n);
  for (let j = 0; j < n; j++) Q[j] = Math.min(1, Math.max(0, mA[j] * I[j] + mB[j]));
  return Q;
}
// Vùng tóc AI tách còn thô → bám lại theo từng lọn, từng sợi trong ảnh. Hệ số tính trên lưới nhỏ (nhanh, ít bộ nhớ với ảnh vài chục triệu điểm), áp ở độ nét đầy đủ
function hairLum(G, x, y, V = G.v) { const u = clamp((x + .5) / G.st - .5, 0, G.w - 1.001), v = clamp((y + .5) / G.st - .5, 0, G.h - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, c = j * G.w + i; return (V[c] * (1 - a) + V[c + 1] * a) * (1 - b) + (V[c + G.w] * (1 - a) + V[c + G.w + 1] * a) * b; }
// da trong ảnh sáng tới đâu: ảnh chụp chỗ tối thì tóc nhuộm cũng không được sáng rực
function skinLit(s, S) { const H = new Float32Array(64); let n = 0; for (let j = 0; j < S.length; j += 7) if (S[j] > .8) { const i = j * 4; H[(.299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2]) >> 2]++; n++; } if (n < 50) return .85; let a = 0, k = 0; while (k < 63 && (a += H[k]) < n * .6) k++; return clamp(k * 4 / 175, .35, 1); }
function hairFine(s, P, w, h, fw, heads) { // heads: [x, y, cỡ mặt, có chỉnh] khi chỉ chỉnh tóc cho một số người
  const st = Math.max(1, fw * .05 / 6), gw = Math.max(2, Math.ceil(w / st)), gh = Math.max(2, Math.ceil(h / st)), n = gw * gh, q = Math.max(1, Math.floor(st / 3)), I = new Float32Array(n), Pm = new Float32Array(n), II = new Float32Array(n), IP = new Float32Array(n), K = new Float32Array(n), Lw = new Float32Array(n), Ll = new Float32Array(n); let any = 0;
  for (let y = 0; y < h; y += q) { const gy = Math.min(gh - 1, y / st | 0) * gw; for (let x = 0; x < w; x += q) { const j = y * w + x, i = j * 4, c = gy + Math.min(gw - 1, x / st | 0), l = (.299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2]) / 255, p = P[j] / 255; I[c] += l; Pm[c] += p; II[c] += l * l; IP[c] += l * p; K[c]++; any += p; const t = p ** 4 / (l + .12) ** 2; Lw[c] += t; Ll[c] += t * l; } }
  if (!(any > 0)) return null; for (let c = 0; c < n; c++) { const k = K[c] || 1; I[c] /= k; Pm[c] /= k; II[c] /= k; IP[c] /= k; }
  const r = 5, mI = blur1(I, gw, gh, r), mP = blur1(Pm, gw, gh, r), cII = blur1(II, gw, gh, r), cIP = blur1(IP, gw, gh, r), A = new Float32Array(n), B = new Float32Array(n);
  for (let c = 0; c < n; c++) { const v = cII[c] - mI[c] * mI[c], a = (cIP[c] - mI[c] * mP[c]) / (v + 2e-3); A[c] = a; B[c] = mP[c] - a * mI[c]; }
  const mA = blur1(A, gw, gh, 2), mB = blur1(B, gw, gh, 2), lw = blur1(Lw, gw, gh, 7), ll = blur1(Ll, gw, gh, 7), H = new Float32Array(w * h), RW = Math.max(8, Math.round(fw / st * .3)), Pw = Pm.map(v => v * v), wA = blur1(blur1(Pw, gw, gh, RW), gw, gh, RW), wB = blur1(blur1(I.map((v, c) => v * Pw[c]), gw, gh, RW), gw, gh, RW);
  const nw = Pm.map(v => (1 - v) ** 2), nA = blur1(nw, gw, gh, 6), nB = blur1(I.map((v, c) => v * nw[c]), gw, gh, 6);
  H.lum = { v: wB.map((v, c) => v / (wA[c] + 1e-6) * 255), e: mP, d: ll.map((v, c) => v / (lw[c] + 1e-6) * 255), b: nB.map((v, c) => v / (nA[c] + 1e-6) * 255), w: gw, h: gh, st }; // độ sáng chung của mái tóc ở từng chỗ, để nhuộm sáng đúng mức
  const sI = blur1(I, gw, gh, 2);
  for (let y = 0; y < h; y++) { const Y = clamp((y + .5) / st - .5, 0, gh - 1.001), cy = Y | 0, ty = Y - cy; for (let x = 0; x < w; x++) { const j = y * w + x, i = j * 4, X = clamp((x + .5) / st - .5, 0, gw - 1.001), cx = X | 0, tx = X - cx, c = cy * gw + cx, at = T => (T[c] * (1 - tx) + T[c + 1] * tx) * (1 - ty) + (T[c + gw] * (1 - tx) + T[c + gw + 1] * tx) * ty;
    const pm = at(mP); if (pm < .02) continue; const l = (.299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2]) / 255, v = clamp((at(mA) * l + at(mB) - .15) / .6, 0, 1) * clamp((Math.max(pm, P[j] / 255) - .1) / .22, 0, 1); /* vật tối ở gần (ghế, áo đen) không bị kéo theo tóc */ if (!(v > 0)) continue;
    // sáng hơn hẳn tóc quanh đó mà mang sắc da (trán lộ giữa tóc mái, chân tóc), hoặc nằm ở mép (phông) → không phải tóc. Tóc bạc sáng nhưng không có sắc da nên vẫn giữ
    const lh = at(ll) / (at(lw) + 1e-6), sm = clamp((at(sI) * 255 / (at(H.lum.v) + 8) - 1.9) / .8, 0, 1) * clamp((l * 255 / (at(H.lum.v) + 8) - 1.6) / .6, 0, 1), /* cả mảng sáng gấp đôi mái tóc mà mang sắc da: thái dương, chân tóc cạo */ br = Math.max(sm, clamp((l - lh * 1.2 - .045) / .09, 0, 1)), sk = br > 0 ? clamp(((s[i] - s[i + 2]) / 255 / (l + .02) - .1) / .12, 0, 1) : 0, ed = clamp((.72 - pm) / .25, 0, 1);
    H[j] = v * v * (3 - 2 * v) * (1 - br * Math.max(sk, ed)); } }
  // tóc thuộc về người có khuôn mặt gần nhất (tính theo cỡ mặt), ranh giới mềm
  if (heads) { const e = H.lum.e = Float32Array.from(mP); for (let c = 0; c < n; c++) { const X = (c % gw + .5) * st, Y = ((c / gw | 0) + .5) * st; let a = 1e9, b = 1e9; for (const q of heads) { const d = Math.hypot(X - q[0], Y - q[1]) / q[2]; if (q[3]) { if (d < a) a = d; } else if (d < b) b = d; } e[c] *= clamp((b - a) / .12 + .5, 0, 1); } } // mép tóc của người không chọn cũng phải đứng yên
  if (heads) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x; if (!(H[j] > 0)) continue; let a = 1e9, b = 1e9; for (const q of heads) { const d = Math.hypot(x - q[0], y - q[1]) / q[2]; if (q[3]) { if (d < a) a = d; } else if (d < b) b = d; } H[j] *= clamp((b - a) / .12 + .5, 0, 1); }
  return H;
}
// Áp các nét cọ sửa vùng (Thêm / Bớt người) lên độ trong suốt A. Cọ "thông minh" bám theo mép vật thể như Quick Selection.
const R0 = V => Math.min(V.W, V.H);
// Màu nền phía sau một vùng vật liệu trong suốt: lấy từ các điểm nền chắc chắn quanh vùng (bỏ qua chính vùng đang tô), tầm rộng
function glassBG(A, src, w, h, V, x0, y0, bw, bh, d) {
  const R = Math.min(V.W, V.H), pad = Math.round(R / 10), X0 = Math.max(0, x0 - pad), Y0 = Math.max(0, y0 - pad), X1 = Math.min(w, x0 + bw + pad), Y1 = Math.min(h, y0 + bh + pad), ew = X1 - X0, eh = Y1 - Y0, n = ew * eh, s = src.data;
  const wgt = new Float32Array(n), ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let yy = 0, j = 0; yy < eh; yy++) for (let xx = 0; xx < ew; xx++, j++) {
    const X = X0 + xx, Y = Y0 + yy, k = Y * w + X, lx = X - x0, ly = Y - y0, inS = lx >= 0 && ly >= 0 && lx < bw && ly < bh && d[(ly * bw + lx) * 4] > 10;
    if (A[k] < 10 && !inS) { wgt[j] = 1; ch[0][j] = s[k * 4]; ch[1][j] = s[k * 4 + 1]; ch[2][j] = s[k * 4 + 2]; }
  }
  const r = Math.max(6, Math.round(R / 25)), W = blur1(wgt, ew, eh, r), C = ch.map(c => blur1(c, ew, eh, r));
  // cắt về đúng khung vùng tô
  const oW = new Float32Array(bw * bh), oC = [new Float32Array(bw * bh), new Float32Array(bw * bh), new Float32Array(bw * bh)];
  for (let yy = 0, j = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++, j++) { const e = (y0 + yy - Y0) * ew + (x0 + xx - X0); oW[j] = W[e]; oC[0][j] = C[0][e]; oC[1][j] = C[1][e]; oC[2][j] = C[2][e]; }
  return { W: oW, C: oC };
}
function applyStrokes(A, src, w, h, V, strokes, BG) {
  const L = Math.max(V.W, V.H), s = src.data;
  for (const st of strokes) {
    const r = st.r * L, pts = st.pts.map(([x, y]) => [x * V.W - V.ox, y * V.H - V.oy]), pad = r * 1.6 + 2;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    x0 = Math.max(0, Math.floor(x0 - pad)); y0 = Math.max(0, Math.floor(y0 - pad)); x1 = Math.min(w, Math.ceil(x1 + pad)); y1 = Math.min(h, Math.ceil(y1 + pad));
    const bw = x1 - x0, bh = y1 - y0; if (bw < 2 || bh < 2) continue;
    const c = mkCanvas(bw, bh), g = c.getContext('2d', { willReadFrequently: true });
    if (st.soft > 0) g.filter = `blur(${Math.max(.5, r * st.soft * .5).toFixed(1)}px)`;
    g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = Math.max(1, r * 2);
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x - x0, y - y0) : g.moveTo(x - x0, y - y0));
    if (st.poly) { g.closePath(); g.fill(); } else { if (pts.length === 1) g.lineTo(pts[0][0] - x0 + .01, pts[0][1] - y0); g.stroke(); }
    const d = g.getImageData(0, 0, bw, bh).data, n = bw * bh, S = new Float32Array(n), P = new Float32Array(n), I = new Float32Array(n);
    for (let yy = 0, j = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++, j++) {
      const k = (y0 + yy) * w + x0 + xx, o = k * 4, a = A[k] / 255, sv = d[j * 4] / 255; S[j] = sv;
      // cọ thông minh: so màu điểm ảnh với màu nền cũ ước lượng quanh đó → giống nền thì bỏ/không thêm, khác nền (da, tóc, áo) thì giữ/thêm
      let simBg = .5;
      if (st.smart && BG && BG[0][k] > 1e-4) {
        // so sắc màu (bỏ qua sáng/tối của nếp vải) là chính, độ sáng chỉ tính một phần
        const wb = BG[0][k], br = BG[1][0][k] / wb, bgc = BG[1][1][k] / wb, bb = BG[1][2][k] / wb, sp = s[o] + s[o + 1] + s[o + 2] + 1, sb = br + bgc + bb + 1;
        const dc = Math.hypot(s[o] / sp - br / sb, s[o + 1] / sp - bgc / sb, s[o + 2] / sp - bb / sb) * 420, dl = Math.abs((s[o] + s[o + 1] + s[o + 2]) - (br + bgc + bb)) / 3 * .45;
        simBg = Math.min(1, Math.max(0, 1 - (Math.hypot(dc, dl) - 10) / 38));
      }
      P[j] = st.m === 'add' ? Math.max(a, sv * (st.smart ? 1 - simBg * .9 : 1)) : a * (1 - sv * (st.smart ? .1 + .9 * simBg : 1));
      I[j] = (.299 * s[o] + .587 * s[o + 1] + .114 * s[o + 2]) / 255;
    }
    if (st.m === 'glass') { // Vật liệu trong suốt (voan, ren, kính): α = (I − nền) · (màu vật liệu − nền) / |màu vật liệu − nền|²
      const F = st.color || [245, 245, 245], GB = glassBG(A, src, w, h, V, x0, y0, bw, bh, d);
      for (let yy = 0, j = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++, j++) {
        const sv = d[j * 4] / 255; if (sv <= 0 || GB.W[j] < 1e-4) continue;
        const k = (y0 + yy) * w + x0 + xx, o = k * 4, b0 = GB.C[0][j] / GB.W[j], b1 = GB.C[1][j] / GB.W[j], b2 = GB.C[2][j] / GB.W[j];
        const d0 = F[0] - b0, d1 = F[1] - b1, d2 = F[2] - b2, dd = d0 * d0 + d1 * d1 + d2 * d2; if (dd < 400) continue;
        const al = Math.min(1, Math.max(0, ((s[o] - b0) * d0 + (s[o + 1] - b1) * d1 + (s[o + 2] - b2) * d2) / dd)), a = A[k] / 255;
        A[k] = (a + (al - a) * sv) * 255;
      }
      continue;
    }
    if (st.m === 'refine') { // Refine Edge: tính lại viền thật chi tiết (bán kính nhỏ, bám sát sợi tóc) + bỏ phần giống màu nền
      for (let j = 0; j < n; j++) { const k = ((j / bw) | 0) + y0, xx = (j % bw) + x0, kk = k * w + xx; P[j] = A[kk] / 255; }
      const Qr = guided(I, P, bw, bh, Math.max(1, Math.round(R0(V) / 700)), 2e-5);
      for (let yy = 0, j = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++, j++) {
        const k = (y0 + yy) * w + x0 + xx, o = k * 4, sv = S[j]; if (sv <= 0) continue; let q = Qr[j];
        if (BG && BG[0][k] > 1e-4) { const wb = BG[0][k], dr = s[o] - BG[1][0][k] / wb, dg = s[o + 1] - BG[1][1][k] / wb, db = s[o + 2] - BG[1][2][k] / wb, dd = Math.sqrt(dr * dr + dg * dg + db * db); q *= Math.min(1, Math.max(0, (dd - 10) / 30)); }
        q = Math.min(1, Math.max(0, (q - .5) * 1.15 + .5)); const a = A[k] / 255; A[k] = (a + (q - a) * sv) * 255;
      }
      continue;
    }
    const Q = st.smart ? guided(I, P, bw, bh, Math.max(2, Math.round(r / 5)), 2e-3) : P;
    // chỉ thay đổi trong vùng cọ (nới nhẹ để mép bám có chỗ "chạy")
    const reach = st.smart ? blur1(S, bw, bh, Math.max(1, Math.round(r / 4))) : S;
    for (let yy = 0, j = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++, j++) {
      const k = (y0 + yy) * w + x0 + xx, wgt = Math.min(1, reach[j] * (st.smart ? 2.2 : 1)); if (wgt <= 0) continue;
      let q = Q[j]; if (st.smart) q = Math.min(1, Math.max(0, (q - .5) * 1.3 + .5));
      const a = A[k] / 255, v = a + (q - a) * wgt; A[k] = Math.max(0, Math.min(255, v * 255));
    }
  }
}
// Áp các vật thể AI chọn (magic_touch): thêm / bỏ / chỉ giữ, rồi tinh chỉnh viền từng điểm ảnh theo ảnh gốc (guided filter)
function applyObjects(A, src, w, h, V, sels, obj) {
  const s = src.data, R = ref(V);
  for (const o of sels) {
    const mc = obj[o.id]; if (!mc) continue;
    const c = mkCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(mc, -V.ox, -V.oy, V.W, V.H);
    const d = g.getImageData(0, 0, w, h).data;
    if (o.m === 'only') { // chỉ giữ vật thể này: mọi thứ ngoài vật thể → trong suốt
      const n = w * h, I = new Float32Array(n), P = new Float32Array(n);
      for (let j = 0, i = 0; j < n; j++, i += 4) { I[j] = (.299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2]) / 255; P[j] = (A[j] / 255) * (d[i] / 255); }
      const Q = guided(I, P, w, h, Math.max(2, Math.round(R / 300)), 1.5e-4);
      for (let j = 0; j < n; j++) A[j] = Math.min(A[j], Math.max(0, Math.min(255, ((Q[j] - .5) * 1.2 + .5) * 255)));
      continue;
    }
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) continue;
    const pad = Math.round(R / 60); x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, n = bw * bh, I = new Float32Array(n), P = new Float32Array(n), M = new Float32Array(n);
    for (let yy = 0, j = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++, j++) {
      const k = (y0 + yy) * w + x0 + xx, i = k * 4, a = A[k] / 255, m = d[i] / 255; M[j] = m;
      I[j] = (.299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2]) / 255; P[j] = o.m === 'add' ? Math.max(a, m) : a * (1 - m);
    }
    const Q = guided(I, P, bw, bh, Math.max(2, Math.round(R / 300)), 1.5e-4), reach = blur1(M, bw, bh, Math.max(2, Math.round(R / 120)));
    for (let yy = 0, j = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++, j++) {
      const wgt = Math.min(1, reach[j] * 2.5); if (wgt <= 0) continue; const k = (y0 + yy) * w + x0 + xx, a = A[k] / 255;
      const q = Math.min(1, Math.max(0, (Q[j] - .5) * 1.2 + .5)); A[k] = Math.max(0, Math.min(255, (a + (q - a) * wgt) * 255));
    }
  }
}
// Độ trong suốt cuối cùng của người (AI + tinh chỉnh viền + nét cọ sửa), có bộ nhớ đệm
function personAlphaC(cc, src, seg, p, V, obj) {
  const { width: w0, height: h0 } = src;
  const base = personAlphaBase(cc, src, seg, p, V);
  // bỏ các chủ thể/vật thể anh đã bỏ chọn
  if (cc.subj !== p.subjOff || cc.subjBase !== base || cc.obj !== p.objSel) {
    cc.B1 = base;
    if (p.subjOff?.length) {
      const lab = cc.lab || (cc.lab = labelComp(base, w0, h0)), off = new Set(p.subjOff.map(([x, y]) => labelAt(lab, x * V.W - V.ox, y * V.H - V.oy)).filter(Boolean));
      if (off.size) { cc.B1 = base.slice(); for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) { const l = lab.L[((y / lab.st) | 0) * lab.gw + ((x / lab.st) | 0)]; if (off.has(l)) cc.B1[y * w0 + x] = 0; } }
    }
    if (p.objSel?.length && obj) { if (cc.B1 === base) cc.B1 = base.slice(); applyObjects(cc.B1, src, w0, h0, V, p.objSel, obj); }
    cc.subj = p.subjOff; cc.subjBase = base; cc.obj = p.objSel; cc.mask = null;
  }
  return personAlphaStrokes(cc, src, p, V);
}
// Chủ thể (số nhãn) tại một điểm trên ảnh (tọa độ 0..1)
export function subjectAt(src, ai, p, cache, nx, ny) {
  const seg = ai?.matte || ai?.seg; if (!seg) return 0;
  const V = fullView(src.width, src.height), cc = cache.pa || (cache.pa = {}), base = personAlphaBase(cc, src, seg, p, V);
  const lab = cc.lab || (cc.lab = labelComp(base, src.width, src.height)); return labelAt(lab, nx * src.width, ny * src.height);
}
// Danh sách chủ thể AI nhận ra trong vùng tách (người / vật thể), để chọn giữ hay bỏ
export function subjects(src, ai, p, cache) {
  const seg = ai?.matte || ai?.seg; if (!seg) return [];
  const V = fullView(src.width, src.height), cc = cache.pa || (cache.pa = {}), base = personAlphaBase(cc, src, seg, p, V);
  const lab = cc.lab || (cc.lab = labelComp(base, src.width, src.height)), total = lab.sizes.reduce((a, b) => a + b, 0) || 1;
  const faceIn = new Map(); for (const f of ai.faces || []) { const l = labelAt(lab, f[4].x * src.width, f[4].y * src.height); if (l) faceIn.set(l, (faceIn.get(l) || 0) + 1); }
  const off = new Set((p.subjOff || []).map(([x, y]) => labelAt(lab, x * src.width, y * src.height)));
  return lab.sizes.map((n, id) => ({ id, n, share: n / total, cx: ((lab.seed[id] % lab.gw) + .5) * lab.st / src.width, cy: (((lab.seed[id] / lab.gw) | 0) + .5) * lab.st / src.height, faces: faceIn.get(id) || 0, on: !off.has(id) }))
    .filter(o => o.id && o.share > .002).sort((a, b) => b.n - a.n);
}
function personAlphaBase(cc, src, seg, p, V) {
  const { width: w, height: h } = src;
  const ak = [w, h, p.feather, V.W, V.H, V.ox, V.oy, p.edge?.ai ?? 1].join();
  if (cc.ak !== ak || cc.seg !== seg || cc.src !== src) { cc.A0 = refineAlpha(src, seg, V, p.feather, p.edge?.ai ?? 1); cc.ak = ak; cc.seg = seg; cc.src = src; cc.mask = null; cc.BG = null; cc.lab = null; }
  return cc.A0;
}
function edgeAdjust(A0, w, h, V, e) {
  if (!e || (!e.smooth && !e.contrast && !e.shift)) return A0;
  const n = w * h, R = ref(V); let A = new Float32Array(n); for (let j = 0; j < n; j++) A[j] = A0[j] / 255;
  if (e.smooth || e.shift) { // làm trơn + dời viền: làm mờ rồi cắt ở ngưỡng lệch
    const r = Math.max(1, Math.round((e.smooth / 100) * R / 160 + Math.abs(e.shift) / 100 * R / 220)), B = blur1(A, w, h, r), t = .5 - e.shift / 100 * .35, sw = .5 - e.smooth / 100 * .3;
    for (let j = 0; j < n; j++) { const v = (B[j] - (t - sw / 2)) / sw; A[j] = Math.min(1, Math.max(0, v)); }
  }
  if (e.contrast) { const c = 1 + e.contrast / 25; for (let j = 0; j < n; j++) A[j] = Math.min(1, Math.max(0, (A[j] - .5) * c + .5)); }
  const out = new Uint8Array(n); for (let j = 0; j < n; j++) out[j] = A[j] * 255; return out;
}
function personAlphaStrokes(cc, src, p, V) {
  const { width: w, height: h } = src;
  const ek = JSON.stringify(p.edge || {});
  if (cc.mask !== p.mask || cc.ek !== ek) { cc.mask = null; cc.ek = ek; }
  if (cc.mask !== p.mask) { cc.A = p.mask?.length ? cc.B1.slice() : cc.B1; if (p.mask?.length) { if (!cc.BG) { const [Wb, C] = oldBackground(src, cc.A0, w, h, ref(V)); cc.BG = [Wb, C]; } applyStrokes(cc.A, src, w, h, V, p.mask, cc.BG); } cc.mask = p.mask; cc.AE = edgeAdjust(cc.A, w, h, V, p.edge); }
  return cc.AE;
}
export function personAlpha(src, ai, p, cache, V = fullView(src.width, src.height)) {
  const seg = ai?.matte || ai?.seg; if (!seg) return null;
  return personAlphaC(cache.pa || (cache.pa = {}), src, seg, p, V, ai?.obj);
}
// tô vùng người thành lớp phủ: mặt nạ trắng đen · nền đen · nền trắng · ô vuông · đỏ
export function tintAlpha(A, w, h, vm) {
  const id = new ImageData(w, h), D = id.data;
  for (let j = 0; j < A.length; j++) { const o = j * 4, a = A[j], na = 255 - a;
    if (vm === 'mask') { D[o] = D[o + 1] = D[o + 2] = a; D[o + 3] = 255; }
    else if (vm === 'black') D[o + 3] = na;
    else if (vm === 'white') { D[o] = D[o + 1] = D[o + 2] = 255; D[o + 3] = na; }
    else if (vm === 'checker') { const v = (((j % w) >> 4) + (((j / w) | 0) >> 4)) & 1 ? 205 : 255; D[o] = D[o + 1] = D[o + 2] = v; D[o + 3] = na; }
    else { D[o] = 255; D[o + 1] = 40; D[o + 2] = 60; D[o + 3] = na * .55; } }
  return id;
}
// Độ trong suốt (alpha) của người, tinh chỉnh theo ảnh thật bằng "guided filter":
// mặt nạ AI (MODNet) cho biết đâu là người; bộ lọc dựa vào độ sáng ảnh gốc để mép bám đúng từng sợi tóc.
// Chỉ tinh chỉnh ở dải viền (nơi AI không chắc), phần lõi người và nền giữ nguyên.
// Bỏ các đốm rời rạc (mảng nền sót lại không dính vào người): gom vùng liền nhau trên lưới thu nhỏ,
// vùng nào nhỏ hơn 0,4% vùng lớn nhất thì xóa trong suốt hẳn.
function labelComp(A, w, h, thr = 12) {
  const st = Math.max(1, Math.ceil(Math.max(w, h) / 1200)), gw = Math.ceil(w / st), gh = Math.ceil(h / st), G = new Uint8Array(gw * gh), L = new Int32Array(gw * gh), sizes = [0], sx = [0], sy = [0], seed = [0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (A[y * w + x] > thr) G[((y / st) | 0) * gw + ((x / st) | 0)] = 1;
  for (let i = 0; i < G.length; i++) {
    if (!G[i] || L[i]) continue; const id = sizes.length, q = [i]; L[i] = id; let n = 0, ax = 0, ay = 0;
    while (q.length) { const k = q.pop(), x = k % gw; n++; ax += x; ay += (k / gw) | 0; for (const t of [x > 0 ? k - 1 : -1, x < gw - 1 ? k + 1 : -1, k - gw, k + gw, x > 0 ? k - gw - 1 : -1, x < gw - 1 ? k - gw + 1 : -1, x > 0 ? k + gw - 1 : -1, x < gw - 1 ? k + gw + 1 : -1]) if (t >= 0 && t < G.length && G[t] && !L[t]) { L[t] = id; q.push(t); } }
    sizes.push(n); sx.push(ax / n); sy.push(ay / n); seed.push(i);
  }
  return { L, gw, gh, st, sizes, sx, sy, seed };
}
// tìm nhãn vùng chứa điểm (tọa độ điểm ảnh); nếu rơi vào khe trống thì tìm vùng gần nhất trong bán kính nhỏ
function labelAt(lab, px, py) {
  const gx = Math.round(px / lab.st), gy = Math.round(py / lab.st);
  for (let r = 0; r <= 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const x = gx + dx, y = gy + dy; if (x < 0 || y < 0 || x >= lab.gw || y >= lab.gh) continue; const l = lab.L[y * lab.gw + x]; if (l) return l; }
  return 0;
}
function dropIslands(A, w, h) {
  const st = Math.max(1, Math.ceil(Math.max(w, h) / 1200)), gw = Math.ceil(w / st), gh = Math.ceil(h / st), G = new Uint8Array(gw * gh), L = new Int32Array(gw * gh), sizes = [0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (A[y * w + x] > 12) G[((y / st) | 0) * gw + ((x / st) | 0)] = 1;
  for (let i = 0; i < G.length; i++) {
    if (!G[i] || L[i]) continue; const id = sizes.length, q = [i]; L[i] = id; let n = 0;
    while (q.length) { const k = q.pop(), x = k % gw; n++; for (const t of [x > 0 ? k - 1 : -1, x < gw - 1 ? k + 1 : -1, k - gw, k + gw, x > 0 ? k - gw - 1 : -1, x < gw - 1 ? k - gw + 1 : -1, x > 0 ? k + gw - 1 : -1, x < gw - 1 ? k + gw + 1 : -1]) if (t >= 0 && t < G.length && G[t] && !L[t]) { L[t] = id; q.push(t); } }
    sizes.push(n);
  }
  const big = Math.max(0, ...sizes); if (!big) return;
  const inn = new Uint32Array(sizes.length); for (let i = gw + 1; i < G.length - gw - 1; i++) { const l = L[i]; if (l && L[i - 1] === l && L[i + 1] === l && L[i - gw] === l && L[i + gw] === l) inn[l]++; }
  const drop = sizes.map((s, l) => s > 0 && (s < big * .004 || (s < big * .03 && inn[l] < s * .65))); // rời hẳn khỏi người mà chỉ là vệt mảnh (cành cây, dây) → nền
  if (!drop.some(Boolean)) return;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const l = L[((y / st) | 0) * gw + ((x / st) | 0)]; if (l && drop[l]) A[y * w + x] = 0; }
}
// Hạt phim: cỡ hạt theo KHUNG HÌNH (cạnh ngắn ≈ 1200 hạt) chứ không theo điểm ảnh → ảnh xem, ảnh xuất to hay nhỏ, bản in đều thấy hạt như nhau.
// Hai lưới lệch nhau nửa ô để hạt đều, không lộ ô vuông. Tính sẵn theo hàng nên nhẹ.
function grainOf(w, V) {
  const R = ref(V), k = 1200 / R, amp = .95 * Math.min(1, R / 1200), rnd = (a, b) => { let t = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0; t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) & 1023) / 1023 - .5; };
  const L = [0, .5].map((o, q) => { const x0 = Math.floor(V.ox * k + o), n = Math.ceil(w * k) + 3, I = new Int32Array(w), T = new Float32Array(w); for (let x = 0; x < w; x++) { const u = (x + V.ox) * k + o, i = Math.floor(u); I[x] = i - x0; T[x] = u - i; } return { o, q, x0, n, I, T, y: null, A: new Float32Array(n), B: new Float32Array(n), M: new Float32Array(n) }; });
  const fill = (l, a, y) => { for (let i = 0; i < l.n; i++) a[i] = rnd(l.x0 + i + l.q * 7919, y + l.q * 104729); }, [P, Q] = L;
  return { row(y) { for (const l of L) { const v = (y + V.oy) * k + l.o, i = Math.floor(v), t = v - i; if (l.y !== i) { fill(l, l.A, i); fill(l, l.B, i + 1); l.y = i; } for (let x = 0; x < l.n; x++) l.M[x] = l.A[x] + (l.B[x] - l.A[x]) * t; } },
    at(x) { const i = P.I[x], j = Q.I[x], a = P.M[i], b = Q.M[j]; return (a + (P.M[i + 1] - a) * P.T[x] + b + (Q.M[j + 1] - b) * Q.T[x]) * amp; } };
}
function refineAlpha(src, seg, V, feather, aiEdge = 1) {
  const { width: w, height: h, data: s } = src, n = w * h, R = ref(V);
  const mc = mkCanvas(w, h), mx = mc.getContext('2d', { willReadFrequently: true });
  mx.imageSmoothingQuality = 'high'; drawSeg(mx, seg, V);
  const md = mx.getImageData(0, 0, w, h).data, P = new Float32Array(n), I = new Float32Array(n);
  for (let i = 0, j = 0; j < n; i += 4, j++) { P[j] = md[i] / 255; I[j] = (.299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2]) / 255; }
  const r = Math.max(2, Math.round(R / 300)), eps = 1.5e-4;
  const mI = blur1(I, w, h, r), mP = blur1(P, w, h, r), II = new Float32Array(n), IP = new Float32Array(n);
  for (let j = 0; j < n; j++) { II[j] = I[j] * I[j]; IP[j] = I[j] * P[j]; }
  const cII = blur1(II, w, h, r), cIP = blur1(IP, w, h, r), A = new Float32Array(n), Bq = new Float32Array(n);
  for (let j = 0; j < n; j++) { const v = cII[j] - mI[j] * mI[j], c = cIP[j] - mI[j] * mP[j]; A[j] = c / (v + eps); Bq[j] = mP[j] - A[j] * mI[j]; }
  const mA = blur1(A, w, h, r), mB = blur1(Bq, w, h, r), band = blur1(P, w, h, r * 3), out = new Uint8Array(n), U = busyBack(src, P, w, h, R);
  for (let j = 0; j < n; j++) {
    const q = Math.min(1, Math.max(0, mA[j] * I[j] + mB[j])), bd = band[j];
    // trọng số dải viền: 0 ở lõi người/nền chắc chắn, 1 ở vùng viền tóc
    const t = bd <= .005 || bd >= .995 ? 0 : 1;
    out[j] = (P[j] + (q - P[j]) * (q > P[j] ? t * (1 - clamp((U[j] - .1) / .15, 0, 1)) : t)) * 255;
  }
  // Bỏ "quầng nền": điểm viền nào có màu gần giống nền cũ xung quanh thì là nền (α → 0); sợi tóc khác màu nền thì giữ
  const [Wb, C] = oldBackground(src, out, w, h, R), CP = 26, CF = 22;
  for (let j = 0, i = 0; j < n; j++, i += 4) {
    const a = out[j] / 255; if (a <= 0 || a >= .985 || Wb[j] < 1e-4 || P[j] >= .9) continue;
    const dr = s[i] - C[0][j] / Wb[j], dg = s[i + 1] - C[1][j] / Wb[j], db = s[i + 2] - C[2][j] / Wb[j], dist = Math.sqrt(dr * dr + dg * dg + db * db);
    const keep = Math.min(1, Math.max(0, (dist - CP * (1 - a)) / CF));
    let v = a * keep; v = Math.min(1, Math.max(0, (v - .5) * 1.15 + .5)); out[j] = v * 255;
  }
  // Chốt 2 đầu: ≥ 94% là người → đặc 100%, ≤ 3% là nền → trong suốt 100%; chỉ dải viền thật mới trong suốt từng phần
  for (let j = 0; j < n; j++) { const v = out[j] / 255; out[j] = v >= .94 ? 255 : v <= .03 ? 0 : (v - .03) / .91 * 255; }
  if (aiEdge) colorMatte(out, src, w, h, R, P, U); // AI tính lại viền theo màu (sợi tóc, mép voan)
  dropIslands(out, w, h);
  // "Làm mềm viền": trộn nhẹ với bản làm mờ
  if (feather > 0) { const f = feather / 100, F32 = new Float32Array(n); for (let j = 0; j < n; j++) F32[j] = out[j]; const bl = blur1(F32, w, h, Math.max(1, Math.round(R / 500))); for (let j = 0; j < n; j++) out[j] = out[j] + (bl[j] - out[j]) * f; }
  return out;
}
// Khử màu nền cũ ở viền tóc: ước lượng màu nền phía sau mỗi điểm viền (trung bình các điểm nền xung quanh),
// rồi thay đúng phần nền đó bằng nền mới: kết quả = ảnh + (1 − α)·(nền mới − nền cũ ước lượng).
// Ước lượng màu NỀN phía sau mỗi điểm: chỉ lấy các điểm chắc chắn là nền (α≈0), tầm gần trước, thiếu thì lấy tầm xa
// (để giữa một tấm voan rộng vẫn biết phía sau là rèm màu gì). Trả về [W, C] như oldBackground.
function bgEstimate(img, A, w, h, R) {
  const n = w * h, d = img.data, wgt = new Float32Array(n), ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let j = 0, i = 0; j < n; j++, i += 4) { const q = A[j] < 10 ? 1 : 0; wgt[j] = q; if (q) { ch[0][j] = d[i]; ch[1][j] = d[i + 1]; ch[2][j] = d[i + 2]; } }
  const r1 = Math.max(4, Math.round(R / 70)), r2 = Math.max(12, Math.round(R / 12));
  const W1 = blur1(wgt, w, h, r1), C1 = ch.map(c => blur1(c, w, h, r1)), W2 = blur1(wgt, w, h, r2), C2 = ch.map(c => blur1(c, w, h, r2));
  for (let j = 0; j < n; j++) if (W1[j] < .04 && W2[j] > 1e-4) { const k = W1[j] / W2[j] * 0; W1[j] = W2[j]; C1[0][j] = C2[0][j]; C1[1][j] = C2[1][j]; C1[2][j] = C2[2][j]; }
  return [W1, C1];
}
// Ước lượng màu VẬT THỂ (tóc, da, áo) gần mỗi điểm: trung bình các điểm chắc chắn là người (α≈1)
function fgEstimate(img, A, w, h, R) {
  const n = w * h, d = img.data, wgt = new Float32Array(n), ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let j = 0, i = 0; j < n; j++, i += 4) { const q = A[j] > 245 ? 1 : 0; wgt[j] = q; if (q) { ch[0][j] = d[i]; ch[1][j] = d[i + 1]; ch[2][j] = d[i + 2]; } }
  const r = Math.max(3, Math.round(R / 110));
  return [blur1(wgt, w, h, r), ch.map(c => blur1(c, w, h, r))];
}
// Alpha matting theo màu: mỗi điểm là hỗn hợp I = α·F + (1−α)·B (F = màu vật thể, B = màu nền) → α = (I−B)·(F−B) / |F−B|².
// Chỉ tính ở dải viền (tóc, mép áo) nơi AI không chắc; tách được cả sợi tóc mảnh mà mặt nạ AI bỏ sót.
// Nền quanh mỗi điểm lốm đốm tới mức nào so với chênh lệch người / nền (cành lá, song cửa, hoa): 0 = nền phẳng, tin màu; càng lớn nền càng có mẩu giống màu tóc,
// không được tự thêm "tóc" theo màu mà theo mặt nạ AI. Tính theo mặt nạ AI (P) vì vùng tách đang tính có thể đã dính mẩu nền.
function busyBack(src, P, w, h, R) {
  const n = w * h, s = src.data, l0 = new Float32Array(n), l1 = new Float32Array(n), l2 = new Float32Array(n), f0 = new Float32Array(n), f1 = new Float32Array(n);
  for (let j = 0, i = 0; j < n; j++, i += 4) { const l = .299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2]; if (P[j] < .03) { l0[j] = 1; l1[j] = l; l2[j] = l * l; } else if (P[j] > .97) { f0[j] = 1; f1[j] = l; } }
  const r = Math.max(6, Math.round(R / 40)), S0 = blur1(l0, w, h, r), S1 = blur1(l1, w, h, r), S2 = blur1(l2, w, h, r), F0 = blur1(f0, w, h, r), F1 = blur1(f1, w, h, r), U = new Float32Array(n);
  for (let j = 0; j < n; j++) if (S0[j] > .02 && F0[j] > .005) { const m = S1[j] / S0[j], sd = Math.sqrt(Math.max(0, S2[j] / S0[j] - m * m)); U[j] = Math.min(1, sd / (Math.abs(F1[j] / F0[j] - m) + 1)); }
  return U;
}
function colorMatte(A, src, w, h, R, P0, U) {
  const n = w * h, s = src.data, Af = new Float32Array(n); for (let j = 0; j < n; j++) Af[j] = A[j] / 255;
  const band = blur1(Af, w, h, Math.max(3, Math.round(R / 80))), [Wb, Cb] = bgEstimate(src, A, w, h, R), [Wf, Cf] = fgEstimate(src, A, w, h, R);
  for (let j = 0, i = 0; j < n; j++, i += 4) {
    const bd = band[j]; if (bd <= .01 || bd >= .995 || Wb[j] < 1e-4 || Wf[j] < 1e-4) continue;
    const b0 = Cb[0][j] / Wb[j], b1 = Cb[1][j] / Wb[j], b2 = Cb[2][j] / Wb[j], f0 = Cf[0][j] / Wf[j], f1 = Cf[1][j] / Wf[j], f2 = Cf[2][j] / Wf[j];
    const d0 = f0 - b0, d1 = f1 - b1, d2 = f2 - b2, dd = d0 * d0 + d1 * d1 + d2 * d2; if (dd < 900) continue; // vật thể và nền cùng màu → không tách theo màu được
    let al = Math.min(1, Math.max(0, ((s[i] - b0) * d0 + (s[i + 1] - b1) * d1 + (s[i + 2] - b2) * d2) / dd));
    // nếp vải nền: cùng sắc màu với nền, chỉ sáng/tối hơn → vẫn là nền (tránh vệt mờ quanh tóc)
    { const sp = s[i] + s[i + 1] + s[i + 2] + 1, sb = b0 + b1 + b2 + 1, sf = f0 + f1 + f2 + 1, dcB = Math.hypot(s[i] / sp - b0 / sb, s[i + 1] / sp - b1 / sb, s[i + 2] / sp - b2 / sb), dcF = Math.hypot(s[i] / sp - f0 / sf, s[i + 1] / sp - f1 / sf, s[i + 2] / sp - f2 / sf);
      if (dcB * 420 < 20 && dcF > dcB * 1.4) al *= Math.max(0, dcB * 420 / 20) ** 3; }
    const conf = Math.min(1, (Math.sqrt(dd) - 30) / 60) * Math.min(1, Math.min(bd, 1 - bd) * 8 + .25), a = Af[j];
    if (U && U[j]) { const lo = Math.min(al, P0[j]); al = lo + (al - lo) * clamp((al / U[j] - 1.6) / 1.2, 0, 1); } // màu chỉ lệch cỡ độ lốm đốm sẵn có của nền → vẫn là nền; lệch hẳn mới là tóc
    // giữ lõi người: không hạ α của điểm đã gần như chắc chắn là người trừ khi màu rất giống nền
    let v = a + (al - a) * conf; if (P0 && P0[j] >= .9) v = Math.max(v, a); // AI chắc chắn là người/vật → chỉ được thêm, không khoét
    A[j] = Math.max(0, Math.min(255, (a > .9 && al > .6 ? Math.max(a, v) : v) * 255));
  }
}
function oldBackground(img, A, w, h, R) {
  const n = w * h, r = Math.max(4, Math.round(R / 70)), wgt = new Float32Array(n), ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)], d = img.data;
  for (let j = 0, i = 0; j < n; j++, i += 4) { const b = (255 - A[j]) / 255, q = b * b * b; wgt[j] = q; ch[0][j] = d[i] * q; ch[1][j] = d[i + 1] * q; ch[2][j] = d[i + 2] * q; }
  const W = blur1(wgt, w, h, r), C = ch.map(c => blur1(c, w, h, r));
  return [W, C];
}
// Làm mờ nền phía sau người: chỉ lấy màu của NỀN (bỏ hẳn điểm thuộc người) nên áo trắng, mũ màu không toả quầng ra xung quanh.
// Tính trên lưới thu nhỏ (ô f điểm, canh theo cả ảnh để các mảnh khi xuất khớp nhau) rồi phóng mượt trở lại → nhanh, dùng được cho ảnh 16-bit.
function blurBehind(s, A, w, h, sg, V, deep) {
  const f = Math.max(1, Math.floor(sg / 3)), px = V.ox % f, py = V.oy % f, gw = Math.ceil((w + px) / f), gh = Math.ceil((h + py) / f), n = gw * gh, W = new Float32Array(n), ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)], N = new Float32Array(n);
  for (let y = 0, j = 0, i = 0; y < h; y++) { const g0 = (((y + py) / f) | 0) * gw; for (let x = 0; x < w; x++, j++, i += 4) { const g = g0 + (((x + px) / f) | 0), a = 1 - A[j] / 255, q = a * a * a + 1e-5; W[g] += q; N[g]++; ch[0][g] += s[i] * q; ch[1][g] += s[i + 1] * q; ch[2][g] += s[i + 2] * q; } }
  // ô sát người còn dính chút màu áo, tóc → giảm trọng số theo ô ít nền nhất ở cạnh
  const O = new Float32Array(n); for (let g = 0; g < n; g++) O[g] = W[g] / Math.max(1, N[g]);
  for (let y = 0, g = 0; y < gh; y++) for (let x = 0; x < gw; x++, g++) { let m = 1; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v; if (X >= 0 && Y >= 0 && X < gw && Y < gh) m = Math.min(m, O[Y * gw + X]); } const k = (m + 1e-4) / Math.max(1, N[g]); W[g] *= k; for (const c of ch) c[g] *= k; }
  const t = sg / f, r = Math.max(1, Math.round((Math.sqrt(1 + 4 * t * t) - 1) / 2)), B = a => blur1(blur1(blur1(a, gw, gh, r), gw, gh, r), gw, gh, r), Wb = B(W), C = ch.map(B);
  for (let g = 0; g < n; g++) { const k = 1 / Math.max(1e-12, Wb[g]); C[0][g] *= k; C[1][g] *= k; C[2][g] *= k; }
  const out = deep ? new Float16Array(w * h * 4) : new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) { const v = clamp((y + py + .5) / f - .5, 0, gh - 1), y0 = Math.min(gh - 1, v | 0), y1 = Math.min(gh - 1, y0 + 1), ty = v - y0;
    for (let x = 0; x < w; x++, i += 4) { const u = clamp((x + px + .5) / f - .5, 0, gw - 1), x0 = u | 0, x1 = Math.min(gw - 1, x0 + 1), tx = u - x0, a = y0 * gw + x0, b = y0 * gw + x1, c = y1 * gw + x0, d = y1 * gw + x1;
      for (let k = 0; k < 3; k++) { const m = C[k], p = m[a] + (m[b] - m[a]) * tx, q = m[c] + (m[d] - m[c]) * tx; out[i + k] = p + (q - p) * ty; } out[i + 3] = 255; } }
  return out;
}
export function composite(dst, seg, p, bgImg, cc, src, V, obj, fast) {
  if (p.bgmode === 'none' || !seg) return;
  const { width: w, height: h } = dst, D = dst.data, R = ref(V);
  const A = personAlphaC(cc, src, seg, p, V, obj);
  if (p.bgmode === 'transparent') {
    // PNG trong suốt: khử màu nền cũ khỏi viền tóc trước khi đặt độ trong suốt
    const [Wb, C] = bgEstimate(dst, A, w, h, R), dc = (p.edge?.decon ?? 100) / 100;
    for (let i = 0, j = 0; j < A.length; i += 4, j++) { const a = A[j] / 255; D[i + 3] = A[j]; if (!dc) continue; if (a <= .02 || a >= .98 || Wb[j] < 1e-4) continue; for (let k = 0; k < 3; k++) { const bg = C[k][j] / Wb[j], f = Math.min(255, Math.max(0, (D[i + k] - (1 - a) * bg) / a)); D[i + k] += (f - D[i + k]) * dc; } }
    return;
  }
  const bk = [p.bgmode, p.bgcolor, p.bgblur, w, h, p.bgmode === 'image' ? bgImg : '', p.bgmode === 'blur' ? src : '', V.W, V.H, V.ox, V.oy];
  const sg = Math.max(1, p.bgblur / 100 * R * .03);
  if (p.bgmode === 'blur') bk.push(A);
  if (!cc.bk || cc.bk.length !== bk.length || cc.bk.some((v, i) => v !== bk[i])) if (p.bgmode === 'blur') { cc.G = blurBehind(src.data, A, w, h, sg, V, isDeep(D)); cc.bk = bk;
  } else {
    const deep = isDeep(D), bc = mkCanvas(w, h), bx = ctx2(bc, deep);
    if (p.bgmode === 'color') { bx.fillStyle = p.bgcolor; bx.fillRect(0, 0, w, h); }
    else if (p.bgmode === 'image' && bgImg) { const s = Math.max(V.W / bgImg.width, V.H / bgImg.height); bx.drawImage(bgImg, (V.W - bgImg.width * s) / 2 - V.ox, (V.H - bgImg.height * s) / 2 - V.oy, bgImg.width * s, bgImg.height * s); }
    cc.G = deep ? getDeep(bx, w, h) : bx.getImageData(0, 0, w, h).data; cc.bk = bk;
  }
  const dc = (p.edge?.decon ?? 100) / 100;
  // nền cũ ước lượng: chỉ tính lại khi vùng tách hoặc màu ảnh đổi đáng kể (đỡ giật khi kéo thanh trượt)
  const obK = JSON.stringify(p);
  if (cc.obA !== A || !cc.ob || (cc.obK !== obK && !fast)) { cc.ob = bgEstimate(dst, A, w, h, R); cc.obA = A; cc.obK = obK; }
  const G = cc.G, [Wb, C] = cc.ob;
  for (let i = 0, j = 0; j < A.length; i += 4, j++) {
    const a8 = A[j]; if (a8 === 255) continue; const a = a8 / 255, b = 1 - a;
    if (a8 === 0 || Wb[j] < 1e-4) { D[i] = D[i] * a + G[i] * b; D[i + 1] = D[i + 1] * a + G[i + 1] * b; D[i + 2] = D[i + 2] * a + G[i + 2] * b; continue; }
    // viền: thay phần nền cũ lẫn trong điểm ảnh bằng nền mới (không còn quầng màu nền cũ quanh tóc). Phần của người không thể vượt quá độ đặc α,
    // nên chỗ gần trong suốt không giữ lại vệt lá, song cửa của nền cũ
    for (let k = 0; k < 3; k++) { const old = C[k][j] / Wb[j], plain = D[i + k] * a + G[i + k] * b, deco = Math.min(255 * a, Math.max(0, D[i + k] - b * old)) + b * G[i + k]; D[i + k] = Math.min(255, Math.max(0, plain + (deco - plain) * dc)); }
  }
}

// ---------- Toàn bộ quy trình ----------
// env: { bgImg, cubes }  ·  cache: bộ nhớ đệm của bản xem trước  ·  V: vị trí mảnh trong cả ảnh
const grown = (L, e, w, h) => L.map(b => { const x0 = Math.max(0, b.x0 - e), y0 = Math.max(0, b.y0 - e); return { x0, y0, w: Math.min(w, b.x0 + b.w + e) - x0, h: Math.min(h, b.y0 + b.h + e) - y0 }; });
// Kéo thanh thì từng nốt MỜ DẦN rồi mất hẳn (không biến mất đột ngột): nốt càng rõ càng mờ sớm, từ mức 40 là sạch; nốt mờ thì cần kéo cao hơn
const spotFade = (con, v) => { if (!(v > 0)) return 0; const v0 = clamp((15 - con) / 12.5, 0, 1.2) ** (1 / .7), a = v0 * .45, b = Math.max(.4, Math.min(1, v0 + .04)); return v0 > 1.02 ? 0 : clamp((v - a) / (b - a), 0, 1); };
function spotApply(base, BL, M, p) {
  const s = base.data, n = base.width * base.height, H = BL.heal, ac = p.acne / 100, bo = p.body / 100, mole = p.keepMole ?? 1; let d = null, D = null;
  for (let j = 0; j < n; j++) { const cv = BL.cov[j]; if (!(cv > 0)) continue; const cn = BL.con[j]; if (cn < 0 && mole) continue;
    const a = cv * spotFade(Math.abs(cn), (M.oval ? M.oval[j] : 0) > .5 ? ac : bo); if (!(a > 0)) continue;
    if (!d) { d = likeImg(s, base.width, base.height); D = d.data; D.set(s); } const i = j * 4; for (let c = 0; c < 3; c++) D[i + c] = s[i + c] + (H[i + c] - s[i + c]) * a; }
  return d || base;
}
// ---------- Mỡ vùng nách, rạn da ----------
// Góc nách = chỗ mép trên của áo (cúp ngực, hai dây, sát nách) kết thúc, ngay cạnh cánh tay trần. Phần da ngay trên góc đó hay bị áo ép phồng, hằn nếp
export function armpits(faces, seg, V) {
  const gw = Math.min(900, Math.max(480, seg.width)), gh = Math.max(8, Math.round(gw * V.H / V.W)), c = mkCanvas(gw, gh), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(seg, 0, 0, gw, gh); const d = x.getImageData(0, 0, gw, gh).data, sc = gw / V.W, FV = { W: V.W, H: V.H, ox: 0, oy: 0 }, out = [];
  const sk = (x, y) => x >= 0 && y >= 0 && x < gw && y < gh && d[(y * gw + x) * 4 + 1] > 128, cl = (x, y) => { if (x < 0 || y < 0 || x >= gw || y >= gh) return false; const i = (y * gw + x) * 4; return d[i] > 128 && d[i + 1] < 90 && d[i + 2] < 90; };
  for (const [fi, f] of faces.entries()) { const g = geo(f, FV), a = g.P(10), b = g.P(152), F = Math.max(g.fw, dist(a, b) * .74) * sc; if (F < 9 || g.down[1] < .6) continue; const cx = b[0] * sc, cy = b[1] * sc;
    // da ngực, vai để trần thì nối liền từ cổ xuống. Cẳng tay, bàn tay giơ trước bụng cách cổ một lớp áo → không phải nách
    const seen = new Uint8Array(gw * gh), Q = [], put = (x, y) => { if (x < 0 || y < 0 || x >= gw || y >= gh || seen[y * gw + x] || Math.abs(x - cx) > F * 2.6 || y < cy - F * .1 || y > cy + F * 2.4 || !sk(x, y)) return; seen[y * gw + x] = 1; Q.push(x, y); }; for (let y = Math.round(cy + F * .15); y < cy + F * .5; y++) for (let x = Math.round(cx - F * .2); x <= cx + F * .2; x++) put(x, y); while (Q.length) { const y = Q.pop(), x = Q.pop(); put(x - 1, y); put(x + 1, y); put(x, y - 1); put(x, y + 1); }
    for (const s of [-1, 1]) { let K = null, y0 = null, gap = 0; const at = [], hL = Math.max(2, Math.round(F * .14)), top = Math.round(cy + F * .25), bot = Math.min(gh - 2, Math.round(cy + F * 2.35));
      const body = Math.round(F * .5); // thân áo phải dày: dây áo, khăn choàng cổ, vòng cổ thì mỏng
      for (let q = Math.round(F * .1); q < F * 2.1; q++) { const X = Math.round(cx + s * q); if (X < 1 || X >= gw - 1) break; let hit = null; for (let y = top, run = 0; y < bot; y++) { if (sk(X, y)) { run++; continue; } if (run >= hL && cl(X, y + 1)) { let c = 0; while (c < body && cl(X, y + 1 + c)) c++; if (c >= body && (y0 === null || Math.abs(y - y0) < F * .5)) { hit = y; break; } y += c; } run = 0; } if (hit === null) { if (y0 !== null && ++gap > F * .5) break; continue; } y0 = hit; gap = 0; at.push([X, hit]); }
      if (at.length < F * .2) continue; K = at[at.length - 1]; let m = 0, n = 0; // bên kia góc áo phải là cánh tay trần (áo có tay, voan phủ thì không có gì để giảm)
      for (let v = 0; v <= 6; v++) for (let u = 2; u <= 7; u++) { n++; if (sk(Math.round(K[0] + s * F * .06 * u), Math.round(K[1] + F * (-.3 + .09 * v)))) m++; } if (m / n < .6) continue; { let c = 0; for (let v = 1; v <= 4; v++) for (let u = -2; u <= 1; u++) { const X = Math.round(K[0] + s * u * F * .06), Y = Math.round(K[1] - v * F * .06); if (X >= 0 && Y >= 0 && X < gw && Y < gh && seen[Y * gw + X]) c++; } if (c < 6) continue; }
      out.push({ x: K[0] / sc, y: K[1] / sc, F: F / sc, s, i: fi }); } }
  return out;
}
const pitMemo = new WeakMap(), pitsOf = (ai, V) => { if (!ai?.seg || !ai.faces?.length) return []; const k = V.W / V.H; let e = pitMemo.get(ai.seg); if (!e || e.f !== ai.faces) { const q = armpits(ai.faces, ai.seg, { W: 1000 * k, H: 1000 }); pitMemo.set(ai.seg, e = { f: ai.faces, q }); } const z = V.H / 1000; return e.q.map(p => ({ ...p, x: p.x * z, y: p.y * z, F: p.F * z })); };
// san nếp hằn và chỗ phồng trên da quanh góc nách (giữ vân da), phần thu gọn hình dáng nằm ở pitField()
function pitFix(img, M, pits, V, amt) {
  const w = img.width, h = img.height, s = img.data, sk = M.skin; let out = null;
  for (const p of pits) { const F = p.F, cx = p.x + p.s * F * .1 - V.ox, cy = p.y - F * .2 - V.oy, R = F * .78, e = F * .2, x0 = Math.max(0, cx - R - e | 0), y0 = Math.max(0, cy - R - e | 0), x1 = Math.min(w, cx + R + e | 0), y1 = Math.min(h, cy + R + e | 0), W = x1 - x0, H = y1 - y0; if (W < 8 || H < 8) continue; const N = W * H;
    if (!out) { out = likeImg(s, w, h); out.data.set(s); } const d = out.data, K = new Float32Array(N), Q = [0, 1, 2].map(() => new Float32Array(N)); let mr = 0, mb = 0, mn = 0;
    for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) { const o = (y + y0) * w + x + x0; if (sk[o] > .9) { const i = o * 4, l = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2] + 4; mr += d[i] / l; mb += d[i + 2] / l; mn++; } } if (mn < 40) continue; mr /= mn; mb /= mn;
    for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) { const o = (y + y0) * w + x + x0, i = o * 4, l = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2] + 4, c = Math.hypot(d[i] / l - mr, d[i + 2] / l - mb); K[j] = sk[o] * clamp((.3 - c) / .12, 0, 1); /* dây áo, vòng cổ: khác màu da */ for (let q = 0; q < 3; q++) Q[q][j] = d[i + q] * K[j]; }
    const er = Math.max(1, Math.round(F * .012)), ks = blur1(K, W, H, er), B = (r) => { const n = blur1(blur1(K, W, H, r), W, H, r), q = Q.map(a => blur1(blur1(a, W, H, r), W, H, r)); return (c, j) => q[c][j] / (n[j] + 1e-3); }, fine = B(Math.max(1, Math.round(F * .012))), wide = B(Math.max(3, Math.round(F * .17)));
    for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) { const t = Math.hypot(x + x0 - cx, y + y0 - cy) / R; if (t >= 1 || K[j] < .05) continue; const k0 = (1 - t * t) ** 2 * clamp(1.6 - Math.max(0, .55 - t) * 0, 0, 1) * K[j] * clamp((ks[j] - .55) / .35, 0, 1) * amt, i = ((y + y0) * w + x + x0) * 4; let lf = 0, lw = 0; for (let q = 0; q < 3; q++) { const c = [.299, .587, .114][q]; lf += fine(q, j) * c; lw += wide(q, j) * c; } const lr = Math.log((lw + 6) / (lf + 6)), a = k0 * clamp((.75 - Math.abs(lr)) / .3, 0, 1); /* tối hẳn = khe giữa tay và thân: giữ */
      for (let q = 0; q < 3; q++) d[i + q] *= Math.exp(Math.log((wide(q, j) + 6) / (fine(q, j) + 6)) * .95 * a); } }
  return out || img;
}
function pitField(w, h, pits, V, amt) { const o = []; for (const p of pits) { const R = p.F * .6, cx = p.x + p.s * p.F * .04 - V.ox, cy = p.y - p.F * .12 - V.oy, x0 = Math.max(0, cx - R | 0), y0 = Math.max(0, cy - R | 0), x1 = Math.min(w - 1, cx + R | 0), y1 = Math.min(h - 1, cy + R | 0); if (x1 <= x0 || y1 <= y0) continue; const rw = x1 - x0 + 1, DX = new Float32Array(rw * (y1 - y0 + 1)), DY = new Float32Array(DX.length); for (let y = y0, k = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, k++) { const u = x - cx, v = y - cy, t = Math.hypot(u, v) / R; if (t >= 1) continue; const g = (1 - t * t) ** 2 * amt; DX[k] = u * .3 * g; DY[k] = v * .24 * g; } o.push({ x0, y0, x1, y1, rw, DX, DY }); } return o.length ? o : null; }
// Rạn da: các vệt mảnh sáng hoặc sẫm chạy song song trên da cơ thể. San dải cỡ vệt rạn về màu da quanh nó, vân da li ti giữ nguyên, khối cơ thể giữ nguyên
function stretchFix(img, C, M, w, h, F, amt) {
  const s = img.data, out = likeImg(s, w, h), d = out.data; d.set(s); const sk = M.skin, n = w * h, K = new Float32Array(n); let any = 0; for (let j = 0; j < n; j++) { const v = sk[j] * (1 - (M.oval ? M.oval[j] : 0)); if (v > .5) { K[j] = v; any++; } } if (any < 200) return img;
  for (const o of areas(K, .3, w, h, F, Math.round(F * .2) + 4, 1)) { const N = o.w * o.h, k = new Float32Array(N), Q = [0, 1, 2].map(() => new Float32Array(N)), L = new Float32Array(N); for (let y = 0, j = 0; y < o.h; y++) for (let x = 0; x < o.w; x++, j++) { const p = (y + o.y0) * w + x + o.x0, i = p * 4; k[j] = K[p]; for (let q = 0; q < 3; q++) Q[q][j] = s[i + q] * k[j]; }
    const B = r => { const nn = blur1(blur1(k, o.w, o.h, r), o.w, o.h, r), q = Q.map(a => blur1(blur1(a, o.w, o.h, r), o.w, o.h, r)); return [nn, (c, j) => q[c][j] / (nn[j] + 1e-3)]; }, [, f] = B(Math.max(1, Math.round(F * .004))), [nw, g] = B(Math.max(3, Math.round(F * .045))), ed = new Float32Array(N), rl = (fn, j) => .299 * fn(0, j) + .587 * fn(1, j) + .114 * fn(2, j) + 6;
    for (let j = 0; j < N; j++) { L[j] = Math.log(rl(f, j) / rl(g, j)); ed[j] = k[j] > .5 && Math.abs(L[j]) > .2 ? 1 : 0; } const es = blur1(ed, o.w, o.h, Math.max(1, Math.round(F * .02))); // ngón tay, rốn, nếp gấp, khớp: chênh mạnh, cả vùng đó chừa ra
    // vệt rạn là đường mảnh: lấy trung bình dọc theo 16 hướng, cả hai nửa phía trước và sau đều phải chênh thì mới là vệt (nốt ruồi chỉ lệch một phía). Lỗ chân lông không thành đường nên tự triệt tiêu, không bị xóa
    const D = new Float32Array(N), ln = new Float32Array(N); for (let y = 0, j = 0; y < o.h; y++) for (let x = 0; x < o.w; x++, j++) if (k[j] >= .5) { const i = ((y + o.y0) * w + x + o.x0) * 4; D[j] = clamp(Math.log((.299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2] + 6) / rl(g, j)), -.3, .3); }
    const stp = Math.max(1, Math.round(F * .035 / 7)), half = stp * 7 + 1, dirs = Array.from({ length: 16 }, (_, q) => { const c = Math.cos(q * Math.PI / 16), z = Math.sin(q * Math.PI / 16), v = []; for (let e = -7 * stp; e <= 7 * stp; e += stp) v.push([Math.round(c * e), Math.round(z * e)]); return v; }); let nz = 0, nc = 0;
    for (let y = half; y < o.h - half; y++) for (let x = half, j = y * o.w + half; x < o.w - half; x++, j++) { if (k[j] < .5 || es[j] > .3) continue; let b = 0; for (const v of dirs) { let m = 0, z = 0; for (let e = 0; e < 7; e++) { const A = v[e], Z = v[14 - e]; m += D[j + A[1] * o.w + A[0]]; z += D[j + Z[1] * o.w + Z[0]]; } if (m * z <= 0) continue; const q = Math.min(Math.abs(m), Math.abs(z)) / 7; if (q > Math.abs(b)) b = m > 0 ? q : -q; } ln[j] = b; if (!(j % 7)) { nz += Math.abs(b); nc++; } } const fl = Math.max(.006, nz / Math.max(1, nc) * .8);
    for (let j = 0; j < N; j++) ln[j] = Math.sign(ln[j]) * Math.max(0, Math.abs(ln[j]) - fl) * clamp((.22 - Math.abs(ln[j])) / .08, 0, 1);
    for (let y = 0, j = 0; y < o.h; y++) for (let x = 0; x < o.w; x++, j++) { if (k[j] < .5) continue; const a0 = amt * clamp((k[j] - .5) / .4, 0, 1) * clamp((nw[j] - .6) / .3, 0, 1) * clamp(1 - es[j] * 3, 0, 1), a = a0 * Math.exp(-(L[j] * L[j]) / .03); if (a0 < .01) continue; const i = ((y + o.y0) * w + x + o.x0) * 4; const e1 = Math.exp(-ln[j] * a0 * 1.08), rest = L[j] ? clamp(1 - ln[j] / L[j], 0, 1) : 1; for (let q = 0; q < 3; q++) d[i + q] *= e1 * Math.exp(Math.log((g(q, j) + 6) / (f(q, j) + 6)) * .9 * a * rest); } }
  return out;
}

// ---------- Tăng chiều cao ----------
// Mỗi hàng điểm ảnh chỉ dời lên xuống (không lệch ngang) nên cột, cửa, mép tường vẫn thẳng. Kéo dài phần chân, đầu và mặt giữ đúng tỉ lệ,
// khoảng trống trên đầu và dưới chân co lại để bù: khung ảnh không đổi. Trả về hàm: vị trí dọc trên ảnh ra (0…1) → trên ảnh vào
const tallMemo = new WeakMap();
export function tallMap(ai, W, H, p) {
  const amt = clamp((p?.tallS || 0) / 100, 0, 1); if (!amt || !ai?.seg || !ai.faces?.length) return null; const k0 = (W / H).toFixed(3) + '|' + amt, me = tallMemo.get(ai.seg); if (me?.k === k0 && me.f === ai.faces) return me.v;
  const gw = 300, gh = Math.max(16, Math.round(gw * H / W)), c = mkCanvas(gw, gh), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(ai.seg, 0, 0, gw, gh); const d = x.getImageData(0, 0, gw, gh).data, on = (x, y) => d[(y * gw + x) * 4] > 128, FV = { W: gw, H: gh, ox: 0, oy: 0 }, N = 1024, wS = new Float64Array(N), sm = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, Y = i => (i + .5) / N * gh;
  const P = ai.faces.map(f => { const g = geo(f, FV), a = g.P(10), b = g.P(152); return { x: b[0], y: b[1], t: a[1], F: Math.max(g.fw, dist(a, b) * .74), up: g.down[1] }; }), set = v => { tallMemo.set(ai.seg, { k: k0, f: ai.faces, v }); return v; }, mF = Math.max(...P.map(o => o.F)); let hi = 1e9, lo = 0, cut = false;
  for (const o of P) { let y = Math.max(0, Math.round(o.t)); const X = clamp(Math.round(o.x), 0, gw - 1); while (y > 0 && o.t - y < o.F * 1.1 && [0, -.25, .25].some(e => on(clamp(Math.round(X + e * o.F), 0, gw - 1), y))) y--; if (o.F > mF * .25) hi = Math.min(hi, y - o.F * .18); }
  for (const o of P) { if (o.up < .7 || o.F < 3 || o.F < mF * .3) continue; let ax = o.x, miss = 0, foot = o.y; for (let y = Math.round(o.y + o.F * .8); y < gh; y++) { let n = 0, sx = 0; for (let X = Math.max(0, ax - o.F * 1.3 | 0); X < Math.min(gw, ax + o.F * 1.3); X++) if (on(X, y)) { n++; sx += X; } if (n > o.F * .18) { foot = y; miss = 0; ax += (sx / n - ax) * .12; } else if (++miss > o.F * .5) break; }
    const len = (foot - o.y) / o.F; if (len < 3.9) continue; const end = foot >= gh - 2; if (end) cut = true; lo = Math.max(lo, foot); for (let i = 0; i < N; i++) { const u = (Y(i) - o.y) / o.F, leg = sm(u, Math.min(3.2, len * .45), Math.min(4.6, len * .6)) * (end ? 1 : 1 - sm(Y(i), foot - o.F * .75, foot - o.F * .25)), tor = .22 * sm(u, .7, 1.3) * (1 - sm(Y(i), foot - o.F * .75, foot - o.F * .25)); wS[i] = Math.max(wS[i], leg, tor); } }
  if (!lo) return set(null);
  for (const o of P) if (o.F > mF * .2) for (let i = 0; i < N; i++) { const y = Y(i); wS[i] *= 1 - sm(y, o.t - o.F * .9, o.t - o.F * .4) * (1 - sm(y, o.y + o.F * .25, o.y + o.F * .7)); } // không bao giờ kéo dài khuôn mặt, kể cả em bé đứng ngang chân người lớn
  let sum = 0; for (const v of wS) sum += v / N * gh; let a = amt * .26, G = a * sum; const Rt = Math.max(0, hi), yb = lo + mF * .12, Rb = cut ? 0 : Math.max(0, gh - yb); let gT = Math.min(G, Rt * .42), gB = Math.min(G - gT, Rb * .4), off = cut ? Math.min(G - gT, gh * .05) : 0; const got = gT + gB + off; if (got < .002 * gh) return set(null); if (got < G) { a *= got / G; G = got; }
  const pr = (i, from, room, g) => { if (room <= 0 || g <= 0) return 0; const v = from === 0 ? (room - Y(i)) / room : (Y(i) - yb) / room; if (v <= 0) return 0; return g / (room * .8) * sm(v, 0, .4); }, S = new Float64Array(N + 1); for (let i = 0; i < N; i++) S[i + 1] = S[i] + Math.max(.3, 1 + a * wS[i] - pr(i, 0, Rt, gT) - pr(i, 1, Rb, gB)) / N; const tot = cut ? Math.max(1, S[N]) : S[N], T = new Float32Array(N + 1); for (let i = 0, q = 0; i <= N; i++) { const v = i / N * (cut ? 1 : tot); while (q < N - 1 && S[q + 1] < v) q++; T[i] = clamp((q + (v - S[q]) / (S[q + 1] - S[q] || 1)) / N, 0, 1); }
  const fn = v => { const q = clamp(v, 0, 1) * N, i = Math.min(N - 1, q | 0); return T[i] + (T[i + 1] - T[i]) * (q - i); }; fn.grow = G / Math.max(1, lo - hi); return set(fn);
}
// img: các hàng vào, bắt đầu từ hàng oy của ảnh cao H; trả về n hàng ra bắt đầu từ y0
export function tallRows(img, fn, H, oy = 0, y0 = 0, n = img.height) {
  const w = img.width, h = img.height, s = img.data, o = likeImg(s, w, n), d = o.data, R = w * 4; for (let y = 0; y < n; y++) { const v = clamp(fn((y + y0 + .5) / H) * H - .5 - oy, 0, h - 1), b = Math.min(h - 1, Math.floor(v)), t = v - b, q = y * R; if (t < .002) { d.set(s.subarray(b * R, (b + 1) * R), q); continue; } const A = Math.max(0, b - 1) * R, B = b * R, C = Math.min(h - 1, b + 1) * R, D = Math.min(h - 1, b + 2) * R, t2 = t * t, t3 = t2 * t, wa = -.5 * t + t2 - .5 * t3, wb = 1 - 2.5 * t2 + 1.5 * t3, wc = .5 * t + 2 * t2 - 1.5 * t3, wd = -.5 * t2 + .5 * t3; for (let i = 0; i < R; i++) d[q + i] = s[A + i] * wa + s[B + i] * wb + s[C + i] * wc + s[D + i] * wd; } return o;
}
// Dọn tóc con: sợi mảnh, sẫm (hoặc sáng) nằm trên phông mịn hay trên da, sát khối tóc → thay bằng màu nền ngay hai bên sợi. Mái tóc, phông nhiều chi tiết thì không đụng
function lineMorph(a, w, h, r, max) { // cực đại / cực tiểu trong ô vuông (2r+1), tách hai chiều
  const f = (src, dst, n, m, sx, sy) => { const Q = new Int32Array(n + 1); for (let y = 0; y < m; y++) { const o = y * sy; let qh = 0, qt = 0; for (let x = 0, i = 0; x < n; x++) { for (; i < n && i <= x + r; i++) { const v = src[o + i * sx]; while (qt > qh && (max ? src[o + Q[qt - 1] * sx] <= v : src[o + Q[qt - 1] * sx] >= v)) qt--; Q[qt++] = i; } while (Q[qh] < x - r) qh++; dst[o + x * sx] = src[o + Q[qh] * sx]; } } };
  const t = new Float32Array(a.length), o = new Float32Array(a.length); f(a, t, w, h, 1, w); f(t, o, h, w, w, 1); return o;
}
function strayFix(img, M, faces, V, amt) {
  const { width: w, height: h, data: s } = img; if (!M.hairP || !faces?.length) return img; let out = null;
  for (const f of faces) {
    const g = geo(f, V), T = g.P(10), C = g.P(152), F = Math.max(g.fw, dist(T, C) * .74); if (F < 60) continue; const cx = (T[0] + C[0]) / 2, cy = (T[1] + C[1]) / 2, x0 = clamp(cx - F * 1.7 | 0, 0, w), x1 = clamp(cx + F * 1.7 | 0, 0, w), y0 = clamp(cy - F * 1.8 | 0, 0, h), y1 = clamp(cy + F * 1.7 | 0, 0, h), bw = x1 - x0, bh = y1 - y0, n = bw * bh; if (bw < 12 || bh < 12) continue;
    const L = new Float32Array(n), H = new Float32Array(n), K = new Float32Array(n); for (let y = 0, j = 0; y < bh; y++) for (let x = 0; x < bw; x++, j++) { const q = (y + y0) * w + x + x0, i = q * 4; L[j] = .299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2]; H[j] = M.hairP[q] / 255; K[j] = M.skin[q]; }
    const r = Math.max(1, Math.round(F * .0085)), cl = lineMorph(lineMorph(L, bw, bh, r, 1), bw, bh, r, 0), op = lineMorph(lineMorph(L, bw, bh, r, 0), bw, bh, r, 1), near = blur1(blur1(H, bw, bh, Math.round(F * .09)), bw, bh, Math.round(F * .09)), base = blur1(cl, bw, bh, r * 2), dv = new Float32Array(n);
    for (let j = 0; j < n; j++) dv[j] = Math.abs(cl[j] - base[j]); const busy = blur1(dv, bw, bh, Math.round(F * .05)), solid = blur1(H, bw, bh, Math.max(1, Math.round(F * .02))), dk = new Float32Array(n);
    // sợi tóc = sẫm hơn cả hai bên; vùng xét: gần tóc nhưng không nằm trong khối tóc
    for (let y = 0, j = 0; y < bh; y++) for (let x = 0; x < bw; x++, j++) { const q = (y + y0) * w + x + x0, ov = M.oval[q], sk = K[j], out1 = 1 - Math.max(ov, 0), z = clamp((near[j] - .012) / .03, 0, 1) * clamp((.62 - solid[j]) / .2, 0, 1); if (!(z > 0)) continue; if (ov > .02 && sk < .3) continue; /* mắt, mày, môi */ if (M.cloP && M.cloP[q] > 70) continue;
      const d = Math.max(cl[j] - L[j], (L[j] - op[j]) * .8 * out1), thr = 5 + busy[j] * 1.6; const v = clamp((d - thr) / (4 + busy[j]), 0, 1) * z * clamp((9 - busy[j]) / 4, 0, 1); dk[j] = v; }
    // nhiều sợi sát nhau = lọn tóc thả có chủ ý: giữ; chỉ dọn sợi lẻ
    { const rd = Math.max(2, Math.round(F * .022)), den = blur1(blur1(dk, bw, bh, rd), bw, bh, rd), D2 = lineMorph(den, bw, bh, rd, 1), sm = blur1(D2, bw, bh, rd); for (let j = 0; j < n; j++) if (dk[j]) dk[j] *= 1 - clamp((sm[j] - .2) / .12, 0, 1); }
    // đốm ngắn (lỗ chân lông, nốt li ti, hoa văn) không phải sợi tóc: chỉ giữ vệt đủ dài và mảnh
    { const seen = new Uint8Array(n), st = [], ids = [], need = F * .085; for (let j0 = 0; j0 < n; j0++) { if (seen[j0] || dk[j0] < .22) continue; st.length = ids.length = 0; st.push(j0); seen[j0] = 1; let ax = 1e9, ay = 1e9, bx = 0, by = 0; while (st.length) { const j = st.pop(), x = j % bw, y = j / bw | 0; ids.push(j); if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= bw || Y >= bh) continue; const k = Y * bw + X; if (!seen[k] && dk[k] >= .22) { seen[k] = 1; st.push(k); } } } const len = Math.hypot(bx - ax, by - ay), k = clamp((len - need) / (need * .5), 0, 1) * clamp((len / (ids.length / Math.max(1, len)) - 3) / 2, 0, 1); if (k < 1) for (const j of ids) dk[j] *= k; } for (let j = 0; j < n; j++) if (!seen[j]) dk[j] = 0; }
    const wide = lineMorph(dk, bw, bh, Math.max(1, Math.round(r * .5)), 1), a = blur1(wide, bw, bh, 1), R = Math.max(2, r * 2), W1 = new Float32Array(n); for (let j = 0; j < n; j++) W1[j] = Math.max(0, 1 - wide[j] * 1.6) ** 2 * (1 - clamp((solid[j] - .5) / .3, 0, 1) * .98) + 1e-4;
    const Wb = blur1(blur1(W1, bw, bh, R), bw, bh, R); if (!out) { out = likeImg(s, w, h); out.data.set(s); } const D = out.data;
    const B = [0, 1, 2].map(c => { const t = new Float32Array(n); for (let y = 0, j = 0; y < bh; y++) for (let x = 0; x < bw; x++, j++) t[j] = s[((y + y0) * w + x + x0) * 4 + c] * W1[j]; return blur1(blur1(t, bw, bh, R), bw, bh, R); });
    // sợi nằm sát mảng tóc sẫm: màu lấp lấy từ da, nền ở xa sẽ sáng hơn hai bên → thành vệt sáng. Giữ độ sáng chỗ lấp trong khoảng của hai bên sợi tóc
    const hi = blur1(cl, bw, bh, 1), lo = blur1(op, bw, bh, 1); for (let j = 0; j < n; j++) { if (a[j] <= .005) continue; const v = (.299 * B[0][j] + .587 * B[1][j] + .114 * B[2][j]) / Wb[j], k = clamp(v, Math.min(lo[j] - 3, hi[j]), hi[j] + 3) / Math.max(1, v); if (k !== 1) for (const b of B) b[j] *= k; }
    for (let c = 0; c < 3; c++) { const b = B[c]; for (let y = 0, j = 0; y < bh; y++) for (let x = 0; x < bw; x++, j++) { const k = Math.min(1, a[j] * 1.25) * amt; if (k > .01) { const i = ((y + y0) * w + x + x0) * 4 + c; D[i] += (b[j] / Wb[j] - D[i]) * k; /* so với ảnh ĐÃ dọn: hai người đứng gần, cùng một sợi tóc không bị bù sáng hai lần */ } } }
  }
  return out || img;
}
// ---------- Khử lóa kính ----------
// Ba kiểu lóa hay gặp, xử lý trong vùng tròng kính quanh từng mắt:
//   • màn mờ trắng đục phủ lên mắt: so chỗ tối nhất của mắt (con ngươi, mi) với mức nó phải có → trừ đi lớp mờ
//   • ánh xanh, tím, lục của lớp chống phản quang: kéo sắc về da (trên da) hoặc về trung tính (trên mắt)
//   • đốm đèn, cửa sổ: thay bằng da ngay cạnh; đốm sáng nhỏ trong con ngươi là ánh mắt tự nhiên thì giữ
// Có đeo kính không: quanh mắt phải có một đường mảnh (tối hoặc sáng hơn hai bên) chạy LIỀN MẠCH dưới mắt = vành gọng. Trả về 0…1
function hasGlasses(s, w, h, g, Ls) {
  const dn = g.down, rt = [-dn[1], dn[0]], R = g.eyeW, NR = 39, k = 4; let best = 0, even = 0;
  // cap .18: đường rõ tới đâu · cap .05: đường liền tới đâu (nếp bọng mắt sâu thì rõ nhưng đứt quãng)
  for (const cap of [.18, .05]) for (const c of [g.eyeAc, g.eyeBc]) {
    let C = null, m = 0; for (let a = -75; a <= 75; a += 7.5, m++) {
      const t = a * Math.PI / 180, dx = dn[0] * Math.cos(t) + rt[0] * Math.sin(t), dy = dn[1] * Math.cos(t) + rt[1] * Math.sin(t), v0 = new Float32Array(NR), v = new Float32Array(NR), e = new Float32Array(NR);
      for (let i = 0; i < NR; i++) { const q = (.4 + i * .03) * R, x = clamp(c[0] + dx * q | 0, 0, w - 1), y = clamp(c[1] + dy * q | 0, 0, h - 1), o = (y * w + x) * 4; v0[i] = (.299 * s[o] + .587 * s[o + 1] + .114 * s[o + 2]) / Ls; }
      for (let i = 0; i < NR; i++) v[i] = (v0[Math.max(0, i - 1)] + v0[i] + v0[Math.min(NR - 1, i + 1)]) / 3;
      for (let i = k; i < NR - k; i++) e[i] = Math.min(cap, Math.max(0, Math.min(v[i - k], v[i + k]) - v[i], v[i] - Math.max(v[i - k], v[i + k])));
      if (!C) C = e; else { const N = new Float32Array(NR); for (let i = 0; i < NR; i++) { let b = 0; for (let d = -3; d <= 3; d++) if (i + d >= 0 && i + d < NR) b = Math.max(b, C[i + d] - .006 * Math.abs(d)); N[i] = e[i] + b; } C = N; }
    }
    const v = Math.max(...C) / m; if (cap > .1) best = Math.max(best, v); else even = Math.max(even, v);
  }
  return clamp((best - .059) / .006, 0, 1) * clamp((even - .0245) / .0025, 0, 1);
}
// Mặt nào đeo kính, dò trên cả ảnh: lúc phóng to chỉ thấy một phần con mắt vẫn biết
export function glassesOf(img, ai) { const w = img.width, h = img.height, s = img.data, V = fullView(w, h); return (ai?.faces || []).map(f => { const g = geo(f, V); if (g.fw < 40) return 0; const L = [50, 280, 205, 425, 195, 151].map(q => { const p = g.P(q), o = (clamp(p[1] | 0, 0, h - 1) * w + clamp(p[0] | 0, 0, w - 1)) * 4; return .299 * s[o] + .587 * s[o + 1] + .114 * s[o + 2]; }).sort((a, b) => a - b); return hasGlasses(s, w, h, g, L[3] + 1); }); }
function glareFix(img, faces, V, amt0, skin, oval, eyes, known) {
  const w = img.width, h = img.height, s = img.data, luma = i => .299 * s[i] + .587 * s[i + 1] + .114 * s[i + 2]; let out = null;
  for (const [fi, f] of faces.entries()) {
    const g = turned(geo(f, V)); if (g.fw < 40) continue; const E = [[LM.eyeA, g.eyeAc, g.sA, 468, 107, 70], [LM.eyeB, g.eyeBc, g.sB, 473, 336, 300]], R = g.eyeW;
    // da chuẩn của khuôn mặt: má, sống mũi, trán
    const T = [[], [], []]; for (const q of [50, 280, 205, 425, 195, 151, 117, 346]) { const [u, v] = g.P(q).map(Math.round), k = Math.max(1, Math.round(g.fw * .02)); for (let y = v - k; y <= v + k; y += 1) for (let x = u - k; x <= u + k; x += 1) { if (x < 0 || y < 0 || x >= w || y >= h || skin && skin[y * w + x] < .5) continue; const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) T[c].push(s[i + c]); } }
    if (T[0].length < 20) continue; const [Sr, Sg, Sb] = T.map(a => a.sort((x, y) => x - y)[a.length * .55 | 0]), Ls = .299 * Sr + .587 * Sg + .114 * Sb + 1, amt = amt0 * (known?.[fi] ?? 0); if (!(amt > 0)) continue; // không đeo kính thì không có gì để khử
    const dark = ([L, c]) => { const P = L.map(g.P), A = []; for (let y = Math.floor(Math.min(...P.map(q => q[1]))); y <= Math.max(...P.map(q => q[1])); y++) for (let x = Math.floor(Math.min(...P.map(q => q[0]))); x <= Math.max(...P.map(q => q[0])); x++) if (x >= 0 && y >= 0 && x < w && y < h) { const i = (y * w + x) * 4; A.push(Math.min(s[i], s[i + 1], s[i + 2])); } return A.length > 8 ? A.sort((a, b) => a - b)[A.length * .1 | 0] : null; };
    const D = E.map(e => e[2] > .5 ? dark(e) : null), hid = E.some(([, c, sd]) => { if (sd < .3) return false; let m = 0, k = 0; for (let v = -8; v <= 8; v++) for (let u = -8; u <= 8; u++) { if (u * u + v * v > 64) continue; const X = Math.round(c[0] + u / 8 * R), Y = Math.round(c[1] + v / 8 * R * .8); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; m++; if (luma((Y * w + X) * 4) < Ls * .36) k++; } return m > 40 && k / m > .48; }), /* tóc che gần kín một mắt: mốc mắt không tin được */ blurry = hid || eyeSoft(img, g) > .8 ? 0 : 1; // mặt ngoài nét: mốc mắt lệch, chỉ dập đốm sáng, không đoán màn mờ hay ánh màu
    E.forEach(([L, c, sd, iris], n) => {
      if (sd < .3) return; const rx = R * 1.3, ry = R * 1.12, x0 = Math.max(0, Math.floor(c[0] - rx * 1.4)), x1 = Math.min(w, Math.ceil(c[0] + rx * 1.4)), y0 = Math.max(0, Math.floor(c[1] - ry * 1.4)), y1 = Math.min(h, Math.ceil(c[1] + ry * 1.4)), W = x1 - x0, H = y1 - y0; if (W < 8 || H < 8) return;
      if (!out) { out = likeImg(s, w, h); out.data.set(s); } const d = out.data, N = W * H, Q = [0, 1, 2].map(() => new Float32Array(N)), Z = new Float32Array(N), Zg = new Float32Array(N), Y0 = new Float32Array(N), C0 = new Float32Array(N), l = new Float32Array(N), na = g.P(168), nb = g.P(4), nd = [nb[0] - na[0], nb[1] - na[1]], nl = nd[0] ** 2 + nd[1] ** 2 + 1, dn = g.down, brow = g.P(L === LM.eyeA ? 105 : 334), top = (brow[0] - c[0]) * dn[0] + (brow[1] - c[1]) * dn[1];
      const ic = f[iris] ? g.P(iris) : c, ir = R * .24;
      // 1. màn mờ
      let veil = 0; if (D[n] !== null) { const base = Math.max(Ls * .2, D[1 - n] !== null ? Math.min(D[1 - n], Ls * .3) : 0); veil = clamp(D[n] - base - 6, 0, 120) * amt; if (D[n] < Ls * .3) veil = 0; veil *= blurry; }
      for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) { const X = x + x0 - c[0], Y = y + y0 - c[1], a = Math.hypot((X * dn[1] - Y * dn[0]) / rx, (X * dn[0] + Y * dn[1]) / ry), b = X * dn[0] + Y * dn[1], i = ((y + y0) * w + x + x0) * 4;
        Z[j] = clamp((1 - a) / .22, 0, 1) * clamp((b - top * .72) / (R * .12), 0, 1) * (oval ? clamp(oval[(y + y0) * w + x + x0] * 1.5 - .4, 0, 1) : 1); Y0[j] = eyes ? eyes[(y + y0) * w + x + x0] : 0; C0[j] = s[i] / (luma(i) + 1); { const px = x + x0 - na[0], py = y + y0 - na[1], t = clamp((px * nd[0] + py * nd[1]) / nl, 0, 1.2), q = Math.hypot(px - nd[0] * t, py - nd[1] * t) / (g.noseW * (.2 + .42 * t)); const nz = clamp((q - .8) / .35, 0, 1); Z[j] *= nz; Zg[j] = Math.max(Z[j], clamp((1.4 - a) / .2, 0, 1) * (oval ? clamp(oval[(y + y0) * w + x + x0] * 1.5 - .4, 0, 1) : 1)); } /* sống mũi bắt sáng là bình thường */ const v = veil * Math.exp(-((X * X + Y * Y) / (R * R * .5))) * Z[j], k = 255 / (255 - v * .75); for (let q = 0; q < 3; q++) Q[q][j] = clamp((d[i + q] - v) * k, 0, 255); /* d, không phải s: vùng hai mắt chồng nhau ở sống mũi, mắt sau làm tiếp trên kết quả của mắt trước */ l[j] = .299 * Q[0][j] + .587 * Q[1][j] + .114 * Q[2][j]; }
      // 2. ánh xanh / tím / lục
      const s0 = Sr / Ls, s2 = Sb / Ls, cast = (r, b) => Math.max(b - Math.max(s2, .84) - .05, (Math.min(s0, 1.15) - .1 - r) * .9);
      // da ngay ngoài vùng tròng kính cũng ngả lạnh y như vậy thì đó là ánh sáng hắt vào mặt, không phải lóa kính
      const rg = []; for (let t = 0; t < 40; t++) for (const k of [1.12, 1.3, 1.5]) { const an = t * Math.PI / 20, X = Math.round(c[0] + Math.cos(an) * rx * k), Y = Math.round(c[1] + Math.sin(an) * ry * k); if (X < 0 || Y < 0 || X >= w || Y >= h || oval && oval[Y * w + X] < .8 || skin && skin[Y * w + X] < .6) continue; const i = (Y * w + X) * 4, L0 = luma(i) + 1; if (L0 > Ls * .45 && s[i] > L0 * 1.02) rg.push(cast(s[i] / L0, s[i + 2] / L0)); }
      const c0 = rg.length > 12 ? Math.max(0, rg.sort((a, b) => a - b)[rg.length * .7 | 0]) * 1.15 : 0;
      for (let j = 0; j < N; j++) { if (!Zg[j]) continue; const L0 = l[j] + 1, rr = Q[0][j] / L0, bb = Q[2][j] / L0, dv = Math.max(cast(rr, bb) - c0, (Q[1][j] / L0 - Sg / Ls - .035) * 2.2 * clamp((L0 / Ls - .45) / .2, 0, 1)) /* xanh lục nhạt: đỏ chưa hụt nhiều nhưng lục vượt hẳn da */, zg = Math.max(Z[j], Zg[j] * clamp((.97 - rr) / .1, 0, 1) * clamp((L0 / Ls - .22) / .15, 0, 1)), /* xanh hẳn (đỏ ít hơn mức xám): da không bao giờ như vậy → lấy cả phần tròng kính nằm xa mắt */ lit = clamp((L0 / Ls - .5) / .25, 0, 1) * (1 - Y0[j]), k = clamp(dv / (lit > .5 ? .13 : .2), 0, 1) * zg * amt * blurry; if (k <= 0) continue;
        const t0 = lit * s0 + (1 - lit) * 1.04, t2 = lit * s2 + (1 - lit) * .93, t1 = (1 - .299 * t0 - .114 * t2) / .587, L1 = L0 - 1 - Math.max(0, L0 - Ls * (1.02 - .12 * clamp(dv / .4, 0, 1))) * (.5 + .4 * clamp(dv / .4, 0, 1)) * k; Q[0][j] += (L1 * t0 - Q[0][j]) * k; Q[1][j] += (L1 * t1 - Q[1][j]) * k; Q[2][j] += (L1 * t2 - Q[2][j]) * k; l[j] = L1; }
      // 2b. vệt lóa trắng đục phủ lên da: ánh trắng cộng thêm làm da nhạt màu đi. Lượng trắng thêm vào = độ sáng vượt quá mức mà sắc da tại đó cho phép
      if (blurry && Sr - Sb > Ls * .14) { const ss = (Sr - Sb) / Ls, rb = Math.max(1, Math.round(R * .05)), bq = a => blur1(blur1(a, W, H, rb), W, H, rb), lb = bq(l), cb = bq(Float32Array.from(l, (_, j) => Q[0][j] - Q[2][j])), ex = j => lb[j] - cb[j] / ss, rr = []; for (let y = 0, j = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { j = y * W + x; const k = (y + y0) * w + x + x0; if (Zg[j] < .05 && (!oval || oval[k] > .9) && (!skin || skin[k] > .7) && lb[j] > Ls * .5) rr.push(ex(j)); }
        const t0 = Math.max(Ls * .09, rr.length > 20 ? rr.sort((a, b) => a - b)[rr.length * .8 | 0] + Ls * .05 : Ls * .13), A = new Float32Array(N); for (let j = 0; j < N; j++) if (Z[j] && lb[j] > Ls * .62) A[j] = clamp(ex(j) - t0, 0, Ls * .5) * clamp((ex(j) - t0) / (Ls * .07), 0, 1); const As = blur1(A, W, H, rb); for (let j = 0; j < N; j++) { const z = As[j] * Z[j] * (1 - Y0[j]) * amt; if (z > .3) { const a = z * .55, k = Math.min(.8, z / (Ls * .1)), L1 = l[j] - a; l[j] = L1; Q[0][j] += (L1 * s0 - Q[0][j]) * k; Q[1][j] += (L1 * Sg / Ls - Q[1][j]) * k; Q[2][j] += (L1 * s2 - Q[2][j]) * k; } } }
      // đèn flash in cả mảng to lên con ngươi (không phải đốm sáng mắt bình thường) thì cũng dập
      let big = 0; { let c = 0, m = 0; for (let y = Math.max(0, ic[1] - ir - y0 | 0); y < Math.min(H, ic[1] + ir - y0); y++) for (let x = Math.max(0, ic[0] - ir - x0 | 0); x < Math.min(W, ic[0] + ir - x0); x++) { if (Math.hypot(x + x0 - ic[0], y + y0 - ic[1]) > ir) continue; m++; if (l[y * W + x] > Ls * .8) c++; } big = m ? clamp((c / m - .1) / .1, 0, 1) : 0; }
      // 3. đốm sáng
      const rs = Math.max(2, Math.round(R * .16)), wt = new Float32Array(n >= 0 ? N : 0), k3 = new Float32Array(N), bl = (a, z) => blur1(blur1(a, W, H, z), W, H, z); for (let it = 0; it < 2; it++) { for (let j = 0; j < N; j++) wt[j] = l[j] > Ls * 1.12 || k3[j] > .1 ? .002 : l[j] < Ls * .6 ? .01 : 1; const A = new Float32Array(N); for (let j = 0; j < N; j++) A[j] = l[j] * wt[j]; const a = bl(A, rs), b = bl(wt, rs); for (let j = 0; j < N; j++) { const x = j % W + x0 - ic[0], y = (j / W | 0) + y0 - ic[1], ct = Math.max(big, clamp((Math.hypot(x, y) - ir * .8) / (ir * .4), 0, 1)); k3[j] = clamp((l[j] - Math.max(a[j] / b[j], Ls * (.8 - .35 * Y0[j])) - Ls * .14) / (Ls * .12), 0, 1) * clamp((l[j] / Ls - 1.02 + .3 * Y0[j]) / .12, 0, 1) * Z[j] * ct * Math.max(Y0[j], clamp((s0 - .035 - C0[j]) / .06, 0, 1), clamp((Math.min(Q[0][j], Q[1][j], Q[2][j]) - 225) / 20, 0, 1)); } } // da bắt nắng vẫn đậm màu da, lóa thì nhạt màu
      const kk = blur1(k3, W, H, Math.max(1, Math.round(R * .025))); for (let j = 0; j < N; j++) { k3[j] = Math.min(1, Math.max(k3[j], kk[j] * 1.5)); wt[j] = (1 - k3[j]) ** 3 * (l[j] > Ls * 1.12 ? .02 : l[j] < Ls * .6 ? .03 : 1) + 1e-4; }
      const B = Q.map(q => { const A = new Float32Array(N); for (let j = 0; j < N; j++) A[j] = q[j] * wt[j]; return bl(A, rs); }), Bw = bl(wt, rs);
      for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) { if (!Zg[j]) continue; const i = ((y + y0) * w + x + x0) * 4, k = k3[j] * amt, e = Y0[j], m = Ls * (big && Math.hypot(x + x0 - ic[0], y + y0 - ic[1]) < ir ? .26 : .42); /* trong lòng mắt: dìu xuống xám trung tính, không tô màu da lên mắt */ for (let q = 0; q < 3; q++) { const nb = B[q][j] / Bw[j], t = nb * (1 - e) + (big && m < Ls * .3 ? Math.min(nb, Ls * .4) * .8 : m + (Q[q][j] - l[j]) * .3) * e; d[i + q] = Q[q][j] + (t - Q[q][j]) * k * (1 - .35 * e); } }
    });
  }
  return out || img;
}
// ---------- Khép khe răng, răng sứt, đều màu răng ----------
// Trải hàng răng ra một ô thẳng theo khóe miệng rồi so với hai răng hai bên: khe rộng, mẻ thì lấp; đường kẽ răng mảnh tự nhiên thì giữ (lấp hết sẽ thành răng giả)
function teethFixImg(img, faces, V, amt) {
  const w = img.width, h = img.height, s = img.data; let out = null;
  for (const f of faces) {
    const g = geo(f, V), A = g.P(61), B = g.P(291), mw = dist(A, B), op = dist(g.P(13), g.P(14)); if (mw < 24 || op < mw * .07) continue;
    const S = Math.min(1, 220 / mw), gw = Math.round(mw * S), ux = [(B[0] - A[0]) / mw, (B[1] - A[1]) / mw], uy = [-ux[1], ux[0]], Y = LM.lipIn.map(g.P).map(p => (p[0] - A[0]) * uy[0] + (p[1] - A[1]) * uy[1]), v0 = Math.min(...Y) - mw * .03, gh = Math.max(6, Math.round((Math.max(...Y) - v0 + mw * .03) * S)), N = gw * gh;
    const c = mkCanvas(gw, gh), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, gw, gh); x.fillStyle = '#fff'; poly(x, LM.lipIn.map(g.P).map(p => [((p[0] - A[0]) * ux[0] + (p[1] - A[1]) * ux[1]) * S, ((p[0] - A[0]) * uy[0] + (p[1] - A[1]) * uy[1] - v0) * S])); x.fill(); const md = x.getImageData(0, 0, gw, gh).data;
    const Q = [0, 1, 2].map(() => new Float32Array(N)), l = new Float32Array(N), T = new Float32Array(N), at = (u, v) => [A[0] + ux[0] * u / S + uy[0] * (v / S + v0), A[1] + ux[1] * u / S + uy[1] * (v / S + v0)], px = [0, 0, 0, 0]; let any = [];
    for (let v = 0, j = 0; v < gh; v++) for (let u = 0; u < gw; u++, j++) { const [X, Z] = at(u + .5, v + .5); if (X < 0 || Z < 0 || X > w - 2 || Z > h - 2) continue; sampleTo(s, w, h, X, Z, px, 0); for (let q = 0; q < 3; q++) Q[q][j] = px[q]; l[j] = .299 * px[0] + .587 * px[1] + .114 * px[2]; if (md[j * 4] > 128) any.push(j); }
    if (any.length < 60) continue; const white = j => clamp((.3 - (Q[0][j] - Q[1][j]) / (l[j] + 1)) / .12, 0, 1), sl = any.filter(j => white(j) > .6).map(j => l[j]).sort((a, b) => a - b); if (sl.length < any.length * .12) continue; const top = sl[sl.length * .85 | 0]; if (top < 60) continue;
    for (const j of any) T[j] = clamp((l[j] / top - .5) / .18, 0, 1) * white(j); let tc = 0; for (const j of any) if (T[j] > .5) tc++; if (tc < any.length * .15) continue;
    const morph = (a, r, mx) => { const o = new Float32Array(N); for (let v = 0; v < gh; v++) for (let u = 0; u < gw; u++) { let m = mx ? -1 : 1e9; for (let k = Math.max(0, u - r); k <= Math.min(gw - 1, u + r); k++) { const z = a[v * gw + k]; if (mx ? z > m : z < m) m = z; } o[v * gw + u] = m; } return o; }, close = (a, r) => morph(morph(a, r, 1), r, 0);
    const r1 = Math.max(1, Math.round(gw * .009)), r2 = Math.max(3, Math.round(gw * .052)), TC = close(T, r2), big = Math.round(gw * .16), row = blur1(blur1(T, gw, gh, big), gw, gh, big), D = [0, 1, 2].map(q => { const m = Float32Array.from(Q[q], (z, j) => z * (T[j] > .3 ? 1 : .55)), lo = close(Q[q], r1), hi = close(m, r2), o = new Float32Array(N); for (const j of any) o[j] = Math.max(0, hi[j] * .97 - lo[j]) * clamp((TC[j] - .3) / .25, 0, 1) * (1 - T[j] * .8) * 1.3; return o; });
    // đều màu: răng xỉn hơn hẳn hàng răng thì kéo gần lại
    const F = [0, 1, 2].map(q => { const a = new Float32Array(N); for (const j of any) a[j] = Q[q][j] * T[j]; return blur1(blur1(a, gw, gh, big), gw, gh, big); }), rs = Math.max(1, Math.round(gw * .022)), Tl = blur1(T, gw, gh, rs), G = [0, 1, 2].map(q => { const a = new Float32Array(N); for (const j of any) a[j] = Q[q][j] * T[j]; return blur1(a, gw, gh, rs); });
    for (const j of any) if (T[j] > .1 && row[j] > .02 && Tl[j] > .1) for (let q = 0; q < 3; q++) { const a = G[q][j] / Tl[j], b = F[q][j] / row[j]; D[q][j] += clamp(b - a, -6, 60) * T[j] * .9; }
    const E = D.map(d => blur1(d, gw, gh, 1)); if (!out) { out = likeImg(s, w, h); out.data.set(s); } const d = out.data, C4 = [at(0, 0), at(gw, 0), at(0, gh), at(gw, gh)], x0 = Math.max(0, Math.floor(Math.min(...C4.map(p => p[0])))), x1 = Math.min(w - 1, Math.ceil(Math.max(...C4.map(p => p[0])))), y0 = Math.max(0, Math.floor(Math.min(...C4.map(p => p[1])))), y1 = Math.min(h - 1, Math.ceil(Math.max(...C4.map(p => p[1]))));
    for (let y = y0; y <= y1; y++) for (let X = x0; X <= x1; X++) { const u = ((X - A[0]) * ux[0] + (y - A[1]) * ux[1]) * S - .5, v = ((X - A[0]) * uy[0] + (y - A[1]) * uy[1] - v0) * S - .5; if (u < 0 || v < 0 || u >= gw - 1 || v >= gh - 1) continue; const a = u | 0, b = v | 0, fu = u - a, fv = v - b, j = b * gw + a, i = (y * w + X) * 4; for (let q = 0; q < 3; q++) { const e = E[q], z = (e[j] * (1 - fu) + e[j + 1] * fu) * (1 - fv) + (e[j + gw] * (1 - fu) + e[j + gw + 1] * fu) * fv; if (z) d[i + q] = s[i + q] + z * amt; } }
  }
  return out || img;
}
// ---------- Thon eo, cánh tay trần, chân ----------
// Tay chân có thể ở mọi hướng: tìm trục giữa của từng đoạn (khoảng cách tới mép), rồi ép đều hai mép vào trục; bề dày càng lớn ép càng nhiều nên ngón tay hầu như không đổi
const limbSm = new WeakMap();
function buildLimbs(w, h, faces, p, V, seg) {
  if (!faces?.length || !seg) return null; const am = k => faces.map((_, i) => clamp((p.faceAdj?.[i]?.[k] ?? p[k] ?? 0) / 100, -1, 1)), Wa = am('waistS'), Ar = am('armS'), Lg = am('legS'); if (![Wa, Ar, Lg].some(a => a.some(v => v))) return null;
  let q = limbSm.get(seg); if (!q) { const gw = Math.min(720, Math.max(360, seg.width)), gh = Math.max(8, Math.round(gw * V.H / V.W)), c = mkCanvas(gw, gh), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(seg, 0, 0, gw, gh); const d = x.getImageData(0, 0, gw, gh).data, m = new Float32Array(gw * gh), k = new Float32Array(gw * gh); for (let j = 0; j < m.length; j++) { m[j] = d[j * 4] / 255; k[j] = d[j * 4 + 1] / 255; } limbSm.set(seg, q = { gw, gh, m: blur1(m, gw, gh, 1), k: blur1(k, gw, gh, 1) }); }
  const { gw, gh, m, k } = q, n = gw * gh, sc = gw / V.W, FV = { W: V.W, H: V.H, ox: 0, oy: 0 }, H = faces.map(f => { const g = geo(f, FV), a = g.P(10), b = g.P(152); return { x: b[0] * sc, y: b[1] * sc, cx: (a[0] + b[0]) / 2 * sc, cy: (a[1] + b[1]) / 2 * sc, F: Math.max(g.fw, dist(a, b) * .74) * sc, up: g.down[1] }; });
  const who = new Int16Array(n).fill(-1), X = new Float32Array(n), Y = new Float32Array(n); for (let j = 0; j < n; j++) { const x = j % gw, y = j / gw | 0; let b = 1e9; H.forEach((o, i) => { if (y < o.cy - o.F * 1.5) return; const d = Math.hypot((x - o.x) / o.F, Math.max(0, y - o.y) / o.F * .25); if (d < b && d < 4.5) { b = d; who[j] = i; } }); }
  const dt = inn => { const D = new Float32Array(n); for (let j = 0; j < n; j++) D[j] = inn(j) ? 1e6 : 0; for (let y = 0, j = 0; y < gh; y++) for (let x = 0; x < gw; x++, j++) if (D[j]) { if (x) D[j] = Math.min(D[j], D[j - 1] + 1); if (y) { D[j] = Math.min(D[j], D[j - gw] + 1); if (x) D[j] = Math.min(D[j], D[j - gw - 1] + 1.414); if (x < gw - 1) D[j] = Math.min(D[j], D[j - gw + 1] + 1.414); } } for (let y = gh - 1, j = n - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--, j--) if (D[j]) { if (x < gw - 1) D[j] = Math.min(D[j], D[j + 1] + 1); if (y < gh - 1) { D[j] = Math.min(D[j], D[j + gw] + 1); if (x < gw - 1) D[j] = Math.min(D[j], D[j + gw + 1] + 1.414); if (x) D[j] = Math.min(D[j], D[j + gw - 1] + 1.414); } } return D; };
  const limb = (inn, amp, cap) => { const I = dt(inn), O = dt(j => !inn(j)); let Fm = 0; H.forEach(o => { Fm = Math.max(Fm, o.F); }); const S0 = new Float32Array(n), R = Math.max(2, Math.round(Fm * .3)); for (let j = 0; j < n; j++) S0[j] = I[j] > 0 ? I[j] - .5 : .5 - O[j]; const Ss = blur1(blur1(S0, gw, gh, Math.max(1, Math.round(Fm * .04))), gw, gh, Math.max(1, Math.round(Fm * .04)));
    // nửa bề dày tại chỗ = khoảng cách tới mép lớn nhất quanh đó
    const mx = (a, st, R0 = R) => { const o = new Float32Array(n); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let v = 0; for (let e = -R0; e <= R0; e++) { const u = st ? y + e : x + e; if (u < 0 || u >= (st ? gh : gw)) continue; const z = a[st ? u * gw + x : y * gw + u]; if (z > v) v = z; } o[y * gw + x] = v; } return o; }, T = blur1(blur1(mx(mx(I, 0), 1), gw, gh, R), gw, gh, R), Rg = Math.max(2, Math.round(Fm * .28)), G = mx(mx(O, 0, Rg), 1, Rg), /* khe nền giữa hai chân, giữa tay và thân: rộng bao nhiêu thì chỉ kéo giãn bấy nhiêu */ An = new Float32Array(n); for (let j = 0; j < n; j++) An[j] = amp(j); const As = blur1(blur1(An, gw, gh, Math.max(1, Math.round(Fm * .12))), gw, gh, Math.max(1, Math.round(Fm * .12)));
    // mép dời d thì khe nền sát đó phải rộng hơn 2d, không thì nền bị gấp lên nhau thành vệt lạ
    const Tw = j => Math.min(T[j], H[who[j] < 0 ? 0 : who[j]].F * cap), open = j => G[j] >= Rg * .95, Fc = new Float32Array(n); for (let j = 0; j < n; j++) { const d0 = Math.abs(As[j]) * .26 * Tw(j); Fc[j] = open(j) || d0 < .01 ? 1 : clamp((G[j] - 1.2) * .42 / d0, 0, 1); } const mn = Fc.map(v => 1 - v), Fs = blur1(mx(mx(mn, 0, Math.max(1, Rg >> 2)), 1, Math.max(1, Rg >> 2)), gw, gh, Math.max(1, Rg >> 2));
    for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) { const j = y * gw + x, a = As[j] * (1 - clamp(Fs[j], 0, 1)); if (Math.abs(a) < .01) continue; const tw = Tw(j); if (tw < 1.2) continue; const gx = Ss[j + 1] - Ss[j - 1], gy = Ss[j + gw] - Ss[j - gw], gl = Math.hypot(gx, gy); if (gl < .15) continue;
      const lim = open(j) ? tw : Math.min(tw, G[j]), z = S0[j] >= 0 ? 1 - clamp(S0[j] / tw, 0, 1) : clamp(-S0[j] / lim, 0, 1), e = S0[j] >= 0 ? z : (1 - z) ** 2 * (1 + z * .6), v = a * .26 * tw * e * Math.min(1, gl / 1.2); X[j] -= gx / gl * v; Y[j] -= gy / gl * v; } };
  const near = (x, y) => H.some(o => Math.hypot(x - o.cx, (y - o.cy) * .8) < o.F * 1.02 || Math.abs(x - o.x) < o.F * .5 && y > o.cy && y < o.y + o.F * .75), rel = (j, o) => ((j / gw | 0) - o.y) / o.F, ramp = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // vòng tay, đồng hồ không phải da nên cắt cánh tay làm hai khúc, chỗ đó bị bóp méo → lấp các khe hẹp để cánh tay liền một dải
  const arm = () => { const sk = j => k[j] > .5 && m[j] > .4, r = Math.max(1.5, Math.max(...H.map(o => o.F)) * .13), A = dt(j => !sk(j)), B = dt(j => A[j] <= r); return j => sk(j) || B[j] > r && m[j] > .25; };
  const isArm = Ar.some(v => v) ? arm() : null;
  if (isArm) limb(isArm, j => { const i = who[j]; if (i < 0 || H[i].up < .5 || near(j % gw, j / gw | 0)) return 0; /* cổ, ngực giữa chừa ra bằng lực giảm dần, không cắt khỏi vùng da: cắt thì thành mép giả, dây áo bị uốn */ const o = H[i], v = rel(j, o); return Ar[i] * ramp(v, .2, .7) * (1 - ramp(v, 4.6, 5.4)); }, .3);
  if (Lg.some(v => v)) limb(j => m[j] > .5, j => { const i = who[j]; if (i < 0 || H[i].up < .7) return 0; return Lg[i] * ramp(rel(j, H[i]), 4.2, 5.2); }, .55);
  if (Wa.some(v => v)) H.forEach((o, i) => { if (!Wa[i] || o.up < .7 || o.F < 4) return; const y0 = Math.round(o.y + o.F * 1.3), y1 = Math.min(gh - 1, Math.round(o.y + o.F * 4.2)), N = y1 - y0 + 1; if (N < o.F * .6) return; let ax = o.x; const A = [], B = []; for (let y = y0; y <= y1; y++) { const go = st => { let x = Math.round(ax), last = x, miss = 0; for (; x >= 0 && x < gw && Math.abs(x - ax) < o.F * 1.9; x += st) { if (m[y * gw + x] > .5 && (who[y * gw + x] === i || who[y * gw + x] < 0)) { last = x; miss = 0; } else if (++miss > 1) break; } return last; }; const a = go(-1), b = go(1); A.push(a); B.push(b); if (b - a > o.F * .5) ax += ((a + b) / 2 - ax) * .1; }
    const sm = T => { const r = Math.round(o.F * .3), o2 = []; for (let t = 0; t < N; t++) { let z = 0, c = 0; for (let e = -r; e <= r; e++) if (T[t + e] !== undefined) { z += T[t + e]; c++; } o2.push(z / c); } return o2; }, a1 = sm(A), b1 = sm(B); for (let t = 0; t < N; t++) { const y = y0 + t, v = (y - o.y) / o.F, pr = Math.exp(-(((v - 2.75) / .95) ** 2)) * ramp(v, 1.3, 1.8) * (1 - ramp(v, 3.7, 4.2)), mid = (a1[t] + b1[t]) / 2, hw = (b1[t] - a1[t]) / 2; if (hw < o.F * .3) continue; for (let x = Math.max(0, Math.floor(mid - hw * 1.8)); x <= Math.min(gw - 1, mid + hw * 1.8); x++) { const u = (x - mid) / hw, z = Math.abs(u), e = z <= 1 ? z : (1 - (z - 1) / .8) ** 2 * (1 + (z - 1) * .5); X[y * gw + x] += Math.sign(u) * Wa[i] * .13 * hw * pr * e; } } });
  const DX = new Float32Array(w * h), DY = new Float32Array(w * h), Xs = blur1(X, gw, gh, 1), Ys = blur1(Y, gw, gh, 1); let any = 0;
  for (let y = 0, j = 0; y < h; y++) { const v = clamp((y + V.oy + .5) * sc - .5, 0, gh - 1.001), b = v | 0, fv = v - b; for (let x = 0; x < w; x++, j++) { const u = clamp((x + V.ox + .5) * sc - .5, 0, gw - 1.001), a = u | 0, fu = u - a, i = b * gw + a, L = T => ((T[i] * (1 - fu) + T[i + 1] * fu) * (1 - fv) + (T[i + gw] * (1 - fu) + T[i + gw + 1] * fu) * fv) / sc; DX[j] = L(Xs); DY[j] = L(Ys); if (DX[j] || DY[j]) any = 1; } }
  return any ? [{ x0: 0, y0: 0, x1: w - 1, y1: h - 1, rw: w, DX, DY }] : null;
}
// các thanh cần biết đâu là da, mặt, tóc
const SPOT_KEYS = [...PERSON_KEYS, ...FACE_KEYS, 'hairL', 'hairShine', 'hairD', 'hairGrey', 'hairDye', 'strayH', 'skinGuard', 'structure', 'clarity', 'sharp'];
function renderLite(base, ai, p, env, c, V) {
  const w = base.width, h = base.height, vk = [V.W, V.H, V.ox, V.oy].join(), out = c.out && c.out.width === w && c.out.height === h ? c.out : (c.out = likeImg(base.data, w, h)), nb = p.highlights || p.shadows || p.dehaze || p.glow > 0 || p.nrL > 0 || p.nrC > 0;
  if (nb && (c.lb !== base || c.lvk !== vk)) { const same = c.base === base && c.vk === vk && c.C && !c.dirty; c.lC = same ? c.C : caches(base.data, w, h, V, faceWidth(ai?.faces, V), ai?.faces); c.lb = base; c.lvk = vk; }
  const grid = colorGrid(p, env.cubes); if (!nb && !p.vig && !(p.grain > 0) && !isDeep(base.data)) { if (grid) gridFill(grid, null, base.data, out.data, w * h); else { out.data.set(base.data); for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255; } } // chỉ tra bảng màu
  else process(base, nb ? c.lC : { B: base.data, Sm: base.data }, {}, { ...p, skinOnly: 0 }, out, grid, V);
  if (p.layers?.length) applyLayers(out, p.layers, env.lmasks, V, env.cubes, c);
  composite(out, ai?.matte || ai?.seg, p, env.bgImg, c.cc || (c.cc = {}), base, V, ai?.obj, env.fast);
  if (p.tallS > 0 && w === V.W && h === V.H) { const T = tallMap(ai, w, h, p); if (T) return tallRows(out, T, h); }
  return out;
}
// Xuất ảnh: chỉ phần khung có người mới cần dựng bản đồ da, mặt, tóc; phông nền đi đường nhanh. Ghép lại bằng dải chuyển mềm nằm ngoài người → không thấy mối nối
const WHOLE = [...FACE_KEYS, 'bodyS', 'waistS', 'armS', 'legS', 'dblChin', 'pitS', 'structure', 'clarity', 'sharp']; // đổi dáng, làm nét cả ảnh: phải tính cả khung
export function renderFit(base, ai, p, env = {}) {
  const w = base.width, h = base.height, V = fullView(w, h), all = () => render(base, ai, p, env, null);
  if (!ai?.seg || !ai.faces?.length || p.skinOnly === 0 || p.bgmode !== 'none' || WHOLE.some(k => p[k]) || Object.values(p.faceAdj || {}).some(o => o && Object.values(o).some(v => v)) || !SPOT_KEYS.some(k => p[k])) return all();
  const gw = 320, gh = Math.max(8, Math.round(gw * h / w)), c = mkCanvas(gw, gh), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(ai.seg, 0, 0, gw, gh); const d = x.getImageData(0, 0, gw, gh).data; let x0 = gw, y0 = gh, x1 = 0, y1 = 0; for (let y = 0, j = 0; y < gh; y++) for (let X = 0; X < gw; X++, j += 4) if (d[j] > 30 || d[j + 1] > 24 || d[j + 2] > 30) { if (X < x0) x0 = X; if (X > x1) x1 = X; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const F = Math.max(...ai.faces.map(f => faceWidth([f], V))), m = F * .45 + 48; let X0 = x0 / gw * w, Y0 = y0 / gh * h, X1 = (x1 + 1) / gw * w, Y1 = (y1 + 1) / gh * h; for (const f of ai.faces) for (const q of f) { X0 = Math.min(X0, q.x * w); X1 = Math.max(X1, q.x * w); Y0 = Math.min(Y0, q.y * h); Y1 = Math.max(Y1, q.y * h); }
  X0 = Math.max(0, Math.floor(X0 - m)); Y0 = Math.max(0, Math.floor(Y0 - m)); X1 = Math.min(w, Math.ceil(X1 + m)); Y1 = Math.min(h, Math.ceil(Y1 + m)); const cw = X1 - X0, ch = Y1 - Y0; if (cw < 32 || ch < 32 || cw * ch > w * h * .86) return all();
  const q = { ...p, layers: [], tallS: 0 }, tile = likeImg(base.data, cw, ch); tile.data.set(cutTile(base.data, w, { x0: X0, y0: Y0, w: cw, h: ch }));
  const part = render(tile, ai, q, env, null, { W: w, H: h, ox: X0, oy: Y0 }), lite = { ...q }; for (const k of SPOT_KEYS) if (lite[k]) lite[k] = 0; const out = renderLite(base, ai, lite, env, {}, V), D = out.data, S = part.data, e = Math.max(8, Math.min(40, m * .3 | 0));
  for (let y = 0; y < ch; y++) { const fy = Math.min(Y0 ? (y + .5) / e : 1, Y1 < h ? (ch - y - .5) / e : 1, 1); for (let X = 0; X < cw; X++) { const a = Math.min(fy, X0 ? (X + .5) / e : 1, X1 < w ? (cw - X - .5) / e : 1), i = (y * cw + X) * 4, o = ((y + Y0) * w + X + X0) * 4; if (a >= 1) { D[o] = S[i]; D[o + 1] = S[i + 1]; D[o + 2] = S[i + 2]; } else for (let k = 0; k < 3; k++) D[o + k] += (S[i + k] - D[o + k]) * a; } }
  if (p.layers?.length) applyLayers(out, p.layers, env.lmasks, V, env.cubes, {});
  if (p.tallS > 0) { const T = tallMap(ai, w, h, p); if (T) return tallRows(out, T, h); }
  return out;
}
export function render(base, ai, p, env = {}, cache, V) {
  p = groupP(p, ai);
  if (!SPOT_KEYS.some(k => p[k]) && !Object.values(p.faceAdj || {}).some(o => o && Object.values(o).some(v => v))) return renderLite(base, ai, p, env, cache || {}, V || fullView(base.width, base.height)); // chỉ chỉnh màu hoặc không chỉnh gì: khỏi dựng bản đồ da, mặt
  const c = cache || {}, w = base.width, h = base.height; V = V || fullView(w, h);
  const vk = [V.W, V.H, V.ox, V.oy].join();
  const fw = faceWidth(ai?.faces, V);
  if (c.base !== base || c.ai !== ai || c.dirty || !c.C || c.vk !== vk) {
    c.C = caches(base.data, w, h, V, fw, ai?.faces); c.BL = c.HF = null;
    if (c.base !== base || c.ai !== ai || !c.M || c.vk !== vk) { c.M = buildMasks(base, c.C, ai?.faces, ai?.seg, V); c.key = null; c.cc = {}; }
    c.base = base; c.ai = ai; c.dirty = false; c.vk = vk;
  }
  const mkOn = p.mkLip || p.mkGloss || p.mkBlush || p.mkShadow || p.mkLiner || p.mkBrow || p.mkContour || p.mkHigh || p.mkOmbre || p.mkLipLine || p.mkLash || p.mkAegyo;
  const mkK = (p.mkOff || []).join(); if (c.M.mk && c.M.mk.k !== mkK) c.M.mk = null;
  if (mkOn && ai?.faces?.length && !c.M.mk) {
    const on = ai.faces.filter((_, i) => !p.mkOff?.includes(i)), q = c.M.mk = buildMakeup(w, h, on, V, base), off = ai.faces.filter((_, i) => p.mkOff?.includes(i)), cl = c.M.cloth; // phấn, son không dính lên khẩu trang / mũ
    for (const b of c.M.lipBad || []) { dimBox(q.lipline, w, b); dimBox(q.lipin, w, b); } for (const b of c.M.eyeBad || []) for (const a of [q.liner, q.lash, q.brow, q.shadow, q.aegyo]) dimBox(a, w, b);
    if (c.M.segSkin) for (const a of [q.blush, q.contour, q.high]) if (a) for (let j = 0; j < a.length; j++) if (a[j]) a[j] *= Math.max(c.M.oval[j], c.M.segSkin[j]); // mặt nghiêng: má hồng, tạo khối không tràn ra tóc và phông
    if (cl) { const { lipin, lipline, shadow, liner, brow, lash, aegyo, ...rest } = q; hideOn(c.M, { lipin, lipline }, 'hideMouth'); hideOn(c.M, { shadow, liner, brow, lash, aegyo }, 'hideEye'); for (const a of Object.values(rest)) if (a?.length === cl.length) for (let j = 0; j < cl.length; j++) if (cl[j]) a[j] *= 1 - cl[j]; }
    // vật che ngang mặt (bóng bay, quạt, hoa màu lạnh): lạnh màu hơn hẳn da của chính người gần nhất → không tô phấn, không kẻ mày lên đó
    { const Bq = c.C.Sm, cool = i => (Bq[i + 2] - Bq[i]) / (.299 * Bq[i] + .587 * Bq[i + 1] + .114 * Bq[i + 2] + 8), RF = on.map(f => { const g = geo(f, V), z = [50, 280, 205, 425, 4, 152].map(k => g.P(k)).filter(p => p[0] >= 0 && p[1] >= 0 && p[0] < w && p[1] < h).map(p => cool(((p[1] | 0) * w + (p[0] | 0)) * 4)).sort((a, b) => a - b), n = g.P(4); return z.length > 2 ? [n[0], n[1], z[z.length >> 1]] : null; }).filter(Boolean);
      if (RF.length) { const A = ['brow', 'shadow', 'liner', 'lash', 'aegyo', 'blush', 'contour', 'high'].map(k => q[k]).filter(a => a?.length === w * h); for (let j = 0; j < w * h; j++) { let any = 0; for (const a of A) if (a[j]) { any = 1; break; } if (!any) continue; const cq = cool(j * 4); if (cq < .1) continue; const x = j % w, y = j / w | 0; let b = 1e12, rf = 0; for (const f of RF) { const d = (f[0] - x) ** 2 + (f[1] - y) ** 2; if (d < b) { b = d; rf = f[2]; } } const k = 1 - clamp((cq - Math.max(rf, -.1) - .28) / .2, 0, 1); if (k < 1) for (const a of A) a[j] *= k; } } }
    q.k = mkK; if (off.length) q.lipOff = faceLayer(w, h, off.map(f => geo(f, V)), .01, (x, g) => { poly(x, LM.lipOut.map(g.P)); x.lineWidth = g.mouthW * .12; x.fill(); x.stroke(); }); // môi của mặt không trang điểm giữ màu thật
  }
  { const fk = FXK.map(k => p[k] || 0), on = ai?.faces?.length && fk.some(v => v > 0), k = on ? fk.join() : ''; if (!on) c.M.fxOn = null; else if (c.M.fxk !== k || !c.M.fxOn) { c.M.fxOn = c.M.fx = buildFx(base, ai.faces, V, c.M, p); c.M.fxk = k; if (c.M.cloth) hideOn(c.M, { a: c.M.fx.iris, b: c.M.fx.cat, c: c.M.fx.eye }, 'hideEye'); } }
  const hrK = (p.hairOff || []).join(); if (c.M.hairK !== hrK) { c.M.hair = undefined; c.M.hairK = hrK; }
  if (c.M.hairP && c.M.hair === undefined && (p.hairL || p.hairShine || p.hairD || p.hairGrey || p.hairDye)) c.M.hair = hairFine(base.data, c.M.hairP, w, h, faceWidth(ai?.faces, V) || Math.min(V.W, V.H) * .2, p.hairOff?.length && ai?.faces?.length ? ai.faces.map((f, i) => { const g = geo(f, V), t = g.P(10); return [t[0], t[1], g.fw, !p.hairOff.includes(i)]; }) : null), c.M.hairLit = env.hl ? env.hl : c.M.skin ? skinLit(base.data, c.M.skin) : .85;
  // Xóa mụn / khuyết điểm TRƯỚC, rồi mới tách lớp để làm mịn: các bước sau thấy da đã sạch nên không để lại quầng sáng quanh nốt
  let img = base, CC = c.C;
  if (p.acne > 0 || p.body > 0) {
    const hk = [p.acne, p.body, p.keepMole ?? 1].join(); if (!c.BL) { c.BL = blemishData(base, c.C, w, h, c.C.fw, c.M); c.H = null; }
    if (!c.H || c.H.k !== hk) { const d = spotApply(base, c.BL, c.M, p); c.H = { k: hk, img: d, C: d === base ? c.C : c.C.odd.length ? caches(d.data, w, h, V, fw, ai?.faces) : { r: c.C.r, rs: c.C.rs, fw: c.C.fw, odd: c.C.odd, B: blurIn(d.data, w, h, c.C.r, grown(c.BL.box, 2 * c.C.r + 2, w, h), c.C.B), Sm: blurIn(d.data, w, h, c.C.rs, grown(c.BL.box, 2 * c.C.rs + 2, w, h), c.C.Sm) } };
      if (env.fast) { const o = c.HF; if (o && c.H.C !== c.C) for (const k of ['BB', 'SC', 'IV', 'IVk', 'BT']) if (o[k] !== undefined) c.H.C[k] = o[k]; c.HF = c.H.C; } } // đang kéo thanh: khối mặt, tông da, mảng loang không phụ thuộc mấy nốt mụn → dùng lại; thả tay thì bản nét tính đủ
    img = c.H.img; CC = c.H.C;
  }
  if (p.strayH > 0 && c.M.hairP && ai?.faces?.length) { if (!c.SH || c.SH.from !== img || c.SH.k !== p.strayH) { const d = strayFix(img, c.M, ai.faces, V, p.strayH / 100); c.SH = { from: img, k: p.strayH, img: d, C: d === img ? CC : caches(d.data, w, h, V, fw, ai.faces) }; } img = c.SH.img; CC = c.SH.C; } else c.SH = null;
  if (p.glare > 0 && ai?.faces?.length) { if (!c.GL || c.GL.from !== img || c.GL.k !== p.glare) { const d = glareFix(img, ai.faces, V, p.glare / 100, c.M.skin, c.M.oval, c.M.eyes, env.gls || (c.GS?.ai === ai && c.GS.b === base ? c.GS.v : (c.GS = { ai, b: base, v: glassesOf(base, ai) }).v)); c.GL = { from: img, k: p.glare, img: d, C: d === img ? CC : caches(d.data, w, h, V, fw, ai.faces) }; } img = c.GL.img; CC = c.GL.C; } else c.GL = null;
  if (p.teethFix > 0 && ai?.faces?.length) { if (!c.TF || c.TF.from !== img || c.TF.k !== p.teethFix) { const d = teethFixImg(img, ai.faces, V, p.teethFix / 100); c.TF = { from: img, k: p.teethFix, img: d, C: d === img ? CC : caches(d.data, w, h, V, fw, ai.faces) }; } img = c.TF.img; CC = c.TF.C; } else c.TF = null;
  { const on = p.strM > 0 || p.pitS > 0, pits = p.pitS > 0 ? pitsOf(ai, V) : null; if (on && c.M.skin) { const k = [p.strM, p.pitS].join(); if (!c.BX || c.BX.from !== img || c.BX.k !== k) { let d = img; if (p.strM > 0) { const F = CC.fw && ai?.faces?.length ? CC.fw : Math.min(V.W, V.H) * .16; d = stretchFix(d, CC, c.M, w, h, F, Math.min(1, p.strM / 60)); if (p.strM > 60) d = stretchFix(d, CC, c.M, w, h, F, (p.strM - 60) / 40); } /* kéo cao: dò thêm lượt nữa, bắt nốt phần vệt còn sót */ if (pits?.length) d = pitFix(d, c.M, pits, V, p.pitS / 100); c.BX = { from: img, k, img: d, C: d === img ? CC : caches(d.data, w, h, V, fw, ai?.faces) }; } img = c.BX.img; CC = c.BX.C; } else c.BX = null; }
  const band = (k, a, b, hi) => { if (CC[k]) return; CC[k] = blurIn(img.data, w, h, clamp(Math.round(CC.fw * a), b, hi), p.skinOnly && c.M.skin ? c.M.box ||= areas([c.M.skin, c.M.oval].filter(Boolean), 0, w, h, CC.fw, 2, 1) : null); perFace(img.data, CC[k], w, h, CC.odd, f => clamp(Math.round(f * a), b, hi)); };
  if ((p.shine > 0 || p.skinFin < 0) && c.M.faceI && !c.M.shI) shineMap(c.M, ai?.faces, V, w, h);
  if (p.db > 0 || p.wrinkle > 0 || p.shine > 0 || p.skinFin || p.eyeBag > 0 || p.dblChin > 0 || c.M.fxOn?.wx) band('BB', .06, 4, 120);
  if (p.smooth > 0 || p.db > 0 || p.wrinkle > 0) band('M2', .011, 1, 30); // dải tần số giữa cho mịn da / dodge & burn
  if (p.smooth > 0 && c.M.skin && CC.RU === undefined) CC.RU = roughMap(CC.Sm, CC.M2, c.M.skin, w, h, CC.fw, V);
  if (p.structure && !CC.ST) CC.ST = blur(img.data, w, h, clamp(Math.round(Math.min(V.W, V.H) * .004), 1, 14));
  if ((p.smooth > 0 || p.even > 0) && CC.BT === undefined) CC.BT = env.sc?.bt !== undefined ? env.sc.bt && { ...env.sc.bt, st: env.sc.bt.st * V.W / env.sc.w, ox: V.ox, oy: V.oy } : blotchMap(img.data, w, h, c.M, CC.fw && ai?.faces?.length ? CC.fw : Math.min(V.W, V.H) * .16);
  if (p.sculpt > 0 && !CC.SC) CC.SC = env.sc ? { ...env.sc, st: env.sc.st * V.W / env.sc.w, ox: V.ox, oy: V.oy } : sculptMap(img.data, w, h, c.M, ai?.faces, V, CC.fw && ai?.faces?.length ? CC.fw : 0);
  const kp = (p.skinKeep || 0) / 100; if (CC.IVk !== kp) { CC.IV = undefined; CC.IVk = kp; }
  if ((p.ivory > 0 || p.whiten > 0 || p.skinGuard > 0) && CC.IV === undefined) CC.IV = env.sc ? env.sc.iv && { ...env.sc.iv, st: env.sc.iv.st * V.W / env.sc.w, ox: V.ox, oy: V.oy } : ivoryMap(img.data, w, h, c.M, CC.fw && ai?.faces?.length ? CC.fw : Math.min(V.W, V.H) * .16, headsOf(ai?.faces, V, ai?.heads), kp);
  const key = FACE_KEYS.map(k => p[k]).join() + JSON.stringify(p.faceAdj || {}) + (p.dblChin ? p.dblChin + JSON.stringify(p.beF || {}) : '');
  if (c.key !== key) { c.field = buildField(w, h, ai?.faces, p, V, chinSeen(c.M), p.dblChin ? chinSkin(c.M, w, h, fw) : null); c.key = key; }
  const out = c.out && c.out.width === w && c.out.height === h ? c.out : (c.out = likeImg(base.data, w, h));
  process(img, CC, c.M, p, out, colorGrid(p, env.cubes), V);
  if (ai?.faces?.length && p.beF && ai.faces.some((_, i) => (p.beF[i] ?? 100) < 100) && PERSON_KEYS.some(k => p[k])) { const q = { ...p }; for (const k of PERSON_KEYS) q[k] = 0; const o2 = likeImg(base.data, w, h), fo = c.M.fxOn; c.C.ST ||= CC.ST; c.C.IV ||= CC.IV; c.M.fxOn = null; process(base, c.C, c.M, q, o2, colorGrid(q, env.cubes), V); c.M.fxOn = fo; personMix(out, o2, ai.faces, V, p.beF); }
  let res = out;
  if (c.field) res = c.out2 = applyField(out, c.field, c.out2);
  { const bk = ai?.seg ? (p.bodyS || 0) + JSON.stringify(Object.values(p.faceAdj || {}).map(o => o?.bodyS || 0)) + vk + JSON.stringify(Object.keys(p.faceAdj || {})) : ''; if (c.bk !== bk || c.bseg !== ai?.seg) { c.body = bk ? buildBody(w, h, ai.faces, p, V, ai.seg) : null; c.bk = bk; c.bseg = ai?.seg; } if (c.body) res = c.out3 = applyField(res, c.body, c.out3); }
  { const LK = ['waistS', 'armS', 'legS'], lk = ai?.seg && ai.faces?.length && (LK.some(k => p[k]) || Object.values(p.faceAdj || {}).some(o => o && LK.some(k => o[k]))) ? LK.map(k => p[k] || 0).join() + JSON.stringify(Object.entries(p.faceAdj || {}).map(([i, o]) => [i, LK.map(k => o?.[k])])) + vk : ''; if (c.lk !== lk || c.lseg !== ai?.seg) { c.limb = lk ? buildLimbs(w, h, ai.faces, p, V, ai.seg) : null; c.lk = lk; c.lseg = ai?.seg; } if (c.limb) res = c.out4 = applyField(res, c.limb, c.out4); }
  if (p.pitS > 0) { const f = pitsOf(ai, V), q = f.length ? pitField(w, h, f, V, p.pitS / 100) : null; if (q) res = c.out5 = applyField(res, q, c.out5); }
  if (p.layers?.length) applyLayers(res, p.layers, env.lmasks, V, env.cubes, c);
  composite(res, ai?.matte || ai?.seg, p, env.bgImg, c.cc || (c.cc = {}), base, V, ai?.obj, env.fast); // ưu tiên lớp tách nền MODNet (nét tới sợi tóc)
  if (p.tallS > 0 && w === V.W && h === V.H) { const T = tallMap(ai, w, h, p); if (T) return tallRows(res, T, h); } // vẽ từng mảnh thì luồng vẽ tự dời hàng
  return res;
}

// Bản đồ nốt mụn / khuyết điểm trên da mặt (255 = cần xóa) — đưa cho AI LaMa vẽ lại.
// strength 0..1: càng cao càng bắt nhiều đốm nhạt.
export function blemishMask(src, ai, V, strength = .7, keepMole = 1) {
  const w = src.width, h = src.height, fw = faceWidth(ai?.faces, V), C = caches(src.data, w, h, V, fw), M = buildMasks(src, C, ai?.faces, ai?.seg, V); if (!M.face) return null;
  const BL = blemishData(src, C, w, h, C.fw, M), thr = spotThr(strength), out = new Uint8Array(w * h); let n = 0;
  for (let j = 0; j < out.length; j++) if (BL.cov[j] > .3 && M.oval[j] > .5 && Math.abs(BL.con[j]) > thr && !(keepMole && BL.con[j] < 0)) { out[j] = 255; n++; }
  return n ? out : null;
}

// Biểu đồ độ sáng (histogram) cho bảng đường cong
export function histogram(img) { const H = new Uint32Array(256), d = img.data; for (let i = 0; i < d.length; i += 16) H[(.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]) | 0]++; return H; }

// ---------- Công cụ chỉnh tay ----------
// Áp một thao tác chỉnh tay (lưu bằng tọa độ tương đối 0..1) lên ảnh ở bất kỳ độ phân giải nào
// ---------- Chế độ hòa trộn của lớp (công thức chuẩn W3C / PDF, b = nền, s = lớp, 0..255) ----------
const dith = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const sep = f => (r, g, b, R, G, B, q) => { q[0] = clamp(f(r / 255, R / 255), 0, 1) * 255; q[1] = clamp(f(g / 255, G / 255), 0, 1) * 255; q[2] = clamp(f(b / 255, B / 255), 0, 1) * 255; };
const bLum = (r, g, b) => .3 * r + .59 * g + .11 * b, bSat = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);
const setLum = (r, g, b, l, q) => { const d = l - bLum(r, g, b); r += d; g += d; b += d; const L = bLum(r, g, b), n = Math.min(r, g, b), x = Math.max(r, g, b); if (n < 0) { const k = L / (L - n); r = L + (r - L) * k; g = L + (g - L) * k; b = L + (b - L) * k; } if (x > 255) { const k = (255 - L) / (x - L); r = L + (r - L) * k; g = L + (g - L) * k; b = L + (b - L) * k; } q[0] = r; q[1] = g; q[2] = b; };
const setSat = (r, g, b, s) => { const n = Math.min(r, g, b), x = Math.max(r, g, b), k = x > n ? s / (x - n) : 0; return [(r - n) * k, (g - n) * k, (b - n) * k]; };
const cDodge = (b, s) => b <= 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s)), cBurn = (b, s) => b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s), hardL = (b, s) => s <= .5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
export const BLEND = {
  normal: sep((b, s) => s), dissolve: sep((b, s) => s), darken: sep(Math.min), multiply: sep((b, s) => b * s), colorburn: sep(cBurn), linearburn: sep((b, s) => b + s - 1), darkercolor: (r, g, b, R, G, B, q) => { const k = bLum(R, G, B) < bLum(r, g, b); q[0] = k ? R : r; q[1] = k ? G : g; q[2] = k ? B : b; },
  lighten: sep(Math.max), screen: sep((b, s) => b + s - b * s), colordodge: sep(cDodge), lineardodge: sep((b, s) => b + s), lightercolor: (r, g, b, R, G, B, q) => { const k = bLum(R, G, B) > bLum(r, g, b); q[0] = k ? R : r; q[1] = k ? G : g; q[2] = k ? B : b; },
  overlay: sep((b, s) => hardL(s, b)), softlight: sep((b, s) => s <= .5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * ((b <= .25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b)), hardlight: sep(hardL), vividlight: sep((b, s) => s <= .5 ? cBurn(b, 2 * s) : cDodge(b, 2 * s - 1)), linearlight: sep((b, s) => b + 2 * s - 1), pinlight: sep((b, s) => s <= .5 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 1)), hardmix: sep((b, s) => b + s >= 1 ? 1 : 0),
  difference: sep((b, s) => Math.abs(b - s)), exclusion: sep((b, s) => b + s - 2 * b * s), subtract: sep((b, s) => b - s), divide: sep((b, s) => s <= 0 ? 1 : b / s),
  hue: (r, g, b, R, G, B, q) => { const t = setSat(R, G, B, bSat(r, g, b)); setLum(t[0], t[1], t[2], bLum(r, g, b), q); }, saturation: (r, g, b, R, G, B, q) => { const t = setSat(r, g, b, bSat(R, G, B)); setLum(t[0], t[1], t[2], bLum(r, g, b), q); }, color: (r, g, b, R, G, B, q) => setLum(R, G, B, bLum(r, g, b), q), luminosity: (r, g, b, R, G, B, q) => setLum(r, g, b, bLum(R, G, B), q)
};
export function applyOp(img, op) {
  if (op.off) return; // lớp tạo sinh đang ẩn
  if (op.t === 'patch') { // vùng AI (LaMa) đã vẽ lại: dán đè, độ trong suốt = mặt nạ có làm mềm viền
    const X0 = Math.round(op.x0 * img.width), Y0 = Math.round(op.y0 * img.height), rw = Math.max(1, Math.round(op.x1 * img.width) - X0), rh = Math.max(1, Math.round(op.y1 * img.height) - Y0);
    const c = mkCanvas(rw, rh), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(op.bmp, 0, 0, rw, rh); const P = g.getImageData(0, 0, rw, rh).data, D = img.data;
    const al = (op.al ?? 1) * (op.fl ?? 1), bf = op.bm && op.bm !== 'normal' ? BLEND[op.bm] : null;
    if (al < 1 || bf) { const q = [0, 0, 0]; for (let y = 0; y < rh; y++) { const yy = Y0 + y; if (yy < 0 || yy >= img.height) continue; for (let x = 0; x < rw; x++) { const xx = X0 + x; if (xx < 0 || xx >= img.width) continue; const i = (y * rw + x) * 4; let a = P[i + 3] / 255 * al; if (!a) continue; const o = (yy * img.width + xx) * 4;
      if (bf) { if (op.bm === 'dissolve') { a = dith(xx, yy) < a ? 1 : 0; q[0] = P[i]; q[1] = P[i + 1]; q[2] = P[i + 2]; } else bf(D[o], D[o + 1], D[o + 2], P[i], P[i + 1], P[i + 2], q); } else { q[0] = P[i]; q[1] = P[i + 1]; q[2] = P[i + 2]; }
      D[o] += (q[0] - D[o]) * a; D[o + 1] += (q[1] - D[o + 1]) * a; D[o + 2] += (q[2] - D[o + 2]) * a; } } return; }
    for (let y = 0; y < rh; y++) { const yy = Y0 + y; if (yy < 0 || yy >= img.height) continue; for (let x = 0; x < rw; x++) { const xx = X0 + x; if (xx < 0 || xx >= img.width) continue; const i = (y * rw + x) * 4, a = P[i + 3] / 255; if (!a) continue; const o = (yy * img.width + xx) * 4; D[o] += (P[i] - D[o]) * a; D[o + 1] += (P[i + 1] - D[o + 1]) * a; D[o + 2] += (P[i + 2] - D[o + 2]) * a; } }
    return;
  }
  const L = Math.max(img.width, img.height), x = op.x * img.width, y = op.y * img.height, r = op.r * L;
  if (op.t === 'heal') heal(img, x, y, r, op.s); else if (op.t === 'bulge') bulgeAt(img, x, y, r, op.s); else pushAt(img, x, y, r, op.mx * img.width, op.my * img.height, op.s);
}
// Nhiều lớp chồng nhau (từ 6 lớp): gộp bằng bộ vẽ của canvas, nhanh gấp hàng chục lần so với tính từng điểm. Chế độ hòa trộn canvas không có thì vẫn tính tay
const GCOK = { normal: 'source-over', darken: 'darken', multiply: 'multiply', lighten: 'lighten', screen: 'screen', overlay: 'overlay', hardlight: 'hard-light', softlight: 'soft-light', difference: 'difference', exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity', colordodge: 'color-dodge', colorburn: 'color-burn' };
export function applyOps(img, ops) {
  const L = ops.filter(o => !o.off), fast = o => o.t === 'patch' && GCOK[o.bm || 'normal']; if (isDeep(img.data) || L.filter(fast).length < 6) { for (const o of L) applyOp(img, o); return img; }
  const W = img.width, H = img.height; let c = null, g = null; const close = () => { if (!c) return; img.data.set(g.getImageData(0, 0, W, H).data); c = g = null; };
  for (const o of L) { if (!fast(o)) { close(); applyOp(img, o); continue; } if (!c) { c = mkCanvas(W, H); g = c.getContext('2d', { willReadFrequently: true }); g.putImageData(img, 0, 0); g.imageSmoothingQuality = 'high'; } g.globalAlpha = (o.al ?? 1) * (o.fl ?? 1); g.globalCompositeOperation = GCOK[o.bm || 'normal']; const X = Math.round(o.x0 * W), Y = Math.round(o.y0 * H); g.drawImage(o.bmp, X, Y, Math.max(1, Math.round(o.x1 * W) - X), Math.max(1, Math.round(o.y1 * H) - Y)); }
  close(); return img;
}
export function heal(img, cx, cy, R, str) {
  const { width: W, height: H, data: d } = img, r = R * .5, rr = r * 1.2, N = 40, ring = [];
  for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2, x = Math.round(cx + Math.cos(a) * rr), y = Math.round(cy + Math.sin(a) * rr); if (x < 0 || y < 0 || x >= W || y >= H) continue; const i = (y * W + x) * 4; ring.push([x, y, d[i], d[i + 1], d[i + 2]]); }
  if (!ring.length) return; const st = str * .6 + .4;
  for (let y = Math.max(0, cy - rr | 0); y < Math.min(H, cy + rr + 1); y++) for (let x = Math.max(0, cx - rr | 0); x < Math.min(W, cx + rr + 1); x++) {
    const dd = Math.hypot(x - cx, y - cy); if (dd > rr) continue; let sw = 0, s0 = 0, s1 = 0, s2 = 0;
    for (const p of ring) { const w = 1 / ((p[0] - x) ** 2 + (p[1] - y) ** 2 + 1); sw += w; s0 += p[2] * w; s1 += p[3] * w; s2 += p[4] * w; }
    const t = clamp((rr - dd) / (rr - r * .7), 0, 1) * st, i = (y * W + x) * 4;
    d[i] += (s0 / sw - d[i]) * t; d[i + 1] += (s1 / sw - d[i + 1]) * t; d[i + 2] += (s2 / sw - d[i + 2]) * t;
  }
}
function brushWarp(img, cx, cy, r, fn) {
  const { width: W, height: H, data: d } = img;
  const x0 = Math.max(0, cx - r | 0), x1 = Math.min(W - 1, cx + r + 1 | 0), y0 = Math.max(0, cy - r | 0), y1 = Math.min(H - 1, cy + r + 1 | 0);
  if (x1 < x0 || y1 < y0) return;
  const sx0 = Math.max(0, x0 - r | 0), sy0 = Math.max(0, y0 - r | 0), sx1 = Math.min(W - 1, x1 + r | 0), sy1 = Math.min(H - 1, y1 + r | 0), sw = sx1 - sx0 + 1, sh = sy1 - sy0 + 1;
  const s = likeArr(d, sw * sh * 4);
  for (let y = 0; y < sh; y++) s.set(d.subarray(((sy0 + y) * W + sx0) * 4, ((sy0 + y) * W + sx1 + 1) * 4), y * sw * 4);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x - cx, dy = y - cy, q = (dx * dx + dy * dy) / (r * r); if (q >= 1) continue;
    const [sx, sy] = fn(x, y, dx, dy, q); sampleTo(s, sw, sh, sx - sx0, sy - sy0, d, (y * W + x) * 4);
  }
}
export const bulgeAt = (img, cx, cy, r, str) => { const k = str * .4; brushWarp(img, cx, cy, r, (x, y, dx, dy, q) => { const s = 1 - k * (1 - q) ** 2; return [cx + dx * s, cy + dy * s]; }); };
export const pushAt = (img, cx, cy, r, mx, my, str) => { const st = str * .9; brushWarp(img, cx, cy, r, (x, y, dx, dy, q) => { const f = (1 - q) ** 2 * st; return [x - mx * f, y - my * f]; }); };
