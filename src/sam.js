// Mira Studio — AI nhận diện vật thể (Segment Anything 2.1, chạy trên máy qua onnxruntime ở tiến trình chính)
// Mỗi ảnh được "đọc hiểu" một lần (~2 giây). Sau đó mỗi câu hỏi "vật thể tại điểm / trong khung này" chỉ ~20 ms,
// đủ nhanh để rê chuột là thấy ngay AI đoán vật thể nào (giống Object Finder của Photoshop).
const N = window.native;
export const samOK = () => !!N?.samEncode;

let seq = 0, need = null;
export const samNeed = f => { need = f; }; // cách lấy lại điểm ảnh khi ảnh đang được cất cho nhẹ máy
export function samPrep(x) {
  if (!samOK()) return Promise.reject(new Error('no-sam'));
  if (x.samP) return x.samP;
  if (!x.orig.data && need) return need(x).then(() => samPrep(x));
  x.samKey = 'img' + (++seq) + '-' + Date.now().toString(36);
  const t = document.createElement('canvas'); t.width = x.orig.width; t.height = x.orig.height; t.getContext('2d').putImageData(x.orig, 0, 0);
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, 1024, 1024); // SAM 2.1 đọc ảnh đã co về 1024×1024
  return x.samP = N.samEncode(x.samKey, g.getImageData(0, 0, 1024, 1024).data).then(() => { x.samReady = true; return true; }).catch(e => { x.samP = null; throw e; });
}

// bộ nhớ tạm chỉ giữ vài ảnh gần nhất → ảnh cũ bị bỏ ra thì đọc lại rồi hỏi tiếp
async function again(x, go) { const k = x.samKey; try { return await go(); } catch (e) { if (!/chưa được AI/.test(e.message)) throw e; if (x.samKey === k) x.samP = null; await samPrep(x); return go(); } }
export const samMulti = x => async qs => { await samPrep(x); return again(x, () => N.samMulti(x.samKey, qs)); };
export const samDrop = x => { if (x.samKey) N.samDrop?.(x.samKey); };

// Hỏi AI: pts [[x, y, 1|0]] (0..1), box [x0, y0, x1, y1] (0..1) → { prob: Float32Array w×h (0..1), w, h, iou }
export async function samAsk(x, pts, box, long = 1024, tight = false) {
  await samPrep(x);
  const r = await again(x, () => N.samDecode(x.samKey, pts, box, tight)); return toProb(x, r.logits, r.size, r.iou, long);
}
function toProb(x, L, S, iou, long, q = 1) {
  const k = long / Math.max(x.orig.width, x.orig.height), w = Math.max(8, Math.round(x.orig.width * k)), h = Math.max(8, Math.round(x.orig.height * k));
  // phóng logits 256×256 lên cỡ ảnh (nội suy song tuyến) rồi đổi sang xác suất → viền mượt, bám mép
  const prob = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(S - 1, Math.max(0, (y + .5) * S / h - .5)), y0 = fy | 0, y1 = Math.min(S - 1, y0 + 1), ty = fy - y0;
    for (let xx = 0; xx < w; xx++) {
      const fx = Math.min(S - 1, Math.max(0, (xx + .5) * S / w - .5)), x0 = fx | 0, x1 = Math.min(S - 1, x0 + 1), tx = fx - x0;
      const v = (L[y0 * S + x0] * (1 - tx) + L[y0 * S + x1] * tx) * (1 - ty) + (L[y1 * S + x0] * (1 - tx) + L[y1 * S + x1] * tx) * ty;
      prob[y * w + xx] = 1 / (1 + Math.exp(-v * 1.6 * q));
    }
  }
  return { prob, w, h, iou };
}

// Vật nhỏ: cắt riêng một ô vuông quanh chỗ cần chọn, AI nhìn ô đó ở độ nét đầy đủ (thay vì cả ảnh đã co nhỏ)
export function samCrop(x, X0, Y0, S) {
  const id = new ImageData(S, S), O = x.orig.data, W = x.orig.width;
  for (let y = 0; y < S; y++) id.data.set(O.subarray(((Y0 + y) * W + X0) * 4, ((Y0 + y) * W + X0 + S) * 4), y * S * 4);
  return { orig: id };
}

