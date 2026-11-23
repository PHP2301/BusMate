package com.nextgenminds.hutechbusmate.data.remote;

import com.nextgenminds.hutechbusmate.data.model.AuthModels;

import retrofit2.Call;
import retrofit2.http.Body;
import retrofit2.http.Header;
import retrofit2.http.POST;
import retrofit2.http.Query;

/**
 * Supabase GoTrue Auth endpoints matching docs/api.md v1.
 */
public interface SupabaseAuthApi {

    @POST("auth/v1/signup")
    Call<AuthModels.AuthResponse> signUp(
            @Header("apikey") String apiKey,
            @Body AuthModels.SignUpRequest body
    );

    @POST("auth/v1/token")
    Call<AuthModels.AuthResponse> signIn(
            @Header("apikey") String apiKey,
            @Query("grant_type") String grantType,
            @Body AuthModels.SignInRequest body
    );

    @POST("auth/v1/token")
    Call<AuthModels.AuthResponse> refreshToken(
            @Header("apikey") String apiKey,
            @Query("grant_type") String grantType,
            @Body AuthModels.RefreshTokenRequest body
    );

    @POST("auth/v1/logout")
    Call<Void> signOut(
            @Header("apikey") String apiKey,
            @Header("Authorization") String bearerToken
    );
}
