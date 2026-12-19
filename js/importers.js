'use strict';

/* ---------- SVG içe aktarma ---------- */
$('#reliefFile').addEventListener('change',function(){
  var f=this.files&&this.files[0];this.value='';if(f)importRelief(f);
});
$('#svgFile').addEventListener('change',function(){
  var f=this.files[0];this.value='';if(!f)return;
  var rd=new FileReader();
  if(/^image\/(png|jpe?g|webp|bmp)$/.test(f.type)||/\.(png|jpe?g|webp|bmp)$/i.test(f.name)){importImage(f);return;}
  var isDxf=/\.dxf$/i.test(f.name);
  rd.onload=function(){try{if(isDxf)importDXF(String(rd.result));else importSVG(String(rd.result));}catch(err){toast(err.message||'Dosya okunamadı.');}};
  rd.readAsText(f);
});
function importSVG(text){
  var subs=svgSubs(text);
  finishImport(subs,'SVG');
}
function svgSubs(text){
  var doc=new DOMParser().parseFromString(text,'image/svg+xml'),root=doc.documentElement;
  if(!root||root.nodeName.toLowerCase()!=='svg'||doc.querySelector('parsererror'))throw new Error('Geçerli bir SVG dosyası değil.');
  var host=document.createElement('div');host.style.cssText='position:absolute;left:-9999px;top:0;width:10px;height:10px;overflow:hidden';
  document.body.appendChild(host);
  try{
    host.style.width='4000px';host.style.height='4000px';
    var sv=document.importNode(root,true);
    var vb0=(sv.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);
    var wa=sv.getAttribute('width')||'',ha=sv.getAttribute('height')||'';
    if(!wa||/%$/.test(wa))sv.setAttribute('width',(vb0.length===4&&vb0[2]>0?vb0[2]:300)+'px');
    if(!ha||/%$/.test(ha))sv.setAttribute('height',(vb0.length===4&&vb0[3]>0?vb0[3]:150)+'px');
    host.appendChild(sv);
    /* getCTM() viewBox dönüşümünü de içerir: sonuç CSS px, 96 dpi varsayımıyla mm'ye çevrilir */
    var k=25.4/96;
    var els=$$('path,rect,circle,ellipse,line,polyline,polygon',sv).filter(function(e){return !e.closest('defs,clipPath,mask,symbol,pattern');});
    var subs=[];
    els.forEach(function(el){
      if(!el.getTotalLength)return;
      var len;try{len=el.getTotalLength();}catch(_){return;}
      if(!len||!isFinite(len))return;
      var M=el.getCTM(),kl=M?Math.hypot(M.a,M.b)*k:k,n=clamp(Math.ceil(len*kl/0.25),8,20000),stepW=len/n*kl;
      var tag=el.tagName.toLowerCase(),alwaysClosed=/^(rect|circle|ellipse|polygon)$/.test(tag),hasZ=tag==='path'&&/z/i.test(el.getAttribute('d')||'');
      var cur=[],all=[],prev=null;
      for(var i=0;i<=n;i++){
        var pt=el.getPointAtLength(len*i/n),x=pt.x,y=pt.y;
        if(M){var X=M.a*x+M.c*y+M.e,Y=M.b*x+M.d*y+M.f;x=X;y=Y;}
        var q=[x*k,-y*k];
        if(prev&&Math.hypot(q[0]-prev[0],q[1]-prev[1])>stepW*4+0.5){if(cur.length>1)all.push(cur);cur=[];}
        cur.push(q);prev=q;
      }
      if(cur.length>1)all.push(cur);
      all.forEach(function(pts){
        var closed=alwaysClosed||(CNC.dist(pts[0],pts[pts.length-1])<=stepW*2+1e-3&&(hasZ||pts.length>3));
        if(closed&&CNC.dist(pts[0],pts[pts.length-1])<=stepW*2+1e-3)pts=pts.slice(0,pts.length-1);
        pts=CNC.rdp(pts,0.02);
        if(pts.length>=(closed?3:2))subs.push({closed:closed,pts:pts});
      });
    });
    if(!subs.length)throw new Error('SVG içinde kesilebilir yol bulunamadı (path, rect, circle, line...).');
    return subs;
  }finally{host.remove();}
}


