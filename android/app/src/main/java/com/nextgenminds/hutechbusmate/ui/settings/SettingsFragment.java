package com.nextgenminds.hutechbusmate.ui.settings;

import android.content.Intent;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.fragment.app.Fragment;

import com.nextgenminds.hutechbusmate.data.repository.BusMateRepository;
import com.nextgenminds.hutechbusmate.databinding.FragmentSettingsBinding;
import com.nextgenminds.hutechbusmate.ui.auth.AuthActivity;
import com.nextgenminds.hutechbusmate.util.TimeUtils;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Settings screen managing personal buffer_minutes (5-20 clamped client-side),
 * DayNight theme preference, and account sign-out.
 */
public class SettingsFragment extends Fragment {

    private FragmentSettingsBinding binding;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentSettingsBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        BusMateRepository repo = BusMateRepository.getInstance(requireContext());

        int savedBuffer = repo.getSessionManager().getBufferMinutes();
        binding.sliderBuffer.setValue(savedBuffer);
        binding.tvBufferLabel.setText("Thời gian đệm an toàn: " + savedBuffer + " phút");

        binding.sliderBuffer.addOnChangeListener((slider, value, fromUser) -> {
            int clamped = TimeUtils.clampBufferMinutes(Math.round(value));
            binding.tvBufferLabel.setText("Thời gian đệm an toàn: " + clamped + " phút");
        });

        binding.btnSaveBuffer.setOnClickListener(v -> {
            int clamped = TimeUtils.clampBufferMinutes(Math.round(binding.sliderBuffer.getValue()));
            executor.execute(() -> {
                try {
                    repo.updateBufferMinutes(clamped);
                    requireActivity().runOnUiThread(() ->
                            Toast.makeText(requireContext(), "Đã lưu thời gian đệm: " + clamped + " phút.", Toast.LENGTH_SHORT).show());
                } catch (Exception ex) {
                    requireActivity().runOnUiThread(() ->
                            Toast.makeText(requireContext(), "Lỗi lưu: " + ex.getMessage(), Toast.LENGTH_SHORT).show());
                }
            });
        });

        binding.switchDarkMode.setChecked(repo.getSessionManager().isDarkMode());
        binding.switchDarkMode.setOnCheckedChangeListener((buttonView, isChecked) -> {
            executor.execute(() -> repo.updateDarkMode(isChecked));
            AppCompatDelegate.setDefaultNightMode(
                    isChecked ? AppCompatDelegate.MODE_NIGHT_YES : AppCompatDelegate.MODE_NIGHT_NO
            );
        });

        binding.btnAccountAction.setOnClickListener(v -> executor.execute(() -> {
            repo.signOut();
            requireActivity().runOnUiThread(() -> {
                Intent intent = new Intent(requireContext(), AuthActivity.class);
                intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                startActivity(intent);
            });
        }));
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        binding = null;
        executor.shutdown();
    }
}
