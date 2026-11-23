# Quy ước Mã nguồn & Đặt tên (NextGen Minds – Nhóm 1)

## 1. Quy tắc Ngôn ngữ
- **Giao tiếp, tài liệu (`/docs`, `README.md`, báo cáo giai đoạn, skill/rule):** Tiếng Việt rõ ràng, súc tích.
- **Mã nguồn, tên biến/hàm/lớp/bảng, comment trong code và commit message:** Tiếng Anh chuẩn.

## 2. Công nghệ Bắt buộc
- **Android (`/android`):** 100% **Java** (tuyệt đối không dùng Kotlin), Material 3, MVVM, Retrofit/OkHttp, Room, WorkManager, **osmdroid (OpenStreetMap)**.
- **Web (`/web`):** Thuần **HTML5 + CSS3 + ES Modules JavaScript**, responsive, animation mượt, bản đồ **Leaflet + OpenStreetMap**.
- **Backend (`/supabase`):** Supabase (Auth, PostgreSQL, Row Level Security, REST/RPC).

## 3. Một nguồn duy nhất cho Tên Ứng dụng (Single Source of Truth)
- Tên dự án tạm thời: **HUTECH BusMate**.
- **Android:** Chỉ định nghĩa tại `android/app/src/main/res/values/strings.xml` (`<string name="app_name">HUTECH BusMate</string>`). Mọi màn hình phải dùng `@string/app_name`.
- **Web:** Chỉ định nghĩa tại `web/config.js` (`APP_NAME: 'HUTECH BusMate'`). Không hard-code tên app rải rác trong HTML/JS.

## 4. Quy ước Đặt tên
- **SQL / PostgreSQL:** `snake_case` cho tên bảng (số nhiều: `campuses`, `bus_routes`, `bus_stops`, `saved_places`, `favorite_routes`; riêng `class_schedule` giữ đúng đặc tả), cột và tham số RPC (`p_day_of_week`, `p_buffer_minutes`).
- **Java (Android):** `PascalCase` cho class, `camelCase` cho method/field, `UPPER_SNAKE_CASE` cho hằng số, `snake_case` cho layout/resource XML.
- **Web (HTML/CSS/JS):** `kebab-case` cho file CSS/HTML và class CSS, `camelCase` cho biến/hàm JS, `UPPER_SNAKE_CASE` cho hằng số cấu hình.

## 5. Quy ước Git & Conventional Commits
Sử dụng định dạng `<type>(<scope>): <short english summary>`:
- `feat`: tính năng mới (`feat(backend): add recommend_routes rpc`)
- `fix`: sửa lỗi (`fix(android): handle empty saved_places state`)
- `docs`: tài liệu (`docs(setup): add setup-keys guide`)
- `chore`: cấu hình, công cụ, khởi tạo (`chore(monorepo): scaffold directories and agent skills`)
- `test`: bổ sung/cập nhật kiểm thử (`test(backend): add route optimization unit tests`)
- `refactor`: tái cấu trúc code không đổi hành vi
- `style`: định dạng giao diện/CSS không đổi logic
