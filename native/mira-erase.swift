// Mira Studio — AI xóa vật (OSOR, một bước, trên nền SDXL Inpainting; Core ML, chạy trên GPU chip Apple)
// Xóa vật kèm bóng đổ và vẽ tiếp nền phía sau trong MỘT lần tính, khoảng 2 giây.
// Giao tiếp qua stdin/stdout, mỗi dòng một JSON:
//   vào: {"id":1,"img":"/…/in.png","mask":"/…/mask.png","out":"/…/out.png","seed":1,"init":"/…/nen.png"}
//        init (không bắt buộc): ảnh đã lót nền sẵn, dùng khi vật cũ còn để lại bóng mờ
//   ra : {"ready":true} · {"id":1,"ok":true,"ms":1800} · {"id":1,"ok":false,"error":"…"}
// Ảnh vào N×N (RGB), mặt nạ N×N (trắng = vùng cần xóa).
import Foundation
import CoreML
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let N = 768, L = N / 8, LP = L * L
func say(_ d: [String: Any]) { if let j = try? JSONSerialization.data(withJSONObject: d), let s = String(data: j, encoding: .utf8) { print(s); fflush(stdout) } }
let rgb = CGColorSpaceCreateDeviceRGB()
func loadRGBA(_ path: String) throws -> [UInt8] {
  guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { throw NSError(domain: "img", code: 1) }
  var px = [UInt8](repeating: 0, count: N * N * 4)
  let c = CGContext(data: &px, width: N, height: N, bitsPerComponent: 8, bytesPerRow: N * 4, space: rgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  c.interpolationQuality = .high; c.draw(img, in: CGRect(x: 0, y: 0, width: N, height: N)); return px
}
func savePNG(_ px: [UInt8], _ path: String) throws {
  var p = px
  let c = CGContext(data: &p, width: N, height: N, bitsPerComponent: 8, bytesPerRow: N * 4, space: rgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  guard let img = c.makeImage(), let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil) else { throw NSError(domain: "img", code: 2) }
  CGImageDestinationAddImage(dst, img, nil); if !CGImageDestinationFinalize(dst) { throw NSError(domain: "img", code: 3) }
}
func arr(_ shape: [Int], _ t: MLMultiArrayDataType) -> MLMultiArray { try! MLMultiArray(shape: shape.map { NSNumber(value: $0) }, dataType: t) }
func floats(_ a: MLMultiArray) -> [Float] { // đọc theo đúng bước nhảy bộ nhớ
  let n = a.count, sh = a.shape.map { $0.intValue }, st = a.strides.map { $0.intValue }; var out = [Float](repeating: 0, count: n)
  let C = sh[1], H = sh[2], W = sh[3], half = a.dataType == .float16
  a.withUnsafeBytes { raw in
    let f = half ? nil : raw.bindMemory(to: Float.self).baseAddress, g = half ? raw.bindMemory(to: Float16.self).baseAddress : nil; var k = 0
    for c in 0..<C { for y in 0..<H { let o = c * st[1] + y * st[2]; for x in 0..<W { let i = o + x * st[3]; out[k] = half ? Float(g![i]) : f![i]; k += 1 } } }
  }
  return out
}
func run(_ m: MLModel, _ x: MLMultiArray) throws -> [Float] { floats(try m.prediction(from: MLDictionaryFeatureProvider(dictionary: ["x": MLFeatureValue(multiArray: x)])).featureValue(for: "y")!.multiArrayValue!) }
struct RNG { var s: UInt64
  mutating func next() -> UInt64 { s &+= 0x9E3779B97F4A7C15; var z = s; z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9; z = (z ^ (z >> 27)) &* 0x94D049BB133111EB; return z ^ (z >> 31) }
  mutating func unit() -> Double { Double(next() >> 11) / Double(1 << 53) }
  mutating func normal() -> Float { let u = max(1e-12, unit()), v = unit(); return Float(sqrt(-2 * log(u)) * cos(2 * .pi * v)) }
}
let A = CommandLine.arguments
if A.count == 4, A[1] == "compile" { // công cụ đóng gói: .mlpackage → .mlmodelc
  do { let u = try MLModel.compileModel(at: URL(fileURLWithPath: A[2])); try? FileManager.default.removeItem(atPath: A[3]); try FileManager.default.moveItem(at: u, to: URL(fileURLWithPath: A[3])); print("ok") } catch { print("\(error)"); exit(1) }
  exit(0)
}
let dir = URL(fileURLWithPath: A.count > 1 ? A[1] : "."), cfg = MLModelConfiguration(); cfg.computeUnits = .cpuAndGPU
var unet: [MLModel] = [] // UNet chia 4 khúc: macOS giải nén mỗi mô hình bằng một nhân, chia ra thì giải nén song song
let enc: MLModel, dec: MLModel
do { func ld(_ n: String) throws -> MLModel { try MLModel(contentsOf: dir.appendingPathComponent(n + ".mlmodelc"), configuration: cfg) }
  enc = try ld("Enc"); dec = try ld("Dec"); unet = try (1...4).map { try ld("Unet\($0)") } } catch { say(["ready": false, "error": "\(error)"]); exit(1) }
var ac = 1.0; for i in 0...400 { let b = pow(sqrt(0.00085) + (sqrt(0.012) - sqrt(0.00085)) * Double(i) / 999, 2); ac *= 1 - b }
let sa = Float(sqrt(ac)), sn = Float(sqrt(1 - ac)) // OSOR học ở đúng một mốc nhiễu t = 400

func runUnet(_ x: MLMultiArray) throws -> [Float] {
  var pool: [String: MLFeatureValue] = ["x": MLFeatureValue(multiArray: x)]
  for m in unet { let need = m.modelDescription.inputDescriptionsByName.keys, r = try m.prediction(from: MLDictionaryFeatureProvider(dictionary: Dictionary(uniqueKeysWithValues: need.map { ($0, pool[$0]!) })))
    for n in r.featureNames { pool[n] = r.featureValue(for: n)! } }
  return floats(pool["y"]!.multiArrayValue!)
}
func warm() { // chạy nháp mọi khúc cùng lúc để macOS giải nén và biên dịch sẵn
  let all = unet + [enc, dec]
  DispatchQueue.concurrentPerform(iterations: all.count) { i in autoreleasepool {
    let m = all[i]; var d: [String: MLFeatureValue] = [:]
    for (k, v) in m.modelDescription.inputDescriptionsByName { let c = v.multiArrayConstraint!; let a = try! MLMultiArray(shape: c.shape, dataType: c.dataType); a.withUnsafeMutableBytes { p, _ in _ = memset(p.baseAddress!, 0, p.count) }; d[k] = MLFeatureValue(multiArray: a) }
    if let f = try? MLDictionaryFeatureProvider(dictionary: d) { _ = try? m.prediction(from: f) }
  } }
}
var warmed = false
func erase(_ j: [String: Any]) throws -> Int {
  if !warmed { warm(); warmed = true }
  let t0 = Date(), img = try loadRGBA(j["init"] as? String ?? j["img"] as! String), msk = try loadRGBA(j["mask"] as! String)
  let x = arr([1, 3, N, N], .float32); x.withUnsafeMutableBytes { p, _ in let f = p.bindMemory(to: Float.self); for c in 0..<3 { for i in 0..<(N * N) { f[c * N * N + i] = Float(img[i * 4 + c]) / 127.5 - 1 } } }
  let z = try run(enc, x)
  var m = [Float](repeating: 0, count: LP)
  for y in 0..<L { for q in 0..<L { sea: for yy in 0..<8 { for xx in 0..<8 where msk[((y * 8 + yy) * N + q * 8 + xx) * 4] > 127 { m[y * L + q] = 1; break sea } } } }
  var g = RNG(s: UInt64(truncatingIfNeeded: j["seed"] as? Int ?? 1)); let zt = z.map { sa * $0 + sn * g.normal() }
  let ui = arr([1, 9, L, L], .float16); ui.withUnsafeMutableBytes { p, _ in let f = p.bindMemory(to: Float16.self)
    for i in 0..<(4 * LP) { f[i] = Float16(zt[i]); f[5 * LP + i] = Float16(z[i]) }; for i in 0..<LP { f[4 * LP + i] = Float16(m[i]) } }
  let o = try runUnet(ui); let zo = arr([1, 4, L, L], .float32)
  zo.withUnsafeMutableBytes { p, _ in let f = p.bindMemory(to: Float.self); for c in 0..<4 { for i in 0..<LP { let k = c * LP + i, a = 1 / (1 + expf(-o[4 * LP + i])); f[k] = (zt[k] - sn * o[k]) / sa * a + z[k] * (1 - a) } } }
  let y = try run(dec, zo); var out = [UInt8](repeating: 255, count: N * N * 4)
  for i in 0..<(N * N) { for c in 0..<3 { let v = (y[c * N * N + i] + 1) * 127.5; out[i * 4 + c] = v.isFinite ? UInt8(max(0, min(255, v.rounded()))) : 0 } }
  try savePNG(out, j["out"] as! String); return Int(Date().timeIntervalSince(t0) * 1000)
}
say(["ready": true])
while let line = readLine() {
  guard let d = line.data(using: .utf8), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { continue }
  if j["warm"] != nil { let t = Date(); if !warmed { warm(); warmed = true }; say(["warm": true, "ms": Int(Date().timeIntervalSince(t) * 1000)]); continue }
  do { let ms = try autoreleasepool { try erase(j) }; say(["id": j["id"] ?? 0, "ok": true, "ms": ms]) } catch { say(["id": j["id"] ?? 0, "ok": false, "error": "\(error)"]) }
}
