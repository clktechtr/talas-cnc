/* Talaş PC köprüsü
   Telefon (WiFi) <-> bu program (PC) <-> USB seri port <-> Arduino UNO (GRBL: CNC, plotter ...)
   - Talaş'ı /cnc/ altında, (varsa) plotter uygulamasını /plotter/ altında servis eder.
   - /ws/<cihaz> WebSocket'i ile telefon ile seri port arasında ham veri aktarır (GRBL gerçek zamanlı bayt dahil).
   - Seri portlar bu program açılınca açılır ve açık kalır (Arduino her telefon bağlanışında resetlenmesin);
     kablo çıkarsa kendiliğinden yeniden dener.
   - Ayar: ayar.json  (Port seçimi için http://PC-IP:8080/ayar)  */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { StringDecoder } = require('string_decoder');
const { WebSocketServer } = require('ws');
const { SerialPort } = require('serialport');
const { execFile } = require('child_process');

/* Port listesi: önce serialport; boş/hatalıysa Windows'ta PowerShell ile (Aygıt Yöneticisi'ndeki COM adları) */
let LIST_ERR = '';
async function listPorts() {
  let l = [], err = '';
  try { l = await SerialPort.list(); } catch (e) { err = 'serialport: ' + (e && e.message || e); }
  if (l.length) { LIST_ERR = ''; return l; }
  if (process.platform === 'win32') {
    const w = await new Promise(r => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match '\\(COM\\d+\\)' } | ForEach-Object { $_.Name }"],
        { windowsHide: true, timeout: 15000 }, (e, out) => {
          if (e) { err += ' · powershell: ' + e.message; return r([]); }
          const o = []; String(out).split(/\r?\n/).forEach(t => { const m = /^(.*)\((COM\d+)\)\s*$/.exec(t.trim()); if (m) o.push({ path: m[2], friendlyName: m[1].trim(), manufacturer: m[1].trim() }); });
          r(o);
        });
    });
    if (w.length) { LIST_ERR = err; return w; }
  }
  LIST_ERR = err || 'Hiç seri port bulunamadı (kablo takılı mı, sürücü yüklü mü?)';
  return l;
}

const DIR = __dirname;
// Paketli (exe) sürümde Talaş dosyaları app/talas içindedir; depodan çalışırken bir üst klasördedir.
const ROOT = fs.existsSync(path.join(DIR, 'talas', 'index.html')) ? path.join(DIR, 'talas') : path.resolve(DIR, '..');
// Ayar ve günlük: TALAS_DATA (exe sürümü: %LOCALAPPDATA%\TalasKopru) yoksa bu klasör
const DATA = process.env.TALAS_DATA || DIR;
try { fs.mkdirSync(DATA, { recursive: true }); } catch (e) { }
const CFG_FILE = path.join(DATA, 'ayar.json');
const LOG_FILE = path.join(DATA, 'olaylar.log');
const VERSION = '0.2.0';

/* ---------------- ayar ---------------- */
const DEFAULT_CFG = {
  port: 8080,
  devices: {
    cnc:     { name: 'CNC',     port: '', serial: '', baud: 115200, app: '/cnc/' },
    plotter: { name: 'Plotter', port: '', serial: '', baud: 115200, app: '/plotter/' },
    yazici:  { name: '3B Yazıcı', port: '', serial: '', baud: 250000, app: '/yazici/', type: 'marlin' }
  }
};
function loadCfg() {
  try {
    const c = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8'));
    const d = JSON.parse(JSON.stringify(DEFAULT_CFG));
    if (c.port) d.port = +c.port;
    if (c.devices) d.devices = Object.assign({ yazici: d.devices.yazici }, c.devices);   // eski ayar.json'a yazıcıyı ekle
    Object.keys(d.devices).forEach(k => { d.devices[k] = Object.assign({ name: k, port: '', serial: '', baud: 115200, app: '/' + k + '/' }, d.devices[k]); });
    return d;
  } catch (e) { return JSON.parse(JSON.stringify(DEFAULT_CFG)); }
}
let CFG = loadCfg();
function saveCfg() { fs.writeFileSync(CFG_FILE, JSON.stringify(CFG, null, 2)); }
if (!fs.existsSync(CFG_FILE)) saveCfg();

