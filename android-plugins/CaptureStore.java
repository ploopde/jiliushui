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
    private static final String KEY_DIAG_LOG = "diag_log";
    private static final String KEY_SCANNED_SMS_IDS = "scanned_sms_ids";
    private static final String KEY_LAST_SMS_SCAN_TS = "last_sms_scan_ts";
    private static final String KEY_CONNECTED = "service_connected";
    private static final String KEY_SEEN_COUNT = "seen_count";
    private static final String KEY_DEDUP_COUNT = "dedup_count";
    private static final String KEY_LAST_LABEL = "last_captured_label";
    private static final String KEY_LAST_TIME = "last_captured_time";
    private static final String KEY_NOTIFY_QUICK_JUMP = "notify_quick_jump";
    private static final int MAX_QUEUE = 200;
    private static final int MAX_TEXT_LEN = 1000;
    private static final int MAX_FINGERPRINTS = 120;
    private static final int MAX_DIAG_LOG = 16;
    private static final int MAX_SCANNED_SMS_IDS = 180;
    private static final long DEDUP_WINDOW_MS = 24L * 60L * 60L * 1000L; // 24 hours cross-channel upgrade window
    private static final long EXACT_DEDUP_WINDOW_MS = 24L * 60L * 60L * 1000L; // 24 hours

    // IMPORTANT: (?:,\d{3})+ avoids truncating 4+ digit numbers like 1600 into 160
    private static final String AMOUNT_NUM = "(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)";
    private static final Pattern BALANCE_RE = Pattern.compile(
            "(?:活期|可用|当前|账户|交易后)?余额\\s*(?:为|人民币|RMB)?\\s*[:：]?\\s*[¥￥]?[\\d,]+(?:\\.\\d{1,2})?\\s*元?",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern CARD_TAIL_RE = Pattern.compile("(?:尾号|账户|卡号)\\s*[*＊•·]?\\s*(\\d{4})");
    private static final Pattern KEYWORD_AMT_RE = Pattern.compile(
            "(?:人民币|交易金额|金额|消费|扣款|支出|入账|到账|转入|转出|转账|支付|实付|付款|收款|代扣|收入|存入|汇入|汇款|来账|转来|收到|红包|零钱|收益|领取|贷记|退回|退还|CNY|RMB|¥|￥)\\s*[:：]?\\s*[+-]?\\s*" + AMOUNT_NUM,
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern YUAN_AMT_RE = Pattern.compile(AMOUNT_NUM + "\\s*元");
    private static final Pattern SIGNED_AMT_RE = Pattern.compile("(?:^|[\\s,;:])[+-]\\s*" + AMOUNT_NUM + "(?![-\\d])");

    private static final Pattern OTP_RE = Pattern.compile("验证码|动态码|取件码|校验码|动态口令|安全码");

    private CaptureStore() {}

    public static synchronized void setNotifyQuickJump(Context context, boolean enabled) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_NOTIFY_QUICK_JUMP, enabled).apply();
    }

    public static synchronized boolean isNotifyQuickJumpEnabled(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return prefs.getBoolean(KEY_NOTIFY_QUICK_JUMP, false);
    }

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

    public static synchronized long getLastSmsScanTs(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        return prefs.getLong(KEY_LAST_SMS_SCAN_TS, 0L);
    }

    public static synchronized void setLastSmsScanTs(Context context, long ts) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        prefs.edit().putLong(KEY_LAST_SMS_SCAN_TS, ts).apply();
    }

    public static synchronized boolean hasScannedSmsId(Context context, String id) {
        if (id == null || id.isEmpty()) return false;
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        try {
            JSONArray arr = new JSONArray(prefs.getString(KEY_SCANNED_SMS_IDS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                if (id.equals(arr.optString(i))) return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    public static synchronized void markScannedSmsId(Context context, String id) {
        if (id == null || id.isEmpty()) return;
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        try {
            JSONArray arr = new JSONArray(prefs.getString(KEY_SCANNED_SMS_IDS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                if (id.equals(arr.optString(i))) return;
            }
            arr.put(id);
            if (arr.length() > MAX_SCANNED_SMS_IDS) {
                JSONArray trimmed = new JSONArray();
                for (int i = arr.length() - MAX_SCANNED_SMS_IDS; i < arr.length(); i++) {
                    trimmed.put(arr.optString(i));
                }
                arr = trimmed;
            }
            prefs.edit().putString(KEY_SCANNED_SMS_IDS, arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static synchronized void recordDiag(
            Context context,
            String source,
            String appLabel,
            String status,
            String rawPreview
    ) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        try {
            String stripped = rawPreview == null ? "" : BALANCE_RE.matcher(rawPreview).replaceAll("[余额已隐藏]").trim();
            if (stripped.length() > 48) stripped = stripped.substring(0, 48) + "…";
            JSONArray arr = new JSONArray(prefs.getString(KEY_DIAG_LOG, "[]"));
            JSONObject entry = new JSONObject();
            entry.put("source", source == null ? "sms" : source);
            entry.put("appLabel", appLabel == null ? "" : appLabel);
            entry.put("status", status == null ? "" : status);
            entry.put("preview", stripped);
            entry.put("timestamp", System.currentTimeMillis());
            arr.put(entry);
            if (arr.length() > MAX_DIAG_LOG) {
                JSONArray trimmed = new JSONArray();
                for (int i = arr.length() - MAX_DIAG_LOG; i < arr.length(); i++) {
                    trimmed.put(arr.optJSONObject(i));
                }
                arr = trimmed;
            }
            prefs.edit().putString(KEY_DIAG_LOG, arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static synchronized JSONArray readDiagLog(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        try {
            return new JSONArray(prefs.getString(KEY_DIAG_LOG, "[]"));
        } catch (Exception ignored) {
            return new JSONArray();
        }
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
        boolean isSendingRedPacket = text.matches("(?s).*(?:发红包|发出红包|发送红包|给.{0,8}发.{0,4}红包).*");
        boolean hasExpenseVerb = text.contains("消费") || text.contains("支出") || text.contains("扣款")
                || text.contains("扣费") || text.contains("付款") || text.contains("转出")
                || text.contains("代扣") || text.contains("汇出") || text.contains("已支付")
                || isSendingRedPacket;
        boolean hasIncomeVerb = text.contains("入账") || text.contains("工资") || text.contains("薪资")
                || text.contains("收入") || text.contains("收款") || text.contains("转入")
                || text.contains("到账") || text.contains("退款") || text.contains("退回")
                || text.contains("退还") || text.contains("代发") || text.contains("报销")
                || text.contains("存入") || text.contains("汇入") || text.contains("来账")
                || text.contains("转来") || text.contains("贷记") || text.contains("收到")
                || text.contains("已收款") || text.contains("已领取") || text.contains("领了")
                || text.contains("利息") || text.contains("分红") || text.contains("返现")
                || text.contains("补贴") || text.contains("退税") || text.contains("收益");
        if (hasIncomeVerb && !hasExpenseVerb) {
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
            } else {
                Matcher sm = SIGNED_AMT_RE.matcher(stripped);
                if (sm.find()) {
                    numStr = sm.group(1);
                }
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

    private static final Pattern COUNTERPARTY_RE = Pattern.compile(
            "(?:对方账户|对方户名|对方名称|对方单位|对手户名|对手账户|收款单位|付款单位|收款账户|付款账户|收款方|付款方|收款人|付款人|转入方|转出方|汇款人|汇出方|交易对方)"
    );

    private static boolean hasCounterparty(String text) {
        return text != null && COUNTERPARTY_RE.matcher(text).find();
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

    public static synchronized boolean append(
            Context context,
            String packageName,
            String appLabel,
            String source,
            String title,
            String text
    ) {
        return append(context, packageName, appLabel, source, title, text, System.currentTimeMillis());
    }

    public static synchronized boolean append(
            Context context,
            String packageName,
            String appLabel,
            String source,
            String title,
            String text,
            long eventTimestamp
    ) {
        if (text == null || text.trim().isEmpty()) {
            return false;
        }
        String cleanText = text.trim();
        if (OTP_RE.matcher(cleanText).find()) {
            return false;
        }
        String safeSource = source == null ? "sms" : source;
        String safeText = cleanText.length() > MAX_TEXT_LEN ? cleanText.substring(0, MAX_TEXT_LEN) : cleanText;
        String normText = normalizeText(safeText);
        String txType = detectType(safeText);
        long amountCents = extractAmountCents(safeText);
        String cardTail = extractCardTail(safeText);
        boolean newHasCounterparty = hasCounterparty(safeText);

        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        try {
            long now = System.currentTimeMillis();
            JSONArray arr = new JSONArray(prefs.getString(KEY_QUEUE, "[]"));
            JSONArray fps = pruneFingerprints(new JSONArray(prefs.getString(KEY_FINGERPRINTS, "[]")), now);
            int dedupCount = prefs.getInt(KEY_DEDUP_COUNT, 0);

            boolean isDuplicate = false;
            String matchedId = "";
            String matchedSource = "sms";
            int matchedPriority = 0;
            int matchedLen = 0;
            boolean matchedHasCounterparty = false;

            for (int i = fps.length() - 1; i >= 0; i--) {
                JSONObject fp = fps.optJSONObject(i);
                if (fp == null) continue;
                long age = now - fp.optLong("timestamp", 0L);

                if (normText.equals(fp.optString("textNorm")) && age <= EXACT_DEDUP_WINDOW_MS) {
                    isDuplicate = true;
                    matchedId = fp.optString("itemId", "");
                    matchedSource = fp.optString("source", "sms");
                    matchedPriority = sourcePriority(matchedSource);
                    matchedLen = fp.optInt("textLen", 0);
                    matchedHasCounterparty = fp.optBoolean("hasCounterparty", false);
                    break;
                }

                if (amountCents > 0L
                        && age <= DEDUP_WINDOW_MS
                        && txType.equals(fp.optString("txType"))
                        && amountCents == fp.optLong("amountCents", -1L)) {
                    String prevTail = fp.optString("cardTail", "");
                    if (!cardTail.isEmpty() && !prevTail.isEmpty() && !cardTail.equals(prevTail)) {
                        continue;
                    }
                    String prevSource = fp.optString("source", "sms");
                    boolean isCrossChannel = !safeSource.equals(prevSource);
                    boolean isSameBankOrSmsRepeat = safeSource.equals(prevSource)
                            && ("sms".equals(safeSource) || "bank".equals(safeSource))
                            && age <= 30L * 60L * 1000L;
                    if (isCrossChannel || isSameBankOrSmsRepeat) {
                        isDuplicate = true;
                        matchedId = fp.optString("itemId", "");
                        matchedSource = prevSource;
                        matchedPriority = sourcePriority(prevSource);
                        matchedLen = fp.optInt("textLen", 0);
                        matchedHasCounterparty = fp.optBoolean("hasCounterparty", false);
                        break;
                    }
                }
            }

            if (isDuplicate) {
                dedupCount++;
                int newPriority = sourcePriority(safeSource);
                boolean upgradesSmsToBank = !"sms".equals(safeSource) && "sms".equals(matchedSource);
                boolean addsCounterparty = newHasCounterparty && !matchedHasCounterparty && !"sms".equals(safeSource);
                boolean newIsRicher = upgradesSmsToBank
                        || addsCounterparty
                        || (newPriority > matchedPriority)
                        || (newPriority == matchedPriority && safeText.length() > matchedLen + 6);
                String diagStatus = "已去重";
                if (newIsRicher && !matchedId.isEmpty()) {
                    diagStatus = upgradesSmsToBank || addsCounterparty ? "已升为动账" : "已去重";
                    boolean replacedInQueue = false;
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject existing = arr.optJSONObject(i);
                        if (existing != null && matchedId.equals(existing.optString("id"))) {
                            existing.put("packageName", packageName == null ? "" : packageName);
                            existing.put("appLabel", appLabel == null ? "" : appLabel);
                            existing.put("source", safeSource);
                            existing.put("title", title == null ? "" : title.trim());
                            existing.put("text", safeText);
                            existing.put("timestamp", eventTimestamp > 0 ? eventTimestamp : now);
                            replacedInQueue = true;
                            break;
                        }
                    }
                    // If the earlier SMS was already pulled out of queue, still deliver this richer bank/wallet alert
                    // so JS-side dedup can upgrade the existing SMS record with source='bank' and 对方单位!
                    if (!replacedInQueue && (upgradesSmsToBank || addsCounterparty)) {
                        JSONObject upgraded = new JSONObject();
                        upgraded.put("id", UUID.randomUUID().toString());
                        upgraded.put("packageName", packageName == null ? "" : packageName);
                        upgraded.put("appLabel", appLabel == null ? "" : appLabel);
                        upgraded.put("source", safeSource);
                        upgraded.put("title", title == null ? "" : title.trim());
                        upgraded.put("text", safeText);
                        upgraded.put("timestamp", eventTimestamp > 0 ? eventTimestamp : now);
                        arr.put(upgraded);
                    }
                    for (int i = fps.length() - 1; i >= 0; i--) {
                        JSONObject fp = fps.optJSONObject(i);
                        if (fp != null && matchedId.equals(fp.optString("itemId"))) {
                            fp.put("source", safeSource);
                            fp.put("textNorm", normText);
                            fp.put("textLen", safeText.length());
                            fp.put("hasCounterparty", newHasCounterparty || matchedHasCounterparty);
                            if (!cardTail.isEmpty()) fp.put("cardTail", cardTail);
                            fp.put("timestamp", now);
                            break;
                        }
                    }
                } else if ("sms".equals(safeSource) && "bank".equals(matchedSource)) {
                    diagStatus = "动账优先已略";
                }
                prefs.edit()
                        .putString(KEY_QUEUE, arr.toString())
                        .putString(KEY_FINGERPRINTS, fps.toString())
                        .putInt(KEY_DEDUP_COUNT, dedupCount)
                        .apply();
                recordDiag(context, safeSource, appLabel, diagStatus, safeText);
                return false;
            }

            String newId = UUID.randomUUID().toString();
            JSONObject item = new JSONObject();
            item.put("id", newId);
            item.put("packageName", packageName == null ? "" : packageName);
            item.put("appLabel", appLabel == null ? "" : appLabel);
            item.put("source", safeSource);
            item.put("title", title == null ? "" : title.trim());
            item.put("text", safeText);
            item.put("timestamp", eventTimestamp > 0 ? eventTimestamp : now);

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
            fp.put("hasCounterparty", newHasCounterparty);
            fp.put("timestamp", now);
            fps.put(fp);

            prefs.edit()
                    .putString(KEY_QUEUE, arr.toString())
                    .putString(KEY_FINGERPRINTS, fps.toString())
                    .putString(KEY_LAST_LABEL, appLabel == null ? "" : appLabel)
                    .putLong(KEY_LAST_TIME, now)
                    .apply();
            recordDiag(context, safeSource, appLabel, "已捕获", safeText);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static synchronized JSONArray readAll(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        try {
            JSONArray raw = new JSONArray(prefs.getString(KEY_QUEUE, "[]"));
            // Return bank/wallet notifications ahead of SMS so bank app alerts always take priority
            JSONArray prioritized = new JSONArray();
            for (int targetP = 3; targetP >= 1; targetP--) {
                for (int i = 0; i < raw.length(); i++) {
                    JSONObject obj = raw.optJSONObject(i);
                    if (obj != null && sourcePriority(obj.optString("source", "sms")) == targetP) {
                        prioritized.put(obj);
                    }
                }
            }
            return prioritized;
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }

    public static synchronized void clear(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_QUEUE, "[]").apply();
    }

    public static boolean hasFinancialHint(String text) {
        if (text == null || text.isEmpty()) return false;
        return text.contains("红包")
                || text.contains("零钱")
                || text.contains("微信支付")
                || text.contains("收款")
                || text.contains("入账")
                || text.contains("转入")
                || text.contains("存入")
                || text.contains("汇入")
                || text.contains("到账")
                || text.contains("来账")
                || text.contains("动账")
                || text.contains("中行")
                || text.contains("中国银行")
                || text.contains("工行")
                || text.contains("建行")
                || text.contains("农行")
                || text.contains("招行")
                || text.contains("银行")
                || text.contains("余额")
                || text.contains("消费")
                || text.contains("付款")
                || text.contains("转账");
    }

    public static boolean looksFinancial(String text) {
        if (text == null || text.isEmpty()) return false;
        if (OTP_RE.matcher(text).find()) {
            return false;
        }

        boolean hasVerb = text.contains("消费")
                || text.contains("付款")
                || text.contains("支付")
                || text.contains("扣款")
                || text.contains("扣费")
                || text.contains("支出")
                || text.contains("入账")
                || text.contains("存入")
                || text.contains("已存入")
                || text.contains("汇入")
                || text.contains("汇款")
                || text.contains("汇出")
                || text.contains("来账")
                || text.contains("转来")
                || text.contains("收到")
                || text.contains("收款")
                || text.contains("收钱")
                || text.contains("已收款")
                || text.contains("已收钱")
                || text.contains("已领取")
                || text.contains("领了")
                || text.contains("到账")
                || text.contains("转入")
                || text.contains("转出")
                || text.contains("转账")
                || text.contains("转给")
                || text.contains("退款")
                || text.contains("退回")
                || text.contains("退还")
                || text.contains("代发")
                || text.contains("贷记")
                || text.contains("工资")
                || text.contains("薪资")
                || text.contains("报销")
                || text.contains("补贴")
                || text.contains("退税")
                || text.contains("分红")
                || text.contains("利息")
                || text.contains("返现")
                || text.contains("收益")
                || text.contains("代扣")
                || text.contains("动账")
                || text.contains("红包")
                || text.contains("微信红包")
                || text.contains("微信支付")
                || text.contains("收款助手")
                || text.contains("收钱助手")
                || text.contains("支付宝")
                || text.contains("花呗")
                || text.contains("零钱")
                || text.contains("零钱通")
                || text.contains("余额宝")
                || text.contains("账单")
                || text.contains("交易")
                || text.contains("余额")
                || text.contains("借记卡")
                || text.contains("储蓄卡")
                || text.contains("信用卡")
                || text.contains("银联入账")
                || text.contains("跨行转入");

        boolean hasCurrency = text.contains("元")
                || text.contains("¥")
                || text.contains("￥")
                || text.contains("人民币")
                || text.contains("RMB")
                || text.contains("CNY");

        // Accept any numeric amount when paired with unambiguous bank/wallet/payment verbs
        boolean hasAmountNum = text.matches("(?s).*\\d+(?:,\\d{3})*(?:\\.\\d{1,2})?.*");
        boolean hasDecimalAmount = text.matches("(?s).*\\d+\\.\\d{1,2}.*");
        boolean hasStrongVerb = text.contains("微信支付")
                || text.contains("微信红包")
                || text.contains("已存入零钱")
                || text.contains("存入零钱")
                || text.contains("零钱入账")
                || text.contains("收款助手")
                || text.contains("支付成功")
                || text.contains("付款成功")
                || text.contains("收款到账")
                || text.contains("已收款")
                || text.contains("已支付")
                || text.contains("跨行转入")
                || text.contains("银联入账")
                || text.contains("消费")
                || text.contains("入账")
                || text.contains("存入")
                || text.contains("汇入")
                || text.contains("来账")
                || text.contains("转入")
                || text.contains("到账")
                || text.contains("收款")
                || text.contains("收入")
                || text.contains("扣款")
                || text.contains("转账")
                || text.contains("支出")
                || text.contains("动账")
                || text.contains("代发")
                || text.contains("退款");

        // Exclude pure phone-number / chat-only noise with no decimal and no currency
        if (hasStrongVerb && hasDecimalAmount) return true;
        if (hasVerb && hasCurrency && hasAmountNum) return true;
        if (hasStrongVerb && hasAmountNum && extractAmountCents(text) > 0L) return true;
        return false;
    }
}
