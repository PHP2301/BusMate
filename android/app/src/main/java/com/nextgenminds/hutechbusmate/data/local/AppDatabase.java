package com.nextgenminds.hutechbusmate.data.local;

import android.content.Context;

import androidx.room.Database;
import androidx.room.Room;
import androidx.room.RoomDatabase;

/**
 * Singleton Room database providing offline cache for class schedules and latest route recommendations.
 */
@Database(
        entities = {CachedScheduleEntity.class, CachedRecommendationEntity.class},
        version = 1,
        exportSchema = false
)
public abstract class AppDatabase extends RoomDatabase {

    private static volatile AppDatabase instance;

    public abstract BusMateDao busMateDao();

    public static AppDatabase getInstance(Context context) {
        if (instance == null) {
            synchronized (AppDatabase.class) {
                if (instance == null) {
                    instance = Room.databaseBuilder(
                            context.getApplicationContext(),
                            AppDatabase.class,
                            "hutech_busmate_cache.db"
                    ).build();
                }
            }
        }
        return instance;
    }
}
