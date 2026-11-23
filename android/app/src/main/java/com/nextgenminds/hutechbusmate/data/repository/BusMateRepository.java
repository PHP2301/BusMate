package com.nextgenminds.hutechbusmate.data.repository;

import android.content.Context;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;
import com.nextgenminds.hutechbusmate.data.local.AppDatabase;
import com.nextgenminds.hutechbusmate.data.local.BusMateDao;
import com.nextgenminds.hutechbusmate.data.local.CachedRecommendationEntity;
import com.nextgenminds.hutechbusmate.data.local.CachedScheduleEntity;
import com.nextgenminds.hutechbusmate.data.model.AuthModels;
import com.nextgenminds.hutechbusmate.data.model.CatalogModels;
import com.nextgenminds.hutechbusmate.data.model.RecommendationModels;
import com.nextgenminds.hutechbusmate.data.remote.ApiClient;
import com.nextgenminds.hutechbusmate.util.AppConfig;
import com.nextgenminds.hutechbusmate.util.FixtureLoader;
import com.nextgenminds.hutechbusmate.util.SessionManager;
import com.nextgenminds.hutechbusmate.util.TimeUtils;

import java.lang.reflect.Type;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import retrofit2.Response;

/**
 * Unified MVVM Repository combining live Supabase REST/RPC calls, Room offline caching,
 * and automatic Demo Mode backed by canonical JSON fixtures.
 */
public class BusMateRepository {

    public static final String[] DEMO_SCENARIO_FILES = new String[]{
            "recommend_with_routes.json",
            "recommend_late_risk_warning.json",
            "recommend_same_campus.json",
            "recommend_outside_operating_hours.json",
            "recommend_no_route_found.json",
            "recommend_no_default_home.json"
    };

    public static final String[] DEMO_SCENARIO_LABELS = new String[]{
            "Có tuyến + 2 dự phòng",
            "Cảnh báo trễ & Không tuyến thẳng",
            "Cùng cơ sở (Đi bộ)",
            "Ngoài giờ hoạt động",
            "Không có trạm trong 800m",
            "Chưa đặt nhà mặc định"
    };

    private static volatile BusMateRepository instance;

    private final Context appContext;
    private final SessionManager sessionManager;
    private final ApiClient apiClient;
    private final BusMateDao dao;
    private final Gson gson = new Gson();
    private final Set<String> demoFavoriteIds = new HashSet<>();

    private BusMateRepository(Context context) {
        this.appContext = context.getApplicationContext();
        this.sessionManager = new SessionManager(appContext);
        this.apiClient = new ApiClient(sessionManager);
        this.dao = AppDatabase.getInstance(appContext).busMateDao();
        this.demoFavoriteIds.add("r1000000-0000-4000-8000-000000000001");
    }

    public static BusMateRepository getInstance(Context context) {
        if (instance == null) {
            synchronized (BusMateRepository.class) {
                if (instance == null) {
                    instance = new BusMateRepository(context);
                }
            }
        }
        return instance;
    }

    public SessionManager getSessionManager() {
        return sessionManager;
    }

    public String signIn(String email, String password) throws Exception {
        if (AppConfig.isDemoMode()) {
            sessionManager.saveAuthSession("demo-token", "demo-refresh", sessionManager.getUserId(), email);
            return null;
        }
        Response<AuthModels.AuthResponse> resp = apiClient.getAuthApi()
                .signIn(AppConfig.getSupabaseAnonKey(), "password", new AuthModels.SignInRequest(email, password))
                .execute();
        if (!resp.isSuccessful() || resp.body() == null || resp.body().accessToken == null) {
            return "Đăng nhập thất bại (HTTP " + resp.code() + "). Kiểm tra email/mật khẩu.";
        }
        AuthModels.AuthResponse body = resp.body();
        String uid = body.user != null ? body.user.id : "";
        String userEmail = body.user != null ? body.user.email : email;
        sessionManager.saveAuthSession(body.accessToken, body.refreshToken, uid, userEmail);
        return null;
    }

