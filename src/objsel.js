// Mira Studio — chọn vật thể: đọc trước mọi vật trong ảnh thành một danh sách có cấp bậc (mảnh → cả vật),
// nhờ vậy rê chuột / bấm / quét ra kết quả ngay, và mặc định luôn lấy CẢ VẬT (cả người, không phải mỗi cái áo).
// Mọi phép tính ở lưới 256×256; ask(qs) = hỏi AI nhiều câu một lượt → { masks: Int8 (logit × 12), iou }.
export const G = 256, NP = G * G, NW = NP / 32;
export const CFG = { nx: 10, ny: 6, dup: .86, bigA: .5, vote: .42, stab: .72, iouMin: .3, boxes: 48, bgPen: .6, fit: 3, cover: .6, minHit: 2.5, fit1: 0, top: .4, xa: .3, xw: 1.2, agree: .84 };
const pop = v => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
export const count = b => { let n = 0; for (let i = 0; i < NW; i++) n += pop(b[i]); return n; };
export const inter = (a, b) => { let n = 0; for (let i = 0; i < NW; i++) n += pop(a[i] & b[i]); return n; };
export const has = (b, x, y) => { const i = Math.min(G - 1, Math.max(0, (y * G) | 0)) * G + Math.min(G - 1, Math.max(0, (x * G) | 0)); return (b[i >>> 5] >>> (i & 31)) & 1; };
const iouOf = (a, b) => { const n = inter(a.bits, b.bits); return n / (a.area + b.area - n || 1); };

// một mặt nạ → vật ứng viên: bỏ mảnh vụn rời xa phần chính, đo độ chắc và số cạnh ảnh bị chạm
export function cand(L, iou, src) {
  const lab = new Int32Array(NP), Q = new Int32Array(NP), sz = [0]; let n = 0, hi = 0, lo = 0;
  for (let i = 0; i < NP; i++) { if (L[i] > 12) hi++; if (L[i] > -12) lo++; }
  for (let s = 0; s < NP; s++) if (L[s] > 0 && !lab[s]) { let a = 0, b = 0; const id = ++n; lab[s] = id; Q[b++] = s; while (a < b) { const i = Q[a++], x = i & 255; if (x && L[i - 1] > 0 && !lab[i - 1]) { lab[i - 1] = id; Q[b++] = i - 1; } if (x < 255 && L[i + 1] > 0 && !lab[i + 1]) { lab[i + 1] = id; Q[b++] = i + 1; } if (i >= G && L[i - G] > 0 && !lab[i - G]) { lab[i - G] = id; Q[b++] = i - G; } if (i < NP - G && L[i + G] > 0 && !lab[i + G]) { lab[i + G] = id; Q[b++] = i + G; } } sz.push(b); }
  if (!n) return null; const mx = Math.max(...sz), bits = new Uint32Array(NW), e = [0, 0, 0, 0]; let area = 0, x0 = G, y0 = G, x1 = -1, y1 = -1; const T = Math.max(3, mx * .03);
  for (let i = 0; i < NP; i++) if (lab[i] && sz[lab[i]] >= T) { bits[i >>> 5] |= 1 << (i & 31); area++; const x = i & 255, y = i >>> 8; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (!x) e[0]++; if (x === 255) e[1]++; if (!y) e[2]++; if (y === 255) e[3]++; }
  return { L, bits, area, iou, stab: hi / Math.max(1, lo), main: mx / Math.max(1, area), box: [x0 / G, y0 / G, (x1 + 1) / G, (y1 + 1) / G], edges: e, sides: e.filter(v => v > G * .06).length, votes: 1, src };
}
const isBg = c => c.area > NP * CFG.bigA || c.sides >= 3 || (c.sides >= 2 && c.edges[2] > G * .35 && c.area > NP * .12) || c.edges[2] > G * .6;

