// Mira Studio — luồng AI riêng, để giao diện không bị đơ khi đang phân tích ảnh.
// Tìm mặt theo 3 bước (để bắt được cả mặt nhỏ trong ảnh toàn thân):
//   1) dò trên cả ảnh (ảnh chân dung cận mặt)
//   2) AI tách vùng "da mặt" → cắt từng vùng, phóng to rồi dò lại điểm mốc
//   3) nếu vẫn thiếu: chia ảnh thành các ô chồng nhau và dò từng ô
import { FilesetResolver, FaceLandmarker, ImageSegmenter } from '../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs';

// Card đồ họa có thể bị hệ điều hành khởi động lại giữa chừng; khi đó bộ tìm mặt cứ trả về “0 khuôn mặt” mà không báo lỗi → nhớ các ngữ cảnh WebGL để tự kiểm, hỏng thì bỏ và nạp lại
const GL = new Set(), getCtx = OffscreenCanvas.prototype.getContext; OffscreenCanvas.prototype.getContext = function (t, ...a) { const g = getCtx.call(this, t, ...a); if (g && /^webgl/.test(t)) GL.add(g); return g; };
function checkGL() { if (![...GL].some(g => g.isContextLost())) return; const old = tasks; tasks = null; GL.clear(); old?.then(t => { for (const k of ['face', 'seg']) try { t[k].close(); } catch {} }).catch(() => {}); throw new Error('GPU_LOST'); }
let tasks = null;
async function load() {
  if (tasks) return tasks;
  tasks = (async () => {
    const base = new URL('../node_modules/@mediapipe/tasks-vision/wasm', import.meta.url).href;
    const files = await FilesetResolver.forVisionTasks(base, true);
    // MediaPipe xóa ModuleFactory sau mỗi lần tạo mô hình, mà module ES chỉ chạy một lần → gán lại trước mỗi lần tạo
    const { default: MF } = await import(files.wasmLoaderPath);
    self.ModuleFactory = MF;
    const face = await FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL('../models/face_landmarker.task', import.meta.url).href, delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 4, minFaceDetectionConfidence: .4, minFacePresenceConfidence: .4
    });
    self.ModuleFactory = MF;
    const seg = await ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL('../models/selfie_multiclass_256x256.tflite', import.meta.url).href, delegate: 'CPU' },
      runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false
    });
    return { face, seg };
  })().catch(e => { tasks = null; throw e; });
  return tasks;
}

