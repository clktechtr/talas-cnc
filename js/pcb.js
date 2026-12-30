'use strict';

/* ================= PCB sayfası (ayrı iş akışı) ================= */
var PCBKEY=KEY+'-pcb';
function pcbDefaults(){return {
  thick:1.6,rot:0,margin:3,stockAuto:true,stockW:100,stockH:80,rectOutline:false,
  use:{top:true,bottom:true,holes:true,via:false,slots:true,outline:true,align:true},
  first:'bottom',
  iso:{mode:'offset',vstep:0.08,angle:60,tip:0.1,vdia:3.175,depth:0.11,passes:2,overlap:30,margin:0,feed:300,plunge:100,rpm:12000},
  drill:{single:true,singleD:0.9,plunge:60,rpm:12000,peck:0,extra:0.2,viaMax:0.5,bigMax:3.0,merge:0.05},
  mill:{dia:3.0,rpm:12000,feed:200,plunge:60,extra:0.1,passes:3,tabs:true,tabN:4,tabW:5,tabH:0.6,tabAuto:true,tabPos:[]},
  align:{d:3.0,dist:6,extra:1.0,plunge:60,off:6,cx:0,cy:0},
  drc:{gap:0.15,trace:0.15,ring:0.2,hh:0.3,edge:0.5},
  array:{nx:1,ny:1,gx:3,gy:3},
  clear:{on:false,dia:1.0,depth:0.1,overlap:30,margin:0.05,feed:300,plunge:100,rpm:12000},safeZ:3,tcZ:25,useHm:true,groups:{},wpos:null,placeManual:false,offX:3,offY:3
};}
function pcbMerge(a,b){
  Object.keys(b||{}).forEach(function(k){
    if(a[k]&&typeof a[k]==='object'&&!Array.isArray(a[k])&&b[k]&&typeof b[k]==='object')pcbMerge(a[k],b[k]);else a[k]=b[k];
  });
  return a;
}
S.pcb=pcbDefaults();
try{var _pj=localStorage.getItem(PCBKEY);if(_pj)pcbMerge(S.pcb,JSON.parse(_pj));}catch(e){}
if(!S.pcb.mig3){var q3=S.pcb;q3.iso.angle=60;q3.iso.tip=0.1;q3.drill.single=true;q3.drill.singleD=0.9;q3.mill.dia=3;if((+q3.mill.tabW||0)<q3.mill.dia+1.5)q3.mill.tabW=5;q3.mig3=1;try{localStorage.setItem(PCBKEY,JSON.stringify(q3));}catch(e){}}
if(!S.pcb.drill.dsMig){S.pcb.drill.single=true;S.pcb.drill.dsMig=1;try{localStorage.setItem(PCBKEY,JSON.stringify(S.pcb));}catch(e){}}
function pcbSave(){try{localStorage.setItem(PCBKEY,JSON.stringify(S.pcb));}catch(e){}}
var PM=null,PCBG=null,PV={z:3,tx:20,ty:300,stage:null,side:'stage',inited:false},pcbT=null;
var PROLE={top:'Üst bakır',bottom:'Alt bakır',outline:'Kart kenarı',drillP:'Delik (kaplamalı)',drillN:'Delik (kaplamasız)',inner:'İç katman',mask:'Lehim maskesi',silk:'Serigrafi',paste:'Lehim pastası',doc:'Belge katmanı',other:'Tanınmadı'};
var PUSED={top:1,bottom:1,outline:1,drillP:1,drillN:1};

/* --- ZIP okuyucu (bağımlılıksız, DecompressionStream ile) --- */
function zU16(d,o){return d[o]|(d[o+1]<<8);}
function zU32(d,o){return (d[o]|(d[o+1]<<8)|(d[o+2]<<16)|(d[o+3]<<24))>>>0;}
async function zInflate(raw){
  var ds=new DecompressionStream('deflate-raw'),w=ds.writable.getWriter();w.write(raw);w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}
