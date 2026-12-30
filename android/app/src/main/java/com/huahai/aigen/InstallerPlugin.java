package com.huahai.aigen;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name = "Installer")
public class InstallerPlugin extends Plugin {
    private final AtomicBoolean installing = new AtomicBoolean();

    @PluginMethod
    public void installApk(PluginCall call) {
        if (!installing.compareAndSet(false, true)) {
            call.reject("已有下载任务");
            return;
        }
        new Thread(() -> {
            try {
                String pkg = getContext().getPackageName();
                String version = call.getString("version", "");
                String digest = call.getString("digest", "");
                int size = call.getInt("size", 0);
                boolean preview = pkg.endsWith(".preview");
                String tag = version + (preview ? "-preview" : "");
                String name = preview ? "Huahai-Studio-" + tag + ".apk" : "huahai-ai-image-" + tag + "-android.apk";
                String url = "https://github.com/mxl2498/huahai-ai-image/releases/download/v" + tag + "/" + name;
                if (!version.matches("[0-9]+[.][0-9]+[.][0-9]+") || !digest.matches("[a-f0-9]{64}") ||
                    size <= 0 || size > 150 * 1024 * 1024 || !url.equals(call.getString("url"))) {
                    call.reject("更新信息无效");
                    return;
                }
                File file = new File(getContext().getCacheDir(), "studio-update.apk");
                download(url, file, size, digest);
                PackageManager pm = getContext().getPackageManager();
                // GET_SIGNATURES also works on Android 7 and 8.
                PackageInfo current = pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES);
                PackageInfo next = pm.getPackageArchiveInfo(file.getPath(), PackageManager.GET_SIGNATURES);
                if (next == null || !pkg.equals(next.packageName) || !tag.equals(next.versionName)
                    || next.versionCode <= current.versionCode || next.signatures == null || next.signatures.length != 1
                    || !Arrays.equals(next.signatures, current.signatures)) {
                    file.delete();
                    call.reject("安装包版本、包名或签名不匹配");
                    return;
                }
                Intent intent;
                if (Build.VERSION.SDK_INT >= 26 && !pm.canRequestPackageInstalls()) {
                    intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + pkg));
                    getContext().startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    call.reject("请允许安装此来源的应用，再从「我的」检查更新");
                    return;
                }
                Uri uri = FileProvider.getUriForFile(getContext(), pkg + ".fileprovider", file);
                intent = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive");
                getContext().startActivity(intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
            } catch (Exception e) {
                call.reject("更新下载、校验或安装失败，请检查网络和安装权限");
            } finally {
                installing.set(false);
            }
        }, "StudioUpdate").start();
    }

    private void download(String url, File file, int size, String digest) throws Exception {
        HttpsURLConnection conn = (HttpsURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(20000);
        conn.setReadTimeout(60000);
        conn.setRequestProperty("Accept-Encoding", "identity");
        try {
            if (conn.getResponseCode() != 200) throw new IOException();
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            int total = 0;
            try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(file)) {
                byte[] buffer = new byte[65536];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    total += read;
                    if (total > size) throw new IOException();
                    sha.update(buffer, 0, read);
                    out.write(buffer, 0, read);
                }
            }
            StringBuilder actual = new StringBuilder();
            for (byte b : sha.digest()) actual.append(String.format("%02x", b & 255));
            if (total != size || !digest.equals(actual.toString())) throw new IOException();
        } catch (Exception e) {
            file.delete();
            throw e;
        } finally {
            conn.disconnect();
        }
    }
}
