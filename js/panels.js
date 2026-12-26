'use strict';

/* ---------- İşleme sayfası ---------- */
function isContour(t){return t==='outside'||t==='inside'||t==='online';}
function modeLabel(c){return {outside:'Çevreyi kes, şeklin dışından',inside:'Çevreyi kes, şeklin içinden',online:'Çevreyi kes, çizgi üzerinden',pocket:'İçini boşalt (cep)',vcarve:'V-gravür (eğimli oyma)',relief:'Resim kabartma / gravür',iso:'PCB izolasyon (V-uç)',drill:'Delik aç',none:'Kesilmeyecek'}[c.type];}
function setCut(s,arg){
  var was=s.cut.type;s.cut.type=arg;
  if(arg==='online'&&was!=='online')s.cut.depth=Math.min(2,S.work.t);
  if((arg==='outside'||arg==='inside')&&(was==='online'||was==='pocket'))s.cut.depth=through();
  if(arg==='pocket'&&was!=='pocket')s.cut.depth=Math.min(3,S.work.t);
  if(arg==='vcarve'&&was!=='vcarve')s.cut.depth=Math.min(2,S.work.t);
  if(arg==='relief'&&was!=='relief'){s.cut.depth=Math.min(1.5,S.work.t);s.cut.spacing=s.cut.spacing||0.3;if(s.cut.invert==null)s.cut.invert=true;s.cut.gamma=s.cut.gamma||1;s.cut.dir=s.cut.dir||'x';}
  if(arg==='iso'&&was!=='iso'){s.cut.depth=0.1;s.cut.isoN=s.cut.isoN||2;s.cut.isoOv=s.cut.isoOv==null?30:s.cut.isoOv;s.cut.isoM=s.cut.isoM||0;}
  if(arg==='drill'&&was!=='drill')s.cut.depth=through();
  if(arg==='outside'&&was!=='outside')s.cut.tabs=true;
  if(arg==='inside'&&was!=='inside')s.cut.tabs=false;
}
function shapeList(emptyMsg,title){
  var h='<div><h3>'+(title||'Şekiller')+' ('+S.shapes.length+')</h3>';
  if(!S.shapes.length)return h+'<div class="empty">'+emptyMsg+'</div></div>';
  h+='<div class="list">';
  S.shapes.forEach(function(s){
    h+='<button class="row" data-act="pick:'+s.id+'" aria-pressed="'+(V.sel.indexOf(s.id)>=0)+'"><span class="nm">'+esc(s.name)+'</span><span class="chip">'+CUTLBL[s.cut.type]+' '+D(s.cut.depth)+'</span></button>';
  });
  return h+'</div></div>';
}
function cutSection(sel){
  var s=sel[0],c=s.cut,u=ul(),b=bits(),h='';
  if(sel.length>1)h+='<div class="note keep">'+sel.length+' şekil seçili. Ayarlar hepsine uygulanır.</div>';
  h+='<div class="cutcard"><h3 style="margin:0">Ne yapılacak?</h3><div class="seg two">'+
    '<button data-act="mode:contour" aria-pressed="'+isContour(c.type)+'">Sadece çevreyi kes</button>'+
    '<button data-act="mode:pocket" aria-pressed="'+(c.type==='pocket')+'">İçini boşalt</button>'+
    (sel[0]&&sel[0].img?'<button data-act="mode:relief" aria-pressed="'+(c.type==='relief')+'">Resim kabartma</button>':'')+
    '<button data-act="mode:vcarve" aria-pressed="'+(c.type==='vcarve')+'">V-gravür</button>'+
    '<button data-act="mode:drill" aria-pressed="'+(c.type==='drill')+'">Delik aç</button>'+
    '<button data-act="mode:none" aria-pressed="'+(c.type==='none')+'">Kesme</button></div>';
  if(isContour(c.type)){
    h+='<h3 style="margin:4px 0 0">Bit nereden geçsin?</h3><div class="seg">'+
      '<button data-act="cut:outside" aria-pressed="'+(c.type==='outside')+'">Dışından</button>'+
      '<button data-act="cut:inside" aria-pressed="'+(c.type==='inside')+'">İçinden</button>'+
      '<button data-act="cut:online" aria-pressed="'+(c.type==='online')+'">Çizgi üstü</button></div>';
  }
  var tip={outside:'Bit şeklin dışından geçer. Şekil parça olarak kalır, etrafı kesilir.',inside:'Bit şeklin içinden geçer. Şekil delik veya boşluk olur.',online:'Bit çizginin tam üstünden geçer (gravür, oluk). Açık çizgiler için de bu kullanılır.',pocket:'Şeklin içi tamamen oyulur, çevresi kesilmez.',drill:'Bit şeklin merkezine dalıp çıkar.',none:'Bu şekil işlenmez, sadece referanstır.'}[c.type];
  h+='<div class="note">'+tip+'</div></div>';
  if(c.type!=='none'&&S.bits.length>1){
    h+='<div class="cutcard"><h3 style="margin:0">Bit</h3><label class="f"><span>Bu şekil için bit</span><select data-s="cut" data-p="bitIdx" data-t="sel"><option value=""'+(c.bitIdx==null?' selected':'')+'>Aktif bit ('+esc(b.name)+')</option>'+
      S.bits.map(function(x,i){return '<option value="'+i+'"'+(c.bitIdx===i?' selected':'')+'>'+esc(x.name)+'</option>';}).join('')+'</select></label>'+
      '<div class="note">Farklı bit seçilen şekiller sona bırakılır. Geçişte G-code M0 ile durur: bit değiştir, Z\'yi yeniden sıfırla (Z-probe), Devam et.</div></div>';
  }
  if(c.type!=='none'){
    var passes=Math.max(1,Math.ceil(c.depth/b.stepdown-1e-9));
    h+='<div class="cutcard"><h3 style="margin:0">Derinlik</h3><div class="grid2">'+fld('Kaç '+u+' inecek','cut','depth',D(c.depth),{unit:u})+
      '<div class="f"><span>Kısayol</span><div class="actions"><button class="btn sm" data-act="through">Tam kalınlık</button><button class="btn sm" data-act="half">Yarısı</button></div></div></div>'+
      '<div class="note">Malzeme kalınlığı '+D(S.work.t)+' '+u+'. Bit pas başına en fazla '+D(b.stepdown)+' '+u+' iner, bu derinlik için '+passes+' pas yapılır.</div>';
    if(c.type==='relief'){
      h+='<div class="grid2">'+fld('Satır aralığı','cut','spacing',D(c.spacing||0.3),{unit:u})+fld('Kontrast (gama)','cut','gamma',c.gamma||1,{step:0.1})+
        '<label class="f"><span>Tarama yönü</span><select data-s="cut" data-p="dir" data-t="sel">'+opt('x',c.dir||'x','Yatay (X)')+opt('y',c.dir||'x','Dikey (Y)')+'</select></label>'+
        '<div class="f"><span>&nbsp;</span>'+chk('Koyu = derin','cut','invert',c.invert!==false)+'</div></div>'+
        '<div class="note">Gri tonlar derinliğe çevrilir: en koyu nokta tam derinliğe iner, beyaz yüzeyde kalır. V-bit veya küre uçlu bit kullan. Satır aralığı bit ucundan küçük olmalı (V-bit için 0,1–0,3 mm). Aralık küçüldükçe satır sayısı ve süre artar.'+(b.type==='v'?' V-bit ile derinlik çizgi kalınlığını da belirler.':'')+'</div>';
    }
    if(c.type==='iso'){
      h+='<div class="grid2">'+fld('Paso sayısı','cut','isoN',c.isoN||2,{step:1,min:1})+fld('Pas bindirme','cut','isoOv',c.isoOv==null?30:c.isoOv,{unit:'%'})+fld('Ek kayma','cut','isoM',D(c.isoM||0),{unit:u})+'</div>';
      if(b.type!=='v')h+='<div class="warn">PCB izolasyon için aktif bit V-bit olmalı (Bit sekmesinde bit tipi "V-bit").</div>';
      else{
        var ip=CNC.isoParams(b,c);
        h+='<div class="note"><b>V-uç hesabı:</b> kesim genişliği = uç çapı + 2 × derinlik × tan(açı/2) = '+D(b.tip||0)+' + 2 × '+D(c.depth)+' × tan('+(b.angle||60)/2+'°) = <b>'+D(ip.W).toFixed(3)+' '+u+'</b>.<br>'+
          'İlk yol bakır kenarından <b>'+D(ip.o0).toFixed(3)+' '+u+'</b> kayık gider (genişliğin yarısı'+(c.isoM?' + ek kayma':'')+'). Paso aralığı '+D(ip.step).toFixed(3)+' '+u+', son yol '+D(ip.last).toFixed(3)+' '+u+'. Temizlenen bant bakırdan '+D(ip.last+ip.W/2).toFixed(3)+' '+u+' dışarıya uzanır.<br>'+
          'Derinliği artırırsan kesim genişler ve kayma otomatik büyür. Bakır aralığı bu bandın iki katından dar olan yerler birleşir.</div>';
      }
    }
    if(c.depth>S.work.t+1)h+='<div class="warn">Derinlik malzeme kalınlığından fazla, altlığı keser.</div>';
    if(isContour(c.type)){
      h+='<div>'+chk('Tutucu köprü (tab) bırak','cut','tabs',c.tabs)+'</div>';
      if(c.tabs)h+='<div class="grid2">'+fld('Adet','cut','tabN',c.tabN,{step:1,min:1})+fld('Genişlik','cut','tabW',D(c.tabW),{unit:u})+fld('Yükseklik','cut','tabH',D(c.tabH),{unit:u})+'</div>';
    }
    h+='</div>';
  }
  return h;
}
function genSection(){
  var s=S.set,u=ul();
  return '<div><h3>Genel işleme ayarları</h3><div class="grid2">'+fld('Güvenli Z','set','safeZ',D(s.safeZ),{unit:u})+fld('Hızlı hareket','set','rapid',D(s.rapid),{unit:u+'/dk'})+'</div>'+
    '<div style="margin-top:8px">'+chk('İş mili M3 / M5 komutlarını ekle','set','spindle',s.spindle)+chk('Yayları G2/G3 olarak yaz (satır sayısını düşürür)','set','arcs',s.arcs!==false)+'</div>'+
    '<div class="note" style="margin-top:6px">Güvenli Z, bitin parçalar arasında gezerken ve harita sonrasında çıktığı yüksekliktir. Hızlı hareket sadece süre tahmini içindir, GRBL kendi $110-$112 ayarlarını kullanır.</div></div>';
}

