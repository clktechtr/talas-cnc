'use strict';

/* ---------- V-inlay (geçmeli kesim) ---------- */
function genShapes(){
  var job=S.set.inlayJob||'all';
  if(job==='all')return S.shapes;
  if(job==='m')return S.shapes.filter(function(q){return q.inlay==='m';}).map(function(q){return Object.assign({},q,{x:q.x-(q.inlayDx||0),y:q.y-(q.inlayDy||0)});});
  return S.shapes.filter(function(q){return !q.inlay||q.inlay==='f';});
}
function inlayJobSection(){
  if(!S.shapes.some(function(q){return q.inlay;}))return '';
  var j=S.set.inlayJob||'all';
  return '<div><h3>Inlay işi</h3><label class="f"><span>Hangi parça kesilecek</span><select data-s="set" data-p="inlayJob" data-t="sel">'+opt('f',j,'Dişi (taban cebi)')+opt('m',j,'Erkek (fiş, ayna görüntü)')+opt('all',j,'Hepsi birlikte')+'</select></label>'+
    '<div class="note" style="margin-top:6px">Önce taban malzemeye dişiyi kes. Sonra fiş için ayrı malzemeye geç, bit sıfırını yeniden ayarla ve "Erkek"i seç. Erkek parça aynalıdır ve dişi ile aynı koordinattan kesilir. Fiş, alttan kalan kısmı kesilerek veya zımparalanarak ayrılır, ters çevrilip yapıştırılır.</div></div>';
}
function inlaySection(){
  var sel=closedSel();if(!sel.length)return '';
  return '<div><h3>V-inlay (geçmeli)</h3><div class="grid2"><label class="f"><span>Taban derinliği <em>mm</em></span><input id="inDepth" type="number" step="0.5" min="0.5" value="'+(S.set.inDepth||3)+'"></label>'+
    '<label class="f"><span>Yapıştırma payı <em>mm</em></span><input id="inGap" type="number" step="0.1" min="0.1" value="'+(S.set.inGap||0.3)+'"></label></div>'+
    '<div class="actions" style="margin-top:6px"><button class="btn sm" data-act="inlay">Dişi + erkek oluştur</button></div>'+
    '<div class="note" style="margin-top:6px">V-bit ile eğimli duvarlı dişi cep (tabanı düz bitle temizlenir) ve ona uyan aynalı fiş üretir. Erkek, dişi derinliğinden yapıştırma payı kadar sığ kesilir. V-bit kalınlığı ve açısı bit ayarlarından alınır.</div></div>';
}
function inlayAction(){
  var sel=closedSel();if(!sel.length){toast('Kapalı bir şekil seç.');return false;}
  var Df0=parseFloat(($('#inDepth')||{}).value)||3,gap=parseFloat(($('#inGap')||{}).value)||0.3;
  S.set.inDepth=Df0;S.set.inGap=gap;
  var vi=-1,fi=-1,i;
  for(i=0;i<S.bits.length;i++){if(S.bits[i].type==='v'&&vi<0)vi=i;if(S.bits[i].type!=='v'&&(fi<0||Math.abs(S.bits[i].dia-3)<Math.abs(S.bits[fi].dia-3)))fi=i;}
  if(vi<0)vi=ensureBit({name:'V-bit 60° inlay',type:'v',angle:60,tip:0.2,dia:6.35,rpm:12000,feed:600,plunge:200,stepdown:0.5,stepover:40});
  if(fi<0)fi=ensureBit({name:'Parmak freze 3.175 mm (1/8")',dia:3.175,rpm:12000,feed:800,plunge:300,stepdown:1,stepover:40});
  var vb=S.bits[vi],tn=Math.tan((vb.angle||60)*Math.PI/360),vtip=(vb.tip||0)/2,dMaxBit=(vb.dia/2-vtip)/tn;
  var Df=Math.min(Df0,dMaxBit,S.work.t),msg='';
  if(Df<Df0-1e-6)msg=' Derinlik V-bit çapı/kalınlıkla '+Df.toFixed(2)+' mm ile sınırlandı.';
  var Dm=Df-gap;
  if(Dm<0.2){toast('Yapıştırma payı derinliğe göre çok büyük.');return false;}
  var made=0;
  sel.forEach(function(q){
    var P=CNC.shapeOffset(q,-Dm*tn);
    if(!P.length){toast('"'+(q.name||q.type)+'" erkek parça için çok küçük.');return;}
    var Bw=2*(vtip+Dm*tn)*1.03+0.05,Pexp=CNC.offset(P,Bw),d=CNC.pathsToShapeData(P.concat(Pexp));
    if(!d)return;
    var bb=CNC.shapeBBox(q),cx=(bb.minx+bb.maxx)/2,dx=(bb.maxx-bb.minx)+2*Bw+10;
    var m=newShape('path',2*cx-(d.x+d.w)+dx,d.y,d.w,d.h,{name:(q.name||q.type)+' inlay erkek',inlay:'m',inlayDx:dx,inlayDy:0,
      sub:d.sub.map(function(sp){return {closed:true,pts:sp.pts.map(function(pt){return [1-pt[0],pt[1]];})};})});
    m.cut={type:'vcarve',depth:Dm,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:vi,inlay:true};
    var P1=CNC.shapeOffset(q,-Df*tn),d1=P1.length?CNC.pathsToShapeData(P1):null;
    if(d1){
      var f1=newShape('path',d1.x,d1.y,d1.w,d1.h,{name:(q.name||q.type)+' inlay taban',inlay:'f',sub:d1.sub});
      f1.cut={type:'pocket',depth:Df,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:fi,inlay:true};
      S.shapes.push(f1);
    }
    q.inlay='f';q.name=(q.name||q.type)+' inlay dişi';
    q.cut={type:'vcarve',depth:Df,tabs:false,tabN:4,tabW:3,tabH:1,bitIdx:vi,inlay:true};
    S.shapes.push(m);made++;
  });
  if(!made)return false;
  S.set.inlayJob='f';S.bit=vi;
  toast('Dişi taban derinliği '+Df.toFixed(2)+' mm, erkek '+Dm.toFixed(2)+' mm.'+msg+' Şimdi dişi işi seçili. Erkek için "Inlay işi"ni değiştir.');
  return true;
}
/* ---------- Hazır şablonlar ---------- */
var TPL_CSS='.dlgb[hidden]{display:none!important}.dlgb{position:fixed;inset:0;background:rgba(10,14,18,.5);z-index:30;display:flex;align-items:center;justify-content:center;padding:16px}'+
'.mysave{display:flex;gap:6px;margin-top:10px}.mysave input{flex:1;min-width:0}'+
'.dlg{background:var(--panel);color:var(--fg);border:1px solid var(--line);border-radius:12px;width:100%;max-width:820px;max-height:100%;display:flex;flex-direction:column;overflow:hidden}'+
'.dlg>header{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--line);font-weight:600}'+
'.dlgbody{display:grid;grid-template-columns:230px 1fr;min-height:0;flex:1;overflow:hidden}'+
'.tpllist{overflow:auto;border-right:1px solid var(--line);padding:8px;display:flex;flex-direction:column;gap:4px}'+
'.tpllist button{text-align:left;border:1px solid transparent;background:transparent;color:inherit;padding:8px 10px;border-radius:8px;cursor:pointer;font:inherit}'+
'.tpllist button[aria-pressed=true]{background:var(--panel2);border-color:var(--line)}'+
'.tcats{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px}.tpllist .tcats button{padding:3px 9px;font-size:12px;border:1px solid var(--line);border-radius:99px}.tpllist small{display:block;color:var(--muted);font-size:12px}'+
'.tplmain{overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:12px}'+
'.tplprev{background:var(--wood);border:1px solid var(--wood-edge);border-radius:8px;height:220px;display:flex;align-items:center;justify-content:center}'+
'.tplprev svg{width:100%;height:100%}'+
'@media(max-width:620px){.dlgbody{grid-template-columns:1fr;overflow:auto}.tpllist{flex-direction:row;overflow:auto;border-right:0;border-bottom:1px solid var(--line);flex:none}.tpllist button{white-space:nowrap;flex:none}}';
function tpArc(cx,cy,r,a0,a1,n){var o=[],i;for(i=0;i<=n;i++){var a=a0+(a1-a0)*i/n;o.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}return o;}
function tpRound(w,h,r){
  r=Math.max(0,Math.min(r,w/2-0.01,h/2-0.01));if(r<=0.01)return [[0,0],[w,0],[w,h],[0,h]];
  var P=Math.PI;return [].concat(tpArc(w-r,r,r,-P/2,0,8),tpArc(w-r,h-r,r,0,P/2,8),tpArc(r,h-r,r,P/2,P,8),tpArc(r,r,r,P,1.5*P,8));
}
function tpPath(pts,name,cutO,closed){
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  pts.forEach(function(p){mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);mny=Math.min(mny,p[1]);mxy=Math.max(mxy,p[1]);});
  var w=Math.max(1e-6,mxx-mnx),h=Math.max(1e-6,mxy-mny);
  var s=newShape('path',mnx,mny,w,h,{name:name,sub:[{closed:closed!==false,pts:pts.map(function(p){return [(p[0]-mnx)/w,(p[1]-mny)/h];})}]});
  s.cut=cutO;return s;
}
function tpCircle(cx,cy,d,name,cutO){var s=newShape('ellipse',cx-d/2,cy-d/2,d,d,{name:name});s.cut=cutO;return s;}
function tpText(str,size,cx,cy,font,cutO,maxW){
  var s=newShape('text',0,0,10,10,{text:str,size:size,font:font||'h:futural',rot:0,name:'Yazı'});
  if(!buildText(s))return null;
  if(maxW&&s.w>maxW){s.size=size*maxW/s.w;buildText(s);}
  s.x=cx-s.w/2;s.y=cy-s.h/2;s.cut=cutO;return s;
}
function tpFingerEdge(P0,d,L,o,type,f,t,pad){
  var pts=[P0.slice()];
  if(type==='f'){pts.push([P0[0]+d[0]*L,P0[1]+d[1]*L]);return pts;}
  var Lc=L-2*pad,n=Math.max(3,Math.round(Lc/f));if(n%2===0)n++;
  var c=Lc/n,sgn=type==='t'?1:-1,i;
  function at(u,off){return [P0[0]+d[0]*u+o[0]*off,P0[1]+d[1]*u+o[1]*off];}
  if(pad>0)pts.push(at(pad,0));
  for(i=0;i<n;i++){
    var a=pad+i*c,b=pad+(i+1)*c;
    if(i%2===1){pts.push(at(a,0));pts.push(at(a,sgn*t));pts.push(at(b,sgn*t));pts.push(at(b,0));}
    else pts.push(at(b,0));
  }
  pts.push(at(L,0));return pts;
}
function tpPanel(w,h,eb,er,et,el,f,t,pads){
  pads=pads||{};
  var pts=[].concat(
    tpFingerEdge([0,0],[1,0],w,[0,-1],eb,f,t,pads.b||0).slice(0,-1),
    tpFingerEdge([w,0],[0,1],h,[1,0],er,f,t,pads.r||0).slice(0,-1),
    tpFingerEdge([w,h],[-1,0],w,[0,1],et,f,t,pads.t||0).slice(0,-1),
    tpFingerEdge([0,h],[0,-1],h,[-1,0],el,f,t,pads.l||0).slice(0,-1));
  return pts;
}
var TPLS=[
 {id:'coaster',n:'Bardak altlığı',d:'Yuvarlak, içinde gravür halkası',p:[['d','Çap',90],['r','Halka kenar mesafesi',8]],
  gen:function(v){var T=through(),o=[],c=v.d/2;
   o.push(tpCircle(c,c,v.d,'Altlık dış',cut('outside',T,true)));
   if(v.d-2*v.r>10)o.push(tpCircle(c,c,v.d-2*v.r,'Halka gravür',cut('online',Math.min(0.8,S.work.t),false)));return o;}},
 {id:'keyring',n:'Anahtarlık',d:'Yuvarlatılmış, delikli, yazılı',p:[['w','Genişlik',60],['h','Yükseklik',25],['t','Yazı','AD'],['s','Yazı boyu',8]],
  gen:function(v){var T=through(),o=[];
   o.push(tpPath(tpRound(v.w,v.h,Math.min(8,v.h/3)),'Anahtarlık dış',cut('outside',T,true)));
   o.push(tpCircle(v.h/2,v.h/2,Math.min(5,v.h*0.3),'Delik',cut('inside',T,false)));
   var tx=tpText(String(v.t||'AD'),Math.min(v.s,v.h*0.6),v.h+(v.w-v.h)/2,v.h/2,'h:futural',cut('online',Math.min(0.6,S.work.t),false));if(tx)o.push(tx);return o;}},
 {id:'sign',n:'İsimlik / kapı levhası',d:'Çerçeveli, iki delikli',p:[['w','Genişlik',150],['h','Yükseklik',50],['t','Yazı','AHMET'],['s','Yazı boyu',20]],
  gen:function(v){var T=through(),o=[];
   o.push(tpPath(tpRound(v.w,v.h,6),'Levha dış',cut('outside',T,true)));
   o.push(tpPath(tpRound(v.w-10,v.h-10,3).map(function(p){return [p[0]+5,p[1]+5];}),'Çerçeve gravür',cut('online',Math.min(0.5,S.work.t),false)));
   o.push(tpCircle(10,v.h/2,4,'Delik 1',cut('inside',T,false)));o.push(tpCircle(v.w-10,v.h/2,4,'Delik 2',cut('inside',T,false)));
   var tx=tpText(String(v.t||'İSİM'),Math.min(v.s,v.h*0.55),v.w/2,v.h/2,'h:futural',cut('online',Math.min(0.8,S.work.t),false));if(tx)o.push(tx);return o;}},
 {id:'frame',n:'Resim çerçevesi',d:'Dışı ve penceresi kesilir',p:[['w','Dış genişlik',200],['h','Dış yükseklik',150],['b','Çerçeve kalınlığı',25]],
  gen:function(v){var T=through(),o=[];
   o.push(tpPath(tpRound(v.w,v.h,4),'Çerçeve dış',cut('outside',T,true)));
   var iw=v.w-2*v.b,ih=v.h-2*v.b;if(iw>5&&ih>5)o.push(tpPath([[v.b,v.b],[v.b+iw,v.b],[v.b+iw,v.b+ih],[v.b,v.b+ih]],'Pencere',cut('inside',T,false)));return o;}},
 {id:'rrect',n:'Yuvarlak köşeli dikdörtgen',d:'Köşe yarıçapı ayarlı',p:[['w','Genişlik',100],['h','Yükseklik',60],['r','Köşe yarıçapı',10]],
  gen:function(v){return [tpPath(tpRound(v.w,v.h,v.r),'Yuvarlak köşeli',cut('outside',through(),true))];}},
 {id:'star',n:'Yıldız',d:'Uç sayısı ve iç oran ayarlı',p:[['n','Uç sayısı',5],['d','Çap',80],['k','İç/dış oranı',0.45]],
  gen:function(v){var n=Math.max(3,Math.round(v.n)),R=v.d/2,r=R*Math.min(0.95,Math.max(0.1,v.k)),pts=[],i;
   for(i=0;i<n*2;i++){var a=Math.PI/2+Math.PI*i/n,rr=i%2?r:R;pts.push([R+rr*Math.cos(a),R+rr*Math.sin(a)]);}
   return [tpPath(pts,'Yıldız',cut('outside',through(),true))];}},
 {id:'heart',n:'Kalp',d:'',p:[['w','Genişlik',80]],
  gen:function(v){var pts=[],i,k=v.w/32;for(i=0;i<80;i++){var t=2*Math.PI*i/80;pts.push([16*Math.pow(Math.sin(t),3)*k,(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))*k]);}
   return [tpPath(pts,'Kalp',cut('outside',through(),true))];}},
 {id:'gear',n:'Dişli',d:'Trapez dişli, merkez delikli',p:[['n','Diş sayısı',16],['d','Dış çap',70],['h','Merkez delik',8]],
  gen:function(v){var n=Math.max(6,Math.round(v.n)),R=v.d/2,m=v.d/(n+2),tooth=Math.min(R*0.35,2.25*m),Ri=R-tooth,pts=[],i,step=2*Math.PI/n,o=[];
   for(i=0;i<n;i++){var a=i*step;pts.push([R+Ri*Math.cos(a),R+Ri*Math.sin(a)],[R+R*Math.cos(a+step*0.2),R+R*Math.sin(a+step*0.2)],[R+R*Math.cos(a+step*0.45),R+R*Math.sin(a+step*0.45)],[R+Ri*Math.cos(a+step*0.65),R+Ri*Math.sin(a+step*0.65)]);}
   o.push(tpPath(pts,'Dişli',cut('outside',through(),true)));if(v.h>0.5)o.push(tpCircle(R,R,v.h,'Dişli deliği',cut('inside',through(),false)));return o;}},
 {id:'box',n:'Kutu (parmak geçmeli)',d:'Kapaksız, 5 parça, ayrı ayrı kesilir',p:[['w','İç genişlik',100],['d','İç derinlik',70],['h','İç yükseklik',50],['t','Malzeme kalınlığı',12],['f','Parmak genişliği',15],['k','Kapak ekle (1/0)',0]],
  gen:function(v){
   var Wi=v.w,Di=v.d,Hi=v.h,t=Math.max(1,v.t),f=Math.max(4,v.f),H=Hi+t,T=through(),o=[];
   var front=tpPanel(Wi,H,'s','t','f','t',f,t);
   var back=tpPanel(Wi,H,'s','t','f','t',f,t);
   var side=tpPanel(Di+2*t,H,'s','s','f','s',f,t,{b:t});
   var side2=tpPanel(Di+2*t,H,'s','s','f','s',f,t,{b:t});
   var base=tpPanel(Wi,Di,'t','t','t','t',f,t);
   var parts=[[front,'Ön'],[back,'Arka'],[side,'Sağ yan'],[side2,'Sol yan'],[base,'Taban']].concat(v.k>=1?[[[[0,0],[Wi+2*t,0],[Wi+2*t,Di+2*t],[0,Di+2*t]],'Kapak']]:[]),x=0,y=0,rowH=0,maxW=Math.max(S.work.w-20,Wi);
   parts.forEach(function(pp){
     var b0=pp[0].reduce(function(a,q){return [Math.min(a[0],q[0]),Math.min(a[1],q[1]),Math.max(a[2],q[0]),Math.max(a[3],q[1])];},[1e18,1e18,-1e18,-1e18]),pw=b0[2]-b0[0],ph=b0[3]-b0[1];
     if(x>0&&x+pw>maxW){x=0;y+=rowH+10;rowH=0;}
     o.push(tpPath(pp[0].map(function(q){return [q[0]-b0[0]+x,q[1]-b0[1]+y];}),pp[1],cut('outside',T,false)));
     x+=pw+10;rowH=Math.max(rowH,ph);
   });
   return o;}}
];
function tpMulti(subs,name,cutO){
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  subs.forEach(function(sp){sp.pts.forEach(function(p){mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);mny=Math.min(mny,p[1]);mxy=Math.max(mxy,p[1]);});});
  if(mnx>1e17)return null;
  var w=Math.max(1e-6,mxx-mnx),h=Math.max(1e-6,mxy-mny);
  var s=newShape('path',mnx,mny,w,h,{name:name,sub:subs.map(function(sp){return {closed:sp.closed!==false,pts:sp.pts.map(function(p){return [(p[0]-mnx)/w,(p[1]-mny)/h];})};})});
  s.cut=cutO;return s;
}
function tpCirc(cx,cy,r,n){var o=tpArc(cx,cy,r,0,2*Math.PI,n||40);o.pop();return o;}
function tpRot(pts,cx,cy,a){var c=Math.cos(a),s=Math.sin(a);return pts.map(function(p){var x=p[0]-cx,y=p[1]-cy;return [cx+x*c-y*s,cy+x*s+y*c];});}
function tpBar(x0,y0,x1,y1,w){var dx=x1-x0,dy=y1-y0,l=Math.hypot(dx,dy)||1,nx=-dy/l*w/2,ny=dx/l*w/2;return [[x0+nx,y0+ny],[x1+nx,y1+ny],[x1-nx,y1-ny],[x0-nx,y0-ny]];}
function tpBool(subj,clip,op){
  var K=1000,c=new ClipperLib.Clipper(),sol=new ClipperLib.Paths();
  function cv(r){return r.map(function(p){return {X:Math.round(p[0]*K),Y:Math.round(p[1]*K)};});}
  c.AddPaths(subj.map(cv),ClipperLib.PolyType.ptSubject,true);
  if(clip&&clip.length)c.AddPaths(clip.map(cv),ClipperLib.PolyType.ptClip,true);
  c.Execute(op==='diff'?ClipperLib.ClipType.ctDifference:ClipperLib.ClipType.ctUnion,sol,ClipperLib.PolyFillType.pftNonZero,ClipperLib.PolyFillType.pftNonZero);
  return sol.map(function(r){return r.map(function(p){return [p.X/K,p.Y/K];});}).filter(function(r){return r.length>=3;});
}
function tpTextSubs(str,size,cx,cy,font,maxW){
  var s=tpText(str,size,cx,cy,font||'h:futural',cut('online',1,false),maxW);
  return s?CNC.shapeSubpaths(s).map(function(sp){return {closed:sp.closed,pts:sp.pts};}):[];
}
var TPLCATS=[['all','Hepsi'],['shape','Şekiller'],['svg','SVG çizimler'],['text','Yazı / font'],['mine','Benim'],['sign','Tabela'],['home','Ev'],['gift','Süs'],['game','Oyun'],['shop','Atölye'],['box','Kutu']];
var TPLCAT={coaster:'home',keyring:'gift',sign:'sign',frame:'home',rrect:'shop',star:'gift',heart:'gift',gear:'shop',box:'box'};
function tpAdd(id,cat,n,d,p,gen){TPLS.push({id:id,n:n,d:d,p:p,gen:gen});TPLCAT[id]=cat;}
tpAdd('welcome','sign','Hoş geldin / adres tabelası','İki satır yazılı, çerçeveli, iki delikli',[['w','Genişlik',300],['h','Yükseklik',120],['a','1. satır','HOŞ GELDİN'],['b','2. satır (boş olabilir)','']],
 function(v){var T=through(),o=[],tx=[v.a||'',v.b||''].filter(function(x){return String(x).trim();}).join('\n');
  o.push(tpPath(tpRound(v.w,v.h,10),'Tabela dış',cut('outside',T,true)));
  o.push(tpPath(tpRound(v.w-14,v.h-14,5).map(function(p){return [p[0]+7,p[1]+7];}),'Çerçeve gravür',cut('online',Math.min(0.5,S.work.t),false)));
  o.push(tpCircle(14,v.h/2,5,'Delik 1',cut('inside',T,false)));o.push(tpCircle(v.w-14,v.h/2,5,'Delik 2',cut('inside',T,false)));
  var t=tpText(tx||' ',Math.min(v.h*0.3,40),v.w/2,v.h/2,'h:rowmans',cut('online',Math.min(0.8,S.work.t),false),v.w-60);if(t)o.push(t);return o;});
