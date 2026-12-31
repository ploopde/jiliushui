package com.jialiushui.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class CaptureStore {
    private static final String PREF_NAME = "jialiushui_capture_pref";
    private static final String KEY_QUEUE = "captured_queue";
    private static final String KEY_FINGERPRINTS = "recent_fingerprints";
    private static final String KEY_CONNECTED = "service_connected";
    private static final String KEY_SEEN_COUNT = "seen_count";
    private static final String KEY_DEDUP_COUNT = "dedup_count";
    private static final String KEY_LAST_LABEL = "last_captured_label";
    private static final String KEY_LAST_TIME = "last_captured_time";
    private static final int MAX_QUEUE = 200;
    private static final int MAX_FINGERPRINTS = 80;
    private static final long DEDUP_WINDOW_MS = 10L * 60L * 1000L; // 10 minutes
    private static final long EXACT_DEDUP_WINDOW_MS = 30L * 60L * 1000L; // 30 minutes

    // IMPORTANT: (?:,\d{3})+ avoids truncating 4+ digit numbers like 1600 into 160
    private static final String AMOUNT_NUM = "(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)";
    private static final Pattern BALANCE_RE = Pattern.compile(
            "(?:活期|可用|当前|账户)?余额\\s*(?:为|人民币|RMB)?\\s*[:：]?\\s*[¥￥]?[\\d,]+(?:\\.\\d{1,2})?\\s*元?",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern CARD_TAIL_RE = Pattern.compile("尾号\\s*(\\d{4})");
    private static final Pattern KEYWORD_AMT_RE = Pattern.compile(
            "(?:人民币|交易金额|金额|消费|扣款|支出|入账|到账|转入|转出|转账|支付|实付|付款|收款|代扣|收入|CNY|RMB|¥|￥)\\s*[:：]?\\s*[+-]?\\s*" + AMOUNT_NUM,
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern YUAN_AMT_RE = Pattern.compile(AMOUNT_NUM + "\\s*元");

    private CaptureStore() {}

    public static synchronized void setServiceConnected(Context context, boolean connected) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_CONNECTED, connected).apply();
    }

    public static synchronized boolean isServiceConnected(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return prefs.getBoolean(KEY_CONNECTED, false);
    }

    public static synchronized void recordSeen(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        int count = prefs.getInt(KEY_SEEN_COUNT, 0);
        prefs.edit().putInt(KEY_SEEN_COUNT, count + 1).apply();
    }

    public static synchronized int getSeenCount(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return prefs.getInt(KEY_SEEN_COUNT, 0);
    }

    public static synchronized int getDedupCount(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return prefs.getInt(KEY_DEDUP_COUNT, 0);
    }

    public static synchronized String getLastCapturedLabel(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return prefs.getString(KEY_LAST_LABEL, "");
    }

    public static synchronized long getLastCapturedTime(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return prefs.getLong(KEY_LAST_TIME, 0L);
    }

    private static String normalizeText(String s) {
        if (s == null) return "";
        return s.replaceAll("\\s+", "").toLowerCase();
    }

    private static String extractCardTail(String text) {
        Matcher m = CARD_TAIL_RE.matcher(text);
        return m.find() ? m.group(1) : "";
    }

    private static String detectType(String text) {
        if ((text.contains("入账") || text.contains("工资") || text.contains("收入")
                || text.contains("收款") || text.contains("转入") || text.contains("到账")
                || text.contains("退款") || text.contains("代发") || text.contains("报销"))
                && !text.contains("消费") && !text.contains("支出") && !text.contains("扣款")
                && !text.contains("付款") && !text.contains("转出") && !text.contains("代扣")) {
            return "income";
        }
        return "expense";
    }

    private static long extractAmountCents(String rawText) {
        String stripped = BALANCE_RE.matcher(rawText).replaceAll("");
        stripped = CARD_TAIL_RE.matcher(stripped).replaceAll("");
        stripped = stripped.replaceAll("\\d{4}[-/年.]\\d{1,2}[-/月.]\\d{1,2}日?", " ");
        Matcher m = KEYWORD_AMT_RE.matcher(stripped);
        String numStr = null;
        if (m.find()) {
            numStr = m.group(1);
        } else {
            Matcher ym = YUAN_AMT_RE.matcher(stripped);
            if (ym.find()) {
                numStr = ym.group(1);
            }
        }
        if (numStr == null) return 0L;
        try {
            double val = Double.parseDouble(numStr.replace(",", ""));
            if (val <= 0 || val > 100000000.0) return 0L;
            return Math.round(val * 100.0);
        } catch (Exception ignored) {
            return 0L;
        }
    }

    private static int sourcePriority(String source) {
        if ("wechat".equals(source) || "alipay".equals(source)) return 3;
        if ("bank".equals(source)) return 2;
        return 1; // sms
    }

    private static JSONArray pruneFingerprints(JSONArray raw, long now) {
        JSONArray kept = new JSONArray();
        for (int i = 0; i < raw.length(); i++) {
            JSONObject obj = raw.optJSONObject(i);
            if (obj != null && (now - obj.optLong("timestamp", 0L)) <= EXACT_DEDUP_WINDOW_MS) {
                kept.put(obj);
            }
        }
        if (kept.length() > MAX_FINGERPRINTS) {
            JSONArray trimmed = new JSONArray();
            for (int i = kept.length() - MAX_FINGERPRINTS; i < kept.length(); i++) {
                trimmed.put(kept.optJSONObject(i));
            }
            return trimmed;
        }
        return kept;
    }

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
        if (cleanText.contains("验证码") || cleanText.contains("动态码") || cleanText.contains("校验码") || cleanText.contains("取件码")) {
            return;
        }
        String safeSource = source == null ? "sms" : source;
        String safeText = cleanText.length() > 600 ? cleanText.substring(0, 600) : cleanText;
        String normText = normalizeText(safeText);
        String txType = detectType(safeText);
        long amountCents = extractAmountCents(safeText);
        String cardTail = extractCardTail(safeText);

        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        try {
            long now = System.currentTimeMillis();
            JSONArray arr = new JSONArray(prefs.getString(KEY_QUEUE, "[]"));
            JSONArray fps = pruneFingerprints(new JSONArray(prefs.getString(KEY_FINGERPRINTS, "[]")), now);
            int dedupCount = prefs.getInt(KEY_DEDUP_COUNT, 0);

            // Check against persistent recent fingerprints (survives even after queue was already synced & cleared!)
            boolean isDuplicate = false;
            String matchedId = "";
            int matchedPriority = 0;
            int matchedLen = 0;

            for (int i = fps.length() - 1; i >= 0; i--) {
                JSONObject fp = fps.optJSONObject(i);
                if (fp == null) continue;
                long age = now - fp.optLong("timestamp", 0L);

                // 1) Identical normalized text within 30 min
                if (normText.equals(fp.optString("textNorm")) && age <= EXACT_DEDUP_WINDOW_MS) {
                    isDuplicate = true;
                    matchedId = fp.optString("itemId", "");
                    matchedPriority = sourcePriority(fp.optString("source", "sms"));
                    matchedLen = fp.optInt("textLen", 0);
                    break;
                }

                // 2) Same transaction (same type + exact amount in cents) within 10 min across channels or dual SMS listeners
                if (amountCents > 0L
                        && age <= DEDUP_WINDOW_MS
                        && txType.equals(fp.optString("txType"))
                        && amountCents == fp.optLong("amountCents", -1L)) {
                    String prevTail = fp.optString("cardTail", "");
                    // Do not merge if clearly two different bank cards
                    if (!cardTail.isEmpty() && !prevTail.isEmpty() && !cardTail.equals(prevTail)) {
                        continue;
                    }
                    String prevSource = fp.optString("source", "sms");
                    boolean isCrossChannel = !safeSource.equals(prevSource);
                    boolean isBankOrSmsRepeat = ("sms".equals(safeSource) || "bank".equals(safeSource))
                            && ("sms".equals(prevSource) || "bank".equals(prevSource));
                    if (isCrossChannel || isBankOrSmsRepeat) {
                        isDuplicate = true;
                        matchedId = fp.optString("itemId", "");
                        matchedPriority = sourcePriority(prevSource);
                        matchedLen = fp.optInt("textLen", 0);
                        break;
                    }
                }
            }

            if (isDuplicate) {
                dedupCount++;
                // If the duplicate is still sitting unsynced in the queue AND the new message is richer, replace it!
                int newPriority = sourcePriority(safeSource);
                boolean newIsRicher = (newPriority > matchedPriority)
                        || (newPriority == matchedPriority && safeText.length() > matchedLen + 6);
                if (newIsRicher && !matchedId.isEmpty()) {
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject existing = arr.optJSONObject(i);
                        if (existing != null && matchedId.equals(existing.optString("id"))) {
                            existing.put("packageName", packageName == null ? "" : packageName);
                            existing.put("appLabel", appLabel == null ? "" : appLabel);
                            existing.put("source", safeSource);
                            existing.put("title", title == null ? "" : title.trim());
                            existing.put("text", safeText);
                            existing.put("timestamp", now);
                            break;
                        }
                    }
                    for (int i = fps.length() - 1; i >= 0; i--) {
                        JSONObject fp = fps.optJSONObject(i);
                        if (fp != null && matchedId.equals(fp.optString("itemId"))) {
                            fp.put("source", safeSource);
                            fp.put("textNorm", normText);
                            fp.put("textLen", safeText.length());
                            if (!cardTail.isEmpty()) fp.put("cardTail", cardTail);
                            fp.put("timestamp", now);
                            break;
                        }
                    }
                }
                prefs.edit()
                        .putString(KEY_QUEUE, arr.toString())
                        .putString(KEY_FINGERPRINTS, fps.toString())
                        .putInt(KEY_DEDUP_COUNT, dedupCount)
                        .apply();
                return;
            }

            String newId = UUID.randomUUID().toString();
            JSONObject item = new JSONObject();
            item.put("id", newId);
            item.put("packageName", packageName == null ? "" : packageName);
            item.put("appLabel", appLabel == null ? "" : appLabel);
            item.put("source", safeSource);
            item.put("title", title == null ? "" : title.trim());
            item.put("text", safeText);
            item.put("timestamp", now);

            arr.put(item);
            if (arr.length() > MAX_QUEUE) {
                JSONArray trimmed = new JSONArray();
                for (int i = arr.length() - MAX_QUEUE; i < arr.length(); i++) {
                    trimmed.put(arr.get(i));
                }
                arr = trimmed;
            }

            JSONObject fp = new JSONObject();
            fp.put("itemId", newId);
            fp.put("source", safeSource);
            fp.put("txType", txType);
            fp.put("amountCents", amountCents);
            fp.put("cardTail", cardTail);
            fp.put("textNorm", normText);
            fp.put("textLen", safeText.length());
            fp.put("timestamp", now);
            fps.put(fp);

            prefs.edit()
                    .putString(KEY_QUEUE, arr.toString())
                    .putString(KEY_FINGERPRINTS, fps.toString())
                    .putString(KEY_LAST_LABEL, appLabel == null ? "" : appLabel)
                    .putLong(KEY_LAST_TIME, now)
                    .apply();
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
        // NOTE: Keep KEY_FINGERPRINTS intact so delayed SMS/push arriving after clear() is still deduplicated!
        prefs.edit().putString(KEY_QUEUE, "[]").apply();
    }

    public static boolean looksFinancial(String text) {
        if (text == null || text.isEmpty()) return false;
        if (text.contains("验证码") || text.contains("动态码") || text.contains("取件码") || text.contains("校验码")) {
            return false;
        }
        boolean hasVerb = text.contains("消费")
                || text.contains("付款")
                || text.contains("支付")
                || text.contains("扣款")
                || text.contains("扣费")
                || text.contains("支出")
                || text.contains("入账")
                || text.contains("收款")
                || text.contains("到账")
                || text.contains("转入")
                || text.contains("转出")
                || text.contains("转账")
                || text.contains("转给")
                || text.contains("退款")
                || text.contains("工资")
                || text.contains("代扣")
                || text.contains("动账")
                || text.contains("微信支付")
                || text.contains("支付宝")
                || text.contains("花呗")
                || text.contains("零钱")
                || text.contains("余额宝")
                || text.contains("账单")
                || text.contains("收钱")
                || text.contains("交易")
                || text.contains("余额");

        boolean hasCurrency = text.contains("元")
                || text.contains("¥")
                || text.contains("￥")
                || text.contains("人民币")
                || text.contains("RMB")
                || text.contains("CNY");

        // Also accept decimal amount (e.g. 18.00 / 128.5) when paired with strong payment verbs
        boolean hasDecimalAmount = text.matches("(?s).*\\d+\\.\\d{1,2}.*");
        boolean hasStrongVerb = text.contains("微信支付")
                || text.contains("支付成功")
                || text.contains("付款成功")
                || text.contains("收款到账")
                || text.contains("已支付")
                || text.contains("消费")
                || text.contains("入账")
                || text.contains("扣款")
                || text.contains("转账")
                || text.contains("支出");

        return (hasVerb && hasCurrency) || (hasStrongVerb && hasDecimalAmount);
    }
}
