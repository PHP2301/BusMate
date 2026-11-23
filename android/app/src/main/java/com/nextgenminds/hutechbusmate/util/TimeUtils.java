package com.nextgenminds.hutechbusmate.util;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;

/**
 * Date, time, and buffer utilities aligned with docs/api.md v1 (Asia/Ho_Chi_Minh, ISO day 1-7).
 */
public final class TimeUtils {

    public static final ZoneId HCMC_ZONE = ZoneId.of(AppConfig.APP_TIMEZONE);
    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    private TimeUtils() {
    }

    /**
     * Returns current ISO day of week (1 = Monday .. 7 = Sunday) in Asia/Ho_Chi_Minh.
     */
    public static int getTodayIsoDay() {
        return LocalDate.now(HCMC_ZONE).getDayOfWeek().getValue();
    }

    public static String getDayLabel(int isoDay) {
        switch (isoDay) {
            case 1: return "Thứ 2";
            case 2: return "Thứ 3";
            case 3: return "Thứ 4";
            case 4: return "Thứ 5";
            case 5: return "Thứ 6";
            case 6: return "Thứ 7";
            case 7: return "Chủ nhật";
            default: return "Thứ " + isoDay;
        }
    }

    /**
     * Clamps buffer_minutes strictly within [5, 20] on the client.
     */
    public static int clampBufferMinutes(int minutes) {
        return Math.max(AppConfig.MIN_BUFFER_MINUTES, Math.min(AppConfig.MAX_BUFFER_MINUTES, minutes));
    }

    public static LocalTime parsePostgresTime(String timeStr) {
        if (timeStr == null || timeStr.trim().isEmpty()) {
            return null;
        }
        try {
            return LocalTime.parse(timeStr.trim());
        } catch (DateTimeParseException ex) {
            return null;
        }
    }

    public static String formatHHMM(String postgresTime) {
        LocalTime parsed = parsePostgresTime(postgresTime);
        return parsed == null ? "--:--" : parsed.format(HH_MM);
    }

    public static String toPostgresTime(String hhmm) {
        LocalTime parsed = parsePostgresTime(hhmm);
        if (parsed == null) {
            return null;
        }
        return String.format("%02d:%02d:00", parsed.getHour(), parsed.getMinute());
    }

    /**
     * Computes delay in milliseconds from now (Asia/Ho_Chi_Minh) until the next occurrence
     * of latestDepartureTime minus leadMinutes. Returns at least 10_000 ms for immediate testing.
     */
    public static long computeDelayMillisUntilDeparture(String latestDepartureTime, int leadMinutes) {
        LocalTime dep = parsePostgresTime(latestDepartureTime);
        if (dep == null) {
            return -1L;
        }
        LocalTime remindAt = dep.minusMinutes(Math.max(0, leadMinutes));
        ZonedDateTime now = ZonedDateTime.now(HCMC_ZONE);
        ZonedDateTime target = now.toLocalDate().atTime(remindAt).atZone(HCMC_ZONE);
        if (!target.isAfter(now)) {
            target = target.plusDays(1);
        }
        return Math.max(10_000L, Duration.between(now, target).toMillis());
    }
}
