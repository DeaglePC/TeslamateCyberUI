package com.teslamate.cyberui;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One launch, one credential scope. Only a fleet-confirmed reading may paint. */
final class LaunchFleet {
    private static final Executor IO = Executors.newFixedThreadPool(3);
    private final Context context;
    private final Handler main = new Handler(Looper.getMainLooper());
    private LaunchProfile profile;
    private JSONObject request;
    private Consumer<String> reply;
    private String payload;
    private boolean done;
    private volatile boolean cancelled;

    private CompletableFuture<LaunchProfile> lookup;
    private CompletableFuture<Result> network;

    LaunchFleet(Context context) {
        this.context = context.getApplicationContext();
        lookup = CompletableFuture.supplyAsync(() -> LaunchProfile.read(this.context), IO);
        network = lookup.thenCompose(p -> {
            if (p == null || cancelled) return CompletableFuture.completedFuture(null);
            return CompletableFuture.supplyAsync(() -> get(p, "/cars"), IO)
                .thenCombine(CompletableFuture.supplyAsync(() -> get(p, "/cars/" + p.id + "/status"), IO),
                    (list, status) -> new Result(p, list, status));
        });
    }

    void attach(Consumer<DashboardPreview> prepare, Consumer<DashboardPreview> show, Runnable invalidate) {
        lookup.whenComplete((saved, error) -> main.post(() -> {
            if (cancelled || done) return;
            DashboardPreview layout = null;
            if (saved != null) {
                try { layout = preview(saved.display, new JSONObject(), new JSONObject()); }
                catch (JSONException ignored) { }
            }
            prepare.accept(layout);
        }));
        network.whenComplete((result, error) -> main.post(() -> {
            if (cancelled) return;
            done = true;
            if (result != null) {
                profile = result.profile;
                if (result.rejected || (request != null && !profile.matches(request))) {
                    invalidate.run();
                    return;
                }
                payload = result.payload;
                if (result.board != null) show.accept(result.board);
            }
            deliver();
        }));
        // The completed futures contain a full API response. Keep only the
        // one-shot serialized handoff until the main document claims it.
        lookup = null;
        network = null;
    }

    void take(JSONObject scope, Runnable invalidate, Consumer<String> callback) {
        request = scope;
        reply = callback;
        if (profile != null && !profile.matches(scope)) invalidate.run();
        else if (done || cancelled) deliver();
    }

    private void deliver() {
        if (reply == null) return;
        reply.accept(!cancelled && profile != null && profile.matches(request) && payload != null
            ? payload : "null");
        payload = null;
        reply = null;
        request = null;
    }

    void remember(JSONObject event) throws JSONException {
        if (!done) cancel(); // A newer web refresh won the race.
        LaunchProfile updated = new LaunchProfile(event);
        if (profile == null || !updated.display.toString().equals(profile.display.toString()))
            updated.save(context);
        profile = updated;
    }

    void cancel() {
        cancelled = true;
        profile = null;
        payload = null;
        deliver();
    }

    private static final Object DENIED = new Object();
    private static Object get(LaunchProfile p, String path) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(p.base + "/api/v1" + path).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(1600);
            connection.setReadTimeout(1800);
            connection.setRequestProperty("Accept", "application/json");
            if (!p.key.isEmpty()) connection.setRequestProperty("X-API-Key", p.key);
            int code = connection.getResponseCode();
            if (code == 401 || code == 403 || code == 404) return DENIED;
            if (code != 200 || connection.getContentLength() > 524288) return null;
            try (InputStream stream = connection.getInputStream()) {
                ByteArrayOutputStream result = new ByteArrayOutputStream();
                byte[] bytes = new byte[8192];
                int size;
                while ((size = stream.read(bytes)) != -1) {
                    if (result.size() + size > 524288) return null;
                    result.write(bytes, 0, size);
                }
                JSONObject body = new JSONObject(result.toString(StandardCharsets.UTF_8.name()));
                return body.optInt("code", -1) == 0 ? body.opt("data") : null;
            }
        } catch (IOException | JSONException | RuntimeException failure) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static final class Result {
        final LaunchProfile profile;
        boolean rejected;
        String payload;
        DashboardPreview board;
        Result(LaunchProfile profile, Object list, Object reading) {
            this.profile = profile;
            rejected = list == DENIED || reading == DENIED;
            if (!(list instanceof JSONArray)) return;
            JSONArray cars = (JSONArray) list;
            JSONObject car = null;
            for (int i = 0; i < cars.length(); i++) {
                JSONObject candidate = cars.optJSONObject(i);
                if (candidate != null && candidate.optInt("id") == profile.id) car = candidate;
            }
            if (car == null) { rejected = true; return; }
            if (!(reading instanceof JSONObject)) return;
            JSONObject status = (JSONObject) reading;
            if (status.optInt("carId") != profile.id) { rejected = true; return; }
            try {
                board = preview(profile.display, car, status);
                payload = new JSONObject().put("cars", cars).put("status", status).toString();
            } catch (JSONException invalid) { /* Use the normal API client. */ }
        }
    }

    private static String number(double n, int places) {
        return Double.isFinite(n) ? String.format(Locale.US, places == 1 ? "%,.1f" : "%,.0f", n) : "—";
    }

    private static DashboardPreview preview(JSONObject display, JSONObject car, JSONObject data) throws JSONException {
        boolean metric = display.getBoolean("metric");
        double scale = metric ? 1 : 0.621371;
        double range = data.optDouble("idealRange");
        if ("mi".equals(data.optString("rangeUnit"))) range /= 0.621371;
        String name = car.optString("name", "");
        if (name.isEmpty() || name.equals(car.optString("vin"))) name = "Tesla";
        double cabin = data.optDouble("insideTemp"), outside = data.optDouble("outsideTemp");
        JSONObject values = new JSONObject(display, new String[]{"body","group","row","count","english","metric","light"})
            .put("at", System.currentTimeMillis()).put("name", name)
            .put("battery", data.optBoolean("hasBattery", true) ? data.opt("batteryLevel") : null)
            .put("range", data.optBoolean("hasRange", true) ? number(range * scale, 0) : "—")
            .put("odometer", number(data.optDouble("odometer") * scale, 0))
            .put("cabin", number(metric ? cabin : cabin * 1.8 + 32, 1))
            .put("outside", number(metric ? outside : outside * 1.8 + 32, 1));
        return new DashboardPreview(values);
    }
}
