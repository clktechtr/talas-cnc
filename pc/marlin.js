/* Marlin (3B yazıcı) cihazı. GRBL'ye özgü Dev sınıfını genişletir.
   Protokol: tek satır yolda (ping-pong), satır numarası + sağlama, Resend; her komut aynı kuyruktan geçer
   ki "ok" sayımı şaşmasın. M108 / M112 sıra beklemeden yazılır (firmware'de EMERGENCY_PARSER gerekir).
   GERÇEK YAZICIDA DENENMEDİ. */
'use strict';

const LIFT = 5, RETRACT = 2;
const GOZCU = 300, GOZCU_PAUSE = 3600;   // M85 saniyesi: PC ölürse yazıcı kendini kapatır
const PAUSE_COOL_MS = +process.env.TALAS_PAUSE_COOL_MS || 10 * 60 * 1000;

const sum = s => { let c = 0; for (let i = 0; i < s.length; i++) c ^= s.charCodeAt(i); return c & 0xff; };
const strip = l => String(l).replace(/;.*$/, '').trim();

/* G-code içindeki en yüksek ısıtıcı hedefleri */
function maxTemps(lines) {
  let hot = 0, bed = 0;
  for (const l of lines) {
    const m = /^M(104|109|140|190)\b.*?[SR]\s*([\d.]+)/i.exec(l);
    if (!m) continue;
    if (m[1] === '104' || m[1] === '109') hot = Math.max(hot, +m[2]); else bed = Math.max(bed, +m[2]);
  }
  return { hot, bed };
}

