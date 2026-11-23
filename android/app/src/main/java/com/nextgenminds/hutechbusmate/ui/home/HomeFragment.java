package com.nextgenminds.hutechbusmate.ui.home;

import android.content.Intent;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.lifecycle.ViewModelProvider;
import androidx.recyclerview.widget.LinearLayoutManager;

import com.google.gson.Gson;
import com.nextgenminds.hutechbusmate.data.model.RecommendationModels;
import com.nextgenminds.hutechbusmate.data.repository.BusMateRepository;
import com.nextgenminds.hutechbusmate.databinding.FragmentHomeBinding;
import com.nextgenminds.hutechbusmate.ui.map.RouteMapActivity;
import com.nextgenminds.hutechbusmate.util.AppConfig;
import com.nextgenminds.hutechbusmate.util.TimeUtils;
import com.nextgenminds.hutechbusmate.worker.ReminderScheduler;

/**
 * Home screen showing daily route recommendations, backup routes, warnings,
 * map entry, and WorkManager bus reminders.
 */
public class HomeFragment extends Fragment {

    private FragmentHomeBinding binding;
    private HomeViewModel viewModel;
    private SessionAdapter adapter;
    private int selectedDay = TimeUtils.getTodayIsoDay();
    private int selectedDemoScenario = 0;
    private final Gson gson = new Gson();

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentHomeBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        viewModel = new ViewModelProvider(this).get(HomeViewModel.class);

        adapter = new SessionAdapter(new SessionAdapter.OnSessionActionListener() {
            @Override
            public void onViewMap(RecommendationModels.SessionRecommendationDto session) {
                Intent intent = new Intent(requireContext(), RouteMapActivity.class);
                intent.putExtra(RouteMapActivity.EXTRA_SESSION_JSON, gson.toJson(session));
                startActivity(intent);
            }

            @Override
            public void onScheduleReminder(RecommendationModels.SessionRecommendationDto session) {
                String routeCode = session.bestOption != null ? session.bestOption.routeCode : "";
                boolean ok = ReminderScheduler.scheduleBusReminder(
                        requireContext(),
                        session.scheduleId,
                        session.subjectName,
                        routeCode,
                        session.latestDepartureTime
                );
                Toast.makeText(
                        requireContext(),
                        ok
                                ? "Đã đặt nhắc giờ lên xe (WorkManager, có thể lệch vài phút)."
                                : "Không có giờ xuất phát hợp lệ để đặt nhắc.",
                        Toast.LENGTH_LONG
                ).show();
            }
        });

        binding.rvSessions.setLayoutManager(new LinearLayoutManager(requireContext()));
        binding.rvSessions.setAdapter(adapter);

        setupSpinners();
        observeViewModel();
        viewModel.loadRecommendations(selectedDay, selectedDemoScenario);
    }

    private void setupSpinners() {
        String[] dayNames = new String[]{"Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"};
        ArrayAdapter<String> dayAdapter = new ArrayAdapter<>(
                requireContext(), android.R.layout.simple_spinner_dropdown_item, dayNames
        );
        binding.spDayOfWeek.setAdapter(dayAdapter);
        binding.spDayOfWeek.setSelection(selectedDay - 1, false);
        binding.spDayOfWeek.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                selectedDay = pos + 1;
                viewModel.loadRecommendations(selectedDay, selectedDemoScenario);
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        });

        if (AppConfig.isDemoMode()) {
            binding.layoutDemoScenario.setVisibility(View.VISIBLE);
            ArrayAdapter<String> demoAdapter = new ArrayAdapter<>(
                    requireContext(),
                    android.R.layout.simple_spinner_dropdown_item,
                    BusMateRepository.DEMO_SCENARIO_LABELS
            );
            binding.spDemoScenario.setAdapter(demoAdapter);
            binding.spDemoScenario.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
                @Override
                public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                    selectedDemoScenario = pos;
                    viewModel.loadRecommendations(selectedDay, selectedDemoScenario);
                }

                @Override
                public void onNothingSelected(AdapterView<?> parent) {
                }
            });
        }
    }

    private void observeViewModel() {
        viewModel.getLoading().observe(getViewLifecycleOwner(), isLoading ->
                binding.progressHome.setVisibility(Boolean.TRUE.equals(isLoading) ? View.VISIBLE : View.GONE));

        viewModel.getError().observe(getViewLifecycleOwner(), err -> {
            if (err != null) {
                binding.tvHomeEmpty.setVisibility(View.VISIBLE);
                binding.tvHomeEmpty.setText(err);
            }
        });

        viewModel.getRecommendations().observe(getViewLifecycleOwner(), res -> {
            if (res == null) return;
            binding.tvHomeMeta.setText(
                    TimeUtils.getDayLabel(res.dayOfWeek)
                            + " • Thời gian đệm: " + res.effectiveBufferMinutes
                            + " phút • Tuyến đi thẳng (v1)"
            );
            if (res.sessions == null || res.sessions.isEmpty()) {
                binding.tvHomeEmpty.setVisibility(View.VISIBLE);
                binding.tvHomeEmpty.setText("Không có buổi học nào trong ngày này. Hãy thêm ở mục Lịch học.");
                adapter.submitList(null);
            } else {
                binding.tvHomeEmpty.setVisibility(View.GONE);
                adapter.submitList(res.sessions);
            }
        });
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        binding = null;
    }
}