// đọc cả ảnh: hỏi một lưới điểm, mỗi điểm AI trả 3 cấp; gộp mặt nạ trùng nhau và đếm "phiếu"
export function newMap() { const { nx, ny } = CFG, pts = [], n = nx * ny; for (let k = 0; k < n; k++) { const i = (k * 37) % n; pts.push([(i % nx + .5) / nx, (((i / nx) | 0) + .5) / ny]); } return { pts, got: new Set(), list: [], ready: false }; } // hỏi rải rác khắp ảnh trước, để chỗ nào cũng sớm có kết quả
export async function buildMap(ask, onPart, map = newMap()) {
  const n = CFG.nx * CFG.ny; // dừng giữa chừng được: gọi lại thì đọc tiếp từ chỗ cũ (map.at)
  for (let s = map.at || 0; s < n; s += 6, map.at = s) { const part = map.pts.slice(s, Math.min(n, s + 6)), r = await ask(part.map(p => ({ pts: [[p[0], p[1], 1]] }))); part.forEach((p, q) => addAnswer(map, r, q, s + q)); rate(map); await onPart?.(); }
  await boxPass(map, ask, onPart); map.ready = true; return map;
}
// tự kiểm chéo: hỏi lại bằng khung quanh từng ứng viên. Vật thật thì AI trả lời y như cũ và rất chắc; mảng ghép nhầm thì không.
async function boxPass(map, ask, onPart) {
  const todo = map.list.filter(c => !c.bg && c.area > 60 && c.stab > .5 && c.main > .6 && c.bi === undefined).sort((a, b) => b.area - a.area).slice(0, CFG.boxes);
  for (let s = 0; s < todo.length; s += 6) { const part = todo.slice(s, s + 6), r = await ask(part.map(c => ({ box: grow(c.box, .01) }))); part.forEach((c, q) => boxed(map, c, r, q)); await onPart?.(); }
  rate(map);
}
export const grow = (b, k) => { const px = (b[2] - b[0]) * k, py = (b[3] - b[1]) * k; return [Math.max(0, b[0] - px), Math.max(0, b[1] - py), Math.min(1, b[2] + px), Math.min(1, b[3] + py)].map(v => +v.toFixed(4)); };
function boxed(map, c, r, q) {
  let b = 0; for (let k = 1; k < 3; k++) if (r.iou[q * 3 + k] > r.iou[q * 3 + b]) b = k; const o = (q * 3 + b) * NP, m = cand(r.masks.slice(o, o + NP), r.iou[q * 3 + b], 'box');
  if (!m) { c.bi = 0; c.self = 0; return; } c.self = iouOf(m, c); c.bi = m.iou;
  if (c.self > CFG.dup) { if (m.iou * m.stab > c.iou * c.stab) { const { by, bi, self } = c; Object.assign(c, m, { by, bi, self }); } return; }
  const d = map.list.find(e => iouOf(e, m) > CFG.dup); if (d) { if (!(d.bi >= m.iou)) { d.bi = m.iou; d.self = Math.max(d.self || 0, iouOf(d, m)); } return; }
  m.by = new Set(); m.bi = m.iou; m.self = 1; map.list.push(m);
}
export function addAnswer(map, r, q, pid) {
  if (pid !== 'box') map.got.add(pid); const out = []; for (let k = 0; k < 3; k++) { const o = (q * 3 + k) * NP, c = cand(r.masks.slice(o, o + NP), r.iou[q * 3 + k], pid); if (!c || c.area < 12) continue;
    let d = null, dv = CFG.dup; for (const e of map.list) { if (e.area > c.area * 1.2 || e.area < c.area / 1.2) continue; const v = iouOf(e, c); if (v > dv) { dv = v; d = e; } }
    if (d) { d.by.add(pid); if (c.iou * c.stab > d.iou * d.stab) { const { by } = d; Object.assign(d, c, { by }); } out.push(d); } else { c.by = new Set([pid]); map.list.push(c); out.push(c); } }
  return out;
}
// phiếu = tỉ lệ điểm lưới nằm trong vật mà AI cũng trả lời đúng vật đó
export function rate(map) { for (const c of map.list) rate1(map, c); }
function rate1(map, c) { let n = 0, v = 0; map.pts.forEach((p, i) => { if (map.got.has(i) && has(c.bits, p[0], p[1])) { n++; if (c.by.has(i)) v++; } }); c.nin = n; c.vote = n ? v / n : 1; c.bg = isBg(c); }

// điểm "cả vật": trọng số học từ 370 điểm bấm trên ảnh thật (vật lớn, nhiều điểm bên trong cùng đồng ý, mép rõ, hỏi lại bằng khung vẫn y như cũ)
export function whole(o) { const bi = Math.max(0, o.bi ?? 0), se = Math.max(0, o.self ?? 0);
  return Math.log2(o.area / 655.36 + .05) * .48 + Math.min(1, (o.vote ?? 1) / .42) * .59 + o.stab * .47 + o.iou * .31 + o.main * .94 + o.sides * .18 + (o.bg ? .31 - CFG.bgPen : 0) + bi * .2 + se * .22 + bi * se * .47; }
