'use strict';

/* ---------- Eylemler ---------- */
function through(){return +(S.work.t+0.2).toFixed(3);}
function align(mode){
  var wk=S.work,sel=selShapes(),unit=sameGroup(sel);
  function delta(b){
    var dx=0,dy=0;
    if(mode==='l')dx=-b.minx;if(mode==='r')dx=wk.w-b.maxx;if(mode==='cx')dx=wk.w/2-(b.minx+b.maxx)/2;
    if(mode==='b')dy=-b.miny;if(mode==='t')dy=wk.h-b.maxy;if(mode==='cy')dy=wk.h/2-(b.miny+b.maxy)/2;
    return [dx,dy];
  }
  if(unit){var d0=delta(selUnion());sel.forEach(function(q){q.x+=d0[0];q.y+=d0[1];});return;}
  sel.forEach(function(q){var d1=delta(CNC.shapeBBox(q));q.x+=d1[0];q.y+=d1[1];});
}
function distribute(ax){
  var sel=selShapes();if(sel.length<3){toast('Eşit aralık için en az 3 şekil seç.');return;}
  var it=sel.map(function(q){var b=CNC.shapeBBox(q);return {q:q,lo:ax==='x'?b.minx:b.miny,hi:ax==='x'?b.maxx:b.maxy};}).sort(function(a,b){return a.lo-b.lo;});
  var tot=it[it.length-1].hi-it[0].lo,sum=0;it.forEach(function(o){sum+=o.hi-o.lo;});
  var gap=(tot-sum)/(it.length-1),pos=it[0].hi+gap;
  for(var i=1;i<it.length-1;i++){var d=pos-it[i].lo;if(ax==='x')it[i].q.x+=d;else it[i].q.y+=d;pos+=it[i].hi-it[i].lo+gap;}
}
function mirrorSel(ax){
  var sel=selShapes();if(!sel.length)return;var u=selUnion(),cx=(u.minx+u.maxx)/2,cy=(u.miny+u.maxy)/2;
  sel.forEach(function(q){
    if(ax==='x')q.x=2*cx-q.x-q.w;else q.y=2*cy-q.y-q.h;
    var r=-(q.rot||0);
    if(q.type==='poly'&&ax==='y')r+=180;
    if(q.type!=='rect'&&q.type!=='ellipse'&&q.type!=='poly'&&q.sub){
      q.sub=q.sub.map(function(sp){return {closed:sp.closed,pts:sp.pts.map(function(p){return ax==='x'?[1-p[0],p[1]]:[p[0],1-p[1]];})};});
    }
    q.rot=((r%360)+360)%360;
  });
}
function arrayCopy(nx,ny,gx,gy){
  var sel=selShapes(),u=selUnion(),w=u.maxx-u.minx,h=u.maxy-u.miny,out=[];
  for(var j=0;j<ny;j++)for(var i=0;i<nx;i++){
    if(!i&&!j)continue;var gm={};
    sel.forEach(function(s){var c=JSON.parse(JSON.stringify(s));c.id=nid();if(c.grp){gm[c.grp+i+'_'+j]=gm[c.grp+i+'_'+j]||newGid();c.grp=gm[c.grp+i+'_'+j];}c.x+=i*(w+gx);c.y+=j*(h+gy);S.shapes.push(c);out.push(c.id);});
  }
  V.sel=V.sel.concat(out);
}
function dup(){
  var out=[],gm={};
  selShapes().forEach(function(s){
    var c=JSON.parse(JSON.stringify(s));c.id=nid();if(c.grp){gm[c.grp]=gm[c.grp]||newGid();c.grp=gm[c.grp];}c.name=s.name+' kopya';c.x+=S.set.grid||5;c.y-=S.set.grid||5;S.shapes.push(c);out.push(c.id);
  });
  V.sel=out;
}
function del(){S.shapes=S.shapes.filter(function(s){return V.sel.indexOf(s.id)<0;});V.sel=[];}
function copyText(text,okMsg){
  function fallback(){
    var ta=document.createElement('textarea');ta.value=text;ta.style.cssText='position:fixed;left:-9999px';document.body.appendChild(ta);ta.select();
    var ok=false;try{ok=document.execCommand('copy');}catch(_){}ta.remove();toast(ok?okMsg:'Kopyalanamadı. Metni elle seç.');
  }
  try{navigator.clipboard.writeText(text).then(function(){toast(okMsg);},fallback);}catch(_){fallback();}
}
function panelBak(){
  return '<div><h3>Ayarları yedekle</h3><div class="note">Uçlar ve hızlar, makine ve prob ayarları, genel işleme, PCB profili ve "Şablonlarım" tek dosyaya yazılır. Projen ve çizimlerin dosyaya girmez; onları Ayarlar → Proje sekmesinden ya da Proje menüsünden ayrıca indirirsin.</div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn primary" data-act="setexport">Yedeği indir (.json)</button><button class="btn" data-act="setimport">Yedekten yükle…</button></div>'+
    '</div>'+
    '<div><h3>Varsayılana dön</h3><div class="note">Tüm ayarlar fabrika değerlerine döner (V-uç 60° / 0,1 mm, delik Ø0,9, kesim Ø3 mm vb.). Projen ve çizimlerin silinmez. Önce yedek almanı öneririm.</div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn danger" data-act="setreset">Ayarları sıfırla</button></div></div>'+
    '<div><h3>Ayarlar nerede saklanıyor?</h3><div class="note">Ayarlar bu tarayıcıda, açtığın adrese bağlı olarak saklanır ('+esc(location.origin==='null'?'yerel dosya':location.origin)+'). Dosyayı başka tarayıcıda, başka profilde ya da başka adresten (ör. GitHub Pages) açarsan ayarlar sıfırdan başlar; yedeği oradan yükle.</div></div>';
}
function panelApp(){
  var th=document.documentElement.dataset.theme||(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'),pl=isPortraitLayout();
  return '<div><h3>Görünüm</h3>'+
    '<div class="f"><span>Tema</span><div class="seg two"><button data-act="theme:light" aria-pressed="'+(th==='light')+'">Açık</button><button data-act="theme:dark" aria-pressed="'+(th==='dark')+'">Koyu</button></div></div>'+
    '<div class="f" style="margin-top:8px"><span>Açılış sayfası</span><div class="seg"><button data-act="startmode:draw" aria-pressed="'+(startMode()==='draw')+'">Çizim</button><button data-act="startmode:pcb" aria-pressed="'+(startMode()==='pcb')+'">PCB</button><button data-act="startmode:last" aria-pressed="'+(startMode()==='last')+'">Son kullanılan</button></div></div>'+
    '<div class="f" style="margin-top:8px"><span>Ekran düzeni</span><div class="seg two"><button data-act="layoutset:landscape" aria-pressed="'+(!pl)+'">▭ Yatay</button><button data-act="layoutset:portrait" aria-pressed="'+pl+'">▯ Dikey (15,6" portre)</button></div></div>'+
    '<div style="margin-top:8px">'+chk('Çalışma alanında ölçüleri göster','set','dims',!!S.set.dims)+'</div>'+
    '<div style="margin-top:8px"><label class="chk"><input type="checkbox" data-act="hints"'+(hintsOn()?' checked':'')+'>Açıklama yazılarını göster</label></div>'+
    '<div class="note" style="margin-top:6px">Paneli ayırıcı çubuğu sürükleyerek büyütüp küçültebilirsin.</div></div>'+
    '<div><h3>Klavye kısayolları</h3><div class="note">Makine sayfasında ok tuşlarıyla X/Y, Page Up/Down ile Z hareketi, Boşluk ile kilit açma gibi kısayollar var. Hepsi değiştirilebilir, istediğin düğmeye tuş atayabilirsin.</div><div class="actions" style="margin-top:8px"><button class="btn sm" data-act="mn:keys">Kısayolları düzenle</button></div></div>'+
    '<div><h3>Menü düzeni</h3><div class="note">Panel gruplarının başındaki ⠿ tutamağıyla gruplar sürüklenip istediğin sıraya konur. Sıra bu tarayıcıda saklanır.</div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn sm" data-act="grpreset">Tüm menü sıralarını sıfırla</button></div></div>'+
    panelBak();
}
function startMode(){try{return localStorage.getItem('talas-start')||'last';}catch(e){return 'last';}}
function hintsOn(){try{return localStorage.getItem('talas-hints')!=='off';}catch(e){return true;}}
function hintsApply(){document.documentElement.dataset.hints=hintsOn()?'on':'off';}
hintsApply();
function setLayout(m){
  try{localStorage.setItem('talas-layout',m);}catch(e){}
  applyLayout(m,true);renderPanel();
}
function settingsSnap(){
  var p=JSON.parse(JSON.stringify(S.pcb)),st=Object.assign({},S.set),tpl=null;
  if(p.mill){delete p.mill.tabPos;p.mill.tabAuto=true;}
  p.rot=0;if(p.use){delete p.use.top;delete p.use.bottom;}
  delete st.useHm;
  try{tpl=localStorage.getItem(MYKEY);}catch(e){}
  return {app:'talas-cnc-ayar',ver:1,tarih:new Date().toISOString(),unit:S.unit,table:S.table,probe:S.probe,hmcfg:S.hmcfg,set:st,bits:S.bits,bit:S.bit,pcb:p,tpl:tpl};
}
function settingsExport(){
  download('talas-ayarlar-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(settingsSnap(),null,1),'application/json');
}
function settingsSync(){
  if(V.mode==='pcb'&&DRAWSNAP){var o2=JSON.parse(DRAWSNAP);o2.unit=S.unit;o2.set=S.set;o2.bits=S.bits;o2.bit=S.bit;o2.table=S.table;o2.probe=S.probe;o2.hmcfg=S.hmcfg;DRAWSNAP=JSON.stringify(o2);}
  probeFix();save();pcbSave();
  if(V.mode==='pcb'&&PM){PCBG=null;pcbTouch(true);}else changed(true);
  renderPages();renderPanel();
}
function settingsApply(o){
  if(!o||o.app!=='talas-cnc-ayar')throw new Error('Bu dosya bir Talaş ayar yedeği değil.');
  var d=defExtra();
  if(o.unit==='mm'||o.unit==='in')S.unit=o.unit;
  if(o.table)S.table=Object.assign({},d.table,o.table);
  if(o.probe)S.probe=Object.assign({},d.probe,o.probe);
  if(o.hmcfg)S.hmcfg=Object.assign({},d.hmcfg,o.hmcfg);
  if(o.set)S.set=Object.assign({},S.set,o.set);
  if(o.bits&&o.bits.length){S.bits=o.bits;S.bit=Math.min(Math.max(0,o.bit|0),o.bits.length-1);}
  if(V.mode!=='pcb')S.shapes.forEach(function(s){if(s.cut&&s.cut.bitIdx>=S.bits.length)s.cut.bitIdx=0;});
  if(o.pcb){pcbMerge(S.pcb,o.pcb);S.pcb.drill.dsMig=1;S.pcb.mig3=1;}
  if(typeof o.tpl==='string'){try{localStorage.setItem(MYKEY,o.tpl);}catch(e){}}
  settingsSync();
}
function settingsImportFile(f){
  if(!f)return;
  f.text().then(function(x){settingsApply(JSON.parse(x));toast('Ayarlar yüklendi.');}).catch(function(e){toast('Yedek yüklenemedi: '+(e.message||e));});
}
async function settingsReset(){
  var ok=await pcbAsk('Ayarları varsayılana döndür','Tüm ayarlar (uçlar, hızlar, makine, prob, PCB profili) varsayılana döner. Projen ve çizimlerin silinmez. Önce "Yedeği indir" ile yedek almanı öneririm.','Varsayılana dön');
  if(!ok)return;
  var d=defExtra();
  S.table=d.table;S.probe=d.probe;S.hmcfg=d.hmcfg;
  S.set=Object.assign({},S.set,{grid:10,snap:true,safeZ:5,spindle:true,rapid:1000,dims:true});
  S.bits=defaultBits();S.bit=0;
  if(V.mode!=='pcb')S.shapes.forEach(function(s){if(s.cut&&s.cut.bitIdx>=S.bits.length)s.cut.bitIdx=0;});
  S.pcb=pcbDefaults();S.pcb.drill.dsMig=1;S.pcb.mig3=1;
  settingsSync();toast('Ayarlar varsayılana döndü.');
}
function download(name,text,type){
  if(window.TalasApp&&window.TalasApp.saveFile){
    try{
      var rd=new FileReader();
      rd.onload=function(){var d=String(rd.result),i=d.indexOf(',');window.TalasApp.saveFile(name,d.slice(i+1),type||'text/plain');};
      rd.readAsDataURL(new Blob([text],{type:type||'text/plain'}));return;
    }catch(e){}
  }
  try{
    var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:type||'text/plain'}));a.download=name;
    document.body.appendChild(a);a.click();a.remove();toast('İndirme başlatıldı: '+name);
  }catch(e){toast('Bu çerçevede indirme kapalı. Kopyala düğmesini kullan.');}
}
function safeName(){return (S.name||'proje').replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-')||'proje';}
function importProjFile(f){
  if(!f)return;var rd=new FileReader();
  rd.onload=function(){
    try{var o=JSON.parse(rd.result);if(!o.work||!o.shapes)throw new Error('x');checkpoint();restore(rd.result);V.sel=[];fit();changed(true);toast('Proje açıldı.');}
    catch(err){toast('Geçerli bir Talaş proje dosyası değil.');}
  };rd.readAsText(f);
}
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-act]');if(!b||b.disabled)return;
  var a=b.dataset.act,arg=null,i=a.indexOf(':');if(i>0){arg=a.slice(i+1);a=a.slice(0,i);}
  if(/^(pcb|appmode|drawwiz|mn)/.test(a)&&pcbAction(a,arg))return;
  if(a==='nodeact'){nodeAct(arg);return;}
  switch(a){
    case 'undo':undo();break;
    case 'redo':redo();break;
    case 'newproj':
      if(S.shapes.length&&!b.dataset.sure){b.dataset.sure='1';b.textContent='Emin misin? Tekrar tıkla';setTimeout(function(){b.textContent='Yeni proje';delete b.dataset.sure;},2800);break;}
      checkpoint();var keep={bits:S.bits,bit:S.bit};S.shapes=[];S.name='Adsız proje';S.work={w:300,h:200,t:12};V.sel=[];$('#projName').value=S.name;fit();changed(true);
      b.textContent='Yeni proje';delete b.dataset.sure;hint('Boş proje. Soldan bir araç seç.');break;
    case 'fit':if(inPcb()){PV.fit=pcbFitMode()==='table'?'stock':'table';toast(PV.fit==='table'?'Tabla görünümü':'Kütük görünümü');pcbView(true);}else if(svw()==='3d')reset3d();else fit();break;
    case 'dims':S.set.dims=!S.set.dims;save();render();break;
    case 'simtoggle':V.pv=!V.pv;if(V.pv&&V.view==='path')V.view='mat';if(!V.pv)stopPlay();V.simN=null;$('#simRange').value=1000;renderPv();if(V.tab==='gcode')refreshGcodeTab();break;
    case 'view':
      if(arg==='3d'&&!ensure3d()){toast('3B görünüm için WebGL gerekiyor, bu tarayıcıda açılamadı.');break;}
      V.view=arg;V.simView=arg;renderPv();if(arg!=='3d'&&V.auto)fit();break;
    case 'wcenter':checkpoint();S.wpos.x=(S.table.w-S.work.w)/2;S.wpos.y=(S.table.h-S.work.h)/2;fit();if(inPcb())pcbView(false);changed(true);if(V.mode==='pcb')renderPanel();break;
    case 'wcorner':checkpoint();S.wpos.x=0;S.wpos.y=0;fit();if(inPcb())pcbView(false);changed(true);if(V.mode==='pcb')renderPanel();break;
    case 'bool':boolAction(arg);break;
    case 'zprobe':zProbe();break;
    case 'hmscan':if(V.mode==='pcb'&&PM)pcbHmStart();else probeMap();break;
    case 'hmshow':V.hmShow=V.hmShow===false;renderOvl();break;
    case 'hmclear':checkpoint();S.hm=null;S.set.useHm=false;changed(true);break;
    case 'hmexport':if(S.hm)download(safeName()+'.heightmap.json',JSON.stringify(S.hm),'application/json');break;
    case 'hmimport':$('#hmFile').click();break;
    case 'hmdemo':hmDemo();break;
    case 'events':evOpen();break;
    case 'print':prtOpen();break;
    case 'wheel':wheelOpen();break;
    case 'hl0':hardLimitOff();break;
    case 'calread':readSettings();break;
    case 'caltest':calTest();break;
    case 'calapply':calApply();break;
    case 'stwrite':stWrite();break;
    case 'kerftest':kerfTest();break;
    case 'kerfapply':
      if(V.kerfNew){checkpoint();bits().dia=+V.kerfNew.toFixed(3);V.cal.kmeas='';changed(true);toast('Bit çapı '+bits().dia+' mm olarak güncellendi.');}
      else toast('Önce ölçülen değeri gir.');break;
    case 'zin':if(inPcb())pcbZoom(1.3);else zoomAt(1.3);break;
    case 'zout':if(inPcb())pcbZoom(1/1.3);else zoomAt(1/1.3);break;
    case 'svgimport':$('#svgFile').click();break;
    case 'reliefimport':$('#reliefFile').click();break;
    case 'img2trace':img2trace(selShapes()[0]);break;
    case 'pick':if(e.shiftKey)toggleSel(arg);else V.sel=grpIds(arg);render();renderPanel();break;
    case 'group':groupSel();break;
    case 'ofs':offsetAction('off');break;
    case 'round':offsetAction('round');break;
    case 'ungroup':ungroupSel();break;
    case 'cut':checkpoint();selShapes().forEach(function(q){setCut(q,arg);});changed(true);break;
    case 'mode':checkpoint();selShapes().forEach(function(q){setCut(q,arg==='contour'?(isContour(q.cut.type)?q.cut.type:'outside'):arg);});changed(true);break;
    case 'half':checkpoint();selShapes().forEach(function(q){q.cut.depth=+(S.work.t/2).toFixed(3);});changed(true);break;
    case 'selall':V.sel=S.shapes.map(function(q){return q.id;});render();renderPanel();break;
    case 'page':setPage(arg);break;
    case 'layout':toggleLayout();break;
    case 'layoutset':setLayout(arg);break;
    case 'theme':themeApply(arg);renderPanel();break;
    case 'settings':toggleSettings();break;
    case 'startmode':try{localStorage.setItem('talas-start',arg);}catch(er){}renderPanel();break;
    case 'hints':try{localStorage.setItem('talas-hints',b.checked?'on':'off');}catch(er){}hintsApply();break;
    case 'grpreset':V.order={};grpOrderSave();renderPanel();toast('Menü sıraları varsayılana döndü.');break;
    case 'pickone':V.sel=[arg];render();renderPanel();break;
    case 'gotab':{var gi=arg.indexOf(':');if(gi>0)pcbGoTab(arg.slice(0,gi),arg.slice(gi+1));else{V.tab=arg;V.tabs[V.page]=arg;renderPanel();}break;}
    case 'speed':V.speed=+arg;renderPanel();break;
    case 'rewind':stopPlay();V.simN=1;var rr=$('#simRange');if(rr)rr.value=0;renderPv();break;
    case 'toend':stopPlay();V.simN=null;var r2=$('#simRange');if(r2)r2.value=1000;renderPv();break;
    case 'through':checkpoint();selShapes().forEach(function(s){s.cut.depth=through();});changed(true);break;
    case 'align':checkpoint();align(arg);changed(true);break;
    case 'dup':checkpoint();dup();changed(true);break;
    case 'dist':checkpoint();distribute(arg);changed(true);break;
    case 'mirror':checkpoint();mirrorSel(arg);changed(true);break;
    case 'matapply':{
      var mm=MATS.filter(function(x){return x.id===(S.set.mat||'mdf');})[0]||MATS[2],pr2=matParams(mm,bits(),S.set.flutes||2,S.set.maxFeed||1200);
      checkpoint();Object.assign(bits(),pr2);changed(true);toast('"'+mm.n+'" değerleri uygulandı. İlk denemeyi havada yap.');break;}
    case 'face':checkpoint();faceAction();changed(true);toast('Yüzey düzeltme eklendi. Şekil ayarlarında bit ve pas derinliğini kontrol et.');break;
    case 'faceoff':checkpoint();S.shapes=S.shapes.filter(function(q){return !q.face;});V.sel=V.sel.filter(function(id){return !!byId(id);});changed(true);break;
    case 'inlay':checkpoint();if(inlayAction())changed(true);break;
    case 'tpl':openTpl();break;
    case 'nest':checkpoint();if(nestAction())changed(true);break;
    case 'array':
      var pa=['arNx','arNy','arGx','arGy'].map(function(i){return parseFloat(($('#'+i)||{}).value);});
      if(!(pa[0]>=1)||!(pa[1]>=1)||pa[0]*pa[1]>400){toast('Geçersiz dizi değeri.');break;}
      checkpoint();arrayCopy(Math.round(pa[0]),Math.round(pa[1]),pa[2]||0,pa[3]||0);changed(true);break;
    case 'del':checkpoint();del();changed(true);break;
    case 'rot90':checkpoint();rotSel90();changed(true);break;
    case 'bit':S.bit=+arg;changed(true);break;
    case 'bitnew':checkpoint();var nb=JSON.parse(JSON.stringify(bits()));nb.name+=' kopya';S.bits.push(nb);S.bit=S.bits.length-1;changed(true);break;
    case 'bitdel':if(S.bits.length>1){checkpoint();S.bits.splice(S.bit,1);S.bit=0;changed(true);}break;
    case 'pv':V.pv=!V.pv;if(!V.pv)stopPlay();V.simN=null;$('#simRange').value=1000;renderPv();if(V.tab==='gcode')refreshGcodeTab();break;
    case 'play':if(V.play)stopPlay();else startPlay();break;
    case 'copy':copyText(ensureGen().gcode,'G-code kopyalandı ('+ensureGen().lines.length+' satır).');break;
    case 'dl':download(safeName()+'.nc',ensureGen().gcode);break;
    case 'appbridge':appBridge();break;
    case 'appupdate':window.TalasApp.checkUpdate();break;
    case 'exportproj':download(safeName()+'.talas.json',snapshot(),'application/json');break;
    case 'copyproj':copyText(snapshot(),'Proje metni kopyalandı.');break;
    case 'importproj':$('#projFile').click();break;
    case 'mlogcopy':mlogCopy();break;
    case 'setexport':settingsExport();break;
    case 'setimport':$('#setFile').click();break;
    case 'setreset':settingsReset();break;
    default:machAction(a,arg);
  }
});

