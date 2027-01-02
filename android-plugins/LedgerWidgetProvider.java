package com.jialiushui.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.widget.RemoteViews;
import java.util.Locale;

public class LedgerWidgetProvider extends AppWidgetProvider {
    private static final String WIDGET_PREF = "jialiushui_widget_pref";
    private static final String KEY_MONTH_LABEL = "month_label";
    private static final String KEY_EXPENSE = "expense";
    private static final String KEY_BUDGET = "budget";
    private static final String KEY_NET = "net";

    public static void saveAndRefresh(Context context, String monthLabel, double expense, double budget, double net) {
        SharedPreferences prefs = context.getSharedPreferences(WIDGET_PREF, Context.MODE_PRIVATE);
        prefs.edit()
                .putString(KEY_MONTH_LABEL, monthLabel == null || monthLabel.isEmpty() ? "本月收支" : monthLabel)
                .putFloat(KEY_EXPENSE, (float) expense)
                .putFloat(KEY_BUDGET, (float) budget)
                .putFloat(KEY_NET, (float) net)
                .apply();
        refreshAllWidgets(context);
    }

    public static void refreshAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, LedgerWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(cn);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateSingleWidget(context, manager, id);
            }
        }
    }

    private static PendingIntent createShortcutIntent(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (action != null && !action.isEmpty()) {
            intent.putExtra("shortcut", action);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, requestCode, intent, flags);
    }

    private static String formatCompact(double value) {
        if (Math.abs(value) >= 10000.0) {
            return String.format(Locale.CHINA, "¥%.2f万", value / 10000.0);
        }
        return String.format(Locale.CHINA, "¥%.0f", value);
    }

    private static void updateSingleWidget(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(WIDGET_PREF, Context.MODE_PRIVATE);
        String monthLabel = prefs.getString(KEY_MONTH_LABEL, "本月收支");
        double expense = prefs.getFloat(KEY_EXPENSE, 0f);
        double budget = prefs.getFloat(KEY_BUDGET, 0f);
        double net = prefs.getFloat(KEY_NET, 0f);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_ledger);
        views.setTextViewText(R.id.widget_month_label, "家流水 · " + monthLabel);
        views.setTextViewText(R.id.widget_expense_value, formatCompact(expense));
        views.setTextViewText(R.id.widget_net_value, "结余 " + (net < 0 ? "-" : "") + formatCompact(Math.abs(net)));
        if (budget > 0) {
            double pct = Math.min(999, Math.round((expense / budget) * 100));
            views.setTextViewText(R.id.widget_budget_value, String.format(Locale.CHINA, "预算已用 %.0f%%", pct));
        } else {
            views.setTextViewText(R.id.widget_budget_value, "未设月预算");
        }

        views.setOnClickPendingIntent(R.id.widget_root, createShortcutIntent(context, "", 101));
        views.setOnClickPendingIntent(R.id.widget_btn_add, createShortcutIntent(context, "add", 102));
        views.setOnClickPendingIntent(R.id.widget_btn_voice, createShortcutIntent(context, "voice", 103));

        manager.updateAppWidget(widgetId, views);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, widgetId);
        }
    }
}
