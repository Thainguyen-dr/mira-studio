// Mira Studio — bộ "rửa" ảnh RAW (Sony ARW, Canon CR3, Nikon NEF, Fujifilm RAF, DNG…)
// Dùng bộ giải mã RAW của macOS (Core Image) và tính toàn bộ bằng số thực trên dữ liệu cảm biến gốc,
// nên kéo lại được chi tiết vùng cháy sáng / vùng tối mà ảnh JPEG đã mất.
// Chạy thường trực, giao tiếp qua stdin/stdout, mỗi dòng một JSON:
//   vào: {"id":1,"path":"/…/a.arw","out":"/…/o.jpg","max":2000,"p":{"exp":0,"temp":5200,"tint":0,"hl":0,"sh":0,"nrL":0,"nrC":0,"sharp":0,"lens":1,"boost":1}}
//   ra : {"id":1,"ok":true,"w":…,"h":…,"fw":…,"fh":…,"temp":<theo máy>,"tint":…,"ms":…}
// Tệp đang mở được giữ lại → kéo thanh trượt lần sau chỉ mất vài chục mili-giây.
import Foundation
import CoreImage
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

func say(_ d: [String: Any]) {
  if let j = try? JSONSerialization.data(withJSONObject: d), let s = String(data: j, encoding: .utf8) { print(s); fflush(stdout) }
}
let lin = CGColorSpace(name: CGColorSpace.extendedLinearSRGB)!, srgb = CGColorSpace(name: CGColorSpace.sRGB)!
let ctx = CIContext(options: [.workingColorSpace: lin, .cacheIntermediates: true])
var cache: [String: (f: CIRAWFilter, t: Double, tint: Double)] = [:], order: [String] = []

@inline(__always) func enc(_ v: Float) -> UInt8 {
  let c = max(0, min(1, v)); let s = c <= 0.0031308 ? c * 12.92 : 1.055 * powf(c, 1 / 2.4) - 0.055
  return UInt8(max(0, min(255, s * 255 + 0.5)))
}

