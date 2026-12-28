# Hợp đồng API – HUTECH BusMate (Phiên bản v1)

- **Phiên bản hợp đồng:** `v1`
- **Ngày công bố:** Giai đoạn 2
- **Người công bố:** Hoàng Phúc – Backend & Database Engineer
- **Quy tắc thay đổi:** Sau khi công bố, **mọi thay đổi** về endpoint, tên trường JSON, tham số RPC hoặc mã lỗi bắt buộc phải được **Minh Quân (Tech Lead)** phê duyệt và nâng phiên bản (`v2`, `v1.1`, ...).
- **Áp dụng cho:** Android (Java – Retrofit/OkHttp) và Web (JavaScript – `fetch`).

---

## 1. Cấu hình Chung & Headers Bắt buộc

- **Base URL:** `https://YOUR_PROJECT_REF.supabase.co`
- **Múi giờ chuẩn:** `Asia/Ho_Chi_Minh` (UTC+7)
- **Bảo mật client:** Chỉ sử dụng `YOUR_SUPABASE_ANON_KEY`. **Tuyệt đối không** đưa `service_role` key vào client.

Mọi request REST (`/rest/v1/*`) và RPC (`/rest/v1/rpc/*`) sau khi đăng nhập phải đính kèm đầy đủ 2 header xác thực:

| Header | Giá trị | Bắt buộc |
| :--- | :--- | :---: |
| `apikey` | `YOUR_SUPABASE_ANON_KEY` | Có |
| `Authorization` | `Bearer YOUR_ACCESS_TOKEN` | Có (cho mọi bảng & RPC trong v1) |
| `Content-Type` | `application/json` | Khi có body (`POST`/`PATCH`) |
| `Prefer` | `return=representation` | Khuyến nghị khi `POST`/`PATCH` để nhận lại bản ghi vừa lưu |

---

## 2. Xác thực – Supabase Auth (`/auth/v1`)

### 2.1. Đăng ký tài khoản (`POST /auth/v1/signup`)
Khi tạo tài khoản mới thành công trong `auth.users`, trigger `on_auth_user_created` tự động tạo bản ghi tương ứng trong `public.profiles` với `buffer_minutes = 10`.

```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/auth/v1/signup" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "student@hutech.edu.vn",
    "password": "StrongPassword123!",
    "data": {
      "full_name": "Nguyen Van A"
    }
  }'
```

### 2.2. Đăng nhập (`POST /auth/v1/token?grant_type=password`)
Trả về `access_token`, `refresh_token`, `expires_in`, `token_type` (`"bearer"`) và `user.id`.

```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/auth/v1/token?grant_type=password" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "student@hutech.edu.vn",
    "password": "StrongPassword123!"
  }'
```

### 2.3. Làm mới Access Token (`POST /auth/v1/token?grant_type=refresh_token`)

```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/auth/v1/token?grant_type=refresh_token" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "refresh_token": "YOUR_REFRESH_TOKEN"
  }'
```

### 2.4. Đăng xuất (`POST /auth/v1/logout`)

