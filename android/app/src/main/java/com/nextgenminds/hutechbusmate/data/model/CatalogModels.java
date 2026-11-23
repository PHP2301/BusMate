package com.nextgenminds.hutechbusmate.data.model;

import com.google.gson.annotations.SerializedName;

/**
 * REST entity DTOs aligned strictly with docs/api.md v1.
 */
public final class CatalogModels {

    private CatalogModels() {
    }

    public static class ProfileDto {
        public String id;
        @SerializedName("full_name")
        public String fullName;
        @SerializedName("student_code")
        public String studentCode;
        @SerializedName("buffer_minutes")
        public int bufferMinutes = 10;
        @SerializedName("dark_mode")
        public boolean darkMode;
    }

    public static class CampusDto {
        public String id;
        public String code;
        public String name;
        public String address;
        public double lat;
        public double lng;
        @SerializedName("is_verified")
        public boolean isVerified;

        @Override
        public String toString() {
            return code + " - " + name;
        }
    }

    public static class BusRouteDto {
        public String id;
        @SerializedName("route_code")
        public String routeCode;
        public String name;
        @SerializedName("first_trip_time")
        public String firstTripTime;
        @SerializedName("last_trip_time")
        public String lastTripTime;
        @SerializedName("headway_minutes")
        public int headwayMinutes;
        @SerializedName("source_note")
        public String sourceNote;
    }

    public static class ClassScheduleDto {
        public String id;
        @SerializedName("user_id")
        public String userId;
        @SerializedName("subject_name")
        public String subjectName;
        @SerializedName("day_of_week")
        public int dayOfWeek;
        @SerializedName("start_time")
        public String startTime;
        @SerializedName("end_time")
        public String endTime;
        @SerializedName("campus_id")
        public String campusId;
        public String room;
        @SerializedName("campuses")
        public CampusDto campus;
    }

    public static class SavedPlaceDto {
        public String id;
        @SerializedName("user_id")
        public String userId;
        public String label;
        public String address;
        public double lat;
        public double lng;
        @SerializedName("is_default")
        public boolean isDefault;
    }

    public static class FavoriteRouteDto {
        public String id;
        @SerializedName("user_id")
        public String userId;
        @SerializedName("route_id")
        public String routeId;
        @SerializedName("bus_routes")
        public BusRouteDto busRoute;
    }
}