async function unzipBuf(buf){
  var d=new Uint8Array(buf),n=d.length,e=-1,i;
  for(i=n-22;i>=Math.max(0,n-65558);i--)if(d[i]===0x50&&d[i+1]===0x4b&&d[i+2]===5&&d[i+3]===6){e=i;break;}
  if(e<0)throw new Error('Geçerli bir ZIP dosyası değil.');
  var cnt=zU16(d,e+10),p=zU32(d,e+16),out=[];
  if(typeof DecompressionStream==='undefined')throw new Error('Bu tarayıcı ZIP açmayı desteklemiyor. Chrome, Edge veya güncel Safari kullan ya da dosyaları tek tek seç.');
  for(i=0;i<cnt;i++){
    if(zU32(d,p)!==0x02014b50)break;
    var meth=zU16(d,p+10),cs=zU32(d,p+20),nl=zU16(d,p+28),el=zU16(d,p+30),cl=zU16(d,p+32),lh=zU32(d,p+42);
    var name=new TextDecoder('utf-8').decode(d.subarray(p+46,p+46+nl));
    p+=46+nl+el+cl;
    var base=name.split('/').pop();
    if(!base||/__MACOSX\//.test(name)||base.charAt(0)==='.')continue;
    var ln=zU16(d,lh+26),le=zU16(d,lh+28),st=lh+30+ln+le,raw=d.subarray(st,st+cs),data;
    if(meth===0)data=raw;else if(meth===8)data=await zInflate(raw);else continue;
    out.push({name:base,text:new TextDecoder('utf-8').decode(data)});
  }
  return out;
}
function readFileAs(f,kind){return new Promise(function(res,rej){
  var rd=new FileReader();rd.onload=function(){res(rd.result);};rd.onerror=function(){rej(new Error('Dosya okunamadı: '+f.name));};
  if(kind==='buf')rd.readAsArrayBuffer(f);else rd.readAsText(f);
});}
async function pcbReadFiles(files){
  var all=[],i;
  for(i=0;i<files.length;i++){
    var f=files[i];
    if(/\.zip$/i.test(f.name)||f.type==='application/zip'||f.type==='application/x-zip-compressed'){
      var z=await unzipBuf(await readFileAs(f,'buf'));z.forEach(function(q){all.push(q);});
    }else all.push({name:f.name,text:String(await readFileAs(f,'txt'))});
  }
  return all;
}
function pcbLoadFiles(files,pre){
  if(!window.ClipperLib){toast('Gerekli kütüphane (Clipper) yüklenemedi. İnternet bağlantısı yok veya engelli. İnternetsiz çalışan talas-cnc.html dosyasını kullan.');return;}
  if(!pre){var pf=files.filter(function(f){return /\.pdf$/i.test(f.name)||f.type==='application/pdf';});
  if(pf.length){pdfOpen(pf[0]);return;}}
  (pre?Promise.resolve(pre):pcbReadFiles(files)).then(function(fl){
    if(!fl.length){toast('Dosya bulunamadı.');return;}
    if(pre&&PM&&!PM.sample)return;
    var r;
    try{r=CNC.pcbBuild(fl);}catch(err){toast('Gerber okunamadı: '+(err.message||err));return;}
    var rings=[];
    [r.top,r.bottom].forEach(function(l){if(l)l.rings.forEach(function(q){rings.push(q);});});
    r.holes.forEach(function(h){rings.push([[h.x-h.d/2,h.y-h.d/2],[h.x+h.d/2,h.y+h.d/2]]);});
    if(!r.outline.length&&!rings.length){toast('PCB geometrisi bulunamadı. ZIP içinde bakır, kart kenarı veya delik dosyası olmalı.');return;}
    PM={r:r,id:Date.now(),files:fl.length,fl:fl,force:{},sample:!!pre};S.pcb.rot=0;PM.r0=r;S.pcb.mill.tabAuto=true;S.pcb.mill.tabPos=[];V.tabEdit=false;
    var U2=S.pcb.use,as0=pcbAutoSides(r);
    U2.top=as0.top;U2.bottom=as0.bottom;
    if(r.top&&r.bottom&&S.pcb.first!=='top'&&S.pcb.first!=='bottom')S.pcb.first='bottom';
    S.pcb.groups={};
    V.pstage=null;PCBG=null;PV.fit='stock';pcbSave();
    if(V.mode!=='pcb')setMode('pcb');else{pcbApply();if(V.page!=='draw')setPage('draw');}
    V.tab='pfile';V.tabs.draw='pfile';renderPanel();pcbView(true);
    var have=[r.top?'üst bakır':'',r.bottom?'alt bakır':'',r.outline.length?'kart kenarı':'',r.holes.length?r.holes.length+' delik':''].filter(Boolean).join(', ');
    if(pre)return;
    pcbStore();
    toast('PCB okundu: '+have+'.');
    setTimeout(pcbEarlyCheck,700);
    if(r.notes.length)setTimeout(function(){toast(r.notes.join(' '));},3200);
  }).catch(function(err){toast(err.message||'PCB dosyası açılamadı.');});
}


/* --- Örnek Gerber (ayarları denemek için) --- */
function pcbSampleFiles(){
  var c=function(v){return Math.round(v*10000);},pad=[],P=function(x,y){return 'X'+c(x)+'Y'+c(y)+'D03*';};
  function trk(pts){var o=[];pts.forEach(function(q,i){o.push('X'+c(q[0])+'Y'+c(q[1])+(i?'D01*':'D02*'));});return o.join('\n');}
  var hd=function(fn){return 'G04 Talas ornek kart*\n%TF.FileFunction,'+fn+'*%\n%FSLAX34Y34*%\n%MOMM*%\n%LPD*%\n';};
  var ic=[];for(var i=0;i<4;i++){ic.push([15,10+i*2.54]);ic.push([22.62,10+i*2.54]);}
  var thd=ic.concat([[5,5],[5,7.54],[8,22],[8,25]]),vias=[[35,6],[33,24]];
  var flash=function(a,list){return '%ADD10C,1.7*%\n%ADD11R,1.6X1.2*%\n%ADD12C,1.0*%\n'+'D'+a+'*\n';};
  var top=hd('Copper,L1,Top')+'%ADD10C,1.7*%\n%ADD11R,1.6X1.2*%\n%ADD12C,1.0*%\n%ADD13C,0.3*%\n%ADD14C,0.5*%\nD10*\n'+thd.map(function(q){return P(q[0],q[1]);}).join('\n')+
    '\nD11*\n'+P(28,22)+'\n'+P(31,22)+'\n'+P(33,24)+'\nD12*\n'+vias.map(function(q){return P(q[0],q[1]);}).join('\n')+
    '\nD13*\n'+trk([[15,10],[10,10],[10,5],[5,5]])+'\n'+trk([[15,17.62],[12,17.62],[12,25],[8,25]])+'\n'+trk([[22.62,17.62],[31,17.62],[31,22]])+
    '\nD14*\n'+trk([[22.62,10],[28,10],[28,22]])+'\n'+trk([[33,24],[35,6]])+'\nM02*\n';
  var bot=hd('Copper,L2,Bot')+'%ADD10C,1.7*%\n%ADD12C,1.0*%\n%ADD13C,0.3*%\nD10*\n'+thd.map(function(q){return P(q[0],q[1]);}).join('\n')+
    '\nD12*\n'+vias.map(function(q){return P(q[0],q[1]);}).join('\n')+
    '\nD13*\n'+trk([[22.62,12.54],[26,12.54],[26,6],[35,6]])+'\n'+trk([[15,15.08],[9,15.08],[9,22],[8,22]])+'\n'+trk([[5,7.54],[12,7.54],[12,12.54],[15,12.54]])+'\nM02*\n';
  var out=hd('Profile,NP')+'%ADD10C,0.1*%\nD10*\n'+trk([[0,0],[40,0],[40,30],[0,30],[0,0]])+'\nM02*\n';
  var dr=function(fn,tools){var o='M48\n;TF.FileFunction,'+fn+'\nMETRIC,TZ\n';tools.forEach(function(t,i){o+='T'+(i+1)+'C'+t.d.toFixed(3)+'\n';});o+='%\n';tools.forEach(function(t,i){o+='T'+(i+1)+'\n';t.p.forEach(function(q){o+='X'+q[0].toFixed(3)+'Y'+q[1].toFixed(3)+'\n';});(t.s||[]).forEach(function(q){o+='X'+q[0][0].toFixed(3)+'Y'+q[0][1].toFixed(3)+'G85X'+q[1][0].toFixed(3)+'Y'+q[1][1].toFixed(3)+'\n';});});return o+'M30\n';};
  return [
    {name:'ornek-F_Cu.gtl',text:top},{name:'ornek-B_Cu.gbl',text:bot},{name:'ornek-Edge_Cuts.gm1',text:out},
    {name:'ornek-PTH.drl',text:dr('Plated,1,2,PTH',[{d:0.8,p:thd},{d:0.5,p:vias}])},
    {name:'ornek-NPTH.drl',text:dr('NonPlated,1,2,NPTH',[{d:3.2,p:[[3,3],[37,3],[3,27],[37,27]]},{d:2,p:[],s:[[[18,26.5],[26,26.5]]]}])}
  ];
}
function pcbLoadSample(){pcbLoadFiles(null,pcbSampleFiles());}
/* Yüklenen Gerber telefonda saklanır: uygulama kapanıp açılınca örnek kart değil, kendi kartın gelir */
function pcbDb(mode,fn){
  return new Promise(function(res){
    try{
      var o=indexedDB.open('talas',1);
      o.onupgradeneeded=function(){o.result.createObjectStore('kv');};
      o.onerror=function(){res(null);};
      o.onsuccess=function(){var db=o.result,tx=db.transaction('kv',mode),rq=fn(tx.objectStore('kv'));tx.oncomplete=function(){db.close();res(rq.result);};tx.onerror=function(){db.close();res(null);};};
    }catch(e){res(null);}
  });
}
function pcbStore(){if(PM&&PM.fl&&!PM.sample)pcbDb('readwrite',function(st){return st.put({fl:PM.fl,force:PM.force},'pcb');});}
function pcbForget(){pcbDb('readwrite',function(st){return st.delete('pcb');});}
async function pcbRestoreOrSample(){
  var o=await pcbDb('readonly',function(st){return st.get('pcb');});
  if(PM||V.mode!=='pcb')return;
  if(o&&o.fl&&window.ClipperLib){
    try{
      var force=o.force||{},r=CNC.pcbBuild(o.fl.map(function(f){return {name:f.name,text:f.text,force:force[f.name]||null};}));
      PM={r:r,id:Date.now(),files:o.fl.length,fl:o.fl,force:force,sample:false};PM.r0=r;pcbRotApply();
      V.pstage=null;PCBG=null;PV.fit='stock';pcbApply();renderPanel();pcbView(true);render();return;
    }catch(e){}
  }
  pcbLoadSample();
}
function pcbIsVia(h){return !!(h.via||(h.plated&&h.d<=S.pcb.drill.viaMax));}
function pcbRebuild(name,role){
  if(!PM||!PM.fl)return;
  if(role==='auto')delete PM.force[name];else PM.force[name]=role;
  var r;
  try{r=CNC.pcbBuild(PM.fl.map(function(f){return {name:f.name,text:f.text,force:PM.force[f.name]||null};}));}catch(err){toast('Gerber okunamadı: '+(err.message||err));return;}
  PM.r0=r;PM.r=r;PM._vor=null;pcbRotApply();
  var U=S.pcb.use;U.top=!!r.top;U.bottom=!!r.bottom;
  S.pcb.groups={};V.pstage=null;PCBG=null;PV.fit='stock';pcbSave();pcbStore();pcbApply();renderPanel();pcbView(true);
  toast('Katman rolü güncellendi: '+(r.top?'üst bakır, ':'')+(r.bottom?'alt bakır, ':'')+(r.outline.length?'kart kenarı, ':'')+r.holes.length+' delik.');
}
var PROLE_OPT=[['auto','Otomatik'],['top','Üst bakır'],['bottom','Alt bakır'],['outline','Kart kenarı'],['drillP','Delik (kaplamalı)'],['drillN','Delik (kaplamasız)'],['skip','Yok say']];
/* --- Kart geometrisi ve kütük yerleşimi --- */
function pcbRotModel(r,deg){
  var a=((deg%360)+360)%360;if(!a)return r;
  var rad=a*Math.PI/180,ca=Math.cos(rad),sa=Math.sin(rad);if(a%90===0){ca=Math.round(ca);sa=Math.round(sa);}
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  function sc(p){mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);mny=Math.min(mny,p[1]);mxy=Math.max(mxy,p[1]);}
  [r.top,r.bottom].forEach(function(l){if(l)l.rings.forEach(function(q){q.forEach(sc);});});
  r.outline.forEach(function(q){q.forEach(sc);});r.holes.forEach(function(h){sc([h.x,h.y]);});r.slots.forEach(function(s){sc(s.a);sc(s.b);});
  var cx=(mnx+mxx)/2,cy=(mny+mxy)/2;
  function R(p){var dx=p[0]-cx,dy=p[1]-cy;return [cx+dx*ca-dy*sa,cy+dx*sa+dy*ca];}
  var o=Object.assign({},r);
  ['top','bottom'].forEach(function(k){if(r[k])o[k]=Object.assign({},r[k],{rings:r[k].rings.map(function(q){return q.map(R);})});});
  o.outline=r.outline.map(function(q){return q.map(R);});
  o.holes=r.holes.map(function(h){var p=R([h.x,h.y]);return Object.assign({},h,{x:p[0],y:p[1]});});
  o.slots=r.slots.map(function(s){return Object.assign({},s,{a:R(s.a),b:R(s.b)});});
  o._rc=[cx,cy,ca,sa];
  return o;
}
function pcbRotApply(){
  if(!PM)return;
  if(!PM.r0)PM.r0=PM.r;
  PM._rot=+S.pcb.rot||0;PM.r=pcbRotModel(PM.r0,PM._rot);PM._rc=PM.r._rc||null;
  PM._vor=null;PM._drc=null;PM.id=Date.now();PCBG=null;
}
function pcbFwd(p){var c=PM&&PM._rc;if(!c)return p;var dx=p[0]-c[0],dy=p[1]-c[1];return [c[0]+dx*c[2]-dy*c[3],c[1]+dx*c[3]+dy*c[2]];}
function pcbInv(p){var c=PM&&PM._rc;if(!c)return p;var dx=p[0]-c[0],dy=p[1]-c[1];return [c[0]+dx*c[2]+dy*c[3],c[1]-dx*c[3]+dy*c[2]];}
function pcbSnapRing(ring,q){
  var best=null,bd=1e18,n=ring.length,i;
  for(i=0;i<n;i++){var a=ring[i],b=ring[(i+1)%n],dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy,t=l2?Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dy)/l2)):0,px=a[0]+t*dx,py=a[1]+t*dy,d=Math.hypot(q[0]-px,q[1]-py);if(d<bd){bd=d;best=[px,py];}}
  return best||q;
}
function pcbManualTabs(ring,T,mir){return (S.pcb.mill.tabPos||[]).map(function(g){return pcbSnapRing(ring,T(pcbFwd(g),mir));});}
function tabUi(){
  var m=S.pcb.mill,n=(m.tabPos||[]).length;
  return '<div class="actions" style="margin-top:6px"><button class="btn sm" data-act="pcbtab:edit" aria-pressed="'+(!!V.tabEdit)+'">'+(V.tabEdit?'Düzenlemeyi bitir':'Köprüleri haritada düzenle')+'</button><button class="btn sm" data-act="pcbtab:auto">Otomatik</button><button class="btn sm" data-act="pcbtab:clear">Hepsini sil</button></div>'+(V.tabEdit?'<div class="note" style="margin-top:6px">Haritada kart kenarına <b>tıkla</b> = köprü ekle, köprünün üstüne tıkla = sil. Sürükleyince harita kayar. Köprü sayısı: <b id="tabCnt">'+(m.tabAuto===false?n:m.tabN)+'</b></div>':'')+(m.tabAuto===false&&!n?'<div class="warn" style="margin-top:6px">Hiç köprü yok: kart kesim bitince serbest kalır ve freze altına kaçabilir.</div>':'');
}
function pcbTabClick(cx,cy){
  var sv=$('#pcbv'),r=sv.getBoundingClientRect(),X=(cx-r.left-PV.tx)/PV.z,Y=(PV.ty-(cy-r.top))/PV.z,st=pcbCur(),P=S.pcb;
  if(!PM||!st)return;
  if(!st.def.cut){toast('Köprüleri "Kart kenarı ve oluklar" aşamasında düzenle.');return;}
  if(!P.mill.tabs){toast('Önce "Kırılma köprüleri bırak" kutusunu işaretle.');return;}
  var M=PM.r;if(!M.outline.length){toast('Kart kenarı yok; köprü konamaz.');return;}
  var L=pcbLayout(),b=L.bs,mir=st.def.side==='bottom',oxv=pcbOx(L,st.def.id);
  function T(p){var xl=p[0]-b.mnx;if(mir)xl=b.w-xl;return [oxv+xl,L.oy+(p[1]-b.mny)];}
  function Ti(q){var xl=q[0]-oxv;if(mir)xl=b.w-xl;return [xl+b.mnx,q[1]-L.oy+b.mny];}
  var ring=M.outline[0].map(T);
  if(P.mill.tabAuto!==false){P.mill.tabPos=pcbTabPoints(ring,P.mill.tabN).map(function(q){return pcbInv(Ti(q));});P.mill.tabAuto=false;}
  var pos=P.mill.tabPos.map(function(g){return T(pcbFwd(g));}),tol=14/PV.z,k=-1,bd=1e18;
  pos.forEach(function(q,i){var d=Math.hypot(q[0]-X,q[1]-Y);if(d<bd){bd=d;k=i;}});
  if(k>=0&&bd<=Math.max(tol,P.mill.tabW/2))P.mill.tabPos.splice(k,1);
  else{
    var sn=pcbSnapRing(ring,[X,Y]);
    if(Math.hypot(sn[0]-X,sn[1]-Y)>Math.max(tol*1.5,2)){toast('Köprüyü kart kenarına yakın bir yere koy.');return;}
    P.mill.tabPos.push(pcbInv(Ti(sn)));
  }
  var el=$('#tabCnt');if(el)el.textContent=P.mill.tabPos.length;
  pcbTouch(false);
}
function pcbAutoSides(r){
  var tp=!!r.top,bt=!!r.bottom;
  if(tp&&bt){var st=r.top.nStroke||0,sb=r.bottom.nStroke||0;return (st>0&&sb===0)?{top:true,bottom:false}:{top:false,bottom:true};}
  return {top:tp,bottom:bt};
}
function pcbQuickCard(){
  if(!PM)return '';
  var P=S.pcb,u=P.use,M=PM.r,L=pcbLayout(),two=pcbTwo(),both=!!(M.top&&M.bottom),cur=two?'both':(u.bottom?'bottom':'top');
  function sb(v,x){return '<button data-act="pcbsides:'+v+'" aria-pressed="'+(cur===v)+'">'+x+'</button>';}
  return '<div><h3>Hızlı başlat</h3>'
    +'<div style="margin:3px 0"><b>Kart:</b> '+L.bs.w.toFixed(1)+' × '+L.bs.h.toFixed(1)+' mm'+(M.outline.length?'':' · <span style="color:var(--danger)">kart kenarı bulunamadı</span>')+' · yön '+(+P.rot||0)+'°</div>'
    +'<div class="seg five" style="margin:6px 0"><button data-act="pcbrot:-90">↺ 90°</button><button data-act="pcbrot:90">↻ 90°</button><button data-act="pcbrot:180">180°</button><button data-act="pcbrot:fit">Uzun kenar X</button><button data-act="pcbrot:0">Sıfırla</button></div>'
    +(both?'<div class="seg" style="margin:6px 0">'+sb('bottom','Alt yüz')+sb('top','Üst yüz')+sb('both','Çift yüz')+'</div>':'<div style="margin:3px 0"><b>Yüz:</b> tek yüz ('+(u.bottom?'alt':'üst')+')</div>')
    +'<div class="note" style="margin:6px 0">Uç: <b>V '+P.iso.angle+'° / '+P.iso.tip+' mm</b> · derinlik <b>'+P.iso.depth+' mm</b> · <b>'+P.iso.passes+' paso</b> (örtüşme %'+P.iso.overlap+') · kütük <b>'+P.thick+' mm</b> · köprü <b>'+P.mill.tabN+'</b> adet. <button class="btn sm" data-act="gotab:cam:ptool" style="margin-top:4px">⚙ Uç ve kesim ayarları</button></div>'
    +'<div style="margin:8px 0 2px"><b>Kütük:</b> '+L.W.toFixed(1)+' × '+L.H.toFixed(1)+' mm</div>'
    +pcc('Kütük boyunu karta göre otomatik hesapla','stockAuto',P.stockAuto)
    +'<div class="grid2">'+(P.stockAuto?pf('Kart çevresi boşluk','margin',P.margin,{unit:'mm',min:0,step:0.5})+'<div></div>':pf('Kütük genişlik (X)','stockW',P.stockW,{unit:'mm',min:1})+pf('Kütük yükseklik (Y)','stockH',P.stockH,{unit:'mm',min:1}))+pf('Kütük kalınlığı','thick',P.thick,{unit:'mm',min:0.2,step:0.1})+'<div></div>'+fld('Tablada soldan (X)','wpos','x',D(S.wpos.x),{unit:'mm'})+fld('Tablada alttan (Y)','wpos','y',D(S.wpos.y),{unit:'mm'})+'</div>'
    +'<div class="actions" style="margin-top:6px"><button class="btn sm" data-act="wcorner">Sol alt köşeye yapıştır</button><button class="btn sm" data-act="wcenter">Tablaya ortala</button></div>'
    +'<div style="margin-top:8px">'+pcc('Delikleri aç','use.holes',u.holes)+pcc('Kart kenarını kes','use.outline',u.outline)+pcc('Kırılma köprüleri bırak','mill.tabs',P.mill.tabs)+'<button class="btn sm" data-act="pcbtab:edit" style="margin-top:4px">Köprüleri haritada düzenle</button> <button class="btn sm" data-act="pcbquick:preflight" style="margin-top:4px">Ön kontrol listesi</button></div>'
    +'<div class="actions" style="margin-top:8px"><button class="btn primary" data-act="pcbquick:send">Makineye gönder</button><button class="btn" data-act="pcbquick:sim">Simülasyona gönder</button></div></div>';
}
function pcbShowPath(){
  pcbApply();V.pv=true;V.pcbShow=true;V.simN=null;V.simObj=null;
  V.view=V.page==='sim'?(V.simView||'mat'):'path';
  render();renderPv();
  requestAnimationFrame(function(){fit();renderPv();});
}
function pcbGoTab(pg,tab){if(V.page!==pg)setPage(pg);V.tab=tab;renderPages();renderPanel();renderPv();}
function panelPcbMach(){
  var P=S.pcb,u=ul();
  return tblPart()+(PM?pcbStockSection(pcbLayout(),PM.r,true):'')+
    '<div><h3>Prob ve uç değiştirme</h3><div class="grid2">'+
      fld('Plaka kalınlığı','probe','thick',D(S.probe.thick),{unit:u})+
      fld('Prob hızı','probe','feed',D(S.probe.feed),{unit:u+'/dk'})+
      fld('Azami iniş','probe','depth',D(S.probe.depth),{unit:u})+
      pf('Güvenli Z yüksekliği','safeZ',P.safeZ,{unit:'mm',min:0.5,step:0.5})+
      pf('Uç değiştirme Z yüksekliği','tcZ',+P.tcZ||25,{unit:'mm',min:5,step:5})+
    '</div><div class="note" style="margin-top:6px">Z-probe parçaya dokununca o konumda kalır, Z0 onay / ince ayar (Z+/Z− mm) penceresini açar. Pencere kapanınca height mapping sorulur.</div></div>'+
    '<div><h3>Yükseklik haritası (height mapping)</h3><div class="grid2">'+
      fld('Mesafe aralığı (adım)','hmcfg','step',D(S.hmcfg.step),{unit:u,min:2})+
      fld('Harita güvenli yüksekliği','hmcfg','clear',D(S.hmcfg.clear),{unit:u})+
      fld('Azami iniş (Z0 altı)','hmcfg','depth',D(S.hmcfg.depth),{unit:u})+
      fld('Prob hızı','hmcfg','feed',D(S.hmcfg.feed),{unit:u+'/dk'})+
    '</div><div style="margin-top:8px">'+pcc('Her yüz için yükseklik haritası çıkar ve uygula','useHm',P.useHm)+'</div>'+
    '<div class="note" style="margin-top:6px">Tarama PCB kart boyutunda bu mesafe aralığıyla yapılır. Bitince uç önce güvenli Z\'ye çıkar, sonra X0 Y0 noktasına döner ve probları sökme uyarısı verilir.</div></div>'+
    '<div><h3>Hizalama (pim) ve 2. yüz kalibrasyonu</h3><div class="grid2">'+
      pf('Pim deliği çapı','align.d',P.align.d,{unit:'mm',min:1,step:0.5})+
      pf('Karttan uzaklık','align.dist',P.align.dist,{unit:'mm',min:2,step:0.5})+
      pf('Ek derinlik (altlığa)','align.extra',P.align.extra,{unit:'mm',min:0,step:0.1})+
      pf('Dalma hızı','align.plunge',P.align.plunge,{unit:'mm/dk'})+
      pf('Yön kaydırması (Y)','align.off',P.align.off==null?0:P.align.off,{unit:'mm',min:0,step:0.5})+
      '<span></span>'+
      pf('2. yüz kayma düzeltmesi X','align.cx',P.align.cx||0,{unit:'mm',step:0.01})+
      pf('2. yüz kayma düzeltmesi Y','align.cy',P.align.cy||0,{unit:'mm',step:0.01})+
    '</div><div class="note" style="margin-top:6px">Çift yüzlü kartta kütük çevrilince pimlere oturur. İki yüz arasında kaçma görürsen düzeltme X/Y değerlerini buraya gir.</div></div>'+
    '<div><h3>G-code</h3>'+chk('Yayları G2/G3 olarak yaz (satır sayısını düşürür)','set','arcs',S.set.arcs!==false)+'</div>'+
    panelCal();
}
function pcbSideSel(){
  var u=S.pcb.use,m=u.top&&u.bottom?'both':u.bottom?'bottom':u.top?'top':'both';
  function b(v,x){return '<button data-act="pcbsides:'+v+'" aria-pressed="'+(m===v)+'">'+x+'</button>';}
  return '<div><h3>Kazınacak yüz</h3><div class="seg">'+b('both','Çift yüz')+b('bottom','Sadece alt')+b('top','Sadece üst')+'</div><div class="note" style="margin-top:6px">Tek yüz seçersen hizalama (pim) deliği açılmaz ve kütüğü çevirme adımı olmaz. Bir yüzde yalnızca pad varsa (iz yoksa) tek yüz seç.</div></div>';
}
function pcbBBox(){
  var M=PM.r,mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  function add(p){if(p[0]<mnx)mnx=p[0];if(p[0]>mxx)mxx=p[0];if(p[1]<mny)mny=p[1];if(p[1]>mxy)mxy=p[1];}
  if(M.outline.length)M.outline[0].forEach(add);
  else{
    [M.top,M.bottom].forEach(function(l){if(l)l.rings.forEach(function(q){q.forEach(add);});});
    M.holes.forEach(function(h){add([h.x-h.d/2,h.y-h.d/2]);add([h.x+h.d/2,h.y+h.d/2]);});
    if(S.pcb.rectOutline&&mxx>mnx){mnx-=2;mny-=2;mxx+=2;mxy+=2;}
  }
  return {mnx:mnx,mny:mny,mxx:mxx,mxy:mxy,w:mxx-mnx,h:mxy-mny};
}
function pcbTwo(){var u=S.pcb.use;return !!(PM&&PM.r.top&&PM.r.bottom&&u.top&&u.bottom);}
function pcbArr(){var A=S.pcb.array||{},nx=Math.max(1,Math.min(20,Math.round(+A.nx||1))),ny=Math.max(1,Math.min(20,Math.round(+A.ny||1)));return {nx:nx,ny:ny,gx:Math.max(0,+A.gx||0),gy:Math.max(0,+A.gy||0)};}
function pcbLayout(){
  var P=S.pcb,bs=PM?pcbBBox():{mnx:0,mny:0,mxx:0,mxy:0,w:0,h:0},two=pcbTwo()&&P.use.align,W,H;
  var arr=pcbArr();arr.px=bs.w+arr.gx;arr.py=bs.h+arr.gy;
  var b=Object.assign({},bs,{w:arr.nx*bs.w+(arr.nx-1)*arr.gx,h:arr.ny*bs.h+(arr.ny-1)*arr.gy});
  if(P.stockAuto&&PM){
    W=b.w+2*(two?(P.align.dist+P.align.d/2+3):P.margin);
    H=b.h+2*P.margin;
  }else{W=Math.max(P.stockW,b.w);H=Math.max(P.stockH,b.h);}
  var ox=(W-b.w)/2,oy=(H-b.h)/2,flip=pcbTwo();
  if(!P.stockAuto&&P.placeManual&&PM){ox=+P.offX||0;oy=+P.offY||0;}
  var ox2=W-b.w-ox;
  var warn=[];
  if(PM&&(ox<-1e-6||oy<-1e-6||ox+b.w>W+1e-6||oy+b.h>H+1e-6))warn.push('Kart kütük ölçüsünün dışına taşıyor.');
  var hD=Math.max(W/2-ox,ox+b.w-W/2)+P.align.dist,hx1=W/2-hD,hx2=W/2+hD;
  if(two&&(hx1-P.align.d/2<-1e-6||hx2+P.align.d/2>W+1e-6))warn.push('Hizalama delikleri kütüğün dışında kalıyor. Kütüğü büyüt veya karttan uzaklığı azalt.');
  var aoff=Math.max(0,+P.align.off||0),hy=oy+b.h/2+aoff;
  if(two&&(hy+P.align.d/2>H+1e-6||hy-P.align.d/2<-1e-6)){warn.push('Pim deliklerinin yön kaydırması kütüğün dışına çıkıyor. Kaydırmayı azalt veya kütüğü büyüt.');}
  return {b:b,bs:bs,arr:arr,W:W,H:H,ox:ox,ox2:ox2,oy:oy,flip:flip,warn:warn,align:two,hx1:hx1,hx2:hx2,hy:hy,aoff:aoff};
}
function pcbOx(L,id){return (L.flip&&id!=='s1')?L.ox2:L.ox;}
function pcbHKey(d){var m=+S.pcb.drill.merge||0;return m>0?(Math.ceil((d-0.003)/m)*m).toFixed(2):d.toFixed(2);}
function pcbHoleGroups(){
  var g={};
  PM.r.holes.forEach(function(h){
    var k=pcbHKey(h.d);if(!g[k])g[k]={key:k,d:+k,n:0,via:0,pth:0};
    g[k].n++;if(pcbIsVia(h))g[k].via++;else g[k].pth++;
  });
  return Object.keys(g).map(function(k){return g[k];}).sort(function(a,b){return a.d-b.d;});
}
function pcbTabPoints(ring,n){
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  ring.forEach(function(p){mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);mny=Math.min(mny,p[1]);mxy=Math.max(mxy,p[1]);});
  var cx=(mnx+mxx)/2,cy=(mny+mxy)/2,w=mxx-mnx,h=mxy-mny,pts;
  n=Math.max(0,Math.round(n));if(!n)return [];
  var bot=[cx,mny],rgt=[mxx,cy],top=[cx,mxy],lft=[mnx,cy];
  if(n<=4){
    pts=n===1?[bot]:n===2?(w>=h?[bot,top]:[lft,rgt]):n===3?(w>=h?[bot,top,lft]:[lft,rgt,bot]):[bot,rgt,top,lft];
  }else{
    var L=[0],i;for(i=1;i<ring.length;i++)L.push(L[i-1]+Math.hypot(ring[i][0]-ring[i-1][0],ring[i][1]-ring[i-1][1]));
    var tot=L[L.length-1],s0=0,bd=1e18;
    ring.forEach(function(p,k){var d=Math.hypot(p[0]-bot[0],p[1]-bot[1]);if(d<bd){bd=d;s0=L[k];}});
    pts=[];for(i=0;i<n;i++){
      var s=(s0+i*tot/n)%tot,k=1;while(k<L.length-1&&L[k]<s)k++;
      var a=ring[k-1],b2=ring[k],sg=L[k]-L[k-1],t=sg>0?(s-L[k-1])/sg:0;
      pts.push([a[0]+(b2[0]-a[0])*t,a[1]+(b2[1]-a[1])*t]);
    }
  }
  return pts;
}

