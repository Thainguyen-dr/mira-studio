// Mira Studio — bộ đọc ảnh nhanh cho macOS (ImageIO, dùng phần giải mã của chip).
// Giải mã thẳng ở cỡ xem (không bung cả ảnh 24–60 triệu điểm rồi mới thu nhỏ), đổi về sRGB, xoay đúng chiều, làm luôn hình nhỏ.
//   vào: {"id":1,"path":"/…/a.jpg","max":2000,"w":0,"h":0,"out":"/tmp/x.bin"}   ra: {"id":1,"ok":true,"w":…,"h":…,"fw":…,"fh":…,"thumb":"data:image/jpeg;base64,…"}
import Foundation
import ImageIO
import CoreGraphics
import UniformTypeIdentifiers
let S = CGColorSpace(name: CGColorSpace.sRGB)!, lock = NSLock(), q = DispatchQueue(label: "view", qos: .userInitiated, attributes: .concurrent)
let gate = DispatchSemaphore(value: max(3, min(8, ProcessInfo.processInfo.activeProcessorCount - 2)))
func say(_ d: [String: Any]) { if let j = try? JSONSerialization.data(withJSONObject: d), let s = String(data: j, encoding: .utf8) { lock.lock(); print(s); fflush(stdout); lock.unlock() } }
func ctx(_ w: Int, _ h: Int, _ p: UnsafeMutableRawPointer?) -> CGContext? { let c = CGContext(data: p, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: S, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue); c?.interpolationQuality = .high; return c }
func run(_ R: [String: Any]) -> String? { // trả về lỗi
  guard let path = R["path"] as? String, let out = R["out"] as? String, let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary), CGImageSourceGetCount(s) > 0,
    let P = CGImageSourceCopyPropertiesAtIndex(s, 0, nil) as? [CFString: Any], var fw = P[kCGImagePropertyPixelWidth] as? Int, var fh = P[kCGImagePropertyPixelHeight] as? Int else { return "read" }
  if P[kCGImagePropertyHasAlpha] as? Bool == true { return "alpha" } // ảnh trong suốt: để bộ đọc thường lo, giữ đúng viền
  if let m = P[kCGImagePropertyColorModel] as? String, m == (kCGImagePropertyColorModelCMYK as String) { return "alpha cmyk" } // ảnh in CMYK: giữ cách đổi màu như lúc xuất
  if let o = P[kCGImagePropertyOrientation] as? Int, o >= 5 { swap(&fw, &fh) }
  let m = R["max"] as? Int ?? 2000, k = min(1, Double(m) / Double(max(fw, fh))); var w = Int((Double(fw) * k).rounded()), h = Int((Double(fh) * k).rounded()); if let a = R["w"] as? Int, let b = R["h"] as? Int, a > 0, b > 0 { w = a; h = b }
  guard w > 0, h > 0, let t = CGImageSourceCreateThumbnailAtIndex(s, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: max(w, h), kCGImageSourceShouldCacheImmediately: true] as CFDictionary) else { return "decode" }
  if abs(Double(t.width) / Double(t.height) - Double(w) / Double(h)) > 0.02 { return "shape" }
  var d = Data(count: w * h * 4); let ok = d.withUnsafeMutableBytes { b -> Bool in guard let c = ctx(w, h, b.baseAddress) else { return false }; c.draw(t, in: CGRect(x: 0, y: 0, width: w, height: h)); return true }; if !ok { return "draw" }
  do { try d.write(to: URL(fileURLWithPath: out)) } catch { return "write" }
  var r: [String: Any] = ["id": R["id"] ?? 0, "ok": true, "w": w, "h": h, "fw": fw, "fh": fh]
  if let c = ctx(152, 200, nil) { let z = max(152 / Double(w), 200 / Double(h)), a = Double(w) * z, b = Double(h) * z; c.draw(t, in: CGRect(x: (152 - a) / 2, y: (200 - b) / 2, width: a, height: b)); let j = NSMutableData(); if let g = c.makeImage(), let e = CGImageDestinationCreateWithData(j, UTType.jpeg.identifier as CFString, 1, nil) { CGImageDestinationAddImage(e, g, [kCGImageDestinationLossyCompressionQuality: 0.8] as CFDictionary); if CGImageDestinationFinalize(e) { r["thumb"] = "data:image/jpeg;base64," + (j as Data).base64EncodedString() } } }
  say(r); return nil
}
while let l = readLine() { guard let R = (try? JSONSerialization.jsonObject(with: Data(l.utf8))) as? [String: Any] else { continue }
  q.async { gate.wait(); defer { gate.signal() }; autoreleasepool { if let e = run(R) { say(["id": R["id"] ?? 0, "ok": false, "error": e]) } } } }
q.sync(flags: .barrier) {}
