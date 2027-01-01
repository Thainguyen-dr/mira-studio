// Mira Studio — AI nặng chạy trực tiếp trên máy bằng onnxruntime (tiến trình chính, không chặn giao diện):
//   • LaMa (Apache-2.0): vẽ lại vùng bị che/xóa → xóa mụn, nốt ruồi, khuyết điểm, vật thừa một cách tự nhiên
//   • MODNet (Apache-2.0): tách người khỏi nền đến từng sợi tóc (alpha matte)
const path = require('path');
const fs = require('fs/promises');
const os = require('os');
let ort = null;
try { ort = require('onnxruntime-node'); } catch (e) { console.error('onnxruntime-node không tải được:', e.message); }

const MODELS = path.join(__dirname, 'models');
const opts = () => ({ executionProviders: ['cpu'], intraOpNumThreads: Math.max(2, os.cpus().length - 1), graphOptimizationLevel: 'all',
  // tắt vùng nhớ gộp (arena) của onnxruntime: nó xin thêm bộ nhớ theo cấp số nhân, lần chạy thứ hai của SAM xin khối quá lớn làm Electron văng
  enableCpuMemArena: false });
// Chip đồ họa (WebGPU/Metal): nhanh hơn CPU 4–5 lần, kết quả giống hệt. Chỉ dùng cho các mô hình đã đo khớp (MODNet chạy GPU ra sai → giữ CPU).
// storageBufferCacheMode 'disabled': để mặc định thì onnxruntime dùng lại nhầm ô nhớ, cứ 24 lượt SAM encoder có 2 lượt ra sai ~5% mà không báo lỗi (đo được, lặp đúng chu kỳ). Tắt đi: đúng tuyệt đối, tốc độ như cũ.
// An toàn: lỗi hoặc kết quả bất thường → tự chuyển hẳn về CPU; lần trước app văng giữa lúc thử GPU (còn tệp đánh dấu) → không thử lại.
const DEC = 'sam21_bplus_decoder.onnx', GPU = new Set(['lama_fp32.onnx', 'sam21_bplus_encoder.onnx', DEC]);
const thr = n => /^face_/.test(n) ? { intraOpNumThreads: Math.max(2, Math.round(os.cpus().length * .6)) } : n === DEC ? { intraOpNumThreads: Math.max(2, Math.round(os.cpus().length * .4)) } : {}; // mô hình nhỏ: ít luồng + 2 câu song song nhanh hơn dồn hết luồng cho 1 câu
const fss = require('fs'), markFile = () => process.env.MIRA_MARK || path.join(require('electron').app.getPath('userData'), 'gpu-ai.try'), ver = () => process.env.MIRA_VER || require('electron').app.getVersion();
// tệp đánh dấu: "phiên bản|số lần sập" — sập 2 lần liền mới bỏ hẳn chip đồ họa (mất điện, buộc thoát một lần thì không tính)
const strikes = () => { try { const [v, n] = fss.readFileSync(markFile(), 'utf8').split('|'); return v === ver() ? +n || 1 : 0; } catch { return 0; } };
let past = null, open_ = 0;
let gpuOK = null, gpuProved = new Set();
function gpuOn() {
  if (gpuOK !== null) return gpuOK;
  if (process.env.BS_CPU || process.platform !== 'darwin' || process.arch !== 'arm64') return gpuOK = false;
  past = strikes(); return gpuOK = past < 2; // bản mới → được thử lại
}
const mark = on => { open_ = Math.max(0, open_ + (on ? 1 : -1)); try { open_ ? fss.writeFileSync(markFile(), ver() + '|' + ((past || 0) + 1)) : fss.rmSync(markFile(), { force: true }); } catch {} };
function gpuDrop(e) { console.error('AI trên chip đồ họa không dùng được, chuyển về CPU:', e?.message || e); gpuOK = false; try { fss.writeFileSync(markFile(), ver() + '|2'); } catch {} for (const n of GPU) delete sessions[n]; } // giữ tệp đánh dấu → lần sau dùng CPU luôn
// đọc mô hình thành bộ nhớ (chạy được cả khi app đã đóng gói trong app.asar)
const sessions = {};
async function session(name) {
  if (!ort) throw new Error('Bộ chạy AI chưa sẵn sàng');
  return sessions[name] ??= (async () => { const b = await fs.readFile(path.join(MODELS, name));
    if (GPU.has(name) && gpuOn()) { mark(true); try { const s = await ort.InferenceSession.create(b, { ...opts(), executionProviders: [{ name: 'webgpu', storageBufferCacheMode: 'disabled' }, 'cpu'] }); mark(false); return s; } catch (e) { gpuDrop(e); } }
    return ort.InferenceSession.create(b, { ...opts(), ...thr(name) }); })()
    .catch(e => { delete sessions[name]; throw e; });
}
// chạy mô hình có thể nằm trên GPU: ok(kết quả) = false hoặc lỗi → chạy lại bằng CPU
async function runGPU(name, feeds, fetches, ok) {
  const go = async () => { const s = await session(name), f = fetches?.(); const r = f ? (await s.run(feeds(), f), f) : await s.run(feeds()); return r; };
  if (!gpuOn()) return go();
  try { await session(name); if (!gpuProved.has(name)) { gpuProved.add(name); mark(true); try { const r = await go(); if (gpuOK && !ok(r)) throw new Error('kết quả bất thường'); if (gpuOK) mark(false); return r; } catch (e) { gpuProved.delete(name); throw e; } } const r = await go(); if (gpuOK && !ok(r)) throw new Error('kết quả bất thường'); return r; }
  catch (e) { if (!gpuOK) throw e; gpuDrop(e); return go(); }
}

