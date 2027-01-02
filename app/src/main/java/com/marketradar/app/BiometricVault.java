package com.marketradar.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Hardware-backed AndroidKeyStore AES-256-GCM vault gated by Android BiometricPrompt.
 * Keeps the user's brief unlock password encrypted at rest (allowBackup=false) and only
 * releases it after Fingerprint / Face / Device Credential authentication succeeds.
 */
public final class BiometricVault {

    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "fupan_radar_bio_aes_v1";
    private static final String PREFS_NAME = "radar_bio_vault_v1";
    private static final String KEY_IV = "iv";
    private static final String KEY_CT = "ct";

    private static int getAllowedAuth() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.BIOMETRIC_WEAK
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        }
        return BiometricManager.Authenticators.BIOMETRIC_WEAK
                | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    }

    public interface UnlockCallback {
        void onSuccess(String secret);
        void onCancelOrFail(String reason);
    }

    private BiometricVault() {}

    public static boolean isAvailable(Context context) {
        try {
            BiometricManager bm = BiometricManager.from(context);
            return bm.canAuthenticate(getAllowedAuth()) == BiometricManager.BIOMETRIC_SUCCESS;
        } catch (Throwable t) {
            return false;
        }
    }

    public static boolean hasSecret(Context context) {
        SharedPreferences sp = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return sp.contains(KEY_CT) && sp.contains(KEY_IV);
    }

    public static void clearSecret(Context context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply();
    }

    public static boolean saveSecret(Context context, String plaintext) {
        if (plaintext == null || plaintext.trim().isEmpty()) {
            return false;
        }
        try {
            SecretKey key = getOrCreateKey();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key);
            byte[] iv = cipher.getIV();
            byte[] ct = cipher.doFinal(plaintext.trim().getBytes(StandardCharsets.UTF_8));
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                    .putString(KEY_CT, Base64.encodeToString(ct, Base64.NO_WRAP))
                    .apply();
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private static String unsealSecret(Context context) throws Exception {
        SharedPreferences sp = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String ivB64 = sp.getString(KEY_IV, null);
        String ctB64 = sp.getString(KEY_CT, null);
        if (ivB64 == null || ctB64 == null) {
            throw new IllegalStateException("未开启生物识别免密");
        }
        byte[] iv = Base64.decode(ivB64, Base64.NO_WRAP);
        byte[] ct = Base64.decode(ctB64, Base64.NO_WRAP);
        SecretKey key = getOrCreateKey();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
        byte[] plain = cipher.doFinal(ct);
        return new String(plain, StandardCharsets.UTF_8);
    }

    public static void authenticateAndUnseal(FragmentActivity activity, UnlockCallback callback) {
        if (!hasSecret(activity)) {
            callback.onCancelOrFail("请先输入一次口令并开启指纹/面容解锁");
            return;
        }
        BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("验证身份")
                .setSubtitle("解锁实盘持仓与每日加密简报")
                .setAllowedAuthenticators(getAllowedAuth())
                .build();

        BiometricPrompt prompt = new BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        try {
                            String secret = unsealSecret(activity);
                            callback.onSuccess(secret);
                        } catch (Exception e) {
                            clearSecret(activity);
                            callback.onCancelOrFail("密钥已重置，请重新输入一次口令");
                        }
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        callback.onCancelOrFail(errString.toString());
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        // System prompt allows retry automatically
                    }
                }
        );
        prompt.authenticate(promptInfo);
    }

    private static SecretKey getOrCreateKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build();
        kg.init(spec);
        return kg.generateKey();
    }
}
