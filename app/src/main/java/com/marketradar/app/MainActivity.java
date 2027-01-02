package com.marketradar.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import org.json.JSONObject;

import java.io.File;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends AppCompatActivity {

    private static final String HOME_URL = "https://yystock.me/m/";
    private static final String HOME_HOST = "yystock.me";
    private static final String FALLBACK_HOST = "20-205-12-198.sslip.io";

    private FrameLayout rootLayout;
    private WebView webView;
    private SwipeRefreshLayout swipeRefresh;
    private ProgressBar progressBar;
    private long lastBackPressMs = 0L;
    private final AtomicBoolean splashKeep = new AtomicBoolean(true);
    private volatile boolean pullToRefreshEnabled = true;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splashScreen = SplashScreen.installSplashScreen(this);
        splashScreen.setKeepOnScreenCondition(splashKeep::get);

        super.onCreate(savedInstanceState);

        boolean isDark = isSystemDark();
        int bgColor = Color.parseColor(isDark ? "#000000" : "#F2F2F7");

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(bgColor);
        rootLayout.setFitsSystemWindows(false);

        applySystemBarAppearance(isDark, bgColor);

        // Edge-to-edge safe-area padding (display cutout + system bars)
        rootLayout.setOnApplyWindowInsetsListener((v, insets) -> {
            int top;
            int bottom;
            int left;
            int right;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top;
                bottom = bars.bottom;
                left = bars.left;
                right = bars.right;
            } else {
                top = insets.getSystemWindowInsetTop();
                bottom = insets.getSystemWindowInsetBottom();
                left = insets.getSystemWindowInsetLeft();
                right = insets.getSystemWindowInsetRight();
            }
            v.setPadding(left, top, right, bottom);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                return WindowInsets.CONSUMED;
            }
            return insets;
        });

        swipeRefresh = new SwipeRefreshLayout(this);
        swipeRefresh.setColorSchemeColors(
                Color.parseColor("#0A84FF"),
                Color.parseColor("#FF453A")
        );
        swipeRefresh.setProgressBackgroundColorSchemeColor(Color.parseColor(isDark ? "#1C1C1E" : "#FFFFFF"));

        webView = new WebView(this);
        webView.setBackgroundColor(bgColor);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setAllowFileAccess(false);
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setUserAgentString(ws.getUserAgentString() + " FupanRadarApp/" + BuildConfig.VERSION_NAME);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        // Expose strictly origin-checked native bridge
        webView.addJavascriptInterface(new RadarNativeBridge(), "RadarNative");

        // Delegate binary/APK downloads cleanly to system browser
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception e) {
                Toast.makeText(MainActivity.this, "无法调起浏览器下载", Toast.LENGTH_SHORT).show();
            }
        });

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        FrameLayout.LayoutParams pbLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                Math.round(2.5f * getResources().getDisplayMetrics().density)
        );

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 100) {
                    progressBar.setVisibility(View.GONE);
                    swipeRefresh.setRefreshing(false);
                    splashKeep.set(false);
                } else {
                    if (progressBar.getVisibility() != View.VISIBLE) {
                        progressBar.setVisibility(View.VISIBLE);
                    }
                    progressBar.setProgress(newProgress);
                }
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isTrustedUri(uri)) {
                    return false;
                }
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(intent);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "无法打开外部链接", Toast.LENGTH_SHORT).show();
                }
                return true;
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                splashKeep.set(false);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                swipeRefresh.setRefreshing(false);
                progressBar.setVisibility(View.GONE);
                splashKeep.set(false);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    swipeRefresh.setRefreshing(false);
                    splashKeep.set(false);
                    boolean darkNow = isSystemDark();
                    String bg = darkNow ? "#000000" : "#F2F2F7";
                    String card = darkNow ? "#1C1C1E" : "#FFFFFF";
                    String fg = darkNow ? "#FFFFFF" : "#000000";
                    String sub = darkNow ? "#AEAEB2" : "#636366";
                    String retryHtml = "<!DOCTYPE html><html lang='zh-CN'><head><meta charset='UTF-8'/>"
                            + "<meta name='viewport' content='width=device-width,initial-scale=1'/>"
                            + "<style>body{margin:0;background:" + bg + ";color:" + fg + ";font-family:-apple-system,sans-serif;"
                            + "display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;box-sizing:border-box;}"
                            + ".box{width:100%;max-width:340px;background:" + card + ";border-radius:22px;padding:28px 22px;text-align:center;}"
                            + "h2{margin:0 0 8px;font-size:19px;}p{color:" + sub + ";font-size:14px;margin:0 0 22px;line-height:1.55;}"
                            + ".btn{display:block;width:100%;box-sizing:border-box;padding:13px 18px;border-radius:14px;background:#0066D6;color:#fff;"
                            + "text-decoration:none;font-weight:600;font-size:15px;margin-bottom:10px;}"
                            + ".subbtn{background:transparent;color:#0A84FF;font-size:14px;padding:10px;}</style></head><body>"
                            + "<div class='box'><h2>网络暂时中断</h2>"
                            + "<p>当前未能连接至香港云端节点（yystock.me），请检查移动网络或 Wi-Fi 后重试。</p>"
                            + "<a class='btn' href='" + HOME_URL + "'>重新连接主站</a>"
                            + "<a class='btn subbtn' href='https://" + FALLBACK_HOST + "/m/'>切换备用通道</a>"
                            + "</div></body></html>";
                    view.loadDataWithBaseURL(HOME_URL, retryHtml, "text/html", "UTF-8", HOME_URL);
                }
            }
        });

        swipeRefresh.setOnChildScrollUpCallback((parent, child) ->
                !pullToRefreshEnabled || webView.getScrollY() > 0 || webView.canScrollVertically(-1)
        );
        swipeRefresh.setOnRefreshListener(() -> {
            performHaptic("medium");
            webView.getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
            webView.reload();
            webView.postDelayed(() -> webView.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT), 2000);
        });

        swipeRefresh.addView(webView, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        rootLayout.addView(swipeRefresh, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        rootLayout.addView(progressBar, pbLp);

        setContentView(rootLayout);

        // Safety fallback so SplashScreen never holds > 900ms even on slow network
        rootLayout.postDelayed(() -> splashKeep.set(false), 900);

        String targetTab = extractTabFromIntent(getIntent());
        if (savedInstanceState != null && targetTab == null) {
            webView.restoreState(savedInstanceState);
        } else {
            String startUrl = targetTab != null ? (HOME_URL + "#" + targetTab) : HOME_URL;
            webView.loadUrl(startUrl);
        }

        // Android 13-15+ compatible edge-swipe back handler (never exits while stock sheet is open)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                handleSmartBack();
            }
        });

        // Keep Home Screen Widget fresh whenever app is launched
        RadarWidgetProvider.enqueueImmediateRefresh(this);
    }

    @Override
    protected void onNewIntent(@NonNull Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String targetTab = extractTabFromIntent(intent);
        if (targetTab != null && webView != null) {
            dispatchJsEvent("window.__onNativeSwitchTab && window.__onNativeSwitchTab(" + JSONObject.quote(targetTab) + ");");
        }
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        boolean isDark = isSystemDark();
        int bgColor = Color.parseColor(isDark ? "#000000" : "#F2F2F7");
        applySystemBarAppearance(isDark, bgColor);
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    private void handleSmartBack() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "(function(){try{return (typeof window.__handleNativeBack==='function'&&window.__handleNativeBack())?'1':'0';}catch(e){return '0';}})()",
                    val -> {
                        if ("\"1\"".equals(val) || "1".equals(val)) {
                            return;
                        }
                        if (webView != null && webView.canGoBack()) {
                            webView.goBack();
                            return;
                        }
                        handleDoubleBackExit();
                    }
            );
            return;
        }
        handleDoubleBackExit();
    }

    private void handleDoubleBackExit() {
        long now = SystemClock.uptimeMillis();
        if (now - lastBackPressMs < 2000L) {
            finish();
        } else {
            lastBackPressMs = now;
            performHaptic("light");
            Toast.makeText(this, "再按一次退出最新资讯", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("RadarNative");
            webView.destroy();
        }
        super.onDestroy();
    }

    private boolean isSystemDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    private boolean isTrustedUri(Uri uri) {
        if (uri == null) return false;
        if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
        String host = uri.getHost();
        return host != null && (host.equalsIgnoreCase(HOME_HOST)
                || host.equalsIgnoreCase("www." + HOME_HOST)
                || host.equalsIgnoreCase(FALLBACK_HOST));
    }

    private boolean isCurrentPageTrusted() {
        final String[] holder = new String[1];
        if (android.os.Looper.myLooper() == android.os.Looper.getMainLooper()) {
            holder[0] = webView != null ? webView.getUrl() : null;
        } else {
            final Object lock = new Object();
            synchronized (lock) {
                runOnUiThread(() -> {
                    holder[0] = webView != null ? webView.getUrl() : null;
                    synchronized (lock) { lock.notifyAll(); }
                });
                try { lock.wait(1500); } catch (InterruptedException ignored) {}
            }
        }
        if (holder[0] == null) return false;
        return isTrustedUri(Uri.parse(holder[0]));
    }

    private String extractTabFromIntent(Intent intent) {
        if (intent == null) return null;
        Uri data = intent.getData();
        if (data != null && "fupanradar".equalsIgnoreCase(data.getScheme()) && "tab".equalsIgnoreCase(data.getHost())) {
            String seg = data.getLastPathSegment();
            if ("overview".equals(seg) || "portfolio".equals(seg) || "briefs".equals(seg) || "radar".equals(seg)) {
                return seg;
            }
        }
        return null;
    }

    private void applySystemBarAppearance(boolean isDark, int bgColor) {
        Window window = getWindow();
        if (window == null) return;
        window.setStatusBarColor(bgColor);
        window.setNavigationBarColor(bgColor);
        WindowInsetsControllerCompat ctrl = new WindowInsetsControllerCompat(window, window.getDecorView());
        ctrl.setAppearanceLightStatusBars(!isDark);
        ctrl.setAppearanceLightNavigationBars(!isDark);
        if (rootLayout != null) rootLayout.setBackgroundColor(bgColor);
        if (webView != null) webView.setBackgroundColor(bgColor);
        if (swipeRefresh != null) {
            swipeRefresh.setProgressBackgroundColorSchemeColor(Color.parseColor(isDark ? "#1C1C1E" : "#FFFFFF"));
        }
    }

    private void performHaptic(String type) {
        if (webView == null) return;
        int code = HapticFeedbackConstants.CLOCK_TICK;
        if ("medium".equals(type)) {
            code = HapticFeedbackConstants.CONTEXT_CLICK;
        } else if ("warning".equals(type)) {
            code = HapticFeedbackConstants.LONG_PRESS;
        }
        webView.performHapticFeedback(code, HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING);
    }

    private void dispatchJsEvent(String js) {
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    /**
     * Native JSBridge exposed as `window.RadarNative` strictly for trusted origins.
     */
    private final class RadarNativeBridge {

        @JavascriptInterface
        public boolean isNativeApp() {
            return true;
        }

        @JavascriptInterface
        public String getAppInfo() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("versionName", BuildConfig.VERSION_NAME);
                obj.put("versionCode", BuildConfig.VERSION_CODE);
                obj.put("packageName", getPackageName());
                obj.put("device", Build.MANUFACTURER + " " + Build.MODEL);
                obj.put("sdkInt", Build.VERSION.SDK_INT);
                obj.put("biometricAvailable", BiometricVault.isAvailable(MainActivity.this));
                obj.put("biometricEnrolled", BiometricVault.hasSecret(MainActivity.this));
            } catch (Exception ignored) {}
            return obj.toString();
        }

        @JavascriptInterface
        public void setSystemBarTheme(boolean isDark, String hexColor) {
            if (!isCurrentPageTrusted()) return;
            runOnUiThread(() -> {
                int color;
                try {
                    color = Color.parseColor(hexColor);
                } catch (Exception e) {
                    color = Color.parseColor(isDark ? "#000000" : "#F2F2F7");
                }
                applySystemBarAppearance(isDark, color);
            });
        }

        @JavascriptInterface
        public void setPullToRefreshEnabled(boolean enabled) {
            if (!isCurrentPageTrusted()) return;
            pullToRefreshEnabled = enabled;
        }

        @JavascriptInterface
        public void haptic(String type) {
            if (!isCurrentPageTrusted()) return;
            runOnUiThread(() -> performHaptic(type));
        }

        @JavascriptInterface
        public void shareText(String title, String text) {
            if (!isCurrentPageTrusted()) return;
            runOnUiThread(() -> {
                try {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("text/plain");
                    if (title != null && !title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
                    send.putExtra(Intent.EXTRA_TEXT, text != null ? text : "");
                    startActivity(Intent.createChooser(send, "分享资讯内容"));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "无法调起系统分享", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void clearCache() {
            if (!isCurrentPageTrusted()) return;
            runOnUiThread(() -> {
                if (webView != null) {
                    webView.clearCache(true);
                    webView.reload();
                }
                Toast.makeText(MainActivity.this, "已清理本地网页缓存", Toast.LENGTH_SHORT).show();
            });
        }

        @JavascriptInterface
        public boolean isBiometricAvailable() {
            return isCurrentPageTrusted() && BiometricVault.isAvailable(MainActivity.this);
        }

        @JavascriptInterface
        public boolean hasBiometricSecret() {
            return isCurrentPageTrusted() && BiometricVault.hasSecret(MainActivity.this);
        }

        @JavascriptInterface
        public boolean saveBiometricSecret(String secret) {
            if (!isCurrentPageTrusted()) return false;
            return BiometricVault.saveSecret(MainActivity.this, secret);
        }

        @JavascriptInterface
        public void clearBiometricSecret() {
            if (!isCurrentPageTrusted()) return;
            BiometricVault.clearSecret(MainActivity.this);
        }

        @JavascriptInterface
        public void requestBiometricUnlock() {
            if (!isCurrentPageTrusted()) return;
            runOnUiThread(() -> BiometricVault.authenticateAndUnseal(MainActivity.this, new BiometricVault.UnlockCallback() {
                @Override
                public void onSuccess(String secret) {
                    performHaptic("medium");
                    dispatchJsEvent("window.__onNativeBiometricSuccess && window.__onNativeBiometricSuccess(" + JSONObject.quote(secret) + ");");
                }

                @Override
                public void onCancelOrFail(String reason) {
                    dispatchJsEvent("window.__onNativeBiometricError && window.__onNativeBiometricError(" + JSONObject.quote(reason) + ");");
                }
            }));
        }

        @JavascriptInterface
        public void checkForUpdate() {
            if (!isCurrentPageTrusted()) return;
            AppUpdater.checkLatestAsync(res ->
                    dispatchJsEvent("window.__onNativeUpdateResult && window.__onNativeUpdateResult(" + res.toString() + ");")
            );
        }

        @JavascriptInterface
        public void downloadAndInstallApk(String downloadUrl) {
            if (!isCurrentPageTrusted()) return;
            boolean trustedSource = downloadUrl != null && (
                    downloadUrl.startsWith("https://yystock.me/api/apk_download")
                    || downloadUrl.startsWith("https://20-205-12-198.sslip.io/api/apk_download")
                    || downloadUrl.startsWith("https://github.com/1547735198y-dev/market-radar-site/")
            );
            if (!trustedSource) {
                dispatchJsEvent("window.__onNativeUpdateDownload && window.__onNativeUpdateDownload({stage:'error',message:'受信任源校验未通过'});");
                return;
            }
            AppUpdater.downloadApkAsync(MainActivity.this, downloadUrl, new AppUpdater.DownloadCallback() {
                @Override
                public void onProgress(int pct) {
                    dispatchJsEvent("window.__onNativeUpdateDownload && window.__onNativeUpdateDownload({stage:'progress',pct:" + pct + "});");
                }

                @Override
                public void onReady(File apkFile) {
                    dispatchJsEvent("window.__onNativeUpdateDownload && window.__onNativeUpdateDownload({stage:'ready'});");
                    runOnUiThread(() -> {
                        try {
                            AppUpdater.installApk(MainActivity.this, apkFile);
                        } catch (Exception e) {
                            Toast.makeText(MainActivity.this, "拉起安装器失败，请授权未知来源安装", Toast.LENGTH_LONG).show();
                        }
                    });
                }

                @Override
                public void onError(String message) {
                    dispatchJsEvent("window.__onNativeUpdateDownload && window.__onNativeUpdateDownload({stage:'error',message:" + JSONObject.quote(message) + "});");
                }
            });
        }

        @JavascriptInterface
        public void refreshWidget() {
            if (!isCurrentPageTrusted()) return;
            RadarWidgetProvider.enqueueImmediateRefresh(MainActivity.this);
        }
    }
}