const decRun = F => runGPU(DEC, F, null, r => { const a = r.iou_predictions.data, m = r.masks.data; if (!a.length || a.some(v => !Number.isFinite(v))) return false; for (let i = 0; i < m.length; i += 997) if (!Number.isFinite(m[i])) return false; return true; });

// Có thể nạp trước cho nhanh lần dùng đầu
async function warm(names) { if (ort) for (const n of names) await session(n); }

// rgba: Uint8Array 512×512×4 (ảnh), mask: Uint8Array 512×512 (>127 = vùng cần vẽ lại) → Uint8Array RGBA 512×512
async function inpaint(rgba, mask) {
  const N = 512, P = N * N;
  const img = new Float32Array(3 * P), m = new Float32Array(P);
  for (let i = 0; i < P; i++) {
    const on = mask[i] > 127 ? 1 : 0; m[i] = on;
    img[i] = on ? 0 : rgba[i * 4] / 255; img[P + i] = on ? 0 : rgba[i * 4 + 1] / 255; img[2 * P + i] = on ? 0 : rgba[i * 4 + 2] / 255;
  }
  const r = await runGPU('lama_fp32.onnx', () => ({ image: new ort.Tensor('float32', img, [1, 3, N, N]), mask: new ort.Tensor('float32', m, [1, 1, N, N]) }), null,
    r => { const o = r.output.data; let d = 0, n = 0; for (let i = 0; i < P; i += 11) if (!m[i]) { d += Math.abs(o[i] - img[i] * 255); n++; } return !n || d / n < 12; }); // ngoài vùng xóa phải giống ảnh vào
  const o = r.output.data, out = new Uint8Array(P * 4);
  for (let i = 0; i < P; i++) { out[i * 4] = o[i]; out[i * 4 + 1] = o[P + i]; out[i * 4 + 2] = o[2 * P + i]; out[i * 4 + 3] = 255; }
  return out;
}

// rgba: ảnh w×h (w, h là bội số của 32) → Uint8Array w×h độ trong suốt của người (0 = nền, 255 = người)
async function matte(rgba, w, h) {
  const s = await session('modnet.onnx'), P = w * h, x = new Float32Array(3 * P);
  for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) x[c * P + i] = (rgba[i * 4 + c] / 255 - .5) / .5;
  const r = await s.run({ input: new ort.Tensor('float32', x, [1, 3, h, w]) });
  const o = r.output.data, out = new Uint8Array(P);
  for (let i = 0; i < P; i++) out[i] = Math.max(0, Math.min(255, o[i] * 255));
  return out;
}

