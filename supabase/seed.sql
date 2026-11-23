-- =============================================================================
-- HUTECH BusMate - Sample Seed Data
-- =============================================================================
-- DISCLAIMER:
--   All coordinates for campuses and bus stops below are approximate sample
--   values marked with is_verified = false.
--   All bus routes use fictional sample codes (MAU-01..MAU-06) and MUST NOT
--   be treated as official Ho Chi Minh City public transit routes.
--   Verify against official data from the Ho Chi Minh City Public Transport
--   Management Center before production deployment.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Five official HUTECH campuses (approximate coordinates, is_verified = false)
-- -----------------------------------------------------------------------------
INSERT INTO public.campuses (code, name, address, lat, lng, is_verified)
VALUES
    (
        'SAIGON',
        'Saigon Campus (Trụ sở chính - Khu A, B)',
        '475A Điện Biên Phủ, Phường Thạnh Mỹ Tây, Quận Bình Thạnh, TP.HCM',
        10.801727,
        106.714498,
        false
    ),
    (
        'DBP_D',
        'Cơ sở Điện Biên Phủ (Khu D)',
        '276 - 282 Điện Biên Phủ, Phường Gia Định, Quận Bình Thạnh, TP.HCM',
        10.801050,
        106.706850,
        false
    ),
    (
        'UVK',
        'Cơ sở Ung Văn Khiêm (Khu U)',
        '31/36 Ung Văn Khiêm, Phường Thạnh Mỹ Tây, Quận Bình Thạnh, TP.HCM',
        10.807550,
        106.718550,
        false
    ),
    (
        'THUDUC_E',
        'Thu Duc Campus (Khu E)',
        'Phân khu Đào tạo E1, Khu Công nghệ cao, TP. Thủ Đức, TP.HCM',
        10.855570,
        106.785110,
        false
    ),
    (
        'HITECH_R',
        'Hitech Park Campus (Khu R)',
        'Lô E2b-4, Đường D1, Khu Công nghệ cao, TP. Thủ Đức, TP.HCM',
        10.840950,
        106.809150,
        false
    )
