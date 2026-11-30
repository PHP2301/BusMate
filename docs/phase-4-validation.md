# Báo cáo Kiểm thử Giai đoạn 4 – HUTECH BusMate (Web-Only)

- **Ngày kiểm thử:** 30/11/2026
- **Phạm vi:** Website responsive dùng chung cho Desktop (`1280×800`) và Mobile (`390×844`), chạy tại `http://127.0.0.1:4173`
- **Hợp đồng API áp dụng:** `docs/api.md` phiên bản `v1` (bất biến)
- **Người thực hiện QA:** Thảo Vy (Web UI/UX & QA), Gia Bảo (Web Developer), Hoàng Phúc (Backend/Supabase), Minh Quân (PM/Tech Lead nghiệm thu)

---

## 1. Lệnh Chạy Website Local & Đường dẫn File Mẫu

### Chạy cục bộ (không cần bundler, không cần Docker)
```powershell
# Bước 1: Sinh file cấu hình runtime (tự vào Chế độ Demo nếu chưa có web/.env)
node web/scripts/generate-config.mjs

# Bước 2: Khởi động server tĩnh local tại http://127.0.0.1:4173
node web/scripts/dev-server.mjs
```

### Đường dẫn 2 tệp thời khóa biểu mẫu (đúng 5 mã cơ sở HUTECH)
- **CSV mẫu (có UTF-8 BOM, tiếng Việt, tên môn chứa dấu phẩy):** `web/samples/lich-hoc-mau.csv`
- **JSON mẫu:** `web/samples/lich-hoc-mau.json`

---

## 2. Kết quả Unit Test Tự động

| Bộ kiểm thử | Lệnh chạy | Kết quả | Thời gian |
| :--- | :--- | :---: | :---: |
| Web Importer (CSV/JSON BOM, tiếng Việt, dấu phẩy, lỗi từng dòng, chống trùng) & Weekly Time Savings | `node --test web/tests/web-logic.test.mjs` | **7 / 7 ĐẠT** | `80 ms` |
| Backend Supabase Migrations, RLS & RPC `recommend_routes` (PGlite) | `cd supabase/tests && npm test` | **14 / 14 ĐẠT** | `1.51 s` |

---

## 3. Kết quả Kiểm thử Trình duyệt – Chế độ Demo (`http://127.0.0.1:4173`)

### 3.1. Desktop (`1280×800`)

| Ca kiểm thử | Thao tác & Kỳ vọng | Kết quả thực tế | Tràn ngang (`width` vs `innerWidth`) |
| :--- | :--- | :---: | :--- |
| **D1. Nơi ở (`#/places`)** | Xác nhận banner *Chế độ Demo*, bản đồ Leaflet hiển thị, lưu `"Nhà trọ Hàng Xanh"` (`10.8017, 106.7145`) làm `"Mặc định"` | **ĐẠT** (6 tile OSM tải sạch, xuất hiện thẻ `"Mặc định"`) | `1264.8px <= 1280px` (`dxScroll = 0`) |
| **D2. File lỗi & Hủy (`#/schedule`)** | Tải `lich-hoc-loi.csv` (mã `SAI_MA`, giờ `11:00 → 09:00`, dòng trùng trong file, 1 dòng hợp lệ) → kiểm tra báo lỗi từng dòng → bấm **Hủy** | **ĐẠT** (báo đúng 2 lỗi, 1 trùng lặp, 1 hợp lệ; sau khi bấm Hủy không thêm `"Môn hợp lệ, thử hủy"`) | `1264.8px <= 1280px` (`dxScroll = 0`) |
| **D3. Nhập CSV mẫu (`#/schedule`)** | Tải `lich-hoc-mau.csv` (UTF-8 BOM, giữ nguyên dấu phẩy `"Phân tích, thiết kế hệ thống thông tin"`) → bấm **Xác nhận lưu** | **ĐẠT** (lưu 5 buổi mới, tổng số buổi tăng từ `3 → 8`, hiện banner kèm nút *"Xem tuyến đề xuất Thứ 3"*) | `1264.8px <= 1280px` (`dxScroll = 0`) |
| **D4. Chống trùng khi nhập lại (`#/schedule`)** | Giữ phiên đang có `8` buổi → chọn `lich-hoc-mau.json` (cùng 5 buổi) | **ĐẠT** (hiển thị `"Trùng lặp (bỏ qua): 5"`, `"Hợp lệ (thêm mới): 0"`, nút `#btn-confirm-import` bị `disabled = true`; bấm Hủy vẫn giữ nguyên `8` buổi) | `1264.8px <= 1280px` (`dxScroll = 0`) |
| **D5. Đề xuất Thứ 3 & Thống kê tuần (`#/dashboard`)** | Mở Thứ 3 (`day_of_week = 2`) ở chế độ *"Theo lịch học & nơi ở của bạn"* | **ĐẠT** (Buổi 1: `"Phân tích, thiết kế hệ thống thông tin"` → `Thu Duc Campus (Khu E)`, `MAU-01`, `70 phút`, xuất phát `06:20`, *"Nhanh hơn 5 phút so với tuyến dự phòng nhanh nhất"*; Buổi 2: `"Lập trình Web nâng cao"` → `Saigon Campus`, `MAU-04`, `70 phút`, xuất phát `11:50`, *"Nhanh hơn 3 phút so với tuyến dự phòng nhanh nhất"*; Thống kê tuần: **`35 phút / tuần`**, **`8 / 8 buổi học trong tuần`**, có nhãn *"Dữ liệu mẫu"* và ghi chú chưa hỗ trợ đẩy thông báo khi đóng trình duyệt) | `1264.8px <= 1280px` (`dxScroll = 0`) |
| **D6. Bản đồ & Kiểm tra không cộng đôi (`#/map` → `#/dashboard`)** | Mở *"Xem lộ trình trên bản đồ"* (`MAU-01`), sau đó quay lại và tải lại `#/dashboard` | **ĐẠT** (Leaflet vẽ 5 marker + polyline `MAU-01`, có nhãn *"Dữ liệu mẫu"*; khi quay lại & reload `#/dashboard`, thống kê tuần giữ nguyên **`35 phút / tuần`** và **`8 / 8 buổi học`**, không bị cộng đôi) | `1264.8px <= 1280px` (`mapBox = 1088px`, `dxScroll = 0`) |
| **D7. Không tìm thấy tuyến (`#/dashboard`)** | Chọn kịch bản *"Mẫu: Không có trạm trong 800m"* | **ĐẠT** (hiển thị thân thiện *"Chưa tìm thấy tuyến đi thẳng phù hợp"* và *"Tiết kiệm thời gian: Chưa đủ dữ liệu"*) | `1264.8px <= 1280px` (`dxScroll = 0`) |

