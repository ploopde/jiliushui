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

// 2. Register AutoCapturePlugin in MainActivity.java
const mainActivityPath = path.join(javaDir, 'MainActivity.java');
if (fs.existsSync(mainActivityPath)) {
  let content = fs.readFileSync(mainActivityPath, 'utf-8');
  if (!content.includes('AutoCapturePlugin.class')) {
    content = content.replace(
      'import com.getcapacitor.BridgeActivity;',
      'import android.os.Bundle;\nimport com.getcapacitor.BridgeActivity;'
    );
    content = content.replace(
      'public class MainActivity extends BridgeActivity {}',
      `public class MainActivity extends BridgeActivity {\n    @Override\n    public void onCreate(Bundle savedInstanceState) {\n        registerPlugin(AutoCapturePlugin.class);\n        super.onCreate(savedInstanceState);\n    }\n}`
    );
    // Fallback if class body already spans multiple lines
    if (!content.includes('AutoCapturePlugin.class')) {
      content = content.replace(
        /public class MainActivity extends BridgeActivity\s*\{/,
        `public class MainActivity extends BridgeActivity {\n    @Override\n    public void onCreate(Bundle savedInstanceState) {\n        registerPlugin(AutoCapturePlugin.class);\n        super.onCreate(savedInstanceState);\n    }`
      );
    }
    fs.writeFileSync(mainActivityPath, content, 'utf-8');
    console.log('Registered AutoCapturePlugin in MainActivity.java');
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