/* ---------- Simülasyon sayfası ---------- */
function panelSim(){
  var gen=ensureGen(),st=gen.stats,u=ul(),h='';
  h+='<div class="simctl"><button class="btn primary big" data-act="play">'+(V.play?'Duraklat':'Oynat')+'</button><button class="btn" data-act="rewind">Başa sar</button><button class="btn" data-act="toend">Sona git</button></div>';
  h+='<div><h3>Oynatma hızı</h3><div class="seg five">';
  [1,2,5,10,25].forEach(function(k){h+='<button data-act="speed:'+k+'" aria-pressed="'+(V.speed===k)+'">'+k+'×</button>';});
  h+='</div></div>';
  h+='<div class="stats"><div class="stat"><b>'+fmtTime(st.timeMin)+'</b><small>tahmini süre</small></div><div class="stat"><b>'+D(st.cutLen).toFixed(0)+' '+u+'</b><small>kesme yolu</small></div><div class="stat"><b id="simPct">%100</b><small>ilerleme</small></div></div>';
  if(gen.warnings.length)h+='<div class="warn"><ul>'+gen.warnings.map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul></div>';
  h+='<div><h3>Şu anki G-code satırı</h3><div class="simlines" id="simLines"></div><div class="note" id="simPos" style="margin-top:6px"></div></div>';
  h+='<div class="note">Soldaki çubuktan görünümü Yol, Malzeme veya 3B olarak değiştir. 3B görünümde sürükleyerek döndür, tekerlekle yakınlaştır, Shift ile kaydır.</div>';
  return h;
}
function updateSimPanel(N){
  if(V.page!=='sim'||V.tab!=='sim')return;
  var gen=V.gen,pl=$('#simLines');if(!gen||!pl)return;
  var m=gen.moves,i=Math.min(Math.max(1,N),m.length)-1,li=m[i].l,pc=$('#simPct'),ps=$('#simPos');
  if(pc)pc.textContent='%'+Math.round(N/Math.max(1,m.length)*100);
  if(ps)ps.textContent='X '+D(m[i].x).toFixed(2)+'  Y '+D(m[i].y).toFixed(2)+'  Z '+D(m[i].z).toFixed(2)+' '+ul();
  if(li<0){pl.innerHTML='<span>başlangıç</span>';return;}
  var a=Math.max(0,li-3),b=Math.min(gen.lines.length-1,li+4),out='';
  for(var k=a;k<=b;k++)out+='<span'+(k===li?' class="cur"':'')+'>'+(k+1)+'  '+esc(gen.lines[k])+'</span>';
  pl.innerHTML=out;
}