// ── Màu theo máy ảnh ──
// Mỗi tệp RAW đều kèm một ảnh JPEG do chính máy ảnh tạo ra. So ảnh đó với bản rửa trung tính của cùng tấm RAW → suy ra cách
// hãng máy pha màu và tương phản, rồi áp công thức đó lên dữ liệu RAW đầy đủ. Không cần bảng màu riêng cho từng hãng máy.
let LN = 33
struct Look { let cam: [Float]?; let note: String } // cam: bảng màu LN³×3 trên giá trị đã mã hóa gamma
var looks: [String: Look] = [:], lookOrder: [String] = []
@inline(__always) func g1(_ v: Float) -> Float { let c = max(0, min(1, v)); return c <= 0.0031308 ? c * 12.92 : 1.055 * powf(c, 1 / 2.4) - 0.055 }
func small(_ i: CIImage, _ w: Int, _ h: Int) -> [Float] { // thu về đúng w×h, sRGB tuyến tính
  let e = i.extent, a = i.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY)).clampedToExtent().applyingFilter("CILanczosScaleTransform", parameters: ["inputScale": Double(h) / e.height, "inputAspectRatio": (Double(w) / e.width) / (Double(h) / e.height)])
  var b = [Float](repeating: 0, count: w * h * 4); ctx.render(a, toBitmap: &b, rowBytes: w * 16, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .RGBAf, colorSpace: lin); return b
}
func soften(_ b: [Float], _ w: Int, _ h: Int, _ k: Int) -> [Float] { // trung bình ô (2k+1)² → bỏ nhiễu và lệch vài điểm ảnh, rồi mã hóa gamma
  var o = [Float](repeating: 0, count: w * h * 3), t = o
  for c in 0..<3 { for y in 0..<h { for x in 0..<w { var s: Float = 0; for d in -k...k { s += b[(y * w + max(0, min(w - 1, x + d))) * 4 + c] }; t[(y * w + x) * 3 + c] = s } } }
  let n = Float((2 * k + 1) * (2 * k + 1)); for c in 0..<3 { for y in 0..<h { for x in 0..<w { var s: Float = 0; for d in -k...k { s += t[(max(0, min(h - 1, y + d)) * w + x) * 3 + c] }; o[(y * w + x) * 3 + c] = g1(s / n) } } }
  return o
}
@inline(__always) func feat(_ r: Double, _ g: Double, _ b: Double, _ F: UnsafeMutablePointer<Double>) {
  F[0] = 1; F[1] = r; F[2] = g; F[3] = b; F[4] = r*r; F[5] = g*g; F[6] = b*b; F[7] = r*g; F[8] = g*b; F[9] = r*b
  F[10] = r*r*r; F[11] = g*g*g; F[12] = b*b*b; F[13] = r*r*g; F[14] = r*r*b; F[15] = g*g*r; F[16] = g*g*b; F[17] = b*b*r; F[18] = b*b*g; F[19] = r*g*b
}
func solve(_ A0: [Double], _ B0: [Double], _ n: Int) -> [Double]? { // Cholesky, 3 vế phải
  var L = A0, B = B0
  for i in 0..<n { for j in 0...i { var s = L[i*n+j]; for k in 0..<j { s -= L[i*n+k] * L[j*n+k] }; if i == j { if s <= 0 { return nil }; L[i*n+i] = s.squareRoot() } else { L[i*n+j] = s / L[j*n+j] } } }
  for c in 0..<3 { for i in 0..<n { var s = B[i*3+c]; for k in 0..<i { s -= L[i*n+k] * B[k*3+c] }; B[i*3+c] = s / L[i*n+i] }; for i in stride(from: n-1, through: 0, by: -1) { var s = B[i*3+c]; for k in (i+1)..<max(n, i+1) { s -= L[k*n+i] * B[k*3+c] }; B[i*3+c] = s / L[i*n+i] } }
  return B
}
// ── Màu Studio ── công thức pha màu chung cho mọi hãng máy: tương phản dịu, da ấm và sáng, màu đậm vừa phải.
// Suy ra từ phép đo trên hơn 300 ảnh chụp thật (hệ số tự khớp, không chép bảng màu của hãng nào).
let STUDIO: [Float] = bake([0.0033017,0.011274,0.019379,0.051748,-0.049261,-0.068864,-0.11095,-0.094992,-0.086491,0.079667,0.17207,0.18058], [0.0052262,-0.0061481,-0.013681,-0.032172,-0.0072993,0.040849,-0.059163,-0.069525,-0.091203,-0.021441,0.040857,0.033986,-0.052512,-0.029976,-0.04408,0.0029174,0.081851,0.12672,0.032813,-0.088632,0.078534,0.10781,0.069949,0.11857,0.014066,-0.025802,0.02033,0.24652,0.2016,-0.074062,-0.0062962,0.077766,0.10929,0.11232,0.026771,-0.013767,-0.044836,0.071103,-0.08286,0.18162,0.12806,0.15302,-0.11687,-0.24324,-0.26851,-0.21906,-0.17513,-0.21272,-0.16362,-0.14781,-0.15803,-0.032082,-0.068003,0.16114,0.087102,0.17505,0.14679,-0.072838,-0.055423,-0.088333])
func bake(_ m1: [Double], _ m3: [Double]) -> [Float] {
  var T = [Float](repeating: 0, count: LN * LN * LN * 3), F = [Double](repeating: 0, count: 20); let k = Double(LN - 1)
  for r in 0..<LN { for g in 0..<LN { for b in 0..<LN { let c = [Double(r) / k, Double(g) / k, Double(b) / k], i = ((r * LN + g) * LN + b) * 3; feat(c[0], c[1], c[2], &F)
    for q in 0..<3 { var v = c[q]; for n in 0..<4 { v += F[n] * m1[n*3+q] }; for n in 0..<20 { v += F[n] * m3[n*3+q] }; T[i+q] = Float(v) } } } }
  return T
}
func learn(_ path: String) -> Look {
  if let l = looks[path] { return l }
  func done(_ l: Look) -> Look { looks[path] = l; lookOrder.append(path); if lookOrder.count > 400 { looks[lookOrder.removeFirst()] = nil }; return l }
  guard let f = CIRAWFilter(imageURL: URL(fileURLWithPath: path)), var pv = f.previewImage, max(pv.extent.width, pv.extent.height) >= 480 else { return done(Look(cam: nil, note: "không có ảnh máy")) }
  f.scaleFactor = Float(480 / max(f.nativeSize.width, f.nativeSize.height)); f.sharpnessAmount = 0; f.extendedDynamicRangeAmount = 0
  guard let raw = f.outputImage else { return done(Look(cam: nil, note: "lỗi")) }
  let w = Int(raw.extent.width), h = Int(raw.extent.height), A = soften(small(raw, w, h), w, h, 2)
  // hướng xoay: ảnh kèm thường chưa xoay → thử các hướng hợp lệ, lấy hướng khớp nhất. Cắt giữa cho đúng tỉ lệ (có máy kèm ảnh 4:3 viền đen)
  var J: [Float] = [], bestE = Float.infinity; let land = raw.extent.width >= raw.extent.height
  for o in [CGImagePropertyOrientation.up, .down, .right, .left] {
    var q = pv.oriented(o); if (q.extent.width >= q.extent.height) != land { continue }
    let ra = raw.extent.width / raw.extent.height, e = q.extent, rq = e.width / e.height
    q = rq > ra ? q.cropped(to: CGRect(x: e.midX - e.height * ra / 2, y: e.minY, width: e.height * ra, height: e.height)) : q.cropped(to: CGRect(x: e.minX, y: e.midY - e.width / ra / 2, width: e.width, height: e.width / ra))
    let j = soften(small(q, w, h), w, h, 2); var s: Float = 0; for i in stride(from: 0, to: j.count, by: 7) { s += abs(j[i] - A[i]) }; if s < bestE { bestE = s; J = j }
  }
  pv = CIImage.empty(); if J.isEmpty { return done(Look(cam: nil, note: "lệch khung")) }
  let N = w * h; var cr = 0.0, cj = 0.0; for i in 0..<N { let a = i * 3; cr += Double(max(A[a], A[a+1], A[a+2]) - min(A[a], A[a+1], A[a+2])); cj += Double(max(J[a], J[a+1], J[a+2]) - min(J[a], J[a+1], J[a+2])) }
  if cj / Double(N) < 0.012 && cr > cj * 2.5 { return done(Look(cam: nil, note: "máy đặt đen trắng")) } // giữ màu
  var W = [Double](repeating: 1, count: N); func edge(_ i: Int) -> Double { let m = max(J[i*3], J[i*3+1], J[i*3+2]); return m > 0.985 || m < 0.012 ? 0.15 : 1 }
  for i in 0..<N { let x = i % w, y = i / w; W[i] = x < 6 || y < 6 || x >= w - 6 || y >= h - 6 ? 0 : edge(i) }
  let inside = W.map { $0 > 0 }; var m1 = [Double](), m3 = [Double](); var F = [Double](repeating: 0, count: 20)
  func fit(_ n: Int, _ anch: Double, _ base: [Double]?) -> [Double]? {
    var S = [Double](repeating: 0, count: n * n), T = [Double](repeating: 0, count: n * 3), tot = 0.0
    func add(_ r: Double, _ g: Double, _ b: Double, _ t: (Double, Double, Double), _ k: Double) { feat(r, g, b, &F); for i in 0..<n { let q = F[i] * k; for j in 0...i { S[i*n+j] += q * F[j] }; T[i*3] += q * t.0; T[i*3+1] += q * t.1; T[i*3+2] += q * t.2 } }
    for i in 0..<N where W[i] > 0 { let r = Double(A[i*3]), g = Double(A[i*3+1]), b = Double(A[i*3+2]); var t = (Double(J[i*3]) - r, Double(J[i*3+1]) - g, Double(J[i*3+2]) - b)
      if let m = base { t.0 -= m[0] + m[3]*r + m[6]*g + m[9]*b; t.1 -= m[1] + m[4]*r + m[7]*g + m[10]*b; t.2 -= m[2] + m[5]*r + m[8]*g + m[11]*b }; add(r, g, b, t, W[i]); tot += W[i] }
    let k = anch * tot / 729; for r in 0...8 { for g in 0...8 { for b in 0...8 { add(Double(r) / 8, Double(g) / 8, Double(b) / 8, (0, 0, 0), k) } } } // neo: vùng màu không có trong ảnh thì giữ gần nguyên
    for i in 0..<n { S[i*n+i] += tot * 1e-6; for j in 0..<i { S[j*n+i] = S[i*n+j] } }
    return solve(S, T, n)
  }
  func ap(_ r: Double, _ g: Double, _ b: Double) -> (Double, Double, Double) { feat(r, g, b, &F); var o = [r, g, b]; for i in 0..<4 { for c in 0..<3 { o[c] += F[i] * m1[i*3+c] } }; for i in 0..<20 { for c in 0..<3 { o[c] += F[i] * m3[i*3+c] } }; return (o[0], o[1], o[2]) }
  var med = 0.0
  for _ in 0..<3 { guard let a = fit(4, 0.018, nil), let b = fit(20, 0.06, a) else { return done(Look(cam: nil, note: "không khớp")) }; m1 = a; m3 = b
    var R = [Double](repeating: 0, count: N); for i in 0..<N where inside[i] { let p = ap(Double(A[i*3]), Double(A[i*3+1]), Double(A[i*3+2])); let x = p.0 - Double(J[i*3]), y = p.1 - Double(J[i*3+1]), z = p.2 - Double(J[i*3+2]); R[i] = (x*x + y*y + z*z).squareRoot() }
    var q = [Double](); for i in stride(from: 0, to: N, by: 5) where inside[i] { q.append(R[i]) }; q.sort(); med = q[q.count / 2]; let s = med * 2.5 + 1e-4; for i in 0..<N where inside[i] { W[i] = edge(i) / (1 + (R[i] / s) * (R[i] / s)) } }
  if med > 0.09 { return done(Look(cam: nil, note: "lệch quá nhiều")) }
  var last = -1.0; for i in 0...32 { let v = Double(i) / 32, p = ap(v, v, v), l = p.0 * 0.21 + p.1 * 0.72 + p.2 * 0.07; if l < last - 0.004 { return done(Look(cam: nil, note: "đường sáng gãy")) }; last = max(last, l) }
  let T = bake(m1, m3)
  return done(Look(cam: T, note: String(format: "%.3f", med)))
}
@inline(__always) func lut3(_ T: UnsafePointer<Float>, _ r: Float, _ g: Float, _ b: Float) -> (Float, Float, Float) { // nội suy tứ diện: mịn, không ám màu ở vùng xám
  let k = Float(LN - 1), R = r * k, G = g * k, B = b * k, i = min(LN - 2, Int(R)), j = min(LN - 2, Int(G)), l = min(LN - 2, Int(B)), x = R - Float(i), y = G - Float(j), z = B - Float(l)
  let sr = LN * LN * 3, sg = LN * 3, sb = 3, p = i * sr + j * sg + l * sb, q = p + sr + sg + sb; var a = 0, c = 0, u: Float = 0, v: Float = 0, w: Float = 0
  if x >= y { if y >= z { a = sr; c = sr + sg; u = x; v = y; w = z } else if x >= z { a = sr; c = sr + sb; u = x; v = z; w = y } else { a = sb; c = sb + sr; u = z; v = x; w = y } }
  else { if z >= y { a = sb; c = sb + sg; u = z; v = y; w = x } else if z >= x { a = sg; c = sg + sb; u = y; v = z; w = x } else { a = sg; c = sg + sr; u = y; v = x; w = z } }
  let k0 = 1 - u, k1 = u - v, k2 = v - w
  return (T[p] * k0 + T[p+a] * k1 + T[p+c] * k2 + T[q] * w, T[p+1] * k0 + T[p+a+1] * k1 + T[p+c+1] * k2 + T[q+1] * w, T[p+2] * k0 + T[p+a+2] * k1 + T[p+c+2] * k2 + T[q+2] * w)
}