const usable = o => o.stab > .5 && o.iou > CFG.iouMin && o.area > 12;
// rút gọn thành các cấp nhỏ → lớn, bỏ các cấp gần như trùng nhau
function ladder(c, score) { const out = []; for (const o of c.sort((a, b) => a.area - b.area)) { const l = out.at(-1); if (l && iouOf(l, o) > .8) { if (score(o) > score(l)) out[out.length - 1] = o; } else out.push(o); } return out; }
// ---------- ba lô, túi đang đeo ----------
// Bấm vào túi thì lấy túi kèm quai, không lấy cả người; bấm vào áo, quần, khăn, tóc vẫn lấy cả người.
// hum = { who, skin, hair: điểm là người, da, tóc; rgb: ảnh 256×256 (RGBA), asp }, app đưa vào khi AI đã tách người.
export function human(seg, rgb, asp) { const who = new Uint32Array(NW), skin = new Uint32Array(NW), hair = new Uint32Array(NW); for (let i = 0; i < NP; i++) { const b = 1 << (i & 31); if (seg[i * 4] > 127) who[i >>> 5] |= b; if (seg[i * 4 + 1] > 127) skin[i >>> 5] |= b; if (seg[i * 4 + 2] > 127) hair[i >>> 5] |= b; } return { who, skin, hair, rgb, asp }; }
// đang bấm trúng cả người → nên hỏi AI thêm đúng điểm này, vì lưới đọc sẵn hay bỏ sót túi, quai nhỏ
export const onPerson = (map, l) => { const o = l.list[l.def]; return !!(map.hum && o && !o.bg && inter(o.bits, map.hum.who) > o.area * .85); };
const memo = new WeakMap(), rem = o => { let r = memo.get(o.bits); if (!r) memo.set(o.bits, r = { bag: new WeakMap() }); return r; }; // nhớ theo mặt nạ: AI thay bằng bản nét hơn thì tính lại
const bytes = o => { const r = rem(o); if (!r.m) { const m = r.m = new Uint8Array(NP); for (let i = 0; i < NP; i++) m[i] = (o.bits[i >>> 5] >>> (i & 31)) & 1; } return r.m; };
const grow1 = (m, k) => { for (; k > 0; k--) { const o = m.slice(); for (let i = 0; i < NP; i++) if (!m[i] && (((i & 255) && m[i - 1]) || ((i & 255) < 255 && m[i + 1]) || m[i - G] || m[i + G])) o[i] = 1; m = o; } return m; };
function parts(m) { const L = new Uint8Array(NP), out = []; for (let s = 0; s < NP; s++) if (m[s] && !L[s]) { const q = [s]; L[s] = 1; let x0 = G, x1 = 0, y0 = G, y1 = 0; for (let k = 0; k < q.length; k++) { const i = q[k], x = i & 255, y = i >>> 8; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const t of [x ? i - 1 : -1, x < 255 ? i + 1 : -1, i - G, i + G]) if (t >= 0 && t < NP && m[t] && !L[t]) { L[t] = 1; q.push(t); } } out.push({ n: q.length, x0, x1, y0, y1, q }); } return out.sort((a, b) => b.n - a.n); }
const meanOf = (rgb, f) => { let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < NP; i++) if (f(i)) { r += rgb[i * 4]; g += rgb[i * 4 + 1]; b += rgb[i * 4 + 2]; n++; } return n ? [r / n, g / n, b / n] : null; };
const dist = (a, b) => a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
// hai quai song song trước ngực: hai mảnh thon dọc, ngang tầm nhau, cùng màu và khác hẳn màu áo
function strapPair(map, c, asp) {
  const mem = rem(c); if (mem.pair !== undefined) return mem.pair; mem.pair = false; if (inter(c.bits, map.hum.hair) > c.area * .3) return false; const m = bytes(c), Q = parts(m), [a, b] = Q; if (!b || b.n < 10 || b.n < a.n * .3 || a.n + b.n < c.area * .85) return false;
  const h = q => q.y1 - q.y0 + 1, w = q => (q.x1 - q.x0 + 1) * asp; if (h(a) < w(a) * 1.4 || h(b) < w(b) * 1.4) return false;
  if (Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) < Math.min(h(a), h(b)) * .6) return false; const gap = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1); if (gap < 2 || gap * asp > Math.max(h(a), h(b)) * 3.2) return false;
  const A = new Set(a.q), B = new Set(b.q), ca = meanOf(map.hum.rgb, i => A.has(i)), cb = meanOf(map.hum.rgb, i => B.has(i)), g1 = grow1(m, 1), g3 = grow1(m, 4), mid0 = Math.min(a.x1, b.x1), mid1 = Math.max(a.x0, b.x0), out = meanOf(map.hum.rgb, i => g3[i] && !g1[i] && (i & 255) > mid0 && (i & 255) < mid1);
  { const lo = Math.max(a.y1, b.y1) - Math.min(h(a), h(b)) * .3; let rb = 0, sb = 0; for (let i = 0; i < NP; i++) if (g3[i] && !g1[i] && (i >>> 8) > lo) { rb++; sb += (map.hum.skin[i >>> 5] >>> (i & 31)) & 1; } if (sb > rb * .2) return false; } // đầu dưới chạm bàn tay = hai ống tay, không phải quai
  return mem.pair = dist(ca, cb) < 60 && dist(meanOf(map.hum.rgb, i => m[i]), out) > 70;
}
// thân túi: AI rất chắc, viền rõ, nằm lọt trong người chứ không phủ hết bề ngang như áo, quần, váy
function bagLike(map, c, P) {
  const r = c.area / P.area; if (r < .08 || r > .46 || Math.max(c.edges[0], c.edges[1]) > 30 || Math.max(c.iou, (c.self ?? 0) > .95 ? c.bi ?? 0 : 0) < .93 || c.stab < .9 || (c.bi ?? 0) < .93 || (c.self ?? 0) < .9 || (c.vote ?? 0) < .35 || inter(c.bits, P.bits) < c.area * .75) return false;
  const mem = rem(c).bag; if (mem.has(P.bits)) return mem.get(P.bits); let ok = false;
  const m = bytes(c), p = bytes(P), py0 = P.box[1] * G, ph = (P.box[3] - P.box[1]) * G, row = new Uint16Array(G), prow = new Uint16Array(G); let cy = 0; for (let i = 0; i < NP; i++) { if (m[i]) { row[i >>> 8]++; cy += i >>> 8; } if (p[i]) prow[i >>> 8]++; }
  let sp = 0, n = 0; for (let y = 0; y < G; y++) if (row[y]) { sp += Math.min(1.2, row[y] / Math.max(1, prow[y])); n++; } sp /= n; cy = (cy / c.area - py0) / ph;
  const g1 = grow1(m, 1), g4 = grow1(m, 4); let ring = 0, out = 0, sk = 0, top = 0, tsk = 0; const cut = (c.box[1] + (c.box[3] - c.box[1]) * .35) * G, S = map.hum.skin;
  for (let i = 0; i < NP; i++) if (g4[i] && !g1[i]) { ring++; if (!p[i]) out++; const z = (S[i >>> 5] >>> (i & 31)) & 1; sk += z; if ((i >>> 8) < cut) { top++; tsk += z; } } // chạm da cổ, mặt ở mép trên = khăn, áo; túi thì không
  const con = dist(meanOf(map.hum.rgb, i => m[i]), meanOf(map.hum.rgb, i => g4[i] && !g1[i] && p[i])); // khác màu áo; vật nhỏ thì phải khác rõ (mảng thêu trên tay áo không phải túi)
  ok = sp < .74 && cy > .36 && cy < .84 && out / Math.max(1, ring) < .44 && (r > .14 || con > 60) && sk < ring * .05 && tsk < top * .08 && inter(c.bits, map.hum.hair) < c.area * .3 && inter(c.bits, map.hum.skin) < c.area * .4;
  if (ok) { // ống tay áo có bàn tay ló ra ở đầu dưới · đôi găng là hai mảnh nằm gọn trong người · mảng nhỏ trơn, không quai thì chưa đủ chắc là túi
    const lo = (c.box[3] - (c.box[3] - c.box[1]) * .3) * G; let rb = 0, sb = 0; for (let i = 0; i < NP; i++) if (g4[i] && !g1[i] && (i >>> 8) > lo) { rb++; sb += (S[i >>> 5] >>> (i & 31)) & 1; }
    const big = parts(m)[0].n / c.area; ok = sb < rb * .2 && !(big < .9 && out < ring * .05) && !(r < .16 && big > .95 && thinOf(m) < c.area * .05); }
  mem.set(P.bits, ok); return ok;
}
// phần mảnh (quai, dây): mất đi khi bào mòn rồi nở lại
function thinOf(m) { let q = m; for (let e = 0; e < 3; e++) { const o = new Uint8Array(NP); for (let i = G; i < NP - G; i++) if (q[i] && q[i - 1] && q[i + 1] && q[i - G] && q[i + G]) o[i] = 1; q = o; } q = grow1(q, 4); let n = 0; for (let i = 0; i < NP; i++) if (m[i] && !q[i]) n++; return n; }
// AI thường có hai bản của cùng cái túi: thân túi và túi kèm quai → lấy bản đủ quai
function fullBag(map, c, P, solo) { let best = c; for (const o of map.list) if (o !== c && !o.bg && o.area > best.area && o.area > c.area * 1.03 && o.area < c.area * 1.6 && o.iou > .9 && o.stab > .88 && (o.bi ?? 0) > .9 && (o.self ?? 0) > .9 && inter(o.bits, c.bits) > c.area * .92 && (solo || inter(o.bits, P.bits) > o.area * .7) && inter(o.bits, map.hum.skin) < o.area * .15) best = o; return best; }
function bagAt(map, L, def) {
  const P = L[def], asp = map.hum.asp || 1.6; if (P.bg) return def; const person = inter(P.bits, map.hum.who) > P.area * .85 && P.area > 300;
  for (let i = L.length - 1; i > def; i--) if (L[i].area < P.area * 2.6 && !L[i].bg && strapPair(map, L[i], asp)) return i; // đang lấy một quai → lấy cả đôi
  if (P.iou > .9 && P.area < NP * .06 && P.area > 200 && inter(P.bits, map.hum.skin) < P.area * .1 && inter(P.bits, map.hum.hair) < P.area * .1) { const o = fullBag(map, P, P, 1); if (o !== P && thinOf(bytes(o)) - thinOf(bytes(P)) > (o.area - P.area) * .5) { L[def] = o; return def; } } // bấm trúng thẳng thân túi: phần thêm vào là dây mảnh thì lấy bản đủ quai
  if (person) { for (let i = def - 1; i >= 0; i--) if (bagLike(map, L[i], P)) { L[i] = fullBag(map, L[i], P); return i; } for (let i = def - 1; i >= 0; i--) if (L[i].area < P.area * .12 && strapPair(map, L[i], asp)) return i; return def; }
  return def;
}
// các cấp tại một điểm: nhỏ → lớn, kèm cấp mặc định (cả vật)
export function levels(map, x, y, bonus) {
  const sc = o => whole(o) + (bonus ? bonus(o) : 0), out = ladder(map.list.filter(o => has(o.bits, x, y) && usable(o)), sc);
  let def = -1, best = -1e9; out.forEach((o, i) => { const s = sc(o); if (s > best) { best = s; def = i; } });
  if (map.hum && !bonus && def >= 0) def = bagAt(map, out, def); return { list: out, def };
}
export const asked = (map, p) => !!map.asked?.has(p.map(v => v.toFixed(3)).join());
// hỏi thêm đúng tại các điểm người dùng chỉ (khi lưới điểm chưa đọc tới), rồi kiểm chéo bằng khung
export async function probe(map, ask, pts, boxes = []) {
  const key = p => p.map(v => v.toFixed(3)).join(), P = pts.filter(p => !(map.asked ??= new Set()).has(key(p))); if (!P.length && !boxes.length) return;
  const r = await ask([...P.map(p => ({ pts: [[p[0], p[1], 1]] })), ...boxes.map(b => ({ box: b }))]), fresh = new Set();
  P.forEach((p, q) => { map.asked.add(key(p)); map.pts.push([p[0], p[1]]); for (const c of addAnswer(map, r, q, map.pts.length - 1)) fresh.add(c); });
  boxes.forEach((b, q) => { for (const c of addAnswer(map, r, P.length + q, 'box')) { c.by.delete('box'); fresh.add(c); } });
  const todo = [...fresh].filter(c => c.bi === undefined && !isBg(c) && c.area > 60 && c.stab > .5 && c.main > .6).slice(0, 6);
  if (todo.length) { const r2 = await ask(todo.map(c => ({ box: grow(c.box, .01) }))); todo.forEach((c, q) => boxed(map, c, r2, q)); } rate(map);
}
export const boxOf = P => { let a = 1, b = 1, c = 0, d = 0; for (const [x, y] of P) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
const boxIoU = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); if (w <= 0 || h <= 0) return 0; return w * h / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - w * h); };
const over = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w <= 0 || h <= 0 ? 0 : w * h / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])); }; // hai khung đè nhau bao nhiêu
const fill = o => o.area / NP / ((o.box[2] - o.box[0]) * (o.box[3] - o.box[1])); // vật lấp kín khung của nó bao nhiêu
// lấy mẫu đều theo chiều dài nét quét
export function resample(P, n, asp = 1.6) { const D = [0]; for (let i = 1; i < P.length; i++) D.push(D[i - 1] + Math.hypot((P[i][0] - P[i - 1][0]) * asp, P[i][1] - P[i - 1][1])); const T = D.at(-1); if (!T) return [P[0]]; const out = []; let j = 1;
  for (let k = 0; k < n; k++) { const t = T * k / (n - 1); while (j < P.length - 1 && D[j] < t) j++; const f = (t - D[j - 1]) / (D[j] - D[j - 1] || 1); out.push([P[j - 1][0] + (P[j][0] - P[j - 1][0]) * f, P[j - 1][1] + (P[j][1] - P[j - 1][1]) * f]); } return out; }
