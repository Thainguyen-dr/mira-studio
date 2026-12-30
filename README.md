# Mira Studio (Mac và Windows)

**Tác giả:** Đỗ Quốc Thái Nguyên · © 2026 · Bảo lưu mọi quyền.

Phần mềm chỉnh ảnh chân dung làm đẹp, AI chạy hoàn toàn trên máy (Google MediaPipe, miễn phí), không gửi ảnh đi đâu.

## Tải app
Mở được ảnh JPG, PNG, HEIC, TIFF và **RAW** (Sony ARW, Canon CR2/CR3, Nikon NEF, Fujifilm RAF, DNG…). RAW được rửa bằng bộ rửa riêng của Mira (`native/mira-raw.swift`, Core Image của macOS, tính bằng số thực trên dữ liệu cảm biến): chỉnh lại phơi sáng, kéo lại vùng cháy / vùng tối, nhiệt độ màu, giảm nhiễu, sửa ống kính ngay trong app.

Tải tệp `Mira-Studio-mac-arm64.zip` ở mục **[Releases](https://github.com/Thainguyen-dr/mira-studio/releases/latest)** (Mac chip Apple M1 trở lên), giải nén.

**Windows 10 / 11 (64-bit):** tải `Mira-Studio-win-x64-setup.exe` ở cùng trang Releases, mở tệp là app tự cài và tự chạy, có biểu tượng ngoài màn hình.
Bộ cài chưa có chứng chỉ trả phí nên Windows có thể hiện bảng xanh "Windows protected your PC": bấm **More info** → **Run anyway**.

| | Mac (Apple M1 trở lên) | Windows |
|---|---|---|
| Làm đẹp da, tách nền, chọn vật thể AI, màu, LUT, lớp, xuất ảnh | có | có |
| Rửa ảnh RAW | có | có (LibRaw; sửa méo ống kính cho máy Sony) |
| Mở ảnh HEIC | có | cần cài "HEIF Image Extensions" từ Microsoft Store |
| Xóa vật thể / Generative Fill | AI tạo sinh, "Vẽ thật hơn" | AI LaMa + dựng lại chất liệu, chưa có AI tạo sinh |

## Mở app (Mac)
- App: `dist/Mira Studio-darwin-arm64/Mira Studio.app` — kéo vào thư mục Applications.
- Lần đầu mở: chuột phải → **Open** → **Open** (app chưa ký chứng chỉ Apple).

## Bố cục
- **Trái:** công cụ — Di chuyển (V), Xóa mụn tay (J), Gen Fill (E), Pen (P), Đẩy dáng (W), Phóng to vùng (B).
- **Giữa:** ảnh. Chụm 2 ngón / ⌘ + lăn chuột để phóng to, vuốt 2 ngón hoặc kéo để di chuyển, nhấp đúp để chuyển Vừa khung ↔ 100%.
  Khi phóng to, app vẽ lại phần đang xem ở độ phân giải gốc. Bản xem trước vẽ ở luồng riêng và tính sẵn ảnh kế tiếp → chuyển ảnh, kéo thanh trượt không bị giật.
- **Phải (kiểu phần mềm chuyên nghiệp):** histogram RGB luôn hiện ở trên (báo % cháy sáng / mất chi tiết tối) + thanh thẻ dọc:
  - *Ánh sáng:* **Rửa ảnh RAW** (phơi sáng EV, kéo lại vùng cháy sáng / vùng tối, nhiệt độ màu K, sắc thái, tương phản gốc, giảm nhiễu RAW, làm nét khi rửa, sửa méo ống kính) · Phơi sáng, Tương phản, Vùng sáng/tối, Điểm trắng/đen, Khử mờ sương · Levels · **Đường cong RGB / Độ sáng (giữ màu) / Đỏ / Lục / Lam**.
  - *Màu:* Cân bằng trắng, Độ rực, Bão hòa · **Bánh xe màu** cho vùng tối / trung tính / vùng sáng / tổng thể (kèm độ sáng từng vùng) · **Chỉnh màu nâng cao (Color Editor)**: ống hút màu trên ảnh (phím I), chỉnh độ rộng, độ mềm, sắc độ, bão hòa, độ sáng của đúng màu đó, xem vùng màu bị ảnh hưởng · HSL 8 màu · Tông da đồng đều.
  - *Chi tiết:* Độ trong, Làm nét, Lung linh, Phai màu, Viền tối, Hạt phim, Giảm nhiễu.
  - *Lớp:* lớp chỉnh màu từ vùng chọn / cho nền / **cọ vẽ mask (K)** / **gradient thẳng & tròn (G)** / cả ảnh · **giới hạn theo độ sáng (Luma Range)** và **theo màu** · hiện mask lớp · độ mờ lớp. Chọn lớp rồi chỉnh ở các thẻ Ánh sáng / Màu / Chi tiết.
  - *Chân dung:* Tự động làm đẹp · Xóa mụn AI · Mịn da · Nếp nhăn · Quầng thâm · Đều màu da · Trắng da · Chỉnh dáng mặt · Trang điểm (6 bộ dựng sẵn, môi, mắt, má & tạo khối).
  - *Tách nền:* chọn chủ thể / vật thể bằng AI, tinh chỉnh viền, làm mờ / màu đơn / ảnh nền / xóa nền (PNG).
  - *LUT:* 13 phong cách tự pha + nhập LUT .cube · áp cho ảnh đang xem / ảnh đã tick / tất cả ảnh (thẻ Style và nút Tự động làm đẹp cũng vậy); nút **↶ Lùi cả loạt** trên dải ảnh hoàn tác một lần cho mọi ảnh.
  - *Style:* preset dựng sẵn, lưu preset · **Style** chỉ chứa các nhóm thông số anh chọn, áp cho một hoặc nhiều ảnh.
  - *Lịch sử:* quay lại bất kỳ bước nào.
- **Dưới:** dải ảnh hiện luôn màu sau chỉnh · tick nhiều ảnh bằng ⇧ bấm (cả dãy) hoặc ⌘ bấm (từng ảnh) · **chấm sao 1–5 và nhãn màu (phím 1–9)**, lọc ảnh theo sao / nhãn · **So sánh ảnh** (phím C, xem 2–6 ảnh cạnh nhau) · Sao chép / Dán / Đồng bộ **có chọn nhóm thông số** (RAW, ánh sáng, cân bằng trắng, màu, chi tiết, LUT, chân dung, lớp gradient, phông nền).
- **Xuất ảnh (⌘E):** ảnh đang xem / đã tick / tất cả · JPEG, PNG, **JPEG + PNG cùng lúc**, TIFF 16-bit, PNG tách nền · cỡ gốc hoặc tự nhập cạnh dài · lưu vào thư mục bất kỳ hoặc cạnh ảnh gốc, có thư mục con, đuôi tên tùy ý · ảnh trùng tên thì đánh số / bỏ qua / ghi đè (**không bao giờ ghi đè ảnh gốc**) · ảnh lỗi không làm dừng cả loạt, có nút làm lại riêng các ảnh đó.

## AI chạy trên máy
- **MediaPipe** (Google, Apache-2.0): tìm khuôn mặt (kể cả mặt nhỏ trong ảnh toàn thân), 478 điểm mốc, tách vùng da / tóc / người.
- **LaMa** (Apache-2.0): nút *✦ AI xóa mụn cao cấp* và công cụ *AI xóa* (E) — AI vẽ lại da/nền thật thay vì làm mờ.
- **Segment Anything 2.1** (Meta, Apache-2.0): AI nhận diện vật thể cho **mọi công cụ chọn**.
  - *Chọn vật thể (A)*: rê chuột là thấy ngay vật sẽ được chọn. Bấm = cả vật, bấm lại = bỏ, quét = mọi vật nét đi qua, khoanh vòng = vật bên trong, ⌥ = bớt, ⇧ = chỉ vật này, `[` `]` = nhỏ lại / lớn ra. Chọn xong dùng ngay: tạo sinh, tách lớp, tách nền, chỉnh màu, đảo vùng.
  - *Marquee / Lasso / Pen / cọ chọn nhanh*: vùng khoanh chỉ là gợi ý — AI tự tìm đúng mép vật thể bên trong (tắt được bằng ô "AI nhận diện vật thể trong vùng khoanh").
  - Ảnh đồ vật (không có người): AI quét cả ảnh, chọn chủ thể chính, bỏ mảnh vụn / nền sót.
- **Generative Fill (không cần gõ lệnh)** — tô bằng cọ Gen Fill (E) hoặc chọn *✦ Generative Fill* rồi khoanh vùng; AI tự tìm vật trong vùng và vẽ lại:
  - *Tự động (mặc định)*: AI xóa vật **OSOR** (một bước, trên nền SDXL Inpainting, Core ML, GPU chip Apple) xóa cả vật lẫn bóng đổ và vẽ tiếp nền phía sau ; trước khi vẽ, AI tách từng vật dưới nét cọ để xóa trọn vật chính cùng đồ dính liền và giữ nguyên vật chỉ bị quẹt trúng; vật lớn được dọn phần sót và vẽ lại chất liệu gần độ phân giải thật (khoảng 7–23 giây, vật nhỏ nhanh hơn); người, vật đứng trước được giữ nguyên điểm ảnh gốc. Máy dưới 16 GB bộ nhớ hoặc macOS cũ hơn 15 dùng cách cũ (LaMa + Stable Diffusion 1.5).
  - **Vẽ thật hơn** (tùy chọn, máy từ 32 GB bộ nhớ): sau khi xóa xong, AI lớn **FLUX.2 [klein] 4B + erase_v1** vẽ lại phần nền cho giống ảnh chụp, chạy nền khoảng 40 giây mỗi vùng trên M1 Max trong lúc bạn làm việc khác; xong thì tự thay vào, bản nhanh vẫn giữ trong hàng ảnh nhỏ. Mô hình 4,2 GB chỉ tải khi bạn bật.
  - *Tạo mới*: SD tưởng tượng lại hoàn toàn phần bị che / mất.
  - *Xóa vật thể* (LaMa + kết cấu) · *Nhanh* (LaMa) · *Content-Aware* (PatchMatch).
  - **↻ Phương án khác**: vẽ lại theo phương án mới.
  - Bước khử “bóng mờ” chỉ chạy khi xung quanh là nền phẳng; cạnh vật nhiều màu (vd. hoa đỏ sát tường) app giữ nguyên kết quả AI để không loang màu.
  - Mô hình OSOR (~2 GB) và SD (~2,1 GB, chỉ khi dùng *Tạo mới*) tự tải lần đầu dùng (lưu ở `~/Library/Application Support/Mira Studio/models`).
- **Màu RAW** (`native/mira-raw.swift`): giải mã bằng bộ RAW của macOS (tính số thực trên dữ liệu cảm biến), rồi pha màu theo một trong ba cách:
  - *Studio* (mặc định): công thức chung, hệ số tự khớp từ phép đo trên 321 ảnh RAW Sony A7 V của tác giả so với ảnh xem trước mặc định trong Capture One. Không chứa bảng màu hay tệp nào của Capture One; không liên kết với Capture One.
  - *Theo máy ảnh*: so với ảnh JPEG máy tự tạo nằm trong chính tệp RAW để suy ra màu của máy, nên không cần bảng màu riêng cho từng hãng.
  - *Trung tính*: màu gốc của macOS.
  - Bản xuất / phóng to dùng tệp trung gian giữ trọn độ phân giải màu (4:4:4). Đã đo với Sony ARW và 12 máy Canon, Nikon, Fujifilm, Panasonic.
  - Xuất **TIFF 16-bit**: ảnh RAW / TIFF 16-bit được tính bằng số thực từ dữ liệu gốc tới lúc ghi tệp, giữ thông tin chụp.
- **MODNet** (Apache-2.0): tách người khỏi nền tới sợi tóc (thẻ Phông nền), xuất PNG tách nền độ phân giải gốc.
- **magic_touch** (Google MediaPipe 0.10.21, Apache-2.0): công cụ *AI chọn vật thể* (A) — bấm: thêm · ⌥ bấm: bỏ · ⇧ bấm: chỉ giữ vật thể đó.
- Chạy bằng onnxruntime (Microsoft, MIT) ngay trên máy, không cần mạng, không gửi ảnh đi đâu.

## Phím tắt
Bấm nút ⌘ trên thanh trên cùng hoặc phím ? để xem bảng phím tắt đầy đủ (theo Photoshop).

⌘O nhập · ⌘E xuất · **⌘J tách vùng chọn thành lớp mới (nền trong suốt)** · bấm đúp khi vẽ Pen = khép vùng · ⌘Z / ⇧⌘Z hoàn tác / làm lại · giữ `\` xem ảnh gốc · giữ Space để kéo ảnh · + / − / 0 / ⌘1 phóng to, thu nhỏ, vừa khung, 100% · 1–5 chấm sao · 6–9 nhãn màu · I hút màu · C so sánh ảnh · ←/→ chuyển ảnh · nhấp đúp thanh trượt để về mặc định.

## Cho người sửa mã
```bash
npm install
npm run models   # tải mô hình AI từ Releases
npm start        # chạy từ mã nguồn
npm run pack     # đóng gói lại thành .app
```
- `src/engine.js` — xử lý ảnh (làm đẹp tại chỗ → bảng màu 3D → chỉnh dáng → phông nền).
- `src/ai-worker.js`, `src/ai.js` — AI chạy ở luồng riêng.
- `src/sam.js` + `ai-native.js` — Segment Anything (nhận diện vật thể).
- `native/mira-raw.swift` + `raw-native.js` — bộ rửa RAW chạy thường trực (giữ tệp đang mở → chỉnh lại chỉ ~0,3 giây).
- `native/mira-erase.swift` + `erase-native.js` — AI xóa vật OSOR qua Core ML.
- `native/mira-hq.swift` + `hq-native.js` + `hq-model/` — AI vẽ thật hơn (FLUX.2 klein) qua Core ML.
- `native/mira-gen.swift` + `gen-native.js` — Stable Diffusion Inpainting qua Core ML (`npm run build:gen` để biên dịch).
- `src/fill-worker.js` — tổng hợp kết cấu (PatchMatch nhiều tầng) cho Generative Fill.
- `src/app.js` — giao diện. `main.js` — cửa sổ, đọc HEIC, lưu tệp.
- `build/make-icon.js` — tạo biểu tượng từ `src/logo.svg`.

## Giấy phép & chính sách
- [LICENSE](LICENSE) — bản quyền thuộc tác giả; được xem mã và dùng app, không được sao chép / bán lại.
- [PRIVACY.md](PRIVACY.md) — ảnh xử lý hoàn toàn trên máy, không thu thập dữ liệu.
- [SECURITY.md](SECURITY.md) — báo lỗi bảo mật riêng tư.
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) — thư viện và mô hình AI mã nguồn mở được dùng.
