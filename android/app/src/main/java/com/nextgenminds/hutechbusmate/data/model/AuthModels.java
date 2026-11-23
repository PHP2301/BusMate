package com.nextgenminds.hutechbusmate.data.model;

import com.google.gson.annotations.SerializedName;

import java.util.HashMap;
import java.util.Map;

/**
 * Supabase Auth (/auth/v1) request and response DTOs matching docs/api.md v1.
 */
public final class AuthModels {

    private AuthModels() {
    }

    public static class SignInRequest {
        public final String email;
        public final String password;

        public SignInRequest(String email, String password) {
            this.email = email;
            this.password = password;
        }
    }

    public static class SignUpRequest {
        public final String email;
        public final String password;
        public final Map<String, String> data;

        public SignUpRequest(String email, String password, String fullName) {
            this.email = email;
            this.password = password;
            this.data = new HashMap<>();
            this.data.put("full_name", fullName == null ? "" : fullName);
        }
    }

    public static class RefreshTokenRequest {
        @SerializedName("refresh_token")
        public final String refreshToken;

        public RefreshTokenRequest(String refreshToken) {
            this.refreshToken = refreshToken;
        }
    }

    public static class AuthResponse {
        @SerializedName("access_token")
        public String accessToken;

        @SerializedName("refresh_token")
        public String refreshToken;

        @SerializedName("expires_in")
        public long expiresIn;

        @SerializedName("token_type")
        public String tokenType;

        @SerializedName("user")
        public AuthUser user;
    }

    public static class AuthUser {
        public String id;
        public String email;
    }
}
