/* Kalıcı olay günlüğü (Bildirimler): hata, alarm, bağlantı kopması, yanıt yok, durdurma, iş bitti.
   Tarayıcıda (localStorage) saklanır; sayfa yenilense, tarayıcı kapansa da geri döndüğünde okunur. */
var EV_KEY='talas-ev',EV_SEEN='talas-ev-seen',EV_JOB='talas-job',EV_MAX=300;
function evAll(){try{return JSON.parse(localStorage.getItem(EV_KEY)||'[]')||[];}catch(e){return [];}}
function evSave(a){try{localStorage.setItem(EV_KEY,JSON.stringify(a.slice(-EV_MAX)));}catch(e){}}
function evSeen(){try{return +localStorage.getItem(EV_SEEN)||0;}catch(e){return 0;}}
function evCtx(){
  var c=[];
  if(M.state&&M.state!=='Bağlı değil')c.push('durum: '+String(M.state).split(':')[0]);
  if((M.running||M.jobRun)&&M.total>1)c.push('satır '+Math.max(0,M.idx-(M.pend?M.pend.length:0))+'/'+M.total);
  if(M.wpos)c.push('X'+(+M.wpos[0]).toFixed(2)+' Y'+(+M.wpos[1]).toFixed(2)+' Z'+(+M.wpos[2]).toFixed(2));
  return c.join(' · ');
}
var evLast={k:'',t:0};
function evLog(k,msg,ctx,when){
  msg=String(msg||'').replace(/\s+/g,' ').trim();if(!msg)return;
  var now=when||Date.now();
  if(!when&&evLast.k===k+msg&&now-evLast.t<3000)return;
  evLast={k:k+msg,t:now};
  var a=evAll();a.push({t:now,s:Date.now(),k:k,m:msg,c:ctx!=null?ctx:evCtx()});evSave(a);
  evBadge();
  if(k==='err')evNotify(msg);
  if(document.querySelector('.evdlg'))evOpen(true);
}
function evUnread(){var s=evSeen();return evAll().filter(function(e){return (e.s||e.t)>s&&(e.k==='err'||e.k==='warn');});}
function evBadge(){
  var u=evUnread(),er=u.filter(function(e){return e.k==='err';}).length;
  [].forEach.call(document.querySelectorAll('.evbell'),function(b){
    b.classList.toggle('alarm',er>0);
    var n=b.querySelector('b');if(n){n.textContent=u.length?u.length:'';n.hidden=!u.length;}
  });
}
function evNotify(msg){
  try{
    if(window.TalasApp&&window.TalasApp.notify){if(document.hidden||window.__bg)window.TalasApp.notify('Talaş: makine hatası',msg.slice(0,300));return;}
    if(!document.hidden||!window.Notification||Notification.permission!=='granted')return;
    var o={body:msg.slice(0,180),tag:'talas-err',requireInteraction:true};
    if(navigator.serviceWorker&&navigator.serviceWorker.ready)navigator.serviceWorker.ready.then(function(r){r.showNotification('Talaş: makine hatası',o);}).catch(function(){});
    else new Notification('Talaş: makine hatası',o);
  }catch(e){}
}
/* M.err her atandığında günlüğe de yazılır (GRBL hatası, ALARM, USB koptu, yanıt yok, duraklatma yanıtsız, durduruldu, Z probe/sihirbaz hataları) */
(function(){
  var cur=M.err;
  Object.defineProperty(M,'err',{configurable:true,enumerable:true,
    get:function(){return cur;},
    set:function(v){cur=v;if(v)evLog(/^Durduruldu/.test(v)?'warn':'err',v);}});
})();
/* iş sırasında düzenli anlık görüntü: sayfa/tarayıcı kapanırsa bir sonraki açılışta fark edilir */
function evJobActive(){return !M.pcJob&&!!(M.jobRun||(M.running&&M.total>20));}
setInterval(function(){
  try{
    if(evJobActive()){localStorage.setItem(EV_JOB,JSON.stringify({t:Date.now(),idx:Math.max(0,M.idx-(M.pend?M.pend.length:0)),total:M.total,state:M.state,ctx:evCtx(),conn:!!M.port}));}
    else if(localStorage.getItem(EV_JOB)){
      var j=JSON.parse(localStorage.getItem(EV_JOB));
      if(j&&M.idx>=M.total-1&&!M.err&&M.total>20)evLog('ok','İş tamamlandı ('+M.total+' satır gönderildi).');
      localStorage.removeItem(EV_JOB);
    }
  }catch(e){}
},1000);
document.addEventListener('visibilitychange',function(){
  if(document.hidden&&evJobActive())evLog('warn','Sayfa arka plana alındı (iş sürüyor). Tarayıcı arka planda yavaşlatır veya uyutursa gönderim durabilir.');
  else if(!document.hidden&&evJobActive())evLog('info','Sayfa öne geldi, iş sürüyor.');
});
window.addEventListener('beforeunload',function(){
  /* kullanıcı kapatırsa anlık görüntü kalır; bir sonraki açılışta "iş sırasında kapandı" olarak yazılır */
});
function evBoot(){
  try{
    var j=JSON.parse(localStorage.getItem(EV_JOB)||'null');
    if(j){
      localStorage.removeItem(EV_JOB);
      evLog('err','İş sırasında sayfa/tarayıcı kapandı veya yenilendi. Son bilinen: '+(j.total?'satır '+j.idx+'/'+j.total:'—')+(j.ctx?' · '+j.ctx:'')+'. Makine son aldığı komutlarla durmuş olabilir; mil dönüyor olabilir, makineyi kontrol et. Bağlantı yeniden kurulunca iş sıfırını doğrula.',j.ctx,j.t);
    }
  }catch(e){}
  evBadge();
  var u=evUnread();
  if(u.length&&u.some(function(e){return e.k==='err';}))setTimeout(function(){toast('Okunmamış '+u.length+' makine bildirimi var: üstteki zil simgesi.');},900);
}
var EV_ICO={err:'⛔',warn:'⚠️',ok:'✔️',info:'ℹ️'};
function evFmt(t){var d=new Date(t);return d.toLocaleDateString('tr-TR',{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});}
function evOpen(keep){
  var old=document.querySelector('.evdlg'),seenNow=!keep;
  var scroll=old?old.querySelector('.evlist').scrollTop:0,flt=old?old.dataset.f:'all',unreadFrom=old?+old.dataset.u:evSeen();
  if(old)old.remove();
  var all=evAll().slice().reverse(),d=document.createElement('div');d.className='evdlg';d.dataset.f=flt;d.dataset.u=unreadFrom;d.setAttribute('role','dialog');
  var list=all.filter(function(e){return flt==='all'||(flt==='err'&&(e.k==='err'||e.k==='warn'));});
  d.innerHTML='<div class="kbcard evcard"><h4>Bildirimler <small>(makine olayları, bu tarayıcıda saklanır)</small></h4>'+
    '<div class="seg two" style="margin:6px 0"><button data-evf="all" aria-pressed="'+(flt==='all')+'">Hepsi</button><button data-evf="err" aria-pressed="'+(flt==='err')+'">Hata ve uyarılar</button></div>'+
    '<div class="evlist">'+(list.length?list.map(function(e){return '<div class="evr '+e.k+((e.s||e.t)>unreadFrom&&(e.k==='err'||e.k==='warn')?' new':'')+'"><span class="evi">'+(EV_ICO[e.k]||'•')+'</span><div><div class="evm">'+esc(e.m)+'</div><div class="evt">'+evFmt(e.t)+(e.c?' · '+esc(e.c):'')+'</div></div></div>';}).join(''):'<div class="note keep">Henüz kayıt yok.</div>')+'</div>'+
    '<div class="actions" style="margin-top:10px"><button class="btn sm" data-evcopy>Kopyala</button>'+(M.bridge?'<button class="btn sm" data-evpc>PC günlüğü</button>':'')+'<button class="btn sm" data-evclr>Temizle</button>'+(window.Notification&&Notification.permission==='default'?'<button class="btn sm" data-evperm title="Sayfa arka plandayken hata olursa tarayıcı bildirimi gösterir">Tarayıcı bildirimi aç</button>':'')+'<button class="btn primary" data-evclose>Kapat</button></div>'+
    '<div class="note keep" style="margin-top:6px">Tarayıcı/PC kapalıysa ya da sayfa donduysa kayıt yazılamaz; bu durumda sayfa yeniden açıldığında "iş sırasında kapandı" kaydı eklenir. Bildirim göndermek için Talaş açık kalmalı.</div></div>';
  d.addEventListener('click',function(e){
    var t=e.target;
    if(t===d||t.closest('[data-evclose]')){d.remove();return;}
    var f=t.closest('[data-evf]');if(f){d.dataset.f=f.dataset.evf;evOpen(true);return;}
    if(t.closest('[data-evclr]')){if(confirm('Tüm bildirim kayıtları silinsin mi?')){evSave([]);evBadge();evOpen(true);}return;}
    if(t.closest('[data-evperm]')){try{Notification.requestPermission().then(function(){evOpen(true);});}catch(er){}return;}
    if(t.closest('[data-evpc]')){
      fetch('/api/log',{cache:'no-store'}).then(function(r){return r.json();}).then(function(j){
        var mine=evAll().map(function(e){return evFmt(e.t)+' ['+e.k+'] '+e.m+(e.c?' ('+e.c+')':'');}).join('\n');
        download('talas-gunluk.txt','--- PC KÖPRÜSÜ '+(j.version||'')+' ---\n'+j.lines.join('\n')+'\n\n--- TELEFON ---\n'+mine+'\n','text/plain');
      }).catch(function(){toast('PC günlüğü alınamadı.');});return;
    }
    if(t.closest('[data-evcopy]')){
      var tx=evAll().map(function(e){return evFmt(e.t)+' ['+e.k+'] '+e.m+(e.c?' ('+e.c+')':'');}).join('\n');
      if(window.TalasApp&&window.TalasApp.copy){window.TalasApp.copy(tx);toast('Kayıtlar kopyalandı.');return;}
      try{navigator.clipboard.writeText(tx).then(function(){toast('Kayıtlar kopyalandı.');},function(){toast('Kopyalanamadı.');});}catch(er){toast('Kopyalanamadı.');}
    }
  });
  document.body.appendChild(d);d.querySelector('.evlist').scrollTop=scroll;
  if(seenNow){try{localStorage.setItem(EV_SEEN,String(Date.now()));}catch(e){}evBadge();}
}
document.addEventListener('keydown',function(e){if(e.key==='Escape'){var d=document.querySelector('.evdlg');if(d)d.remove();}});
evBoot();
