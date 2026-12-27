// Talaş Köprü tepsi programı: Node köprüsünü pencere açmadan başlatır, sağ alt tepsiden yönetilir.
// Eski C# (5) söz dizimi: GitHub Actions'taki csc.exe ile derlenir.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Program
{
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
        try
        {
            CopyDir(src, dst);
            string exe = Path.Combine(dst, Path.GetFileName(Application.ExecutablePath));
            mx.ReleaseMutex();
            mx.Dispose();
            Process.Start(new ProcessStartInfo(exe) { WorkingDirectory = dst, UseShellExecute = false });
            MessageBox.Show("Talaş Köprü şu klasöre kuruldu:\n" + dst + "\n\nBu klasörü (ör. masaüstündeki) artık silebilirsin. Program sağ alt tepsiden çalışacak.", "Talaş Köprü");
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
        bool created;
        Mutex mx = new Mutex(true, "TalasKopruTray", out created);
        if (!created)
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
        miAuto.Click += delegate { SetAuto(miAuto.Checked); };
        ToolStripMenuItem miRestart = new ToolStripMenuItem("Köprüyü yeniden başlat");
        miRestart.Click += delegate { StopNode(); fastFails = 0; StartNode(); };
        ToolStripMenuItem miQuit = new ToolStripMenuItem("Çıkış");
        miQuit.Click += delegate { Quit(); };
        m.Items.Add(miAddr);
        m.Items.Add(miState);
        m.Items.Add(new ToolStripSeparator());
        m.Items.Add(miOpen);
        m.Items.Add(miPorts);
        m.Items.Add(miLog);
        m.Items.Add(new ToolStripSeparator());
        m.Items.Add(miAuto);
        m.Items.Add(miRestart);
        m.Items.Add(miQuit);
        ni.ContextMenuStrip = m;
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
    }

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
