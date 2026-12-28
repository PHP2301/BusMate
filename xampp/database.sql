-- =============================================================================
-- HUTECH BusMate - XAMPP MySQL / MariaDB Schema & Seed Data
-- Database: hutech_busmate
-- =============================================================================

CREATE DATABASE IF NOT EXISTS `hutech_busmate`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `hutech_busmate`;

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `users` (
  `id` CHAR(36) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` VARCHAR(20) NOT NULL DEFAULT 'student',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `profiles` (
  `id` CHAR(36) NOT NULL,
  `full_name` VARCHAR(255) NOT NULL DEFAULT '',
  `phone` VARCHAR(30) NOT NULL DEFAULT '',
  `student_code` VARCHAR(50) NOT NULL DEFAULT '',
  `role` VARCHAR(20) NOT NULL DEFAULT 'student',
  `buffer_minutes` INT NOT NULL DEFAULT 10,
  `dark_mode` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_profiles_user` FOREIGN KEY (`id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `campuses` (
  `id` CHAR(36) NOT NULL,
  `code` VARCHAR(32) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `address` VARCHAR(500) NOT NULL,
  `lat` DOUBLE NOT NULL,
  `lng` DOUBLE NOT NULL,
  `is_verified` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_campuses_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bus_routes` (
  `id` CHAR(36) NOT NULL,
  `route_code` VARCHAR(32) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `first_trip_time` TIME NOT NULL,
  `last_trip_time` TIME NOT NULL,
  `headway_minutes` INT NOT NULL,
  `source_note` VARCHAR(500) NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bus_routes_code` (`route_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bus_stops` (
  `id` CHAR(36) NOT NULL,
  `route_id` CHAR(36) NOT NULL,
  `stop_order` INT NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `lat` DOUBLE NOT NULL,
  `lng` DOUBLE NOT NULL,
  `is_verified` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bus_stops_route_order` (`route_id`, `stop_order`),
  CONSTRAINT `fk_bus_stops_route` FOREIGN KEY (`route_id`) REFERENCES `bus_routes`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saved_places` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `label` VARCHAR(255) NOT NULL,
  `address` VARCHAR(500) NOT NULL DEFAULT '',
  `lat` DOUBLE NOT NULL,
  `lng` DOUBLE NOT NULL,
  `is_default` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_saved_places_user` (`user_id`),
  CONSTRAINT `fk_saved_places_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `class_schedule` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `subject_name` VARCHAR(255) NOT NULL,
  `day_of_week` TINYINT NOT NULL,
  `start_time` TIME NOT NULL,
  `end_time` TIME NOT NULL,
  `campus_id` CHAR(36) NOT NULL,
  `room` VARCHAR(100) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_class_schedule_user_day` (`user_id`, `day_of_week`),
  CONSTRAINT `fk_class_schedule_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_class_schedule_campus` FOREIGN KEY (`campus_id`) REFERENCES `campuses`(`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `favorite_routes` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `route_id` CHAR(36) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_favorite_user_route` (`user_id`, `route_id`),
  CONSTRAINT `fk_favorite_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_favorite_route` FOREIGN KEY (`route_id`) REFERENCES `bus_routes`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2. Seed: 5 HUTECH Campuses (matching supabase/seed.sql & fixtures)
-- -----------------------------------------------------------------------------
INSERT IGNORE INTO `campuses` (`id`, `code`, `name`, `address`, `lat`, `lng`, `is_verified`) VALUES
  ('c1000000-0000-4000-8000-000000000001', 'SAIGON',   'Saigon Campus (Trụ sở chính - Khu A, B)', '475A Điện Biên Phủ, Phường Thạnh Mỹ Tây, Quận Bình Thạnh, TP.HCM', 10.801727, 106.714498, 0),
  ('c1000000-0000-4000-8000-000000000002', 'DBP_D',    'Cơ sở Điện Biên Phủ (Khu D)',           '276 - 282 Điện Biên Phủ, Phường Gia Định, Quận Bình Thạnh, TP.HCM', 10.801050, 106.706850, 0),
  ('c1000000-0000-4000-8000-000000000003', 'UVK',      'Cơ sở Ung Văn Khiêm (Khu U)',           '31/36 Ung Văn Khiêm, Phường Thạnh Mỹ Tây, Quận Bình Thạnh, TP.HCM', 10.807550, 106.718550, 0),
  ('c1000000-0000-4000-8000-000000000004', 'THUDUC_E', 'Thu Duc Campus (Khu E)',                'Phân khu Đào tạo E1, Khu Công nghệ cao, TP. Thủ Đức, TP.HCM',       10.855570, 106.785110, 0),
  ('c1000000-0000-4000-8000-000000000005', 'HITECH_R', 'Hitech Park Campus (Khu R)',            'Lô E2b-4, Đường D1, Khu Công nghệ cao, TP. Thủ Đức, TP.HCM',        10.840950, 106.809150, 0);

-- -----------------------------------------------------------------------------
-- 3. Seed: 6 Sample Bus Routes (MAU-01 .. MAU-06)
-- -----------------------------------------------------------------------------
INSERT IGNORE INTO `bus_routes` (`id`, `route_code`, `name`, `first_trip_time`, `last_trip_time`, `headway_minutes`, `source_note`) VALUES
  ('r1000000-0000-4000-8000-000000000001', 'MAU-01', 'Tuyến mẫu 01: Điện Biên Phủ - Ung Văn Khiêm - Xa lộ Hà Nội - KCNC Thủ Đức',            '05:30:00', '21:00:00', 10, 'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'),
  ('r1000000-0000-4000-8000-000000000002', 'MAU-02', 'Tuyến mẫu 02: Trung tâm Bình Thạnh - Điện Biên Phủ - Phạm Văn Đồng - KCNC Thủ Đức',    '05:45:00', '20:30:00', 14, 'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'),
  ('r1000000-0000-4000-8000-000000000003', 'MAU-03', 'Tuyến mẫu 03: Bến xe cũ Bình Thạnh - Ung Văn Khiêm - Thảo Điền - KCNC Thủ Đức',        '06:00:00', '20:00:00', 18, 'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'),
  ('r1000000-0000-4000-8000-000000000004', 'MAU-04', 'Tuyến mẫu 04: KCNC Thủ Đức (Khu R, E) - Xa lộ Hà Nội - Ung Văn Khiêm - Điện Biên Phủ', '05:30:00', '21:00:00', 10, 'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'),
  ('r1000000-0000-4000-8000-000000000005', 'MAU-05', 'Tuyến mẫu 05: Nội khu Bình Thạnh (Điện Biên Phủ - Hàng Xanh - Ung Văn Khiêm)',         '06:00:00', '21:30:00', 12, 'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)'),
  ('r1000000-0000-4000-8000-000000000006', 'MAU-06', 'Tuyến mẫu 06: KCNC Thủ Đức (Khu R, E) - Bình Triệu - Ung Văn Khiêm - Điện Biên Phủ',   '06:00:00', '20:30:00', 16, 'Dữ liệu mẫu, cần đối chiếu nguồn chính thức (Trung tâm Quản lý Giao thông công cộng TP.HCM)');

-- -----------------------------------------------------------------------------
-- 4. Seed: 41 Sample Bus Stops (6 routes, exact match with supabase/seed.sql)
-- -----------------------------------------------------------------------------
INSERT IGNORE INTO `bus_stops` (`id`, `route_id`, `stop_order`, `name`, `lat`, `lng`, `is_verified`) VALUES
  -- MAU-01 (8 stops)
  ('s1010000-0000-4000-8000-000000000001', 'r1000000-0000-4000-8000-000000000001', 1, 'Trạm mẫu 276 Điện Biên Phủ (Khu D)',             10.801100, 106.707100, 0),
  ('s1010000-0000-4000-8000-000000000002', 'r1000000-0000-4000-8000-000000000001', 2, 'Trạm mẫu Ngã tư Hàng Xanh',                      10.801200, 106.711300, 0),
  ('s1010000-0000-4000-8000-000000000003', 'r1000000-0000-4000-8000-000000000001', 3, 'Trạm mẫu Cổng chính 475A Điện Biên Phủ',         10.801800, 106.714600, 0),
  ('s1010000-0000-4000-8000-000000000004', 'r1000000-0000-4000-8000-000000000001', 4, 'Trạm mẫu Ung Văn Khiêm (Khu U)',                 10.807400, 106.718400, 0),
  ('s1010000-0000-4000-8000-000000000005', 'r1000000-0000-4000-8000-000000000001', 5, 'Trạm mẫu Cầu Sài Gòn',                           10.800500, 106.727500, 0),
  ('s1010000-0000-4000-8000-000000000006', 'r1000000-0000-4000-8000-000000000001', 6, 'Trạm mẫu Ngã tư Thủ Đức',                        10.848500, 106.771500, 0),
  ('s1010000-0000-4000-8000-000000000007', 'r1000000-0000-4000-8000-000000000001', 7, 'Trạm mẫu Phân khu E1 - KCNC Thủ Đức',            10.855400, 106.785300, 0),
  ('s1010000-0000-4000-8000-000000000008', 'r1000000-0000-4000-8000-000000000001', 8, 'Trạm mẫu Đường D1 - Viện Công nghệ cao (Khu R)', 10.841100, 106.808900, 0),
  -- MAU-02 (8 stops)
  ('s1020000-0000-4000-8000-000000000001', 'r1000000-0000-4000-8000-000000000002', 1, 'Trạm mẫu Công viên Lê Văn Tám',                  10.788500, 106.693200, 0),
  ('s1020000-0000-4000-8000-000000000002', 'r1000000-0000-4000-8000-000000000002', 2, 'Trạm mẫu Điện Biên Phủ 282 (Khu D)',             10.801200, 106.706900, 0),
  ('s1020000-0000-4000-8000-000000000003', 'r1000000-0000-4000-8000-000000000002', 3, 'Trạm mẫu Hàng Xanh - 475A Điện Biên Phủ',        10.801900, 106.714900, 0),
  ('s1020000-0000-4000-8000-000000000004', 'r1000000-0000-4000-8000-000000000002', 4, 'Trạm mẫu Ngã ba Ung Văn Khiêm',                  10.807900, 106.718900, 0),
  ('s1020000-0000-4000-8000-000000000005', 'r1000000-0000-4000-8000-000000000002', 5, 'Trạm mẫu Cầu Bình Triệu',                        10.825500, 106.716500, 0),
  ('s1020000-0000-4000-8000-000000000006', 'r1000000-0000-4000-8000-000000000002', 6, 'Trạm mẫu Linh Trung - Thủ Đức',                  10.865000, 106.768000, 0),
  ('s1020000-0000-4000-8000-000000000007', 'r1000000-0000-4000-8000-000000000002', 7, 'Trạm mẫu Cổng Khu E - KCNC',                     10.855800, 106.784800, 0),
  ('s1020000-0000-4000-8000-000000000008', 'r1000000-0000-4000-8000-000000000002', 8, 'Trạm mẫu Lô E2b-4 - Khu R',                      10.840700, 106.809400, 0),
  -- MAU-03 (7 stops)
  ('s1030000-0000-4000-8000-000000000001', 'r1000000-0000-4000-8000-000000000003', 1, 'Trạm mẫu Đinh Bộ Lĩnh - Bến xe cũ',              10.814200, 106.710800, 0),
  ('s1030000-0000-4000-8000-000000000002', 'r1000000-0000-4000-8000-000000000003', 2, 'Trạm mẫu Ung Văn Khiêm - Nguyễn Gia Trí',        10.807200, 106.718100, 0),
  ('s1030000-0000-4000-8000-000000000003', 'r1000000-0000-4000-8000-000000000003', 3, 'Trạm mẫu Điện Biên Phủ - Cầu Văn Thánh',         10.801600, 106.715500, 0),
  ('s1030000-0000-4000-8000-000000000004', 'r1000000-0000-4000-8000-000000000003', 4, 'Trạm mẫu Song Hành Thảo Điền',                   10.803500, 106.738500, 0),
  ('s1030000-0000-4000-8000-000000000005', 'r1000000-0000-4000-8000-000000000003', 5, 'Trạm mẫu Rạch Chiếc',                            10.816500, 106.759500, 0),
  ('s1030000-0000-4000-8000-000000000006', 'r1000000-0000-4000-8000-000000000003', 6, 'Trạm mẫu Cổng chính KCNC (Gần Khu E)',           10.854900, 106.786000, 0),
  ('s1030000-0000-4000-8000-000000000007', 'r1000000-0000-4000-8000-000000000003', 7, 'Trạm mẫu Trục D1 - KCNC (Gần Khu R)',            10.841400, 106.808500, 0),
  -- MAU-04 (7 stops)
  ('s1040000-0000-4000-8000-000000000001', 'r1000000-0000-4000-8000-000000000004', 1, 'Trạm mẫu Viện Công nghệ cao Khu R (Chiều về)',   10.841000, 106.809000, 0),
  ('s1040000-0000-4000-8000-000000000002', 'r1000000-0000-4000-8000-000000000004', 2, 'Trạm mẫu Phân khu E1 KCNC (Chiều về)',           10.855500, 106.785200, 0),
  ('s1040000-0000-4000-8000-000000000003', 'r1000000-0000-4000-8000-000000000004', 3, 'Trạm mẫu Ngã tư Thủ Đức (Chiều về)',             10.848200, 106.771200, 0),
  ('s1040000-0000-4000-8000-000000000004', 'r1000000-0000-4000-8000-000000000004', 4, 'Trạm mẫu Cầu Sài Gòn (Chiều về)',                10.800700, 106.727100, 0),
  ('s1040000-0000-4000-8000-000000000005', 'r1000000-0000-4000-8000-000000000004', 5, 'Trạm mẫu Ung Văn Khiêm - Khu U (Chiều về)',      10.807600, 106.718600, 0),
  ('s1040000-0000-4000-8000-000000000006', 'r1000000-0000-4000-8000-000000000004', 6, 'Trạm mẫu 475A Điện Biên Phủ (Chiều về)',         10.801750, 106.714550, 0),
  ('s1040000-0000-4000-8000-000000000007', 'r1000000-0000-4000-8000-000000000004', 7, 'Trạm mẫu 276 Điện Biên Phủ - Khu D (Chiều về)',  10.801000, 106.706900, 0),
  -- MAU-05 (5 stops)
  ('s1050000-0000-4000-8000-000000000001', 'r1000000-0000-4000-8000-000000000005', 1, 'Trạm mẫu Ngã tư Đinh Tiên Hoàng',                10.793200, 106.698500, 0),
  ('s1050000-0000-4000-8000-000000000002', 'r1000000-0000-4000-8000-000000000005', 2, 'Trạm mẫu Khu D - 282 Điện Biên Phủ',             10.801020, 106.707050, 0),
  ('s1050000-0000-4000-8000-000000000003', 'r1000000-0000-4000-8000-000000000005', 3, 'Trạm mẫu Saigon Campus - 475A Điện Biên Phủ',    10.801680, 106.714350, 0),
  ('s1050000-0000-4000-8000-000000000004', 'r1000000-0000-4000-8000-000000000005', 4, 'Trạm mẫu Ung Văn Khiêm - Khu U',                 10.807480, 106.718650, 0),
  ('s1050000-0000-4000-8000-000000000005', 'r1000000-0000-4000-8000-000000000005', 5, 'Trạm mẫu Nguyễn Gia Trí (D2)',                   10.805100, 106.716200, 0),
  -- MAU-06 (6 stops)
  ('s1060000-0000-4000-8000-000000000001', 'r1000000-0000-4000-8000-000000000006', 1, 'Trạm mẫu Lô E2b-4 Khu R (Tuyến mẫu 06)',         10.840800, 106.809250, 0),
  ('s1060000-0000-4000-8000-000000000002', 'r1000000-0000-4000-8000-000000000006', 2, 'Trạm mẫu Cổng Khu E (Tuyến mẫu 06)',             10.855650, 106.784950, 0),
  ('s1060000-0000-4000-8000-000000000003', 'r1000000-0000-4000-8000-000000000006', 3, 'Trạm mẫu Cầu Bình Triệu (Tuyến mẫu 06)',         10.825300, 106.716300, 0),
  ('s1060000-0000-4000-8000-000000000004', 'r1000000-0000-4000-8000-000000000006', 4, 'Trạm mẫu Ung Văn Khiêm (Tuyến mẫu 06)',          10.807700, 106.718350, 0),
  ('s1060000-0000-4000-8000-000000000005', 'r1000000-0000-4000-8000-000000000006', 5, 'Trạm mẫu Điện Biên Phủ 475A (Tuyến mẫu 06)',     10.801850, 106.714750, 0),
  ('s1060000-0000-4000-8000-000000000006', 'r1000000-0000-4000-8000-000000000006', 6, 'Trạm mẫu Điện Biên Phủ 276 (Tuyến mẫu 06)',      10.801150, 106.706750, 0);
