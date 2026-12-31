package com.jialiushui.app;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Locale;

public class LedgerNotificationListenerService extends NotificationListenerService {

    private String classifySource(String pkg) {
        if (pkg == null) return null;
        String lower = pkg.toLowerCase(Locale.ROOT);
        if (lower.equals("com.tencent.mm")) {
            return "wechat";
        }
        if (lower.equals("com.eg.android.alipaygphone")) {
            return "alipay";
        }
        if (lower.contains("mms") || lower.contains("messaging") || lower.contains("message")) {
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
                || lower.contains("spdb")
                || lower.contains("cib")
                || lower.contains("cmbc")
                || lower.contains("ceb")
                || lower.contains("citic")
                || lower.contains("pingan")
                || lower.contains("hxb")
                || lower.contains("cgb")
                || lower.contains("chinamworld")
                || lower.contains("zhifu")
                || lower.contains("paic")
                || lower.contains("unionpay")) {
            return "bank";
        }
        return null;
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        String pkg = sbn.getPackageName();
        String source = classifySource(pkg);
        if (source == null) return;

        Bundle extras = sbn.getNotification().extras;
        if (extras == null) return;

        CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence bigTextCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        CharSequence[] textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);

        String title = titleCs == null ? "" : titleCs.toString();
        String body = "";
        if (bigTextCs != null && bigTextCs.length() > 0) {
            body = bigTextCs.toString();
        } else if (textCs != null && textCs.length() > 0) {
            body = textCs.toString();
        } else if (textLines != null && textLines.length > 0) {
            StringBuilder sb = new StringBuilder();
            for (CharSequence line : textLines) {
                if (line != null && line.length() > 0) {
                    if (sb.length() > 0) sb.append(" ");
                    sb.append(line);
                }
            }
            body = sb.toString();
        }

        String combined = (title + " " + body).trim();
        if (!CaptureStore.looksFinancial(combined)) return;

        String label = "通知";
        if ("wechat".equals(source)) label = "微信支付";
        else if ("alipay".equals(source)) label = "支付宝";
        else if ("bank".equals(source)) label = "银行动账";
        else if ("sms".equals(source)) label = "银行短信";

        CaptureStore.append(getApplicationContext(), pkg, label, source, title, combined);
    }
}
