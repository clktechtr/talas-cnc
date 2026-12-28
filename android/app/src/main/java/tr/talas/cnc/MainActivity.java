package tr.talas.cnc;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.pm.PackageManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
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
                            .setMessage("Sürüm " + next + " (sende " + now + "). İndirilen dosyaya dokunup \"Güncelle\" de. Kayıtların silinmez.")
                            .setPositiveButton("İndir", (d, w) -> {
                                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(APK_URL))); } catch (Exception ignored) { }
                            })
                            .setNegativeButton("Sonra", null)
                            .show();
                } else if (manual) {
                    toast(next < 0 ? "Güncelleme denetlenemedi (internet var mı?)" : "Uygulama güncel (sürüm " + now + ")");
                }
            });
        }).start();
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
        web.evaluateJavascript("window.__bg=false", null);
    }

    @Override
    protected void onPause() {
        super.onPause();
        // WebView'ı duraklatma: iş sürerken sayfa zamanlayıcıları çalışmaya devam etsin.
        web.evaluateJavascript("window.__bg=true", null);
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
