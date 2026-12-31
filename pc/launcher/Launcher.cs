// Talaş Köprü tepsi programı: Node köprüsünü pencere açmadan başlatır, sağ alt tepsiden yönetilir.
// Eski C# (5) söz dizimi: GitHub Actions'taki csc.exe ile derlenir.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

public static class Program
{
    public static void CopyDirPublic(string from, string to) { CopyDir(from, to); }
    static void CopyDir(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (string f in Directory.GetFiles(from))
            File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
        foreach (string d in Directory.GetDirectories(from))
            CopyDir(d, Path.Combine(to, Path.GetFileName(d)));
    }

    // Kalıcı klasörde değilse: kendini %LOCALAPPDATA%\TalasKopru\program içine kopyala ve oradan başlat.
    static bool Relocate(Mutex mx)
    {
        string src = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        string dst = Path.Combine(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TalasKopru"), "program");
        if (string.Equals(src, dst, StringComparison.OrdinalIgnoreCase)) return false;
        bool firstInstall = !Directory.Exists(dst);
        try
        {
            CopyDir(src, dst);
            string exe = Path.Combine(dst, Path.GetFileName(Application.ExecutablePath));
            mx.ReleaseMutex();
            mx.Dispose();
            Process.Start(new ProcessStartInfo(exe) { WorkingDirectory = dst, UseShellExecute = false });
            if (firstInstall) MessageBox.Show("Talaş Köprü şu klasöre kuruldu:\n" + dst + "\n\nBu klasörü (ör. masaüstündeki) artık silebilirsin. Program sağ alt tepsiden çalışacak.", "Talaş Köprü");
            return true;
        }
        catch (Exception e)
        {
            MessageBox.Show("Kalıcı klasöre kopyalanamadı, bulunduğu yerden çalışacak: " + e.Message, "Talaş Köprü");
            return false;
        }
    }

    [STAThread]
    static void Main()
    {
        Mutex mx = new Mutex(false, "TalasKopruTray");
        bool got = false;
        for (int i = 0; i < 20 && !got; i++)
        {
            try { got = mx.WaitOne(0); }
            catch (AbandonedMutexException) { got = true; }
            if (!got) Thread.Sleep(500);
        }
        if (!got)
        {
            MessageBox.Show("Talaş Köprü zaten çalışıyor. Sağ alttaki (gizli simgeler ^) tepsiye bak.", "Talaş Köprü");
            return;
        }
        Application.EnableVisualStyles();
        if (Relocate(mx)) return;
        Application.Run(new Tray());
        GC.KeepAlive(mx);
    }
}

class Tray : ApplicationContext
{
    NotifyIcon ni;
    Process node;
    bool quitting;
    string baseDir, appDir, dataDir, exePath;
    int port = 8080;
    ToolStripMenuItem miAddr, miAuto, miState;
    System.Windows.Forms.Timer timer;
    DateTime lastStart = DateTime.MinValue;
    int fastFails = 0;
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

