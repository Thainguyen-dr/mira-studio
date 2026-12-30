// Mira Studio (bản Windows) — bộ "rửa" ảnh RAW + đọc HEIC / TIFF / PNG 16-bit. Cùng giao thức với native/mira-raw.swift của bản Mac.
// Giải mã RAW: LibRaw (giấy phép CDDL-1.0). Đọc / ghi ảnh thường: WIC có sẵn trong Windows.
// Giao tiếp qua stdin/stdout, mỗi dòng một JSON:
//   rửa RAW : {"id":1,"path":"C:\\a.arw","out":"C:\\o.jpg","max":2000,"p":{"exp":0,"temp":5200,…}}
//   đổi JPEG: {"id":1,"conv":"C:\\a.heic","out":"C:\\o.jpg"}
//   16-bit  : {"id":1,"px16":"C:\\a.tif","out":"C:\\o.bin"}
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <objbase.h>
#include <wincodec.h>
#include <wrl/client.h>
#include <fcntl.h>
#include <io.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <functional>
#include <iostream>
#include <list>
#include <map>
#include <memory>
#include <string>
#include <thread>
#include <vector>
#include <libraw/libraw.h>
#include <nlohmann/json.hpp>
using json = nlohmann::json; using Microsoft::WRL::ComPtr; using std::max; using std::min; using std::vector; using std::string;
typedef vector<float> VF;

