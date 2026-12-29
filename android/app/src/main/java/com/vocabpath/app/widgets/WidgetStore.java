package com.vocabpath.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import com.vocabpath.app.MainActivity;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * SharedPreferences-backed store bridging VocabPath's React state to native Android home screen widgets.
 */
public final class WidgetStore {
    private static final String PREFS_NAME = "vocabpath_widgets";
    private static final String KEY_SNAPSHOT = "snapshot_json";
    private static final String KEY_WORD_INDEX = "word_index";
    private static final String KEY_PENDING_ACTION = "pending_action";

    public static final String EXTRA_WIDGET_ACTION = "com.vocabpath.app.EXTRA_WIDGET_ACTION";

    private static final char[] BN_DIGITS = {'০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'};

    private WidgetStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveSnapshot(Context context, String payload) {
        if (payload == null) return;
        SharedPreferences p = prefs(context);
        int currentIndex = p.getInt(KEY_WORD_INDEX, 0);
        try {
            JSONObject obj = new JSONObject(payload);
            JSONArray words = obj.optJSONArray("words");
            int len = words != null ? words.length() : 0;
            if (len <= 0 || currentIndex >= len || currentIndex < 0) {
                currentIndex = 0;
            }
        } catch (Exception ignored) {
            currentIndex = 0;
        }
        p.edit()
            .putString(KEY_SNAPSHOT, payload)
            .putInt(KEY_WORD_INDEX, currentIndex)
            .apply();
        refreshAllWidgets(context);
    }

    public static JSONObject readSnapshot(Context context) {
        String raw = prefs(context).getString(KEY_SNAPSHOT, null);
        if (raw == null || raw.isEmpty()) {
            return new JSONObject();
        }
        try {
            return new JSONObject(raw);
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    public static int getWordIndex(Context context) {
        return Math.max(0, prefs(context).getInt(KEY_WORD_INDEX, 0));
    }

    public static int advanceWordIndex(Context context, int delta, int total) {
        if (total <= 0) return 0;
        int current = getWordIndex(context);
        int next = ((current + delta) % total + total) % total;
        prefs(context).edit().putInt(KEY_WORD_INDEX, next).apply();
        return next;
    }

    public static void setPendingAction(Context context, String action) {
        SharedPreferences.Editor editor = prefs(context).edit();
        if (action == null || action.isEmpty()) {
            editor.remove(KEY_PENDING_ACTION);
        } else {
            editor.putString(KEY_PENDING_ACTION, action);
        }
        editor.apply();
    }

    public static String consumePendingAction(Context context) {
        SharedPreferences p = prefs(context);
        String action = p.getString(KEY_PENDING_ACTION, null);
        if (action != null) {
            p.edit().remove(KEY_PENDING_ACTION).apply();
        }
        return action;
    }

    public static void refreshAllWidgets(Context context) {
        Context appContext = context.getApplicationContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(appContext);

        int[] wordIds = manager.getAppWidgetIds(new ComponentName(appContext, WordCardWidgetProvider.class));
        if (wordIds != null && wordIds.length > 0) {
            WordCardWidgetProvider.updateAll(appContext, manager, wordIds);
        }

        int[] streakIds = manager.getAppWidgetIds(new ComponentName(appContext, StreakWidgetProvider.class));
        if (streakIds != null && streakIds.length > 0) {
            StreakWidgetProvider.updateAll(appContext, manager, streakIds);
        }
    }

    public static PendingIntent createLaunchPendingIntent(Context context, String actionTarget, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.putExtra(EXTRA_WIDGET_ACTION, actionTarget);
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static String todayLocalKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    public static String formatNumber(int value, boolean isBn) {
        String s = String.valueOf(value);
        if (!isBn) return s;
        StringBuilder sb = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= '0' && c <= '9') {
                sb.append(BN_DIGITS[c - '0']);
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
