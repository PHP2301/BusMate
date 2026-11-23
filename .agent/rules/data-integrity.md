# Quy tắc Toàn vẹn Dữ liệu & Minh bạch Nguồn

## 1. Minh bạch Dữ liệu Mẫu (`is_verified`)
- Cả hai bảng `campuses` và `bus_stops` đều bắt buộc có cột `is_verified BOOLEAN NOT NULL DEFAULT false`.
- Mọi tọa độ (`lat`, `lng`) chưa được xác minh thực địa phải đánh dấu `is_verified = false`.
- Dữ liệu tuyến xe buýt trong `supabase/seed.sql` chỉ là **dữ liệu mẫu** phục vụ phát triển/demo; tuyệt đối không mạo nhận là dữ liệu vận hành chính thức. Luôn ghi chú cần đối chiếu với Trung tâm Quản lý Giao thông công cộng TP.HCM.
- Cả Web và Android phải hiển thị rõ nhãn/ghi chú **"Dữ liệu mẫu"** bất cứ khi nào hiển thị địa điểm/trạm có `is_verified = false`.

## 2. Ràng buộc Nghiệp vụ Cốt lõi
- **Thời gian đệm (`buffer_minutes`):** Lưu tại `profiles.buffer_minutes`, mặc định `10` phút, bắt buộc nằm trong khoảng `5–20` phút (`CHECK (buffer_minutes BETWEEN 5 AND 20)`). Truyền vào `recommend_routes` như tham số tùy chọn (nếu không truyền thì lấy từ `profiles.buffer_minutes`, fallback `10`).
- **Thời khóa biểu (`class_schedule`):** `day_of_week` hợp lệ (Thứ 2–Chủ nhật), `end_time > start_time`, `campus_id` phải tham chiếu tới một trong 5 cơ sở HUTECH hợp lệ.
- **Import thời khóa biểu (CSV/JSON):** Phải cung cấp file mẫu tải về, kiểm tra hợp lệ (giờ, thứ, mã cơ sở), hiển thị bản xem trước (preview) và báo lỗi chi tiết theo **từng dòng** trước khi cho phép lưu vào database.
