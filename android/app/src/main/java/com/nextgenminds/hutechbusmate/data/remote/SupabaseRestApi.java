package com.nextgenminds.hutechbusmate.data.remote;

import com.nextgenminds.hutechbusmate.data.model.CatalogModels;
import com.nextgenminds.hutechbusmate.data.model.RecommendationModels;

import java.util.List;
import java.util.Map;

import retrofit2.Call;
import retrofit2.http.Body;
import retrofit2.http.DELETE;
import retrofit2.http.GET;
import retrofit2.http.Headers;
import retrofit2.http.PATCH;
import retrofit2.http.POST;
import retrofit2.http.Query;

/**
 * Supabase PostgREST & RPC endpoints matching docs/api.md v1 verbatim.
 */
public interface SupabaseRestApi {

    @GET("rest/v1/campuses")
    Call<List<CatalogModels.CampusDto>> getCampuses(
            @Query("select") String select,
            @Query("order") String order
    );

    @GET("rest/v1/bus_routes")
    Call<List<CatalogModels.BusRouteDto>> getBusRoutes(
            @Query("select") String select,
            @Query("order") String order
    );

    @GET("rest/v1/profiles")
    Call<List<CatalogModels.ProfileDto>> getProfile(
            @Query("id") String eqUserId,
            @Query("select") String select
    );

    @Headers("Prefer: return=representation")
    @PATCH("rest/v1/profiles")
    Call<List<CatalogModels.ProfileDto>> updateProfile(
            @Query("id") String eqUserId,
            @Body Map<String, Object> patch
    );

    @GET("rest/v1/class_schedule")
    Call<List<CatalogModels.ClassScheduleDto>> getSchedule(
            @Query("select") String select,
            @Query("order") String order
    );

    @Headers("Prefer: return=representation")
    @POST("rest/v1/class_schedule")
    Call<List<CatalogModels.ClassScheduleDto>> createSchedule(
            @Body Map<String, Object> body
    );

    @Headers("Prefer: return=representation")
    @PATCH("rest/v1/class_schedule")
    Call<List<CatalogModels.ClassScheduleDto>> updateSchedule(
            @Query("id") String eqId,
            @Body Map<String, Object> body
    );

    @DELETE("rest/v1/class_schedule")
    Call<Void> deleteSchedule(@Query("id") String eqId);

    @GET("rest/v1/saved_places")
    Call<List<CatalogModels.SavedPlaceDto>> getSavedPlaces(
            @Query("select") String select,
            @Query("order") String order
    );

    @PATCH("rest/v1/saved_places")
    Call<Void> clearDefaultPlace(
            @Query("user_id") String eqUserId,
            @Query("is_default") String eqTrue,
            @Body Map<String, Object> patch
    );

    @Headers("Prefer: return=representation")
    @POST("rest/v1/saved_places")
    Call<List<CatalogModels.SavedPlaceDto>> createSavedPlace(
            @Body Map<String, Object> body
    );

    @GET("rest/v1/favorite_routes")
    Call<List<CatalogModels.FavoriteRouteDto>> getFavoriteRoutes(
            @Query("select") String select,
            @Query("order") String order
    );

    @Headers("Prefer: return=representation")
    @POST("rest/v1/favorite_routes")
    Call<List<CatalogModels.FavoriteRouteDto>> addFavoriteRoute(
            @Body Map<String, Object> body
    );

    @DELETE("rest/v1/favorite_routes")
    Call<Void> deleteFavoriteRoute(@Query("route_id") String eqRouteId);

    @POST("rest/v1/rpc/recommend_routes")
    Call<RecommendationModels.RecommendRoutesResponse> recommendRoutes(
            @Body RecommendationModels.RecommendRoutesRequest request
    );
}