tpAdd('layered','sign','Katmanlı isim','Harfler + altına yapıştırılacak taban parçası',[['t','İsim','AYŞE'],['s','Harf boyu',70],['pad','Taban payı',6]],
 function(v){var T=through(),o=[],tx=tpText(String(v.t||'AD'),v.s,0,0,'sansb',cut('outside',T,false));if(!tx)return o;
  tx.name='Üst katman harfler';o.push(tx);
  var P=CNC.shapeOffset(tx,Math.max(1,v.pad)),d=P.length?CNC.pathsToShapeData(P):null;
  if(d){var b=newShape('path',d.x,d.y-d.h-10,d.w,d.h,{name:'Alt katman taban',sub:d.sub});b.cut=cut('outside',T,true);o.push(b);}return o;});
tpAdd('tag','sign','Hediye etiketi','Köşesi kesik, delikli, yazılı',[['w','Genişlik',80],['h','Yükseklik',40],['t','Yazı','SANA']],
 function(v){var T=through(),c=v.h*0.3,o=[];
  o.push(tpPath([[c,0],[v.w,0],[v.w,v.h],[c,v.h],[0,v.h-c],[0,c]],'Etiket dış',cut('outside',T,true)));
  o.push(tpCircle(c*0.9,v.h/2,4,'Delik',cut('inside',T,false)));
  var t=tpText(String(v.t||''),v.h*0.3,(v.w+c)/2+2,v.h/2,'h:futural',cut('online',Math.min(0.6,S.work.t),false),v.w-c-14);if(t)o.push(t);return o;});
