package com.nextgenminds.hutechbusmate.ui.map;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;

import androidx.appcompat.app.AppCompatActivity;

import com.google.gson.Gson;
import com.nextgenminds.hutechbusmate.data.model.RecommendationModels;
import com.nextgenminds.hutechbusmate.databinding.ActivityRouteMapBinding;

import org.osmdroid.tileprovider.tilesource.TileSourceFactory;
import org.osmdroid.util.GeoPoint;
import org.osmdroid.views.overlay.Marker;
import org.osmdroid.views.overlay.Polyline;

import java.util.ArrayList;
import java.util.List;

/**
 * Route detail screen rendering origin, boarding/alighting stops, destination campus,
 * and route polyline on osmdroid (OpenStreetMap, no API key required).
 */
public class RouteMapActivity extends AppCompatActivity {

    public static final String EXTRA_SESSION_JSON = "extra_session_json";

    private ActivityRouteMapBinding binding;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        binding = ActivityRouteMapBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        binding.mapToolbar.setNavigationOnClickListener(v -> finish());
        binding.osmMapView.setTileSource(TileSourceFactory.MAPNIK);
        binding.osmMapView.setMultiTouchControls(true);

        String json = getIntent().getStringExtra(EXTRA_SESSION_JSON);
        RecommendationModels.SessionRecommendationDto session = json != null
                ? new Gson().fromJson(json, RecommendationModels.SessionRecommendationDto.class)
                : null;

        List<GeoPoint> points = new ArrayList<>();
        if (session != null && session.bestOption != null) {
            RecommendationModels.RouteOptionDto opt = session.bestOption;
            binding.tvMapSampleBanner.setVisibility(opt.isSampleData ? View.VISIBLE : View.GONE);
            binding.tvMapSummary.setText(
                    (opt.routeCode != null ? opt.routeCode + " • " : "")
                            + session.subjectName + " (" + opt.totalMinutes + " phút)"
            );

            if (session.origin != null) {
                GeoPoint p = new GeoPoint(session.origin.lat, session.origin.lng);
                points.add(p);
                addMarker(p, "Điểm xuất phát: " + session.origin.label);
            }
            if (opt.boardStop != null) {
                GeoPoint p = new GeoPoint(opt.boardStop.lat, opt.boardStop.lng);
                points.add(p);
                addMarker(p, "Trạm lên: " + opt.boardStop.name);
            }
            if (opt.alightStop != null) {
                GeoPoint p = new GeoPoint(opt.alightStop.lat, opt.alightStop.lng);
                points.add(p);
                addMarker(p, "Trạm xuống: " + opt.alightStop.name);
            }
            if (session.destinationCampus != null) {
                GeoPoint p = new GeoPoint(session.destinationCampus.lat, session.destinationCampus.lng);
                points.add(p);
                addMarker(p, "Đích: " + session.destinationCampus.name);
            }
        }

        if (points.size() >= 2) {
            Polyline line = new Polyline();
            line.setPoints(points);
            line.getOutlinePaint().setColor(Color.parseColor("#0B4DA2"));
            line.getOutlinePaint().setStrokeWidth(8f);
            binding.osmMapView.getOverlays().add(line);
            binding.osmMapView.getController().setZoom(13.0);
            binding.osmMapView.getController().setCenter(points.get(0));
        } else {
            binding.osmMapView.getController().setZoom(13.5);
            binding.osmMapView.getController().setCenter(new GeoPoint(10.801727, 106.714498));
        }
    }

    private void addMarker(GeoPoint point, String title) {
        Marker marker = new Marker(binding.osmMapView);
        marker.setPosition(point);
        marker.setTitle(title);
        binding.osmMapView.getOverlays().add(marker);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (binding != null) binding.osmMapView.onResume();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (binding != null) binding.osmMapView.onPause();
    }
}
