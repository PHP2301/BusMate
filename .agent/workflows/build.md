---
description: Quy trình kiểm tra và chuẩn bị build cho monorepo Web-Only (Supabase SQL + Web static).
---

# Workflow: Build & Validation (Web-Only)

## 1. Kiểm tra Bảo mật (Security Pre-check)
1. Kiểm tra `.gitignore` có chứa `.env`, `web/.env`, `web/runtime-env.js`.
2. Quét mã nguồn đảm bảo không có chuỗi `service_role` hoặc khóa thật bị hard-code.

## 2. Kiểm tra Backend (`/supabase`)
1. Rà soát thứ tự file trong `supabase/migrations/` (`0001`..`0004`, chỉ thêm mới, không `DROP`).
2. Chạy bộ kiểm thử PGlite cục bộ:
   ```powershell
   cd supabase/tests
   npm test
   ```

## 3. Kiểm tra Web (`/web`)
1. Sinh file cấu hình runtime từ `web/.env` (hoặc chế độ Demo nếu chưa có khóa):
   ```powershell
   node web/scripts/generate-config.mjs
   ```
2. Xác minh `web/config.js` chứa `APP_NAME` tập trung và kiểm tra cú pháp toàn bộ ES modules:
   ```powershell
   Get-ChildItem web/js/*.js, web/config.js, web/scripts/*.mjs | ForEach-Object { node --check $_.FullName }
   ```
