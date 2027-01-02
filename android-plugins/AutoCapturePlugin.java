package com.jialiushui.app;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
import org.json.JSONArray;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

@CapacitorPlugin(
    name = "AutoCapture",
    permissions = {
        @Permission(
            alias = "sms",
            strings = { Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS }
        ),
        @Permission(
            alias = "mic",
            strings = { Manifest.permission.RECORD_AUDIO }
        )
    }
)
public class AutoCapturePlugin extends Plugin {

    private static volatile String pendingShortcut = "";

    public static void setPendingShortcut(String action) {
        if (action != null && !action.trim().isEmpty()) {
            pendingShortcut = action.trim();
        }
    }

    private static class OcrLineToken {
        final String text;
        final Rect box;
        final String colorTag;

        OcrLineToken(String text, Rect box, String colorTag) {
            this.text = text;
            this.box = box;
            this.colorTag = colorTag;
        }
    }

    private String detectTextColorTag(Bitmap bitmap, Rect box, String text) {
        if (bitmap == null || box == null || text == null) return "";
        if (!text.matches(".*\\d.*")) return "";
        int w = bitmap.getWidth();
        int h = bitmap.getHeight();
        int left = Math.max(0, box.left);
        int top = Math.max(0, box.top);
        int right = Math.min(w - 1, box.right);
        int bottom = Math.min(h - 1, box.bottom);
        if (right <= left || bottom <= top) return "";

        int stepX = Math.max(1, (right - left) / 48);
        int stepY = Math.max(1, (bottom - top) / 20);
        int redHits = 0;
        int greenHits = 0;

        for (int y = top; y <= bottom; y += stepY) {
            for (int x = left; x <= right; x += stepX) {
                int pixel = bitmap.getPixel(x, y);
                int r = Color.red(pixel);
                int g = Color.green(pixel);
                int b = Color.blue(pixel);
                int max = Math.max(r, Math.max(g, b));
                int min = Math.min(r, Math.min(g, b));
                if (max - min < 26) continue;
                if (r > g + 26 && r > b + 26 && r > 110) {
                    redHits++;
                } else if (g > r + 16 && g > b + 6 && g > 80) {
                    greenHits++;
                }
            }
        }

        if (redHits >= 3 && redHits >= greenHits * 1.5) return "[红]";
        if (greenHits >= 3 && greenHits >= redHits * 1.5) return "[绿]";
        return "";
    }

    private boolean isNotificationListenerEnabled() {
        String flat = Settings.Secure.getString(
                getContext().getContentResolver(),
                "enabled_notification_listeners"
        );
        if (flat == null || flat.isEmpty()) return false;
        ComponentName cn = new ComponentName(getContext(), LedgerNotificationListenerService.class);
        return flat.contains(cn.flattenToString()) || flat.contains(getContext().getPackageName());
    }

