// Mira Studio — "Generative Fill" tự phát triển: tổng hợp kết cấu kiểu Content-Aware Fill (PatchMatch nhiều tầng).
// Ý tưởng (Wexler et al. 2007, Barnes et al. 2009): vùng cần lấp được "dệt" lại từ các mảng 7×7 thật trong ảnh.
//  1) Dựng tháp ảnh nhiều tầng (thu nhỏ một nửa mỗi tầng) cho tới khi vùng lấp còn nhỏ.
//  2) Ở mỗi tầng: với mỗi mảng chạm vào vùng lấp, tìm mảng giống nhất ở vùng ảnh thật (PatchMatch: lan truyền + tìm ngẫu nhiên).
//  3) "Bỏ phiếu": mỗi điểm trong vùng lấp = trung bình có trọng số của các mảng tìm được phủ lên nó. Lặp vài lần cho hội tụ.
//  4) Phóng lên tầng mịn hơn, dùng kết quả làm điểm xuất phát. Tầng cuối ở đúng độ phân giải gốc → chi tiết thật, nét.
// Có thể nhận ảnh khởi đầu (vd. kết quả LaMa) để giữ bố cục mà AI đã dựng.
const PR = 3; // bán kính mảng (mảng 7×7)

function down(img, w, h, mask) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = new Float32Array(W * H * 3), m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, n = 0, hole = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const X = Math.min(w - 1, x * 2 + dx), Y = Math.min(h - 1, y * 2 + dy), k = Y * w + X; if (mask[k]) hole = 1; r += img[k * 3]; g += img[k * 3 + 1]; b += img[k * 3 + 2]; n++; }
    const j = y * W + x; o[j * 3] = r / n; o[j * 3 + 1] = g / n; o[j * 3 + 2] = b / n; m[j] = hole;
  }
  return { img: o, w: W, h: H, mask: m };
}
function dilate(mask, w, h, r) {
  const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) for (let dy = -r; dy <= r; dy++) { const Y = y + dy; if (Y < 0 || Y >= h) continue; for (let dx = -r; dx <= r; dx++) { const X = x + dx; if (X >= 0 && X < w) o[Y * w + X] = 1; } }
  return o;
}
// lấp tạm bằng màu xung quanh (đẩy - kéo qua tháp) cho tầng thô nhất khi không có ảnh khởi đầu
function pushPull(L) {
  const { img, w, h, mask } = L, n = w * h;
  if (n <= 4 || !mask.some(v => v)) return;
  const D = down(img, w, h, mask), sub = { img: D.img, w: D.w, h: D.h, mask: new Uint8Array(D.w * D.h) };
  for (let y = 0; y < D.h; y++) for (let x = 0; x < D.w; x++) { let all = 1; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const X = Math.min(w - 1, x * 2 + dx), Y = Math.min(h - 1, y * 2 + dy); if (!mask[Y * w + X]) all = 0; } sub.mask[y * D.w + x] = all; }
  // giá trị của ô nhỏ chỉ tính trên điểm biết rõ
  for (let y = 0; y < D.h; y++) for (let x = 0; x < D.w; x++) { let r = 0, g = 0, b = 0, c = 0; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const X = Math.min(w - 1, x * 2 + dx), Y = Math.min(h - 1, y * 2 + dy), k = Y * w + X; if (!mask[k]) { r += img[k * 3]; g += img[k * 3 + 1]; b += img[k * 3 + 2]; c++; } } if (c) { const j = y * D.w + x; sub.img[j * 3] = r / c; sub.img[j * 3 + 1] = g / c; sub.img[j * 3 + 2] = b / c; } }
  pushPull(sub);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; if (!mask[k]) continue; const j = Math.min(D.h - 1, y >> 1) * D.w + Math.min(D.w - 1, x >> 1); img[k * 3] = sub.img[j * 3]; img[k * 3 + 1] = sub.img[j * 3 + 1]; img[k * 3 + 2] = sub.img[j * 3 + 2]; }
}