// nét quét có phải một vòng khoanh kín không (đầu gặp cuối và ôm một vùng rộng)
export function isLoop(P, asp = 1.6) { if (P.length < 8) return false; let L = 0, A = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; if (i < P.length - 1) L += Math.hypot((q[0] - p[0]) * asp, q[1] - p[1]); A += (p[0] * q[1] - q[0] * p[1]) * asp / 2; }
  const gap = Math.hypot((P[0][0] - P.at(-1)[0]) * asp, P[0][1] - P.at(-1)[1]); return gap < L * .18 && Math.abs(A) > L * L * .028; }
export function polyBits(P) { const b = new Uint32Array(NW); let area = 0; for (let y = 0; y < G; y++) { const Y = (y + .5) / G, X = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; if ((p[1] > Y) !== (q[1] > Y)) X.push(p[0] + (Y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); } X.sort((u, v) => u - v);
  for (let k = 0; k + 1 < X.length; k += 2) for (let x = Math.max(0, Math.ceil(X[k] * G - .5)); x <= Math.min(G - 1, Math.floor(X[k + 1] * G - .5)); x++) { b[(y * G + x) >>> 5] |= 1 << (x & 31); area++; } } return { bits: b, area }; }

// thao tác → danh sách vật được chọn: [{ list: các cấp, at: cấp đang lấy }]
export async function pick(map, ask, P, asp) { return P.length < 2 ? click(map, ask, P[0]) : isLoop(P, asp) ? loop(map, ask, P) : sweep(map, ask, P, asp); }
// hỏi tại điểm bấm; nếu vẫn ra cả người mà dưới tay có một mảnh nhỏ rõ nét (một quai, một ngăn túi) thì hỏi thêm ở giữa mảnh đó
export async function probeAt(map, ask, p) {
  await probe(map, ask, [p]); const l = levels(map, p[0], p[1]); if (!onPerson(map, l)) return; const P = l.list[l.def]; let k = 0;
  for (const c of l.list.slice(0, l.def)) { if (c.area > P.area * .2 || c.area < 40 || c.iou < .85 || c.stab < .8 || k++ > 1) continue;
    let m = bytes(c), last = m; for (let e = 0; e < 24; e++) { const o = new Uint8Array(NP); let n = 0; for (let i = G; i < NP - G; i++) if (m[i] && m[i - 1] && m[i + 1] && m[i - G] && m[i + G]) { o[i] = 1; n++; } if (!n) break; last = m = o; }
    const Q = []; for (let i = 0; i < NP; i++) if (last[i]) Q.push(i); const q = Q[Q.length >> 1]; await probe(map, ask, [[((q & 255) + .5) / G, ((q >>> 8) + .5) / G]]); }
}
async function click(map, ask, p) { if (ask) await probeAt(map, ask, p); const l = levels(map, p[0], p[1]); return l.list.length ? [{ list: l.list, at: l.def, p }] : []; }
async function loop(map, ask, P) {
  const poly = polyBits(P), box = boxOf(P); if (ask) await probe(map, ask, [], [grow(box, -.02)]);
  const C = map.list.filter(o => usable(o) && inter(o.bits, poly.bits) > o.area * .88), sc = o => o.area / poly.area * 2 + whole(o) * .5; if (!C.length) return [];
  const out = [], used = new Uint32Array(NW); for (const o of C.sort((a, b) => sc(b) - sc(a))) { if (o.area < poly.area * .04) continue; if (out.length && (inter(o.bits, used) > o.area * .15 || o.area < out[0].area * CFG.xa || whole(o) < whole(out[0]) - CFG.xw || inter(o.bits, poly.bits) < o.area * .95 || (o.edges[2] > (o.box[2] - o.box[0]) * G * CFG.top && o.area < out[0].area))) continue; /* thêm vật nữa chỉ khi cũng to và rõ như vật chính, không vơ mảng nền lọt trong vòng */ out.push(o); for (let i = 0; i < NW; i++) used[i] |= o.bits[i]; }
  return out.slice(0, 8).map(o => { const list = ladder(map.list.filter(q => usable(q) && (q === o || inter(q.bits, o.bits) > Math.min(q.area, o.area) * .9)), q => q === o ? 1e9 : whole(q)); return { list, at: list.indexOf(o) }; });
}
async function sweep(map, ask, P, asp) {
  const S = resample(P, 25, asp); if (ask) await probe(map, ask, [3, 8, 12, 16, 21].map(i => S[i]));
  let len = 0; for (let i = 1; i < P.length; i++) len += Math.hypot((P[i][0] - P[i - 1][0]) * (asp || 1.6), P[i][1] - P[i - 1][1]);
  // tô kín (nét chạy qua lại) = chỉ rõ đúng vật cỡ đó · quẹt một đường = lấy cả vật nét đi qua
  const bb = boxOf(P), zig = len > 2.2 * Math.hypot((bb[2] - bb[0]) * (asp || 1.6), bb[3] - bb[1]), fit = o => boxIoU(bb, o.box) * (zig ? CFG.fit : CFG.fit1) + S.filter(p => has(o.bits, p[0], p[1])).length / S.length * CFG.cover, hit = new Map();
  S.forEach((p, i) => { const l = levels(map, p[0], p[1], fit), o = l.list[l.def]; if (!o) return; const h = hit.get(o) || { l, n: 0, p }; h.n += i > 1 && i < 23 ? 1 : .5; hit.set(o, h); });
  let H = [...hit].map(([o, h]) => ({ o, ...h })); const fg = H.filter(h => !h.o.bg); if (fg.reduce((a, h) => a + h.n, 0) >= 5) H = fg;
  // nét quét lem ra ngoài: mảng dính mép trên ảnh, hoặc ôm vòng quanh vật khác, là nền → bỏ khi đã có vật rõ ràng
  const back = h => h.o.edges[2] > (h.o.box[2] - h.o.box[0]) * G * CFG.top || h.o.sides >= 2, around = h => H.some(k => k !== h && !back(k) && k.n >= h.n * .7 && inter(k.o.bits, h.o.bits) < k.o.area * .3 && over(k.o.box, h.o.box) > .5 && fill(h.o) < fill(k.o));
  const keep = H.filter(h => !back(h) && !around(h)); if (keep.reduce((a, h) => a + h.n, 0) >= 7) H = keep;
  H.sort((a, b) => b.o.area - a.o.area); const out = [];
  for (const h of H) { if (h.n < CFG.minHit) continue; if (out.some(k => inter(k.o.bits, h.o.bits) > h.o.area * .6)) continue; out.push(h); }
  if (!out.length && H.length) out.push(H.sort((a, b) => b.n - a.n)[0]);
  return out.map(h => ({ list: h.l.list, at: h.l.def, p: h.p }));
}
export function union(items) { const b = new Uint32Array(NW); for (const it of items) { const o = it.list[it.at]; for (let i = 0; i < NW; i++) b[i] |= o.bits[i]; } return b; }

