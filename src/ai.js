// Mira Studio — AI chạy trên máy (MediaPipe) trong luồng riêng (ai-worker.js).
// Trả về điểm mốc khuôn mặt (tọa độ 0..1) và canvas mặt nạ: R = người, G = da, B = tóc.
const worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
const waiting = new Map(); let seq = 0;
worker.onmessage = ({ data }) => { const w = waiting.get(data.id); if (!w) return; waiting.delete(data.id); data.ok ? w.res(data) : w.rej(new Error(data.error)); };
worker.onerror = (e) => { for (const w of waiting.values()) w.rej(new Error(e.message || 'Luồng AI gặp lỗi')); waiting.clear(); };
const call = (msg, transfer = []) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); worker.postMessage({ ...msg, id }, transfer); });

let ready = null;
export const loadAI = () => ready ??= call({ type: 'load' });

export async function analyze(imageData) {
  await loadAI();
  const bitmap = await createImageBitmap(imageData);
  const r = await call({ type: 'analyze', bitmap }, [bitmap]);
  let seg = null;
  if (r.mask) {
    seg = document.createElement('canvas'); seg.width = r.mask.w; seg.height = r.mask.h;
    seg.getContext('2d').putImageData(new ImageData(r.mask.d, r.mask.w, r.mask.h), 0, 0);
  }
  return { faces: r.faces, heads: r.heads, seg };
}