/* ---------- Klavye ---------- */
document.addEventListener('keydown',function(e){
  var tg=e.target&&e.target.tagName;
  if(tg==='INPUT'||tg==='TEXTAREA'||tg==='SELECT')return;
  var k=e.key,ctrl=e.ctrlKey||e.metaKey;
  if(kbHandle(e))return;
  if(k===' '){V.space=true;e.preventDefault();return;}
  if(ctrl&&k.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}
  if(ctrl&&k.toLowerCase()==='y'){e.preventDefault();redo();return;}
  if(ctrl&&k.toLowerCase()==='s'){e.preventDefault();download(safeName()+'.talas.json',snapshot(),'application/json');toast('Proje dosyası indirildi (.talas.json).');return;}
  if(ctrl&&k.toLowerCase()==='o'){e.preventDefault();var pf=$('#projFile');if(pf)pf.click();return;}
  if(V.page!=='draw'&&k!=='Escape'&&!(ctrl&&k.toLowerCase()==='a'))return;
  if(V.mode==='pcb')return;
  if(ctrl&&k.toLowerCase()==='g'&&V.page==='draw'){e.preventDefault();if(e.shiftKey)ungroupSel();else groupSel();return;}
  if(ctrl&&k.toLowerCase()==='d'){e.preventDefault();if(V.sel.length){checkpoint();dup();changed(true);}return;}
  if(ctrl&&k.toLowerCase()==='a'){e.preventDefault();V.sel=S.shapes.map(function(s){return s.id;});render();renderPanel();return;}
  if(k==='Delete'||k==='Backspace'){if(V.sel.length){e.preventDefault();checkpoint();del();changed(true);}return;}
  if(k==='Escape'){V.sel=[];V.meas=null;render();renderPanel();return;}
  if(k.indexOf('Arrow')===0&&V.sel.length){
    e.preventDefault();var st=e.shiftKey?(S.set.grid||5):1;
    var dx=k==='ArrowLeft'?-st:k==='ArrowRight'?st:0,dy=k==='ArrowDown'?-st:k==='ArrowUp'?st:0;
    checkpoint();selShapes().forEach(function(s){s.x+=dx;s.y+=dy;});changed(true);return;
  }
  var map={v:'select',r:'rect',e:'ellipse',p:'poly',l:'line',h:'hand',m:'measure',t:'text',x:'trim',n:'node'};
  if(!ctrl&&map[k.toLowerCase()])setTool(map[k.toLowerCase()]);
});
document.addEventListener('keyup',function(e){
  if(V.page==='mach'&&!PW.dlg){var tg=e.target&&e.target.tagName;if(tg!=='INPUT'&&tg!=='TEXTAREA'&&tg!=='SELECT'){var ks=kbStr(e),m=kbMap();if(ks&&Object.keys(m).some(function(i){return m[i]===ks;}))e.preventDefault();}}
  if(e.key===' ')V.space=false;
});


