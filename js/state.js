'use strict';

var $=function(s,r){return (r||document).querySelector(s);};
var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s));};
var NS='http://www.w3.org/2000/svg';
var KEY='talas-cnc-v1';
var uidN=1;function nid(){return 's'+(uidN++);}
function esc(t){return String(t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function clamp(v,a,b){return Math.min(b,Math.max(a,v));}

var CUTS=[['outside','Dışından'],['inside','İçinden'],['online','Çizgi üstü'],['pocket','Cep'],['drill','Delik'],['none','Kesme']];
var CUTLBL={relief:'resim',iso:'iz',outside:'dış',inside:'iç',online:'çizgi',pocket:'cep',vcarve:'V',drill:'delik',none:'—'};
var TNAME={rect:'Dikdörtgen',ellipse:'Daire',poly:'Çokgen',path:'Çizgi',text:'Metin'};

function defaultBits(){return [
  {name:'Parmak freze 3.175 mm (1/8")',dia:3.175,feed:800,plunge:300,stepdown:1,stepover:40,rpm:10000},
  {name:'Parmak freze 6 mm',dia:6,feed:800,plunge:300,stepdown:1.5,stepover:40,rpm:10000},
  {name:'Parmak freze 2 mm',dia:2,feed:600,plunge:200,stepdown:0.6,stepover:40,rpm:10000},
  {name:'Parmak freze 1 mm',dia:1,feed:400,plunge:150,stepdown:0.3,stepover:40,rpm:10000}
];}
function defExtra(){return {table:{w:400,h:300,z:60},wpos:{x:0,y:0},hm:null,probe:{thick:20,feed:40,depth:30,retract:5},hmcfg:{nx:5,ny:4,depth:3,clear:3,feed:40,step:10}};}
function cut(type,depth,tabs){return {type:type,depth:depth,tabs:!!tabs,tabN:4,tabW:5,tabH:2};}
function sampleDoc(){
  uidN=1;
  return Object.assign(defExtra(),{name:'Örnek proje',unit:'mm',work:{w:300,h:200,t:12},
    set:{grid:10,snap:true,safeZ:5,spindle:true,rapid:1000,dims:true,useHm:false},bits:defaultBits(),bit:0,
    shapes:[
      {id:nid(),type:'rect',name:'Cep',x:30,y:30,w:110,h:70,rot:0,cut:cut('pocket',3,false)},
      {id:nid(),type:'ellipse',name:'Delik',x:60,y:50,w:20,h:20,rot:0,cut:cut('inside',12.2,false)},
      {id:nid(),type:'ellipse',name:'Daire parça',x:180,y:60,w:80,h:80,rot:0,cut:cut('outside',12.2,true)},
      {id:nid(),type:'poly',sides:6,name:'Altıgen kesim',x:160,y:150,w:40,h:40,rot:0,cut:cut('outside',12.2,true)}
    ]});
}

var S=sampleDoc();
var V={sel:[],tool:'select',z:2,tx:30,ty:300,tab:'shape',lock:false,pv:false,simN:null,gen:null,drag:null,temp:null,auto:true,dirty:false,space:false,play:null,view:'path',simObj:null,meas:null,page:'draw',tabs:{},speed:1,simView:'mat',trimPrev:null,cal:{axis:'X',cur:'',cmd:100,meas:'',nom:20,kmeas:''},stEdit:{},calNew:null};

/* ---------- Kalıcılık / geri al ---------- */
var H={u:[],r:[]};
function snapshot(){return JSON.stringify({name:S.name,unit:S.unit,work:S.work,set:S.set,bits:S.bits,bit:S.bit,shapes:S.shapes,table:S.table,wpos:S.wpos,hm:S.hm,probe:S.probe,hmcfg:S.hmcfg});}
function restore(str){
  var o=JSON.parse(str);S.name=o.name;S.unit=o.unit;S.work=o.work;S.bits=o.bits;S.bit=o.bit;S.shapes=o.shapes;
  var dx0=defExtra();S.table=o.table||dx0.table;S.wpos=o.wpos||dx0.wpos;S.hm=o.hm||null;S.probe=Object.assign({},dx0.probe,o.probe);S.hmcfg=Object.assign({},dx0.hmcfg,o.hmcfg);S.set=Object.assign({dims:true,useHm:false},o.set);
  var mx=0;S.shapes.forEach(function(s){var n=parseInt(String(s.id).slice(1),10);if(n>mx)mx=n;});uidN=mx+1;
  V.sel=V.sel.filter(function(id){return S.shapes.some(function(s){return s.id===id;});});
  $('#projName').value=S.name;
}
function checkpoint(){H.u.push(snapshot());if(H.u.length>100)H.u.shift();H.r.length=0;}
function undo(){if(V.mode==='pcb'||!H.u.length)return;H.r.push(snapshot());restore(H.u.pop());changed(true);}
function redo(){if(V.mode==='pcb'||!H.r.length)return;H.u.push(snapshot());restore(H.r.pop());changed(true);}
var saveT=null;
function save(){clearTimeout(saveT);saveT=setTimeout(function(){try{if(V.mode==='pcb'&&DRAWSNAP){var o=JSON.parse(DRAWSNAP);o.table=S.table;o.probe=S.probe;o.hmcfg=S.hmcfg;if(o.set)o.set.arcs=S.set.arcs;DRAWSNAP=JSON.stringify(o);localStorage.setItem(KEY,DRAWSNAP);pcbSave();}else localStorage.setItem(KEY,snapshot());}catch(e){}},400);}
function load(){
  /* yükseklik haritası açılışta kendiliğinden uygulanmaz (Yazdır ekranından elle seçilir) */
  try{var t=localStorage.getItem(KEY);if(t){restore(t);S.hm=null;S.set.useHm=false;return true;}}catch(e){}
  return false;
}

/* ---------- Birimler ---------- */
function U(){return S.unit==='in'?25.4:1;}
function D(v){return +(v/U()).toFixed(S.unit==='in'?4:3);}
function ul(){return S.unit;}
function toast(msg){
  var t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.appendChild(t);
  setTimeout(function(){t.remove();},2600);
}
function hint(t){$('#hint').textContent=t;}
function fmtTime(m){if(!isFinite(m))return '—';var s=Math.round(m*60);if(s<60)return s+' sn';var mm=Math.floor(s/60);if(mm<60)return mm+' dk '+('0'+(s%60)).slice(-2)+' sn';return Math.floor(mm/60)+' sa '+('0'+(mm%60)).slice(-2)+' dk';}

/* ---------- Seçim yardımcıları ---------- */
function byId(id){for(var i=0;i<S.shapes.length;i++)if(S.shapes[i].id===id)return S.shapes[i];return null;}
function selShapes(){return V.sel.map(byId).filter(Boolean);}
function bits(){return S.bits[clamp(S.bit,0,S.bits.length-1)];}
function sn(v){var g=S.set.grid;return S.set.snap&&g>0?Math.round(v/g)*g:v;}


/* ---------- Sayfalar ---------- */
var PAGES={draw:[['shape','Şekil ve kesim'],['work','Malzeme']],cam:[['bit','Takımlar'],['mset','Makine'],['wset','Proje'],['app','Uygulama']],sim:[['sim','Önizleme']],mach:[['mach','Bağlan'],['probe','Z-Probe'],['gcode','Çalıştır']]};
var PAGES_PCB={draw:[['pfile','Kart'],['pplace','Yerleşim'],['pjob','İşler']],cam:[['ptool','Takımlar'],['pmach','Makine'],['app','Uygulama']],mach:[['mach','Bağlan'],['probe','Z-Probe'],['gcode','Çalıştır']]};
function pagesFor(pg){return (V.mode==='pcb'&&PAGES_PCB[pg])||PAGES[pg];}
function inPcb(){return V.mode==='pcb'&&(V.page==='draw'||V.page==='cam');}
function svw(){return V.pv&&V.page==='sim'?V.view:'path';}
function renderPages(){
  $$('#pages [data-act]').forEach(function(b){if(b.dataset.act==='page:'+V.page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  $('#app').dataset.page=V.page;$('#app').dataset.mode=V.mode||'draw';
  var NM=V.mode==='pcb'?{draw:'Kart',cam:'Ayarlar',sim:'Önizle',mach:'Kazı'}:{draw:'Çizim',cam:'Ayarlar',sim:'Önizle',mach:'Kes'};['draw','cam','sim','mach'].forEach(function(k){var sp=$('#pages [data-act="page:'+k+'"] span');if(sp)sp.textContent=NM[k];});
  var NUM={draw:'1',sim:'2',mach:'3',cam:'⚙'};
  ['draw','cam','sim','mach'].forEach(function(k){var bb=$('#pages [data-act="page:'+k+'"]');if(bb){var bq=bb.querySelector('b');if(bq)bq.textContent=NUM[k];bb.style.order='';bb.style.display=k==='cam'?'none':'';}});
  var gs=$('#mnSettings span');if(gs)gs.textContent=V.page==='cam'?'Ayarlardan çık':'Ayarlar';
  var md=V.mode||'draw',m1=$('#mnDraw span'),m2=$('#mnPcb span');if(m1)m1.textContent=(md==='draw'?'✓ ':'')+'Çizim modu';if(m2)m2.textContent=(md==='pcb'?'✓ ':'')+'PCB modu';
  $$('#modeSeg [data-act]').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.act==='appmode:'+(V.mode||'draw')?'true':'false');});
}
function toggleSettings(){setPage(V.page==='cam'?(V.backPage&&V.backPage!=='cam'&&pagesFor(V.backPage)?V.backPage:'draw'):'cam');}
function setPage(pg){
  if(!pagesFor(pg)||pg===V.page)return;
  stopPlay();V.pcbShow=false;V.tabs[V.page]=V.tab;if(pg==='cam'&&V.page!=='cam')V.backPage=V.page;V.page=pg;
  V.tab=pagesFor(pg).some(function(x){return x[0]===V.tabs[pg];})?V.tabs[pg]:pagesFor(pg)[0][0];
  if(pg!=='draw'){setTool('select');V.meas=null;}
  V.pv=(pg==='sim'||pg==='mach');V.view=pg==='sim'?V.simView:'path';V.simN=null;
  var rr=$('#simRange');if(rr)rr.value=1000;
  renderPages();render();renderPanel();renderPv();
  requestAnimationFrame(function(){if(inPcb()){pcbView(true);}else if(V.auto)fit();resize3d();render();renderPv();});
}


function renderTabs(){
  var t=pagesFor(V.page),tb=$('#tabs');
  tb.innerHTML=t.map(function(x){return '<button role="tab" data-tab="'+x[0]+'" aria-selected="'+(x[0]===V.tab)+'">'+x[1]+'</button>';}).join('');
  tb.style.display=t.length>1?'':'none';
}
var GRP_CLOSED=/^(Otomatik yerleştir|Yüzey düzeltme|Çalışma alanı|Proje dosyası|Konsol|Bakır temizleme|Delikler$|Kart kenarı kesimi|Genel$|Çalıştırma adımları|Seçili aşamayı elle çalıştır|Satırdan başlat|Bit çapı|GRBL ayarları|GRBL ayar denetimi|Adım\/mm kalibrasyonu|Boole işlemleri|Hizala|Malzeme önerisi|V-inlay|Inlay işi|Tanınan katmanlar|DRC eşikleri|Hizalama \(pim\)|Ayarları yedekle|Varsayılana dön|Ayarlar nerede|Giriş \/ çıkış|G-code)/;
var GRP_SHARED=/^(Makine tablası|Malzemenin tablada yeri|Malzeme \(kütük\)|Kütük \(bakır plaka\)|Kartın kütükteki yeri)/;
var GRP_SKIP=/^(PCB aşaması|Oynatma hızı|Şu anki G-code satırı|Gönderilecek iş)/;
V.grp=V.grp||{};
function grpHint(t){
  try{
    if(/^Makine tablası/.test(t))return S.table.w+' × '+S.table.h+' mm';
    if(/^Malzemenin tablada yeri/.test(t))return 'X '+D(S.wpos.x)+', Y '+D(S.wpos.y);
    if(/^Malzeme \(kütük\)/.test(t))return D(S.work.w)+' × '+D(S.work.h)+' × '+D(S.work.t);
    if(/^Kütük \(bakır/.test(t)){var L=pcbLayout();return L.W.toFixed(1)+' × '+L.H.toFixed(1)+' × '+S.pcb.thick;}
    if(/^Bakır temizleme/.test(t))return S.pcb.clear.on?'açık':'kapalı';
    if(/^Kazıma/.test(t))return S.pcb.iso.angle+'° V, '+S.pcb.iso.passes+' paso';
    if(/^Kart kenarı kesimi/.test(t))return 'Ø'+S.pcb.mill.dia;
    if(/^Yapılacak işlemler/.test(t)){var u=S.pcb.use;return [u.top?'üst':'',u.bottom?'alt':'',u.holes?'delik':'',u.via?'via':'',u.outline?'kenar':''].filter(Boolean).join(' · ');}
  }catch(e){}
  return '';
}
function grpDefaultOpen(t){
  if(GRP_SHARED.test(t))return V.mode==='pcb'?!PM:true;
  if(/^Şekiller/.test(t))return !(V.sel&&V.sel.length);
  if(/^PDF/.test(t))return !!PDFS;
  if(V.mode==='pcb'&&/^Genel/.test(t))return false;
  return !GRP_CLOSED.test(t);
}
function groupify(body){
  Array.from(body.children).forEach(function(el){
    if(el.tagName!=='DIV'||!el.firstElementChild||el.firstElementChild.tagName!=='H3')return;
    var h3=el.firstElementChild,t=h3.textContent.trim();if(GRP_SKIP.test(t))return;
    var norm=t.replace(/\s*\(\d+\)$/,''),key=(V.mode||'draw')+'|'+V.tab+'|'+norm,det=document.createElement('details'),sm=document.createElement('summary'),hint=grpHint(norm);
    det.className='grp';det.dataset.g=key;det.open=V.grp[key]!=null?V.grp[key]:grpDefaultOpen(norm);
    sm.innerHTML='<span>'+esc(t)+'</span>'+(hint?'<small>'+esc(hint)+'</small>':'');
    el.removeChild(h3);det.appendChild(sm);
    var inner=document.createElement('div');inner.className='gbody';
    while(el.firstChild)inner.appendChild(el.firstChild);
    det.appendChild(inner);body.replaceChild(det,el);
  });
  grpOrder(body);
}
/* Menü sırası: önem sırasına göre varsayılan + kullanıcının sürükleyerek değiştirdiği sıra */
var GRP_RANK={
  'draw|work':[/^Malzeme \(kütük\)/,/^Malzemenin tablada/,/^Yüzey düzeltme/,/^Inlay işi/,/^Otomatik yerleştir/],
  'draw|bit':[/^Bit seç/,/^Bit ayarları/,/^Malzeme önerisi/,/^Giriş/,/^Genel işleme/],
  'draw|cut':[/^Kesilecek/,/^Kesim/],
  'pcb|pfile':[/^Hızlı başlat/,/^Gerber/,/^PDF/,/^Tanınan/],
  'pcb|pplace':[/^Kütük \(bakır/,/^Kart yönü/,/^Kazınacak yüz/,/^Kart çoğaltma/,/^Kartın kütükteki/,/^Çift yüz/,/^Malzemenin tablada/,/^Makine tablası/],
  'pcb|pjob':[/^Yapılacak/,/^Oluşan/,/^DRC/],
  'pcb|ptool':[/^Kazıma/,/^Delikler/,/^Kart kenarı/,/^Bakır temizleme/,/^DRC eşikleri/],
  'pcb|pmach':[/^Makine tablası/,/^Prob ve uç/,/^Yükseklik haritası/,/^Hizalama \(pim\)/,/^G-code/],
  'pcb|gcode':[/^PCB iş akışı/,/^Seçili aşama/,/^İş sırasında/,/^Satırdan/,/^G-code/],
  'draw|gcode':[/^Onaylı iş akışı/,/^Gönderilecek/,/^Çalıştır/,/^İş sırasında/,/^Satırdan/,/^G-code/],
  'draw|mach':[/^Bağlantı/,/^Elle kontrol/,/^Konsol/],'pcb|mach':[/^Bağlantı/,/^Ön kontrol/,/^Elle kontrol/,/^Konsol/]
};
V.order=V.order||{};
try{var _o=JSON.parse(localStorage.getItem('talas-grporder')||'{}');if(_o&&typeof _o==='object')V.order=_o;}catch(e){}
function grpOrderSave(){try{localStorage.setItem('talas-grporder',JSON.stringify(V.order));}catch(e){}}
function grpName(d){return d.dataset.g.split('|').slice(2).join('|');}
function grpOrder(body){
  var key=(V.mode||'draw')+'|'+V.tab,ds=Array.from(body.children).filter(function(e){return e.classList&&e.classList.contains('grp');});
  if(!ds.length)return;
  ds.forEach(function(d){var sm=d.firstElementChild;if(sm&&!sm.querySelector('.gh')){var gh=document.createElement('i');gh.className='gh';gh.title='Sürükleyerek menü sırasını değiştir';gh.textContent='⠿';sm.insertBefore(gh,sm.firstChild);}});
  var rk=GRP_RANK[key]||[],user=V.order[key]||null;
  function rank(d){var n=grpName(d).replace(/\s*\(\d+\)$/,'');
    if(user){var i=user.indexOf(n);if(i>=0)return i;return 1000+ds.indexOf(d);}
    for(var i=0;i<rk.length;i++)if(rk[i].test(n))return i;return 500+ds.indexOf(d);}
  var sorted=ds.slice().sort(function(a,b){return rank(a)-rank(b);});
  var marks=ds.map(function(d){var m=document.createComment('');body.insertBefore(m,d);return m;});
  ds.forEach(function(d){body.removeChild(d);});
  marks.forEach(function(m,i){body.replaceChild(sorted[i],m);});
  if(user){var r=document.createElement('div');r.className='gorst';r.innerHTML='<button class="btn sm" data-gorst="1">Menü sırasını sıfırla</button>';body.appendChild(r);}
}
(function(){
  var body=document.getElementById('panelBody'),drag=null;
  body.addEventListener('click',function(e){
    if(e.target.closest&&e.target.closest('.gh')){e.preventDefault();return;}
    var b=e.target.closest&&e.target.closest('[data-gorst]');if(b){delete V.order[(V.mode||'draw')+'|'+V.tab];grpOrderSave();renderPanel();}
  },true);
  body.addEventListener('pointerdown',function(e){
    var gh=e.target.closest&&e.target.closest('.gh');if(!gh)return;
    var det=gh.closest('details.grp');if(!det)return;
    e.preventDefault();drag={det:det,id:e.pointerId,start:Array.from(body.querySelectorAll(':scope>details.grp')).map(grpName).join('|')};det.classList.add('dragging');
    try{gh.setPointerCapture(e.pointerId);}catch(x){}
  });
  body.addEventListener('pointermove',function(e){
    if(!drag||e.pointerId!==drag.id)return;
    var sc=body.getBoundingClientRect();
    if(e.clientY<sc.top+30)body.scrollTop-=12;else if(e.clientY>sc.bottom-30)body.scrollTop+=12;
    var sibs=Array.from(body.querySelectorAll(':scope>details.grp')).filter(function(d){return d!==drag.det;});
    for(var i=0;i<sibs.length;i++){
      var r=sibs[i].getBoundingClientRect();
      if(e.clientY>=r.top&&e.clientY<=r.bottom){
        if(e.clientY<r.top+r.height/2)body.insertBefore(drag.det,sibs[i]);else body.insertBefore(drag.det,sibs[i].nextSibling);
        break;
      }
    }
  });
  function end(e){
    if(!drag||(e&&e.pointerId!==drag.id))return;
    var det=drag.det,drag0=drag.start;drag=null;det.classList.remove('dragging');
    var all=Array.from(body.querySelectorAll(':scope>details.grp'));
    if(all.map(grpName).join('|')===drag0)return;
    V.order[(V.mode||'draw')+'|'+V.tab]=all.map(function(d){return grpName(d).replace(/\s*\(\d+\)$/,'');});
    grpOrderSave();renderPanel();
  }
  body.addEventListener('pointerup',end);body.addEventListener('pointercancel',end);
})();
$('#panelBody').addEventListener('click',function(e){var sm=e.target.closest&&e.target.closest('summary');if(!sm)return;var d=sm.parentNode;if(d&&d.classList&&d.classList.contains('grp')&&d.dataset.g)setTimeout(function(){V.grp[d.dataset.g]=d.open;},0);});
function pcbEmptyHint(){
  var st=document.querySelector('.stage'),el=document.getElementById('pcbEmpty'),show=V.mode==='pcb'&&!PM&&V.page==='draw';
  if(!st)return;
  if(!show){if(el)el.remove();return;}
  if(el)return;
  el=document.createElement('div');el.id='pcbEmpty';
  el.innerHTML='<div><b>PCB ile başla</b><p>EasyEDA, KiCad veya başka bir programdan aldığın Gerber ZIP dosyasını seç. Bir PDF de olabilir.</p><button class="btn primary" data-act="pcbfile">Gerber ZIP / PDF seç</button> <button class="btn" data-act="pcbsample:load">Örnek kartı aç</button></div>';
  st.appendChild(el);
}
function renderPanel(){
  renderTabs();
  var body=$('#panelBody'),t=V.tab,pkey=(V.mode||'draw')+'|'+V.page+'|'+t+(t==='shape'?'|'+V.sel.join(','):'');
  body.innerHTML=(V.mode==='pcb'&&t==='sim'?pcbStageBar():'')+(/^p(file|place|tool|job|mach)$/.test(t)?panelPcb(t):t==='shape'?panelShape():t==='app'?panelApp():t==='gset'?panelGset():t==='mset'?panelMset():t==='wset'?panelWset():t==='bak'?panelBak():t==='sim'?panelSim():t==='work'?panelWork():t==='bit'?panelBit():t==='gcode'?panelRun():t==='probe'?panelProbe():t==='cal'?panelCal():panelMach());
  if(V._lastPanel!==pkey){body.scrollTop=0;V._lastPanel=pkey;}
  groupify(body);
  kbDecorate(body);
  (function(){
    var pm=V.mode==='pcb',seq=['draw','sim','mach'],nm=pm?{draw:'Kart',sim:'Önizle',mach:'Kazı'}:{draw:'Çizim',cam:'Ayarlar',sim:'Önizle',mach:'Kes'},i=seq.indexOf(V.page);if(i<0)return;
    var d=document.createElement('div');d.className='pgnav';
    d.innerHTML=(i>0?'<button class="btn" data-act="page:'+seq[i-1]+'">← '+nm[seq[i-1]]+'</button>':'<span></span>')+(i<seq.length-1?'<button class="btn primary" data-act="page:'+seq[i+1]+'">Sonraki: '+nm[seq[i+1]]+' →</button>':'');
    body.appendChild(d);
  })();
  pcbEmptyHint();
  if(t==='gcode')refreshGcodeTab();
  if(t==='mach'||t==='gcode')mRefresh();
  if(inPcb())pcbView(false);
  if(t==='probe')drawHm();
  if(t==='sim'){var gg=ensureGen();updateSimPanel(V.simN==null?gg.moves.length:Math.round(V.simN));}
  if(t==='cal'||t==='mset'||t==='pmach')calUpdate();
  renderOvl();
}
$('#tabs').addEventListener('click',function(e){
  var b=e.target.closest('[data-tab]');if(!b)return;
  V.tab=b.dataset.tab;V.tabs[V.page]=V.tab;renderPanel();
});

/* ---------- Alan düzenleme ---------- */
function setPath(o,p,v){var k=p.split('.');for(var i=0;i<k.length-1;i++)o=o[k[i]];o[k[k.length-1]]=v;}
function applyField(el,commit){
  var sc=el.dataset.s,p=el.dataset.p,t=el.dataset.t,v;
  if(t==='chk')v=el.checked;
  else if(t==='txt')v=el.value;
  else if(t==='sel')v=el.value;
  else{v=parseFloat(el.value);if(isNaN(v))return false;}
  var DM={sh:/^(x|y|w|h|tsize)$/,cut:/^(depth|tabW|tabH|isoM|spacing)$/,work:/^(w|h|t)$/,set:/^(grid|safeZ|rapid|leadR|maxFeed|faceDepth)$/,bit:/^(dia|feed|plunge|stepdown|tip)$/,probe:/./,hmcfg:/^(depth|clear|feed|step)$/,tbl:/./,wpos:/./};
  var dim=t==='num'&&DM[sc]&&DM[sc].test(p);
  if(dim)v=v*U();
  if(sc==='trace'){
    if(p==='inv')V.trP.inv=!!v;else V.trP[p]=v;
    var ts=selShapes()[0];return retrace(ts);
  }
  if(sc==='v'){V.lock=v;return true;}
  if(sc==='proj'&&p==='unit'){S.unit=v;return 'panel';}
  if(sc==='sh'){
    var s=selShapes()[0];if(!s)return false;
    if(p==='w'||p==='h'){
      v=Math.max(0.01,v);
      if(V.lock&&s.w>0&&s.h>0){var r=s.w/s.h;if(p==='w'){s.w=v;s.h=v/r;}else{s.h=v;s.w=v*r;}}else s[p]=v;
    }else if(p==='sides')s.sides=clamp(Math.round(v),3,64);
    else if(p==='text'||p==='tsize'||p==='font'||p==='talign'||p==='tline'){
      if(p==='text')s.text=v;else if(p==='tsize')s.size=Math.max(1,v);else if(p==='talign')s.align=v;else if(p==='tline')s.lineGap=clamp(v,0.8,3);else{var wasH=/^h:/.test(s.font||'');s.font=v;var isH=/^h:/.test(v);if(isH&&s.cut.type!=='online'){s.cut.type='online';s.cut.tabs=false;}else if(wasH&&!isH&&s.cut.type==='online')s.cut.type='pocket';}
      buildText(s);
    }else if(p==='name')s.name=v;
    else s[p]=v;
  }else if(sc==='cut'){
    var minv={depth:0.01,tabN:1,tabW:0.5,tabH:0.2}[p];
    if(t==='num'&&minv!=null)v=Math.max(minv,v);
    if(p==='tabN'||p==='isoN')v=Math.round(v);
    if(p==='bitIdx')v=v===''?null:+v;
    selShapes().forEach(function(s){if(v==null)delete s.cut[p];else s.cut[p]=v;});
  }else if(sc==='tbl'){S.table[p]=Math.max(10,v);
  }else if(sc==='wpos'){S.wpos[p]=v;
  }else if(sc==='probe'){S.probe[p]=Math.max(0.1,v);
  }else if(sc==='hmcfg'){if(p==='nx'||p==='ny')v=clamp(Math.round(v),2,20);else v=Math.max(0.1,v);S.hmcfg[p]=v;
  }else if(sc==='work'){
    v=Math.max(1,v);S.work[p]=v;
  }else if(sc==='set'){
    if(p==='grid')v=Math.max(0.1,v);
    if(p==='safeZ')v=Math.max(1,v);
    if(p==='rapid')v=Math.max(10,v);
    if(p==='rampAngle')v=Math.max(0.5,Math.min(45,v));
    if(p==='leadR')v=Math.max(0,v);
    S.set[p]=v;
  }else if(sc==='bit'){
    var b=bits();
    if(t==='num'){v=Math.max(p==='stepover'?5:0.01,v);if(p==='stepover')v=Math.min(95,v);if(p==='angle')v=clamp(v,10,150);}
    if(p==='tip'){v=Math.max(0,v);}
    b[p]=v;
    if(p==='type')return 'panel';
  }
  return true;
}
var panelBody=$('#panelBody');
