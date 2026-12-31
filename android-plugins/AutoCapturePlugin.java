package com.jialiushui.app;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
import org.json.JSONArray;

@CapacitorPlugin(
    name = "AutoCapture",
    permissions = {
        @Permission(
            alias = "sms",
            strings = { Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS }
        )
    }
)
public class AutoCapturePlugin extends Plugin {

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

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("notificationListenerEnabled", isNotificationListenerEnabled());
        ret.put("serviceConnected", CaptureStore.isServiceConnected(getContext()));
        ret.put("smsPermissionGranted", isSmsGranted());
        ret.put("queuedCount", CaptureStore.readAll(getContext()).length());
        ret.put("seenCount", CaptureStore.getSeenCount(getContext()));
        ret.put("dedupCount", CaptureStore.getDedupCount(getContext()));
        ret.put("lastCapturedLabel", CaptureStore.getLastCapturedLabel(getContext()));
        ret.put("lastCapturedTime", CaptureStore.getLastCapturedTime(getContext()));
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
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("sms") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncCapturedEvents(PluginCall call) {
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
                            JSArray lines = new JSArray();
                            for (Text.TextBlock block : visionText.getTextBlocks()) {
                                for (Text.Line line : block.getLines()) {
                                    String t = line.getText();
                                    if (t != null && !t.trim().isEmpty()) {
                                        lines.put(t.trim());
                                    }
                                }
                            }
                            JSObject ret = new JSObject();
                            ret.put("text", visionText.getText() == null ? "" : visionText.getText());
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
