package com.vocabpath.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.content.ContextCompat;
import com.vocabpath.app.R;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 4x2 Home Screen Word Card Widget: displays prioritized due/weak/learning English words
 * with Bangla pronunciation & meaning and supports offline cycling via the Next button.
 */
public class WordCardWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_NEXT_WORD = "com.vocabpath.app.widgets.ACTION_NEXT_WORD";
    private static final int REQ_LAUNCH_WORD_CARD = 2001;
    private static final int REQ_NEXT_WORD = 2002;

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        updateAll(context, appWidgetManager, appWidgetIds);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent != null && ACTION_NEXT_WORD.equals(intent.getAction())) {
            JSONObject snapshot = WidgetStore.readSnapshot(context);
            JSONArray words = snapshot.optJSONArray("words");
            int total = words != null ? words.length() : 0;
            if (total > 1) {
                WidgetStore.advanceWordIndex(context, 1, total);
            }
            WidgetStore.refreshAllWidgets(context);
        }
    }

    public static void updateAll(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        JSONObject snapshot = WidgetStore.readSnapshot(context);
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = buildRemoteViews(context, snapshot);
            manager.updateAppWidget(appWidgetId, views);
        }
    }

    private static RemoteViews buildRemoteViews(Context context, JSONObject snapshot) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_word_card);
        boolean isBn = "bn".equals(snapshot.optString("uiLang", "en"));
        int dueCount = snapshot.optInt("dueCount", 0);
        JSONArray words = snapshot.optJSONArray("words");
        int total = words != null ? words.length() : 0;

        if (total == 0) {
            views.setTextViewText(R.id.widget_word_text, "Abundant");
            views.setTextViewText(R.id.widget_word_pron, "আবানডান্ট");
            views.setViewVisibility(R.id.widget_word_pron, View.VISIBLE);
            views.setTextViewText(R.id.widget_word_meaning, "প্রচুর, অঢেল");
            views.setTextViewText(R.id.widget_status_badge, isBn ? "শব্দ কার্ড" : "WORD CARD");
            views.setInt(R.id.widget_status_badge, "setBackgroundResource", R.drawable.widget_pill_emerald);
            views.setTextColor(R.id.widget_status_badge, ContextCompat.getColor(context, R.color.widget_emerald_text));
            views.setTextViewText(R.id.widget_word_counter, "");
            views.setTextViewText(
                R.id.widget_practice_cta,
                isBn ? "শুরু করতে ট্যাপ করুন →" : "Tap to start learning →"
            );
            views.setViewVisibility(R.id.widget_next_btn, View.GONE);
        } else {
            int idx = WidgetStore.getWordIndex(context) % total;
            JSONObject item = words.optJSONObject(idx);
            String word = item != null ? item.optString("word", "VocabPath") : "VocabPath";
            String pron = item != null ? item.optString("pronunciationBn", "") : "";
            String meaning = item != null ? item.optString("meaningBn", "") : "";
            boolean isDue = item != null && item.optBoolean("isDue", false);
            boolean isWeak = item != null && item.optBoolean("isWeak", false);

            views.setTextViewText(R.id.widget_word_text, word);
            if (!pron.isEmpty()) {
                views.setTextViewText(R.id.widget_word_pron, pron);
                views.setViewVisibility(R.id.widget_word_pron, View.VISIBLE);
            } else {
                views.setViewVisibility(R.id.widget_word_pron, View.GONE);
            }
            views.setTextViewText(R.id.widget_word_meaning, meaning);

            if (isDue) {
                String badgeText =
                    isBn
                        ? "রিভিউ · " + WidgetStore.formatNumber(Math.max(1, dueCount), true)
                        : "DUE · " + Math.max(1, dueCount);
                views.setTextViewText(R.id.widget_status_badge, badgeText);
                views.setInt(R.id.widget_status_badge, "setBackgroundResource", R.drawable.widget_pill_rose);
                views.setTextColor(R.id.widget_status_badge, ContextCompat.getColor(context, R.color.widget_rose_text));
            } else if (isWeak) {
                views.setTextViewText(R.id.widget_status_badge, isBn ? "কঠিন শব্দ" : "HARD WORD");
                views.setInt(R.id.widget_status_badge, "setBackgroundResource", R.drawable.widget_pill_rose);
                views.setTextColor(R.id.widget_status_badge, ContextCompat.getColor(context, R.color.widget_rose_text));
            } else {
                views.setTextViewText(R.id.widget_status_badge, isBn ? "শব্দ কার্ড" : "WORD CARD");
                views.setInt(R.id.widget_status_badge, "setBackgroundResource", R.drawable.widget_pill_emerald);
                views.setTextColor(R.id.widget_status_badge, ContextCompat.getColor(context, R.color.widget_emerald_text));
            }

            String counter =
                WidgetStore.formatNumber(idx + 1, isBn) + "/" + WidgetStore.formatNumber(total, isBn);
            views.setTextViewText(R.id.widget_word_counter, counter);

            views.setTextViewText(
                R.id.widget_practice_cta,
                dueCount > 0
                    ? (isBn ? "রিভিউ শুরু করুন →" : "Review due words →")
                    : (isBn ? "অনুশীলন করুন →" : "Practice in app →")
            );

            views.setTextViewText(R.id.widget_next_btn, isBn ? "পরেরটি ↻" : "Next ↻");
            views.setViewVisibility(R.id.widget_next_btn, total > 1 ? View.VISIBLE : View.GONE);

            Intent nextIntent = new Intent(context, WordCardWidgetProvider.class);
            nextIntent.setAction(ACTION_NEXT_WORD);
            PendingIntent nextPi = PendingIntent.getBroadcast(
                context,
                REQ_NEXT_WORD,
                nextIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_next_btn, nextPi);
        }

        String launchAction = dueCount > 0 ? "due" : "path";
        PendingIntent launchPi = WidgetStore.createLaunchPendingIntent(
            context,
            launchAction,
            REQ_LAUNCH_WORD_CARD
        );
        views.setOnClickPendingIntent(R.id.widget_word_root, launchPi);
        views.setOnClickPendingIntent(R.id.widget_word_body, launchPi);
        views.setOnClickPendingIntent(R.id.widget_practice_cta, launchPi);

        return views;
    }
}