// mặt nạ (xác suất) → canvas dùng cho hệ thống "vật thể" của app (kênh R = mức chắc chắn)
export function probCanvas(m, clip) {
  const c = document.createElement('canvas'); c.width = m.w; c.height = m.h; const g = c.getContext('2d', { willReadFrequently: true });
  const id = g.createImageData(m.w, m.h), D = id.data; let cl = null;
  if (clip) { // chỉ giữ phần nằm trong vùng anh khoanh (nới rộng một chút để viền vật thể không bị cắt)
    const cc = document.createElement('canvas'); cc.width = m.w; cc.height = m.h; const cg = cc.getContext('2d', { willReadFrequently: true });
    cg.fillStyle = cg.strokeStyle = '#fff'; cg.lineJoin = 'round'; cg.lineWidth = clip.grow * Math.max(m.w, m.h) * 2;
    cg.lineCap = 'round'; cg.beginPath(); clip.pts.forEach(([a, b], i) => i ? cg.lineTo(a * m.w, b * m.h) : cg.moveTo(a * m.w, b * m.h)); if (clip.pts.length === 1) cg.lineTo(clip.pts[0][0] * m.w + .1, clip.pts[0][1] * m.h);
    if (clip.line) cg.stroke(); else { cg.closePath(); cg.fill(); if (clip.grow) cg.stroke(); }
    cl = cg.getImageData(0, 0, m.w, m.h).data;
  }
  for (let i = 0, j = 0; j < m.prob.length; i += 4, j++) { const v = Math.round(m.prob[j] * 255 * (cl ? cl[i] / 255 : 1)); D[i] = D[i + 1] = D[i + 2] = v; D[i + 3] = 255; }
  g.putImageData(id, 0, 0); return c;
}
// tỉ lệ diện tích mặt nạ (> 0.5) và tỉ lệ số điểm nằm trong mặt nạ
export function maskStats(m, pts) {
  let a = 0; for (const v of m.prob) if (v > .5) a++;
  const hit = pts ? pts.filter(([px, py]) => m.prob[Math.min(m.h - 1, (py * m.h) | 0) * m.w + Math.min(m.w - 1, (px * m.w) | 0)] > .5).length / Math.max(1, pts.length) : 1;
  return { area: a / m.prob.length, hit };
}

