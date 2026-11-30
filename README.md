# HUTECH BusMate

> **Đơn vị phát triển:** NextGen Minds – Nhóm 1  
> **Phạm vi sản phẩm:** Website responsive (Web-Only) dùng chung cho máy tính và trình duyệt điện thoại  
> **Trạng thái:** Hoàn thành Giai đoạn 5 (Cấu hình Vercel, Supabase Cloud & Sẵn sàng Bàn giao Sản phẩm)

Website hỗ trợ sinh viên **Đại học Công nghệ TP.HCM (HUTECH)** tra cứu tuyến xe buýt tối ưu theo thời khóa biểu khi di chuyển từ nhà đến trường và giữa **5 cơ sở đào tạo**, tính giờ xuất phát muộn nhất, cảnh báo sớm nguy cơ trễ khi chuyển cơ sở gấp và ước tính thời gian tiết kiệm theo tuần.

## Cấu trúc Monorepo (Web-Only)

```text
.
├── .agent/             # Antigravity skills, rules & workflows (Web + Supabase)
├── web/                # Website thuần HTML/CSS/JS (ES Modules, Leaflet + OSM, responsive, Demo Mode)
├── supabase/           # Migrations PostgreSQL (0001–0004), RLS, RPC recommend_routes, seed.sql, PGlite tests
└── docs/               # Hợp đồng API v1, fixtures mẫu, kiến trúc, hướng dẫn setup khóa & báo cáo kiểm thử
```

*(Ghi chú: Mã nguồn ứng dụng Android đã được gỡ khỏi phiên bản hiện hành ở commit `2e354e2` khi dự án chuyển sang Web-Only và vẫn có thể khôi phục từ lịch sử Git tại commit `4064bcc`.)*

## Chạy Website Local

```powershell
# 1. Sinh file cấu hình runtime (tự vào Chế độ Demo nếu chưa có web/.env)
node web/scripts/generate-config.mjs

# 2. Mở server tĩnh local tại http://127.0.0.1:4173
node web/scripts/dev-server.mjs
```

Sau đó truy cập `http://127.0.0.1:4173` bằng trình duyệt máy tính hoặc chế độ xem di động.

## Khả năng Nhắc giờ Hiện tại

- Website hiển thị nổi bật **giờ xuất phát muộn nhất** (`latest_departure_time`) cho từng buổi học và **cảnh báo chuyển cơ sở gấp** (`late_risk_warning`) ngay trên giao diện.
- Website **chưa hỗ trợ gửi thông báo đẩy (Web Push) khi người dùng đã đóng trình duyệt**; sinh viên cần mở trang để tra cứu trực tiếp giờ nên xuất phát.

## Tài liệu Quan trọng

- [Kịch bản thuyết trình & trình diễn sản phẩm (Demo Script)](docs/demo-script.md)
- [Hướng dẫn thiết lập Supabase, khóa bí mật & Vercel](docs/setup-keys.md)
- [Hợp đồng API v1](docs/api.md)
- [Kiến trúc hệ thống](docs/architecture.md)
- [Báo cáo kiểm thử Giai đoạn 4](docs/phase-4-validation.md)

## Quy ước Nhanh

- **Đổi tên ứng dụng:** Chỉ sửa duy nhất `APP_NAME` tại `web/config.js`.
- **Bảo mật:** Không commit `web/.env` hoặc `web/runtime-env.js`. Client chỉ dùng `SUPABASE_ANON_KEY`, tuyệt đối không dùng `service_role`.
- **Dữ liệu tuyến buýt:** Các tuyến `MAU-01`..`MAU-06` và tọa độ cơ sở/trạm có `is_verified = false` đều là **dữ liệu mẫu** và hiển thị rõ nhãn **"Dữ liệu mẫu"** trên giao diện.
