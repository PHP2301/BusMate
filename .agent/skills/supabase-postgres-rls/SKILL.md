---
name: supabase-postgres-rls
description: Quy chuẩn thiết kế schema PostgreSQL, migration tuần tự, Row Level Security (RLS), dữ liệu mẫu và bảo mật trên Supabase cho dự án HUTECH BusMate.
---

# Skill: Supabase PostgreSQL & Row Level Security

## 1. Mô tả
Skill hướng dẫn xây dựng tầng cơ sở dữ liệu PostgreSQL trên Supabase gồm: cấu trúc bảng chuẩn hóa, migration có thể tái lặp (idempotent/versioned), chính sách **Row Level Security (RLS)** chặt chẽ cho mọi bảng dữ liệu người dùng, và tách bạch dữ liệu đã xác minh với dữ liệu mẫu.

## 2. Khi nào dùng
- Khi tạo hoặc chỉnh sửa bảng, ràng buộc (`CHECK`, `FOREIGN KEY`), index và trigger trong `supabase/migrations/`.
- Khi viết hoặc kiểm tra chính sách RLS cho `profiles`, `class_schedule`, `saved_places`, `favorite_routes` và quyền đọc dữ liệu công khai (`campuses`, `bus_routes`, `bus_stops`).
- Khi cập nhật `supabase/seed.sql` hoặc công bố hợp đồng `/docs/api.md`.

## 3. Quy trình từng bước
1. **Đặt tên migration tuần tự:** Dùng định dạng `YYYYMMDDHHMMSS_short_description.sql` trong `supabase/migrations/`.
2. **Thiết kế đầy đủ 7 bảng cốt lõi:**
   - `profiles`: `id` (FK `auth.users`), `full_name`, `student_code`, `buffer_minutes INTEGER NOT NULL DEFAULT 10 CHECK (buffer_minutes BETWEEN 5 AND 20)`, `dark_mode`, timestamps. Tạo trigger tự khởi tạo profile khi đăng ký user mới.
   - `campuses`: `id`, `code` (UNIQUE: `SAIGON`, `DBP_D`, `UVK`, `THUDUC_E`, `HITECH_R`), `name`, `address`, `lat`, `lng`, `is_verified BOOLEAN NOT NULL DEFAULT false`.
   - `bus_routes`: `id`, `route_code`, `name`, `first_trip_time`, `last_trip_time`, `headway_minutes`, `avg_speed_kmh`, `is_sample BOOLEAN NOT NULL DEFAULT true`, `source_note`.
   - `bus_stops`: `id`, `route_id` (FK), `stop_order`, `name`, `lat`, `lng`, `is_verified BOOLEAN NOT NULL DEFAULT false`.
   - `class_schedule`: `id`, `user_id`, `subject_name`, `day_of_week` (`1–7`), `start_time`, `end_time`, `campus_id`, `room` (`CHECK (end_time > start_time)`).
   - `saved_places`: `id`, `user_id`, `label`, `address`, `lat`, `lng`, `is_default`.
   - `favorite_routes`: `id`, `user_id`, `route_id`, UNIQUE `(user_id, route_id)`.
3. **Bật RLS bắt buộc:**
   - `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` cho **tất cả** bảng trong schema `public`.
   - Bảng dữ liệu riêng (`profiles`, `class_schedule`, `saved_places`, `favorite_routes`): chỉ cho phép `auth.uid() = user_id` (hoặc `auth.uid() = id` với `profiles`) trên `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
   - Bảng danh mục (`campuses`, `bus_routes`, `bus_stops`): cho phép `SELECT` công khai (`anon`, `authenticated`), cấm client tự ý ghi/xóa.
4. **Tạo `seed.sql` minh bạch:**
   - Chứa 5 cơ sở chính thức của HUTECH và các tuyến xe buýt mẫu kết nối khu Bình Thạnh – Thủ Đức – trung tâm.
   - Mọi tọa độ chưa xác minh thực địa phải đặt `is_verified = false`, kèm ghi chú rõ ràng rằng đây là dữ liệu mẫu cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM).
5. **Cập nhật hợp đồng API:** Đồng bộ mọi thay đổi schema/RPC vào `/docs/api.md` để đội Android và Web bám theo.

## 4. Checklist
- [ ] Mọi bảng người dùng đều bật RLS và có policy kiểm tra `auth.uid()`.
- [ ] `profiles.buffer_minutes` có giá trị mặc định `10` và ràng buộc `BETWEEN 5 AND 20`.
- [ ] Cả `campuses` và `bus_stops` đều có cột `is_verified BOOLEAN NOT NULL DEFAULT false`.
- [ ] Không lưu hoặc lộ `service_role` key trong bất kỳ file migration, seed hay tài liệu client nào.
- [ ] Có index cho các cột hay truy vấn (`class_schedule(user_id, day_of_week)`, `bus_stops(route_id, stop_order)`, `saved_places(user_id)`).
- [ ] Không chứa lệnh phá hủy ngoài ý muốn (`DROP DATABASE`, `TRUNCATE` không có chủ đích) trong migration production.