static std::wstring wide(const string& s) { int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0); std::wstring w(n, 0); MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), &w[0], n); return w; }
static void par(int n, const std::function<void(int, int)>& f) { int k = max(1, min(16, (int)std::thread::hardware_concurrency())); vector<std::thread> T; for (int i = 0; i < k; i++) { int a = (int)((long long)n * i / k), b = (int)((long long)n * (i + 1) / k); if (a < b) T.emplace_back(f, a, b); } for (auto& t : T) t.join(); }
static inline float cl(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
static float G1T[65537]; // sRGB: tuyến tính → mã hóa
static inline float g1(float v) { return G1T[(int)(cl(v) * 65536.f)]; }
static inline float sm(float a, float b, float x) { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }
static void ck(HRESULT h, const char* w) { if (FAILED(h)) throw std::runtime_error(w); }

// ── Ảnh thường: WIC ──
static ComPtr<IWICImagingFactory> WF;
static void writeJpeg(const string& out, int w, int h, vector<BYTE>& bgr, float q, bool full) {
  ComPtr<IWICStream> st; ComPtr<IWICBitmapEncoder> en; ComPtr<IWICBitmapFrameEncode> fr; ComPtr<IPropertyBag2> bag;
  ck(WF->CreateStream(&st), "encode"); ck(st->InitializeFromFilename(wide(out).c_str(), GENERIC_WRITE), "write");
  ck(WF->CreateEncoder(GUID_ContainerFormatJpeg, nullptr, &en), "encode"); ck(en->Initialize(st.Get(), WICBitmapEncoderNoCache), "encode"); ck(en->CreateNewFrame(&fr, &bag), "encode");
  PROPBAG2 o[2] = {}; VARIANT v[2]; o[0].pstrName = (LPOLESTR)L"ImageQuality"; VariantInit(&v[0]); v[0].vt = VT_R4; v[0].fltVal = q; o[1].pstrName = (LPOLESTR)L"JpegYCrCbSubsampling"; VariantInit(&v[1]); v[1].vt = VT_UI1; v[1].bVal = (BYTE)(full ? WICJpegYCrCbSubsampling444 : WICJpegYCrCbSubsampling422);
  bag->Write(2, o, v); ck(fr->Initialize(bag.Get()), "encode"); ck(fr->SetSize(w, h), "encode"); WICPixelFormatGUID pf = GUID_WICPixelFormat24bppBGR; ck(fr->SetPixelFormat(&pf), "encode");
  ck(fr->WritePixels(h, w * 3, (UINT)bgr.size(), bgr.data()), "encode"); ck(fr->Commit(), "write"); ck(en->Commit(), "write");
}
// mở ảnh, xoay đúng chiều, đổi màu về sRGB. want16: chỉ nhận ảnh nhiều hơn 8-bit
static bool openWic(const string& p, bool want16, int& W, int& H, vector<USHORT>* o16, vector<BYTE>* o8) {
  if (GetFileAttributesW(wide(p).c_str()) == INVALID_FILE_ATTRIBUTES) throw std::runtime_error("missing");
  ComPtr<IWICBitmapDecoder> d; ck(WF->CreateDecoderFromFilename(wide(p).c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnDemand, &d), "unsupported"); ComPtr<IWICBitmapFrameDecode> f; ck(d->GetFrame(0, &f), "unsupported");
  WICPixelFormatGUID pf; ck(f->GetPixelFormat(&pf), "decode"); ComPtr<IWICComponentInfo> ci; ComPtr<IWICPixelFormatInfo2> pi; UINT bpp = 24, ch = 3; if (SUCCEEDED(WF->CreateComponentInfo(pf, &ci)) && SUCCEEDED(ci.As(&pi))) { pi->GetBitsPerPixel(&bpp); pi->GetChannelCount(&ch); }
  bool deep = ch > 0 && bpp / ch > 8; if (want16 && !deep) { W = H = 0; return false; }
  int ori = 1; ComPtr<IWICMetadataQueryReader> mq; if (SUCCEEDED(f->GetMetadataQueryReader(&mq))) for (auto k : { L"/ifd/{ushort=274}", L"/app1/ifd/{ushort=274}", L"/eXIf/ifd/{ushort=274}" }) { PROPVARIANT v; PropVariantInit(&v); if (SUCCEEDED(mq->GetMetadataByName(k, &v))) { if (v.vt == VT_UI2) ori = v.uiVal; PropVariantClear(&v); break; } PropVariantClear(&v); }
  ComPtr<IWICBitmapSource> s = f; GUID cf; bool heif = SUCCEEDED(d->GetContainerFormat(&cf)) && cf == GUID_ContainerFormatHeif; if (heif) ori = 1; // bộ đọc HEIC của Windows đã tự xoay
  UINT n = 0; bool done = false; if (SUCCEEDED(f->GetColorContexts(0, nullptr, &n)) && n > 0 && n < 8) { // ảnh Adobe RGB, Display P3… → sRGB
    vector<ComPtr<IWICColorContext>> cc(n); vector<IWICColorContext*> raw; for (auto& c : cc) { WF->CreateColorContext(&c); raw.push_back(c.Get()); } ComPtr<IWICColorContext> dst; ComPtr<IWICColorTransform> tr; WF->CreateColorContext(&dst);
    if (SUCCEEDED(f->GetColorContexts(n, raw.data(), &n)) && SUCCEEDED(dst->InitializeFromExifColorSpace(1))) for (auto& c : cc) { if (SUCCEEDED(WF->CreateColorTransformer(&tr)) && SUCCEEDED(tr->Initialize(f.Get(), c.Get(), dst.Get(), deep && o16 ? GUID_WICPixelFormat64bppRGBA : GUID_WICPixelFormat32bppBGRA))) { s = tr; done = true; break; } tr.Reset(); } }
  (void)done; ComPtr<IWICFormatConverter> fc; ck(WF->CreateFormatConverter(&fc), "decode"); ck(fc->Initialize(s.Get(), o16 ? GUID_WICPixelFormat48bppRGB : GUID_WICPixelFormat24bppBGR, WICBitmapDitherTypeNone, nullptr, 0, WICBitmapPaletteTypeCustom), "decode"); s = fc;
  static const WICBitmapTransformOptions R[9] = { WICBitmapTransformRotate0, WICBitmapTransformRotate0, WICBitmapTransformFlipHorizontal, WICBitmapTransformRotate180, WICBitmapTransformFlipVertical, (WICBitmapTransformOptions)(WICBitmapTransformRotate90 | WICBitmapTransformFlipHorizontal), WICBitmapTransformRotate90, (WICBitmapTransformOptions)(WICBitmapTransformRotate270 | WICBitmapTransformFlipHorizontal), WICBitmapTransformRotate270 };
  if (ori > 1 && ori < 9) { ComPtr<IWICBitmap> bm; ck(WF->CreateBitmapFromSource(s.Get(), WICBitmapCacheOnLoad, &bm), "decode"); ComPtr<IWICBitmapFlipRotator> ro; ck(WF->CreateBitmapFlipRotator(&ro), "decode"); ck(ro->Initialize(bm.Get(), R[ori]), "decode"); s = ro; }
  UINT w, h; ck(s->GetSize(&w, &h), "decode"); W = w; H = h;
  // chép từng dải: ảnh lớn vượt giới hạn một lần chép của WIC
  size_t st = (size_t)w * 3 * (o16 ? 2 : 1); BYTE* px; if (o16) { o16->resize((size_t)w * h * 3); px = (BYTE*)o16->data(); } else { o8->resize((size_t)w * h * 3); px = o8->data(); }
  for (UINT y = 0; y < h; y += 256) { WICRect r = { 0, (INT)y, (INT)w, (INT)min(256u, h - y) }; ck(s->CopyPixels(&r, (UINT)st, (UINT)(st * r.Height), px + st * y), "decode"); }
  return true;
}
static void dump(const string& out, const void* p, size_t n) { HANDLE h = CreateFileW(wide(out).c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr); if (h == INVALID_HANDLE_VALUE) throw std::runtime_error("write"); const BYTE* b = (const BYTE*)p; bool ok = true; while (n && ok) { DWORD k = (DWORD)min<size_t>(n, 64u << 20), w = 0; ok = WriteFile(h, b, k, &w, nullptr) && w == k; b += k; n -= k; } CloseHandle(h); if (!ok) throw std::runtime_error("write"); }

// ── Pha màu: cùng công thức với bản Mac ──
static const int LN = 33;
static inline void feat(double r, double g, double b, double* F) { F[0] = 1; F[1] = r; F[2] = g; F[3] = b; F[4] = r*r; F[5] = g*g; F[6] = b*b; F[7] = r*g; F[8] = g*b; F[9] = r*b; F[10] = r*r*r; F[11] = g*g*g; F[12] = b*b*b; F[13] = r*r*g; F[14] = r*r*b; F[15] = g*g*r; F[16] = g*g*b; F[17] = b*b*r; F[18] = b*b*g; F[19] = r*g*b; }
static VF bake(const vector<double>& a, const vector<double>& b) { VF T(LN * LN * LN * 3); double F[20], k = LN - 1; for (int r = 0; r < LN; r++) for (int g = 0; g < LN; g++) for (int l = 0; l < LN; l++) { double c[3] = { r / k, g / k, l / k }; feat(c[0], c[1], c[2], F); for (int q = 0; q < 3; q++) { double v = c[q]; for (int n = 0; n < 4; n++) v += F[n] * a[n*3+q]; for (int n = 0; n < 20; n++) v += F[n] * b[n*3+q]; T[((r * LN + g) * LN + l) * 3 + q] = (float)v; } } return T; }
static const VF& studio() { static const VF T = bake({0.0033017,0.011274,0.019379,0.051748,-0.049261,-0.068864,-0.11095,-0.094992,-0.086491,0.079667,0.17207,0.18058}, {0.0052262,-0.0061481,-0.013681,-0.032172,-0.0072993,0.040849,-0.059163,-0.069525,-0.091203,-0.021441,0.040857,0.033986,-0.052512,-0.029976,-0.04408,0.0029174,0.081851,0.12672,0.032813,-0.088632,0.078534,0.10781,0.069949,0.11857,0.014066,-0.025802,0.02033,0.24652,0.2016,-0.074062,-0.0062962,0.077766,0.10929,0.11232,0.026771,-0.013767,-0.044836,0.071103,-0.08286,0.18162,0.12806,0.15302,-0.11687,-0.24324,-0.26851,-0.21906,-0.17513,-0.21272,-0.16362,-0.14781,-0.15803,-0.032082,-0.068003,0.16114,0.087102,0.17505,0.14679,-0.072838,-0.055423,-0.088333}); return T; }
static bool solve(vector<double> L, vector<double>& B, int n) {
  for (int i = 0; i < n; i++) for (int j = 0; j <= i; j++) { double s = L[i*n+j]; for (int k = 0; k < j; k++) s -= L[i*n+k] * L[j*n+k]; if (i == j) { if (s <= 0) return false; L[i*n+i] = std::sqrt(s); } else L[i*n+j] = s / L[j*n+j]; }
  for (int c = 0; c < 3; c++) { for (int i = 0; i < n; i++) { double s = B[i*3+c]; for (int k = 0; k < i; k++) s -= L[i*n+k] * B[k*3+c]; B[i*3+c] = s / L[i*n+i]; } for (int i = n - 1; i >= 0; i--) { double s = B[i*3+c]; for (int k = i + 1; k < n; k++) s -= L[k*n+i] * B[k*3+c]; B[i*3+c] = s / L[i*n+i]; } } return true;
}
static inline void lut3(const float* T, float r, float g, float b, float* o) {
  float k = LN - 1, R = r * k, G = g * k, B = b * k; int i = min(LN - 2, (int)R), j = min(LN - 2, (int)G), l = min(LN - 2, (int)B); float x = R - i, y = G - j, z = B - l; const int sr = LN * LN * 3, sg = LN * 3, sb = 3; int p = i * sr + j * sg + l * sb, q = p + sr + sg + sb, a, c; float u, v, w;
  if (x >= y) { if (y >= z) { a = sr; c = sr + sg; u = x; v = y; w = z; } else if (x >= z) { a = sr; c = sr + sb; u = x; v = z; w = y; } else { a = sb; c = sb + sr; u = z; v = x; w = y; } }
  else { if (z >= y) { a = sb; c = sb + sg; u = z; v = y; w = x; } else if (z >= x) { a = sg; c = sg + sb; u = y; v = z; w = x; } else { a = sg; c = sg + sr; u = y; v = x; w = z; } }
  for (int n = 0; n < 3; n++) o[n] = T[p+n] * (1 - u) + T[p+a+n] * (u - v) + T[p+c+n] * (v - w) + T[q+n] * w;
}
// đường cong tương phản gốc, đo từ bộ rửa của bản Mac để hai bản ra màu gần nhau
static float curve(float x) { static const float X[] = { 0, .031f, .094f, .156f, .219f, .281f, .344f, .406f, .469f, .531f, .594f, .656f, .719f, .781f, .844f, .906f, .969f, 1 }, Y[] = { 0, .02f, .09f, .163f, .2515f, .3555f, .471f, .572f, .665f, .74f, .805f, .856f, .897f, .931f, .96f, .98f, .994f, 1 }; int i = 0; while (i < 16 && x > X[i+1]) i++; return Y[i] + (Y[i+1] - Y[i]) * cl((x - X[i]) / (X[i+1] - X[i])); }

// ── Cân bằng trắng: nhiệt độ + sắc thái ↔ tọa độ màu (công thức quỹ tích vật đen của Krystek) ──
static void uvOf(double T, double& u, double& v) { u = (0.860117757 + 1.54118254e-4 * T + 1.28641212e-7 * T * T) / (1 + 8.42420235e-4 * T + 7.08145163e-7 * T * T); v = (0.317398726 + 4.22806245e-5 * T + 4.20481691e-8 * T * T) / (1 - 2.89741816e-5 * T + 1.61456053e-7 * T * T); }
static void nrm(double T, double& nu, double& nv) { double a, b, c, d; uvOf(T * .995, a, b); uvOf(T * 1.005, c, d); double x = c - a, y = d - b, l = std::sqrt(x * x + y * y); nu = -y / l; nv = x / l; if (nv < 0) { nu = -nu; nv = -nv; } } // sắc thái dương = ánh sáng ngả lục (ảnh được bù hồng), giống Lightroom
static void toXYZ(double T, double tint, double* X) { double u, v, a, b; uvOf(T, u, v); nrm(T, a, b); u += a * tint / 3000; v += b * tint / 3000; double d = 2 * u - 8 * v + 4, x = 3 * u / d, y = 2 * v / d; X[0] = x / y; X[1] = 1; X[2] = (1 - x - y) / y; }
static void fromXYZ(const double* X, double& T, double& tint) { double d = X[0] + 15 * X[1] + 3 * X[2], u = 4 * X[0] / d, v = 6 * X[1] / d, best = 1e9; T = 5500; for (double m = 1e6 / 15000; m < 1e6 / 1800; m += .5) { double a, b, t = 1e6 / m; uvOf(t, a, b); double e = (a - u) * (a - u) + (b - v) * (b - v); if (e < best) { best = e; T = t; } } double a, b, p, q; uvOf(T, a, b); nrm(T, p, q); tint = ((u - a) * p + (v - b) * q) * 3000; }
typedef double M3[3][3];
static bool inv(const M3 a, M3 o) { double d = a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]); if (std::fabs(d) < 1e-12) return false; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) { int p = (j + 1) % 3, q = (j + 2) % 3, r = (i + 1) % 3, s = (i + 2) % 3; o[i][j] = (a[p][r] * a[q][s] - a[p][s] * a[q][r]) / d; } return true; }