// Tách nền đồ vật cho sạch (ảnh không có người): AI tách nền thường được dạy cho người nên hay giữ nhầm nền / mảnh vụn.
// Cách làm (giống "Select Subject" của Photoshop): SAM quét một lưới điểm khắp ảnh → được nhiều vật thể ứng viên,
// bỏ những mảng chạm nhiều cạnh ảnh (là nền), chọn vật nổi bật nhất gần giữa ảnh, gộp thêm vật dính liền với nó.
// Sau đó hỏi lại AI bằng KHUNG + mọi điểm đã trúng từng vật (không chỉ 1 điểm) → lấy trọn vật, không bị hụt một góc,
// rồi lấp các lỗ thủng nhỏ kẹt giữa các vật (khe giữa những tấm thiệp chồng lên nhau).
export async function autoSubject(x, matte) {
  const W = matte.width, H = matte.height, cands = [];
  const GY = [.1, .22, .34, .46, .58, .7, .82, .92], GX = [.06, .16, .26, .36, .46, .56, .66, .76, .86, .95];
  const Q = GY.flatMap(gy => GX.map(gx => [gx, gy])), R = await samMulti(x)(Q.map(p => ({ pts: [[...p, 1]] }))); // hỏi cả lưới một lượt (4 câu song song)
  for (const [qi, [gx, gy]] of Q.entries()) {
    const I = R.iou.subarray(qi * 3, qi * 3 + 3); let b = 0; for (let i = 1; i < 3; i++) if (I[i] > I[b] + .04) b = i; if (I[b] < .78) continue;
    const m = toProb(x, R.masks.subarray((qi * 3 + b) * 65536, (qi * 3 + b + 1) * 65536), 256, I[b], 256, 1 / 12); if (!(qi % 16)) await new Promise(r => setTimeout(r));
    const { w, h, prob } = m; let n = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0; const edge = [0, 0, 0, 0];
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) if (prob[y * w + xx] > .5) { n++; sx += xx; sy += y; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; if (!y) edge[0]++; if (y === h - 1) edge[1]++; if (!xx) edge[2]++; if (xx === w - 1) edge[3]++; }
    const area = n / (w * h), borders = (edge[0] > w * .04) + (edge[1] > w * .04) + (edge[2] > h * .04) + (edge[3] > h * .04);
    if (area < .008 || area > .6 || borders > 1) continue; // quá nhỏ, quá lớn hoặc là nền
    const cx = sx / n / w, cy = sy / n / h, bin = new Uint8Array(w * h); for (let j = 0; j < bin.length; j++) bin[j] = prob[j] > .5;
    const dup = cands.find(c => { let a = 0, u = 0; for (let j = 0; j < bin.length; j++) { a += bin[j] & c.bin[j]; u += bin[j] | c.bin[j]; } return a / u > .8; });
    if (dup) { dup.hits++; dup.pts.push([gx, gy]); for (let j = 0; j < bin.length; j++) dup.bin[j] |= bin[j]; dup.box = [Math.min(dup.box[0], x0 / w), Math.min(dup.box[1], y0 / h), Math.max(dup.box[2], (x1 + 1) / w), Math.max(dup.box[3], (y1 + 1) / h)]; continue; }
    cands.push({ bin, w, h, area, cx, cy, iou: m.iou, hits: 1, pts: [[gx, gy]], box: [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h], borders, score: Math.sqrt(area) * (1.25 - Math.hypot(cx - .5, cy - .5) * 1.4) * m.iou * (borders ? .6 : 1) });
  }
  if (!cands.length) return null;
  for (const c of cands) c.score *= 1 + .1 * Math.min(6, c.hits - 1); // vật được nhiều điểm lưới "bấm trúng" = nổi bật
  cands.sort((a, b) => b.score - a.score);
  // gộp các vật dính liền / sát vật chính (nới 7 điểm ảnh ở lưới 256 ≈ 3% ảnh)
  const main = cands[0], { w, h } = main, grp = new Uint8Array(main.bin), keep = [main];
  const grow = b => { const o = new Uint8Array(b); for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) if (b[y * w + xx]) for (let d = -7; d <= 7; d++) { if (xx + d >= 0 && xx + d < w) o[y * w + xx + d] = 1; if (y + d >= 0 && y + d < h) o[(y + d) * w + xx] = 1; } return o; };
  for (let changed = true; changed;) { changed = false; const g = grow(grp);
    for (const c of cands) { if (keep.includes(c) || c.area > main.area * 3) continue; let t = 0, n = 0; for (let j = 0; j < g.length; j++) if (c.bin[j]) { n++; t += g[j]; } if (t / n > .02) { keep.push(c); for (let j = 0; j < g.length; j++) grp[j] |= c.bin[j]; changed = true; } } }
  // hỏi lại SAM ở độ phân giải cao: mỗi vật = khung (nới 4%) + tất cả điểm đã trúng nó → trọn vật, viền sắc
  const U = new Float32Array(W * H), L = Math.max(W, H);
  const put = m => { for (let y = 0; y < H; y++) { const r = Math.min(m.h - 1, (y * m.h / H) | 0) * m.w; for (let xx = 0; xx < W; xx++) { const v = m.prob[r + Math.min(m.w - 1, (xx * m.w / W) | 0)]; if (v > U[y * W + xx]) U[y * W + xx] = v; } } };
  const pad = b => { const px = (b[2] - b[0]) * .04 + .004, py = (b[3] - b[1]) * .04 + .004; return [Math.max(0, b[0] - px), Math.max(0, b[1] - py), Math.min(1, b[2] + px), Math.min(1, b[3] + py)]; };
  for (const c of keep.slice(0, 8)) {
    const pts = c.pts.slice(0, 6).map(p => [p[0], p[1], 1]);
    const a = await samAsk(x, pts, pad(c.box), L), b = await samAsk(x, pts, null, L);
    // lấy bản tốt hơn (AI tự chấm điểm), nhưng bản dùng khung không được nhỏ hơn hẳn vật đã thấy ở lưới
    let na = 0, nb = 0; for (const v of a.prob) na += v > .5; for (const v of b.prob) nb += v > .5;
    const seen = c.area * a.prob.length; put(na >= seen * .85 || a.iou >= b.iou ? a : b); if (nb > na * 1.02 && nb < seen * 1.6) put(b);
  }
  // "khép" các khe hẹp (đóng hình thái học, bán kính ~0,5% ảnh) → lỗ gần kín cũng được lấp ở bước sau
  { const r = Math.max(2, Math.round(Math.max(W, H) * .005)), B = new Uint8Array(W * H); for (let j = 0; j < B.length; j++) B[j] = U[j] > .5;
    const box = (src, keepAll) => { const t = new Uint8Array(src.length), o = new Uint8Array(src.length), full = 2 * r + 1;
      for (let y = 0; y < H; y++) { let c = 0; const q = y * W; for (let i = -r; i <= r; i++) c += i < 0 || i >= W ? (keepAll ? 1 : 0) : src[q + i]; for (let xx = 0; xx < W; xx++) { t[q + xx] = keepAll ? c === full : c > 0; const a = xx + r + 1, b = xx - r; c += (a >= W ? (keepAll ? 1 : 0) : src[q + a]) - (b < 0 ? (keepAll ? 1 : 0) : src[q + b]); } }
      for (let xx = 0; xx < W; xx++) { let c = 0; for (let i = -r; i <= r; i++) c += i < 0 || i >= H ? (keepAll ? 1 : 0) : t[i * W + xx]; for (let y = 0; y < H; y++) { o[y * W + xx] = keepAll ? c === full : c > 0; const a = y + r + 1, b = y - r; c += (a >= H ? (keepAll ? 1 : 0) : t[a * W + xx]) - (b < 0 ? (keepAll ? 1 : 0) : t[b * W + xx]); } }
      return o; };
    const Cl = box(box(B, false), true); for (let j = 0; j < U.length; j++) if (Cl[j] && U[j] < .9) U[j] = .9; }
  // lấp lỗ thủng: vùng nền nhỏ bị vật bao quanh (không thông ra mép ảnh) và nhỏ hơn 2% vật → coi là vật
  { const n = W * H, out = new Uint8Array(n), st = []; let area = 0; for (let j = 0; j < n; j++) area += U[j] > .5;
    for (let j = 0; j < n; j++) { const y = (j / W) | 0, xx = j - y * W; if ((y === 0 || y === H - 1 || xx === 0 || xx === W - 1) && U[j] <= .5 && !out[j]) { out[j] = 1; st.push(j); } }
    while (st.length) { const j = st.pop(), y = (j / W) | 0, xx = j - y * W; for (const k of [xx > 0 ? j - 1 : -1, xx < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1]) if (k >= 0 && !out[k] && U[k] <= .5) { out[k] = 1; st.push(k); } }
    const seen = new Uint8Array(n); for (let j = 0; j < n; j++) if (U[j] <= .5 && !out[j] && !seen[j]) { const comp = [j]; seen[j] = 1; for (let q = 0; q < comp.length; q++) { const i = comp[q], y = (i / W) | 0, xx = i - y * W; for (const k of [xx > 0 ? i - 1 : -1, xx < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (k >= 0 && !seen[k] && !out[k] && U[k] <= .5) { seen[k] = 1; comp.push(k); } }
      if (comp.length < area * .02) for (const i of comp) U[i] = Math.max(U[i], .95); } }
  const out = document.createElement('canvas'); out.width = W; out.height = H; const og = out.getContext('2d'), id = og.createImageData(W, H), D = id.data;
  // đồ vật có mép rõ: làm "chắc" mặt nạ (chỗ AI hơi lưỡng lự trên chữ in / hoa văn bên trong vật → đặc hẳn), chỉ mép mới mềm
  for (let j = 0; j < U.length; j++) U[j] = Math.min(1, Math.max(0, (U[j] - .5) * 3 + .5));
  for (let j = 0; j < U.length; j++) { D[j * 4] = D[j * 4 + 1] = Math.round(U[j] * 255); D[j * 4 + 3] = 255; }
  og.putImageData(id, 0, 0); out.samKeep = keep.length; return out;
}

// Kiểm lại mặt nạ người (MODNet) bằng SAM: hỏi "mảng này thuộc vật nào". Vật nằm gọn trong vùng người (túi, mũ, áo) → giữ;
// vật trải rộng ra ngoài vùng người (tường, trời, cành cây) → là nền dính vào, bỏ. Trả về canvas mới, hoặc null nếu không có gì phải bỏ.
export async function pruneMatte(x, matte, faces) {
  const Q = 256, c = document.createElement('canvas'); c.width = c.height = Q; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(matte, 0, 0, Q, Q);
  const d = g.getImageData(0, 0, Q, Q).data, n = Q * Q, M = new Uint8Array(n); let area = 0; for (let j = 0; j < n; j++) area += M[j] = d[j * 4] > 90 ? 1 : 0; if (area < 60) return null;
  const comps = B => { const L = new Int32Array(n), out = []; for (let i = 0; i < n; i++) if (B[i] && !L[i]) { const q = [i]; L[i] = out.length + 1; for (let k = 0; k < q.length; k++) { const p = q[k], X = p % Q; for (const t of [X ? p - 1 : -1, X < Q - 1 ? p + 1 : -1, p - Q, p + Q]) if (t >= 0 && t < n && B[t] && !L[t]) { L[t] = out.length + 1; q.push(t); } } out.push(q); } return out; };
  // độ sâu trong vùng người → chọn điểm hỏi nằm giữa mảng, không hỏi ngay mép
  const dep = new Uint8Array(n); for (let k = 1, A = M; k < 7; k++) { const N1 = new Uint8Array(n); for (let y = 1; y < Q - 1; y++) for (let X = 1; X < Q - 1; X++) { const j = y * Q + X; if (A[j] && A[j - 1] && A[j + 1] && A[j - Q] && A[j + Q]) { N1[j] = 1; dep[j] = k; } } A = N1; }
  const T = Math.max(9, Math.sqrt(area / 45)), pts = [], at = j => [(j % Q + .5) / Q, ((j / Q | 0) + .5) / Q];
  const CM = comps(M); for (const q of CM) { const best = new Map(); for (const j of q) { const k = ((j % Q) / T | 0) + ',' + ((j / Q | 0) / T | 0), b = best.get(k); if (b === undefined || dep[j] > dep[b]) best.set(k, j); } for (const j of best.values()) if (dep[j] >= 2 || (q.length < area * .1 && best.size < 6)) pts.push(j); }
  const P = pts.slice(0, 90), R = await samMulti(x)(P.map(j => ({ pts: [[...at(j), 1]] }))), good = new Uint8Array(n), bad = new Uint8Array(n), add = new Uint8Array(n);
  for (let k = 0; k < P.length * 3; k++) { if (R.iou[k] < .75) continue; const m = R.masks.subarray(k * n, (k + 1) * n); let a = 0, b = 0; for (let j = 0; j < n; j++) if (m[j] > 0) { a++; b += M[j]; } if (a < 12) continue; const f = b / a, to = f > .8 ? good : f < .5 ? bad : null; if (to) for (let j = 0; j < n; j++) if (m[j] > 0 && M[j]) to[j] = 1; if (f > .8 && R.iou[k] > .85 && a > area * .01) { // chỗ mặt nạ thủng hoặc mờ dở nằm sâu trong vật; mờ quá 1/5 vật thì là voan, kính trong thật → để yên
      const so = []; for (let y = 2; y < Q - 2; y++) for (let X = 2; X < Q - 2; X++) { const j = y * Q + X; if (m[j] > 0 && d[j * 4] < 235 && (!M[j] || (m[j - 2] > 0 && m[j + 2] > 0 && m[j - 2 * Q] > 0 && m[j + 2 * Q] > 0)) && (M[j] || m[j] > 6)) so.push(j); }
      if (so.length < a * .2) for (const j of so) add[j] = 1; } }
  const B = new Uint8Array(n); for (let j = 0; j < n; j++) B[j] = bad[j] && !good[j] ? 1 : 0;
  for (const f of faces || []) { const a = f[10], b = f[152]; if (!a) continue; const cx = (a.x + b.x) / 2 * Q, cy = (a.y + b.y) / 2 * Q, r = Math.hypot(a.x - b.x, a.y - b.y) * Q * .55; for (let j = 0; j < n; j++) if (Math.hypot(j % Q - cx, (j / Q | 0) - cy) < r) B[j] = 0; } // mặt đã nhận ra thì không bao giờ bỏ
  const rm = new Uint8Array(n); let cut = 0; for (const q of comps(B)) { if (q.length < Math.max(8, area * .002)) continue; cut += q.length; for (const j of q) rm[j] = 1; }
  // phần còn thiếu của một vật gần như nằm trọn trong vùng người (lỗ thủng trên mũ, áo; quai túi) → bù vào. Bỏ các viền mảnh 1 điểm vì mép SAM thô hơn mép tóc
  const core = new Uint8Array(n), fill = new Uint8Array(n); let plus = 0; for (let y = 1; y < Q - 1; y++) for (let X = 1; X < Q - 1; X++) { const j = y * Q + X; if (add[j] && !bad[j] && add[j - 1] && add[j + 1] && add[j - Q] && add[j + Q]) core[j] = 1; }
  for (const q of comps(core)) if (q.length >= 3) for (const j of q) for (const t of [j, j - 1, j + 1, j - Q, j + Q]) if (!fill[t]) { fill[t] = 1; plus++; }
  if (cut > area * .5) { cut = 0; rm.fill(0); } if (plus > area * .3) { plus = 0; fill.fill(0); }
  x.pruned = { hoi: P.length, bo: cut / area, bu: plus / area }; if (!cut && !plus) return null;
  // nới vùng bỏ ra mép (chỉ lan vào chỗ không phải người chắc chắn), rồi phóng mượt lên cỡ mặt nạ
  for (let k = 0; k < 3; k++) { const o = rm.slice(); for (let y = 1; y < Q - 1; y++) for (let X = 1; X < Q - 1; X++) { const j = y * Q + X; if (!o[j] && !good[j] && (o[j - 1] || o[j + 1] || o[j - Q] || o[j + Q])) rm[j] = 1; } }
  const id = g.createImageData(Q, Q); for (let j = 0; j < n; j++) id.data[j * 4 + 3] = rm[j] ? 255 : 0; g.putImageData(id, 0, 0);
  const o = document.createElement('canvas'); o.width = matte.width; o.height = matte.height; const og = o.getContext('2d'); og.drawImage(matte, 0, 0); og.imageSmoothingQuality = 'high'; if (cut) og.drawImage(c, 0, 0, o.width, o.height);
  if (plus) { for (let j = 0; j < n; j++) { id.data[j * 4] = id.data[j * 4 + 1] = id.data[j * 4 + 2] = 255; id.data[j * 4 + 3] = fill[j] ? 255 : 0; } g.putImageData(id, 0, 0); og.drawImage(c, 0, 0, o.width, o.height); } return o;
}
