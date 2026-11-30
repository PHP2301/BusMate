# Hướng dẫn Thiết lập Supabase, Khóa Bí mật & Biến Môi trường Vercel (Web-Only)

Tài liệu này hướng dẫn từng bước cách tự cấu hình hạ tầng **Supabase** và **Vercel** cho website **HUTECH BusMate** mà **không làm lộ khóa bí mật** vào Git hay khung chat.

> **Nguyên tắc bảo mật bắt buộc:**
> - **Không bao giờ** commit `web/.env` hoặc `web/runtime-env.js` lên Git (đã được chặn sẵn trong `.gitignore`).
> - Phía client Web **chỉ sử dụng `anon` public key**. Tuyệt đối **không đưa `service_role` key** vào `/web` hay biến môi trường frontend trên Vercel.
> - Không dán khóa thật hay `service_role` vào khung chat.

---

## Bước 1: Tạo Supabase Project

1. Truy cập [Supabase Dashboard](https://supabase.com/dashboard) và đăng nhập.
2. Nhấn **New project**, đặt tên (ví dụ `hutech-busmate`), chọn Region gần Việt Nam (**Southeast Asia – Singapore**) và đặt mật khẩu database mạnh.
3. Chờ trạng thái chuyển sang **Active**.

---

## Bước 2: Chạy 4 Migration theo Thứ tự và `seed.sql` trong Supabase SQL Editor

Các file migration được thiết kế **chỉ thêm mới (additive-only, không có `DROP`)**. Mở **SQL Editor → New query** và chạy lần lượt đúng thứ tự:

1. `supabase/migrations/0001_extensions_and_utils.sql`
2. `supabase/migrations/0002_create_schema.sql`
3. `supabase/migrations/0003_rls_and_triggers.sql`
4. `supabase/migrations/0004_recommend_routes_rpc.sql`
5. `supabase/seed.sql` *(nạp 5 cơ sở HUTECH và 6 tuyến mẫu `MAU-01`..`MAU-06`, toàn bộ `is_verified = false`)*

Kiểm tra nhanh trong SQL Editor:
```sql
SELECT code, name, is_verified FROM public.campuses ORDER BY code;
SELECT route_code, headway_minutes, source_note FROM public.bus_routes ORDER BY route_code;
```

Kiểm tra nhanh tại **Authentication → Policies**: xác nhận cả 7 bảng (`profiles`, `campuses`, `bus_routes`, `bus_stops`, `class_schedule`, `saved_places`, `favorite_routes`) đều có **RLS Enabled**.

*(Tùy chọn)* Chạy unit test SQL + RLS cục bộ không cần Docker bằng PGlite:
```powershell
cd supabase/tests
npm install
npm test
```

---

## Bước 3: Lấy Project URL và `anon` Key

1. Vào **Project Settings → API** (hoặc **API Keys**).
2. Sao chép **Project URL** (`SUPABASE_URL`) và **anon / public key** (`SUPABASE_ANON_KEY`).
3. Giữ bí mật tuyệt đối `service_role` — không dùng cho frontend.

---

## Bước 4: Cấu hình Website Cục bộ (Không Commit)

1. Tạo bản sao `web/.env` từ file mẫu:
   ```powershell
   Copy-Item web/.env.example web/.env
   ```
2. Điền `SUPABASE_URL` và `SUPABASE_ANON_KEY` vào `web/.env`. *(Nếu bỏ qua bước này, website tự chạy ở **Chế độ Demo** với dữ liệu fixtures.)*
3. Sinh file cấu hình runtime (đã nằm trong `.gitignore`) và chạy server local:
   ```powershell
   node web/scripts/generate-config.mjs
   node web/scripts/dev-server.mjs
   ```
4. Kiểm tra `git status` để chắc chắn cả `web/.env` lẫn `web/runtime-env.js` **không xuất hiện**.

---

## Bước 5: Thêm Biến Môi trường trên Vercel (Deploy Web ở Giai đoạn 5)

1. Truy cập [Vercel Dashboard](https://vercel.com/dashboard) → **Add New... → Project** → chọn repository.
2. Cấu hình:
   - **Root Directory:** `web`
   - **Framework Preset:** `Other`
3. Thêm đúng 2 biến môi trường cho `Production` và `Preview`:
   - `SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `SUPABASE_ANON_KEY` = `<your-anon-key>`
4. **Không** thêm `SUPABASE_SERVICE_ROLE_KEY`.
5. Sau khi deploy, vào Supabase Dashboard → **Authentication → URL Configuration** để thêm URL Vercel vào **Site URL** và **Redirect URLs**.