/* --- Aşamalar ve G-code üretimi --- */
function pcbStageDefs(){
  var P=S.pcb,u=P.use,M=PM.r,hasTop=!!M.top&&u.top,hasBot=!!M.bottom&&u.bottom,defs=[],sides=[];
  if(hasTop&&hasBot){var f=P.first==='top'?'top':'bottom';sides=[f,f==='top'?'bottom':'top'];}
  else if(hasTop)sides=['top'];else if(hasBot)sides=['bottom'];
  sides.forEach(function(sd,i){
    var al=i===0&&sides.length===2&&!!u.align;
    defs.push({id:'s'+(i+1),name:(sd==='top'?'Üst':'Alt')+' yüz kazıma'+(al?' ve hizalama delikleri':''),side:sd,iso:true,align:al});
  });
  var last=sides.length?sides[sides.length-1]:'top';
  if(u.holes)defs.push({id:'sh',name:'Delikler',side:last,holes:true});
  if(u.via)defs.push({id:'sv',name:'Via delikleri',side:last,vias:true});
  if(u.outline||u.slots||u.holes)defs.push({id:'sc',name:'Kart kenarı ve oluklar',side:last,cut:true});
  defs.forEach(function(d,i){d.title=(i+1)+'. '+d.name;});
  return defs;
}
function pcbShape(rgs,name,cutO,T,mir){
  var tr=rgs.map(function(q){return q.map(function(p){return T(p,mir);});}),x0=1e18,y0=1e18,x1=-1e18,y1=-1e18;
  tr.forEach(function(q){q.forEach(function(p){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1]);});});
  var w=Math.max(1e-6,x1-x0),h=Math.max(1e-6,y1-y0);
  var sh=newShape('path',x0,y0,w,h,{name:name,sub:tr.map(function(q){return {closed:true,pts:q.map(function(p){return [(p[0]-x0)/w,(p[1]-y0)/h];})};})});
  sh.cut=cutO;sh._rings=tr;return sh;
}

/* ================= Voronoi izolasyon ================= */
function pcbVoronoi(rings,bnd,step){
  var CL=window.ClipperLib,SC=10000;
  if(!CL||!window.Delaunator)return {lines:[],err:'Voronoi kütüphanesi yok.'};
  var c=new CL.Clipper(),tree=new CL.PolyTree();
  c.AddPaths(rings.map(function(r){return r.map(function(q){return {X:Math.round(q[0]*SC),Y:Math.round(q[1]*SC)};});}),CL.PolyType.ptSubject,true);
  c.Execute(CL.ClipType.ctUnion,tree,CL.PolyFillType.pftNonZero,CL.PolyFillType.pftNonZero);
  var isl=[],nid=0;
  (function walk(node,cur){
    node.Childs().forEach(function(ch){
      var id=cur;
      if(!ch.IsHole()){id=nid++;}
      isl.push({id:id,ring:ch.Contour().map(function(q){return [q.X/SC,q.Y/SC];})});
      walk(ch,id);
    });
  })(tree,-1);
  if(nid<2)return {lines:[],islands:nid};
  var per=0;isl.forEach(function(o){var r=o.ring,i;for(i=0;i<r.length;i++){var q=r[(i+1)%r.length];per+=Math.hypot(q[0]-r[i][0],q[1]-r[i][1]);}});
  var st=Math.max(step,per/220000),X=[],Y=[],ID=[];
  isl.forEach(function(o){
    var r=o.ring,i,n=r.length;
    for(i=0;i<n;i++){
      var a=r[i],b=r[(i+1)%n],L=Math.hypot(b[0]-a[0],b[1]-a[1]),k=Math.max(1,Math.ceil(L/st)),j;
      for(j=0;j<k;j++){X.push(a[0]+(b[0]-a[0])*j/k);Y.push(a[1]+(b[1]-a[1])*j/k);ID.push(o.id);}
    }
  });
  var bx0=bnd.x0,bx1=bnd.x1,by0=bnd.y0,by1=bnd.y1,gm=4,gs=1.0,x,y;
  for(x=bx0-gm;x<=bx1+gm+1e-9;x+=gs){X.push(x);Y.push(by0-gm);ID.push(-1);X.push(x);Y.push(by1+gm);ID.push(-1);}
  for(y=by0-gm+gs;y<by1+gm;y+=gs){X.push(bx0-gm);Y.push(y);ID.push(-1);X.push(bx1+gm);Y.push(y);ID.push(-1);}
  var n=X.length,co=new Float64Array(n*2),i;
  for(i=0;i<n;i++){co[2*i]=X[i];co[2*i+1]=Y[i];}
  var d=new window.Delaunator(co),T=d.triangles,H=d.halfedges,nt=T.length/3,CX=new Float64Array(nt),CY=new Float64Array(nt),t;
  for(t=0;t<nt;t++){
    var a0=T[3*t],b0=T[3*t+1],c0=T[3*t+2],ax=co[2*a0],ay=co[2*a0+1],bx=co[2*b0]-ax,by=co[2*b0+1]-ay,cx=co[2*c0]-ax,cy=co[2*c0+1]-ay,dd=2*(bx*cy-by*cx);
    if(Math.abs(dd)<1e-12){CX[t]=ax;CY[t]=ay;continue;}
    var b2=bx*bx+by*by,c2=cx*cx+cy*cy;
    CX[t]=ax+(cy*b2-by*c2)/dd;CY[t]=ay+(bx*c2-cx*b2)/dd;
  }
  var adj={},e,deg={};
  function add(p,q){(adj[p]=adj[p]||[]).push(q);(adj[q]=adj[q]||[]).push(p);}
  for(e=0;e<H.length;e++){
    var o=H[e];if(o<0||e>o)continue;
    var pa=T[e],pb=T[e%3===2?e-2:e+1],ia=ID[pa],ib=ID[pb];
    if(ia===ib||ia<0||ib<0)continue;
    var t1=(e/3)|0,t2=(o/3)|0;
    if(t1===t2)continue;
    var in1=CX[t1]>=bx0&&CX[t1]<=bx1&&CY[t1]>=by0&&CY[t1]<=by1,in2=CX[t2]>=bx0&&CX[t2]<=bx1&&CY[t2]>=by0&&CY[t2]<=by1;
    if(!in1&&!in2)continue;
    add(t1,t2);
  }
  /* kenarları birleştir: dal noktalarında kır */
  var seen={},lines=[],k;
  function key(a,b){return a<b?a+'_'+b:b+'_'+a;}
  function walkFrom(s,nx){
    var pts=[[CX[s],CY[s]]],prev=s,cur=nx;seen[key(s,nx)]=1;
    for(;;){
      pts.push([CX[cur],CY[cur]]);
      var nb=adj[cur]||[];
      if(nb.length!==2)break;
      var nxt=nb[0]===prev?nb[1]:nb[0];
      if(seen[key(cur,nxt)])break;
      seen[key(cur,nxt)]=1;prev=cur;cur=nxt;
    }
    return pts;
  }
  var ks=Object.keys(adj);
  ks.forEach(function(s){s=+s;if((adj[s]||[]).length===2)return;adj[s].forEach(function(q){if(!seen[key(s,q)])lines.push(walkFrom(s,q));});});
  ks.forEach(function(s){s=+s;(adj[s]||[]).forEach(function(q){if(!seen[key(s,q)])lines.push(walkFrom(s,q));});});
  /* sınır kutusuna kırp, sadeleştir */
  var out=[];
  lines.forEach(function(pl){
    var cur=[];
    function flush(){if(cur.length>1)out.push(cur);cur=[];}
    var i2;
    for(i2=0;i2<pl.length-1;i2++){
      var p=pl[i2],q=pl[i2+1],seg=pcbClipSeg(p,q,bx0,by0,bx1,by1);
      if(!seg){flush();continue;}
      if(!cur.length||Math.hypot(cur[cur.length-1][0]-seg[0][0],cur[cur.length-1][1]-seg[0][1])>1e-6){flush();cur.push(seg[0]);}
      cur.push(seg[1]);
      if(seg[1]!==q){flush();}
    }
    flush();
  });
  var res=out.map(function(l){return CNC.rdp(l,0.01);}).filter(function(l){return l.length>1;});
  return {lines:res,islands:nid,points:n};
}
function pcbClipSeg(p,q,x0,y0,x1,y1){
  var dx=q[0]-p[0],dy=q[1]-p[1],t0=0,t1=1,pp=[-dx,dx,-dy,dy],qq=[p[0]-x0,x1-p[0],p[1]-y0,y1-p[1]],i;
  for(i=0;i<4;i++){
    if(Math.abs(pp[i])<1e-15){if(qq[i]<0)return null;}
    else{var r=qq[i]/pp[i];if(pp[i]<0){if(r>t1)return null;if(r>t0)t0=r;}else{if(r<t0)return null;if(r<t1)t1=r;}}
  }
  return [t0<=0?p:[p[0]+t0*dx,p[1]+t0*dy],t1>=1?q:[p[0]+t1*dx,p[1]+t1*dy]];
}
function pcbShapeOpen(lines,name,cutO,T,mir){
  var tr=lines.map(function(q){return q.map(function(p){return T(p,mir);});}),x0=1e18,y0=1e18,x1=-1e18,y1=-1e18;
  tr.forEach(function(q){q.forEach(function(p){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1]);});});
  var w=Math.max(1e-6,x1-x0),h=Math.max(1e-6,y1-y0);
  var sh=newShape('path',x0,y0,w,h,{name:name,sub:tr.map(function(q){return {closed:false,pts:q.map(function(p){return [(p[0]-x0)/w,(p[1]-y0)/h];})};})});
  sh.cut=cutO;sh._rings=tr;return sh;
}

function pcbDRC(rings,W){
  var SC=10000,CL=window.ClipperLib;if(!CL||!(W>0))return {n:0,pts:[]};
  var sub=rings.map(function(r){return r.map(function(q){return {X:Math.round(q[0]*SC),Y:Math.round(q[1]*SC)};});});
  var c=new CL.Clipper(),U=new CL.Paths();c.AddPaths(sub,CL.PolyType.ptSubject,true);c.Execute(CL.ClipType.ctUnion,U,CL.PolyFillType.pftNonZero,CL.PolyFillType.pftNonZero);
  var g=W/2*SC;
  var o1=new CL.ClipperOffset(2,0.003*SC),P1=new CL.Paths();o1.AddPaths(U,CL.JoinType.jtRound,CL.EndType.etClosedPolygon);o1.Execute(P1,g);
  var o2=new CL.ClipperOffset(2,0.003*SC),P2=new CL.Paths();o2.AddPaths(P1,CL.JoinType.jtRound,CL.EndType.etClosedPolygon);o2.Execute(P2,-g);
  var d=new CL.Clipper(),R=new CL.Paths();d.AddPaths(P2,CL.PolyType.ptSubject,true);d.AddPaths(U,CL.PolyType.ptClip,true);d.Execute(CL.ClipType.ctDifference,R,CL.PolyFillType.pftNonZero,CL.PolyFillType.pftNonZero);
  var pts=[],n=0;
  R.forEach(function(p){
    var a=Math.abs(CL.Clipper.Area(p))/(SC*SC);if(a<0.012)return;
    var x=0,y=0;p.forEach(function(q){x+=q.X;y+=q.Y;});n++;if(pts.length<40)pts.push([x/p.length/SC,y/p.length/SC]);
  });
  return {n:n,pts:pts};
}