func develop(_ R: [String: Any]) throws -> [String: Any] {
  let t0 = Date()
  guard let path = R["path"] as? String, let outP = R["out"] as? String else { throw NSError(domain: "args", code: 1) }
  let P = R["p"] as? [String: Any] ?? [:], maxSide = (R["max"] as? NSNumber)?.doubleValue ?? 0
  func num(_ k: String, _ d: Double) -> Double { (P[k] as? NSNumber)?.doubleValue ?? d }
  let key = path + "|" + String(Int(maxSide))
  if !FileManager.default.fileExists(atPath: path) { throw NSError(domain: "missing", code: 2) }
  if cache[key] == nil {
    guard let f = CIRAWFilter(imageURL: URL(fileURLWithPath: path)) else { throw NSError(domain: "unsupported", code: 3) }
    cache[key] = (f, Double(f.neutralTemperature), Double(f.neutralTint)); order.append(key)
    if order.count > 4 { cache[order.removeFirst()] = nil }
    if maxSide > 0 { let s = maxSide / Double(max(f.nativeSize.width, f.nativeSize.height)); if s < 1 { f.scaleFactor = Float(s) } }
  }
  let (f, defT, defTint) = cache[key]!
  let hl = max(0, min(1, num("hl", 0) / 100)), sh = max(0, min(1, num("sh", 0) / 100))
  f.exposure = Float(num("exp", 0))
  f.neutralTemperature = Float(num("temp", defT)); f.neutralTint = Float(num("tint", defTint))
  f.boostAmount = Float(max(0, min(1, num("boost", 1))))
  if f.isLuminanceNoiseReductionSupported { f.luminanceNoiseReductionAmount = Float(num("nrL", 0) / 100) }
  if f.isColorNoiseReductionSupported { f.colorNoiseReductionAmount = Float(0.1 + num("nrC", 0) / 100 * 0.9) }
  if f.isSharpnessSupported { f.sharpnessAmount = Float(num("sharp", 0) / 100) }
  if f.isLensCorrectionSupported { f.isLensCorrectionEnabled = num("lens", 1) > 0 }
  f.extendedDynamicRangeAmount = Float(hl > 0 ? 1 : 0) // giữ phần sáng vượt ngưỡng của cảm biến để kéo lại vùng cháy
  guard var img = f.outputImage else { throw NSError(domain: "decode", code: 4) }
  if sh > 0 || hl > 0, let hs = CIFilter(name: "CIHighlightShadowAdjust") { // nâng tối / hạ sáng theo vùng (cục bộ, không bệt ảnh)
    hs.setValue(img, forKey: kCIInputImageKey)
    hs.setValue(max(img.extent.width, img.extent.height) * 0.012, forKey: "inputRadius")
    hs.setValue(sh * 0.85, forKey: "inputShadowAmount")
    hs.setValue(1 - hl * 0.55, forKey: "inputHighlightAmount")
    if let o = hs.outputImage { img = o.cropped(to: img.extent) }
  }
  let W = Int(img.extent.width), H = Int(img.extent.height)
  let fb0 = UnsafeMutablePointer<Float>.allocate(capacity: W * H * 4); defer { fb0.deallocate() }
  ctx.render(img, toBitmap: fb0, rowBytes: W * 16, bounds: img.extent, format: .RGBAf, colorSpace: lin)
  // sửa méo theo bảng máy ảnh ghi trong tệp: điểm ở bán kính r lấy từ r × (1 + v/16384); phóng nhẹ để không hở góc
  var fb = fb0
  if let ld = P["ld"] as? [NSNumber], ld.count >= 11 {
    let n = ld.count, t = ld.map { Float($0.doubleValue) / 16384 }, cx = Float(W) / 2, cy = Float(H) / 2, R = sqrtf(cx * cx + cy * cy)
    func cor(_ r: Float) -> Float { let u = max(0, min(Float(n) - 1.001, r * Float(n - 1) - 0.5)), i = Int(u); return 1 + t[i] + (t[min(n - 1, i + 1)] - t[i]) * (u - Float(i)) }
    var mx: Float = 1; for k in 0...60 { let r = min(cx, cy) / R + (1 - min(cx, cy) / R) * Float(k) / 60; mx = max(mx, cor(r)) }
    let sc = 1 / mx, o = UnsafeMutablePointer<Float>.allocate(capacity: W * H * 4)
    DispatchQueue.concurrentPerform(iterations: H) { y in
      for x in 0..<W {
        let dx = (Float(x) + 0.5 - cx) * sc, dy = (Float(y) + 0.5 - cy) * sc, c = cor(sqrtf(dx * dx + dy * dy) / R), sx = dx * c + cx - 0.5, sy = dy * c + cy - 0.5, x0 = Int(floorf(sx)), y0 = Int(floorf(sy)), fx = sx - Float(x0), fy = sy - Float(y0)
        func w(_ f: Float) -> (Float, Float, Float, Float) { let a = f * f, b = a * f; return (-0.5 * b + a - 0.5 * f, 1.5 * b - 2.5 * a + 1, -1.5 * b + 2 * a + 0.5 * f, 0.5 * b - 0.5 * a) }
        let wx = w(fx), wy = w(fy); var r: Float = 0, g: Float = 0, b: Float = 0
        for j in 0..<4 { let yy = max(0, min(H - 1, y0 + j - 1)), kj = j == 0 ? wy.0 : j == 1 ? wy.1 : j == 2 ? wy.2 : wy.3; for i in 0..<4 { let q = (yy * W + max(0, min(W - 1, x0 + i - 1))) * 4, k = (i == 0 ? wx.0 : i == 1 ? wx.1 : i == 2 ? wx.2 : wx.3) * kj; r += fb0[q] * k; g += fb0[q + 1] * k; b += fb0[q + 2] * k } }
        let q = (y * W + x) * 4; o[q] = max(0, r); o[q + 1] = max(0, g); o[q + 2] = max(0, b); o[q + 3] = 1
      }
    }
    fb = o
  }
  defer { if fb != fb0 { fb.deallocate() } }
  // nén vùng sáng mềm (giữ màu): phần vượt ngưỡng k được ép êm xuống dưới 1.0 thay vì cắt thành trắng bệt
  let k = Float(1 - hl * 0.35), span = Float(1) - k, useHL = hl > 0
  // look: 0 trung tính (macOS) · 1 Studio · 2 theo máy ảnh (không suy ra được thì dùng Studio) ; amt: độ đậm 0–100
  let lk = Int(num("look", 0)), cam = lk > 0 ? Float(max(0, min(1, num("amt", 100) / 100))) : 0, look = cam > 0 && lk == 2 ? learn(path) : nil, LT = cam > 0 ? look?.cam ?? STUDIO : []
  if (P["deep"] as? NSNumber)?.boolValue == true { // 16-bit: ghi thẳng RGB 16-bit (sRGB) ra tệp tạm, không nén, không làm tròn về 8-bit
    let n = W * H * 3, op = UnsafeMutablePointer<UInt16>.allocate(capacity: n)
    LT.withUnsafeBufferPointer { lp in let T = lp.baseAddress, on = !LT.isEmpty
    DispatchQueue.concurrentPerform(iterations: H) { y in
      var i = y * W * 4, o = y * W * 3
      for _ in 0..<W {
        var r = fb[i], g = fb[i + 1], b = fb[i + 2]
        if useHL { let m = max(r, max(g, b)); if m > k { let mm = k + span * (1 - expf(-(m - k) / max(1e-4, span))); let s = mm / m; r *= s; g *= s; b *= s } }
        r = g1(r); g = g1(g); b = g1(b)
        if on, let T = T { let q = lut3(T, r, g, b); r += (q.0 - r) * cam; g += (q.1 - g) * cam; b += (q.2 - b) * cam }
        op[o] = UInt16(max(0, min(1, r)) * 65535 + 0.5); op[o + 1] = UInt16(max(0, min(1, g)) * 65535 + 0.5); op[o + 2] = UInt16(max(0, min(1, b)) * 65535 + 0.5)
        i += 4; o += 3
      }
    } }
    try Data(bytesNoCopy: op, count: n * 2, deallocator: .custom { p, _ in p.deallocate() }).write(to: URL(fileURLWithPath: outP))
    return ["ok": true, "w": W, "h": H, "ms": Int(Date().timeIntervalSince(t0) * 1000)]
  }
  let ob = UnsafeMutablePointer<UInt8>.allocate(capacity: W * H * 4)
  LT.withUnsafeBufferPointer { lp in let T = lp.baseAddress, on = !LT.isEmpty
  DispatchQueue.concurrentPerform(iterations: H) { y in
    var i = y * W * 4; var sd = UInt32(truncatingIfNeeded: y &* 73856093) | 1
    for _ in 0..<W {
      var r = fb[i], g = fb[i + 1], b = fb[i + 2]
      if useHL { let m = max(r, max(g, b)); if m > k { let mm = k + span * (1 - expf(-(m - k) / max(1e-4, span))); let s = mm / m; r *= s; g *= s; b *= s } }
      if on, let T = T {
        let er = g1(r), eg = g1(g), eb = g1(b), q = lut3(T, er, eg, eb); sd ^= sd << 13; sd ^= sd >> 17; sd ^= sd << 5; let dz = Float(sd & 0xffff) / 65536 // rải làm tròn: chuyển màu mịn, không bậc thang
        ob[i] = UInt8(max(0, min(255, (er + (q.0 - er) * cam) * 255 + dz))); ob[i + 1] = UInt8(max(0, min(255, (eg + (q.1 - eg) * cam) * 255 + dz))); ob[i + 2] = UInt8(max(0, min(255, (eb + (q.2 - eb) * cam) * 255 + dz)))
      } else { ob[i] = enc(r); ob[i + 1] = enc(g); ob[i + 2] = enc(b) }
      ob[i + 3] = 255
      i += 4
    }
  } }
  let data = Data(bytesNoCopy: ob, count: W * H * 4, deallocator: .custom { p, _ in p.deallocate() })
  guard let prov = CGDataProvider(data: data as CFData),
        let cg = CGImage(width: W, height: H, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: W * 4, space: srgb, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: prov, decode: nil, shouldInterpolate: false, intent: .defaultIntent),
        let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: outP) as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { throw NSError(domain: "encode", code: 5) }
  // fine: giữ trọn độ phân giải MÀU (4:4:4); mức thường ImageIO bỏ bớt 3/4 điểm màu, viền đỏ/xanh bị nhòe
  CGImageDestinationAddImage(dst, cg, [kCGImageDestinationLossyCompressionQuality: (P["fine"] as? NSNumber)?.boolValue == true ? 1.0 : maxSide > 0 ? 0.93 : 0.97] as CFDictionary)
  guard CGImageDestinationFinalize(dst) else { throw NSError(domain: "write", code: 6) }
  return ["ok": true, "w": W, "h": H, "fw": Int(f.nativeSize.width), "fh": Int(f.nativeSize.height), "temp": defT, "tint": defTint, "lens": f.isLensCorrectionSupported, "look": look?.note ?? "", "ms": Int(Date().timeIntervalSince(t0) * 1000)]
}

