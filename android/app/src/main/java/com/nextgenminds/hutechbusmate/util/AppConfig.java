package com.nextgenminds.hutechbusmate.util;

import com.nextgenminds.hutechbusmate.BuildConfig;

/**
 * Runtime configuration derived from BuildConfig (populated from local.properties).
 * Automatically falls back to Demo Mode when real Supabase credentials are absent.
 */
public final class AppConfig {

    public static final int DEFAULT_BUFFER_MINUTES = 10;
    public static final int MIN_BUFFER_MINUTES = 5;
    public static final int MAX_BUFFER_MINUTES = 20;
    public static final String APP_TIMEZONE = "Asia/Ho_Chi_Minh";

    private AppConfig() {
    }

    public static String getSupabaseUrl() {
        String url = BuildConfig.SUPABASE_URL;
        if (url == null) {
            return "";
        }
        return url.endsWith("/") ? url : url + "/";
    }

    public static String getSupabaseAnonKey() {
        return BuildConfig.SUPABASE_ANON_KEY == null ? "" : BuildConfig.SUPABASE_ANON_KEY;
    }

    public static boolean isDemoMode() {
        return isPlaceholder(BuildConfig.SUPABASE_URL) || isPlaceholder(BuildConfig.SUPABASE_ANON_KEY);
    }

    private static boolean isPlaceholder(String value) {
        if (value == null || value.trim().isEmpty()) {
            return true;
        }
        String upper = value.toUpperCase();
        return upper.contains("YOUR_PROJECT_REF")
                || upper.contains("YOUR_SUPABASE_ANON_KEY")
                || upper.contains("PLACEHOLDER");
    }
}
