package com.nextgenminds.hutechbusmate.util;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

/**
 * Secure storage for Supabase auth tokens and user preferences using EncryptedSharedPreferences.
 * Never logs access tokens, refresh tokens, or API keys.
 */
public class SessionManager {

    private static final String PREF_FILE = "busmate_secure_prefs";
    private static final String KEY_ACCESS_TOKEN = "access_token";
    private static final String KEY_REFRESH_TOKEN = "refresh_token";
    private static final String KEY_USER_ID = "user_id";
    private static final String KEY_USER_EMAIL = "user_email";
    private static final String KEY_BUFFER_MINUTES = "buffer_minutes";
    private static final String KEY_DARK_MODE = "dark_mode";
    private static final String KEY_DEMO_SIGNED_IN = "demo_signed_in";

    private final SharedPreferences prefs;

    public SessionManager(Context context) {
        SharedPreferences resolved;
        try {
            MasterKey masterKey = new MasterKey.Builder(context.getApplicationContext())
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();
            resolved = EncryptedSharedPreferences.create(
                    context.getApplicationContext(),
                    PREF_FILE,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );
        } catch (Exception ex) {
            // Fallback only if Android Keystore is unavailable on a restricted environment
            resolved = context.getApplicationContext()
                    .getSharedPreferences(PREF_FILE + "_fallback", Context.MODE_PRIVATE);
        }
        this.prefs = resolved;
    }

    public void saveAuthSession(String accessToken, String refreshToken, String userId, String email) {
        prefs.edit()
                .putString(KEY_ACCESS_TOKEN, accessToken)
                .putString(KEY_REFRESH_TOKEN, refreshToken)
                .putString(KEY_USER_ID, userId)
                .putString(KEY_USER_EMAIL, email)
                .putBoolean(KEY_DEMO_SIGNED_IN, true)
                .apply();
    }

    public void updateTokens(String accessToken, String refreshToken) {
        prefs.edit()
                .putString(KEY_ACCESS_TOKEN, accessToken)
                .putString(KEY_REFRESH_TOKEN, refreshToken)
                .apply();
    }

    public String getAccessToken() {
        return prefs.getString(KEY_ACCESS_TOKEN, null);
    }

    public String getRefreshToken() {
        return prefs.getString(KEY_REFRESH_TOKEN, null);
    }

    public String getUserId() {
        return prefs.getString(KEY_USER_ID, "demo-user-0000-0000-0000-000000000001");
    }

    public String getUserEmail() {
        return prefs.getString(KEY_USER_EMAIL, "sinhvien.demo@hutech.edu.vn");
    }

    public boolean isSignedIn() {
        if (AppConfig.isDemoMode()) {
            return prefs.getBoolean(KEY_DEMO_SIGNED_IN, true);
        }
        String token = getAccessToken();
        return token != null && !token.isEmpty();
    }

    public void setDemoSignedIn(boolean signedIn) {
        prefs.edit().putBoolean(KEY_DEMO_SIGNED_IN, signedIn).apply();
    }

    public void clearSession() {
        prefs.edit()
                .remove(KEY_ACCESS_TOKEN)
                .remove(KEY_REFRESH_TOKEN)
                .remove(KEY_USER_ID)
                .remove(KEY_USER_EMAIL)
                .putBoolean(KEY_DEMO_SIGNED_IN, false)
                .apply();
    }

    public int getBufferMinutes() {
        int saved = prefs.getInt(KEY_BUFFER_MINUTES, AppConfig.DEFAULT_BUFFER_MINUTES);
        return TimeUtils.clampBufferMinutes(saved);
    }

    public void setBufferMinutes(int minutes) {
        prefs.edit().putInt(KEY_BUFFER_MINUTES, TimeUtils.clampBufferMinutes(minutes)).apply();
    }

    public boolean isDarkMode() {
        return prefs.getBoolean(KEY_DARK_MODE, false);
    }

    public void setDarkMode(boolean darkMode) {
        prefs.edit().putBoolean(KEY_DARK_MODE, darkMode).apply();
    }
}