struct Raw { int w = 0, h = 0, fw = 0, fh = 0; VF px; double temp = 5500, tint = 0; M3 cam{}, camI{}, xc{}; bool wb = false; double mul[3] = { 1, 1, 1 }; }; // px: sRGB tuyến tính, 1 = trắng của ảnh, có thể > 1
static std::list<std::pair<string, std::shared_ptr<Raw>>> cache; static std::map<string, VF> looks;
struct Look { VF T; string note; }; static std::map<string, Look> lookC;

static void shrink(Raw& r, int m) { // thu nhỏ bằng trung bình vùng
  int L = max(r.w, r.h); if (m <= 0 || L <= m) return; double s = (double)m / L; int w = max(1, (int)std::lround(r.w * s)), h = max(1, (int)std::lround(r.h * s)); VF t((size_t)w * r.h * 3), o((size_t)w * h * 3);
  auto pass = [](int n, int m, vector<int>& a, VF& W) { double k = (double)n / m; int c = (int)std::ceil(k) + 2; a.assign(m * 2, 0); W.assign((size_t)m * c, 0); for (int i = 0; i < m; i++) { double x0 = i * k, x1 = x0 + k; int p = (int)x0, q = min(n, (int)std::ceil(x1)); a[i*2] = p; a[i*2+1] = q; for (int j = p; j < q; j++) W[(size_t)i * c + j - p] = (float)((min(x1, j + 1.) - max(x0, (double)j)) / k); } return c; };
  vector<int> ax, ay; VF wx, wy; int cx = pass(r.w, w, ax, wx), cy = pass(r.h, h, ay, wy);
  par(r.h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < w; x++) { float s0 = 0, s1 = 0, s2 = 0; for (int j = ax[x*2]; j < ax[x*2+1]; j++) { float k = wx[(size_t)x * cx + j - ax[x*2]]; const float* p = &r.px[((size_t)y * r.w + j) * 3]; s0 += p[0] * k; s1 += p[1] * k; s2 += p[2] * k; } float* q = &t[((size_t)y * w + x) * 3]; q[0] = s0; q[1] = s1; q[2] = s2; } });
  par(h, [&](int a, int b) { for (int y = a; y < b; y++) { float* q = &o[(size_t)y * w * 3]; for (int j = ay[y*2]; j < ay[y*2+1]; j++) { float k = wy[(size_t)y * cy + j - ay[y*2]]; const float* p = &t[(size_t)j * w * 3]; for (int x = 0; x < w * 3; x++) q[x] += p[x] * k; } } });
  r.px.swap(o); r.w = w; r.h = h;
}
static std::shared_ptr<Raw> load(const string& path, int maxSide, bool exact = true) {
  string key = path + "|" + std::to_string(maxSide); for (auto it = cache.begin(); it != cache.end(); ++it) if (it->first == key) { cache.splice(cache.begin(), cache, it); return cache.front().second; }
  if (GetFileAttributesW(wide(path).c_str()) == INVALID_FILE_ATTRIBUTES) throw std::runtime_error("missing");
  auto L = std::make_unique<LibRaw>(); auto& P = L->imgdata.params; P.output_bps = 16; P.gamm[0] = P.gamm[1] = 1; P.no_auto_bright = 1; P.use_camera_wb = 1; P.output_color = 1; P.highlight = 2; P.user_qual = 3; P.use_camera_matrix = 1; P.adjust_maximum_thr = .95f;
  if (L->open_file(wide(path).c_str()) != LIBRAW_SUCCESS) throw std::runtime_error("unsupported");
  int fw = L->imgdata.sizes.iwidth, fh = L->imgdata.sizes.iheight; if (L->imgdata.sizes.flip & 4) std::swap(fw, fh); P.half_size = maxSide > 0 && max(fw, fh) / 2 >= maxSide;
  if (L->unpack() != LIBRAW_SUCCESS) throw std::runtime_error("decode"); if (L->dcraw_process() != LIBRAW_SUCCESS) throw std::runtime_error("decode");
  int e = 0; libraw_processed_image_t* im = L->dcraw_make_mem_image(&e); if (!im || im->type != LIBRAW_IMAGE_BITMAP || im->bits != 16) { if (im) LibRaw::dcraw_clear_mem(im); throw std::runtime_error("decode"); }
  auto R = std::make_shared<Raw>(); R->w = im->width; R->h = im->height; R->fw = fw; R->fh = fh; auto& C = L->imgdata.color;
  // LibRaw thu cả ảnh xuống để chừa chỗ cho vùng cháy → nhân trả lại; phần vượt 1 là chi tiết vùng sáng cứu được
  double mn = 1e9, mx = 0; for (int c = 0; c < 3; c++) { double m = C.pre_mul[c]; if (m > 0) { mn = min(mn, m); mx = max(mx, m); } } float k = (float)(mx > 0 && mn < 1e8 ? mx / mn : 1); if (!(k >= 1 && k < 12)) k = 1;
  const USHORT* s = (const USHORT*)im->data; int nc = im->colors; R->px.resize((size_t)R->w * R->h * 3); par(R->h, [&](int a, int b) { for (size_t i = (size_t)a * R->w; i < (size_t)b * R->w; i++) for (int c = 0; c < 3; c++) R->px[i*3+c] = s[i*nc + (nc < 3 ? 0 : c)] / 65535.f * k; });
  LibRaw::dcraw_clear_mem(im); shrink(*R, maxSide);
  // ma trận máy ảnh để đổi nhiệt độ màu sau khi rửa
  for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) { R->cam[i][j] = C.rgb_cam[i][j]; R->xc[i][j] = C.cam_xyz[i][j]; } double sum = 0; for (auto& r : R->xc) for (double v : r) sum += std::fabs(v); if (sum < 1e-6 || L->imgdata.idata.dng_version) { int q = 0; for (int i = 0; i < 2; i++) { double t = 0; for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) t += std::fabs(C.dng_color[i].colormatrix[a][b]); if (t > 1e-6) q = i; } double t = 0; for (auto& r : C.dng_color[q].colormatrix) for (float v : r) t += std::fabs(v); if (t > 1e-6) for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) R->xc[i][j] = C.dng_color[q].colormatrix[i][j]; } // tệp DNG: ma trận nằm trong tệp
  double cm[3] = { C.cam_mul[0], C.cam_mul[1], C.cam_mul[2] }; if (!(cm[0] > 0 && cm[1] > 0 && cm[2] > 0)) for (int c = 0; c < 3; c++) cm[c] = C.pre_mul[c];
  M3 xi; if (cm[0] > 0 && cm[1] > 0 && cm[2] > 0 && L->imgdata.idata.colors == 3 && inv(R->xc, xi) && inv(R->cam, R->camI)) { double X[3] = { 0, 0, 0 }; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) X[i] += xi[i][j] / cm[j]; if (X[1] > 0 && X[0] > 0 && X[2] > 0) { double y1 = X[1]; for (double& v : X) v /= y1; fromXYZ(X, R->temp, R->tint); for (int c = 0; c < 3; c++) R->mul[c] = cm[c] / cm[1]; R->wb = true; } }
  cache.emplace_front(key, R); int big = 0; for (auto it = cache.begin(); it != cache.end();) { bool b = it->second->px.size() > 24000000u; big += b; it = (b && big > 1) || std::distance(cache.begin(), it) > 5 ? cache.erase(it) : std::next(it); } return R;
}
static VF blurV(const VF& s, int w, int h, int r) { VF t(s.size()), o(s.size()); for (int n = 0; n < 2; n++) { const VF& a = n ? o : s; par(h, [&](int y0, int y1) { for (int y = y0; y < y1; y++) { const float* p = &a[(size_t)y * w]; double v = 0; for (int x = -r; x <= r; x++) v += p[max(0, min(w - 1, x))]; for (int x = 0; x < w; x++) { t[(size_t)y * w + x] = (float)(v / (2 * r + 1)); v += p[min(w - 1, x + r + 1)] - p[max(0, x - r)]; } } }); par(w, [&](int x0, int x1) { for (int x = x0; x < x1; x++) { double v = 0; for (int y = -r; y <= r; y++) v += t[(size_t)max(0, min(h - 1, y)) * w + x]; for (int y = 0; y < h; y++) { o[(size_t)y * w + x] = (float)(v / (2 * r + 1)); v += t[(size_t)min(h - 1, y + r + 1) * w + x] - t[(size_t)max(0, y - r) * w + x]; } } }); } return o; }