function solveLevel(L, nnf, iters, em, sharpLast) {
  const { img, w, h, mask } = L, n = w * h;
  const valid = new Uint8Array(n), bad = dilate(mask, w, h, PR), srcList = [];
  for (let y = PR; y < h - PR; y++) for (let x = PR; x < w - PR; x++) { const k = y * w + x; if (!bad[k]) { valid[k] = 1; srcList.push(k); } }
  if (!srcList.length) return nnf;
  const tgt = dilate(mask, w, h, PR), T = [];
  for (let k = 0; k < n; k++) if (tgt[k]) T.push(k);
  const NN = nnf || new Int32Array(n).fill(-1), Dst = new Float32Array(n).fill(Infinity);
  const dist = (t, s, best) => {
    const tx = t % w, ty = (t / w) | 0, sx = s % w, sy = (s / w) | 0; let d = 0, c = 0;
    for (let dy = -PR; dy <= PR; dy++) { const Ty = ty + dy; if (Ty < 0 || Ty >= h) continue; const Sy = sy + dy;
      for (let dx = -PR; dx <= PR; dx++) { const Tx = tx + dx; if (Tx < 0 || Tx >= w) continue; const a = (Ty * w + Tx) * 3, b = (Sy * w + sx + dx) * 3, e0 = img[a] - img[b], e1 = img[a + 1] - img[b + 1], e2 = img[a + 2] - img[b + 2]; d += e0 * e0 + e1 * e1 + e2 * e2; c++; if (d > best * c / 49 * 1.6 && c > 12) return Infinity; } }
    return c ? d / c * 49 : Infinity;
  };
  const rnd = () => srcList[(Math.random() * srcList.length) | 0];
  for (let e = 0; e < em; e++) {
    for (const t of T) { if (NN[t] < 0 || !valid[NN[t]]) NN[t] = rnd(); Dst[t] = dist(t, NN[t], Infinity); }
    for (let it = 0; it < iters; it++) {
      const fwd = it % 2 === 0, st = fwd ? 1 : -1;
      for (let q = fwd ? 0 : T.length - 1; fwd ? q < T.length : q >= 0; q += st) {
        const t = T[q], tx = t % w, ty = (t / w) | 0;
        // lan truyền từ hàng xóm đã xét
        // hàng xóm trái/phải: mảng nguồn dời 1 cột; hàng xóm trên/dưới: dời 1 hàng
        for (const [nx, ny, ox, oy] of [[tx - st, ty, st, 0], [tx, ty - st, 0, st]]) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const nb = NN[ny * w + nx]; if (nb < 0) continue;
          const cx = (nb % w) + ox, cy = ((nb / w) | 0) + oy; if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
          const cand = cy * w + cx; if (valid[cand] && cand !== NN[t]) { const d = dist(t, cand, Dst[t]); if (d < Dst[t]) { Dst[t] = d; NN[t] = cand; } }
        }
        // tìm ngẫu nhiên quanh kết quả hiện tại, bán kính giảm dần
        const bx = NN[t] % w, by = (NN[t] / w) | 0;
        for (let R = Math.max(w, h); R >= 1; R >>= 1) {
          const cx = bx + ((Math.random() * 2 - 1) * R | 0), cy = by + ((Math.random() * 2 - 1) * R | 0);
          if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue; const cand = cy * w + cx; if (!valid[cand]) continue;
          const d = dist(t, cand, Dst[t]); if (d < Dst[t]) { Dst[t] = d; NN[t] = cand; }
        }
      }
    }
    // bỏ phiếu: trọng số theo độ giống (mảng giống hơn có tiếng nói lớn hơn)
    const sorted = T.map(t => Dst[t]).filter(Number.isFinite).sort((a, b) => a - b), sig = (sorted[(sorted.length * .75) | 0] || 1) + 1;
    const acc = new Float32Array(n * 3), wsum = new Float32Array(n);
    for (const t of T) {
      const s = NN[t], wt = Math.exp(-Dst[t] / (2 * sig)), tx = t % w, ty = (t / w) | 0, sx = s % w, sy = (s / w) | 0;
      for (let dy = -PR; dy <= PR; dy++) { const Ty = ty + dy; if (Ty < 0 || Ty >= h) continue; for (let dx = -PR; dx <= PR; dx++) { const Tx = tx + dx; if (Tx < 0 || Tx >= w) continue; const p = Ty * w + Tx; if (!mask[p]) continue; const sp = ((sy + dy) * w + sx + dx) * 3; acc[p * 3] += img[sp] * wt; acc[p * 3 + 1] += img[sp + 1] * wt; acc[p * 3 + 2] += img[sp + 2] * wt; wsum[p] += wt; } }
    }
    if (sharpLast && e === em - 1) {
      // bước chốt ở tầng gốc: mỗi điểm lấy đúng điểm ảnh tâm của mảng giống nhất → giữ chi tiết sắc, không bị nhòa do lấy trung bình
      const snap = new Float32Array(img);
      for (const t of T) if (mask[t] && NN[t] >= 0) { const s = NN[t]; snap[t * 3] = img[s * 3]; snap[t * 3 + 1] = img[s * 3 + 1]; snap[t * 3 + 2] = img[s * 3 + 2]; }
      // trộn nhẹ với kết quả bỏ phiếu để đường nối giữa các mảng không bị gợn
      for (let p = 0; p < n; p++) if (mask[p]) { const k = wsum[p] > 0 ? .3 : 0; for (let c = 0; c < 3; c++) img[p * 3 + c] = snap[p * 3 + c] * (1 - k) + (k ? acc[p * 3 + c] / wsum[p] : 0) * k; }
    } else for (let p = 0; p < n; p++) if (mask[p] && wsum[p] > 0) { img[p * 3] = acc[p * 3] / wsum[p]; img[p * 3 + 1] = acc[p * 3 + 1] / wsum[p]; img[p * 3 + 2] = acc[p * 3 + 2] / wsum[p]; }
  }
  return NN;
}

