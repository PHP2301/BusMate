---
name: android-java-mvvm
description: Quy chuẩn và quy trình phát triển ứng dụng Android thuần Java (Material 3, MVVM, Retrofit/OkHttp, Room, WorkManager, osmdroid) kết nối Supabase cho dự án HUTECH BusMate.
---

# Skill: Android Java MVVM (HUTECH BusMate)

## 1. Mô tả
Skill hướng dẫn thiết kế, lập trình và bảo trì ứng dụng Android thuần **Java** (tuyệt đối không dùng Kotlin) theo kiến trúc **MVVM**, sử dụng **Material 3**, **Retrofit/OkHttp** để giao tiếp Supabase REST/RPC, **Room** để cache dữ liệu offline, **WorkManager** để nhắc giờ lên xe và **osmdroid (OpenStreetMap)** để hiển thị bản đồ lộ trình không cần API key.

## 2. Khi nào dùng
- Khi khởi tạo cấu trúc Gradle/module Android hoặc thêm màn hình, Activity, Fragment mới.
- Khi kết nối endpoint Supabase mới dựa theo hợp đồng `/docs/api.md`.
- Khi xây dựng tính năng cache offline bằng Room, thông báo bằng WorkManager, hoặc vẽ tuyến xe buýt bằng osmdroid.
- Khi review PR hoặc kiểm tra tiêu chuẩn code Android.

## 3. Quy trình từng bước
1. **Đối chiếu hợp đồng API:** Đọc `/docs/api.md` để đảm bảo model DTO, tên trường JSON và tham số RPC khớp tuyệt đối với Backend.
2. **Quản lý cấu hình & tên ứng dụng tập trung:**
   - Tên ứng dụng chỉ định nghĩa duy nhất tại `android/app/src/main/res/values/strings.xml` (`<string name="app_name">HUTECH BusMate</string>`).
   - Đọc `SUPABASE_URL` và `SUPABASE_ANON_KEY` từ `android/local.properties` qua `BuildConfig` trong `build.gradle`. Tuyệt đối không hard-code key trong source code và không đưa `service_role` vào app.
3. **Phân lớp kiến trúc MVVM rõ ràng:**
   - `data/remote/`: Retrofit service, OkHttp `AuthInterceptor` gắn header `apikey` và `Authorization: Bearer <access_token>`.
   - `data/local/`: Room `AppDatabase`, DAO, Entity để lưu cache lịch học, cơ sở và kết quả gợi ý tuyến khi mất mạng.
   - `data/repository/`: Kết hợp remote + local cache (offline-first fallback).
   - `ui/`: `ViewModel` (`LiveData` / `MediatorLiveData`), Activity/Fragment dùng `ViewBinding` và Material 3 components.
   - `worker/`: `BusReminderWorker` (WorkManager) tính `latest_departure_time` trừ đi thời gian nhắc trước để lên lịch thông báo chính xác.
4. **Tích hợp bản đồ osmdroid:**
   - Cấu hình `Configuration.getInstance().setUserAgentValue(BuildConfig.APPLICATION_ID)` trước khi inflate `MapView`.
   - Vẽ marker điểm xuất phát, trạm lên/xuống xe, cơ sở HUTECH và `Polyline` lộ trình.
   - Nếu `campus.is_verified == false` hoặc bất kỳ `bus_stop.is_verified == false`, bắt buộc hiển thị badge/banner **"Dữ liệu mẫu"** rõ ràng trên UI.
5. **Xử lý cấu hình thời gian đệm:**
   - Cho phép người dùng điều chỉnh `buffer_minutes` trong khoảng `5–20` phút (mặc định `10`), đồng bộ về `profiles.buffer_minutes` và truyền vào RPC `recommend_routes`.
6. **Kiểm tra & build:** Chạy unit test ViewModel/Repository và build debug APK không lỗi biên dịch.

## 4. Checklist
- [ ] 100% mã nguồn viết bằng **Java** (không có file `.kt` hay Kotlin plugin).
- [ ] Tên ứng dụng tham chiếu từ `@string/app_name`, không hard-code chuỗi tên app.
- [ ] Không chứa khóa bí mật hard-code; chỉ đọc `SUPABASE_URL` và `SUPABASE_ANON_KEY` từ `local.properties`.
- [ ] Mọi lời gọi mạng đều chạy bất đồng bộ (ExecutorService / Retrofit enqueue), không chặn UI thread.
- [ ] Room cache hoạt động khi offline; WorkManager lên lịch nhắc giờ không bị trùng lặp (`ExistingWorkPolicy.REPLACE`).
- [ ] Bản đồ dùng `osmdroid` (OpenStreetMap), có giải phóng vòng đời `onResume`/`onPause`.
- [ ] UI hiển thị rõ ghi chú **"Dữ liệu mẫu"** khi `is_verified = false`.
- [ ] Code, comment và tên biến viết bằng tiếng Anh; chuỗi hiển thị người dùng tiếng Việt đặt trong `strings.xml`.
