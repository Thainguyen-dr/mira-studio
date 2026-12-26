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
// đọc mô hình thành bộ nhớ (chạy được cả khi app đã đóng gói trong app.asar)
const sessions = {};
async function session(name) {
  if (!ort) throw new Error('Bộ chạy AI chưa sẵn sàng');
  return sessions[name] ??= (async () => ort.InferenceSession.create(await fs.readFile(path.join(MODELS, name)), opts()))()
    .catch(e => { delete sessions[name]; throw e; });
}

// Có thể nạp trước cho nhanh lần dùng đầu
function warm() { if (ort) { session('modnet.onnx').catch(() => {}); setTimeout(() => session('lama_fp32.onnx').catch(() => {}), 3000); setTimeout(() => { session('sam21_bplus_encoder.onnx').catch(() => {}); session('sam21_bplus_decoder.onnx').catch(() => {}); }, 6000); } }

// rgba: Uint8Array 512×512×4 (ảnh), mask: Uint8Array 512×512 (>127 = vùng cần vẽ lại) → Uint8Array RGBA 512×512
async function inpaint(rgba, mask) {
  const s = await session('lama_fp32.onnx'), N = 512, P = N * N;
  const img = new Float32Array(3 * P), m = new Float32Array(P);
  for (let i = 0; i < P; i++) {
    const on = mask[i] > 127 ? 1 : 0; m[i] = on;
    img[i] = on ? 0 : rgba[i * 4] / 255; img[P + i] = on ? 0 : rgba[i * 4 + 1] / 255; img[2 * P + i] = on ? 0 : rgba[i * 4 + 2] / 255;
  }
  const r = await s.run({ image: new ort.Tensor('float32', img, [1, 3, N, N]), mask: new ort.Tensor('float32', m, [1, 1, N, N]) });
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
const samCache = new Map(); // key → đặc trưng ảnh (giữ 3 ảnh gần nhất)
// rgba: ảnh đã co về 1024×1024
async function samEncode(key, rgba) {
  if (samCache.has(key)) return true;
  const s = await session('sam21_bplus_encoder.onnx'), P = 1024 * 1024, x = new Float32Array(3 * P);
  const M = [0.485, 0.456, 0.406], S = [0.229, 0.224, 0.225];
  for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) x[c * P + i] = (rgba[i * 4 + c] / 255 - M[c]) / S[c];
  // đặt sẵn bộ nhớ cho kết quả (để onnxruntime ghi thẳng vào) — tránh lỗi Electron văng ở lần chạy thứ hai
  const own = { high_res_feats_0: new ort.Tensor('float32', new Float32Array(32 * 256 * 256), [1, 32, 256, 256]), high_res_feats_1: new ort.Tensor('float32', new Float32Array(64 * 128 * 128), [1, 64, 128, 128]), image_embed: new ort.Tensor('float32', new Float32Array(256 * 64 * 64), [1, 256, 64, 64]) };
  await s.run({ image: new ort.Tensor('float32', x, [1, 3, 1024, 1024]) }, own);
  samCache.set(key, own); while (samCache.size > 3) samCache.delete(samCache.keys().next().value);
  return true;
}
// pts: [[x, y, nhãn]] tọa độ 0..1 (nhãn 1 = thuộc vật thể, 0 = không thuộc); box: [x0, y0, x1, y1] 0..1 hoặc null
// → { logits: Float32Array 256×256 của mặt nạ tốt nhất, iou }
async function samDecode(key, pts, box, tight) {
  const e = samCache.get(key); if (!e) throw new Error('Ảnh chưa được AI nhận diện vật thể');
  const s = await session('sam21_bplus_decoder.onnx'), P = [...(pts || [])].map(p => [p[0] * 1024, p[1] * 1024, p[2]]);
  if (box) { P.push([box[0] * 1024, box[1] * 1024, 2], [box[2] * 1024, box[3] * 1024, 3]); }
  else P.push([0, 0, -1]); // điểm đệm khi không có khung
  const n = P.length, c = new Float32Array(n * 2), l = new Float32Array(n);
  P.forEach((p, i) => { c[i * 2] = p[0]; c[i * 2 + 1] = p[1]; l[i] = p[2]; });
  const r = await s.run({ image_embed: e.image_embed, high_res_feats_0: e.high_res_feats_0, high_res_feats_1: e.high_res_feats_1,
    point_coords: new ort.Tensor('float32', c, [1, n, 2]), point_labels: new ort.Tensor('float32', l, [1, n]),
    mask_input: new ort.Tensor('float32', new Float32Array(256 * 256), [1, 1, 256, 256]), has_mask_input: new ort.Tensor('float32', new Float32Array([0]), [1]) });
  const iou = [...r.iou_predictions.data], k = r.masks.dims[1], HW = r.masks.dims[2] * r.masks.dims[3];
  // một điểm đơn thì mơ hồ (áo hay cả người?) → ưu tiên mặt nạ lớn hơn khi điểm số gần nhau
  let best = 0; for (let i = 1; i < k; i++) if (iou[i] > iou[best] + (box ? 0 : .04)) best = i;
  // tight (đè chuột quét): vật NHỎ NHẤT chứa trọn nét quét — quét cánh tay ra cánh tay, quét cả người ra cả người
  if (tight && pts?.length) { const S = r.masks.dims[2], M = r.masks.data; let sm = -1, sa = Infinity;
    for (let i = 0; i < k; i++) { if (iou[i] < Math.max(.72, iou[best] - .2)) continue; if (!pts.every(p => M[i * HW + Math.min(S - 1, (p[1] * S) | 0) * S + Math.min(S - 1, (p[0] * S) | 0)] > 0)) continue; let a = 0; for (let j = 0; j < HW; j++) a += M[i * HW + j] > 0; if (a < sa) { sa = a; sm = i; } }
    if (sm >= 0) best = sm; }
  return { logits: r.masks.data.slice(best * HW, (best + 1) * HW), size: r.masks.dims[2], iou: iou[best] };
}

module.exports = { available: !!ort, inpaint, matte, warm, samEncode, samDecode };