tpAdd('bookmark','sign','Kitap ayracı','Uzun, delikli, yazılı',[['w','Genişlik',35],['h','Uzunluk',140],['t','Yazı','KİTAP']],
 function(v){var T=through(),o=[];
  o.push(tpPath(tpRound(v.w,v.h,v.w/2.5),'Ayraç dış',cut('outside',T,true)));
  o.push(tpCircle(v.w/2,v.h-9,4,'Delik',cut('inside',T,false)));
  var t=tpText(String(v.t||''),8,v.w/2,v.h*0.45,'h:futural',cut('online',Math.min(0.6,S.work.t),false),v.w-8);if(t)o.push(t);return o;});
tpAdd('hexcoaster','home','Altıgen altlık','İç çizgi gravürlü',[['d','Köşeler arası çap',100],['r','Çizgi mesafesi',8]],
 function(v){var T=through(),R=v.d/2,hx=function(r){var a=[],i;for(i=0;i<6;i++)a.push([R+r*Math.cos(i*Math.PI/3),R+r*Math.sin(i*Math.PI/3)]);return a;},o=[];
  o.push(tpPath(hx(R),'Altlık dış',cut('outside',T,true)));
  if(v.r>1&&R-v.r*1.2>10)o.push(tpPath(hx(R-v.r*1.15),'Çizgi gravür',cut('online',Math.min(0.8,S.work.t),false)));return o;});
tpAdd('sqcoaster','home','Kare altlık','Yuvarlak köşeli',[['w','Kenar',100],['r','Köşe yarıçapı',10],['g','Çizgi mesafesi',8]],
 function(v){var T=through(),o=[];
  o.push(tpPath(tpRound(v.w,v.w,v.r),'Altlık dış',cut('outside',T,true)));
  if(v.g>1&&v.w-2*v.g>10)o.push(tpPath(tpRound(v.w-2*v.g,v.w-2*v.g,Math.max(1,v.r-v.g)).map(function(p){return [p[0]+v.g,p[1]+v.g];}),'Çizgi gravür',cut('online',Math.min(0.8,S.work.t),false)));return o;});
tpAdd('board','home','Servis / kesme tahtası','Tutacak deliği ve istersen oluklu',[['w','Genişlik',400],['h','Yükseklik',250],['r','Köşe yarıçapı',30],['g','Olukla (1/0)',1]],
 function(v){var T=through(),o=[];
  o.push(tpPath(tpRound(v.w,v.h,v.r),'Tahta dış',cut('outside',T,true)));
  o.push(tpPath(tpRound(80,16,8).map(function(p){return [p[0]+28,p[1]+v.h/2-8];}),'Tutacak deliği',cut('inside',T,false)));
  if(v.g>=1)o.push(tpPath(tpRound(v.w-130,v.h-50,Math.max(5,v.r-15)).map(function(p){return [p[0]+100,p[1]+25];}),'Meyve suyu olukları',cut('online',Math.min(4,S.work.t/2),false)));return o;});
