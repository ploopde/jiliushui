package com.jialiushui.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.UUID;

public final class CaptureStore {
    private static final String PREF_NAME = "jialiushui_capture_pref";
    private static final String KEY_QUEUE = "captured_queue";
    private static final int MAX_QUEUE = 200;

    private CaptureStore() {}

    public static synchronized void append(
            Context context,
            String packageName,
            String appLabel,
            String source,
            String title,
            String text
    ) {
        if (text == null || text.trim().isEmpty()) {
            return;
        }
        String cleanText = text.trim();
        if (cleanText.contains("验证码") || cleanText.contains("动态码") || cleanText.contains("校验码")) {
            return;
        }

        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        try {
            JSONArray arr = new JSONArray(prefs.getString(KEY_QUEUE, "[]"));
            long now = System.currentTimeMillis();

            // Deduplicate identical message within 15 seconds (e.g. SMS + Notification firing together)
            for (int i = Math.max(0, arr.length() - 10); i < arr.length(); i++) {
                JSONObject prev = arr.optJSONObject(i);
                if (prev != null
                        && cleanText.equals(prev.optString("text"))
                        && (now - prev.optLong("timestamp", 0)) < 15000L) {
                    return;
                }
            }

            JSONObject item = new JSONObject();
            item.put("id", UUID.randomUUID().toString());
            item.put("packageName", packageName == null ? "" : packageName);
            item.put("appLabel", appLabel == null ? "" : appLabel);
            item.put("source", source == null ? "sms" : source);
            item.put("title", title == null ? "" : title.trim());
            item.put("text", cleanText.length() > 600 ? cleanText.substring(0, 600) : cleanText);
            item.put("timestamp", now);

            arr.put(item);
            if (arr.length() > MAX_QUEUE) {
                JSONArray trimmed = new JSONArray();
                for (int i = arr.length() - MAX_QUEUE; i < arr.length(); i++) {
                    trimmed.put(arr.get(i));
                }
                arr = trimmed;
            }
            prefs.edit().putString(KEY_QUEUE, arr.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    public static synchronized JSONArray readAll(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        try {
            return new JSONArray(prefs.getString(KEY_QUEUE, "[]"));
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }

    public static synchronized void clear(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_QUEUE, "[]").apply();
    }

    public static boolean looksFinancial(String text) {
        if (text == null || text.isEmpty()) return false;
        if (text.contains("验证码") || text.contains("动态码") || text.contains("取件码")) return false;
        boolean hasVerb = text.contains("消费")
                || text.contains("付款")
                || text.contains("扣款")
                || text.contains("支出")
                || text.contains("入账")
                || text.contains("收款")
                || text.contains("到账")
                || text.contains("转入")
                || text.contains("转账")
                || text.contains("工资")
                || text.contains("代扣")
                || text.contains("微信支付")
                || text.contains("支付宝")
                || text.contains("花呗")
                || text.contains("零钱通")
                || text.contains("余额");
        boolean hasCurrency = text.contains("元")
                || text.contains("¥")
                || text.contains("￥")
                || text.contains("人民币")
                || text.contains("RMB")
                || text.contains("CNY");
        return hasVerb && hasCurrency;
    }
}