module.exports = (Dev, { plog, SerialPort, limits }) => class Marlin extends Dev {
  constructor(id) {
    super(id);
    this.events = []; this.evSeq = 0; this.probing = false;
    this.clearProto(); this.clearInfo();
    this.tick = setInterval(() => this.watch(), 500);
  }
  clearInfo() { this.ready = false; this.fw = ''; this.caps = {}; this.temp = null; this.tempAt = 0; this.alarm = ''; this.halted = false; this.reached = { t: false, b: false }; this.devSince = 0; this.silentSaid = false; }
  clearProto() { this.q = []; this.inflight = null; this.n = 0; this.hist = new Map(); this.resend = null; this.resendCount = 0; this.swallow = 0; }

  ev(sev, msg) {
    const e = { id: ++this.evSeq, t: Date.now(), k: sev, m: msg };
    this.events.push(e); if (this.events.length > 100) this.events.shift();
    plog(this.id, (sev === 'err' ? 'HATA: ' : sev === 'warn' ? 'UYARI: ' : '') + msg);
    this.broadcast('[TALAS:OLAY:' + JSON.stringify(e) + ']\r\n');
  }
  thermal() { const v = this.caps.THERMAL_PROTECTION; return v === 1 ? 'acik' : v === 0 ? 'kapali' : 'bilinmiyor'; }

  /* ---- bağlantı ---- */
  onOpen() {
    // yeniden açılan port kartı resetler: eski baskı asla kendiliğinden sürmez
    if (this.jobBusy()) { this.ev('err', 'Port yeniden açıldı: baskı durdu.'); this.jobEnd('error', 'Port yeniden açıldı'); }
    this.clearProto(); this.clearInfo();
    // DTR Mega'yı resetler: "start" gelir; gelmezse 3 sn sonra yine de dene
    clearTimeout(this.initT); this.initT = setTimeout(() => this.init(), 3000);
  }
  init() {
    if (this.state !== 'open') return;
    this.clearProto();
    this.initAt = Date.now();
    this.q.push({ g: 'M110 N0', raw: true }, { g: 'M115' });
    this.kick();
  }
  onClose(msg) {
    clearTimeout(this.initT);
    const j = this.job, busy = this.jobBusy();
    if (busy) this.ev('err', msg + ': baskı durdu (satır ' + j.acked + '/' + j.lines.length + '). Yazıcı ısıtıcıları açık kalmış olabilir, KONTROL ET.');
    this.jobEnd('error', msg);
    this.clearProto(); this.clearInfo();
  }

  /* ---- gönderim ---- */
  put(text) { return this.write(text + '\n'); }
  transmit(item) {
    if (item.raw) { this.inflight = item; return this.put(item.g); }
    if (item.n === undefined) {
      item.n = ++this.n; this.hist.set(item.n, item); this.hist.delete(item.n - 50);
    }
    const s = 'N' + item.n + ' ' + item.g;
    this.inflight = item;
    return this.put(s + '*' + sum(s));
  }
  cmd(...list) { list.forEach(g => this.q.push({ g })); this.kick(); }
  kick() {
    if (this.inflight || this.state !== 'open' || this.halted || this.probing) return;
    const j = this.job;
    let item = this.q.shift();
    if (!item && j && j.st === 'run' && !j.paused) {
      if (j.sent >= j.lines.length) { this.jobDone(); return; }
      item = { g: j.lines[j.sent++], job: j.id };
      this.track(item.g);
    }
    if (item && !this.transmit(item)) this.jobFail('Seri porta yazılamadı');
  }
  /* duraklat/devam için gerekli mod bilgisi */
  track(g) {
    const j = this.job, c = (/^([GM]\d+)/i.exec(g) || [])[1];
    const f = /\bF([\d.]+)/.exec(g), z = /\bZ(-?[\d.]+)/.exec(g);
    if (c === 'G90') { j.rel = false; j.eRel = false; } else if (c === 'G91') { j.rel = true; j.eRel = true; }
    else if (c === 'M82') j.eRel = false; else if (c === 'M83') j.eRel = true;
    else if (c === 'G28') { j.homed = true; if (/\bZ/.test(g) || !/\b[XY]/.test(g)) j.z = 0; }
    else if (c === 'G0' || c === 'G1') { if (f) j.f = +f[1]; if (z) j.z = j.rel ? j.z + +z[1] : +z[1]; }
    else if ((c === 'M104' || c === 'M109')) { const s = /\b[SR]([\d.]+)/.exec(g); if (s) j.hot = +s[1]; }
    const p = /^M73\b.*?\bR(\d+)/.exec(g); if (p) { j.remain = +p[1] * 60; j.remainAt = Date.now(); }
  }

  /* ---- alım ---- */
  onLine(ln) {
    if (!ln || this.probing) return;
    this.lastLine = Date.now();
    if (ln === 'start') {
      if (this.jobBusy()) { this.ev('err', 'Yazıcı baskı sırasında yeniden başladı (güç / USB / reset). Baskı durdu.'); this.jobEnd('error', 'Yazıcı resetlendi'); }
      this.clearProto(); this.clearInfo();
      clearTimeout(this.initT); this.initT = setTimeout(() => this.init(), 1000);
      return;
    }
    const t = /(?:^|\s)T:\s*(-?[\d.]+)\s*\/\s*(-?[\d.]+)/.exec(ln);
    if (t) {
      const b = /(?:^|\s)B:\s*(-?[\d.]+)\s*\/\s*(-?[\d.]+)/.exec(ln);
      this.temp = { t: +t[1], tt: +t[2], b: b ? +b[1] : null, bt: b ? +b[2] : null }; this.tempAt = Date.now();
      this.checkTemp();
    } else {
      const w = /^\s*T:\s*(-?[\d.]+)\s+E:\d/.exec(ln);   // M109 beklerken hedefsiz satır
      if (w && this.temp) { this.temp.t = +w[1]; this.tempAt = Date.now(); this.checkTemp(); }
    }
    let m;
    if ((m = /FIRMWARE_NAME:\s*(.*?)(?:\s+SOURCE_CODE_URL|\s+PROTOCOL_VERSION|$)/.exec(ln))) this.fw = m[1].trim();
    else if ((m = /^Cap:([A-Z0-9_]+):(\d)/.exec(ln))) this.caps[m[1]] = +m[2];
    else if (/busy:\s*paused for user|busy:\s*paused for input/i.test(ln)) { if (!this.userWait) { this.userWait = true; this.ev('warn', 'Yazıcı ekrandan onay bekliyor.'); } }
    else if ((m = /^(?:Resend|rs):?\s*N?(\d+)/i.exec(ln))) this.resend = +m[1];
    else if (/^(Error:|!!)/.test(ln)) this.onError(ln);
    else if (/^ok\b/.test(ln)) this.onOk();
    else if (/Unknown command/i.test(ln)) this.ev('warn', ln.replace(/^echo:/, ''));
  }
  onError(ln) {
    if (/checksum|Line Number|Last Line|format error/i.test(ln)) return;          // ardından Resend gelir
    const fatal = /halted|kill|thermal|MAXTEMP|MINTEMP|heating failed|^!!/i.test(ln);
    this.ev('err', 'Yazıcı: ' + ln.replace(/^Error:/, ''));
    if (fatal) {
      this.halted = true; this.alarm = ln;
      this.jobEnd('error', ln);
      this.q = []; this.inflight = null;
    }
  }
  onOk() {
    this.userWait = false;
    if (this.swallow > 0) { this.swallow--; return; }
    const it = this.inflight; if (!it) return;
    if (this.resend !== null) {
      const want = this.resend; this.resend = null;
      if (want <= this.n) {
        const again = this.hist.get(want);
        if (!again || ++this.resendCount > 8) { this.jobFail('Seri hat hatası: satır yeniden gönderilemiyor (USB kablo / parazit / baud)'); this.q = []; this.inflight = null; return; }
        this.transmit(again); return;
      }
    }
    this.resendCount = 0; this.inflight = null;
    // yeniden gönderilen eski satırdan sonra aradakiler de yinelenir
    if (it.n !== undefined && it.n < this.n) { const nx = this.hist.get(it.n + 1); if (nx) { this.transmit(nx); return; } }
    if (it.job && this.job && this.job.id === it.job) { this.job.acked++; this.bcJob(false); }
    if (it.g === 'M115') {
      this.ready = !!this.fw;
      if (this.ready) {
        this.ev('info', 'Yazıcı hazır: ' + this.fw + ' @' + (this.cfg.baud) + ' · termal koruma: ' + this.thermal());
        if (this.thermal() !== 'acik') this.ev('warn', this.thermal() === 'kapali' ? 'TERMAL KORUMA KAPALI. Firmware düzeltilmeden basma.' : 'Termal koruma durumu firmware\'den okunamıyor. Configuration.h içinde THERMAL_PROTECTION_HOTENDS/BED açık mı, doğrula.');
        if (!this.caps.EMERGENCY_PARSER) this.ev('warn', 'EMERGENCY_PARSER yok: acil durdurma ve ısınma sırasında iptal gecikebilir. Güç anahtarı elinin altında olsun.');
        if (this.caps.AUTOREPORT_TEMP) this.q.push({ g: 'M155 S2' });
      }
    }
    this.kick();
  }

  /* ---- gözetim ---- */
  watch() {
    if (this.state !== 'open' || this.probing || this.halted) return;
    const now = Date.now(), j = this.job;
    if (!this.ready) {
      if (this.initAt && now - this.initAt > 8000 && !this.silentSaid) { this.silentSaid = true; this.ev('warn', 'Marlin yanıtı yok. "Yazıcıyı tanı" ile baud hızını bul.'); }
      return;
    }
    if (!this.caps.AUTOREPORT_TEMP && now - this.tempAt > 4000 && !this.q.some(x => x.g === 'M105') && !(this.inflight && this.inflight.g === 'M105')) { this.q.unshift({ g: 'M105' }); }
    if (this.jobBusy() && j.paused && !j.cooled && now - j.pausedAt > PAUSE_COOL_MS) {
      j.cooled = true; this.q.push({ g: 'M104 S0' });
      this.ev('warn', 'Uzun duraklama: nozul ısıtıcısı kapatıldı (devam edince yeniden ısınır). Tabla açık.');
    }
    const age = now - (this.lastLine || now);
    if (age > 15000 && !this.silentSaid) { this.silentSaid = true; this.ev(this.jobBusy() ? 'err' : 'warn', 'Yazıcı 15 sn\'dir yanıt vermiyor (USB / kart / besleme).'); }
    if (age < 5000 && this.silentSaid) { this.silentSaid = false; this.ev('info', 'Yazıcı yeniden yanıt veriyor.'); }
    this.kick();
  }
  checkTemp() {
    const v = this.temp, L = limits(), now = Date.now();
    const alarm = (key, msg) => { if (this.alarmKey !== key) { this.alarmKey = key; this.ev('err', msg); } this.alarm = msg; };
    if (v.t > L.hotMax + 10 || (v.b !== null && v.b > L.bedMax + 10)) {
      alarm('over', 'SICAKLIK SINIRI AŞILDI (nozul ' + v.t + ' / tabla ' + v.b + '). Acil durdurma gönderildi. GÜCÜ KES ve kontrol et.');
      this.estop(true); return;
    }
    if (v.t < 0 || (v.b !== null && v.b < 0)) { alarm('sensor', 'Sıcaklık sensörü okunamıyor (nozul ' + v.t + ' / tabla ' + v.b + '). Termistör kablosunu kontrol et.'); return; }
    let bad = false;
    for (const [k, cur, tgt, name] of [['t', v.t, v.tt, 'Nozul'], ['b', v.b, v.bt, 'Tabla']]) {
      const key = k + tgt;
      if (this.reached[k] !== key) { if (tgt > 0 && Math.abs(cur - tgt) < 3) this.reached[k] = key; continue; }
      if (tgt > 0 && Math.abs(cur - tgt) > 15) {
        bad = true; if (!this.devSince) this.devSince = now;
        if (now - this.devSince > 10000) {
          alarm('dev' + k, name + ' sıcaklığı anormal: ' + cur + ' °C (hedef ' + tgt + ').');
          if (cur - tgt > 25 && this.jobBusy()) this.cancel('Sıcaklık hedefin çok üstünde');
        }
      }
    }
    if (!bad) { this.devSince = 0; this.alarmKey = ''; this.alarm = ''; }
  }

  /* ---- baskı ---- */
  startJob(raw, meta) {
    if (this.jobBusy()) throw new Error('Zaten bir baskı sürüyor.');
    if (this.state !== 'open' || !this.ready || this.halted) throw new Error('Yazıcı hazır değil (USB / Marlin yanıtı).');
    if (this.thermal() === 'kapali') throw new Error('Termal koruma kapalı: baskı engellendi.');
    if (this.thermal() !== 'acik' && !(meta && meta.riskOk)) throw new Error('THERMAL?');
    let lines = raw.map(strip).filter(Boolean);
    if (!lines.length) throw new Error('İş boş.');
    const L = limits(), mt = maxTemps(lines);
    if (mt.hot > L.hotMax || mt.bed > L.bedMax) throw new Error('G-code sıcaklığı sınırı aşıyor (nozul ' + mt.hot + '/' + L.hotMax + ', tabla ' + mt.bed + '/' + L.bedMax + ').');
    // M0/M600 gibi kullanıcı beklemelerinde M85 yazıcıyı öldürür: o durumda gözcü kurulmaz
    const guard = !lines.some(l => /^M(0|1|600|601)\b/i.test(l));
    lines = (guard ? ['M85 S' + GOZCU] : []).concat(lines, ['M400', 'M104 S0', 'M140 S0', 'M107', 'M85 S0', 'M84']);
    this.job = { id: Date.now().toString(36), meta: meta || null, raw, lines, sent: 0, acked: 0, st: 'run', paused: false, cooled: false, guard, rel: false, eRel: false, homed: false, z: 0, f: 3000, hot: 0, lift: 0, msg: '', remain: 0, remainAt: 0, t0: Date.now(), t1: 0, lastBc: 0 };
    this.ev('info', 'Baskı başladı: ' + ((meta && meta.name) || '') + ' (' + lines.length + ' satır)');
    if (!guard) this.ev('warn', 'G-code kullanıcı beklemesi (M0/M600) içeriyor: PC kopmasına karşı M85 gözcüsü kapalı.');
    this.kick(); this.bcJob(true);
    return this.job;
  }
  jobDone() {
    if (!this.jobBusy()) return;
    this.jobEnd('done', ''); this.ev('ok', 'Baskı tamamlandı. Isıtıcılar kapatıldı.');
  }
  jobEnd(st, msg) {
    const j = this.job; if (!j || j.st !== 'run') return;
    j.st = st; j.msg = msg || ''; j.t1 = Date.now(); j.paused = false;
    this.bcJob(true);
  }
  jobFail(msg) { if (this.jobBusy()) { this.ev('err', 'Baskı durdu: ' + msg); this.jobEnd('error', msg); this.heatersOff(); } }
  jobStatus() {
    const j = this.job; if (!j) return null;
    const el = ((j.t1 || Date.now()) - j.t0) / 1000, frac = j.acked / j.lines.length;
    let remain = null;
    if (j.st === 'run') {
      if (j.remainAt) remain = Math.max(0, Math.round(j.remain - (Date.now() - j.remainAt) / 1000));
      else if (frac > 0.02) remain = Math.round(el / frac - el);
    }
    return { id: j.id, type: 'marlin', name: (j.meta && j.meta.name) || '', st: j.st, paused: j.paused, total: j.lines.length, acked: j.acked, sent: j.sent, pct: Math.floor(frac * 100), elapsed: Math.round(el), remain, msg: j.msg, t0: j.t0, t1: j.t1 };
  }
  pause() {
    const j = this.job; if (!this.jobBusy() || j.paused) return;
    j.paused = true; j.pausedAt = Date.now(); j.cooled = false;
    j.lift = j.homed ? Math.max(0, Math.min(LIFT, limits().bedZ - j.z)) : 0;
    j.retracted = !!this.temp && this.temp.t > 170;   // soğuk nozulda Marlin E hareketini yok sayar
    const park = ['M400', 'G91'];
    if (j.retracted) park.push('G1 E-' + RETRACT + ' F1800');
    if (j.lift > 0) park.push('G1 Z' + j.lift.toFixed(2) + ' F600');
    park.push('G90', 'M84 S0');                  // motorlar boşa düşmesin
    if (j.guard) park.push('M85 S' + GOZCU_PAUSE);
    this.ev('info', 'Baskı duraklatıldı.'); this.cmd(...park); this.bcJob(true);
  }
  resume() {
    const j = this.job; if (!this.jobBusy() || !j.paused) return;
    const back = [];
    if (j.guard) back.push('M85 S' + GOZCU);
    if (j.hot > 0) back.push('M109 S' + j.hot);
    back.push('G91');
    if (j.lift > 0) back.push('G1 Z-' + j.lift.toFixed(2) + ' F600');
    if (j.retracted) back.push('G1 E' + RETRACT + ' F1800');
    back.push(j.rel ? 'G91' : 'G90', j.eRel ? 'M83' : 'M82', 'G1 F' + j.f);
    j.paused = false; this.ev('info', 'Baskı sürdürülüyor.'); this.cmd(...back); this.bcJob(true);
  }
  /* ısınma beklemesini kes, ısıtıcıları ve fanı kapat */
  heatersOff(extra) {
    if (this.state !== 'open' || this.halted) return;
    const waiting = (this.inflight && /^M(109|190)\b/.test(this.inflight.g)) || this.userWait;
    this.q = [];
    if (waiting) { this.put('M108'); this.swallow++; }
    this.cmd('M104 S0', 'M140 S0', 'M107', ...(extra || []), 'M85 S0');
  }
  cancel(why) {
    const j = this.job, lift = j && j.st === 'run' && !j.paused && j.homed && limits().bedZ - j.z >= LIFT;
    this.jobEnd('stopped', why || 'İptal edildi');
    this.heatersOff(lift ? ['G91', 'G1 E-' + RETRACT + ' Z' + LIFT + ' F600', 'G90', 'M84'] : ['M84']);
    this.ev('warn', (why || 'Baskı iptal edildi') + '. Isıtıcılar kapatılıyor.');
  }
  estop(auto) {
    if (this.halted) return;
    this.halted = true; this.put('\nM112');
    this.jobEnd('error', 'Acil durdurma (M112)');
    this.q = []; this.inflight = null;
    this.ev('err', (auto ? 'Otomatik ' : '') + 'acil durdurma (M112) gönderildi. Devam için "Yazıcıyı resetle".');
  }
  fromPhone(buf) {
    const lines = buf.toString('utf8').split('\n').map(strip).filter(Boolean);
    for (const l of lines) {
      if (/^M112\b/i.test(l)) this.estop();
      else if (!this.jobBusy() && this.ready) {
        const mt = maxTemps([l]), L = limits();
        if (mt.hot > L.hotMax || mt.bed > L.bedMax) this.ev('warn', 'Sınır üstü sıcaklık komutu reddedildi: ' + l);
        else this.cmd(l);
      }
    }
  }

  /* ---- M115 ile firmware ve baud bulma ---- */
  async detect() {
    if (this.jobBusy()) throw new Error('Baskı sürerken tanıma yapılamaz.');
    if (this.probing) throw new Error('Tanıma zaten sürüyor.');
    const path = await this.resolvePath();
    if (!path) throw new Error('Önce Port ayarlarından yazıcının portunu seç.');
    this.probing = true; this.stopped = true; clearTimeout(this.timer); clearTimeout(this.initT);
    const tried = [];
    try {
      await this.closePort();
      for (const baud of [...new Set([+this.cfg.baud, 250000, 115200])]) {
        const r = await ask(path, baud); tried.push({ baud, got: r.text.slice(0, 120), err: r.err });
        if (/FIRMWARE_NAME:/.test(r.text)) {
          const fw = /FIRMWARE_NAME:\s*(.*?)(?:\s+SOURCE_CODE_URL|\s+PROTOCOL_VERSION|\r?\n|$)/.exec(r.text)[1];
          const caps = {}; r.text.replace(/Cap:([A-Z0-9_]+):(\d)/g, (_, k, v) => { caps[k] = +v; });
          return { ok: true, baud, marlin: /marlin/i.test(r.text), fw, caps, raw: r.text.slice(0, 4000) };
        }
      }
      return { ok: false, tried };
    } finally { this.probing = false; this.stopped = false; this.state = 'nocfg'; setTimeout(() => this.open(), 500); }
  }
  async restart() {
    this.jobEnd('error', 'Yazıcı bağlantısı yeniden başlatıldı');
    this.clearProto(); this.clearInfo();
    return super.restart();
  }
  closePort() {
    this.clearProto(); this.clearInfo();
    const sp = this.sp; this.sp = null; this.state = 'nocfg'; this.opening = false;
    return sp ? new Promise(r => { try { sp.close(() => r()); } catch (e) { r(); } }) : Promise.resolve();
  }
};

function ask(path, baud) {
  return new Promise(res => {
    let text = '', done = false, t1, t2;
    const sp = new (require('serialport').SerialPort)({ path, baudRate: baud, autoOpen: false });
    const end = err => { if (done) return; done = true; clearTimeout(t1); clearTimeout(t2); const out = () => res({ text, err: err || '' }); if (sp.isOpen) sp.close(out); else out(); };
    sp.open(e => {
      if (e) return end(e.message);
      sp.on('data', d => { text += d.toString('latin1'); if (/FIRMWARE_NAME:[\s\S]*\nok/.test(text)) end(); });
      sp.on('error', x => end(x.message));
      t1 = setTimeout(() => sp.write('\nM115\n'), 3000);   // kartın açılışını bekle
      t2 = setTimeout(() => end(), 6500);
    });
  });
}
module.exports.maxTemps = maxTemps;
