'use strict';

/* ================= PCB iş akışı sihirbazı ================= */
var PW={i:0,run:false,abort:false,dlg:null,res:null};
function pcbSegs(st){
  var segs=[],cur=[],bit=st.bits[st.act]||st.bits[0],nm=bit?bit.name:'uç',dia=bit?bit.dia:0;
  function flush(){if(cur.some(function(l){return /^G[0-3]\b/.test(l.replace(/\(.*?\)/g,'').trim());}))segs.push({lines:cur,bit:nm,dia:dia});cur=[];}
  st.gen.lines.forEach(function(l){
    var c=l.replace(/\(.*?\)/g,'').replace(/;.*$/,'').trim();
    if(/^M0\b/.test(c)){
      flush();var m=/Bit degistir: (.*?) D=([\d.]+)mm/.exec(l);
      if(m){nm=m[1];dia=+m[2];}
      return;
    }
    if(/^M(2|30)\b/.test(c))return;
    cur.push(l);
  });
  flush();return segs;
}
function pcbWizSteps(){
  var out=[];
  if(!PM)return out;
  pcbStages().forEach(function(st){
    if(!st.gen)return;
    var sg=pcbSegs(st);
    sg.forEach(function(q,k){out.push({sid:st.def.id,side:st.def.side,iso:!!st.def.iso,k:k,n:sg.length,bit:q.bit,dia:q.dia,title:st.def.title});});
  });
  return out;
}
function pcbSleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
async function pcbWaitIdle(){
  var t0=Date.now();await pcbSleep(700);
  while(M.port&&!PW.abort&&/^(Run|Hold|Jog|Home|Door)/.test(M.state||'')&&Date.now()-t0<6*3600e3)await pcbSleep(250);
}
/* Pencereler: sürüklenebilir ve boyutlandırılabilir (kalıcı) */
function winify(el,handle,key){
  var K='talas-win-'+key,st={w:0,h:0,dx:0,dy:0};
  try{var q=JSON.parse(localStorage.getItem(K)||'null');if(q&&typeof q==='object')st=q;}catch(e){}
  function save(){try{localStorage.setItem(K,JSON.stringify(st));}catch(e){}}
  function clampPos(){var vw=innerWidth,vh=innerHeight,r=el.getBoundingClientRect();
    var bx=r.left-(+st.dx||0),by=r.top-(+st.dy||0);
    st.dx=Math.max(-bx-r.width+60,Math.min(vw-bx-60,+st.dx||0));
    st.dy=Math.max(-by,Math.min(vh-by-40,+st.dy||0));}
  function apply(){
    if(st.w>=240){el.style.width=Math.min(st.w,innerWidth-8)+'px';el.style.maxWidth='none';}
    if(st.h>=120){el.style.height=Math.min(st.h,innerHeight-8)+'px';el.style.maxHeight='none';}
    el.style.setProperty('--dx',(+st.dx||0)+'px');el.style.setProperty('--dy',(+st.dy||0)+'px');
  }
  apply();
  var grip=document.createElement('div');grip.className='rsz';grip.title='Boyutlandır';el.appendChild(grip);
  if(handle){handle.classList.add('winh');}
  function track(ev,move,done){
    ev.preventDefault();
    function mv(e){move(e);}
    function up(e){document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',up);if(done)done();save();}
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up);
  }
  if(handle)handle.addEventListener('pointerdown',function(e){
    if(e.target.closest('button,input,select,a'))return;
    var x0=e.clientX,y0=e.clientY,dx0=+st.dx||0,dy0=+st.dy||0;
    track(e,function(m){st.dx=dx0+m.clientX-x0;st.dy=dy0+m.clientY-y0;clampPos();apply();});
  });
  if(handle)handle.addEventListener('dblclick',function(e){if(e.target.closest('button,input,select,a'))return;st={w:0,h:0,dx:0,dy:0};el.style.width='';el.style.height='';el.style.maxWidth='';el.style.maxHeight='';apply();save();});
  grip.addEventListener('pointerdown',function(e){
    var r=el.getBoundingClientRect(),x0=e.clientX,y0=e.clientY,w0=r.width,h0=r.height;
    track(e,function(m){st.w=Math.max(260,Math.min(innerWidth-8,w0+m.clientX-x0));st.h=Math.max(140,Math.min(innerHeight-8,h0+m.clientY-y0));apply();});
  });
}
function pcbAsk(title,body,ok,extra){
  return new Promise(function(res){
    if(PW.dlg){PW.dlg.remove();}
    var d=document.createElement('div');d.className='pwdlg';d.setAttribute('role','alertdialog');
    d.innerHTML='<h4>'+esc(title)+'</h4><div class="pwb">'+body+'</div><div class="actions">'+(extra||[]).map(function(e,i){return '<button class="btn sm" data-x="'+i+'">'+esc(e.label)+'</button>';}).join('')+'<button class="btn" data-no="1">İptal</button><button class="btn primary'+(/^▶/.test(ok)?' go':'')+'" data-ok="1">'+esc(ok)+'</button></div>';
    function close(v){document.removeEventListener('keydown',kd,true);d.remove();if(PW.dlg===d){PW.dlg=null;PW.res=null;}res(v);}
    function okNow(){var ob=d.querySelector('[data-ok]');if(ob&&ob.disabled)return;PW.chk={};d.querySelectorAll('input[type=checkbox]').forEach(function(c){PW.chk[c.id]=c.checked;});d.querySelectorAll('input[type=radio]:checked').forEach(function(c){PW.chk[c.name]=c.value;});close(true);}
    function kd(e){if(e.key==='Enter'&&!(e.target&&/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)&&e.target.type!=='checkbox')){e.preventDefault();e.stopPropagation();okNow();}else if(e.key==='Escape'){close(false);}}
    document.addEventListener('keydown',kd,true);
    d.addEventListener('click',function(e){
      var b=e.target.closest('button');if(!b)return;
      if(b.dataset.ok)okNow();else if(b.dataset.no)close(false);else if(b.dataset.x!=null)extra[+b.dataset.x].fn();
    });
    document.body.appendChild(d);PW.dlg=d;PW.res=close;winify(d,d.querySelector('h4'),'pw');var okb=d.querySelector('[data-ok]'),rq=d.querySelectorAll('input.pwreq');if(okb&&rq.length){okb.disabled=true;okb.title='Devam için tüm kutuları işaretle';d.addEventListener('change',function(){var all=true;rq.forEach(function(c){if(!c.checked)all=false;});okb.disabled=!all;});}if(okb&&!okb.disabled)okb.focus();
  });
}
function pcbWizRender(){if(V.tab==='gcode'&&V.page==='mach')renderPanel();}
async function pcbWizStep(steps,i){
  var s=steps[i],prev=i>0?steps[i-1]:null,P=S.pcb,tcz=+P.tcZ||25,ok,
    label='Adım '+(i+1)+'/'+steps.length+': '+s.title+(s.n>1?' (uç '+(s.k+1)+'/'+s.n+')':'');
  pcbSetStage(s.sid);
  function bad(){return !!M.err||!M.port;}
  function fail(m){toast(m);return false;}
  function G(ti,b,okl,x){return pcbAsk(label+' · '+ti,b,okl,x);}
  function CK(id,x){return '<label class="chk pwchk"><input type="checkbox" class="pwreq" id="'+id+'">'+x+'</label>';}
  function RD(v,x,sub,on,dis){return '<label class="chk pwchk"><input type="radio" name="pwmode" value="'+v+'"'+(on?' checked':'')+(dis?' disabled':'')+'><span><b>'+x+'</b><br><small>'+sub+'</small></span></label>';}
  var rdy=mReady();if(rdy)return fail(rdy);
  if(!prev){
    ok=await G('Hazırlık','<ol class="steps"><li>Kütüğü tablaya sağlam sabitle.</li><li>Ucu kütüğün <b>sol alt köşesine</b> getir, X ve Y sıfırını ayarla.</li></ol>'+(s.side==='bottom'?'<div class="note">İlk yüz <b>alt yüz</b>: bakır yüz yukarı bakar, ayna görüntüsüyle kazınır.</div>':'')+CK('pwK1','Kütük sağlam sabitlendi')+CK('pwK2','X ve Y sıfırı kütüğün sol alt köşesinde ayarlı'),'Onayla, devam',[{label:'Şu anki konumu X0 Y0 yap',fn:function(){runLines(['G54','G10 L20 P1 X0 Y0']);toast('X ve Y sıfırı ayarlandı.');}}]);
    if(!ok)return false;
  }else if(prev.side!==s.side){
    ok=await G('Kütüğü çevir','Önceki yüz bitti. Kütüğü <b>dikey eksen etrafında</b> (sol-sağ) çevir.'+(P.use.align?' Delikler kartın arka (Y+) tarafında kalmalı; ters kalıyorsa yanlış çevirmişsin.':'')+CK('pwF1','Kütüğü sol-sağ yönde çevirdim')+(P.use.align?CK('pwF2','İki hizalama deliği pimlere oturdu'):'')+CK('pwF3','X ve Y sıfırı aynı kaldı (değiştirmedim)'),'Onayla, devam');
    if(!ok)return false;
    if(P.use.align&&pcbTwo()){var rA=await pcbAlignCheck();if(rA===null)return false;}
  }
  var sameBit=!!prev&&prev.side===s.side&&prev.bit===s.bit&&prev.dia===s.dia&&!s.iso;
  M.err=null;
  if(sameBit){toast('Aynı uç ('+s.bit+'): uç değiştirme ve Z probe atlandı.');}
  else{
    await runLines(['G21','G90','M5','G0 Z'+fnum(tcz)]);await pcbWaitIdle();
    if(bad())return fail(M.err||'Bağlantı yok.');
    var isoFirst=!!s.iso&&s.k===0;
    var ii=P.iso,inf=s.iso?'<br><small>V-uç: '+ii.angle+'° açı, '+ii.tip+' mm uç kalınlığı, kazıma derinliği '+ii.depth+' mm</small>':'';
    ok=await G('Ucu tak','Mil durdu, Z <b>'+tcz+' mm</b> yukarıda.<div class="pwbit">Takılacak uç:<br><b>'+esc(s.bit)+'</b>'+inf+(prev?'<br><small>Önceki uç: '+esc(prev.bit)+'</small>':'')+'</div>'+CK('pwB1','<b>'+esc(s.bit)+'</b> ucunu taktım')+CK('pwB2','Uç kovana tam oturdu ve iyice sıkıldı'),'Onayla, devam');
    if(!ok)return false;
    var saved=isoFirst?pcbHmLoad():null;
    var askHm=isoFirst;
    ok=await G(askHm?'Z probe ve yükseklik haritası':'Z probe (yeni uç)',
      'Ucun boyuna göre Z0 ayarlamak için <b>Z probe</b> başlatılır. '+(askHm?'Uç parçaya dokununca o konumda kalır, Z0 onay/ince ayar penceresi açılır; kapanınca <b>height mapping</b> (yükseklik haritası) yapılıp yapılmayacağı sorulur.':'<b>Uç değişti, her ucun boyu farklıdır: Z0 yeniden ölçülmesi önerilir</b> (zorunlu değil). Yükseklik haritası bu aşamada tekrar çıkarılmaz'+(P.useHm&&PHMS[s.side]?' (bu yüzün haritası zaten var ve G-code\'a uygulanıyor).':'.'))+
      RD('none','Probe yapma','Mevcut Z0 aynen kalır. Z probe önerilir: uç boyu farklıysa kesim yanlış derinlikte olur veya uç plakaya çarpar.',false,false)+
      RD('z',askHm?'Z probe + yeni yükseklik haritası':'Z probe yap','Bağlantı uyarısı → dokun ve bekle → Z0 onayı (Z+/Z− mm)'+(askHm?' → harita sorusu':'')+' → probu sök.',true,false)+
      (saved?RD('hmsaved','Z probe + kayıtlı harita','Kayıt: '+new Date(saved.t).toLocaleString('tr-TR')+'. Kütüğü yerinden oynatmadıysan haritayı yeniden taramaz.',false,false):''),'Seç ve devam');
    if(!ok)return false;
    var mode=(PW.chk&&PW.chk.pwmode)||'z',useSaved=mode==='hmsaved'&&!!saved;
    if(s.iso){if(useSaved){P.useHm=true;PHMS[s.side]=JSON.parse(JSON.stringify(saved.hm));}else if(mode==='none'&&s.k===0){P.useHm=false;}PCBG=null;pcbSave();}
    if(mode!=='none'){
      var prRes=null;
      for(;;){
        M.err=null;M.prb=null;
        prRes=await zProbe({label:label,skipHmAsk:useSaved||!isoFirst,wantHm:isoFirst&&!useSaved,xyDef:!prev&&PW.i===0});
        if(prRes&&prRes.aborted)return false;
        if(prRes&&prRes.ok)break;
        var again=await pcbAsk('Z probe başarısız',esc(M.err||'Prob temas bulamadı.')+'<br>Klips, kablo ve plakayı kontrol et.','Tekrar dene');
        if(!again)return false;M.err=null;
      }
      if(useSaved){
        /* uç yukarı kaldırıldı ve prob söktürüldü (zProbe içinde) */
      }else if(s.iso&&prRes.mapped){
        mode='hm';P.useHm=true;pcbSave();
        toast('Yükseklik haritası ('+(s.side==='top'?'üst':'alt')+' yüz) hazır.');
      }else if(isoFirst&&!useSaved){
        P.useHm=false;PCBG=null;pcbSave();
      }
    }
    PW.mode=mode;
  }
  pcbSetStage(s.sid);
  var st=pcbStages().filter(function(q){return q.def.id===s.sid;})[0],seg=st&&st.gen?pcbSegs(st)[s.k]:null;
  if(!seg)return fail('Adımın G-code\'u bulunamadı.');
  var tm=st.gen&&st.gen.stats?st.gen.stats.timeMin:0,ml={hm:'Z probe + yükseklik haritası',hmsaved:'Z probe + kayıtlı harita',z:'Z probe',none:'probe yapılmadı (mevcut Z0)'};
  V.dry=false;
  ok=await G('Başlamaya hazır','<div class="pwbit"><b>'+esc(s.title)+'</b><br>Uç: '+esc(s.bit)+(sameBit?'':'<br>Z: '+(ml[PW.mode]||'—'))+(tm?'<br>Tahmini süre (aşama): '+fmtTime(tm):'')+'</div>'+readyRows(s,sameBit)+CK('pwG1','Mil çevresi temiz, acil durdurmaya erişebiliyorum')+dryCk(),'▶ KAZIMAYI BAŞLAT');
  if(!ok)return false;
  V.dry=!!(PW.chk&&PW.chk.pwdry);
  M.err=null;M.stopReq=false;M.jobRun=true;
  await runLines(['G21','G90','G54','G0 Z'+fnum(P.safeZ)].concat(V.dry?dryLines(seg.lines):seg.lines));
  M.jobRun=false;
  if(M.err||M.stopReq||!M.port){toast(M.err||'İş durduruldu.');return false;}
  await pcbWaitIdle();
  await runLines(['G90','M5','G0 Z'+fnum(tcz)]);await pcbWaitIdle();
  return !M.err;
}
async function pcbAlignCheck(){
  var P=S.pcb,L=pcbLayout(),zc=(+P.safeZ||3)+3,pts=[[L.hx1,L.hy],[L.hx2,L.hy]],ok,skip=false,i;
  function jog(ax,v){return {label:ax+(v>0?' +':' −')+Math.abs(v),fn:function(){runLines(['G21','G91','G0 '+ax+v,'G90']);}};}
  var nud=[jog('X',-0.5),jog('X',-0.05),jog('X',0.05),jog('X',0.5),jog('Y',-0.5),jog('Y',-0.05),jog('Y',0.05),jog('Y',0.5)];
  ok=await pcbAsk('Hizalama kontrolü','Kütük çevrildi. Pimlere oturduğunu doğrulamak için uç sırayla iki pim deliğinin üstüne gidecek (Z '+zc+' mm). Ucu yandan bakarak pim merkezine getirip onaylarsan kayma ölçülür ve ikinci yüzün konumu otomatik düzeltilir.'+wzCK('pwA1','Kütük iki pime de tam oturuyor'),'Kontrol et',[{label:'Atla',fn:function(){skip=true;PW.res(true);}}]);
  if(!ok)return null;
  if(skip)return false;
  for(;;){
    var dl=[];
    for(i=0;i<2;i++){
      await runLines(['G21','G90','G54','G0 Z'+fnum(zc),'G0 X'+fnum(pts[i][0])+' Y'+fnum(pts[i][1])]);await pcbWaitIdle();
      if(M.err||!M.port){toast(M.err||'Bağlantı yok.');return null;}
      ok=await pcbAsk('Hizalama kontrolü · Pim '+(i+1)+'/2','Uç pim '+(i+1)+' üstünde. Ucu yandan bakarak <b>pimin merkezine</b> getir (düğmelerle 0,05 / 0,5 mm kaydır), sonra onayla.<div class="pwbit" id="pwPos">Konum: bekleniyor</div>'+wzCK('pwA2','Uç pimin merkezinde'),'Konumu kaydet',nud);
      if(!ok)return null;
      if(!M.wpos){toast('Konum okunamadı.');return null;}
      dl.push([M.wpos[0]-pts[i][0],M.wpos[1]-pts[i][1]]);
    }
    var ax=(dl[0][0]+dl[1][0])/2,ay=(dl[0][1]+dl[1][1])/2,sp=Math.hypot(dl[0][0]-dl[1][0],dl[0][1]-dl[1][1]),again=false;
    var msg='Pim 1 sapması: X '+dl[0][0].toFixed(2)+'  Y '+dl[0][1].toFixed(2)+'<br>Pim 2 sapması: X '+dl[1][0].toFixed(2)+'  Y '+dl[1][1].toFixed(2)+'<br>Ortalama: <b>X '+ax.toFixed(2)+'  Y '+ay.toFixed(2)+'</b> mm'
      +(sp>0.3?'<div class="warn" style="margin-top:6px">İki pim arasındaki fark '+sp.toFixed(2)+' mm: kütük pimlere tam oturmamış olabilir. Yeniden oturtup tekrar dene.</div>':'')
      +(Math.hypot(ax,ay)>3?'<div class="warn" style="margin-top:6px">Sapma 3 mm\'den büyük: X/Y sıfırı değişmiş olabilir. Kontrol et.</div>':'')
      +'<div class="note" style="margin-top:6px">"Uygula" ikinci yüz kayma düzeltmesini bu değere ayarlar (şu an X '+(+P.align.cx||0)+', Y '+(+P.align.cy||0)+').</div>';
    ok=await pcbAsk('Hizalama sonucu',msg,'Uygula',[{label:'Tekrar dene',fn:function(){again=true;PW.res(true);}}]);
    if(!ok)return null;
    if(again)continue;
    P.align.cx=+ax.toFixed(2);P.align.cy=+ay.toFixed(2);PCBG=null;pcbSave();
    toast('İkinci yüz düzeltmesi: X '+P.align.cx+', Y '+P.align.cy+' mm.');
    return true;
  }
}
function pcbPfData(steps){
  var P=S.pcb,M=PM.r,used={},W=[],R=[],L=pcbLayout();
  steps.forEach(function(s){used[s.sid]=1;});
  (L.warn||[]).concat(M.notes||[]).forEach(function(w){if(W.indexOf(w)<0)W.push(w);});
  pcbStages().forEach(function(st){
    if(!used[st.def.id])return;
    (st.warn||[]).concat((st.gen&&st.gen.warnings)||[]).forEach(function(w){if(!/aynı kütükte üretilecek/.test(w)&&W.indexOf(w)<0)W.push(w);});
  });
  var n=M.outline.length,tp=(P.mill.tabPos||[]).length;
  R.push([!P.use.outline||n>0||!!P.rectOutline,'Kart kenarı',n?'bulundu':P.use.outline?(P.rectOutline?'bakır sınırı + 2 mm':'yok, kenar kesimi yapılmaz'):'kesim kapalı']);
  R.push([true,'Delik / oluk',M.holes.length+' delik, '+M.slots.length+' oluk']);
  R.push([true,'Yüz',pcbTwo()?'çift yüz, hizalama delikli':'tek yüz ('+(P.use.bottom?'alt':'üst')+')']);
  if(P.use.outline)R.push([!!P.mill.tabs&&(P.mill.tabAuto!==false||tp>0),'Köprüler',!P.mill.tabs?'yok, kart kesimde serbest kalır':P.mill.tabAuto===false?tp+' köprü (elle)':P.mill.tabN+' köprü (otomatik)']);
  R.push([true,'Yükseklik haritası',P.useHm?'açık (Z probe sırasında çıkarılır)':'kapalı']);
  var dr=PM._drc&&PM._drc.key===pcbDrcKey()?PM._drc:null;
  if(!dr){try{dr=PM._drc=pcbDrcRun();}catch(e){dr=null;}}
  if(dr){
    var sm=dr.total?Object.keys(DRCK).filter(function(k){return dr.cnt[k];}).map(function(k){return DRCK[k]+': '+dr.cnt[k];}).join(', '):'';
    R.push([!dr.total,'Kart kontrolü (DRC)',dr.total?dr.total+' sorun ('+sm+'). Kısa devre, kopuk iz veya kırık uç riski; Kart sayfası → İşler ve kontrol sekmesinde haritada görünür':'sorun yok']);
  }
  return {R:R,W:W,sig:JSON.stringify([R,W])};
}
/* Ön kontrol listesi: kart yüklenince bir kez gösterilir, sihirbaz başında yalnızca içerik değiştiyse tekrar sorulur */
async function pcbPreflight(steps,early){
  var d=pcbPfData(steps),R=d.R,W=d.W;
  var bad=W.length>0||R.some(function(r){return !r[0];});
  var body=(early?'<div class="note" style="margin-bottom:6px">Kartı kontrol ettim. Sorun varsa şimdi düzelt; kazımaya geçince tekrar sorulmaz.</div>':'')+R.map(function(r){return '<div class="chk" style="cursor:default"><b style="color:var(--'+(r[0]?'ok':'danger')+')">'+(r[0]?'✓':'✕')+'</b><span><b>'+r[1]+'</b> · '+esc(r[2])+'</span></div>';}).join('')+(W.length?'<div class="warn" style="margin-top:8px"><b>'+W.length+' uyarı</b><ul style="margin:6px 0 0 18px">'+W.map(function(w){return '<li>'+esc(w)+'</li>';}).join('')+'</ul></div>':'')+(bad?wzCK('pwW1','Yukarıdakileri okudum, bu şekilde devam etmek istiyorum'):'');
  var okq=await pcbAsk(early?'Kart ön kontrolü':'İş öncesi kontrol listesi',body,early?'Tamam':'Devam');
  if(okq)PM._pfAck=d.sig;
  return okq;
}
async function pcbEarlyCheck(){
  try{
    if(!PM||PW.run||PW.dlg||V.mode!=='pcb')return;
    var steps=pcbWizSteps();if(!steps.length)return;
    await pcbPreflight(steps,true);
  }catch(e){}
}
async function pcbWizStart(){
  if(PW.run){toast('İş akışı zaten çalışıyor.');return;}
  V.dry=false;
  var rdy=mReady();if(rdy){toast(rdy);return;}
  var steps=pcbWizSteps();if(!steps.length){toast('Çalıştırılacak PCB işlemi yok.');return;}
  if(S.pcb.use.outline&&PM&&!PM.r.outline.length&&!S.pcb.rectOutline){var go=await pcbAsk('Kart kenarı bulunamadı','Gerber\'da kapalı bir kart kenarı (outline) çizgisi yok; <b>kenar kesimi yapılmayacak</b>. Dosya rolünü 1. sayfadan elle seçebilir veya "bakır sınırı + 2 mm dikdörtgen" seçeneğini açabilirsin.','Yine de devam');if(!go)return;}
  if(PW.i===0&&PM&&PM.r){var pd=pcbPfData(steps);if(PM._pfAck!==pd.sig){var okp=await pcbPreflight(steps);if(!okp)return;}}
  if(PW.i>=steps.length)PW.i=0;
  PW.run=true;PW.abort=false;pcbWizRender();
  try{
    while(PW.i<steps.length&&!PW.abort){
      var ok=await pcbWizStep(steps,PW.i);
      if(!ok){PW.abort=true;break;}
      PW.i++;pcbWizRender();
    }
    if(!PW.abort&&PW.i>=steps.length){PW.i=0;toast('PCB işi tamamlandı. Z yukarıda.');await pcbAsk('PCB işi tamamlandı','Tüm adımlar bitti, Z yukarıda. Kart köprülerini kesip kenarları zımparala.','Tamam');}
    else if(PW.abort)toast('İş akışı durdu. "Devam et" ile bu adımdan sürdürebilirsin.');
  }catch(e){toast('İş akışı hatası: '+(e.message||e));}
  PW.run=false;if(PW.dlg){PW.dlg.remove();PW.dlg=null;}pcbWizRender();
}
function pcbWizStop(){
  PW.abort=true;if(PW.res)PW.res(false);
  if(M.running||M.busy)machAction('stop');
  pcbWizRender();
}
function pcbWizHtml(){
  if(!PM)return '';
  var steps=pcbWizSteps(),P=S.pcb;if(!steps.length)return '';
  var cur=Math.min(PW.i,steps.length-1),u=ul(),h='<div><h3>PCB iş akışı</h3><div class="note">Sıra: alt yüz, üst yüz (varsa), delikler, viaslar (varsa), kart kenarı. Her adım bitince Z yukarı kalkar, uç değiştirme uyarısı gelir. Onaylayınca Z probe yapılır (kazıma adımında yüze özel yükseklik haritası da), probu sökmen istenir, sonra işleme başlar.</div><ol class="pwl">';
  steps.forEach(function(s,k){
    h+='<li class="'+(k<PW.i?'done':k===cur?'cur':'')+'"><b>'+esc(s.title)+(s.n>1?' (uç '+(s.k+1)+'/'+s.n+')':'')+'</b><small>'+esc(s.bit)+(s.iso&&s.k===0&&P.useHm?' · '+(PHMS[s.side]?'harita var':'harita çıkarılacak'):'')+'</small></li>';
  });
  h+='</ol><div class="actions"><button class="btn primary go-big" data-act="pcbwiz:start"'+(PW.run?' disabled':'')+'>▶ '+(PW.i>0&&PW.i<steps.length?'Adım '+(PW.i+1)+' ile devam et':'İş akışını başlat')+'</button><button class="btn" data-act="pcbwiz:reset"'+(PW.run?' disabled':'')+'>Baştan</button><button class="btn" data-act="hold">Duraklat</button><button class="btn" data-act="resume">Sürdür</button><button class="btn danger" data-act="pcbwiz:stop">Durdur</button></div>'+dryBtn()+
    '<div class="note" style="margin-top:8px">Prob ayarları (plaka kalınlığı, hız, uç değiştirme yüksekliği) <b>Ayarlar → Makine ve prob</b> altında. <button class="btn sm" data-act="pcbquick:probecfg">Aç</button></div>'+
    '<div class="note keep" style="margin-top:6px">Yükseklik haritası: '+(P.useHm?'açık. Alt: '+(PHMS.bottom?'var':'yok')+', üst: '+(PHMS.top?'var':'yok')+'.':'kapalı (İşleme sekmesinden aç).')+'</div>'+
    (PHMS.top||PHMS.bottom?'<div class="actions" style="margin-top:6px"><button class="btn sm" data-act="pcbwiz:hmclear">Haritaları sil</button></div>':'')+'</div>';
  return h;
}

