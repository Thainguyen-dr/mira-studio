// Mira Studio — AI xóa vật chất lượng cao (FLUX.2 klein 4B + erase_v1, Core ML, chạy trên GPU chip Apple)
// Giao tiếp qua stdin/stdout, mỗi dòng một JSON (giống mira-erase):
//   vào: {"id":1,"img":"/…/in.png","out":"/…/out.png","seed":1,"steps":4}
//        img: ảnh 768×768, vùng cần vẽ lại đã tô xám (128,128,128)
//   ra : {"ready":true} · {"id":1,"progress":0.5} · {"id":1,"ok":true,"ms":20000} · {"id":1,"ok":false,"error":"…"}
import Foundation
import CoreML
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let N = 1024, G = N / 16, T = G * G, D = 128, TXT = 512, ED = 7680, Q = 48, QT = Q * Q, QN = Q * 16, K = QT * 2 // mô hình nhận 2 × 2304 mảnh: ảnh đang vẽ + ảnh mẫu
func say(_ d: [String: Any]) { if let j = try? JSONSerialization.data(withJSONObject: d), let s = String(data: j, encoding: .utf8) { print(s); fflush(stdout) } }
func bad(_ s: String) -> NSError { NSError(domain: s, code: 1) }
let rgb = CGColorSpaceCreateDeviceRGB()
// đọc ảnh 768 → đặt vào góc trên trái khung 1024 của bộ mã hóa, phần thừa soi gương cho liền mạch
func loadRGBA(_ path: String) throws -> [UInt8] {
  guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { throw bad("img") }
  var p = [UInt8](repeating: 0, count: QN * QN * 4), px = [UInt8](repeating: 255, count: N * N * 4)
  let c = CGContext(data: &p, width: QN, height: QN, bitsPerComponent: 8, bytesPerRow: QN * 4, space: rgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  c.interpolationQuality = .high; c.draw(img, in: CGRect(x: 0, y: 0, width: QN, height: QN))
  for y in 0..<N { let v = y < QN ? y : 2 * QN - 2 - y; for x in 0..<N { let u = x < QN ? x : 2 * QN - 2 - x; for k in 0..<4 { px[(y * N + x) * 4 + k] = p[(v * QN + u) * 4 + k] } } }
  return px
}
func savePNG(_ px: [UInt8], _ path: String) throws {
  var p = px
  let c = CGContext(data: &p, width: QN, height: QN, bitsPerComponent: 8, bytesPerRow: QN * 4, space: rgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  guard let img = c.makeImage(), let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil) else { throw bad("png") }
  CGImageDestinationAddImage(dst, img, nil); if !CGImageDestinationFinalize(dst) { throw bad("png") }
}
func arr(_ shape: [Int], _ t: MLMultiArrayDataType) -> MLMultiArray { try! MLMultiArray(shape: shape.map { NSNumber(value: $0) }, dataType: t) }
func fill(_ a: MLMultiArray, _ v: [Float], _ off: Int = 0) { // mảng tự cấp phát: xếp liền nhau
  a.withUnsafeMutableBytes { p, _ in if a.dataType == .float16 { let f = p.bindMemory(to: Float16.self); for i in 0..<v.count { f[off + i] = Float16(v[i]) } } else { let f = p.bindMemory(to: Float.self); for i in 0..<v.count { f[off + i] = v[i] } } }
}
func floats(_ a: MLMultiArray) -> [Float] { // đọc theo đúng bước nhảy bộ nhớ, số chiều bất kỳ
  let sh = a.shape.map { $0.intValue }, st = a.strides.map { $0.intValue }, n = a.count, w = sh.last!, ws = st.last!; var out = [Float](repeating: 0, count: n)
  a.withUnsafeBytes { raw in
    let half = a.dataType == .float16, f = half ? nil : raw.bindMemory(to: Float.self).baseAddress, g = half ? raw.bindMemory(to: Float16.self).baseAddress : nil
    for r in 0..<(n / w) { var q = r, o = 0; for k in stride(from: sh.count - 2, through: 0, by: -1) { o += (q % sh[k]) * st[k]; q /= sh[k] }
      for x in 0..<w { out[r * w + x] = half ? Float(g![o + x * ws]) : f![o + x * ws] } }
  }
  return out
}
struct RNG { var s: UInt64
  mutating func next() -> UInt64 { s &+= 0x9E3779B97F4A7C15; var z = s; z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9; z = (z ^ (z >> 27)) &* 0x94D049BB133111EB; return z ^ (z >> 31) }
  mutating func unit() -> Double { Double(next() >> 11) / Double(1 << 53) }
  mutating func normal() -> Float { let u = max(1e-12, unit()), v = unit(); return Float(sqrt(-2 * log(u)) * cos(2 * .pi * v)) }
}
let A = CommandLine.arguments
if A.count == 4, A[1] == "compile" {
  do { let u = try MLModel.compileModel(at: URL(fileURLWithPath: A[2])); try? FileManager.default.removeItem(atPath: A[3]); try FileManager.default.moveItem(at: u, to: URL(fileURLWithPath: A[3])); print("ok") } catch { print("\(error)"); exit(1) }
  exit(0)
}
let dir = URL(fileURLWithPath: A.count > 1 ? A[1] : "."), cfg = MLModelConfiguration(); cfg.computeUnits = .cpuAndGPU
let enc: MLModel, dec: MLModel, net: MLModel
let ehs = arr([1, TXT, ED], .float16), rc = arr([TXT + K, D], .float16), rs = arr([TXT + K, D], .float16)
do {
  func ld(_ n: String) throws -> MLModel { try MLModel(contentsOf: dir.appendingPathComponent(n + ".mlmodelc"), configuration: cfg) }
  let p = try Data(contentsOf: dir.appendingPathComponent("prompts.bin")); guard p.count == TXT * ED * 4 else { throw bad("prompts") }
  p.withUnsafeBytes { fill(ehs, Array($0.bindMemory(to: Float.self))) }
  enc = try ld("VAEEncoder"); dec = try ld("VAEDecoder"); net = try ld("Net")
} catch { say(["ready": false, "error": "\(error)"]); exit(1) }

func encode(_ px: [UInt8]) throws -> [Float] {
  let x = arr([1, 3, N, N], .float32); x.withUnsafeMutableBytes { p, _ in let f = p.bindMemory(to: Float.self); for c in 0..<3 { for i in 0..<(N * N) { f[c * N * N + i] = Float(px[i * 4 + c]) / 127.5 - 1 } } }
  return floats(try enc.prediction(from: MLDictionaryFeatureProvider(dictionary: ["image": MLFeatureValue(multiArray: x)])).featureValue(for: "tokens")!.multiArrayValue!)
}
func sigmas(_ n: Int) -> [Float] { // lịch nhiễu của FLUX.2 
  let q = Double(QT), m200 = 0.00016927 * q + 0.45666666, m10 = 8.73809524e-05 * q + 1.89833333, a = (m200 - m10) / 190, mu = exp(a * Double(n) + m200 - 200 * a)
  return (0..<n).map { i in let s = 1 - Double(i) / Double(n); return Float(mu / (mu + 1 / s - 1)) } + [0]
}
// vị trí 4 trục (T, y, x, l), mỗi trục 32 số, theta 2000
let freq = (0..<16).map { 1 / pow(2000.0, Double($0) / 16) }
func rope(_ ids: [[Double]]) { var c = [Float](), s = [Float](); for id in ids { for a in id { for k in 0..<16 { let v = a * freq[k], cc = Float(cos(v)), ss = Float(sin(v)); c.append(cc); c.append(cc); s.append(ss); s.append(ss) } } }; fill(rc, c); fill(rs, s) }
func erase(_ j: [String: Any]) throws -> [String: Any] {
  let t0 = Date(), id = j["id"] ?? 0, img = try loadRGBA(j["img"] as! String)
  let all = try encode(img), te = Date(), nd = QT, idx = (0..<QT).map { ($0 / Q) * G + $0 % Q }, xy = { (t: Double, i: Int) in [t, Double(i / G), Double(i % G), 0] }
  rope((0..<TXT).map { [0, 0, 0, Double($0)] } + idx.map { xy(0, $0) } + idx.map { xy(10, $0) })
  var g = RNG(s: UInt64(truncatingIfNeeded: j["seed"] as? Int ?? 1)); let nz = (0..<(QT * D)).map { _ in g.normal() }
  var z = [Float](); z.reserveCapacity(K * D); z += nz[0..<(QT * D)]; for i in idx { z += all[(i * D)..<(i * D + D)] }
  let S = sigmas(j["steps"] as? Int ?? 4), H = K / 2, a = arr([1, H, D], .float16), b = arr([1, H, D], .float16), ts = arr([1], .float16)
  for i in 0..<(S.count - 1) { try autoreleasepool {
    fill(a, Array(z[0..<(H * D)])); fill(b, Array(z[(H * D)...])); fill(ts, [S[i]])
    let v = floats(try net.prediction(from: MLDictionaryFeatureProvider(dictionary: ["encoder_hidden_states": ehs, "latents": a, "refs": b, "rope_cos": rc, "rope_sin": rs, "timestep": ts].mapValues { MLFeatureValue(multiArray: $0) })).featureValue(for: "velocity")!.multiArrayValue!)
    let d = S[i + 1] - S[i]; for k in 0..<(nd * D) { z[k] += d * v[k] }
    say(["id": id, "progress": Double(i + 1) / Double(S.count)])
  } }
  let tn = Date(); var full = all; for y in 0..<G { for x in 0..<G { let v = y < Q ? y : max(0, 2 * Q - 1 - y), u = x < Q ? x : max(0, 2 * Q - 1 - x), k = v * Q + u, i = y * G + x; for c in 0..<D { full[i * D + c] = z[k * D + c] } } } // phần đệm ngoài khung cũng soi gương theo ảnh mới, kẻo màu đánh dấu lem vào mép
  let zo = arr([1, T, D], .float32); fill(zo, full)
  let y = floats(try dec.prediction(from: MLDictionaryFeatureProvider(dictionary: ["tokens": MLFeatureValue(multiArray: zo)])).featureValue(for: "image")!.multiArrayValue!)
  var out = [UInt8](repeating: 255, count: QN * QN * 4)
  for v in 0..<QN { for u in 0..<QN { for c in 0..<3 { let q = (y[c * N * N + v * N + u] + 1) * 127.5; if !q.isFinite { throw bad("nan") }; out[(v * QN + u) * 4 + c] = UInt8(max(0, min(255, q.rounded()))) } } }
  try savePNG(out, j["out"] as! String); let ms = { (a: Date, b: Date) in Int(b.timeIntervalSince(a) * 1000) }
  return ["id": id, "ok": true, "ms": ms(t0, Date()), "enc": ms(t0, te), "net": ms(te, tn), "dec": ms(tn, Date())]
}
say(["ready": true])
while let line = readLine() {
  guard let d = line.data(using: .utf8), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { continue }
  do { say(try autoreleasepool { try erase(j) }) } catch { say(["id": j["id"] ?? 0, "ok": false, "error": "\(error)"]) }
}
