package com.nextgenminds.hutechbusmate.data.remote;

import androidx.annotation.NonNull;

import com.nextgenminds.hutechbusmate.util.AppConfig;
import com.nextgenminds.hutechbusmate.util.SessionManager;

import java.io.IOException;

import okhttp3.Interceptor;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Attaches public Supabase apikey and authenticated Bearer JWT headers to REST/RPC requests.
 * Never logs credentials or tokens.
 */
public class AuthInterceptor implements Interceptor {

    private final SessionManager sessionManager;

    public AuthInterceptor(SessionManager sessionManager) {
        this.sessionManager = sessionManager;
    }

    @NonNull
    @Override
    public Response intercept(@NonNull Chain chain) throws IOException {
        Request original = chain.request();
        Request.Builder builder = original.newBuilder()
                .header("apikey", AppConfig.getSupabaseAnonKey())
                .header("Content-Type", "application/json");

        String token = sessionManager.getAccessToken();
        if (token != null && !token.isEmpty()) {
            builder.header("Authorization", "Bearer " + token);
        }

        return chain.proceed(builder.build());
    }
}
