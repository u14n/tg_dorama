package io.github.u14n.kino;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Приложение «Дорама» для Android: окно, в котором открыт сайт приложения.
 * Весь интерфейс живёт на сайте и обновляется вместе с ним; здесь только то, чего странице не хватает
 * в Telegram: настоящий полный экран с поворотом набок, кнопка «Назад» телефона, экран не гаснет при просмотре.
 */
public class MainActivity extends Activity {

    private static final String HOME = "https://u14n.github.io/tg_dorama/";
    private static final String HOME_HOST = "u14n.github.io";
    private static final String HOME_PATH = "/tg_dorama";
    private static final int BACKGROUND = 0xFF0B0B0F;
    private static final int BRAND = 0xFFE5484D;

    private FrameLayout root;
    private WebView web;
    private View offline;

    private FrameLayout fullscreenHolder;                         // то, что страница развернула на весь экран
    private WebChromeClient.CustomViewCallback fullscreenCallback;

    private boolean loadFailed;
    private boolean playing;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        root = new FrameLayout(this);
        root.setBackgroundColor(BACKGROUND);
        setContentView(root);

        web = new WebView(this);
        web.setBackgroundColor(BACKGROUND);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(web, fill());

        offline = buildOfflineScreen();
        offline.setVisibility(View.GONE);
        root.addView(offline, fill());

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);                      // список «Моё» и место остановки хранятся здесь
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        // Плеер — сторонняя рамка; без этого он не может запомнить свои настройки (громкость, качество).
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.addJavascriptInterface(new Bridge(), "KinoApp");
        web.setWebViewClient(new PageClient());
        web.setWebChromeClient(new ChromeClient());

        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) {
            web.loadUrl(HOME);
        }
    }

    // ------------------------------------------------------------------ страница

    private final class PageClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame()) return false;          // рамки (плеер) загружаются как обычно
            Uri uri = request.getUrl();
            if (isHome(uri)) return false;
            // Чужой адрес в окне приложения не открываем: по нажатию — в браузере, без нажатия (реклама) — никак.
            if (request.hasGesture()) openOutside(uri);
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!loadFailed) offline.setVisibility(View.GONE);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            loadFailed = true;
            offline.setVisibility(View.VISIBLE);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Система выгрузила страницу (не хватило памяти) — открываем приложение заново.
            if (view == web) {
                leaveFullscreen();
                root.removeView(web);
                web.destroy();
                web = null;
                recreate();
            }
            return true;
        }
    }

    private static boolean isHome(Uri uri) {
        String path = uri.getPath();
        return "https".equals(uri.getScheme())
                && HOME_HOST.equalsIgnoreCase(uri.getHost())
                && path != null && path.startsWith(HOME_PATH);
    }

    private void openOutside(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            // на телефоне нет браузера — ничего не делаем
        }
    }

    private void retry() {
        if (web == null) return;
        loadFailed = false;
        if (web.getUrl() == null) web.loadUrl(HOME);
        else web.reload();
    }

    // ------------------------------------------------------------------ полный экран

    private final class ChromeClient extends WebChromeClient {
        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreenHolder != null) {
                callback.onCustomViewHidden();
                return;
            }
            fullscreenHolder = new FrameLayout(MainActivity.this);
            fullscreenHolder.setBackgroundColor(Color.BLACK);
            fullscreenHolder.setClickable(true);
            fullscreenHolder.addView(view, fill());
            fullscreenCallback = callback;
            root.addView(fullscreenHolder, fill());
            applyFullscreen(true);
        }

        @Override
        public void onHideCustomView() {
            leaveFullscreen();
        }

        @Override
        public Bitmap getDefaultVideoPoster() {
            // Вместо серой заглушки, которую Android рисует на месте ещё не начавшегося видео.
            return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
        }
    }

    private void leaveFullscreen() {
        if (fullscreenHolder == null) return;
        FrameLayout holder = fullscreenHolder;
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenHolder = null;
        fullscreenCallback = null;
        holder.removeAllViews();
        root.removeView(holder);
        applyFullscreen(false);
        if (callback != null) callback.onCustomViewHidden();      // сообщаем странице, что полный экран закрыт
    }

    /** Полный экран: экран ложится набок (даже при выключенном автоповороте), системные полосы прячутся, видео заходит под вырез камеры. */
    private void applyFullscreen(boolean on) {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams params = window.getAttributes();
            params.layoutInDisplayCutoutMode = on
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
            window.setAttributes(params);
        }
        setRequestedOrientation(on
                ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        showSystemBars(!on);
    }

    @SuppressWarnings("deprecation")
    private void showSystemBars(boolean show) {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(show);
            WindowInsetsController controller = window.getInsetsController();
            if (controller == null) return;
            if (show) {
                controller.show(WindowInsets.Type.systemBars());
            } else {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
            }
        } else {
            window.getDecorView().setSystemUiVisibility(show ? 0
                    : View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && fullscreenHolder != null) showSystemBars(false);   // после шторки или диалога полосы возвращаются
    }

    // ------------------------------------------------------------------ связь со страницей

    /** Доступно странице как window.KinoApp. По нему же страница узнаёт, что открыта в приложении. */
    private final class Bridge {
        /** Страница сообщает, идёт ли видео: пока идёт, экран не гаснет. */
        @JavascriptInterface
        public void keepScreenOn(final boolean on) {
            runOnUiThread(() -> setPlaying(on));
        }
    }

    private void setPlaying(boolean on) {
        playing = on;
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    // ------------------------------------------------------------------ жизнь окна

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (fullscreenHolder != null) {
            leaveFullscreen();
            return;
        }
        if (web != null && offline.getVisibility() != View.VISIBLE && web.canGoBack()) {
            web.goBack();                                         // переходы по экранам приложения — это история страницы
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (web != null) web.onResume();
    }

    @Override
    protected void onStop() {
        // Приложение свернули: страница ставит видео на паузу сама, а здесь останавливаем остальное.
        if (web != null) web.onPause();
        if (playing) setPlaying(false);
        super.onStop();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    // ------------------------------------------------------------------ экран «нет соединения»

    private View buildOfflineScreen() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(BACKGROUND);
        box.setClickable(true);
        int pad = dp(32);
        box.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        title.setGravity(Gravity.CENTER);
        box.addView(title, below(0));

        TextView text = new TextView(this);
        text.setText(R.string.offline_text);
        text.setTextColor(0xFFA0A0AA);
        text.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        text.setGravity(Gravity.CENTER);
        box.addView(text, below(8));

        Button button = new Button(this);
        button.setText(R.string.offline_retry);
        button.setAllCaps(false);
        button.setTextColor(Color.WHITE);
        button.setBackgroundTintList(ColorStateList.valueOf(BRAND));
        button.setOnClickListener(v -> retry());
        box.addView(button, below(24));

        return box;
    }

    private LinearLayout.LayoutParams below(int marginTopDp) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(marginTopDp);
        return params;
    }

    private static FrameLayout.LayoutParams fill() {
        return new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }
}