/* ---------- Makine sayfası ---------- */
function boundsReport(gen){
  var T=S.table,P=S.wpos,mv=gen.moves;if(!mv||!mv.length)return '';
  var mnx=1e18,mxx=-1e18,mny=1e18,mxy=-1e18,mnz=1e18,u=ul();
  mv.forEach(function(m){if(m.x<mnx)mnx=m.x;if(m.x>mxx)mxx=m.x;if(m.y<mny)mny=m.y;if(m.y>mxy)mxy=m.y;if(m.z<mnz)mnz=m.z;});
  var out=[],e=0.01;
  if(mnx+P.x<-e)out.push('sol '+D(-(mnx+P.x)).toFixed(1));
  if(mxx+P.x>T.w+e)out.push('sağ '+D(mxx+P.x-T.w).toFixed(1));
  if(mny+P.y<-e)out.push('ön '+D(-(mny+P.y)).toFixed(1));
  if(mxy+P.y>T.h+e)out.push('arka '+D(mxy+P.y-T.h).toFixed(1));
  var msg='';
  if(out.length)msg='Takım yolu tabla sınırını aşıyor ('+out.join(', ')+' '+u+'). Malzeme konumunu 3. sekmede (Çalışma alanı) düzelt.';
  var wt=gen.thick!=null?gen.thick:S.work.t;
  if(mnz<-(wt+0.5))msg+=(msg?' ':'')+'Z '+D(mnz).toFixed(2)+' '+u+' değerine iniyor, malzeme kalınlığından ('+D(wt)+' '+u+') fazla, altlığa girer.';
  return msg;
}
function resumeLines(lines,idx){
  var x=0,y=0,z=S.set.safeZ,f=null,rpm=null,sp=false,i,m,b=bits();
  for(i=0;i<idx;i++){
    var l=lines[i].replace(/\(.*?\)/g,'').replace(/;.*$/,'').trim();
    if(/^M3\b/.test(l)){sp=true;m=/S(\d+)/.exec(l);if(m)rpm=+m[1];}
    if(/^M5\b/.test(l))sp=false;
    if((m=/X(-?[\d.]+)/.exec(l)))x=+m[1];
    if((m=/Y(-?[\d.]+)/.exec(l)))y=+m[1];
    if((m=/Z(-?[\d.]+)/.exec(l)))z=+m[1];
    if((m=/F(\d+(?:\.\d+)?)/.exec(l)))f=+m[1];
  }
  var out=['G21','G90','G17','G94'];
  if(S.set.spindle&&(sp||rpm!==null)){out.push('M3 S'+(rpm!==null?rpm:Math.round(b.rpm)));out.push('G4 P2');}
  out.push('G0 Z'+(+(+S.set.safeZ).toFixed(3)));
  out.push('G0 X'+(+x.toFixed(3))+' Y'+(+y.toFixed(3)));
  if(z<0)out.push('G1 Z'+(+z.toFixed(3))+' F'+Math.round(b.plunge));
  if(f)out.push('G1 F'+Math.round(f));
  return out.concat(lines.slice(idx));
}
function jobSummary(){
  var g=curGen(),st=g.stats,br=boundsReport(g);
  return '<div><h3>Gönderilecek iş</h3><div class="stats"><div class="stat"><b>'+fmtTime(st.timeMin)+'</b><small>tahmini süre</small></div><div class="stat"><b>'+st.lineCount+'</b><small>satır</small></div><div class="stat"><b>'+(S.set.useHm&&S.hm?'açık':'kapalı')+'</b><small>yükseklik haritası</small></div></div>'+
    (g.warnings.length||br?'<div class="warn" style="margin-top:8px"><ul>'+g.warnings.concat(br?[br]:[]).map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul></div>':'')+
    '<div class="note" style="margin-top:6px">İşi değiştirmek için 1. veya 2. sayfaya dön. PCB modunda 1. sayfa PCB ayarlarıdır.</div></div>'+srcSection();
}
function moveJobTip(){
  var c=$('#jobtip');if(!c)return;
  var cg=curGen();
  if(!(M.jobRun&&M.running&&cg&&M.src)){c.style.display='none';return;}
  var li=M.src[Math.max(0,Math.min(M.src.length-1,M.idx-1))],mv=cg.moves,lo=0,hi=mv.length-1;
  while(lo<hi){var mid=(lo+hi)>>1;if(mv[mid].l>=li)hi=mid;else lo=mid+1;}
  var q=mv[lo];c.setAttribute('cx',q.x);c.setAttribute('cy',q.y);c.style.display='';
}


/* ---------- Panel ---------- */
function fld(label,scope,key,val,o){
  o=o||{};
  var unit=o.unit===undefined?'':o.unit;
  return '<label class="f'+(o.full?' full':'')+'"><span>'+label+(unit?'<em>'+unit+'</em>':'')+'</span><input type="'+(o.type||'number')+'" step="'+(o.step||'any')+'" data-s="'+scope+'" data-p="'+key+'" data-t="'+(o.t||'num')+'" value="'+esc(val)+'"'+(o.min!=null?' min="'+o.min+'"':'')+'></label>';
}
function chk(label,scope,key,val){
  return '<label class="chk"><input type="checkbox" data-s="'+scope+'" data-p="'+key+'" data-t="chk"'+(val?' checked':'')+'>'+label+'</label>';
}
function panelShape(){
  var sel=selShapes(),h='',u=ul();
  if(!sel.length){
    h+=shapeList('Henüz şekil yok. Soldan bir araç seçip çalışma alanında sürükle ya da SVG içe aktar.');
    if(S.shapes.length)h+='<div class="actions"><button class="btn sm" data-act="selall">Hepsini seç</button></div>'+
      '<div class="note">Bir şeklin ayarlarını açmak için çalışma alanında şekle dokun ya da listeden seç. Gruplanmış şekillerden birine dokunursan grubun tamamı seçilir ve ayarlar hepsine uygulanır. Shift ile birden fazla şekil seçebilirsin.</div>';
    return h;
  }
  var s=sel[0],one=sel.length===1,grp=sameGroup(sel);
  if(grp){
    h+='<div><h3>Seçili grup</h3><div class="note"><b>'+sel.length+' şekilli grup.</b> Kesim ayarları, çoğaltma, hizalama ve silme tüm gruba uygulanır. Tek bir şeklin ayarını değiştirmek için aşağıdan onu seç.</div><div class="list">'+
      sel.map(function(q){return '<button class="row" data-act="pickone:'+q.id+'"><span class="nm">'+esc(q.name)+'</span><span class="chip">'+CUTLBL[q.cut.type]+' '+D(q.cut.depth)+'</span></button>';}).join('')+'</div></div>';
  }else if(one&&s.grp){
    h+='<div><h3>Grup üyesi</h3><div class="note">Bu şekil bir grubun parçası. Ayarlar yalnızca bunu etkiler.</div><div class="actions" style="margin-top:6px"><button class="btn sm" data-act="pick:'+s.id+'">Tüm grubu seç</button></div></div>';
  }
  if(one&&V.tool==='node')h+='<div><h3>Eğri düğümleri</h3><div class="actions"><button class="btn sm" data-act="nodeact:smooth">Seçili düğümü yumuşat</button><button class="btn sm" data-act="nodeact:corner">Köşeli yap</button></div><div class="actions" style="margin-top:6px"><button class="btn sm" data-act="nodeact:all">Tümünü yumuşat</button><button class="btn sm" data-act="nodeact:none">Tümünü köşeli yap</button></div><div class="note" style="margin-top:6px">Önce bir düğüme tıkla. Çift tık da yumuşat/köşeli arasında geçiş yapar. Eğriler kesimde otomatik çokgene çevrilir.</div></div>';
  /* Kesim ayarları şekil sekmesinin başında: dokununca doğrudan görünür, grupta hepsine uygulanır */
  h+=cutSection(sel);
  if(one&&s.type==='text')h+=textSection(s);
  if(one)h+=traceSection(s)+reliefOutlineSection(s);
  if(one){
    h+='<div><h3>Geometri</h3><div class="grid2">'+
      fld('Ad','sh','name',s.name,{type:'text',t:'txt',full:true})+
      fld('X','sh','x',D(s.x),{unit:u})+fld('Y','sh','y',D(s.y),{unit:u})+
      fld('Genişlik','sh','w',D(s.w),{unit:u})+fld('Yükseklik','sh','h',D(s.h),{unit:u})+
      fld('Açı','sh','rot',+(s.rot||0).toFixed(2),{unit:'°'})+
      (s.type==='poly'?fld('Kenar','sh','sides',s.sides||6,{step:1,min:3}):'<span></span>')+
      '</div><div style="margin-top:8px">'+chk('En-boy oranını kilitle','v','lock',V.lock)+'</div></div>';
  }else if(!grp){
    h+='<div class="note keep">'+sel.length+' şekil seçili. Kesim ayarları hepsine uygulanır.</div>';
  }
  if(!one)h+=groupSection(sel);
  h+='<div><h3>Hizala (malzemeye göre)</h3><div class="actions">';
  [['l','Sol'],['cx','Orta X'],['r','Sağ'],['b','Alt'],['cy','Orta Y'],['t','Üst']].forEach(function(a){h+='<button class="btn sm" data-act="align:'+a[0]+'">'+a[1]+'</button>';});
  h+='<button class="btn sm" data-act="dist:x">Eşit aralık X</button><button class="btn sm" data-act="dist:y">Eşit aralık Y</button><button class="btn sm" data-act="mirror:x">Ayna ↔</button><button class="btn sm" data-act="mirror:y">Ayna ↕</button></div><div class="grid2" style="margin-top:8px"><label class="f"><span>Dizi: sütun</span><input id="arNx" type="number" min="1" max="50" value="3"></label><label class="f"><span>satır</span><input id="arNy" type="number" min="1" max="50" value="2"></label><label class="f"><span>X boşluk <em>mm</em></span><input id="arGx" type="number" value="5"></label><label class="f"><span>Y boşluk <em>mm</em></span><input id="arGy" type="number" value="5"></label></div><div class="actions" style="margin-top:6px"><button class="btn sm" data-act="array">Diziyi oluştur</button>';
  h+='</div></div>';
  if(!one)h+=boolSection(sel)+nestSection();
  h+=offsetSection()+inlaySection();
  h+='<div class="actions"><button class="btn" data-act="dup">Çoğalt</button><button class="btn" data-act="rot90">90° döndür</button><button class="btn danger" data-act="del">Sil</button></div>';
  h+=shapeList('');
  return h;
}

function faceSection(){
  var has=S.shapes.some(function(q){return q.face;}),b=bits();
  return '<div><h3>Yüzey düzeltme (facing)</h3><div class="grid2">'+fld('Alınacak kalınlık','set','faceDepth',D(S.set.faceDepth||0.5),{unit:ul()})+'<div></div></div>'+
    '<div class="actions" style="margin-top:6px"><button class="btn sm" data-act="face">'+(has?'Yüzey düzeltmeyi yenile':'Yüzey düzeltme ekle')+'</button>'+(has?'<button class="btn sm danger" data-act="faceoff">Kaldır</button>':'')+'</div>'+
    '<div class="note" style="margin-top:6px">Malzemenin tüm üst yüzünü, bit yarıçapı kadar taşarak tek cep gibi işler ve diğer işlerden önce çalıştırır. Geniş bir bit (6 mm ve üstü) seç. Aktif bit: Ø'+D(b.dia)+' '+ul()+'. Derinlik her pasoda "pas derinliği" kadar iner.</div></div>';
}
function faceAction(){
  var b=bits(),r=b.dia/2,W=S.work.w,H=S.work.h,d=Math.max(0.05,S.set.faceDepth||0.5);
  S.shapes=S.shapes.filter(function(q){return !q.face;});
  var shp=newShape('rect',-r,-r,W+2*r,H+2*r,{name:'Yüzey düzeltme',face:true});
  shp.cut={type:'pocket',depth:d,tabs:false,tabN:4,tabW:3,tabH:1};
  S.shapes.push(shp);V.sel=[shp.id];
}
function bitPickPart(){
  var u=ul(),h='<div><h3>Varsayılan bit</h3><div class="list" style="max-height:150px">';
  S.bits.forEach(function(x,i){h+='<button class="row" data-act="bit:'+i+'" aria-pressed="'+(i===S.bit)+'"><span class="nm">'+esc(x.name)+'</span><span class="chip">'+D(x.dia)+' '+u+'</span></button>';});
  return h+'</div><div class="note" style="margin-top:6px">Şekil bazında farklı bit, şekle dokununca açılan ayarlarda seçilir. Bit tanımları ⚙ Ayarlar → Takımlar ve hızlar altında.</div></div>';
}
function panelWork(){
  var w=S.work,u=ul(),b=bits();
  return '<div><h3>Malzeme (kütük) ölçüsü</h3><div class="grid2">'+
    fld('Genişlik (X)','work','w',D(w.w),{unit:u})+fld('Yükseklik (Y)','work','h',D(w.h),{unit:u})+
    fld('Kalınlık (Z)','work','t',D(w.t),{unit:u})+'<div></div></div>'+
    '<div class="note" style="margin-top:6px">Sıfır noktası: malzemenin sol alt köşesi, Z0 malzemenin üst yüzeyi. Aktif bit: <b>'+esc(b.name)+'</b> (Ø'+D(b.dia)+' '+u+').</div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn sm" data-act="fit">Görünümü sığdır</button><button class="btn sm" data-act="gotab:cam:bit">⚙ Takım ve malzeme ayarları</button></div></div>'+
    placePart()+inlayJobSection()+nestSection()+faceSection();
}
function panelGset(){return genSection();}
function panelMset(){
  var u=ul(),C=S.hmcfg;
  return tblPart()+genSection()+
    '<div><h3>Prob ayarları</h3><div class="grid2">'+fld('Plaka kalınlığı','probe','thick',D(S.probe.thick),{unit:u})+fld('Prob hızı','probe','feed',D(S.probe.feed),{unit:u+'/dk'})+fld('Azami iniş','probe','depth',D(S.probe.depth),{unit:u})+'<div></div></div><div class="note" style="margin-top:6px">Z-probe parçaya dokununca o konumda kalır ve Z0 onay / ince ayar (Z+/Z− mm) penceresini açar. Pencere kapanınca height mapping sorulur.</div></div>'+
    '<div><h3>Yükseklik haritası (height mapping)</h3><div class="grid2">'+fld('Mesafe aralığı (adım)','hmcfg','step',D(C.step||10),{unit:u,min:2})+fld('Harita güvenli yüksekliği','hmcfg','clear',D(C.clear),{unit:u})+fld('Azami iniş (Z0 altı)','hmcfg','depth',D(C.depth),{unit:u})+fld('Prob hızı','hmcfg','feed',D(C.feed),{unit:u+'/dk'})+'</div>'+
    '<div style="margin-top:8px">'+chk('Yükseklik haritasını G-code\'a uygula','set','useHm',S.set.useHm)+'</div>'+
    '<div class="note" style="margin-top:6px">Tarama bu mesafe aralığıyla ızgara oluşturur. Bitince uç önce güvenli Z\'ye çıkar, sonra X0 Y0 noktasına döner ve probları sökme uyarısı verilir.</div></div>'+
    panelCal();
}
function panelWset(){
  var s=S.set,u=ul();
  return '<div><h3>Birim</h3><div class="grid2"><label class="f"><span>Birim</span><select data-s="proj" data-p="unit" data-t="sel"><option value="mm"'+(S.unit==='mm'?' selected':'')+'>Milimetre</option><option value="in"'+(S.unit==='in'?' selected':'')+'>İnç</option></select></label><div></div></div></div>'+
    '<div><h3>Çalışma alanı</h3><div class="grid2">'+fld('Izgara','set','grid',D(s.grid),{unit:u})+'<div></div></div><div style="margin-top:8px">'+chk('Izgaraya yapış','set','snap',s.snap)+'</div></div>'+
    '<div><h3>Proje dosyası</h3><div class="actions"><button class="btn sm" data-act="exportproj">İndir (.json)</button><button class="btn sm" data-act="copyproj">Kopyala</button><button class="btn sm" data-act="importproj">Aç…</button></div>'+
    '<div class="note" style="margin-top:6px">Değişiklikler bu tarayıcıda otomatik saklanır. Yedek ve görünüm ayarları Uygulama sekmesinde.</div></div>';
}
/* ---------- Malzeme ve kesim hızı kütüphanesi ---------- */
var MATS=[
  {id:'pine',n:'Yumuşak ağaç (çam, kavak)',cl:0.06,sd:0.8,so:45,rpm:12000,pl:0.4},
  {id:'hard',n:'Sert ağaç (meşe, ceviz)',cl:0.04,sd:0.5,so:40,rpm:12000,pl:0.4},
  {id:'mdf',n:'MDF',cl:0.06,sd:0.8,so:45,rpm:12000,pl:0.4},
  {id:'ply',n:'Kontrplak',cl:0.05,sd:0.6,so:40,rpm:12000,pl:0.4},
  {id:'acry',n:'Akrilik (pleksi)',cl:0.05,sd:0.3,so:35,rpm:10000,pl:0.4},
  {id:'alu',n:'Alüminyum (yağlayarak)',cl:0.02,sd:0.15,so:25,rpm:12000,pl:0.25},
  {id:'pcb',n:'PCB (FR4, bakır)',cl:0.02,sd:0.2,so:30,rpm:15000,pl:0.3},
  {id:'foam',n:'Köpük / XPS',cl:0.15,sd:2.0,so:60,rpm:12000,pl:0.5}
];
function matParams(m,b,fl,maxF){
  var d=b.dia||3,k=Math.pow(d/3.175,0.7),isV=b.type==='v';
  var feed=Math.min(maxF,m.rpm*fl*m.cl*k*(isV?0.6:1));
  feed=Math.max(30,Math.round(feed/10)*10);
  var plunge=Math.max(20,Math.round(feed*m.pl/10)*10);
  var sd=isV?Math.min(0.5,d*m.sd/3):d*m.sd;
  sd=Math.max(0.05,+sd.toFixed(2));
  return {rpm:m.rpm,feed:feed,plunge:plunge,stepdown:sd,stepover:isV?25:m.so};
}
function matSection(){
  var cur=S.set.mat||'mdf',b=bits(),o='';
  MATS.forEach(function(m){o+=opt(m.id,cur,m.n);});
  var m=MATS.filter(function(x){return x.id===cur;})[0]||MATS[2],pr=matParams(m,b,S.set.flutes||2,S.set.maxFeed||1200),u=ul();
  return '<div><h3>Malzeme önerisi</h3><div class="grid2"><label class="f full"><span>Malzeme</span><select data-s="set" data-p="mat" data-t="sel">'+o+'</select></label>'+
    fld('Kesici ağız sayısı','set','flutes',S.set.flutes||2,{step:1,min:1})+fld('Makine en yüksek besleme','set','maxFeed',D(S.set.maxFeed||1200),{unit:u+'/dk'})+'</div>'+
    '<div class="note" style="margin-top:6px">Bu bit için öneri: devir '+pr.rpm+', kesme '+D(pr.feed)+' '+u+'/dk, dalma '+D(pr.plunge)+' '+u+'/dk, pas '+D(pr.stepdown)+' '+u+', adım %'+pr.stepover+'. Hesap: devir × ağız × diş başına talaş, makine sınırıyla kısılır.</div>'+
    '<div class="actions" style="margin-top:6px"><button class="btn sm" data-act="matapply">Bu bite uygula</button></div></div>';
}
function panelBit(){
  var b=bits(),u=ul(),h='<div><h3>Bit seç</h3><div class="list" style="max-height:150px">';
  S.bits.forEach(function(x,i){h+='<button class="row" data-act="bit:'+i+'" aria-pressed="'+(i===S.bit)+'"><span class="nm">'+esc(x.name)+'</span><span class="chip">'+D(x.dia)+' '+u+'</span></button>';});
  h+='</div></div><div><h3>Bit ayarları</h3><div class="grid2">'+
    fld('Ad','bit','name',b.name,{type:'text',t:'txt',full:true})+
    '<label class="f"><span>Bit tipi</span><select data-s="bit" data-p="type" data-t="sel">'+opt('flat',b.type||'flat','Düz parmak freze')+opt('v',b.type||'flat','V-bit')+'</select></label>'+(b.type==='v'?fld('V açısı','bit','angle',b.angle||60,{unit:'°'})+fld('Uç çapı','bit','tip',D(b.tip||0),{unit:u}):'<span></span>')+
    fld('Çap','bit','dia',D(b.dia),{unit:u})+fld('Devir','bit','rpm',b.rpm,{unit:'dev/dk'})+
    fld('Kesme hızı','bit','feed',D(b.feed),{unit:u+'/dk'})+fld('Dalma hızı','bit','plunge',D(b.plunge),{unit:u+'/dk'})+
    fld('Pas derinliği','bit','stepdown',D(b.stepdown),{unit:u})+fld('Adım (cep)','bit','stepover',b.stepover,{unit:'%'})+
    '</div></div><div class="actions"><button class="btn" data-act="bitnew">Kopyasını ekle</button><button class="btn danger" data-act="bitdel"'+(S.bits.length<2?' disabled':'')+'>Sil</button></div>'+
    matSection()+
    '<div><h3>Giriş / çıkış</h3><div class="grid2"><label class="f"><span>Dalış şekli</span><select data-s="set" data-p="entry" data-t="sel">'+opt('plunge',S.set.entry||'plunge','Dik dalış')+opt('ramp',S.set.entry||'plunge','Eğimli rampa / helis')+'</select></label>'+fld('Rampa açısı','set','rampAngle',S.set.rampAngle||3,{unit:'°'})+'</div>'+
    chk('Kesim girişi/çıkışı yay ile (dış/iç kesimde)','set','lead',!!S.set.lead)+
    (S.set.lead?'<div class="grid2">'+fld('Yay yarıçapı','set','leadR',D(S.set.leadR||0),{unit:u})+'</div><div class="note">0 = otomatik (bit çapının yarısı).</div>':'')+
    '<div class="note">Rampa: bit kesim yolu boyunca kademeli iner (küçük deliklerde helis olur). Yay girişte bit önce atık tarafında dalar, sonra parçaya teğet girer. Tab kullanılan kesimlerde ve çizgi üstünde dik dalış kullanılır.</div></div>'+
    '<div class="note">Başlangıç değerleri MDF ve kontrplak için temkinli seçildi. Makinene göre düşür veya artır; ilk denemeyi malzemenin üstünde havada yap.</div>';
  return h;
}
function panelGcode(){
  return '<div id="gcWrap"></div>';
}
function refreshGcodeTab(){
  var w=$('#gcWrap');if(!w)return;
  var gen=ensureGen(),st=gen.stats,u=ul();
  var h='<div class="stats"><div class="stat"><b>'+fmtTime(st.timeMin)+'</b><small>tahmini süre</small></div><div class="stat"><b>'+D(st.cutLen).toFixed(0)+' '+u+'</b><small>kesme yolu</small></div><div class="stat"><b>'+st.lineCount+'</b><small>satır</small></div></div>';
  if(gen.warnings.length)h+='<div class="warn"><ul>'+gen.warnings.map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul></div>';
  h+='<div class="actions">'+
    (V.mode==='pcb'?'':'<button class="btn '+(V.pv?'':'primary')+'" data-act="pv">'+(V.pv?'Önizlemeyi gizle':'Takım yolunu göster')+'</button>')+
    '<button class="btn" data-act="copy">Kopyala</button><button class="btn" data-act="dl">İndir (.nc)</button></div>'+
    '<textarea class="code" readonly spellcheck="false" aria-label="G-code">'+esc(gen.lines.length>6000?gen.lines.slice(0,6000).join('\n')+'\n; ... ('+(gen.lines.length-6000)+' satır daha, kopyala veya indir ile tamamını al)':gen.gcode)+'</textarea>'+
    '<div class="note" style="margin-top:6px">GRBL uyumlu (G0, G1, G2, G3, M3, M5, G4). G2/G3 yay ayarı: <b>'+(S.set.arcs!==false?'açık':'kapalı')+'</b> (⚙ Ayarlar\'dan değiştir). '+(gen.stats.arcs?gen.stats.arcs+' yay bulundu, '+gen.stats.arcSaved+' satır azaldı. ':'')+(S.set.arcs!==false&&S.hm?'Height map açıkken yay yazılmaz (Z her noktada düzeltilir). ':'')+'Sıfır noktası malzemenin sol alt köşesi ve üst yüzeyidir.</div>';
  w.innerHTML=h;
}
function tableSection(){return tblPart()+placePart();}
function tblPart(){
  var T=S.table,u=ul();
  return '<div><h3>Makine tablası</h3><div class="grid2">'+fld('Tabla X','tbl','w',D(T.w),{unit:u})+fld('Tabla Y','tbl','h',D(T.h),{unit:u})+fld('Z kursu','tbl','z',D(T.z),{unit:u})+'<div></div></div>'+
    '<div class="note" style="margin-top:6px">Makinenin gidebildiği alan. Çalışma alanında açık gri dikdörtgen olarak görünür.</div></div>';
}
function placePart(){
  var T=S.table,P=S.wpos,u=ul(),out=P.x<-1e-6||P.y<-1e-6||P.x+S.work.w>T.w+1e-6||P.y+S.work.h>T.h+1e-6;
  return '<div><h3>Malzemenin tablada yeri</h3><div class="grid2">'+fld('Soldan (X)','wpos','x',D(P.x),{unit:u})+fld('Alttan (Y)','wpos','y',D(P.y),{unit:u})+'</div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn sm" data-act="wcenter">Ortala</button><button class="btn sm" data-act="wcorner">Sol alt köşe</button></div>'+
    (out?'<div class="warn" style="margin-top:8px">Malzeme tabla ölçüsünün dışına taşıyor.</div>':'')+'</div>';
}
function panelProbe(){
  var u=ul(),hm=S.hm,h='';
  h+='<div><h3>Z-probe (Z0 ayarla)</h3><div class="note">Başlatınca önce <b>prob bağlantı uyarısı</b> açılır. Uç parçaya dokununca o konumda kalır, <b>Z0 onay penceresi</b> açılır (mm olarak Z+/Z− ayarlanabilir). Pencere kapanınca <b>height mapping</b> sorulur.</div>'+
    '<div class="note" style="margin-top:8px">Plaka kalınlığı, prob hızı, azami iniş ve harita aralığı <b>⚙ Ayarlar → Makine</b> altında. <button class="btn sm" data-act="pcbquick:probecfg">Aç</button></div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn primary" data-act="zprobe">Z-probe çalıştır</button></div></div>';
  h+='<div><h3>Yükseklik haritası</h3><div class="note">Önce Z0\'ı malzemenin sol alt köşesinde (X0 Y0) ayarla. Tarama <b>'+D(S.hmcfg.step||10)+' '+u+'</b> aralıkla '+(V.mode==='pcb'?'PCB kart boyutunda':'malzeme alanında ('+D(S.work.w)+' × '+D(S.work.h)+' '+u+')')+' yapılır. Bitince uç önce güvenli Z\'ye çıkar, sonra X0 Y0 noktasına döner ve probları sökme uyarısı verilir.</div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn primary" data-act="hmscan">Haritayı çıkar</button><button class="btn danger" data-act="stop">Durdur</button></div>'+
    '<div class="bar" style="margin-top:10px"><i id="hmBar"></i></div><div class="note" id="hmTxt" style="margin-top:4px">'+(hm?'Harita hazır: '+hm.nx+' × '+hm.ny+' nokta.':'Henüz harita yok.')+'</div>'+
    '<div style="margin-top:8px">'+(hm?'<label class="chk"><input type="checkbox" data-act="hmshow"'+(V.hmShow===false?'':' checked')+'>Haritayı kart görünümünün üstünde göster (yarı saydam)</label>':'')+'</div>';
  if(hm){
    var mn=1e9,mx=-1e9;hm.z.forEach(function(v){if(isFinite(v)){mn=Math.min(mn,v);mx=Math.max(mx,v);}});
    h+='<div class="stats" style="margin-top:8px"><div class="stat"><b>'+D(mn).toFixed(2)+'</b><small>en düşük '+u+'</small></div><div class="stat"><b>'+D(mx).toFixed(2)+'</b><small>en yüksek '+u+'</small></div><div class="stat"><b>'+D(mx-mn).toFixed(2)+'</b><small>fark '+u+'</small></div></div>';
    if(hm.demo)h+='<div class="warn" style="margin-top:8px">Bu harita örnek veridir (makinesiz deneme). Gerçek kesimden önce taramayı yap.</div>';
    h+='<div class="note" style="margin-top:8px">G-code\'a uygulama: <b>'+(S.set.useHm?'açık':'kapalı')+'</b> (⚙ Ayarlar → Makine\'den değiştir).</div>';
  }
  h+='<div class="actions" style="margin-top:8px"><button class="btn sm" data-act="hmclear"'+(hm?'':' disabled')+'>Temizle</button><button class="btn sm" data-act="hmexport"'+(hm?'':' disabled')+'>Dışa aktar</button><button class="btn sm" data-act="hmimport">Aç…</button><button class="btn sm" data-act="hmdemo">Örnek veri</button></div>'+
    '<input type="file" id="hmFile" accept=".json,application/json" hidden></div>';
  return h;
}
var STN={100:'X adım/mm',101:'Y adım/mm',102:'Z adım/mm',110:'X maks hız',111:'Y maks hız',112:'Z maks hız',120:'X ivme',121:'Y ivme',122:'Z ivme',130:'X maks hareket',131:'Y maks hareket',132:'Z maks hareket'};
function opt(v,cur,label){return '<option value="'+v+'"'+(v===cur?' selected':'')+'>'+(label||v)+'</option>';}
function calf(label,key,val,unit,type){return '<label class="f"><span>'+label+(unit?'<em>'+unit+'</em>':'')+'</span><input data-cal="'+key+'" type="'+(type||'number')+'" step="any" value="'+esc(val)+'"></label>';}
function panelCal(){
  var c=V.cal,sid={X:100,Y:101,Z:102}[c.axis],cur=c.cur!==''?c.cur:(M.set[sid]!=null?M.set[sid]:''),h='';
  h+='<div><h3>Adım/mm kalibrasyonu</h3><div class="note">Eksene bilinen bir mesafe gönder, gerçekte giden mesafeyi kumpasla ölç. Yeni $'+sid+' değeri hesaplanır. Tüm ölçüler mm.</div>'+
    '<div class="grid2" style="margin-top:8px"><label class="f"><span>Eksen</span><select data-cal="axis">'+opt('X',c.axis)+opt('Y',c.axis)+opt('Z',c.axis)+'</select></label>'+
    calf('Mevcut $'+sid,'cur',cur,'adım/mm')+calf('Gönderilen mesafe','cmd',c.cmd,'mm')+calf('Ölçülen mesafe','meas',c.meas,'mm')+'</div>'+
    '<div class="stat" style="margin-top:8px"><b id="calOut">—</b><small id="calSub">Değerleri gir.</small></div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn" data-act="caltest">Test hareketi gönder</button><button class="btn" data-act="calread">Makineden oku</button><button class="btn primary" data-act="calapply">Uygula</button></div>'+
    '<div class="note" style="margin-top:6px">Test hareketi artı yönde gider. Önce başlangıç konumunu işaretle, hareketten sonra mesafeyi ölç. Z için kısa bir mesafe kullan.</div></div>';
  h+='<div><h3>Bit çapı / kesim ölçüsü</h3><div class="note">Test karesini dışından kes, ölçüsünü kumpasla al. Gerçek bit çapı hesaplanır, takım yolu ofseti buna göre düzelir.</div>'+
    '<div class="grid2" style="margin-top:8px">'+calf('Kare kenarı','nom',c.nom,'mm')+calf('Ölçülen kenar','kmeas',c.kmeas,'mm')+'</div>'+
    '<div class="stat" style="margin-top:8px"><b id="kerfOut">—</b><small id="kerfSub">Ölçüyü gir.</small></div>'+
    '<div class="actions" style="margin-top:8px"><button class="btn" data-act="kerftest">Test karesi ekle</button><button class="btn primary" data-act="kerfapply">Bit çapını uygula</button></div></div>';
  h+='<div><h3>GRBL ayarları ($$)</h3><div class="grid2">';
  Object.keys(STN).forEach(function(id){
    var v=V.stEdit[id]!=null?V.stEdit[id]:(M.set[id]!=null?M.set[id]:'');
    h+='<label class="f"><span>$'+id+'<em>'+STN[id]+'</em></span><input data-st="'+id+'" type="number" step="any" value="'+esc(v)+'"></label>';
  });
  h+='</div><div class="actions" style="margin-top:8px"><button class="btn" data-act="calread">Oku ($$)</button><button class="btn primary" data-act="stwrite">Değişenleri yaz</button></div>'+
    '<div class="note" style="margin-top:6px">Maks hız mm/dk, ivme mm/s², maks hareket mm cinsindendir. Değerleri Arduino\'ya yazmadan önce kendi makinenin sınırlarını kontrol et.</div></div>'+grblCheckHtml();
  return h;
}
function calUpdate(){
  var c=V.cal,sid={X:100,Y:101,Z:102}[c.axis],cur=parseFloat(c.cur!==''?c.cur:M.set[sid]),cmd=parseFloat(c.cmd),me=parseFloat(c.meas),o=$('#calOut'),sb=$('#calSub');
  if(o){
    if(cur>0&&cmd>0&&me>0){var nv=cur*cmd/me;o.textContent='$'+sid+'='+nv.toFixed(3);sb.textContent='Hata %'+((me-cmd)/cmd*100).toFixed(2)+' ('+(me>cmd?'fazla gidiyor':me<cmd?'az gidiyor':'doğru')+')';V.calNew=nv;}
    else{o.textContent='—';sb.textContent='Değerleri gir.';V.calNew=null;}
  }
  var kn=parseFloat(c.nom),km=parseFloat(c.kmeas),ko=$('#kerfOut'),ks=$('#kerfSub');
  if(ko){
    var nd=bits().dia-(km-kn);
    if(kn>0&&km>0&&nd>0.2&&nd<30){ko.textContent=nd.toFixed(3)+' mm';ks.textContent='Şu anki bit çapı: '+bits().dia+' mm';V.kerfNew=nd;}
    else{ko.textContent='—';ks.textContent='Ölçüyü gir.';V.kerfNew=null;}
  }
}
function drawHm(){
  var c=$('#hmc');if(!c)return;
  var hm=M.hmWork||S.hm;if(!hm){c.style.display='none';return;}
  c.style.display='block';
  var cs=36,nx=hm.nx,ny=hm.ny;c.width=nx*cs;c.height=ny*cs;
  var x=c.getContext('2d'),mn=1e9,mx=-1e9,i,j;
  hm.z.forEach(function(v){if(isFinite(v)){mn=Math.min(mn,v);mx=Math.max(mx,v);}});
  if(mn>mx){mn=0;mx=0;}
  var empty=cssv('--panel2');
  for(j=0;j<ny;j++)for(i=0;i<nx;i++){
    var v=hm.z[j*nx+i],yy=(ny-1-j)*cs;
    if(!isFinite(v))x.fillStyle=empty;
    else{var q=mx>mn?(v-mn)/(mx-mn):0.5;x.fillStyle='rgb('+Math.round(50+q*200)+','+Math.round(120+(1-Math.abs(q-0.5)*2)*30)+','+Math.round(225-q*185)+')';}
    x.fillRect(i*cs,yy,cs-1,cs-1);
    if(isFinite(v)&&nx*ny<=80){x.font='11px monospace';x.textAlign='center';x.lineWidth=3;x.strokeStyle='rgba(0,0,0,.55)';x.strokeText(v.toFixed(2),i*cs+cs/2,yy+cs/2+4);x.fillStyle='#fff';x.fillText(v.toFixed(2),i*cs+cs/2,yy+cs/2+4);}
  }
}
var PM={};
function panelMach(){
  var hasSerial='serial' in navigator,h=grblCheckHtml();
  h+='<div><h3>Bağlantı (GRBL / Arduino Uno)</h3>';
  if(!hasSerial&&location.protocol!=='http:')h+='<div class="warn">Bu tarayıcıda Web Serial yok. Chrome veya Edge kullan. Bu sayfa kısıtlı bir çerçevede açıksa G-code sekmesinden dosyayı indirip Candle, UGS veya bCNC ile de gönderebilirsin.</div>';
  if(M.bridge){h+='<div style="margin-top:8px"><b>PC köprüsü: '+esc(M.bridge.name)+'</b><div class="note keep">PC: '+esc(M.bridge.host)+'. Bu sayfa PC\'deki köprüden açıldı; bağlantı kendiliğinden kurulur ve kopunca yeniden denenir. Port ve ad ayarı: <a href="/ayar" target="_blank">Port ayarları</a> · <a href="/">Cihaz listesi</a></div><button class="btn primary mfull" id="bConn" data-act="connect" style="margin-top:8px">Bağlan</button></div>';}
  else{
  h+='<div class="grid2" style="margin-top:8px"><label class="f"><span>Baud</span><select id="baud"><option value="115200">115200 (GRBL 1.1)</option><option value="9600">9600 (GRBL 0.9)</option></select></label><div class="f"><span>&nbsp;</span><button class="btn primary" id="bConn" data-act="connect"'+(hasSerial?'':' disabled')+'>Bağlan</button></div></div>';
  var eh=espHost(),isHttp=location.protocol==='http:';
  h+='<div class="mgrp"><b>WiFi ile bağlan (ESP3D)</b><div class="grid2"><label class="f"><span>ESP adresi (IP)</span><input id="espHost" type="text" inputmode="url" placeholder="192.168.0.50" value="'+esc(eh.host)+'"></label><label class="f"><span>WebSocket portu</span><input id="espPort" type="number" value="'+eh.port+'"></label></div>'+
    '<button class="btn primary mfull" style="margin-top:8px" data-act="connectwifi">WiFi ile bağlan</button>'+
    (isHttp?'':'<div class="warn" style="margin-top:6px">WiFi bağlantısı için bu sayfayı ESP\'den (<b>http://</b>ESP-IP/) açmalısın. GitHub Pages (https) sayfası tarayıcı kuralı gereği ws:// bağlantısı kuramaz.</div>')+'</div>';
  }
  h+='<div class="stat" style="margin-top:8px"><b id="mState">Bağlı değil</b><small id="mPos">—</small><small id="mWpos"></small></div></div>';
  h+='<div><h3>Ön kontrol</h3><div id="mPre" class="pchk"></div></div>';
  h+='<div><h3>USB kararlılığı (Windows)</h3><div class="note keep">Uygulama bu ayarları değiştiremez; bir kez elle yapılır. Kazıma sırasında donma veya kopma varsa ilk bunlara bak.</div><ol class="note keep" style="margin:6px 0 0 18px"><li>Denetim Masası → Güç Seçenekleri → Gelişmiş güç ayarları → USB ayarları → <b>USB seçmeli askıya alma: Devre dışı</b>.</li><li>Aygıt Yöneticisi (devmgmt.msc) → Evrensel Seri Veri Yolu denetleyicileri: tüm <b>USB Kök Hub / Genel USB Hub</b> ve Bağlantı noktaları (COM ve LPT) altındaki Arduino için Güç Yönetimi sekmesinde <b>"Güç kazancı sağlamak için bilgisayar bu aygıtı kapatsın"</b> kutusunu kaldır.</li><li>Bilgisayarı yeniden başlat. Kabloyu doğrudan arka paneldeki porta tak, hub kullanma.</li><li>Tarayıcı sekmesini küçültme, başka pencerede bırakma; bilgisayarı uyku moduna sokma.</li></ol></div>';
  h+='<div><h3>Elle kontrol</h3><div class="grid2" style="margin-bottom:8px"><label class="f"><span>Adım <em>'+ul()+'</em></span><select id="jstep">'+['0.1','1','10','50'].map(function(v){return '<option'+(+v===(M.jogStep||10)?' selected':'')+'>'+v+'</option>';}).join('')+'</select></label><label class="f"><span>Hız <em>'+ul()+'/dk</em></span><input id="jfeed" type="number" value="'+(M.jogFeed!=null?M.jogFeed:D(800))+'"></label></div>'+
    '<div class="jog"><span></span><button class="btn" data-act="jog:Y:1" style="grid-area:yp">Y+</button><span></span><button class="btn" data-act="jog:Z:1" style="grid-area:zp">Z+</button>'+
    '<button class="btn" data-act="jog:X:-1" style="grid-area:xm">X−</button><span></span><button class="btn" data-act="jog:X:1" style="grid-area:xp">X+</button><span></span>'+
    '<span></span><button class="btn" data-act="jog:Y:-1" style="grid-area:ym">Y−</button><span></span><button class="btn" data-act="jog:Z:-1" style="grid-area:zm">Z−</button></div>'+
    '<div class="mgrp"><b>Sıfır noktası</b><div class="mrow3"><button class="btn mb2" data-act="zeroxy">XY sıfırla</button><button class="btn mb2" data-act="zeroz">Z sıfırla</button><button class="btn mb2" data-act="zero">XYZ sıfırla</button></div>'+
    '<div class="mrow3"><button class="btn mb2" data-act="gozero">Sıfıra git</button><button class="btn mb2" data-act="lift">Z yukarı</button><button class="btn mb2" data-act="home">Home ($H)</button></div></div>'+
    '<div class="mgrp"><b>Mil ve kilit</b><div class="mrow2"><button class="btn mb2" data-act="spindle:on">Mili aç</button><button class="btn mb2" data-act="spindle:off">Mili kapat</button></div>'+
    '<button class="btn mb2 mfull'+(/^Alarm/i.test(M.state||'')?' primary':'')+'" data-act="unlock">🔓 Kilidi aç ($X)</button></div>'+
    '<details class="mnote"><summary>Nasıl kullanılır?</summary><div class="note">Ucu malzemenin sol alt köşesine getir, "XY sıfırla" de. Ucu üst yüzeye değdir, "Z sıfırla" de (veya Z-probe kullan). "Sıfıra git" önce güvenli Z\'ye çıkar, sonra X0 Y0\'a gider. Home sadece limit anahtarı varsa ($22=1).</div></details></div>';
  h+='<div><h3>Konsol</h3><pre class="log" id="mLog"></pre><div class="actions" style="margin:6px 0"><button class="btn sm" data-act="mlogcopy">Konsolu kopyala</button></div><div class="grid2"><label class="f full"><span>Komut gönder</span><input id="mCmd" type="text" placeholder="$$  veya  G0 X10" autocomplete="off"></label></div></div>';
  return h;
}
function stageSelHtml(){
  if(V.mode!=='pcb'||!PM)return '';
  var l=pcbStages().filter(function(x){return x.gen;});if(!l.length)return '';
  var cur=pcbCur();
  return '<label class="f" style="margin-bottom:8px"><span>Çalıştırılacak aşama</span><select id="stageSel">'+l.map(function(x){return '<option value="'+x.def.id+'"'+(cur&&x.def.id===cur.def.id?' selected':'')+'>'+esc(x.def.title)+'</option>';}).join('')+'</select></label>';
}
function panelRun(){
  var h=(V.mode==='pcb'?pcbWizHtml():drawWizHtml())+jobSummary();
  h+='<div><h3>İş sırasında ayar (override)</h3>'+
    '<div class="ovrow"><span>İlerleme</span><button class="btn sm" data-act="ov:f:-10">−10</button><button class="btn sm" data-act="ov:f:-1">−1</button><button class="btn sm" data-act="ov:f:0">100%</button><button class="btn sm" data-act="ov:f:1">+1</button><button class="btn sm" data-act="ov:f:10">+10</button></div>'+
    '<div class="ovrow"><span>Mil devri</span><button class="btn sm" data-act="ov:s:-10">−10</button><button class="btn sm" data-act="ov:s:-1">−1</button><button class="btn sm" data-act="ov:s:0">100%</button><button class="btn sm" data-act="ov:s:1">+1</button><button class="btn sm" data-act="ov:s:10">+10</button></div>'+
    '<div class="ovrow r3"><span>Hızlı hareket</span><button class="btn sm" data-act="ov:r:50">50%</button><button class="btn sm" data-act="ov:r:25">25%</button><button class="btn sm" data-act="ov:r:0">100%</button></div>'+
    '<div class="note keep" id="mOv" style="margin-top:4px"></div><div class="note" style="margin-top:4px">İlerlemeyi %100\'ün üstüne çıkarırsan makine köşelerde yavaşlayamaz, kare daireye yakın yuvarlanır (GRBL ivme ve köşe hızı sınırı). Hassas işte (PCB, küçük şekiller) %100 veya altında çalış. Yuvarlanma varsa $120/$121 (ivme) değerlerini kontrol et.</div></div>';
  h+='<div><h3>'+(V.mode==='pcb'?'Seçili aşamayı elle çalıştır':'Çalıştır')+'</h3>'+stageSelHtml()+'<div class="actions"><button class="btn primary" data-act="run">Kesimi başlat</button><button class="btn" data-act="hold">Duraklat</button><button class="btn" data-act="resume">Devam</button><button class="btn danger" data-act="stop">Durdur</button></div>'+
    '<div class="actions" style="margin-top:6px"><button class="btn primary" data-act="tcresume">Bit değişti, devam et</button></div>'+
    '<div class="bar" style="margin-top:10px"><i id="mBar"></i></div><div class="note keep" id="mProg" style="margin-top:4px">Hazır değil.</div></div>'+
    '<div><h3>Satırdan başlat</h3><div class="grid2"><label class="f"><span>G-code satırı</span><input id="mFrom" type="number" min="1" step="1" value="1"></label><div class="f"><span>&nbsp;</span><button class="btn" data-act="runfrom">Bu satırdan başlat</button></div></div>'+
    '<div class="note">İş yarıda kaldıysa: mil açılır, güvenli Z\'ye çıkılır, o satıra kadarki son X/Y konumuna gidilir, son derinliğe inilir ve kesim oradan sürer. Önce Z ve XY sıfırının bozulmadığından emin ol.</div></div>';
  h+='<div><h3>G-code</h3><div id="gcWrap"></div></div>';
  return h;
}