/* --- DRC raporu: boşluk, ince iz, pad halkası, delikler arası et, delik-kenar --- */
var DRCK={gap:'Bakır boşluğu',trace:'İnce iz',ring:'Pad halkası',hh:'Delikler arası et',hedge:'Delik kart kenarına yakın'};
function pcbDrcKey(){var P=S.pcb;return PM.id+'|'+JSON.stringify(P.drc)+'|'+P.drill.bigMax+'|'+P.drill.viaMax+'|'+P.drill.single+'|'+P.drill.singleD+'|'+P.mill.dia+'|'+JSON.stringify(P.use)+'|'+P.iso.tip+'|'+P.iso.angle+'|'+P.iso.depth;}
function pcbDrcRun(){
  var CL=window.ClipperLib;if(!CL||!PM)return null;
  var P=S.pcb,D=P.drc||{gap:0.15,trace:0.15,ring:0.2,hh:0.3,edge:0.5},SC=10000,M=PM.r,items=[],t0=Date.now();
  function toP(r){return r.map(function(q){return {X:Math.round(q[0]*SC),Y:Math.round(q[1]*SC)};});}
  function ar(p){return Math.abs(CL.Clipper.Area(p))/(SC*SC);}
  function per(p){var s=0,i,n=p.length;for(i=0;i<n;i++){var a=p[i],b=p[(i+1)%n];s+=Math.hypot(b.X-a.X,b.Y-a.Y);}return s/SC;}
  function cen(p){var x=0,y=0;p.forEach(function(q){x+=q.X;y+=q.Y;});return [x/p.length/SC,y/p.length/SC];}
  function off(paths,d){var o=new CL.ClipperOffset(2,0.003*SC),s=new CL.Paths();o.AddPaths(paths,CL.JoinType.jtRound,CL.EndType.etClosedPolygon);o.Execute(s,Math.round(d*SC));return s;}
  function bool(a,b,type){var c=new CL.Clipper(),R=new CL.Paths();c.AddPaths(a,CL.PolyType.ptSubject,true);c.AddPaths(b,CL.PolyType.ptClip,true);c.Execute(type,R,CL.PolyFillType.pftNonZero,CL.PolyFillType.pftNonZero);return R;}
  function circ(cx,cy,r){var pts=[],i;for(i=0;i<28;i++){var a=2*Math.PI*i/28;pts.push({X:Math.round((cx+r*Math.cos(a))*SC),Y:Math.round((cy+r*Math.sin(a))*SC)});}return pts;}
  function sumA(paths){var s=0;paths.forEach(function(p){s+=ar(p);});return s;}
  var dep=P.iso.depth,Wc=P.iso.tip+2*dep*Math.tan(P.iso.angle*Math.PI/360),Ug={};
  ['top','bottom'].forEach(function(sd){
    if(!(M[sd]&&P.use[sd]&&M[sd].rings.length))return;
    var U=bool(M[sd].rings.map(toP),[],CL.ClipType.ctUnion);Ug[sd]=U;
    var g=Math.max(D.gap,Wc*0.8);
    var R=bool(off(off(U,g/2),-g/2),U,CL.ClipType.ctDifference);
    R.forEach(function(p){var A=ar(p);if(A<0.012)return;var w=2*A/Math.max(1e-6,per(p)),c=cen(p);if(w>=g*0.98)return;items.push({k:'gap',side:sd,x:c[0],y:c[1],v:w,lim:g});});
    var tt=Math.max(0.02,D.trace);
    var Rt=bool(U,off(off(U,-tt/2),tt/2),CL.ClipType.ctDifference);
    Rt.forEach(function(p){var A=ar(p);if(A<0.006)return;var w=2*A/Math.max(1e-6,per(p)),c=cen(p);if(w>=tt*0.95)return;items.push({k:'trace',side:sd,x:c[0],y:c[1],v:w,lim:tt});});
  });
  // delikler
  var hl=[];
  M.holes.forEach(function(h){
    var via=pcbIsVia(h),big=h.d>P.drill.bigMax;
    if(via?!P.use.via:!P.use.holes)return;
    var gg=P.groups[pcbHKey(h.d)];if(gg&&gg.use===false)return;
    var d=(!big&&P.drill.single&&+P.drill.singleD>0)?+P.drill.singleD:h.d;
    hl.push({x:h.x,y:h.y,d:d,big:big});
  });
  hl.forEach(function(h){
    if(h.big)return;
    Object.keys(Ug).forEach(function(sd){
      var r1=h.d/2+Math.max(0.02,D.ring)+0.05,win=[toP([[h.x-r1,h.y-r1],[h.x+r1,h.y-r1],[h.x+r1,h.y+r1],[h.x-r1,h.y+r1]])];
      var Ul=bool(win,Ug[sd],CL.ClipType.ctIntersection);
      var c0=circ(h.x,h.y,h.d/2),inter=sumA(bool([c0],Ul,CL.ClipType.ctIntersection)),ca=ar(c0);
      if(inter<0.3*ca)return; // bu yüzde delik altında bakır yok
      function inside(r){var cc=circ(h.x,h.y,r);return sumA(bool([cc],Ul,CL.ClipType.ctDifference))<0.0004;}
      var need=h.d/2+D.ring;
      if(inside(need))return;
      var lo=h.d/2,hi=need,v;
      if(!inside(lo))v=0;else{var i;for(i=0;i<6;i++){var mid=(lo+hi)/2;if(inside(mid))lo=mid;else hi=mid;}v=lo-h.d/2;}
      items.push({k:'ring',side:sd,x:h.x,y:h.y,v:v,lim:D.ring,d:h.d});
    });
  });
  hl.sort(function(a,b){return a.x-b.x;});
  var i,j;
  for(i=0;i<hl.length;i++)for(j=i+1;j<hl.length;j++){
    var A=hl[i],B=hl[j];if(B.x-A.x>(A.d+B.d)/2+D.hh+0.01)break;
    var dd=Math.hypot(B.x-A.x,B.y-A.y),wall=dd-(A.d+B.d)/2;
    if(wall<D.hh)items.push({k:'hh',side:'both',x:(A.x+B.x)/2,y:(A.y+B.y)/2,v:wall,lim:D.hh});
  }
  var ol=M.outline.length&&P.use.outline?M.outline[0]:null;
  if(ol&&ol.length>2){
    function pip(x,y){var ins=false,n=ol.length,k,l=n-1;for(k=0;k<n;k++){var a=ol[k],b=ol[l];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])ins=!ins;l=k;}return ins;}
    function dseg(x,y){var m=1e18,n=ol.length,k;for(k=0;k<n;k++){var a=ol[k],b=ol[(k+1)%n],dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy,u=l2?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/l2)):0;m=Math.min(m,Math.hypot(x-a[0]-u*dx,y-a[1]-u*dy));}return m;}
    hl.forEach(function(h){
      if(!pip(h.x,h.y)&&dseg(h.x,h.y)>h.d)return;
      var w=dseg(h.x,h.y)-h.d/2;if(pip(h.x,h.y)&&w<D.edge)items.push({k:'hedge',side:'both',x:h.x,y:h.y,v:w,lim:D.edge});
    });
  }
  var order=['gap','trace','ring','hh','hedge'],cnt={};
  items.sort(function(a,b){return order.indexOf(a.k)-order.indexOf(b.k)||a.v-b.v;});
  var out=[];order.forEach(function(k){var n=0;items.forEach(function(it){if(it.k!==k)return;n++;if(n<=60)out.push(it);});cnt[k]=n;});
  return {key:pcbDrcKey(),items:out,cnt:cnt,total:items.length,ms:Date.now()-t0};
}
function pcbDrcText(it){
  var v=it.v.toFixed(3),l=it.lim.toFixed(2);
  if(it.k==='gap')return 'Boşluk ≈ '+v+' mm (en az '+l+')';
  if(it.k==='trace')return 'İz ≈ '+v+' mm (en az '+l+')';
  if(it.k==='ring')return 'Halka '+(it.v<=0.001?'kopuk':v+' mm')+' (en az '+l+'), Ø'+it.d.toFixed(2);
  if(it.k==='hh')return it.v<0?'Delikler çakışıyor ('+(-it.v).toFixed(2)+' mm)':'Et '+v+' mm (en az '+l+')';
  return 'Kenara '+v+' mm (en az '+l+')';
}
function pcbDrcCard(){
  var P=S.pcb,D=P.drc,r=PM._drc&&PM._drc.key===pcbDrcKey()?PM._drc:null;
  var h='<div><h3>DRC kontrolü</h3><div class="note keep">Aktif eşikler: boşluk <b>'+D.gap+'</b> · iz <b>'+D.trace+'</b> · halka <b>'+D.ring+'</b> · delik–delik <b>'+D.hh+'</b> · delik–kenar <b>'+D.edge+'</b> mm. <button class="btn sm" data-act="gotab:cam:ptool" style="margin-top:4px">⚙ Eşikleri değiştir</button></div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn primary" data-act="pcbdrc:run">Kontrol et</button>'+(r?'<button class="btn" data-act="pcbdrc:toggle">'+(V.drcOn===false?'Haritada göster':'Haritada gizle')+'</button>':'')+'</div>';
  if(!r)return h+'<div class="note" style="margin-top:6px">'+(PM._drc?'Ayarlar değişti, yeniden kontrol et.':'Kartın bakır, delik ve kenar ölçülerini kontrol eder. Sorunlar haritada işaretlenir, listeden tıklayınca yakınlaşır.')+'</div></div>';
  if(!r.total)return h+'<div class="stat" style="margin-top:8px"><b>Sorun bulunamadı</b><small>'+r.ms+' ms</small></div></div>';
  h+='<div class="note keep" style="margin-top:8px"><b>'+r.total+' sorun</b>: '+Object.keys(DRCK).filter(function(k){return r.cnt[k];}).map(function(k){return DRCK[k]+' '+r.cnt[k];}).join(', ')+(r.total>r.items.length?' (her türde en kötü 60 gösterilir)':'')+'</div>';
  var cur='';
  r.items.forEach(function(it,i){
    if(it.k!==cur){cur=it.k;h+='<div style="margin-top:8px;font-weight:600">'+DRCK[cur]+' ('+r.cnt[cur]+')</div>';}
    h+='<button class="btn sm" style="display:flex;width:100%;justify-content:space-between;margin-top:3px'+(V.drcSel===i?';border-color:var(--accent)':'')+'" data-act="pcbdrc:go:'+i+'"><span>'+pcbDrcText(it)+'</span><span style="color:var(--muted)">'+(it.side==='top'?'üst':it.side==='bottom'?'alt':'delik')+' · '+it.x.toFixed(1)+', '+it.y.toFixed(1)+'</span></button>';
  });
  return h+'</div>';
}
function pcbDrcGo(i){
  var r=PM._drc;if(!r||!r.items[i])return;var it=r.items[i];V.drcSel=i;V.drcOn=true;
  if(it.side!=='both'){var tg=pcbStages().filter(function(s){return s.def.side===it.side&&s.def.iso;})[0];if(tg&&tg.def.id!==V.pstage)pcbSetStage(tg.def.id);}
  if(inPcb()){
    var st=pcbCur(),L=pcbLayout(),b=L.bs,mir=st&&st.def.side==='bottom',xl=it.x-b.mnx;if(mir)xl=b.w-xl;
    var X=pcbOx(L,st?st.def.id:'s1')+xl,Y=L.oy+(it.y-b.mny),sv=$('#pcbv'),w=sv.clientWidth||600,hh=sv.clientHeight||400;
    PV.z=Math.max(PV.z,30);PV.tx=w/2-X*PV.z;PV.ty=hh/2+Y*PV.z;PV.fit=null;pcbView(false);
  }
  renderPanel();
}

function pcbClearRegion(rings,boundary,K,D){
  var SC=10000,CL=window.ClipperLib;if(!CL)return [];
  function toP(r){return r.map(function(q){return {X:Math.round(q[0]*SC),Y:Math.round(q[1]*SC)};});}
  function off(paths,d){var o=new CL.ClipperOffset(2,0.004*SC),s=new CL.Paths();o.AddPaths(paths,CL.JoinType.jtRound,CL.EndType.etClosedPolygon);o.Execute(s,d*SC);return s;}
  var c=new CL.Clipper(),U=new CL.Paths();c.AddPaths(rings.map(toP),CL.PolyType.ptSubject,true);c.Execute(CL.ClipType.ctUnion,U,CL.PolyFillType.pftNonZero,CL.PolyFillType.pftNonZero);
  var E=off(U,K),A=new CL.Paths();A.push(toP(boundary));
  var d=new CL.Clipper(),R=new CL.Paths();d.AddPaths(A,CL.PolyType.ptSubject,true);d.AddPaths(E,CL.PolyType.ptClip,true);d.Execute(CL.ClipType.ctDifference,R,CL.PolyFillType.pftNonZero,CL.PolyFillType.pftNonZero);
  var S1=off(R,-D/2);if(!S1.length)return [];
  var T1=off(S1,D/2);
  return T1.filter(function(p){return Math.abs(CL.Clipper.Area(p))/(SC*SC)>D*D*0.1;}).map(function(p){return p.map(function(q){return [q.X/SC,q.Y/SC];});});
}
function pcbCirc(cx,cy,r){var a=[],i;for(i=0;i<48;i++){var t=i*Math.PI*2/48;a.push([cx+r*Math.cos(t),cy+r*Math.sin(t)]);}return a;}
function pcbStage(def,L){
  var P=S.pcb,M=PM.r,mir=def.side==='bottom',b=L.bs,thick=P.thick,shapes=[],bitsAll=[],ki={},warn=[],info={holes:[],align:[],tabs:[],outlines:[],iso:[]};
  var cxs=(L.flip&&def.id!=='s1')?(+P.align.cx||0):0,cys=(L.flip&&def.id!=='s1')?(+P.align.cy||0):0;
  var oxs=pcbOx(L,def.id);
  function T(p,m){var xl=p[0]-b.mnx;if(m)xl=b.w-xl;return [oxs+xl+cxs,L.oy+(p[1]-b.mnx*0-b.mny)+cys];}
  function addBit(key,o){if(ki[key]==null){ki[key]=bitsAll.length;bitsAll.push(o);}return ki[key];}
  var groups=pcbHoleGroups(),holeList=[],useHoles=!!(def.holes||def.vias||def.cut);
  if(useHoles){
    M.holes.forEach(function(h){
      var via=pcbIsVia(h),big=h.d>P.drill.bigMax;
      if(via?!P.use.via:!P.use.holes)return;
      if(!(big?def.cut:(via?def.vias:def.holes)))return;
      var hk=pcbHKey(h.d),g=P.groups[hk];if(g&&g.use===false)return;
      holeList.push({h:h,eff:(!big&&P.drill.single&&+P.drill.singleD>0)?+P.drill.singleD:(g&&+g.bit>0)?+g.bit:(h.d>P.drill.bigMax?h.d:+hk),via:via});
    });
  }
  var needMill=!!def.cut&&((P.use.outline&&(M.outline.length||P.rectOutline))||(P.use.slots&&M.slots.length)||holeList.some(function(q){return q.h.d>P.drill.bigMax;}));
  var vIdx=-1,mIdx=-1,aIdx=-1;
  var dep=P.iso.depth,isoCut=null;
  if(def.iso){
    vIdx=addBit('v',{name:'PCB V '+P.iso.angle+'° uç '+P.iso.tip,type:'v',angle:P.iso.angle,tip:P.iso.tip,dia:P.iso.vdia,rpm:P.iso.rpm,feed:P.iso.feed,plunge:P.iso.plunge,stepdown:Math.max(0.01,dep),stepover:40});
    isoCut={type:'iso',depth:dep,tabs:false,tabN:4,tabW:3,tabH:1,isoN:P.iso.passes,isoOv:P.iso.overlap,isoM:P.iso.margin,bitIdx:vIdx};
    var rg=M[def.side];
    if(rg&&rg.rings.length&&P.iso.mode==='voronoi'){
      var vk=def.side+'|'+P.iso.vstep+'|'+(M.outline.length?1:0),vc=(PM._vor=PM._vor||{});
      if(!vc[vk]){
        var ob=M.outline.length?M.outline[0]:null,vb=ob?{x0:Math.min.apply(null,ob.map(function(q){return q[0];})),x1:Math.max.apply(null,ob.map(function(q){return q[0];})),y0:Math.min.apply(null,ob.map(function(q){return q[1];})),y1:Math.max.apply(null,ob.map(function(q){return q[1];}))}:{x0:b.mnx,x1:b.mxx,y0:b.mny,y1:b.mxy};
        try{vc[vk]=pcbVoronoi(rg.rings,vb,Math.max(0.03,P.iso.vstep));}catch(e){vc[vk]={lines:[],err:e.message};}
      }
      var vr=vc[vk];
      if(vr.err)warn.push('Voronoi hesaplanamadı: '+vr.err);
      else if(!vr.lines.length)warn.push('Voronoi için en az iki ayrı bakır adası gerekir; kazınacak yol bulunamadı.');
      else{
        var vcut={type:'online',depth:dep,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:vIdx};
        shapes.push(pcbShapeOpen(vr.lines,'Voronoi izolasyon '+(def.side==='top'?'üst':'alt'),vcut,T,mir));
        var Wv=P.iso.tip+2*dep*Math.tan(P.iso.angle*Math.PI/360),drv=pcbDRC(rg.rings,Wv*0.8);
        info.drc=drv.pts.map(function(q){return T(q,mir);});
        if(drv.n)warn.push(drv.n+' yerde bakır boşluğu kesim genişliğinden ('+Wv.toFixed(3)+' mm) dar; Voronoi çizgisi orada bakırı keser. Derinliği veya uç kalınlığını küçült.');
        info.voronoi=vr.lines.length;
      }
    }else if(rg&&rg.rings.length){
      shapes.push(pcbShape(rg.rings,'Bakır '+(def.side==='top'?'üst':'alt'),isoCut,T,mir));
      var Wc=P.iso.tip+2*dep*Math.tan(P.iso.angle*Math.PI/360),dr=pcbDRC(rg.rings,Wc*0.8);
      info.drc=dr.pts.map(function(q){return T(q,mir);});
      if(dr.n)warn.push(dr.n+' yerde bakır boşluğu kesim genişliğinin %80\'inden ('+(Wc*0.8).toFixed(3)+' mm) dar (kesim genişliği '+Wc.toFixed(3)+' mm). V-bit oraya giremez, kısa devre riski var (önizlemede kırmızı halkalar). Kazıma derinliğini veya uç kalınlığını küçült, ya da kartı daha geniş aralıkla tasarla.');
    }
  }
  if(def.iso&&P.iso.mode!=='voronoi'&&P.use.clear!==false&&P.clear.on&&M[def.side]&&M[def.side].rings.length){
    var Wi=P.iso.tip+2*dep*Math.tan(P.iso.angle*Math.PI/360),Ki=Wi+P.iso.margin+(Math.max(1,P.iso.passes)-1)*Wi*(1-P.iso.overlap/100)+P.clear.margin;
    var bnd=M.outline.length?M.outline[0]:[[b.mnx,b.mny],[b.mxx,b.mny],[b.mxx,b.mxy],[b.mnx,b.mxy]];
    var cr=[];
    try{cr=pcbClearRegion(M[def.side].rings,bnd,Ki,P.clear.dia);}catch(e){warn.push('Bakır temizleme hesaplanamadı: '+e.message);}
    if(cr.length){
      var cIdx=addBit('c',{name:'PCB temizleme Ø'+P.clear.dia,dia:P.clear.dia,rpm:P.clear.rpm,feed:P.clear.feed,plunge:P.clear.plunge,stepdown:Math.max(0.01,P.clear.depth)*1.01,stepover:Math.max(10,100-P.clear.overlap)});
      shapes.push(pcbShape(cr,'Bakır temizleme',{type:'pocket',depth:P.clear.depth,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:cIdx},T,mir));
      info.clear=cr.length;
    }else warn.push('Temizlenecek bakır alanı bulunamadı (alan çok dar veya temizleme çapı büyük).');
  }
  if(P.drill.single){
    var offN=0,offMax=0;holeList.forEach(function(q){if(q.h.d<=P.drill.bigMax&&Math.abs(q.h.d-q.eff)>0.15){offN++;offMax=Math.max(offMax,Math.abs(q.h.d-q.eff));}});
    if(offN)warn.push('Tek uç modu: '+offN+' deliğin gerçek çapı Ø'+P.drill.singleD+' mm matkaptan '+(offMax).toFixed(2)+' mm kadar farklı. Büyük delikler dar, küçükler geniş açılır; pin çapına dikkat et.');
  }
  var ddep=thick+P.drill.extra,dsd=P.drill.peck>0?P.drill.peck:ddep+1;
  var effs={};holeList.forEach(function(q){if(q.h.d<=P.drill.bigMax)effs[q.eff.toFixed(2)]=q.eff;});
  Object.keys(effs).map(function(k){return effs[k];}).sort(function(a,c){return a-c;}).forEach(function(d){
    addBit('d'+d.toFixed(2),{name:'PCB matkap Ø'+d.toFixed(2),dia:d,rpm:P.drill.rpm,feed:P.drill.plunge,plunge:P.drill.plunge,stepdown:dsd,stepover:40});
  });
  var odep=thick+P.mill.extra,sdn=odep/Math.max(1,Math.round(P.mill.passes));
  if(needMill)mIdx=addBit('m',{name:'PCB freze Ø'+P.mill.dia,dia:P.mill.dia,rpm:P.mill.rpm,feed:P.mill.feed,plunge:P.mill.plunge,stepdown:sdn*(1+1e-6),stepover:40});
  if(def.align)aIdx=addBit('a',{name:'Hizalama matkabı Ø'+P.align.d,dia:P.align.d,rpm:P.drill.rpm,feed:P.align.plunge,plunge:P.align.plunge,stepdown:thick+P.align.extra+1,stepover:40});
  holeList.forEach(function(q){
    var h=q.h,c=T([h.x,h.y],mir);
    if(h.d>P.drill.bigMax){
      if(P.mill.dia>=h.d-0.05){warn.push('Ø'+h.d.toFixed(2)+' mm delik freze çapından ('+P.mill.dia+' mm) küçük, atlandı.');return;}
      var sh=pcbShape([pcbCirc(h.x,h.y,h.d/2)],'Büyük delik Ø'+h.d.toFixed(2),{type:'inside',depth:odep,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:mIdx},T,mir);
      shapes.push(sh);info.holes.push({x:c[0],y:c[1],d:h.d,mill:true});return;
    }
    var s2=newShape('ellipse',c[0]-q.eff/2,c[1]-q.eff/2,q.eff,q.eff,{name:(q.via?'Via':'Delik')+' Ø'+q.eff.toFixed(2)});
    s2.cut={type:'drill',depth:ddep,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:ki['d'+q.eff.toFixed(2)]};
    shapes.push(s2);info.holes.push({x:c[0],y:c[1],d:q.eff,via:q.via});
  });
  if(def.cut&&P.use.slots)M.slots.forEach(function(sl){
    var rg=CNC.pcbStroke([sl.a,sl.b],sl.d);if(!rg.length)return;
    var ring=rg[0].map(function(p){return [p.X/1000,p.Y/1000];});
    if(sl.d<P.mill.dia-1e-6){warn.push('Oluk Ø'+sl.d.toFixed(2)+' mm freze çapından dar, atlandı.');return;}
    shapes.push(pcbShape([ring],'Oluk Ø'+sl.d.toFixed(2),{type:'inside',depth:odep,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:mIdx},T,mir));
  });
  if(def.cut&&P.use.outline){
    var loops=M.outline.slice();
    if(!loops.length&&P.rectOutline){loops=[[[b.mnx,b.mny],[b.mxx,b.mny],[b.mxx,b.mxy],[b.mnx,b.mxy]]];}
    loops.forEach(function(lp,i){
      if(i===0){
        var ring=lp.map(function(p){return T(p,mir);}),tp=P.mill.tabs?(P.mill.tabAuto===false?pcbManualTabs(ring,T,mir):pcbTabPoints(ring,P.mill.tabN)):[];
        var c0={type:'outside',depth:odep,tabs:!!tp.length,tabN:tp.length,tabW:P.mill.tabW,tabH:P.mill.tabH+P.mill.extra,tabPts:tp,bitIdx:mIdx};
        shapes.push(pcbShape([lp],'Kart kenarı',c0,T,mir));info.tabs=tp;info.outlines.push(ring);
      }else{
        shapes.push(pcbShape([lp],'Kart içi kesim',{type:'inside',depth:odep,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:mIdx},T,mir));
        info.outlines.push(lp.map(function(p){return T(p,mir);}));
      }
    });
  }
  (function(){
    var A=L.arr,offs=[],i,j;
    if(!A||A.nx*A.ny<2)return;
    for(j=0;j<A.ny;j++)for(i=0;i<A.nx;i++)if(i||j)offs.push([i*A.px,j*A.py]);
    var base=shapes.slice(),ib={holes:info.holes.slice(),tabs:info.tabs.slice(),outlines:info.outlines.slice(),drc:(info.drc||[]).slice()};
    var sh=function(q,o){return q.map(function(p){var r=p.slice();r[0]+=o[0];r[1]+=o[1];return r;});};
    offs.forEach(function(o){
      base.forEach(function(s0){
        var c=Object.assign({},s0,{id:nid(),x:s0.x+o[0],y:s0.y+o[1]});
        c.cut=Object.assign({},s0.cut);
        if(c.cut.tabPts)c.cut.tabPts=sh(c.cut.tabPts,o);
        if(s0._rings)c._rings=s0._rings.map(function(r){return sh(r,o);});
        shapes.push(c);
      });
      ib.holes.forEach(function(h){info.holes.push(Object.assign({},h,{x:h.x+o[0],y:h.y+o[1]}));});
      info.tabs=info.tabs.concat(sh(ib.tabs,o));
      ib.outlines.forEach(function(r){info.outlines.push(sh(r,o));});
      if(info.drc)info.drc=info.drc.concat(sh(ib.drc,o));
    });
    if(shapes.length)warn.push(A.nx*A.ny+' kart aynı kütükte üretilecek ('+A.nx+' × '+A.ny+').');
  })();
  if(def.align){
    [[L.hx1,L.hy],[L.hx2,L.hy]].forEach(function(c,i){
      var s3=newShape('ellipse',c[0]-P.align.d/2,c[1]-P.align.d/2,P.align.d,P.align.d,{name:'Hizalama deliği '+(i+1)});
      s3.cut={type:'drill',depth:thick+P.align.extra,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:aIdx};
      shapes.push(s3);info.align.push({x:c[0],y:c[1],d:P.align.d});
    });
  }
  if(!shapes.length)return {def:def,gen:null,info:info,warn:warn.concat(['Bu aşamada kesilecek bir şey yok.'])};
  var act=aIdx>=0?aIdx:(vIdx>=0&&shapes.some(function(s){return s.cut.bitIdx===vIdx;})?vIdx:shapes[0].cut.bitIdx);
  var gen;
  try{
    gen=CNC.generate({entry:'plunge',rampAngle:3,lead:false,arcs:true,shapes:shapes,bit:bitsAll[act],bitsAll:bitsAll,bitIdx:act,work:{w:L.W,h:L.H,t:thick+(def.align?P.align.extra:Math.max(P.mill.extra,P.drill.extra))+0.01},safeZ:P.safeZ,unit:'mm',spindle:S.set.spindle,rapid:S.set.rapid,name:(S.name||'pcb')+'-'+def.id,table:S.table,wpos:S.wpos,hm:(P.useHm&&def.iso)?(PHMS[def.side]||null):null});
  }catch(err){gen={gcode:'',lines:[],moves:[],warnings:['Takım yolu hesaplanamadı: '+err.message],stats:{timeMin:0,cutLen:0,lineCount:0}};}
  gen.thick=thick+(def.align?P.align.extra:Math.max(P.mill.extra,P.drill.extra));
  return {def:def,gen:gen,info:info,warn:warn,bits:bitsAll,L:L,shapes:shapes,act:act,work:{w:L.W,h:L.H,t:gen.thick}};
}
function pcbHmKey(){return ['top','bottom'].map(function(k){var h=PHMS[k];return h?h.z.length+':'+h.z.join(',').length:'-';}).join('|');}
function pcbStages(){
  if(!PM)return [];
  var key=PM.id+'|'+JSON.stringify(S.pcb)+JSON.stringify(S.table)+'|'+(S.pcb.useHm?pcbHmKey():'');
  if(PCBG&&PCBG.key===key)return PCBG.list;
  var L=pcbLayout(),raw=pcbStageDefs().map(function(d){return pcbStage(d,L);}),list=raw.filter(function(q){return q.gen;});
  if(!list.length&&raw.length)list=[raw[0]];
  list.forEach(function(q,i){q.def.title=(i+1)+'. '+q.def.name;});
  PCBG={key:key,list:list,L:L};return list;
}
function pcbCur(){
  var list=pcbStages();if(!list.length)return null;
  return list.filter(function(s){return s.def.id===V.pstage;})[0]||list[0];
}

