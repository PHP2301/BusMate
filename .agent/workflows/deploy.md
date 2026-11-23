---
description: Quy trình kiểm tra trước khi phát hành và deploy Web HUTECH BusMate lên Vercel.
---

# Workflow: Deploy Web to Vercel

## 1. Kiểm tra Điều kiện Tiên quyết (Pre-deploy Checklist)
1. Đã chạy xong workflow `build.md` và `test.md`, không còn lỗi nghiêm trọng.
2. Xác nhận `web/vercel.json` hợp lệ và có đầy đủ security headers.
3. Xác nhận không có file `.env` thật hay `service_role` nào nằm trong Git staging/history.
4. Xác nhận người dùng đã thiết lập biến môi trường trên Vercel Project (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) theo `docs/setup-keys.md`.

## 2. Thực hiện Deploy
1. Deploy Preview (nếu dùng Vercel CLI):
   ```powershell
   cd web
   vercel
   ```
2. Kiểm tra bản Preview bằng `browser` subagent hoặc trình duyệt:
   - Trang mở thành công (HTTP 200), không lỗi 404/CORS.
   - Kết nối Supabase bằng `anon key` hoạt động bình thường.
   - Bản đồ Leaflet + OpenStreetMap và cảnh báo **"Dữ liệu mẫu"** hiển thị đúng.
3. Chỉ chạy deploy Production (`vercel --prod`) hoặc merge nhánh `main` sau khi bản Preview đạt chuẩn và được duyệt.
