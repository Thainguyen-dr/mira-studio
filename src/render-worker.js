// Mira Studio — luồng vẽ riêng: vẽ nét gốc khi phóng to và xuất ảnh độ phân giải cao,
// để giao diện không bị đơ / giật trong lúc xử lý nặng.
import * as E from './engine.js';

// Ảnh gốc đã áp các thao tác chỉnh tay — giữ tối đa 2 ảnh cho đỡ tốn bộ nhớ
const cache = new Map(), pv = new Map(); let zs = null;
// các thanh phải dựng bản đồ riêng (mất vài trăm mili giây ở lần đầu): lần kéo đầu tiên dùng bản nháp
const HEAVY = new Set(['acne', 'body', 'smooth', 'even', 'db', 'wrinkle', 'shine', 'pitS', 'strM', 'skinFin', 'eyeBag', 'dblChin', 'sculpt', 'ivory', 'whiten', 'skinGuard', 'strayH', 'glare', 'teethFix', 'structure', 'wrFore', 'wrFrown', 'wrEye', 'wrSmile', 'wrNeck', 'irisL', 'eyeWhite', 'eyeVein', 'catchl', 'mkLip', 'mkGloss', 'mkBlush', 'mkShadow', 'mkLiner', 'mkBrow', 'mkContour', 'mkHigh', 'mkOmbre', 'mkLipLine', 'mkLash', 'mkAegyo', 'hairL', 'hairShine', 'hairD', 'hairGrey', 'hairDye']);
async function fullImage(m) {
  const key = m.opsKey + '|' + m.max;
  let e = cache.get(m.iid);
  if (!e || e.key !== key) {
    const bmp = await createImageBitmap(m.file, { imageOrientation: 'from-image' }), s = Math.min(1, m.max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s), c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close();
    if (m.ops?.length) { const d = g.getImageData(0, 0, w, h); for (const op of m.ops) E.applyOp(d, op); g.putImageData(d, 0, 0); }
    e = { key, c }; cache.delete(m.iid); cache.set(m.iid, e);
    while (cache.size > (m.one ? 1 : 2)) cache.delete(cache.keys().next().value);
  }
  return e.c;
}