/* --- Panel --- */
function pf(label,key,val,o){
  o=o||{};
  return '<label class="f'+(o.full?' full':'')+'"><span>'+label+(o.unit?'<em>'+o.unit+'</em>':'')+'</span><input type="number" step="'+(o.step||'any')+'" data-pcb="'+key+'" data-t="num" value="'+esc(val)+'"'+(o.min!=null?' min="'+o.min+'"':'')+(o.max!=null?' max="'+o.max+'"':'')+'></label>';
}
function pcc(label,key,val){return '<label class="chk"><input type="checkbox" data-pcb="'+key+'" data-t="chk"'+(val?' checked':'')+'>'+label+'</label>';}
function pcbVal(path){var o=S.pcb;path.split('.').forEach(function(k){o=o[k];});return o;}
function pcbStockSection(L,M,only){
  var P=S.pcb,h='';
  h+='<div><h3>Kütük (bakır plaka) ölçüsü</h3><div class="grid2">'+pf('Kalınlık','thick',P.thick,{unit:'mm',min:0.2,step:0.1})+pf('Kenar boşluğu','margin',P.margin,{unit:'mm',min:0,step:0.5})+'</div>'+
    (M?pcc('Kütük ölçüsünü karta göre otomatik hesapla','stockAuto',P.stockAuto):'<div class="note" style="margin-bottom:6px">Gerber yüklenince "otomatik" seçiliyse kütük karta göre hesaplanır.</div>')+
    (P.stockAuto&&M?'':'<div class="grid2" style="margin-top:6px">'+pf('Kütük genişlik','stockW',P.stockW,{unit:'mm'})+pf('Kütük yükseklik','stockH',P.stockH,{unit:'mm'})+'</div>')+
    '<div class="note keep" style="margin-top:6px">Kütük: <b>'+L.W.toFixed(1)+' × '+L.H.toFixed(1)+' × '+P.thick+' mm</b>. Makine sıfırı kütüğün <b>sol alt köşesi</b>, Z sıfırı bakır yüzeyidir.</div>'+
    L.warn.map(function(w){return '<div class="warn" style="margin-top:6px">'+esc(w)+'</div>';}).join('')+'</div>';
  if(false)h+='<div><h3>Kart yönü</h3><div class="note" style="margin-bottom:6px">Kartı kütük üzerinde döndür. Gerber ölçüsü <b>'+L.bs.w.toFixed(1)+' × '+L.bs.h.toFixed(1)+' mm</b>, şu anki yön <b>'+(+P.rot||0)+'°</b>. Kazıma, delik ve kenar kesimi döndürülmüş hâline göre üretilir.</div><div class="seg five"><button data-act="pcbrot:-90">↺ 90°</button><button data-act="pcbrot:90">↻ 90°</button><button data-act="pcbrot:180">180°</button><button data-act="pcbrot:fit">Uzun kenar X</button><button data-act="pcbrot:0">Sıfırla</button></div><div class="grid2" style="margin-top:6px">'+pf('Dönme açısı','rot',+P.rot||0,{unit:'°',step:1})+'</div></div>';
  if(only)return h;
  if(M){
    var A=L.arr,nn=A.nx*A.ny;
    h+='<div><h3>Kart çoğaltma (panel)'+(nn>1?' ('+nn+')':'')+'</h3><div class="note" style="margin-bottom:6px">Aynı Gerber\'dan kütüğe birden fazla kart yerleştir. Her aşama (kazıma, delik, kart kenarı) tüm kartlara aynı anda uygulanır, tek G-code çıkar.</div><div class="grid2">'+
      pf('Yatay adet','array.nx',P.array.nx,{min:1,step:1})+pf('Dikey adet','array.ny',P.array.ny,{min:1,step:1})+
      pf('Yatay aralık','array.gx',P.array.gx,{unit:'mm',min:0,step:0.5})+pf('Dikey aralık','array.gy',P.array.gy,{unit:'mm',min:0,step:0.5})+'</div>'+
      '<div class="note keep" style="margin-top:6px">'+(nn>1?'Panel: <b>'+L.b.w.toFixed(1)+' × '+L.b.h.toFixed(1)+' mm</b>, '+nn+' kart. Aralığı freze çapından ('+P.mill.dia+' mm) en az 1 mm büyük tut.':'Çoğaltmak için adet değerlerini artır.')+'</div>'+
      (nn>1&&A.gx<P.mill.dia+0.5&&A.nx>1||nn>1&&A.gy<P.mill.dia+0.5&&A.ny>1?'<div class="warn" style="margin-top:6px">Kartlar arası boşluk kesim frezesi için dar; kenar kesimi komşu karta değebilir.</div>':'')+'</div>';
  }
  h+=placePart();
  if(M&&!P.stockAuto)h+='<div><h3>Kartın kütükteki yeri</h3>'+pcc('Kartı kütükte elle konumlandır','placeManual',P.placeManual)+
      (P.placeManual?'<div class="grid2" style="margin-top:6px">'+pf('Karttan sola boşluk (X)','offX',+L.ox.toFixed(2),{unit:'mm',step:0.5,min:0})+pf('Karttan alta boşluk (Y)','offY',+L.oy.toFixed(2),{unit:'mm',step:0.5,min:0})+'</div><div class="actions" style="margin-top:6px"><button class="btn sm" data-act="pcbcenter">Kartı ortala</button></div>'+(L.flip?'<div class="note" style="margin-top:6px">Çift yüzlü kartta X konumu ortalı kalır (çevirince yüzler üst üste gelsin diye). Y serbest.</div>':''):'<div class="note" style="margin-top:6px">Kart kütükte: sol <b>'+L.ox.toFixed(1)+'</b>, alt <b>'+L.oy.toFixed(1)+'</b> mm.</div>')+'</div>';
  else if(M)h+='<div><h3>Kartın kütükteki yeri</h3><div class="note">Kartı fareyle tutup sürükleyerek kütükte istediğin yere taşıyabilirsin (Shift: serbest, aksi halde 0,1 mm adımlı). Kütük ölçüsü otomatik: kart kütükte ortalanır (sol <b>'+L.ox.toFixed(1)+'</b>, alt <b>'+L.oy.toFixed(1)+'</b> mm). Elle konumlandırmak için kütük ölçüsünü otomatik hesaplamayı kapat.</div></div>';
  return h;
}
function panelPcbFile(){
  var P=S.pcb,L=pcbLayout(),M=PM?PM.r:null;
  var h='<div><h3>Gerber dosyaları</h3><div class="actions"><button class="btn primary" data-act="pcbfile">Gerber ZIP seç</button></div>'+
    '<div class="note" style="margin-top:6px">ZIP içindeki tüm dosyalar (bakır, kart kenarı, delik, maske, serigrafi) otomatik tanınır. Dosyaları tek tek de seçebilir veya buraya sürükleyebilirsin.</div></div>'+pdfPanel();
  if(PM&&PM.sample)h='<div class="note" style="border-left:3px solid var(--accent);padding-left:8px"><b>Örnek kart.</b> Ayarların etkisini görmen için yüklendi (40 × 30 mm, çift yüzlü, 18 delik, 1 oluk, köprülü kart kenarı). Kendi Gerber dosyanı yüklediğinde yerini ona bırakır.<div class="actions" style="margin-top:6px"><button class="btn sm" data-act="pcbsample:clear">Örneği kaldır</button></div></div>'+h;
  if(!M){
    return h+'<div class="actions"><button class="btn" data-act="pcbsample:load">Örnek kartı aç</button></div><div class="note">Henüz PCB yüklenmedi. KiCad, EasyEDA, Eagle, Altium ve Fritzing çıktıları desteklenir. Kütük ve yerleşim ayarlarını şimdiden yapabilirsin.</div>';
  }
  h+='<div><h3>Tanınan katmanlar</h3><div class="pcbroles">'+M.roles.map(function(r){
    var sel=(PM.fl&&PM.fl.some(function(f){return f.name===r.name;}))?'<select class="prsel" data-prole="'+esc(r.name)+'">'+PROLE_OPT.map(function(o){return '<option value="'+o[0]+'"'+(((PM.force||{})[r.name]||'auto')===o[0]?' selected':'')+'>'+o[1]+'</option>';}).join('')+'</select>':'';
    return '<div class="prow'+(PUSED[r.role]?'':' off')+'"><span class="pn">'+esc(r.name)+'</span><b>'+PROLE[r.role]+'</b><small>'+esc(r.info||'')+'</small>'+sel+'</div>';
  }).join('')+'</div><div class="note keep" style="margin-top:6px">Kart ölçüsü: <b>'+L.bs.w.toFixed(2)+' × '+L.bs.h.toFixed(2)+' mm</b>'+(L.arr.nx*L.arr.ny>1?' · panel '+L.b.w.toFixed(1)+' × '+L.b.h.toFixed(1)+' mm ('+(L.arr.nx*L.arr.ny)+' kart)':'')+(M.outline.length?'':' (kart kenarı dosyası yok, bakır sınırı)')+'. Hangi katmanın işleneceğini İşleme sayfasında seçersin.</div></div>';
  return h;
}
function panelPcbPlace(){
  var P=S.pcb,L=pcbLayout(),M=PM?PM.r:null;
  var h=pcbStockSection(L,M);
  if(M&&M.top&&M.bottom){
    h+=pcbSideSel()+(!pcbTwo()?'<div class="note">Tek yüz seçili: hizalama (pim) deliği açılmaz, kütüğü çevirme adımı yoktur.</div>':'<div><h3>Çift yüz</h3><div class="note" style="margin-bottom:6px">Üst ve alt bakır bulundu. Kütük, dikey eksen etrafında çevrilir ve iki hizalama pimine oturur.</div>'+
      '<label class="f"><span>Önce kazınacak yüz</span><select data-pcb="first" data-t="sel">'+opt('bottom',P.first,'Alt yüz önce')+opt('top',P.first,'Üst yüz önce')+'</select></label>'+
      '<div style="margin-top:6px">'+pcc('Hizalama (pim) delikleri aç','use.align',P.use.align)+'</div>'+
      (P.use.align?'<div class="note" style="margin-top:6px">Pim çapı: <b>Ø'+P.align.d+' mm</b> · uzaklık: <b>'+P.align.dist+' mm</b> · Y kaydırma: <b>'+(+P.align.off||0)+' mm</b> · 2. yüz düzeltme: <b>X '+(+P.align.cx||0)+', Y '+(+P.align.cy||0)+' mm</b>. <button class="btn sm" data-act="gotab:cam:pmach" style="margin-top:4px">⚙ Pim ve kalibrasyon ayarları</button></div>':'')+'</div>');
  }
  return h;
}
function panelPcbTool(){
  var P=S.pcb,I=P.iso,tn=Math.tan(I.angle*Math.PI/360),W=I.tip+2*I.depth*tn;
  var vor=I.mode==='voronoi';
  var h='<div><h3>Kazıma (izolasyon)</h3><div class="grid2"><label class="f full"><span>Kazıma biçimi</span><select data-pcb="iso.mode" data-t="sel">'+opt('offset',I.mode,'Bakır çevresinde (paso sayısıyla)')+opt('voronoi',I.mode,'Voronoi (adalar arası orta çizgi)')+'</select></label></div>'+
    (vor?'<div class="note" style="margin:6px 0">Voronoi: bakır adaları arasında tek geçişte, her iki tarafa eşit uzaklıkta kanal açılır. Bakır kalır (her ada kendi bölgesini alır), temizleme gerekmez. Boşlukları geniş ve düzgün olur. Paso sayısı, örtüşme ve ek boşluk kullanılmaz.</div><div class="grid2">'+pf('Örnekleme adımı','iso.vstep',I.vstep,{unit:'mm',min:0.03,step:0.01})+'</div>':'')+'<div class="grid2" style="margin-top:6px">'+
    pf('V-bit açısı','iso.angle',I.angle,{unit:'°',min:10,max:120,step:1})+pf('Uç kalınlığı','iso.tip',I.tip,{unit:'mm',min:0,step:0.01})+
    pf('Kazıma derinliği','iso.depth',I.depth,{unit:'mm',min:0.01,step:0.01})+pf('Paso (iz) sayısı','iso.passes',I.passes,{min:1,max:10,step:1})+
    pf('Kesme hızı','iso.feed',I.feed,{unit:'mm/dk'})+pf('Dalma hızı','iso.plunge',I.plunge,{unit:'mm/dk'})+
    pf('Devir','iso.rpm',I.rpm,{unit:'dev/dk'})+pf('Paso örtüşmesi','iso.overlap',I.overlap,{unit:'%',min:0,max:80})+
    pf('Bit gövde çapı','iso.vdia',I.vdia,{unit:'mm',step:0.001})+pf('Bakırdan ek boşluk','iso.margin',I.margin,{unit:'mm',min:0,step:0.01})+'</div>'+
    '<div class="note" style="margin-top:6px">Bu derinlikte kesim genişliği <b>'+W.toFixed(3)+' mm</b>. İlk iz bakır kenarından '+(W/2+I.margin).toFixed(3)+' mm uzakta, her yeni iz '+(W*(1-I.overlap/100)).toFixed(3)+' mm dışarıda. Derinliği artırırsan genişlik ve yan kayma otomatik büyür. Çok ince boşluklar için derinliği azalt.</div></div>';
  var C=P.clear;
  h+='<div><h3>Bakır temizleme</h3><div>'+pcc('İzolasyon dışındaki boş bakırı da temizle','clear.on',C.on)+'</div>'+
    (C.on?'<div class="grid2" style="margin-top:6px">'+pf('Freze çapı (düz)','clear.dia',C.dia,{unit:'mm',min:0.2,step:0.1})+pf('Derinlik','clear.depth',C.depth,{unit:'mm',min:0.02,step:0.01})+
    pf('Kesme hızı','clear.feed',C.feed,{unit:'mm/dk'})+pf('Dalma hızı','clear.plunge',C.plunge,{unit:'mm/dk'})+
    pf('Devir','clear.rpm',C.rpm,{unit:'dev/dk'})+pf('Paso örtüşmesi','clear.overlap',C.overlap,{unit:'%',min:0,max:70})+
    pf('İzolasyondan boşluk','clear.margin',C.margin,{unit:'mm',min:0,step:0.01})+'</div>'+
    '<div class="note" style="margin-top:6px">Kart alanındaki izlerden ve izolasyon kanallarından uzak tüm bakır, düz frezeyle sıyrılır. İsteğe bağlıdır, süreyi uzatır, ama kartı daha temiz yapar ve kısa devre riskini azaltır. Bit değişimi gerekir (M0). Frezeden dar alanlar temizlenmez. Bu bölgelerde V-bit izolasyonu yine geçerlidir.</div>':'<div class="note" style="margin-top:6px">Kapalıyken yalnızca izlerin çevresi kazınır.</div>')+'</div>';
  var D=P.drill,groups=PM?pcbHoleGroups():[];
  h+='<div><h3>Delikler</h3><div style="margin-bottom:6px">'+pcc('Tüm delikleri tek uçla del (uç değiştirme yok)','drill.single',D.single)+'</div>'+(D.single?'<div class="grid2">'+pf('Tek uç çapı','drill.singleD',D.singleD,{unit:'mm',min:0.2,step:0.05})+'</div><div class="note" style="margin:4px 0 6px">Bütün delikler bu çapta matkapla delinir. Gerçek çapı farklı delikler için uyarı gösterilir. Frezeyle açılan büyük delikler ve kart kenarı yine freze ucu ister.</div>':'')+'<div class="grid2">'+
    pf('Dalma hızı','drill.plunge',D.plunge,{unit:'mm/dk'})+pf('Devir','drill.rpm',D.rpm,{unit:'dev/dk'})+
    pf('Ek derinlik','drill.extra',D.extra,{unit:'mm',min:0,step:0.1})+pf('Kademeli dalma (0 = tek)','drill.peck',D.peck,{unit:'mm',min:0,step:0.1})+
    pf('Via sayılan en büyük çap','drill.viaMax',D.viaMax,{unit:'mm',step:0.05})+pf('Frezeyle açılacak en küçük çap','drill.bigMax',D.bigMax,{unit:'mm',step:0.1})+pf('Benzer çapları birleştir','drill.merge',D.merge,{unit:'mm',min:0,step:0.05})+'</div>'+
    '<div class="note" style="margin-top:6px">Birleştirme: delik çapları bu adıma yukarı yuvarlanır (0,05 ile 0,80 ve 0,81 aynı 0,85 matkaba gider). Bit değişimi azalır. 0 yazarsan her çap ayrı kalır.</div><div class="note" style="margin-top:6px">Delik derinliği = kütük kalınlığı + ek derinlik = <b>'+(P.thick+D.extra).toFixed(2)+' mm</b>.</div>';
  if(groups.length){
    h+='<div class="pcbgrp">'+groups.map(function(g){
      var gs=P.groups[g.key]||{use:true,bit:''};
      var big=g.d>D.bigMax;
      return '<div class="prow"><label class="chk"><input type="checkbox" data-pcb="groups.'+g.key+'.use" data-t="chk"'+(gs.use===false?'':' checked')+'>Ø'+g.key+'</label><small>'+g.n+' adet'+(g.via?' ('+g.via+' via)':'')+(big?', frezeyle':'')+'</small>'+
        (big?'<span></span>':'<label class="f mini"><span>Matkap Ø</span><input type="number" step="0.05" min="0" placeholder="'+g.key+'" data-pcb="groups.'+g.key+'.bit" data-t="num" value="'+esc(gs.bit||'')+'"></label>')+'</div>';
    }).join('')+'</div><div class="note">"Matkap Ø" boşsa delik çapında bit kullanılır. Elindeki en yakın matkabı yazabilirsin.</div>';
  }
  h+='</div>';
  var m=P.mill;
  h+='<div><h3>Kart kenarı kesimi</h3><div class="grid2">'+
    pf('Freze çapı','mill.dia',m.dia,{unit:'mm',min:0.2,step:0.1})+pf('Devir','mill.rpm',m.rpm,{unit:'dev/dk'})+
    pf('Kesme hızı','mill.feed',m.feed,{unit:'mm/dk'})+pf('Dalma hızı','mill.plunge',m.plunge,{unit:'mm/dk'})+
    pf('Paso sayısı','mill.passes',m.passes,{min:1,max:20,step:1})+pf('Ek derinlik','mill.extra',m.extra,{unit:'mm',min:0,step:0.1})+'</div>'+
    '<div class="note" style="margin-top:6px">Kesim derinliği = kütük kalınlığı + ek derinlik = <b>'+(P.thick+m.extra).toFixed(2)+' mm</b>, '+Math.round(m.passes)+' pasoda, paso başı <b>'+((P.thick+m.extra)/Math.max(1,Math.round(m.passes))).toFixed(2)+' mm</b>.</div>'+
    '<div style="margin-top:6px">'+pcc('Kırılma köprüleri bırak (kart düşmesin)','mill.tabs',m.tabs)+'</div>'+
    (m.tabs?'<div class="grid2" style="margin-top:6px">'+pf('Köprü sayısı','mill.tabN',m.tabN,{min:1,max:12,step:1})+pf('Köprü uzunluğu','mill.tabW',m.tabW,{unit:'mm',min:0.5,step:0.5})+pf('Köprü kalınlığı','mill.tabH',m.tabH,{unit:'mm',min:0.1,step:0.1})+'</div>'+
    tabUi()+'<div class="note" style="margin-top:6px">'+(m.tabAuto===false?'Köprüler senin yerleştirdiğin noktalarda; "Köprü sayısı" yalnızca otomatik modda kullanılır.':'Otomatik modda köprüler kenarların ortasına konur (4 köprü = dört kenarın orta noktası).')+' Gerçek köprü genişliği yaklaşık köprü uzunluğu − freze çapıdır: <b>'+Math.max(0,m.tabW-m.dia).toFixed(1)+' mm</b>. Kesimden sonra köprüleri kesip kenarı zımparala.</div>':'')+'</div>';
  var dr=P.drc;
  h+='<div><h3>DRC eşikleri</h3><div class="grid2">'+pf('En az bakır boşluğu','drc.gap',dr.gap,{unit:'mm',min:0.02,step:0.01})+pf('En az iz kalınlığı','drc.trace',dr.trace,{unit:'mm',min:0.02,step:0.01})+pf('En az pad halkası','drc.ring',dr.ring,{unit:'mm',min:0,step:0.05})+pf('Delikler arası en az et','drc.hh',dr.hh,{unit:'mm',min:0,step:0.05})+pf('Delik–kenar en az','drc.edge',dr.edge,{unit:'mm',min:0,step:0.1})+'</div><div class="note" style="margin-top:6px">Kart sayfasındaki "İşler ve kontrol → DRC kontrolü" bu değerleri kullanır.</div></div>';
  return h;
}
function pcbStageCard(st){
  var d=st.def,g=st.gen,cur=pcbCur()===st,h='<div class="pstage'+(cur?' cur':'')+'"><div class="pt"><b>'+esc(d.title)+'</b></div>';
  if(!g){h+=(st.warn||[]).map(function(w){return '<div class="warn">'+esc(w)+'</div>';}).join('')+'</div>';return h;}
  var s=g.stats||{},tools=(st.bits||[]).map(function(b){return b.name;});
  h+='<div class="note keep">'+g.lines.length+' satır, yaklaşık '+Math.max(1,Math.round(s.timeMin||0))+' dk, '+tools.length+' takım:<br>'+tools.map(esc).join('<br>')+'</div>';
  var ws=(g.warnings||[]).concat(st.warn||[]);
  if(ws.length)h+='<div class="warn"><ul>'+ws.slice(0,6).map(function(w){return '<li>'+esc(w)+'</li>';}).join('')+'</ul></div>';
  h+='<div class="actions"><button class="btn sm" data-act="pcbstage:'+d.id+'">Önizle</button><button class="btn sm" data-act="pcbsim:'+d.id+'">Simüle et</button><button class="btn sm" data-act="pcbcopy:'+d.id+'">Kopyala</button><button class="btn sm" data-act="pcbdl:'+d.id+'">İndir</button><button class="btn sm primary" data-act="pcbsend:'+d.id+'">Makineye gönder</button></div></div>';
  return h;
}
function panelPcbJob(){
  if(!PM)return '<div class="warn">Önce PCB sayfasından Gerber ZIP yükle.</div>';
  var list=pcbStages(),P=S.pcb,L=pcbLayout(),M=PM.r,two=pcbTwo()&&P.use.align,h='';
  h+='<div><h3>Yapılacak işlemler</h3><div class="pchk">'+
    '<div class="sub">Bakır katmanları (kazıma)</div>'+
    (M.top?pcc('Üst bakır kazıma','use.top',P.use.top):'<div class="note">Üst bakır katmanı yok.</div>')+(M.bottom?pcc('Alt bakır kazıma','use.bottom',P.use.bottom):'<div class="note">Alt bakır katmanı yok.</div>')+
    '<div class="sub">Delikler</div>'+
    (M.holes.length?pcc('Delikler (via hariç): '+M.holes.filter(function(h){return !pcbIsVia(h);}).length+' adet','use.holes',P.use.holes)+pcc('Via delikleri (ayrı iş, istersen açma): '+M.holes.filter(pcbIsVia).length+' adet','use.via',P.use.via):'<div class="note">Delik dosyası yok.</div>')+
    (M.slots.length?pcc('Oluklar','use.slots',P.use.slots):'')+
    '<div class="sub">Kart kenarı</div>'+
    pcc('Kart kenarı kesimi','use.outline',P.use.outline)+
    (!M.outline.length?pcc('Kenar dosyası yok: bakır sınırı + 2 mm dikdörtgen','rectOutline',P.rectOutline):'')+
    '</div><div class="note" style="margin-top:6px">İşlem sırası: alt yüz, üst yüz, delikler, viaslar, kart kenarı. İşaretini kaldırdığın katman kütükte görünmez ve G-code\'u üretilmez.</div></div>';
  h+='<div><h3>Oluşan işler</h3>';
  if(!list.length)return h+'<div class="warn">Kesilecek işlem seçili değil. Yukarıdan en az bir işlemi işaretle.</div></div>';
  h+=list.map(pcbStageCard).join('')+'</div>';
  h+=pcbDrcCard();
  h+='<div class="note">Kütüğü sabitleyip X/Y sıfırını sol alt köşeye ayarla, sonra 4. sayfada (Makine) "G-code ve çalıştır" sekmesindeki PCB iş akışını başlat. Sıra: alt yüz, üst yüz, delikler, viaslar, kart kenarı.</div>';
  return h;
}
function panelPcb(t){return t==='ptool'?panelPcbTool():t==='pjob'?panelPcbJob():t==='pplace'?panelPcbPlace():t==='pmach'?panelPcbMach():pcbQuickCard()+panelPcbFile();}