    public Tray()
    {
        baseDir = AppDomain.CurrentDomain.BaseDirectory;
        appDir = Path.Combine(baseDir, "app");
        exePath = Application.ExecutablePath;
        dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TalasKopru");
        Directory.CreateDirectory(dataDir);
        ReadPort();

        ni = new NotifyIcon();
        ni.Icon = LoadIcon();
        ni.Text = "Talaş Köprü";
        ni.Visible = true;

        ContextMenuStrip m = new ContextMenuStrip();
        miAddr = new ToolStripMenuItem("Telefon adresi: ...");
        miAddr.Click += delegate { try { Clipboard.SetText(CurrentUrl()); ni.ShowBalloonTip(2000, "Talaş Köprü", "Adres panoya kopyalandı: " + CurrentUrl(), ToolTipIcon.Info); } catch { } };
        miState = new ToolStripMenuItem("Durum: başlatılıyor");
        miState.Enabled = false;
        ToolStripMenuItem miOpen = new ToolStripMenuItem("Tarayıcıda aç");
        miOpen.Click += delegate { Open("http://localhost:" + port + "/"); };
        ToolStripMenuItem miPorts = new ToolStripMenuItem("Port ayarları (CNC / plotter)");
        miPorts.Click += delegate { Open("http://localhost:" + port + "/ayar"); };
        ToolStripMenuItem miLog = new ToolStripMenuItem("Olay günlüğü");
        miLog.Click += delegate
        {
            string f = Path.Combine(dataDir, "olaylar.log");
            if (File.Exists(f)) Open(f); else MessageBox.Show("Henüz kayıt yok.", "Talaş Köprü");
        };
        miAuto = new ToolStripMenuItem("Windows açılınca başlat");
        miAuto.CheckOnClick = true;
        miAuto.Checked = IsAuto();
        if (miAuto.Checked) SetAuto(true); // kayıt eski konumu gösteriyorsa güncelle
        miAuto.Click += delegate { SetAuto(miAuto.Checked); };
        ToolStripMenuItem miUpd = new ToolStripMenuItem("Güncellemeyi şimdi denetle");
        miUpd.Click += delegate { CheckUpdate(true); };
        ToolStripMenuItem miRestart = new ToolStripMenuItem("Köprüyü yeniden başlat");
        miRestart.Click += delegate { if (!SureIfBusy()) return; StopNode(); fastFails = 0; StartNode(); };
        ToolStripMenuItem miQuit = new ToolStripMenuItem("Çıkış");
        miQuit.Click += delegate { if (SureIfBusy()) Quit(); };
        m.Items.Add(miAddr);
        m.Items.Add(miState);
        m.Items.Add(new ToolStripSeparator());
        m.Items.Add(miOpen);
        m.Items.Add(miPorts);
        m.Items.Add(miLog);
        m.Items.Add(new ToolStripSeparator());
        m.Items.Add(miAuto);
        m.Items.Add(miUpd);
        m.Items.Add(miRestart);
        m.Items.Add(miQuit);
        ni.ContextMenuStrip = m;
        menuHost = m;
        m.CreateControl();
        IntPtr hh = m.Handle;
        ni.DoubleClick += delegate { Open("http://localhost:" + port + "/"); };

        string first = Path.Combine(dataDir, "ilk-calistirma.txt");
        if (!File.Exists(first))
        {
            File.WriteAllText(first, "1");
            SetAuto(true);
            miAuto.Checked = true;
            ni.ShowBalloonTip(8000, "Talaş Köprü hazır", "Telefondan aç: " + CurrentUrl() + "\nWindows açılınca kendiliğinden başlayacak.", ToolTipIcon.Info);
        }

        StartNode();
        timer = new System.Windows.Forms.Timer();
        timer.Interval = 3000;
        timer.Tick += delegate { Watch(); };
        timer.Start();

        updTimer = new System.Windows.Forms.Timer();
        updTimer.Interval = 6 * 3600 * 1000;
        updTimer.Tick += delegate { CheckUpdate(false); };
        updTimer.Start();
        System.Windows.Forms.Timer firstChk = new System.Windows.Forms.Timer();
        firstChk.Interval = 20000;
        firstChk.Tick += delegate { firstChk.Stop(); CheckUpdate(false); };
        firstChk.Start();
    }

    System.Windows.Forms.Timer updTimer;
    bool updating;
    const string RelUrl = "https://api.github.com/repos/clktechtr/talas-cnc/releases/tags/kopru";

    string LocalSha()
    {
        try { string f = Path.Combine(appDir, "surum.txt"); return File.Exists(f) ? File.ReadAllText(f).Trim() : ""; }
        catch { return ""; }
    }

    bool BridgeBusy()
    {
        try
        {
            using (WebClient w = new WebClient())
            {
                string j = w.DownloadString("http://127.0.0.1:" + port + "/api/info");
                return Regex.IsMatch(j, "\"busy\"\\s*:\\s*true");
            }
        }
        catch { return false; }
    }