// Xuất 16-bit: ảnh nền lấy từ RAW / TIFF 16-bit nếu có (m.px16), mọi bước tính bằng số thực, chỉ làm tròn đúng 1 lần ở cuối
async function exportDeep(m) {
  let w, h, base; const opt = { willReadFrequently: true, colorType: 'float16' }, P = m.px16;
  if (P) { const s = new Uint16Array(P.data), n = P.w * P.h, k = Math.min(1, m.max / Math.max(P.w, P.h)); w = Math.round(P.w * k); h = Math.round(P.h * k);
    const d = new Float16Array(n * 4), f = k < 1 ? 1 / 65535 : 1 / 257, a = k < 1 ? 1 : 255; for (let i = 0, j = 0; j < n * 4; i += 3, j += 4) { d[j] = s[i] * f; d[j + 1] = s[i + 1] * f; d[j + 2] = s[i + 2] * f; d[j + 3] = a; }
    if (k < 1) { const a0 = new OffscreenCanvas(P.w, P.h); a0.getContext('2d', opt).putImageData(new ImageData(d, P.w, P.h, { pixelFormat: 'rgba-float16' }), 0, 0); const c = new OffscreenCanvas(w, h), g = c.getContext('2d', opt); g.imageSmoothingQuality = 'high'; g.drawImage(a0, 0, 0, w, h); base = { width: w, height: h, data: E.getDeep(g, w, h) }; }
    else base = { width: w, height: h, data: d }; m.px16 = null; }
  else { const bmp = await createImageBitmap(m.file, { imageOrientation: 'from-image' }), k = Math.min(1, m.max / Math.max(bmp.width, bmp.height)); w = Math.round(bmp.width * k); h = Math.round(bmp.height * k); const c = new OffscreenCanvas(w, h), g = c.getContext('2d', opt); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close(); base = { width: w, height: h, data: E.getDeep(g, w, h) }; }
  for (const op of m.ops || []) E.applyOp(base, op);
  const o = E.renderFit(base, m.ai, m.p, m.env).data, cr = m.p?.crop, X0 = cr ? Math.round(cr.x0 * w) : 0, Y0 = cr ? Math.round(cr.y0 * h) : 0, cw = cr ? Math.max(1, Math.round(cr.x1 * w) - X0) : w, ch = cr ? Math.max(1, Math.round(cr.y1 * h) - Y0) : h;
  if (m.bits === 16) { const n = m.p.bgmode === 'transparent' ? 4 : 3, q = new Uint16Array(cw * ch * n); for (let y = 0, k = 0; y < ch; y++) for (let x = 0, i = ((Y0 + y) * w + X0) * 4; x < cw; x++, i += 4) for (let c = 0; c < n; c++) q[k++] = o[i + c] * 257 + .5; return { buf: q.buffer, w: cw, h: ch, ch: n }; }
  const id = new ImageData(cw, ch), D = id.data; let sd = 1; // 8-bit: rải làm tròn ngẫu nhiên → bầu trời, phông trơn không lộ vệt bậc thang
  for (let y = 0, k = 0; y < ch; y++) for (let x = 0, i = ((Y0 + y) * w + X0) * 4; x < cw; x++, i += 4, k += 4) { sd ^= sd << 13; sd ^= sd >>> 17; sd ^= sd << 5; const z = (sd & 1023) / 1024; D[k] = Math.floor(o[i] + z); D[k + 1] = Math.floor(o[i + 1] + z); D[k + 2] = Math.floor(o[i + 2] + z); D[k + 3] = o[i + 3]; }
  const c = new OffscreenCanvas(cw, ch); c.getContext('2d').putImageData(id, 0, 0); return { buf: await (await c.convertToBlob({ type: m.mime, quality: m.quality })).arrayBuffer(), w: cw, h: ch };
}