// ===== Segment Anything 2.1 (Meta, Apache-2.0): AI nhận diện vật thể =====
// Mã hóa ảnh một lần (~2 giây), sau đó mỗi lần hỏi "vật thể ở điểm / khung này là gì" chỉ mất ~20 ms.
const samCache = new Map(); // key → đặc trưng ảnh (giữ 6 ảnh dùng gần nhất)
const samGet = k => { const e = samCache.get(k); if (e) { samCache.delete(k); samCache.set(k, e); } return e; }, samDrop = k => samCache.delete(k);
// rgba: ảnh đã co về 1024×1024
async function samEncode(key, rgba) {
  if (samCache.has(key)) return true;
  const P = 1024 * 1024, x = new Float32Array(3 * P);
  const M = [0.485, 0.456, 0.406], S = [0.229, 0.224, 0.225];
  for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) x[c * P + i] = (rgba[i * 4 + c] / 255 - M[c]) / S[c];
  // đặt sẵn bộ nhớ cho kết quả (để onnxruntime ghi thẳng vào) — tránh lỗi Electron văng ở lần chạy thứ hai
  const own = () => ({ high_res_feats_0: new ort.Tensor('float32', new Float32Array(32 * 256 * 256), [1, 32, 256, 256]), high_res_feats_1: new ort.Tensor('float32', new Float32Array(64 * 128 * 128), [1, 64, 128, 128]), image_embed: new ort.Tensor('float32', new Float32Array(256 * 64 * 64), [1, 256, 64, 64]) });
  const feats = await runGPU('sam21_bplus_encoder.onnx', () => ({ image: new ort.Tensor('float32', x, [1, 3, 1024, 1024]) }), own,
    r => { const e = r.image_embed.data; let s = 0; for (let i = 0; i < e.length; i += 17) s += Math.abs(e[i]); return Number.isFinite(s) && s > 0; });
  samCache.set(key, feats); while (samCache.size > 6) samCache.delete(samCache.keys().next().value);
  return true;
}
// pts: [[x, y, nhãn]] tọa độ 0..1 (nhãn 1 = thuộc vật thể, 0 = không thuộc); box: [x0, y0, x1, y1] 0..1 hoặc null
// → { logits: Float32Array 256×256 của mặt nạ tốt nhất, iou }
async function samDecode(key, pts, box, tight) {
  const e = samGet(key); if (!e) throw new Error('Ảnh chưa được AI nhận diện vật thể');
  const P = [...(pts || [])].map(p => [p[0] * 1024, p[1] * 1024, p[2]]);
  if (box) { P.push([box[0] * 1024, box[1] * 1024, 2], [box[2] * 1024, box[3] * 1024, 3]); }
  else P.push([0, 0, -1]); // điểm đệm khi không có khung
  const n = P.length, c = new Float32Array(n * 2), l = new Float32Array(n);
  P.forEach((p, i) => { c[i * 2] = p[0]; c[i * 2 + 1] = p[1]; l[i] = p[2]; });
  const r = await decRun(() => ({ image_embed: e.image_embed, high_res_feats_0: e.high_res_feats_0, high_res_feats_1: e.high_res_feats_1,
    point_coords: new ort.Tensor('float32', c, [1, n, 2]), point_labels: new ort.Tensor('float32', l, [1, n]),
    mask_input: new ort.Tensor('float32', new Float32Array(256 * 256), [1, 1, 256, 256]), has_mask_input: new ort.Tensor('float32', new Float32Array([0]), [1]) }));
  const iou = [...r.iou_predictions.data], k = r.masks.dims[1], HW = r.masks.dims[2] * r.masks.dims[3];
  // một điểm đơn thì mơ hồ (áo hay cả người?) → ưu tiên mặt nạ lớn hơn khi điểm số gần nhau
  let best = 0; for (let i = 1; i < k; i++) if (iou[i] > iou[best] + (box ? 0 : .04)) best = i;
  // tight (đè chuột quét): vật NHỎ NHẤT chứa trọn nét quét — quét cánh tay ra cánh tay, quét cả người ra cả người
  if (tight && pts?.length) { const S = r.masks.dims[2], M = r.masks.data; let sm = -1, sa = Infinity;
    for (let i = 0; i < k; i++) { if (iou[i] < Math.max(.72, iou[best] - .2)) continue; if (!pts.every(p => M[i * HW + Math.min(S - 1, (p[1] * S) | 0) * S + Math.min(S - 1, (p[0] * S) | 0)] > 0)) continue; let a = 0; for (let j = 0; j < HW; j++) a += M[i * HW + j] > 0; if (a < sa) { sa = a; sm = i; } }
    if (sm >= 0) best = sm; }
  return { logits: r.masks.data.slice(best * HW, (best + 1) * HW), size: r.masks.dims[2], iou: iou[best] };
}

