package com.nextgenminds.hutechbusmate.worker;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import com.nextgenminds.hutechbusmate.BusMateApp;

/**
 * WorkManager worker firing a local departure reminder notification.
 * Note: Exact delivery time may drift by several minutes due to Android WorkManager/Doze policies.
 */
public class BusReminderWorker extends Worker {

    public static final String KEY_SUBJECT = "subject_name";
    public static final String KEY_ROUTE_CODE = "route_code";
    public static final String KEY_DEPARTURE = "latest_departure_time";

    public BusReminderWorker(@NonNull Context context, @NonNull WorkerParameters workerParams) {
        super(context, workerParams);
    }

    @NonNull
    @Override
    public Result doWork() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(getApplicationContext(), Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return Result.success();
            }
        }

        String subject = getInputData().getString(KEY_SUBJECT);
        String routeCode = getInputData().getString(KEY_ROUTE_CODE);
        String departure = getInputData().getString(KEY_DEPARTURE);

        String title = "Đến giờ chuẩn bị lên xe buýt";
        String body = (routeCode != null ? "Tuyến " + routeCode + " • " : "")
                + (subject != null ? subject : "Buổi học HUTECH")
                + (departure != null ? " (xuất phát muộn nhất " + departure + ")" : "");

        NotificationCompat.Builder builder = new NotificationCompat.Builder(
                getApplicationContext(),
                BusMateApp.REMINDER_CHANNEL_ID
        )
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true);

        NotificationManagerCompat.from(getApplicationContext())
                .notify((subject != null ? subject.hashCode() : 1001), builder.build());

        return Result.success();
    }
}