    // İş / baskı sürerken köprüyü kapatmak makineyi yarıda bırakır (yazıcıda ısıtıcılar açık kalabilir).
    bool SureIfBusy()
    {
        if (!BridgeBusy()) return true;
        return MessageBox.Show("Şu an iş veya baskı sürüyor. Devam edersen yarıda kalır; yazıcıyı kontrol et. Yine de devam edilsin mi?",
            "Talaş Köprü", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes;
    }

    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern uint SetThreadExecutionState(uint flags);

    void Balloon(string t, string m, ToolTipIcon ic)
    {
        try { ni.ShowBalloonTip(6000, t, m, ic); } catch { }
    }

    // Arka planda: GitHub'daki sürümün sha'sı farklıysa zip'i indirip yerinde günceller, yeniden başlar.
    void CheckUpdate(bool manual)
    {
        if (updating) { if (manual) Balloon("Talaş Köprü", "Güncelleme zaten sürüyor.", ToolTipIcon.Info); return; }
        updating = true;
        ThreadPool.QueueUserWorkItem(delegate
        {
            string tmp = null;
            bool restart = false;
            try
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
                string json;
                using (WebClient w = new WebClient())
                {
                    w.Headers["User-Agent"] = "TalasKopru";
                    json = w.DownloadString(RelUrl);
                }
                Match ms = Regex.Match(json, "sha:([0-9a-f]{40})");
                Match mu = Regex.Match(json, "\"browser_download_url\"\\s*:\\s*\"([^\"]*Talas-Kopru-Windows\\.zip)\"");
                if (!ms.Success || !mu.Success) { if (manual) Balloon("Talaş Köprü", "Sürüm bilgisi okunamadı.", ToolTipIcon.Warning); return; }
                if (ms.Groups[1].Value == LocalSha()) { if (manual) Balloon("Talaş Köprü", "Güncel sürümdesin.", ToolTipIcon.Info); return; }
                if (BridgeBusy()) { if (manual) Balloon("Talaş Köprü", "Makinede iş sürüyor, güncelleme sonra denenecek.", ToolTipIcon.Warning); return; }
                Balloon("Talaş Köprü", "Yeni sürüm indiriliyor...", ToolTipIcon.Info);
                tmp = Path.Combine(Path.GetTempPath(), "talas-upd-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(tmp);
                string zip = Path.Combine(tmp, "u.zip");
                using (WebClient w = new WebClient())
                {
                    w.Headers["User-Agent"] = "TalasKopru";
                    w.DownloadFile(mu.Groups[1].Value, zip);
                }
                string ex = Path.Combine(tmp, "x");
                ZipFile.ExtractToDirectory(zip, ex);
                string srcRoot = Path.Combine(ex, "Talas-Kopru");
                if (!Directory.Exists(srcRoot)) srcRoot = ex;
                if (BridgeBusy()) return;
                ctlInvoke(delegate { StopNode(); });
                try { Directory.Delete(appDir, true); } catch { }
                string exeOld = exePath + ".eski";
                try { if (File.Exists(exeOld)) File.Delete(exeOld); } catch { }
                File.Move(exePath, exeOld);
                Program.CopyDirPublic(srcRoot, baseDir);
                restart = true;
            }
            catch (Exception e)
            {
                Balloon("Talaş Köprü", "Güncelleme başarısız: " + e.Message, ToolTipIcon.Error);
                ctlInvoke(delegate { fastFails = 0; if (node == null && !quitting) StartNode(); });
            }
            finally
            {
                updating = false;
                try { if (tmp != null) Directory.Delete(tmp, true); } catch { }
            }
            if (restart)
            {
                ctlInvoke(delegate
                {
                    quitting = true;
                    ni.Visible = false;
                    try { Process.Start(new ProcessStartInfo(exePath) { WorkingDirectory = baseDir, UseShellExecute = false }); } catch { }
                    Application.Exit();
                });
            }
        });
    }

    void ctlInvoke(Action a)
    {
        try { if (menuHost != null && menuHost.IsHandleCreated) menuHost.Invoke(a); else a(); } catch { }
    }
    Control menuHost;

    void ReadPort()
    {
        try
        {
            string f = Path.Combine(dataDir, "ayar.json");
            if (File.Exists(f))
            {
                Match mt = Regex.Match(File.ReadAllText(f), "\"port\"\\s*:\\s*(\\d+)");
                if (mt.Success) port = int.Parse(mt.Groups[1].Value);
            }
        }
        catch { }
    }

    string LocalIp()
    {
        try
        {
            foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (n.OperationalStatus != OperationalStatus.Up) continue;
                if (n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                foreach (UnicastIPAddressInformation a in n.GetIPProperties().UnicastAddresses)
                {
                    if (a.Address.AddressFamily == AddressFamily.InterNetwork)
                    {
                        string s = a.Address.ToString();
                        if (!s.StartsWith("169.254.")) return s;
                    }
                }
            }
        }
        catch { }
        return "PC-IP";
    }

    string CurrentUrl() { return "http://" + LocalIp() + ":" + port + "/"; }

    Icon LoadIcon()
    {
        try
        {
            string png = Path.Combine(appDir, "talas", "icons", "icon-192.png");
            if (File.Exists(png))
            {
                using (Bitmap b = new Bitmap(png))
                using (Bitmap s = new Bitmap(b, new Size(32, 32)))
                {
                    return Icon.FromHandle(s.GetHicon());
                }
            }
        }
        catch { }
        return SystemIcons.Application;
    }

    void Open(string what)
    {
        try { Process.Start(new ProcessStartInfo(what) { UseShellExecute = true }); }
        catch (Exception e) { MessageBox.Show(e.Message, "Talaş Köprü"); }
    }

    bool IsAuto()
    {
        try { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey)) { return k != null && k.GetValue("TalasKopru") != null; } }
        catch { return false; }
    }

