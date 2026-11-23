---
name: web-animation-ui
description: Quy chuẩn xây dựng giao diện Web thuần HTML/CSS/JavaScript với animation mượt, responsive, Leaflet + OpenStreetMap và UX hiện đại cho HUTECH BusMate.
---

# Skill: Web Animation & UI (HTML/CSS/JS thuần + Leaflet)

## 1. Mô tả
Skill hướng dẫn xây dựng ứng dụng Web **không dùng framework nặng** (thuần HTML5, CSS3, ES Modules JavaScript), đạt thẩm mỹ hiện đại, chuyển động mượt mà (CSS keyframes/transitions, `IntersectionObserver`, micro-interactions), hỗ trợ responsive đa thiết bị, chế độ tối (Dark mode) và bản đồ **Leaflet + OpenStreetMap**.

## 2. Khi nào dùng
- Khi thiết kế giao diện, layout, design tokens (CSS custom properties) và các thành phần UI trong `web/`.
- Khi triển khai hiệu ứng chuyển động, skeleton loading, micro-interactions, dark mode hoặc bản đồ Leaflet.
- Khi xây dựng luồng import thời khóa biểu CSV/JSON có xem trước và báo lỗi từng dòng.

## 3. Quy trình từng bước
1. **Tập trung cấu hình tại `web/config.js`:**
   - Quản lý `APP_NAME` (`"HUTECH BusMate"`) tại một nguồn duy nhất và render động vào `<title>`, navbar, footer để đổi tên chỉ cần sửa một chỗ.
   - Đọc `SUPABASE_URL` và `SUPABASE_ANON_KEY` từ cấu hình sinh ra bởi biến môi trường (tuyệt đối không chứa `service_role`).
2. **Hệ thống Design Tokens & Dark Mode:**
   - Định nghĩa biến màu, typography, spacing, border-radius, shadow trong `:root` và `[data-theme="dark"]` (lưu lựa chọn vào `localStorage` + đồng bộ `profiles.dark_mode`).
   - Đảm bảo độ tương phản WCAG AA ở cả Light & Dark mode.
3. **Animation & Micro-interactions có chủ đích:**
   - Dùng `transform` và `opacity` (GPU-composited) cho chuyển động 60fps.
   - Dùng `IntersectionObserver` để kích hoạt hiệu ứng reveal khi cuộn cho các thẻ tuyến đề xuất và thống kê.
   - Tôn trọng `@media (prefers-reduced-motion: reduce)` để tránh gây khó chịu cho người dùng nhạy cảm chuyển động.
4. **Bản đồ Leaflet + OpenStreetMap:**
   - Tải tile từ OpenStreetMap với attribution đầy đủ.
   - Hiển thị marker tùy biến cho Nhà, Trạm lên, Trạm xuống, Cơ sở HUTECH và `L.polyline` lộ trình; tự động `fitBounds` mượt mà.
   - Khi bất kỳ địa điểm/trạm nào có `is_verified === false`, hiển thị badge/banner **"Dữ liệu mẫu – cần đối chiếu nguồn chính thức"**.
5. **Trải nghiệm Import TKB (CSV/JSON) & Cảnh báo trễ học:**
   - Nút tải file mẫu (`.csv` và `.json`), vùng kéo-thả/chọn file.
   - Kiểm tra hợp lệ client-side (giờ `HH:MM`, `start_time < end_time`, thứ `2–8` hoặc `1–7`, mã cơ sở hợp lệ), hiển thị bảng xem trước (preview) và tô đỏ báo lỗi theo **từng dòng** trước khi cho phép nhấn Lưu.
   - Thẻ cảnh báo trễ học nổi bật bằng màu cảnh báo rõ ràng kèm số phút thiếu hụt.

## 4. Checklist
- [ ] Thuần HTML + CSS + JavaScript (không phụ thuộc React/Vue/Angular).
- [ ] `APP_NAME` chỉ định nghĩa tại `web/config.js` và gắn vào DOM động.
- [ ] Responsive mượt trên mobile (375px), tablet (768px) và desktop (1280px+).
- [ ] Có animation mượt (`@keyframes`, `transition`, `IntersectionObserver`, micro-interactions) và hỗ trợ `prefers-reduced-motion`.
- [ ] Bản đồ Leaflet + OpenStreetMap hiển thị đúng tuyến, có nhãn **"Dữ liệu mẫu"** khi `is_verified === false`.
- [ ] Không có lỗi console khi kiểm thử bằng `browser` subagent.
