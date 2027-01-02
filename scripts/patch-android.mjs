import fs from 'fs';
import path from 'path';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'));
const version = pkg.version || '1.2.0';
const parts = version.split('.').map((n) => parseInt(n, 10) || 0);
const versionCode = Math.max(1, (parts[0] || 0) * 10000 + (parts[1] || 0) * 100 + (parts[2] || 0));

const javaDir = path.join(root, 'android/app/src/main/java/com/jialiushui/app');
const pluginSrcDir = path.join(root, 'android-plugins');

if (!fs.existsSync(javaDir)) {
  console.error('Android java directory not found:', javaDir);
  process.exit(1);
}

// 1. Copy native plugin Java files
for (const file of fs.readdirSync(pluginSrcDir)) {
  if (file.endsWith('.java')) {
    fs.copyFileSync(path.join(pluginSrcDir, file), path.join(javaDir, file));
    console.log('Copied native file:', file);
  }
}

// 2. Register AutoCapturePlugin & desktop shortcut forwarding in MainActivity.java
const mainActivityPath = path.join(javaDir, 'MainActivity.java');
if (fs.existsSync(mainActivityPath)) {
  let content = fs.readFileSync(mainActivityPath, 'utf-8');
  const desiredClassBody = `package com.jialiushui.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AutoCapturePlugin.class);
        super.onCreate(savedInstanceState);
        handleShortcutIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShortcutIntent(intent);
    }

    private void handleShortcutIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra("shortcut");
        if (action != null && !action.isEmpty()) {
            AutoCapturePlugin.setPendingShortcut(action);
            intent.removeExtra("shortcut");
        }
    }
}
`;
  if (!content.includes('handleShortcutIntent')) {
    fs.writeFileSync(mainActivityPath, desiredClassBody, 'utf-8');
    console.log('Registered AutoCapturePlugin and shortcuts in MainActivity.java');
  }
}

// 3. Patch AndroidManifest.xml with SMS permissions, NotificationListenerService, and SMS receiver
const manifestPath = path.join(root, 'android/app/src/main/AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf-8');

  if (!manifest.includes('android.permission.RECEIVE_SMS')) {
    manifest = manifest.replace(
      '</manifest>',
      `    <uses-permission android:name="android.permission.RECEIVE_SMS" />\n    <uses-permission android:name="android.permission.READ_SMS" />\n</manifest>`
    );
  }

  if (!manifest.includes('android.permission.CAMERA')) {
    manifest = manifest.replace(
      '</manifest>',
      `    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>`
    );
  }

  if (!manifest.includes('LedgerNotificationListenerService')) {
    const components = `
        <service
            android:name=".LedgerNotificationListenerService"
            android:label="家流水自动记账监听"
            android:exported="true"
            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE">
            <intent-filter>
                <action android:name="android.service.notification.NotificationListenerService" />
            </intent-filter>
        </service>

        <receiver
            android:name=".LedgerSmsReceiver"
            android:exported="true"
            android:permission="android.permission.BROADCAST_SMS">
            <intent-filter android:priority="999">
                <action android:name="android.provider.Telephony.SMS_RECEIVED" />
            </intent-filter>
        </receiver>
    </application>`;
    manifest = manifest.replace('</application>', components);
  }

  if (!manifest.includes('android.app.shortcuts')) {
    manifest = manifest.replace(
      '</activity>',
      `            <meta-data\n                android:name="android.app.shortcuts"\n                android:resource="@xml/shortcuts" />\n        </activity>`
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf-8');
  console.log('Patched AndroidManifest.xml');
}

// 4. Sync Android versionName & versionCode from package.json and add offline Chinese ML Kit OCR
const gradlePath = path.join(root, 'android/app/build.gradle');
if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, 'utf-8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);

  if (!gradle.includes('com.google.mlkit:text-recognition-chinese')) {
    gradle = gradle.replace(
      /dependencies\s*\{/,
      `dependencies {\n    implementation 'com.google.mlkit:text-recognition-chinese:16.0.1'`
    );
    console.log('Added bundled ML Kit Chinese OCR dependency');
  }

  fs.writeFileSync(gradlePath, gradle, 'utf-8');
  console.log(`Synced Android version: v${version} (code ${versionCode})`);
}

// 5. Install custom 家流水 launcher icons (replaces default Capacitor icon)
const iconSrcDir = path.join(root, 'android-icons');
const resDir = path.join(root, 'android/app/src/main/res');
if (fs.existsSync(iconSrcDir) && fs.existsSync(resDir)) {
  const buckets = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  for (const bucket of buckets) {
    const srcBucket = path.join(iconSrcDir, bucket);
    const dstBucket = path.join(resDir, bucket);
    if (!fs.existsSync(srcBucket)) continue;
    fs.mkdirSync(dstBucket, { recursive: true });
    for (const file of fs.readdirSync(srcBucket)) {
      if (file.endsWith('.png')) {
        fs.copyFileSync(path.join(srcBucket, file), path.join(dstBucket, file));
      }
    }
  }

  // Remove any conflicting vector foreground XMLs so our custom PNG always wins
  for (const rel of [
    'drawable/ic_launcher_foreground.xml',
    'drawable-v24/ic_launcher_foreground.xml',
    'drawable/ic_launcher_background.xml',
  ]) {
    const p = path.join(resDir, rel);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      console.log('Removed default icon XML:', rel);
    }
  }

  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1C5546</color>\n</resources>\n`
  );

  const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  fs.mkdirSync(anydpiDir, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background" />\n    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n</adaptive-icon>\n`;
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml);
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml);
  console.log('Installed custom 家流水 Android launcher icons');
}