function finishImport(subs,label){
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  subs.forEach(function(sp){sp.pts.forEach(function(p){mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);mny=Math.min(mny,p[1]);mxy=Math.max(mxy,p[1]);});});
  var w=mxx-mnx,h=mxy-mny,sc=1;
  if(w>S.work.w*0.9||h>S.work.h*0.9)sc=Math.min(S.work.w*0.8/(w||1),S.work.h*0.8/(h||1));
  w*=sc;h*=sc;
  var norm=subs.map(function(sp){return {closed:sp.closed,pts:sp.pts.map(function(p){return [(mxx-mnx)?(p[0]-mnx)/(mxx-mnx):0,(mxy-mny)?(p[1]-mny)/(mxy-mny):0];})};});
  var allClosed=subs.every(function(q){return q.closed;});
  var sh=newShape('path',(S.work.w-w)/2,(S.work.h-h)/2,w,h,{sub:norm,name:label+' ('+subs.length+' yol)'});
  sh.cut=allClosed?cut('outside',through(),true):cut('online',Math.min(2,S.work.t),false);
  checkpoint();S.shapes.push(sh);V.sel=[sh.id];V.tab='shape';changed(true);
  toast(label+' içe aktarıldı'+(sc<1?' ve malzemeye sığacak şekilde küçültüldü.':'.'));
}
/* ---------- DXF içe aktarma (ASCII) ---------- */
function parseDXF(text){
  var raw=text.split(/\r?\n/),pairs=[],i;
  for(i=0;i+1<raw.length;i+=2)pairs.push([parseInt(raw[i].trim(),10),raw[i+1].trim()]);
  var unit=1,hasU=false,ents=[],inEnt=false,cur=null,hdr=false;
  for(i=0;i<pairs.length;i++){
    var c=pairs[i][0],v=pairs[i][1];
    if(c===0&&v==='SECTION'){var nm=pairs[i+1];inEnt=nm&&nm[1]==='ENTITIES';hdr=nm&&nm[1]==='HEADER';continue;}
    if(c===0&&v==='ENDSEC'){inEnt=false;hdr=false;cur=null;continue;}
    if(hdr&&c===9&&v==='$INSUNITS'){var u=pairs[i+1];if(u){var k={1:25.4,2:304.8,4:1,5:10,6:1000,3:1609344}[parseInt(u[1],10)];if(k){unit=k;hasU=true;}}}
    if(!inEnt)continue;
    if(c===0){cur={t:v,g:[]};ents.push(cur);continue;}
    if(cur)cur.g.push([c,v]);
  }
  return {unit:unit,hasUnit:hasU,ents:ents};
}
function dxfSubs(d){
  var U=d.unit,out=[],open=[],skipped={};
  function fl(e,c){for(var i=0;i<e.g.length;i++)if(e.g[i][0]===c)return parseFloat(e.g[i][1]);return NaN;}
  function all(e,c){return e.g.filter(function(x){return x[0]===c;}).map(function(x){return parseFloat(x[1]);});}
  function arcPts(cx,cy,r,a0,a1){
    while(a1<=a0)a1+=2*Math.PI;
    var n=Math.max(6,Math.ceil((a1-a0)*r/0.25)),pts=[];
    for(var i=0;i<=n;i++){var t=a0+(a1-a0)*i/n;pts.push([cx+r*Math.cos(t),cy+r*Math.sin(t)]);}
    return pts;
  }
  function bulgeSeg(p,q,b){
    if(!b)return [q];
    var th=4*Math.atan(b),ch=Math.hypot(q[0]-p[0],q[1]-p[1]);if(ch<1e-9)return [q];
    var r=ch/(2*Math.sin(th/2)),mx=(p[0]+q[0])/2,my=(p[1]+q[1])/2,dx=(q[0]-p[0])/ch,dy=(q[1]-p[1])/ch;
    var h=r*Math.cos(th/2),cx=mx-dy*h,cy=my+dx*h,a0=Math.atan2(p[1]-cy,p[0]-cx),n=Math.max(4,Math.ceil(Math.abs(th)*Math.abs(r)/0.25)),pts=[];
    for(var i=1;i<=n;i++){var a=a0+th*i/n;pts.push([cx+Math.abs(r)*Math.cos(a),cy+Math.abs(r)*Math.sin(a)]);}
    pts[pts.length-1]=q;return pts;
  }
  function poly(verts,bulges,closed){
    var pts=[verts[0]],n=verts.length,lim=closed?n:n-1;
    for(var i=0;i<lim;i++){bulgeSeg(verts[i],verts[(i+1)%n],bulges[i]||0).forEach(function(p){pts.push(p);});}
    if(closed&&pts.length>1&&Math.hypot(pts[0][0]-pts[pts.length-1][0],pts[0][1]-pts[pts.length-1][1])<1e-6)pts.pop();
    add(pts,closed);
  }
  function add(pts,closed){
    pts=pts.map(function(p){return [p[0]*U,p[1]*U];});
    if(pts.length<2)return;
    if(closed)out.push({closed:true,pts:pts});else open.push(pts);
  }
  function spline(e){
    var deg=fl(e,71)||3,knots=all(e,40),cx=all(e,10),cy=all(e,20),fx=all(e,11),fy=all(e,21);
    if(fx.length>=2){add(fx.map(function(x,i){return [x,fy[i]];}),((fl(e,70)||0)&1)===1);return;}
    var n=cx.length;if(n<2||knots.length<n+deg+1){add(cx.map(function(x,i){return [x,cy[i]];}),false);return;}
    var t0=knots[deg],t1=knots[n],pts=[],N=Math.max(24,n*10);
    for(var k=0;k<=N;k++){
      var t=t0+(t1-t0)*k/N;if(k===N)t=t1-1e-9;
      var span=deg;while(span<n-1&&t>=knots[span+1])span++;
      var dx=[],dy=[],j,r;
      for(j=0;j<=deg;j++){dx.push(cx[span-deg+j]);dy.push(cy[span-deg+j]);}
      for(r=1;r<=deg;r++)for(j=deg;j>=r;j--){
        var den=knots[span+1+j-r]-knots[span-deg+j],al=den?(t-knots[span-deg+j])/den:0;
        dx[j]=(1-al)*dx[j-1]+al*dx[j];dy[j]=(1-al)*dy[j-1]+al*dy[j];
      }
      pts.push([dx[deg],dy[deg]]);
    }
    add(pts,((fl(e,70)||0)&1)===1);
  }
  var i;
  for(i=0;i<d.ents.length;i++){
    var e=d.ents[i],t=e.t;
    if(t==='LINE')add([[fl(e,10),fl(e,20)],[fl(e,11),fl(e,21)]],false);
    else if(t==='CIRCLE'){var r0=fl(e,40),p0=arcPts(fl(e,10),fl(e,20),r0,0,2*Math.PI);p0.pop();add(p0,true);}
    else if(t==='ARC')add(arcPts(fl(e,10),fl(e,20),fl(e,40),fl(e,50)*Math.PI/180,fl(e,51)*Math.PI/180),false);
    else if(t==='ELLIPSE'){
      var cx0=fl(e,10),cy0=fl(e,20),mx=fl(e,11),my=fl(e,21),ra=fl(e,40)||1,a0=isNaN(fl(e,41))?0:fl(e,41),a1=isNaN(fl(e,42))?2*Math.PI:fl(e,42),full=Math.abs(a1-a0-2*Math.PI)<1e-6,
        N=Math.max(32,Math.ceil(Math.hypot(mx,my)*6)),pp=[];
      for(var k=0;k<=N;k++){var q=a0+(a1-a0)*k/N;pp.push([cx0+mx*Math.cos(q)-my*ra*Math.sin(q),cy0+my*Math.cos(q)+mx*ra*Math.sin(q)]);}
      if(full)pp.pop();add(pp,full);
    }
    else if(t==='LWPOLYLINE'){
      var vx=[],vy=[],bg=[],cur=-1;
      e.g.forEach(function(x){
        if(x[0]===10){vx.push(parseFloat(x[1]));bg.push(0);cur++;}
        else if(x[0]===20)vy.push(parseFloat(x[1]));
        else if(x[0]===42&&cur>=0)bg[cur]=parseFloat(x[1]);
      });
      poly(vx.map(function(x,k){return [x,vy[k]];}),bg,((fl(e,70)||0)&1)===1);
    }
    else if(t==='POLYLINE'){
      var verts=[],bgs=[],closed=((fl(e,70)||0)&1)===1,j=i+1;
      while(j<d.ents.length&&d.ents[j].t==='VERTEX'){verts.push([fl(d.ents[j],10),fl(d.ents[j],20)]);bgs.push(fl(d.ents[j],42)||0);j++;}
      if(verts.length>1)poly(verts,bgs,closed);i=j-1;
    }
    else if(t==='SPLINE')spline(e);
    else if(t!=='VERTEX'&&t!=='SEQEND')skipped[t]=1;
  }
  /* uç uca bağla */
  var tol=0.01,chains=open.slice(),merged=true;
  function near(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])<=tol;}
  while(merged){
    merged=false;
    outer:for(var a=0;a<chains.length;a++)for(var b=a+1;b<chains.length;b++){
      var A=chains[a],B=chains[b],as=A[0],ae=A[A.length-1],bs=B[0],be=B[B.length-1],R=null;
      if(near(ae,bs))R=A.concat(B.slice(1));
      else if(near(ae,be))R=A.concat(B.slice(0,-1).reverse());
      else if(near(as,be))R=B.concat(A.slice(1));
      else if(near(as,bs))R=B.slice().reverse().concat(A.slice(1));
      if(R){chains.splice(b,1);chains[a]=R;merged=true;break outer;}
    }
  }
  chains.forEach(function(c){
    var cl=c.length>3&&near(c[0],c[c.length-1]);if(cl)c=c.slice(0,-1);
    c=CNC.rdp(c,0.01);if(c.length>=(cl?3:2))out.push({closed:cl,pts:c});
  });
  out.forEach(function(sp){if(sp.closed&&sp.pts.length>=3)sp.pts=CNC.rdp(sp.pts.concat([sp.pts[0]]),0.01).slice(0,-1);});
  return {subs:out.filter(function(sp){return sp.pts.length>=(sp.closed?3:2);}),skipped:Object.keys(skipped)};
}
var DXF_OK={LINE:1,ARC:1,CIRCLE:1,LWPOLYLINE:1,POLYLINE:1,SPLINE:1,ELLIPSE:1};
function dxfTagLayers(d){var cur='0';d.ents.forEach(function(e){if(e.t==='VERTEX'||e.t==='SEQEND'){e.layer=cur;return;}var l='0',i;for(i=0;i<e.g.length;i++)if(e.g[i][0]===8){l=e.g[i][1];break;}e.layer=l;cur=l;});}
function dxfLayers(d){var m={},out=[];d.ents.forEach(function(e){if(!DXF_OK[e.t])return;if(!m[e.layer]){m[e.layer]={name:e.layer,n:0};out.push(m[e.layer]);}m[e.layer].n++;});return out;}
function dxfRawBox(d){
  var x0=1e18,x1=-1e18,y0=1e18,y1=-1e18;
  d.ents.forEach(function(e){if(!DXF_OK[e.t]&&e.t!=='VERTEX')return;e.g.forEach(function(p){var v=parseFloat(p[1]);if(isNaN(v))return;if(p[0]===10||p[0]===11){x0=Math.min(x0,v);x1=Math.max(x1,v);}else if(p[0]===20||p[0]===21){y0=Math.min(y0,v);y1=Math.max(y1,v);}});});
  return {w:Math.max(0,x1-x0),h:Math.max(0,y1-y0)};
}
async function dxfAsk(d,layers,needUnit){
  var bx=dxfRawBox(d),W=bx.w,H=bx.h,body='';
  if(needUnit)body+='<div><b>Ölçü birimi</b> dosyada yazmıyor. Çizimin ham ölçüsü <b>'+W.toFixed(1)+' × '+H.toFixed(1)+'</b> birim; doğru olanı seç:</div>'+wzRD('1','Milimetre (mm)',W.toFixed(1)+' × '+H.toFixed(1)+' mm',true,false)+wzRD('25.4','İnç',(W*25.4).toFixed(1)+' × '+(H*25.4).toFixed(1)+' mm',false,false)+wzRD('10','Santimetre (cm)',(W*10).toFixed(1)+' × '+(H*10).toFixed(1)+' mm',false,false);
  if(layers.length>1)body+='<div style="margin-top:8px"><b>Hangi katmanlar işlensin?</b> Ölçü, metin ve yardımcı çizgi katmanlarını kapat; açık kalan katmanlar kesilir.</div>'+layers.map(function(L,i){var off=/dim|ölç|olcu|text|metin|defpoints|hidden|center|axis|grid|yard[iı]m/i.test(L.name);return '<label class="chk pwchk"><input type="checkbox" id="dxl'+i+'"'+(off?'':' checked')+'>'+esc(L.name)+' <small>('+L.n+' öğe)</small></label>';}).join('');
  var ok=await pcbAsk('DXF içe aktarma',body,'İçe aktar');
  if(!ok)return false;
  if(needUnit)d.unit=parseFloat((PW.chk&&PW.chk.pwmode)||1)||1;
  if(layers.length>1){
    var keep={},n=0;layers.forEach(function(L,i){if(PW.chk&&PW.chk['dxl'+i]){keep[L.name]=1;n++;}});
    if(!n){toast('En az bir katman seç.');return false;}
    d.ents=d.ents.filter(function(e){return !(DXF_OK[e.t]||e.t==='VERTEX'||e.t==='SEQEND')||keep[e.layer];});
  }
  return true;
}
function dxfFinish(d){
  var r=dxfSubs(d);
  if(!r.subs.length)throw new Error('DXF içinde kesilebilir geometri bulunamadı (LINE, ARC, CIRCLE, POLYLINE, SPLINE, ELLIPSE).');
  finishImport(r.subs,'DXF');
  if(r.skipped.length)toast('Atlanan öğeler: '+r.skipped.join(', ')+'. Blok (INSERT) ve metinler desteklenmiyor.');
}
function importDXF(text){
  if(/^\s*AC10\d\d/.test(text)&&text.indexOf('\0')>=0)throw new Error('İkili DXF desteklenmiyor. ASCII DXF olarak kaydet.');
  var d=parseDXF(text);dxfTagLayers(d);
  var layers=dxfLayers(d),needUnit=!d.hasUnit;
  if(layers.length<2&&!needUnit){dxfFinish(d);return;}
  dxfAsk(d,layers,needUnit).then(function(ok){if(ok)dxfFinish(d);}).catch(function(e){toast(e.message||'DXF içe aktarılamadı.');});
}


