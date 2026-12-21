package com.teslamate.cyberui;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import java.io.*;
import java.util.Collections;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

/** Only the local, packaged UI is navigable inside this WebView. */
public final class Dashboard extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    // This reserved, intercepted origin supports self-hosted HTTP LAN endpoints
    // without allowing mixed content on an HTTPS page.
    private static final String ORIGIN = "http://" + ASSET_HOST;
    private static final String ENTRY = ORIGIN + "/index.html";
    private static final int OPEN_IMAGE = 12, SAVE_IMAGE = 13;
    private ValueCallback<Uri[]> selectedImage;
    private FrameLayout frame;
    private PreviewBoard preview;
    private LaunchFleet launch;
    private boolean handedOff;
    private final Runnable startWeb = this::startDashboard;
    private WebMessagePort previewPort;
    private WebView web;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::navigateBack);
        }
        frame = new FrameLayout(this);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, event) -> {
                Insets i = event.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        launch = ((DashboardApp)getApplication()).takeLaunch();
        DashboardPreview saved = DashboardPreview.read(this);
        setContentView(frame);
        applyAppearance(saved != null && saved.light);
        launch.attach(layout -> {
            if (saved != null || handedOff || isDestroyed() || isFinishing()) return;
            if (layout == null) startDashboard();
            else showInitial(layout, true);
        }, this::showLive, this::clearLaunch);
        if (saved != null) showInitial(saved, false);
        else if (!LaunchProfile.exists(this)) startDashboard();
        // Never wait indefinitely for the keystore or a slow server. WebView
        // initialization blocks the UI thread, so give a fast live frame priority.
        if (web == null) frame.postDelayed(startWeb, 380);
    }

    private void showInitial(DashboardPreview saved, boolean loading) {
        applyAppearance(saved.light);
        preview = new PreviewBoard(this, saved, loading, this::dismissPreview);
        frame.addView(preview, new FrameLayout.LayoutParams(-1, -1));
        if (!loading) afterReading();
        preview.postOnAnimation(preview::loadPoster);
    }

    private void afterReading() {
        if (web != null) return;
        if (Build.VERSION.SDK_INT >= 29 && frame.isHardwareAccelerated()) {
            frame.getViewTreeObserver().registerFrameCommitCallback(startWeb);
            return;
        }
        frame.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override public boolean onPreDraw() {
                frame.getViewTreeObserver().removeOnPreDrawListener(this);
                frame.post(startWeb);
                return true;
            }
        });
    }

    private void applyAppearance(boolean light) {
        int background = light ? 0xfff4f6f8 : 0xff111213;
        frame.setBackgroundColor(background);
        if (Build.VERSION.SDK_INT < 35) {
            getWindow().setStatusBarColor(background);
            getWindow().setNavigationBarColor(background);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bar = getWindow().getInsetsController();
            int flags = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (bar != null) bar.setSystemBarsAppearance(light ? flags : 0, flags);
        } else {
            int icons = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR |
                android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            getWindow().getDecorView().setSystemUiVisibility(light ? icons : 0);
        }
    }

    private void startDashboard() {
        frame.removeCallbacks(startWeb);
        if (isDestroyed() || isFinishing() || web != null) return;
        web = new WebView(this);
        frame.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        web.setBackgroundColor(0xff111213);
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void setLightAppearance(boolean light) {
                runOnUiThread(() -> applyAppearance(light));
            }
            @JavascriptInterface public void openMap(String provider, double lat, double lon, double gcjLat, double gcjLon, String label) {
                runOnUiThread(() -> launchExternalMap(provider, lat, lon, gcjLat, gcjLon, label));
            }
        }, "cyberSystem");
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " TeslaMateCyberUI/2.0");
        web.setWebViewClient(new Assets());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> callback,FileChooserParams params) {
                if (selectedImage != null) selectedImage.onReceiveValue(null);
                selectedImage = callback;
                Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                try {startActivityForResult(open, OPEN_IMAGE);}
                catch (ActivityNotFoundException e) {callback.onReceiveValue(null);selectedImage = null;}
                return true;
            }
        });
        web.setDownloadListener((source, userAgent, disposition, mime, size) -> {
            if (!source.startsWith("blob:http://" + ASSET_HOST + "/")) return;
            Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/png").putExtra(Intent.EXTRA_TITLE, getTitle() + ".png");
            try { startActivityForResult(save,SAVE_IMAGE); }
            catch (ActivityNotFoundException e) { notifyError(); }
        });
        web.loadUrl(ENTRY);
    }

    private void showLive(DashboardPreview reading) {
        if (handedOff || isDestroyed() || isFinishing()) return;
        if (preview != null) {
            preview.update(reading);
            afterReading();
        } else {
            showInitial(reading, false);
        }
    }

    private void clearLaunch() {
        launch.cancel();
        if (web == null && !isDestroyed()) startDashboard();
        LaunchProfile.clear(this);
        DashboardPreview.clear(this);
        dismissPreview();
    }

    private void dismissPreview() {
        handedOff = true;
        if (preview == null) return;
        frame.removeView(preview);
        preview = null;
    }

    private void previewEvent(String message) {
        if (message == null || message.length() > 8192) return;
        try {
            JSONObject event = new JSONObject(message);
            switch (event.getString("action")) {
                case "take":
                    WebMessagePort origin = previewPort;
                    launch.take(event, this::clearLaunch, data -> {
                        if (origin != null && origin == previewPort) origin.postMessage(new WebMessage(data));
                    });
                    break;
                case "remember":
                    launch.remember(event);
                    break;
                case "clear":
                    clearLaunch();
                    break;
                case "unavailable":
                    if (preview != null) preview.unavailable();
                    break;
                case "save":
                    handedOff = true;
                    DashboardPreview.save(this, event);
                    if (preview != null) {
                        web.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                            @Override public void onComplete(long requestId) { dismissPreview(); }
                        });
                    }
                    break;
            }
        } catch (JSONException | IllegalArgumentException invalid) {
            clearLaunch();
        }
    }

    private void closePreviewPort() {
        if (previewPort != null) previewPort.close();
        previewPort = null;
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        Uri uri = result==RESULT_OK && data!=null ? data.getData() : null;
        if (request==OPEN_IMAGE && selectedImage!=null) {
            selectedImage.onReceiveValue(uri==null?null:new Uri[]{uri});
            selectedImage=null;
        } else if (request==SAVE_IMAGE && web != null) {
            web.evaluateJavascript("(() => {const png=window.cyberExport; delete window.cyberExport; return png;})()", encoded -> {
                if (uri==null) return;
                if (encoded==null || encoded.length()<10 || encoded.length()>50000000 || !encoded.startsWith("\"iVBOR")) {
                    notifyError();return;
                }
                new Thread(() -> {
                    try (OutputStream output=getContentResolver().openOutputStream(uri)) {
                        if (output==null) throw new IOException();
                        output.write(Base64.decode(encoded.substring(1,encoded.length()-1),Base64.DEFAULT));
                    } catch (IOException | IllegalArgumentException error) {runOnUiThread(this::notifyError);}
                }).start();
            });
        }
    }
    private void launchExternalMap(String provider, double lat, double lon, double gcjLat, double gcjLon, String label) {
        if (!Double.isFinite(lat) || !Double.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
        double safeGcjLat = (Double.isFinite(gcjLat) && Math.abs(gcjLat) <= 90) ? gcjLat : lat;
        double safeGcjLon = (Double.isFinite(gcjLon) && Math.abs(gcjLon) <= 180) ? gcjLon : lon;
        String clean = label == null ? "" : label.trim();
        if (clean.length() > 120) clean = clean.substring(0, 120);
        String name = clean.isEmpty() ? String.format(Locale.US, "%.5f, %.5f", lat, lon) : clean;
        String appName = getTitle() == null ? "Watt a Drive" : getTitle().toString();
        if ("amap".equals(provider)) {
            Uri nativeUri = new Uri.Builder()
                .scheme("androidamap")
                .authority("viewMap")
                .appendQueryParameter("sourceApplication", appName)
                .appendQueryParameter("poiname", name)
                .appendQueryParameter("lat", String.format(Locale.US, "%.6f", safeGcjLat))
                .appendQueryParameter("lon", String.format(Locale.US, "%.6f", safeGcjLon))
                .appendQueryParameter("dev", "0")
                .build();
            Uri webUri = Uri.parse("https://uri.amap.com/marker").buildUpon()
                .appendQueryParameter("position", String.format(Locale.US, "%.6f,%.6f", safeGcjLon, safeGcjLat))
                .appendQueryParameter("name", name)
                .appendQueryParameter("src", appName)
                .appendQueryParameter("coordinate", "gaode")
                .appendQueryParameter("callnative", "1")
                .build();
            try { startActivity(new Intent(Intent.ACTION_VIEW, nativeUri)); }
            catch (ActivityNotFoundException ignored) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, webUri)); }
                catch (ActivityNotFoundException ignored2) {}
            }
            return;
        }
        String latStr = String.format(Locale.US, "%.6f", lat);
        String lonStr = String.format(Locale.US, "%.6f", lon);
        String geo = "geo:" + latStr + "," + lonStr + "?q=" + latStr + "," + lonStr +
            (clean.isEmpty() ? "" : "(" + Uri.encode(clean) + ")");
        Uri osmUri = Uri.parse("https://www.openstreetmap.org/?mlat=" + latStr + "&mlon=" + lonStr + "#map=16/" + latStr + "/" + lonStr);
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(geo))); }
        catch (ActivityNotFoundException ignored) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, osmUri)); }
            catch (ActivityNotFoundException ignored2) {}
        }
    }

    private void notifyError() {
        boolean chinese = "zh".equals(Locale.getDefault().getLanguage());
        Toast.makeText(this, chinese ? "无法保存图片" : "Unable to save image", Toast.LENGTH_SHORT).show();
    }

    @Override public void onBackPressed() { navigateBack(); }
    private void navigateBack() {
        if (web == null) { finish(); return; }
        if (preview != null) { dismissPreview(); return; }
        web.evaluateJavascript("(() => {const x=document.querySelector('dialog[open] header button'); if(!x)return false;x.click();return true;})()", hit -> {
            if (!"true".equals(hit)) { if(web.canGoBack())web.goBack(); else finish(); }
        });
    }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onPause() { if (web != null) web.onPause(); super.onPause(); }
    @Override protected void onDestroy() {
        frame.removeCallbacks(startWeb);
        closePreviewPort();
        if (launch != null) launch.cancel();
        if (web != null) {
            frame.removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }

    private final class Assets extends WebViewClient {
        @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            closePreviewPort();
        }

        @Override public void onPageFinished(WebView view, String url) {
            // Only the local main document receives a port, never child frames.
            if (isDestroyed() || previewPort != null || !ENTRY.equals(url.split("#", 2)[0])) return;
            WebMessagePort[] ports = view.createWebMessageChannel();
            previewPort = ports[0];
            previewPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override public void onMessage(WebMessagePort port, WebMessage event) {
                    if (port == previewPort) previewEvent(event.getData());
                }
            });
            view.postWebMessage(new WebMessage("dashboardPreview", new WebMessagePort[]{ports[1]}),
                Uri.parse(ORIGIN));
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame() && preview != null) preview.unavailable();
        }

        @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request) {
            Uri u=request.getUrl();
            if (ASSET_HOST.equals(u.getHost()) && "http".equals(u.getScheme())) return false;
            if (request.hasGesture() && "https".equals(u.getScheme())) {
                try {startActivity(new Intent(Intent.ACTION_VIEW,u));} catch (ActivityNotFoundException ignored) {}
            }
            return true;
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
            Uri uri=request.getUrl();
            if (!ASSET_HOST.equals(uri.getHost())) return null;
            String path=uri.getPath();
            if (path==null || !path.matches("/[A-Za-z0-9_./-]+") || path.contains("..")) return missing();
            String ext=path.substring(path.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);
            String mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if ("js".equals(ext)) mime="application/javascript";
            if ("glb".equals(ext)) mime="model/gltf-binary";
            if ("css".equals(ext)) mime="text/css";
            if ("json".equals(ext)) mime="application/json";
            try {
                InputStream in=getAssets().open("Web"+path);
                return new WebResourceResponse(mime==null?"application/octet-stream":mime,
                    "glb".equals(ext)||mime!=null&&mime.startsWith("image/")?null:"UTF-8",in);
            } catch (IOException e) { return missing(); }
        }
        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain","UTF-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
        }
    }
}