function fill(rgba, w, h, holeMask, init, quality) {
  // tầng 0 = độ phân giải gốc
  const img = new Float32Array(w * h * 3), src = init || rgba;
  for (let k = 0; k < w * h; k++) { const a = holeMask[k] ? src : rgba; img[k * 3] = a[k * 4]; img[k * 3 + 1] = a[k * 4 + 1]; img[k * 3 + 2] = a[k * 4 + 2]; }
  const levels = [{ img, w, h, mask: holeMask }];
  let holeN = holeMask.reduce((a, v) => a + v, 0);
  while (levels.at(-1).w > 48 && levels.at(-1).h > 48 && holeN > 600) { const L = levels.at(-1), D = down(L.img, L.w, L.h, L.mask); levels.push(D); holeN = D.mask.reduce((a, v) => a + v, 0); }
  const top = levels.at(-1); if (!init) pushPull(top);
  let nnf = null;
  for (let li = levels.length - 1; li >= 0; li--) {
    const L = levels[li], coarse = li === levels.length - 1;
    if (!coarse) { // phóng kết quả tầng thô lên làm điểm xuất phát (nếu không có ảnh khởi đầu thì lấy từ tầng thô)
      const C = levels[li + 1];
      if (!init || li > 0) for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const k = y * L.w + x; if (!L.mask[k]) continue; const j = Math.min(C.h - 1, y >> 1) * C.w + Math.min(C.w - 1, x >> 1); L.img[k * 3] = C.img[j * 3]; L.img[k * 3 + 1] = C.img[j * 3 + 1]; L.img[k * 3 + 2] = C.img[j * 3 + 2]; }
      const up = new Int32Array(L.w * L.h).fill(-1);
      if (nnf) for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const j = Math.min(C.h - 1, y >> 1) * C.w + Math.min(C.w - 1, x >> 1), s = nnf[j]; if (s < 0) continue; const sx = Math.min(L.w - 1, (s % C.w) * 2 + (x & 1)), sy = Math.min(L.h - 1, ((s / C.w) | 0) * 2 + (y & 1)); up[y * L.w + x] = sy * L.w + sx; }
      nnf = up;
    }
    const fine = li === 0;
    nnf = solveLevel(L, nnf, fine ? 3 : 5, fine ? (quality > 1 ? 3 : 2) : (coarse ? 10 : 5), fine);
    self.postMessage({ progress: 1 - li / levels.length });
  }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let k = 0; k < w * h; k++) { out[k * 4] = img[k * 3]; out[k * 4 + 1] = img[k * 3 + 1]; out[k * 4 + 2] = img[k * 3 + 2]; out[k * 4 + 3] = 255; }
  return out;
}