/* ---------- Resim izleme (PNG/JPG -> vektör) ---------- */
V.trP={thr:128,inv:false,tol:1,smooth:2};
function traceGray(src,P){
  var w=src.w,h=src.h,g=src.g,thr=P.thr,inv=P.inv,i,j;
  function on(x,y){if(x<0||y<0||x>=w||y>=h)return false;var d=g[y*w+x]<thr;return inv?!d:d;}
  var out=new Map(),key=function(x,y){return y*(w+2)+x;};
  function addE(x0,y0,x1,y1){var k=key(x0,y0),a=out.get(k);if(!a){a=[];out.set(k,a);}a.push([x1,y1,0]);}
  for(j=0;j<h;j++)for(i=0;i<w;i++){
    if(!on(i,j))continue;
    if(!on(i,j-1))addE(i,j,i+1,j);
    if(!on(i+1,j))addE(i+1,j,i+1,j+1);
    if(!on(i,j+1))addE(i+1,j+1,i,j+1);
    if(!on(i-1,j))addE(i,j+1,i,j);
  }
  var loops=[];
  out.forEach(function(list,k0){
    list.forEach(function(e0){
      if(e0[2])return;
      var sx=k0%(w+2),sy=Math.floor(k0/(w+2)),pts=[[sx,sy]],cx=sx,cy=sy,e=e0,guard=0;
      for(;;){
        e[2]=1;cx=e[0];cy=e[1];
        if(cx===sx&&cy===sy)break;
        pts.push([cx,cy]);
        var nx=out.get(key(cx,cy));e=null;
        if(nx)for(var q=0;q<nx.length;q++)if(!nx[q][2]){e=nx[q];break;}
        if(!e||++guard>2e6)break;
      }
      if(pts.length>=4)loops.push(pts);
    });
  });
  var res=[];
  loops.forEach(function(pts){
    var n,it;
    for(it=0;it<(P.smooth||0);it++){
      n=pts.length;var np=[];
      for(var a=0;a<n;a++){var p0=pts[(a+n-1)%n],p1=pts[a],p2=pts[(a+1)%n];np.push([(p0[0]+2*p1[0]+p2[0])/4,(p0[1]+2*p1[1]+p2[1])/4]);}
      pts=np;
    }
    pts=CNC.rdp(pts.concat([pts[0]]),P.tol).slice(0,-1);
    if(pts.length>=3)res.push({closed:true,pts:pts.map(function(p){return [p[0],h-p[1]];})});
  });
  return res;
}
function imgToGray(img){
  var mx=700,k=Math.min(1,mx/Math.max(img.width,img.height)),w=Math.max(1,Math.round(img.width*k)),h=Math.max(1,Math.round(img.height*k));
  var cv=document.createElement('canvas');cv.width=w;cv.height=h;var x=cv.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(img,0,0,w,h);
  var d=x.getImageData(0,0,w,h).data,g=new Uint8Array(w*h);
  for(var i=0;i<w*h;i++)g[i]=Math.round(0.299*d[i*4]+0.587*d[i*4+1]+0.114*d[i*4+2]);
  return {w:w,h:h,g:g};
}
function importImage(file){
  var rd=new FileReader();
  rd.onload=function(){
    var img=new Image();
    img.onload=function(){
      try{
        traceStart(imgToGray(img),{});
      }catch(err){toast(err.message||'Resim okunamadı.');}
    };
    img.onerror=function(){toast('Resim açılamadı.');};
    img.src=rd.result;
  };
  rd.readAsDataURL(file);
}
function traceStart(src,opt){
  V.traceSrc=src;
  try{
    {
        var hist=new Array(256).fill(0),gg=V.traceSrc.g,N=gg.length,i0,sum=0;
        for(i0=0;i0<N;i0++){hist[gg[i0]]++;sum+=gg[i0];}
        var wB=0,sB=0,best=-1,otsu=128;
        for(i0=0;i0<256;i0++){wB+=hist[i0];if(!wB)continue;var wF=N-wB;if(!wF)break;sB+=i0*hist[i0];var mB=sB/wB,mF=(sum-sB)/wF,bv=wB*wF*(mB-mF)*(mB-mF);if(bv>best){best=bv;otsu=i0;}}
        var dark=0;for(i0=0;i0<N;i0++)if(gg[i0]<otsu)dark++;
        var inv0=dark>N*0.5;
        V.trP={thr:Math.max(40,Math.min(215,otsu+1)),inv:inv0,tol:1,smooth:2};
        var subs=traceGray(V.traceSrc,V.trP);
        if(!subs.length){toast('Resimde iz bulunamadı. Eşiği değiştirmeyi dene (açık renk zemin, koyu çizim).');return;}
        var n0=S.shapes.length;finishImport(subs,'İz');
        var sh=S.shapes[S.shapes.length-1];
        if(S.shapes.length>n0&&sh){sh.trace={scale:sh.w/Math.max(1e-6,bboxW(subs))};
          if(opt.outline){sh.cut=cut('online',Math.min(0.5,S.work.t),false);if(opt.like){
            var bx0=1e18,by0=1e18,bx1=-1e18,by1=-1e18;subs.forEach(function(sp){sp.pts.forEach(function(q){bx0=Math.min(bx0,q[0]);bx1=Math.max(bx1,q[0]);by0=Math.min(by0,q[1]);by1=Math.max(by1,q[1]);});});
            var kk=opt.like.w/src.w;sh.x=opt.like.x+bx0*kk;sh.y=opt.like.y+by0*kk;sh.w=(bx1-bx0)*kk;sh.h=(by1-by0)*kk;sh.rot=0;sh.trace.scale=kk;
          }}
          changed(true);}
    }
  }catch(err){toast(err.message||'Resim okunamadı.');}
}
function bboxW(subs){var a=1e18,b=-1e18;subs.forEach(function(sp){sp.pts.forEach(function(p){if(p[0]<a)a=p[0];if(p[0]>b)b=p[0];});});return b-a;}
function retrace(sh){
  if(!V.traceSrc||!sh||!sh.trace)return false;
  var subs=traceGray(V.traceSrc,V.trP);
  if(!subs.length)return false;
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  subs.forEach(function(sp){sp.pts.forEach(function(p){mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);mny=Math.min(mny,p[1]);mxy=Math.max(mxy,p[1]);});});
  var bw=mxx-mnx||1,bh=mxy-mny||1,k=sh.trace.scale,cx=sh.x+sh.w/2,cy=sh.y+sh.h/2;
  sh.w=bw*k;sh.h=bh*k;sh.x=cx-sh.w/2;sh.y=cy-sh.h/2;sh.rot=0;
  sh.sub=subs.map(function(sp){return {closed:true,pts:sp.pts.map(function(p){return [(p[0]-mnx)/bw,(p[1]-mny)/bh];})};});
  sh.name='İz ('+subs.length+' yol)';
  return true;
}
function reliefOutlineSection(s){
  if(!s.img)return '';
  return '<div><h3>Resmin çevresi</h3><div class="note">Resmin tamamını gri tonla oymak yerine sadece çevresini (kenar çizgisini) kazımak için:</div><div class="actions" style="margin-top:6px"><button class="btn primary" data-act="img2trace">Çevre çizgisine çevir</button></div><div class="note" style="margin-top:6px">Resmi izleyip kenarını sığ bir çizgi olarak ekler, kabartma kesimini kapatır. Sonra eşiği ayarlayabilirsin.</div></div>';
}
function img2trace(s){
  if(!s||!s.img)return;
  var im=s.img,bin=atob(im.b64),g=new Uint8Array(im.w*im.h),i;
  for(i=0;i<g.length;i++)g[i]=bin.charCodeAt(i);
  checkpoint();
  var old=s.cut.type;s.cut.type='none';
  traceStart({w:im.w,h:im.h,g:g},{outline:true,like:{x:s.x,y:s.y,w:s.w,h:s.h}});
  toast('Çevre çizgisi eklendi. Kabartma kesimi kapatıldı (geri almak için Ctrl+Z).');
}
function traceSection(s){
  if(!s.trace)return '';
  if(!V.traceSrc)return '<div><h3>Resim izleme</h3><div class="note">Eşik ayarı için resmi bu oturumda yeniden içe aktar.</div></div>';
  var P=V.trP;
  return '<div><h3>Resim izleme</h3><div class="grid2">'+
    '<label class="f"><span>Eşik <em>0-255</em></span><input type="range" min="1" max="254" value="'+P.thr+'" data-s="trace" data-p="thr" data-t="rng"></label>'+
    '<label class="f"><span>Yumuşatma</span><input type="range" min="0" max="4" value="'+P.smooth+'" data-s="trace" data-p="smooth" data-t="rng"></label>'+
    '<label class="f"><span>Sadelik <em>px</em></span><input type="range" min="0.3" max="4" step="0.1" value="'+P.tol+'" data-s="trace" data-p="tol" data-t="rng"></label>'+
    '<div class="f"><span>&nbsp;</span>'+chk('Renkleri ters çevir','trace','inv',P.inv)+'</div></div>'+
    '<h3 style="margin:10px 0 0">Ne çıkarılsın?</h3><div class="seg">'+
    '<button data-act="mode:online" aria-pressed="'+(s.cut.type==='online')+'">Sadece çevre çizgisi (kazı)</button>'+
    '<button data-act="mode:pocket" aria-pressed="'+(s.cut.type==='pocket')+'">İçini oy</button>'+
    '<button data-act="mode:outside" aria-pressed="'+(s.cut.type==='outside')+'">Dışını kes</button></div>'+
    '<div class="note" style="margin-top:6px">Koyu alanlar şekil olur. "Sadece çevre çizgisi" şeklin kenarını sığ bir çizgiyle kazır, içini oymaz. Derinliği şekil ayarlarından ayarla. Açık zemin üzerine koyu çizim en iyi sonucu verir. Çok ayrıntı varsa sadeliği artır.</div></div>';
}