```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/auth/v1/logout" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

---

## 3. REST API các Bảng (`/rest/v1`)

Tất cả các bảng đều bật **Row Level Security (RLS)**. Với vai trò `authenticated`:
- Các bảng danh mục (`campuses`, `bus_routes`, `bus_stops`): **chỉ được đọc (`GET`)**, mọi lệnh ghi sẽ bị từ chối (`403 / 42501`).
- Các bảng cá nhân (`profiles`, `class_schedule`, `saved_places`, `favorite_routes`): chỉ đọc/ghi được các dòng có `user_id = auth.uid()` (hoặc `id = auth.uid()` với `profiles`).

| Bảng | Đường dẫn | Quyền client (`authenticated`) | Tham số lọc / sắp xếp thường dùng |
| :--- | :--- | :--- | :--- |
| `profiles` | `/rest/v1/profiles` | `GET`, `PATCH` (và `POST`/`DELETE` dòng của mình) | `?id=eq.<USER_ID>&select=*` |
| `campuses` | `/rest/v1/campuses` | `GET` (chỉ đọc) | `?select=*&order=code.asc` |
| `bus_routes` | `/rest/v1/bus_routes` | `GET` (chỉ đọc) | `?select=*&order=route_code.asc` |
| `bus_stops` | `/rest/v1/bus_stops` | `GET` (chỉ đọc) | `?route_id=eq.<ROUTE_ID>&order=stop_order.asc` |
| `class_schedule` | `/rest/v1/class_schedule` | `GET`, `POST`, `PATCH`, `DELETE` | `?day_of_week=eq.1&select=*,campuses(id,code,name,address,lat,lng,is_verified)&order=start_time.asc` |
| `saved_places` | `/rest/v1/saved_places` | `GET`, `POST`, `PATCH`, `DELETE` | `?select=*&order=is_default.desc,created_at.desc` |
| `favorite_routes` | `/rest/v1/favorite_routes` | `GET`, `POST`, `DELETE` | `?select=*,bus_routes(*)&order=created_at.desc` |

### Ví dụ `curl` thao tác REST

**1. Đọc danh sách cơ sở HUTECH (`campuses`):**
```bash
curl -X GET "https://YOUR_PROJECT_REF.supabase.co/rest/v1/campuses?select=*&order=code.asc" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**2. Cập nhật thời gian đệm cá nhân (`profiles.buffer_minutes`, hợp lệ `5–20`):**
```bash
curl -X PATCH "https://YOUR_PROJECT_REF.supabase.co/rest/v1/profiles?id=eq.YOUR_USER_ID" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "full_name": "Nguyen Van A",
    "buffer_minutes": 15,
    "dark_mode": true
  }'
```

**3. Lưu nơi ở mặc định (`saved_places` – mỗi user tối đa 1 dòng `is_default = true`):**
```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/rest/v1/saved_places" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "user_id": "YOUR_USER_ID",
    "label": "Nha tro Binh Thanh",
    "address": "Gan 475A Dien Bien Phu, Binh Thanh",
    "lat": 10.8017,
    "lng": 106.7145,
    "is_default": true
  }'
```

**4. Thêm buổi học vào thời khóa biểu (`class_schedule`):**
```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/rest/v1/class_schedule" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "user_id": "YOUR_USER_ID",
    "subject_name": "Lap trinh di dong",
    "day_of_week": 1,
    "start_time": "08:30:00",
    "end_time": "10:30:00",
    "campus_id": "YOUR_CAMPUS_UUID",
    "room": "E1-04.01"
  }'
```

**5. Đọc thời khóa biểu theo thứ kèm thông tin cơ sở:**
```bash
curl -X GET "https://YOUR_PROJECT_REF.supabase.co/rest/v1/class_schedule?day_of_week=eq.1&select=*,campuses(id,code,name,is_verified)&order=start_time.asc" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**6. Lưu tuyến xe buýt yêu thích (`favorite_routes`):**
```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/rest/v1/favorite_routes" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "user_id": "YOUR_USER_ID",
    "route_id": "YOUR_ROUTE_UUID"
  }'
