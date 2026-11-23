package com.nextgenminds.hutechbusmate.data.local;

import androidx.room.Entity;
import androidx.room.PrimaryKey;

/**
 * Offline Room cache storing the latest recommend_routes JSON payload per ISO day_of_week (1-7).
 */
@Entity(tableName = "cached_recommendations")
public class CachedRecommendationEntity {

    @PrimaryKey
    public int dayOfWeek;

    public String payloadJson;
    public long updatedAtEpochMs;

    public CachedRecommendationEntity(int dayOfWeek, String payloadJson, long updatedAtEpochMs) {
        this.dayOfWeek = dayOfWeek;
        this.payloadJson = payloadJson;
        this.updatedAtEpochMs = updatedAtEpochMs;
    }
}