// ---------- vẽ mặt nạ ra điểm ảnh ----------
// v = khung nhìn { L, bits?, f: [x0, y0, x1, y1] }: cả ảnh, hoặc ô phóng to quanh vật. → { d: độ phủ 0..255, X0, Y0, w, h } ở cỡ W×H, chỉ phần có vật
export function paint(v, box, W, H) {
  const [fx, fy, gx, gy] = v.f, sx = (gx - fx) * W / G, sy = (gy - fy) * H / G, px = 1.5 / G * (gx - fx), py = 1.5 / G * (gy - fy);
  const X0 = Math.max(0, Math.floor((box[0] - px) * W)), Y0 = Math.max(0, Math.floor((box[1] - py) * H)), X1 = Math.min(W, Math.ceil((box[2] + px) * W)), Y1 = Math.min(H, Math.ceil((box[3] + py) * H)), w = Math.max(1, X1 - X0), h = Math.max(1, Y1 - Y0), d = new Uint8Array(w * h);
  const L = v.clean ||= tidy(v.L, v.bits), xi = new Int32Array(w), xt = new Float32Array(w);
  for (let x = 0; x < w; x++) { const f = Math.min(G - 1.001, Math.max(0, (X0 + x + .5 - fx * W) / sx - .5)); xi[x] = f; xt[x] = f - xi[x]; }
  for (let y = 0; y < h; y++) { const f = Math.min(G - 1.001, Math.max(0, (Y0 + y + .5 - fy * H) / sy - .5)), a = (f | 0) * G, t = f - (f | 0);
    for (let x = 0; x < w; x++) { const i = a + xi[x], u = xt[x], q = (L[i] * (1 - u) + L[i + 1] * u) * (1 - t) + (L[i + G] * (1 - u) + L[i + G + 1] * u) * t; d[y * w + x] = q > 18 ? 255 : q < -18 ? 0 : (q + 18) * 7.083; } }
  return { d, X0, Y0, w, h };
}
// dọn mặt nạ trước khi vẽ: bỏ mảnh vụn, lấp lỗ li ti (AI lưỡng lự trên vải, da), vuốt mép cho hết lấm tấm
function tidy(L, bits) { const o = new Float32Array(L), t = new Float32Array(NP), on = i => (bits[i >>> 5] >>> (i & 31)) & 1; let area = 0;
  if (bits) for (let i = 0; i < NP; i++) if (L[i] > 0) { if (on(i)) area++; else o[i] = -40; }
  for (let p = 0; p < 2; p++) { const [a, b, st] = p ? [t, o, G] : [o, t, 1]; for (let i = 0; i < NP; i++) { const c = p ? i >>> 8 : i & 255, u = a[i], l = c ? a[i - st] : u, r = c < 255 ? a[i + st] : u; b[i] = (l + 2 * u + r) / 4; } }
  const seen = new Uint8Array(NP), Q = new Int32Array(NP), T = Math.max(6, area * .004);
  for (let s = 0; s < NP; s++) if (o[s] <= 0 && !seen[s]) { let a = 0, b = 0, rim = false; seen[s] = 1; Q[b++] = s; while (a < b) { const i = Q[a++], x = i & 255, y = i >>> 8; if (!x || x === 255 || !y || y === 255) rim = true; for (const k of [x ? i - 1 : -1, x < 255 ? i + 1 : -1, i - G, i + G]) if (k >= 0 && k < NP && o[k] <= 0 && !seen[k]) { seen[k] = 1; Q[b++] = k; } } if (!rim && b <= T) for (let k = 0; k < b; k++) o[Q[k]] = 24; }
  return o; }