/* ---------------- olay günlüğü ---------------- */
const LOGMEM = [];
function stamp() { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); }
function plog(kind, msg) {
  const line = stamp() + ' [' + kind + '] ' + msg;
  LOGMEM.push(line); if (LOGMEM.length > 500) LOGMEM.shift();
  console.log(line);
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 1024 * 1024) fs.renameSync(LOG_FILE, LOG_FILE + '.eski');
    fs.appendFileSync(LOG_FILE, line + '\n');
  } catch (e) { /* günlük yazılamasa da köprü çalışsın */ }
}

/* ---------------- seri cihazlar ---------------- */
class Dev {
  constructor(id) {
    this.id = id; this.state = 'nocfg'; this.err = ''; this.sp = null; this.clients = new Set();
    this.timer = null; this.stopped = false; this.opening = false; this.rxLines = 0; this.lastRx = 0; this.dec = new StringDecoder('utf8'); this.lbuf = ''; this.job = null; this.quiet = false;
  }
  get cfg() { return CFG.devices[this.id]; }
  broadcast(s) { for (const ws of this.clients) { if (ws.readyState === 1) { try { ws.send(s); } catch (e) { } } } }
  notify() { this.broadcast('[TALAS:SERIAL:' + (this.state === 'open' ? 'up' : 'down') + ']\r\n'); }
  async resolvePath() {
    const c = this.cfg; if (!c || (!c.port && !c.serial)) return '';
    let list = []; try { list = await listPorts(); } catch (e) { }
    if (c.serial) { const m = list.find(p => p.serialNumber && p.serialNumber === c.serial); if (m) return m.path; }
    return c.port || '';
  }
  schedule(ms) { clearTimeout(this.timer); if (!this.stopped) this.timer = setTimeout(() => this.open(), ms); }
  async open() {
    if (this.opening || this.stopped) return;
    const c = this.cfg; if (!c) return;
    const p = await this.resolvePath();
    if (!p) { this.state = 'nocfg'; this.schedule(3000); return; }
    this.opening = true;
    const sp = new SerialPort({ path: p, baudRate: +c.baud || 115200, autoOpen: false });
    sp.open(err => {
      this.opening = false;
      if (err) {
        const msg = String(err.message || err);
        if (this.err !== msg || this.state === 'open') plog(this.id, 'Port açılamadı (' + p + '): ' + msg);
        this.err = msg; this.state = 'error'; this.schedule(2000); return;
      }
      this.sp = sp; this.state = 'open'; this.err = ''; this.lastRx = Date.now(); this.lbuf = '';
      plog(this.id, 'Seri port açıldı: ' + p + ' @' + (c.baud || 115200));
      this.notify();
      this.onOpen();
      sp.on('data', b => {
        this.lastRx = Date.now();
        const s = this.dec.write(b);
        this.broadcast(s);
        this.lbuf += s; let i;
        while ((i = this.lbuf.indexOf('\n')) >= 0) {
          const ln = this.lbuf.slice(0, i).trim(); this.lbuf = this.lbuf.slice(i + 1);
          this.onLine(ln);
        }
        if (this.lbuf.length > 4096) this.lbuf = '';
      });
      sp.on('error', e => plog(this.id, 'Seri port hatası: ' + e.message));
      sp.on('close', () => {
        if (this.sp !== sp) return;
        this.sp = null; const was = this.state === 'open'; this.state = 'error'; this.err = 'USB bağlantısı koptu';
        this.onClose('USB bağlantısı koptu');
        if (was) { plog(this.id, 'Seri port koptu (kablo çıktı veya Windows portu kapattı).'); this.notify(); }
        this.schedule(1500);
      });
    });
  }

