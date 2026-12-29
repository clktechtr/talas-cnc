'use strict';

/* ---------- Z-probe, yükseklik haritası, kalibrasyon ---------- */
function needConn(){if(!M.port){toast('Önce Makine sekmesinden bağlan.');return false;}return true;}
function fnum(v){return +(+v).toFixed(3);}

function grblCheck(){
  var s=M.set||{},w=[],ax=['X','Y','Z'],i;
  function g(id){return s[id]!=null&&s[id]!==''?parseFloat(s[id]):null;}
  if(!Object.keys(s).length)return null;
  if(g(32)===1)w.push('$32=1 (lazer modu) açık. Freze için $32=0 yap, yoksa devir ve Z hareketi bozulur.');
  if(g(20)===1&&g(22)===0)w.push('$20=1 (soft limit) açık ama $22=0 (home kapalı). Error:10 verir. Önce $22=1 yap veya $20=0 yap.');
  if(g(21)===1)w.push('$21=1 (hard limit) açık'+(g(22)===0?' ama home kapalı ($22=0), yani muhtemelen limit anahtarın yok':'')+'. Boştaki limit pinleri parazit yakalar; sahte ALARM:1 veya ani duruş olabilir. Limit anahtarı yoksa kapat (aşağıdaki düğme); varsa 100 nF kondansatör ve blendajlı kablo kullan.');
  for(i=0;i<3;i++){
    var st=g(100+i),mx=g(110+i);
    if(st>0&&mx>0){
      var hz=st*mx/60;
      if(hz>30000)w.push(ax[i]+' ekseni: $'+(100+i)+' × $'+(110+i)+' ≈ '+(hz/1000).toFixed(1)+' kHz. UNO en fazla 30 kHz üretir (Error:12 / adım kaçırma). $'+(110+i)+' değerini en çok '+Math.floor(30000*60/st)+' mm/dk yap.');
      else if(hz>24000)w.push(ax[i]+' ekseni adım frekansı '+(hz/1000).toFixed(1)+' kHz, 30 kHz sınırına çok yakın. %15-20 pay bırakman önerilir.');
    }
  }
  var jf=0;S.bits.forEach(function(b){jf=Math.max(jf,+b.feed||0);});
  var mxy=Math.min(g(110)||1e9,g(111)||1e9);
  if(mxy<1e9&&jf>mxy)w.push('Projedeki en yüksek kesme hızı ('+jf+' mm/dk) $110/$111 ('+mxy+') değerinden büyük. GRBL hızı kısar.');
  var rp=S.set.rapid>0?S.set.rapid:0;
  if(rp&&mxy<1e9&&rp>mxy)w.push('Hızlı hareket hızı ('+rp+' mm/dk) $110/$111 ('+mxy+') değerinden büyük. GRBL kısar, süre tahmini kayar.');
  return w;
}
function grblCheckHtml(){
  var w=grblCheck();if(w==null)return '';
  var hl=M.set&&+M.set['21']===1;
  return '<div><h3>GRBL ayar denetimi</h3>'+(w.length?'<div class="warn"><ul>'+w.map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul></div>':'<div class="note">$$ ayarlarında bilinen bir sorun bulunmadı (lazer modu, home/soft limit, 30 kHz adım frekansı, hız sınırları).</div>')+(hl?'<div class="actions" style="margin-top:6px"><button class="btn" data-act="hl0">Hard limit\'i kapat ($21=0)</button></div><div class="note">Limit anahtarın yoksa kapat; sorun geçerse parazit buradaydı. Anahtarın varsa kapatma.</div>':'')+'</div>';
}
function afterProbeUI(){if(V.tab==='probe'||V.tab==='cal'||V.tab==='mach'||V.tab==='gcode')renderPanel();}
async function mIdleWait(){var t0=Date.now();while(M.running&&Date.now()-t0<60000)await pcbSleep(100);}
async function prbWait(){for(var k=0;k<20&&!M.prb&&!M.err;k++)await pcbSleep(100);}
function probeFix(){
  var d=defExtra(),k,P=S.probe=S.probe||{},C=S.hmcfg=S.hmcfg||{};
  for(k in d.probe)if(!(+P[k]>0))P[k]=d.probe[k];
  for(k in d.hmcfg)if(!(+C[k]>0))C[k]=d.hmcfg[k];
  if(C.nx<2)C.nx=2;if(C.ny<2)C.ny=2;
}
async function sendCmd(line,tries){
  var k,e;tries=tries||3;
  for(k=0;k<tries;k++){
    await mIdleWait();
    await runLines([line]);
    if(!M.err)return true;
    e=/error:(\d+)/.exec(M.err||'');
    if(!e||[1,2,3].indexOf(+e[1])<0)return false;
    if(k<tries-1){mlog('# yeniden deneniyor ('+(k+1)+'/'+tries+'): '+line);M.err=null;await pcbSleep(250);}
  }
  return false;
}
function probePinBusy(){
  if(M.gotStatus&&/P/.test(M.pins||'')){toast('Prob girişi şu an temas gösteriyor (klips uca ya da plakaya değiyor veya kısa devre var). Ucu plakadan kaldırıp tekrar dene.');return true;}
  return false;
}
async function mUnlockIfProbeAlarm(){
  if((M.alarmN===4||M.alarmN===5)&&(/^Alarm/i.test(M.state||'')||M.err)){
    mlog('# prob alarmı: kilit açılıyor ($X)');
    await mWrite('$X\n');
    await pcbSleep(450);
    for(var k=0;k<12&&/^Alarm/i.test(M.state||'');k++)await pcbSleep(250);
    M.alarmN=null;M.err=null;
  }
}
async function setZ0(thick,trig){
  var k,off=+((+trig)-(+thick)).toFixed(3),ok;
  for(k=0;k<3;k++){
    ok=await sendCmd('G10 L2 P1 Z'+off);
    if(!ok)ok=await sendCmd('G10 L20 P1 Z'+fnum(thick));
    if(!ok)return false;
    await pcbSleep(400);
    /* G10 L2: Z ofseti kesin biliniyor; GRBL yeni WCO'yu geç bildirdiği için ekranı yerelde güncelle */
    if(M.wco&&M.mpos){M.wco[2]=off;wcoApply([null,null,null]);}
    return true;
  }
  return false;
}
/* Prob başarısız olunca: alarmı aç, ucu başlangıç yüksekliğine (makine koordinatı) geri çıkar */
async function probeRecover(zStart,depth){
  try{
    await mUnlockIfProbeAlarm();
    if(M.err&&/error:9/.test(M.err))M.err=null;
    if(zStart!=null&&isFinite(zStart)){await sendCmd('G90');await sendCmd('G53 G0 Z'+fnum(zStart));}
    else{await sendCmd('G91');await sendCmd('G0 Z'+fnum(depth));await sendCmd('G90');}
    await pcbWaitIdle();
  }catch(e){}
}
function getSafeZ(){
  var C=S.hmcfg||{},mz=+(V.mode==='pcb'?S.pcb.safeZ:S.set.safeZ)||0;
  return Math.max(+C.clear||0,mz,1);
}
function drawHmGrid(){
  var W=+S.work.w||100,H=+S.work.h||100,sp=Math.max(0,+S.hmcfg.step||0);
  var nx=sp>=2?clamp(Math.ceil(W/sp)+1,2,40):clamp(Math.round(+S.hmcfg.nx||5),2,40);
  var ny=sp>=2?clamp(Math.ceil(H/sp)+1,2,40):clamp(Math.round(+S.hmcfg.ny||4),2,40);
  return {x0:0,y0:0,w:W,h:H,bw:W,bh:H,step:sp>0?sp:+(W/(nx-1)).toFixed(1),nx:nx,ny:ny};
}
function activeHmGrid(){
  if(V.mode==='pcb'&&PM&&pcbCur())return pcbHmGrid();
  return drawHmGrid();
}
function askProbeConnect(label,safeZ,xyDef){
  var ti=(label?label+' · ':'')+'Prob bağlantı uyarısı';
  var body='<div class="pwwarn"><b>Dikkat:</b> Z-probe başlatılmadan önce prob bağlantılarını kontrol et.</div>'+
    '<ol class="steps"><li>Timsah klipsini <b>uca</b> (çıplak metal kısım) tak.</li><li>Prob kablosunu <b>GRBL prob girişine</b> bağla.</li><li>Prob plakasını veya kütüğü <b>X0 Y0</b> noktasına yerleştir; uç şu an <b>değmesin</b>.</li></ol>'+
    '<div class="pwbit" id="pwPin">Prob girişi: bekleniyor</div>'+
    '<div class="note">Test: ucu elinle plakaya dokundur, gösterge "TEMAS VAR" olmalı. Değişmiyorsa kabloyu veya $6 ayarını kontrol et.</div>'+
    wzCK('pwP1','Klips uca takılı')+
    wzCK('pwP2','Prob kablosu GRBL prob girişine bağlı')+
    wzCK('pwP3','Plaka / yüzey hazır, uç şu an değmiyor')+
    '<div class="pwbit" style="margin-top:8px"><b>X / Y sıfırı</b><br><span id="pwPos">Konum: bekleniyor</span><br><small>Uç kütüğün sol alt köşesindeyse aşağıyı işaretle; probe öncesi X0 Y0 olarak ayarlanır.</small></div>'+
    '<label class="chk pwchk"><input type="checkbox" id="pwxy"'+(xyDef?' checked':'')+'>Şu anki X ve Y konumunu <b>X0 Y0</b> yap (uç kütüğün sol alt köşesinde)</label>';
  var p=pcbAsk(ti,body,'Probu bağladım, başlat',[{label:'X0 Y0\'a git',fn:function(){runLines(['G21','G90','G0 Z'+fnum(safeZ),'G0 X0 Y0']);}}]);
  mPre();
  return p;
}
function askZZeroDialog(P,z1,z2,label){
  return new Promise(function(res){
    if(PW.dlg){PW.dlg.remove();}
    var step=0.1,jogging=false,manualJogged=false,zdiff=Math.abs(z2-z1);
    var d=document.createElement('div');d.className='pwdlg';d.setAttribute('role','alertdialog');
    d.innerHTML='<h4>'+esc((label?label+' · ':'')+'Z sıfırlama onayı')+'</h4>'+
      '<div class="pwb">'+
        '<div>Uç parçaya / plakaya dokundu ve <b>bu konumda bekliyor</b> (yukarı kaldırılmadı). <b>Z sıfırlama ayarlansın mı?</b></div>'+
        '<div class="pwbit" id="pwPos">Konum: bekleniyor</div>'+
        '<div class="note keep">Ölçüm farkı: <b>'+zdiff.toFixed(3)+' mm</b> · Ayarlı plaka kalınlığı: <b>'+D(P.thick)+' '+ul()+'</b></div>'+
        '<div class="zpctrl">'+
          '<div class="zpstep-row"><span>Z ince ayar adımı (mm)</span><input type="number" id="zpStep" min="0.001" step="0.05" value="0.1"></div>'+
          '<div class="zpsteps">'+[0.01,0.05,0.1,0.5,1,5].map(function(v){return '<button type="button" class="btn sm" data-zstep="'+v+'" aria-pressed="'+(v===step)+'">'+v+'</button>';}).join('')+'</div>'+
          '<div class="zpjogs"><button type="button" class="btn" data-zjog="-1">Z− Aşağı</button><button type="button" class="btn" data-zjog="1">Z+ Yukarı</button></div>'+
          '<div class="zpstatus" id="zpStat">İstersen mm cinsinden Z+ / Z− ile hassas ayar yapabilirsin.</div>'+
        '</div>'+
        wzRD('direct','Bu konumu doğrudan Z = 0 yap','Plaka kullanmıyorsan veya Z+ / Z− ile yüzeye getirdiysen.',true,false)+
        wzRD('plate','Plaka kalınlığıyla Z0 ayarla (Z = '+D(P.thick)+' '+ul()+')','Temas noktasında plaka varsa bunu seç.',false,false)+
      '</div>'+
      '<div class="actions">'+
        '<button type="button" class="btn" data-no="1">Atla (ayarlama)</button>'+
        '<button type="button" class="btn primary" data-ok="1">Evet, Z0 ayarla</button>'+
      '</div>';
    function setStat(msg,cls){var s=d.querySelector('#zpStat');if(s){s.textContent=msg;s.className='zpstatus'+(cls?' '+cls:'');}}
    function close(val){document.removeEventListener('keydown',kd,true);d.remove();if(PW.dlg===d){PW.dlg=null;PW.res=null;}res(val);}
    async function doJog(dir){
      if(jogging||M.running)return;
      var inp=d.querySelector('#zpStep'),v=parseFloat(inp&&inp.value);
      if(!(v>0)){setStat('Geçerli bir mm adımı gir.','err');return;}
      step=v;jogging=true;
      setStat('Hareket ediyor: Z'+(dir>0?'+':'−')+fnum(v)+' mm…','');
      try{
        await runLines(['G21','G91',dir>0?'G0 Z'+fnum(v):'G1 Z-'+fnum(v)+' F60','G90']);
        await pcbWaitIdle();
        if(M.err)setStat('Hareket hatası: '+M.err,'err');
        else{manualJogged=true;setStat('Z '+(dir>0?'+':'−')+fnum(v)+' mm hareket edildi.','ok');}
      }catch(e){setStat('Hata: '+(e.message||e),'err');}
      finally{jogging=false;mPre();}
    }
    async function applyAndClose(){
      if(jogging||M.running)return;
      var modeEl=d.querySelector('input[name="pwmode"]:checked'),mode=modeEl?modeEl.value:'direct';
      var okb=d.querySelector('[data-ok]');if(okb)okb.disabled=true;
      setStat('Z0 ayarlanıyor…','');
      try{
        var ok=false;
        if(mode==='direct'){
          ok=await sendCmd('G10 L20 P1 Z0');
          if(ok){wcoApply([null,null,0]);toast('Z0 bu konum olarak ayarlandı (Z = 0).');}
        }else if(!manualJogged){
          ok=await setZ0(P.thick,z2);
          if(ok)toast('Z0 ayarlandı (plaka '+D(P.thick)+' '+ul()+', fark '+zdiff.toFixed(3)+' mm).');
        }else{
          ok=await sendCmd('G10 L20 P1 Z'+fnum(P.thick));
          if(ok){wcoApply([null,null,+P.thick]);toast('Z0 ayarlandı (manuel ayar sonrası Z = '+D(P.thick)+' '+ul()+').');}
        }
        if(!ok){
          setStat('Z0 ayarlanamadı: '+(M.err||'bilinmeyen hata'),'err');
          if(okb)okb.disabled=false;
          return;
        }
        M.zOk=true;mRefresh();
        close({action:'set',ok:true,mode:mode,manualJogged:manualJogged});
      }catch(e){
        setStat('Hata: '+(e.message||e),'err');
        if(okb)okb.disabled=false;
      }
    }
    function kd(e){
      if(e.key==='Escape'){close({action:'skip'});}
      else if(e.key==='Enter'&&!(e.target&&/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)&&e.target.type!=='checkbox')){e.preventDefault();e.stopPropagation();applyAndClose();}
    }
    document.addEventListener('keydown',kd,true);
    d.addEventListener('click',function(e){
      var sb=e.target.closest('[data-zstep]');
      if(sb){
        step=parseFloat(sb.dataset.zstep);
        var inp=d.querySelector('#zpStep');if(inp)inp.value=step;
        d.querySelectorAll('[data-zstep]').forEach(function(x){x.setAttribute('aria-pressed',String(parseFloat(x.dataset.zstep)===step));});
        return;
      }
      var jb=e.target.closest('[data-zjog]');
      if(jb){doJog(+jb.dataset.zjog);return;}
      var b=e.target.closest('button');if(!b)return;
      if(b.dataset.ok)applyAndClose();
      else if(b.dataset.no)close({action:'skip'});
    });
    d.addEventListener('input',function(e){
      if(e.target&&e.target.id==='zpStep'){
        var v=parseFloat(e.target.value);
        d.querySelectorAll('[data-zstep]').forEach(function(x){x.setAttribute('aria-pressed',String(parseFloat(x.dataset.zstep)===v));});
      }
    });
    document.body.appendChild(d);PW.dlg=d;PW.res=function(v){close(v?{action:'skip'}:{action:'skip'});};winify(d,d.querySelector('h4'),'pw');
    mPre();
  });
}
function askHeightMapDialog(label,z0Set,safeZ){
  var g=activeHmGrid(),tot=g.nx*g.ny+(g.x0>0.01||g.y0>0.01?1:0),mn=Math.max(1,Math.ceil(tot*7/60));
  var isPcb=V.mode==='pcb'&&PM&&pcbCur();
  var sizeLine=isPcb
    ?'PCB kart boyutu: <b>'+g.bw.toFixed(1)+' × '+g.bh.toFixed(1)+' mm</b> · Tarama: <b>'+g.w.toFixed(1)+' × '+g.h.toFixed(1)+' mm</b>'
    :'Alan: <b>'+g.w.toFixed(1)+' × '+g.h.toFixed(1)+' mm</b>';
  var body=(z0Set?'':'<div class="pwwarn">Z0 değiştirilmedi. Mevcut Z0 üzerinden tarama yapılacak.</div>')+
    '<div>Z sıfırlama penceresi kapandı. <b>Height Mapping (yükseklik haritası) yapılsın mı?</b></div>'+
    '<div class="pwbit">'+sizeLine+'<br>Mesafe aralığı: <b>'+g.step+' mm</b> ('+g.nx+' × '+g.ny+' ızgara · '+tot+' nokta · ~'+mn+' dk)<br><small>Bitince uç <b>X0 Y0</b> noktasına ve güvenli <b>Z '+fnum(safeZ)+' mm</b> yüksekliğine döner.</small></div>'+
    '<ol class="steps"><li>Prob plakası kullandıysan ucun altından <b>kaldır</b>.</li><li>Prob devresini <b>'+(isPcb?'bakır':'malzeme')+' yüzeyine</b> bağla.</li></ol>'+
    '<div class="pwbit" id="pwPin">Prob girişi: bekleniyor</div>'+
    wzCK('hmM1','Prob plakası kaldırıldı (varsa) ve devre yüzeye bağlı');
  var p=pcbAsk((label?label+' · ':'')+'Height Mapping yapılsın mı?',body,'Evet, Height Mapping yap');
  mPre();
  return p;
}
function askProbeRemove(didMap,safeZ,label){
  var ti=(label?label+' · ':'')+'Probları sökme uyarısı';
  var head=didMap
    ?'<b>Yükseklik haritası tamamlandı.</b> Uç <b>X0 Y0</b> noktasında ve güvenli <b>Z '+fnum(safeZ)+' mm</b> yüksekliğinde.'
    :'Uç güvenli <b>Z '+fnum(safeZ)+' mm</b> yüksekliğine kaldırıldı.';
  var body='<div class="pwwarn"><b>ÖNEMLİ:</b> İşe başlamadan önce tüm prob bağlantılarını sök!</div>'+
    '<div style="margin:6px 0">'+head+'</div>'+
    wzCK('pwR1','Timsah klipsini uçtan çıkardım')+
    wzCK('pwR2','Prob plakasını ve tüm prob kablolarını çalışma alanından kaldırdım');
  return pcbAsk(ti,body,'Probları söktüm, tamam');
}
async function zProbe(opts){
  opts=opts||{};
  probeFix();
  if(!needConn()||M.busy)return {ok:false};
  var safeZ=getSafeZ(),label=opts.label||'';
  if(!opts.skipConnWarn){
    var connOk=await askProbeConnect(label,safeZ,!!opts.xyDef);
    if(!connOk)return {ok:false,aborted:true};
    if(PW.chk&&PW.chk.pwxy){
      if(await sendCmd('G54')&&await sendCmd('G10 L20 P1 X0 Y0')){wcoApply([0,0,null]);toast('X ve Y sıfırı bu konumda ayarlandı.');}
    }
  }
  if(probePinBusy())return {ok:false};
  M.busy=true;var P=S.probe,perr=null,z1=null,z2=null,hit1=false,hit2=false,touched=0,spread=0,zStart=M.mpos?M.mpos[2]:null,failed=false;
  try{
    await mUnlockIfProbeAlarm();
    M.prb=null;await mIdleWait();
    if(!(await sendCmd('G21'))||!(await sendCmd('G54'))||!(await sendCmd('G91'))){var e0=M.err;await sendCmd('G90');toast('Probe başlatılamadı: '+(e0||'komut gönderilemedi'));return {ok:false};}
    await runLines(['G38.2 Z-'+fnum(P.depth)+' F'+fnum(P.feed)]);
    await prbWait();
    hit1=!!(M.prb&&M.prb.ok&&!M.err);perr=M.err;z1=hit1?M.prb.z:null;
    if(hit1){
      await pcbWaitIdle();
      /* yavaş dokunuşları tekrarla: ardışık iki ölçüm tutunca kabul et (tek sapma hata vermesin) */
      var last=null;
      for(var t=0;t<5&&!hit2;t++){
        if(!(await sendCmd('G0 Z'+(t?'0.5':'1')))){perr=M.err;break;}
        await pcbWaitIdle();M.prb=null;
        await runLines(['G38.2 Z-2 F'+fnum(Math.max(5,P.feed/2))]);
        await prbWait();
        if(!(M.prb&&M.prb.ok&&!M.err)){perr=M.err||perr;break;}
        var zz=M.prb.z;touched++;
        if(last!=null){spread=Math.abs(zz-last);if(spread<=0.05){hit2=true;z1=last;z2=zz;}else mlog('# prob farkı '+spread.toFixed(3)+' mm, tekrar ölçülüyor');}
        last=zz;
      }
    }
    await pcbWaitIdle();
    await sendCmd('G90');
    if(!hit1){failed=true;await probeRecover(zStart,P.depth);toast((perr||'Prob temas bulamadı.')+' Bağlantıyı, plakayı ve "Azami iniş" değerini (şu an '+D(P.depth)+' '+ul()+') kontrol et.');return {ok:false};}
    if(!hit2){failed=true;await probeRecover(zStart,P.depth);toast(touched>1?'Probe ölçümleri tutarsız ('+touched+' dokunuş, son fark '+spread.toFixed(3)+' mm). Klips ve plaka temasını kontrol edip tekrar dene.':'Doğrulama teması alınamadı: '+(perr||'bilinmeyen hata')+'. Probe\'u yeniden çalıştır.');return {ok:false};}
  }catch(e){toast(e.message);return {ok:false};}
  finally{M.busy=false;}
  // Dokunma sonrası yukarı kalkmadan o konumda kal ve Z sıfırlama onay penceresini aç
  var zr=await askZZeroDialog(P,z1,z2,label);
  var z0Set=!!(zr&&zr.action==='set'&&zr.ok);
  var mapped=false;
  /* Z penceresi kapandı: uç hâlâ temasta, yalnızca YUKARI kaldır (prob girişi serbest kalsın, HM ve plaka sökme güvenli olsun) */
  {
    var zN=M.wpos?M.wpos[2]:0,lift=z0Set?Math.max(safeZ,zN+(zr.mode==='plate'?2:0)):zN+Math.max(safeZ,2);
    await sendCmd('G90');await sendCmd('G0 Z'+fnum(lift));await pcbWaitIdle();await pcbSleep(500);
  }
  // Z sıfırlama penceresi kapanınca Height Mapping sor (skipHmAsk yoksa)
  if(opts.skipHmAsk){
    /* HM istenmeyen durum (uç değişimi, kayıtlı harita): uç zaten kaldırıldı; probu sökmeyi hatırlat */
    await askProbeRemove(false,Math.max(safeZ,M.wpos?M.wpos[2]:0),label);
  }else{
    var wantHm=false;
    for(;;){
      wantHm=await askHeightMapDialog(label,z0Set,safeZ);
      if(wantHm||!opts.wantHm||PW.abort)break;
      if(await pcbAsk('Harita yapılmadan devam edilsin mi?','<div class="pwwarn">Yükseklik haritası olmadan kazıma derinliği kart yüzeyine uymayabilir.</div>"İptal" harita sorusuna geri döner.','Haritasız devam'))break;
    }
    if(wantHm){
      var h0=S.hm;
      for(var tr=0;tr<3&&!mapped&&!M.stopReq;tr++){
        var okm=await probeMap({silentRemove:true});
        await pcbWaitIdle();
        mapped=!!(okm&&S.hm&&S.hm!==h0);
        if(mapped||M.stopReq)break;
        /* Haritalama başlamadı: ucu yalnızca YUKARI kaldır (plaka altında kalmış olabilir), sonra nedenini göster */
        await probeLiftUp(3);
        var again=await pcbAsk('Height Mapping başlamadı',
          '<div class="pwwarn"><b>Yükseklik haritası yapılmadı.</b> '+esc(M.hmWhy||'Tarama tamamlanamadı.')+'</div><div>Uç yukarı kaldırıldı. Prob plakasını ucun altından <b>çıkar</b>, klipsin bakır yüzeye bağlı olduğunu kontrol et, sonra tekrar dene.</div>','Tekrar dene');
        if(!again)break;
      }
      if(mapped&&V.mode==='pcb'&&PM&&pcbCur()){
        var st=pcbCur();
        if(st&&PHMS[st.def.side])pcbHmSave(PHMS[st.def.side]);
      }
      if(!mapped&&!M.stopReq)toast('Yükseklik haritası tamamlanamadı.');
      await askProbeRemove(mapped,safeZ,label);
    }else{
      /* Uç plakanın üstünde (Z = plaka kalınlığı): güvenli Z daha alçaksa aşağı inme, yalnızca yukarı çık */
      var zNow=M.wpos?M.wpos[2]:0,zUp=Math.max(safeZ,zNow);
      await sendCmd('G90');
      await sendCmd('G0 Z'+fnum(zUp));
      await pcbWaitIdle();
      await askProbeRemove(false,zUp,label);
    }
  }
  /* Z-Probe sekmesinden elle çalıştırıldıysa: kontrol ve başlatma adımlarına yönlendir */
  if(!PW.run&&(z0Set||mapped)){
    toast('Z0'+(mapped?' ve yükseklik haritası':'')+' hazır. Sıradaki adım: "İş akışını başlat" (Bağlan sekmesi).');
    if(V.page==='mach'){V.tab='mach';V.tabs.mach='mach';renderPanel();}
  }
  return {ok:true,z0Set:z0Set,mapped:mapped};
}
function hmCheck(hm){
  var zs=hm.z.filter(function(v){return isFinite(v);});if(!zs.length)return '';
  var r=Math.max.apply(null,zs)-Math.min.apply(null,zs);
  return r>1?'Dikkat: harita yükseklik aralığı '+r.toFixed(2)+' mm. Kütük çok eğik ya da bir noktada temas hatalı olabilir; haritaya bak.':'';
}