// Chép thông tin chụp (máy, ống kính, ngày giờ, thông số, tác giả) từ ảnh gốc sang ảnh vừa xuất, KHÔNG nén lại điểm ảnh.
// Vị trí GPS không chép (riêng tư khi giao ảnh cho khách). Hướng xoay đã áp vào điểm ảnh nên không chép.
//   vào: {"id":1,"meta":"/…/goc.arw","file":"/…/xuat.jpg"}
func shotMeta(_ from: String) -> (CGMutableImageMetadata, Int) {
  let m = CGImageMetadataCreateMutable(); var n = 0
  guard let s0 = CGImageSourceCreateWithURL(URL(fileURLWithPath: from) as CFURL, nil), let P = CGImageSourceCopyPropertiesAtIndex(s0, 0, nil) as? [CFString: Any] else { return (m, 0) }
  let skip: Set<String> = ["PixelXDimension", "PixelYDimension", "Orientation", "MakerNote", "UserComment", "ColorSpace", "ComponentsConfiguration", "FlashPixVersion", "ExifVersion", "Compression", "PhotometricInterpretation", "TileWidth", "TileLength", "Software"]
  for d in [kCGImagePropertyExifDictionary, kCGImagePropertyTIFFDictionary] {
    guard let D = P[d] as? [String: Any] else { continue }
    for (k, v) in D where !skip.contains(k) { if CGImageMetadataSetValueMatchingImageProperty(m, d, k as CFString, v as CFTypeRef) { n += 1 } }
  }
  if let A = P[kCGImagePropertyExifAuxDictionary] as? [String: Any], (P[kCGImagePropertyExifDictionary] as? [String: Any])?["LensModel"] == nil, let l = A["LensModel"] { if CGImageMetadataSetValueMatchingImageProperty(m, kCGImagePropertyExifDictionary, "LensModel" as CFString, l as CFTypeRef) { n += 1 } }
  if n > 0 { _ = CGImageMetadataSetValueMatchingImageProperty(m, kCGImagePropertyTIFFDictionary, kCGImagePropertyTIFFSoftware, "Mira Studio" as CFString) }
  return (m, n)
}
func copyMeta(_ from: String, _ file: String) throws -> [String: Any] {
  guard let s1 = CGImageSourceCreateWithURL(URL(fileURLWithPath: file) as CFURL, nil), let ty = CGImageSourceGetType(s1) else { throw NSError(domain: "meta-read", code: 1) }
  let (m, n) = shotMeta(from); if n == 0 { return ["ok": true, "n": 0] }
  let tmp = file + ".meta.tmp"; defer { try? FileManager.default.removeItem(atPath: tmp) }
  guard let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: tmp) as CFURL, ty, 1, nil) else { throw NSError(domain: "meta-write", code: 2) }
  var err: Unmanaged<CFError>?
  guard CGImageDestinationCopyImageSource(dst, s1, [kCGImageDestinationMetadata: m, kCGImageDestinationMergeMetadata: true] as CFDictionary, &err) else { throw NSError(domain: "meta-copy", code: 3) }
  _ = try FileManager.default.replaceItemAt(URL(fileURLWithPath: file), withItemAt: URL(fileURLWithPath: tmp))
  return ["ok": true, "n": n]
}

