package com.nextgenminds.hutechbusmate.data.local;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

/**
 * Offline Room cache entry for class_schedule items.
 */
@Entity(tableName = "cached_schedule")
public class CachedScheduleEntity {

    @PrimaryKey
    @NonNull
    public String id;

    public String subjectName;
    public int dayOfWeek;
    public String startTime;
    public String endTime;
    public String campusId;
    public String campusName;
    public String room;

    public CachedScheduleEntity(
            @NonNull String id,
            String subjectName,
            int dayOfWeek,
            String startTime,
            String endTime,
            String campusId,
            String campusName,
            String room
    ) {
        this.id = id;
        this.subjectName = subjectName;
        this.dayOfWeek = dayOfWeek;
        this.startTime = startTime;
        this.endTime = endTime;
        this.campusId = campusId;
        this.campusName = campusName;
        this.room = room;
    }
}
