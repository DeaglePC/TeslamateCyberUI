package com.teslamate.cyberui;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.concurrent.Executors;
import java.util.concurrent.Executor;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONException;
import org.json.JSONObject;

/** Credentials for the two read-only requests before Chromium loads.
 * Only authenticated ciphertext is stored, separate from the disposable preview. */
final class LaunchProfile {
    private static final String ALIAS = "dashboard-launch-v1";
    private static final String[] FIELDS = { "baseUrl", "apiKey", "selectedCarId",
        "metric", "english", "light", "body", "row", "count", "group" };
    private static final Executor WRITER = Executors.newSingleThreadExecutor();
    private static long version;
    final JSONObject display;
    final String base, key;
    final int id;

    LaunchProfile(JSONObject value) throws JSONException {
        display = new JSONObject(value, FIELDS);
        base = display.getString("baseUrl");
        key = display.getString("apiKey");
        id = display.getInt("selectedCarId");
        URI url = URI.create(base);
        if (url.getHost() == null || !("https".equals(url.getScheme()) || "http".equals(url.getScheme()))
            || url.getUserInfo() != null || url.getRawQuery() != null || url.getRawFragment() != null
            || id <= 0 || id > 32767 || key.contains("\r") || key.contains("\n"))
            throw new JSONException("Invalid profile");
    }

    boolean matches(JSONObject request) {
        return base.equals(request.optString("baseUrl")) && key.equals(request.optString("apiKey"))
            && id == request.optInt("selectedCarId");
    }

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getNoBackupFilesDir(), ALIAS));
    }

    static boolean exists(Context context) {
        return file(context).getBaseFile().exists();
    }

    private static SecretKey secret(boolean create) throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(ALIAS, null);
        if (key != null || !create) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    static LaunchProfile read(Context context) {
        try {
            byte[] bytes;
            synchronized (LaunchProfile.class) {
                try (FileInputStream input = file(context).openRead()) {
                    int n = input.available();
                    if (n < 29 || n > 8192) return null;
                    bytes = new byte[n];
                    new java.io.DataInputStream(input).readFully(bytes);
                }
            }
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, secret(false), new GCMParameterSpec(128, Arrays.copyOf(bytes, 12)));
            byte[] plain = cipher.doFinal(bytes, 12, bytes.length - 12);
            return new LaunchProfile(new JSONObject(new String(plain, StandardCharsets.UTF_8)));
        } catch (IOException | GeneralSecurityException | JSONException | RuntimeException unavailable) {
            return null; // Locked or no profile: the web client still works.
        }
    }

    static synchronized void clear(Context context) {
        version++;
        file(context).delete();
    }

    void save(Context context) {
        AtomicFile out = file(context);
        final long current;
        synchronized (LaunchProfile.class) { current = ++version; }
        WRITER.execute(() -> {
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, secret(true));
                byte[] encrypted = cipher.doFinal(display.toString().getBytes(StandardCharsets.UTF_8));
                byte[] iv = cipher.getIV();
                if (iv.length != 12 || iv.length + encrypted.length > 8192) return;
                synchronized (LaunchProfile.class) {
                    if (current != version) return;
                    FileOutputStream stream = out.startWrite();
                    try {
                        stream.write(iv);
                        stream.write(encrypted);
                        out.finishWrite(stream);
                    } catch (IOException failure) {
                        out.failWrite(stream);
                    }
                }
            } catch (GeneralSecurityException | IOException | RuntimeException unavailable) {
                // Never fall back to storing the key in plaintext.
            }
        });
    }
}