// 6. Install long-press Android desktop shortcuts (记一笔 / 语音记账 / 拍小票 / 自动记账)
const xmlDir = path.join(root, 'android/app/src/main/res/xml');
const shortcutValuesDir = path.join(root, 'android/app/src/main/res/values');
if (fs.existsSync(path.join(root, 'android/app/src/main/res'))) {
  fs.mkdirSync(xmlDir, { recursive: true });
  fs.mkdirSync(shortcutValuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(shortcutValuesDir, 'shortcuts_strings.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="sc_add">记一笔</string>
    <string name="sc_voice">语音记账</string>
    <string name="sc_camera">拍小票</string>
    <string name="sc_pending">自动记账</string>
</resources>
`,
    'utf-8'
  );
  const shortcutsXml = `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut
        android:shortcutId="quick_add"
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="@string/sc_add">
        <intent
            android:action="android.intent.action.VIEW"
            android:targetPackage="com.jialiushui.app"
            android:targetClass="com.jialiushui.app.MainActivity">
            <extra android:name="shortcut" android:value="add" />
        </intent>
    </shortcut>
    <shortcut
        android:shortcutId="quick_voice"
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="@string/sc_voice">
        <intent
            android:action="android.intent.action.VIEW"
            android:targetPackage="com.jialiushui.app"
            android:targetClass="com.jialiushui.app.MainActivity">
            <extra android:name="shortcut" android:value="voice" />
        </intent>
    </shortcut>
    <shortcut
        android:shortcutId="quick_camera"
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="@string/sc_camera">
        <intent
            android:action="android.intent.action.VIEW"
            android:targetPackage="com.jialiushui.app"
            android:targetClass="com.jialiushui.app.MainActivity">
            <extra android:name="shortcut" android:value="camera" />
        </intent>
    </shortcut>
    <shortcut
        android:shortcutId="quick_pending"
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="@string/sc_pending">
        <intent
            android:action="android.intent.action.VIEW"
            android:targetPackage="com.jialiushui.app"
            android:targetClass="com.jialiushui.app.MainActivity">
            <extra android:name="shortcut" android:value="pending" />
        </intent>
    </shortcut>
</shortcuts>
`;
  fs.writeFileSync(path.join(xmlDir, 'shortcuts.xml'), shortcutsXml, 'utf-8');
  console.log('Installed Android desktop shortcuts.xml');
}