// ── Màu theo máy ảnh: so ảnh JPEG kèm trong RAW với bản rửa trung tính → suy ra cách pha màu của máy ──
static VF gsmall(const VF& s, int w, int h) { int n = w * h; VF o((size_t)n * 3), a(n); for (int c = 0; c < 3; c++) { for (int i = 0; i < n; i++) a[i] = s[i*3+c]; VF b = blurV(a, w, h, 1); for (int i = 0; i < n; i++) o[i*3+c] = g1(b[i]); } return o; }
static const Look& learn(const string& path) {
  auto f = lookC.find(path); if (f != lookC.end()) return f->second; if (lookC.size() > 400) lookC.clear(); auto done = [&](VF T, const char* n) -> const Look& { return lookC[path] = Look{ std::move(T), n }; };
  LibRaw L; if (L.open_file(wide(path).c_str()) != LIBRAW_SUCCESS || L.unpack_thumb() != LIBRAW_SUCCESS || L.imgdata.thumbnail.tformat != LIBRAW_THUMBNAIL_JPEG) return done({}, "không có ảnh máy");
  ComPtr<IWICStream> st; ComPtr<IWICBitmapDecoder> d; ComPtr<IWICBitmapFrameDecode> fr; ComPtr<IWICFormatConverter> fc; UINT jw = 0, jh = 0; WF->CreateStream(&st);
  if (FAILED(st->InitializeFromMemory((BYTE*)L.imgdata.thumbnail.thumb, L.imgdata.thumbnail.tlength)) || FAILED(WF->CreateDecoderFromStream(st.Get(), nullptr, WICDecodeMetadataCacheOnDemand, &d)) || FAILED(d->GetFrame(0, &fr)) || FAILED(fr->GetSize(&jw, &jh)) || max(jw, jh) < 480) return done({}, "không có ảnh máy");
  WF->CreateFormatConverter(&fc); if (FAILED(fc->Initialize(fr.Get(), GUID_WICPixelFormat24bppBGR, WICBitmapDitherTypeNone, nullptr, 0, WICBitmapPaletteTypeCustom))) return done({}, "lỗi"); vector<BYTE> jb((size_t)jw * jh * 3); if (FAILED(fc->CopyPixels(nullptr, jw * 3, (UINT)jb.size(), jb.data()))) return done({}, "lỗi");
  auto raw = load(path, 480); int w = raw->w, h = raw->h, N = w * h; VF A0(raw->px); for (float& v : A0) { float e = curve(g1(v)); v = e <= .04045f ? e / 12.92f : std::pow((e + .055f) / 1.055f, 2.4f); } VF A = gsmall(A0, w, h), J; float bestE = 1e9f;
  for (int o = 0; o < 4; o++) { int W = o & 1 ? jh : jw, H = o & 1 ? jw : jh; if ((W >= H) != (w >= h)) continue; Raw q; q.w = W; q.h = H; q.px.resize((size_t)W * H * 3);
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { int sx = o == 0 ? x : o == 1 ? y : o == 2 ? (int)jw - 1 - x : (int)jw - 1 - y, sy = o == 0 ? y : o == 1 ? (int)jh - 1 - x : o == 2 ? (int)jh - 1 - y : x; for (int c = 0; c < 3; c++) { float e = jb[((size_t)sy * jw + sx) * 3 + 2 - c] / 255.f; q.px[((size_t)y * W + x) * 3 + c] = e <= .04045f ? e / 12.92f : std::pow((e + .055f) / 1.055f, 2.4f); } }
    double ra = (double)w / h, rq = (double)W / H; int cw = rq > ra ? (int)(H * ra) : W, ch = rq > ra ? H : (int)(W / ra), ox = (W - cw) / 2, oy = (H - ch) / 2; VF t((size_t)w * h * 3), cr((size_t)w * h, 0); // cắt giữa cho đúng tỉ lệ rồi thu về cùng cỡ
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int x0 = ox + (int)((long long)x * cw / w), x1 = max(x0 + 1, ox + (int)((long long)(x + 1) * cw / w)), y0 = oy + (int)((long long)y * ch / h), y1 = max(y0 + 1, oy + (int)((long long)(y + 1) * ch / h)); x1 = min(x1, W); y1 = min(y1, H); float s[3] = { 0, 0, 0 }; int n = 0; for (int v = y0; v < y1; v++) for (int u = x0; u < x1; u++, n++) for (int c = 0; c < 3; c++) s[c] += q.px[((size_t)v * W + u) * 3 + c]; for (int c = 0; c < 3; c++) t[((size_t)y * w + x) * 3 + c] = s[c] / max(1, n); }
    VF j = gsmall(t, w, h); float s = 0; for (size_t i = 0; i < j.size(); i += 7) s += std::fabs(j[i] - A[i]); if (s < bestE) { bestE = s; J.swap(j); } }
  if (J.empty()) return done({}, "lệch khung"); double cr = 0, cj = 0; for (int i = 0; i < N; i++) { const float *a = &A[i*3], *b = &J[i*3]; cr += max(a[0], max(a[1], a[2])) - min(a[0], min(a[1], a[2])); cj += max(b[0], max(b[1], b[2])) - min(b[0], min(b[1], b[2])); } if (cj / N < .012 && cr > cj * 2.5) return done({}, "máy đặt đen trắng");
  vector<double> W(N, 1), m1, m3; double F[20]; auto edge = [&](int i) { float m = max(J[i*3], max(J[i*3+1], J[i*3+2])); return m > .985f || m < .012f ? .15 : 1.; }; vector<char> in(N); for (int i = 0; i < N; i++) { int x = i % w, y = i / w; in[i] = !(x < 6 || y < 6 || x >= w - 6 || y >= h - 6); W[i] = in[i] ? edge(i) : 0; }
  auto fit = [&](int n, double anch, const vector<double>* base, vector<double>& T) { vector<double> S(n * n, 0.); T.assign(n * 3, 0.); double tot = 0; auto add = [&](double r, double g, double b, const double* t, double k) { feat(r, g, b, F); for (int i = 0; i < n; i++) { double q = F[i] * k; for (int j = 0; j <= i; j++) S[i*n+j] += q * F[j]; for (int c = 0; c < 3; c++) T[i*3+c] += q * t[c]; } };
    for (int i = 0; i < N; i++) if (W[i] > 0) { double r = A[i*3], g = A[i*3+1], b = A[i*3+2], t[3]; for (int c = 0; c < 3; c++) { t[c] = J[i*3+c] - A[i*3+c]; if (base) t[c] -= (*base)[c] + (*base)[3+c] * r + (*base)[6+c] * g + (*base)[9+c] * b; } add(r, g, b, t, W[i]); tot += W[i]; }
    double k = anch * tot / 729, z[3] = { 0, 0, 0 }; for (int r = 0; r < 9; r++) for (int g = 0; g < 9; g++) for (int b = 0; b < 9; b++) add(r / 8., g / 8., b / 8., z, k); for (int i = 0; i < n; i++) S[i*n+i] += tot * 1e-6; return solve(S, T, n); };
  auto ap = [&](double r, double g, double b, double* o) { feat(r, g, b, F); o[0] = r; o[1] = g; o[2] = b; for (int c = 0; c < 3; c++) { for (int i = 0; i < 4; i++) o[c] += F[i] * m1[i*3+c]; for (int i = 0; i < 20; i++) o[c] += F[i] * m3[i*3+c]; } }; double med = 0, o[3];
  for (int it = 0; it < 3; it++) { vector<double> a, b; if (!fit(4, .018, nullptr, a) || !fit(20, .06, &a, b)) return done({}, "không khớp"); m1 = a; m3 = b; vector<double> R(N, 0.), q; for (int i = 0; i < N; i++) if (in[i]) { ap(A[i*3], A[i*3+1], A[i*3+2], o); double e = 0; for (int c = 0; c < 3; c++) e += (o[c] - J[i*3+c]) * (o[c] - J[i*3+c]); R[i] = std::sqrt(e); if (i % 5 == 0) q.push_back(R[i]); } if (q.empty()) return done({}, "không khớp"); std::sort(q.begin(), q.end()); med = q[q.size() / 2]; double s = med * 2.5 + 1e-4; for (int i = 0; i < N; i++) if (in[i]) W[i] = edge(i) / (1 + (R[i] / s) * (R[i] / s)); }
  if (med > .09) return done({}, "lệch quá nhiều"); double last = -1; for (int i = 0; i <= 32; i++) { double v = i / 32.; ap(v, v, v, o); double l = o[0] * .21 + o[1] * .72 + o[2] * .07; if (l < last - .004) return done({}, "đường sáng gãy"); last = max(last, l); }
  char nt[16]; snprintf(nt, sizeof nt, "%.3f", med); return done(bake(m1, m3), nt);
}