tpAdd('tray','home','Tepsi','İki tutma yeri ve içi çukur',[['w','Genişlik',400],['h','Yükseklik',260],['r','Köşe yarıçapı',30],['c','Çukur derinliği',6]],
 function(v){var T=through(),o=[],m=22;
  o.push(tpPath(tpRound(v.w,v.h,v.r),'Tepsi dış',cut('outside',T,true)));
  o.push(tpPath(tpRound(22,110,11).map(function(p){return [p[0]+10,p[1]+v.h/2-55];}),'Tutma yeri 1',cut('inside',T,false)));
  o.push(tpPath(tpRound(22,110,11).map(function(p){return [p[0]+v.w-32,p[1]+v.h/2-55];}),'Tutma yeri 2',cut('inside',T,false)));
  if(v.c>0.5)o.push(tpPath(tpRound(v.w-110,v.h-2*m,Math.max(5,v.r-m)).map(function(p){return [p[0]+55,p[1]+m];}),'İç çukur',cut('pocket',Math.min(v.c,Math.max(1,S.work.t-3)),false)));return o;});
tpAdd('tealight','home','Mum tutucu (tealight)','Yan yana cepli blok',[['n','Mum sayısı',3],['d','Mum çapı',40],['k','Cep derinliği',10],['s','Kenar boşluğu',12]],
 function(v){var T=through(),n=Math.max(1,Math.round(v.n)),o=[],W=n*v.d+(n+1)*v.s,H=v.d+2*v.s,i;
  o.push(tpPath(tpRound(W,H,Math.min(12,H/4)),'Blok dış',cut('outside',T,true)));
  for(i=0;i<n;i++)o.push(tpCircle(v.s+v.d/2+i*(v.d+v.s),H/2,v.d,'Mum cebi '+(i+1),cut('pocket',Math.min(v.k,Math.max(1,S.work.t-3)),false)));return o;});
tpAdd('clock','home','Duvar saati kadranı','Rakamlar, çizgiler, mekanizma deliği',[['d','Çap',250],['h','Mekanizma deliği',8],['m','Dakika çizgileri (1/0)',1]],
 function(v){var T=through(),R=v.d/2,o=[],i,ticks=[],nums=[];
  o.push(tpCircle(R,R,v.d,'Kadran dış',cut('outside',T,true)));
  o.push(tpCircle(R,R,v.h,'Mekanizma deliği',cut('inside',T,false)));
  for(i=0;i<60;i++){var a=Math.PI/2-i*Math.PI/30,hr=i%5===0;if(!hr&&v.m<1)continue;var r0=hr?R*0.86:R*0.92,r1=R*0.96;ticks.push({closed:false,pts:[[R+r0*Math.cos(a),R+r0*Math.sin(a)],[R+r1*Math.cos(a),R+r1*Math.sin(a)]]});}
  var tk=tpMulti(ticks,'Çizgiler',cut('online',Math.min(0.5,S.work.t),false));if(tk)o.push(tk);
  for(i=1;i<=12;i++){var b=Math.PI/2-i*Math.PI/6;tpTextSubs(String(i),v.d*0.075,R+R*0.72*Math.cos(b),R+R*0.72*Math.sin(b),'h:rowmans').forEach(function(sp){nums.push(sp);});}
  var nm=tpMulti(nums,'Rakamlar',cut('online',Math.min(0.8,S.work.t),false));if(nm)o.push(nm);return o;});
tpAdd('keyrack','home','Anahtarlık panosu','Kanca delikleri ve yazı',[['w','Genişlik',250],['h','Yükseklik',70],['n','Kanca sayısı',5],['t','Yazı','ANAHTARLIK']],
 function(v){var T=through(),n=Math.max(1,Math.round(v.n)),o=[],i;
  o.push(tpPath(tpRound(v.w,v.h,8),'Pano dış',cut('outside',T,true)));
  for(i=0;i<n;i++)o.push(tpCircle(35+(v.w-70)*(n>1?i/(n-1):0.5),v.h*0.32,8,'Kanca deliği '+(i+1),cut('inside',T,false)));
  o.push(tpCircle(14,v.h*0.78,5,'Vida 1',cut('inside',T,false)));o.push(tpCircle(v.w-14,v.h*0.78,5,'Vida 2',cut('inside',T,false)));
  var t=tpText(String(v.t||''),12,v.w/2,v.h*0.78,'h:futural',cut('online',Math.min(0.6,S.work.t),false),v.w-60);if(t)o.push(t);return o;});
tpAdd('ornament','gift','Yılbaşı süsü (yuvarlak)','Delikli, halka ve yazı gravürlü',[['d','Çap',90],['t','Yazı','2026']],
 function(v){var T=through(),R=v.d/2,o=[];
  o.push(tpCircle(R,R,v.d,'Süs dış',cut('outside',T,true)));
  o.push(tpCircle(R,v.d-7,4,'Askı deliği',cut('inside',T,false)));
  o.push(tpCircle(R,R,v.d-16,'Halka gravür',cut('online',Math.min(0.6,S.work.t),false)));
  var t=tpText(String(v.t||''),v.d*0.16,R,R-2,'h:futural',cut('online',Math.min(0.6,S.work.t),false),v.d*0.6);if(t)o.push(t);return o;});
tpAdd('snowflake','gift','Kar tanesi','Altı kollu, dallı, askı delikli',[['r','Yarıçap',60],['w','Kol kalınlığı',10]],
 function(v){var R=v.r,pl=[],i;
  for(i=0;i<6;i++){var a=Math.PI/2+i*Math.PI/3,cx=R,cy=R,
    ex=cx+R*Math.cos(a),ey=cy+R*Math.sin(a);pl.push(tpBar(cx,cy,ex,ey,v.w));
    [0.4,0.68].forEach(function(f){var bx=cx+R*f*Math.cos(a),by=cy+R*f*Math.sin(a),bl=R*(f<0.5?0.32:0.22);
      [-1,1].forEach(function(sg){var b2=a+sg*Math.PI/4;pl.push(tpBar(bx,by,bx+bl*Math.cos(b2),by+bl*Math.sin(b2),v.w*0.8));});});}
  pl.push(tpCirc(R,R,v.w*1.1,6));
  var rings=tpBool(pl,null,'union').filter(function(r){var a=0,k;for(k=0;k<r.length;k++){var q=r[(k+1)%r.length];a+=r[k][0]*q[1]-q[0]*r[k][1];}return Math.abs(a)/2>R*R*0.07||a>0;}),o=[],sh=tpMulti(rings.map(function(r){return {closed:true,pts:r};}),'Kar tanesi',cut('outside',through(),true));
  if(sh)o.push(sh);o.push(tpCircle(R,R+R*0.92,Math.min(4,v.w*0.4),'Askı deliği',cut('inside',through(),false)));return o;});
tpAdd('tree','gift','Noel ağacı','Tek parça siluet',[['w','Genişlik',80],['h','Yükseklik',110]],
 function(v){var th=v.h*0.1,tw=v.w*0.14,seg=(v.h-th)/2.4,cx=v.w/2,R=[[tw/2,0],[tw/2,th]],k;
  for(k=0;k<3;k++){var bw=v.w/2*Math.pow(0.75,k),by=th+k*0.7*seg;R.push([bw,by]);if(k<2)R.push([bw*0.3,by+0.7*seg]);}
  R.push([0,th+2.4*seg]);
  var pts=R.map(function(p){return [cx+p[0],p[1]];}),left=R.slice(1,-1).reverse().map(function(p){return [cx-p[0],p[1]];}),first=[cx-tw/2,0];
  return [tpPath(pts.concat(left,[first]),'Noel ağacı',cut('outside',through(),true))];});
tpAdd('moon','gift','Hilal','Dairenin oyulmasıyla',[['r','Yarıçap',50],['k','Kalınlık oranı',0.3]],
 function(v){var R=v.r,k=Math.min(0.6,Math.max(0.12,v.k)),A=tpCirc(R,R,R,72),B=tpCirc(R+R*k*1.2,R+R*0.1,R*(1-k*0.9),72),rings=tpBool([A],[B],'diff');
  var sh=tpMulti(rings.map(function(r){return {closed:true,pts:r};}),'Hilal',cut('outside',through(),true));return sh?[sh]:[];});
tpAdd('chess','game','Satranç tahtası','Koyu kareler cep, kenarlı',[['s','Kare boyu',30],['m','Kenar',14],['k','Cep derinliği',1.5]],
 function(v){var T=through(),o=[],sq=[],i,j,W=8*v.s+2*v.m;
  o.push(tpPath(tpRound(W,W,6),'Tahta dış',cut('outside',T,true)));
  for(i=0;i<8;i++)for(j=0;j<8;j++)if((i+j)%2===0){var x=v.m+i*v.s,y=v.m+j*v.s;sq.push({closed:true,pts:[[x,y],[x+v.s,y],[x+v.s,y+v.s],[x,y+v.s]]});}
  var d=tpMulti(sq,'Koyu kareler',cut('pocket',Math.min(v.k,Math.max(0.5,S.work.t-2)),false));if(d)o.push(d);return o;});
