package com.nextgenminds.hutechbusmate.ui.schedule;

import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.lifecycle.ViewModelProvider;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.nextgenminds.hutechbusmate.data.model.CatalogModels;
import com.nextgenminds.hutechbusmate.databinding.FragmentScheduleBinding;
import com.nextgenminds.hutechbusmate.databinding.ItemScheduleRowBinding;
import com.nextgenminds.hutechbusmate.util.TimeUtils;

import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Class schedule CRUD screen (add, edit, delete weekly timetable entries).
 */
public class ScheduleFragment extends Fragment {

    private FragmentScheduleBinding binding;
    private ScheduleViewModel viewModel;
    private final List<CatalogModels.CampusDto> campusList = new ArrayList<>();
    private String editingId = null;

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentScheduleBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        viewModel = new ViewModelProvider(this).get(ScheduleViewModel.class);

        String[] days = new String[]{"Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"};
        binding.spScheduleDay.setAdapter(new ArrayAdapter<>(
                requireContext(), android.R.layout.simple_spinner_dropdown_item, days
        ));

        ScheduleListAdapter adapter = new ScheduleListAdapter();
        binding.rvSchedule.setLayoutManager(new LinearLayoutManager(requireContext()));
        binding.rvSchedule.setAdapter(adapter);

        viewModel.getCampuses().observe(getViewLifecycleOwner(), list -> {
            campusList.clear();
            if (list != null) campusList.addAll(list);
            binding.spCampus.setAdapter(new ArrayAdapter<>(
                    requireContext(), android.R.layout.simple_spinner_dropdown_item, campusList
            ));
        });

        viewModel.getSchedules().observe(getViewLifecycleOwner(), adapter::submit);

        viewModel.getStatusMessage().observe(getViewLifecycleOwner(), msg -> {
            if (msg != null && !msg.isEmpty()) {
                Toast.makeText(requireContext(), msg, Toast.LENGTH_SHORT).show();
            }
        });

        binding.btnSaveSchedule.setOnClickListener(v -> handleSave());
        viewModel.loadInitial();
    }

    private void handleSave() {
        String subject = binding.etSubjectName.getText().toString().trim();
        String startRaw = binding.etStartTime.getText().toString().trim();
        String endRaw = binding.etEndTime.getText().toString().trim();
        String room = binding.etRoom.getText().toString().trim();

        LocalTime start = TimeUtils.parsePostgresTime(startRaw);
        LocalTime end = TimeUtils.parsePostgresTime(endRaw);
        if (subject.isEmpty() || start == null || end == null || !start.isBefore(end)) {
            Toast.makeText(requireContext(), "Nhập tên môn và giờ hợp lệ (HH:mm, bắt đầu < kết thúc).", Toast.LENGTH_SHORT).show();
            return;
        }
        if (campusList.isEmpty()) {
            return;
        }

        CatalogModels.CampusDto selectedCampus = campusList.get(binding.spCampus.getSelectedItemPosition());
        CatalogModels.ClassScheduleDto dto = new CatalogModels.ClassScheduleDto();
        dto.id = editingId;
        dto.subjectName = subject;
        dto.dayOfWeek = binding.spScheduleDay.getSelectedItemPosition() + 1;
        dto.startTime = TimeUtils.toPostgresTime(startRaw);
        dto.endTime = TimeUtils.toPostgresTime(endRaw);
        dto.campusId = selectedCampus.id;
        dto.room = room;

        viewModel.saveSchedule(dto, selectedCampus.name);
        editingId = null;
        binding.etSubjectName.setText("");
        binding.etRoom.setText("");
        binding.btnSaveSchedule.setText("Lưu buổi học");
    }

    private class ScheduleListAdapter extends RecyclerView.Adapter<ScheduleListAdapter.RowHolder> {
        private final List<CatalogModels.ClassScheduleDto> rows = new ArrayList<>();

        void submit(List<CatalogModels.ClassScheduleDto> items) {
            rows.clear();
            if (items != null) rows.addAll(items);
            notifyDataSetChanged();
        }

        @NonNull
        @Override
        public RowHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
            return new RowHolder(ItemScheduleRowBinding.inflate(
                    LayoutInflater.from(parent.getContext()), parent, false
            ));
        }

        @Override
        public void onBindViewHolder(@NonNull RowHolder holder, int position) {
            CatalogModels.ClassScheduleDto item = rows.get(position);
            holder.b.tvRowSubject.setText(item.subjectName);
            String campus = item.campus != null ? item.campus.name : "";
            holder.b.tvRowDetail.setText(
                    TimeUtils.getDayLabel(item.dayOfWeek) + " • "
                            + TimeUtils.formatHHMM(item.startTime) + "–" + TimeUtils.formatHHMM(item.endTime)
                            + " • " + campus
            );
            holder.b.btnEditRow.setOnClickListener(v -> {
                editingId = item.id;
                binding.etSubjectName.setText(item.subjectName);
                binding.spScheduleDay.setSelection(Math.max(0, item.dayOfWeek - 1));
                binding.etStartTime.setText(TimeUtils.formatHHMM(item.startTime));
                binding.etEndTime.setText(TimeUtils.formatHHMM(item.endTime));
                binding.etRoom.setText(item.room != null ? item.room : "");
                binding.btnSaveSchedule.setText("Cập nhật buổi học");
            });
            holder.b.btnDeleteRow.setOnClickListener(v -> viewModel.deleteSchedule(item.id));
        }

        @Override
        public int getItemCount() {
            return rows.size();
        }

        class RowHolder extends RecyclerView.ViewHolder {
            final ItemScheduleRowBinding b;

            RowHolder(ItemScheduleRowBinding b) {
                super(b.getRoot());
                this.b = b;
            }
        }
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        binding = null;
    }
}