    private boolean isSmsGranted() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECEIVE_SMS)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isReadSmsGranted() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_SMS)
                == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * Fallback inbox scan to recover bank SMS missed when OEM battery savers or RCS throttled SMS_RECEIVED.
     * Tracks scanned SMS IDs so each message is only queued once unless forceRescan is true.
     */
    private int[] scanRecentBankSmsInternal(int lookbackDays, boolean forceRescan) {
        int scanned = 0;
        int captured = 0;
        if (!isReadSmsGranted()) return new int[]{0, 0};

        long now = System.currentTimeMillis();
        long safeDays = Math.max(1, Math.min(30, lookbackDays));
        long lastTs = CaptureStore.getLastSmsScanTs(getContext());
        long defaultStart = now - safeDays * 24L * 60L * 60L * 1000L;
        long sinceTs = forceRescan
                ? defaultStart
                : (lastTs > 0L ? Math.max(defaultStart, lastTs - 5L * 60L * 1000L) : defaultStart);

        Cursor cursor = null;
        try {
            Uri uri = Uri.parse("content://sms/inbox");
            String[] projection = new String[]{"_id", "address", "body", "date"};
            String selection = "date >= ?";
            String[] args = new String[]{String.valueOf(sinceTs)};
            cursor = getContext().getContentResolver().query(uri, projection, selection, args, "date DESC");
            if (cursor != null) {
                int idIdx = cursor.getColumnIndexOrThrow("_id");
                int addrIdx = cursor.getColumnIndexOrThrow("address");
                int bodyIdx = cursor.getColumnIndexOrThrow("body");
                int dateIdx = cursor.getColumnIndexOrThrow("date");

                int count = 0;
                while (cursor.moveToNext() && count < 120) {
                    count++;
                    String smsId = cursor.getString(idIdx);
                    String address = cursor.getString(addrIdx);
                    String body = cursor.getString(bodyIdx);
                    long dateMs = cursor.getLong(dateIdx);
                    if (body == null || body.trim().isEmpty()) continue;

                    if (!forceRescan && CaptureStore.hasScannedSmsId(getContext(), smsId)) {
                        continue;
                    }
                    scanned++;
                    CaptureStore.markScannedSmsId(getContext(), smsId);

                    String cleanBody = body.trim();
                    if (CaptureStore.looksFinancial(cleanBody)) {
                        boolean added = CaptureStore.append(
                                getContext(),
                                "sms.inbox",
                                "银行短信",
                                "sms",
                                address == null ? "" : address,
                                cleanBody,
                                dateMs
                        );
                        if (added) captured++;
                    } else if (CaptureStore.hasFinancialHint(cleanBody)) {
                        CaptureStore.recordDiag(getContext(), "sms", "银行短信", "未含金额", cleanBody);
                    }
                }
            }
            CaptureStore.setLastSmsScanTs(getContext(), now);
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) {
                try { cursor.close(); } catch (Exception ignored) {}
            }
        }
        return new int[]{scanned, captured};
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("notificationListenerEnabled", isNotificationListenerEnabled());
        ret.put("serviceConnected", CaptureStore.isServiceConnected(getContext()));
        ret.put("smsPermissionGranted", isSmsGranted() || isReadSmsGranted());
        ret.put("queuedCount", CaptureStore.readAll(getContext()).length());
        ret.put("seenCount", CaptureStore.getSeenCount(getContext()));
        ret.put("dedupCount", CaptureStore.getDedupCount(getContext()));
        ret.put("lastCapturedLabel", CaptureStore.getLastCapturedLabel(getContext()));
        ret.put("lastCapturedTime", CaptureStore.getLastCapturedTime(getContext()));

        JSONArray diagRaw = CaptureStore.readDiagLog(getContext());
        JSArray diagArr = new JSArray();
        for (int i = diagRaw.length() - 1; i >= 0; i--) {
            try { diagArr.put(diagRaw.getJSONObject(i)); } catch (Exception ignored) {}
        }
        ret.put("diagLog", diagArr);
        call.resolve(ret);
    }

    @PluginMethod
    public void scanRecentSms(PluginCall call) {
        int days = call.getInt("days", 3);
        boolean forceRescan = Boolean.TRUE.equals(call.getBoolean("forceRescan", false));
        int[] res = scanRecentBankSmsInternal(days, forceRescan);
        JSObject ret = new JSObject();
        ret.put("scanned", res[0]);
        ret.put("captured", res[1]);
        ret.put("queuedCount", CaptureStore.readAll(getContext()).length());
        call.resolve(ret);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void openAppDetailsSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void exitToDesktop(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                activity.moveTaskToBack(true);
                call.resolve();
            });
        } else {
            call.resolve();
        }
    }

    @PluginMethod
    public void showSoftKeyboard(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                try {
                    View target = getBridge() != null && getBridge().getWebView() != null
                            ? getBridge().getWebView()
                            : activity.getCurrentFocus();
                    if (target != null) {
                        target.requestFocus();
                        InputMethodManager imm = (InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE);
                        if (imm != null) {
                            imm.showSoftInput(target, InputMethodManager.SHOW_IMPLICIT);
                        }
                    }
                } catch (Exception ignored) {}
                call.resolve();
            });
        } else {
            call.resolve();
        }
    }

    @PluginMethod
    public void requestSmsPermission(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("sms", call, "smsPermissionCallback");
    }

    @PermissionCallback
    private void smsPermissionCallback(PluginCall call) {
        boolean granted = getPermissionState("sms") == PermissionState.GRANTED;
        if (granted) {
            scanRecentBankSmsInternal(3, false);
        }
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestMicPermission(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED
                || getPermissionState("mic") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("mic", call, "micPermissionCallback");
    }

    @PermissionCallback
    private void micPermissionCallback(PluginCall call) {
        boolean granted = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED
                || getPermissionState("mic") == PermissionState.GRANTED;
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void getSpeechCapabilities(PluginCall call) {
        boolean micGranted = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED
                || getPermissionState("mic") == PermissionState.GRANTED;
        boolean hasSpeechIntent = false;
        try {
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            hasSpeechIntent = intent.resolveActivity(getContext().getPackageManager()) != null;
        } catch (Exception ignored) {}
        boolean recognizerAvailable = false;
        try {
            recognizerAvailable = SpeechRecognizer.isRecognitionAvailable(getContext());
        } catch (Exception ignored) {}

        JSObject ret = new JSObject();
        ret.put("micPermissionGranted", micGranted);
        ret.put("hasSystemSpeech", hasSpeechIntent);
        ret.put("recognizerAvailable", recognizerAvailable);
        call.resolve(ret);
    }

    @PluginMethod
    public void startNativeSpeechInput(PluginCall call) {
        try {
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
            intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "请说出一句记账，如：菜市场买排骨68元");
            if (intent.resolveActivity(getContext().getPackageManager()) == null) {
                call.reject("NO_SPEECH_SERVICE");
                return;
            }
            startActivityForResult(call, intent, "nativeSpeechCallback");
        } catch (Exception e) {
            call.reject("NO_SPEECH_SERVICE");
        }
    }

    @ActivityCallback
    private void nativeSpeechCallback(PluginCall call, ActivityResult result) {
        if (call == null) return;
        String text = "";
        if (result != null && result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> matches = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                text = matches.get(0).trim();
            }
        }
        JSObject ret = new JSObject();
        ret.put("text", text);
        ret.put("cancelled", result == null || result.getResultCode() != Activity.RESULT_OK);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncCapturedEvents(PluginCall call) {
        // Priority 1: pull any active bank/WeChat/Alipay notifications sitting in the notification shade first
        LedgerNotificationListenerService.collectActiveNotifications(getContext());
        // Priority 2: fallback bank SMS inbox scan for transactions missed by live app notifications
        scanRecentBankSmsInternal(3, false);

        JSONArray raw = CaptureStore.readAll(getContext());
        JSArray events = new JSArray();
        for (int i = 0; i < raw.length(); i++) {
            try {
                events.put(raw.getJSONObject(i));
            } catch (Exception ignored) {
            }
        }
        JSObject ret = new JSObject();
        ret.put("events", events);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearQueue(PluginCall call) {
        CaptureStore.clear(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getPendingShortcut(PluginCall call) {
        String action = pendingShortcut;
        pendingShortcut = "";
        JSObject ret = new JSObject();
        ret.put("action", action == null ? "" : action);
        call.resolve(ret);
    }

    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        String monthLabel = call.getString("monthLabel", "本月收支");
        Double expense = call.getDouble("expense", 0.0);
        Double budget = call.getDouble("budget", 0.0);
        Double net = call.getDouble("net", 0.0);
        LedgerWidgetProvider.saveAndRefresh(
                getContext(),
                monthLabel,
                expense == null ? 0.0 : expense,
                budget == null ? 0.0 : budget,
                net == null ? 0.0 : net
        );
        call.resolve();
    }

    @PluginMethod
    public void setNotifyQuickJump(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        CaptureStore.setNotifyQuickJump(getContext(), enabled);
        call.resolve();
    }

    private Bitmap decodeScaledBitmap(byte[] bytes, int maxDimension) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);

        int sampleSize = 1;
        int maxSide = Math.max(bounds.outWidth, bounds.outHeight);
        while (maxSide / sampleSize > maxDimension) {
            sampleSize *= 2;
        }

        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sampleSize;
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
    }

    @PluginMethod
    public void recognizeTextFromImage(PluginCall call) {
        String rawBase64 = call.getString("base64");
        if (rawBase64 == null || rawBase64.trim().isEmpty()) {
            call.reject("图片数据为空");
            return;
        }

        final String cleanBase64 = rawBase64.contains(",")
                ? rawBase64.substring(rawBase64.indexOf(',') + 1)
                : rawBase64;

        new Thread(() -> {
            Bitmap bitmap = null;
            try {
                byte[] decoded = Base64.decode(cleanBase64, Base64.DEFAULT);
                bitmap = decodeScaledBitmap(decoded, 2048);
                if (bitmap == null) {
                    call.reject("无法解析所选图片，请换一张清晰截图或小票照片");
                    return;
                }

                final Bitmap finalBitmap = bitmap;
                InputImage image = InputImage.fromBitmap(finalBitmap, 0);
                ChineseTextRecognizerOptions options = new ChineseTextRecognizerOptions.Builder().build();
                TextRecognizer recognizer = TextRecognition.getClient(options);

                recognizer.process(image)
                        .addOnSuccessListener(visionText -> {
                            List<OcrLineToken> tokens = new ArrayList<>();
                            for (Text.TextBlock block : visionText.getTextBlocks()) {
                                for (Text.Line line : block.getLines()) {
                                    String t = line.getText();
                                    Rect box = line.getBoundingBox();
                                    if (t != null && !t.trim().isEmpty() && box != null) {
                                        String colorTag = detectTextColorTag(finalBitmap, box, t.trim());
                                        tokens.add(new OcrLineToken(t.trim(), box, colorTag));
                                    }
                                }
                            }

                            Collections.sort(tokens, Comparator.comparingInt(a -> a.box.centerY()));
                            List<List<OcrLineToken>> rows = new ArrayList<>();
                            for (OcrLineToken tok : tokens) {
                                int cy = tok.box.centerY();
                                List<OcrLineToken> targetRow = null;
                                if (!rows.isEmpty()) {
                                    List<OcrLineToken> last = rows.get(rows.size() - 1);
                                    int sumY = 0;
                                    int sumH = 0;
                                    for (OcrLineToken rTok : last) {
                                        sumY += rTok.box.centerY();
                                        sumH += Math.max(16, rTok.box.height());
                                    }
                                    int avgY = sumY / last.size();
                                    int avgH = sumH / last.size();
                                    if (Math.abs(cy - avgY) <= Math.max(14, avgH * 0.68)) {
                                        targetRow = last;
                                    }
                                }
                                if (targetRow == null) {
                                    targetRow = new ArrayList<>();
                                    rows.add(targetRow);
                                }
                                targetRow.add(tok);
                            }

                            JSArray lines = new JSArray();
                            StringBuilder fullTextBuilder = new StringBuilder();
                            for (List<OcrLineToken> row : rows) {
                                Collections.sort(row, Comparator.comparingInt(a -> a.box.left));
                                StringBuilder rb = new StringBuilder();
                                for (int i = 0; i < row.size(); i++) {
                                    if (i > 0) rb.append(" | ");
                                    OcrLineToken tok = row.get(i);
                                    if (!tok.colorTag.isEmpty()) {
                                        rb.append(tok.colorTag);
                                    }
                                    rb.append(tok.text);
                                }
                                String rowStr = rb.toString().trim();
                                if (!rowStr.isEmpty()) {
                                    lines.put(rowStr);
                                    if (fullTextBuilder.length() > 0) fullTextBuilder.append("\n");
                                    fullTextBuilder.append(rowStr);
                                }
                            }

                            JSObject ret = new JSObject();
                            ret.put("text", fullTextBuilder.length() > 0 ? fullTextBuilder.toString() : (visionText.getText() == null ? "" : visionText.getText()));
                            ret.put("lines", lines);
                            recognizer.close();
                            finalBitmap.recycle();
                            call.resolve(ret);
                        })
                        .addOnFailureListener(e -> {
                            recognizer.close();
                            finalBitmap.recycle();
                            call.reject("本地离线文字识别失败：" + (e.getMessage() == null ? "未知错误" : e.getMessage()));
                        });
            } catch (Exception e) {
                if (bitmap != null && !bitmap.isRecycled()) {
                    bitmap.recycle();
                }
                call.reject("处理图片失败：" + (e.getMessage() == null ? "未知错误" : e.getMessage()));
            }
        }).start();
    }
}
