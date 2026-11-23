package com.nextgenminds.hutechbusmate.data.local;

import androidx.room.Dao;
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;

import java.util.List;

@Dao
public interface BusMateDao {

    @Query("SELECT * FROM cached_schedule ORDER BY dayOfWeek ASC, startTime ASC")
    List<CachedScheduleEntity> getAllSchedules();

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void upsertSchedules(List<CachedScheduleEntity> items);

    @Query("DELETE FROM cached_schedule")
    void clearSchedules();

    @Query("DELETE FROM cached_schedule WHERE id = :id")
    void deleteScheduleById(String id);

    @Query("SELECT * FROM cached_recommendations WHERE dayOfWeek = :dayOfWeek LIMIT 1")
    CachedRecommendationEntity getRecommendationForDay(int dayOfWeek);

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void upsertRecommendation(CachedRecommendationEntity item);
}
