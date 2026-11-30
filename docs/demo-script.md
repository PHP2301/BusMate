# Kịch bản Thuyết trình & Trình diễn Sản phẩm HUTECH BusMate (Demo Script)

> **Đơn vị phát triển:** NextGen Minds – Nhóm 1  
> **Thành viên & Phân vai:**  
> - **Lê Minh Quân:** PM / Tech Lead – Tổng quan kiến trúc & Điều phối  
> - **Nguyễn Hoàng Phúc:** Backend / Supabase Lead – Database, RLS & RPC `recommend_routes`  
> - **Trần Gia Bảo:** Web Developer – Giao diện HTML/CSS/JS, Leaflet & Quản lý trạng thái  
> - **Phạm Thảo Vy:** Web UI/UX & QA – Trải nghiệm người dùng, Nhập TKB CSV/JSON, Responsive & Kiểm thử  
>  
> **Nền tảng:** Web-Only Responsive (Tương thích Desktop, Tablet và Mobile)  
> **Thời lượng khuyến nghị:** 7 – 10 phút  

---

## 1. Mở đầu & Giới thiệu Mục tiêu (1 phút - Minh Quân)

- **Vấn đề thực tế:** Sinh viên Đại học Công nghệ TP.HCM (HUTECH) học tập trên **5 cơ sở** trải dài từ khu vực nội thành (Bình Thạnh: Cơ sở Saigon A-B, Điện Biên Phủ D, Ung Văn Khiêm U) đến ngoại thành (TP. Thủ Đức: Thu Duc Campus E, Hitech Park Campus R). Việc di chuyển bằng xe buýt giữa các cơ sở hoặc từ nhà trọ đến trường thường xuyên gặp khó khăn về tính toán giờ giấc, nguy cơ trễ học khi chuyển ca gấp giữa 2 cơ sở, và không biết đi tuyến nào tối ưu nhất.
- **Giải pháp:** **HUTECH BusMate** — Ứng dụng Web tra cứu tuyến xe buýt thông minh tích hợp thời khóa biểu sinh viên, tự động tính toán giờ xuất phát muộn nhất, cảnh báo nguy cơ trễ học và ước tính thời gian tiết kiệm mỗi tuần.
- **Tiêu chí kỹ thuật:**
  - Không bắt buộc cài app phức tạp; chạy trực tiếp trên mọi trình duyệt web (máy tính lẫn điện thoại di động).
  - Kiến trúc phân lớp an toàn: PostgreSQL trên Supabase với Row Level Security (RLS) và hàm RPC tối ưu lộ trình.
  - Hỗ trợ cả **Chế độ Trực tuyến (Live Supabase)** lẫn **Chế độ Demo (Offline Fixtures)** linh hoạt.

---

## 2. Kịch bản Trình diễn 6 Bước (6 - 7 phút)

### Bước 1: Thiết lập Điểm xuất phát / Nơi ở trên Bản đồ (Gia Bảo & Thảo Vy)
- **Thao tác:**
  1. Điều hướng đến trang **Nơi ở** (`#/places`).
  2. Bấm vào nút **"Chọn trên bản đồ"** hoặc gõ tìm kiếm địa chỉ nhà trọ (ví dụ: *Gần 475A Điện Biên Phủ, Bình Thạnh*).
  3. Bấm trực tiếp trên bản đồ Leaflet OpenStreetMap để ghim tọa độ.
  4. Đánh dấu tick **"Đặt làm điểm xuất phát mặc định"** và nhấn **Lưu địa điểm**.
- **Điểm nhấn giải thích:**
  - Hệ thống tự động gán tọa độ chính xác để làm mốc tính toán cự ly đi bộ đến trạm xe buýt gần nhất (bán kính tối đa 800m).
  - Bản đồ dùng Leaflet với OpenStreetMap hoàn toàn miễn phí, mượt mà và không phụ thuộc Google Maps API có phí.