tpAdd('ttt','game','XOX (tic-tac-toe)','Gravürlü tahta, 5 X ve 5 O taş',[['s','Tahta kenarı',120],['p','Taş boyu',32]],
 function(v){var T=through(),o=[],s=v.s,m=s*0.1,ln=[],i;
  o.push(tpPath(tpRound(s,s,8),'Tahta dış',cut('outside',T,true)));
  [1,2].forEach(function(k){ln.push({closed:false,pts:[[s*k/3,m],[s*k/3,s-m]]});ln.push({closed:false,pts:[[m,s*k/3],[s-m,s*k/3]]});});
  var g=tpMulti(ln,'Izgara gravür',cut('online',Math.min(1.5,S.work.t/2),false));if(g)o.push(g);
  for(i=0;i<5;i++){o.push(tpCircle(v.p/2+i*(v.p+6),-v.p-10+v.p/2,v.p,'O taşı '+(i+1),cut('outside',T,false)));
    var cx=v.p/2+i*(v.p+6),cy=-2*v.p-18+v.p/2,a=v.p*0.36,w=v.p*0.24,X=tpBool([tpBar(cx-a,cy-a,cx+a,cy+a,w),tpBar(cx-a,cy+a,cx+a,cy-a,w)],null,'union')[0];
    if(X)o.push(tpPath(X,'X taşı '+(i+1),cut('outside',T,false)));}return o;});
tpAdd('ruler','shop','Cetvel','Mm ve cm çizgileri, rakamlı',[['l','Uzunluk',150],['h','Genişlik',25]],
 function(v){var T=through(),o=[],tk=[],nums=[],i,L=Math.round(v.l);
  o.push(tpPath(tpRound(L+10,v.h,2),'Cetvel dış',cut('outside',T,true)));
  for(i=0;i<=L;i++){var len=i%10===0?9:(i%5===0?6:3.5);tk.push({closed:false,pts:[[5+i,v.h],[5+i,v.h-len]]});if(i%10===0&&i>0&&i<L)tpTextSubs(String(i/10),3.5,5+i,v.h-14,'h:futural').forEach(function(sp){nums.push(sp);});}
  var t=tpMulti(tk,'Çizgiler',cut('online',Math.min(0.4,S.work.t),false));if(t)o.push(t);
  var n=tpMulti(nums,'Rakamlar',cut('online',Math.min(0.4,S.work.t),false));if(n)o.push(n);return o;});
tpAdd('pegboard','shop','Delikli plaka','Düzenli delik ızgarası',[['nx','Yatay delik',6],['ny','Dikey delik',4],['d','Delik çapı',6],['s','Delik aralığı',25]],
 function(v){var T=through(),nx=Math.max(1,Math.round(v.nx)),ny=Math.max(1,Math.round(v.ny)),o=[],hs=[],i,j,W=(nx-1)*v.s+2*v.s*0.8,H=(ny-1)*v.s+2*v.s*0.8;
  o.push(tpPath(tpRound(W,H,6),'Plaka dış',cut('outside',T,true)));
  for(i=0;i<nx;i++)for(j=0;j<ny;j++)hs.push({closed:true,pts:tpCirc(v.s*0.8+i*v.s,v.s*0.8+j*v.s,v.d/2,24)});
  var h=tpMulti(hs,'Delikler',cut('inside',T,false));if(h)o.push(h);return o;});

/* ---------- Temel şekiller, SVG çizimler ve yazı şablonları ---------- */
var TCUT=[['cut','Dışını kes (parça çıkar)'],['pocket','İçini oy (cep)'],['engrave','Sadece çizgi gravür'],['inside','İçini kes (delik)']];
function tcut(k){
  if(k==='pocket')return cut('pocket',Math.min(1,S.work.t),false);
  if(k==='engrave')return cut('online',Math.min(0.8,S.work.t),false);
  if(k==='inside')return cut('inside',through(),false);
  return cut('outside',through(),true);
}
function tpPoly(n,w,h,rot){var pts=[],i;for(i=0;i<n;i++){var a=Math.PI/2+(rot||0)+2*Math.PI*i/n;pts.push([Math.cos(a),Math.sin(a)]);}
  var mnx=Math.min.apply(null,pts.map(function(p){return p[0];})),mxx=Math.max.apply(null,pts.map(function(p){return p[0];})),mny=Math.min.apply(null,pts.map(function(p){return p[1];})),mxy=Math.max.apply(null,pts.map(function(p){return p[1];}));
  return pts.map(function(p){return [(p[0]-mnx)/(mxx-mnx)*w,(p[1]-mny)/(mxy-mny)*h];});}
tpAdd('shape','shape','Temel şekil','Daire, üçgen, çokgen, ok, artı, kapsül ve konuşma balonu',[['k','Şekil','rect',[['rect','Dikdörtgen'],['ellipse','Daire / elips'],['tri','Üçgen'],['diamond','Baklava'],['poly','Düzgün çokgen'],['cross','Artı'],['arrow','Ok'],['slot','Kapsül (oblong)'],['semi','Yarım daire'],['trap','Yamuk'],['bubble','Konuşma balonu'],['ring','Halka']]],
  ['w','Genişlik',80],['h','Yükseklik',50],['n','Çokgen kenar sayısı',6],['r','Köşe yarıçapı',6],['c','Kesim','cut',TCUT]],
 function(v){var w=Math.max(1,v.w),h=Math.max(1,v.h),k=v.k,c=tcut(v.c),pts,n=Math.max(3,Math.round(v.n)),o=[];
  if(k==='ellipse'){var e=newShape('ellipse',0,0,w,h,{name:'Daire / elips'});e.cut=c;return [e];}
  if(k==='ring'){var d=Math.min(w,h);o.push(tpCircle(d/2,d/2,d,'Halka dış',tcut('cut')));o.push(tpCircle(d/2,d/2,d*0.55,'Halka iç',tcut('inside')));return o;}
  if(k==='tri')pts=[[0,0],[w,0],[w/2,h]];
  else if(k==='diamond')pts=[[w/2,0],[w,h/2],[w/2,h],[0,h/2]];
  else if(k==='poly')pts=tpPoly(n,w,h,0);
  else if(k==='cross'){var a=Math.min(w,h)/3,x0=(w-a)/2,x1=(w+a)/2,y0=(h-a)/2,y1=(h+a)/2;pts=[[x0,0],[x1,0],[x1,y0],[w,y0],[w,y1],[x1,y1],[x1,h],[x0,h],[x0,y1],[0,y1],[0,y0],[x0,y0]];}
  else if(k==='arrow'){var hd=Math.min(w*0.4,h),sh=h/3;pts=[[0,h/2-sh/2],[w-hd,h/2-sh/2],[w-hd,0],[w,h/2],[w-hd,h],[w-hd,h/2+sh/2],[0,h/2+sh/2]];}
  else if(k==='slot')pts=tpRound(w,h,Math.min(w,h)/2);
  else if(k==='semi'){pts=tpArc(w/2,0,1,0,Math.PI,40).map(function(p){return [(p[0]-w/2)/1*0+w/2+(p[0]-w/2)*w/2,p[1]*h];});pts=[];var i;for(i=0;i<=40;i++){var an=Math.PI*i/40;pts.push([w/2+Math.cos(an)*w/2,Math.sin(an)*h]);}}
  else if(k==='trap')pts=[[0,0],[w,0],[w*0.8,h],[w*0.2,h]];
  else if(k==='bubble'){var bh=h*0.78,body=tpRound(w,bh,Math.min(v.r,bh/2)).map(function(p){return [p[0],p[1]+h-bh];}),tail=[[w*0.18,h-bh+1],[w*0.18,0],[w*0.42,h-bh+1]],u=tpBool([body,tail],null,'union');pts=u.length?u[0]:body;}
  else pts=tpRound(w,h,Math.min(v.r,Math.min(w,h)/2));
  return [tpPath(pts,'Şekil',c)];});
