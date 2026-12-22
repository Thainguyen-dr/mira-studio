// Mira Studio — AI nặng chạy trực tiếp trên máy bằng onnxruntime (tiến trình chính, không chặn giao diện):
//   • LaMa (Apache-2.0): vẽ lại vùng bị che/xóa → xóa mụn, nốt ruồi, khuyết điểm, vật thừa một cách tự nhiên
//   • MODNet (Apache-2.0): tách người khỏi nền đến từng sợi tóc (alpha matte)
const path = require('path');
const fs = require('fs/promises');
const os = require('os');
let ort = null;
try { ort = require('onnxruntime-node'); } catch (e) { console.error('onnxruntime-node không tải được:', e.message); }

const MODELS = path.join(__dirname, 'models');
const opts = () => ({ executionProviders: ['cpu'], intraOpNumThreads: Math.max(2, os.cpus().length - 1), graphOptimizationLevel: 'all' });
// đọc mô hình thành bộ nhớ (chạy được cả khi app đã đóng gói trong app.asar)
const sessions = {};
async function session(name) {
  if (!ort) throw new Error('Bộ chạy AI chưa sẵn sàng');
  return sessions[name] ??= (async () => ort.InferenceSession.create(await fs.readFile(path.join(MODELS, name)), opts()))()
    .catch(e => { delete sessions[name]; throw e; });
}

// Có thể nạp trước cho nhanh lần dùng đầu
function warm() { if (ort) { session('modnet.onnx').catch(() => {}); setTimeout(() => session('lama_fp32.onnx').catch(() => {}), 3000); } }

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

module.exports = { available: !!ort, inpaint, matte, warm };