/* ===== Çizim modu: onaylı iş akışı (hazırlık, uç, probe, harita, BAŞLA) ===== */
function dryZ(){return Math.max(5,(+(V.mode==='pcb'?S.pcb.safeZ:S.set.safeZ)||3)+2);}
function dryLines(lines){
  var zd=dryZ();
  return lines.filter(function(l){return !/^\s*M0?[34]\b/i.test(l);}).map(function(l){return l.replace(/Z(-?[\d.]+)/gi,function(m,v){return 'Z'+Math.max(+v,zd);});});
}
function readyRows(s,sameBit){
  var rows=[],hm=s.iso?PHMS[s.side]:null,n=0,mn=1e9,mx=-1e9;
  function R(ok,t){rows.push('<div class="chk" style="cursor:default"><b style="color:var(--'+(ok?'ok':'danger')+')">'+(ok?'✓':'!')+'</b><span>'+t+'</span></div>');}
  R(sameBit||PW.mode!=='none',sameBit?'Z0: önceki aşamadan korunuyor (aynı uç)':PW.mode==='none'?'<b>Z0 değiştirilmedi</b>: önceki Z0 kullanılacak':'Z0 ayarlandı (Z probe)');
  if(s.iso){
    if(S.pcb.useHm&&hm){hm.z.forEach(function(v){if(isFinite(v)){n++;mn=Math.min(mn,v);mx=Math.max(mx,v);}});R(true,'Yükseklik haritası G-code\'a <b>otomatik uygulanıyor</b> ('+n+' nokta, fark '+(mx-mn).toFixed(2)+' mm)');}
    else R(false,'Yükseklik haritası yok: kazıma derinliği sabit kalır');
  }
  return '<div style="margin:8px 0">'+rows.join('')+'</div>';
}
function dryNote(){return V.dry?'<div class="warn" style="margin-bottom:6px"><b>KURU ÇALIŞTIRMA:</b> mil kapalı, Z en az '+dryZ()+' mm yukarıda; kesim yapılmaz.</div>':'';}
function dryBtn(){return '';}
function dryCk(){return '<label class="chk pwchk" style="margin-top:8px"><input type="checkbox" id="pwdry">Sadece kuru çalıştır (mil kapalı, kesim yok, yolu havada gezer). <small>İşaretlemezsen normal kesim yapılır.</small></label>';}
function wzCK(id,x){return '<label class="chk pwchk"><input type="checkbox" class="pwreq" id="'+id+'">'+x+'</label>';}
function wzRD(v,x,sub,on,dis){return '<label class="chk pwchk"><input type="radio" name="pwmode" value="'+v+'"'+(on?' checked':'')+(dis?' disabled':'')+'><span><b>'+x+'</b><br><small>'+sub+'</small></span></label>';}
async function dwProbe(label,allowMap,defMap){
  var tcz=Math.max(25,+S.set.safeZ||0),ok;
  await runLines(['G21','G90','M5','G0 Z'+fnum(tcz)]);await pcbWaitIdle();
  if(M.err||!M.port){toast(M.err||'Bağlantı yok.');return null;}
  ok=await pcbAsk(label+' · Z probe','Ucun boyuna göre Z0 ayarlamak için <b>Z probe</b> başlatılır. Uç parçaya dokununca o konumda kalır, Z0 onay/ince ayar penceresi açılır'+(allowMap?'; kapanınca <b>height mapping</b> sorulur':'')+'.'+wzRD('none','Probe yapma','Mevcut Z0 aynen kalır. Z probe önerilir: uç boyu farklıysa kesim yanlış derinlikte olur veya uç plakaya çarpar.',false,false)+wzRD('z','Z probe yap','Bağlantı uyarısı → dokun ve bekle → Z0 onayı (Z+/Z− mm)'+(allowMap?' → harita sorusu':'')+' → probu sök.',true,false),'Seç ve devam');
  if(!ok)return null;
  var mode=(PW.chk&&PW.chk.pwmode)||'z';
  if(mode!=='none'){
    var prRes=null;
    for(;;){
      M.err=null;M.prb=null;
      prRes=await zProbe({label:label,skipHmAsk:!allowMap,xyDef:allowMap&&!M.xyAsked});
      if(prRes&&prRes.aborted)return null;
      if(prRes&&prRes.ok)break;
      var again=await pcbAsk('Z probe başarısız',esc(M.err||'Prob temas bulamadı.')+'<br>Klips, kablo ve plakayı kontrol et.','Tekrar dene');
      if(!again)return null;M.err=null;
    }
    if(allowMap&&prRes.mapped){
      mode='hm';
    }
  }
  return mode;
}
async function drawWizRun(){
  var ok,tcz=Math.max(25,+S.set.safeZ||0),g=curGen(),rb=boundsReport(g),b0=bits();
  var ml={hm:'Z probe + yükseklik haritası',z:'Z probe',none:'probe yapılmadı (mevcut Z0)'};
  if(rb){ok=await pcbAsk('Sınır uyarısı',esc(rb)+'<br>İş makine tablasının dışına taşıyor olabilir.','Yine de devam');if(!ok)return;}
  var ws=(g.warnings||[]).filter(Boolean);
  if(ws.length){ok=await pcbAsk('İş öncesi kontrol: '+ws.length+' uyarı','<div class="warn"><ul style="margin:0 0 0 18px">'+ws.map(function(w){return '<li>'+esc(w)+'</li>';}).join('')+'</ul></div>'+wzCK('pwW1','Uyarıları okudum, devam etmek istiyorum'),'Devam');if(!ok)return;}
  ok=await pcbAsk('Hazırlık','<ol class="steps"><li>Malzemeyi tablaya sağlam sabitle.</li><li>Ucu malzemenin <b>sol alt köşesine</b> getir, X ve Y sıfırını ayarla.</li></ol>'+wzCK('pwK1','Malzeme sağlam sabitlendi')+wzCK('pwK2','X ve Y sıfırı malzemenin sol alt köşesinde ayarlı')+dryCk(),'Onayla, devam',[{label:'Şu anki konumu X0 Y0 yap',fn:function(){runLines(['G54','G10 L20 P1 X0 Y0']);toast('X ve Y sıfırı ayarlandı.');}}]);
  if(!ok)return;
  V.dry=!!(PW.chk&&PW.chk.pwdry);
  await runLines(['G21','G90','M5','G0 Z'+fnum(tcz)]);await pcbWaitIdle();
  if(M.err||!M.port){toast(M.err||'Bağlantı yok.');return;}
  ok=await pcbAsk('Ucu tak','Mil durdu, Z <b>'+tcz+' mm</b> yukarıda.<div class="pwbit">Başlangıç ucu:<br><b>'+esc(b0.name||'uç')+'</b>'+(b0.dia?' · Ø'+b0.dia+' mm':'')+'</div>'+wzCK('pwB1','<b>'+esc(b0.name||'uç')+'</b> ucunu taktım')+wzCK('pwB2','Uç kovana tam oturdu ve iyice sıkıldı'),'Onayla, devam');
  if(!ok)return;
  var mode=await dwProbe('Çizim işi',true,!!S.set.useHm);
  if(mode===null)return;
  g=curGen();
  ok=await pcbAsk('Başlamaya hazır',dryNote()+'<div class="pwbit"><b>'+esc(S.name||'Çizim işi')+'</b><br>Uç: '+esc(b0.name||'')+'<br>Z: '+ml[mode]+(S.hm&&S.set.useHm?'<br>Yükseklik haritası G-code\'a uygulanıyor':'')+'<br>Tahmini süre: '+fmtTime(g.stats.timeMin)+' · '+g.stats.lineCount+' satır</div>'+wzCK('pwG1','Mil çevresi temiz, acil durdurmaya erişebiliyorum'),V.dry?'KURU ÇALIŞTIR':'BAŞLA');
  if(!ok)return;
  M.err=null;M.stopReq=false;M.jobRun=true;await runLines(V.dry?dryLines(g.lines):g.lines);M.jobRun=false;
  while(M.tc&&!PW.abort){
    var tc=M.tc,mm=/Bit degistir:\s*(.*?)\s+D=([\d.]+)mm/.exec(tc.msg||''),nm=mm?mm[1]:'sonraki uç',dd=mm?mm[2]:'';
    M.tc=null;
    await runLines(['G21','G90','M5','G0 Z'+fnum(tcz)]);await pcbWaitIdle();
    ok=await pcbAsk('Uç değişimi · Ucu tak','Mil durdu, Z yukarıda.<div class="pwbit">Takılacak uç:<br><b>'+esc(nm)+'</b>'+(dd?' · Ø'+dd+' mm':'')+'</div>'+wzCK('pwB1','<b>'+esc(nm)+'</b> ucunu taktım ve iyice sıktım'),'Onayla, devam');
    if(!ok)return;
    var m2=await dwProbe('Uç değişimi',false,false);if(m2===null)return;
    ok=await pcbAsk('Uç değişimi · Devam','<div class="pwbit">Uç: <b>'+esc(nm)+'</b><br>Z: '+ml[m2]+'</div>'+wzCK('pwG2','Mil çevresi temiz, işe devam edilsin'),'BAŞLA');
    if(!ok)return;
    M.err=null;M.stopReq=false;M.jobRun=true;await runLines(tc.rest);M.jobRun=false;
  }
  if(PW.abort)return;
  if(M.err||M.stopReq||!M.port){toast(M.err||'İş durduruldu.');return;}
  await pcbWaitIdle();await runLines(['G90','M5','G0 Z'+fnum(+S.set.safeZ||tcz)]);await pcbWaitIdle();
  toast('İş tamamlandı.');
  await pcbAsk('İş tamamlandı','Tüm adımlar bitti, Z yukarıda, mil durdu.','Tamam');
}
async function drawWizStart(){
  if(PW.run){toast('İş akışı zaten çalışıyor.');return;}
  var rdy=mReady();if(rdy){toast(rdy);return;}
  var g0=curGen();
  if(!g0.lines.length||g0.warnings.some(function(w){return /Kesilecek şekil yok/.test(w);})){toast('Kesilecek şekil yok.');return;}
  PW.run=true;PW.abort=false;pcbWizRender();
  try{await drawWizRun();}catch(e){toast('İş akışı hatası: '+(e.message||e));}
  PW.run=false;if(PW.dlg){PW.dlg.remove();PW.dlg=null;}pcbWizRender();
}
function drawWizHtml(){
  var u=ul();
  return '<div><h3>Onaylı iş akışı</h3><div class="note">Hazırlık, uç takma, Z probe / yükseklik haritası, probu sökme ve BAŞLA sırasıyla ilerler; her adım onay ister. Çok uçlu işte uç değişiminde aynı adımlar tekrarlanır.</div><div class="actions" style="margin-top:8px"><button class="btn primary" data-act="drawwiz:start"'+(PW.run?' disabled':'')+'>İş akışını başlat</button><button class="btn" data-act="hold">Duraklat</button><button class="btn" data-act="resume">Sürdür</button><button class="btn danger" data-act="pcbwiz:stop">Durdur</button></div>'+dryBtn()+'<div class="note" style="margin-top:8px">Prob ayarları <b>⚙ Ayarlar → Makine ve prob</b> altında. <button class="btn sm" data-act="pcbquick:probecfg">Aç</button></div></div>';
}
function pcbAction(a,arg){
  if(a==='pcbfile'){pcbPickFile();return true;}
  if(a==='pcbsample'){if(arg==='clear'){pcbForget();PM=null;PCBG=null;renderPanel();pcbView(true);pcbEmptyHint();}else pcbLoadSample();return true;}
  if(a==='pcbpdfconv'){pdfConvert();return true;}
  if(a==='pcbpdfclose'){PDFS=null;renderPanel();return true;}
  if(a==='pcbwiz'){
    if(arg==='start')pcbWizStart();
    else if(arg==='stop')pcbWizStop();
    else if(arg==='reset'){PW.i=0;pcbWizRender();}
    else if(arg==='hmclear'){PHMS.top=null;PHMS.bottom=null;S.hm=null;PCBG=null;pcbApply();renderPanel();}
    return true;
  }
  if(a==='pcbdrc'){
    if(!PM)return true;
    if(arg==='run'){PM._drc=pcbDrcRun();V.drcSel=null;V.drcOn=true;renderPanel();if(inPcb())pcbView(false);if(PM._drc)toast(PM._drc.total?PM._drc.total+' DRC sorunu bulundu.':'DRC: sorun bulunamadı.');}
    else if(arg==='toggle'){V.drcOn=V.drcOn===false;renderPanel();if(inPcb())pcbView(false);}
    else if(arg.indexOf('go:')===0)pcbDrcGo(+arg.slice(3));
    return true;
  }
  if(a==='pcbstagego'){pcbSetStage(arg);V.ackBounds=false;V.simN=null;stopPlay();render();renderPanel();renderPv();return true;}
  if(a==='pcbstage'){pcbSetStage(arg);if(inPcb())pcbView(false);renderPanel();return true;}
  var st=pcbStages().filter(function(s){return s.def.id===arg;})[0];
  if(a==='pcbcopy'){if(st&&st.gen)copyText(st.gen.gcode,'G-code kopyalandı ('+st.gen.lines.length+' satır).');return true;}
  if(a==='pcbdl'){if(st&&st.gen)download(safeName()+'-pcb-'+st.def.id+'.nc',st.gen.gcode);return true;}
  if(a==='pcbsim'){if(st&&st.gen){pcbSetStage(arg);setPage('sim');}return true;}
  if(a==='pcbsend'){if(st&&st.gen){pcbSetStage(arg);V.tabs.mach='gcode';setPage('mach');if(V.tab!=='gcode'){V.tab='gcode';V.tabs.mach='gcode';renderPanel();}toast('Gönderilecek iş: '+st.def.title);}return true;}
  if(a==='pcbcenter'){var L0=pcbLayout();S.pcb.offX=+((L0.W-L0.b.w)/2).toFixed(2);S.pcb.offY=+((L0.H-L0.b.h)/2).toFixed(2);pcbTouch(true);return true;}
  if(a==='mn'){menuAction(arg);return true;}
  if(a==='drawwiz'){if(arg==='start')drawWizStart();return true;}
  if(a==='pcbquick'){
    if(arg==='settings'){setPage('cam');return true;}
    if(arg==='probecfg'){pcbGoTab('cam',V.mode==='pcb'?'pmach':'mset');return true;}
    if(!PM){toast('Önce Gerber yükle.');return true;}
    if(arg==='preflight'){pcbPreflight(pcbWizSteps(),true);return true;}
    if(arg==='sim'){
      if(V.page!=='sim')setPage('sim');
      pcbShowPath();stopPlay();V.simN=null;
      setTimeout(function(){if(V.gen&&V.gen.moves&&V.gen.moves.length>1)startPlay();else toast('Çizilecek takım yolu yok. Delik, kart kenarı veya kazıma seçeneklerinden en az birini aç.');},350);
      return true;
    }
    var rdy0=mReady();
    pcbGoTab('mach',rdy0?'mach':'gcode');pcbShowPath();
    if(rdy0){toast(rdy0);return true;}
    pcbWizStart();return true;
  }
  if(a==='pcbdry'){V.dry=!V.dry;renderPanel();return true;}
  if(a==='pcbtab'){
    if(!PM)return true;var m1=S.pcb.mill;
    if(arg==='edit'){
      V.tabEdit=!V.tabEdit;
      if(V.tabEdit){m1.tabs=true;var cs=pcbStages().filter(function(s){return s.def.cut;})[0];if(cs)pcbSetStage(cs.def.id);else{V.tabEdit=false;toast('Kart kenarı kesim aşaması yok.');}}
      var sv0=$('#pcbv');if(sv0)sv0.classList.toggle('tabedit',!!V.tabEdit);
    }else if(arg==='auto'){m1.tabAuto=true;m1.tabPos=[];}
    else if(arg==='clear'){m1.tabAuto=false;m1.tabPos=[];}
    pcbTouch(true);return true;
  }
  if(a==='pcbrot'){
    if(!PM)return true;
    var c0=+S.pcb.rot||0;
    if(arg==='fit'){var bb=pcbBBox();if(bb.h>bb.w+1e-6)c0+=90;}else if(arg==='0')c0=0;else c0+=(+arg||0);
    S.pcb.rot=((c0%360)+360)%360;pcbRotApply();pcbTouch(true);return true;
  }
  if(a==='pcbsides'){
    if(!PM)return true;var Uu=S.pcb.use;
    Uu.top=arg!=='bottom'&&!!PM.r.top;Uu.bottom=arg!=='top'&&!!PM.r.bottom;
    V.pstage=null;PCBG=null;pcbTouch(true);return true;
  }
  if(a==='appmode'){setMode(arg);return true;}
  return false;
}
function curGen(){return ensureGen();}
function srcSection(){return '';}
function pcbStageBar(){
  if(!PM)return '<div class="warn">PCB henüz yüklenmedi. 1. sayfadan Gerber ZIP seç.</div>';
  var l=pcbStages().filter(function(s){return s.gen;});
  if(!l.length)return '<div class="warn">Kesilecek PCB işlemi seçili değil (1. sayfa).</div>';
  var cur=pcbCur();
  return '<div><h3>PCB aşaması ('+l.length+')</h3><div class="list stagelist">'+l.map(function(s,i){return '<button class="row" data-act="pcbstagego:'+s.def.id+'" aria-pressed="'+(s.def.id===cur.def.id)+'"><span class="nm">'+esc(s.def.title)+'</span><span class="chip">'+(s.def.cut?'✂ kesim':s.def.holes||s.def.vias?'delik':'kazıma')+'</span></button>';}).join('')+'</div><div class="note" style="margin-top:6px">Her aşama ayrı çalışır ve ayrı G-code üretir. Kart kenarı kesimi en sonda, kendi aşamasındadır. Simülasyonda beyaz halkalar kesimde bırakılan köprüleri gösterir.</div></div>';
}
$('#panelBody').addEventListener('change',function(e){
  if(e.target.id==='stageSel'){pcbSetStage(e.target.value);V.ackBounds=false;V.simN=null;stopPlay();render();renderPanel();renderPv();}
});
/* PCB modu: S (proje bağlamı) seçili aşamadan türetilir; çizim projesi saklanır */
var DRAWSNAP=null,DRAWH=null,PHMS={top:null,bottom:null};
function pcbApply(){
  if(V.mode!=='pcb')return;
  var st=PM?pcbCur():null,P=S.pcb;
  var base=JSON.parse(DRAWSNAP||snapshot());
  S.unit='mm';S.hm=st?(PHMS[st.def.side]||null):null;
  if(!P.wpos||typeof P.wpos.x!=='number'){P.wpos={x:0,y:0};}
  S.wpos=P.wpos;
  S.set=Object.assign({},base.set,{entry:'plunge',rampAngle:3,lead:false,arcs:S.set&&S.set.arcs!==undefined?S.set.arcs:(base.set.arcs!==false),safeZ:P.safeZ,useHm:!!(P.useHm&&S.hm)});
  if(st&&st.gen){
    S.shapes=st.shapes;S.bits=st.bits;S.bit=st.act;S.work=st.work;V.gen=st.gen;
  }else{
    S.shapes=[];S.bits=[{name:'PCB V '+P.iso.angle+'° uç '+P.iso.tip,type:'v',angle:P.iso.angle,tip:P.iso.tip,dia:P.iso.vdia,rpm:P.iso.rpm,feed:P.iso.feed,plunge:P.iso.plunge,stepdown:0.1,stepover:40}];S.bit=0;var Lz=pcbLayout();S.work={w:Lz.W,h:Lz.H,t:P.thick};V.gen=null;
  }
  V.simObj=null;V.simN=null;V.sel=[];
}
function setMode(m){
  if(m!=='pcb')m='draw';
  if((V.mode||'draw')===m){return;}
  stopPlay();
  if(m==='pcb'){
    DRAWSNAP=snapshot();DRAWH={u:H.u,r:H.r};H.u=[];H.r=[];V.mode='pcb';
    S.hm=null;
    pcbApply();
  }else{
    V.mode='draw';
    var tbl=S.table;restore(DRAWSNAP);S.table=tbl;H.u=DRAWH.u;H.r=DRAWH.r;DRAWSNAP=null;V.gen=null;V.simObj=null;V.simN=null;
  }
  try{localStorage.setItem('talas-lastmode',m);}catch(e){}
  V.pv=false;V.page='draw';V.tabs={};V.tab=pagesFor('draw')[0][0];V.view='path';
  renderPages();render();renderPanel();renderPv();
  if(m==='pcb'&&!PM&&!window.__noSample)setTimeout(function(){if(!PM&&V.mode==='pcb')pcbRestoreOrSample();},0);
  requestAnimationFrame(function(){if(inPcb())pcbView(true);else if(V.auto)fit();render();renderPv();});
}
panelBody.addEventListener('input',function(e){
  var el=e.target;
  if(el.dataset&&el.dataset.cal!==undefined){V.cal[el.dataset.cal]=el.value;calUpdate();return;}
  if(el.dataset&&el.dataset.st!==undefined){V.stEdit[el.dataset.st]=el.value;return;}
  if(!el.dataset||!el.dataset.p||el.dataset.t==='chk'||el.dataset.t==='sel')return;
  if(!V.dirty){checkpoint();V.dirty=true;}
  var r=applyField(el);if(r)changed(false);
});
panelBody.addEventListener('change',function(e){
  var el=e.target;
  if(el.id==='projFile'){importProjFile(el.files[0]);el.value='';return;}
  if(el.id==='setFile'){settingsImportFile(el.files[0]);el.value='';return;}
  if(el.id==='hmFile'){importHmFile(el.files[0]);el.value='';return;}
  if(el.dataset&&el.dataset.cal==='axis'){V.cal.axis=el.value;V.cal.cur='';renderPanel();return;}
  if(el.dataset&&(el.dataset.cal!==undefined||el.dataset.st!==undefined))return;
  if(!el.dataset||!el.dataset.p)return;
  if(el.dataset.t==='chk'||el.dataset.t==='sel'||!V.dirty)checkpoint();
  V.dirty=false;
  var r=applyField(el);
  if(r){if(/^(work|tbl|wpos)$/.test(el.dataset.s)){fit();if(V.mode==='pcb'){PCBG=null;pcbApply();if(inPcb())pcbView(false);}}changed(true);}
});
$('#projName').addEventListener('input',function(){
  if(!V.dirty){checkpoint();V.dirty=true;}S.name=this.value;save();
});
$('#projName').addEventListener('change',function(){V.dirty=false;});