  onOpen() { }
  onClose(msg) { this.jobFail(msg); }
  onLine(ln) {
    if (/^(error:|ALARM:)/.test(ln)) plog(this.id, 'GRBL: ' + ln);
    const pm = /^\[PRB:([-\d.]+),([-\d.]+),([-\d.]+)[^:]*:(\d)/.exec(ln);
    if (pm && this.job && this.job.st === 'run') this.job.prb.push({ x: +pm[1], y: +pm[2], z: +pm[3], ok: pm[4] === '1' });
    if (ln === 'ok') this.onAck(false, ln);
    else if (/^error:/.test(ln)) this.onAck(true, ln);
    else if (/^ALARM:/.test(ln)) this.jobFail(ln);
    else if (/^Grbl\s/i.test(ln)) this.jobFail('GRBL yeniden başladı (reset: güç/USB/Arduino)');
  }

  /* ---- PC tarafında iş gönderimi: telefon uyusa/WiFi gitse de iş sürer ---- */
  static clean(raw) {
    const lines = [], src = [];
    raw.forEach((l, i) => { const c = String(l).replace(/\(.*?\)/g, '').replace(/;.*$/, '').trim(); if (c) { lines.push(c); src.push(i); } });
    return { lines, src };
  }
  jobBusy() { return !!(this.job && this.job.st === 'run'); }
  startJob(raw, meta) {
    if (this.jobBusy()) throw new Error('PC\'de zaten bir iş sürüyor.');
    if (this.state !== 'open') throw new Error('Makineye USB bağlantısı yok.');
    const c = Dev.clean(raw); if (!c.lines.length) throw new Error('İş boş.');
    this.job = { id: Date.now().toString(36), meta: meta || null, prb: [], raw, lines: c.lines, src: c.src, sent: 0, acked: 0, pend: [], pendTxt: [], paused: false, st: 'run', msg: '', tcmsg: '', t0: Date.now(), t1: 0, lastBc: 0 };
    plog(this.id, 'İş başladı (PC gönderiyor): ' + c.lines.length + ' satır');
    this.pump(); this.bcJob(true);
    return this.job;
  }
  jobStatus() {
    const j = this.job; if (!j) return null;
    return { id: j.id, type: (j.meta && j.meta.type) || '', prbN: j.prb.length, st: j.st, total: j.lines.length, sent: j.sent, acked: j.acked, pend: j.pend.length, cur: j.pendTxt[0] || '', paused: j.paused, msg: j.msg, tcmsg: j.tcmsg, t0: j.t0, t1: j.t1 };
  }
  bcJob(force) {
    const j = this.job; if (!j) return; const n = Date.now();
    if (!force && n - j.lastBc < 300) return; j.lastBc = n;
    this.broadcast('[TALAS:JOB:' + JSON.stringify(this.jobStatus()) + ']\r\n');
  }
  jobEnd(st, msg) {
    const j = this.job; if (!j || j.st !== 'run') return;
    j.st = st; j.msg = msg || ''; j.t1 = Date.now(); j.pend = []; j.pendTxt = [];
    plog(this.id, 'İş bitti: ' + st + (msg ? ' · ' + msg : '') + ' (' + j.acked + '/' + j.lines.length + ')');
    this.bcJob(true);
  }
  jobFail(msg) {
    const j = this.job; if (!j || j.st !== 'run') return;
    this.jobEnd('error', msg + ' · satır ' + (j.acked + 1) + '/' + j.lines.length);
  }
  onAck(isErr, ln) {
    const j = this.job; if (!j || j.st !== 'run') return;
    const len = j.pend.shift(), tx = j.pendTxt.shift();
    if (len === undefined) return;
    if (isErr) { this.jobEnd('error', 'GRBL ' + ln + ' · satır ' + (j.src[j.acked] + 1) + ' · «' + tx + '»'); return; }
    j.acked++; this.pump();
  }
  pump() {
    const j = this.job; if (!j || j.st !== 'run' || j.paused) return;
    while (j.sent < j.lines.length) {
      const l = j.lines[j.sent];
      if (/^M0\b/i.test(l)) {
        if (j.pend.length) break;
        j.tcmsg = String(j.raw[j.src[j.sent]] || 'Bit değiştir'); j.sent++; j.acked++;
        j.st = 'tc'; j.t1 = Date.now(); plog(this.id, 'İş bit değiştirme için bekliyor (satır ' + j.sent + ')'); this.bcJob(true); return;
      }
      const len = l.length + 1, used = j.pend.reduce((a, b) => a + b, 0);
      if (used + len > 120) break;
      if (!this.write(l + '\n')) { this.jobFail('Seri porta yazılamadı'); return; }
      j.pend.push(len); j.pendTxt.push(l); j.sent++;
    }
    if (j.sent >= j.lines.length && !j.pend.length) { this.jobEnd('done'); return; }
    this.bcJob(false);
  }
  /* telefonun gönderdiği ham baytlar: iş sürerken yalnızca gerçek zamanlı komutlar geçer */
  fromPhone(buf) {
    const j = this.job;
    if (j && j.st === 'run') {
      const rt = buf.length === 1 && (buf[0] === 0x3f || buf[0] === 0x21 || buf[0] === 0x7e || buf[0] === 0x18 || buf[0] >= 0x80);
      if (!rt) { plog(this.id, 'İş sürerken gelen komut yok sayıldı.'); return; }
      if (buf[0] === 0x21) j.paused = true;
      else if (buf[0] === 0x7e) { j.paused = false; this.write(buf); this.pump(); this.bcJob(true); return; }
      else if (buf[0] === 0x18) { this.write(buf); this.jobEnd('stopped', 'Telefondan durduruldu'); return; }
      if (buf[0] === 0x21) this.bcJob(true);
    }
    this.write(buf);
  }
  write(data) {
    if (!this.sp || this.state !== 'open') return false;
    try { this.sp.write(data); return true; } catch (e) { plog(this.id, 'Yazma hatası: ' + e.message); return false; }
  }
  async restart() {
    clearTimeout(this.timer);
    const sp = this.sp; this.sp = null; this.state = 'nocfg';
    if (sp) await new Promise(r => { try { sp.close(() => r()); } catch (e) { r(); } });
    this.opening = false; this.stopped = false; this.open();
  }
}
const dilim = require('./dilim')({ DATA, plog });
const Marlin = require('./marlin')(Dev, { plog, limits: () => { const c = dilim.cfg(); return { hotMax: c.hotMax, bedMax: c.bedMax, bedZ: c.bedZ }; } });
const makeDev = id => CFG.devices[id].type === 'marlin' ? new Marlin(id) : new Dev(id);
const DEVS = {};
function syncDevs() {
  Object.keys(CFG.devices).forEach(id => { if (!DEVS[id]) { DEVS[id] = makeDev(id); DEVS[id].open(); } });
}
syncDevs();
setInterval(() => { Object.keys(DEVS).forEach(k => { const d = DEVS[k]; if (d.jobBusy()) d.bcJob(true); }); }, 1000);

/* Kalp atışı: telefon "WiFi mi koptu, GRBL mi sustu" ayrımını buradan yapar. */
setInterval(() => {
  Object.keys(DEVS).forEach(k => {
    const d = DEVS[k], open = d.state === 'open', j = d.job;
    if (d instanceof Marlin) return;          // yazıcının kendi gözetimi var ('?' GRBL'ye özgü)
    if (open && (d.clients.size || d.jobBusy()) && Date.now() - d.lastRx > 800) d.write('?');
    const age = open ? Date.now() - d.lastRx : 0;
    const homing = j && j.st === 'run' && /^\$H/i.test(j.pendTxt[0] || '');
    const silent = open && (d.clients.size > 0 || d.jobBusy()) && age > 3500 && !homing;
    if (silent !== d.quiet) {
      d.quiet = silent;
      plog(k, silent ? 'GRBL yanıt vermiyor (PC ile Arduino arası: USB kablo, parazit veya besleme).' : 'GRBL yeniden yanıt veriyor.');
    }
    if (d.clients.size) d.broadcast('[TALAS:HB:' + JSON.stringify({ rx: age, open }) + ']\r\n');
  });
}, 1000);

/* ---------------- HTTP ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const TALAS_OK = /^\/(index\.html|manifest\.webmanifest|css\/|js\/|vendor\/|icons\/)/;
function serveFile(res, file) {
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Bulunamadı'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}
function under(base, rel) {
  const f = path.resolve(base, '.' + path.sep + rel);
  return (f === base || f.startsWith(base + path.sep)) ? f : null;
}
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
function body(req, max) { max = max || 1e6; return new Promise(r => { let b = ''; req.on('data', c => { b += c; if (b.length > max) req.destroy(); }); req.on('end', () => r(b)); }); }
function sameOrigin(req) {
  const o = req.headers.origin; if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
}
function ips() {
  const o = []; const n = os.networkInterfaces();
  Object.keys(n).forEach(k => n[k].forEach(a => { if (a.family === 'IPv4' && !a.internal) o.push(a.address); }));
  return o;
}
function info() {
  const d = {};
  Object.keys(CFG.devices).forEach(id => {
    const c = CFG.devices[id], v = DEVS[id];
    d[id] = { name: c.name, port: c.port, serial: c.serial, baud: c.baud, app: c.app, state: v ? v.state : 'nocfg', err: v ? v.err : '', clients: v ? v.clients.size : 0, lastRx: v ? v.lastRx : 0 };
  });
  return { bridge: true, probeJob: true, version: VERSION, listErr: LIST_ERR, busy: dilim.busy() || Object.keys(DEVS).some(k => DEVS[k].jobBusy()), host: os.hostname(), ips: ips(), port: CFG.port, devices: d };
}

const server = http.createServer(async (req, res) => {
  let u;
  try { u = new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400); res.end(); return; }
  const p = decodeURIComponent(u.pathname);
  try {
    if (p === '/api/info') return json(res, 200, info());
    if (p === '/api/ports') {
      let l = []; try { l = await listPorts(); } catch (e) { }
      return json(res, 200, l.map(x => ({ path: x.path, manufacturer: x.manufacturer || '', serialNumber: x.serialNumber || '', vendorId: x.vendorId || '', productId: x.productId || '', friendlyName: x.friendlyName || '' })));
    }
    let jm = /^\/api\/job\/([a-z0-9_-]+)$/.exec(p);
    if (jm) {
      const dev = DEVS[jm[1]]; if (!dev) return json(res, 404, { err: 'Cihaz yok' });
      if (req.method === 'POST') {
        let b; try { b = JSON.parse((await body(req, 80e6)) || '{}'); } catch (e) { return json(res, 400, { err: 'Geçersiz veri' }); }
        if (!Array.isArray(b.raw)) return json(res, 400, { err: 'raw satır listesi gerekli' });
        try { const j = dev.startJob(b.raw, b.meta && typeof b.meta === 'object' ? b.meta : null); return json(res, 200, { id: j.id, total: j.lines.length }); }
        catch (e) { return json(res, 409, { err: e.message }); }
      }
      const st = dev.jobStatus();
      return json(res, 200, { job: st, raw: dev.job && !u.searchParams.has('lite') ? dev.job.raw : null, meta: dev.job ? dev.job.meta : null, prb: dev.job ? dev.job.prb : null });
    }
    // Tarayıcıdan gelen yazma isteği aynı adresten olmalı (başka bir web sayfası yazıcıyı ısıtamasın)
    if (req.method === 'POST' && !sameOrigin(req)) return json(res, 403, { err: 'Yabancı kaynak' });
    let ym = /^\/api\/yazici\/([a-z0-9_-]+)$/.exec(p);
    if (ym) {
      const dev = DEVS[ym[1]]; if (!(dev instanceof Marlin)) return json(res, 404, { err: 'Yazıcı yok' });
      if (req.method !== 'POST') return json(res, 200, { state: dev.state, err: dev.err, baud: dev.cfg.baud, ready: dev.ready, halted: dev.halted, fw: dev.fw, thermal: dev.ready ? dev.thermal() : '', emergency: !!dev.caps.EMERGENCY_PARSER, temp: dev.temp, alarm: dev.alarm, job: dev.jobStatus(), events: dev.events.slice(-30), cfg: dilim.cfg(), dilim: dilim.status() });
      try {
        const b = JSON.parse((await body(req)) || '{}');
        if (b.act === 'detect') {
          const r = await dev.detect();
          if (r.ok) { CFG.devices[ym[1]].baud = r.baud; saveCfg(); plog(ym[1], 'Tanındı: ' + r.fw + ' @' + r.baud); }
          return json(res, 200, r);
        }
        if (b.act === 'print') {
          if (dilim.busy()) throw new Error('Dilimleme bitmeden baskı başlatılamaz.');
          dev.startJob(dilim.lines(b.id), { name: dilim.status().name, riskOk: !!b.riskOk });
        }
        else if (b.act === 'pause') dev.pause();
        else if (b.act === 'resume') dev.resume();
        else if (b.act === 'cancel') dev.cancel();
        else if (b.act === 'cooldown') { if (!dev.jobBusy()) dev.heatersOff(); }
        else if (b.act === 'estop') dev.estop();
        else if (b.act === 'reset') { if (dev.jobBusy()) throw new Error('Önce baskıyı iptal et.'); await dev.restart(); }
        else if (b.act === 'settings') { if (dev.jobBusy()) throw new Error('Baskı sürerken ayar değişmez.'); dilim.setCfg(b); }
        else if (b.act === 'slicecancel') dilim.cancel();
        else throw new Error('Bilinmeyen işlem');
        return json(res, 200, { ok: true });
      } catch (e) { return json(res, 409, { err: e.message }); }
    }
    if (p === '/api/dilim' && req.method === 'POST') {
      try {
        if (Object.keys(DEVS).some(k => DEVS[k] instanceof Marlin && DEVS[k].jobBusy())) throw new Error('Baskı sürerken dilimleme kapalı (eski PC baskıyı aksatabilir).');
        await dilim.slice(req, u.searchParams); return json(res, 200, { ok: true });
      } catch (e) { req.resume(); return json(res, 409, { err: e.message }); }
    }
    if (p === '/api/dilim/profil' && req.method === 'POST') {
      try { dilim.setProfile(await body(req)); return json(res, 200, { ok: true }); }
      catch (e) { return json(res, 409, { err: e.message }); }
    }
    if (p === '/api/dilim/gcode') {
      try {
        const g = dilim.download(u.searchParams.get('id'));
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + g.name + '"', 'Cache-Control': 'no-store' });
        return res.end(g.text);
      } catch (e) { return json(res, 409, { err: e.message }); }
    }
    if (p === '/api/dilim/katman') return json(res, 200, dilim.layer(+u.searchParams.get('n')) || { seg: [] });
    if (p === '/api/log') {
      let all = LOGMEM.slice();
      try { all = fs.readFileSync(LOG_FILE, 'utf8').split('\n').filter(Boolean); } catch (e) { }
      return json(res, 200, { version: VERSION, lines: all.slice(-1500) });
    }
    if (p === '/api/config' && req.method === 'POST') {
      const b = JSON.parse((await body(req)) || '{}');
      if (b.devices) {
        Object.keys(b.devices).forEach(id => {
          if (!/^[a-z0-9_-]{1,20}$/.test(id)) return;
          const o = b.devices[id], c = CFG.devices[id] || { name: id, port: '', serial: '', baud: 115200, app: '/' + id + '/' };
          const ch = (o.port !== undefined && o.port !== c.port) || (o.baud !== undefined && +o.baud !== +c.baud) || (o.serial !== undefined && o.serial !== c.serial);
          if (o.name !== undefined) c.name = String(o.name).slice(0, 30) || id;
          if (o.port !== undefined) c.port = String(o.port);
          if (o.serial !== undefined) c.serial = String(o.serial);
          if (o.baud !== undefined) c.baud = +o.baud || 115200;
          CFG.devices[id] = c;
          if (!DEVS[id]) { DEVS[id] = makeDev(id); DEVS[id].open(); }
          else if (ch) { plog(id, 'Ayar değişti: port=' + c.port + ' baud=' + c.baud); DEVS[id].restart(); }
        });
        saveCfg();
      }
      return json(res, 200, info());
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    if (p === '/cnc' || p === '/plotter') { res.writeHead(302, { Location: p + '/' + u.search }); res.end(); return; }
    if (p.startsWith('/cnc/')) {
      let rel = p.slice(4); if (rel === '/') rel = '/index.html';
      if (!TALAS_OK.test(rel)) { res.writeHead(404); res.end('Bulunamadı'); return; }
      const f = under(ROOT, rel.slice(1)); if (!f) { res.writeHead(403); res.end(); return; }
      return serveFile(res, f);
    }
    if (p.startsWith('/plotter/')) {
      const base = path.join(ROOT, 'plotter'); let rel = p.slice(9) || 'index.html'; if (rel.endsWith('/')) rel += 'index.html';
      const f = under(base, rel); if (!f) { res.writeHead(403); res.end(); return; }
      return serveFile(res, f);
    }
    if (p === '/yazici' || p === '/yazici/') return serveFile(res, path.join(DIR, 'public', 'yazici.html'));
    if (p === '/ayar') return serveFile(res, path.join(DIR, 'public', 'ayar.html'));
    const f = under(path.join(DIR, 'public'), p === '/' ? 'index.html' : p.slice(1));
    if (!f) { res.writeHead(403); res.end(); return; }
    return serveFile(res, f);
  } catch (e) { plog('http', 'İstek hatası ' + p + ': ' + e.message); try { res.writeHead(500); res.end('Hata'); } catch (_) { } }
});

/* ---------------- WebSocket ---------------- */
const wss = new WebSocketServer({ noServer: true, handleProtocols: ps => ps.values().next().value || false });
server.on('upgrade', (req, sock, head) => {
  let m; try { m = /^\/ws\/([a-z0-9_-]+)$/.exec(new URL(req.url, 'http://x').pathname); } catch (e) { m = null; }
  if (!m || !DEVS[m[1]] || (DEVS[m[1]] instanceof Marlin && !sameOrigin(req))) { sock.write('HTTP/1.1 404 Not Found\r\n\r\n'); sock.destroy(); return; }
  wss.handleUpgrade(req, sock, head, ws => {
    const dev = DEVS[m[1]]; dev.clients.add(ws); ws.isAlive = true;
    const who = (req.socket.remoteAddress || '').replace('::ffff:', '');
    plog(dev.id, 'Telefon bağlandı: ' + who + ' (' + dev.clients.size + ' istemci)');
    try { ws.send('[TALAS:SERIAL:' + (dev.state === 'open' ? 'up' : 'down') + ']\r\n'); if (dev.job) ws.send('[TALAS:JOB:' + JSON.stringify(dev.jobStatus()) + ']\r\n'); } catch (e) { }
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (data, isBin) => { dev.fromPhone(isBin ? Buffer.from(data) : Buffer.from(data.toString(), 'utf8')); });
    ws.on('close', () => { dev.clients.delete(ws); plog(dev.id, 'Telefon ayrıldı: ' + who + ' (' + dev.clients.size + ' istemci)'); });
    ws.on('error', () => { });
  });
});
setInterval(() => { wss.clients.forEach(ws => { if (!ws.isAlive) { plog('sunucu', 'Telefon 10 sn yanıt vermedi (WiFi koptu veya telefon uyudu), bağlantı kapatıldı.'); try { ws.terminate(); } catch (e) { } return; } ws.isAlive = false; try { ws.ping(); } catch (e) { } }); }, 10000);

server.on('error', e => {
  if (e.code === 'EADDRINUSE') {
    plog('sunucu', 'Port ' + CFG.port + ' zaten kullanımda. Köprü büyük olasılıkla zaten çalışıyor (otomatik başlatma görevi). Tarayıcıda http://localhost:' + CFG.port + '/ aç.');
    process.exit(3);
  }
  plog('sunucu', 'Sunucu hatası: ' + e.message); process.exit(1);
});
server.listen(CFG.port, '0.0.0.0', () => {
  plog('sunucu', 'Talaş köprüsü ' + VERSION + ' hazır. Telefondan aç: ' + ips().map(a => 'http://' + a + ':' + CFG.port + '/').join('  '));
});
process.on('uncaughtException', e => { plog('hata', 'Beklenmeyen hata: ' + (e && e.stack || e)); });
process.on('unhandledRejection', e => { plog('hata', 'Beklenmeyen red: ' + (e && e.stack || e)); });