/* ---------- Başlangıç ---------- */
var loaded=load();
if(loaded)hint('Son projen yüklendi.');
$('#projName').value=S.name;
render();renderPanel();setTool('select');renderPages();
if(typeof ResizeObserver!=='undefined'){
  new ResizeObserver(function(){if(V.auto)fit();else render();resize3d();}).observe($('#stage'));
}else{window.addEventListener('resize',function(){if(inPcb())pcbView(true);else if(V.auto)fit();});}

/* ---------- Ekran düzeni (yatay / 15.6" dikey ekran) ---------- */
function isPortraitLayout(){
  var app=document.getElementById('app'),dl=app&&app.dataset.layout;
  if(dl==='portrait')return true;
  if(dl==='landscape')return false;
  return window.innerHeight>window.innerWidth||window.innerWidth<=700;
}
function applyLayout(mode,refit){
  var app=document.getElementById('app');if(!app)return;
  if(mode==='portrait'||mode==='landscape')app.dataset.layout=mode;
  else delete app.dataset.layout;
  var p=isPortraitLayout(),bl=document.getElementById('bLayout');
  if(bl){
    bl.setAttribute('aria-pressed',String(p));
    bl.textContent=p?'▭ Yatay':'▯ Dikey';
    bl.title=p?'Yatay ekran düzenine geç':'Dikey (15.6" portre) ekran düzenine geç';
  }
  if(refit)requestAnimationFrame(function(){if(inPcb())pcbView(true);else if(V.auto)fit();resize3d();render();renderPv();});
}
function toggleLayout(){
  var next=isPortraitLayout()?'landscape':'portrait';
  try{localStorage.setItem('talas-layout',next);}catch(e){}
  applyLayout(next,true);
  toast(next==='portrait'?'Dikey ekran düzeni açıldı (ayırıcıyı sürükleyerek oranları ayarla).':'Yatay ekran düzeni açıldı.');
}
(function(){
  var saved=null;try{saved=localStorage.getItem('talas-layout');}catch(e){}
  applyLayout(saved,false);
  window.addEventListener('resize',function(){applyLayout(document.getElementById('app').dataset.layout||null,false);});
})();

