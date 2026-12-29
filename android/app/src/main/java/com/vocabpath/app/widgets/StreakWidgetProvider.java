package com.vocabpath.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import androidx.core.content.ContextCompat;
import com.vocabpath.app.R;
import org.json.JSONObject;

/**
 * 4x1 Home Screen Streak & Daily Goal Widget: displays study streak, today's XP progress bar,
 * and pending SRS due review count with one-tap deep-linking into VocabPath.
 */
public class StreakWidgetProvider extends AppWidgetProvider {
    private static final int REQ_LAUNCH_STREAK = 2003;

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        updateAll(context, appWidgetManager, appWidgetIds);
    }

    public static void updateAll(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        JSONObject snapshot = WidgetStore.readSnapshot(context);
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = buildRemoteViews(context, snapshot);
            manager.updateAppWidget(appWidgetId, views);
        }
    }

    private static RemoteViews buildRemoteViews(Context context, JSONObject snapshot) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_streak);
        boolean isBn = "bn".equals(snapshot.optString("uiLang", "en"));
        int streak = Math.max(0, snapshot.optInt("streak", 0));
        int dailyGoalXp = Math.max(1, snapshot.optInt("dailyGoalXp", 50));
        int dueCount = Math.max(0, snapshot.optInt("dueCount", 0));
        String snapshotToday = snapshot.optString("today", "");
        String currentToday = WidgetStore.todayLocalKey();
        int dailyXp = currentToday.equals(snapshotToday) ? Math.max(0, snapshot.optInt("dailyXp", 0)) : 0;

        int progressPct = Math.min(100, (int) Math.round((dailyXp * 100.0) / dailyGoalXp));

        views.setTextViewText(
            R.id.widget_streak_value,
            "🔥 " + WidgetStore.formatNumber(streak, isBn)
        );
        views.setTextViewText(R.id.widget_streak_label, isBn ? "স্ট্রিক" : "streak");
        views.setTextViewText(R.id.widget_streak_title, "VocabPath");

        if (dueCount > 0) {
            String dueLabel =
                isBn
                    ? WidgetStore.formatNumber(dueCount, true) + "টি রিভিউ"
                    : dueCount + " due";
            views.setTextViewText(R.id.widget_due_pill, dueLabel);
            views.setInt(R.id.widget_due_pill, "setBackgroundResource", R.drawable.widget_pill_rose);
            views.setTextColor(R.id.widget_due_pill, ContextCompat.getColor(context, R.color.widget_rose_text));
        } else {
            views.setTextViewText(R.id.widget_due_pill, isBn ? "সব শেষ ✓" : "Caught up ✓");
            views.setInt(R.id.widget_due_pill, "setBackgroundResource", R.drawable.widget_pill_emerald);
            views.setTextColor(R.id.widget_due_pill, ContextCompat.getColor(context, R.color.widget_emerald_text));
        }

        String xpText =
            isBn
                ? "আজ: " + WidgetStore.formatNumber(dailyXp, true) + " / " + WidgetStore.formatNumber(dailyGoalXp, true) + " XP"
                : "Today: " + dailyXp + " / " + dailyGoalXp + " XP";
        views.setTextViewText(R.id.widget_xp_label, xpText);
        views.setProgressBar(R.id.widget_xp_progress, 100, progressPct, false);

        String launchAction = dueCount > 0 ? "due" : "path";
        PendingIntent launchPi = WidgetStore.createLaunchPendingIntent(
            context,
            launchAction,
            REQ_LAUNCH_STREAK
        );
        views.setOnClickPendingIntent(R.id.widget_streak_root, launchPi);

        return views;
    }
}
