package com.marketradar.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Lightweight background worker that refreshes the public A-share market overview
 * on the Home Screen Widget (never touches private/encrypted portfolio data).
 */
public class RadarWidgetWorker extends Worker {

    private static final String[] BASE_HOSTS = new String[]{
            "https://yystock.me",
            "https://20-205-12-198.sslip.io"
    };

    public RadarWidgetWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, RadarWidgetProvider.class));
        if (ids == null || ids.length == 0) {
            return Result.success();
        }

        JSONObject latest = fetchJsonWithFallback("/data/latest.json");
        JSONObject quoteResp = fetchJsonWithFallback("/api/quotes?codes=sh000001");

        String regimeLabel = "同步失败";
        String capText = "点击卡片打开应用";
        String shPriceText = "--";
        String shPctText = "上证 --";
        double shPct = 0.0;
        boolean hasShPct = false;
        String ztText = "涨停 --";
        String prevText = "溢价 --";
        String breadthText = "宽度 --";
        double prevAvg = 0.0;
        boolean hasPrev = false;

        if (latest != null) {
            JSONObject regime = latest.optJSONObject("regime");
            if (regime != null) {
                regimeLabel = regime.optString("label", "观察");
                int cap = regime.optInt("env_pos_cap_pct", 0);
                String tao = regime.optString("tao_mid_signal", "");
                capText = "建议总仓 ≤" + cap + "%" + (tao.isEmpty() ? "" : " · " + tao);
            }
            JSONObject stats = latest.optJSONObject("stats");
            if (stats != null) {
                int zt = stats.optInt("zt_count", 0);
                double seal = stats.optDouble("seal_rate", 0.0);
                ztText = String.format(Locale.US, "涨停 %d (%.0f%%)", zt, seal);
            }
            JSONObject prev = latest.optJSONObject("prev_zt_perf");
            if (prev != null && !prev.isNull("avg_pct")) {
                prevAvg = prev.optDouble("avg_pct", 0.0);
                hasPrev = true;
                prevText = String.format(Locale.US, "溢价 %s%.2f%%", prevAvg > 0 ? "+" : "", prevAvg);
            }
            JSONObject breadth = latest.optJSONObject("breadth");
            if (breadth != null && !breadth.isNull("pct_above_ma50")) {
                double ma50 = breadth.optDouble("pct_above_ma50", 0.0);
                breadthText = String.format(Locale.US, "宽度 %.1f%%", ma50);
            }
        }

        if (quoteResp != null && quoteResp.optBoolean("ok", false)) {
            JSONObject quotes = quoteResp.optJSONObject("quotes");
            JSONObject sh = quotes != null ? quotes.optJSONObject("sh000001") : null;
            if (sh != null && sh.optDouble("price", 0.0) > 0) {
                double price = sh.optDouble("price", 0.0);
                shPct = sh.optDouble("pct", 0.0);
                hasShPct = true;
                shPriceText = String.format(Locale.US, "%.2f", price);
                shPctText = String.format(Locale.US, "上证 %s%.2f%%", shPct > 0 ? "+" : "", shPct);
            }
        }

        String nowStr = new SimpleDateFormat("HH:mm", Locale.CHINA).format(new Date());
        int upColor = ContextCompat.getColor(ctx, R.color.widget_up);
        int downColor = ContextCompat.getColor(ctx, R.color.widget_down);
        int mutedColor = ContextCompat.getColor(ctx, R.color.widget_muted);

        for (int widgetId : ids) {
            RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_radar);
            views.setTextViewText(R.id.widget_time, nowStr);
            views.setTextViewText(R.id.widget_regime, regimeLabel);
            views.setTextViewText(R.id.widget_cap, capText);
            views.setTextViewText(R.id.widget_sh_price, shPriceText);
            views.setTextViewText(R.id.widget_sh_pct, shPctText);
            views.setTextViewText(R.id.widget_stat_zt, ztText);
            views.setTextViewText(R.id.widget_stat_prev, prevText);
            views.setTextViewText(R.id.widget_stat_breadth, breadthText);

            if (hasShPct) {
                int c = Math.abs(shPct) < 0.005 ? mutedColor : (shPct > 0 ? upColor : downColor);
                views.setTextColor(R.id.widget_sh_pct, c);
            }
            if (hasPrev) {
                int c = Math.abs(prevAvg) < 0.005 ? mutedColor : (prevAvg > 0 ? upColor : downColor);
                views.setTextColor(R.id.widget_stat_prev, c);
            }

            // Tap card -> open app to overview tab
            Intent openIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("fupanradar://tab/overview"), ctx, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent openPi = PendingIntent.getActivity(
                    ctx,
                    widgetId,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_root, openPi);

            // Tap refresh icon -> immediate refresh broadcast
            Intent refreshIntent = new Intent(ctx, RadarWidgetProvider.class);
            refreshIntent.setAction(RadarWidgetProvider.ACTION_REFRESH);
            PendingIntent refreshPi = PendingIntent.getBroadcast(
                    ctx,
                    widgetId + 1000,
                    refreshIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_btn_refresh, refreshPi);

            mgr.updateAppWidget(widgetId, views);
        }

        return latest != null ? Result.success() : Result.retry();
    }

    private static JSONObject fetchJsonWithFallback(String path) {
        for (String host : BASE_HOSTS) {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(host + path).openConnection();
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(10000);
                conn.setRequestProperty("User-Agent", "FupanRadarWidget/" + BuildConfig.VERSION_NAME);
                if (conn.getResponseCode() == 200) {
                    StringBuilder sb = new StringBuilder();
                    try (BufferedReader br = new BufferedReader(
                            new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = br.readLine()) != null) sb.append(line);
                    }
                    return new JSONObject(sb.toString());
                }
            } catch (Throwable ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        return null;
    }
}
