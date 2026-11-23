package com.nextgenminds.hutechbusmate.data.remote;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.nextgenminds.hutechbusmate.data.model.AuthModels;
import com.nextgenminds.hutechbusmate.util.AppConfig;
import com.nextgenminds.hutechbusmate.util.SessionManager;

import java.io.IOException;

import okhttp3.Authenticator;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.Route;

/**
 * OkHttp Authenticator that refreshes the Supabase JWT on HTTP 401 and retries the request once.
 */
public class TokenRefreshAuthenticator implements Authenticator {

    private final SessionManager sessionManager;
    private final SupabaseAuthApi authApi;

    public TokenRefreshAuthenticator(SessionManager sessionManager, SupabaseAuthApi authApi) {
        this.sessionManager = sessionManager;
        this.authApi = authApi;
    }

    @Nullable
    @Override
    public Request authenticate(@Nullable Route route, @NonNull Response response) throws IOException {
        if (responseCount(response) >= 2) {
            return null;
        }

        synchronized (this) {
            String refreshToken = sessionManager.getRefreshToken();
            if (refreshToken == null || refreshToken.isEmpty()) {
                return null;
            }

            retrofit2.Response<AuthModels.AuthResponse> refreshResp = authApi
                    .refreshToken(
                            AppConfig.getSupabaseAnonKey(),
                            "refresh_token",
                            new AuthModels.RefreshTokenRequest(refreshToken)
                    )
                    .execute();

            if (!refreshResp.isSuccessful() || refreshResp.body() == null) {
                sessionManager.clearSession();
                return null;
            }

            AuthModels.AuthResponse body = refreshResp.body();
            if (body.accessToken == null || body.accessToken.isEmpty()) {
                return null;
            }

            String nextRefresh = body.refreshToken != null ? body.refreshToken : refreshToken;
            sessionManager.updateTokens(body.accessToken, nextRefresh);

            return response.request().newBuilder()
                    .header("apikey", AppConfig.getSupabaseAnonKey())
                    .header("Authorization", "Bearer " + body.accessToken)
                    .build();
        }
    }

    private int responseCount(Response response) {
        int count = 1;
        Response prior = response.priorResponse();
        while (prior != null) {
            count++;
            prior = prior.priorResponse();
        }
        return count;
    }
}
