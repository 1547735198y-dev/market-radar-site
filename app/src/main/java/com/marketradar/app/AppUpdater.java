package com.marketradar.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Checks GitHub Releases for newer signed APK versions (apk-v*) and supports
 * seamless in-app download + system package installer handoff via FileProvider.
 */
public final class AppUpdater {

    private static final String RELEASES_API =
            "https://api.github.com/repos/1547735198y-dev/market-radar-site/releases?per_page=8";
    private static final Pattern SEMVER_RE = Pattern.compile("(\\d+)(?:\\.(\\d+))?(?:\\.(\\d+))?");

    public interface CheckCallback {
        void onResult(JSONObject result);
    }

    public interface DownloadCallback {
        void onProgress(int pct);
        void onReady(File apkFile);
        void onError(String message);
    }

    private AppUpdater() {}

    public static void checkLatestAsync(CheckCallback callback) {
        new Thread(() -> {
            JSONObject out = new JSONObject();
            try {
                out.put("currentVersion", BuildConfig.VERSION_NAME);
                out.put("currentCode", BuildConfig.VERSION_CODE);

                HttpURLConnection conn = (HttpURLConnection) new URL(RELEASES_API).openConnection();
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(12000);
                conn.setRequestProperty("Accept", "application/vnd.github+json");
                conn.setRequestProperty("User-Agent", "FupanRadar/" + BuildConfig.VERSION_NAME);

                int code = conn.getResponseCode();
                if (code != 200) {
                    out.put("ok", false);
                    out.put("error", "检查更新接口返回 HTTP " + code);
                    callback.onResult(out);
                    return;
                }
                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                }

                JSONArray arr = new JSONArray(sb.toString());
                JSONObject bestRel = null;
                String bestApkUrl = "";
                String bestVer = BuildConfig.VERSION_NAME;

                for (int i = 0; i < arr.length(); i++) {
                    JSONObject rel = arr.getJSONObject(i);
                    if (rel.optBoolean("draft", false)) continue;
                    String tag = rel.optString("tag_name", "");
                    String name = rel.optString("name", "");
                    JSONArray assets = rel.optJSONArray("assets");
                    if (assets == null) continue;
                    String apkUrl = "";
                    for (int j = 0; j < assets.length(); j++) {
                        JSONObject a = assets.getJSONObject(j);
                        if (a.optString("name", "").endsWith(".apk")) {
                            apkUrl = a.optString("browser_download_url", "");
                            break;
                        }
                    }
                    if (apkUrl.isEmpty()) continue;
                    String ver = extractVersion(name, tag);
                    if (bestRel == null || compareSemver(ver, bestVer) > 0) {
                        bestRel = rel;
                        bestApkUrl = apkUrl;
                        bestVer = ver;
                    }
                }

                if (bestRel == null) {
                    out.put("ok", true);
                    out.put("hasUpdate", false);
                    out.put("latestVersion", BuildConfig.VERSION_NAME);
                } else {
                    boolean hasUpdate = compareSemver(bestVer, BuildConfig.VERSION_NAME) > 0;
                    out.put("ok", true);
                    out.put("hasUpdate", hasUpdate);
                    out.put("latestVersion", bestVer);
                    out.put("title", bestRel.optString("name", bestVer));
                    out.put("notes", bestRel.optString("body", ""));
                    out.put("downloadUrl", bestApkUrl);
                    out.put("releaseUrl", bestRel.optString("html_url", ""));
                }
            } catch (Throwable t) {
                try {
                    out.put("ok", false);
                    out.put("error", t.getMessage() != null ? t.getMessage() : "网络连接失败");
                } catch (Exception ignored) {}
            }
            callback.onResult(out);
        }).start();
    }

    public static void downloadApkAsync(Activity activity, String downloadUrl, DownloadCallback cb) {
        if (downloadUrl == null || !downloadUrl.startsWith("https://")) {
            cb.onError("无效的下载地址");
            return;
        }
        new Thread(() -> {
            try {
                File dir = new File(activity.getCacheDir(), "updates");
                if (!dir.exists()) dir.mkdirs();
                File outFile = new File(dir, "fupan-radar-update.apk");

                HttpURLConnection conn = (HttpURLConnection) new URL(downloadUrl).openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("User-Agent", "FupanRadar/" + BuildConfig.VERSION_NAME);

                int status = conn.getResponseCode();
                if (status != 200) {
                    cb.onError("下载失败 (HTTP " + status + ")");
                    return;
                }
                long total = conn.getContentLengthLong();
                long downloaded = 0;
                int lastPct = -1;

                try (InputStream in = conn.getInputStream();
                     FileOutputStream fos = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        fos.write(buf, 0, n);
                        downloaded += n;
                        if (total > 0) {
                            int pct = (int) Math.min(100, (downloaded * 100) / total);
                            if (pct != lastPct && (pct % 5 == 0 || pct == 100)) {
                                lastPct = pct;
                                cb.onProgress(pct);
                            }
                        }
                    }
                }
                cb.onReady(outFile);
            } catch (Throwable t) {
                cb.onError(t.getMessage() != null ? t.getMessage() : "下载中断");
            }
        }).start();
    }

    public static void installApk(Activity activity, File apkFile) {
        Uri uri = FileProvider.getUriForFile(
                activity,
                activity.getPackageName() + ".fileprovider",
                apkFile
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        activity.startActivity(intent);
    }

    private static String extractVersion(String title, String tag) {
        Matcher m1 = SEMVER_RE.matcher(title != null ? title : "");
        if (m1.find()) return normalize(m1);
        Matcher m2 = SEMVER_RE.matcher(tag != null ? tag : "");
        if (m2.find()) return normalize(m2);
        return "0.0.0";
    }

    private static String normalize(Matcher m) {
        String a = m.group(1) != null ? m.group(1) : "0";
        String b = m.group(2) != null ? m.group(2) : "0";
        String c = m.group(3) != null ? m.group(3) : "0";
        return a + "." + b + "." + c;
    }

    private static int compareSemver(String v1, String v2) {
        String[] p1 = v1.split("\\.");
        String[] p2 = v2.split("\\.");
        for (int i = 0; i < 3; i++) {
            int n1 = i < p1.length ? parseIntSafe(p1[i]) : 0;
            int n2 = i < p2.length ? parseIntSafe(p2[i]) : 0;
            if (n1 != n2) return Integer.compare(n1, n2);
        }
        return 0;
    }

    private static int parseIntSafe(String s) {
        try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; }
    }
}