function updateHmProg(){
  var b=$('#hmBar'),t=$('#hmTxt');if(!b||!M.hmWork)return;
  var tot=M.hmWork.nx*M.hmWork.ny;b.style.width=(M.hmDone/tot*100)+'%';t.textContent='Taranıyor: '+M.hmDone+' / '+tot;renderOvl();
}
function pcbHmGrid(){
  var a=pcbHmArea(),sp=Math.max(2,+S.hmcfg.step||10);
  var L=pcbLayout();
  return {x0:a.x0,y0:a.y0,w:a.w,h:a.h,bw:L.b.w,bh:L.b.h,step:sp,nx:clamp(Math.ceil(a.w/sp)+1,2,40),ny:clamp(Math.ceil(a.h/sp)+1,2,40)};
}
async function pcbHmStart(){
  var rdy=mReady();if(rdy){toast(rdy);return;}
  if(M.busy||M.running){toast('Makine meşgul.');return;}
  var st=pcbCur();
  if(!st||!st.def.iso){var is=pcbStages().filter(function(q){return q.def.iso;})[0];if(!is){toast('Kazıma aşaması yok; haritalanacak yüz bulunamadı.');return;}pcbSetStage(is.def.id);st=pcbCur();}
  var g=pcbHmGrid(),tot=g.nx*g.ny+1,mn=Math.max(1,Math.ceil(tot*7/60)),safeZ=getSafeZ();
  var ok=await pcbAsk('Yükseklik haritası','<div class="pwbit">PCB kart boyutu: <b>'+g.bw.toFixed(1)+' × '+g.bh.toFixed(1)+' mm</b> · Tarama alanı: <b>'+g.w.toFixed(1)+' × '+g.h.toFixed(1)+' mm</b> (başlangıç X'+g.x0.toFixed(1)+' Y'+g.y0.toFixed(1)+')<br>Mesafe aralığı: <b>'+g.step+' mm</b> ('+g.nx+' × '+g.ny+' · '+tot+' nokta, referans dahil) · yaklaşık '+mn+' dk<br><small>Bitince uç <b>X0 Y0</b> noktasına ve güvenli <b>Z '+fnum(safeZ)+' mm</b> yüksekliğine döner.</small></div>'+wzCK('hmA','Uç kütüğün <b>X0 Y0</b> (kütük sıfırı) noktasında; Z0 ayarlı')+wzCK('hmB','Prob devresi kütüğün bakır yüzeyine bağlı, plaka kaldırıldı'),'Haritalamayı başlat');
  if(!ok)return;
  var h0=S.hm;
  await probeMap();await pcbWaitIdle();
  if(S.hm&&S.hm!==h0&&PHMS[st.def.side])pcbHmSave(PHMS[st.def.side]);
}
function pcbHmArea(){
  var st=pcbCur(),L=pcbLayout(),ox=pcbOx(L,st.def.id),m=2;
  var x0=Math.max(0,ox-m),y0=Math.max(0,L.oy-m),x1=Math.min(L.W,ox+L.b.w+m),y1=Math.min(L.H,L.oy+L.b.h+m);
  return {x0:x0,y0:y0,w:Math.max(1,x1-x0),h:Math.max(1,y1-y0)};
}
function pcbHmSig(){var st=pcbCur(),L=pcbLayout();return JSON.stringify(['v2',PM.r.holes.length,PM.r.outline.length,Math.round(L.W*10),Math.round(L.H*10),Math.round(pcbOx(L,st.def.id)*10),Math.round(L.oy*10),+S.pcb.rot||0,st.def.side]);}
function hmSig(){return V.mode==='pcb'&&PM&&pcbCur()?pcbHmSig():'draw';}
function hmStore(hm,sig,t){try{localStorage.setItem('talasHm',JSON.stringify({sig:sig||hmSig(),t:t||Date.now(),hm:hm}));}catch(e){}}
function hmStored(){try{var o=JSON.parse(localStorage.getItem('talasHm')||'null');return o&&o.hm&&o.hm.z?o:null;}catch(e){return null;}}
function pcbHmSave(hm){hmStore(hm,pcbHmSig());}
function pcbHmLoad(){var o=hmStored();return o&&o.sig===pcbHmSig()&&Date.now()-o.t<12*3600e3?o:null;}
/* Kayıtlı son haritayı elle uygula (açılışta kendiliğinden uygulanmaz) */
function hmUseStored(){
  var o=hmStored();if(!o)return;
  var pcb=V.mode==='pcb'&&PM&&pcbCur(),match=o.sig===hmSig();
  if(!match&&!confirm('Bu harita farklı bir kart/yerleşim için alınmış. Yine de kullanılsın mı?'))return;
  if(pcb){PHMS[pcbCur().def.side]=o.hm;S.pcb.useHm=true;pcbSave();PCBG=null;pcbApply();}
  else{checkpoint();S.hm=o.hm;S.set.useHm=true;changed(false);}
  renderPanel();toast('Kayıtlı harita uygulandı.');
}
function hmDrop(){try{localStorage.removeItem('talasHm');}catch(e){}PHMS.top=null;PHMS.bottom=null;S.hm=null;S.set.useHm=false;if(V.mode==='pcb'){PCBG=null;pcbApply();}else changed(false);renderPanel();toast('Harita silindi.');}
/* Ölçümler -> yükseklik (referans: X0 Y0 ya da ilk nokta) */
function hmFill(hm,meta,prb){
  var ref=meta.ref&&prb.length?prb[0].z:null,off=meta.ref?1:0,i,n=0;
  for(i=0;i<meta.pts.length&&i+off<prb.length;i++){
    var p=prb[i+off];if(!p.ok)continue;
    if(ref==null)ref=p.z;
    hm.z[meta.pts[i]]=+(p.z-ref).toFixed(4);n++;
  }
  return n;
}
async function jobGet(lite){
  var r=await fetch('/api/job/'+M.bridge.dev+(lite?'?lite=1':''),{cache:'no-store'});
  return r.json();
}
/* Uygulama kapalıyken PC'de biten harita: al ve sakla */
async function hmRecover(id){
  try{
    var d=await jobGet(true);if(!d.job||d.job.id!==id||!d.meta)return;
    var m=d.meta,hm={nx:m.hm.nx,ny:m.hm.ny,x0:m.hm.x0,y0:m.hm.y0,dx:m.hm.dx,dy:m.hm.dy,z:new Array(m.hm.nx*m.hm.ny).fill(null)};
    if(hmFill(hm,m,d.prb||[])<m.pts.length)return;
    hmStore(hm,m.sig,d.job.t1);localStorage.setItem('talas-jobseen',id);
    evLog('ok','PC\'de tamamlanan yükseklik haritası alındı.',null,d.job.t1);toast('PC\'deki yükseklik haritası alındı: Yazdır ekranından "Kullan".');
  }catch(e){}
}
/* Haritalamayı tümüyle PC'ye yaptır: telefon kopsa da sürer, sonuçlar PC'den okunur */
async function probeMapPc(hm,C,safeZ,needRef){
  var nx=hm.nx,ny=hm.ny,clear=fnum(C.clear),probe='G38.2 Z-'+fnum(C.depth)+' F'+fnum(C.feed);
  var lines=['G21','G90','G54','G0 Z'+fnum(safeZ)],pts=[];
  if(needRef)lines.push('G0 Z'+clear,'G0 X0 Y0',probe,'G0 Z'+clear);
  for(var j=0;j<ny;j++)for(var ii=0;ii<nx;ii++){
    var i=(j%2===0)?ii:nx-1-ii;pts.push(j*nx+i);
    lines.push('G0 Z'+clear,'G0 X'+fnum(hm.x0+i*hm.dx)+' Y'+fnum(hm.y0+j*hm.dy),probe,'G0 Z'+clear);
  }
  lines.push('G0 Z'+fnum(safeZ),'G0 X0 Y0');
  var meta={type:'hm',ref:needRef,pts:pts,sig:hmSig(),hm:{nx:nx,ny:ny,x0:hm.x0,y0:hm.y0,dx:hm.dx,dy:hm.dy}};
  var r=await fetch('/api/job/'+M.bridge.dev,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({raw:lines,meta:meta})});
  var a=await r.json();if(!r.ok)throw new Error(a.err||'PC işi kabul etmedi');
  var c=cleanGc(lines);M.raw=lines;M.src=c.src;M.tc=null;M.err=null;M.t0=Date.now();M.total=c.lines.length;M.idx=0;M.pend=[];M.pendTxt=[];
  M.pcId=a.id;M.pcType='hm';M.pcJob=true;M.running=true;M.paused=false;
  var d=null;
  for(;;){
    await pcbSleep(700);
    try{d=await jobGet(true);}catch(e){if(M.stopReq)break;continue;}
    if(!d.job||d.job.id!==a.id)throw new Error('PC\'deki harita işi bulunamadı (köprü yeniden başlamış olabilir).');
    M.hmDone=hmFill(hm,meta,d.prb||[]);updateHmProg();
    if(d.job.st!=='run')break;
  }
  try{localStorage.setItem('talas-jobseen',a.id);}catch(e){}
  M.pcJob=false;M.running=false;M.paused=false;M.pend=[];M.pendTxt=[];
  if(M.stopReq)return false;
  if(d.job.st!=='done'||M.hmDone<pts.length)throw new Error('Harita tamamlanamadı: '+(d.job.msg||d.job.st));
  /* bağlantı kopuksa sonraki adımlar için geri gelmesini bekle */
  if(!M.port)toast('Harita PC\'de tamamlandı. Bağlantı bekleniyor…');
  while(!M.port&&!M.stopReq)await pcbSleep(500);
  M.err=null;
  return true;
}
async function probeMap(opts){
  opts=opts||{};
  probeFix();M.hmWhy='';
  if(!needConn()){M.hmWhy='Makine bağlı değil.';return false;}
  if(M.busy){M.hmWhy='Makine başka bir işle meşgul.';return false;}
  if(probePinBusy()){M.hmWhy='Prob girişi temas gösteriyor: uç plakaya ya da bakıra değiyor veya klips kısa devre yapıyor.';return false;}
  await mUnlockIfProbeAlarm();
  var C=S.hmcfg,gr=activeHmGrid(),ax=gr.x0,ay=gr.y0,aw=gr.w,ah=gr.h,nx=gr.nx,ny=gr.ny;
  var safeZ=getSafeZ();
  var tot=nx*ny;
  var hm={nx:nx,ny:ny,x0:ax,y0:ay,dx:aw/(nx-1),dy:ah/(ny-1),z:new Array(tot).fill(NaN)},ref=null;
  M.hmWork=hm;M.busy=true;M.stopReq=false;M.hmDone=0;updateHmProg();
  var ok=false,pc=!!(M.bridge&&M.bridge.probeJob);
  try{
    await mIdleWait();
    if(pc)ok=await probeMapPc(hm,C,safeZ,ax>0.01||ay>0.01);
    else{
    await runLines(['G21','G90','G0 Z'+fnum(safeZ)]);
    if(M.err)throw new Error(M.err);
    if(ax>0.01||ay>0.01){
      /* Z0 plakayla X0 Y0'da ayarlandı: harita da aynı noktaya göre ölçülmeli (yalnız kart alanı taranıyorsa ayrı referans ölç) */
      M.prb=null;
      await runLines(['G90','G0 Z'+fnum(C.clear),'G0 X0 Y0','G38.2 Z-'+fnum(C.depth)+' F'+fnum(C.feed),'G0 Z'+fnum(C.clear)]);
      await prbWait();
      if(M.err||!M.prb||!M.prb.ok)throw new Error(M.err||'Prob temas bulamadı (referans noktası X0 Y0). Azami inişi artır.');
      ref=M.prb.z;
    }
    for(var j=0;j<ny&&!M.stopReq;j++){
      for(var ii=0;ii<nx&&!M.stopReq;ii++){
        var i=(j%2===0)?ii:nx-1-ii;
        M.prb=null;
        await runLines(['G90','G0 Z'+fnum(C.clear),'G0 X'+fnum(hm.x0+i*hm.dx)+' Y'+fnum(hm.y0+j*hm.dy),'G38.2 Z-'+fnum(C.depth)+' F'+fnum(C.feed),'G0 Z'+fnum(C.clear)]);
        await prbWait();
        if(M.err||!M.prb||!M.prb.ok)throw new Error(M.err||'Prob temas bulamadı (nokta '+(i+1)+','+(j+1)+'). Azami inişi artır.');
        if(ref==null)ref=M.prb.z;
        hm.z[j*nx+i]=+(M.prb.z-ref).toFixed(4);M.hmDone++;updateHmProg();
      }
    }
    ok=!M.stopReq;
    }
    if(ok){hmStore(hm);checkpoint();S.hm=hm;S.set.useHm=true;changed(false);
      if(V.mode==='pcb'){S.pcb.useHm=true;pcbSave();}
      var wr=hmCheck(hm);if(wr)setTimeout(function(){toast(wr);},2800);toast('Yükseklik haritası hazır ('+tot+' nokta). G-code\'a uygulanıyor.');}
    else toast('Tarama durduruldu.');
    M.err=null;
    // Önce güvenli Z yüksekliğine çık, sonra X0 Y0 sıfır noktasına dön (PC işinde bu adım işin içinde)
    if(!pc||!ok){await runLines(['G90','G0 Z'+fnum(safeZ),'G0 X0 Y0']);}
    await pcbWaitIdle();
  }catch(e){
    toast(e.message);M.hmWhy=e.message;
    M.busy=false;if(pc){M.pcJob=false;M.running=false;}
    await probeRecoverHm(safeZ);
  }
  finally{M.busy=false;M.hmWork=null;afterProbeUI();}
  if(ok&&!opts.silentRemove){
    await askProbeRemove(true,safeZ);
  }
  return ok;
}
async function probeLiftUp(mm){
  try{await mUnlockIfProbeAlarm();M.err=null;await runLines(['G91','G0 Z'+fnum(mm),'G90']);await pcbWaitIdle();await pcbSleep(500);}catch(e){}
}
async function probeRecoverHm(safeZ){
  try{
    await mUnlockIfProbeAlarm();
    M.err=null;
    await runLines(['G90','G0 Z'+fnum(safeZ),'G0 X0 Y0']);
    await pcbWaitIdle();
  }catch(e){}
}
function hmDemo(){
  var C=S.hmcfg,W=S.work.w,H=S.work.h,nx=C.nx,ny=C.ny,z=[];
  for(var j=0;j<ny;j++)for(var i=0;i<nx;i++){var x=i/(nx-1),y=j/(ny-1);z.push(+(0.35*x-0.2*y+0.12*Math.sin(x*Math.PI*2)).toFixed(3));}
  var base=z[0];z=z.map(function(v){return +(v-base).toFixed(3);});
  checkpoint();S.hm={nx:nx,ny:ny,x0:0,y0:0,dx:W/(nx-1),dy:H/(ny-1),z:z,demo:true};S.set.useHm=false;changed(true);
  toast('Örnek harita oluşturuldu. G-code\'a uygulamak için onay kutusunu işaretle.');
}
function importHmFile(f){
  if(!f)return;var rd=new FileReader();
  rd.onload=function(){
    try{
      var o=JSON.parse(rd.result);
      if(!o||!(o.nx>=2)||!(o.ny>=2)||!Array.isArray(o.z)||o.z.length<o.nx*o.ny)throw new Error('x');
      checkpoint();S.hm={nx:o.nx,ny:o.ny,x0:+o.x0||0,y0:+o.y0||0,dx:+o.dx,dy:+o.dy,z:o.z.map(Number),demo:!!o.demo};changed(true);toast('Yükseklik haritası açıldı.');
    }catch(err){toast('Geçerli bir yükseklik haritası dosyası değil.');}
  };rd.readAsText(f);
}
async function readSettings(){
  if(!needConn()||M.busy)return;
  M.set={};V.stEdit={};
  await runLines(['$$']);
  afterProbeUI();
}
async function calTest(){
  if(!needConn()||M.busy)return;
  var d=parseFloat(V.cal.cmd);if(!(d>0)){toast('Gönderilen mesafeyi gir.');return;}
  M.busy=true;
  try{await runLines(['G21','G91','G1 '+V.cal.axis+fnum(d)+' F'+(V.cal.axis==='Z'?200:600),'G90']);}
  finally{M.busy=false;}
}
async function calApply(){
  var sid={X:100,Y:101,Z:102}[V.cal.axis];
  if(!V.calNew){toast('Önce ölçülen değeri gir.');return;}
  var cmd='$'+sid+'='+V.calNew.toFixed(3);
  if(!M.port){copyText(cmd,'Komut kopyalandı: '+cmd+'. Makineye bağlanınca konsola yapıştır.');return;}
  await runLines([cmd]);
  if(!M.err){M.set[sid]=V.calNew.toFixed(3);V.cal.cur='';V.cal.meas='';toast(cmd+' yazıldı.');afterProbeUI();}
}
async function stWrite(){
  if(!needConn())return;
  var ids=Object.keys(V.stEdit).filter(function(id){return V.stEdit[id]!==''&&!isNaN(parseFloat(V.stEdit[id]))&&String(V.stEdit[id])!==String(M.set[id]);});
  if(!ids.length){toast('Değişen ayar yok.');return;}
  await runLines(ids.map(function(id){return '$'+id+'='+V.stEdit[id];}));
  if(!M.err){ids.forEach(function(id){M.set[id]=V.stEdit[id];});V.stEdit={};toast(ids.length+' ayar yazıldı.');afterProbeUI();}
}
function kerfTest(){
  var n=Math.max(2,parseFloat(V.cal.nom)||20),s=newShape('rect',Math.max(0,S.work.w-n-10),10,n,n);
  s.name='Test karesi '+n+' mm';s.cut=cut('outside',through(),true);
  checkpoint();S.shapes.push(s);V.sel=[s.id];changed(false);renderPanel();
  toast('Test karesi eklendi. Kes, ölç, sonra ölçülen kenarı gir.');
}
panelBody.addEventListener('keydown',function(e){
  if(e.target.id==='mCmd'&&e.key==='Enter'){
    var v=e.target.value.trim();if(!v)return;
    if(!M.port){toast('Önce makineye bağlan.');return;}
    runLines([v]);e.target.value='';
  }
});
window.addEventListener('beforeunload',function(){clearInterval(M.poll);});


/* Hard limit kapat ($21=0): parazit testi */
async function hardLimitOff(){
  if(!needConn()||M.busy||M.running)return;
  if(!confirm('Hard limit kapatılsın mı ($21=0)? Makinede limit anahtarı varsa koruma gider.'))return;
  if(await sendCmd('$21=0')){M.set['21']='0';toast('$21=0 yazıldı. Hard limit kapalı.');}else toast('Yazılamadı: '+(M.err||'bilinmeyen hata'));
  afterProbeUI();
}