// Đắp CHI TIẾT THẬT lên vùng AI đã vẽ: AI tạo sinh dựng đúng bố cục & màu nhưng ở độ phân giải thấp nên mờ, lem.
// Tách ảnh thành 2 tầng: mảng màu (mờ) + chi tiết (hạt, gân, mép sắc). Với mỗi chỗ trong vùng vẽ, tìm chỗ ẢNH THẬT
// có mảng màu giống nhất (PatchMatch ở nửa độ phân giải cho nhanh), rồi lấy tầng chi tiết thật ở đó đắp lên mảng màu của AI.
function blur3(a, w, h, sg) {
  const r = Math.max(1, Math.round(Math.sqrt(12 * sg * sg / 3 + 1) / 2 - .5)), o = new Float32Array(a.length), t = new Float32Array(w * h), c1 = new Float32Array(w * h);
  for (let c = 0; c < 3; c++) {
    for (let k = 0; k < w * h; k++) c1[k] = a[k * 3 + c];
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) { const q = y * w; let s = 0; for (let i = -r; i <= r; i++) s += c1[q + Math.min(w - 1, Math.max(0, i))]; for (let x = 0; x < w; x++) { t[q + x] = s / (2 * r + 1); s += c1[q + Math.min(w - 1, x + r + 1)] - c1[q + Math.max(0, x - r)]; } }
      for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += t[Math.min(h - 1, Math.max(0, i)) * w + x]; for (let y = 0; y < h; y++) { c1[y * w + x] = s / (2 * r + 1); s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
    }
    for (let k = 0; k < w * h; k++) o[k * 3 + c] = c1[k];
  }
  return o;
}
function detail(rgba, guide, w, h, hole, sig = 2.5) {
  const n = w * h, O = new Float32Array(n * 3), G = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) { O[k * 3 + c] = rgba[k * 4 + c]; G[k * 3 + c] = hole[k] ? guide[k * 4 + c] : rgba[k * 4 + c]; }
  const LO = blur3(O, w, h, sig), LG = blur3(G, w, h, sig);
  // nửa độ phân giải: ảnh mảng màu (vùng vẽ lấy theo AI), mặt nạ nới rộng để không lấy nhầm chi tiết của chính vật đã xóa
  const W = w >> 1, H = h >> 1, F = new Float32Array(W * H * 3), m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = y * W + x; let hv = 0; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const k = (y * 2 + dy) * w + x * 2 + dx; if (hole[k]) hv = 1; for (let c = 0; c < 3; c++) F[j * 3 + c] += .25 * (hole[k] ? LG : LO)[k * 3 + c]; } m[j] = hv; }
  const mm = dilate(m, W, H, 3), nnf = solveLevel({ img: F, w: W, h: H, mask: mm }, null, 4, 2, false);
  self.postMessage({ progress: .9 });
  const out = new Uint8ClampedArray(n * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; out[k * 4 + 3] = 255;
    if (!hole[k]) { for (let c = 0; c < 3; c++) out[k * 4 + c] = rgba[k * 4 + c]; continue; }
    const j = Math.min(H - 1, y >> 1) * W + Math.min(W - 1, x >> 1), s = nnf[j];
    if (s < 0) { for (let c = 0; c < 3; c++) out[k * 4 + c] = G[k * 3 + c]; continue; }
    const sx = Math.min(w - 1, (s % W) * 2 + (x & 1)), sy = Math.min(h - 1, ((s / W) | 0) * 2 + (y & 1)), q = sy * w + sx;
    for (let c = 0; c < 3; c++) out[k * 4 + c] = LG[k * 3 + c] + (O[q * 3 + c] - LO[q * 3 + c]);
  }
  return out;
}

