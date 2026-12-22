// Mira Studio — AI chọn vật thể bằng 1 cú bấm (Google MediaPipe "magic_touch", Apache-2.0).
// Mô hình này chỉ chạy với MediaPipe bản 0.10.21 (cài kèm dưới tên "mediapipe-old"), nên tách riêng khỏi ai.js.
let segP = null;
export function loadSelect() {
  return segP ??= (async () => {
    const V = await import('../node_modules/mediapipe-old/vision_bundle.mjs');
    const fs = await V.FilesetResolver.forVisionTasks(new URL('../node_modules/mediapipe-old/wasm', import.meta.url).href);
    return V.InteractiveSegmenter.createFromOptions(fs, {
      baseOptions: { modelAssetPath: new URL('../models/magic_touch.tflite', import.meta.url).href, delegate: 'CPU' },
      outputConfidenceMasks: true, outputCategoryMask: false
    });
  })().catch(e => { segP = null; throw e; });
}
// Trả về canvas mặt nạ vật thể tại điểm (nx, ny) tỉ lệ 0..1 — kênh R = mức chắc chắn là vật thể
export async function selectAt(imageData, nx, ny) {
  const seg = await loadSelect(), r = seg.segment(imageData, { keypoint: { x: nx, y: ny } });
  const m = r.confidenceMasks[0], a = m.getAsFloat32Array(), w = m.width, h = m.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), id = g.createImageData(w, h);
  for (let i = 0; i < a.length; i++) { const v = a[i] * 255; id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0); r.close?.();
  return c;
}