### 3.2. Mobile (`390×844`)

| Ca kiểm thử | Thao tác & Kỳ vọng | Kết quả thực tế | Tràn ngang (`width` vs `innerWidth`) |
| :--- | :--- | :---: | :--- |
| **M1. Nơi ở (`#/places`)** | Bản đồ Leaflet + form lưu nơi ở trên màn hình 390px | **ĐẠT** (`mapBox.width = 343.2px`) | `375.2px <= 390px` (`dxScroll = 0`) |
| **M2. Xem trước lỗi & Hủy (`#/schedule`)** | Chọn `lich-hoc-loi.csv`, đọc lỗi từng dòng dạng thẻ xếp dọc, bấm **Hủy** | **ĐẠT** (4 thẻ xếp dọc đọc rõ lỗi `SAI_MA` & `11:00 – 09:00`, nút Hủy/Lưu bấm được, lịch giữ nguyên `8` buổi; đã bổ sung tinh chỉnh CSS `min-width: 0; overflow-wrap: anywhere` cho `.import-panel` để hộp chọn file không sát mép thẻ trên 390px) | `375.2px <= 390px` (`dxScroll = 0`) |
| **M3. Đề xuất & Thống kê tuần (`#/dashboard`)** | Xem Thứ 3 + thẻ thống kê tuần + thanh điều hướng dưới | **ĐẠT** (hiển thị `35 phút / tuần`, `8 / 8 buổi học`, thẻ môn học `343.2px`, bottom nav `375.2px`) | `375.2px <= 390px` (`dxScroll = 0`) |
| **M4. Bản đồ lộ trình (`#/map`)** | Xem lộ trình `MAU-04` trên Leaflet Mobile | **ĐẠT** (hiển thị rõ tile OSM, polyline xanh, marker, nhãn *"Dữ liệu mẫu"*, `mapBox.width = 343.2px`) | `375.2px <= 390px` (`dxScroll = 0`) |

### 3.3. Lỗi Console & Minh chứng
- **Lỗi Console / JS Page Error:** **`0` lỗi** xuyên suốt toàn bộ phiên kiểm thử Desktop và Mobile.
- **Ảnh minh chứng (đã xác thực bởi host):** `C:/Users/ACER/.gemini/antigravity/brain/0cefc585-6906-46e0-bce2-04cd356788ed/browser_evidence/edea5dce-aaaf-46cb-94fd-557db6fe55fb/final_step_59.png` *(màn hình bản đồ lộ trình Mobile `390×844` Dark Mode, hiển thị đầy đủ thành phần thời gian, nhãn "Dữ liệu mẫu", bản đồ Leaflet + OpenStreetMap và bottom navigation không tràn ngang)*.

---

## 4. Trạng thái Kiểm thử Supabase Live

- **Trạng thái:** **CHƯA KIỂM CHỨNG trên Supabase Cloud thật** (do môi trường cục bộ hiện chưa có tệp `web/.env` chứa khóa dự án Supabase thật — nhóm không yêu cầu gửi khóa qua khung chat).
- **Những gì đã được kiểm chứng cục bộ cho tầng Backend/RLS:**
  - Bộ test PGlite (`supabase/tests`) đã xác minh **14 / 14 ca**, bao gồm cách ly RLS giữa User A và User B (không đọc/ghi/xóa được dữ liệu của nhau trên `profiles`, `class_schedule`, `saved_places`, `favorite_routes`) và chặn client ghi vào `campuses`, `bus_routes`, `bus_stops`.
- **Cần kiểm tra bổ sung sau khi bạn tự điền `web/.env` (theo `docs/setup-keys.md`):**
  1. Đăng nhập tài khoản 1 → nhập thời khóa biểu → tải lại trang (`F5`) xác nhận dữ liệu vẫn còn từ PostgreSQL thật.
  2. Đăng nhập tài khoản 2 trên trình duyệt khác / chế độ ẩn danh → xác nhận không nhìn thấy lịch học hoặc nơi ở của tài khoản 1.