ON CONFLICT (code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Sample bus routes (fictional codes MAU-01 .. MAU-06)
-- -----------------------------------------------------------------------------
INSERT INTO public.bus_routes (route_code, name, first_trip_time, last_trip_time, headway_minutes, source_note)
VALUES
    (
        'MAU-01',
        'Tuyến mẫu 01: Điện Biên Phủ - Ung Văn Khiêm - Xa lộ Hà Nội - KCNC Thủ Đức',
        TIME '05:30:00',
        TIME '21:00:00',
        10,
        'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'
    ),
    (
        'MAU-02',
        'Tuyến mẫu 02: Trung tâm Bình Thạnh - Điện Biên Phủ - Phạm Văn Đồng - KCNC Thủ Đức',
        TIME '05:45:00',
        TIME '20:30:00',
        14,
        'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'
    ),
    (
        'MAU-03',
        'Tuyến mẫu 03: Bến xe cũ Bình Thạnh - Ung Văn Khiêm - Thảo Điền - KCNC Thủ Đức',
        TIME '06:00:00',
        TIME '20:00:00',
        18,
        'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'
    ),
    (
        'MAU-04',
        'Tuyến mẫu 04: KCNC Thủ Đức (Khu R, E) - Xa lộ Hà Nội - Ung Văn Khiêm - Điện Biên Phủ',
        TIME '05:30:00',
        TIME '21:00:00',
        10,
        'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'
    ),
    (
        'MAU-05',
        'Tuyến mẫu 05: Nội khu Bình Thạnh (Điện Biên Phủ - Hàng Xanh - Ung Văn Khiêm)',
        TIME '06:00:00',
        TIME '21:30:00',
        12,
        'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'
    ),
    (
        'MAU-06',
        'Tuyến mẫu 06: KCNC Thủ Đức (Khu R, E) - Bình Triệu - Ung Văn Khiêm - Điện Biên Phủ',
        TIME '06:00:00',
        TIME '20:30:00',
        16,
        'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'
    )
ON CONFLICT (route_code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Sample ordered bus stops (all marked is_verified = false)
-- -----------------------------------------------------------------------------

-- Stops for MAU-01 (Binh Thanh -> Thu Duc Hi-Tech Park via Hanoi Highway)
INSERT INTO public.bus_stops (route_id, stop_order, name, lat, lng, is_verified)
SELECT r.id, s.stop_order, s.name, s.lat, s.lng, false
FROM public.bus_routes r
CROSS JOIN (
    VALUES
        (1, 'Trạm mẫu 276 Điện Biên Phủ (Khu D)',              10.801100, 106.707100),
        (2, 'Trạm mẫu Ngã tư Hàng Xanh',                       10.801200, 106.711300),
        (3, 'Trạm mẫu Cổng chính 475A Điện Biên Phủ',          10.801800, 106.714600),
        (4, 'Trạm mẫu Ung Văn Khiêm (Khu U)',                  10.807400, 106.718400),
        (5, 'Trạm mẫu Cầu Sài Gòn',                            10.800500, 106.727500),
        (6, 'Trạm mẫu Ngã tư Thủ Đức',                         10.848500, 106.771500),
        (7, 'Trạm mẫu Phân khu E1 - KCNC Thủ Đức',             10.855400, 106.785300),
        (8, 'Trạm mẫu Đường D1 - Viện Công nghệ cao (Khu R)',  10.841100, 106.808900)
) AS s(stop_order, name, lat, lng)
WHERE r.route_code = 'MAU-01'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Stops for MAU-02 (District 1 / Binh Thanh -> Thu Duc Hi-Tech Park via Pham Van Dong)
INSERT INTO public.bus_stops (route_id, stop_order, name, lat, lng, is_verified)
SELECT r.id, s.stop_order, s.name, s.lat, s.lng, false
FROM public.bus_routes r
CROSS JOIN (
    VALUES
        (1, 'Trạm mẫu Công viên Lê Văn Tám',                   10.788500, 106.693200),
        (2, 'Trạm mẫu Điện Biên Phủ 282 (Khu D)',              10.801200, 106.706900),
        (3, 'Trạm mẫu Hàng Xanh - 475A Điện Biên Phủ',         10.801900, 106.714900),
        (4, 'Trạm mẫu Ngã ba Ung Văn Khiêm',                   10.807900, 106.718900),
        (5, 'Trạm mẫu Cầu Bình Triệu',                         10.825500, 106.716500),
        (6, 'Trạm mẫu Linh Trung - Thủ Đức',                   10.865000, 106.768000),
        (7, 'Trạm mẫu Cổng Khu E - KCNC',                      10.855800, 106.784800),
        (8, 'Trạm mẫu Lô E2b-4 - Khu R',                       10.840700, 106.809400)
) AS s(stop_order, name, lat, lng)
WHERE r.route_code = 'MAU-02'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Stops for MAU-03 (Old Mien Dong Bus Station -> UVK -> DBP -> Thao Dien -> KCNC)
INSERT INTO public.bus_stops (route_id, stop_order, name, lat, lng, is_verified)
SELECT r.id, s.stop_order, s.name, s.lat, s.lng, false
FROM public.bus_routes r
CROSS JOIN (
    VALUES
        (1, 'Trạm mẫu Đinh Bộ Lĩnh - Bến xe cũ',               10.814200, 106.710800),
        (2, 'Trạm mẫu Ung Văn Khiêm - Nguyễn Gia Trí',         10.807200, 106.718100),
        (3, 'Trạm mẫu Điện Biên Phủ - Cầu Văn Thánh',          10.801600, 106.715500),
        (4, 'Trạm mẫu Song Hành Thảo Điền',                    10.803500, 106.738500),
        (5, 'Trạm mẫu Rạch Chiếc',                             10.816500, 106.759500),
        (6, 'Trạm mẫu Cổng chính KCNC (Gần Khu E)',            10.854900, 106.786000),
        (7, 'Trạm mẫu Trục D1 - KCNC (Gần Khu R)',             10.841400, 106.808500)
) AS s(stop_order, name, lat, lng)
WHERE r.route_code = 'MAU-03'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Stops for MAU-04 (Return direction: Khu R -> Khu E -> Hanoi Highway -> UVK -> SAIGON -> DBP_D)
INSERT INTO public.bus_stops (route_id, stop_order, name, lat, lng, is_verified)
SELECT r.id, s.stop_order, s.name, s.lat, s.lng, false
FROM public.bus_routes r
CROSS JOIN (
    VALUES
        (1, 'Trạm mẫu Viện Công nghệ cao Khu R (Chiều về)',    10.841000, 106.809000),
        (2, 'Trạm mẫu Phân khu E1 KCNC (Chiều về)',            10.855500, 106.785200),
        (3, 'Trạm mẫu Ngã tư Thủ Đức (Chiều về)',              10.848200, 106.771200),
        (4, 'Trạm mẫu Cầu Sài Gòn (Chiều về)',                 10.800700, 106.727100),
        (5, 'Trạm mẫu Ung Văn Khiêm - Khu U (Chiều về)',       10.807600, 106.718600),
        (6, 'Trạm mẫu 475A Điện Biên Phủ (Chiều về)',          10.801750, 106.714550),
        (7, 'Trạm mẫu 276 Điện Biên Phủ - Khu D (Chiều về)',   10.801000, 106.706900)
) AS s(stop_order, name, lat, lng)
WHERE r.route_code = 'MAU-04'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Stops for MAU-05 (Intra-Binh Thanh shuttle: Dinh Tien Hoang -> DBP_D -> SAIGON -> UVK)
INSERT INTO public.bus_stops (route_id, stop_order, name, lat, lng, is_verified)
SELECT r.id, s.stop_order, s.name, s.lat, s.lng, false
FROM public.bus_routes r
CROSS JOIN (
    VALUES
        (1, 'Trạm mẫu Ngã tư Đinh Tiên Hoàng',                 10.793200, 106.698500),
        (2, 'Trạm mẫu Khu D - 282 Điện Biên Phủ',              10.801020, 106.707050),
        (3, 'Trạm mẫu Saigon Campus - 475A Điện Biên Phủ',     10.801680, 106.714350),
        (4, 'Trạm mẫu Ung Văn Khiêm - Khu U',                  10.807480, 106.718650),
        (5, 'Trạm mẫu Nguyễn Gia Trí (D2)',                    10.805100, 106.716200)
) AS s(stop_order, name, lat, lng)
WHERE r.route_code = 'MAU-05'
ON CONFLICT (route_id, stop_order) DO NOTHING;

-- Stops for MAU-06 (Return direction via Binh Trieu: Khu R -> Khu E -> Binh Trieu -> UVK -> SAIGON -> DBP_D)
INSERT INTO public.bus_stops (route_id, stop_order, name, lat, lng, is_verified)
SELECT r.id, s.stop_order, s.name, s.lat, s.lng, false
FROM public.bus_routes r
CROSS JOIN (
    VALUES
        (1, 'Trạm mẫu Lô E2b-4 Khu R (Tuyến mẫu 06)',          10.840800, 106.809250),
        (2, 'Trạm mẫu Cổng Khu E (Tuyến mẫu 06)',              10.855650, 106.784950),
        (3, 'Trạm mẫu Cầu Bình Triệu (Tuyến mẫu 06)',          10.825300, 106.716300),
        (4, 'Trạm mẫu Ung Văn Khiêm (Tuyến mẫu 06)',           10.807700, 106.718350),
        (5, 'Trạm mẫu Điện Biên Phủ 475A (Tuyến mẫu 06)',      10.801850, 106.714750),
        (6, 'Trạm mẫu Điện Biên Phủ 276 (Tuyến mẫu 06)',       10.801150, 106.706750)
) AS s(stop_order, name, lat, lng)
WHERE r.route_code = 'MAU-06'
ON CONFLICT (route_id, stop_order) DO NOTHING;
