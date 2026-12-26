/* Talaş CNC servis çalışanı.
   Strateji: önce ağ (güncelleme hemen görünür), ağ yoksa önbellek (çevrimdışı çalışır).
   Büyük kütüphaneler (vendor/) önbellekten gelir, bu yüzden eski bilgisayarda hızlı açılır. */
const CACHE='talas-v1';
const PRE=["./", "index.html", "manifest.webmanifest", "css/styles.css", "js/canvas.js", "js/engine.js", "js/importers.js", "js/machine.js", "js/wheel.js", "js/evlog.js", "js/print.js", "js/main.js", "js/panels.js", "js/pcb.js", "js/probe.js", "js/state.js", "js/templates.js", "js/wizard.js", "vendor/clipper.js", "vendor/delaunator.min.js", "vendor/fonts.js", "vendor/hershey.js", "vendor/opentype.min.js", "vendor/three.min.js", "icons/icon-192-maskable.png", "icons/icon-192.png", "icons/icon-512-maskable.png", "icons/icon-512.png"];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(PRE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('message',e=>{if(e.data==='skip')self.skipWaiting();});
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.origin!==location.origin)return;
  const vendor=u.pathname.includes('/vendor/')||u.pathname.includes('/icons/');
  if(vendor){
    e.respondWith(caches.match(r).then(h=>h||fetch(r).then(n=>{const c=n.clone();caches.open(CACHE).then(x=>x.put(r,c));return n;})));
    return;
  }
  e.respondWith(
    fetch(r,{cache:'no-cache'}).then(n=>{const c=n.clone();caches.open(CACHE).then(x=>x.put(r,c));return n;})
      .catch(()=>caches.match(r,{ignoreSearch:true}).then(h=>h||caches.match('index.html')))
  );
});
