// Mira Studio — luồng mở ảnh: giải mã, thu về cỡ xem trước, làm hình nhỏ. Chạy riêng để mở cả buổi chụp mà giao diện không đứng.
const mk = (w, h) => new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
async function b64(blob) { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return 'data:image/jpeg;base64,' + btoa(s); }
self.onmessage = async ({ data: m }) => {
  try {
    const bmp = await createImageBitmap(m.file, { imageOrientation: 'from-image' }); let fw = m.fw || bmp.width, fh = m.fh || bmp.height; if ((fw > fh) !== (bmp.width > bmp.height) && bmp.width !== bmp.height) [fw, fh] = [fh, fw];
    const s = Math.min(1, m.max / Math.max(fw, fh)), w = m.w || Math.round(fw * s), h = m.h || Math.round(fh * s), c = mk(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close(); let thumb = null;
    if (m.thumb) { const t = mk(152, 200), z = Math.max(152 / w, 200 / h); t.getContext('2d').drawImage(c, (152 - w * z) / 2, (200 - h * z) / 2, w * z, h * z); thumb = await b64(await t.convertToBlob({ type: 'image/jpeg', quality: .8 })); }
    const px = g.getImageData(0, 0, w, h); self.postMessage({ id: m.id, ok: true, w, h, fw, fh, px, thumb }, [px.data.buffer]);
  } catch (e) { self.postMessage({ id: m.id, ok: false, error: e.message }); }
};