// Cắt một vùng ảnh (tọa độ điểm ảnh), thu/phóng về cạnh dài = size
function crop(src, x, y, w, h, size) {
  const s = size / Math.max(w, h), cw = Math.max(8, Math.round(w * s)), ch = Math.max(8, Math.round(h * s));
  const c = new OffscreenCanvas(cw, ch), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, w, h, 0, 0, cw, ch);
  return g.getImageData(0, 0, cw, ch);
}
// Dò mặt trong một vùng và đổi tọa độ điểm mốc về cả ảnh (0..1)
function detectIn(face, src, W, H, x, y, w, h, size) {
  x = Math.max(0, x); y = Math.max(0, y); w = Math.min(W - x, w); h = Math.min(H - y, h);
  if (w < 16 || h < 16) return [];
  const r = face.detect(crop(src, x, y, w, h, size));
  return (r.faceLandmarks || []).map(f => f.map(p => ({ x: (x + p.x * w) / W, y: (y + p.y * h) / H, z: (p.z || 0) * w / W }))); // z: chiều sâu, cùng đơn vị với x
}
// Gộp các mặt trùng nhau (cùng một người được dò nhiều lần) — giữ cái được dò ở vùng nhỏ nhất (chi tiết nhất)
function merge(list) {
  const box = f => { let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } return [a, b, c, d]; };
  const out = [];
  for (const it of list) {
    const B = box(it.f);
    const dup = out.find(o => { const A = o.b, ix = Math.max(0, Math.min(A[2], B[2]) - Math.max(A[0], B[0])), iy = Math.max(0, Math.min(A[3], B[3]) - Math.max(A[1], B[1])), inter = ix * iy, u = (A[2] - A[0]) * (A[3] - A[1]) + (B[2] - B[0]) * (B[3] - B[1]) - inter; return inter / u > .35; });
    if (!dup) out.push({ f: it.f, b: B, s: it.s }); else if (it.s < dup.s) { dup.f = it.f; dup.b = B; dup.s = it.s; }
  }
  return out.map(o => o.f);
}
const boxOf = f => { let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } return [a, b, c, d]; };
// Dò mặt trong ô đã xoay q × 90°, trả điểm mốc về đúng chỗ trên ảnh gốc
function detectRot(face, src, W, H, [a, b, c, d], q, wide = 2.2) {
  const cx = (a + c) / 2 * W, cy = (b + d) / 2 * H, side = Math.max((c - a) * W, (d - b) * H) * wide, S = 640, k = S / side, cv = new OffscreenCanvas(S, S), g = cv.getContext('2d', { willReadFrequently: true }), t = q * Math.PI / 2; if (side < 24) return [];
  g.fillStyle = '#777'; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = 'high'; g.translate(S / 2, S / 2); g.rotate(t); g.scale(k, k); g.drawImage(src, -cx, -cy);
  const co = Math.cos(-t), si = Math.sin(-t); return (face.detect(g.getImageData(0, 0, S, S)).faceLandmarks || []).map(f => f.map(p => { const X = (p.x - .5) * side, Y = (p.y - .5) * side; return { x: (cx + X * co - Y * si) / W, y: (cy + X * si + Y * co) / H, z: (p.z || 0) * side / W }; }));
}
// ===== Tự kiểm từng khuôn mặt =====
// Mô hình mốc mặt đôi khi "thấy" mặt trên cái tai, quả cam, lá cây, hoặc đặt mặt lộn ngược ở người tóc dài. Mặt thật thì nhìn lại ở mấy cỡ khung khác nhau mốc vẫn rơi về cùng chỗ.
const KEYP = [33, 263, 1, 61, 291, 152, 10];
const angOf = (f, W, H) => Math.atan2((f[152].y - f[10].y) * H, (f[152].x - f[10].x) * W) - Math.PI / 2;
const tiltOf = (f, W, H) => { const a = Math.abs(angOf(f, W, H)) % (2 * Math.PI); return Math.min(a, 2 * Math.PI - a) * 57.3; };
const gapOf = (f, g, W, H) => KEYP.reduce((s, i) => s + Math.hypot((f[i].x - g[i].x) * W, (f[i].y - g[i].y) * H), 0) / KEYP.length / (Math.hypot((f[10].x - f[152].x) * W, (f[10].y - f[152].y) * H) || 1);
// mặt quay ngang tới đâu: 0 = nhìn thẳng, từ 0,5 trở lên = gần như nhìn nghiêng hẳn
const yawOf = (f, W, H) => { const t = angOf(f, W, H), c = Math.cos(t), s = Math.sin(t), l = i => (f[i].x - f[1].x) * W * c + (f[i].y - f[1].y) * H * s, a = l(234), b = l(454); return Math.abs((a + b) / ((b - a) || 1)); };
const lookOnce = (face, src, W, H, f, k) => Math.min(1, ...detectRot(face, src, W, H, boxOf(f), -angOf(f, W, H) / (Math.PI / 2), k).map(g => gapOf(f, g, W, H)));
const mid3 = a => [...a].sort((x, y) => x - y)[1];
// phía cằm có thân người, phía đỉnh đầu thì không: > 0 là đúng chiều
function bodyOK(f, bg, w, h) {
  const T = f[10], C = f[152], dx = (C.x - T.x) * w, dy = (C.y - T.y) * h, at = (p, k, l) => { const x = p.x * w + dx * k - dy * l | 0, y = p.y * h + dy * k + dx * l | 0; return x < 0 || y < 0 || x >= w || y >= h ? .5 : 1 - bg[y * w + x]; };
  let s = 0, n = 0; for (const k of [.5, .8, 1.1]) for (const l of [-.7, -.35, 0, .35, .7]) { s += at(C, k, l) - at(T, -k, l); n++; } return s / n;
}
// Trả về mặt đã sửa (có thể xoay lại cho đúng), .weak = mốc không chắc, hoặc null = không phải mặt
function verify(face, seg, src, W, H, f, hsk, bg, mw, mh) {
  const A = [lookOnce(face, src, W, H, f, 1.5), lookOnce(face, src, W, H, f, 2.1)], tilt = tiltOf(f, W, H); let m = Math.max(...A);
  if (m > .06) { A.push(lookOnce(face, src, W, H, f, 3)); m = mid3(A); }
  if (tilt > 60 || m > .06) { // nghiêng lạ hoặc không khớp: dò lại theo chiều đứng của ảnh, cần ít nhất 2 trên 3 cỡ khung cho cùng một kết quả
    const L = []; for (const k of [1.4, 2, 3]) for (const g of detectRot(face, src, W, H, boxOf(f), 0, k)) if (tiltOf(g, W, H) < 50) L.push(g);
    let best = null, bn = 0; for (const g of L) { const n = L.filter(q => gapOf(g, q, W, H) < .06).length; if (n > bn) { bn = n; best = g; } }
    const sc = (q, n) => n * .25 + Math.max(-.3, Math.min(.3, upOK(q, hsk, mw, mh))) + Math.max(-.6, Math.min(.6, bodyOK(q, bg, mw, mh)));
    if (best && bn >= 2 && gapOf(f, best, W, H) > .06) { const now = A.filter(v => v < .12).length; if (tilt <= 60 || sc(best, Math.min(3, bn)) + .2 > sc(f, now)) { f = best; m = 0; } }
  }
  const tl = tiltOf(f, W, H), yw = yawOf(f, W, H);
  if (tl > 60 && m > .06 || (m > .15 || m > .06 && Math.max(...A) >= 1) && yw < 1) return null; // tai, đồ vật, gáy
  if (m > .15) f.weak = 1; return f;
}
// > 0: tóc nằm phía trán (đúng chiều); < 0: tóc nằm phía cằm (dò ngược)
function upOK(f, hs, w, h) {
  const T = f[10], C = f[152], dx = (T.x - C.x) * w, dy = (T.y - C.y) * h, at = (p, k, l) => { const x = p.x * w + dx * k - dy * l | 0, y = p.y * h + dy * k + dx * l | 0; return x < 0 || y < 0 || x >= w || y >= h ? 0 : hs[y * w + x]; };
  let s = 0; for (const k of [.1, .2, .3]) for (const l of [-.15, 0, .15]) s += at(T, k, l) - at(C, -k, l); return s / 9;
}
// Mặt cúi / ngửa / nghiêng: khung chân mày hay nằm lệch khỏi chân mày thật → dịch cả khung tới chỗ tối nhất quanh đó (chỉ khi rõ ràng tốt hơn chỗ cũ)
const BROWS = [[70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]];
function snapBrow(src, f, W, H) {
  const X = i => f[i].x * W, Y = i => f[i].y * H, ht = Math.hypot(X(10) - X(152), Y(10) - Y(152)); if (ht < 60) return;
  const dx = (X(152) - X(168)), dy = (Y(152) - Y(168)), l = Math.hypot(dx, dy) || 1, d = [dx / l, dy / l], e = [d[1], -d[0]];
  for (const B of BROWS) {
    const px = B.map(X), py = B.map(Y), m = ht * .13, x0 = Math.min(...px) - m, y0 = Math.min(...py) - m, w = Math.max(...px) + m - x0, h = Math.max(...py) + m - y0; if (x0 < 0 || y0 < 0 || x0 + w > W || y0 + h > H || Math.max(w, h) < ht * .3) continue;
    const c = crop(src, x0, y0, w, h, 160), k = c.width / w, kh = c.height / h, D = c.data, at = (x, y) => { const u = Math.round((x - x0) * k), v = Math.round((y - y0) * kh); if (u < 0 || v < 0 || u >= c.width || v >= c.height) return 0; const j = (v * c.width + u) * 4; return D[j] * .299 + D[j + 1] * .587 + D[j + 2] * .114; };
    // giữa khung chân mày: 5 cặp điểm trên / dưới
    const mid = [], th = []; for (let i = 0; i < 5; i++) { const a = i, b = 9 - i; mid.push([(px[a] + px[b]) / 2, (py[a] + py[b]) / 2]); th.push(Math.hypot(px[a] - px[b], py[a] - py[b])); }
    const t = Math.max(ht * .022, th.reduce((a, b) => a + b, 0) / 5 * .5), sc = (u, v) => { let inn = 0, up = 0, lo = 0; for (const p of mid) { const x = p[0] + d[0] * v + e[0] * u, y = p[1] + d[1] * v + e[1] * u; for (const o of [-.45, 0, .45]) inn += at(x + d[0] * t * o, y + d[1] * t * o) / 3; up += at(x - d[0] * t * 1.9, y - d[1] * t * 1.9); lo += at(x + d[0] * t * 1.9, y + d[1] * t * 1.9); } return (Math.min(up, lo) * .7 + (up + lo) * .15 - inn) / 5; };
    const s0 = sc(0, 0); let bs = -1e9, bu = 0, bv = 0; for (let v = -.045; v <= .0601; v += .0075) for (let u = -.03; u <= .0301; u += .01) { const s = sc(u * ht, v * ht) - (Math.abs(v) + Math.abs(u)) * 110; if (s > bs) { bs = s; bu = u * ht; bv = v * ht; } }
    if (bs < (s0 < 0 && Math.abs(bv) < ht * .035 ? 8 : 14) || bs < s0 * 1.25 + 5) continue;
    for (const i of B) { f[i].x += (e[0] * bu + d[0] * bv) / W; f[i].y += (e[1] * bu + d[1] * bv) / H; }
  }
}
// Tìm các cụm "da mặt" trong mặt nạ AI (vùng liền nhau), trả về khung bao theo tỉ lệ 0..1
function faceBlobs(fs, mw, mh) {
  const step = Math.max(1, Math.round(Math.max(mw, mh) / 256)), w = Math.ceil(mw / step), h = Math.ceil(mh / step), m = new Uint8Array(w * h), lab = new Uint8Array(w * h), boxes = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = fs[Math.min(mh - 1, y * step) * mw + Math.min(mw - 1, x * step)] > .5 ? 1 : 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || lab[i]) continue;
    const st = [i]; lab[i] = 1; let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    while (st.length) {
      const k = st.pop(), x = k % w, y = (k / w) | 0; n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const q of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (q >= 0 && q < m.length && m[q] && !lab[q]) { lab[q] = 1; st.push(q); }
    }
    if (n >= 12) boxes.push([x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h, n]);
  }
  return boxes.sort((a, b) => b[4] - a[4]).slice(0, 8);
}

