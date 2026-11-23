package com.nextgenminds.hutechbusmate.ui.schedule;

import android.app.Application;

import androidx.annotation.NonNull;
import androidx.lifecycle.AndroidViewModel;
import androidx.lifecycle.LiveData;
import androidx.lifecycle.MutableLiveData;

import com.nextgenminds.hutechbusmate.data.model.CatalogModels;
import com.nextgenminds.hutechbusmate.data.repository.BusMateRepository;

import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * ViewModel for class_schedule CRUD backed by Supabase + Room offline cache.
 */
public class ScheduleViewModel extends AndroidViewModel {

    private final BusMateRepository repository;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final MutableLiveData<List<CatalogModels.ClassScheduleDto>> schedules = new MutableLiveData<>();
    private final MutableLiveData<List<CatalogModels.CampusDto>> campuses = new MutableLiveData<>();
    private final MutableLiveData<String> statusMessage = new MutableLiveData<>();

    public ScheduleViewModel(@NonNull Application application) {
        super(application);
        this.repository = BusMateRepository.getInstance(application);
    }

    public LiveData<List<CatalogModels.ClassScheduleDto>> getSchedules() {
        return schedules;
    }

    public LiveData<List<CatalogModels.CampusDto>> getCampuses() {
        return campuses;
    }

    public LiveData<String> getStatusMessage() {
        return statusMessage;
    }

    public void loadInitial() {
        executor.execute(() -> {
            try {
                campuses.postValue(repository.getCampuses());
            } catch (Exception ex) {
                statusMessage.postValue(ex.getMessage());
            }
            schedules.postValue(repository.getSchedulesOfflineFirst());
        });
    }

    public void saveSchedule(CatalogModels.ClassScheduleDto item, String campusName) {
        executor.execute(() -> {
            try {
                repository.saveSchedule(item, campusName);
                schedules.postValue(repository.getSchedulesOfflineFirst());
                statusMessage.postValue("Đã lưu buổi học.");
            } catch (Exception ex) {
                statusMessage.postValue("Lỗi lưu lịch học: " + ex.getMessage());
            }
        });
    }

    public void deleteSchedule(String id) {
        executor.execute(() -> {
            try {
                repository.deleteSchedule(id);
                schedules.postValue(repository.getSchedulesOfflineFirst());
                statusMessage.postValue("Đã xóa buổi học.");
            } catch (Exception ex) {
                statusMessage.postValue("Lỗi xóa: " + ex.getMessage());
            }
        });
    }

    @Override
    protected void onCleared() {
        super.onCleared();
        executor.shutdown();
    }
}
