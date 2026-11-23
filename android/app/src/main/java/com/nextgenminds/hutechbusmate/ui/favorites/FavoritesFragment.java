package com.nextgenminds.hutechbusmate.ui.favorites;

import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.nextgenminds.hutechbusmate.data.model.CatalogModels;
import com.nextgenminds.hutechbusmate.data.repository.BusMateRepository;
import com.nextgenminds.hutechbusmate.databinding.FragmentFavoritesBinding;
import com.nextgenminds.hutechbusmate.databinding.ItemRouteRowBinding;
import com.nextgenminds.hutechbusmate.util.TimeUtils;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Favorite bus routes screen displaying sample routes and bookmark toggle.
 */
public class FavoritesFragment extends Fragment {

    private FragmentFavoritesBinding binding;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final List<CatalogModels.BusRouteDto> routes = new ArrayList<>();
    private final Set<String> favoriteIds = new HashSet<>();
    private RouteAdapter adapter;

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentFavoritesBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        adapter = new RouteAdapter();
        binding.rvFavorites.setLayoutManager(new LinearLayoutManager(requireContext()));
        binding.rvFavorites.setAdapter(adapter);
        loadData();
    }

    private void loadData() {
        BusMateRepository repo = BusMateRepository.getInstance(requireContext());
        executor.execute(() -> {
            try {
                List<CatalogModels.BusRouteDto> loadedRoutes = repo.getBusRoutes();
                Set<String> loadedFavs = repo.getFavoriteRouteIds();
                requireActivity().runOnUiThread(() -> {
                    routes.clear();
                    routes.addAll(loadedRoutes);
                    favoriteIds.clear();
                    favoriteIds.addAll(loadedFavs);
                    adapter.notifyDataSetChanged();
                });
            } catch (Exception ex) {
                requireActivity().runOnUiThread(() ->
                        Toast.makeText(requireContext(), ex.getMessage(), Toast.LENGTH_SHORT).show());
            }
        });
    }

    private class RouteAdapter extends RecyclerView.Adapter<RouteAdapter.Holder> {
        @NonNull
        @Override
        public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
            return new Holder(ItemRouteRowBinding.inflate(
                    LayoutInflater.from(parent.getContext()), parent, false
            ));
        }

        @Override
        public void onBindViewHolder(@NonNull Holder holder, int position) {
            CatalogModels.BusRouteDto r = routes.get(position);
            boolean isFav = favoriteIds.contains(r.id);
            holder.b.tvRouteCode.setText(r.routeCode);
            holder.b.tvRouteName.setText(r.name);
            holder.b.tvRouteSchedule.setText(
                    TimeUtils.formatHHMM(r.firstTripTime) + " – " + TimeUtils.formatHHMM(r.lastTripTime)
                            + " • Giãn cách " + r.headwayMinutes + " phút\n" + r.sourceNote
            );
            holder.b.btnToggleFav.setText(isFav ? "★ Đang yêu thích" : "☆ Lưu yêu thích");
            holder.b.btnToggleFav.setOnClickListener(v -> {
                BusMateRepository repo = BusMateRepository.getInstance(requireContext());
                executor.execute(() -> {
                    try {
                        boolean added = repo.toggleFavoriteRoute(r.id);
                        requireActivity().runOnUiThread(() -> {
                            if (added) favoriteIds.add(r.id);
                            else favoriteIds.remove(r.id);
                            notifyItemChanged(holder.getBindingAdapterPosition());
                        });
                    } catch (Exception ignored) {
                    }
                });
            });
        }

        @Override
        public int getItemCount() {
            return routes.size();
        }

        class Holder extends RecyclerView.ViewHolder {
            final ItemRouteRowBinding b;

            Holder(ItemRouteRowBinding b) {
                super(b.getRoot());
                this.b = b;
            }
        }
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        binding = null;
        executor.shutdown();
    }
}
