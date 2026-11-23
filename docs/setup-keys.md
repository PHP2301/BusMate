# Hướng dẫn Thiết lập Supabase, Khóa Bí mật & Biến Môi trường Vercel

Tài liệu này hướng dẫn từng bước cách tự cấu hình hạ tầng **Supabase** và **Vercel** trên máy cục bộ cũng như môi trường triển khai mà **không làm lộ khóa bí mật** vào Git hay khung chat.

> **Nguyên tắc bảo mật bắt buộc:**
> - **Không bao giờ** commit file `.env` hoặc `android/local.properties` lên Git (đã được chặn sẵn trong `.gitignore`).
> - Phía client (Web & Android) **chỉ sử dụng `anon` public key**. Tuyệt đối **không đưa `service_role` key** vào Web, Android hay biến môi trường frontend.
> - Không dán khóa thật hay `service_role` vào khung chat.

---

## Bước 1: Tạo Supabase Project

1. Truy cập [Supabase Dashboard](https://supabase.com/dashboard) và đăng nhập.
2. Nhấn **New project**, chọn Organization, đặt tên dự án (ví dụ: `hutech-busmate`), chọn Region gần Việt Nam nhất (ví dụ: **Southeast Asia (Singapore)**) và tạo mật khẩu cơ sở dữ liệu mạnh.
3. Chờ vài phút cho đến khi trạng thái project chuyển sang **Active**.

---

## Bước 2: Chạy Migration theo Thứ tự và `seed.sql` trong Supabase SQL Editor

Các file migration được thiết kế **chỉ thêm mới (additive-only, không có lệnh DROP)** và cần chạy **đúng thứ tự đánh số tăng dần**:

### 2.1. Chạy lần lượt 4 file Migration
1. Mở **Supabase Dashboard → SQL Editor → New query**.
2. Chạy từng file sau (dán toàn bộ nội dung file → nhấn **Run** → kiểm tra báo `Success` trước khi sang file tiếp theo):
   1. `supabase/migrations/0001_extensions_and_utils.sql` *(bật `pgcrypto` nếu có, tạo hàm hằng số `get_routing_config()`, `haversine_distance_meters()` và trigger `set_updated_at()`)*
   2. `supabase/migrations/0002_create_schema.sql` *(tạo 7 bảng cốt lõi, khóa ngoại, ràng buộc `CHECK`, index và trigger `updated_at`)*
   3. `supabase/migrations/0003_rls_and_triggers.sql` *(bật RLS cho toàn bộ 7 bảng, phân quyền `authenticated`/`anon`, tạo policies riêng từng thao tác và trigger `on_auth_user_created` tự tạo `profiles`)*
   4. `supabase/migrations/0004_recommend_routes_rpc.sql` *(tạo hàm RPC `recommend_routes(p_day_of_week, p_buffer_minutes)` ở chế độ `SECURITY INVOKER` và chỉ cấp `EXECUTE` cho `authenticated`)*

### 2.2. Nạp Dữ liệu Mẫu (`seed.sql`)
1. Tạo query mới trong **SQL Editor**, mở file `supabase/seed.sql`, dán toàn bộ nội dung và nhấn **Run**.
2. Kiểm tra nhanh kết quả bằng truy vấn sau trong SQL Editor:
   ```sql
   SELECT code, name, is_verified FROM public.campuses ORDER BY code;
   SELECT route_code, headway_minutes, source_note FROM public.bus_routes ORDER BY route_code;
   SELECT COUNT(*) AS total_sample_stops FROM public.bus_stops WHERE is_verified = false;
   ```
   - Kỳ vọng: `5` cơ sở HUTECH (`SAIGON`, `DBP_D`, `UVK`, `THUDUC_E`, `HITECH_R`), `6` tuyến mẫu (`MAU-01` .. `MAU-06`), toàn bộ đều có `is_verified = false`.

### 2.3. Kiểm tra nhanh RLS trên Supabase Dashboard
- Vào **Table Editor** hoặc **Authentication → Policies**: xác nhận cả 7 bảng (`profiles`, `campuses`, `bus_routes`, `bus_stops`, `class_schedule`, `saved_places`, `favorite_routes`) đều hiển thị trạng thái **RLS Enabled**.

### 2.4. (Tùy chọn) Chạy Unit Test cục bộ không cần Docker / Supabase CLI
Nếu muốn kiểm chứng toàn bộ migration, RLS và RPC `recommend_routes` ngay trên máy cục bộ bằng **PGlite**:
```powershell
cd supabase/tests
npm install
npm test
```

---

## Bước 3: Lấy Project URL và `anon` Key

1. Trong Supabase Dashboard → vào **Project Settings** → **API** (hoặc **API Keys**).
2. Sao chép 2 giá trị công khai dành cho client:
   - **Project URL** (dạng `https://<project-ref>.supabase.co`) → dùng cho `SUPABASE_URL`.
   - **anon / public key** (hoặc Publishable key tương đương dùng cho client với RLS) → dùng cho `SUPABASE_ANON_KEY`.
3. **Bỏ qua và giữ bí mật tuyệt đối khóa `service_role`** — không dùng trong `/web` hay `/android`.

---

## Bước 4: Điền vào File Cục bộ (Không Commit)

### 4.1. Cho Web (`/web`)
1. Tạo bản sao từ file mẫu:
   ```powershell
   Copy-Item web/.env.example web/.env
   ```
2. Mở `web/.env` và thay thế placeholder bằng giá trị thật từ Bước 3:
   ```dotenv
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_ANON_KEY=<your-anon-key>
   ```
3. Kiểm tra bằng `git status` để chắc chắn `web/.env` **không xuất hiện** trong danh sách untracked/modified.

### 4.2. Cho Android (`/android`)
1. Tạo bản sao từ file mẫu:
   ```powershell
   Copy-Item android/local.properties.example android/local.properties
   ```
2. Mở `android/local.properties`, cập nhật đúng đường dẫn Android SDK (`sdk.dir`) trên máy bạn và điền 2 giá trị Supabase:
   ```properties
   sdk.dir=C\:\\Users\\<TenUser>\\AppData\\Local\\Android\\Sdk
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_ANON_KEY=<your-anon-key>
   ```
3. Kiểm tra `git status` để chắc chắn `android/local.properties` không bị theo dõi bởi Git.

---

## Bước 5: Thêm Biến Môi trường trên Vercel (Deploy Web)

1. Truy cập [Vercel Dashboard](https://vercel.com/dashboard) → **Add New... → Project** → chọn repository của dự án.
2. Trong mục **Configure Project**:
   - **Root Directory:** chọn `web`.
   - **Framework Preset:** `Other`.
3. Mở mục **Environment Variables** và thêm đúng 2 biến sau (áp dụng cho cả `Production` và `Preview`):
   - `SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `SUPABASE_ANON_KEY` = `<your-anon-key>`
4. **Không** thêm `SUPABASE_SERVICE_ROLE_KEY` trên Vercel Frontend.
5. Nhấn **Deploy** và kiểm tra trang hoạt động ở URL Vercel cấp.
6. Quay lại Supabase Dashboard → **Authentication → URL Configuration**: thêm URL Vercel vừa tạo vào **Site URL** và **Redirect URLs** để luồng đăng nhập/đăng ký hoạt động trơn tru.
