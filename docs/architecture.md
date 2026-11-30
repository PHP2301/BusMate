# Kiến trúc Hệ thống – HUTECH BusMate (Web-Only)

## 1. Tổng quan Kiến trúc

HUTECH BusMate là **ứng dụng Web responsive dùng chung cho cả máy tính và trình duyệt điện thoại**, kết nối trực tiếp tới backend **Supabase Cloud** (hoặc tự động chạy **Chế độ Demo** từ `/docs/fixtures/` khi chưa cấu hình khóa thật):

```text
┌──────────────────────────────────────────────────────────┐
│   Website HUTECH BusMate (Desktop & Mobile Browser)      │
│  - HTML5 + CSS3 + ES Modules JS thuần (không bundler)    │
│  - Hash Router (8 màn hình) + Dark Mode + Animation mượt │
│  - Bản đồ Leaflet 1.9.4 (SRI) + OpenStreetMap            │
│  - Nhập TKB CSV/JSON (xem trước, lỗi từng dòng, chống    │
│    trùng) + Thống kê thời gian tiết kiệm ước tính        │
│  - Hosted on Vercel                                      │
└────────────────────────────┬─────────────────────────────┘
                             │ HTTPS (Auth / REST / RPC v1)
                             │ Header: apikey = SUPABASE_ANON_KEY
                             ▼
┌──────────────────────────────────────────────────────────┐
│                     Supabase Cloud                       │
│  - Auth (Email / Password, JWT)                          │
│  - PostgreSQL + Row Level Security (RLS 7/7 bảng)        │
│  - RPC: recommend_routes(p_day_of_week, p_buffer_minutes)│
└──────────────────────────────────────────────────────────┘
```

*(Lưu ý phạm vi: Ứng dụng Android đã được loại khỏi nhánh phát triển hiện tại ở commit `2e354e2` để tập trung toàn lực vào trải nghiệm Web responsive cho mọi thiết bị.)*

## 2. Cơ sở Đào tạo HUTECH (5 Cơ sở Chính thức)

| Mã cơ sở | Tên cơ sở | Địa chỉ | Trạng thái tọa độ |
| :--- | :--- | :--- | :--- |
| `SAIGON` | Saigon Campus (Khu A, B) | 475A Điện Biên Phủ, P. Thạnh Mỹ Tây, Q. Bình Thạnh, TP.HCM | `is_verified = false` (dữ liệu mẫu) |
| `DBP_D` | Cơ sở Điện Biên Phủ (Khu D) | 276 – 282 Điện Biên Phủ, P. Gia Định, Q. Bình Thạnh, TP.HCM | `is_verified = false` (dữ liệu mẫu) |
| `UVK` | Cơ sở Ung Văn Khiêm (Khu U) | 31/36 Ung Văn Khiêm, P. Thạnh Mỹ Tây, Q. Bình Thạnh, TP.HCM | `is_verified = false` (dữ liệu mẫu) |
| `THUDUC_E` | Thu Duc Campus (Khu E) | Phân khu Đào tạo E1, Khu Công nghệ cao, TP. Thủ Đức, TP.HCM | `is_verified = false` (dữ liệu mẫu) |
| `HITECH_R` | Hitech Park Campus (Khu R) | Lô E2b-4, Đường D1, Khu Công nghệ cao, TP. Thủ Đức, TP.HCM | `is_verified = false` (dữ liệu mẫu) |

## 3. Nguyên tắc Thiết kế & Giới hạn Hiện tại

- **Một nguồn tên ứng dụng duy nhất:** `web/config.js` (`APP_NAME`).
- **Bản đồ miễn phí không cần API key:** Leaflet `1.9.4` (ghim SRI) + OpenStreetMap.
- **Bảo mật nhiều lớp:** RLS bật cho cả 7 bảng; client chỉ dùng `SUPABASE_ANON_KEY`; RPC `recommend_routes` chạy `SECURITY INVOKER` và lấy `auth.uid()`; chống XSS bằng `textContent`.
- **Thời gian đệm cá nhân hóa:** Lưu tại `profiles.buffer_minutes` (mặc định `10`, kẹp `5–20` phút ở cả client lẫn database).
- **Minh bạch dữ liệu mẫu:** Mọi tuyến `MAU-01`..`MAU-06` và điểm chưa xác minh (`is_verified = false`) đều gắn nhãn **"Dữ liệu mẫu"**.
- **Nhắc giờ xuất phát trên Web:** Website hiển thị trực quan **giờ nên xuất phát muộn nhất** và **cảnh báo chuyển cơ sở gấp** ngay trên màn hình đề xuất. Hiện website **chưa có cơ chế gửi thông báo đẩy (Web Push / Service Worker nền) khi người dùng đã đóng trình duyệt**.
- **Phạm vi thuật toán MVP v1:** Chỉ xét tuyến xe buýt đi thẳng 1 chặng trong bán kính 800 m ở mỗi đầu; chưa tính chuyển tuyến nhiều chặng.
