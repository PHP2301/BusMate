# HUTECH BusMate

> **Đơn vị phát triển:** NextGen Minds – Nhóm 1  
> **Trạng thái:** Đang hoàn tất Giai đoạn 1 (Khởi tạo Monorepo & Quy chuẩn)

Ứng dụng hỗ trợ sinh viên **Đại học Công nghệ TP.HCM (HUTECH)** tự động đề xuất tuyến xe buýt và tính thời gian di chuyển tối ưu theo thời khóa biểu từ nhà đến trường cũng như giữa 5 cơ sở đào tạo, giúp tiết kiệm thời gian và cảnh báo sớm nguy cơ trễ giờ học.

## Cấu trúc Monorepo

```text
.
├── .agent/             # Antigravity skills, rules & workflows của nhóm
├── android/            # Ứng dụng Android (Java thuần, Material 3, MVVM, Room, WorkManager, osmdroid)
├── web/                # Ứng dụng Web (HTML/CSS/JS thuần, Leaflet + OpenStreetMap, Vercel)
├── supabase/           # Migrations PostgreSQL, RLS, hàm RPC recommend_routes, seed.sql, unit tests
└── docs/               # Tài liệu cấu hình khóa, kiến trúc, hợp đồng API và kịch bản demo
```

## Tài liệu Quan trọng

- [Hướng dẫn thiết lập Supabase, khóa bí mật & Vercel](docs/setup-keys.md)
- [Kiến trúc hệ thống](docs/architecture.md)
- [Hợp đồng API dùng chung (Web & Android)](docs/api.md)

## Quy ước Nhanh

- **Đổi tên ứng dụng:** Chỉ cần sửa tại một nơi duy nhất ở mỗi nền tảng:
  - Android: `android/app/src/main/res/values/strings.xml` (`app_name`)
  - Web: `web/config.js` (`APP_NAME`)
- **Bảo mật:** Không commit `.env` hoặc `local.properties`. Phía client chỉ dùng `SUPABASE_ANON_KEY`, tuyệt đối không sử dụng `service_role`.
- **Dữ liệu tuyến buýt:** Dữ liệu mẫu kèm cờ `is_verified` để hiển thị minh bạch trên UI; cần đối chiếu nguồn chính thức trước khi vận hành thực tế.
