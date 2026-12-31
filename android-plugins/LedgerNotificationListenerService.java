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
        if (lower.equals("com.tencent.mm") || lower.contains("tenpay")) {
            return "wechat";
        }
        if (lower.equals("com.eg.android.alipaygphone") || lower.contains("alipay")) {
            return "alipay";
        }
        if (lower.contains("mms") || lower.contains("messaging") || lower.contains("message") || lower.contains("sms")) {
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
        String source = classifySource(pkg);
        if (source == null) return;

        Bundle extras = sbn.getNotification().extras;
        if (extras == null) return;

        CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence bigTextCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        CharSequence subTextCs = extras.getCharSequence(Notification.EXTRA_SUB_TEXT);
        CharSequence[] textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);

        String title = titleCs == null ? "" : titleCs.toString();
        StringBuilder bodyBuilder = new StringBuilder();
        if (bigTextCs != null && bigTextCs.length() > 0) {
            bodyBuilder.append(bigTextCs);
        } else if (textCs != null && textCs.length() > 0) {
            bodyBuilder.append(textCs);
        }
        if (textLines != null && textLines.length > 0) {
            for (CharSequence line : textLines) {
                if (line != null && line.length() > 0) {
                    if (bodyBuilder.length() > 0) bodyBuilder.append(" ");
                    bodyBuilder.append(line);
                }
            }
        }
        if (bodyBuilder.length() == 0 && subTextCs != null && subTextCs.length() > 0) {
            bodyBuilder.append(subTextCs);
        }

        String combined = (title + " " + bodyBuilder.toString()).trim();
        if (!CaptureStore.looksFinancial(combined)) return;

        String label = "通知";
        if ("wechat".equals(source)) label = "微信支付";
        else if ("alipay".equals(source)) label = "支付宝";
        else if ("bank".equals(source)) label = "银行动账";
        else if ("sms".equals(source)) label = "银行短信";

        CaptureStore.append(getApplicationContext(), pkg, label, source, title, combined);
    }
}