/* ---------- Resim kabartma / gri ton gravür ---------- */
var imgUrlCache={};
function grayUrl(im){
  var k=im.b64;if(imgUrlCache[k])return imgUrlCache[k];
  try{
    var bin=atob(k),cv=document.createElement('canvas');cv.width=im.w;cv.height=im.h;
    var x=cv.getContext('2d'),id=x.createImageData(im.w,im.h),i;
    for(i=0;i<im.w*im.h;i++){var v=bin.charCodeAt(i);id.data[i*4]=v;id.data[i*4+1]=v;id.data[i*4+2]=v;id.data[i*4+3]=255;}
    x.putImageData(id,0,0);imgUrlCache[k]=cv.toDataURL('image/png');
  }catch(e){imgUrlCache[k]='';}
  return imgUrlCache[k];
}
function imgTag(s){
  var u=grayUrl(s.img);if(!u)return '';
  return '<image href="'+u+'" x="0" y="0" width="'+s.w+'" height="'+s.h+'" preserveAspectRatio="none" opacity="0.75" pointer-events="none" transform="matrix(1 0 0 -1 '+s.x+' '+(s.y+s.h)+')"/>';
}
function importRelief(file){
  var rd=new FileReader();
  rd.onload=function(){
    var img=new Image();
    img.onerror=function(){toast('Resim açılamadı.');};
    img.onload=function(){
      try{
        var mx=400,k=Math.min(1,mx/Math.max(img.width,img.height)),w=Math.max(2,Math.round(img.width*k)),h=Math.max(2,Math.round(img.height*k));
        // imgToGray 700 px sınırı kullanıyor, burada yeniden ölçekle
        var cv=document.createElement('canvas');cv.width=w;cv.height=h;var cx=cv.getContext('2d');
        cx.fillStyle='#fff';cx.fillRect(0,0,w,h);cx.drawImage(img,0,0,w,h);
        var d=cx.getImageData(0,0,w,h).data,bin='',i,chunk=[];
        for(i=0;i<w*h;i++){chunk.push(String.fromCharCode(Math.round(0.299*d[i*4]+0.587*d[i*4+1]+0.114*d[i*4+2])));if(chunk.length>=8192){bin+=chunk.join('');chunk=[];}}
        bin+=chunk.join('');
        var asp=w/h,mw=S.work.w*0.9,mh=S.work.h*0.9,sw=Math.min(mw,mh*asp),sh=sw/asp;
        checkpoint();
        var shp=newShape('rect',(S.work.w-sw)/2,(S.work.h-sh)/2,sw,sh,{name:'Resim kabartma',img:{w:w,h:h,b64:btoa(bin)}});
        shp.cut={type:'relief',depth:Math.min(1.5,S.work.t),tabs:false,tabN:4,tabW:3,tabH:1,spacing:0.3,invert:true,gamma:1,dir:'x'};
        S.shapes.push(shp);V.sel=[shp.id];V.page==='draw'||setPage('draw');V.tab='shape';changed(true);fit();
        toast('Resim eklendi. Şekil ayarlarında derinlik ve satır aralığını ayarla. V-bit veya küre uçlu bit kullan.');
      }catch(err){toast(err.message||'Resim okunamadı.');}
    };
    img.src=rd.result;
  };
  rd.readAsDataURL(file);
}

/* ---------- PCB içe aktarma ---------- */
function ensureBit(def){
  for(var i=0;i<S.bits.length;i++)if(S.bits[i].name===def.name)return i;
  S.bits.push(def);return S.bits.length-1;
}