function svgPolar(fn,n){var d='',i;for(i=0;i<n;i++){var a=2*Math.PI*i/n,r=fn(a);d+=(i?'L':'M')+(50+r*Math.cos(a)).toFixed(2)+' '+(50-r*Math.sin(a)).toFixed(2);}return d+'Z';}
function svgStar(cx,cy,R,r,n){var d='',i;for(i=0;i<n*2;i++){var a=Math.PI/2+Math.PI*i/n,q=i%2?r:R;d+=(i?'L':'M')+(cx+q*Math.cos(a)).toFixed(2)+' '+(cy-q*Math.sin(a)).toFixed(2);}return d+'Z';}
function svgCirc(cx,cy,r){return 'M'+(cx-r)+' '+cy+' a'+r+' '+r+' 0 1 0 '+(2*r)+' 0 a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0 Z';}
var SVGLIB=[
 ['flower','Çiçek','Altı yapraklı, orta delikli',svgPolar(function(a){return 36+12*Math.cos(6*a);},180)+' '+svgCirc(50,50,8),80],
 ['sun','Güneş','Işınlı güneş, ortası oyuk',svgPolar(function(a){var k=(a*12/(2*Math.PI))%1;return k<0.5?46:30;},240)+' '+svgCirc(50,50,14),80],
 ['butterfly','Kelebek','Simetrik kelebek','M50 30 C40 4 6 4 8 36 C10 54 30 58 44 52 C30 60 22 82 34 92 C44 98 50 80 50 62 C50 80 56 98 66 92 C78 82 70 60 56 52 C70 58 90 54 92 36 C94 4 60 4 50 30 Z',80],
 ['plane','Uçak','Üstten görünüş','M50 4 C54 4 56 10 56 16 L56 38 L94 58 L94 68 L56 58 L56 80 L68 90 L68 96 L50 92 L32 96 L32 90 L44 80 L44 58 L6 68 L6 58 L44 38 L44 16 C44 10 46 4 50 4 Z',80],
 ['pine','Çam ağacı','Üç kat zikzaklı','M50 4 L72 34 L62 34 L82 62 L66 62 L90 90 L56 90 L56 98 L44 90 L10 90 L34 62 L18 62 L38 34 L28 34 Z',60],
 ['cactus','Kaktüs','','M42 96 L42 70 C30 72 22 66 22 54 L22 40 C22 36 30 36 30 40 L30 52 C30 58 36 60 42 60 L42 24 C42 14 58 14 58 24 L58 50 C64 50 70 48 70 42 L70 34 C70 30 78 30 78 34 L78 44 C78 58 68 62 58 62 L58 96 Z',50],
 ['glass','Kadeh','','M20 8 L80 8 C80 40 66 56 54 58 L54 86 L72 90 L72 94 L28 94 L28 90 L46 86 L46 58 C34 56 20 40 20 8 Z',50],
 ['bell','Çan','Ayrı dil parçasıyla','M50 6 C56 6 58 10 58 14 C74 18 80 34 80 52 C80 66 86 72 92 78 L92 84 L8 84 L8 78 C14 72 20 66 20 52 C20 34 26 18 42 14 C42 10 44 6 50 6 Z M40 90 L60 90 C60 98 40 98 40 90 Z',50],
 ['mountain','Dağ','İki zirveli','M2 92 L34 30 L52 60 L66 40 L98 92 Z',90],
 ['moonstar','Ay ve yıldız','Hilal + yıldız (ayrı parça)','M56 6 C26 10 6 34 12 62 C18 88 50 98 76 84 C52 82 36 62 40 40 C42 24 50 12 56 6 Z '+svgStar(80,28,14,6,5),70],
 ['house','Ev','Çatılı ev, kapı oyuklu','M8 50 L50 12 L92 50 L82 50 L82 92 L18 92 L18 50 Z M42 92 L42 64 L58 64 L58 92 Z',60],
 ['tree','Ağaç','Yuvarlak taçlı ağaç','M50 6 C70 4 88 22 80 44 C90 60 74 78 56 72 L56 94 L44 94 L44 72 C26 78 10 60 20 44 C12 22 30 4 50 6 Z',70],
 ['cat','Kedi başı','Kulaklı kedi silueti, gözleri oyuk','M16 12 L36 32 C46 29 54 29 64 32 L84 12 L88 56 C88 80 70 94 50 94 C30 94 12 80 12 56 Z M30 54 a6 8 0 1 0 12 0 a6 8 0 1 0 -12 0 Z M58 54 a6 8 0 1 0 12 0 a6 8 0 1 0 -12 0 Z',70],
 ['fish','Balık','Gözlü balık','M6 50 C22 18 56 18 72 42 L94 20 L94 80 L72 58 C56 82 22 82 6 50 Z M24 44 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 Z',80],
 ['cloud','Bulut','','M26 80 C6 80 4 52 26 50 C26 28 58 20 66 44 C82 36 98 54 88 68 C98 80 86 80 80 80 Z',80],
 ['leaf','Yaprak','','M50 94 C16 72 10 38 50 6 C90 38 84 72 50 94 Z',60],
 ['paw','Pati','Dört parmak ve ayak tabanı','M50 50 C68 50 80 68 78 80 C76 94 60 88 50 88 C40 88 24 94 22 80 C20 68 32 50 50 50 Z M10 46 a8 11 -15 1 0 16 0 a8 11 -15 1 0 -16 0 Z M30 24 a8 11 0 1 0 16 0 a8 11 0 1 0 -16 0 Z M54 24 a8 11 0 1 0 16 0 a8 11 0 1 0 -16 0 Z M74 46 a8 11 15 1 0 16 0 a8 11 15 1 0 -16 0 Z',60],
 ['bolt','Şimşek','','M58 4 L20 56 L44 56 L36 96 L80 40 L54 40 Z',50],
 ['drop','Damla','','M50 4 C70 34 84 50 84 66 C84 84 68 96 50 96 C32 96 16 84 16 66 C16 50 30 34 50 4 Z',50],
 ['bone','Kemik','','M22 30 C8 30 4 46 16 50 C6 58 14 72 26 68 C34 66 36 60 36 56 L64 56 C64 60 66 66 74 68 C86 72 94 58 84 50 C96 46 92 30 78 30 C70 30 64 36 64 42 L36 42 C36 36 30 30 22 30 Z',90],
 ['mug','Kupa','Kulplu kupa, kulp deliği oyuk','M10 20 L70 20 L70 84 C70 90 66 94 60 94 L20 94 C14 94 10 90 10 84 Z M70 32 L84 32 C94 32 96 42 96 52 C96 62 94 72 84 72 L70 72 L70 62 L82 62 C84 62 84 42 82 42 L70 42 Z',70],
 ['bird','Kuş','Kanatlı küçük kuş','M8 60 C20 40 40 34 56 38 C62 22 80 18 90 26 L96 30 L88 34 C88 48 80 64 66 74 L72 92 L56 80 C34 86 16 76 8 60 Z M70 30 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 Z',80],
 ['rocket','Roket','','M50 4 C66 18 72 44 68 70 L80 86 L80 96 L60 86 L40 86 L20 96 L20 86 L32 70 C28 44 34 18 50 4 Z M42 40 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 Z',45],
 ['key','Anahtar','','M22 6 C40 6 50 18 50 30 C50 38 46 44 40 48 L40 92 L30 92 L30 84 L22 84 L22 76 L30 76 L30 68 L22 68 L22 48 C14 44 6 38 6 30 C6 18 8 6 22 6 Z M22 26 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 Z',30],
 ['crown','Taç','','M6 78 L10 24 L34 50 L50 14 L66 50 L90 24 L94 78 Z',70],
 ['music','Nota','','M38 10 L90 4 L90 66 C90 76 82 82 74 82 C64 82 58 76 58 68 C58 60 66 54 76 54 C78 54 80 54 82 55 L82 22 L46 26 L46 78 C46 88 38 94 30 94 C20 94 14 88 14 80 C14 72 22 66 32 66 C34 66 36 66 38 67 Z',50]
];
SVGLIB.forEach(function(it){
  tpAdd('svg_'+it[0],'svg',it[1],(it[2]||'Basit SVG siluet'),[['w','Genişlik',it[4]],['c','Kesim','cut',TCUT]],function(v){
    var subs=svgSubs('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill-rule="evenodd" d="'+it[3]+'"/></svg>');
    return tpSvgShape(subs,v.w,it[1],tcut(v.c));});
});
function tpSvgShape(subs,wid,name,cutO){
  var mnx=1e18,mxx=-1e18,i;subs.forEach(function(sp){sp.pts.forEach(function(p){mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);});});
  var k=Math.max(1,wid)/Math.max(1e-6,mxx-mnx);
  var s=tpMulti(subs.map(function(sp){return {closed:sp.closed,pts:sp.pts.map(function(p){return [p[0]*k,p[1]*k];})};}),name,cutO);
  return s?[s]:[];
}
tpAdd('svgcode','svg','Kendi SVG kodun','SVG kodunu veya sadece path (d) verisini yapıştır',[['w','Genişlik',80],['c','Kesim','cut',TCUT],['s','SVG / path verisi','M10 90 L50 10 L90 90 Z M35 75 L65 75 L50 45 Z']],
 function(v){var s=String(v.s||'').trim();if(!s)return [];
  var svg=/^</.test(s)?s:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill-rule="evenodd" d="'+s.replace(/"/g,'')+'"/></svg>';
  var subs;try{subs=svgSubs(svg);}catch(e){return [];}
  return tpSvgShape(subs,v.w,'SVG çizim',tcut(v.c));});
var TFONTS=[['sansb','Sans kalın'],['sans','Sans ince'],['serifb','Serif kalın'],['h:futural','Tek çizgi: sade'],['h:rowmans','Tek çizgi: roman'],['h:scripts','Tek çizgi: el yazısı'],['h:timesr','Tek çizgi: serif'],['h:timesrb','Tek çizgi: serif kalın'],['h:timesi','Tek çizgi: serif italik'],['h:gothiceng','Tek çizgi: gotik'],['h:cursive','Tek çizgi: eğik el yazısı'],['h:scriptc','Tek çizgi: kaligrafi'],['h:futuram','Tek çizgi: sade kalın']];

