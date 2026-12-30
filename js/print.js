/* Yazdır sayfası: telefonda tam ekran. Z probe, yükseklik haritası, aşama seçimi, başlat / duraklat / durdur,
   canlı konum, ilerleme ve mini takım yolu. Çark sayfası gibi, header'daki yazıcı simgesinden açılır. */
var PRT={tick:null,key:'',segs:null,bb:null,base:null,done:null,doneSeg:0,w:0,h:0,sc:1,ox:0,oy:0};
function prtParse(lines){
  var segs=[],x=0,y=0,z=0,abs=true,mode=0,li;
  for(li=0;li<lines.length;li++){
    var l=String(lines[li]).replace(/\(.*?\)/g,'').replace(/;.*$/,'').toUpperCase();
    if(!l.trim())continue;
    if(/\bG91\b/.test(l))abs=false;if(/\bG90\b/.test(l))abs=true;
    var g=/\bG0*([0123])\b(?!\d)/.exec(l);if(g)mode=+g[1];
    var mx=/X(-?[\d.]+)/.exec(l),my=/Y(-?[\d.]+)/.exec(l),mz=/Z(-?[\d.]+)/.exec(l);
    if(!(mx||my||mz))continue;
    var nx=mx?(abs?+mx[1]:x+ +mx[1]):x,ny=my?(abs?+my[1]:y+ +my[1]):y,nz=mz?(abs?+mz[1]:z+ +mz[1]):z;
    var cut=mode!==0&&Math.min(z,nz)<0;
    if(nx!==x||ny!==y){
      var ci=/I(-?[\d.]+)/.exec(l),cj=/J(-?[\d.]+)/.exec(l);
      if((mode===2||mode===3)&&(ci||cj)){
        var cx=x+(ci?+ci[1]:0),cy=y+(cj?+cj[1]:0),a0=Math.atan2(y-cy,x-cx),a1=Math.atan2(ny-cy,nx-cx),r=Math.hypot(x-cx,y-cy),d=a1-a0;
        if(mode===2){if(d>=0)d-=2*Math.PI;}else{if(d<=0)d+=2*Math.PI;}
        var n=Math.max(2,Math.min(40,Math.ceil(Math.abs(d)/0.2))),px=x,py=y,k;
        for(k=1;k<=n;k++){var aa=a0+d*k/n,qx=k===n?nx:cx+r*Math.cos(aa),qy=k===n?ny:cy+r*Math.sin(aa);segs.push([px,py,qx,qy,li,cut?1:0]);px=qx;py=qy;}
      }else segs.push([x,y,nx,ny,li,cut?1:0]);
    }
    x=nx;y=ny;z=nz;
  }
  return segs;
}
function prtProbing(){return !!M.hmWork||((M.running||M.jobRun)&&M.pcType==='hm');}
function prtLines(){
  if(M.raw&&M.raw.length>=25&&!prtProbing()&&(M.running||M.jobRun||M.tc))return M.raw;
  try{var g=curGen();return g&&g.lines?g.lines:[];}catch(e){return [];}
}
function prtEnsure(){
  var lines=prtLines(),hw=M.hmWork,key=lines.length+':'+(lines[0]||'')+':'+(lines[lines.length>>1]||'')+(hw?':h'+hw.nx+'x'+hw.ny+':'+hw.x0+':'+hw.y0:'');
  var cv=$('#prtCv');if(!cv)return false;
  var r=cv.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),w=Math.round(r.width*dpr),h=Math.round(r.height*dpr);
  if(!w||!h)return false;
  if(key===PRT.key&&PRT.w===w&&PRT.h===h&&PRT.segs)return true;
  PRT.key=key;PRT.w=w;PRT.h=h;PRT.segs=prtParse(lines);PRT.doneSeg=0;
  var b=[1e9,1e9,-1e9,-1e9];
  PRT.segs.forEach(function(s){b[0]=Math.min(b[0],s[0],s[2]);b[1]=Math.min(b[1],s[1],s[3]);b[2]=Math.max(b[2],s[0],s[2]);b[3]=Math.max(b[3],s[1],s[3]);});
  if(hw){b=[Math.min(b[0],hw.x0),Math.min(b[1],hw.y0),Math.max(b[2],hw.x0+hw.dx*(hw.nx-1)),Math.max(b[3],hw.y0+hw.dy*(hw.ny-1))];}
  if(b[0]>b[2])b=[0,0,50,50];
  var pad=14*dpr,bw=Math.max(1,b[2]-b[0]),bh=Math.max(1,b[3]-b[1]);
  PRT.sc=Math.min((w-2*pad)/bw,(h-2*pad)/bh);PRT.ox=pad+((w-2*pad)-bw*PRT.sc)/2-b[0]*PRT.sc;PRT.oy=h-pad-((h-2*pad)-bh*PRT.sc)/2+b[1]*PRT.sc;PRT.bb=b;
  cv.width=w;cv.height=h;
  PRT.base=document.createElement('canvas');PRT.base.width=w;PRT.base.height=h;
  PRT.done=document.createElement('canvas');PRT.done.width=w;PRT.done.height=h;
  var c=PRT.base.getContext('2d');c.lineCap='round';
  var st=getComputedStyle(document.documentElement);
  PRT.cRapid='rgba(150,160,170,.25)';PRT.cCut='rgba(200,210,220,.75)';PRT.cDone=(st.getPropertyValue('--accent')||'#ff8a4c').trim()||'#ff8a4c';
  c.lineWidth=1*dpr;
  c.strokeStyle=PRT.cRapid;c.beginPath();PRT.segs.forEach(function(s){if(!s[5]){c.moveTo(s[0]*PRT.sc+PRT.ox,PRT.oy-s[1]*PRT.sc);c.lineTo(s[2]*PRT.sc+PRT.ox,PRT.oy-s[3]*PRT.sc);}});c.stroke();
  c.lineWidth=1.4*dpr;c.strokeStyle=PRT.cCut;c.beginPath();PRT.segs.forEach(function(s){if(s[5]){c.moveTo(s[0]*PRT.sc+PRT.ox,PRT.oy-s[1]*PRT.sc);c.lineTo(s[2]*PRT.sc+PRT.ox,PRT.oy-s[3]*PRT.sc);}});c.stroke();
  return true;
}
function prtDoneLine(){
  if(!(M.running||M.jobRun||M.tc)||!M.src||prtProbing()||(M.raw&&M.raw.length<25))return -1;
  var d=Math.max(0,M.idx-(M.pend?M.pend.length:0));
  return d>0?M.src[Math.min(d-1,M.src.length-1)]:-1;
}
function prtDraw(){
  if(!prtEnsure())return;
  var cv=$('#prtCv'),c=cv.getContext('2d'),dpr=Math.min(2,window.devicePixelRatio||1),dl=prtDoneLine();
  if(dl<0&&PRT.doneSeg>0){PRT.doneSeg=0;PRT.done.getContext('2d').clearRect(0,0,PRT.w,PRT.h);}
  if(dl>=0){
    var dc=PRT.done.getContext('2d');dc.lineCap='round';dc.lineWidth=2*dpr;dc.strokeStyle=PRT.cDone;dc.beginPath();
    var i=PRT.doneSeg;
    for(;i<PRT.segs.length&&PRT.segs[i][4]<=dl;i++){var s=PRT.segs[i];if(s[5]){dc.moveTo(s[0]*PRT.sc+PRT.ox,PRT.oy-s[1]*PRT.sc);dc.lineTo(s[2]*PRT.sc+PRT.ox,PRT.oy-s[3]*PRT.sc);}}
    dc.stroke();PRT.doneSeg=i;
  }
  c.clearRect(0,0,PRT.w,PRT.h);c.drawImage(PRT.base,0,0);c.drawImage(PRT.done,0,0);
  var hw=M.hmWork;
  if(hw){for(var j=0;j<hw.ny;j++)for(var i2=0;i2<hw.nx;i2++){var v=hw.z[j*hw.nx+i2],got=v!=null&&isFinite(v);c.beginPath();c.arc((hw.x0+i2*hw.dx)*PRT.sc+PRT.ox,PRT.oy-(hw.y0+j*hw.dy)*PRT.sc,(got?4:3)*dpr,0,7);c.fillStyle=got?'#3ecf8e':'rgba(160,170,180,.6)';c.fill();}}
  var p=M.wpos;
  if(p){
    var px=p[0]*PRT.sc+PRT.ox,py=PRT.oy-p[1]*PRT.sc;
    c.strokeStyle='#ff4d4d';c.fillStyle='rgba(255,77,77,.9)';c.lineWidth=1.5*dpr;
    c.beginPath();c.arc(px,py,5*dpr,0,7);c.fill();c.beginPath();c.moveTo(px-12*dpr,py);c.lineTo(px+12*dpr,py);c.moveTo(px,py-12*dpr);c.lineTo(px,py+12*dpr);c.stroke();
  }
}
function prtFmt(sec){sec=Math.max(0,Math.round(sec));var h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60,p=function(n){return String(n).padStart(2,'0');};return (h?h+':':'')+p(m)+':'+p(s);}
function prtBuild(){
  var w=document.createElement('div');w.id='prt';
  w.innerHTML='<div class="wh-top"><b>Yazdır</b><i class="led" id="prLed"></i><span id="prSt">—</span><button class="btn sm ico evbell" data-act="events" aria-label="Bildirimler" title="Bildirimler"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 004 0"/></svg><b hidden></b></button><button class="btn sm" data-pr="fs">Tam ekran</button><button class="btn sm" data-pr="close">Kapat ✕</button></div>'+
    '<div class="wh-pos"><div><span>X</span><b id="prX">–</b></div><div><span>Y</span><b id="prY">–</b></div><div><span>Z</span><b id="prZ">–</b></div></div>'+
    '<div id="prStage"></div>'+
    '<div class="pr-steps"><button class="btn" data-pr="zprobe" id="prZp">Z probe</button><button class="btn" data-pr="hm" id="prHm">Yükseklik haritası</button></div>'+
    '<div class="pr-saved" id="prSaved" hidden><span></span><button class="btn sm" data-pr="hmuse">Kullan</button><button class="btn sm" data-pr="hmdrop">Sil</button></div>'+
    '<div class="pr-info" id="prInfo"></div>'+
    '<canvas id="prtCv"></canvas>'+
    '<div class="wh-bar"><i id="prBar"></i></div>'+
    '<div class="pr-line"><span id="prPct">%0</span><span id="prLn">—</span><span id="prT">—</span></div>'+
    '<code class="pr-code" id="prCode">—</code>'+
    '<div class="pr-ov"><span>İlerleme</span><button class="btn sm" data-pr="ov:f:-10">−10</button><button class="btn sm" data-pr="ov:f:0">100%</button><button class="btn sm" data-pr="ov:f:10">+10</button><b id="prOv">%100</b></div>'+
    '<button class="btn primary pr-go" data-pr="start" id="prGo">▶ Yazdırmayı başlat</button>'+
    '<div class="wh-btns"><button class="btn" data-pr="hold">Duraklat</button><button class="btn" data-pr="resume">Devam</button><button class="btn wh-unlock" data-pr="unlock">Kilidi aç</button></div>'+
    '<button class="btn" data-pr="reconnect" id="prRe" hidden>⟳ Bağlantıyı yenile</button>'+
    '<button class="wh-stop" data-pr="stop">DURDUR</button>';
  document.body.appendChild(w);
  w.addEventListener('click',function(e){var b=e.target.closest('[data-pr]');if(b)prtAct(b.dataset.pr);});
  w.addEventListener('change',function(e){if(e.target.id==='prSel'){pcbSetStage(e.target.value);V.ackBounds=false;V.simN=null;PRT.key='';render();renderPanel();renderPv();prtRefresh();}});
  return w;
}
function prtAct(a){
  if(a==='close'){prtClose();return;}
  if(a==='fs'){var el=document.documentElement;try{if(document.fullscreenElement)document.exitFullscreen();else el.requestFullscreen();}catch(e){}return;}
  if(a==='reconnect'){mReconnect();return;}
  if(a==='hmuse'){hmUseStored();PRT.key='';return;}
  if(a==='hmdrop'){if(confirm('Kayıtlı harita silinsin mi?'))hmDrop();return;}
  if(!M.port){toast('Önce El çarkı sayfasından makineye bağlan.');return;}
  if(a==='zprobe'){zProbe();return;}
  if(a==='hm'){if(V.mode==='pcb'&&PM)pcbHmStart();else probeMap();return;}
  if(a==='start'){if(M.running||M.jobRun){toast('İş zaten sürüyor.');return;}if(V.mode==='pcb'){if(!PM){toast('PCB yüklü değil.');return;}pcbWizStart();}else drawWizStart();return;}
  if(a.indexOf('ov:')===0){machAction('ov',a.slice(3));return;}
  var m={hold:'hold',resume:'resume',stop:'stop',unlock:'unlock'}[a];
  if(m)machAction(m,'');
}
function prtRefresh(){
  var w=$('#prt');if(!w||w.style.display==='none')return;
  var p=M.wpos;
  ['X','Y','Z'].forEach(function(k,i){$('#pr'+k).textContent=p?p[i].toFixed(2):'–';});
  var busy=!!(M.running||M.jobRun);
  $('#prSt').textContent=M.silent?'YANIT YOK':(M.port?(M.state||'Bağlı').split(':')[0]+(M.paused?' · duraklatıldı':''):'Bağlı değil');
  w.classList.toggle('bad',!!M.silent||/^Alarm/i.test(M.state||''));
  var led=$('#prLed');if(led)led.className='led'+(M.silent||/^Alarm/i.test(M.state||'')?' bad':(M.port&&M.gotStatus?' on':(M.port?' wait':'')));
  var hm=V.mode==='pcb'?(S.pcb&&S.pcb.useHm?(typeof PHMS!=='undefined'&&(PHMS.top||PHMS.bottom)?'hazır':'yok'):'kapalı'):(S.hm?'hazır':'yok');
  $('#prHm').textContent='Yükseklik haritası · '+hm+(hm==='hazır'?' ✓':'');
  $('#prZp').textContent=M.zOk?'Z probe ✓':'Z probe';$('#prZp').classList.toggle('done',!!M.zOk);
  $('#prRe').hidden=!M.bridge||(!!M.port&&!M.silent);
  var sv=hmStored(),box=$('#prSaved');box.hidden=!sv||busy||hm==='hazır';
  if(sv)box.firstChild.textContent='Son harita: '+new Date(sv.t).toLocaleString('tr-TR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  var st=$('#prStage');
  if(V.mode==='pcb'&&PM){var l=pcbStages().filter(function(x){return x.gen;}),cur=pcbCur();
    var sig=l.map(function(x){return x.def.id;}).join()+'|'+(cur?cur.def.id:'')+'|'+busy;
    if(st.dataset.sig!==sig){st.dataset.sig=sig;st.innerHTML=l.length?'<label class="f"><span>Aşama (önizleme ve elle çalıştırma)</span><select id="prSel"'+(busy?' disabled':'')+'>'+l.map(function(x){return '<option value="'+x.def.id+'"'+(cur&&x.def.id===cur.def.id?' selected':'')+'>'+esc(x.def.title)+'</option>';}).join('')+'</select></label>':'';}
  }else if(st.dataset.sig!=='-'){st.dataset.sig='-';st.innerHTML='';}
  var go=$('#prGo');go.disabled=busy;go.textContent=busy?'Yazdırma sürüyor…':(V.mode==='pcb'?'▶ PCB iş akışını başlat (ön kontrol, Z probe, harita, aşamalar)':'▶ Yazdırmayı başlat (onaylı iş akışı)');
  var f=M.total?M.idx/M.total:0,done=Math.max(0,M.idx-(M.pend?M.pend.length:0));
  if(!busy&&!M.tc){f=0;done=0;}else f=M.total?done/M.total:0;
  $('#prBar').style.width=(f*100)+'%';$('#prPct').textContent='%'+Math.round(f*100);
  $('#prLn').textContent=busy||M.tc?('satır '+done+' / '+M.total):'hazır';
  var el=M.t0&&busy?(Date.now()-M.t0)/1000:0;
  $('#prT').textContent=busy?('geçen '+prtFmt(el)+(f>0.02?' · kalan ~'+prtFmt(el*(1-f)/f):'')):'—';
  var cl=(busy&&M.pendTxt&&M.pendTxt.length)?M.pendTxt[0]:'';
  $('#prCode').textContent=cl||(M.tc?'Bit değiştirme bekleniyor':(M.err?M.err:'—'));
  $('#prOv').textContent='%'+(M.ov?M.ov.f:100);
  $('#prInfo').textContent=M.tc?'Bit değiştirme: bitleri değiştir, Z\'yi yeniden sıfırla, sonra Çalıştır sekmesinden "Bit değişti, devam et".':'';
  prtDraw();
}
function prtOpen(){
  var w=$('#prt')||prtBuild();w.style.display='flex';PRT.key='';
  requestAnimationFrame(function(){prtRefresh();});
  clearInterval(PRT.tick);PRT.tick=setInterval(prtRefresh,500);
}
function prtClose(){var w=$('#prt');if(w)w.style.display='none';clearInterval(PRT.tick);PRT.tick=null;}
