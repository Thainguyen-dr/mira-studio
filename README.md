# Mira Studio (bản Mac)

Phần mềm chỉnh ảnh chân dung làm đẹp, AI chạy hoàn toàn trên máy (Google MediaPipe, miễn phí), không gửi ảnh đi đâu.

## Tải app
Tải tệp `Mira-Studio-mac-arm64.zip` ở mục **[Releases](https://github.com/Thainguyen-dr/mira-studio/releases/latest)** (Mac chip Apple M1 trở lên), giải nén.

## Mở app
- App: `dist/Mira Studio-darwin-arm64/Mira Studio.app` — kéo vào thư mục Applications.
- Lần đầu mở: chuột phải → **Open** → **Open** (app chưa ký chứng chỉ Apple).

## Bố cục
- **Trái:** công cụ — Di chuyển (V), Xóa mụn tay (J), Gen Fill (E), Pen (P), Đẩy dáng (W), Phóng to vùng (B).
- **Giữa:** ảnh. Chụm 2 ngón / ⌘ + lăn chuột để phóng to, vuốt 2 ngón hoặc kéo để di chuyển, nhấp đúp để chuyển Vừa khung ↔ 100%.
  Khi phóng to, app vẽ lại phần đang xem ở độ phân giải gốc.
- **Phải:** 5 thẻ
  - *Chân dung:* Tự động làm đẹp · Xóa mụn AI · Xóa khuyết điểm da cơ thể · Mịn da · Nếp nhăn · Quầng thâm · Đều màu da · Giảm bóng dầu · Trắng da · Hồng hào · Thon mặt, V-line, cằm, mắt, mũi, môi, khóe cười · Mắt sáng, trắng răng, môi tươi.
    Trang điểm tách riêng: *Makeup Looks* (6 bộ dựng sẵn) · *Lips* (son, độ bóng, son lòng môi, viền môi) · *Eyes* (phấn mắt, kẻ mắt, chuốt mi, bọng mắt cười, chân mày) · *Cheeks & Contour* (má hồng, tạo khối, highlight). Chỉ đổi màu, giữ vân da.
  - *Màu sắc:* Phơi sáng, Tương phản, Vùng sáng/tối, Điểm trắng/đen, Nhiệt độ, Sắc thái, Độ rực, Bão hòa, Độ trong, Làm nét, Lung linh, Phai màu, Viền tối, Hạt phim, **Đường cong (Curves)**, **HSL 8 màu**, **Tách tông**.
  - *LUT:* 13 phong cách màu máy ảnh & phim tự pha + **Nhập LUT .cube** (LUT chính hãng tải về từ trang của hãng).
  - *Phông nền:* làm mờ, màu đơn, ảnh nền, xóa nền (PNG).
  - *Preset:* preset dựng sẵn + lưu preset riêng.
- **Dưới:** dải ảnh, chọn nhiều ảnh, Đồng bộ thông số, Sao chép/Dán.

## AI chạy trên máy
- **MediaPipe** (Google, Apache-2.0): tìm khuôn mặt (kể cả mặt nhỏ trong ảnh toàn thân), 478 điểm mốc, tách vùng da / tóc / người.
- **LaMa** (Apache-2.0): nút *✦ AI xóa mụn cao cấp* và công cụ *AI xóa* (E) — AI vẽ lại da/nền thật thay vì làm mờ.
- **Generative Fill (không cần gõ lệnh):** tô bằng cọ Gen Fill (E) hoặc chọn *✦ Generative Fill* rồi khoanh bằng Marquee / Lasso / Pen — buông tay là AI tự lấp. 3 chế độ: *Auto* (LaMa dựng bố cục + thuật toán tổng hợp kết cấu PatchMatch tự phát triển, `src/fill-worker.js`, vẽ chi tiết thật ở độ phân giải gốc) · *Fast* (chỉ LaMa) · *Content-Aware* (chỉ tổng hợp kết cấu). Không sinh vật thể mới theo câu lệnh như Photoshop Firefly.
- **MODNet** (Apache-2.0): tách người khỏi nền tới sợi tóc (thẻ Phông nền), xuất PNG tách nền độ phân giải gốc.
- **magic_touch** (Google MediaPipe 0.10.21, Apache-2.0): công cụ *AI chọn vật thể* (A) — bấm: thêm · ⌥ bấm: bỏ · ⇧ bấm: chỉ giữ vật thể đó.
- Chạy bằng onnxruntime (Microsoft, MIT) ngay trên máy, không cần mạng, không gửi ảnh đi đâu.

## Phím tắt
Bấm nút ⌘ trên thanh trên cùng hoặc phím ? để xem bảng phím tắt đầy đủ (theo Photoshop).

⌘O nhập · ⌘E xuất · ⌘Z / ⇧⌘Z hoàn tác / làm lại · giữ `\` xem ảnh gốc · giữ Space để kéo ảnh · + / − / 0 / 1 phóng to, thu nhỏ, vừa khung, 100% · ←/→ chuyển ảnh · nhấp đúp thanh trượt để về mặc định.

## Cho người sửa mã
```bash
npm install
npm run models   # tải mô hình AI từ Releases
npm start        # chạy từ mã nguồn
npm run pack     # đóng gói lại thành .app
```
- `src/engine.js` — xử lý ảnh (làm đẹp tại chỗ → bảng màu 3D → chỉnh dáng → phông nền).
- `src/ai-worker.js`, `src/ai.js` — AI chạy ở luồng riêng.
- `src/fill-worker.js` — tổng hợp kết cấu (PatchMatch nhiều tầng) cho Generative Fill.
- `src/app.js` — giao diện. `main.js` — cửa sổ, đọc HEIC, lưu tệp.
- `build/make-icon.js` — tạo biểu tượng từ `src/logo.svg`.

## Giấy phép & chính sách
- [LICENSE](LICENSE) — bản quyền thuộc tác giả; được xem mã và dùng app, không được sao chép / bán lại.
- [PRIVACY.md](PRIVACY.md) — ảnh xử lý hoàn toàn trên máy, không thu thập dữ liệu.
- [SECURITY.md](SECURITY.md) — báo lỗi bảo mật riêng tư.
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) — thư viện và mô hình AI mã nguồn mở được dùng.
