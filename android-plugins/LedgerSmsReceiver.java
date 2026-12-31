package com.jialiushui.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.telephony.SmsMessage;

public class LedgerSmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !"android.provider.Telephony.SMS_RECEIVED".equals(intent.getAction())) {
            return;
        }
        Bundle bundle = intent.getExtras();
        if (bundle == null) return;

        Object[] pdus = (Object[]) bundle.get("pdus");
        String format = bundle.getString("format");
        if (pdus == null || pdus.length == 0) return;

        StringBuilder fullMessage = new StringBuilder();
        String sender = "";
        for (Object pdu : pdus) {
            if (!(pdu instanceof byte[])) continue;
            SmsMessage msg = SmsMessage.createFromPdu((byte[]) pdu, format);
            if (msg != null) {
                if (sender.isEmpty() && msg.getOriginatingAddress() != null) {
                    sender = msg.getOriginatingAddress();
                }
                if (msg.getMessageBody() != null) {
                    fullMessage.append(msg.getMessageBody());
                }
            }
        }

        String text = fullMessage.toString().trim();
        if (CaptureStore.looksFinancial(text)) {
            CaptureStore.append(context.getApplicationContext(), "sms.receiver", "银行短信", "sms", sender, text);
        }
    }
}
