# Quy ước Mã nguồn & Đặt tên (NextGen Minds – Nhóm 1)

## 1. Quy tắc Ngôn ngữ
- **Giao tiếp, tài liệu (`/docs`, `README.md`, báo cáo giai đoạn, skill/rule):** Tiếng Việt rõ ràng, súc tích.
- **Mã nguồn, tên biến/hàm/lớp/bảng, comment trong code và commit message:** Tiếng Anh chuẩn.

## 2. Công nghệ Bắt buộc (Phạm vi Web-Only)
- **Web (`/web`):** Thuần **HTML5 + CSS3 + ES Modules JavaScript** (không bundler), mobile-first responsive dùng chung trên máy tính và trình duyệt điện thoại, animation mượt, bản đồ **Leaflet + OpenStreetMap**, `supabase-js` ghim phiên bản qua CDN.
- **Backend (`/supabase`):** Supabase (Auth, PostgreSQL, Row Level Security, REST/RPC).

## 3. Một nguồn duy nhất cho Tên Ứng dụng (Single Source of Truth)
- Tên dự án tạm thời: **HUTECH BusMate**.
- **Web:** Chỉ định nghĩa tại `web/config.js` (`APP_NAME: 'HUTECH BusMate'`). Không hard-code tên app rải rác trong HTML/JS.

## 4. Quy ước Đặt tên
- **SQL / PostgreSQL:** `snake_case` cho tên bảng (`profiles`, `campuses`, `bus_routes`, `bus_stops`, `class_schedule`, `saved_places`, `favorite_routes`), cột và tham số RPC (`p_day_of_week`, `p_buffer_minutes`).
- **Web (HTML/CSS/JS):** `kebab-case` cho file CSS/HTML và class CSS, `camelCase` cho biến/hàm JS, `UPPER_SNAKE_CASE` cho hằng số cấu hình.
- **Chống XSS:** Mọi dữ liệu người dùng và phản hồi API chỉ chèn vào DOM bằng `textContent` / DOM builder an toàn, không dùng `innerHTML` với dữ liệu động.

## 5. Quy ước Git & Conventional Commits
Sử dụng định dạng `<type>(<scope>): <short english summary>`:
- `feat`: tính năng mới (`feat(web): add csv and json timetable import with preview`)
- `fix`: sửa lỗi (`fix(web): prevent duplicate import on double submit`)
- `docs`: tài liệu (`docs(qa): add phase 4 validation report`)
- `chore`: cấu hình, phạm vi, công cụ (`chore(scope): update docs and agent rules for web-only`)
- `test`: kiểm thử (`test(web): add unit tests for timetable parser and time savings`)
