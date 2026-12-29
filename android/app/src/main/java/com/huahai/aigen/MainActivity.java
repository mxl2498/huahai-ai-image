package com.huahai.aigen;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GenerationServicePlugin.class);
        registerPlugin(GallerySaverPlugin.class);
        registerPlugin(InstallerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
