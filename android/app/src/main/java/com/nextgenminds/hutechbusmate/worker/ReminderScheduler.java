package com.nextgenminds.hutechbusmate.worker;

import android.content.Context;

import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import com.nextgenminds.hutechbusmate.util.TimeUtils;

import java.util.concurrent.TimeUnit;

/**
 * Schedules deduplicated WorkManager departure reminders based on latest_departure_time.
 */
public final class ReminderScheduler {

    private ReminderScheduler() {
    }

    public static boolean scheduleBusReminder(
            Context context,
            String scheduleId,
            String subjectName,
            String routeCode,
            String latestDepartureTime
    ) {
        long delayMs = TimeUtils.computeDelayMillisUntilDeparture(latestDepartureTime, 5);
        if (delayMs < 0) {
            return false;
        }

        Data input = new Data.Builder()
                .putString(BusReminderWorker.KEY_SUBJECT, subjectName)
                .putString(BusReminderWorker.KEY_ROUTE_CODE, routeCode)
                .putString(BusReminderWorker.KEY_DEPARTURE, TimeUtils.formatHHMM(latestDepartureTime))
                .build();

        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(BusReminderWorker.class)
                .setInitialDelay(delayMs, TimeUnit.MILLISECONDS)
                .setInputData(input)
                .build();

        String uniqueName = "bus_reminder_" + (scheduleId != null ? scheduleId : subjectName);
        WorkManager.getInstance(context.getApplicationContext())
                .enqueueUniqueWork(uniqueName, ExistingWorkPolicy.REPLACE, request);
        return true;
    }
}
