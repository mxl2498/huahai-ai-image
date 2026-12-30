package com.huahai.aigen;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(StudioInsetsPlugin.class);
        registerPlugin(GenerationServicePlugin.class);
        registerPlugin(GallerySaverPlugin.class);
        registerPlugin(InstallerPlugin.class);
        super.onCreate(savedInstanceState);
        // The photo viewer handles pinch gestures independently of page zoom.
        if (getBridge() != null) {
            android.webkit.WebSettings settings = getBridge().getWebView().getSettings();
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);
        }
    }
}