// VÂN THẬT cỡ lớn: chỗ bề mặt phẳng (mái, tường, đất, cỏ) AI hay vẽ mịn trơn. Lấy nguyên mảng vân lớn từ ảnh thật cùng màu,
// cùng độ gồ ghề, ghép mép mềm lên. Chỗ có mép / gân rõ thì giữ nét AI đã vẽ để không lệch cấu trúc.
const QT = 650, GM = 1.8, DW = 12, FT = 2; // ngưỡng khớp · độ dốc tối đa của mảng nguồn · ưu tiên nguồn gần · ngưỡng "phẳng"
function quilt(rgba, base, w, h, hole, sig = 10, B = 72) {
  const n = w * h, O = new Float32Array(n * 3), G = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) { O[k * 3 + c] = rgba[k * 4 + c]; G[k * 3 + c] = base[k * 4 + c]; }
  const LO = blur3(O, w, h, sig), LG = blur3(G, w, h, sig), lum = (a, k) => a[k * 3] * .3 + a[k * 3 + 1] * .59 + a[k * 3 + 2] * .11;
  const Q = 8, W = Math.floor(w / Q), H = Math.floor(h / Q), grad = (L, x, y) => { const X = Math.min(w - 5, Math.max(4, x)), Y = Math.min(h - 5, Math.max(4, y)); return Math.hypot(lum(L, Y * w + X + 4) - lum(L, Y * w + X - 4), lum(L, (Y + 4) * w + X) - lum(L, (Y - 4) * w + X)) / 8; };
  // tán lá / cỏ: nét dày đặc khắp nơi, không có mép riêng để giữ → được lấy cả mảng lá thật đắp lên
  const leaf = (L, k) => L[k * 3 + 1] > L[k * 3] * 1.04 + 1 && L[k * 3 + 1] > L[k * 3 + 2] * 1.25 + 4;
  const at = (cx, cy) => Math.min(h - 1, cy * Q + 4) * w + Math.min(w - 1, cx * Q + 4);
  // ô nguồn dùng được: cách xa vùng xóa (kẻo dính viền vật cũ)
  const bad = new Int32Array((W + 1) * (H + 1)), gS = new Float32Array(W * H), hs = new Float32Array(W * H), hd = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let b = 0; for (let j = 0; j < Q; j += 2) for (let i = 0; i < Q; i += 2) if (hole[(y * Q + j) * w + x * Q + i]) b = 1; hd[y * W + x] = b; gS[y * W + x] = grad(LO, x * Q + 4, y * Q + 4); let e = 0; for (let j = 0; j < Q; j += 2) for (let i = 0; i < Q; i += 2) { const k = (y * Q + j) * w + x * Q + i; e += Math.abs(lum(O, k) - lum(LO, k)); } hs[y * W + x] = e / 16; }
  const hd2 = dilate(hd, W, H, 1); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) bad[(y + 1) * (W + 1) + x + 1] = hd2[y * W + x] + bad[y * (W + 1) + x + 1] + bad[(y + 1) * (W + 1) + x] - bad[y * (W + 1) + x];
  const b = Math.round(B / Q), src = [], gr = new Float32Array(W * H), lv = new Uint8Array(W * H); for (let y = 0; y + b < H; y++) for (let x = 0; x + b < W; x++) if (!(bad[(y + b) * (W + 1) + x + b] - bad[y * (W + 1) + x + b] - bad[(y + b) * (W + 1) + x] + bad[y * (W + 1) + x])) {
    // chỉ nhận mảng "bề mặt đều": không có mép lớn, hạt rải đều (không dính dây, cành, mép vật)
    let gm = 0, hm = 0, sm = 0, sc = 0, lf = 0; for (let j = 0; j < b; j++) for (let i = 0; i < b; i++) { const q = (y + j) * W + x + i; gm += gS[q] > GM; hm = Math.max(hm, hs[q]); sm += hs[q]; const k = at(x + i, y + j) * 3, cc = Math.abs(O[k] - LO[k] - O[k + 2] + LO[k + 2]); sc = Math.max(sc, cc); lf += leaf(LO, k / 3); }
    if (lf > b * b * .85 && sm > b * b * 4.5 && hm < (sm / (b * b)) * 3.2) { src.push(y * W + x); gr[y * W + x] = 1; lv[y * W + x] = 1; continue; }
    if (gm <= b * b * .04 && hm < (sm / (b * b)) * 2.6 + 1 && sc < 40) { // chỉ bề mặt NHIỀU HẠT (mái ngói, sỏi, đất, cỏ) mới cần vân thật; tường / gỗ mịn thì nét AI đã đẹp, chép vào chỉ thêm cành cây, vết lạ
      const mh = sm / (b * b), k = at(x + (b >> 1), y + (b >> 1)), gq = Math.min(1, Math.max(0, (mh - 4.2) / 1.8)); if (mh < .11 * (lum(LO, k) + 10)) { src.push(y * W + x); gr[y * W + x] = gq; } } }
  const out = new Uint8ClampedArray(base); if (src.length < 20) return out;
  const acc = new Float32Array(n * 3), ws = new Float32Array(n), w2 = new Float32Array(n), qa = new Float32Array(n), step = b - 3, used = new Map(), S = [0, (b - 1) / 3 | 0, ((b - 1) * 2 / 3) | 0, b - 1];
  for (let by = -1; by < H; by += step) for (let bx = -1; bx < W; bx += step) {
    let any = 0; for (let y = Math.max(0, by); y < Math.min(H, by + b + 1); y++) for (let x = Math.max(0, bx); x < Math.min(W, bx + b + 1); x++) any |= hd[y * W + x]; if (!any) continue;
    const P = []; for (const j of S) for (const i of S) { const X = Math.min(W - 1, Math.max(0, bx + i)), Y = Math.min(H - 1, Math.max(0, by + j)); if (!hd[Y * W + X]) continue; P.push([i, j, at(X, Y) * 3, grad(LG, X * Q + 4, Y * Q + 4)]); } if (!P.length) continue;
    let tl = 0; for (const p of P) tl += leaf(LG, p[2] / 3); const isL = tl > P.length * .6 ? 1 : 0;
    let bs = -1, bd = 1e18; for (const s of src) { if (lv[s] !== isL) continue; const sx = s % W, sy = (s / W) | 0; let d = (used.get(s) || 0) * 120 + (Math.hypot(sx - bx, sy - by) * Q / 100) * DW;
      for (const [i, j, k, g] of P) { const q = at(sx + i, sy + j) * 3, e0 = LG[k] - LO[q], e1 = LG[k + 1] - LO[q + 1], e2 = LG[k + 2] - LO[q + 2], dg = gS[(sy + j) * W + sx + i] - g; d += (e0 * e0 + e1 * e1 + e2 * e2 + 4 * ((e0 - e1) ** 2 + (e2 - e1) ** 2) + (dg > 0 && !isL ? 300 * dg * dg : 0)) / P.length; if (d > bd) break; } if (d < bd) { bd = d; bs = s; } }
    if (bs < 0) continue; const sx = bs % W, sy = (bs / W) | 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) used.set(bs + j * W + i, (used.get(bs + j * W + i) || 0) + 1);
    const T = isL ? QT * 4 : QT, q = Math.min(1, Math.max(0, (T - bd) / (T * .7))) * gr[bs], bw = b * Q, ov = 3 * Q; if (!q) continue;
    for (let j = 0; j < bw; j++) { const y = by * Q + j; if (y < 0 || y >= h) continue; const wy = Math.min(1, (j + .5) / ov, (bw - j - .5) / ov); for (let i = 0; i < bw; i++) { const x = bx * Q + i; if (x < 0 || x >= w) continue; const k = y * w + x; if (!hole[k]) continue; const sk = (sy * Q + j) * w + sx * Q + i, wt = wy * Math.min(1, (i + .5) / ov, (bw - i - .5) / ov); for (let c = 0; c < 3; c++) acc[k * 3 + c] += wt * (O[sk * 3 + c] - LO[sk * 3 + c]); ws[k] += wt; w2[k] += wt * wt; qa[k] += wt * q; } }
  }
  // mức "phẳng" của chỗ cần đắp: phẳng → vân thật, có mép rõ → giữ nét AI
  const fl = new Float32Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let g = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) g = Math.max(g, grad(LG, (x + i) * Q + 4, (y + j) * Q + 4)); fl[(y * W + x) * 3] = leaf(LG, at(x, y)) ? 1 : Math.min(1, Math.max(0, (FT - g) / 1)); } const fb = blur3(fl, W, H, 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; if (!hole[k] || !ws[k]) continue; const fx = Math.min(W - 1.001, Math.max(0, (x + .5) / Q - .5)), fy = Math.min(H - 1.001, Math.max(0, (y + .5) / Q - .5)), x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, F = (a, b) => fb[(b * W + a) * 3];
    const f = ((F(x0, y0) * (1 - tx) + F(x0 + 1, y0) * tx) * (1 - ty) + (F(x0, y0 + 1) * (1 - tx) + F(x0 + 1, y0 + 1) * tx) * ty) * Math.min(1, qa[k]), nz = 1 / Math.sqrt(w2[k]);
    for (let c = 0; c < 3; c++) out[k * 4 + c] = LG[k * 3 + c] + (G[k * 3 + c] - LG[k * 3 + c]) * (1 - f) + acc[k * 3 + c] * nz * f; }
  return out;
}

self.onmessage = ({ data: m }) => {
  try {
    if (m.guide) { const t0 = performance.now(), src = new Uint8ClampedArray(m.rgba), hole = new Uint8Array(m.mask), g = new Uint8ClampedArray(m.guide), out = m.quilt ? quilt(src, g, m.w, m.h, hole) : detail(src, g, m.w, m.h, hole, m.sig || 2.5); self.postMessage({ id: m.id, ok: true, rgba: out.buffer, ms: performance.now() - t0 }, [out.buffer]); return; }
    const t0 = performance.now(), out = fill(new Uint8ClampedArray(m.rgba), m.w, m.h, new Uint8Array(m.mask), m.init ? new Uint8ClampedArray(m.init) : null, m.quality || 1);
    self.postMessage({ id: m.id, ok: true, rgba: out.buffer, ms: performance.now() - t0 }, [out.buffer]);
  } catch (err) { self.postMessage({ id: m.id, ok: false, error: String(err?.message || err) }); }
};
