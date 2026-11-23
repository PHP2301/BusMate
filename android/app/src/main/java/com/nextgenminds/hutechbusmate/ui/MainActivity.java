package com.nextgenminds.hutechbusmate.ui;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.Fragment;

import com.nextgenminds.hutechbusmate.R;
import com.nextgenminds.hutechbusmate.data.repository.BusMateRepository;
import com.nextgenminds.hutechbusmate.databinding.ActivityMainBinding;
import com.nextgenminds.hutechbusmate.ui.auth.AuthActivity;
import com.nextgenminds.hutechbusmate.ui.favorites.FavoritesFragment;
import com.nextgenminds.hutechbusmate.ui.home.HomeFragment;
import com.nextgenminds.hutechbusmate.ui.places.PlacesFragment;
import com.nextgenminds.hutechbusmate.ui.schedule.ScheduleFragment;
import com.nextgenminds.hutechbusmate.ui.settings.SettingsFragment;
import com.nextgenminds.hutechbusmate.util.AppConfig;

/**
 * Main navigation shell with Material 3 BottomNavigationView, Demo Mode banner,
 * and Android 13+ notification permission request for WorkManager bus reminders.
 */
public class MainActivity extends AppCompatActivity {

    private ActivityMainBinding binding;

    private final ActivityResultLauncher<String> notificationPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), isGranted -> {
                // Permission result handled gracefully; reminders check permission before posting
            });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        BusMateRepository repo = BusMateRepository.getInstance(this);
        if (!repo.getSessionManager().isSignedIn()) {
            startActivity(new Intent(this, AuthActivity.class));
            finish();
            return;
        }

        binding = ActivityMainBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        binding.tvDemoBanner.setVisibility(AppConfig.isDemoMode() ? View.VISIBLE : View.GONE);

        requestNotificationPermissionIfNeeded();

        binding.bottomNav.setOnItemSelectedListener(item -> {
            Fragment target;
            int id = item.getItemId();
            if (id == R.id.nav_schedule) {
                target = new ScheduleFragment();
            } else if (id == R.id.nav_places) {
                target = new PlacesFragment();
            } else if (id == R.id.nav_favorites) {
                target = new FavoritesFragment();
            } else if (id == R.id.nav_settings) {
                target = new SettingsFragment();
            } else {
                target = new HomeFragment();
            }
            getSupportFragmentManager()
                    .beginTransaction()
                    .replace(R.id.fragmentContainer, target)
                    .commit();
            return true;
        });

        if (savedInstanceState == null) {
            binding.bottomNav.setSelectedItemId(R.id.nav_home);
        }
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
    }
}
