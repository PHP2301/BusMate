package com.nextgenminds.hutechbusmate.ui.home;

import android.app.Application;

import androidx.annotation.NonNull;
import androidx.lifecycle.AndroidViewModel;
import androidx.lifecycle.LiveData;
import androidx.lifecycle.MutableLiveData;

import com.nextgenminds.hutechbusmate.data.model.RecommendationModels;
import com.nextgenminds.hutechbusmate.data.repository.BusMateRepository;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * MVVM ViewModel driving daily bus route recommendations on HomeFragment.
 */
public class HomeViewModel extends AndroidViewModel {

    private final BusMateRepository repository;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final MutableLiveData<RecommendationModels.RecommendRoutesResponse> recommendations = new MutableLiveData<>();
    private final MutableLiveData<Boolean> loading = new MutableLiveData<>(false);
    private final MutableLiveData<String> error = new MutableLiveData<>();

    public HomeViewModel(@NonNull Application application) {
        super(application);
        this.repository = BusMateRepository.getInstance(application);
    }

    public LiveData<RecommendationModels.RecommendRoutesResponse> getRecommendations() {
        return recommendations;
    }

    public LiveData<Boolean> getLoading() {
        return loading;
    }

    public LiveData<String> getError() {
        return error;
    }

    public void loadRecommendations(int dayOfWeek, int demoScenarioIndex) {
        loading.postValue(true);
        error.postValue(null);
        executor.execute(() -> {
            try {
                RecommendationModels.RecommendRoutesResponse res =
                        repository.recommendRoutes(dayOfWeek, demoScenarioIndex);
                recommendations.postValue(res);
            } catch (Exception ex) {
                error.postValue(ex.getMessage());
            } finally {
                loading.postValue(false);
            }
        });
    }

    @Override
    protected void onCleared() {
        super.onCleared();
        executor.shutdown();
    }
}
