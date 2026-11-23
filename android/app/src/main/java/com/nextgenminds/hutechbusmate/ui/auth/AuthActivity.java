package com.nextgenminds.hutechbusmate.ui.auth;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;

import androidx.appcompat.app.AppCompatActivity;

import com.nextgenminds.hutechbusmate.R;
import com.nextgenminds.hutechbusmate.data.repository.BusMateRepository;
import com.nextgenminds.hutechbusmate.databinding.ActivityAuthBinding;
import com.nextgenminds.hutechbusmate.ui.MainActivity;
import com.nextgenminds.hutechbusmate.util.AppConfig;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Login and registration screen supporting Supabase Auth and instant Demo Mode entry.
 */
public class AuthActivity extends AppCompatActivity {

    private ActivityAuthBinding binding;
    private BusMateRepository repository;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private boolean isSignUpMode = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        binding = ActivityAuthBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());
        repository = BusMateRepository.getInstance(this);

        if (AppConfig.isDemoMode()) {
            binding.tvAuthDemoInfo.setVisibility(View.VISIBLE);
            binding.btnEnterDemo.setVisibility(View.VISIBLE);
        }

        binding.btnToggleMode.setOnClickListener(v -> {
            isSignUpMode = !isSignUpMode;
            binding.tilFullName.setVisibility(isSignUpMode ? View.VISIBLE : View.GONE);
            binding.btnSubmitAuth.setText(isSignUpMode ? R.string.auth_title_signup : R.string.auth_title_login);
            binding.btnToggleMode.setText(isSignUpMode
                    ? "Đã có tài khoản? Đăng nhập"
                    : "Chưa có tài khoản? Đăng ký");
        });

        binding.btnEnterDemo.setOnClickListener(v -> {
            repository.getSessionManager().setDemoSignedIn(true);
            openMain();
        });

        binding.btnSubmitAuth.setOnClickListener(v -> submitAuth());
    }

    private void submitAuth() {
        String email = binding.etEmail.getText() != null ? binding.etEmail.getText().toString().trim() : "";
        String password = binding.etPassword.getText() != null ? binding.etPassword.getText().toString() : "";
        String fullName = binding.etFullName.getText() != null ? binding.etFullName.getText().toString().trim() : "";

        if (email.isEmpty() || password.length() < 6) {
            showError("Vui lòng nhập email hợp lệ và mật khẩu từ 6 ký tự.");
            return;
        }

        binding.tvAuthError.setVisibility(View.GONE);
        binding.btnSubmitAuth.setEnabled(false);

        executor.execute(() -> {
            try {
                String error = isSignUpMode
                        ? repository.signUp(email, password, fullName)
                        : repository.signIn(email, password);
                runOnUiThread(() -> {
                    binding.btnSubmitAuth.setEnabled(true);
                    if (error != null) {
                        showError(error);
                    } else {
                        openMain();
                    }
                });
            } catch (Exception ex) {
                runOnUiThread(() -> {
                    binding.btnSubmitAuth.setEnabled(true);
                    showError("Lỗi kết nối: " + ex.getMessage());
                });
            }
        });
    }

    private void showError(String message) {
        binding.tvAuthError.setText(message);
        binding.tvAuthError.setVisibility(View.VISIBLE);
    }

    private void openMain() {
        startActivity(new Intent(this, MainActivity.class));
        finish();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        executor.shutdown();
    }
}