self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'hi') {
      // vẽ phần đang nhìn thấy (n0..n1 tỉ lệ 0..1) ở mật độ điểm ảnh của màn hình (dpp = điểm ảnh màn hình trên 1 điểm ảnh xem trước)
      const full = await fullImage(m), s = full.width / m.prevW, k = Math.min(1, m.dpp / s);
      const W = Math.round(full.width * k), H = Math.round(full.height * k);
      const ox = Math.max(0, Math.floor(m.n[0] * W)), oy = Math.max(0, Math.floor(m.n[1] * H)), cw = Math.min(W - ox, Math.ceil((m.n[2] - m.n[0]) * W) + 2), ch = Math.min(H - oy, Math.ceil((m.n[3] - m.n[1]) * H) + 2);
      if (cw < 4 || ch < 4) return self.postMessage({ id: m.id, ok: false, error: 'empty' });
      const T = m.p?.tallS > 0 ? E.tallMap(m.ai, W, H, m.p) : null, sy = T ? Math.max(0, Math.floor(T(oy / H) * H) - 3) : oy, sh0 = T ? Math.min(H, Math.ceil(T((oy + ch) / H) * H) + 4) - sy : ch; // tăng chiều cao: lấy đúng dải hàng sẽ dời vào khung nhìn
      const t = new OffscreenCanvas(cw, sh0), g = t.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high'; g.drawImage(full, ox / k, sy / k, cw / k, sh0 / k, 0, 0, cw, sh0);
      let env = m.env; if (m.p?.sculpt > 0 || m.p?.ivory > 0 || m.p?.whiten > 0 || m.p?.skinGuard > 0 || m.p?.smooth > 0 || m.p?.even > 0 || m.p?.hairDye > 0) { const z = Math.min(1, 720 / Math.max(full.width, full.height)), sw = Math.max(8, Math.round(full.width * z)), sh = Math.max(8, Math.round(full.height * z)), a = new OffscreenCanvas(sw, sh).getContext('2d', { willReadFrequently: true }); a.imageSmoothingQuality = 'high'; a.drawImage(full, 0, 0, sw, sh); const sm = a.getImageData(0, 0, sw, sh); env = { ...env, ...(m.p.sculpt > 0 || m.p.ivory > 0 || m.p.whiten > 0 || m.p.skinGuard > 0 || m.p.smooth > 0 || m.p.even > 0 ? { sc: E.sculptOf(sm, m.ai, (m.p.skinKeep || 0) / 100) } : null), ...(m.p.hairDye > 0 ? { hl: E.hairLitOf(sm, m.ai) } : null) }; /* phóng sát vẫn biết cả ảnh sáng cỡ nào */ }
      if (m.p?.glare > 0 && m.ai?.faces?.length) { const z = Math.min(1, 2000 / Math.max(full.width, full.height)), a = new OffscreenCanvas(Math.round(full.width * z), Math.round(full.height * z)).getContext('2d', { willReadFrequently: true }); a.imageSmoothingQuality = 'high'; a.drawImage(full, 0, 0, a.canvas.width, a.canvas.height); env = { ...env, gls: E.glassesOf(a.getImageData(0, 0, a.canvas.width, a.canvas.height), m.ai) }; }
      let im = E.render(g.getImageData(0, 0, cw, sh0), m.ai, T ? { ...m.p, tallS: 0 } : m.p, env, null, { W, H, ox, oy: sy }); if (T) { im = E.tallRows(im, T, H, sy, oy, ch); t.height = ch; } g.putImageData(im, 0, 0);
      const bmp = t.transferToImageBitmap();
      self.postMessage({ id: m.id, ok: true, bmp, rect: [ox / W, oy / H, (ox + cw) / W, (oy + ch) / H] }, [bmp]);
    } else if (m.type === 'export' && (m.px16 || m.bits === 16)) { cache.delete(m.iid); const r = await exportDeep(m); self.postMessage({ id: m.id, ok: true, ...r }, [r.buf]);
    } else if (m.type === 'export') {
      const t0 = performance.now(), full = await fullImage(m), w = full.width, h = full.height, g = full.getContext('2d', { willReadFrequently: true });
      const out = new OffscreenCanvas(w, h), og = out.getContext('2d'), t1 = performance.now(), id0 = g.getImageData(0, 0, w, h);
      og.putImageData(E.renderFit(id0, m.ai, m.p, m.env), 0, 0); const t2 = performance.now();
      let fin = out; const cr = m.p?.crop; // cắt ảnh (Crop) — chỉ áp lúc xuất, ảnh gốc vẫn còn nguyên
      if (cr) { const X0 = Math.round(cr.x0 * w), Y0 = Math.round(cr.y0 * h), cw = Math.max(1, Math.round(cr.x1 * w) - X0), ch = Math.max(1, Math.round(cr.y1 * h) - Y0); fin = new OffscreenCanvas(cw, ch); fin.getContext('2d').drawImage(out, X0, Y0, cw, ch, 0, 0, cw, ch); }
      const blob = await fin.convertToBlob({ type: m.mime, quality: m.quality }), buf = await blob.arrayBuffer();
      cache.delete(m.iid); // ảnh xuất xong thì giải phóng bộ nhớ
      self.postMessage({ id: m.id, ok: true, buf, w: fin.width, h: fin.height, tm: [t1 - t0, t2 - t1, performance.now() - t2].map(Math.round) }, [buf]);
    } else if (m.type === 'prev') {
      // bản xem trước: giữ ảnh nền + bộ nhớ đệm của 3 ảnh gần nhất → chuyển qua lại giữa các ảnh gần như tức thì
      let e = pv.get(m.iid);
      if (m.base) { e = { bk: m.bk, base: m.base, ak: e?.ak, ai: e?.ai, cache: {}, dcache: {}, dbase: null }; }
      if (e && m.ai !== undefined) { e.ai = m.ai; e.ak = m.ak; }
      if (!e || e.bk !== m.bk || e.ak !== m.ak) return self.postMessage({ id: m.id, ok: true, need: true });
      pv.delete(m.iid); pv.set(m.iid, e); while (pv.size > 3) pv.delete(pv.keys().next().value);
      if (m.tint) { const A = E.personAlpha(e.base, e.ai, m.p, e.cache); if (!A) return self.postMessage({ id: m.id, ok: true }); const b = await createImageBitmap(E.tintAlpha(A, e.base.width, e.base.height, m.tint)); return self.postMessage({ id: m.id, ok: true, bmp: b }, [b]); }
      let src = e.base, c = e.cache;
      // Đang kéo thanh: máy vẽ kịp thì hiện luôn bản nét, không thì bản nháp nửa cỡ. Chỉ dùng bản nét khi các bước đang bật đã được tính sẵn ở cỡ đó
      const on = Object.keys(m.p).filter(k => HEAVY.has(k) && m.p[k]), full = m.draft && e.fk && e.ms * 4.2 < (e.was ? 70 : 45) && on.every(k => e.fk.has(k)); e.was = !!full;
      const half = m.draft && !full, t0 = performance.now();
      if (half) { // bản nháp nửa cỡ khi đang kéo thanh trượt / tô cọ
        if (!e.dbase) { const w = Math.round(src.width / 2), h = Math.round(src.height / 2), a = new OffscreenCanvas(src.width, src.height); a.getContext('2d').putImageData(src, 0, 0); const d = new OffscreenCanvas(w, h), dg = d.getContext('2d', { willReadFrequently: true }); dg.imageSmoothingQuality = 'high'; dg.drawImage(a, 0, 0, w, h); e.dbase = dg.getImageData(0, 0, w, h); }
        src = e.dbase; c = e.dcache;
      }
      const o = E.render(src, e.ai, m.p, { ...m.env, fast: !!half }, c); const dt = performance.now() - t0; if (half) e.ms = dt; else if (full) e.ms = dt / 4.2; else e.fk = new Set([...(e.fk || []), ...on]);
      if (m.warm) return self.postMessage({ id: m.id, ok: true });
      const t = new OffscreenCanvas(o.width, o.height); t.getContext('2d').putImageData(o, 0, 0);
      const bmp = t.transferToImageBitmap(), hist = m.draft ? null : E.histogram(o);
      const fld = half ? null : [c.field, c.body, c.limb].filter(Boolean).flat().map(R => ({ ...R, DX: R.DX.slice(), DY: R.DY.slice() })); self.postMessage({ id: m.id, ok: true, bmp, hist, fld }, [bmp, ...(fld || []).flatMap(R => [R.DX.buffer, R.DY.buffer])]);
    } else if (m.type === 'load') { await fullImage({ ...m, one: m.one }); self.postMessage({ id: m.id, ok: true }); // nạp sẵn ảnh gốc khi rảnh
    } else if (m.type === 'zset') { // luồng làm nét nhanh: chỉ giữ đúng ảnh đang xem
      if (zs?.iid !== m.iid || (m.file && zs.key !== m.key)) { const o = zs; zs = { iid: m.iid, key: m.key, base: o?.iid === m.iid ? o.base : null, lc: o?.iid === m.iid ? o.lc : null, fld: null, tall: null, full: m.file ? fullImage({ ...m, one: 1, opsKey: m.key }) : null }; zs.full?.catch(() => {}); }
      if (m.base) zs.base = m.base; if (m.shot) { zs.lc?.close?.(); zs.lc = m.shot; zs.fld = m.fld; zs.tall = m.tall; } if (zs.full) await zs.full; self.postMessage({ id: m.id, ok: true });
    } else if (m.type === 'zq') {
      // Nét nhanh: bản xem trước đã làm đẹp + chi tiết nhỏ lấy thẳng từ ảnh gốc. Hiện trong tích tắc, bản làm đẹp đủ độ phân giải thay vào sau
      const e = zs, bad = () => self.postMessage({ id: m.id, ok: false, error: 'empty' }); if (e?.iid !== m.iid || !e.lc || !e.base || !e.full) return bad();
      const full = await e.full, s = full.width / m.prevW, k = Math.min(1, m.dpp / s), W = Math.round(full.width * k), H = Math.round(full.height * k), ox = Math.max(0, Math.floor(m.n[0] * W)), oy = Math.max(0, Math.floor(m.n[1] * H)), cw = Math.min(W - ox, Math.ceil((m.n[2] - m.n[0]) * W) + 2), ch = Math.min(H - oy, Math.ceil((m.n[3] - m.n[1]) * H) + 2);
      if (cw < 4 || ch < 4 || zs !== e) return bad(); const TA = e.tall, T = TA && (v => { const q = Math.max(0, Math.min(1, v)) * (TA.length - 1), i = Math.min(TA.length - 2, q | 0); return TA[i] + (TA[i + 1] - TA[i]) * (q - i); });
      const fld = e.fld || [], kx = e.base.width / W, sy = T ? Math.max(0, Math.floor(T(oy / H) * H) - 3) : oy, sh = T ? Math.min(H, Math.ceil(T((oy + ch) / H) * H) + 4) - sy : ch, t = new OffscreenCanvas(cw, ch), g = t.getContext('2d', { willReadFrequently: true });
      const cut = (src, f, y0, hh) => { const c = hh === ch ? g : new OffscreenCanvas(cw, hh).getContext('2d', { willReadFrequently: true }); c.globalCompositeOperation = 'copy'; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = f ? 'high' : 'medium'; const a = src.width / W, b = src.height / H; c.drawImage(src, ox * a, y0 * b, cw * a, hh * b, 0, 0, cw, hh); return c.getImageData(0, 0, cw, hh); };
      const B = cut(e.base, 0, sy, sh).data, O = cut(full, k < .6, sy, sh).data, out = cut(e.lc, 0, oy, ch), D = out.data;
      if (!fld.length && !T) for (let i = 0; i < D.length; i += 4) { D[i] += O[i] - B[i]; D[i + 1] += O[i + 1] - B[i + 1]; D[i + 2] += O[i + 2] - B[i + 2]; }
      else for (let y = 0, i = 0; y < ch; y++) { const yy = T ? T((y + oy + .5) / H) * H - .5 : y + oy, py = Math.round((yy + .5) * kx - .5); for (let x = 0; x < cw; x++, i += 4) { let u = x, v = yy - sy; if (fld.length) { const px = Math.round((x + ox + .5) * kx - .5); for (const R of fld) if (px >= R.x0 && px <= R.x1 && py >= R.y0 && py <= R.y1) { const q = (py - R.y0) * R.rw + px - R.x0; u += R.DX[q] / kx; v += R.DY[q] / kx; } } u = Math.round(u); v = Math.round(v); if (u < 0 || v < 0 || u >= cw || v >= sh) continue; const o = (v * cw + u) * 4; D[i] += O[o] - B[o]; D[i + 1] += O[o + 1] - B[o + 1]; D[i + 2] += O[o + 2] - B[o + 2]; } } // chỉnh dáng, tăng chiều cao: chi tiết gốc dời theo đúng chỗ bản xem trước đã dời
      g.putImageData(out, 0, 0); const bmp = t.transferToImageBitmap(); self.postMessage({ id: m.id, ok: true, bmp, rect: [ox / W, oy / H, (ox + cw) / W, (oy + ch) / H], top: full.width / m.prevW }, [bmp]);
    } else if (m.type === 'forget') { cache.delete(m.iid); pv.delete(m.iid); }
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String(err?.message || err) });
  }
};
