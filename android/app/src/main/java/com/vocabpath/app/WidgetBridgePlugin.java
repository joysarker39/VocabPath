package com.vocabpath.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.vocabpath.app.widgets.StreakWidgetProvider;
import com.vocabpath.app.widgets.WidgetStore;
import com.vocabpath.app.widgets.WordCardWidgetProvider;
import java.lang.ref.WeakReference;

/**
 * Custom Capacitor plugin syncing React study state to Android home screen widgets,
 * dispatching widget tap deep links, and requesting home screen widget pinning (API 26+).
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {
    private static WeakReference<WidgetBridgePlugin> activeInstance = new WeakReference<>(null);

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
    }

    @Override
    protected void handleOnDestroy() {
        WidgetBridgePlugin current = activeInstance.get();
        if (current == this) {
            activeInstance.clear();
        }
        super.handleOnDestroy();
    }

    public static void dispatchWidgetAction(Context context, String action) {
        if (action == null || action.isEmpty()) return;
        WidgetBridgePlugin instance = activeInstance.get();
        if (instance != null && instance.hasListeners("widgetAction")) {
            JSObject data = new JSObject();
            data.put("action", action);
            instance.notifyListeners("widgetAction", data, true);
        } else {
            WidgetStore.setPendingAction(context, action);
        }
    }

    @PluginMethod
    public void updateSnapshot(PluginCall call) {
        String payload = call.getString("payload");
        if (payload == null) {
            call.reject("Missing widget snapshot payload");
            return;
        }
        WidgetStore.saveSnapshot(getContext(), payload);
        call.resolve();
    }

    @PluginMethod
    public void consumePendingAction(PluginCall call) {
        String action = WidgetStore.consumePendingAction(getContext());
        JSObject result = new JSObject();
        result.put("action", action);
        call.resolve(result);
    }

    @PluginMethod
    public void requestPinWidget(PluginCall call) {
        String kind = call.getString("kind", "word");
        JSObject result = new JSObject();

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            result.put("supported", false);
            result.put("requested", false);
            call.resolve(result);
            return;
        }

        Context context = getContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        boolean supported = manager != null && manager.isRequestPinAppWidgetSupported();
        result.put("supported", supported);

        if (!supported) {
            result.put("requested", false);
            call.resolve(result);
            return;
        }

        Class<?> providerClass = "streak".equals(kind)
            ? StreakWidgetProvider.class
            : WordCardWidgetProvider.class;
        ComponentName provider = new ComponentName(context, providerClass);
        boolean requested = manager.requestPinAppWidget(provider, null, null);
        result.put("requested", requested);
        call.resolve(result);
    }
}