static json develop(const json& Q) {
  string path = Q.at("path"), out = Q.at("out"); json P = Q.value("p", json::object()); int maxS = (int)Q.value("max", 0.); auto num = [&](const char* k, double d) { auto i = P.find(k); return i != P.end() && i->is_number() ? i->get<double>() : d; };
  auto R = load(path, maxS); int w = R->w, h = R->h; size_t n = (size_t)w * h; float hl = cl((float)num("hl", 0) / 100), sh = cl((float)num("sh", 0) / 100), ev = (float)std::pow(2., num("exp", 0)), boost = cl((float)num("boost", 1)), nrL = cl((float)num("nrL", 0) / 100), nrC = cl((float)num("nrC", 0) / 100), sharp = cl((float)num("sharp", 0) / 100);
  double M[3][3] = { { 1, 0, 0 }, { 0, 1, 0 }, { 0, 0, 1 } }; double T = num("temp", R->temp), ti = num("tint", R->tint); bool wb = R->wb && (std::fabs(T - R->temp) > 1 || std::fabs(ti - R->tint) > .5);
  if (wb) { double X[3], c[3], g[3]; toXYZ(T, ti, X); for (int i = 0; i < 3; i++) { c[i] = 0; for (int j = 0; j < 3; j++) c[i] += R->xc[i][j] * X[j]; } if (c[0] > 0 && c[1] > 0 && c[2] > 0) { for (int i = 0; i < 3; i++) g[i] = (c[1] / c[i]) / R->mul[i]; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) { M[i][j] = 0; for (int k = 0; k < 3; k++) M[i][j] += R->cam[i][k] * g[k] * R->camI[k][j]; } } else wb = false; }
  VF px(n * 3); const VF& S = R->px;
  par(h, [&](int a, int b) { for (size_t i = (size_t)a * w; i < (size_t)b * w; i++) { float r = S[i*3], g = S[i*3+1], l = S[i*3+2]; if (wb) { float k = 1 - sm(.88f, 1.f, min(r, min(g, l))), x = (float)(M[0][0] * r + M[0][1] * g + M[0][2] * l), y = (float)(M[1][0] * r + M[1][1] * g + M[1][2] * l), z = (float)(M[2][0] * r + M[2][1] * g + M[2][2] * l); r += (x - r) * k; g += (y - g) * k; l += (z - l) * k; } px[i*3] = max(0.f, r * ev); px[i*3+1] = max(0.f, g * ev); px[i*3+2] = max(0.f, l * ev); } });
  if (nrL > 0 || nrC > 0) { // giảm nhiễu giữ cạnh: độ sáng và màu lọc riêng
    VF t(px); auto E = [](float v) { return std::sqrt(max(0.f, v)); }; float sL = .015f + nrL * .09f, sC = .05f + nrC * .16f; int st = nrC > 0 ? 2 : 1; par(h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < w; x++) { const float* p = &t[((size_t)y * w + x) * 3]; float r0 = E(p[0]), g0 = E(p[1]), b0 = E(p[2]), Y0 = .25f * r0 + .5f * g0 + .25f * b0, sy = 0, wy = 0, su = 0, sv = 0, wc = 0;
      for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { auto at = [&](int k, float& Y, float& U, float& V) { const float* q = &t[((size_t)max(0, min(h - 1, y + j * k)) * w + max(0, min(w - 1, x + i * k))) * 3]; float r = E(q[0]), g = E(q[1]), b = E(q[2]); Y = .25f * r + .5f * g + .25f * b; U = b - Y; V = r - Y; }; float Y, U, V, d = std::exp(-(i * i + j * j) / 4.f); at(1, Y, U, V); float e = (Y - Y0) / sL, k = d * std::exp(-e * e); sy += Y * k; wy += k; if (st > 1) at(st, Y, U, V); e = (Y - Y0) / sC; k = d * std::exp(-e * e); su += U * k; sv += V * k; wc += k; }
      float Y = Y0 + (sy / wy - Y0) * min(1.f, nrL * 1.4f), U = (b0 - Y0), V = (r0 - Y0); float m = min(1.f, nrC * 1.4f); U += (su / wc - U) * m; V += (sv / wc - V) * m; float r = Y + V, b2 = Y + U, g = (Y - .25f * r - .25f * b2) * 2; float* o = &px[((size_t)y * w + x) * 3]; o[0] = r > 0 ? r * r : 0; o[1] = g > 0 ? g * g : 0; o[2] = b2 > 0 ? b2 * b2 : 0; } }); }
  if (sh > 0 || hl > 0) { VF L(n); for (size_t i = 0; i < n; i++) L[i] = g1(min(1.f, .25f * px[i*3] + .6f * px[i*3+1] + .15f * px[i*3+2])); VF B = blurV(L, w, h, max(1, (int)(max(w, h) * .008))); // nâng tối / hạ sáng theo vùng
    par(h, [&](int a, int b) { for (size_t i = (size_t)a * w; i < (size_t)b * w; i++) { float e = sh * 2.1f * (1 - sm(0, .85f, B[i])) - hl * .12f * sm(.55f, 1, B[i]), k = std::pow(2.f, e); px[i*3] *= k; px[i*3+1] *= k; px[i*3+2] *= k; } }); }
  if (sharp > 0) { VF L(n); for (size_t i = 0; i < n; i++) L[i] = std::sqrt(.25f * px[i*3] + .6f * px[i*3+1] + .15f * px[i*3+2]); VF B = blurV(L, w, h, 1); par(h, [&](int a, int b) { for (size_t i = (size_t)a * w; i < (size_t)b * w; i++) { float l = L[i]; if (l < 1e-4f) continue; float v = max(0.f, l + (l - B[i]) * sharp * 1.6f) / l, k = min(2.5f, v * v); px[i*3] *= k; px[i*3+1] *= k; px[i*3+2] *= k; } }); }
  // sửa méo theo bảng máy ảnh ghi trong tệp (giống bản Mac): điểm ở bán kính r lấy từ r × (1 + v/16384); phóng nhẹ để không hở góc
  if (P.contains("ld") && P["ld"].is_array() && P["ld"].size() >= 11) { VF t; for (auto& v : P["ld"]) t.push_back((float)(v.get<double>() / 16384)); int m = (int)t.size(); float cx = w / 2.f, cy = h / 2.f, R0 = std::sqrt(cx * cx + cy * cy), e = min(cx, cy) / R0, mx = 1;
    auto cor = [&](float r) { float u = max(0.f, min(m - 1.001f, r * (m - 1) - .5f)); int i = (int)u; return 1 + t[i] + (t[min(m - 1, i + 1)] - t[i]) * (u - i); }; for (int k = 0; k <= 60; k++) mx = max(mx, cor(e + (1 - e) * k / 60.f)); float sc = 1 / mx; VF s(px); auto cw = [](float f, float* q) { float a = f * f, b = a * f; q[0] = -.5f * b + a - .5f * f; q[1] = 1.5f * b - 2.5f * a + 1; q[2] = -1.5f * b + 2 * a + .5f * f; q[3] = .5f * b - .5f * a; };
    par(h, [&](int a, int b) { for (int y = a; y < b; y++) for (int x = 0; x < w; x++) { float dx = (x + .5f - cx) * sc, dy = (y + .5f - cy) * sc, c = cor(std::sqrt(dx * dx + dy * dy) / R0), sx = dx * c + cx - .5f, sy = dy * c + cy - .5f; int x0 = (int)std::floor(sx), y0 = (int)std::floor(sy); float wx[4], wy[4], o[3] = { 0, 0, 0 }; cw(sx - x0, wx); cw(sy - y0, wy);
      for (int j = 0; j < 4; j++) { size_t yy = (size_t)max(0, min(h - 1, y0 + j - 1)) * w; for (int i = 0; i < 4; i++) { const float* q = &s[(yy + max(0, min(w - 1, x0 + i - 1))) * 3]; float k = wx[i] * wy[j]; o[0] += q[0] * k; o[1] += q[1] * k; o[2] += q[2] * k; } } float* q = &px[((size_t)y * w + x) * 3]; q[0] = max(0.f, o[0]); q[1] = max(0.f, o[1]); q[2] = max(0.f, o[2]); } }); }
  float k0 = 1 - hl * .35f, span = 1 - k0; int lk = (int)num("look", 0); float amt = lk > 0 ? cl((float)num("amt", 100) / 100) : 0; const VF* T3 = nullptr; string note; if (amt > 0) { T3 = &studio(); if (lk == 2) { const Look& q = learn(path); note = q.note; if (!q.T.empty()) T3 = &q.T; } }
  static VF CV; if (CV.empty()) { CV.resize(4097); for (int i = 0; i <= 4096; i++) CV[i] = curve(i / 4096.f); } auto cv = [&](float v) { float x = v * 4096; int i = min(4095, (int)x); return CV[i] + (CV[i+1] - CV[i]) * (x - i); };
  bool deep = P.value("deep", false), fine = P.value("fine", false); vector<USHORT> o16; vector<BYTE> o8; if (deep) o16.resize(n * 3); else o8.resize(n * 3);
  par(h, [&](int a, int b) { for (int y = a; y < b; y++) { UINT sd = (UINT)y * 73856093u | 1; for (int x = 0; x < w; x++) { size_t i = ((size_t)y * w + x) * 3; float c[3] = { px[i], px[i+1], px[i+2] }; if (hl > 0) { float m = max(c[0], max(c[1], c[2])); if (m > k0) { float s = (k0 + span * (1 - std::exp(-(m - k0) / max(1e-4f, span)))) / m; c[0] *= s; c[1] *= s; c[2] *= s; } }
    for (int q = 0; q < 3; q++) { c[q] = g1(c[q]); c[q] += (cv(c[q]) - c[q]) * boost; } if (T3) { float t[3]; lut3(T3->data(), c[0], c[1], c[2], t); for (int q = 0; q < 3; q++) c[q] += (t[q] - c[q]) * amt; }
    if (deep) for (int q = 0; q < 3; q++) o16[i+q] = (USHORT)(cl(c[q]) * 65535 + .5f); else { sd ^= sd << 13; sd ^= sd >> 17; sd ^= sd << 5; float dz = (sd & 0xffff) / 65536.f; for (int q = 0; q < 3; q++) o8[i+2-q] = (BYTE)min(255.f, cl(c[q]) * 255 + dz); } } } });
  if (deep) dump(out, o16.data(), o16.size() * 2); else writeJpeg(out, w, h, o8, fine ? 1.f : maxS > 0 ? .93f : .97f, fine || maxS <= 0);
  return { { "ok", true }, { "w", w }, { "h", h }, { "fw", R->fw }, { "fh", R->fh }, { "temp", std::lround(R->temp) }, { "tint", std::lround(R->tint) }, { "look", note } };
}

