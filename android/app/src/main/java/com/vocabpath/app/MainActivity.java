package com.vocabpath.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.vocabpath.app.widgets.WidgetStore;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        handleWidgetLaunchIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleWidgetLaunchIntent(intent);
    }

    private void handleWidgetLaunchIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra(WidgetStore.EXTRA_WIDGET_ACTION);
        if (action != null && !action.isEmpty()) {
            intent.removeExtra(WidgetStore.EXTRA_WIDGET_ACTION);
            WidgetBridgePlugin.dispatchWidgetAction(this, action);
        }
    }
}
