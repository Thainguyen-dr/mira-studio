// Mira Studio — AI tạo sinh (Stable Diffusion 1.5 Inpainting, Core ML, chạy trên chip Apple)
// Không cần câu lệnh: dùng sẵn một cặp câu mô tả "ảnh chụp thật, chi tiết tự nhiên" / "mờ, méo, chữ, logo…".
// Giao tiếp với app qua stdin/stdout, mỗi dòng một JSON:
//   vào : {"id":1,"img":"/…/in.png","mask":"/…/mask.png","out":"/…/out.png","steps":20,"seed":123,"guidance":7,"init":"/…/init.png","strength":0.55}
//         init + strength < 1: bắt đầu từ ảnh nháp (vd. LaMa đã xóa vật) và chỉ vẽ lại một phần → chi tiết thật, không bịa vật mới
//   ra  : {"ready":true} · {"id":1,"progress":0.4} · {"id":1,"ok":true,"ms":5200} · {"id":1,"ok":false,"error":"…"}
// Ảnh vào 512×512 (RGB), mặt nạ 512×512 (trắng = vùng cần tạo lại).
import Foundation
import CoreML
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let POS: [Int32] = [49406, 320, 1400, 3027, 1125, 267, 16157, 267, 3288, 5799, 267, 8157, 4353, 267, 12609, 3288, 16505, 267, 29373] // "a high quality photo, realistic, natural lighting, sharp focus, detailed natural texture, seamless"
let NEG: [Int32] = [49406, 21977, 267, 1042, 3027, 267, 561, 6528, 267, 23781, 775, 267, 4160, 267, 2505, 2110, 267, 5750, 267, 9189, 267, 6481, 267, 6177, 267, 7651, 267, 3086, 267, 6052, 267, 30249, 267, 28992, 671, 267, 4231, 13770] // "blurry, low quality, deformed, … extra objects"
let POS_R: [Int32] = [49406, 320, 1125, 539, 550, 7893, 10709, 5994, 267, 2586, 997, 267, 29373, 38964, 539, 518, 12544, 7744, 267, 16157, 267, 3288, 16505] // xóa vật: "a photo of an empty plain background, nothing there, seamless continuation of the surrounding surface, realistic, natural texture"
let NEG_R: [Int32] = [49406, 21977, 267, 1042, 3027, 267, 561, 6528, 267, 23781, 775, 267, 4160, 267, 2505, 2110, 267, 5750, 267, 9189, 267, 6481, 267, 6177, 267, 7651, 267, 3086, 267, 6052, 267, 30249, 267, 28992, 671, 267, 14115, 267, 4987, 267, 10016, 267, 7998, 267, 8170, 267, 2489, 267, 30991, 267, 5999, 267, 19208, 267, 9798, 267, 2292, 267, 2533, 267, 4668, 267, 2063, 267, 7068, 267, 7108, 267, 19017, 267, 4231, 13770] // NEG + "object, stick, sticks, branch, pole, door, plank, tool, debris, trash, sign, person, animal, box, shadow, ghost, transparent" (xóa vật: cấm vẽ vật mới)
let N = 512, L = 64, LP = L * L

func say(_ d: [String: Any]) {
  if let j = try? JSONSerialization.data(withJSONObject: d), let s = String(data: j, encoding: .utf8) { print(s); fflush(stdout) }
}

