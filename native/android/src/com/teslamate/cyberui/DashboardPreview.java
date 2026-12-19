package com.teslamate.cyberui;

import android.content.Context;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** The launch summary is for display only. Never feed it back into the WebView. */
final class DashboardPreview {
    private static final long MAX_AGE = 24 * 60 * 60 * 1000L;
    private static final int MAX_BYTES = 4096;
    private static final String[] FIELDS = {
        "at", "english", "light", "metric", "name", "battery", "range",
        "odometer", "cabin", "outside", "body", "group", "row", "count"
    };
    private static final Executor WRITER = Executors.newSingleThreadExecutor();
    private static long revision;

    final long at;
    final boolean english, light, metric;
    final String name, range, odometer, cabin, outside, body;
    final int group, row, count;
    final double battery;

    DashboardPreview(JSONObject data) throws JSONException {
        at = data.getLong("at");
        long now = System.currentTimeMillis();
        if (at > now || at <= now - MAX_AGE) throw new JSONException("Expired summary");
        english = data.getBoolean("english");
        light = data.getBoolean("light");
        metric = data.getBoolean("metric");
        name = text(data, "name");
        range = text(data, "range");
        odometer = text(data, "odometer");
        cabin = text(data, "cabin");
        outside = text(data, "outside");
        battery = data.isNull("battery") ? Double.NaN : data.getDouble("battery");
        if (!data.isNull("battery") && !(battery >= 0 && battery <= 100))
            throw new JSONException("Invalid charge");
        body = data.isNull("body") ? "" : text(data, "body");
        group = data.getInt("group");
        row = data.getInt("row");
        count = data.getInt("count");
        if (!body.matches("[a-z0-9]{0,23}") || group < 0 || group > 3 ||
            count < 1 || count > 16 || row < 0 || row >= count)
            throw new JSONException("Invalid poster");
    }

    private static String text(JSONObject data, String key) throws JSONException {
        Object value = data.get(key);
        if (!(value instanceof String) || ((String) value).length() > 80)
            throw new JSONException("Invalid display field");
        return (String) value;
    }

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getCacheDir(), "dashboard-preview-v1.json"));
    }

    static synchronized DashboardPreview read(Context context) {
        AtomicFile cache = file(context);
        try (FileInputStream stream = cache.openRead()) {
            int length = stream.available();
            if (length <= 0 || length > MAX_BYTES) throw new IOException("Invalid size");
            byte[] bytes = new byte[length];
            new java.io.DataInputStream(stream).readFully(bytes);
            return new DashboardPreview(new JSONObject(new String(bytes, StandardCharsets.UTF_8)));
        } catch (FileNotFoundException missing) {
            return null;
        } catch (IOException | JSONException invalid) {
            cache.delete();
            return null;
        }
    }

    static synchronized void clear(Context context) {
        revision++;
        file(context).delete();
    }

    static synchronized void save(Context context, JSONObject data) throws JSONException {
        new DashboardPreview(data); // Validate before persisting any field.
        byte[] bytes = new JSONObject(data, FIELDS).toString().getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_BYTES) throw new JSONException("Oversized summary");
        AtomicFile cache = file(context);
        long request = ++revision;
        WRITER.execute(() -> {
            synchronized (DashboardPreview.class) {
                // A queued write must never restore a previous account after logout.
                if (request != revision) return;
                FileOutputStream output = null;
                try {
                    output = cache.startWrite();
                    output.write(bytes);
                    cache.finishWrite(output);
                } catch (IOException error) {
                    if (output != null) cache.failWrite(output);
                    cache.delete();
                }
            }
        });
    }
}