// Hỏi nhiều câu một lượt: qs = [{ pts, box }] → mỗi câu 3 mặt nạ AI đoán được (mảnh nhỏ → cả vật), logits 256×256 nén thành Int8 (×12)
async function samMulti(key, qs) {
  const e = samGet(key); if (!e) throw new Error('Ảnh chưa được AI nhận diện vật thể');
  const out = new Int8Array(qs.length * 3 * 65536), iou = new Float32Array(qs.length * 3); let next = 0;
  const one = async () => { while (next < qs.length) { const q = next++, P = (qs[q].pts || []).map(p => [p[0] * 1024, p[1] * 1024, p[2]]), box = qs[q].box;
    if (box) P.push([box[0] * 1024, box[1] * 1024, 2], [box[2] * 1024, box[3] * 1024, 3]); else P.push([0, 0, -1]);
    const n = P.length, c = new Float32Array(n * 2), l = new Float32Array(n); P.forEach((p, i) => { c[i * 2] = p[0]; c[i * 2 + 1] = p[1]; l[i] = p[2]; });
    const r = await decRun(() => ({ image_embed: e.image_embed, high_res_feats_0: e.high_res_feats_0, high_res_feats_1: e.high_res_feats_1, point_coords: new ort.Tensor('float32', c, [1, n, 2]), point_labels: new ort.Tensor('float32', l, [1, n]),
      mask_input: new ort.Tensor('float32', new Float32Array(65536), [1, 1, 256, 256]), has_mask_input: new ort.Tensor('float32', new Float32Array(1), [1]) }));
    const M = r.masks.data, o = q * 3 * 65536, k = Math.min(3, r.masks.dims[1]); for (let i = 0; i < k * 65536; i++) { const v = M[i] * 12; out[o + i] = v > 127 ? 127 : v < -127 ? -127 : v; } for (let i = 0; i < k; i++) iou[q * 3 + i] = r.iou_predictions.data[i]; } };
  await Promise.all(Array.from({ length: Math.min(2, qs.length) }, one));
  return { masks: out, iou };
}

// Nhận nhóm người (nam / nữ, độ tuổi) cho từng ô mặt 224×224: tinylens gender/age-classifier-base (Apache-2.0)
// rgba: các ô nối tiếp nhau → [[khả năng là nam, 9 khả năng theo khoảng tuổi…]]
async function faceWho(rgba, n) {
  const Q = 224, P = Q * Q, M = [0.485, 0.456, 0.406], S = [0.229, 0.224, 0.225], [G, A] = await Promise.all([session('face_gender.onnx'), session('face_age.onnx')]), out = [];
  const soft = v => { const m = Math.max(...v), e = Array.from(v, a => Math.exp(a - m)), s = e.reduce((a, b) => a + b); return e.map(a => a / s); };
  for (let k = 0; k < n; k += 4) { const N = Math.min(4, n - k), x = new Float32Array(3 * P * N); // 4 mặt một lượt: nhanh hơn 2 lần so với từng mặt
    for (let j = 0; j < N; j++) for (let i = 0, o = (k + j) * P * 4; i < P; i++) for (let c = 0; c < 3; c++) x[(j * 3 + c) * P + i] = (rgba[o + i * 4 + c] / 255 - M[c]) / S[c];
    const f = { pixel_values: new ort.Tensor('float32', x, [N, 3, Q, Q]) }, [g, a] = await Promise.all([G.run(f), A.run(f)]), gd = g[G.outputNames[0]].data, ad = a[A.outputNames[0]].data;
    for (let j = 0; j < N; j++) out.push([soft(gd.subarray(j * 2, j * 2 + 2))[1], ...soft(ad.subarray(j * 9, j * 9 + 9))]); }
  return out;
}

module.exports = { available: !!ort, faceWho, inpaint, matte, warm, samEncode, samDecode, samMulti, samDrop };
