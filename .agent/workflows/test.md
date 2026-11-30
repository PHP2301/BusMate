---
description: Quy trình kiểm thử tổng hợp cho Backend (PGlite) và Website HUTECH BusMate trên desktop và trình duyệt điện thoại.
---

# Workflow: Testing & Verification (Web-Only)

## 1. Unit Test Backend (`/supabase/tests` – PGlite)
1. Chạy `npm test` trong `supabase/tests` để xác minh:
   - Schema, `CHECK`, trigger tạo `profiles`, dữ liệu mẫu `seed.sql` (`is_verified = false`).
   - RPC `recommend_routes`: buổi đầu từ nhà, chuyển cơ sở đủ/thiếu giờ (`late_risk_warning`), cùng cơ sở, ngoài giờ hoạt động, không có trạm trong 800 m, `buffer_minutes` kẹp `[5, 20]`, tie-breaker.
   - RLS: cách ly User A / User B; client không ghi được `campuses`, `bus_routes`, `bus_stops`.

## 2. Unit Test Logic Web (Parser CSV/JSON & Thống kê Tiết kiệm)
1. Chạy bộ test Node cho parser CSV/JSON (BOM, tiếng Việt, dấu phẩy trong tên môn, trùng lặp, kiểm tra mã cơ sở/thứ/giờ) và hàm tính thống kê thời gian tiết kiệm ước tính theo tuần.

## 3. Kiểm thử Trình duyệt (`/web`) bằng Browser Subagent (Desktop & Mobile)
1. Khởi chạy server tĩnh local cho `/web` và sinh `web/runtime-env.js`.
2. Kiểm tra trên cả **Desktop (1280×800)** và **Mobile (390×844)**:
   - Hành trình trọn vẹn: chọn nơi ở → nhập thời khóa biểu từ CSV/JSON (xem trước, xác nhận lưu) → chọn ngày học → xem tuyến đề xuất, giờ xuất phát, bản đồ Leaflet và thống kê thời gian tiết kiệm theo tuần.
   - Các tình huống lỗi/biên: file sai mã cơ sở, giờ không hợp lệ, nhập trùng / bấm lưu 2 lần, hủy trước khi lưu, không tìm thấy tuyến.
   - Xác nhận bảng xem trước đọc được trên mobile, thao tác nút ổn định, bản đồ không tràn ngang và console sạch lỗi.
