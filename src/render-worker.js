// Mira Studio — luồng vẽ riêng: vẽ nét gốc khi phóng to và xuất ảnh độ phân giải cao,
// để giao diện không bị đơ / giật trong lúc xử lý nặng.
import * as E from './engine.js';

// Ảnh gốc đã áp các thao tác chỉnh tay — giữ tối đa 2 ảnh cho đỡ tốn bộ nhớ
const cache = new Map(), pv = new Map();
async function fullImage(m) {
  const key = m.opsKey + '|' + m.max;
  let e = cache.get(m.iid);
  if (!e || e.key !== key) {
    const bmp = await createImageBitmap(m.file, { imageOrientation: 'from-image' }), s = Math.min(1, m.max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s), c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close();
    if (m.ops?.length) { const d = g.getImageData(0, 0, w, h); for (const op of m.ops) E.applyOp(d, op); g.putImageData(d, 0, 0); }
    e = { key, c }; cache.delete(m.iid); cache.set(m.iid, e);
    while (cache.size > 2) cache.delete(cache.keys().next().value);
  }
  return e.c;
}

self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'hi') {
      // vẽ phần đang nhìn thấy (n0..n1 tỉ lệ 0..1) ở mật độ điểm ảnh của màn hình (dpp = điểm ảnh màn hình trên 1 điểm ảnh xem trước)
      const full = await fullImage(m), s = full.width / m.prevW, k = Math.min(1, m.dpp / s);
      const W = Math.round(full.width * k), H = Math.round(full.height * k);
      const ox = Math.max(0, Math.floor(m.n[0] * W)), oy = Math.max(0, Math.floor(m.n[1] * H)), cw = Math.min(W - ox, Math.ceil((m.n[2] - m.n[0]) * W) + 2), ch = Math.min(H - oy, Math.ceil((m.n[3] - m.n[1]) * H) + 2);
      if (cw < 4 || ch < 4) return self.postMessage({ id: m.id, ok: false, error: 'empty' });
      const t = new OffscreenCanvas(cw, ch), g = t.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high'; g.drawImage(full, ox / k, oy / k, cw / k, ch / k, 0, 0, cw, ch);
      g.putImageData(E.render(g.getImageData(0, 0, cw, ch), m.ai, m.p, m.env, null, { W, H, ox, oy }), 0, 0);
      const bmp = t.transferToImageBitmap();
      self.postMessage({ id: m.id, ok: true, bmp, rect: [ox / W, oy / H, (ox + cw) / W, (oy + ch) / H] }, [bmp]);
    } else if (m.type === 'export') {
      const full = await fullImage(m), w = full.width, h = full.height, g = full.getContext('2d', { willReadFrequently: true });
      const out = new OffscreenCanvas(w, h), og = out.getContext('2d');
      og.putImageData(E.render(g.getImageData(0, 0, w, h), m.ai, m.p, m.env, null), 0, 0);
      let fin = out; const cr = m.p?.crop; // cắt ảnh (Crop) — chỉ áp lúc xuất, ảnh gốc vẫn còn nguyên
      if (cr) { const X0 = Math.round(cr.x0 * w), Y0 = Math.round(cr.y0 * h), cw = Math.max(1, Math.round(cr.x1 * w) - X0), ch = Math.max(1, Math.round(cr.y1 * h) - Y0); fin = new OffscreenCanvas(cw, ch); fin.getContext('2d').drawImage(out, X0, Y0, cw, ch, 0, 0, cw, ch); }
      const blob = await fin.convertToBlob({ type: m.mime, quality: m.quality }), buf = await blob.arrayBuffer();
      cache.delete(m.iid); // ảnh xuất xong thì giải phóng bộ nhớ
      self.postMessage({ id: m.id, ok: true, buf, w: fin.width, h: fin.height }, [buf]);
    } else if (m.type === 'prev') {
      // bản xem trước: giữ ảnh nền + bộ nhớ đệm của 3 ảnh gần nhất → chuyển qua lại giữa các ảnh gần như tức thì
      let e = pv.get(m.iid);
      if (m.base) { e = { bk: m.bk, base: m.base, ak: e?.ak, ai: e?.ai, cache: {}, dcache: {}, dbase: null }; }
      if (e && m.ai !== undefined) { e.ai = m.ai; e.ak = m.ak; }
      if (!e || e.bk !== m.bk || e.ak !== m.ak) return self.postMessage({ id: m.id, ok: true, need: true });
      pv.delete(m.iid); pv.set(m.iid, e); while (pv.size > 3) pv.delete(pv.keys().next().value);
      let src = e.base, c = e.cache;
      if (m.draft) { // bản nháp nửa cỡ khi đang kéo thanh trượt / tô cọ
        if (!e.dbase) { const w = Math.round(src.width / 2), h = Math.round(src.height / 2), a = new OffscreenCanvas(src.width, src.height); a.getContext('2d').putImageData(src, 0, 0); const d = new OffscreenCanvas(w, h), dg = d.getContext('2d', { willReadFrequently: true }); dg.imageSmoothingQuality = 'high'; dg.drawImage(a, 0, 0, w, h); e.dbase = dg.getImageData(0, 0, w, h); }
        src = e.dbase; c = e.dcache;
      }
      const o = E.render(src, e.ai, m.p, { ...m.env, fast: !!m.draft }, c);
      if (m.warm) return self.postMessage({ id: m.id, ok: true });
      const t = new OffscreenCanvas(o.width, o.height); t.getContext('2d').putImageData(o, 0, 0);
      const bmp = t.transferToImageBitmap(), hist = m.draft ? null : E.histogram(o);
      self.postMessage({ id: m.id, ok: true, bmp, hist }, [bmp]);
    } else if (m.type === 'forget') { cache.delete(m.iid); pv.delete(m.iid); }
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String(err?.message || err) });
  }
};
