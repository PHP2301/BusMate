---
description: Quy trình kiểm tra và build các thành phần monorepo (Supabase SQL, Web static, Android Java).
---

# Workflow: Build & Validation

## 1. Kiểm tra Bảo mật (Security Pre-check)
1. Kiểm tra `.gitignore` có chứa `.env`, `web/.env`, `local.properties`, `android/local.properties`.
2. Quét mã nguồn đảm bảo không có chuỗi `service_role` hoặc khóa thật bị hard-code.

## 2. Kiểm tra Backend (`/supabase`)
1. Rà soát thứ tự file trong `supabase/migrations/` và cú pháp SQL.
2. Nếu có Supabase CLI local: chạy kiểm tra migration & `seed.sql` trên instance local.

## 3. Kiểm tra Web (`/web`)
1. Xác minh `web/config.js` tồn tại và chứa `APP_NAME`.
2. Nếu có script sinh cấu hình từ biến môi trường (`web/scripts/generate-env.mjs`): chạy thử với giá trị placeholder để đảm bảo không lỗi cú pháp.
3. Kiểm tra cú pháp JS (`node --check` cho các file `.js`).

## 4. Build Android (`/android`)
1. Đảm bảo có `android/local.properties` (tạo từ `android/local.properties.example` ở môi trường local, không commit).
2. Chạy lệnh build trong thư mục `android/`:
   ```powershell
   .\gradlew.bat assembleDebug
   ```
3. Xác nhận không có file `.kt` và quá trình biên dịch Java hoàn tất không lỗi.
