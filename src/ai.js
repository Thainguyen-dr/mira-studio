// Mira Studio — AI chạy trên máy (MediaPipe) trong luồng riêng (ai-worker.js).
// Trả về điểm mốc khuôn mặt (tọa độ 0..1) và canvas mặt nạ: R = người, G = da, B = tóc.
const worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
const waiting = new Map(); let seq = 0;
worker.onmessage = ({ data }) => { const w = waiting.get(data.id); if (!w) return; waiting.delete(data.id); data.ok ? w.res(data) : w.rej(new Error(data.error)); };
worker.onerror = (e) => { for (const w of waiting.values()) w.rej(new Error(e.message || 'Luồng AI gặp lỗi')); waiting.clear(); };
const call = (msg, transfer = []) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); worker.postMessage({ ...msg, id }, transfer); });

let ready = null;
// card đồ họa vừa khởi động lại: nghỉ một chút, nạp lại bộ tìm mặt và làm lại đúng ảnh này
async function again(f) { for (let k = 0; ; k++) try { return await f(); } catch (e) { const g = /GPU_LOST/.test(e.message); if (k > 5 || !(k || g)) throw g ? new Error('Card đồ họa bị khởi động lại liên tục, hãy thử lại ảnh này') : e; console.warn('nạp lại bộ tìm mặt lần', k + 1, e.message); await new Promise(r => setTimeout(r, 300 * (k + 1))); } }
export const loadAI = () => ready ??= again(() => call({ type: 'load' })).catch(e => { ready = null; throw e; });

export async function analyze(imageData) {
  await loadAI();
  const r = await again(async () => { const bitmap = await createImageBitmap(imageData); return call({ type: 'analyze', bitmap }, [bitmap]); });
  let seg = null;
  if (r.mask) {
    seg = document.createElement('canvas'); seg.width = r.mask.w; seg.height = r.mask.h;
    seg.getContext('2d').putImageData(new ImageData(r.mask.d, r.mask.w, r.mask.h), 0, 0);
  }
  return { faces: r.faces, heads: r.heads, seg };
}
