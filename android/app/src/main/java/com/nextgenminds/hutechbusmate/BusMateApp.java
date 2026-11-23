package com.nextgenminds.hutechbusmate;

import android.app.Application;
import android.app.NotificationChannel;
import android.app.NotificationManager;

import androidx.appcompat.app.AppCompatDelegate;

import com.nextgenminds.hutechbusmate.util.SessionManager;

import org.osmdroid.config.Configuration;

import java.io.File;

/**
 * Application entry point configuring osmdroid tile cache, DayNight mode, and notification channel.
 */
public class BusMateApp extends Application {

    public static final String REMINDER_CHANNEL_ID = "busmate_departure_reminders";

    @Override
    public void onCreate() {
        super.onCreate();
        configureOsmdroid();
        createReminderChannel();

        SessionManager sessionManager = new SessionManager(this);
        AppCompatDelegate.setDefaultNightMode(
                sessionManager.isDarkMode()
                        ? AppCompatDelegate.MODE_NIGHT_YES
                        : AppCompatDelegate.MODE_NIGHT_NO
        );
    }

    private void configureOsmdroid() {
        Configuration.getInstance().setUserAgentValue(BuildConfig.APPLICATION_ID);
        File basePath = new File(getCacheDir(), "osmdroid");
        File tileCache = new File(basePath, "tiles");
        Configuration.getInstance().setOsmdroidBasePath(basePath);
        Configuration.getInstance().setOsmdroidTileCache(tileCache);
    }

    private void createReminderChannel() {
        NotificationChannel channel = new NotificationChannel(
                REMINDER_CHANNEL_ID,
                getString(R.string.reminder_channel_name),
                NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription(getString(R.string.reminder_channel_desc));
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.createNotificationChannel(channel);
        }
    }
}