int main() {
  _setmode(_fileno(stdin), _O_BINARY); _setmode(_fileno(stdout), _O_BINARY); for (int i = 0; i <= 65536; i++) { double v = i / 65536.; G1T[i] = (float)(v <= .0031308 ? v * 12.92 : 1.055 * std::pow(v, 1 / 2.4) - .055); }
  if (FAILED(CoInitializeEx(nullptr, COINIT_MULTITHREADED)) || FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&WF)))) return 1;
  std::cout << "{\"ready\":true}\n" << std::flush; string line;
  while (std::getline(std::cin, line)) { json Q = json::parse(line, nullptr, false), r; if (!Q.is_object()) continue; auto t0 = std::chrono::steady_clock::now();
    try { int w = 0, h = 0;
      if (Q.contains("conv")) { vector<BYTE> b; openWic(Q["conv"], false, w, h, nullptr, &b); writeJpeg(Q.at("out"), w, h, b, .95f, true); r = { { "ok", true }, { "w", w }, { "h", h } }; }
      else if (Q.contains("px16")) { vector<USHORT> b; if (openWic(Q["px16"], true, w, h, &b, nullptr)) dump(Q.at("out"), b.data(), b.size() * 2); r = { { "ok", true }, { "w", w }, { "h", h } }; }
      else r = develop(Q); r["ms"] = (int)std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - t0).count(); }
    catch (const std::exception& e) { r = { { "ok", false }, { "error", string(e.what()).substr(0, 120) } }; } catch (...) { r = { { "ok", false }, { "error", "raw" } }; }
    r["id"] = Q.value("id", json(0)); std::cout << r.dump(-1, ' ', false, json::error_handler_t::replace) << "\n" << std::flush; }
  return 0;
}