```

---

## 4. RPC `recommend_routes`

- **Endpoint:** `POST /rest/v1/rpc/recommend_routes`
- **Quyền thực thi:** Chỉ `authenticated` (`SECURITY INVOKER`, danh tính lấy từ `auth.uid()`, **không** truyền `user_id`).
- **Giới hạn phạm vi MVP (v1):** Chỉ xét **tuyến xe buýt đi thẳng (1 chặng)** không chuyển tuyến, trong bán kính đi bộ tối đa **800 m** ở điểm xuất phát và **800 m** ở cơ sở đích.

**Cách BusMate Web tính thêm hành trình đổi xe**

Sau khi nhận kết quả v1, `web/js/transfers.js` tìm thêm hành trình đổi xe một lần nếu chưa có tuyến thẳng hoặc tuyến thẳng có nguy cơ trễ khi chuyển cơ sở. Web đọc danh mục `bus_routes` và `bus_stops` từ cùng nguồn dữ liệu với lịch học. Với XAMPP, cần cập nhật cả `web/api/index.php` để có `GET ?action=bus_stops` cho người dùng đã đăng nhập.

Hai chặng phải đi đúng thứ tự trạm trên hai tuyến khác nhau. Khoảng cách theo đường chim bay tối đa là 800 m ở mỗi đầu và 400 m giữa hai trạm đổi xe. Web tính ngược từ giờ học, cộng đệm một lần, ước tính thời gian chờ mỗi tuyến bằng nửa giãn cách chuyến làm tròn lên và kiểm tra giờ lên cả hai xe. Đây là dự tính theo danh mục trạm, chưa phản ánh tắc đường hoặc đường đi bộ bị ngăn cách.

Kết quả trên web giữ `mode = bus`. Khi đổi xe, `legs` chứa hai chặng với mã tuyến, trạm và giờ lên xuống riêng. `transfer` chứa `distance_meters` và `walk_minutes`. Chức năng yêu thích dùng `legs[i].route_id` của từng tuyến. Nếu không tải được danh mục, web giữ các tuyến đã có và báo `transfer_unavailable`. Phản hồi trực tiếp từ RPC v1 vẫn theo mô tả bên dưới.

### 4.1. Request Body

| Tham số | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `p_day_of_week` | `integer` | Có | Thứ trong tuần theo chuẩn ISO (`1` = Thứ 2, ..., `7` = Chủ nhật). |
| `p_buffer_minutes` | `integer \| null` | Không | Thời gian đệm tùy chọn (phút). Nếu bỏ qua hoặc `null`, dùng `profiles.buffer_minutes` (mặc định `10`). Giá trị luôn được kẹp trong `[5, 20]`. |

```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/rest/v1/rpc/recommend_routes" \
  -H "apikey: YOUR_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "p_day_of_week": 2,
    "p_buffer_minutes": 10
  }'