export const viewOf = o => o.view ||= { L: o.L, bits: o.bits, f: [0, 0, 1, 1] };
// ô vuông (điểm ảnh) quanh vật để AI nhìn lại ở độ nét đầy đủ; null = vật quá lớn, phóng to không thêm được nét
export function cropFor(box, W, H) { const s = Math.min(W, H), Z = Math.round(Math.max(64, Math.max((box[2] - box[0]) * W, (box[3] - box[1]) * H) * 1.25)); if (Z > s || Z > Math.max(W, H) * .72) return null;
  return [Math.round(Math.max(0, Math.min(W - Z, (box[0] + box[2]) / 2 * W - Z / 2))), Math.round(Math.max(0, Math.min(H - Z, (box[1] + box[3]) / 2 * H - Z / 2))), Z]; }
// mặt nạ nhìn gần → chỉ nhận khi vẫn là đúng vật đó
export function closeUp(o, r, [X0, Y0, Z], W, H) {
  const f = [X0 / W, Y0 / H, (X0 + Z) / W, (Y0 + Z) / H]; let best = null, bv = CFG.agree;
  for (let k = 0; k < 3; k++) { const c = cand(r.masks.slice(k * NP, (k + 1) * NP), r.iou[k], 'crop'); if (!c) continue; let a = 0, u = 0;
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const i = y * G + x, m = (c.bits[i >>> 5] >>> (i & 31)) & 1, n = has(o.bits, f[0] + (x + .5) / G * (f[2] - f[0]), f[1] + (y + .5) / G * (f[3] - f[1])); a += m & n; u += m | n; }
    const v = a / (u || 1) + r.iou[k] * .02; if (v > bv) { bv = v; best = c; } }
  if (!best) return null; const b = best.box, w = f[2] - f[0], h = f[3] - f[1]; return { L: best.L, bits: best.bits, f, box: [f[0] + b[0] * w, f[1] + b[1] * h, f[0] + b[2] * w, f[1] + b[3] * h] };
}
