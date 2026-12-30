package com.huahai.aigen;

import android.graphics.Color;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "StudioInsets")
public class StudioInsetsPlugin extends Plugin {
    // Older WebViews reserve the system insets on the parent instead of exposing them to CSS.
    @PluginMethod
    public void setSurface(PluginCall call) {
        String hex = call.getString("color", "");
        if (!hex.matches("#[0-9a-fA-F]{6}")) {
            call.reject("Invalid surface color");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (getBridge().getWebView().getParent() instanceof View parent) {
                parent.setBackgroundColor(Color.parseColor(hex));
            }
            call.resolve();
        });
    }
}
