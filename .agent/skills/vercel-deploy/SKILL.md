---
name: vercel-deploy
description: Quy trình cấu hình vercel.json, quản lý biến môi trường an toàn và deploy ứng dụng Web HUTECH BusMate lên Vercel.
---

# Skill: Vercel Deploy (Web Static + Env Injection)

## 1. Mô tả
Skill hướng dẫn đóng gói, cấu hình `vercel.json`, truyền biến môi trường công khai an toàn (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) và triển khai thư mục `/web` lên Vercel mà không để lộ khóa bí mật vào mã nguồn Git.

## 2. Khi nào dùng
- Khi khởi tạo hoặc chỉnh sửa `web/vercel.json` và script tạo cấu hình runtime từ biến môi trường.
- Khi thiết lập biến môi trường trên Vercel Dashboard hoặc Vercel CLI.
- Khi chuẩn bị deploy Preview/Production ở Giai đoạn 5.

## 3. Quy trình từng bước
1. **Thiết lập `web/vercel.json`:**
   - Khai báo `cleanUrls: true`, cấu hình headers bảo mật (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`).
   - Cấu hình `buildCommand` nhẹ (chỉ dùng Node script nhỏ sinh file `env.js` từ biến môi trường `VITE_SUPABASE_URL` / `SUPABASE_URL` và `SUPABASE_ANON_KEY` khi build trên Vercel, hoặc fallback placeholder ở local) mà không cần bundler phức tạp.
2. **Kiểm tra an toàn khóa bí mật (Security Gate):**
   - Xác nhận `.env` và `web/.env` nằm trong `.gitignore`.
   - Quét toàn bộ `/web` đảm bảo không có `service_role`, không có JWT thật hard-code trong Git.
   - Đảm bảo `web/.env.example` chỉ chứa placeholder minh họa.
3. **Khai báo biến môi trường trên Vercel:**
   - Chỉ khai báo `SUPABASE_URL` và `SUPABASE_ANON_KEY` trên Vercel Project Settings → Environment Variables (Production & Preview).
   - Cập nhật hướng dẫn chi tiết tại `docs/setup-keys.md`.
4. **Triển khai & Kiểm thử hậu triển khai (Post-deploy Smoke Test):**
   - Kiểm tra trang tải HTTP 200, không lỗi 404 asset CSS/JS, không lỗi CORS khi gọi Supabase.
   - Kiểm tra hiển thị tên app từ `web/config.js`, bản đồ Leaflet + OSM, responsive và console sạch lỗi.

## 4. Checklist
- [ ] `web/vercel.json` hợp lệ, có security headers.
- [ ] Không có bất kỳ file `.env` thật hay secret nào được commit vào Git.
- [ ] Chỉ sử dụng `SUPABASE_ANON_KEY` ở phía client; tuyệt đối không dùng `service_role`.
- [ ] `docs/setup-keys.md` hướng dẫn rõ từng bước thêm biến môi trường trên Vercel.
- [ ] Kiểm thử bản build/deploy hoạt động ổn định trên cả desktop và mobile.
