package com.jialiushui.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import androidx.core.content.ContextCompat;
import java.util.Locale;

public class LedgerNotificationListenerService extends NotificationListenerService {

    private String classifySource(String pkg, String combinedText) {
        if (pkg == null) return null;
        String lower = pkg.toLowerCase(Locale.ROOT);
        if (lower.equals("com.tencent.mm") || lower.contains("tenpay")) {
            return "wechat";
        }
        if (lower.equals("com.eg.android.alipaygphone") || lower.contains("alipay")) {
            return "alipay";
        }
        if (lower.contains("mms")
                || lower.contains("messaging")
                || lower.contains("message")
                || lower.contains("sms")
                || lower.contains("telephony")
                || lower.contains("rcs")
                || lower.contains("smspush")) {
            return "sms";
        }
        if (lower.contains("bank")
                || lower.contains("icbc")
                || lower.contains("cmb")
                || lower.contains("ccb")
                || lower.contains("abc")
                || lower.contains("boc")
                || lower.contains("psbc")
                || lower.contains("comm")
                || lower.contains("bankcomm")
                || lower.contains("spdb")
                || lower.contains("cib")
                || lower.contains("cmbc")
                || lower.contains("ceb")
                || lower.contains("citic")
                || lower.contains("pingan")
                || lower.contains("hxb")
                || lower.contains("cgb")
                || lower.contains("bjb")
                || lower.contains("bosh")
                || lower.contains("nbcb")
                || lower.contains("jsb")
                || lower.contains("njcb")
                || lower.contains("czb")
                || lower.contains("hfb")
                || lower.contains("cbhb")
                || lower.contains("webank")
                || lower.contains("mybank")
                || lower.contains("chinamworld")
                || lower.contains("zhifu")
                || lower.contains("paic")
                || lower.contains("jdpay")
                || lower.contains("bestpay")
                || lower.contains("samsungpay")
                || lower.contains("unionpay")) {
            return "bank";
        }
        // Fallback: if a system/wallet/bank notification explicitly carries bank/WeChat-pay text
        if (combinedText != null && (combinedText.contains("动账")
                || combinedText.contains("对方账户")
                || combinedText.contains("对方户名")
                || combinedText.contains("中国银行")
                || combinedText.contains("工商银行")
                || combinedText.contains("建设银行")
                || combinedText.contains("农业银行")
                || combinedText.contains("招商银行")
                || combinedText.contains("交通银行")
                || combinedText.contains("邮储银行")
                || combinedText.contains("中银")
                || combinedText.contains("微信支付"))) {
            return combinedText.contains("微信支付") ? "wechat" : "bank";
        }
        return null;
    }

    private void appendIfNew(StringBuilder sb, CharSequence cs) {
        if (cs == null || cs.length() == 0) return;
        String piece = cs.toString().trim();
        if (piece.isEmpty()) return;
        if (sb.indexOf(piece) >= 0) return;
        if (sb.length() > 0) sb.append("\n");
        sb.append(piece);
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        CaptureStore.setServiceConnected(getApplicationContext(), true);
    }

    @Override
    public void onListenerDisconnected() {
        super.onListenerDisconnected();
        CaptureStore.setServiceConnected(getApplicationContext(), false);
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        CaptureStore.recordSeen(getApplicationContext());
        CaptureStore.setServiceConnected(getApplicationContext(), true);

        String pkg = sbn.getPackageName();
        Notification notification = sbn.getNotification();
        Bundle extras = notification.extras;

        String title = "";
        StringBuilder bodyBuilder = new StringBuilder();

        if (extras != null) {
            CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence titleBigCs = extras.getCharSequence(Notification.EXTRA_TITLE_BIG);
            CharSequence textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
            CharSequence bigTextCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            CharSequence subTextCs = extras.getCharSequence(Notification.EXTRA_SUB_TEXT);
            CharSequence infoTextCs = extras.getCharSequence(Notification.EXTRA_INFO_TEXT);
            CharSequence summaryTextCs = extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT);
            CharSequence[] textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);

            title = titleBigCs != null && titleBigCs.length() > 0
                    ? titleBigCs.toString()
                    : (titleCs == null ? "" : titleCs.toString());

            appendIfNew(bodyBuilder, bigTextCs);
            appendIfNew(bodyBuilder, textCs);
            if (textLines != null) {
                for (CharSequence line : textLines) {
                    appendIfNew(bodyBuilder, line);
                }
            }
            // Extract MessagingStyle EXTRA_MESSAGES (used heavily by WeChat / SMS apps!)
            try {
                Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
                if (messages != null) {
                    for (Parcelable p : messages) {
                        if (p instanceof Bundle) {
                            Bundle mb = (Bundle) p;
                            appendIfNew(bodyBuilder, mb.getCharSequence("text"));
                        }
                    }
                }
            } catch (Exception ignored) {}

            appendIfNew(bodyBuilder, subTextCs);
            appendIfNew(bodyBuilder, infoTextCs);
            appendIfNew(bodyBuilder, summaryTextCs);
        }

        // Also inspect tickerText (some bank apps & WeChat Pay fallback here)
        appendIfNew(bodyBuilder, notification.tickerText);

        String body = bodyBuilder.toString().trim();
        String combined = title.isEmpty()
                ? body
                : (body.isEmpty() ? title : (title + "\n" + body));
        if (combined.isEmpty()) return;

        String source = classifySource(pkg, combined);
        if (source == null) return;

        String label = "通知";
        if ("wechat".equals(source)) label = "微信支付/红包";
        else if ("alipay".equals(source)) label = "支付宝";
        else if ("bank".equals(source)) label = "银行动账";
        else if ("sms".equals(source)) label = "银行短信";

        if (!CaptureStore.looksFinancial(combined)) {
            // Only log skipped notifications if they actually look bank/wallet related (keeps diag clean)
            if (CaptureStore.hasFinancialHint(combined)) {
                CaptureStore.recordDiag(getApplicationContext(), source, label, "未含金额", combined);
            }
            return;
        }

        boolean added = CaptureStore.append(
                getApplicationContext(),
                pkg,
                label,
                source,
                title,
                combined,
                sbn.getPostTime()
        );
        if (added && CaptureStore.isNotifyQuickJumpEnabled(getApplicationContext())) {
            postQuickJumpNotification(getApplicationContext(), label);
        }
    }

    private void postQuickJumpNotification(Context ctx, String sourceLabel) {
        try {
            if (Build.VERSION.SDK_INT >= 33
                    && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return;
            }
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            String channelId = "jialiushui_capture_jump";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                        channelId,
                        "抓账快捷核对提醒",
                        NotificationManager.IMPORTANCE_DEFAULT
                );
                ch.setDescription("捕获到新账单后提醒点击快速核对，不含任何余额信息");
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
            Intent openIntent = new Intent(ctx, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            openIntent.putExtra("shortcut", "pending");
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getActivity(ctx, 2027, openIntent, flags);

            int pendingCount = CaptureStore.readAll(ctx).length();
            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(ctx, channelId)
                    : new Notification.Builder(ctx);
            builder.setSmallIcon(ctx.getApplicationInfo().icon)
                    .setContentTitle("家流水已捕获 " + sourceLabel)
                    .setContentText("当前共有 " + pendingCount + " 笔待核对，点击立即打开确认")
                    .setContentIntent(pi)
                    .setAutoCancel(true);
            nm.notify(2027, builder.build());
        } catch (Exception ignored) {
            // Silently ignore if OEM blocks self-notifications
        }
    }
}