    void SetAuto(bool on)
    {
        try
        {
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey, true))
            {
                if (on) k.SetValue("TalasKopru", "\"" + exePath + "\"");
                else k.DeleteValue("TalasKopru", false);
            }
        }
        catch (Exception e) { MessageBox.Show("Otomatik başlatma ayarlanamadı: " + e.Message, "Talaş Köprü"); }
    }

    void StartNode()
    {
        string nodeExe = Path.Combine(baseDir, "node", "node.exe");
        string server = Path.Combine(appDir, "server.js");
        if (!File.Exists(nodeExe) || !File.Exists(server))
        {
            miState.Text = "Durum: node veya server.js bulunamadı";
            ni.ShowBalloonTip(6000, "Talaş Köprü", "node\\node.exe veya app\\server.js bulunamadı. Zip'in tamamını çıkardığından emin ol.", ToolTipIcon.Error);
            return;
        }
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo(nodeExe, "\"" + server + "\"");
            psi.WorkingDirectory = appDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.EnvironmentVariables["TALAS_DATA"] = dataDir;
            node = Process.Start(psi);
            lastStart = DateTime.Now;
            miState.Text = "Durum: çalışıyor";
            miAddr.Text = "Telefon adresi: " + CurrentUrl();
            ni.Text = "Talaş Köprü · " + CurrentUrl();
        }
        catch (Exception e)
        {
            miState.Text = "Durum: başlatılamadı";
            ni.ShowBalloonTip(6000, "Talaş Köprü", "Başlatılamadı: " + e.Message, ToolTipIcon.Error);
        }
    }

    void StopNode()
    {
        try { if (node != null && !node.HasExited) { node.Kill(); node.WaitForExit(3000); } } catch { }
        node = null;
    }

    void Watch()
    {
        if (quitting) return;
        // iş sürerken Windows boşta uykuya geçmesin (kapağı kapatma / güç düğmesi yine uyutur)
        SetThreadExecutionState(BridgeBusy() ? 0x80000001u : 0x80000000u);
        ReadPort();
        miAddr.Text = "Telefon adresi: " + CurrentUrl();
        if (node != null && !node.HasExited) { miState.Text = "Durum: çalışıyor"; return; }
        if (node == null) return;
        int code = 0;
        try { code = node.ExitCode; } catch { }
        node = null;
        if (code == 3)
        {
            miState.Text = "Durum: port " + port + " başka programda";
            ni.ShowBalloonTip(8000, "Talaş Köprü", "Port " + port + " başka bir program tarafından kullanılıyor (eski köprü açık olabilir). Eski pencereyi/görevi kapat.", ToolTipIcon.Warning);
            return;
        }
        if ((DateTime.Now - lastStart).TotalSeconds < 10) fastFails++; else fastFails = 0;
        if (fastFails >= 5)
        {
            miState.Text = "Durum: sürekli kapanıyor (günlüğe bak)";
            ni.ShowBalloonTip(8000, "Talaş Köprü", "Köprü art arda kapandı. Olay günlüğüne bak.", ToolTipIcon.Error);
            return;
        }
        StartNode();
    }

    void Quit()
    {
        quitting = true;
        if (timer != null) timer.Stop();
        StopNode();
        ni.Visible = false;
        ni.Dispose();
        Application.Exit();
    }
}