    public String signUp(String email, String password, String fullName) throws Exception {
        if (AppConfig.isDemoMode()) {
            sessionManager.saveAuthSession("demo-token", "demo-refresh", sessionManager.getUserId(), email);
            return null;
        }
        Response<AuthModels.AuthResponse> resp = apiClient.getAuthApi()
                .signUp(AppConfig.getSupabaseAnonKey(), new AuthModels.SignUpRequest(email, password, fullName))
                .execute();
        if (!resp.isSuccessful()) {
            return "Đăng ký thất bại (HTTP " + resp.code() + ").";
        }
        AuthModels.AuthResponse body = resp.body();
        if (body != null && body.accessToken != null) {
            String uid = body.user != null ? body.user.id : "";
            sessionManager.saveAuthSession(body.accessToken, body.refreshToken, uid, email);
        }
        return null;
    }

    public void signOut() {
        if (!AppConfig.isDemoMode()) {
            String token = sessionManager.getAccessToken();
            if (token != null && !token.isEmpty()) {
                try {
                    apiClient.getAuthApi().signOut(AppConfig.getSupabaseAnonKey(), "Bearer " + token).execute();
                } catch (Exception ignored) {
                    // Clear local session regardless of network failure
                }
            }
        }
        sessionManager.clearSession();
    }

    public List<CatalogModels.CampusDto> getCampuses() throws Exception {
        if (AppConfig.isDemoMode()) {
            String json = FixtureLoader.readAssetJson(appContext, "campuses.json");
            Type listType = new TypeToken<List<CatalogModels.CampusDto>>() {}.getType();
            return gson.fromJson(json, listType);
        }
        Response<List<CatalogModels.CampusDto>> resp = apiClient.getRestApi()
                .getCampuses("*", "code.asc")
                .execute();
        if (resp.isSuccessful() && resp.body() != null) {
            return resp.body();
        }
        throw new IllegalStateException("Không tải được danh sách cơ sở (HTTP " + resp.code() + ")");
    }

    public List<CatalogModels.BusRouteDto> getBusRoutes() throws Exception {
        if (AppConfig.isDemoMode()) {
            String json = FixtureLoader.readAssetJson(appContext, "bus_routes.json");
            Type listType = new TypeToken<List<CatalogModels.BusRouteDto>>() {}.getType();
            return gson.fromJson(json, listType);
        }
        Response<List<CatalogModels.BusRouteDto>> resp = apiClient.getRestApi()
                .getBusRoutes("*", "route_code.asc")
                .execute();
        if (resp.isSuccessful() && resp.body() != null) {
            return resp.body();
        }
        throw new IllegalStateException("Không tải được tuyến xe buýt (HTTP " + resp.code() + ")");
    }

    public Set<String> getFavoriteRouteIds() throws Exception {
        if (AppConfig.isDemoMode()) {
            return new HashSet<>(demoFavoriteIds);
        }
        Response<List<CatalogModels.FavoriteRouteDto>> resp = apiClient.getRestApi()
                .getFavoriteRoutes("id,route_id", "created_at.desc")
                .execute();
        Set<String> ids = new HashSet<>();
        if (resp.isSuccessful() && resp.body() != null) {
            for (CatalogModels.FavoriteRouteDto item : resp.body()) {
                ids.add(item.routeId);
            }
        }
        return ids;
    }

    public boolean toggleFavoriteRoute(String routeId) throws Exception {
        if (AppConfig.isDemoMode()) {
            if (demoFavoriteIds.contains(routeId)) {
                demoFavoriteIds.remove(routeId);
                return false;
            }
            demoFavoriteIds.add(routeId);
            return true;
        }
        Set<String> current = getFavoriteRouteIds();
        if (current.contains(routeId)) {
            apiClient.getRestApi().deleteFavoriteRoute("eq." + routeId).execute();
            return false;
        }
        Map<String, Object> body = new HashMap<>();
        body.put("user_id", sessionManager.getUserId());
        body.put("route_id", routeId);
        apiClient.getRestApi().addFavoriteRoute(body).execute();
        return true;
    }

