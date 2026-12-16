package com.teslamate.cyberui;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import java.io.*;
import java.util.Collections;
import java.util.Locale;

/** Only the local, packaged UI is navigable inside this WebView. */
public final class Dashboard extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    // This reserved, intercepted origin supports self-hosted HTTP LAN endpoints
    // without allowing mixed content on an HTTPS page.
    private static final String ENTRY = "http://" + ASSET_HOST + "/index.html";
    private static final int OPEN_IMAGE = 12, SAVE_IMAGE = 13;
    private ValueCallback<Uri[]> selectedImage;
    private WebView web;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::navigateBack);
        }
        FrameLayout frame = new FrameLayout(this);
        web = new WebView(this);
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        frame.setBackgroundColor(0xff111213);
        web.setBackgroundColor(0xff111213);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, event) -> {
                Insets i = event.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(frame);
        // No credentials or file operations are exposed to web content.
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void setLightAppearance(boolean light) {
                runOnUiThread(() -> {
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
                        if (bar!=null) bar.setSystemBarsAppearance(light ? flags : 0,flags);
                    } else {
                        int icons = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR |
                            android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                        getWindow().getDecorView().setSystemUiVisibility(light ? icons : 0);
                    }
                });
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
                .setType("image/png").putExtra(Intent.EXTRA_TITLE,"CyberUI.png");
            try { startActivityForResult(save,SAVE_IMAGE); }
            catch (ActivityNotFoundException e) { notifyError(); }
        });
        web.loadUrl(ENTRY);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        Uri uri = result==RESULT_OK && data!=null ? data.getData() : null;
        if (request==OPEN_IMAGE && selectedImage!=null) {
            selectedImage.onReceiveValue(uri==null?null:new Uri[]{uri});
            selectedImage=null;
        } else if (request==SAVE_IMAGE) {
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
    private void notifyError() {Toast.makeText(this,"CyberUI · Unable to save image",Toast.LENGTH_SHORT).show();}

    @Override public void onBackPressed() { navigateBack(); }
    private void navigateBack() {
        web.evaluateJavascript("(() => {const x=document.querySelector('dialog[open] header button'); if(!x)return false;x.click();return true;})()", hit -> {
            if (!"true".equals(hit)) { if(web.canGoBack())web.goBack(); else finish(); }
        });
    }
    @Override protected void onResume() { super.onResume();web.onResume(); }
    @Override protected void onPause() { web.onPause();super.onPause(); }
    @Override protected void onDestroy() { web.destroy();super.onDestroy(); }

    private final class Assets extends WebViewClient {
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