### Bước 2: Nhập Thời khóa biểu từ File CSV / JSON (Thảo Vy)
- **Thao tác:**
  1. Điều hướng đến trang **Thời khóa biểu** (`#/schedule`).
  2. Bấm nút **"Nhập lịch học (CSV / JSON)"**.
  3. Thử tải lên file lỗi hoặc chọn file mẫu chuẩn: [lich-hoc-mau.csv](file:///c:/TKDA/web/samples/lich-hoc-mau.csv) hoặc [lich-hoc-mau.json](file:///c:/TKDA/web/samples/lich-hoc-mau.json).
  4. Xem bảng xem trước (Preview) hiển thị 5 môn học kèm mã phòng (`B-08.09`, `B-10.10`, `A-09.02/2`).
  5. Nhấn **Xác nhận lưu lịch học**; hệ thống hiển thị thông báo toast thành công.
  6. Thử bấm nhập lại cùng file một lần nữa: Nút "Xác nhận lưu" bị vô hiệu hóa kèm cảnh báo màu vàng *"5/5 buổi học đã trùng lặp trong lịch học hiện tại"*.
- **Điểm nhấn giải thích:**
  - Bộ parser xử lý chuẩn RFC 4180: hỗ trợ UTF-8 BOM, dấu phẩy trong ngoặc kép (ví dụ: tên môn học có dấu phẩy), và giải mã đúng quy tắc phòng học HUTECH (`B-08.09` = Tòa B, Tầng 8, Phòng 09).
  - Cơ chế Deduplication (chống trùng lặp) thông minh bảo vệ dữ liệu sinh viên không bị nhân đôi.

### Bước 3: Xem Đề xuất Lộ trình & Giờ Xuất phát Tối ưu (Minh Quân & Hoàng Phúc)
- **Thao tác:**
  1. Điều hướng đến trang **Đề xuất** (`#/dashboard`).
  2. Chọn tab **Thứ 3** (hoặc Thứ 7).
  3. Xem thẻ đề xuất lộ trình hiển thị nổi bật:
     - **Giờ xuất phát muộn nhất:** Hiển thị dạng chữ số lớn (JetBrains Mono) nổi bật (ví dụ: *07:25* cho tiết học bắt đầu lúc *08:00*).
     - **Tuyến buýt tối ưu:** Tuyến mẫu kèm thời gian dự kiến (thời gian đi bộ ra trạm, thời gian trên xe, thời gian từ trạm vào phòng học).
     - **Tuyến dự phòng:** Hiển thị 2 phương án thay thế trong trường hợp lỡ chuyến hoặc xe quá tải.
  4. Nhấn **"Xem chi tiết trạm & bản đồ"** để xem đường vẽ polyline từ trạm đón đến trạm trả trên bản đồ tương tác.
- **Điểm nhấn giải thích:**
  - Thuật toán xem xét cự ly đi bộ, tần suất chuyến (`headway_minutes`), thời gian di chuyển trung bình và thời gian đệm an toàn (`buffer_minutes`, mặc định 10 phút, điều chỉnh được trong Cài đặt từ 5 - 20 phút).
  - Phân loại rõ ràng các trường hợp: Đi xe buýt, Đi bộ giữa 2 phòng cùng cơ sở (Same Campus), hoặc Ngoài giờ phục vụ (Outside Operating Hours).

### Bước 4: Cảnh báo Nguy cơ Trễ học khi Chuyển cơ sở gấp (Hoàng Phúc)
- **Thao tác:**
  1. Trong trang Đề xuất, chọn kịch bản hoặc ngày học có 2 buổi liên tiếp ở 2 cơ sở cách xa nhau (ví dụ: ca sáng tại Cơ sở Saigon Bình Thạnh, ca chiều tại Khu E Công nghệ cao Thủ Đức nhưng khoảng cách giữa 2 ca chỉ có 20 phút).
  2. Quan sát thẻ cảnh báo màu vàng/đỏ nổi bật: **"Cảnh báo nguy cơ trễ học: Thời gian nghỉ giữa 2 ca (20 phút) ngắn hơn thời gian di chuyển tối thiểu (45 phút)!"**.
- **Điểm nhấn giải thích:**
  - Đây là tính năng độc quyền giải quyết đúng "nỗi đau" của sinh viên HUTECH khi đăng ký môn học khác cơ sở, giúp sinh viên chủ động xin phép giảng viên hoặc sắp xếp phương tiện di chuyển nhanh hơn.

### Bước 5: Thống kê Thời gian Tiết kiệm theo Tuần (Weekly Savings KPI) (Thảo Vy)
- **Thao tác:**
  1. Cuộn đến khối **"Ước tính thời gian tiết kiệm theo tuần"** ngay đầu trang Dashboard.
  2. Quan sát các chỉ số KPI:
     - Tổng thời gian ước tính tiết kiệm: Ví dụ **"35 phút / tuần"**.
     - Số buổi học được tối ưu: Ví dụ **"8 / 8 buổi học"**.
     - Ghi chú so sánh: *"So với phương án xe buýt dự phòng nhanh nhất tiếp theo"*.
- **Điểm nhấn giải thích:**
  - Giúp sinh viên định lượng được giá trị thực tế của việc lựa chọn đúng tuyến xe tối ưu thay vì đón xe ngẫu nhiên.

### Bước 6: Trải nghiệm Giao diện Responsive & Dark/Light Mode (Gia Bảo)
- **Thao tác:**
  1. Bấm vào nút icon **Mặt trăng / Mặt trời** trên thanh tiêu đề để chuyển đổi tức thì giữa chế độ sáng và chế độ tối (Dark Mode).
  2. Bật công cụ Inspect F12 chuyển sang kích thước màn hình điện thoại (ví dụ: iPhone 12/14/15 390x844px):
     - Menu máy tính thu gọn thành thanh điều hướng dưới đáy (Bottom Navigation Bar) chuẩn ứng dụng di động.
     - Không có thanh cuộn ngang (`dxScroll = 0`), các nút bấm đạt chuẩn kích thước ngón tay (tối thiểu 44x44px).

---

## 3. Tổng kết & Cam kết Minh bạch (1 phút - Minh Quân)

- **Tính minh bạch dữ liệu:**
  - Tất cả các tuyến xe buýt `MAU-01` .. `MAU-06` đều được gắn cờ `is_verified = false` và hiển thị rõ nhãn **"Dữ liệu mẫu"** trên giao diện, nhắc nhở sinh viên đối chiếu với nguồn dữ liệu chính thức từ Trung tâm Quản lý Giao thông công cộng TP.HCM (Buyttphcm / BusMap).
- **Giới hạn kỹ thuật:**
  - Nền tảng Web hiện tại hiển thị giờ xuất phát trực tiếp khi mở trang; không gửi thông báo đẩy (Web Push) khi sinh viên đã đóng hoàn toàn trình duyệt.
- **Sẵn sàng triển khai:**
  - Dự án đã sẵn sàng 100% trên GitHub (`https://github.com/PHP2301/BusMate`), kết nối Supabase Cloud và triển khai trên Vercel.

---

*(Tài liệu này được soạn thảo và đồng thuận bởi toàn bộ 4 thành viên nhóm NextGen Minds).*