// Bàn tay, cánh tay đôi khi bị nhận nhầm là khuôn mặt: vùng đó AI tách da ghi rõ là "da cơ thể" chứ không phải "da mặt" → bỏ
function realFace(f, fs, bs, w, h) {
  let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
  let F = 0, B = 0, n = 0; for (let y = 1; y < 12; y++) for (let x = 1; x < 12; x++) { const X = (a + (c - a) * (.15 + .7 * x / 12)) * w | 0, Y = (b + (d - b) * (.15 + .7 * y / 12)) * h | 0; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; F += fs[j]; B += bs[j]; n++; }
  return !(n && B / n > .3 && F / n < .12);
}
// Mặt nhỏ trong ảnh rộng hay bị tách da nhầm → cắt riêng, phóng to rồi hỏi lại AI lần nữa trước khi bỏ
function reCheck(seg, src, f, W, H) {
  let a = 1, b = 1, c = 0, d = 0; for (const p of f) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
  const side = Math.max((c - a) * W, (d - b) * H) * 2, x = Math.max(0, (a + c) / 2 * W - side / 2), y = Math.max(0, (b + d) / 2 * H - side / 2), w = Math.min(W - x, side), h = Math.min(H - y, side); if (w < 16 || h < 16) return true;
  const r = seg.segment(crop(src, x, y, w, h, 384)), m = r.confidenceMasks; if (!m || m.length < 4) { r.close?.(); return true; }
  const ok = realFace(f.map(p => ({ x: (p.x * W - x) / w, y: (p.y * H - y) / h })), m[3].getAsFloat32Array(), m[2].getAsFloat32Array(), m[0].width, m[0].height); r.close?.(); return ok;
}
// Lá cây, trái cây, thú bông: trong khung mặt gần như không có da người → bỏ. Ảnh tối, mờ hay bị sót nên cắt riêng hỏi lại lần nữa
function isSkin(seg, src, f, bg, fs, bs, mw, mh, W, H) {
  const [a, b, c, d] = boxOf(f), has = (P, B, w, h, X, Y, U, V) => { let p = 0, k = 0, n = 0; for (let y = 1; y < 12; y++) for (let x = 1; x < 12; x++) { const u = (X + U * (.15 + .7 * x / 12)) * w | 0, v = (Y + V * (.15 + .7 * y / 12)) * h | 0; if (u < 0 || v < 0 || u >= w || v >= h) continue; const j = v * w + u; p += 1 - P[j]; k += B(j); n++; } return !n || p / n > .35 || k / n > .07; };
  if (has(bg, j => fs[j] + bs[j], mw, mh, a, b, c - a, d - b)) return true;
  const side = Math.max((c - a) * W, (d - b) * H) * 2, x = Math.max(0, (a + c) / 2 * W - side / 2), y = Math.max(0, (b + d) / 2 * H - side / 2), w = Math.min(W - x, side), h = Math.min(H - y, side); if (w < 16 || h < 16) return false;
  const cr = crop(src, x, y, w, h, 384); { let R = 0, G = 0, B = 0; const cw = cr.width, ch = cr.height, D = cr.data; for (let v = ch * .35 | 0; v < ch * .65; v += 3) for (let u = cw * .35 | 0; u < cw * .65; u += 3) { const j = (v * cw + u) * 4; R += D[j]; G += D[j + 1]; B += D[j + 2]; } if ((Math.max(R, G, B) - Math.min(R, G, B)) / (R + G + B + 1) > .36) return false; } // màu gắt như trái cây: không phải da
  const r = seg.segment(cr), m = r.confidenceMasks; if (!m || m.length < 4) { r.close?.(); return true; } const M = m.map(q => q.getAsFloat32Array()); // tóc cũng tính là người, nhưng phải thấy da
  let k = 0, n = 0; for (let v = 1; v < 12; v++) for (let u = 1; u < 12; u++) { const X = ((a + (c - a) * (.15 + .7 * u / 12)) * W - x) / w * m[0].width | 0, Y = ((b + (d - b) * (.15 + .7 * v / 12)) * H - y) / h * m[0].height | 0; if (X < 0 || Y < 0 || X >= m[0].width || Y >= m[0].height) continue; const j = Y * m[0].width + X; k += M[2][j] + M[3][j]; n++; }
  r.close?.(); return !n || k / n > .5;
}
// Tóc: cả ảnh chỉ được mô hình nhìn ở cỡ nhỏ nên hay sót lọn, lem mép → cắt riêng từng cái đầu, phóng to, hỏi lại rồi hòa vào mặt nạ
function hairZoom(seg, src, faces, mask, W, H) {
  const { w: mw, h: mh, d } = mask, L = faces.map(f => { const [a, b, c, e] = boxOf(f), s = Math.max((c - a) * W, (e - b) * H); return { x: (a + c) / 2 * W - (f[152].x - f[10].x) * W * .15, y: (b + e) / 2 * H - (f[152].y - f[10].y) * H * .15, s }; }).filter(q => q.s > 24 && q.s * 3.2 < Math.max(W, H) * .85).sort((a, b) => b.s - a.s).reduce((l, q) => { if (l.length < 6 && !l.some(o => Math.hypot(o.x - q.x, o.y - q.y) < o.s * 1.05 - q.s * .35 && q.s > o.s * .55)) l.push(q); return l; }, []); // mặt nằm gọn trong ô của mặt lớn hơn thì dùng chung
  if (!L.length) return; const S = new Float32Array(mw * mh), K = new Float32Array(mw * mh);
  for (const q of L) {
    const x0 = Math.max(0, q.x - q.s * 1.6), y0 = Math.max(0, q.y - q.s * 1.6), w = Math.min(W, q.x + q.s * 1.6) - x0, h = Math.min(H, q.y + q.s * 1.6) - y0; if (w < 24 || h < 24) continue;
    const r = seg.segment(crop(src, x0, y0, w, h, 256)), m = r.confidenceMasks; if (!m || m.length < 4) { r.close?.(); continue; }
    const hr = m[1].getAsFloat32Array(), cw = m[1].width, ch = m[1].height;
    for (let y = Math.max(0, y0 / H * mh | 0); y < Math.min(mh, (y0 + h) / H * mh); y++) for (let x = Math.max(0, x0 / W * mw | 0); x < Math.min(mw, (x0 + w) / W * mw); x++) {
      const X = (x + .5) / mw * W, Y = (y + .5) / mh * H, t = Math.max(0, Math.min(1, (1.5 - Math.hypot(X - q.x, Y - q.y) / q.s) / .45)); if (!(t > 0)) continue;
      const u = Math.max(0, Math.min(cw - 1.001, (X - x0) / w * cw - .5)), v = Math.max(0, Math.min(ch - 1.001, (Y - y0) / h * ch - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * cw + i, k = t / (.05 + (Math.hypot(X - q.x, Y - q.y) / q.s) ** 2), c = y * mw + x;
      S[c] += k * ((hr[o] * (1 - a) + hr[o + 1] * a) * (1 - b) + (hr[o + cw] * (1 - a) + hr[o + cw + 1] * a) * b); K[c] += k; if (t < 1) { S[c] += (1 - t) * d[c * 4 + 2] / 255; K[c] += 1 - t; }
    }
    r.close?.();
  }
  for (let c = 0; c < S.length; c++) if (K[c] > 0) d[c * 4 + 2] = S[c] / K[c] * 255;
}
self.onmessage = async ({ data: { id, type, bitmap } }) => {
  try {
    const { face, seg } = await load(); checkGL();
    if (type === 'load') return self.postMessage({ id, ok: true });
    const W = bitmap.width, H = bitmap.height, found = [];
    // tách vùng trước (cần mặt nạ da mặt để tìm mặt nhỏ)
    const sr = seg.segment(bitmap), masks = sr.confidenceMasks || [];
    let mask = null, heads = [], fsk = null, bsk = null, hsk = null, bgk = null, mw = 0, mh = 0;
    if (masks.length >= 4) {
      mw = masks[0].width; mh = masks[0].height;
      const bg = masks[0].getAsFloat32Array(), hair = masks[1].getAsFloat32Array(), body = masks[2].getAsFloat32Array(); fsk = masks[3].getAsFloat32Array().slice(); bsk = body.slice(); hsk = hair.slice(); bgk = bg.slice();
      // mô hình chỉ nhìn ảnh ở cỡ 256 → lưu cỡ 640 là đủ (cỡ ảnh xem trước tốn 9 MB mỗi ảnh mà không nét hơn)
      const q = Math.max(1, Math.max(mw, mh) / 640), sw = Math.round(mw / q), sh = Math.round(mh / q), d = new Uint8ClampedArray(sw * sh * 4);
      for (let y = 0, i = 0; y < sh; y++) { const fy = Math.max(0, Math.min(mh - 1.001, (y + .5) * mh / sh - .5)), y0 = fy | 0, ty = fy - y0, a = y0 * mw, b = Math.min(mh - 1, y0 + 1) * mw;
        for (let x = 0; x < sw; x++, i += 4) { const fx = Math.max(0, Math.min(mw - 1.001, (x + .5) * mw / sw - .5)), x0 = fx | 0, x1 = Math.min(mw - 1, x0 + 1), tx = fx - x0, A = (1 - tx) * (1 - ty), B = tx * (1 - ty), C = (1 - tx) * ty, D = tx * ty, at = m => m[a + x0] * A + m[a + x1] * B + m[b + x0] * C + m[b + x1] * D;
          d[i] = (1 - at(bg)) * 255; d[i + 1] = Math.min(1, at(body) + at(fsk)) * 255; d[i + 2] = at(hair) * 255; d[i + 3] = 255; } }
      mask = { w: sw, h: sh, d };
    }
    sr.close?.();
    // 1) cả ảnh
    for (const f of detectIn(face, bitmap, W, H, 0, 0, W, H, Math.max(W, H))) found.push({ f, s: W * H });
    // 2) từng cụm da mặt, nới rộng ×2.4 để lấy đủ cả đầu
    if (fsk) for (const [a, b, c, d] of faceBlobs(fsk, mw, mh)) {
      const cx = (a + c) / 2 * W, cy = (b + d) / 2 * H, side = Math.max((c - a) * W, (d - b) * H) * 2.4;
      for (const f of detectIn(face, bitmap, W, H, Math.round(cx - side / 2), Math.round(cy - side / 2), Math.round(side), Math.round(side), 640)) found.push({ f, s: side * side });
    }
    // 3) chưa thấy mặt nào → chia ô 2×2 rồi 3×3 (chồng nhau)
    if (!found.length) for (const n of [2, 3]) {
      const tw = W / n * 1.5, th = H / n * 1.5;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = Math.round(i * (W - tw) / Math.max(1, n - 1)), y = Math.round(j * (H - th) / Math.max(1, n - 1));
        for (const f of detectIn(face, bitmap, W, H, x, y, Math.round(tw), Math.round(th), 768)) found.push({ f, s: tw * th });
      }
      if (found.length) break;
    }
    // ảnh nằm ngang / lộn ngược: mô hình hay "thấy" mặt theo chiều sai. Tóc phải ở phía trán chứ không phải phía cằm → sai thì xoay ô ảnh rồi dò lại
    if (hsk) for (const it of found) { const s0 = upOK(it.f, hsk, mw, mh); if (s0 > .04) continue; let best = null, bs = Math.max(s0 + .12, .02); for (const q of [2, 1, 3]) for (const f of detectRot(face, bitmap, W, H, boxOf(it.f), q)) { const s = upOK(f, hsk, mw, mh); if (s > bs) { bs = s; best = f; } } if (best) { it.f = best; it.s = 1; } }
    if (fsk) for (const [a, b, c, d, n] of faceBlobs(fsk, mw, mh)) { if (n < 40 || found.some(it => { const B = boxOf(it.f), ix = Math.min(c, B[2]) - Math.max(a, B[0]), iy = Math.min(d, B[3]) - Math.max(b, B[1]); return ix > 0 && iy > 0 && ix * iy > (c - a) * (d - b) * .25; })) continue;
      for (const q of [1, 3, 2]) { const L = detectRot(face, bitmap, W, H, [a, b, c, d], q).filter(f => upOK(f, hsk, mw, mh) > 0); if (L.length) { for (const f of L) found.push({ f, s: (c - a) * W * (d - b) * H * 4 }); break; } } }
    const seen = found.map(it => it.f); let faces = merge(found).filter(f => !fsk || realFace(f, fsk, bsk, mw, mh) || reCheck(seg, bitmap, f, W, H));
    const sure = f => tiltOf(f, W, H) < 45 && seen.some(g => g !== f && gapOf(f, g, W, H) < .05); // hai lượt dò khác cỡ đã cho cùng một kết quả: khỏi soi lại
    if (fsk) { const all = faces, skin = f => isSkin(seg, bitmap, f, bgk, fsk, bsk, mw, mh, W, H); faces = merge(all.map(f => sure(f) ? f : verify(face, seg, bitmap, W, H, f, hsk, bgk, mw, mh)).filter(f => f && skin(f)).map(f => ({ f, s: 1 })));
      // gáy, tai, người quay đi: không phải khuôn mặt nhưng vẫn là một người → nhớ chỗ để giữ đúng màu da của họ
      for (const f of all) { const [a, b, c, d] = boxOf(f), x = (a + c) / 2, y = (b + d) / 2, s = Math.max((c - a) * W, (d - b) * H) * .8; if (s < 24 || faces.some(g => { const [p, q, u, v] = boxOf(g); return x > p && x < u && y > q && y < v; }) || heads.some(h => Math.hypot((h[0] - x) * W, (h[1] - y) * H) < s) || !skin(f)) continue; heads.push([x, y, s / W]); } }
    for (const f of faces) snapBrow(bitmap, f, W, H);
    if (mask && faces.length) hairZoom(seg, bitmap, faces, mask, W, H);
    bitmap.close?.();
    checkGL(); self.postMessage({ id, ok: true, faces, heads, mask }, mask ? [mask.d.buffer] : []);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
