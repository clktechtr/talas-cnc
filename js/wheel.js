/* El çarkı: telefonda tam ekran jog kadranı + durdur / duraklat / devam */
var WH={ax:'X',step:0.1,feed:600,acc:0,ang:null,q:0,t:0,rot:0,warned:0};
function wheelAck(l){if(WH.q>0&&/^(ok|error)/.test(l))WH.q--;if(/^error:(9|8)/.test(l)&&Date.now()-WH.warned>3000){WH.warned=Date.now();toast('GRBL: '+l+' (alarm veya kilit). Kilidi aç ($X).');}}
function wheelBuild(){
  var w=document.createElement('div');w.id='wheel';
  w.innerHTML='<div class="wh-top"><b>El çarkı</b><i class="led" id="whLed"></i><span id="whSt">—</span><button class="btn sm ico evbell" data-act="events" aria-label="Bildirimler" title="Bildirimler"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 004 0"/></svg><b hidden></b></button><button class="btn sm" data-wh="fs">Tam ekran</button><button class="btn sm" data-wh="close">Kapat ✕</button></div>'+
    '<div class="wh-conn"><span id="whConnTxt">—</span><button class="btn sm" data-wh="conn" id="whConnBtn">Bağlan</button><button class="btn sm" data-wh="connpage">Bağlantı sayfası ▸</button></div>'+
    '<div class="wh-pos"><div><span>X</span><b id="whX">–</b></div><div><span>Y</span><b id="whY">–</b></div><div><span>Z</span><b id="whZ">–</b></div></div>'+
    '<div class="wh-seg" id="whAx"><button class="btn" data-wh="ax:X">X</button><button class="btn" data-wh="ax:Y">Y</button><button class="btn" data-wh="ax:Z">Z</button></div>'+
    '<div class="wh-seg" id="whStep"><button class="btn" data-wh="st:0.01">0.01</button><button class="btn" data-wh="st:0.1">0.1</button><button class="btn" data-wh="st:1">1</button><button class="btn" data-wh="st:10">10 mm</button></div>'+
    '<div class="wh-dialw"><div class="wh-dial" id="whDial"><i></i></div></div>'+
    '<div class="wh-note" id="whNote">Daireyi parmakla döndür. Her tık seçili adım kadar hareket ettirir. Saat yönü +.</div>'+
    '<div class="wh-bar"><i id="whBar"></i></div>'+
    '<div class="wh-btns"><button class="btn" data-wh="hold">Duraklat</button><button class="btn" data-wh="resume">Devam</button><button class="btn" data-wh="unlock">Kilidi aç</button></div>'+
    '<div class="wh-btns"><button class="btn" data-wh="goxy">XY 0\'a git</button><button class="btn" data-wh="goxyz">XYZ 0\'a git</button><button class="btn" data-wh="gohome">Home\'a git</button></div>'+
    '<div class="wh-btns"><button class="btn" data-wh="zxy">XY sıfırla</button><button class="btn" data-wh="zz">Z sıfırla</button><button class="btn" data-wh="lift">Z yukarı</button></div>'+
    '<button class="wh-stop" data-wh="stop">DURDUR</button>';
  document.body.appendChild(w);
  w.addEventListener('click',function(e){var b=e.target.closest('[data-wh]');if(!b)return;wheelAct(b.dataset.wh);});
  var d=$('#whDial');
  d.addEventListener('pointerdown',function(e){d.setPointerCapture(e.pointerId);WH.ang=wheelAngle(e);WH.acc=0;});
  d.addEventListener('pointermove',function(e){if(WH.ang==null)return;var a=wheelAngle(e),da=a-WH.ang;if(da>180)da-=360;if(da<-180)da+=360;WH.ang=a;WH.rot+=da;d.style.transform='rotate('+WH.rot+'deg)';WH.acc+=da;wheelDrive();});
  function end(){WH.ang=null;WH.acc=0;}
  d.addEventListener('pointerup',end);d.addEventListener('pointercancel',end);
  return w;
}
function wheelAngle(e){var r=$('#whDial').getBoundingClientRect();return Math.atan2(e.clientY-(r.top+r.height/2),e.clientX-(r.left+r.width/2))*180/Math.PI;}
function wheelDrive(){
  var det=12,n=Math.trunc(WH.acc/det);if(!n)return;
  WH.acc-=n*det;
  if(!M.port||!M.writer){toast('Önce makineye bağlan.');return;}
  if(M.running||M.jobRun){$('#whNote').textContent='İş sürerken çark kapalı. Duraklat ile durdurup sonra kullan.';return;}
  var dir=n>0?1:-1,cnt=Math.min(Math.abs(n),3),i;
  var st=WH.step;if(WH.ax==='Z'&&dir<0)st=Math.min(st,1);
  for(i=0;i<cnt;i++){
    if(WH.q>=6)break;
    WH.q++;
    mWrite('$J=G91 G21 '+WH.ax+(dir*st).toFixed(3)+' F'+WH.feed+'\n').catch(function(){WH.q=0;});
  }
}
function wheelAct(a){
  if(a==='close'){$('#wheel').style.display='none';return;}
  if(a==='fs'){var el=document.documentElement;try{if(document.fullscreenElement)document.exitFullscreen();else el.requestFullscreen();}catch(e){}return;}
  if(a==='conn'){if(M.bridge){mReconnect();return;}machAction(M.port?'disconnect':'connect','');return;}
  if(a==='connpage'){connOpen();return;}
  if(a.indexOf('ax:')===0){WH.ax=a.slice(3);wheelRefresh();return;}
  if(a.indexOf('st:')===0){WH.step=parseFloat(a.slice(3));wheelRefresh();return;}
  if(!M.port){toast('Önce makineye bağlan.');return;}
  if(a==='hold')machAction('hold','');
  else if(a==='resume')machAction('resume','');
  else if(a==='stop')machAction('stop','');
  else if(a==='unlock')machAction('unlock','');
  else if(a==='zxy')machAction('zeroxy','');
  else if(a==='zz')machAction('zeroz','');
  else if(a==='lift')machAction('lift','');
  else if(a==='goxy')machAction('gozero','');
  else if(a==='goxyz')machAction('gozeroxyz','');
  else if(a==='gohome')machAction('gohome','');
}
function wheelRefresh(){
  var w=$('#wheel');if(!w||w.style.display==='none')return;
  var p=M.wpos;
  ['X','Y','Z'].forEach(function(k,i){$('#wh'+k).textContent=p?p[i].toFixed(2):'–';});
  $('#whSt').textContent=M.silent?'YANIT YOK':(M.port?(M.state||'Bağlı').split(':')[0]:'Bağlı değil');
  w.classList.toggle('bad',!!M.silent||/^Alarm/i.test(M.state||''));
  var led=$('#whLed');if(led){led.className='led'+(M.silent||/^Alarm/i.test(M.state||'')?' bad':(M.port&&M.gotStatus?' on':(M.port?' wait':'')));}
  var ct=$('#whConnTxt');if(ct)ct.textContent=M.port?(M.bridge?'PC köprüsü: '+M.bridge.name:(M.port.isWifi?'WiFi':'USB'))+' bağlı':(M.bridge?'PC köprüsüne bağlanılıyor…':'Bağlı değil');
  var cb=$('#whConnBtn');if(cb)cb.textContent=M.bridge?'⟳ Bağlantıyı yenile':(M.port?'Bağlantıyı kes':'Bağlan');
  [].forEach.call(w.querySelectorAll('#whAx button'),function(b){b.classList.toggle('on',b.dataset.wh==='ax:'+WH.ax);});
  [].forEach.call(w.querySelectorAll('#whStep button'),function(b){b.classList.toggle('on',parseFloat(b.dataset.wh.slice(3))===WH.step);});
  var f=M.running&&M.total?M.idx/M.total:0;$('#whBar').style.width=(f*100)+'%';
}
function wheelOpen(){var w=$('#wheel')||wheelBuild();w.style.display='flex';wheelRefresh();}

/* Tam ekran bağlantı sayfası: Bağlan sekmesinin içeriği (köprü/USB, GRBL ayarları kontrolü, Windows USB listesi) */
function connRender(){
  var w=$('#conn');if(!w||w.style.display==='none')return;
  var a=document.activeElement;if(a&&w.contains(a)&&/SELECT|INPUT/.test(a.tagName))return;
  w.querySelector('#connBody').innerHTML=panelMach();
}
function connOpen(){
  var w=$('#conn');
  if(!w){w=document.createElement('div');w.id='conn';
    w.innerHTML='<div class="wh-top"><b>Bağlantı</b>'+'<button class="btn sm" data-cn="close">Kapat ✕</button></div><div id="connBody"></div>';
    document.body.appendChild(w);
    w.addEventListener('click',function(e){if(e.target.closest('[data-cn="close"]'))w.style.display='none';});
  }
  w.style.display='flex';connRender();
}
