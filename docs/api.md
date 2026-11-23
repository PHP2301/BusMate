# Hợp đồng API – HUTECH BusMate

> **Trạng thái:** Khung chuẩn bị (Giai đoạn 1).  
> **Phụ trách công bố chi tiết:** Hoàng Phúc – Backend & Database Engineer (Giai đoạn 2).

## Phạm vi sẽ được công bố trong Giai đoạn 2
1. **Xác thực (Supabase Auth):** Đăng ký, Đăng nhập, Đăng xuất, làm mới JWT.
2. **REST Endpoints (PostgREST + RLS):**
   - `profiles` (bao gồm `buffer_minutes` mặc định `10`, giới hạn `5–20`).
   - `campuses` (bao gồm `is_verified`).
   - `bus_routes` và `bus_stops` (bao gồm `is_verified`).
   - `class_schedule` (CRUD + kiểm tra hợp lệ khi import hàng loạt).
   - `saved_places` (nơi ở / điểm xuất phát mặc định).
   - `favorite_routes` (lưu / bỏ lưu tuyến yêu thích).
3. **RPC `recommend_routes(p_day_of_week, p_buffer_minutes DEFAULT NULL)`:**
   - Cấu trúc request/response JSON chi tiết (`best_option`, `latest_departure_time`, `backup_options`, `late_risk_warning`, `contains_unverified_data`).
4. **Mã lỗi chuẩn và ví dụ payload** cho cả Android (Retrofit DTO) và Web (`fetch`).
