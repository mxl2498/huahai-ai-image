package com.huahai.aigen;

import android.content.Intent;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "GenerationService")
public class GenerationServicePlugin extends Plugin {
    @PluginMethod
    public void setActive(PluginCall call) {
        Intent service = new Intent(getContext(), GenerationService.class);
        try {
            if (Boolean.TRUE.equals(call.getBoolean("active"))) {
                ContextCompat.startForegroundService(getContext(), service);
            } else {
                getContext().stopService(service);
            }
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("后台服务不可用", e);
        }
    }
}
