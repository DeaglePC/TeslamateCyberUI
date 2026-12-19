package com.teslamate.cyberui;

import android.app.Application;

/** Begin the first read before Activity inflation and Chromium initialization. */
public final class DashboardApp extends Application {
    private LaunchFleet first;

    @Override public void onCreate() {
        super.onCreate();
        first = new LaunchFleet(this);
    }

    LaunchFleet takeLaunch() {
        LaunchFleet result = first;
        first = null;
        return result != null ? result : new LaunchFleet(this);
    }
}
