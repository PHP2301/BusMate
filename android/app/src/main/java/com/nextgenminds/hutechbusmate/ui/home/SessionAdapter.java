package com.nextgenminds.hutechbusmate.ui.home;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.nextgenminds.hutechbusmate.R;
import com.nextgenminds.hutechbusmate.data.model.RecommendationModels;
import com.nextgenminds.hutechbusmate.databinding.ItemSessionCardBinding;
import com.nextgenminds.hutechbusmate.util.TimeUtils;

import java.util.ArrayList;
import java.util.List;

/**
 * RecyclerView Adapter rendering recommended bus routes, backup options,
 * sample-data badges, late-risk banners, and friendly empty states.
 */
public class SessionAdapter extends RecyclerView.Adapter<SessionAdapter.ViewHolder> {

    public interface OnSessionActionListener {
        void onViewMap(RecommendationModels.SessionRecommendationDto session);
        void onScheduleReminder(RecommendationModels.SessionRecommendationDto session);
    }

    private final List<RecommendationModels.SessionRecommendationDto> items = new ArrayList<>();
    private final OnSessionActionListener listener;

    public SessionAdapter(OnSessionActionListener listener) {
        this.listener = listener;
    }

    public void submitList(List<RecommendationModels.SessionRecommendationDto> list) {
        items.clear();
        if (list != null) {
            items.addAll(list);
        }
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        ItemSessionCardBinding binding = ItemSessionCardBinding.inflate(
                LayoutInflater.from(parent.getContext()), parent, false
        );
        return new ViewHolder(binding);
    }

    @Override
    public void onBindViewHolder(@NonNull ViewHolder holder, int position) {
        holder.bind(items.get(position), listener);
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class ViewHolder extends RecyclerView.ViewHolder {
        private final ItemSessionCardBinding b;

        ViewHolder(ItemSessionCardBinding binding) {
            super(binding.getRoot());
            this.b = binding;
        }

        void bind(RecommendationModels.SessionRecommendationDto s, OnSessionActionListener listener) {
            b.tvSubjectName.setText(s.subjectName);
            String campusName = s.destinationCampus != null ? s.destinationCampus.name : "";
            String roomPart = (s.room != null && !s.room.isEmpty()) ? " • Phòng " + s.room : "";
            b.tvClassMeta.setText(
                    TimeUtils.formatHHMM(s.startTime) + " – " + TimeUtils.formatHHMM(s.endTime)
                            + roomPart + " • " + campusName
            );

            if (s.latestDepartureTime != null) {
                b.tvLatestDeparture.setVisibility(View.VISIBLE);
                b.tvLatestDeparture.setText("Xuất phát\n" + TimeUtils.formatHHMM(s.latestDepartureTime));
            } else {
                b.tvLatestDeparture.setVisibility(View.GONE);
            }

            // Late-risk warning banner (obeys exact UX copy when requiredMinutes == null)
            if (s.lateRiskWarning) {
                b.tvLateRiskBanner.setVisibility(View.VISIBLE);
                if (s.requiredMinutes == null) {
                    b.tvLateRiskBanner.setText(R.string.no_direct_bus_between_campuses);
                } else {
                    int gap = s.gapMinutes != null ? s.gapMinutes : 0;
                    int shortfall = Math.max(0, s.requiredMinutes - gap);
                    b.tvLateRiskBanner.setText(
                            "Cảnh báo chuyển cơ sở gấp: nghỉ " + gap + " phút nhưng cần "
                                    + s.requiredMinutes + " phút (thiếu " + shortfall + " phút)."
                    );
                }
            } else {
                b.tvLateRiskBanner.setVisibility(View.GONE);
            }

            RecommendationModels.RouteOptionDto best = s.bestOption;
            if (best != null && "walk_only".equals(best.mode)) {
                b.tvSampleBadge.setVisibility(best.isSampleData ? View.VISIBLE : View.GONE);
                b.tvBestOptionTitle.setText("Cùng cơ sở — Chỉ cần đi bộ (" + best.totalMinutes + " phút)");
                b.tvBestOptionDetail.setText("Không cần bắt xe buýt giữa hai buổi học cùng cơ sở.");
                b.tvBackupOptions.setVisibility(View.GONE);
                b.layoutSessionActions.setVisibility(View.GONE);
            } else if (best != null && "bus".equals(best.mode)) {
                b.tvSampleBadge.setVisibility(best.isSampleData ? View.VISIBLE : View.GONE);
                b.tvBestOptionTitle.setText(
                        "Tốt nhất: " + best.routeCode + " (" + best.totalMinutes + " phút)"
                );
                String boardName = best.boardStop != null ? best.boardStop.name : "";
                String alightName = best.alightStop != null ? best.alightStop.name : "";
                b.tvBestOptionDetail.setText(
                        boardName + " → " + alightName
                                + "\nĐi bộ: " + best.walkToStopMinutes + "+" + best.walkToCampusMinutes
                                + "p • Chờ: " + best.waitMinutes
                                + "p • Trên xe: " + best.inVehicleMinutes
                                + "p • Đệm: " + best.bufferMinutes + "p"
                );

                if (s.backupOptions != null && !s.backupOptions.isEmpty()) {
                    StringBuilder sb = new StringBuilder("Phương án dự phòng:");
                    for (RecommendationModels.RouteOptionDto alt : s.backupOptions) {
                        sb.append("\n• ").append(alt.routeCode)
                                .append(" — ").append(alt.totalMinutes).append(" phút (đi bộ ")
                                .append(alt.totalWalkMinutes).append("p)");
                    }
                    b.tvBackupOptions.setText(sb.toString());
                    b.tvBackupOptions.setVisibility(View.VISIBLE);
                } else {
                    b.tvBackupOptions.setVisibility(View.GONE);
                }

                b.layoutSessionActions.setVisibility(View.VISIBLE);
                b.btnViewMap.setOnClickListener(v -> listener.onViewMap(s));
                b.btnRemind.setOnClickListener(v -> listener.onScheduleReminder(s));
            } else {
                b.tvSampleBadge.setVisibility(View.GONE);
                b.tvBackupOptions.setVisibility(View.GONE);
                b.layoutSessionActions.setVisibility(View.GONE);
                b.tvBestOptionTitle.setText(resolveEmptyTitle(s.reason));
                b.tvBestOptionDetail.setText(resolveEmptyDetail(s.reason));
            }
        }

        private String resolveEmptyTitle(String reason) {
            if ("no_default_home".equals(reason)) {
                return "Chưa thiết lập nơi ở mặc định";
            }
            if ("outside_operating_hours".equals(reason)) {
                return "Ngoài khung giờ hoạt động tuyến mẫu";
            }
            return "Chưa tìm thấy tuyến đi thẳng phù hợp";
        }

        private String resolveEmptyDetail(String reason) {
            if ("no_default_home".equals(reason)) {
                return "Mở mục Nơi ở để chọn vị trí nhà trên bản đồ OpenStreetMap.";
            }
            if ("outside_operating_hours".equals(reason)) {
                return "Giờ lên xe dự kiến nằm ngoài giờ chuyến đầu/cuối của các tuyến mẫu.";
            }
            return "Không có trạm xe buýt mẫu đi thẳng trong bán kính 800 m ở cả hai đầu (MVP v1 chưa tính chuyển tuyến).";
        }
    }
}
