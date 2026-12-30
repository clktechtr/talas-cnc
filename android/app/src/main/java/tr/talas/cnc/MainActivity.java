package tr.talas.cnc;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.ProgressDialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.provider.Settings;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.URL;
import java.net.Socket;
import java.io.OutputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Talaş: PC köprüsündeki Talaş sayfasını tam ekran gösteren ince WebView kabuğu. */
public class MainActivity extends Activity {
    private static final int REQ_FILE = 1;
    private WebView web;
    private ValueCallback<Uri[]> fileCb;
    private SharedPreferences sp;
    private long lastBack = 0;
    private WifiManager.WifiLock wifiLock;
    private boolean onSetup = false;
    /** PC'siz mod: /plotter/ ve /cnc/ istekleri uygulamanın içindeki kopyadan karşılanır. */
    private volatile boolean offline = false;
    private volatile String offlineHost = "";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        sp = getSharedPreferences("talas", MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xFF141820);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setBuiltInZoomControls(false);
        s.setSupportZoom(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setAllowFileAccess(true);

        web.addJavascriptInterface(new Bridge(), "TalasApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String p = u.getPath();
                if (!offline || p == null || !(p.startsWith("/plotter/") || p.startsWith("/cnc/")) || p.contains("..") || !offlineHost.equals(u.getHost())) return null;
                String f = p.startsWith("/cnc/") ? "talas/" + p.substring(5) : p.substring(1);
                if (f.endsWith("/")) f += "index.html";
                String mime = f.endsWith(".html") ? "text/html" : f.endsWith(".js") ? "application/javascript"
                        : f.endsWith(".css") ? "text/css" : f.endsWith(".svg") ? "image/svg+xml" : f.endsWith(".png") ? "image/png"
                        : f.endsWith(".webmanifest") || f.endsWith(".json") ? "application/json" : "application/octet-stream";
                try {
                    return new WebResourceResponse(mime, "utf-8", getAssets().open(f));
                } catch (Exception e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
                }
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame() && !onSetup) {
                    showSetup("PC'ye ulaşılamadı: " + e.getDescription() + ". PC açık mı, köprü çalışıyor mu, aynı WiFi'de misin?");
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String host = u.getHost() == null ? "" : u.getHost();
                String mine = currentHost();
                if ("file".equals(u.getScheme()) || host.equals(mine)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(i, "Dosya seç"), REQ_FILE);
                } catch (Exception e) {
                    fileCb = null;
                    return false;
                }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2);
        }
        registerInstallReceiver();
        try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(7); } catch (Exception ignored) { }
        askReopenPermission();
        load();
        checkUpdate(false);
    }

    private static final String RELEASE_API = "https://api.github.com/repos/clktechtr/talas-cnc/releases/tags/apk";
    private static final String APK_URL = "https://github.com/clktechtr/talas-cnc/releases/download/apk/Talas.apk";

    /** Yayındaki APK daha yeniyse sorar; indirme telefonun tarayıcısıyla yapılır. manual: güncelse de bildir. */
    private void checkUpdate(final boolean manual) {
        new Thread(() -> {
            int latest = -1;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(RELEASE_API).openConnection();
                c.setConnectTimeout(5000);
                c.setReadTimeout(5000);
                try (InputStream in = c.getInputStream()) {
                    String body = new JSONObject(new String(readAll(in), StandardCharsets.UTF_8)).optString("body");
                    Matcher m = Pattern.compile("Sürüm: (\\d+)").matcher(body);
                    if (m.find()) latest = Integer.parseInt(m.group(1));
                }
            } catch (Exception ignored) { }
            int mine = 0;
            try { mine = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception ignored) { }
            final int now = mine, next = latest;
            runOnUiThread(() -> {
                if (isFinishing()) return;
                if (next > now) {
                    new AlertDialog.Builder(this)
                            .setTitle("Yeni sürüm var")
                            .setMessage("Sürüm " + next + " (sende " + now + "). Uygulama içinden indirilip üstüne kurulur; kayıtların silinmez. Makinede telefondan süren bir adım (Z probe gibi) varsa bitmesini bekle.")
                            .setPositiveButton("Güncelle", (d, w) -> startUpdate())
                            .setNegativeButton("Sonra", null)
                            .show();
                } else if (manual) {
                    toast(next < 0 ? "Güncelleme denetlenemedi (internet var mı?)" : "Uygulama güncel (sürüm " + now + ")");
                }
            });
        }).start();
    }

    /* ---- uygulama içinden güncelleme: indir, PackageInstaller ile üstüne kur ---- */
    private static final String ACTION_INSTALL = "tr.talas.cnc.INSTALL_STATUS";
    private boolean updateWaiting = false, updating = false;
    private BroadcastReceiver installRx;

    /** Bir kez sorulur: güncelleme sonrası kendiliğinden açılma izni. */
    private void askReopenPermission() {
        if (Build.VERSION.SDK_INT < 29 || Settings.canDrawOverlays(this)) return;
        SharedPreferences sp = getSharedPreferences("talas_upd", MODE_PRIVATE);
        if (sp.getBoolean("askedOverlay", false)) return;
        sp.edit().putBoolean("askedOverlay", true).apply();
        new AlertDialog.Builder(this)
                .setTitle("Güncellemeden sonra otomatik açılsın mı?")
                .setMessage("Açılan ayarda Talaş için \"Diğer uygulamaların üzerinde göster\" iznini aç. Talaş bunu yalnızca güncelleme bitince kendini yeniden açmak için kullanır. Vermezsen bildirime dokunarak açarsın.")
                .setPositiveButton("Ayarı aç", (d, w) -> {
                    try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); }
                    catch (Exception ignored) { }
                })
                .setNegativeButton("İstemiyorum", null)
                .show();
    }

    private void startUpdate() {
        if (updating) return;
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            // Bir kerelik izin: ayar ekranından dönünce güncelleme kendiliğinden sürer
            updateWaiting = true;
            toast("\"Bu kaynaktan izin ver\" seçeneğini aç, sonra geri dön");
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            } catch (Exception e) {
                updateWaiting = false;
                openApkInBrowser();
            }
            return;
        }
        updating = true;
        final ProgressDialog pd = new ProgressDialog(this);
        pd.setTitle("Güncelleme indiriliyor");
        pd.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        pd.setMax(100);
        pd.setCancelable(false);
        pd.show();
        new Thread(() -> {
            PackageInstaller.Session session = null;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(APK_URL).openConnection();
                c.setConnectTimeout(10000);
                c.setReadTimeout(20000);
                if (c.getResponseCode() != 200) throw new Exception("sunucu " + c.getResponseCode());
                int total = c.getContentLength();
                PackageInstaller pi = getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                p.setAppPackageName(getPackageName());
                // Android 12+: ilk seferden sonra onay sorulmadan kurulabilir (bazı telefonlar yine sorar)
                if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                int id = pi.createSession(p);
                session = pi.openSession(id);
                try (InputStream in = c.getInputStream(); OutputStream out = session.openWrite("talas.apk", 0, total > 0 ? total : -1)) {
                    byte[] b = new byte[65536];
                    int n, done = 0, last = -1;
                    while ((n = in.read(b)) > 0) {
                        out.write(b, 0, n);
                        done += n;
                        final int pct = total > 0 ? (int) (done * 100L / total) : 0;
                        if (pct != last) { last = pct; runOnUiThread(() -> pd.setProgress(pct)); }
                    }
                    if (total > 0 && done != total) throw new Exception("indirme yarım kaldı");
                    session.fsync(out);
                }
                Intent i = new Intent(ACTION_INSTALL).setPackage(getPackageName());
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                PendingIntent done = PendingIntent.getBroadcast(this, id, i, flags);
                runOnUiThread(() -> { pd.dismiss(); toast("Kuruluyor. Uygulama kapanırsa tekrar aç."); });
                session.commit(done.getIntentSender());
                session.close();
            } catch (Exception e) {
                if (session != null) try { session.abandon(); } catch (Exception ignored) { }
                final String msg = e.getMessage();
                runOnUiThread(() -> { pd.dismiss(); toast("Güncelleme yapılamadı: " + msg); });
            }
            updating = false;
        }).start();
    }

    private void openApkInBrowser() {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(APK_URL))); } catch (Exception ignored) { }
    }

    private void registerInstallReceiver() {
        installRx = new BroadcastReceiver() {
            @Override
            public void onReceive(Context ctx, Intent in) {
                int st = in.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
                if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    Intent ask = in.getParcelableExtra(Intent.EXTRA_INTENT);
                    if (ask != null) try { startActivity(ask); } catch (Exception e) { openApkInBrowser(); }
                } else if (st != PackageInstaller.STATUS_SUCCESS && st != PackageInstaller.STATUS_FAILURE_ABORTED) {
                    toast("Kurulamadı: " + in.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
                }
            }
        };
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(installRx, new IntentFilter(ACTION_INSTALL), Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(installRx, new IntentFilter(ACTION_INSTALL));
    }

    @Override
    protected void onDestroy() {
        if (installRx != null) try { unregisterReceiver(installRx); } catch (Exception ignored) { }
        super.onDestroy();
    }

    private void toast(String s) {
        Toast.makeText(this, s, Toast.LENGTH_SHORT).show();
    }

    private static byte[] readAll(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[8192];
        int n;
        while ((n = in.read(b)) > 0) out.write(b, 0, n);
        return out.toByteArray();
    }

    /** Uygulama içinden köprüye bağlan: aynı adresteyse sayfa yenilenmez, kendisi bağlanır. */
    private void connectBridge(String addr, final String app) {
        String t = addr.trim().replaceFirst("^https?://", "").replaceAll("/.*$", "");
        if (t.isEmpty()) return;
        final String a = t.indexOf(':') < 0 ? t + ":8080" : t;
        toast("Köprü aranıyor…");
        new Thread(() -> {
            boolean ok = true;
            try (Socket s = new Socket()) {
                Uri u = Uri.parse("http://" + a);
                s.connect(new InetSocketAddress(u.getHost(), u.getPort() < 0 ? 80 : u.getPort()), 2500);
            } catch (Exception e) {
                ok = false;
            }
            final boolean up = ok;
            runOnUiThread(() -> {
                if (!up) { toast("Köprüye ulaşılamadı: " + a); return; }
                sp.edit().putString("addr", a).apply();
                offline = false;
                String cur = web.getUrl();
                if (cur != null && a.equals(Uri.parse(cur).getAuthority())) toast("Köprü bulundu, bağlanıyor");
                else web.loadUrl("http://" + a + "/" + ("cnc".equals(app) ? "cnc" : "plotter") + "/");
            });
        }).start();
    }

    private String currentHost() {
        String a = sp.getString("addr", "");
        int i = a.indexOf(':');
        return i > 0 ? a.substring(0, i) : a;
    }

    private void load() {
        final String a = sp.getString("addr", "");
        offline = false;
        if (a.isEmpty()) { showSetup(null); return; }
        // Evde değilken sayfa dakikalarca beklemesin: önce köprüye kısaca bak
        new Thread(() -> {
            boolean ok = true;
            try (Socket s = new Socket()) {
                Uri u = Uri.parse("http://" + a);
                s.connect(new InetSocketAddress(u.getHost(), u.getPort() < 0 ? 80 : u.getPort()), 2500);
            } catch (Exception e) {
                ok = false;
            }
            final boolean up = ok;
            runOnUiThread(() -> {
                if (up) {
                    onSetup = false;
                    web.loadUrl("http://" + a + "/");
                } else showSetup("PC'ye ulaşılamadı. Evde değilsen \"PC'siz\" düğmelerinden birine bas.");
            });
        }).start();
    }

    /** Aynı adresten açılır: PC'ye ulaşılır hale gelince sayfa köprüye kendisi bağlanır. */
    private void openOffline(String app) {
        String a = sp.getString("addr", "");
        if (a.isEmpty()) a = "talas.local:8080";
        offlineHost = Uri.parse("http://" + a).getHost();
        offline = true;
        onSetup = false;
        web.loadUrl("http://" + a + ("cnc".equals(app) ? "/cnc/" : "/plotter/"));
    }

    private File projectFile(String id) {
        if (id == null || !id.matches("[a-z0-9-]{1,40}")) return null;
        File dir = new File(getFilesDir(), "projects");
        dir.mkdirs();
        return new File(dir, id + ".json");
    }

    private void showSetup(String err) {
        onSetup = true;
        try {
            String u = "file:///android_asset/setup.html?addr=" + URLEncoder.encode(sp.getString("addr", ""), "UTF-8");
            if (err != null) u += "&err=" + URLEncoder.encode(err, "UTF-8");
            web.loadUrl(u);
        } catch (Exception ignored) { }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE && fileCb != null) {
            Uri[] r = null;
            if (res == RESULT_OK && data != null) {
                if (data.getData() != null) r = new Uri[]{data.getData()};
                else if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    r = new Uri[n];
                    for (int i = 0; i < n; i++) r[i] = data.getClipData().getItemAt(i).getUri();
                }
            }
            fileCb.onReceiveValue(r);
            fileCb = null;
        } else super.onActivityResult(req, res, data);
    }

    @Override
    public void onBackPressed() {
        if (!onSetup && web.canGoBack()) { web.goBack(); return; }
        long now = System.currentTimeMillis();
        if (now - lastBack < 2000) { finish(); return; }
        lastBack = now;
        Toast.makeText(this, "Çıkmak için tekrar geri bas", Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (updateWaiting) {
            updateWaiting = false;
            if (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls()) startUpdate();
        }
        web.evaluateJavascript("window.__bg=false", null);
        // WiFi güç tasarrufu köprü bağlantısını geciktirmesin
        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
                wifiLock = wm.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "talas");
                wifiLock.setReferenceCounted(false);
            }
            wifiLock.acquire();
        } catch (Exception ignored) { }
    }

    @Override
    protected void onPause() {
        super.onPause();
        // WebView'ı duraklatma: iş sürerken sayfa zamanlayıcıları çalışmaya devam etsin.
        web.evaluateJavascript("window.__bg=true", null);
        try { if (wifiLock != null) wifiLock.release(); } catch (Exception ignored) { }
    }

    private boolean canReadAll() {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        return checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    private void findZips(File dir, int depth, java.util.List<File> out) {
        File[] l = dir.listFiles();
        if (l == null || depth > 9 || out.size() > 2000) return;
        for (File f : l) {
            String n = f.getName().toLowerCase(java.util.Locale.ROOT);
            if (n.startsWith(".")) continue; // çöp kutusu (.trashed-…) ve gizli dosyalar
            if (f.isDirectory()) {
                // Android/media (WhatsApp) taranır; Android/data ve obb okunamaz
                if ((dir.getName().equals("Android") && (n.equals("data") || n.equals("obb")))) continue;
                findZips(f, depth + 1, out);
            } else if (n.endsWith(".zip")) out.add(f);
        }
    }

    /** Sayfadan çağrılır: window.TalasApp.* */
    public class Bridge {
        @JavascriptInterface
        public void save(final String addr) {
            runOnUiThread(() -> {
                String a = addr.trim().replaceFirst("^https?://", "").replaceAll("/.*$", "");
                if (a.isEmpty()) return;
                if (a.indexOf(':') < 0) a += ":8080";
                sp.edit().putString("addr", a).apply();
                load();
            });
        }

        /** Hata bildirimi: uygulama arka plandayken telefona gerçek Android bildirimi gösterir. */
        @JavascriptInterface
        public void notify(final String title, final String body) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("talas_err") == null) {
                    NotificationChannel ch = new NotificationChannel("talas_err", "Makine hataları", NotificationManager.IMPORTANCE_HIGH);
                    nm.createNotificationChannel(ch);
                }
                Intent i = new Intent(MainActivity.this, MainActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent pi = PendingIntent.getActivity(MainActivity.this, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                Notification.Builder nb = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(MainActivity.this, "talas_err") : new Notification.Builder(MainActivity.this);
                nb.setSmallIcon(android.R.drawable.ic_dialog_alert).setContentTitle(title).setContentText(body)
                        .setStyle(new Notification.BigTextStyle().bigText(body)).setContentIntent(pi).setAutoCancel(true);
                nm.notify(1, nb.build());
            } catch (Exception ignored) { }
        }

        /** Telefondaki zip dosyaları (yeniden eskiye). İzin yoksa {"need":true}. Eski sayfa sürümü için. */
        @JavascriptInterface
        public String listZips() {
            if (!canReadAll()) return "{\"need\":true}";
            java.util.List<File> l = indexedZips();
            if (l.isEmpty()) findZips(Environment.getExternalStorageDirectory(), 0, l);
            return zipJson(l, false);
        }

        /** Sayfayı kilitlemeden arar: önce Android dizininden (anında), sonra klasörleri tarayıp tamamlar. */
        @JavascriptInterface
        public void listZipsAsync() {
            new Thread(() -> {
                if (!canReadAll()) { sendZips("{\"need\":true}"); return; }
                java.util.List<File> quick = indexedZips();
                if (!quick.isEmpty()) sendZips(zipJson(quick, true));
                java.util.List<File> all = new java.util.ArrayList<>();
                findZips(Environment.getExternalStorageDirectory(), 0, all);
                java.util.Set<String> seen = new java.util.HashSet<>();
                for (File f : all) seen.add(f.getAbsolutePath());
                for (File f : quick) if (seen.add(f.getAbsolutePath())) all.add(f);
                sendZips(zipJson(all, false));
            }).start();
        }

        private void sendZips(final String json) {
            runOnUiThread(() -> web.evaluateJavascript("window.pcbZipList&&window.pcbZipList(" + JSONObject.quote(json) + ")", null));
        }

        private java.util.List<File> indexedZips() {
            java.util.List<File> l = new java.util.ArrayList<>();
            try (android.database.Cursor c = getContentResolver().query(MediaStore.Files.getContentUri("external"),
                    new String[]{MediaStore.MediaColumns.DATA}, MediaStore.MediaColumns.DATA + " LIKE ?", new String[]{"%.zip"}, null)) {
                while (c != null && c.moveToNext()) {
                    String p = c.getString(0);
                    if (p == null || p.contains("/.")) continue;
                    File f = new File(p);
                    if (f.isFile()) l.add(f);
                }
            } catch (Exception ignored) { }
            return l;
        }

        private String zipJson(java.util.List<File> l, boolean more) {
            try {
                String root = Environment.getExternalStorageDirectory().getAbsolutePath();
                java.util.Collections.sort(l, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
                JSONArray arr = new JSONArray();
                for (int i = 0; i < l.size() && i < 200; i++) {
                    File f = l.get(i);
                    arr.put(new JSONObject().put("path", f.getAbsolutePath()).put("name", f.getName())
                            .put("dir", f.getParent().replace(root, "")).put("size", f.length()).put("time", f.lastModified()));
                }
                return new JSONObject().put("files", arr).put("more", more).toString();
            } catch (Exception e) {
                return "{\"files\":[]}";
            }
        }

        @JavascriptInterface
        public void askFiles() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 30) {
                        startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName())));
                    } else requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE}, 3);
                } catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)); } catch (Exception ignored) { }
                }
            });
        }

        /** Yalnızca telefon hafızasındaki .zip dosyası okunur; base64 döner. */
        @JavascriptInterface
        public String readZip(String path) {
            try {
                File f = new File(path).getCanonicalFile();
                String root = Environment.getExternalStorageDirectory().getCanonicalPath() + "/";
                if (!f.getPath().startsWith(root) || !f.getName().toLowerCase(java.util.Locale.ROOT).endsWith(".zip") || f.length() > 20_000_000) return "";
                try (InputStream in = new FileInputStream(f)) {
                    return Base64.encodeToString(readAll(in), Base64.NO_WRAP);
                }
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void copy(final String text) {
            runOnUiThread(() -> ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Talaş", text)));
        }

        @JavascriptInterface
        public void connect(final String addr, final String app) {
            runOnUiThread(() -> connectBridge(addr, app));
        }

        @JavascriptInterface
        public void checkUpdate() {
            runOnUiThread(() -> MainActivity.this.checkUpdate(true));
        }

        @JavascriptInterface
        public void offline(final String app) {
            runOnUiThread(() -> openOffline(app));
        }

        /** Kayıtlı projeler telefonda dosya olarak durur (PC adresi değişse de kaybolmaz). */
        @JavascriptInterface
        public String storeList() {
            JSONArray a = new JSONArray();
            String[] names = new File(getFilesDir(), "projects").list();
            if (names != null) for (String n : names) if (n.endsWith(".json")) a.put(n.substring(0, n.length() - 5));
            return a.toString();
        }

        @JavascriptInterface
        public String storeGet(String id) {
            File f = projectFile(id);
            if (f == null) return "";
            try (InputStream in = new FileInputStream(f)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] b = new byte[8192];
                int n;
                while ((n = in.read(b)) > 0) out.write(b, 0, n);
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean storeSet(String id, String json) {
            File f = projectFile(id);
            if (f == null) return false;
            File tmp = new File(f.getPath() + ".tmp");
            try (OutputStream o = new FileOutputStream(tmp)) {
                o.write(json.getBytes(StandardCharsets.UTF_8));
            } catch (Exception e) {
                return false;
            }
            return tmp.renameTo(f);
        }

        @JavascriptInterface
        public void storeDel(String id) {
            File f = projectFile(id);
            if (f != null) f.delete();
        }

        @JavascriptInterface
        public void setup() {
            runOnUiThread(() -> showSetup(null));
        }

        @JavascriptInterface
        public String addr() {
            return sp.getString("addr", "");
        }

        /** Talaş'tan dosya indirme (blob indirmeleri WebView'da çalışmaz): İndirilenler klasörüne yazar. */
        @JavascriptInterface
        public void saveFile(final String name, final String b64, final String mime) {
            try {
                byte[] data = Base64.decode(b64, Base64.DEFAULT);
                String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                String where;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    v.put(MediaStore.Downloads.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (u == null) throw new Exception("dosya oluşturulamadı");
                    try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(data); }
                    where = "İndirilenler/" + safe;
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    File f = new File(dir, safe);
                    try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
                    where = f.getAbsolutePath();
                }
                final String msg = "Kaydedildi: " + where;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show());
            } catch (final Exception e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Kaydedilemedi: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }
    }
}
