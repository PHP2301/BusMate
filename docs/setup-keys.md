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

## Bước 2: Chạy Migration và `seed.sql`

Bạn có thể chọn một trong hai cách sau (áp dụng sau khi Giai đoạn 2 hoàn tất các file SQL trong `/supabase`):

### Cách A: Qua Supabase SQL Editor (nhanh, không cần CLI)
1. Trong Supabase Dashboard → chọn **SQL Editor** → **New query**.
2. Lần lượt mở và chạy từng file trong thư mục `supabase/migrations/` theo đúng thứ tự tên file tăng dần.
3. Sau khi toàn bộ migration chạy thành công, mở `supabase/seed.sql`, dán vào SQL Editor và nhấn **Run** để nạp 5 cơ sở HUTECH và dữ liệu tuyến buýt mẫu (`is_verified = false`).

### Cách B: Qua Supabase CLI
1. Cài đặt Supabase CLI và đăng nhập:
   ```powershell
   supabase login
   ```
2. Liên kết project và đẩy migration:
   ```powershell
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```
3. Nạp dữ liệu mẫu `supabase/seed.sql` qua SQL Editor hoặc lệnh kết nối psql của dự án.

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