tpAdd('border','shape','Kenar süsü / bordür','Dalga, zikzak, daire, kemer ve baklava dizisi (gravür çizgisi)',[['k','Desen','wave',[['wave','Dalga'],['zig','Zikzak'],['dots','Daireler'],['arch','Kemerler'],['dia','Baklava zinciri'],['step','Basamak (Yunan anahtarı)']]],['l','Uzunluk',200],['h','Yükseklik',12],['u','Desen aralığı',16],['c','Kesim','engrave',TCUT]],
 function(v){var L=Math.max(10,v.l),H=Math.max(2,v.h),U=Math.max(3,v.u),n=Math.max(1,Math.round(L/U)),u=L/n,subs=[],i,j;
  if(v.k==='wave'){var pts=[];for(j=0;j<=n*16;j++)pts.push([j*u/16,H/2+H/2*Math.sin(2*Math.PI*j/16)]);subs.push({closed:false,pts:pts});}
  else if(v.k==='zig'){var z=[];for(i=0;i<=n;i++){z.push([i*u,i%2?H:0]);}subs.push({closed:false,pts:z});}
  else if(v.k==='dots'){for(i=0;i<n;i++)subs.push({closed:true,pts:tpCirc(i*u+u/2,H/2,Math.min(H,u)*0.4,20)});}
  else if(v.k==='arch'){for(i=0;i<n;i++)subs.push({closed:false,pts:tpArc(i*u+u/2,0,u/2,0,Math.PI,16).map(function(q){return [q[0],q[1]*H/(u/2)];})});}
  else if(v.k==='dia'){for(i=0;i<n;i++)subs.push({closed:true,pts:[[i*u,H/2],[i*u+u/2,H],[i*u+u,H/2],[i*u+u/2,0]]});}
  else{var s=[];for(i=0;i<n;i++){var x=i*u;s.push([x,0],[x,H],[x+u*0.75,H],[x+u*0.75,H*0.3],[x+u*0.3,H*0.3],[x+u*0.3,H*0.65],[x+u*0.5,H*0.65]);}subs.push({closed:false,pts:s});}
  var r=tpMulti(subs,'Bordür',tcut(v.c==='cut'?'engrave':v.c));return r?[r]:[];});

tpAdd('caltest','shop','Kalibrasyon test levhası','Kare, köşegen, daire ve cetvel çizgileri: kumpasla ölç, Kalibrasyon sekmesine gir',[['s','Kare kenarı',100],['d','Daire çapı',60],['c','Kesim','engrave',TCUT]],
 function(v){var s=Math.max(20,v.s),d=Math.min(Math.max(5,v.d),s-4),k=tcut(v.c==='cut'?'engrave':v.c),o=[],subs=[],i;
  o.push(tpPath([[0,0],[s,0],[s,s],[0,s]],'Test karesi',k));
  o.push(tpCircle(s/2,s/2,d,'Test dairesi',k));
  subs.push({closed:false,pts:[[0,0],[s,s]]},{closed:false,pts:[[0,s],[s,0]]},{closed:false,pts:[[s/2,-6],[s/2,s+6]]},{closed:false,pts:[[-6,s/2],[s+6,s/2]]});
  for(i=10;i<s;i+=10){var L=i%50===0?6:3;subs.push({closed:false,pts:[[i,0],[i,-L]]},{closed:false,pts:[[0,i],[-L,i]]});}
  var m=tpMulti(subs,'Eksenler ve cetvel',k);if(m)o.push(m);return o;});
tpAdd('boxlid','box','Kutu kapağı (oturan)','Üst plaka + içine oturan çıta. İki parça, yapıştırılır',[['w','Kutu iç genişliği',100],['d','Kutu iç derinliği',70],['t','Malzeme kalınlığı',12],['g','Oturma boşluğu',0.3],['h','Tutma deliği (1/0)',1]],
 function(v){var T=through(),o=[],W=v.w+2*v.t,D=v.d+2*v.t,gp=Math.max(0,v.g),iw=v.w-2*gp,id=v.d-2*gp;
  o.push(tpPath(tpRound(W,D,Math.min(6,v.t)),'Kapak üst plaka',cut('outside',T,true)));
  if(v.h>=1)o.push(tpCircle(W/2,D/2,Math.min(14,Math.min(W,D)*0.3),'Tutma deliği',cut('inside',T,false)));
  o.push(tpPath(tpRound(iw,id,2).map(function(p){return [p[0]+W+10,p[1]];}),'Kapak alt çıta',cut('outside',T,true)));
  return o;});
tpAdd('phonestand','home','Telefon / tablet standı','Tek parça, eğimli oluklu blok (kalın malzemeden)',[['l','Derinlik (taban)',100],['h','Yükseklik',45],['x','Olukun başlangıcı',30],['g','Telefon kalınlığı + pay',12],['a','Olukun eğimi (° yataydan)',72],['e','Oluk derinliği',32]],
 function(v){var L=Math.max(40,v.l),H=Math.max(20,v.h),a=Math.min(85,Math.max(50,v.a))*Math.PI/180,g=Math.max(4,v.g),xs=Math.min(Math.max(5,v.x),L-g-10),e=Math.min(Math.max(8,v.e),H-6);
  var dx=Math.cos(a),dy=-Math.sin(a),w=g/Math.sin(a),A1=[xs,H],A2=[xs+w,H],B1=[A1[0]+e*dx,A1[1]+e*dy],B2=[A2[0]+e*dx,A2[1]+e*dy];
  var pts=[[0,0],[L,0],[L,H],A2,B2,B1,A1,[0,H]],o=[tpPath(pts,'Stand profili',cut('outside',through(),true))];
  return o;});
tpAdd('textfree','text','Yazı (font seçmeli)','Birden çok satır için | kullan. İstersen altına plaka ekle',[['t','Yazı','Merhaba|Dünya'],['f','Yazı tipi','sansb',TFONTS],['s','Yazı boyu',30],['a','Hizalama','center',[['left','Sola'],['center','Ortala'],['right','Sağa']]],['c','Kesim','pocket',TCUT],['p','Alt plaka','none',[['none','Yok'],['rect','Dikdörtgen'],['slot','Oval (kapsül)']]],['m','Plaka payı',8]],
 function(v){
  var str=String(v.t||'').replace(/\|/g,'\n');if(!str.trim())return [];
  var hf=/^h:/.test(v.f),ck=v.c;if(hf&&(ck==='pocket'||ck==='cut'))ck='engrave';
  var s=newShape('text',0,0,10,10,{text:str,size:Math.max(2,v.s),font:v.f,rot:0,name:'Yazı',align:v.a});
  if(!buildText(s))return [];
  s.x=-s.w/2;s.y=-s.h/2;
  var o=[];
  if(v.p!=='none'){var m=Math.max(1,v.m),pw=s.w+2*m,ph=s.h+2*m,pts=v.p==='slot'?tpRound(pw,ph,Math.min(pw,ph)/2):tpRound(pw,ph,Math.min(4,m));
   o.push(tpPath(pts.map(function(q){return [q[0]-pw/2,q[1]-ph/2];}),'Plaka',tcut('cut')));ck=hf||ck==='cut'||ck==='inside'?'engrave':ck;}
  s.cut=tcut(ck);o.push(s);return o;});
tpAdd('fontsheet','text','Font örnek levhası','Tüm yazı tiplerini aynı tahtaya yazar, hangisini seçeceğini görmek için',[['t','Örnek yazı','Ağaç Şeker 123'],['s','Yazı boyu',14],['c','Kesim','engrave',TCUT]],
 function(v){var o=[],y=0,gap=Math.max(6,v.s*0.8),txt=String(v.t||'Örnek').replace(/\|/g,' ');
  TFONTS.slice().reverse().forEach(function(f){
   var hf=/^h:/.test(f[0]),ck=v.c;if(hf&&(ck==='pocket'||ck==='cut'))ck='engrave';
   var s=newShape('text',0,0,10,10,{text:f[1]+': '+txt,size:Math.max(2,v.s),font:f[0],rot:0,name:'Örnek: '+f[1],align:'left'});
   if(!buildText(s))return;
   s.x=0;s.y=y;s.cut=tcut(ck);o.push(s);y+=s.h+gap;});
  return o;});

/* ---------- Kendi şablonların (tarayıcıda saklanır) ---------- */
var MYKEY='talas-mytpl';
function myTplList(){try{var a=JSON.parse(localStorage.getItem(MYKEY)||'[]');return Array.isArray(a)?a:[];}catch(e){return [];}}
function myTplStore(a){try{localStorage.setItem(MYKEY,JSON.stringify(a));return true;}catch(e){toast('Şablon kaydedilemedi (tarayıcı depolaması dolu veya kapalı).');return false;}}
function myTplLoad(){
  var i;for(i=TPLS.length-1;i>=0;i--)if(/^my_/.test(TPLS[i].id)){delete TPLCAT[TPLS[i].id];TPLS.splice(i,1);}
  myTplList().forEach(function(m){
    tpAdd('my_'+m.id,'mine',m.n,'Kayıtlı şablon, '+m.shapes.length+' şekil',[],function(){
      return m.shapes.map(function(s){var c=JSON.parse(JSON.stringify(s));c.id=nid();delete c.grp;return c;});});
  });
}
function myTplSave(){
  var sel=selShapes();if(!sel.length){toast('Önce çizimde kaydetmek istediğin şekilleri seç.');return;}
  var inp=$('#tplMyName'),name=(inp&&inp.value.trim())||('Şablonum '+(myTplList().length+1));
  var mnx=1e18,mny=1e18;
  sel.forEach(function(s){var b=CNC.shapeBBox(s);mnx=Math.min(mnx,b.minx);mny=Math.min(mny,b.miny);});
  var shapes=sel.map(function(s){var c=JSON.parse(JSON.stringify(s));c.x-=mnx;c.y-=mny;delete c.id;delete c.grp;return c;});
  var a=myTplList();a.push({id:String(Date.now()),n:name,shapes:shapes});
  if(!myTplStore(a))return;
  myTplLoad();V.tplCat='mine';V.tplId='my_'+a[a.length-1].id;tplRender();toast('"'+name+'" şablon olarak kaydedildi.');
}
function myTplDel(id){
  var a=myTplList().filter(function(m){return 'my_'+m.id!==id;});myTplStore(a);myTplLoad();tplRender();toast('Şablon silindi.');
}