// Ảnh TIFF / PNG / HEIC nhiều hơn 8-bit → RGB 16-bit (sRGB). vào: {"id":1,"px16":"/…/a.tif","out":"/…/o.bin"}
func open16(_ p: String, _ out: String) throws -> [String: Any] {
  let u = URL(fileURLWithPath: p); guard let s = CGImageSourceCreateWithURL(u as CFURL, nil), let q = CGImageSourceCopyPropertiesAtIndex(s, 0, nil) as? [CFString: Any], (q[kCGImagePropertyDepth] as? Int ?? 8) > 8, let img = CIImage(contentsOf: u, options: [.applyOrientationProperty: true]) else { return ["ok": true, "w": 0, "h": 0] }
  let W = Int(img.extent.width), H = Int(img.extent.height); var b = [UInt16](repeating: 0, count: W * H * 4)
  ctx.render(img, toBitmap: &b, rowBytes: W * 8, bounds: img.extent, format: .RGBA16, colorSpace: srgb)
  var o = [UInt16](repeating: 0, count: W * H * 3); for i in 0..<W * H { o[i*3] = b[i*4]; o[i*3+1] = b[i*4+1]; o[i*3+2] = b[i*4+2] }
  try o.withUnsafeBytes { Data($0) }.write(to: URL(fileURLWithPath: out)); return ["ok": true, "w": W, "h": H]
}
// Ghi TIFF / PNG 16-bit. vào: {"id":1,"enc":"/…/px.bin","w":…,"h":…,"ch":3|4,"fmt":"tif"|"png","out":"/…/o.tif"}
func encode16(_ R: [String: Any]) throws -> [String: Any] {
  guard let p = R["enc"] as? String, let out = R["out"] as? String, let w = R["w"] as? Int, let h = R["h"] as? Int, let ch = R["ch"] as? Int, w > 0, h > 0, ch == 3 || ch == 4 else { throw NSError(domain: "args", code: 1) }
  let d = try Data(contentsOf: URL(fileURLWithPath: p), options: .mappedIfSafe); guard d.count == w * h * ch * 2 else { throw NSError(domain: "size", code: 2) }
  let info = CGBitmapInfo(rawValue: (ch == 4 ? CGImageAlphaInfo.last : CGImageAlphaInfo.none).rawValue | CGBitmapInfo.byteOrder16Little.rawValue), png = R["fmt"] as? String == "png"
  guard let prov = CGDataProvider(data: d as CFData), let cg = CGImage(width: w, height: h, bitsPerComponent: 16, bitsPerPixel: 16 * ch, bytesPerRow: w * ch * 2, space: srgb, bitmapInfo: info, provider: prov, decode: nil, shouldInterpolate: false, intent: .defaultIntent),
        let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: out) as CFURL, (png ? UTType.png : UTType.tiff).identifier as CFString, 1, nil) else { throw NSError(domain: "encode", code: 3) }
  CGImageDestinationAddImageAndMetadata(dst, cg, (R["from"] as? String).map { shotMeta($0).0 }, (png ? [:] : [kCGImagePropertyTIFFDictionary: [kCGImagePropertyTIFFCompression: 5]]) as CFDictionary) // 5 = LZW, không mất chi tiết
  guard CGImageDestinationFinalize(dst) else { throw NSError(domain: "write", code: 4) }
  return ["ok": true]
}

say(["ready": true])
while let line = readLine() {
  guard let R = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
  let id = R["id"] ?? 0
  if R["forget"] as? String != nil { let p = R["forget"] as! String; for k in cache.keys where k.hasPrefix(p + "|") { cache[k] = nil }; order.removeAll { $0.hasPrefix(p + "|") }; continue }
  autoreleasepool {
    do { var r = R["enc"] as? String != nil ? try encode16(R) : R["px16"] as? String != nil ? try open16(R["px16"] as! String, R["out"] as? String ?? "") : R["meta"] as? String != nil ? try copyMeta(R["meta"] as! String, R["file"] as? String ?? "") : try develop(R); r["id"] = id; say(r) }
    catch { say(["id": id, "ok": false, "error": (error as NSError).domain]) }
  }
}
