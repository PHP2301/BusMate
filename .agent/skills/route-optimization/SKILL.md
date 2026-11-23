---
name: route-optimization
description: Quy chuẩn thiết kế, cài đặt và kiểm thử thuật toán đề xuất tuyến xe buýt tối ưu (RPC recommend_routes) theo thời khóa biểu HUTECH.
---

# Skill: Route Optimization (`recommend_routes`)

## 1. Mô tả
Skill định nghĩa chuẩn mực toán học, cấu trúc hàm PostgreSQL RPC `recommend_routes` và bộ unit test cho bài toán chọn tuyến xe buýt tối ưu theo lịch học nhiều cơ sở của sinh viên HUTECH.

## 2. Khi nào dùng
- Khi xây dựng hoặc tinh chỉnh hàm RPC `recommend_routes` trong `supabase/migrations/`.
- Khi tính khoảng cách địa lý (Haversine), thời gian đi bộ, thời gian chờ chuyến, thời gian trên xe và cảnh báo trễ học.
- Khi viết hoặc chạy unit test thuật toán trong `supabase/tests/`.

## 3. Quy trình từng bước
1. **Xác định chữ ký hàm RPC:**
   ```sql
   recommend_routes(
     p_day_of_week SMALLINT,
     p_buffer_minutes INTEGER DEFAULT NULL
   ) RETURNS JSONB
   ```
   - Lấy `user_id` từ `auth.uid()` (tuyệt đối không tin cậy `user_id` gửi từ client để tránh vượt quyền).
   - Xác định `effective_buffer`: nếu `p_buffer_minutes` được truyền vào thì kiểm tra giới hạn `5–20`, nếu `NULL` thì đọc `profiles.buffer_minutes`, fallback mặc định `10`.
2. **Xác định điểm xuất phát cho từng buổi học trong ngày (sắp xếp tăng dần theo `start_time`):**
   - **Buổi đầu tiên trong ngày:** Lấy tọa độ từ `saved_places` (`is_default = true`, fallback bản ghi mới nhất của user).
   - **Buổi thứ 2 trở đi:** Lấy tọa độ cơ sở (`campuses`) của buổi học liền trước trong cùng ngày. Nếu trùng cơ sở với buổi trước, đánh dấu `same_campus = true` (không cần bắt xe buýt).
3. **Tính toán cho từng tuyến buýt ứng viên:**
   - Chọn trạm lên gần điểm xuất phát nhất (`board_stop`) và trạm xuống gần cơ sở đích nhất (`alight_stop`) sao cho `board_stop.stop_order < alight_stop.stop_order`.
   - Kiểm tra giờ hoạt động tuyến (`first_trip_time` .. `last_trip_time`) so với khung giờ dự kiến.
   - Công thức tổng thời gian (phút):
     - `walk_to_stop_min`: khoảng cách Haversine(origin → board_stop) / tốc độ đi bộ (~4.5 km/h).
     - `wait_time_min`: ước tính theo giãn cách chuyến (`CEIL(headway_minutes / 2.0)`).
     - `in_vehicle_min`: tổng quãng đường dọc các trạm từ `board_stop` → `alight_stop` / `avg_speed_kmh` (mặc định ~20–25 km/h tùy tuyến).
     - `walk_to_campus_min`: khoảng cách Haversine(alight_stop → campus) / tốc độ đi bộ (~4.5 km/h).
     - `total_travel_min = walk_to_stop_min + wait_time_min + in_vehicle_min + walk_to_campus_min + effective_buffer`.
4. **Xếp hạng & cảnh báo trễ học:**
   - Sắp xếp phương án theo `total_travel_min` tăng dần; lấy **1 phương án tốt nhất** (`best_option`) và tối đa **2 phương án dự phòng** (`backup_options`).
   - Tính `latest_departure_time = class.start_time - total_travel_min`.
   - **Cảnh báo trễ học (`late_risk_warning`):** Với buổi học từ thứ 2 trở đi ở cơ sở khác buổi trước, nếu `gap_minutes = (current.start_time - prev.end_time) < best_option.total_travel_min`, bật `late_risk_warning = true` và kèm `shortfall_minutes` cùng thông điệp cảnh báo.
   - Đính kèm cờ `contains_unverified_data` (`true` nếu campus đích hoặc bất kỳ stop nào có `is_verified = false`).
5. **Viết unit test đầy đủ:** Kiểm tra các kịch bản: buổi đầu từ nhà, chuyển cơ sở đủ giờ, chuyển cơ sở thiếu giờ (phải bật cảnh báo), trùng cơ sở, `buffer_minutes` mặc định vs tùy chỉnh (biên 5 và 20), không có tuyến hoạt động ngoài giờ.

## 4. Checklist
- [ ] Lấy danh tính người dùng qua `auth.uid()`, không nhận `user_id` tùy ý từ client.
- [ ] Công thức bao gồm đủ 5 thành phần: đi bộ đến trạm + chờ xe + trên xe + đi bộ đến cổng trường + `buffer_minutes`.
- [ ] `buffer_minutes` chấp nhận tham số tùy chọn, mặc định lấy `profiles.buffer_minutes` hoặc `10`, giới hạn `5–20`.
- [ ] Trả về `best_option`, `latest_departure_time`, tối đa 2 `backup_options` và `late_risk_warning`.
- [ ] Có cờ nhận biết dữ liệu mẫu (`is_verified = false`) để UI hiển thị cảnh báo.
- [ ] Toàn bộ unit test cho thuật toán chạy qua 100%.
