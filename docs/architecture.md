# Kiến trúc Hệ thống – HUTECH BusMate

## 1. Tổng quan Kiến trúc

HUTECH BusMate sử dụng mô hình **Backend dùng chung trên Supabase** cho cả hai nền tảng client (Android Java và Web thuần):

```text
┌──────────────────────────────┐        ┌──────────────────────────────────┐
│   Android App (Java + MVVM)  │        │  Web App (HTML/CSS/JS + Leaflet) │
│  - Material 3                │        │  - CSS Animation & Dark Mode     │
│  - Retrofit / OkHttp         │        │  - Import TKB CSV/JSON (Preview) │
│  - Room (Offline Cache)      │        │  - Hosted on Vercel              │
│  - WorkManager (Reminders)   │        └────────────────┬─────────────────┘
│  - osmdroid (OpenStreetMap)  │                         │
└──────────────┬───────────────┘                         │ HTTPS (REST / RPC / Auth)
               │         HTTPS (REST / RPC / Auth)       │ Header: apikey = anon_key
               └────────────────────┬────────────────────┘
                                    ▼
                 ┌─────────────────────────────────────┐
                 │           Supabase Cloud            │
                 │  - Auth (Email / Password, JWT)     │
                 │  - PostgreSQL + Row Level Security  │
                 │  - RPC: recommend_routes()          │
                 └─────────────────────────────────────┘
```

## 2. Cơ sở Đào tạo HUTECH (5 Cơ sở Chính thức)

| Mã cơ sở | Tên cơ sở | Địa chỉ | Trạng thái tọa độ ban đầu |
| :--- | :--- | :--- | :--- |
| `SAIGON` | Saigon Campus (Khu A, B) | 475A Điện Biên Phủ, P. Thạnh Mỹ Tây, Q. Bình Thạnh, TP.HCM | `is_verified = false` (mẫu) |
| `DBP_D` | Cơ sở Điện Biên Phủ (Khu D) | 276 – 282 Điện Biên Phủ, Q. Bình Thạnh, TP.HCM | `is_verified = false` (mẫu) |
| `UVK` | Cơ sở Ung Văn Khiêm (Khu U) | 31/36 Ung Văn Khiêm, Q. Bình Thạnh, TP.HCM | `is_verified = false` (mẫu) |
| `THUDUC_E` | Thu Duc Campus (Khu E) | Phân khu Đào tạo E1, Khu Công nghệ cao, TP. Thủ Đức, TP.HCM | `is_verified = false` (mẫu) |
| `HITECH_R` | Hitech Park Campus (Khu R) | Lô E2b-4, Đường D1, Khu Công nghệ cao, TP. Thủ Đức, TP.HCM | `is_verified = false` (mẫu) |

## 3. Nguyên tắc Thiết kế Cốt lõi

- **Một nguồn tên ứng dụng duy nhất:** `android/app/src/main/res/values/strings.xml` và `web/config.js`.
- **Đồng nhất bản đồ miễn phí:** OpenStreetMap trên cả Web (`Leaflet`) và Android (`osmdroid`), không cần API key trả phí.
- **Bảo mật nhiều lớp:** RLS trên mọi bảng người dùng; client chỉ dùng `anon key`; RPC `recommend_routes` xác thực bằng `auth.uid()`.
- **Thời gian đệm cá nhân hóa:** Lưu tại `profiles.buffer_minutes` (mặc định `10` phút, giới hạn `5–20` phút), truyền linh hoạt vào `recommend_routes`.
- **Minh bạch dữ liệu mẫu:** Cờ `is_verified` trên `campuses` và `bus_stops` để UI gắn nhãn **"Dữ liệu mẫu"** cho mọi tọa độ chưa xác minh thực địa.
- **Nhắc giờ lên xe trên Android (`WorkManager`):** Ứng dụng đặt lịch nhắc dựa trên `latest_departure_time` bằng `OneTimeWorkRequest` (yêu cầu quyền `POST_NOTIFICATIONS` trên Android 13+). Lưu ý: thời điểm thông báo thực tế có thể **lệch vài phút** do cơ chế tối ưu pin và Doze Mode của `WorkManager` trên hệ điều hành Android.
