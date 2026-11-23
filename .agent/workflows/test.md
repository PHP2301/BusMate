---
description: Quy trình kiểm thử tổng hợp cho Backend (thuật toán recommend_routes), Android (Java) và Web (browser subagent).
---

# Workflow: Testing & Verification

## 1. Unit Test Backend (`/supabase/tests`)
1. Chạy bộ test kiểm chứng thuật toán `recommend_routes`:
   - Buổi học đầu tiên trong ngày xuất phát từ `saved_places` (nhà).
   - Chuyển cơ sở giữa 2 buổi đủ thời gian → `late_risk_warning = false`.
   - Chuyển cơ sở giữa 2 buổi không đủ thời gian → `late_risk_warning = true` + đúng `shortfall_minutes`.
   - Hai buổi liên tiếp cùng cơ sở → `same_campus = true`.
   - Kiểm tra `buffer_minutes`: mặc định (`10`), giá trị biên (`5`, `20`), và giá trị từ `profiles.buffer_minutes`.
   - Kiểm tra trả về `best_option`, `latest_departure_time` và tối đa 2 `backup_options`.
   - Kiểm tra cờ `contains_unverified_data` khi `is_verified = false`.

## 2. Kiểm thử Android (`/android`)
1. Chạy unit test Java (ViewModel, Repository, Parser import CSV/JSON, tính giờ nhắc WorkManager):
   ```powershell
   .\gradlew.bat testDebugUnitTest
   ```
2. Kiểm tra luồng chính: Đăng nhập, Lưu nơi ở, Thêm TKB, Xem tuyến đề xuất, Bản đồ osmdroid + badge "Dữ liệu mẫu", Lưu tuyến yêu thích, Cài đặt `buffer_minutes`.

## 3. Kiểm thử Web (`/web`) bằng Browser Subagent
1. Khởi chạy server tĩnh local cho `/web` (ví dụ `npx serve web` hoặc `python -m http.server`).
2. Giao nhiệm vụ cho `browser` subagent kiểm tra:
   - Tải trang sạch lỗi console/network.
   - Hiển thị đúng tên ứng dụng từ `web/config.js`, nhãn **"Dữ liệu mẫu"**, animation mượt, Dark mode.
   - Kiểm tra responsive (desktop & mobile) và bản đồ Leaflet + OpenStreetMap.
   - Kiểm tra luồng Import TKB CSV/JSON: hiển thị preview và báo lỗi từng dòng chính xác.
