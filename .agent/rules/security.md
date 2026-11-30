# Quy tắc Bảo mật & An toàn Vận hành

## 1. Quản lý Khóa Bí mật (Secrets Management)
- **Tuyệt đối không hard-code** bất kỳ API key, mật khẩu hay URL production thực nào trong mã nguồn.
- Sử dụng file mẫu có placeholder đã commit:
  - `web/.env.example`
- File thật (`web/.env`, `.env`) và file cấu hình runtime sinh tự động (`web/runtime-env.js`) **phải luôn nằm trong `.gitignore`** và không bao giờ được commit.
- **Phía client Web chỉ được sử dụng `SUPABASE_ANON_KEY`**. Tuyệt đối cấm đưa `service_role` key vào client, tài liệu frontend, hoặc biến môi trường công khai.
- **Không bao giờ yêu cầu người dùng dán khóa bí mật hoặc `service_role` vào khung chat.**

## 2. Row Level Security (RLS)
- Bắt buộc bật `ENABLE ROW LEVEL SECURITY` trên mọi bảng chứa dữ liệu người dùng (`profiles`, `class_schedule`, `saved_places`, `favorite_routes`) và mọi bảng `public`.
- Mọi thao tác đọc/ghi dữ liệu cá nhân phải kiểm tra `auth.uid() = user_id` (hoặc `auth.uid() = id` với `profiles`).
- Hàm RPC `recommend_routes` phải dùng `SECURITY INVOKER` và xác định người dùng từ `auth.uid()`, không nhận `user_id` tùy ý do client truyền lên.

## 3. Lệnh Phá hủy & Kiểm soát Rủi ro
- **Không tự ý chạy lệnh phá hủy** (`git push --force`, `git reset --hard`, `DROP TABLE`, `DROP DATABASE`, `rm -rf` dữ liệu người dùng) khi chưa có sự đồng ý rõ ràng từ người dùng.
- Thiếu thông tin hoặc gặp yêu cầu mơ hồ thì **hỏi người dùng**, không tự suy đoán.