```

### 4.2. Response JSON Đầy đủ (Ví dụ thực tế)

```json
{
  "day_of_week": 2,
  "timezone": "Asia/Ho_Chi_Minh",
  "effective_buffer_minutes": 10,
  "has_default_home": true,
  "direct_routes_only": true,
  "sessions": [
    {
      "schedule_id": "a1b2c3d4-0001-4000-8000-000000000001",
      "subject_name": "Co so du lieu",
      "start_time": "08:30:00",
      "end_time": "10:30:00",
      "room": "A-03.05",
      "origin": {
        "type": "home",
        "label": "Nha tro Binh Thanh",
        "lat": 10.8017,
        "lng": 106.7145,
        "is_verified": true
      },
      "destination_campus": {
        "id": "c1000000-0000-4000-8000-000000000004",
        "code": "THUDUC_E",
        "name": "Thu Duc Campus (Khu E)",
        "address": "Phân khu Đào tạo E1, Khu Công nghệ cao, TP. Thủ Đức, TP.HCM",
        "lat": 10.85557,
        "lng": 106.78511,
        "is_verified": false
      },
      "same_campus": false,
      "best_option": {
        "mode": "bus",
        "route_id": "r1000000-0000-4000-8000-000000000001",
        "route_code": "MAU-01",
        "route_name": "Tuyến mẫu 01: Điện Biên Phủ - Ung Văn Khiêm - Xa lộ Hà Nội - KCNC Thủ Đức",
        "source_note": "Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)",
        "board_stop": {
          "id": "s1000000-0000-4000-8000-000000000003",
          "stop_order": 3,
          "name": "Trạm mẫu Cổng chính 475A Điện Biên Phủ",
          "lat": 10.8018,
          "lng": 106.7146,
          "distance_meters": 15.6,
          "is_verified": false
        },
        "alight_stop": {
          "id": "s1000000-0000-4000-8000-000000000007",
          "stop_order": 7,
          "name": "Trạm mẫu Phân khu E1 - KCNC Thủ Đức",
          "lat": 10.8554,
          "lng": 106.7853,
          "distance_meters": 28.1,
          "is_verified": false
        },
        "walk_to_stop_minutes": 1,
        "wait_minutes": 5,
        "in_vehicle_minutes": 48,
        "walk_to_campus_minutes": 1,
        "buffer_minutes": 10,
        "total_walk_minutes": 2,
        "total_minutes": 65,
        "is_sample_data": true
      },
      "backup_options": [
        {
          "mode": "bus",
          "route_id": "r1000000-0000-4000-8000-000000000003",
          "route_code": "MAU-03",
          "route_name": "Tuyến mẫu 03: Bến xe cũ Bình Thạnh - Ung Văn Khiêm - Thảo Điền - KCNC Thủ Đức",
          "source_note": "Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)",
          "board_stop": {
            "id": "s3000000-0000-4000-8000-000000000003",
            "stop_order": 3,
            "name": "Trạm mẫu Điện Biên Phủ - Cầu Văn Thánh",
            "lat": 10.8016,
            "lng": 106.7155,
            "distance_meters": 109.8,
            "is_verified": false
          },
          "alight_stop": {
            "id": "s3000000-0000-4000-8000-000000000006",
            "stop_order": 6,
            "name": "Trạm mẫu Cổng chính KCNC (Gần Khu E)",
            "lat": 10.8549,
            "lng": 106.786,
            "distance_meters": 122.6,
            "is_verified": false
          },
          "walk_to_stop_minutes": 2,
          "wait_minutes": 9,
          "in_vehicle_minutes": 47,
          "walk_to_campus_minutes": 3,
          "buffer_minutes": 10,
          "total_walk_minutes": 5,
          "total_minutes": 71,
          "is_sample_data": true
        }
      ],
      "latest_departure_time": "07:25:00",
      "late_risk_warning": false,
      "gap_minutes": null,
      "required_minutes": 65,
      "reason": null
    },
    {
      "schedule_id": "a1b2c3d4-0002-4000-8000-000000000002",
      "subject_name": "Thuc hanh IoT",
      "start_time": "10:45:00",
      "end_time": "12:15:00",
      "room": "A-02.04",
      "origin": {
        "type": "previous_campus",
        "label": "Thu Duc Campus (Khu E)",
        "lat": 10.85557,
        "lng": 106.78511,
        "is_verified": false
      },
      "destination_campus": {
        "id": "c1000000-0000-4000-8000-000000000001",
        "code": "SAIGON",
        "name": "Saigon Campus (Trụ sở chính - Khu A, B)",
        "address": "475A Điện Biên Phủ, Phường Thạnh Mỹ Tây, Quận Bình Thạnh, TP.HCM",
        "lat": 10.801727,
        "lng": 106.714498,
        "is_verified": false
      },
      "same_campus": false,
      "best_option": {
        "mode": "bus",
        "route_id": "r4000000-0000-4000-8000-000000000004",
        "route_code": "MAU-04",
        "route_name": "Tuyến mẫu 04: KCNC Thủ Đức (Khu R, E) - Xa lộ Hà Nội - Ung Văn Khiêm - Điện Biên Phủ",
        "source_note": "Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)",
        "board_stop": {
          "id": "s4000000-0000-4000-8000-000000000002",
          "stop_order": 2,
          "name": "Trạm mẫu Phân khu E1 KCNC (Chiều về)",
          "lat": 10.8555,
          "lng": 106.7852,
          "distance_meters": 12.6,
          "is_verified": false
        },
        "alight_stop": {
          "id": "s4000000-0000-4000-8000-000000000006",
          "stop_order": 6,
          "name": "Trạm mẫu 475A Điện Biên Phủ (Chiều về)",
          "lat": 10.80175,
          "lng": 106.71455,
          "distance_meters": 6.2,
          "is_verified": false
        },
        "walk_to_stop_minutes": 1,
        "wait_minutes": 5,
        "in_vehicle_minutes": 48,
        "walk_to_campus_minutes": 1,
        "buffer_minutes": 10,
        "total_walk_minutes": 2,
        "total_minutes": 65,
        "is_sample_data": true
      },
      "backup_options": [],
      "latest_departure_time": "09:40:00",
      "late_risk_warning": true,
      "gap_minutes": 15,
      "required_minutes": 65,
      "reason": null
    }
  ]
}
```

### 4.3. Ý nghĩa từng trường trong Response

| Trường | Kiểu | Ý nghĩa |
| :--- | :--- | :--- |
| `day_of_week` | `integer` | Thứ trong tuần (`1–7`) được truy vấn. |
| `timezone` | `string` | Luôn là `"Asia/Ho_Chi_Minh"`. |
| `effective_buffer_minutes` | `integer` | Thời gian đệm thực tế đã dùng sau khi giải quyết fallback và kẹp `[5, 20]`. |
| `has_default_home` | `boolean` | `true` nếu người dùng đã cấu hình 1 điểm `saved_places` có `is_default = true`. |
| `direct_routes_only` | `boolean` | `true` trong v1 (chỉ đề xuất tuyến đi thẳng, chưa chuyển tuyến). |
| `sessions[]` | `array` | Danh sách buổi học trong ngày, sắp xếp theo `start_time ASC`. |
| `sessions[].origin` | `object \| null` | Điểm xuất phát (`type`: `"home"` hoặc `"previous_campus"`). Bằng `null` khi `reason = "no_default_home"`. |
| `sessions[].destination_campus` | `object` | Thông tin cơ sở đích (có `is_verified`). |
| `sessions[].same_campus` | `boolean` | `true` nếu cùng cơ sở với buổi liền trước → chỉ đi bộ (`mode = "walk_only"`), không bắt xe buýt. |
| `sessions[].best_option` | `object \| null` | Phương án tối ưu nhất (tổng thời gian nhỏ nhất, hòa thì ưu tiên `total_walk_minutes` nhỏ hơn). Bằng `null` nếu không tìm được tuyến. |
| `sessions[].backup_options` | `array` | Tối đa `2` phương án dự phòng từ các tuyến khác nhau, xếp cùng tiêu chí. |
| `option.mode` | `string` | `"bus"` hoặc `"walk_only"` (khi `same_campus = true`). |
| `option.board_stop` / `alight_stop` | `object \| null` | Trạm lên/xuống kèm `stop_order`, `lat`, `lng`, `distance_meters` và `is_verified`. |
| `option.walk_to_stop_minutes`, `wait_minutes`, `in_vehicle_minutes`, `walk_to_campus_minutes`, `buffer_minutes` | `integer` | Các thành phần thời gian (phút). `total_minutes` = tổng 5 thành phần. |
| `option.is_sample_data` | `boolean` | `true` nếu bất kỳ trạm lên, trạm xuống hoặc cơ sở liên quan có `is_verified = false`. UI **phải** hiển thị nhãn `"Dữ liệu mẫu"`. |
| `sessions[].latest_departure_time` | `string \| null` | Giờ xuất phát muộn nhất (`HH:mm:ss`) = `start_time - total_minutes`. Bằng `null` nếu không có phương án hoặc âm trước `00:00:00`. |
| `sessions[].late_risk_warning` | `boolean` | `true` khi chuyển giữa **2 cơ sở khác nhau** mà `gap_minutes < required_minutes` (hoặc không có tuyến đi thẳng). |
| `sessions[].gap_minutes` | `integer \| null` | Khoảng nghỉ giữa buổi hiện tại và buổi trước (phút). Bằng `null` với buổi đầu ngày. |
| `sessions[].required_minutes` | `integer \| null` | Tổng thời gian cần thiết theo `best_option` (phút). |
| `sessions[].reason` | `string \| null` | Lý do không có tuyến (không ném lỗi HTTP): `"no_default_home"`, `"no_route_found"`, `"outside_operating_hours"`, hoặc `null` nếu có phương án. |

---

## 5. Mã lỗi Chuẩn & Trạng thái Không tìm thấy Tuyến

### 5.1. Trạng thái nghiệp vụ trong `sessions[].reason` (HTTP `200 OK`)
| Giá trị `reason` | Ý nghĩa | Gợi ý hiển thị UI |
| :--- | :--- | :--- |
| `null` | Có phương án di chuyển hợp lệ | Hiển thị lộ trình & giờ xuất phát muộn nhất. |
| `no_default_home` | Buổi đầu ngày nhưng user chưa đặt nơi ở mặc định | Nhắc người dùng chọn/lưu nhà mặc định trong mục Nơi ở. |
| `no_route_found` | Không có tuyến đi thẳng nào có trạm trong bán kính 800 m ở cả hai đầu | Thông báo chưa có tuyến đi thẳng mẫu trong bán kính 800 m. |
| `outside_operating_hours` | Có trạm gần trong 800 m nhưng giờ lên xe dự kiến nằm ngoài `first_trip_time..last_trip_time` | Thông báo buổi học nằm ngoài khung giờ hoạt động của tuyến mẫu. |

### 5.2. Mã lỗi HTTP / PostgreSQL
| HTTP Status | PostgreSQL Code | Nguyên nhân | Cách xử lý phía Client |
| :---: | :---: | :--- | :--- |
| `401` | — | Thiếu hoặc hết hạn `Authorization: Bearer` JWT | Gọi refresh token hoặc điều hướng về màn hình đăng nhập. |
| `403` / `401` | `42501` | Vi phạm RLS / quyền role (ví dụ: ghi vào `campuses`, `anon` gọi RPC) | Không gửi lệnh ghi vào bảng danh mục; kiểm tra lại token đăng nhập. |
| `400` | `22023` | `p_day_of_week` không nằm trong `1..7` | Kiểm tra lại giá trị thứ trước khi gọi RPC. |
| `400` | `23514` | Vi phạm ràng buộc `CHECK` (`buffer_minutes` ngoài `5–20`, `start_time >= end_time`, `lat/lng` sai miền) | Hiển thị lỗi xác thực trực tiếp trên form nhập liệu. |
| `409` | `23505` | Trùng khóa duy nhất (`favorite_routes` đã tồn tại hoặc user đã có `saved_places` `is_default = true`) | Khi đổi nhà mặc định, bỏ `is_default = false` dòng cũ trước hoặc cập nhật dòng hiện tại. |

---

## 6. Lưu ý Kiểu Dữ liệu Giờ / Ngày cho Client Java (Android) & JavaScript (Web)

1. **Quy ước `day_of_week` (ISO 1–7):**
   - `1` = Thứ 2, `2` = Thứ 3, `3` = Thứ 4, `4` = Thứ 5, `5` = Thứ 6, `6` = Thứ 7, `7` = Chủ nhật.
   - **JavaScript (`Date.prototype.getDay()`):** JS trả `0` cho Chủ nhật và `1..6` cho Thứ 2..Thứ 7 → quy đổi bằng:
     ```js
     const jsDay = new Date().getDay();
     const isoDay = jsDay === 0 ? 7 : jsDay;
     ```
   - **Java (Android):** Dùng `java.time.LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).getDayOfWeek().getValue()` (trả trực tiếp `1..7`, bật `coreLibraryDesugaring` nếu `minSdk < 26`). Nếu dùng `Calendar.DAY_OF_WEEK` (`SUNDAY = 1`, `MONDAY = 2`, ..., `SATURDAY = 7`), cần ánh xạ `((calDay + 5) % 7) + 1`.
2. **Kiểu `TIME` (`start_time`, `end_time`, `first_trip_time`, `last_trip_time`, `latest_departure_time`):**
   - Backend trả về chuỗi `"HH:mm:ss"` (ví dụ `"07:25:00"`), không gắn múi giờ.
   - **JavaScript:** Không gọi `new Date("07:25:00")` (sẽ ra `Invalid Date`). Tách chuỗi `const [h, m] = timeStr.split(':').map(Number)` để hiển thị `HH:mm` hoặc tính số phút `h * 60 + m`.
   - **Java (Android):** Parse bằng `LocalTime.parse(timeStr)` hoặc hiển thị rút gọn `timeStr.substring(0, 5)` sau khi kiểm tra null/length. Khi lên lịch `WorkManager`, ghép `LocalDate` hiện tại (theo `Asia/Ho_Chi_Minh`) + `LocalTime` để tính độ trễ chính xác.
3. **Kiểu `TIMESTAMPTZ` (`created_at`, `updated_at`):**
   - Chuỗi ISO-8601 có offset (ví dụ `"2026-11-23T08:30:00+00:00"`). JS dùng `new Date(value)`; Java dùng `OffsetDateTime.parse(value)`.
4. **Kiểu `UUID`:** Luôn lưu dưới dạng `String` ở cả Java và JavaScript.
