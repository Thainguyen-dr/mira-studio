// Mira Studio — đa ngôn ngữ. Giao diện viết bằng tiếng Việt; khi chọn ngôn ngữ khác, mọi chữ trên màn hình
// (chữ, tiêu đề gợi ý, ô nhập) được thay theo bảng dịch dưới đây. Không có bản dịch → dùng tiếng Anh → tiếng Việt.
export const LANGS = [['en', 'English'], ['vi', 'Tiếng Việt'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어']];

const EN = {
  // thanh trên cùng, chung
  'Hoàn tác': 'Undo', 'Làm lại': 'Redo', 'Giữ để so sánh': 'Hold to Compare', 'Trước | Sau': 'Before | After', 'Điểm AI': 'AI Points', 'Vừa khung': 'Fit', 'Giao diện': 'Appearance', 'Xuất ảnh': 'Export', 'Phím tắt': 'Shortcuts',
  'Tông màu giao diện': 'Theme', 'Ngôn ngữ': 'Language', 'Xanh dương': 'Blue', 'Tím': 'Violet', 'Ngọc lục': 'Teal', 'Cam vàng': 'Amber', 'Hồng': 'Pink', 'Xám than': 'Graphite',
  'Di chuyển': 'Move', 'Xóa mụn': 'Heal', 'AI xóa': 'AI Remove', 'Đẩy dáng': 'Liquify', 'Phóng to': 'Bloat', 'Thu phóng': 'Zoom',
  'Ảnh gốc': 'Original', 'Thả ảnh để nhập': 'Drop images to import', 'Kéo thả ảnh chân dung vào đây': 'Drag portrait photos here', 'Hoặc bấm': 'Or click', 'Nhập ảnh': 'Import', '+ Nhập ảnh': '+ Import',
  'để mở một hay nhiều ảnh (JPG, PNG, HEIC…). Ảnh chỉ xử lý trên máy này.': 'to open one or more photos (JPG, PNG, HEIC…). Photos are processed on this Mac only.',
  'Ảnh': 'Photos', 'Chọn tất cả': 'Select All', 'Sao chép thông số': 'Copy Settings', 'Dán': 'Paste', 'Đồng bộ thông số': 'Sync Settings', 'đã chọn': 'selected',
  'Không thấy mặt': 'No face', 'Lỗi AI': 'AI error', 'AI đang xem…': 'AI analyzing…', 'mặt': 'faces', 'khuôn mặt': 'faces',
  // thẻ
  'Chân dung': 'Portrait', 'Màu sắc': 'Color', 'LUT': 'LUTs', 'Phông nền': 'Cutout', 'Preset': 'Presets', 'Lịch sử': 'History',
  // chân dung
  '✦ Tự động làm đẹp': '✦ Auto Beautify', 'Tự động làm đẹp': 'Auto Beautify', 'AI nhận diện khuôn mặt và vùng da trên từng ảnh.': 'AI detects faces and skin in every photo.',
  'AI làm sạch da': 'AI Skin Cleanup', '✦ AI xóa mụn cao cấp': '✦ AI Pro Blemish Removal', 'AI xóa mụn cao cấp': 'AI Pro Blemish Removal',
  'Xóa sạch nốt mụn, thâm bằng AI vẽ lại da. Mất vài giây mỗi khuôn mặt.': 'Removes blemishes by repainting real skin with AI. Takes a few seconds per face.',
  'Cần bản app Mac để dùng AI xóa mụn cao cấp.': 'AI Pro Blemish Removal needs the Mac app.',
  'Xóa mụn AI': 'AI Blemish Removal', 'Xóa khuyết điểm da cơ thể': 'Body Skin Cleanup', 'Mịn da': 'Skin Smoothing', 'Đều sáng tối da (dodge & burn)': 'Dodge & Burn', 'Xóa nếp nhăn, rãnh cười': 'Wrinkles & Smile Lines',
  'Xóa quầng thâm': 'Dark Circles', 'Đều màu da': 'Even Skin Tone', 'Giảm bóng dầu': 'Reduce Shine', 'Chỉ áp lên vùng da': 'Apply to skin only',
  'Tông da': 'Skin Tone', 'Da trong (bớt vàng, sáng trong)': 'Clear Skin (less yellow, luminous)', 'Trắng da': 'Whiten', 'Hồng hào': 'Rosy',
  'Khuôn mặt': 'Face Shape', 'Áp dụng cho': 'Apply to', 'Tất cả': 'All', 'Mặt': 'Face', 'Thon mặt': 'Slim Face', 'Gọt cằm V-line': 'V-line Jaw', 'Cằm ngắn ↔ dài': 'Chin Shorter ↔ Longer', 'Mắt to': 'Eye Size', 'Thon mũi': 'Slim Nose', 'Môi đầy': 'Fuller Lips', 'Khóe môi cười': 'Smile Corners',
  'Bấm vào khuôn mặt trên ảnh hoặc chọn ở đây để chỉnh riêng.': 'Click a face in the photo or pick one here to adjust it alone.', 'Bấm vào một khuôn mặt trên ảnh hoặc chọn ở đây để chỉnh riêng mặt đó.': 'Click a face in the photo or pick one here to adjust it alone.',
  'Đang chỉnh chung cho mọi khuôn mặt (trừ mặt có dấu • đã chỉnh riêng).': 'Adjusting all faces (except faces marked • with their own settings).', 'Đang chỉnh riêng Mặt': 'Adjusting only Face', 'khung sáng trên ảnh). Các mặt khác không đổi.': 'highlighted box). Other faces stay unchanged.',
  'Mắt, răng, môi': 'Eyes, Teeth & Lips', 'Mắt sáng': 'Brighten Eyes', 'Trắng răng': 'Whiten Teeth', 'Môi tươi': 'Lip Color', 'Đặt lại': 'Reset', 'Đưa các thanh trong mục này về mặc định': 'Reset this section',
  // màu
  'Ánh sáng': 'Light', 'Phơi sáng': 'Exposure', 'Tương phản': 'Contrast', 'Vùng sáng': 'Highlights', 'Vùng tối': 'Shadows', 'Điểm trắng': 'Whites', 'Điểm đen': 'Blacks',
  'Màu': 'Color', 'Nhiệt độ (lạnh ↔ ấm)': 'Temperature', 'Sắc thái (xanh ↔ hồng)': 'Tint', 'Độ rực': 'Vibrance', 'Độ bão hòa': 'Saturation',
  'Chi tiết & hiệu ứng': 'Detail & Effects', 'Độ trong (clarity)': 'Clarity', 'Làm nét': 'Sharpen', 'Lung linh': 'Glow', 'Phai màu': 'Fade', 'Viền tối': 'Vignette', 'Hạt phim': 'Grain',
  'Đường cong (Curves)': 'Curves', 'Đỏ': 'Red', 'Lục': 'Green', 'Lam': 'Blue', 'Bấm để thêm điểm, kéo để uốn đường cong, nhấp đúp vào điểm để xóa.': 'Click to add a point, drag to bend the curve, double-click a point to delete it.',
  'HSL theo màu': 'HSL / Color', 'Đang chỉnh': 'Editing', 'Sắc độ (Hue)': 'Hue', 'Bão hòa': 'Saturation', 'Độ sáng': 'Luminance', 'Cam': 'Orange', 'Vàng': 'Yellow', 'Ngọc': 'Aqua',
  'Tách tông (Color grading)': 'Color Grading', 'Màu vùng tối': 'Shadows Hue', 'Đậm nhạt vùng tối': 'Shadows Saturation', 'Màu vùng sáng': 'Highlights Hue', 'Đậm nhạt vùng sáng': 'Highlights Saturation', 'Cân bằng': 'Balance',
  // LUT
  'Phong cách màu kiểu máy ảnh và phim, tự pha sẵn. Có LUT chính hãng (tệp .cube) thì bấm': 'Built-in camera & film looks. Have an official LUT (.cube)? Click', 'Nhập LUT': 'Import LUT', '+ Nhập LUT (.cube)': '+ Import LUT (.cube)', 'Độ mạnh LUT': 'LUT Amount', 'Không dùng': 'None',
  'Cổ điển Đức': 'German Classic', 'Đơn sắc Đức': 'German Mono', 'Chrome dịu': 'Soft Chrome', 'Phim dương bản': 'Slide Film', 'Âm bản chân dung': 'Portrait Negative', 'Phim vàng ấm': 'Warm Gold Film', 'Chân dung kem': 'Creamy Portrait', 'Điện ảnh xanh–cam': 'Teal & Orange', 'Bắc Âu lạnh': 'Nordic Cool', 'Pastel Hàn': 'Korean Pastel', 'Phim Hồng Kông': 'Hong Kong Film', 'Matte nâu': 'Brown Matte', 'Đen trắng mềm': 'Soft B&W',
  'Đen sâu, màu trầm ấm, tương phản đậm': 'Deep blacks, rich warm tones, strong contrast', 'Đen trắng tương phản cao, đen sâu': 'High-contrast black & white', 'Màu dịu, trời xanh trầm, tương phản mềm': 'Muted colors, deep blue sky, soft contrast', 'Màu rực, xanh lá và lam đậm': 'Vivid colors, rich greens and blues',
  'Da mịn hồng ấm, tương phản thấp': 'Smooth warm skin, low contrast', 'Vàng ấm hoài niệm, hơi bạc màu': 'Nostalgic warm gold, slightly faded', 'Pastel nhẹ, da kem mịn': 'Soft pastel, creamy skin', 'Bóng tối xanh ngọc, vùng sáng cam': 'Teal shadows, orange highlights', 'Lạnh, nhạt màu, mờ sương': 'Cool, desaturated, misty', 'Sáng trong, hồng nhẹ, tương phản thấp': 'Bright, soft pink, low contrast', 'Bóng tối xanh lục, vùng sáng vàng ấm': 'Green shadows, warm yellow highlights', 'Bạc màu, bóng tối nâu ấm': 'Faded, warm brown shadows', 'Đen trắng dịu, xám mịn': 'Gentle black & white',
  // preset
  'Bấm một preset để áp toàn bộ thông số. Có thể lưu thông số hiện tại thành preset của riêng anh.': 'Click a preset to apply all its settings. You can save the current settings as your own preset.', 'Tên preset mới': 'New preset name', 'Lưu': 'Save',
  'Gốc': 'Original', 'Tự nhiên': 'Natural', 'Hàn Quốc': 'Korean', 'Trong veo': 'Crystal Clear', 'Cưới sang': 'Wedding', 'Kỷ yếu': 'Yearbook', 'Film ấm': 'Warm Film', 'Đen trắng': 'Black & White',
  // phông nền
  'AI tự tách người khỏi nền, không cần tô tay.': 'AI separates people from the background automatically.', 'AI đã tách người khỏi nền, không cần tô tay.': 'AI has separated people from the background.', 'AI đang phân tích ảnh…': 'AI is analyzing the photo…', 'Không tách được nền ảnh này.': 'Could not separate this background.',
  'Chọn vùng': 'Select', '✦ Chọn chủ thể': '✦ Select Subject', '◎ Chọn vật thể': '◎ Object Selection', '✎ Chọn nhanh': '✎ Quick Selection', '≋ Tinh chỉnh viền': '≋ Refine Edge', '▭ Quét khung': '▭ Marquee', '◌ Quét tự do': '◌ Lasso', '◐ Vật liệu trong suốt (voan, ren, kính)': '◐ Transparent Material (veil, lace, glass)',
  'Cọ chọn nhanh thông minh (tự bám mép vật thể)': 'Smart Quick Selection (snaps to object edges)', 'Chủ thể AI nhận ra': 'Subjects found by AI', 'tích = giữ lại': 'checked = keep', 'Người': 'Person', 'Vật thể': 'Object', 'Chưa nhận ra chủ thể nào.': 'No subjects found yet.', 'Xóa hết nét sửa & lựa chọn': 'Clear All Edits & Selections',
  'Tinh chỉnh vùng chọn': 'Select and Mask', 'Lớp đỏ': 'Overlay', 'Trên đen': 'On Black', 'Trên trắng': 'On White', 'Mặt nạ': 'Black & White', 'Ô caro': 'Transparency', 'Hiện chế độ xem này (phím Q)': 'Show this view (Q)',
  'AI tính viền chi tiết theo màu (sợi tóc, mép voan)': 'AI color-aware edge detail (hair strands, veil edges)', 'Làm trơn viền': 'Smooth', 'Làm mềm viền': 'Feather', 'Độ sắc viền': 'Contrast', 'Co ↔ giãn viền': 'Shift Edge', 'Khử màu nền cũ ở viền': 'Decontaminate Colors',
  'Nền mới & xuất': 'New Background & Output', 'Giữ nguyên': 'Keep', 'Làm mờ': 'Blur', 'Màu đơn': 'Solid Color', 'Ảnh nền': 'Image', 'Xóa nền': 'Remove', 'Độ mờ nền': 'Background Blur', 'Chọn màu khác': 'Pick another color', 'Chọn ảnh nền…': 'Choose background image…', 'Làm mềm viền tóc, vai': 'Feather hair & shoulders', '⤓ Xuất PNG tách nền (nền trong suốt)': '⤓ Export Transparent PNG',
  // thanh tùy chọn công cụ
  'Cỡ cọ': 'Size', 'Cường độ': 'Strength', 'Độ mềm': 'Softness', '＋ Thêm': '＋ Add', '− Bớt': '− Subtract', '◐ Trong suốt': '◐ Transparent', 'Màu vật liệu': 'Material color',
  'Kéo để di chuyển · chụm 2 ngón / ⌘ + lăn để phóng to · bấm vào khuôn mặt để chỉnh riêng mặt đó': 'Drag to pan · pinch / ⌥ + scroll to zoom · click a face to adjust it alone', 'Chấm lên nốt mụn, vết thâm': 'Click on blemishes and spots', 'Tô lên chỗ cần xóa, buông tay để AI vẽ lại': 'Paint over what to remove; release to let AI repaint it', 'Kéo ngắn nhiều lần theo hướng muốn đẩy': 'Drag in short strokes in the direction to push', 'Chấm vào vùng muốn làm to': 'Click where you want to enlarge',
  'Tô để thêm vùng · giữ ⌥ để bớt · X đổi Thêm/Bớt': 'Paint to add · hold ⌥ to subtract · X to switch', 'Tô để bớt vùng · giữ ⌥ để thêm · X đổi Thêm/Bớt': 'Paint to subtract · hold ⌥ to add · X to switch', 'Tô dọc viền tóc — AI tính lại từng sợi tóc': 'Paint along hair edges — AI recomputes every strand', 'Bấm: thêm vật thể · ⌥ bấm: bỏ · ⇧ bấm: chỉ giữ vật thể đó': 'Click: add object · ⌥ click: subtract · ⇧ click: keep only this object',
  'Kéo khung · ⌥ khi kéo = bớt · chọn chế độ Thêm / Bớt / Trong suốt ở đây': 'Drag a box · ⌥ while dragging = subtract · choose Add / Subtract / Transparent here', 'Giữ chuột vẽ vòng quanh vùng, buông tay để chọn · ⌥ = bớt': 'Draw around the area, release to select · ⌥ = subtract', 'Tô lên khăn voan / ren / kính — AI tính độ trong suốt từ màu nền phía sau và màu vật liệu': 'Paint over veil / lace / glass — AI computes real transparency from the background behind and the material color',
  'Bấm để phóng to · ⌥ bấm để thu nhỏ': 'Click to zoom in · ⌥ click to zoom out',
  // xuất
  'Ảnh đang xem': 'Current Photo', 'Ảnh đã chọn': 'Selected', 'Định dạng': 'Format', 'PNG tách nền': 'Transparent PNG', 'Chất lượng': 'Quality', 'Kích thước': 'Size', 'Đuôi tên tệp': 'File name suffix', 'Lưu luôn vào thư mục lần trước': 'Save to the last folder', 'chưa có': 'none yet',
  'Đóng': 'Close', 'Dừng': 'Stop', 'Đang dừng…': 'Stopping…', 'Mở thư mục': 'Show in Finder', 'Chọn thư mục và xuất': 'Choose Folder & Export', 'Đang xử lý': 'Processing', 'còn khoảng': 'about', 'giây': 's', 'phút': 'min', 'Đã xuất': 'Exported', 'ảnh trong': 'photos in', 'Đã dừng': 'Stopped',
  'Ảnh xuất ra mang đuôi “-mira”, không ghi đè ảnh gốc.': 'Exported files get the “-mira” suffix; originals are never overwritten.', 'Ảnh xóa nền luôn xuất PNG để giữ nền trong suốt.': 'Photos with a removed background are always exported as PNG.',
  'PNG nền trong suốt: AI tách người khỏi nền, viền tóc trong suốt từng điểm ảnh, đã khử màu nền cũ, kèm các nét sửa vùng của anh. Tên tệp đuôi “-tachnen.png”.': 'Transparent PNG: AI cutout with per-pixel hair transparency, decontaminated edges and your selection edits. File suffix “-tachnen.png”.',
  // lịch sử
  'Mở ảnh': 'Open', 'Thao tác': 'Edit', 'Sửa vùng (cọ)': 'Mask Brush', 'Quét chọn': 'Marquee / Lasso', 'Vật liệu trong suốt': 'Transparent Material', 'Tinh chỉnh viền': 'Refine Edge', 'Chọn vật thể': 'Object Selection', 'Chọn chủ thể': 'Select Subject', 'Áp preset': 'Apply Preset', 'Chỉnh riêng khuôn mặt': 'Per-face Adjustment',
  'Đường cong': 'Curves', 'Tách tông': 'Color Grading', 'Đổi phông nền': 'Change Background', 'Màu phông nền': 'Background Color', 'Nhiều thay đổi': 'Multiple Changes', 'Dán thông số': 'Paste Settings', 'Đồng bộ': 'Sync',
  'Bấm vào một bước để quay lại đúng trạng thái đó (giống bảng History của Photoshop). Các bước mờ phía dưới có thể Làm lại.': 'Click a step to return to that state (like Photoshop’s History panel). Dimmed steps below can be redone.',
  // phím tắt (bảng tra)
  'Công cụ': 'Tools', 'Xem ảnh': 'View', 'Chỉnh sửa': 'Edit', 'Tệp': 'File', 'giống Photoshop': 'Photoshop-style',
  // thông báo
  'Đã tự động làm đẹp': 'Auto beautify applied', 'Đã sao chép thông số': 'Settings copied', 'Đã xóa bằng AI': 'Removed with AI', 'AI đang khoanh vật thể…': 'AI is selecting the object…', 'Đã thêm vật thể vào vùng tách': 'Object added to the selection', 'Đã bỏ vật thể khỏi vùng tách': 'Object removed from the selection', 'Chỉ giữ vật thể này': 'Keeping only this object',
  'Đã chọn chủ thể: chỉ giữ người': 'Subject selected: people only', 'Đã giữ chủ thể': 'Subject kept', 'Đã bỏ chủ thể khỏi vùng tách': 'Subject removed', 'Đã xóa hết nét sửa và lựa chọn vật thể': 'All edits and selections cleared', 'AI chưa tách xong nền ảnh này': 'AI has not finished separating this background', 'AI chưa phân tích xong': 'AI analysis not finished',
  'Đang vẽ nét gốc…': 'Rendering full resolution…', 'đã tách nền AI': 'AI cutout ready', 'đã tách nền': 'cutout ready', 'chưa tách nền': 'no cutout', 'AI đang phân tích…': 'AI analyzing…', 'AI đang vẽ lại vùng đã tô…': 'AI is repainting the area…', 'AI đang xử lý, chờ chút…': 'AI is busy, one moment…', 'Đang hiện lớp đỏ vùng nền (Q để tắt)': 'Showing mask overlay (Q to hide)', 'Đã tắt lớp đỏ': 'Mask overlay hidden',
  'Đang chỉnh riêng': 'Adjusting only', 'Không có tệp ảnh nào. Hỗ trợ JPG, PNG, HEIC, WEBP, TIFF.': 'No image files. Supported: JPG, PNG, HEIC, WEBP, TIFF.', 'Không đọc được': 'Cannot read', 'Lỗi khi xuất': 'Export failed', 'Đã lưu preset': 'Preset saved',
  'AI thấy': 'AI found', 'khuôn mặt trong ảnh.': 'faces in the photo.', 'AI không thấy khuôn mặt rõ: các mục chỉnh mặt sẽ không có tác dụng.': 'AI found no clear face: face controls will have no effect.', 'AI · không thấy mặt': 'AI · no face',
  'Ảnh gốc ': 'Original ',
  // chú thích khi rê chuột
  'Giữ để xem ảnh gốc (giữ phím \\)': 'Hold to view the original (hold \\)', 'Chia đôi trước / sau': 'Split before / after', 'Hiện các điểm AI nhận ra trên khuôn mặt': 'Show AI face landmarks', 'Thu nhỏ (−)': 'Zoom out (−)', 'Phóng to (+)': 'Zoom in (+)', 'Bấm để chuyển Vừa khung / 100%': 'Click to toggle Fit / 100%', 'Vừa khung (0)': 'Fit on screen (0)', 'Đổi tông màu giao diện': 'Change appearance', 'Phím tắt (?)': 'Keyboard shortcuts (?)', 'Hoàn tác (⌘Z)': 'Undo (⌘Z)', 'Làm lại (⇧⌘Z)': 'Redo (⇧⌘Z)',
  'Thêm vào vùng tách': 'Add to selection', 'Bỏ khỏi vùng tách (giữ ⌥)': 'Subtract from selection (hold ⌥)', 'Vật liệu trong suốt: voan, ren, kính…': 'Transparent material: veil, lace, glass…',
  'Di chuyển ảnh (H) · giữ Space để kéo': 'Move / Hand tool (H) · hold Space to pan', 'Xóa mụn thủ công (J)': 'Spot Healing (J)', 'AI xóa: tô lên mụn, nốt ruồi, vết xước, vật thừa… AI vẽ lại tự nhiên (E)': 'AI Remove: paint over blemishes, moles, scratches, distractions… AI repaints them naturally (E)', 'Đẩy dáng / Liquify (W)': 'Liquify (⇧⌘X)', 'Phóng to vùng (B)': 'Bloat (B)',
  'AI tìm nốt mụn trên mọi khuôn mặt rồi vẽ lại da thật (LaMa)': 'AI finds blemishes on every face and repaints real skin (LaMa)', 'Chỉ giữ người (các vùng có khuôn mặt), bỏ vật thể khác — Select Subject': 'Keep people only (regions with faces), drop other objects — Select Subject',
  'Bấm: thêm · ⌥ bấm: bỏ · ⇧ bấm: chỉ giữ — Object Selection (A)': 'Click: add · ⌥ click: subtract · ⇧ click: keep only — Object Selection (A)', 'Tô để thêm / ⌥ tô để bớt, tự bám mép — Quick Selection (W)': 'Paint to add / ⌥ paint to subtract, snaps to edges — Quick Selection (W)', 'Tô dọc viền tóc để AI tính lại từng sợi — Refine Edge Brush (R)': 'Paint along hair edges so AI recomputes each strand — Refine Edge Brush (R)',
  'Kéo khung để chọn vùng — Rectangular Marquee (M)': 'Drag a box to select — Rectangular Marquee (M)', 'Vẽ vòng tự do quanh vùng — Lasso (L)': 'Draw freehand around an area — Lasso (L)', 'Tô lên voan, ren, kính… AI tính độ trong suốt thật (T)': 'Paint over veil, lace, glass… AI computes real transparency (T)',
  'Sao chép thông số của ảnh đang xem': 'Copy settings of the current photo', 'Dán thông số đã sao chép vào ảnh đã chọn': 'Paste copied settings into the selected photos', 'Chép toàn bộ thông số của ảnh đang xem sang các ảnh đã tick': 'Copy all settings of the current photo to the checked photos',
  'PNG nền trong suốt — tách nền bằng AI, viền tóc trong suốt từng điểm ảnh': 'Transparent PNG — AI cutout with per-pixel hair transparency', 'Chọn ảnh': 'Select photo',
  // bảng phím tắt
  'Di chuyển ảnh (giữ Space để kéo tạm)': 'Move / Hand (hold Space to pan)', 'Xóa mụn thủ công (Spot Healing)': 'Spot Healing Brush', '⇧J  hoặc  E': '⇧J  or  E', 'AI xóa (Remove Tool) — tô lên chỗ cần xóa': 'AI Remove Tool — paint over what to remove', 'Chọn nhanh — thêm vùng người (Quick Selection)': 'Quick Selection', 'Tinh chỉnh viền tóc (Refine Edge Brush)': 'Refine Edge Brush',
  'Quét khung chữ nhật (Rectangular Marquee)': 'Rectangular Marquee', 'Quét tự do (Lasso)': 'Lasso', 'Vật liệu trong suốt (voan, ren, kính)': 'Transparent Material (veil, lace, glass)', '⌥ khi tô  /  X': '⌥ while painting  /  X', 'Đổi Thêm ↔ Bớt vùng': 'Switch Add ↔ Subtract',
  'Chọn chủ thể — bấm để giữ / bỏ (Object Selection)': 'Object Selection — click to keep / remove', 'Đẩy dáng (Liquify)': 'Liquify', 'Phóng to vùng (Bloat)': 'Bloat', 'Thu nhỏ / phóng to cọ': 'Decrease / increase brush size', 'Giảm / tăng độ mềm, cường độ cọ': 'Decrease / increase softness or strength', 'Bật/tắt lớp đỏ vùng nền (Quick Mask)': 'Toggle mask overlay (Quick Mask)',
  'Thu phóng — bấm phóng to, ⌥ bấm thu nhỏ': 'Zoom — click to zoom in, ⌥ click to zoom out', '⌃⌥ + kéo': '⌃⌥ + drag', 'Đổi cỡ cọ (ngang) và độ mềm (dọc)': 'Brush size (horizontal) and softness (vertical)', 'Về công cụ Di chuyển, bỏ chọn khuôn mặt': 'Back to Move tool, deselect face',
  'Phóng to / thu nhỏ': 'Zoom in / out', 'Chụm 2 ngón, ⌥ + lăn, ⌘ + lăn': 'Pinch, ⌥ + scroll, ⌘ + scroll', 'Phóng to tại chỗ con trỏ': 'Zoom at the pointer', '⌘Space / ⌥Space + bấm': '⌘Space / ⌥Space + click', '\\ (giữ)': '\\ (hold)', 'Xem ảnh gốc': 'View original', 'Ẩn / hiện các bảng (chế độ màn hình)': 'Hide / show panels (screen mode)',
  'Ảnh trước / ảnh sau': 'Previous / next photo', 'Chọn khuôn mặt số 1…9': 'Select face 1…9', 'Bật/tắt bước cuối': 'Toggle last state', 'AI xóa mụn cao cấp': 'AI Pro Blemish Removal', 'Đường cong (Curves)': 'Curves', 'HSL / Hue-Saturation': 'HSL / Hue-Saturation', 'Ánh sáng (Levels)': 'Light (Levels)', 'Tách tông (Color Balance)': 'Color Balance', 'Bảng màu (Camera Raw)': 'Color panel (Camera Raw)',
  'Xóa hết nét sửa vùng (Deselect)': 'Clear selection edits (Deselect)', 'Nhập ảnh': 'Import', 'Xuất ảnh (Export As)': 'Export As', '⌘E  /  ⇧⌘S  /  ⌥⇧⌘W': '⌘E  /  ⇧⌘S  /  ⌥⇧⌘W', '? hoặc ⌘/': '? or ⌘/', 'Bảng phím tắt này': 'This shortcut list',
  'Vừa khung': 'Fit', 'Xem 100%': 'View 100%',
  'Giữ kết cấu da': 'Keep Skin Texture', 'Hạt da tự nhiên': 'Natural Skin Grain', 'Trang điểm': 'Makeup', 'Gen Fill': 'Gen Fill', 'Generative Fill — tô lên chỗ cần sửa': 'Generative Fill — paint over what to fix', 'Khoanh vùng — AI tự tạo nội dung phù hợp để sửa khuyết điểm (không cần gõ lệnh)': 'Select an area — AI generates fitting content to fix it (no prompt needed)', 'Chế độ': 'Mode', 'Tự động: AI + tạo chi tiết thật (đẹp nhất)': 'Auto: AI + real detail synthesis (best)', 'Nhanh: chỉ AI LaMa': 'Fast: LaMa AI only', 'Content-Aware: tạo kết cấu từ ảnh': 'Content-Aware: synthesize texture from the photo', 'AI đang tạo nội dung cho vùng đã khoanh…': 'AI is generating content for the selection…', 'Đã xong Generative Fill': 'Generative Fill done', 'Generative Fill gặp lỗi': 'Generative Fill failed', 'Đang tạo chi tiết…': 'Synthesizing detail…', 'Bộ trang điểm': 'Makeup Looks', 'Môi': 'Lips', 'Mắt': 'Eyes', 'Má & tạo khối': 'Cheeks & Contour', 'Độ bóng son (lì ↔ bóng)': 'Lip Finish (matte ↔ gloss)', 'Son lòng môi (ombre)': 'Ombre Lips', 'Viền môi': 'Lip Liner', 'Chuốt mi (mascara)': 'Mascara', 'Bọng mắt cười': 'Aegyo-sal (eye smile)', 'Màu chân mày': 'Brow Color', 'Màu son, phấn chỉ đổi sắc màu, giữ nguyên vân môi và kết cấu da. Chỉnh chi tiết ở các mục Môi, Mắt, Má & tạo khối bên dưới.': 'Lip and powder colors only change the hue — lip lines and skin texture stay intact. Fine-tune in Lips, Eyes and Cheeks & Contour below.', 'Son môi': 'Lipstick', 'Độ bóng son': 'Lip Gloss', 'Má hồng': 'Blush', 'Phấn mắt': 'Eyeshadow', 'Kẻ mắt': 'Eyeliner', 'Kẻ chân mày': 'Brows', 'Tạo khối': 'Contour', 'Highlight (trán, sống mũi, cằm)': 'Highlight (forehead, nose, chin)',
  'Không': 'None', 'Trung Hoa': 'Chinese', 'Cô dâu': 'Bridal', 'Tiệc tối': 'Evening', 'Màu son, phấn chỉ đổi sắc màu, giữ nguyên vân môi và kết cấu da.': 'Lip and powder colors only change the hue — lip lines and skin texture stay intact.',
  'Màu trang điểm': 'Makeup Color', 'Màu son': 'Lip Color', 'Màu má hồng': 'Blush Color', 'Màu phấn mắt': 'Eyeshadow Color', 'Trang điểm: ': 'Makeup: ',
  'Pen — vẽ đường bao để tạo vùng chọn': 'Pen — draw a path to make a selection', 'Bấm: đặt điểm · bấm + kéo: đường cong · kéo điểm/tay nắm để sửa (⌥ bẻ riêng, ⌥ bấm điểm: góc ↔ cong) · bấm điểm đầu / Enter: tạo vùng chọn · Delete · Esc': 'Click: anchor · click + drag: curve · drag anchors/handles to edit (⌥ breaks handles, ⌥ click anchor: corner ↔ smooth) · click first point / Enter: make selection · Delete · Esc', 'Bấm: đặt điểm · bấm + kéo: đường cong · bấm điểm đầu hoặc Enter: tạo vùng chọn · Delete: xóa điểm cuối · Esc: hủy': 'Click: add anchor · click + drag: curve · click the first point or Enter: make selection · Delete: remove last point · Esc: cancel',
  'Vẽ đường bao chính xác bằng điểm neo và đường cong — Pen Tool (P)': 'Draw a precise path with anchors and curves — Pen Tool (P)', 'Pen Tool (P) — vẽ đường bao tạo vùng chọn': 'Pen Tool (P) — draw a path to make a selection', '✒ Pen': '✒ Pen',
  'Pen — đường bao chính xác, bấm + kéo tạo đường cong': 'Pen — precise paths, click + drag for curves', 'Biến đường Pen thành vùng chọn': 'Make selection from path', 'Cần ít nhất 3 điểm để tạo vùng chọn': 'At least 3 points are needed to make a selection',
  'Đã bớt vùng theo đường Pen': 'Subtracted the Pen path from the selection', 'Đã đặt vùng vật liệu trong suốt': 'Transparent material area set', 'Đã thêm vùng theo đường Pen': 'Added the Pen path to the selection', 'Enter  /  ⌘Enter': 'Enter  /  ⌘Enter', 'Phóng to / thu nhỏ ': 'Zoom in / out ', 'Đỏ': 'Red',
};
// Bảng dịch phần chính cho Trung / Nhật / Hàn (phần còn lại dùng tiếng Anh)
const ZH = { 'Hoàn tác': '撤销', 'Làm lại': '重做', 'Giữ để so sánh': '按住对比', 'Trước | Sau': '前 | 后', 'Vừa khung': '适合屏幕', 'Giao diện': '外观', 'Xuất ảnh': '导出', 'Ngôn ngữ': '语言', 'Tông màu giao diện': '主题',
  'Chân dung': '人像', 'Màu sắc': '颜色', 'LUT': 'LUT', 'Phông nền': '背景', 'Preset': '预设', 'Lịch sử': '历史记录', 'Di chuyển': '移动', 'Xóa mụn': '修复', 'AI xóa': 'AI 移除', 'Đẩy dáng': '液化', 'Phóng to': '膨胀',
  '✦ Tự động làm đẹp': '✦ 一键美颜', 'AI làm sạch da': 'AI 皮肤净化', 'Xóa mụn AI': 'AI 祛痘', 'Mịn da': '磨皮', 'Đều sáng tối da (dodge & burn)': '中性灰 (加深减淡)', 'Xóa nếp nhăn, rãnh cười': '去皱纹/法令纹', 'Xóa quầng thâm': '去黑眼圈', 'Đều màu da': '均匀肤色', 'Giảm bóng dầu': '去油光',
  'Tông da': '肤色', 'Da trong (bớt vàng, sáng trong)': '通透肤色', 'Trắng da': '美白', 'Hồng hào': '红润', 'Khuôn mặt': '脸型', 'Thon mặt': '瘦脸', 'Gọt cằm V-line': 'V 脸', 'Mắt to': '大眼', 'Thon mũi': '瘦鼻', 'Môi đầy': '丰唇', 'Mắt, răng, môi': '眼睛、牙齿、嘴唇', 'Trắng răng': '美牙', 'Đặt lại': '复位',
  'Ánh sáng': '光线', 'Phơi sáng': '曝光', 'Tương phản': '对比度', 'Vùng sáng': '高光', 'Vùng tối': '阴影', 'Điểm trắng': '白色', 'Điểm đen': '黑色', 'Màu': '颜色', 'Độ rực': '自然饱和度', 'Độ bão hòa': '饱和度', 'Đường cong (Curves)': '曲线', 'HSL theo màu': 'HSL', 'Tách tông (Color grading)': '颜色分级',
  'Chọn vùng': '选择', '✦ Chọn chủ thể': '✦ 选择主体', '◎ Chọn vật thể': '◎ 对象选择', '✎ Chọn nhanh': '✎ 快速选择', '≋ Tinh chỉnh viền': '≋ 调整边缘', '▭ Quét khung': '▭ 矩形选框', '◌ Quét tự do': '◌ 套索', 'Tinh chỉnh vùng chọn': '选择并遮住', 'Nền mới & xuất': '新背景与输出', 'Xóa nền': '去除', '⤓ Xuất PNG tách nền (nền trong suốt)': '⤓ 导出透明 PNG', 'Cỡ cọ': '大小', 'Đóng': '关闭' };
const JA = { 'Hoàn tác': '取り消し', 'Làm lại': 'やり直し', 'Giữ để so sánh': '押して比較', 'Vừa khung': '画面に合わせる', 'Giao diện': '外観', 'Xuất ảnh': '書き出し', 'Ngôn ngữ': '言語', 'Tông màu giao diện': 'テーマ',
  'Chân dung': 'ポートレート', 'Màu sắc': 'カラー', 'Phông nền': '背景', 'Preset': 'プリセット', 'Lịch sử': 'ヒストリー', 'Di chuyển': '移動', 'Xóa mụn': '修復', 'AI xóa': 'AI 削除', 'Đẩy dáng': 'ゆがみ', 'Phóng to': '膨張',
  '✦ Tự động làm đẹp': '✦ 自動美肌', 'AI làm sạch da': 'AI 肌補正', 'Xóa mụn AI': 'AI ニキビ除去', 'Mịn da': '美肌', 'Xóa quầng thâm': 'クマ除去', 'Đều màu da': '肌色均一', 'Giảm bóng dầu': 'テカリ除去', 'Trắng da': '美白', 'Khuôn mặt': '顔の形', 'Thon mặt': '小顔', 'Mắt to': 'デカ目', 'Đặt lại': 'リセット',
  'Ánh sáng': 'ライト', 'Phơi sáng': '露光量', 'Tương phản': 'コントラスト', 'Vùng sáng': 'ハイライト', 'Vùng tối': 'シャドウ', 'Độ bão hòa': '彩度', 'Đường cong (Curves)': 'トーンカーブ', 'Chọn vùng': '選択', '✦ Chọn chủ thể': '✦ 被写体を選択', '◎ Chọn vật thể': '◎ オブジェクト選択', '✎ Chọn nhanh': '✎ クイック選択', '▭ Quét khung': '▭ 長方形選択', '◌ Quét tự do': '◌ なげなわ', 'Tinh chỉnh vùng chọn': '選択とマスク', 'Xóa nền': '削除', 'Đóng': '閉じる' };
const KO = { 'Hoàn tác': '실행 취소', 'Làm lại': '다시 실행', 'Giữ để so sánh': '눌러서 비교', 'Vừa khung': '화면 맞춤', 'Giao diện': '모양', 'Xuất ảnh': '내보내기', 'Ngôn ngữ': '언어', 'Tông màu giao diện': '테마',
  'Chân dung': '인물', 'Màu sắc': '색상', 'Phông nền': '배경', 'Preset': '프리셋', 'Lịch sử': '작업 내역', 'Di chuyển': '이동', 'Xóa mụn': '복구', 'AI xóa': 'AI 제거', 'Đẩy dáng': '픽셀 유동화', 'Phóng to': '부풀리기',
  '✦ Tự động làm đẹp': '✦ 자동 보정', 'AI làm sạch da': 'AI 피부 정리', 'Xóa mụn AI': 'AI 잡티 제거', 'Mịn da': '피부 매끄럽게', 'Xóa quầng thâm': '다크서클 제거', 'Đều màu da': '피부톤 균일', 'Giảm bóng dầu': '번들거림 제거', 'Trắng da': '미백', 'Khuôn mặt': '얼굴형', 'Thon mặt': '갸름한 얼굴', 'Mắt to': '눈 크기', 'Đặt lại': '재설정',
  'Ánh sáng': '조명', 'Phơi sáng': '노출', 'Tương phản': '대비', 'Vùng sáng': '밝은 영역', 'Vùng tối': '어두운 영역', 'Độ bão hòa': '채도', 'Đường cong (Curves)': '곡선', 'Chọn vùng': '선택', '✦ Chọn chủ thể': '✦ 피사체 선택', '◎ Chọn vật thể': '◎ 개체 선택', '✎ Chọn nhanh': '✎ 빠른 선택', '▭ Quét khung': '▭ 사각형 선택', '◌ Quét tự do': '◌ 올가미', 'Tinh chỉnh vùng chọn': '선택 및 마스크', 'Xóa nền': '제거', 'Đóng': '닫기' };
const DICT = { en: EN, zh: ZH, ja: JA, ko: KO };

let lang = 'en';
try { lang = JSON.parse(localStorage.getItem('mira.lang')) || 'en'; } catch {}
const phrases = {}; // các cụm dài trước, để thay từng phần trong câu có số liệu (vd. "Đang xử lý 1/2: …")
const VI = /[à-ỹÀ-ỸđĐ]/;
function table(l) { if (phrases[l]) return phrases[l]; const m = { ...EN, ...(DICT[l] || {}) }; const keys = Object.keys(m).filter(k => k.length > 1 && VI.test(k)).sort((a, b) => b.length - a.length); return phrases[l] = { m, keys, res: keys.map(k => new RegExp('(?<![\\p{L}])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}])', 'gu')) }; }
export function t(s) {
  if (lang === 'vi' || !s) return s;
  const { m, keys } = table(lang), k = s.trim();
  if (m[k]) return s.replace(k, m[k]);
  if (!/[à-ỹÀ-ỸđĐ]/.test(s)) return s;
  const { res } = table(lang); let out = s;
  for (let i = 0; i < keys.length; i++) if (out.includes(keys[i])) out = out.replace(res[i], m[keys[i]]);
  return out;
}
export const getLang = () => lang;

// Dịch toàn bộ chữ trên màn hình và theo dõi chữ mới xuất hiện
const orig = new WeakMap(), ATTRS = ['title', 'placeholder', 'aria-label'];
function trNode(n) {
  if (n.nodeType === 3) { if (!orig.has(n)) orig.set(n, n.nodeValue); const o = orig.get(n), v = t(o); if (n.nodeValue !== v) { busy = true; n.nodeValue = v; busy = false; } return; }
  if (n.nodeType !== 1 || n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
  for (const a of ATTRS) if (n.hasAttribute(a)) { const key = 'data-o-' + a; if (!n.hasAttribute(key)) n.setAttribute(key, n.getAttribute(a)); const v = t(n.getAttribute(key)); if (n.getAttribute(a) !== v) { busy = true; n.setAttribute(a, v); busy = false; } }
  for (const c of n.childNodes) trNode(c);
}
let busy = false;
const mo = new MutationObserver(muts => {
  for (const m of muts) {
    if (m.type === 'characterData') { const n = m.target; if (orig.has(n) && n.nodeValue === t(orig.get(n))) continue; orig.set(n, n.nodeValue); trNode(n); }
    else if (m.type === 'attributes') { const el = m.target, a = m.attributeName, k = 'data-o-' + a; if (!ATTRS.includes(a) || (el.hasAttribute(k) && el.getAttribute(a) === t(el.getAttribute(k)))) continue; el.setAttribute(k, el.getAttribute(a)); trNode(el); }
    else m.addedNodes.forEach(trNode);
  }
});
export function startI18n() { document.documentElement.lang = lang; trNode(document.body); document.title = 'Mira Studio'; mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS }); }
export function setLang(l) {
  lang = l; try { localStorage.setItem('mira.lang', JSON.stringify(l)); } catch {}
  document.documentElement.lang = l; busy = true;
  const walk = n => { if (n.nodeType === 3) { if (orig.has(n)) n.nodeValue = t(orig.get(n)); return; } if (n.nodeType !== 1) return; for (const a of ATTRS) { const k = 'data-o-' + a; if (n.hasAttribute(k)) n.setAttribute(a, t(n.getAttribute(k))); } n.childNodes.forEach(walk); };
  walk(document.body); busy = false;
}