/* ---------- Panel boyutlandırma (ayırıcı çubuk) ---------- */
(function(){
  var app=document.querySelector('.app'),pn=document.querySelector('aside.panel');if(!app||!pn)return;
  var vs=document.createElement('div'),hs=document.createElement('div'),ft=null;
  vs.className='vsplit';vs.title='Sürükle: paneli genişlet / daralt. Çift tıkla: varsayılan';
  hs.className='hsplit';hs.title='Sürükle: paneli yükselt / alçalt. Çift tıkla: varsayılan';
  pn.insertBefore(hs,pn.firstChild);pn.insertBefore(vs,pn.firstChild);
  function ls(k,v){try{if(v==null)return localStorage.getItem(k);if(v===false)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch(e){}return null;}
  var w0=+ls('talas-panelw'),h0=+ls('talas-panelh');
  if(w0>=240)app.style.setProperty('--panelw',w0+'px');
  if(h0>=140)app.style.setProperty('--panelh',h0+'px');
  var s0=+ls('talas-stageh');if(s0>=160)app.style.setProperty('--stageh',s0+'px');
  function narrow(){return window.innerWidth<=700;}
  function fire(){clearTimeout(ft);ft=setTimeout(function(){window.dispatchEvent(new Event('resize'));},40);}
  function setup(el,vert){
    var on=false;
    el.addEventListener('pointerdown',function(e){on=true;el.classList.add('on');el.setPointerCapture(e.pointerId);e.preventDefault();});
    el.addEventListener('pointermove',function(e){
      if(!on)return;var r=app.getBoundingClientRect(),cs=getComputedStyle(app);
      if(vert){
        var pr=parseFloat(cs.paddingRight)||0,w=Math.round(Math.max(260,Math.min(Math.min(900,r.width*0.7),r.right-pr-e.clientX)));
        app.style.setProperty('--panelw',w+'px');ls('talas-panelw',w);
      }else if(narrow()&&app.dataset.layout!=='portrait'){
        var st=document.getElementById('stage').getBoundingClientRect(),sh=Math.round(Math.max(160,Math.min(window.innerHeight*0.85,e.clientY-st.top)));
        app.style.setProperty('--stageh',sh+'px');ls('talas-stageh',sh);
      }else{
        var pb=parseFloat(cs.paddingBottom)||0,h=Math.round(Math.max(180,Math.min(r.height*0.8,r.bottom-pb-e.clientY)));
        app.style.setProperty('--panelh',h+'px');ls('talas-panelh',h);
      }
      fire();
    });
    function end(e){if(!on)return;on=false;el.classList.remove('on');try{el.releasePointerCapture(e.pointerId);}catch(_){}fire();}
    el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
    el.addEventListener('dblclick',function(){
      if(vert){app.style.removeProperty('--panelw');ls('talas-panelw',false);}
      else{app.style.removeProperty('--panelh');ls('talas-panelh',false);app.style.removeProperty('--stageh');ls('talas-stageh',false);}
      fire();
    });
  }
  setup(vs,true);setup(hs,false);
})();

(function(){
  try{var th=localStorage.getItem('talas-theme');if(th)document.documentElement.dataset.theme=th;}catch(e){}
  var bar=$('#menubar');if(!bar)return;var openB=null;
  function close(){if(openB){openB.setAttribute('aria-expanded','false');openB.nextElementSibling.hidden=true;openB=null;}}
  function open(b){close();b.setAttribute('aria-expanded','true');b.nextElementSibling.hidden=false;openB=b;}
  bar.addEventListener('click',function(e){var b=e.target.closest('.mb[aria-haspopup]');if(b){if(openB===b)close();else open(b);return;}if(e.target.closest('.mi')||e.target.closest('.mb-set'))close();});
  bar.addEventListener('mouseover',function(e){var b=e.target.closest('.mb[aria-haspopup]');if(b&&openB&&b!==openB)open(b);});
  document.addEventListener('click',function(e){if(!e.target.closest('#menubar'))close();});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')close();});
  mChip();
  ['projFile','setFile'].forEach(function(id){var el=$('#'+id);if(!el)return;el.addEventListener('change',function(){var f=el.files&&el.files[0];if(f){if(id==='projFile')importProjFile(f);else settingsImportFile(f);}el.value='';});});
})();
fit();
(function(){var sm=startMode(),lm='draw';try{lm=localStorage.getItem('talas-lastmode')||'draw';}catch(e){}var want=sm==='last'?lm:sm;if(want==='pcb')setMode('pcb');})();
bridgeInit();
if(window.TalasApp&&window.TalasApp.connect)$('[data-act="appbridge"]').hidden=false;
if(window.TalasApp&&window.TalasApp.checkUpdate)$('[data-act="appupdate"]').hidden=false;
window.TalasDebug={get PM(){return PM;},pcbLayout:pcbLayout,runLines:runLines,PW:PW,S:S,V:V,CNC:CNC,M:M,T3:T3,render:render,renderPv:renderPv,renderPanel:renderPanel,fit:fit,setPage:setPage,computeTrim:computeTrim,pcbStages:pcbStages,pcbSt:function(){return {PM:PM};},setMode:setMode,grblCheck:grblCheck,Mset:function(o){M.set=o;}};
