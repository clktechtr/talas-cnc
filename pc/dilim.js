/* Dilimleme: PrusaSlicer komut satırı (prusa-slicer-console.exe). Ayarlar yazici.json'da.
   Tabla/nozul/filament bilinmeden dilimlemez (tahmin yürütmez). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { maxTemps } = require('./marlin');

const PRINTER_KEYS = ['bedX', 'bedY', 'bedZ', 'nozzle', 'filament', 'hotMax', 'bedMax'];
const DEFAULTS = { bedX: 0, bedY: 0, bedZ: 0, nozzle: 0, filament: 0, hotMax: 260, bedMax: 110, retract: 1, slicer: '', ek: '' };
/* [en az, en çok, varsayılan] */
const OPTS = { layer: [0.08, 0.6, 0.2], fill: [0, 100, 15], walls: [1, 6, 2], support: [0, 1, 0], brim: [0, 20, 0], temp: [150, 300, 200], bed: [0, 130, 60], speed: [10, 100, 40] };

module.exports = ({ DATA, plog }) => {
  const CFG = path.join(DATA, 'yazici.json'), DIR = path.join(DATA, 'dilim'), PROFILE = path.join(DATA, 'prusa.ini');
  let cfg = Object.assign({}, DEFAULTS);
  try { Object.assign(cfg, JSON.parse(fs.readFileSync(CFG, 'utf8'))); } catch (e) { }
  fs.mkdirSync(DIR, { recursive: true });
  const st = { busy: false, pct: 0, msg: '', err: '', id: '', name: '', info: null };
  let gcode = '', layers = [], proc = null;

  const configured = () => PRINTER_KEYS.every(k => cfg[k] > 0);
  function setCfg(o) {
    PRINTER_KEYS.concat('retract').forEach(k => { if (o[k] !== undefined && isFinite(+o[k]) && +o[k] >= 0 && +o[k] <= 1000) cfg[k] = +o[k]; });
    cfg.hotMax = Math.min(cfg.hotMax || 260, 300); cfg.bedMax = Math.min(cfg.bedMax || 110, 130);
    // slicer yolu ve ek G-code yalnızca PC'deki yazici.json dosyasından değiştirilir (ağdan program seçtirme yok)
    fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2));
  }
  /* PrusaSlicer "Dışa aktar > Config" dosyası. post_process satırı PC'de program çalıştırır: ağdan gelen profilden atılır. */
  function setProfile(text) {
    if (!text) { try { fs.unlinkSync(PROFILE); } catch (e) { } return; }
    if (/^\s*\[/m.test(text)) throw new Error('Bu bir "config bundle". PrusaSlicer\'da Dosya > Dışa aktar > Config Dışa Aktar kullan.');
    if (!/^\s*nozzle_diameter\s*=/m.test(text) || !/^\s*layer_height\s*=/m.test(text)) throw new Error('PrusaSlicer config (.ini) dosyasına benzemiyor.');
    const clean = text.split(/\r\n|\r|\n/).filter(l => !/^\s*(post_process|print_host|printhost_\w+)\b/i.test(l)).join('\n');
    fs.writeFileSync(PROFILE, clean);
  }
  const profileBed = () => {
    try {
      const m = /^\s*bed_shape\s*=\s*(.*)$/m.exec(fs.readFileSync(PROFILE, 'utf8')); if (!m) return '';
      const pts = m[1].split(',').map(p => p.split('x').map(Number)), span = i => Math.max(...pts.map(p => p[i])) - Math.min(...pts.map(p => p[i]));
      return span(0) + 'x' + span(1);
    } catch (e) { return ''; }
  };
  function download(id) {
    if (!id || id !== st.id) throw new Error('Dilimlenmiş dosya bulunamadı, yeniden dilimle.');
    const t = st.info.temps;
    if (t.hot > cfg.hotMax || t.bed > cfg.bedMax) throw new Error('G-code sıcaklığı sınırı aşıyor (nozul ' + t.hot + '/' + cfg.hotMax + ', tabla ' + t.bed + '/' + cfg.bedMax + ').');
    // ekranın SD menüsü için kısa, Türkçe karaktersiz ad
    const base = st.name.replace(/\.[^.]*$/, '').normalize('NFD').replace(/ı/g, 'i').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20) || 'model';
    return { name: base + '.gcode', text: gcode };
  }
  function findSlicer() {
    const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
    const c = [cfg.slicer, process.env.TALAS_SLICER].concat(pf.map(p => path.join(p, 'Prusa3D', 'PrusaSlicer', 'prusa-slicer-console.exe')), ['C:\\PrusaSlicer\\prusa-slicer-console.exe', '/usr/bin/prusa-slicer']);
    return c.find(p => p && fs.existsSync(p)) || '';
  }
  function ini(o) {
    const c = cfg, lh = o.layer, temp = Math.min(o.temp, c.hotMax), bed = Math.min(o.bed, c.bedMax);
    const gc = a => a.filter(Boolean).join('\\n');
    const k = {
      printer_technology: 'FFF', gcode_flavor: 'marlin', remaining_times: 1, thumbnails: '',
      bed_shape: '0x0,' + c.bedX + 'x0,' + c.bedX + 'x' + c.bedY + ',0x' + c.bedY, max_print_height: c.bedZ,
      nozzle_diameter: c.nozzle, filament_diameter: c.filament,
      layer_height: lh, first_layer_height: Math.min(Math.max(lh, 0.2), c.nozzle * 0.75),
      fill_density: o.fill + '%', fill_pattern: o.fill >= 100 ? 'rectilinear' : 'grid', perimeters: o.walls,
      top_solid_layers: Math.max(3, Math.ceil(0.8 / lh)), bottom_solid_layers: Math.max(3, Math.ceil(0.6 / lh)),
      support_material: o.support, support_material_auto: o.support, brim_width: o.brim, skirts: 2, skirt_distance: 4,
      temperature: temp, first_layer_temperature: temp, bed_temperature: bed, first_layer_bed_temperature: bed,
      perimeter_speed: o.speed, infill_speed: o.speed, solid_infill_speed: o.speed, external_perimeter_speed: Math.round(o.speed * 0.6),
      top_solid_infill_speed: Math.round(o.speed * 0.6), first_layer_speed: 20, travel_speed: 120, max_volumetric_speed: 10,
      retract_length: c.retract, cooling: 1, use_relative_e_distances: 0,
      start_gcode: gc(['G21', 'G90', 'M82', 'G28', 'G1 Z10 F600', c.ek, 'M190 S' + bed, 'M109 S' + temp, 'G92 E0']),
      end_gcode: gc(['M104 S0', 'M140 S0', 'M107', 'G91', 'G1 E-2 Z10 F600', 'G90', 'G28 X0', 'M84'])
    };
    return Object.keys(k).map(n => n + ' = ' + k[n]).join('\n') + '\n';
  }
  /* G-code'u katmanlara böl (önizleme) ve güvenlik denetimi için özet çıkar */
  function analyse(text) {
    const at = []; const re = /^;LAYER_CHANGE\s*\r?\n;Z:([\d.]+)/mg; let m;
    while ((m = re.exec(text))) at.push({ i: m.index, z: +m[1] });
    const time = (/; estimated printing time \(normal mode\) = (.*)/.exec(text) || [])[1] || '';
    const g = (/; (?:total )?filament used \[g\] = ([\d.]+)/.exec(text) || [])[1];
    const mm = (/; filament used \[mm\] = ([\d.]+)/.exec(text) || [])[1];
    return { at, info: { layers: at.length, time: time.trim(), g: g ? +g : null, m: mm ? +(mm / 1000).toFixed(2) : null, temps: maxTemps(text.split('\n')) } };
  }
  function layer(n) {
    if (!layers.length) return null;
    n = Math.max(0, Math.min(layers.length - 1, n | 0));
    const part = gcode.slice(0, n + 1 < layers.length ? layers[n + 1].i : gcode.length);
    // başlangıç konumu için önceki katmanın son G1'i
    let x = 0, y = 0; const before = part.slice(Math.max(0, layers[n].i - 4000), layers[n].i);
    before.replace(/^G[01] [^;\n]*/mg, l => { const a = /X(-?[\d.]+)/.exec(l), b = /Y(-?[\d.]+)/.exec(l); if (a) x = +a[1]; if (b) y = +b[1]; return l; });
    const seg = []; let type = 0;
    for (const l of part.slice(layers[n].i).split('\n')) {
      if (l.startsWith(';TYPE:')) { type = /External|Overhang/.test(l) ? 1 : /Support|Skirt|Brim/.test(l) ? 2 : /infill/i.test(l) ? 3 : 0; continue; }
      if (!/^G[0123] /.test(l)) continue;
      const a = /\bX(-?[\d.]+)/.exec(l), b = /\bY(-?[\d.]+)/.exec(l), e = /\bE(-?[\d.]+)/.exec(l);
      const nx = a ? +a[1] : x, ny = b ? +b[1] : y;
      if (e && (a || b) && seg.length < 20000) seg.push([x, y, nx, ny, type]);
      x = nx; y = ny;
    }
    return { n, z: layers[n].z, seg };
  }
  function prune() {
    const f = fs.readdirSync(DIR).filter(n => n.endsWith('.gcode')).map(n => ({ n, t: fs.statSync(path.join(DIR, n)).mtimeMs })).sort((a, b) => b.t - a.t);
    f.slice(3).forEach(x => fs.unlinkSync(path.join(DIR, x.n)));
  }
  /* req: ham model dosyası; q: URLSearchParams */
  async function slice(req, q) {
    if (st.busy) throw new Error('Dilimleme zaten sürüyor.');
    if (!configured()) throw new Error('Önce yazıcı ayarlarını gir (tabla, nozul, filament).');
    const name = path.basename(q.get('name') || 'model.stl').slice(0, 80), ext = path.extname(name).toLowerCase();
    if (!['.stl', '.3mf', '.obj'].includes(ext)) throw new Error('STL, 3MF veya OBJ yükle.');
    const exe = findSlicer();
    if (!exe) throw new Error('PrusaSlicer bulunamadı. PC\'ye kur ya da yazici.json içine "slicer" yolunu yaz.');
    const o = {}; Object.keys(OPTS).forEach(k => { const [lo, hi, d] = OPTS[k], v = q.has(k) ? +q.get(k) : d; o[k] = isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; });
    o.layer = Math.min(o.layer, cfg.nozzle * 0.75);
    const profile = q.get('profile') === '1';
    if (profile && !fs.existsSync(PROFILE)) throw new Error('Yüklü Prusa profili yok.');
    Object.assign(st, { busy: true, pct: 0, msg: 'Dosya yükleniyor', err: '', id: '', name, info: null });
    gcode = ''; layers = [];
    const id = Date.now().toString(36), model = path.join(DIR, id + ext), iniFile = path.join(DIR, id + '.ini'), out = path.join(DIR, id + '.gcode');
    const clean = () => [model, iniFile].forEach(f => { try { fs.unlinkSync(f); } catch (e) { } });
    try {
      await new Promise((ok, no) => {
        let size = 0; const w = fs.createWriteStream(model);
        req.on('data', c => { size += c.length; if (size > 60e6) { req.destroy(); no(new Error('Dosya 60 MB\'tan büyük.')); } });
        req.on('aborted', () => no(new Error('Yükleme yarıda kesildi.')));
        req.pipe(w); w.on('finish', ok); w.on('error', no);
      });
      // kendi profili seçiliyse aynen kullanılır; yalnızca düz metin G-code zorlanır
      fs.writeFileSync(iniFile, profile ? 'binary_gcode = 0\n' : ini(o));
    } catch (e) { st.busy = false; st.err = e.message; clean(); throw e; }
    st.msg = 'Dilimleniyor';
    const load = (profile ? ['--load', PROFILE] : []).concat('--load', iniFile);
    let log = '';
    proc = spawn(exe, ['--export-gcode', ...load, '--center', cfg.bedX / 2 + ',' + cfg.bedY / 2, '--output', out, model], { windowsHide: true });
    try { os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { }
    const kill = setTimeout(() => { log += '\n20 dakikada bitmedi'; proc.kill(); }, 20 * 60000);
    const read = d => {
      log = (log + d).slice(-3000);
      String(d).split('\n').forEach(l => { const m = /^\s*(\d+)\s*=>\s*(.*)/.exec(l); if (m) { st.pct = +m[1]; st.msg = m[2].trim(); } });
    };
    proc.stdout.on('data', read); proc.stderr.on('data', read);
    const finish = code => {
      clearTimeout(kill); proc = null; clean(); if (!st.busy) return; st.busy = false;
      if (code !== 0 || !fs.existsSync(out)) { st.err = 'Dilimlenemedi: ' + (log.trim().split('\n').pop() || 'kod ' + code); plog('dilim', st.err); return; }
      gcode = fs.readFileSync(out, 'utf8');
      const a = analyse(gcode); layers = a.at;
      Object.assign(st, { id, pct: 100, msg: 'Hazır', info: a.info });
      plog('dilim', name + ' dilimlendi: ' + a.info.layers + ' katman, ' + a.info.time);
      prune();
    };
    proc.on('error', e => { log += e.message; finish(-1); });
    proc.on('close', finish);
  }
  return {
    slice, layer, setCfg, setProfile, download,
    cfg: () => cfg,
    status: () => Object.assign({ configured: configured(), slicer: !!findSlicer(), profile: fs.existsSync(PROFILE), profileBed: profileBed() }, st),
    cancel: () => { if (proc) proc.kill(); },
    lines: id => { if (!id || id !== st.id) throw new Error('Dilimlenmiş dosya bulunamadı, yeniden dilimle.'); return gcode.split('\n'); },
    busy: () => st.busy
  };
};
