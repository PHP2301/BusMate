package com.nextgenminds.hutechbusmate.data.model;

import com.google.gson.annotations.SerializedName;

import java.util.ArrayList;
import java.util.List;

/**
 * RPC recommend_routes request & response DTOs matching docs/api.md v1 verbatim.
 */
public final class RecommendationModels {

    private RecommendationModels() {
    }

    public static class RecommendRoutesRequest {
        @SerializedName("p_day_of_week")
        public final int dayOfWeek;

        @SerializedName("p_buffer_minutes")
        public final Integer bufferMinutes;

        public RecommendRoutesRequest(int dayOfWeek, Integer bufferMinutes) {
            this.dayOfWeek = dayOfWeek;
            this.bufferMinutes = bufferMinutes;
        }
    }

    public static class RecommendRoutesResponse {
        @SerializedName("day_of_week")
        public int dayOfWeek;

        public String timezone;

        @SerializedName("effective_buffer_minutes")
        public int effectiveBufferMinutes;

        @SerializedName("has_default_home")
        public boolean hasDefaultHome;

        @SerializedName("direct_routes_only")
        public boolean directRoutesOnly;

        public List<SessionRecommendationDto> sessions = new ArrayList<>();
    }

    public static class SessionRecommendationDto {
        @SerializedName("schedule_id")
        public String scheduleId;

        @SerializedName("subject_name")
        public String subjectName;

        @SerializedName("start_time")
        public String startTime;

        @SerializedName("end_time")
        public String endTime;

        public String room;

        public OriginInfoDto origin;

        @SerializedName("destination_campus")
        public CatalogModels.CampusDto destinationCampus;

        @SerializedName("same_campus")
        public boolean sameCampus;

        @SerializedName("best_option")
        public RouteOptionDto bestOption;

        @SerializedName("backup_options")
        public List<RouteOptionDto> backupOptions = new ArrayList<>();

        @SerializedName("latest_departure_time")
        public String latestDepartureTime;

        @SerializedName("late_risk_warning")
        public boolean lateRiskWarning;

        @SerializedName("gap_minutes")
        public Integer gapMinutes;

        @SerializedName("required_minutes")
        public Integer requiredMinutes;

        public String reason;
    }

    public static class OriginInfoDto {
        public String type;
        public String label;
        public double lat;
        public double lng;
        @SerializedName("is_verified")
        public boolean isVerified;
    }

    public static class RouteOptionDto {
        public String mode;

        @SerializedName("route_id")
        public String routeId;

        @SerializedName("route_code")
        public String routeCode;

        @SerializedName("route_name")
        public String routeName;

        @SerializedName("source_note")
        public String sourceNote;

        @SerializedName("board_stop")
        public StopInfoDto boardStop;

        @SerializedName("alight_stop")
        public StopInfoDto alightStop;

        @SerializedName("walk_to_stop_minutes")
        public int walkToStopMinutes;

        @SerializedName("wait_minutes")
        public int waitMinutes;

        @SerializedName("in_vehicle_minutes")
        public int inVehicleMinutes;

        @SerializedName("walk_to_campus_minutes")
        public int walkToCampusMinutes;

        @SerializedName("buffer_minutes")
        public int bufferMinutes;

        @SerializedName("total_walk_minutes")
        public int totalWalkMinutes;

        @SerializedName("total_minutes")
        public int totalMinutes;

        @SerializedName("is_sample_data")
        public boolean isSampleData;
    }

    public static class StopInfoDto {
        public String id;

        @SerializedName("stop_order")
        public int stopOrder;

        public String name;
        public double lat;
        public double lng;

        @SerializedName("distance_meters")
        public double distanceMeters;

        @SerializedName("is_verified")
        public boolean isVerified;
    }
}
