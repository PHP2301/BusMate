package com.nextgenminds.hutechbusmate.ui.places;

import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;

import com.nextgenminds.hutechbusmate.data.repository.BusMateRepository;
import com.nextgenminds.hutechbusmate.databinding.FragmentPlacesBinding;

import org.osmdroid.events.MapEventsReceiver;
import org.osmdroid.tileprovider.tilesource.TileSourceFactory;
import org.osmdroid.util.GeoPoint;
import org.osmdroid.views.overlay.MapEventsOverlay;
import org.osmdroid.views.overlay.Marker;

import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Interactive osmdroid map screen letting students tap to pick their default home origin.
 */
public class PlacesFragment extends Fragment {

    private FragmentPlacesBinding binding;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private double pickedLat = 10.801727;
    private double pickedLng = 106.714498;
    private Marker homeMarker;

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentPlacesBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);

        binding.placePickerMap.setTileSource(TileSourceFactory.MAPNIK);
        binding.placePickerMap.setMultiTouchControls(true);
        binding.placePickerMap.getController().setZoom(14.0);
        GeoPoint start = new GeoPoint(pickedLat, pickedLng);
        binding.placePickerMap.getController().setCenter(start);

        homeMarker = new Marker(binding.placePickerMap);
        homeMarker.setPosition(start);
        homeMarker.setTitle("Nơi ở mặc định");
        binding.placePickerMap.getOverlays().add(homeMarker);

        MapEventsOverlay tapOverlay = new MapEventsOverlay(new MapEventsReceiver() {
            @Override
            public boolean singleTapConfirmedHelper(GeoPoint p) {
                pickedLat = p.getLatitude();
                pickedLng = p.getLongitude();
                homeMarker.setPosition(p);
                binding.placePickerMap.invalidate();
                updateCoordsText();
                return true;
            }

            @Override
            public boolean longPressHelper(GeoPoint p) {
                return false;
            }
        });
        binding.placePickerMap.getOverlays().add(0, tapOverlay);
        updateCoordsText();

        BusMateRepository repo = BusMateRepository.getInstance(requireContext());
        binding.btnSavePlace.setOnClickListener(v -> {
            String label = binding.etPlaceLabel.getText().toString().trim();
            String address = binding.etPlaceAddress.getText().toString().trim();
            if (label.isEmpty()) {
                Toast.makeText(requireContext(), "Nhập tên nơi ở.", Toast.LENGTH_SHORT).show();
                return;
            }
            executor.execute(() -> {
                try {
                    repo.saveDefaultHome(label, address, pickedLat, pickedLng);
                    requireActivity().runOnUiThread(() ->
                            Toast.makeText(requireContext(), "Đã lưu nơi ở mặc định.", Toast.LENGTH_SHORT).show());
                } catch (Exception ex) {
                    requireActivity().runOnUiThread(() ->
                            Toast.makeText(requireContext(), "Lỗi lưu nơi ở: " + ex.getMessage(), Toast.LENGTH_SHORT).show());
                }
            });
        });
    }

    private void updateCoordsText() {
        binding.tvPickedCoords.setText(String.format(Locale.US, "Tọa độ đã chọn: %.5f, %.5f", pickedLat, pickedLng));
    }

    @Override
    public void onResume() {
        super.onResume();
        if (binding != null) binding.placePickerMap.onResume();
    }

    @Override
    public void onPause() {
        super.onPause();
        if (binding != null) binding.placePickerMap.onPause();
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        binding = null;
        executor.shutdown();
    }
}
