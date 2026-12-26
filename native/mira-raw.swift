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

func develop(_ R: [String: Any]) throws -> [String: Any] {
  let t0 = Date()
  guard let path = R["path"] as? String, let outP = R["out"] as? String else { throw NSError(domain: "args", code: 1) }
  let P = R["p"] as? [String: Any] ?? [:], maxSide = (R["max"] as? NSNumber)?.doubleValue ?? 0
  func num(_ k: String, _ d: Double) -> Double { (P[k] as? NSNumber)?.doubleValue ?? d }
  let key = path + "|" + String(Int(maxSide))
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
  let fb = UnsafeMutablePointer<Float>.allocate(capacity: W * H * 4); defer { fb.deallocate() }
  ctx.render(img, toBitmap: fb, rowBytes: W * 16, bounds: img.extent, format: .RGBAf, colorSpace: lin)
  // nén vùng sáng mềm (giữ màu): phần vượt ngưỡng k được ép êm xuống dưới 1.0 thay vì cắt thành trắng bệt
  let k = Float(1 - hl * 0.35), span = Float(1) - k, useHL = hl > 0
  let ob = UnsafeMutablePointer<UInt8>.allocate(capacity: W * H * 4)
  DispatchQueue.concurrentPerform(iterations: H) { y in
    var i = y * W * 4
    for _ in 0..<W {
      var r = fb[i], g = fb[i + 1], b = fb[i + 2]
      if useHL { let m = max(r, max(g, b)); if m > k { let mm = k + span * (1 - expf(-(m - k) / max(1e-4, span))); let s = mm / m; r *= s; g *= s; b *= s } }
      ob[i] = enc(r); ob[i + 1] = enc(g); ob[i + 2] = enc(b); ob[i + 3] = 255
      i += 4
    }
  }
  let data = Data(bytesNoCopy: ob, count: W * H * 4, deallocator: .custom { p, _ in p.deallocate() })
  guard let prov = CGDataProvider(data: data as CFData),
        let cg = CGImage(width: W, height: H, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: W * 4, space: srgb, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: prov, decode: nil, shouldInterpolate: false, intent: .defaultIntent),
        let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: outP) as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { throw NSError(domain: "encode", code: 5) }
  CGImageDestinationAddImage(dst, cg, [kCGImageDestinationLossyCompressionQuality: maxSide > 0 ? 0.93 : 0.97] as CFDictionary)
  guard CGImageDestinationFinalize(dst) else { throw NSError(domain: "write", code: 6) }
  return ["ok": true, "w": W, "h": H, "fw": Int(f.nativeSize.width), "fh": Int(f.nativeSize.height), "temp": defT, "tint": defTint, "ms": Int(Date().timeIntervalSince(t0) * 1000)]
}

// Chép thông tin chụp (máy, ống kính, ngày giờ, thông số, tác giả) từ ảnh gốc sang ảnh vừa xuất, KHÔNG nén lại điểm ảnh.
// Vị trí GPS không chép (riêng tư khi giao ảnh cho khách). Hướng xoay đã áp vào điểm ảnh nên không chép.
//   vào: {"id":1,"meta":"/…/goc.arw","file":"/…/xuat.jpg"}
func copyMeta(_ from: String, _ file: String) throws -> [String: Any] {
  guard let s0 = CGImageSourceCreateWithURL(URL(fileURLWithPath: from) as CFURL, nil), let P = CGImageSourceCopyPropertiesAtIndex(s0, 0, nil) as? [CFString: Any],
        let s1 = CGImageSourceCreateWithURL(URL(fileURLWithPath: file) as CFURL, nil), let ty = CGImageSourceGetType(s1) else { throw NSError(domain: "meta-read", code: 1) }
  let m = CGImageMetadataCreateMutable(); var n = 0
  let skip: Set<String> = ["PixelXDimension", "PixelYDimension", "Orientation", "MakerNote", "UserComment", "ColorSpace", "ComponentsConfiguration", "FlashPixVersion", "ExifVersion", "Compression", "PhotometricInterpretation", "TileWidth", "TileLength", "Software"]
  for d in [kCGImagePropertyExifDictionary, kCGImagePropertyTIFFDictionary] {
    guard let D = P[d] as? [String: Any] else { continue }
    for (k, v) in D where !skip.contains(k) { if CGImageMetadataSetValueMatchingImageProperty(m, d, k as CFString, v as CFTypeRef) { n += 1 } }
  }
  if let A = P[kCGImagePropertyExifAuxDictionary] as? [String: Any], (P[kCGImagePropertyExifDictionary] as? [String: Any])?["LensModel"] == nil, let l = A["LensModel"] { if CGImageMetadataSetValueMatchingImageProperty(m, kCGImagePropertyExifDictionary, "LensModel" as CFString, l as CFTypeRef) { n += 1 } }
  if n == 0 { return ["ok": true, "n": 0] }
  _ = CGImageMetadataSetValueMatchingImageProperty(m, kCGImagePropertyTIFFDictionary, kCGImagePropertyTIFFSoftware, "Mira Studio" as CFString)
  let tmp = file + ".meta.tmp"; defer { try? FileManager.default.removeItem(atPath: tmp) }
  guard let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: tmp) as CFURL, ty, 1, nil) else { throw NSError(domain: "meta-write", code: 2) }
  var err: Unmanaged<CFError>?
  guard CGImageDestinationCopyImageSource(dst, s1, [kCGImageDestinationMetadata: m, kCGImageDestinationMergeMetadata: true] as CFDictionary, &err) else { throw NSError(domain: "meta-copy", code: 3) }
  _ = try FileManager.default.replaceItemAt(URL(fileURLWithPath: file), withItemAt: URL(fileURLWithPath: tmp))
  return ["ok": true, "n": n]
}

say(["ready": true])
while let line = readLine() {
  guard let R = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
  let id = R["id"] ?? 0
  if R["forget"] as? String != nil { let p = R["forget"] as! String; for k in cache.keys where k.hasPrefix(p + "|") { cache[k] = nil }; order.removeAll { $0.hasPrefix(p + "|") }; continue }
  autoreleasepool {
    do { var r = R["meta"] as? String != nil ? try copyMeta(R["meta"] as! String, R["file"] as? String ?? "") : try develop(R); r["id"] = id; say(r) }
    catch { say(["id": id, "ok": false, "error": (error as NSError).domain]) }
  }
}
