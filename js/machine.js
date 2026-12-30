'use strict';

/* ---------- Makine (Web Serial, GRBL) ---------- */
var M={zOk:false,hb:false,hbAt:0,hbRx:0,port:null,writer:null,reader:null,buf:'',pend:[],pendTxt:[],ackWait:[],set:{},prb:null,busy:false,stopReq:false,hmWork:null,hmDone:0,running:false,paused:false,idx:0,total:0,log:[],state:'Bağlı değil',pos:'—',poll:null,err:null,wpos:null,wco:null,ov:null,fs:null};
function mlogCopy(){var tx=M.log.join('\n');function dl(){download('talas-konsol.txt',tx,'text/plain');}try{navigator.clipboard.writeText(tx).then(function(){toast('Konsol panoya kopyalandı.');},dl);}catch(e){dl();}}
function mlog(t){M.log.push(t);if(M.log.length>200)M.log.shift();var el=$('#mLog');if(el){el.textContent=M.log.slice(-60).join('\n');el.scrollTop=el.scrollHeight;}}
function drawMTool(){
  var g=document.getElementById('mtool');
  if(!M||!M.wpos||!M.port||V.page!=='mach'){if(g)g.remove();return;}
  if(!g){g=document.createElementNS(NS,'g');g.id='mtool';g.setAttribute('pointer-events','none');world.appendChild(g);}
  else if(g.parentNode!==world)world.appendChild(g);
  var x=M.wpos[0],y=M.wpos[1],r=10/V.z;
  g.innerHTML='<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="none" stroke="var(--danger)" stroke-width="2" vector-effect="non-scaling-stroke"/><path d="M'+(x-2*r)+' '+y+'H'+(x+2*r)+'M'+x+' '+(y-2*r)+'V'+(y+2*r)+'" stroke="var(--danger)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>';
}
function mPre(){
  var el=$('#mPre');
  var s=M.state||'',conn=!!M.port,al=/^Alarm/i.test(s),R=[];
  R.push([conn,'USB bağlantısı',conn?'bağlı':'Bağlan düğmesine bas (Chrome / Edge)']);
  R.push([conn&&!al&&!M.err,'Makine durumu',!conn?'bekleniyor':al?'ALARM: "Kilidi aç ($X)" veya Home yap':M.err?esc(M.err):esc(s)]);
  R.push([conn&&!!M.gotStatus,'GRBL yanıtı',!conn?'bekleniyor':M.gotStatus?'alınıyor':'yanıt yok: port ve baud (115200) kontrol et']);
  R.push([conn&&!!M.wpos,'İş koordinatı',M.wpos?'X '+M.wpos[0].toFixed(2)+'  Y '+M.wpos[1].toFixed(2)+'  Z '+M.wpos[2].toFixed(2):'durum bekleniyor']);
  if(V.mode==='pcb'&&PM){var o=!!PM.r.outline.length;R.push([o||!S.pcb.use.outline||S.pcb.rectOutline,'Kart kenarı',o?'bulundu':S.pcb.use.outline?(S.pcb.rectOutline?'bakır sınırı + 2 mm':'bulunamadı, kenar kesimi yapılmaz'):'kesim kapalı']);}
  var pn=conn&&/P/.test(M.pins||''),sv=M.set&&M.set['6']!=null?' ($6='+M.set['6']+')':'';
  var pt=!conn?'bekleniyor':pn?'<b>TEMAS VAR</b>'+sv:'açık'+sv;
  R.push([conn,'Prob girişi',pt+(!conn?'':pn?' · uç plakaya değmiyorsa kablo veya $6 (prob tersleme) ayarını kontrol et':' · ucu plakaya dokundurunca "TEMAS VAR" yazmalı')]);
  var pw=$('#pwPin');if(pw)pw.innerHTML='Prob girişi: '+pt;
  var pp=$('#pwPos');if(pp&&M.wpos)pp.textContent='Konum: X '+M.wpos[0].toFixed(2)+'  Y '+M.wpos[1].toFixed(2)+'  Z '+M.wpos[2].toFixed(2);
  if(!el)return;
  var all=R.every(function(r){return r[0];});
  el.innerHTML=R.map(function(r){return '<div class="chk" style="cursor:default"><b style="color:var(--'+(r[0]?'ok':'danger')+')">'+(r[0]?'✓':'✕')+'</b><span><b>'+r[1]+'</b> · '+r[2]+'</span></div>';}).join('')+(all?'<div class="note">Hazır. "Kazıma iş akışı" sekmesinden başlat; her adım onayla ilerler.</div>':'');
}
/* İki ayrı bağlantı: telefon↔PC (köprü) ve PC↔GRBL (Arduino) */
function linkState(){
  var tr={Idle:'hazır',Run:'çalışıyor',Hold:'beklemede',Jog:'hareket',Home:'home',Door:'kapak açık',Check:'kontrol modu',Sleep:'uyku',Alarm:'ALARM'};
  var w=(M.state||'').split(':')[0],st=[tr[w]||'bağlı',w==='Alarm'?'bad':'on'];
  var br=!!M.bridge,port=!!M.port,stale=br&&port&&M.hb&&Date.now()-M.hbAt>3500,pc,g;
  if(br)pc=!port?['bağlanıyor…','wait']:stale?['yanıt yok','bad']:['bağlı','on'];
  else pc=port?['kullanılmıyor','off']:['bağlı değil','off'];
  if(br&&(!port||stale))g=['bilinmiyor','off'];
  else if(!port)g=['bağlı değil','off'];
  else if(br&&(M.pcDown||(M.hb&&M.hbOpen===false)))g=['USB yok','bad'];
  else if(br&&M.hb?M.hbRx>3500:M.silent)g=['yanıt yok','bad'];
  else if(!M.gotStatus)g=['bekleniyor…','wait'];
  else g=st;
  return {pc:pc,grbl:g};
}
function linkPaint(){
  var l=linkState(),dot=function(c){return '<i class="led'+(c==='off'?'':' '+c)+'"></i>';};
  [].forEach.call(document.querySelectorAll('.mlinks'),function(el){
    /* PC kutusu düğme de: bağlıysa bağlantıyı yeniler, değilse bağlanır */
    var h='<span data-link="pc" role="button">'+dot(l.pc[1])+'PC köprüsü: <b>'+l.pc[0]+'</b><em>'+(M.bridge?'⟳':'▸')+'</em></span><span>'+dot(l.grbl[1])+'GRBL: <b>'+l.grbl[0]+'</b></span>';
    if(el._h!==h){el._h=h;el.innerHTML=h;}
  });
  var c=$('#mChip');if(!c)return;
  c.innerHTML='<em>'+dot(l.pc[1])+'PC</em><em>'+dot(l.grbl[1])+'GRBL</em>';
  c.className='mchip two'+(l.pc[1]==='bad'||l.grbl[1]==='bad'?' alarm':'');
  c.title='PC köprüsü: '+l.pc[0]+' · GRBL: '+l.grbl[0];
}
function linkTap(){
  if(M.bridge){mReconnect();return;}
  if(window.TalasApp&&window.TalasApp.connect){appBridge();return;}
  connOpen();
}
/* gösterge her saniye yeniden çizildiği için dokunma belgeden dinlenir */
document.addEventListener('pointerup',function(e){if(e.target.closest&&e.target.closest('[data-link="pc"]'))setTimeout(linkTap,0);});
function mChip(){
  if(typeof connRender==='function')connRender();
  var cb=$('#mConnBtn');if(cb)cb.textContent=M.port?'Bağlantı':'Bağlan';
  linkPaint();
}
function themeApply(th){document.documentElement.dataset.theme=th;try{localStorage.setItem('talas-theme',th);}catch(e){}render();renderPv();}
/* ---------- Makine klavye kısayolları (özelleştirilebilir, tarayıcıda saklanır) ---------- */
var KB_ACTS=[
  ['Hareket',[['jog:X:-1','X− (sola)'],['jog:X:1','X+ (sağa)'],['jog:Y:1','Y+ (ileri)'],['jog:Y:-1','Y− (geri)'],['jog:Z:1','Z+ (yukarı)'],['jog:Z:-1','Z− (aşağı)']]],
  ['Sıfır noktası',[['zeroxy','XY sıfırla'],['zeroz','Z sıfırla'],['zero','XYZ sıfırla'],['gozero','Sıfıra git'],['lift','Z yukarı (güvenli Z)'],['home','Home ($H)']]],
  ['Mil ve kilit',[['unlock','Kilidi aç ($X)'],['spindle:on','Mili aç'],['spindle:off','Mili kapat']]],
  ['İş',[['hold','Duraklat'],['resume','Devam'],['run','Kesimi başlat'],['stop','Durdur / acil durdur'],['tcresume','Bit değişti, devam et']]]
];
var KB_DEF={'jog:X:-1':'ArrowLeft','jog:X:1':'ArrowRight','jog:Y:1':'ArrowUp','jog:Y:-1':'ArrowDown','jog:Z:1':'PageUp','jog:Z:-1':'PageDown','unlock':'Space','zeroz':'Z','zeroxy':'X','hold':'P','resume':'R','lift':'U'};
function kbMap(){
  var m=Object.assign({},KB_DEF),o=null;
  try{o=JSON.parse(localStorage.getItem('talas-keys')||'null');}catch(e){}
  if(o)Object.keys(o).forEach(function(k){if(o[k])m[k]=o[k];else delete m[k];});
  return m;
}
function kbSave(m){
  var o={};
  KB_ACTS.forEach(function(g){g[1].forEach(function(a){var id=a[0];if((m[id]||'')!==(KB_DEF[id]||''))o[id]=m[id]||'';});});
  try{localStorage.setItem('talas-keys',JSON.stringify(o));}catch(e){}
}
function kbStr(e){
  var k=e.key;if(k==='Control'||k==='Shift'||k==='Alt'||k==='Meta'||k==='Dead')return '';
  if(k===' ')k='Space';else if(k.length===1)k=k.toUpperCase();
  return (e.ctrlKey||e.metaKey?'Ctrl+':'')+(e.altKey?'Alt+':'')+(e.shiftKey?'Shift+':'')+k;
}
var KB_NAMES={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',PageUp:'Page Up',PageDown:'Page Down'};
function kbLabel(k){return k?k.split('+').map(function(x){return KB_NAMES[x]||x;}).join('+'):'—';}
/* Makine sayfasında kısayol tuşu: true dönerse olay tüketildi */
function kbHandle(e){
  if(V.page!=='mach'||PW.dlg||document.querySelector('.kbdlg'))return false;
  var ks=kbStr(e);if(!ks)return false;
  var m=kbMap(),a=null;
  Object.keys(m).some(function(id){if(m[id]===ks){a=id;return true;}return false;});
  if(!a)return false;
  e.preventDefault();
  if(e.repeat)return true;
  var i=a.indexOf(':'),nm=i<0?a:a.slice(0,i),arg=i<0?'':a.slice(i+1);
  var lab='';KB_ACTS.forEach(function(g){g[1].forEach(function(x){if(x[0]===a)lab=x[1];});});
  if((M.running||M.jobRun)&&['hold','resume','stop'].indexOf(a)<0){toast('İş sürerken "'+lab+'" kısayolu kapalı. Sadece Duraklat, Devam, Durdur çalışır.');return true;}
  if(!M.port){toast('Önce makineye bağlan.');return true;}
  var own=['zero','zeroxy','zeroz','hold','resume','stop','run','tcresume'].indexOf(a)>=0;
  if(!own){
    var st=nm==='jog'?(parseFloat(($('#jstep')||{}).value)||M.jogStep||10)+' '+(U()===1?'mm':'inç'):'';
    toast(lab+(st?' · '+st:'')+(nm==='unlock'?' · $X gönderildi':nm==='spindle'||nm==='lift'||nm==='gozero'||nm==='home'?' · gönderildi':''));
  }
  machAction(nm,arg);
  return true;
}
function kbDecorate(root){
  var m=kbMap();
  root.querySelectorAll('[data-act]').forEach(function(b){var k=m[b.dataset.act];if(k)b.title='Kısayol: '+kbLabel(k);});
}
function kbOpen(){
  var old=document.querySelector('.kbdlg');if(old)old.remove();
  var d=document.createElement('div');d.className='kbdlg';d.setAttribute('role','dialog');
  var cap=null;
  function draw(){
    var m=kbMap();
    d.innerHTML='<div class="kbcard"><h4>Klavye kısayolları</h4><div class="note keep">Makine sayfasında (Kazı / Kes) geçerli. Değiştirmek için tuş kutusuna bas, sonra yeni tuşa. Aynı tuş başka işe atanmışsa oradan alınır.</div>'+
      KB_ACTS.map(function(g){return '<div class="kbg"><b>'+g[0]+'</b>'+g[1].map(function(a){var id=a[0];return '<div class="kbr"><span>'+a[1]+'</span><button class="btn sm kbk'+(cap===id?' cap':'')+'" data-kb="'+id+'">'+(cap===id?'Tuşa bas…':kbLabel(m[id]))+'</button><button class="btn sm" data-kbx="'+id+'" title="Temizle">✕</button></div>';}).join('')+'</div>';}).join('')+
      '<div class="kbg"><b>Çizim sayfası (sabit)</b><div class="note keep">V Seç · R Dikdörtgen · E Daire · P Çokgen · T Metin · L Çizgi · X Buda · N Düğüm · H Kaydır · M Ölç · Ctrl+Z Geri al · Ctrl+Y İleri al · Ctrl+O Proje aç · ok tuşları seçili şekli 1 mm kaydırır (Shift: ızgara adımı)</div></div>'+
      '<div class="actions" style="margin-top:10px"><button class="btn sm" data-kbreset>Varsayılana dön</button><button class="btn primary" data-kbclose>Kapat</button></div></div>';
  }
  function close(){document.removeEventListener('keydown',kd,true);d.remove();}
  function setKey(id,key){
    var m=kbMap();
    if(key)Object.keys(m).forEach(function(o){if(o!==id&&m[o]===key)delete m[o];});
    if(key)m[id]=key;else delete m[id];
    kbSave(m);
  }
  function kd(e){
    if(!cap){if(e.key==='Escape'){e.preventDefault();close();}return;}
    e.preventDefault();e.stopPropagation();
    if(e.key==='Escape'){cap=null;draw();return;}
    var ks=kbStr(e);if(!ks)return;
    setKey(cap,ks);cap=null;draw();
  }
  d.addEventListener('click',function(e){
    var t=e.target;
    if(t===d||t.closest('[data-kbclose]')){close();return;}
    var b=t.closest('[data-kb]');if(b){cap=b.dataset.kb;draw();return;}
    var x=t.closest('[data-kbx]');if(x){setKey(x.dataset.kbx,'');cap=null;draw();return;}
    if(t.closest('[data-kbreset]')){try{localStorage.removeItem('talas-keys');}catch(er){}cap=null;draw();}
  });
  document.addEventListener('keydown',kd,true);
  draw();document.body.appendChild(d);
}
function menuAction(arg){
  if(arg==='conn')pcbGoTab('mach','mach');
  else if(arg==='flow')pcbGoTab('mach','gcode');
  else if(arg==='probe')pcbGoTab('mach','probe');
  else if(arg==='cal')pcbGoTab('cam',V.mode==='pcb'?'pmach':'mset');
  else if(arg==='theme'){var cur=document.documentElement.dataset.theme||(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');themeApply(cur==='dark'?'light':'dark');}
  else if(arg==='keys')kbOpen();
  else if(arg==='about')pcbAsk('Talaş hakkında','Çizim ve PCB (Gerber) işlerini hazırlayıp GRBL tabanlı CNC makineye gönderen araç. Proje ve ayarlar bu tarayıcıda saklanır; ayarları Ayarlar → Uygulama sekmesinden yedekleyebilirsin.','Kapat');
}
/* G10 L20 sonrası: GRBL yeni WCO'yu geç bildirir; ekran hemen doğru görünsün diye yerelde de güncelle */
function wcoApply(v){
  if(!M.mpos)return;
  if(!M.wco)M.wco=[0,0,0];
  [0,1,2].forEach(function(i){if(v[i]!=null&&isFinite(v[i]))M.wco[i]=M.mpos[i]-v[i];});
  M.wpos=[M.mpos[0]-M.wco[0],M.mpos[1]-M.wco[1],M.mpos[2]-M.wco[2]];
  mRefresh();
}
function mHud(){
  var h=$('#mHud');if(!h)return;
  if(!M.port||!M.wpos){h.hidden=true;return;}
  var al=/^Alarm/i.test(M.state||'');
  h.hidden=false;h.classList.toggle('alarm',al||!!M.silent);
  var w=M.wpos,k=M.silent?'YANIT YOK':al?'ALARM':(M.state||'').split(':')[0];
  var html='<div class="mh-r"><span>X</span><b>'+w[0].toFixed(2)+'</b></div><div class="mh-r"><span>Y</span><b>'+w[1].toFixed(2)+'</b></div><div class="mh-r"><span>Z</span><b>'+w[2].toFixed(2)+'</b></div><div class="mh-s">'+esc(k||'Bağlı')+' · iş koordinatı (mm)</div>'+(al?'<button class="btn sm primary" data-act="unlock">Kilidi aç ($X)</button>':'');
  if(h._h!==html){h._h=html;h.innerHTML=html;}
}
function mRefresh(){
  mChip();mPre();mHud();if(typeof wheelRefresh==='function')wheelRefresh();if(typeof prtRefresh==='function')prtRefresh();
  var st=$('#mState');if(st)st.textContent=M.state;
  var ovT=$('#mOv');if(ovT)ovT.textContent=M.ov?('İlerleme %'+M.ov.f+'  ·  Hızlı %'+M.ov.r+'  ·  Mil %'+M.ov.s):'Override bilgisi henüz gelmedi (iş sırasında görünür).';
  var wpT=$('#mWpos');if(wpT)wpT.textContent=M.wpos?('İş koordinatı  X '+M.wpos[0].toFixed(2)+'  Y '+M.wpos[1].toFixed(2)+'  Z '+M.wpos[2].toFixed(2)):'';
  drawMTool();
  var p=$('#mPos');if(p)p.textContent=M.pos;
  var c=$('#bConn');if(c){c.textContent=M.port?'Bağlantıyı kes':'Bağlan';c.dataset.act=M.port?'disconnect':'connect';}
  var el=$('#mLog');if(el)el.textContent=M.log.slice(-60).join('\n');
  mProg();
}
function mProg(){
  moveJobTip();
  var bar=$('#mBar'),pg=$('#mProg');if(!bar)return;
  var f=M.total?M.idx/M.total:0;bar.style.width=(f*100)+'%';
  pg.textContent=M.tc?('Bit değiştirme bekleniyor. Z0\'ı yeniden ayarla, sonra "Bit değişti, devam et".'):M.running?('Gönderiliyor: '+M.idx+' / '+M.total+' satır'+(M.paused?' (duraklatıldı)':'')):(M.err?M.err:(M.port?'Hazır.':'Hazır değil.'));
}
async function mWriteBytes(arr){
  if(!M.writer)throw new Error('Bağlı değil');
  await M.writer.write(new Uint8Array(arr));
}
async function mWrite(s){
  if(!M.writer)throw new Error('Bağlı değil');
  await M.writer.write(new TextEncoder().encode(s));
}
var GERR={1:'G-code harfi eksik veya geçersiz.',2:'Sayı değeri okunamadı.',3:'$ komutu tanınmıyor.',4:'Negatif değer geçersiz.',5:'Home (referans) devre dışı. $22=1 yap.',6:'Adım süresi çok kısa (min 3 µs).',7:'EEPROM okunamadı.',8:'Bu komut sadece boşta çalışır. İş bitince veya Duraklat sonrası dene.',9:'Kilitli (alarm). Kilidi aç ($X) veya home yap.',10:'Soft limit için home gerekir.',11:'Satır çok uzun.',14:'Satır çok uzun (kayıt).',15:'Jog hedefi makine sınırını aşıyor.',16:'Jog komutu geçersiz.',17:'Lazer modu PWM gerektirir.',20:'Desteklenmeyen G-code komutu.',21:'Aynı grupta çakışan G-code komutları.',22:'İlerleme hızı (F) tanımlı değil.',23:'Komut tam sayı değer bekliyor.',24:'Aynı eksen kelimesini kullanan iki komut.',25:'Aynı G-code kelimesi tekrarlanmış.',26:'Eksen kelimesi eksik.',27:'Satır numarası geçersiz.',28:'Gerekli değer (P/L/F) eksik.',29:'G59.x desteklenmiyor.',30:'G53 sadece G0/G1 ile kullanılır.',31:'Eksen kelimesi bu modda kullanılamaz.',32:'G2/G3 yay için en az bir eksen kelimesi gerekir.',33:'Hedef geçersiz.',34:'Yay yarıçapı hatalı.',35:'G2/G3 yay için I/J/K eksik.',36:'Kullanılmayan kelime var.',37:'Takım boyu ofseti desteklenmiyor.',38:'Takım numarası çok büyük.'},
GALM={1:'Sert limit anahtarı tetiklendi. Konum kaybolmuş olabilir, home yap.',2:'Hareket makine sınırının dışına çıkıyor (soft limit).',3:'Hareket sırasında reset yapıldı. Konum kaybolmuş olabilir, yeniden sıfırla.',4:'Prob alarmı: prob başlangıçta zaten temas halinde.',5:'Prob alarmı: hareket sınırında temas bulunamadı.',6:'Home başarısız: reset oldu.',7:'Home başarısız: kapı açık.',8:'Home başarısız: limit anahtarı kaybı.',9:'Home başarısız: limit anahtarı bulunamadı.'};
function bridgeMsg(l){
  if(l.indexOf('[TALAS:HB:')===0){try{var h=JSON.parse(l.slice(10,-1));M.hb=true;M.hbAt=Date.now();M.hbRx=+h.rx||0;M.hbOpen=h.open;}catch(e){}return;}
  if(l.indexOf('[TALAS:JOB:')===0){try{pcStatus(JSON.parse(l.slice(11,-1)));}catch(e){}return;}
  if(l==='[TALAS:SERIAL:down]'){
    M.zOk=false;
    var was=M.running||M.jobRun;M.pcDown=true;M.running=false;M.paused=false;M.pend=[];M.pendTxt=[];M.ackWait.splice(0).forEach(function(f){f();});
    M.err='PC\'deki USB bağlantısı koptu'+(was?' (iş sırasında! gönderim durdu)':'')+'. Kablo, Windows güç yönetimi veya Arduino beslemesini kontrol et. Köprü yeniden bağlanmayı dener; Arduino bağlanınca resetlenir, iş sıfırını doğrula.';
    mlog('! PC USB koptu');toast('PC\'deki USB bağlantısı koptu!');if(was)mBeep();mRefresh();mProg();
  }else if(l==='[TALAS:SERIAL:up]'){
    if(M.pcDown){M.pcDown=false;M.gotStatus=false;M.set={};toast('PC USB bağlantısı yeniden kuruldu. Arduino resetlenmiş olabilir: sıfır noktasını kontrol et.');evLog('warn','PC USB bağlantısı yeniden kuruldu (Arduino resetlenmiş olabilir, iş sıfırını doğrula).');}
  }
}
function onLine(l){
  if(typeof wheelAck==='function')wheelAck(l.trim());
  l=l.trim();if(!l)return;
  if(l.indexOf('[TALAS:HB:')===0){bridgeMsg(l);return;}
  M.lastRx=Date.now();if(M.silent&&!M.hb)mSilentEnd();
  if(l.indexOf('[TALAS:')===0){bridgeMsg(l);return;}
  if(l[0]==='<'){
    var m=/^<([A-Za-z]+)/.exec(l);if(m)M.state=m[1];
    var q=/(MPos|WPos):\s*(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/.exec(l),wc=/WCO:\s*(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/.exec(l),ov=/Ov:\s*(\d+),(\d+),(\d+)/.exec(l),fs=/FS:\s*(\d+),(\d+)/.exec(l);
    if(wc)M.wco=[+wc[1],+wc[2],+wc[3]];
    var pnm=/Pn:([A-Z]+)/.exec(l);M.pins=pnm?pnm[1]:'';
    if(!M.gotStatus){M.gotStatus=true;if(!M.running&&!Object.keys(M.set||{}).length)setTimeout(function(){if(M.port&&!M.running&&!M.busy)runLines(['$$']).then(afterProbeUI);},400);}
    if(ov)M.ov={f:+ov[1],r:+ov[2],s:+ov[3]};
    if(fs)M.fs={f:+fs[1],s:+fs[2]};
    else{var f2=/F:\s*(\d+)/.exec(l);if(f2)M.fs={f:+f2[1],s:M.fs?M.fs.s:0};}
    if(q){
      M.pos=q[1]+'  X '+q[2]+'  Y '+q[3]+'  Z '+q[4];
      var v=[+q[2],+q[3],+q[4]];
      if(q[1]==='MPos'){M.wpos=M.wco?[v[0]-M.wco[0],v[1]-M.wco[1],v[2]-M.wco[2]]:null;M.mpos=v;}else{M.wpos=v;}
    }
    mRefresh();return;
  }
  var pm=/^\[PRB:([-+\d.,\s]+):\s*(\d)/i.exec(l);
  if(pm){var pq=pm[1].split(',').map(parseFloat);M.prb={x:pq[0],y:pq[1],z:pq[2],ok:pm[2]==='1'};}
  var sm=/^\$(\d+)=(-?[\d.]+)/.exec(l);
  if(sm)M.set[sm[1]]=sm[2];
  mlog('< '+l);
  if(l==='ok'||l.indexOf('error')===0){
    M.pend.shift();var ptx=M.pendTxt.shift();
    if(l!=='ok'){if(ptx)mlog('# reddedilen komut: '+ptx);var en=+(/error:(\d+)/.exec(l)||[])[1];M.err='GRBL hatası: '+l+(GERR[en]?' — '+GERR[en]:'')+(ptx?' · reddedilen komut: «'+ptx+'»':(M.idx?' (satır '+M.idx+')':''));M.running=false;}
    var w=M.ackWait.splice(0);w.forEach(function(f){f();});
  }else if(l.indexOf('ALARM')===0){var an=+(/ALARM:(\d+)/.exec(l)||[])[1];M.alarmN=an;M.err=l+(GALM[an]?' — '+GALM[an]:'')+' Kilidi açmak için "Kilidi aç ($X)" kullan'+(an===1||an===3||an>=6?', sonra "Home ($H)" veya sıfırı yeniden ayarla.':'.');M.running=false;M.zOk=false;M.pend=[];M.pendTxt=[];M.ackWait.splice(0).forEach(function(f){f();});}
  else if(/^Grbl/i.test(l)){M.zOk=false;M.pend=[];M.pendTxt=[];M.state='Hazır';}
  mProg();
}
function mSilentEnd(){M.silent=false;if(/yanıt ver/.test(M.err||''))M.err=null;toast('Yanıt yeniden geliyor.');evLog('info','Yanıt yeniden geliyor.');mRefresh();}
function mSilentStart(msg,short){
  M.silent=true;var jb=M.running||M.jobRun;M.err=msg;mlog('! '+short);toast(short);if(jb)mBeep();mRefresh();mProg();
}
/* 400 ms'de bir: '?' gönder, sessizliğin nerede olduğunu ayır (telefon-PC WiFi mi, PC-Arduino mu) */
function mWatch(){
  var now=Date.now();
  if(M.writer)mWrite('?').catch(function(){});
  /* telefon uygulamayı uyuttuysa (zamanlayıcı gecikmesi) bunu kopma sayma */
  if(now-(M.tick||now)>2000){M.lastRx=now;if(M.hb)M.hbAt=now;}
  M.tick=now;
  linkPaint();
  if(!M.gotStatus&&!M.hb)return;
  var homing=M.pendTxt&&/^\$H/i.test(M.pendTxt[0]||'');
  if(M.bridge&&M.hb){
    var link=now-M.hbAt;
    if(link>8000){mLost('PC\'den 8 sn veri gelmedi (WiFi)');return;}
    var bad=link>3500?'wifi':(M.hbRx>3500&&!homing?'grbl':'');
    if(bad&&!M.silent){
      if(bad==='wifi')mSilentStart('Telefon ile PC arasında yanıt yok (WiFi zayıf veya telefon güç tasarrufu). PC\'deki iş sürer.','PC\'den yanıt yok (WiFi)');
      else mSilentStart('GRBL yanıt vermiyor: sorun PC ile Arduino arasında (USB kablo, motor/mil paraziti, besleme). WiFi bağlantısı sağlam.','GRBL yanıt vermiyor (USB tarafı)');
    }else if(!bad&&M.silent)mSilentEnd();
    return;
  }
  if(!M.silent&&!homing&&now-M.lastRx>3000){
    var jb=M.running||M.jobRun;
    mSilentStart('GRBL 3 sn\'dir yanıt vermiyor'+(jb?' (iş sırasında!)':'')+'. Donmuş olabilir: USB kablosu, besleme, motor/mil parazitini kontrol et. Duraklat çalışmaz; Durdur (reset) GRBL\'yi yeniden başlatır.','GRBL yanıt vermiyor!');
  }
}
/* Köprü bağlantısını kapatıp yeniden kurar. PC'deki işe dokunmaz. */
async function mReconnect(){
  if(M.port&&!M.bridge){toast('USB bağlantısında önce bağlantıyı kes.');return;}
  if(M.port){
    var old=M.port;M.closing=true;clearInterval(M.poll);
    try{if(M.writer)M.writer.releaseLock();}catch(e){}
    M.port=null;M.writer=null;M.running=false;M.pend=[];M.pendTxt=[];M.ackWait.splice(0).forEach(function(f){f();});
    if(M.pcJob){M.pcJob=false;pcFin();}
    try{old.close();}catch(e){}
    M.closing=false;
  }
  M.manualOff=false;M.silent=false;M.err=null;toast('Bağlantı yenileniyor…');
  await mConnect(M.bridge?'bridge':false);
}
async function readLoop(){
  var dec=new TextDecoder(),mine=M.port;
  try{
    while(M.port===mine&&mine.readable){
      M.reader=mine.readable.getReader();
      try{
        for(;;){
          var r=await M.reader.read();if(r.done||M.port!==mine)break;
          M.buf+=dec.decode(r.value,{stream:true});
          var ix;while((ix=M.buf.search(/\r?\n/))>=0){var line=M.buf.slice(0,ix);M.buf=M.buf.slice(ix).replace(/^\r?\n/,'');onLine(line);}
        }
      }finally{try{M.reader.releaseLock();}catch(e){}}
      break;
    }
  }catch(e){mlog('! okuma hatası: '+e.message);if(M.port===mine&&!M.closing){mLost('okuma hatası: '+e.message);return;}}
  if(M.port===mine&&!M.closing)mLost('port kapandı');
}
var WLOCK=null;
async function wakeOn(){try{if(navigator.wakeLock&&!WLOCK){WLOCK=await navigator.wakeLock.request('screen');WLOCK.addEventListener('release',function(){WLOCK=null;});}}catch(e){}}
function wakeOff(){try{if(WLOCK)WLOCK.release();}catch(e){}WLOCK=null;}
function mBeep(){try{var c=new (window.AudioContext||window.webkitAudioContext)(),i;for(i=0;i<4;i++){var o=c.createOscillator(),g=c.createGain();o.frequency.value=880;g.gain.value=0.25;o.connect(g);g.connect(c.destination);o.start(c.currentTime+i*0.4);o.stop(c.currentTime+i*0.4+0.22);}}catch(e){}}
function mLost(why){
  if(!M.port||M.lost||M.closing)return;M.lost=true;
  var was=M.running||M.jobRun,acked=Math.max(0,M.idx-M.pend.length),tot=M.total,pcj=M.pcJob;
  M.running=false;clearInterval(M.poll);wakeOff();if(pcj){M.pcJob=false;pcFin();}
  M.err=(M.bridge?'PC KÖPRÜSÜYLE BAĞLANTI KOPTU (':'USB BAĞLANTISI KOPTU (')+why+').'+(M.bridge?' Telefon otomatik yeniden bağlanır. PC kapandı/uyudu mu, WiFi var mı? ':'')+(pcj?' İş PC tarafından gönderiliyordu, PC\'de sürüyor olabilir; yeniden bağlanınca durumu burada görünür. ':was?' Gönderim '+acked+'. satırda ('+tot+' satırın) durdu. Makine aldığı son komutları bitirip durmuş olabilir. Mil dönüyor olabilir, makineyi ve acil durdurmayı kontrol et. ':' ')+''+(M.bridge?'':'Kabloyu tak ve Bağlan\'a bas. ')+'Arduino bağlanınca resetlenir, o yüzden iş sıfırını yeniden ayarla.';
  try{if(M.writer)M.writer.releaseLock();}catch(_){}
  try{M.port.close();}catch(_){}
  M.port=null;M.writer=null;M.state='Bağlı değil';M.pend=[];M.pendTxt=[];
  mlog('! USB bağlantısı koptu: '+why+(was?' (gönderilen satır '+acked+'/'+tot+')':''));mBeep();toast('USB bağlantısı koptu!');mRefresh();mProg();
}
if(navigator.serial&&navigator.serial.addEventListener)navigator.serial.addEventListener('disconnect',function(e){if(M.port&&(e.target===M.port||e.port===M.port))mLost('cihaz çıkarıldı');});
document.addEventListener('visibilitychange',function(){if(!document.hidden&&M.running)wakeOn();});
function mReady(){
  if(!M.port)return 'Makine bağlantısı yok. Makine sayfasından bağlan.';
  if(!M.gotStatus)return 'GRBL yanıt vermiyor. Doğru portu ve baud hızını (115200) seçtiğinden emin ol.';
  var s=M.state||'';
  if(/^Alarm/i.test(s))return 'Makine ALARM durumunda. "Kilidi aç ($X)" veya Home yap, sonra devam et.';
  if(/^(Hold|Door|Check|Sleep)/i.test(s))return 'Makine "'+s+'" durumunda. Önce Idle durumuna getir (Sürdür veya Reset).';
  return '';
}
/* ---------- WiFi (ESP3D veri WebSocket'i) taşıması: Web Serial ile aynı arayüz ---------- */
function espPort(host,wsPort,wsPath){
  var ws,ctrl,enc=new TextEncoder(),dec=new TextDecoder(),url='ws://'+host+':'+wsPort+(wsPath||'/');
  var readable=new ReadableStream({start:function(c){ctrl=c;},cancel:function(){try{ws.close();}catch(e){}}});
  var writable=new WritableStream({write:function(chunk){
    if(!ws||ws.readyState!==1)throw new Error('ESP bağlantısı yok');
    if(typeof chunk==='string')ws.send(chunk);else{var hi=false,q;for(q=0;q<chunk.length;q++)if(chunk[q]>=0x80){hi=true;break;}if(hi)ws.send(chunk);else ws.send(dec.decode(chunk));}
  }});
  return {
    isWifi:true,readable:readable,writable:writable,
    open:function(){return new Promise(function(res,rej){
      var done=false,t=setTimeout(function(){if(!done){done=true;try{ws.close();}catch(e){}rej(new Error((wsPath?'PC köprüsü':'ESP')+' yanıt vermedi ('+url+')'));}},6000);
      try{ws=new WebSocket(url,'arduino');}catch(e){clearTimeout(t);rej(e);return;}
      ws.onopen=function(){if(!done){done=true;clearTimeout(t);res();}};
      ws.onerror=function(){if(!done){done=true;clearTimeout(t);rej(new Error(wsPath?'PC köprüsüne bağlanılamadı ('+url+'). PC açık mı, köprü programı çalışıyor mu, telefon aynı WiFi\'de mi?':'ESP\'ye bağlanılamadı ('+url+'). Sayfa http:// ile ESP\'den açılmış olmalı.'));}};
      ws.onmessage=function(e){try{ctrl.enqueue(typeof e.data==='string'?enc.encode(e.data):new Uint8Array(e.data));}catch(_){}};
      ws.onclose=function(){try{ctrl.close();}catch(_){}};
    });},
    close:function(){try{ws.close();}catch(e){}return Promise.resolve();}
  };
}
function espHost(){
  var o={};try{o=JSON.parse(localStorage.getItem('talas-esp')||'{}');}catch(e){}
  if(!o.host&&/^https?:$/.test(location.protocol)&&location.protocol==='http:'&&location.hostname&&location.hostname!=='localhost')o.host=location.hostname;
  return {host:o.host||'',port:o.port||8282};
}
async function mConnect(wifi,quiet){
  if(M.connecting)return;M.connecting=true;if(wifi==='bridge')M.manualOff=false;
  try{
    var baud=+($('#baud')?$('#baud').value:115200);
    if(wifi==='bridge'&&M.bridge){M.port=espPort(location.hostname,+location.port||80,'/ws/'+M.bridge.dev);}
    else if(wifi){
      var eh=($('#espHost')?$('#espHost').value.trim():'')||espHost().host,ep=+($('#espPort')?$('#espPort').value:0)||espHost().port;
      if(!eh){toast('ESP adresini (IP) yaz.');return;}
      try{localStorage.setItem('talas-esp',JSON.stringify({host:eh,port:ep}));}catch(_){}
      M.port=espPort(eh,ep);
    }else M.port=await navigator.serial.requestPort();
    M.lost=false;M.closing=false;M.gotStatus=false;
    await M.port.open({baudRate:baud});
    M.writer=M.port.writable.getWriter();M.err=null;M.state='Bağlandı';mlog(M.port.isWifi?'# WiFi ile bağlandı':'# bağlandı ('+baud+' baud)');evLog('info',M.port.isWifi?'WiFi ile bağlandı.':'USB ile bağlandı ('+baud+' baud).');
    readLoop();
    setTimeout(function(){if(M.port&&!M.gotStatus){mlog('# GRBL yanıt vermedi');toast('GRBL yanıt vermiyor. Doğru portu ve baud hızını (115200) seçtiğinden emin ol.');mRefresh();}},3500);
    M.lastRx=Date.now();M.silent=false;M.hb=false;M.tick=0;
    clearInterval(M.poll);M.poll=setInterval(mWatch,400);
    setTimeout(function(){mWrite('\n').catch(function(){});},1200);
    mRefresh();
  }catch(e){
    M.port=null;M.writer=null;
    if(!quiet)toast(/denied|permission|policy|SecurityError/i.test(e.message+e.name)?'Bu çerçeve seri port erişimine izin vermiyor. Sayfayı indirip doğrudan Chrome\'da aç.':'Bağlanılamadı: '+e.message);
    mRefresh();
  }finally{M.connecting=false;}
}
/* ---- PC köprüsü: Talaş köprüden (http://PC-IP:8080/cnc/) açıldıysa otomatik bağlan, kopunca yeniden dene ---- */
async function bridgeInit(){
  if(location.protocol!=='http:')return;
  try{
    var j=await (await fetch('/api/info',{cache:'no-store'})).json();
    if(!j||!j.bridge)return;
    var q=new URLSearchParams(location.search).get('dev'),seg=(location.pathname.split('/')[1]||''),dev=q&&j.devices[q]?q:(j.devices[seg]?seg:'cnc');
    if(!j.devices[dev])dev=Object.keys(j.devices)[0];
    M.bridge={dev:dev,name:j.devices[dev].name,host:j.host,probeJob:!!j.probeJob,version:j.version};
    document.documentElement.dataset.wl='1';if(V.page==='mach')setPage('draw');
    if(typeof renderPanel==='function')renderPanel();mRefresh();
    mConnect('bridge',true);
    setInterval(function(){if(M.bridge&&!M.port&&!M.manualOff&&!M.connecting)mConnect('bridge',true);},3000);
    document.addEventListener('visibilitychange',function(){if(!document.hidden&&M.bridge&&!M.port&&!M.manualOff&&!M.connecting)mConnect('bridge',true);});
  }catch(e){
    /* APK'da PC'siz açıldıysa: eve gelip PC'ye ulaşılınca bağlan */
    if(window.TalasApp&&location.pathname.indexOf('/cnc/')===0)setTimeout(bridgeInit,5000);
  }
}
/* APK: ana ekrana dönmeden köprüye bağlan */
function appBridge(){
  var app=window.TalasApp,a=window.prompt('PC köprü adresi (PC\'deki köprü penceresinde yazar)',app.addr()||'192.168.1.50:8080');
  if(a&&a.trim())app.connect(a.trim(),'cnc');
}
async function mDisconnect(){
  M.manualOff=true;M.closing=true;wakeOff();M.running=false;clearInterval(M.poll);
  try{if(M.reader)await M.reader.cancel();}catch(_){}
  try{if(M.writer){M.writer.releaseLock();}}catch(_){}
  try{await M.port.close();}catch(_){}
  M.port=null;M.writer=null;M.closing=false;M.state='Bağlı değil';M.pos='—';M.wpos=null;M.wco=null;M.ov=null;M.pend=[];M.pendTxt=[];mlog('# bağlantı kesildi');evLog('info','Bağlantı elle kapatıldı.');mRefresh();
}
function waitAck(){return new Promise(function(res){M.ackWait.push(res);setTimeout(res,4000);});}
function cleanGc(raw){
  var lines=[],src=[];
  raw.forEach(function(l,i0){var c0=l.replace(/\(.*?\)/g,'').replace(/;.*$/,'').trim();if(c0){lines.push(c0);src.push(i0);}});
  return {lines:lines,src:src};
}
/* ---- PC tarafı gönderim (köprü): uzun işleri PC GRBL'ye besler; telefon uyusa/WiFi gitse de sürer ---- */
function pcFin(){var r=M.pcRes;M.pcRes=null;if(r)r();}
async function runPc(raw,lines,src){
  M.pcType='';M.running=true;M.paused=false;M.idx=0;M.total=lines.length;M.err=null;M.pend=[];M.pendTxt=[];M.pcJob=true;M.pcId=null;M.pcLines=lines;M.pcSrc=src;mProg();
  try{
    var r=await fetch('/api/job/'+M.bridge.dev,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({raw:raw})});
    var j=await r.json();
    if(!r.ok)throw new Error(j.err||'PC işi kabul etmedi');
    M.pcId=j.id;
  }catch(e){M.running=false;M.pcJob=false;M.err='İş PC\'ye gönderilemedi: '+e.message;mProg();return;}
  mlog('# iş PC\'ye yüklendi ('+lines.length+' satır); PC gönderiyor');
  if(M.pcJob)await new Promise(function(res){M.pcRes=res;});
}
function pcStatus(j){
  var term=j.st!=='run',mine=M.pcJob;
  if(mine&&M.pcId&&j.id!==M.pcId)return;
  if(!mine){
    if(term){
      if(localStorage.getItem('talas-jobseen')===j.id)return;
      if(j.type==='hm'&&j.st==='done'&&typeof hmRecover==='function'){hmRecover(j.id);return;}
      try{localStorage.setItem('talas-jobseen',j.id);}catch(e){}
      var when=j.t1||Date.now();
      if(j.st==='done'){evLog('ok','İş PC\'de tamamlandı ('+j.total+' satır).',null,when);toast('PC\'deki iş tamamlandı.');}
      else if(j.st==='tc'){evLog('warn','İş bit değiştirme için bekliyor (satır '+j.sent+'/'+j.total+'). Bitleri değiştir, Z\'yi yeniden sıfırla.',null,when);toast('İş bit değiştirme bekliyor.');}
      else{M.err='PC\'deki iş durdu: '+(j.msg||j.st);toast('PC\'deki iş durdu!');}
      return;
    }
    /* telefon sonradan bağlandı: süren işe katıl */
    M.pcJob=true;M.pcId=j.id;M.pcType=j.type||'';M.jobRun=true;M.running=true;M.total=j.total;M.t0=j.t0||Date.now();M.err=null;M.tc=null;
    evLog('info','Telefon yeniden bağlandı: iş PC\'de sürüyor ('+j.acked+'/'+j.total+').');
    fetch('/api/job/'+M.bridge.dev,{cache:'no-store'}).then(function(r){return r.json();}).then(function(d){
      if(d&&d.raw){var c=cleanGc(d.raw);M.raw=d.raw;M.src=c.src;M.pcLines=c.lines;M.pcSrc=c.src;}
    }).catch(function(){});
  }
  M.total=j.total;M.paused=!!j.paused;
  if(!term){
    M.running=true;M.idx=j.sent;M.pend=[];M.pendTxt=[];for(var k=0;k<j.pend;k++)M.pend.push(1);if(j.cur)M.pendTxt=[j.cur];
    mProg();return;
  }
  try{localStorage.setItem('talas-jobseen',j.id);}catch(e){}
  M.running=false;M.paused=false;M.pend=[];M.pendTxt=[];M.idx=j.sent;M.pcJob=false;
  if(j.st==='done'){M.idx=j.total;if(j.total>30)toast('G-code gönderimi tamamlandı.');evLog('ok','İş tamamlandı ('+j.total+' satır, PC gönderdi).');}
  else if(j.st==='tc'){
    var pl=M.pcLines||[],ps=M.pcSrc||[];
    M.tc={rest:pl.slice(j.sent),srcRest:ps.slice(j.sent),msg:j.tcmsg||'Bit değiştir'};
    toast('Bit değiştirme: bitleri değiştir, Z\'yi yeniden sıfırla, sonra Devam et.');
  }
  else if(j.st==='error'){var qm=/«.*»/.exec(j.msg||'');if(!M.err)M.err='İş PC\'de durdu: '+j.msg;else if(qm&&M.err.indexOf('«')<0)M.err+=' · reddedilen komut: '+qm[0];}
  if(j.st!=='tc'&&!M.pcRes)M.jobRun=false;
  mProg();mRefresh();pcFin();
}
async function runLines(lines){
  if(M.running){toast('Başka bir iş gönderiliyor.');return;}
  var raw=lines,cg=cleanGc(raw);lines=cg.lines;var src=cg.src;
  M.src=src;M.raw=raw;M.t0=Date.now();M.tc=null;
  if(!lines.length)return;
  if(M.bridge&&M.port&&lines.length>=25&&!lines.some(function(l){return /^(\$|G38)/i.test(l);}))return runPc(raw,lines,src);
  M.pcType='';M.running=true;M.paused=false;M.idx=0;M.total=lines.length;M.err=null;M.pend=[];M.pendTxt=[];mProg();wakeOn();
  try{
    while(M.idx<lines.length&&M.running){
      if(M.paused){await new Promise(function(r){setTimeout(r,120);});continue;}
      var l=lines[M.idx];
      if(/^M0\b/.test(l)){
        while(M.pend.length&&M.running)await waitAck();
        if(!M.running)break;
        M.tc={rest:lines.slice(M.idx+1),srcRest:src.slice(M.idx+1),msg:raw[src[M.idx]]||'Bit değiştir'};
        M.idx++;M.running=false;mProg();mRefresh();toast('Bit değiştirme: bitleri değiştir, Z\'yi yeniden sıfırla, sonra Devam et.');
        return;
      }
      var len=l.length+1,used=M.pend.reduce(function(a,b){return a+b;},0);
      if(used+len>120){await waitAck();continue;}
      M.pend.push(len);M.pendTxt.push(l);await mWrite(l+'\n');mlog('> '+l);M.idx++;mProg();
    }
    while(M.pend.length&&M.running)await waitAck();
  }catch(e){if(M.port&&!M.lost)mLost('yazma hatası: '+e.message);else if(!M.err)M.err='Gönderim durdu: '+e.message;}
  if(!M.tc)wakeOff();
  var ok=M.idx>=lines.length&&!M.err&&!M.tc;M.running=false;
  if(ok&&lines.length>30)toast('G-code gönderimi tamamlandı.');
  mProg();
}
function machAction(a,arg){
  if(a==='connect'){mConnect(M.bridge?'bridge':false);return;}
  if(a==='connectwifi'){mConnect(true);return;}
  if(a==='disconnect'){mDisconnect();return;}
  if(!M.port){if(['ov','runfrom','tcresume','jog','zero','zeroxy','zeroz','gozero','lift','home','gozeroxyz','gohome','spindle','unlock','run','hold','resume','stop'].indexOf(a)>=0)toast('Önce makineye bağlan.');return;}
  if(a==='jog'){
    var p=arg.split(':'),je=$('#jstep'),jf=$('#jfeed'),st=(je?parseFloat(je.value):M.jogStep||10)*U(),f=(jf?parseFloat(jf.value):M.jogFeed||800)*U()||800;
    runLines(['G21','G91','G1 '+p[0]+(+p[1]*st)+' F'+f,'G90']);return;
  }
  if(a==='zero'){runLines(['G54','G10 L20 P1 X0 Y0 Z0']);wcoApply([0,0,0]);toast('Sıfır noktası bu konum olarak ayarlandı.');return;}
  if(a==='spindle'){runLines([arg==='on'?'M3 S'+Math.round(bits().rpm):'M5']);return;}
  if(a==='zeroxy'){runLines(['G54','G10 L20 P1 X0 Y0']);wcoApply([0,0,null]);toast('X ve Y sıfırı ayarlandı.');return;}
  if(a==='zeroz'){runLines(['G54','G10 L20 P1 Z0']);wcoApply([null,null,0]);toast('Z sıfırı ayarlandı.');return;}
  if(a==='lift'){runLines(['G21','G90','G0 Z'+fnum(S.set.safeZ)]);return;}
  if(a==='gozero'){runLines(['G21','G90','G54','G0 Z'+fnum(S.set.safeZ),'G0 X0 Y0']);return;}
  if(a==='home'){runLines(['$H']);return;}
  if(a==='gozeroxyz'){
    if(!confirm('Uç güvenli Z\'ye kalkıp X0 Y0\'a gidecek, sonra Z0\'a (yüzeye) yavaşça inecek. Devam?'))return;
    runLines(['G21','G90','G54','G0 Z'+fnum(getSafeZ()),'G0 X0 Y0','G1 Z0 F100']);return;
  }
  if(a==='gohome'){
    if(+(M.set&&M.set['22'])===1){runLines(['$H']);return;}
    if(!confirm('Home anahtarı kapalı ($22=0). Uç güvenli Z\'ye kalkıp makinenin açılıştaki X/Y konumuna gidecek. Devam?'))return;
    runLines(['G21','G90','G54','G0 Z'+fnum(getSafeZ()),'G53 G0 X0 Y0']);return;
  }
  if(a==='unlock'){runLines(['$X']);return;}
  if(a==='run'){
    var gen=curGen();
    if(!gen.lines.length||gen.warnings.some(function(w){return /Kesilecek şekil yok/.test(w);})){toast('Kesilecek şekil yok.');return;}
    var rb0=boundsReport(gen);if(rb0&&!V.ackBounds){V.ackBounds=true;setTimeout(function(){V.ackBounds=false;},8000);toast(rb0+' Yine de göndermek için tekrar bas.');return;}
    V.ackBounds=false;M.jobRun=true;runLines(gen.lines).then(function(){M.jobRun=false;moveJobTip();});return;
  }
  if(a==='ov'){
    var pr=arg.split(':'),kind=pr[0],dv=+pr[1],code;
    if(kind==='f')code=dv===0?0x90:dv===10?0x91:dv===-10?0x92:dv===1?0x93:0x94;
    else if(kind==='s')code=dv===0?0x99:dv===10?0x9A:dv===-10?0x9B:dv===1?0x9C:0x9D;
    else code=dv===0?0x95:dv===50?0x96:0x97;
    mWriteBytes([code]).catch(function(){toast('Bağlı değil.');});
    if(M.ov){
      if(kind==='f')M.ov.f=dv===0?100:clamp(M.ov.f+dv,10,200);
      else if(kind==='s')M.ov.s=dv===0?100:clamp(M.ov.s+dv,10,200);
      else M.ov.r=dv===0?100:dv;
      if(kind==='f'&&M.ov.f>110)toast('İlerleme %'+M.ov.f+': köşeler yuvarlanabilir. Hassas iş için %100 veya altı.');
      mRefresh();
    }
    return;
  }
  if(a==='runfrom'){
    var gen2=curGen(),n=Math.round(+($('#mFrom')||{}).value);
    if(!(n>=1)||n>gen2.lines.length){toast('Satır 1 ile '+gen2.lines.length+' arasında olmalı.');return;}
    var rb=boundsReport(gen2);if(rb&&!V.ackBounds){V.ackBounds=true;setTimeout(function(){V.ackBounds=false;},8000);toast(rb+' Yine de başlatmak için tekrar bas.');return;}
    var rl=resumeLines(gen2.lines,n-1);
    M.jobRun=true;runLines(rl).then(function(){M.jobRun=false;moveJobTip();});return;
  }
  if(a==='tcresume'){
    if(!M.tc){toast('Bekleyen bit değişimi yok.');return;}
    var rest=M.tc.rest;M.tc=null;M.jobRun=true;runLines(rest).then(function(){M.jobRun=false;moveJobTip();});return;
  }
  if(a==='hold'){
    if(!M.running&&!/^Run/.test(M.state||'')){toast('Duraklatılacak hareket yok (durum: '+(M.state||'?')+').');return;}
    mWrite('!').catch(function(){});M.paused=true;mProg();toast('Duraklat komutu gönderildi.');evLog('info','Duraklat gönderildi.');
    setTimeout(function(){if(M.paused&&M.port){if(/^Hold/.test(M.state||''))toast('Makine duraklatıldı. Devam için "Sürdür/Devam".');else{M.err='Makine duraklatma komutuna yanıt vermedi (durum: '+(M.state||'?')+'). Donmuş olabilir; Durdur (reset) GRBL\'yi yeniden başlatır.';mProg();toast('Makine duraklamadı! Durum: '+(M.state||'?'));}}},1500);
    return;
  }
  if(a==='resume'){
    if(!M.paused&&!/^Hold/.test(M.state||'')){toast('Devam edilecek duraklatılmış iş yok (durum: '+(M.state||'?')+'). Durdur sonrası iş sürmez; kaldığın yerden "Satırdan başlat" ile başla.');return;}
    mWrite('~').catch(function(){});M.paused=false;mProg();toast('Devam komutu gönderildi.');evLog('info','Devam gönderildi.');return;
  }
  if(a==='stop'){
    var done=Math.max(0,M.idx-M.pend.length),sl=M.src&&M.src[done]!=null?M.src[done]+1:done+1,was=M.running||M.jobRun;
    M.running=false;M.paused=false;M.pend=[];M.pendTxt=[];M.stopReq=true;M.tc=null;
    mWrite('\x18').catch(function(){});M.ackWait.splice(0).forEach(function(f){f();});
    mlog('# DURDUR (soft reset)'+(was?' · gönderilen satır ~'+sl:''));
    M.err='Durduruldu'+(was?' (yaklaşık satır '+sl+')':'')+'. Devam etmeden önce sıfır noktasını kontrol et. Kaldığın yerden sürmek için "Satırdan başlat" kullan; "Devam" yalnızca Duraklat sonrası çalışır.';
    var mf=$('#mFrom');if(mf&&was)mf.value=sl;
    if(M.pcJob)setTimeout(function(){if(M.pcJob){M.pcJob=false;pcFin();}},2000);
    toast('Durduruldu.');mProg();return;
  }
}

/* Elle kontrol adım/hız seçimi sekme değişse de korunur (klavye kısayolları da bunu kullanır) */
function jogRemember(e){if(e.target.id==='jstep')M.jogStep=parseFloat(e.target.value)||10;else if(e.target.id==='jfeed')M.jogFeed=parseFloat(e.target.value)||800;}
document.getElementById('panelBody').addEventListener('change',jogRemember);
document.getElementById('panelBody').addEventListener('input',jogRemember);