/* --- Görüntüleyici --- */
function pcbFitMode(){return PV.fit||(PM?'stock':'table');}
function pcbFitView(){
  var sv=$('#pcbv'),L=pcbLayout(),w=sv.clientWidth||600,h=sv.clientHeight||400,pad=28,tb=pcbFitMode()==='table';
  var x0=tb?-S.wpos.x:0,y0=tb?-S.wpos.y:0,ww=tb?S.table.w:L.W,hh=tb?S.table.h:L.H;
  PV.z=Math.max(0.2,Math.min((w-2*pad)/ww,(h-2*pad)/hh));
  PV.tx=(w-ww*PV.z)/2-x0*PV.z;PV.ty=h-(h-hh*PV.z)/2+y0*PV.z;
}
function pcbLabels(L){
  function sx(x){return PV.tx+x*PV.z;}function sy(y){return PV.ty-y*PV.z;}
  var tl=[sx(-S.wpos.x)+8,sy(-S.wpos.y+S.table.h)+16],sl=[sx(0)+4,sy(L.H)-6];
  var st='style="fill:var(--fg);font:600 12px var(--sans,system-ui);paint-order:stroke;stroke:var(--bg);stroke-width:3px"';
  return '<g id="pclab2"><text x="'+tl[0]+'" y="'+tl[1]+'" '+st+'>Tabla '+S.table.w+' × '+S.table.h+' mm</text><text x="'+sl[0]+'" y="'+sl[1]+'" '+st+'>Kütük '+L.W.toFixed(1)+' × '+L.H.toFixed(1)+' mm</text></g>';
}
function pcbPD(rings){return rings.map(function(r){return 'M'+r.map(function(p){return (+p[0].toFixed(3))+' '+(+p[1].toFixed(3));}).join('L')+'Z';}).join('');}
function pcbView(refit){
  var sv=$('#pcbv');if(!sv||!inPcb())return;
  if(refit||!PV.inited){pcbFitView();PV.inited=true;}
  if(!PM){
    var L0=pcbLayout();
    sv.innerHTML='<g id="pcbw" transform="matrix('+PV.z+' 0 0 '+(-PV.z)+' '+PV.tx+' '+PV.ty+')"><rect class="pc-table" x="'+(-S.wpos.x)+'" y="'+(-S.wpos.y)+'" width="'+S.table.w+'" height="'+S.table.h+'"/><rect class="pc-stock" x="0" y="0" width="'+L0.W+'" height="'+L0.H+'"/></g>'+pcbLabels(L0)+'<text x="12" y="22" style="fill:var(--muted);font:600 13px var(--sans,system-ui)">Gerber ZIP yükle (panelden seç veya sürükle)</text>';
    return;
  }
  var st=pcbCur(),L=pcbLayout(),b=L.bs,mir=st&&st.def.side==='bottom',M=PM.r,P=S.pcb;
  var oxv=pcbOx(L,st?st.def.id:'s1');
  function T(p){var xl=p[0]-b.mnx;if(mir)xl=b.w-xl;return [oxv+xl,L.oy+(p[1]-b.mny)];}
  var g='<rect class="pc-table" x="'+(-S.wpos.x)+'" y="'+(-S.wpos.y)+'" width="'+S.table.w+'" height="'+S.table.h+'"/><rect class="pc-stock" x="0" y="0" width="'+L.W+'" height="'+L.H+'"/>';
  if(L.align)[[L.hx1,L.hy],[L.hx2,L.hy]].forEach(function(c){g+='<circle class="pc-align" cx="'+c[0]+'" cy="'+c[1]+'" r="'+(P.align.d/2)+'"/>';});
  g+='<g id="pcbbrd">';
  var g0=g;g='';
  // kart gövdesi
  var showBoard=!!(P.use.outline||(P.use.top&&M.top)||(P.use.bottom&&M.bottom));
  if(!showBoard){}
  else if(M.outline.length)g+='<path class="pc-board" d="'+pcbPD(M.outline.slice(0,1).map(function(r){return r.map(T);}))+'"/>';
  else g+='<rect class="pc-board" x="'+oxv+'" y="'+L.oy+'" width="'+b.w+'" height="'+b.h+'"/>';
  var side=st?st.def.side:'top',lay=M[side];
  if(lay&&lay.rings.length&&P.use[side])g+='<path class="pc-cu pc-'+side+'" d="'+pcbPD(lay.rings.map(function(r){return r.map(T);}))+'"/>';
  var other=side==='top'?'bottom':'top';
  if(M[other]&&M[other].rings.length&&P.use[other]&&V.pshow==='both')g+='<path class="pc-cu pc-'+other+' ghost" d="'+pcbPD(M[other].rings.map(function(r){return r.map(T);}))+'"/>';
  if(P.use.outline&&M.outline.length&&st&&!st.def.cut)g+='<path class="pc-cutline" d="'+pcbPD(M.outline.slice(0,1).map(function(r){return r.map(T);}))+'"><title>Kart kesim hattı (son aşamada kesilir)</title></path>';
  if(P.use.outline)M.outline.slice(1).forEach(function(r){g+='<path class="pc-cut" d="'+pcbPD([r.map(T)])+'"/>';});
  M.holes.forEach(function(h){var vv=pcbIsVia(h);if(vv?!P.use.via:!P.use.holes)return;var gg=P.groups[pcbHKey(h.d)];if(gg&&gg.use===false)return;var c=T([h.x,h.y]);g+='<circle class="pc-hole" cx="'+c[0].toFixed(3)+'" cy="'+c[1].toFixed(3)+'" r="'+(h.d/2).toFixed(3)+'"/>';});
  (function(){var A=L.arr,o='',i,j;for(j=0;j<A.ny;j++)for(i=0;i<A.nx;i++)o+='<g transform="translate('+(i*A.px)+' '+(j*A.py)+')">'+g+'</g>';g=g0+o;})();
  // takım yolu
  if(st&&st.gen&&V.pshow!=='nopath'){
    var mv=st.gen.moves,dd={},seg=[],i,prev=null,step=mv.length>120000?2:1,dots='';
    var cols=['#1f6fd1','#2a9d4a','#d17a00','#a23bd1','#d12f2f'],ci={};
    for(i=0;i<mv.length;i+=step){
      var m=mv[i];
      if(m.k==='c'){
        if(prev&&prev.k==='c'&&Math.abs(prev.x-m.x)<1e-6&&Math.abs(prev.y-m.y)<1e-6){
          if(m.z<prev.z-1e-6){var kk='d';(dd[kk]=dd[kk]||[]).push('M'+(+m.x.toFixed(3))+' '+(+m.y.toFixed(3))+'h0');}
        }else if(prev){
          var key=(m.d||0).toFixed(2)+(m.a||'');if(ci[key]==null)ci[key]=Object.keys(ci).length;
          (dd[key]=dd[key]||[]).push('M'+(+prev.x.toFixed(3))+' '+(+prev.y.toFixed(3))+'L'+(+m.x.toFixed(3))+' '+(+m.y.toFixed(3)));
        }
      }
      prev=m;
    }
    Object.keys(dd).forEach(function(k){
      if(k==='d')g+='<path class="pc-dot" d="'+dd[k].join('')+'"/>';
      else g+='<path class="pc-tp" style="stroke:'+cols[ci[k]%cols.length]+'" d="'+dd[k].join('')+'"/>';
    });
  }
  if(st&&st.info&&st.info.drc)st.info.drc.forEach(function(p){g+='<circle class="pc-drc" cx="'+p[0].toFixed(3)+'" cy="'+p[1].toFixed(3)+'" r="0.5"/>';});
  if(PM._drc&&V.drcOn!==false&&PM._drc.key===pcbDrcKey())PM._drc.items.forEach(function(it,i){
    if(it.side!=='both'&&st&&it.side!==st.def.side)return;
    var c=T([it.x,it.y]),sel=V.drcSel===i;g+='<circle class="pc-drc2'+(sel?' sel':'')+'" cx="'+c[0].toFixed(3)+'" cy="'+c[1].toFixed(3)+'" r="'+Math.max(sel?1.6:0.6,(sel?12:7)/PV.z).toFixed(2)+'"/>';});
  if(st&&st.info&&st.info.tabs)st.info.tabs.forEach(function(p){g+='<circle class="pc-tab" cx="'+p[0].toFixed(3)+'" cy="'+p[1].toFixed(3)+'" r="'+(P.mill.tabW/2)+'"/>';});
  g+='</g>';
  var lab=st?(mir?'Görünüm: kütüğün üstünden, alt yüz (ayna)':'Görünüm: kütüğün üstünden'):'';
  sv.innerHTML='<g id="pcbw" transform="matrix('+PV.z+' 0 0 '+(-PV.z)+' '+PV.tx+' '+PV.ty+')">'+g+'</g>'+
    pcbLabels(L)+'<g id="pcblab"><text x="12" y="22" style="fill:var(--muted);font:12px var(--sans,system-ui)">'+esc(st?st.def.title:'')+'</text><text x="12" y="40" style="fill:var(--muted);font:11px var(--sans,system-ui)">'+esc(lab)+'  ·  kütük '+L.W.toFixed(1)+' × '+L.H.toFixed(1)+' mm</text></g>';
}
function pcbTouch(panel){
  var m0=S.pcb.mill;if((+m0.tabW||0)<(+m0.dia||0)+1.5)m0.tabW=+((+m0.dia||0)+2).toFixed(1);
  if(PM&&(PM._rot||0)!==(+S.pcb.rot||0))pcbRotApply();
  PCBG=null;pcbSave();pcbApply();
  clearTimeout(pcbT);pcbT=setTimeout(function(){
    if(V.mode!=='pcb')return;
    if(inPcb())pcbView(!!panel);if(panel)renderPanel();else if(V.tab==='pjob')renderPanel();
  },panel?0:200);
}
function pcbZoom(f,cx,cy){
  var sv=$('#pcbv');if(cx==null){cx=sv.clientWidth/2;cy=sv.clientHeight/2;}
  var z2=Math.max(0.3,Math.min(200,PV.z*f)),k=z2/PV.z;
  PV.tx=cx-(cx-PV.tx)*k;PV.ty=cy-(cy-PV.ty)*k;PV.z=z2;pcbView(false);
}
(function(){
  var sv=document.getElementById('pcbv'),ptr=new Map(),last=null;
  sv.addEventListener('wheel',function(e){e.preventDefault();var r=sv.getBoundingClientRect();pcbZoom(e.deltaY<0?1.15:1/1.15,e.clientX-r.left,e.clientY-r.top);},{passive:false});
  var bd=null,tabClick=null;
  sv.addEventListener('pointerdown',function(e){
    sv.setPointerCapture(e.pointerId);ptr.set(e.pointerId,[e.clientX,e.clientY]);last=null;bd=null;
    tabClick=(V.tabEdit&&PM&&e.button===0&&ptr.size===1)?{sx:e.clientX,sy:e.clientY,id:e.pointerId}:null;
    if(!V.tabEdit&&ptr.size===1&&PM&&e.button===0&&e.target.closest&&e.target.closest('#pcbbrd')){
      var L=pcbLayout(),st=pcbCur(),sec=!!(L.flip&&st&&st.def.id!=='s1');
      bd={sx:e.clientX,sy:e.clientY,L:L,sec:sec,dx:0,dy:0,moved:false,id:e.pointerId};
    }
  });
  sv.addEventListener('pointermove',function(e){
    if(!ptr.has(e.pointerId))return;
    var o=ptr.get(e.pointerId),n=[e.clientX,e.clientY];
    if(ptr.size===1&&bd&&bd.id===e.pointerId){
      var dxp=e.clientX-bd.sx,dyp=e.clientY-bd.sy;
      if(!bd.moved&&Math.hypot(dxp,dyp)<4)return;
      bd.moved=true;var L=bd.L,b=L.b,dx=dxp/PV.z,dy=-dyp/PV.z,ox0=bd.sec?L.ox2:L.ox;
      var nx=ox0+dx,ny=L.oy+dy;
      if(!e.shiftKey){nx=Math.round(nx*10)/10;ny=Math.round(ny*10)/10;}
      if(L.W>=b.w)nx=Math.max(0,Math.min(L.W-b.w,nx));
      if(L.H>=b.h)ny=Math.max(0,Math.min(L.H-b.h,ny));
      bd.dx=nx-ox0;bd.dy=ny-L.oy;bd.nx=nx;bd.ny=ny;
      var gb=document.getElementById('pcbbrd');if(gb)gb.setAttribute('transform','translate('+bd.dx+' '+bd.dy+')');
      var cd=document.getElementById('coord');if(cd)cd.textContent='Kart: soldan '+(bd.sec?L.W-b.w-nx:nx).toFixed(1)+', alttan '+ny.toFixed(1)+' mm';
      return;
    }
    if(ptr.size===1){PV.tx+=n[0]-o[0];PV.ty+=n[1]-o[1];ptr.set(e.pointerId,n);var w=document.getElementById('pcbw');if(w)w.setAttribute('transform','matrix('+PV.z+' 0 0 '+(-PV.z)+' '+PV.tx+' '+PV.ty+')');var lb=document.getElementById('pclab2');if(lb&&PM!==undefined)lb.outerHTML=pcbLabels(pcbLayout());}
    else if(ptr.size===2){
      var ids=Array.from(ptr.keys()),a=ptr.get(ids[0]),b=ptr.get(ids[1]),d0=Math.hypot(a[0]-b[0],a[1]-b[1]);
      ptr.set(e.pointerId,n);a=ptr.get(ids[0]);b=ptr.get(ids[1]);
      var d1=Math.hypot(a[0]-b[0],a[1]-b[1]),r=sv.getBoundingClientRect();
      if(d0>0)pcbZoom(d1/d0,(a[0]+b[0])/2-r.left,(a[1]+b[1])/2-r.top);
    }
  });
  function up(e){
    ptr.delete(e.pointerId);
    if(tabClick&&tabClick.id===e.pointerId){var tc0=tabClick;tabClick=null;if(e.type==='pointerup'&&Math.hypot(e.clientX-tc0.sx,e.clientY-tc0.sy)<5)pcbTabClick(e.clientX,e.clientY);}
    if(bd&&bd.id===e.pointerId){
      var d=bd;bd=null;
      if(d.moved&&d.nx!=null){
        var P=S.pcb,L=d.L;
        if(P.stockAuto){P.stockAuto=false;P.stockW=+L.W.toFixed(2);P.stockH=+L.H.toFixed(2);}
        P.placeManual=true;P.offX=+(d.sec?L.W-L.b.w-d.nx:d.nx).toFixed(2);P.offY=+d.ny.toFixed(2);
        pcbTouch(true);
      }
    }
  }
  sv.addEventListener('pointerup',up);sv.addEventListener('pointercancel',up);
  var st=document.getElementById('stage');
  st.addEventListener('dragover',function(e){if(inPcb()){e.preventDefault();}});
  st.addEventListener('drop',function(e){
    if(!inPcb())return;e.preventDefault();
    var fl=Array.from((e.dataTransfer&&e.dataTransfer.files)||[]);if(fl.length)pcbLoadFiles(fl);
  });
  document.getElementById('pcbZip').addEventListener('change',function(){
    var fl=Array.from(this.files||[]);this.value='';if(fl.length)pcbLoadFiles(fl);
  });
})();
panelBody.addEventListener('input',function(e){
  var el=e.target;if(!el.dataset||el.dataset.pcb==null||el.dataset.t!=='num')return;
  var v=parseFloat(el.value);if(isNaN(v)){if(el.value===''&&/\.bit$/.test(el.dataset.pcb)){pcbSet(el.dataset.pcb,'');pcbTouch(false);}return;}
  pcbSet(el.dataset.pcb,v);pcbTouch(false);
});
panelBody.addEventListener('change',function(e){
  var el=e.target;if(!el.dataset||el.dataset.pcb==null)return;
  var v;if(el.dataset.t==='chk')v=el.checked;else if(el.dataset.t==='sel')v=el.value;else{v=parseFloat(el.value);if(isNaN(v)){if(el.value===''&&/\.bit$/.test(el.dataset.pcb))v='';else return;}}
  if(el.dataset.pcb==='stockAuto'&&v===false&&PM){var L0=pcbLayout();S.pcb.stockW=+L0.W.toFixed(2);S.pcb.stockH=+L0.H.toFixed(2);}
  pcbSet(el.dataset.pcb,v);
  var p=el.dataset.pcb;
  if(/^iso\.passes$|^mill\.passes$|^mill\.tabN$/.test(p)&&typeof v==='number')pcbSet(p,Math.max(1,Math.round(v)));
  pcbTouch(true);
});
/* APK: telefondaki bütün zip'leri listele (WhatsApp klasörü dahil) */
var ZIPC=null; /* son liste: pencere beklemeden açılsın */
function pcbZipRender(){
  var d=document.querySelector('.zipdlg');if(!d)return;
  var r=ZIPC,list=d.querySelector('.evlist');
  if(!r){list.innerHTML='<div class="note keep">Zip dosyaları aranıyor…</div>';return;}
  list.innerHTML=r.need?'<div class="note keep">Tüm zip dosyalarını (WhatsApp dahil) listelemek için "Tüm dosyalara erişim" izni gerekli. İzni açıp geri dön, sonra "Yenile".</div><button class="btn primary" data-zp="perm">İzin ver</button>'
    :(r.files.length?r.files.map(function(f,i){return '<button class="btn ziprow" data-zi="'+i+'"><b>'+esc(f.name)+'</b><small>'+new Date(f.time).toLocaleDateString('tr-TR')+' · '+Math.max(1,Math.round(f.size/1024))+' KB · '+esc(f.dir||'/')+'</small></button>';}).join(''):'<div class="note keep">Zip dosyası bulunamadı.</div>')+(r.more?'<div class="note keep">Diğer klasörler taranıyor…</div>':'');
}
window.pcbZipList=function(json){
  try{var r=JSON.parse(json);}catch(e){return;}
  /* çöp kutusu ve gizli dosyalar listelenmez */
  if(r.files)r.files=r.files.filter(function(f){return f.name.charAt(0)!=='.';});
  ZIPC=r;pcbZipRender();
};
function pcbZipScan(){
  var app=window.TalasApp;
  if(app.listZipsAsync){app.listZipsAsync();return;}
  /* eski APK: arama sayfayı kilitler, önce "aranıyor" yazısı çizilsin */
  setTimeout(function(){var s='{"files":[]}';try{s=app.listZips();}catch(e){}window.pcbZipList(s);},60);
}
function pcbZipPick(f,row){
  row.querySelector('small').textContent='Açılıyor…';
  setTimeout(function(){
    try{
      var data=window.TalasApp.readZip(f.path);
      if(!data){toast('Dosya okunamadı: '+f.name);pcbZipRender();return;}
      var bin=atob(data),u=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
      var d=document.querySelector('.zipdlg');if(d)d.remove();
      pcbLoadFiles([new File([u],f.name,{type:'application/zip'})]);
    }catch(e){toast('Dosya açılamadı: '+(e.message||e));pcbZipRender();}
  },60);
}
function pcbPickFile(){
  var app=window.TalasApp;
  if(!app||!app.listZips){$('#pcbZip').click();return;}
  if(document.querySelector('.zipdlg'))return;
  var d=document.createElement('div');d.className='evdlg zipdlg';d.setAttribute('role','dialog');
  d.innerHTML='<div class="kbcard evcard"><h4>Gerber zip seç</h4><div class="evlist"></div><div class="actions" style="margin-top:10px"><button class="btn sm" data-zp="re">Yenile</button><button class="btn sm" data-zp="other">Başka dosya…</button><button class="btn primary" data-zp="close">Kapat</button></div></div>';
  d.addEventListener('click',function(e){
    var t=e.target;
    if(t===d||t.closest('[data-zp="close"]')){d.remove();return;}
    if(t.closest('[data-zp="perm"]')){app.askFiles();return;}
    if(t.closest('[data-zp="re"]')){ZIPC=null;pcbZipRender();pcbZipScan();return;}
    if(t.closest('[data-zp="other"]')){d.remove();$('#pcbZip').click();return;}
    var b=t.closest('[data-zi]');if(!b||!ZIPC)return;
    pcbZipPick(ZIPC.files[+b.dataset.zi],b);
  });
  document.body.appendChild(d);
  if(ZIPC&&ZIPC.need)ZIPC=null;
  pcbZipRender();pcbZipScan();
}
/* ================= PDF'den PCB (raster izleme) ================= */
var PDFS=null,PDFV='3.11.174',PDFCDN='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/'+PDFV+'/';
function pdfLoadScript(src){return new Promise(function(res,rej){var s=document.createElement('script');s.src=src;s.onload=res;s.onerror=function(){rej(new Error('PDF kütüphanesi yüklenemedi. İnternet bağlantısını kontrol et.'));};document.head.appendChild(s);});}
async function pdfEnsure(){
  if(window.pdfjsLib)return;
  await pdfLoadScript(PDFCDN+'pdf.min.js');
  if(!window.pdfjsLib)throw new Error('PDF kütüphanesi başlatılamadı.');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFCDN+'pdf.worker.min.js';
}
function pdfDefaults(){return {layer:'top',mode:'dark',thr:128,color:'#000000',tol:70,dpi:800,scale:100,rot:0,mirror:false,holes:true,hmin:0.4,hmax:5};}
async function pdfOpen(file){
  try{
    toast('PDF açılıyor...');
    await pdfEnsure();
    var buf=await readFileAs(file,'buf');
    var doc=await window.pdfjsLib.getDocument({data:new Uint8Array(buf)}).promise;
    var prev=PDFS?PDFS.p:pdfDefaults();
    PDFS={name:file.name,doc:doc,pages:doc.numPages,page:1,p:prev,px:null,w:0,h:0,dpiEff:0,busy:false,msg:'',res:''};
    if(V.mode!=='pcb')setMode('pcb');
    V.tab='pfile';V.tabs.draw='pfile';if(V.page!=='draw')setPage('draw');
    await pdfRender();
  }catch(err){PDFS=null;toast('PDF açılamadı: '+(err&&err.message||err));renderPanel();}
}
async function pdfRender(){
  var D=PDFS;if(!D)return;D.busy=true;D.msg='Sayfa çiziliyor...';D.res='';renderPanel();
  await new Promise(function(r){setTimeout(r,30);});
  try{
    var pg=await D.doc.getPage(D.page),v1=pg.getViewport({scale:1}),dpi=+D.p.dpi||800,mp=24e6;
    var k=dpi/72;if(v1.width*k*v1.height*k>mp)k=Math.sqrt(mp/(v1.width*v1.height));
    var vp=pg.getViewport({scale:k}),cv=document.createElement('canvas');
    cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
    var cx=cv.getContext('2d',{willReadFrequently:true});cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);
    await pg.render({canvasContext:cx,viewport:vp}).promise;
    D.px=cx.getImageData(0,0,cv.width,cv.height).data;D.w=cv.width;D.h=cv.height;D.dpiEff=k*72;
    D.pageMM=[v1.width/72*25.4,v1.height/72*25.4];
  }catch(err){toast('PDF sayfası çizilemedi: '+(err.message||err));PDFS=null;}
  if(PDFS)PDFS.busy=false;
  renderPanel();
}
function pdfGray(){
  var D=PDFS,P=D.p,n=D.w*D.h,g=new Uint8Array(n),px=D.px,i,thr,inv=false;
  if(P.mode==='color'){
    var c=P.color,tr=parseInt(c.slice(1,3),16),tg=parseInt(c.slice(3,5),16),tb=parseInt(c.slice(5,7),16);
    for(i=0;i<n;i++){var dr=px[i*4]-tr,dg=px[i*4+1]-tg,db=px[i*4+2]-tb;g[i]=Math.min(255,Math.round(Math.sqrt(dr*dr+dg*dg+db*db)*255/441.7));}
    thr=Math.max(1,Math.min(255,P.tol));
  }else{
    for(i=0;i<n;i++)g[i]=Math.round(0.299*px[i*4]+0.587*px[i*4+1]+0.114*px[i*4+2]);
    thr=Math.max(1,Math.min(255,P.thr));inv=P.mode==='light';
  }
  return {src:{w:D.w,h:D.h,g:g},thr:thr,inv:inv};
}
function pdfThumb(){
  var D=PDFS,c=document.getElementById('pdfThumb');if(!D||!D.px||!c)return;
  var tw=Math.min(320,D.w),k=tw/D.w,th=Math.max(1,Math.round(D.h*k)),G=pdfGray(),g=G.src.g,acc=new Float32Array(tw*th),cnt=new Float32Array(tw*th),x,y;
  c.width=tw;c.height=th;
  for(y=0;y<D.h;y++){var ty=Math.min(th-1,Math.floor(y*k)),row=y*D.w;for(x=0;x<D.w;x++){var ti=ty*tw+Math.min(tw-1,Math.floor(x*k)),on=g[row+x]<G.thr;if(G.inv)on=!on;acc[ti]+=on?1:0;cnt[ti]++;}}
  var cx=c.getContext('2d'),im=cx.createImageData(tw,th),i;
  for(i=0;i<tw*th;i++){var f=cnt[i]?acc[i]/cnt[i]:0;im.data[i*4]=Math.round(246-f*46);im.data[i*4+1]=Math.round(246-f*126);im.data[i*4+2]=Math.round(240-f*190);im.data[i*4+3]=255;}
  cx.putImageData(im,0,0);
}
function pdfArea(p){var a=0,i,n=p.length;for(i=0;i<n;i++){var q=p[(i+1)%n];a+=p[i][0]*q[1]-q[0]*p[i][1];}return a/2;}
async function pdfConvert(){
  var D=PDFS;if(!D||!D.px||D.busy)return;
  D.busy=true;D.msg='Bakır izleniyor (büyük sayfalarda 10-20 sn sürebilir)...';D.res='';renderPanel();
  await new Promise(function(r){setTimeout(r,60);});
  try{
    var P=D.p,G=pdfGray(),subs=traceGray(G.src,{thr:G.thr,inv:G.inv,tol:0.7,smooth:0});
    var s=25.4/D.dpiEff*(P.scale/100),W=D.w*s;
    var rotP=((+P.rot||0)%360+360)%360,H0=D.h*s;
    var loops=subs.map(function(sp){return sp.pts.map(function(q){var x=P.mirror?W-q[0]*s:q[0]*s,y=q[1]*s;return rotP===90?[H0-y,x]:rotP===180?[W-x,H0-y]:rotP===270?[y,W-x]:[x,y];});});
    loops=loops.filter(function(l){
      var x0=1e18,x1=-1e18,y0=1e18,y1=-1e18;l.forEach(function(q){x0=Math.min(x0,q[0]);x1=Math.max(x1,q[0]);y0=Math.min(y0,q[1]);y1=Math.max(y1,q[1]);});
      l.bw=x1-x0;l.bh=y1-y0;l.cx=(x0+x1)/2;l.cy=(y0+y1)/2;l.ar=pdfArea(l);
      return l.bw>0.04||l.bh>0.04;
    });
    var pgW=(rotP%180?D.h:D.w)*s,pgH=(rotP%180?D.w:D.h)*s,nFrame=0,keep=loops.filter(function(l){return !(l.bw>=0.9*pgW&&l.bh>=0.9*pgH);});
    if(keep.length&&keep.length<loops.length){nFrame=loops.length-keep.length;loops=keep;}
    if(!loops.length)throw new Error('PDF sayfasında bakır bulunamadı. Bakır rengini veya eşiği değiştir.');
    var big=loops.reduce(function(a,b){return Math.abs(b.ar)>Math.abs(a.ar)?b:a;}),sg=big.ar>0?1:-1,rings=[],holes=[];
    loops.forEach(function(l){
      var isHole=(l.ar>0?1:-1)!==sg;
      if(P.holes&&isHole){
        var asp=Math.abs(l.bw-l.bh)/Math.max(l.bw,l.bh),fill=Math.abs(l.ar)/(l.bw*l.bh),d=(l.bw+l.bh)/2;
        if(d>=P.hmin&&d<=P.hmax&&asp<0.2&&fill>0.68&&fill<0.86){holes.push({x:l.cx,y:l.cy,d:Math.round(d/0.05)*0.05||d,plated:true});return;}
      }
      rings.push(l.map(function(q){return [q[0],q[1]];}));
    });
    var side=P.layer,r;
    var wasPdf=!!(PM&&PM.src==='pdf');
    if(wasPdf){r=PM.r0||PM.r;}else{r={top:null,bottom:null,outline:[],holes:[],slots:[],ignored:[],notes:[],layers:[],roles:[]};}
    r[side]={rings:rings};
    r.roles=r.roles.filter(function(x){return x.role!==side;});
    r.roles.push({name:D.name+' (sayfa '+D.page+')',role:side,info:'PDF, '+Math.round(D.dpiEff)+' dpi, '+rings.length+' kontur'});
    if(holes.length){
      r.holes=r.holes.filter(function(h){return !holes.some(function(n){return Math.hypot(h.x-n.x,h.y-n.y)<0.2;});}).concat(holes);
    }
    r.notes=['PDF raster olarak izlendi. Ölçü, sayfa ölçeğinden alınır; kartın gerçek boyutunu kontrol et.'];
    var rr=[];[r.top,r.bottom].forEach(function(l){if(l)l.rings.forEach(function(q){rr.push(q);});});
    var x0=1e18,x1=-1e18,y0=1e18,y1=-1e18;rr.forEach(function(q){q.forEach(function(p){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1]);});});
    S.pcb.rectOutline=true;
    var keepRot=wasPdf?(+S.pcb.rot||0):0;
    pcbForget();PM={r:r,id:Date.now(),files:1,src:'pdf'};PM.r0=r;S.pcb.rot=keepRot;pcbRotApply();
    var U2=S.pcb.use;U2.top=!!r.top;U2.bottom=!!r.bottom;
    if(r.top&&r.bottom&&S.pcb.first!=='top'&&S.pcb.first!=='bottom')S.pcb.first='bottom';
    S.pcb.groups={};V.pstage=null;PCBG=null;PV.fit='stock';pcbSave();
    D.busy=false;
    var bw=x1-x0,bh=y1-y0;
    D.res='Aktarıldı: '+(side==='top'?'üst':'alt')+' bakır, '+rings.length+' kontur'+(holes.length?', '+holes.length+' delik':'')+'. Bakır '+bw.toFixed(1)+' × '+bh.toFixed(1)+' mm'+(nFrame?'. Sayfa çerçevesi/arka planı ('+nFrame+' şekil) yok sayıldı':'')+'.';
    if(V.mode!=='pcb')setMode('pcb');else pcbApply();
    renderPanel();pcbView(true);
    toast('PDF dönüştürüldü: '+(side==='top'?'üst':'alt')+' bakır, '+rings.length+' kontur'+(holes.length?', '+holes.length+' delik':'')+'. Bakır boyutu '+bw.toFixed(1)+' × '+bh.toFixed(1)+' mm.');
    if(bw>250||bh>250)setTimeout(function(){toast('Ölçü çok büyük görünüyor. PDF "sığdır" ile basılmış olabilir; Ölçek yüzdesini ayarla.');},3300);
  }catch(err){D.busy=false;toast(err.message||'Dönüştürme başarısız.');renderPanel();}
}
function pdfPanel(){
  var D=PDFS,h='<div><h3>PDF\'den PCB</h3><div class="actions"><button class="btn" data-act="pcbfile">PDF seç</button>'+(D?'<button class="btn sm" data-act="pcbpdfclose">Kapat</button>':'')+'</div>';
  if(!D){return h+'<div class="note" style="margin-top:6px">KiCad, EasyEDA veya başka bir programdan bakır katmanını PDF olarak al (1:1 ölçekte, siyah bakır, beyaz zemin). Gerber yoksa kullan. PDF raster olarak izlenir. Delik dosyası olmadığı için delikleri padlerin içindeki yuvarlak boşluklardan bulur.</div></div>';}
  if(D.busy)return h+'<div class="note" style="margin-top:6px"><b>İşleniyor...</b> '+esc(D.msg||'')+'<br>'+esc(D.name)+'</div></div>';
  if(!D.px)return h+'</div>';
  var P=D.p;setTimeout(pdfThumb,0);
  if(D.res)h+='<div class="note" style="margin-top:6px;color:var(--ok,#2e7d32)"><b>'+esc(D.res)+'</b></div>';
  h+='<div class="note" style="margin-top:6px"><b>'+esc(D.name)+'</b>: sayfa '+D.pageMM[0].toFixed(0)+' × '+D.pageMM[1].toFixed(0)+' mm, '+Math.round(D.dpiEff)+' dpi, '+D.w+' × '+D.h+' px.</div>'+
    '<div class="pdfth"><canvas id="pdfThumb"></canvas></div>'+
    '<div class="grid2" style="margin-top:6px">'+
    (D.pages>1?'<label class="f"><span>Sayfa</span><input type="number" min="1" max="'+D.pages+'" step="1" data-pdf="page" value="'+D.page+'"></label>':'')+
    '<label class="f"><span>Bu PDF hangi katman</span><select data-pdf="layer">'+opt('top',P.layer,'Üst bakır')+opt('bottom',P.layer,'Alt bakır')+'</select></label>'+
    '<label class="f"><span>Bakır rengi</span><select data-pdf="mode">'+opt('dark',P.mode,'Koyu (siyah)')+opt('light',P.mode,'Açık (beyaz)')+opt('color',P.mode,'Belirli renk')+'</select></label>'+
    (P.mode==='color'?'<label class="f"><span>Renk</span><input type="color" data-pdf="color" value="'+P.color+'"></label><label class="f"><span>Renk toleransı</span><input type="number" min="1" max="255" data-pdf="tol" value="'+P.tol+'"></label>':'<label class="f"><span>Eşik</span><input type="number" min="1" max="255" data-pdf="thr" value="'+P.thr+'"></label>')+
    '<label class="f"><span>Çözünürlük<em>dpi</em></span><select data-pdf="dpi">'+[400,600,800,1000,1200].map(function(v){return opt(v,P.dpi,v+' dpi');}).join('')+'</select></label>'+
    '<label class="f"><span>Ölçek<em>%</em></span><input type="number" min="10" max="1000" step="0.1" data-pdf="scale" value="'+P.scale+'"></label><label class="f"><span>Sayfayı döndür</span><select data-pdf="rot">'+[0,90,180,270].map(function(v){return opt(v,P.rot||0,v+'°');}).join('')+'</select></label></div>'+
    '<div style="margin-top:6px"><label class="chk"><input type="checkbox" data-pdf="mirror"'+(P.mirror?' checked':'')+'>Alttan bakışla basılmış (aynala)</label></div>'+
    '<div style="margin-top:6px"><label class="chk"><input type="checkbox" data-pdf="holes"'+(P.holes?' checked':'')+'>Pad içindeki yuvarlak boşlukları delik say</label></div>'+
    (P.holes?'<div class="grid2" style="margin-top:6px"><label class="f"><span>En küçük delik<em>mm</em></span><input type="number" step="0.1" min="0.2" data-pdf="hmin" value="'+P.hmin+'"></label><label class="f"><span>En büyük delik<em>mm</em></span><input type="number" step="0.1" min="0.5" data-pdf="hmax" value="'+P.hmax+'"></label></div>':'')+
    '<div class="actions" style="margin-top:8px"><button class="btn primary" data-act="pcbpdfconv">Dönüştür ve ekle</button></div>'+
    '<div class="note" style="margin-top:6px">Önizlemede koyu alanlar bakır olarak okunacak kısımdır. Sayfa döndürme önizlemeye yansımaz; dönüşümden sonra haritada görünür. Beyaz zeminde siyah iz çıkana kadar eşiği veya rengi ayarla. Çift yüz için üst ve alt PDF\'yi sırayla ekle (aynı sayfa ölçüsü ve konumuyla dışa aktarılmış olmalı). Kart kenarı PDF\'den alınmaz, bakır sınırına 2 mm eklenerek dikdörtgen çizilir.</div></div>';
  return h;
}
panelBody.addEventListener('change',function(e){var el=e.target;if(el&&el.dataset&&el.dataset.prole!=null)pcbRebuild(el.dataset.prole,el.value);});
panelBody.addEventListener('input',function(e){
  var el=e.target;if(!el.dataset||el.dataset.pdf==null||!PDFS)return;
  var k=el.dataset.pdf,P=PDFS.p;
  if(k==='thr'||k==='tol'||k==='scale'||k==='hmin'||k==='hmax'){var v=parseFloat(el.value);if(!isNaN(v)){P[k]=v;if(k==='thr'||k==='tol')pdfThumb();}}
  else if(k==='color'){P.color=el.value;pdfThumb();}
});
panelBody.addEventListener('change',function(e){
  var el=e.target;if(!el.dataset||el.dataset.pdf==null||!PDFS)return;
  var k=el.dataset.pdf,P=PDFS.p;
  if(k==='mirror'||k==='holes'){P[k]=el.checked;renderPanel();return;}
  if(k==='layer'||k==='mode'){P[k]=el.value;renderPanel();return;}
  if(k==='rot'){P.rot=+el.value;renderPanel();return;}
  var v=parseFloat(el.value);if(isNaN(v))return;
  if(k==='page'){PDFS.page=Math.max(1,Math.min(PDFS.pages,Math.round(v)));pdfRender();return;}
  if(k==='dpi'){P.dpi=v;pdfRender();return;}
  P[k]=v;
});

function pcbSet(path,v){
  var k=path.split('.'),o=S.pcb,i;
  for(i=0;i<k.length-1;i++){if(o[k[i]]==null||typeof o[k[i]]!=='object')o[k[i]]={};o=o[k[i]];}
  if(k[0]==='groups'&&k[2]==='use'&&v===true){o[k[k.length-1]]=true;return;}
  o[k[k.length-1]]=v;
}
function pcbSetStage(id){V.pstage=id;PCBG=PCBG;pcbApply();if(V.pv)renderPv();}
