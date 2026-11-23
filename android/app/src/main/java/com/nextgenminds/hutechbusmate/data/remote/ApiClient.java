package com.nextgenminds.hutechbusmate.data.remote;

import com.nextgenminds.hutechbusmate.util.AppConfig;
import com.nextgenminds.hutechbusmate.util.SessionManager;

import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import retrofit2.Retrofit;
import retrofit2.converter.gson.GsonConverterFactory;

/**
 * Retrofit/OkHttp client factory for Supabase Auth and REST/RPC calls.
 */
public class ApiClient {

    private final SupabaseAuthApi authApi;
    private final SupabaseRestApi restApi;

    public ApiClient(SessionManager sessionManager) {
        String baseUrl = AppConfig.isDemoMode()
                ? "https://example.supabase.co/"
                : AppConfig.getSupabaseUrl();

        OkHttpClient plainClient = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(20, TimeUnit.SECONDS)
                .build();

        Retrofit authRetrofit = new Retrofit.Builder()
                .baseUrl(baseUrl)
                .client(plainClient)
                .addConverterFactory(GsonConverterFactory.create())
                .build();

        this.authApi = authRetrofit.create(SupabaseAuthApi.class);

        OkHttpClient authedClient = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(20, TimeUnit.SECONDS)
                .addInterceptor(new AuthInterceptor(sessionManager))
                .authenticator(new TokenRefreshAuthenticator(sessionManager, authApi))
                .build();

        Retrofit restRetrofit = new Retrofit.Builder()
                .baseUrl(baseUrl)
                .client(authedClient)
                .addConverterFactory(GsonConverterFactory.create())
                .build();

        this.restApi = restRetrofit.create(SupabaseRestApi.class);
    }

    public SupabaseAuthApi getAuthApi() {
        return authApi;
    }

    public SupabaseRestApi getRestApi() {
        return restApi;
    }
}