// ---------- ảnh ----------
func loadRGBA(_ path: String) throws -> [UInt8] {
  guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { throw NSError(domain: "img", code: 1, userInfo: [NSLocalizedDescriptionKey: "không đọc được ảnh " + path]) }
  var px = [UInt8](repeating: 0, count: N * N * 4)
  let ctx = CGContext(data: &px, width: N, height: N, bitsPerComponent: 8, bytesPerRow: N * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  ctx.interpolationQuality = .high; ctx.draw(img, in: CGRect(x: 0, y: 0, width: N, height: N))
  return px
}
func savePNG(_ px: [UInt8], _ path: String) throws {
  var p = px
  let ctx = CGContext(data: &p, width: N, height: N, bitsPerComponent: 8, bytesPerRow: N * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  guard let img = ctx.makeImage(), let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil) else { throw NSError(domain: "img", code: 2) }
  CGImageDestinationAddImage(dst, img, nil); CGImageDestinationFinalize(dst)
}

// ---------- mảng Core ML ----------
func f16(_ shape: [Int], _ fill: (UnsafeMutablePointer<Float16>) -> Void) -> MLMultiArray {
  let a = try! MLMultiArray(shape: shape.map { NSNumber(value: $0) }, dataType: .float16)
  fill(a.dataPointer.bindMemory(to: Float16.self, capacity: a.count)); return a
}
func floats(_ a: MLMultiArray) -> [Float] { // đọc kết quả (Float32 hoặc Float16), theo đúng bước nhảy bộ nhớ
  let n = a.count, shape = a.shape.map { $0.intValue }, st = a.strides.map { $0.intValue }
  var contiguous = true, e = 1; for i in stride(from: shape.count - 1, through: 0, by: -1) { if st[i] != e && shape[i] > 1 { contiguous = false }; e *= shape[i] }
  var out = [Float](repeating: 0, count: n)
  func at(_ k: Int) -> Int { if contiguous { return k }; var r = k, off = 0; for i in stride(from: shape.count - 1, through: 0, by: -1) { off += (r % shape[i]) * st[i]; r /= shape[i] }; return off }
  if a.dataType == .float32 { let p = a.dataPointer.bindMemory(to: Float.self, capacity: n); for k in 0..<n { out[k] = p[at(k)] } }
  else { let p = a.dataPointer.bindMemory(to: Float16.self, capacity: n); for k in 0..<n { out[k] = Float(p[at(k)]) } }
  return out
}
func run(_ m: MLModel, _ inputs: [String: MLMultiArray]) throws -> MLFeatureProvider {
  try m.prediction(from: MLDictionaryFeatureProvider(dictionary: inputs.mapValues { MLFeatureValue(multiArray: $0) }))
}

// ---------- số ngẫu nhiên có hạt giống ----------
struct RNG { var s: UInt64
  mutating func next() -> UInt64 { s &+= 0x9E3779B97F4A7C15; var z = s; z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9; z = (z ^ (z >> 27)) &* 0x94D049BB133111EB; return z ^ (z >> 31) }
  mutating func unit() -> Double { Double(next() >> 11) / Double(1 << 53) }
  mutating func normal() -> Float { let u = max(1e-12, unit()), v = unit(); return Float(sqrt(-2 * log(u)) * cos(2 * .pi * v)) }
}

// ---------- nạp mô hình ----------
let dir = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "."
let cfg = MLModelConfiguration()
switch ProcessInfo.processInfo.environment["MIRA_CU"] ?? "gpu" { case "ane": cfg.computeUnits = .cpuAndNeuralEngine; case "all": cfg.computeUnits = .all; case "cpu": cfg.computeUnits = .cpuOnly; default: cfg.computeUnits = .cpuAndGPU }
func load(_ n: String) throws -> MLModel { try MLModel(contentsOf: URL(fileURLWithPath: dir).appendingPathComponent(n + ".mlmodelc"), configuration: cfg) }
let unet: MLModel, vaeE: MLModel, vaeD: MLModel, ctxEmb: MLMultiArray, ctxRem: MLMultiArray
do {
  let te = try load("TextEncoder")
  func embed(_ ids: [Int32]) throws -> [Float] {
    let a = try MLMultiArray(shape: [1, 77], dataType: .float32); let p = a.dataPointer.bindMemory(to: Float.self, capacity: 77)
    for i in 0..<77 { p[i] = Float(i < ids.count ? ids[i] : 49407) }
    return floats(try run(te, ["input_ids": a]).featureValue(for: "last_hidden_state")!.multiArrayValue!) // [1,77,768]
  }
  // UNet cần [2, 768, 1, 77]: lô 0 = câu phủ định, lô 1 = câu mô tả
  func pair(_ n: [Int32], _ q: [Int32]) throws -> MLMultiArray { let u = try embed(n), c = try embed(q)
    return f16([2, 768, 1, 77]) { p in for b in 0..<2 { let e = b == 0 ? u : c; for t in 0..<77 { for d in 0..<768 { p[b * 768 * 77 + d * 77 + t] = Float16(e[t * 768 + d]) } } } } }
  ctxEmb = try pair(NEG, POS); ctxRem = try pair(NEG_R, POS_R) // ctxRem: xóa vật — chỉ vẽ tiếp nền xung quanh, không bịa vật mới
  unet = try load("Unet"); vaeE = try load("VAEEncoder"); vaeD = try load("VAEDecoder")
} catch { say(["ready": false, "error": "\(error)"]); exit(1) }

// ---------- lịch khử nhiễu DPM-Solver++ 2M (chuẩn SD 1.5: scaled_linear 0.00085 → 0.012) ----------
var acp = [Double](repeating: 0, count: 1000)
do { var p = 1.0; for i in 0..<1000 { let b = pow(sqrt(0.00085) + (sqrt(0.012) - sqrt(0.00085)) * Double(i) / 999, 2); p *= 1 - b; acp[i] = p } }

func inpaint(_ j: [String: Any]) throws -> Int {
  let t0 = Date(), id = j["id"] ?? 0
  let steps = max(4, min(50, j["steps"] as? Int ?? 20)), guidance = Float(j["guidance"] as? Double ?? 7), seed = UInt64(j["seed"] as? Int ?? 1234)
  let img = try loadRGBA(j["img"] as! String), msk = try loadRGBA(j["mask"] as! String)
  // ảnh đã che vùng cần tạo (−1..1, vùng che = 0) → mã hóa thành ẩn số 4×64×64
  let masked = f16([1, 3, N, N]) { p in for i in 0..<(N * N) { let on = msk[i * 4] > 127; for c in 0..<3 { p[c * N * N + i] = on ? 0 : Float16(Float(img[i * 4 + c]) / 127.5 - 1) } } }
  let mlat = floats(try run(vaeE, ["x": masked]).featureValue(for: "latent")!.multiArrayValue!) // [1,8,64,64] → lấy 4 kênh trung bình
  var m64 = [Float](repeating: 0, count: LP) // mặt nạ thu nhỏ 64×64
  for y in 0..<L { for x in 0..<L { var s = 0; for yy in 0..<8 { for xx in 0..<8 { if msk[((y * 8 + yy) * N + x * 8 + xx) * 4] > 127 { s += 1 } } }; m64[y * L + x] = s > 0 ? 1 : 0 } }
  var rng = RNG(s: seed), x = (0..<(4 * LP)).map { _ in rng.normal() }
  // các mốc thời gian cách đều (linspace), từ nhiễu nhiều → ít; strength < 1 → bỏ các bước đầu, xuất phát từ ảnh nháp
  let strength = min(1, max(0.1, j["strength"] as? Double ?? 1)), total = Int((Double(steps) / strength).rounded())
  let ts: [Int] = Array((0..<total).map { i in Int((999.0 * Double(total - i) / Double(total)).rounded()) }.suffix(steps))
  if strength < 1, let ip = j["init"] as? String {
    let ini = try loadRGBA(ip)
    let ia = f16([1, 3, N, N]) { p in for i in 0..<(N * N) { for c in 0..<3 { p[c * N * N + i] = Float16(Float(ini[i * 4 + c]) / 127.5 - 1) } } }
    let z0 = floats(try run(vaeE, ["x": ia]).featureValue(for: "latent")!.multiArrayValue!)
    let a0 = Float(sqrt(acp[ts[0]])), s0 = Float(sqrt(1 - acp[ts[0]]))
    for i in 0..<(4 * LP) { x[i] = a0 * z0[i] * 0.18215 + s0 * x[i] }
  }
  var prevX0: [Float]? = nil, prevH: Double = 0
  func lam(_ t: Int) -> Double { let a = sqrt(acp[t]), s = sqrt(1 - acp[t]); return log(a / s) }
  for (k, t) in ts.enumerated() {
    let sample = f16([2, 9, L, L]) { p in for b in 0..<2 { let o = b * 9 * LP
      for c in 0..<4 { for i in 0..<LP { p[o + c * LP + i] = Float16(x[c * LP + i]) } }
      for i in 0..<LP { p[o + 4 * LP + i] = Float16(m64[i]) }
      for c in 0..<4 { for i in 0..<LP { p[o + (5 + c) * LP + i] = Float16(mlat[c * LP + i] * 0.18215) } } } }
    let tt = f16([2]) { p in p[0] = Float16(Float(t)); p[1] = Float16(Float(t)) }
    let eps2 = floats(try run(unet, ["sample": sample, "timestep": tt, "encoder_hidden_states": (j["kind"] as? String) == "remove" ? ctxRem : ctxEmb]).featureValue(for: "noise_pred")!.multiArrayValue!)
    let at = sqrt(acp[t]), st = sqrt(1 - acp[t])
    var x0 = [Float](repeating: 0, count: 4 * LP)
    for i in 0..<(4 * LP) { let u = eps2[i], c = eps2[4 * LP + i], e = u + guidance * (c - u); x0[i] = Float((Double(x[i]) - st * Double(e)) / at) }
    if k == ts.count - 1 { x = x0 } // bước cuối: về ảnh sạch
    else {
      let s = ts[k + 1], asn = sqrt(acp[s]), ssn = sqrt(1 - acp[s]), h = lam(s) - lam(t), em = exp(-h) - 1
      if let p0 = prevX0, k < ts.count - 2 || steps >= 15 { // bậc 2
        let r = prevH / h
        for i in 0..<(4 * LP) { let d0 = Double(x0[i]), d1 = (d0 - Double(p0[i])) / r; x[i] = Float(ssn / st * Double(x[i]) - asn * em * d0 - 0.5 * asn * em * d1) }
      } else { for i in 0..<(4 * LP) { x[i] = Float(ssn / st * Double(x[i]) - asn * em * Double(x0[i])) } }
      prevX0 = x0; prevH = h
    }
    say(["id": id, "progress": Double(k + 1) / Double(steps + 1)])
  }
  let z = f16([1, 4, L, L]) { p in for i in 0..<(4 * LP) { p[i] = Float16(x[i] / 0.18215) } }
  let im = floats(try run(vaeD, ["z": z]).featureValue(for: "image")!.multiArrayValue!)
  var out = [UInt8](repeating: 255, count: N * N * 4)
  for i in 0..<(N * N) { for c in 0..<3 { out[i * 4 + c] = UInt8(max(0, min(255, (im[c * N * N + i] + 1) * 127.5))) } }
  try savePNG(out, j["out"] as! String)
  return Int(Date().timeIntervalSince(t0) * 1000)
}

say(["ready": true])
while let line = readLine() {
  guard let d = line.data(using: .utf8), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { continue }
  do { let ms = try autoreleasepool { try inpaint(j) }; say(["id": j["id"] ?? 0, "ok": true, "ms": ms]) }
  catch { say(["id": j["id"] ?? 0, "ok": false, "error": "\(error)"]) }
}