function tplVals(t){
  var v={};
  t.p.forEach(function(pp){var el=$('#tp_'+pp[0]);v[pp[0]]=typeof pp[2]==='string'?(el?el.value:pp[2]):(el&&el.value!==''&&!isNaN(parseFloat(el.value))?parseFloat(el.value):pp[2]);});
  return v;
}
function tplPreview(t){
  var box=$('#tplPrev');if(!box)return;
  var shapes;try{shapes=t.gen(tplVals(t));}catch(e){box.innerHTML='';return;}
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18,subs=[];
  shapes.forEach(function(s){CNC.shapeSubpaths(s).forEach(function(sp){subs.push(sp);sp.pts.forEach(function(p){mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);mny=Math.min(mny,p[1]);mxy=Math.max(mxy,p[1]);});});});
  if(!subs.length){box.innerHTML='';return;}
  var w=mxx-mnx,h=mxy-mny,pad=Math.max(w,h)*0.06+1,d=subs.map(function(sp){return 'M'+sp.pts.map(function(p){return (+(p[0]-mnx).toFixed(2))+' '+(+(mxy-p[1]).toFixed(2));}).join('L')+(sp.closed?'Z':'');}).join('');
  box.innerHTML='<svg viewBox="'+(-pad)+' '+(-pad)+' '+(w+2*pad)+' '+(h+2*pad)+'" preserveAspectRatio="xMidYMid meet"><path d="'+d+'" fill="rgba(60,30,10,.18)" fill-rule="evenodd" stroke="var(--shape)" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>'+
    '<div style="position:absolute;margin:6px;font-size:12px;color:var(--muted);align-self:flex-end;justify-self:flex-start">'+Math.round(w)+' × '+Math.round(h)+' mm</div>';
}
function tplMain(){
  var t=TPLS.filter(function(x){return x.id===V.tplId;})[0]||TPLS[0],h='<div class="tplprev" id="tplPrev" style="position:relative"></div><div><b>'+esc(t.n)+'</b><div class="note">'+esc(t.d||'')+'</div></div><div class="grid2">';
  t.p.forEach(function(pp){
    var isT=typeof pp[2]==='string';
    if(pp[3]){var cv=(V.tplVals&&V.tplVals[t.id]&&V.tplVals[t.id][pp[0]]!=null)?V.tplVals[t.id][pp[0]]:pp[2];
      h+='<label class="f"><span>'+esc(pp[1])+'</span><select id="tp_'+pp[0]+'" data-tp="1">'+pp[3].map(function(o){return '<option value="'+esc(o[0])+'"'+(o[0]===cv?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select></label>';return;}
    h+='<label class="f"><span>'+esc(pp[1])+(isT?'':' <em>'+(pp[1].indexOf('sayısı')>=0||pp[1]==='İç/dış oranı'?'':'mm')+'</em>')+'</span><input id="tp_'+pp[0]+'" data-tp="1" type="'+(isT?'text':'number')+'" step="any" value="'+esc(String((V.tplVals&&V.tplVals[t.id]&&V.tplVals[t.id][pp[0]]!=null)?V.tplVals[t.id][pp[0]]:pp[2]))+'"></label>';
  });
  h+='</div><div class="actions"><button class="btn primary" data-tact="add">Projeye ekle</button></div>'+
    (t.id==='box'?'<div class="note">Parçalar ayrı şekillerdir. İstersen "Otomatik yerleştir" ile malzemeye diz. Malzeme kalınlığını gerçek kalınlığa eşitle, parmak payı için ilk denemeyi artık parçada yap.</div>':'<div class="note">Şablon şekilleri gruplanır, birlikte taşınır. Kesim derinlikleri malzeme kalınlığına göre otomatik gelir.</div>');
  return h;
}
function tplRender(){
  var dlg=$('#tplDlg');if(!dlg)return;
  var t=TPLS.filter(function(x){return x.id===V.tplId;})[0]||TPLS[0];V.tplId=t.id;
  var cat=V.tplCat||'all',list=TPLS.filter(function(x){return cat==='all'||TPLCAT[x.id]===cat;});
  $('.tpllist',dlg).innerHTML='<div class="tcats">'+TPLCATS.map(function(c){return '<button data-tcat="'+c[0]+'" aria-pressed="'+(c[0]===cat)+'">'+c[1]+'</button>';}).join('')+'</div>'+
    list.map(function(x){return '<button data-tpl="'+x.id+'" aria-pressed="'+(x.id===t.id)+'">'+esc(x.n)+'<small>'+esc(x.d||'')+'</small></button>';}).join('');
  if(cat==='mine'&&!list.length)$('.tpllist',dlg).insertAdjacentHTML('beforeend','<div class="note" style="margin:8px 2px">Henüz kayıtlı şablon yok. Çizimde şekilleri seç, buraya bir ad yaz ve "Seçileni kaydet"e bas.</div>');
  $('.tpllist',dlg).insertAdjacentHTML('beforeend','<div class="mysave"><input id="tplMyName" type="text" placeholder="Şablon adı" maxlength="40"><button class="btn sm" data-tact="savemy" title="Çizimde seçili şekilleri şablon olarak sakla">Seçileni kaydet</button></div>');
  $('.tplmain',dlg).innerHTML=tplMain();tplPreview(t);
  if(/^my_/.test(t.id))$('.tplmain .actions',dlg).insertAdjacentHTML('beforeend','<button class="btn danger" data-tact="delmy">Şablonu sil</button>');
}
function openTpl(){
  if(!$('#tplDlg')){
    var st=document.createElement('style');st.textContent=TPL_CSS;document.head.appendChild(st);
    var d=document.createElement('div');d.id='tplDlg';d.className='dlgb';d.hidden=true;
    d.innerHTML='<div class="dlg" role="dialog" aria-label="Şablonlar"><header><span>Hazır şablonlar</span><button class="btn" data-tact="close">Kapat</button></header><div class="dlgbody"><div class="tpllist"></div><div class="tplmain"></div></div></div>';
    winify(d.querySelector('.dlg'),d.querySelector('.dlg header'),'tpl');
    document.body.appendChild(d);
    d.addEventListener('click',function(e){
      var b=e.target.closest('[data-tpl],[data-tact],[data-tcat]');
      if(e.target===d){d.hidden=true;return;}
      if(!b)return;
      if(b.dataset.tcat){V.tplCat=b.dataset.tcat;tplRender();return;}
      if(b.dataset.tpl){V.tplId=b.dataset.tpl;tplRender();return;}
      if(b.dataset.tact==='close')d.hidden=true;
      if(b.dataset.tact==='add')tplAdd();
      if(b.dataset.tact==='savemy')myTplSave();
      if(b.dataset.tact==='delmy')myTplDel(V.tplId);
    });
    d.addEventListener('input',function(e){
      if(!e.target.dataset||!e.target.dataset.tp)return;
      var t=TPLS.filter(function(x){return x.id===V.tplId;})[0];V.tplVals=V.tplVals||{};V.tplVals[t.id]=tplVals(t);tplPreview(t);
    });
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!d.hidden)d.hidden=true;});
  }
  myTplLoad();
  $('#tplDlg').hidden=false;tplRender();
}
function tplAdd(){
  var t=TPLS.filter(function(x){return x.id===V.tplId;})[0];if(!t)return;
  var shapes=t.gen(tplVals(t));if(!shapes.length)return;
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  shapes.forEach(function(s){var b=CNC.shapeBBox(s);mnx=Math.min(mnx,b.minx);mny=Math.min(mny,b.miny);mxx=Math.max(mxx,b.maxx);mxy=Math.max(mxy,b.maxy);});
  var w=mxx-mnx,h=mxy-mny,dx=(S.work.w-w)/2-mnx,dy=(S.work.h-h)/2-mny;
  if(w>S.work.w||h>S.work.h){dx=10-mnx;dy=10-mny;}
  checkpoint();
  var g=shapes.length>1&&t.id!=='box'?newGid():null;
  shapes.forEach(function(s){s.x+=dx;s.y+=dy;if(g)s.grp=g;S.shapes.push(s);});
  V.sel=shapes.map(function(s){return s.id;});V.tab='shape';
  $('#tplDlg').hidden=true;changed(true);fit();
  toast('"'+t.n+'" eklendi'+(w>S.work.w||h>S.work.h?'. Malzeme alanından büyük, ölçüleri küçült veya malzemeyi büyüt.':'.'));
}

