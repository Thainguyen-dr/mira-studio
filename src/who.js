// Mira Studio — nhận nhóm người (nữ / nam / trẻ em) để chỉnh làm đẹp theo nhóm. Chạy trên máy, không lưu và không gửi gì đi.
// AI gốc đoán trên một ô mặt; phần này làm cho nó đoán chắc hơn:
//   • xoay khuôn mặt cho đứng thẳng (đường trán → cằm) và cắt sát mặt, để tóc và người đứng cạnh không làm nhiễu
//   • lần nhìn đầu còn lưỡng lự thì nhìn thêm: soi gương và cắt rộng hơn, rồi gộp ý kiến theo trọng số
//   • vẫn không rõ thì trả về '' (chưa chắc), không đoán bừa
const Q = 224, VIEWS = [[1.3, 0, 2], [1.3, 1, 2], [1.6, 0, 1], [1.6, 1, 1]]; // [độ rộng khung so với mặt, soi gương, trọng số]
const MINPX = 44, SURE = .6, KID = -.22; // mặt nhỏ hơn thì không đoán; ngưỡng chắc chắn nam / nữ; ngưỡng trẻ em (đo trên 740 khuôn mặt: bắt được 50/53 em, nhầm 2 thanh niên)
const lg = p => { p = Math.min(1 - 1e-4, Math.max(1e-4, p)); return Math.log(p / (1 - p)); };
const score = r => [lg(r[0]), Math.log(r[1] + r[2] + 1e-4) - Math.log(r[4] + r[5] + r[6] + r[7] + r[8] + r[9] + 1e-4)]; // [nghiêng về nam, nghiêng về trẻ em (dưới 10) so với người lớn (từ 20)]
export function decide(list) { // list: [[kết quả AI, trọng số]]
  let z = 0, a = 0, s = 0; for (const [r, w] of list) { const [p, q] = score(r); z += p * w; a += q * w; s += w; } z /= s; a /= s;
  return { g: a > KID ? 'k' : Math.abs(z) < SURE ? '' : z > 0 ? 'm' : 'f', z, a };
}
const clear = r => { const [z, a] = score(r); return Math.abs(z) > 2.2 && (a < -1.5 || a > .9); };
function frame(f, W, H) {
  const P = f.map(p => [p.x * W, p.y * H]), t = Math.atan2(P[152][1] - P[10][1], P[152][0] - P[10][0]) - Math.PI / 2, c = Math.cos(t), s = Math.sin(t);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of P) { const x = p[0] * c + p[1] * s, y = -p[0] * s + p[1] * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const u = (x0 + x1) / 2, v = (y0 + y1) / 2; return { cx: u * c - v * s, cy: u * s + v * c, d: Math.max(x1 - x0, y1 - y0), t };
}
// img: ImageData; faces: điểm mốc 0..1; ask(rgba, n) → kết quả AI cho n ô → [{ g: 'f' | 'm' | 'k' | '', z, a }]
// mặt ở vùng lưng chừng giữa trẻ em và người lớn: app hỏi người dùng thay vì tự quyết
export const maybeKid = q => !!q && !q.weak && q.g !== 'k' && q.a > -.65;
export async function whoFaces(img, faces, ask) {
  const W = img.width, H = img.height, F = faces.map(f => frame(f, W, H)), out = faces.map(() => ({ g: '' })), src = [], c = new OffscreenCanvas(Q, Q), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  const cut = async (i, [k, mir]) => { const b = F[i];
    if (!src[i]) { const r = b.d * 1.6 * .72 + 4, x = Math.max(0, Math.floor(b.cx - r)), y = Math.max(0, Math.floor(b.cy - r)), w = Math.min(W, Math.ceil(b.cx + r)) - x, h = Math.min(H, Math.ceil(b.cy + r)) - y; src[i] = { x, y, b: await createImageBitmap(img, x, y, Math.max(1, w), Math.max(1, h)) }; }
    const z = Q / (b.d * k); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#7f7f7f'; g.fillRect(0, 0, Q, Q); if (mir) g.setTransform(-1, 0, 0, 1, Q, 0);
    g.translate(Q / 2, Q / 2); g.scale(z, z); g.rotate(-b.t); g.translate(-b.cx, -b.cy); g.drawImage(src[i].b, src[i].x, src[i].y); return g.getImageData(0, 0, Q, Q).data; };
  const run = async J => { const R = []; for (let k = 0; k < J.length; k += 16) { const L = J.slice(k, k + 16), buf = new Uint8Array(L.length * Q * Q * 4); for (let j = 0; j < L.length; j++) buf.set(await cut(...L[j]), j * Q * Q * 4); R.push(...await ask(buf, L.length)); } return R; };
  try {
    const I = faces.map((_, i) => i).filter(i => F[i].d >= MINPX && F[i].d < 4 * Math.max(W, H)), R1 = await run(I.map(i => [i, VIEWS[0]])), more = [];
    I.forEach((i, j) => { if (clear(R1[j])) out[i] = decide([[R1[j], 1]]); else more.push([i, R1[j]]); });
    const R2 = await run(more.flatMap(([i]) => VIEWS.slice(1).map(v => [i, v])));
    more.forEach(([i, r], j) => { out[i] = { ...decide([[r, VIEWS[0][2]], ...VIEWS.slice(1).map((v, k) => [R2[j * 3 + k], v[2]])]), n: 4 }; });
    faces.forEach((f, i) => { if (f.weak) out[i] = { ...out[i], g: '', weak: 1 }; }); // mốc mặt không chắc (nhìn nghiêng hẳn, bị che): chỉ làm da
  } finally { for (const s of src) s?.b.close(); }
  return out;
}