    public List<CatalogModels.ClassScheduleDto> getSchedulesOfflineFirst() {
        if (!AppConfig.isDemoMode()) {
            try {
                Response<List<CatalogModels.ClassScheduleDto>> resp = apiClient.getRestApi()
                        .getSchedule("*,campuses(id,code,name,address,lat,lng,is_verified)", "day_of_week.asc,start_time.asc")
                        .execute();
                if (resp.isSuccessful() && resp.body() != null) {
                    List<CachedScheduleEntity> entities = new ArrayList<>();
                    for (CatalogModels.ClassScheduleDto item : resp.body()) {
                        entities.add(new CachedScheduleEntity(
                                item.id,
                                item.subjectName,
                                item.dayOfWeek,
                                item.startTime,
                                item.endTime,
                                item.campusId,
                                item.campus != null ? item.campus.name : "",
                                item.room
                        ));
                    }
                    dao.clearSchedules();
                    dao.upsertSchedules(entities);
                    return resp.body();
                }
            } catch (Exception ignored) {
                // Fall back to Room cache when offline
            }
        }

        List<CachedScheduleEntity> cached = dao.getAllSchedules();
        if (cached.isEmpty() && AppConfig.isDemoMode()) {
            List<CachedScheduleEntity> seed = new ArrayList<>();
            seed.add(new CachedScheduleEntity(
                    "demo-sch-1", "Lập trình di động", 1, "08:30:00", "10:30:00",
                    "c1000000-0000-4000-8000-000000000004", "Thu Duc Campus (Khu E)", "E1-04.01"
            ));
            seed.add(new CachedScheduleEntity(
                    "demo-sch-2", "Mạng máy tính", 3, "07:30:00", "09:30:00",
                    "c1000000-0000-4000-8000-000000000001", "Saigon Campus (Khu A, B)", "A-02.01"
            ));
            dao.upsertSchedules(seed);
            cached = seed;
        }

        List<CatalogModels.ClassScheduleDto> out = new ArrayList<>();
        for (CachedScheduleEntity e : cached) {
            CatalogModels.ClassScheduleDto dto = new CatalogModels.ClassScheduleDto();
            dto.id = e.id;
            dto.subjectName = e.subjectName;
            dto.dayOfWeek = e.dayOfWeek;
            dto.startTime = e.startTime;
            dto.endTime = e.endTime;
            dto.campusId = e.campusId;
            dto.room = e.room;
            CatalogModels.CampusDto c = new CatalogModels.CampusDto();
            c.id = e.campusId;
            c.name = e.campusName;
            dto.campus = c;
            out.add(dto);
        }
        return out;
    }

    public void saveSchedule(CatalogModels.ClassScheduleDto item, String campusName) throws Exception {
        String id = item.id != null && !item.id.isEmpty() ? item.id : UUID.randomUUID().toString();
        if (!AppConfig.isDemoMode()) {
            Map<String, Object> body = new HashMap<>();
            body.put("user_id", sessionManager.getUserId());
            body.put("subject_name", item.subjectName);
            body.put("day_of_week", item.dayOfWeek);
            body.put("start_time", item.startTime);
            body.put("end_time", item.endTime);
            body.put("campus_id", item.campusId);
            body.put("room", item.room);

            if (item.id != null && !item.id.isEmpty()) {
                apiClient.getRestApi().updateSchedule("eq." + item.id, body).execute();
            } else {
                Response<List<CatalogModels.ClassScheduleDto>> resp = apiClient.getRestApi().createSchedule(body).execute();
                if (resp.isSuccessful() && resp.body() != null && !resp.body().isEmpty()) {
                    id = resp.body().get(0).id;
                }
            }
        }

        List<CachedScheduleEntity> single = new ArrayList<>();
        single.add(new CachedScheduleEntity(
                id, item.subjectName, item.dayOfWeek, item.startTime, item.endTime,
                item.campusId, campusName, item.room
        ));
        dao.upsertSchedules(single);
    }

    public void deleteSchedule(String id) throws Exception {
        if (!AppConfig.isDemoMode()) {
            apiClient.getRestApi().deleteSchedule("eq." + id).execute();
        }
        dao.deleteScheduleById(id);
    }

    public void saveDefaultHome(String label, String address, double lat, double lng) throws Exception {
        if (AppConfig.isDemoMode()) {
            return;
        }
        Map<String, Object> clear = new HashMap<>();
        clear.put("is_default", false);
        apiClient.getRestApi().clearDefaultPlace("eq." + sessionManager.getUserId(), "eq.true", clear).execute();

        Map<String, Object> body = new HashMap<>();
        body.put("user_id", sessionManager.getUserId());
        body.put("label", label);
        body.put("address", address);
        body.put("lat", lat);
        body.put("lng", lng);
        body.put("is_default", true);
        apiClient.getRestApi().createSavedPlace(body).execute();
    }

    public void updateBufferMinutes(int minutes) throws Exception {
        int clamped = TimeUtils.clampBufferMinutes(minutes);
        sessionManager.setBufferMinutes(clamped);
        if (!AppConfig.isDemoMode()) {
            Map<String, Object> patch = new HashMap<>();
            patch.put("buffer_minutes", clamped);
            apiClient.getRestApi().updateProfile("eq." + sessionManager.getUserId(), patch).execute();
        }
    }

    public void updateDarkMode(boolean darkMode) {
        sessionManager.setDarkMode(darkMode);
        if (!AppConfig.isDemoMode()) {
            try {
                Map<String, Object> patch = new HashMap<>();
                patch.put("dark_mode", darkMode);
                apiClient.getRestApi().updateProfile("eq." + sessionManager.getUserId(), patch).execute();
            } catch (Exception ignored) {
                // Local preference already persisted
            }
        }
    }

    public RecommendationModels.RecommendRoutesResponse recommendRoutes(int dayOfWeek, int demoScenarioIndex) throws Exception {
        int buffer = sessionManager.getBufferMinutes();
        if (AppConfig.isDemoMode()) {
            int safeIdx = Math.max(0, Math.min(DEMO_SCENARIO_FILES.length - 1, demoScenarioIndex));
            String json = FixtureLoader.readAssetJson(appContext, DEMO_SCENARIO_FILES[safeIdx]);
            RecommendationModels.RecommendRoutesResponse parsed =
                    gson.fromJson(json, RecommendationModels.RecommendRoutesResponse.class);
            adjustDemoBuffer(parsed, buffer);
            parsed.dayOfWeek = dayOfWeek;
            dao.upsertRecommendation(new CachedRecommendationEntity(dayOfWeek, gson.toJson(parsed), System.currentTimeMillis()));
            return parsed;
        }

        try {
            Response<RecommendationModels.RecommendRoutesResponse> resp = apiClient.getRestApi()
                    .recommendRoutes(new RecommendationModels.RecommendRoutesRequest(dayOfWeek, buffer))
                    .execute();
            if (resp.isSuccessful() && resp.body() != null) {
                dao.upsertRecommendation(new CachedRecommendationEntity(
                        dayOfWeek, gson.toJson(resp.body()), System.currentTimeMillis()
                ));
                return resp.body();
            }
        } catch (Exception ignored) {
            // Fall through to Room offline cache
        }

        CachedRecommendationEntity cached = dao.getRecommendationForDay(dayOfWeek);
        if (cached != null && cached.payloadJson != null) {
            return gson.fromJson(cached.payloadJson, RecommendationModels.RecommendRoutesResponse.class);
        }
        throw new IllegalStateException("Không thể tải đề xuất tuyến (kiểm tra kết nối mạng).");
    }

    private void adjustDemoBuffer(RecommendationModels.RecommendRoutesResponse resp, int targetBuffer) {
        if (resp == null || resp.sessions == null) return;
        int clamped = TimeUtils.clampBufferMinutes(targetBuffer);
        int delta = clamped - resp.effectiveBufferMinutes;
        resp.effectiveBufferMinutes = clamped;
        if (delta == 0) return;

        for (RecommendationModels.SessionRecommendationDto s : resp.sessions) {
            if (s.bestOption != null && "bus".equals(s.bestOption.mode)) {
                s.bestOption.bufferMinutes = clamped;
                s.bestOption.totalMinutes = Math.max(1, s.bestOption.totalMinutes + delta);
                s.requiredMinutes = s.bestOption.totalMinutes;
                LocalTime start = TimeUtils.parsePostgresTime(s.startTime);
                if (start != null) {
                    LocalTime dep = start.minusMinutes(s.bestOption.totalMinutes);
                    s.latestDepartureTime = String.format("%02d:%02d:00", dep.getHour(), dep.getMinute());
                }
            }
            if (s.backupOptions != null) {
                for (RecommendationModels.RouteOptionDto alt : s.backupOptions) {
                    if ("bus".equals(alt.mode)) {
                        alt.bufferMinutes = clamped;
                        alt.totalMinutes = Math.max(1, alt.totalMinutes + delta);
                    }
                }
            }
        }
    }
}
