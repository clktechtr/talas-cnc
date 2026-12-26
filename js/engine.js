/* ===== Motor: geometri, takım yolu, G-code (DOM'a bağlı değil) ===== */
var CNC=(function(){
'use strict';
var SC=1000;
function clamp(v,a,b){return Math.min(b,Math.max(a,v));}
function toClip(pts){return pts.map(function(p){return {X:Math.round(p[0]*SC),Y:Math.round(p[1]*SC)};});}
function fromClip(path){return path.map(function(p){return [p.X/SC,p.Y/SC];});}
function dist(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1]);}
function rotPt(p,c,a){var ca=Math.cos(a),sa=Math.sin(a),dx=p[0]-c[0],dy=p[1]-c[1];return [c[0]+dx*ca-dy*sa,c[1]+dx*sa+dy*ca];}

function rdp(pts,tol){
  if(pts.length<3)return pts.slice();
  var keep=new Uint8Array(pts.length);keep[0]=1;keep[pts.length-1]=1;
  var st=[[0,pts.length-1]];
  while(st.length){
    var ab=st.pop(),a=ab[0],b=ab[1],A=pts[a],B=pts[b],dx=B[0]-A[0],dy=B[1]-A[1],l2=dx*dx+dy*dy,md=0,mi=-1;
    for(var i=a+1;i<b;i++){
      var P=pts[i],d;
      if(l2===0)d=Math.hypot(P[0]-A[0],P[1]-A[1]);
      else{var t=clamp(((P[0]-A[0])*dx+(P[1]-A[1])*dy)/l2,0,1);d=Math.hypot(P[0]-(A[0]+t*dx),P[1]-(A[1]+t*dy));}
      if(d>md){md=d;mi=i;}
    }
    if(md>tol&&mi>0){keep[mi]=1;st.push([a,mi],[mi,b]);}
  }
  return pts.filter(function(_,i){return keep[i];});
}

/* Şekil -> alt yollar (dünya koordinatı, mm, y yukarı) */
function shapeSubpaths(s){
  var sub,i,n,t;
  if(s.type==='rect')sub=[{closed:true,pts:[[0,0],[1,0],[1,1],[0,1]]}];
  else if(s.type==='ellipse'){
    var R=Math.max(s.w,s.h)/2;
    n=R<=0.05?32:clamp(Math.ceil(Math.PI/Math.acos(clamp(1-0.02/R,0,0.9999))),32,360);
    var pts=[];for(i=0;i<n;i++){t=2*Math.PI*i/n;pts.push([0.5+0.5*Math.cos(t),0.5+0.5*Math.sin(t)]);}
    sub=[{closed:true,pts:pts}];
  }else if(s.type==='poly'){
    n=clamp(Math.round(s.sides||6),3,64);var pp=[];
    for(i=0;i<n;i++){t=Math.PI/2+2*Math.PI*i/n;pp.push([0.5+0.5*Math.cos(t),0.5+0.5*Math.sin(t)]);}
    sub=[{closed:true,pts:pp}];
  }else sub=s.sub||[];
  var cx=s.x+s.w/2,cy=s.y+s.h/2,a=(s.rot||0)*Math.PI/180;
  return sub.map(function(sp){
    return {closed:sp.closed,pts:sp.pts.map(function(u){
      var p=[s.x+u[0]*s.w,s.y+u[1]*s.h];return a?rotPt(p,[cx,cy],a):p;
    })};
  });
}
function shapeBBox(s){
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  shapeSubpaths(s).forEach(function(sp){sp.pts.forEach(function(p){
    if(p[0]<mnx)mnx=p[0];if(p[0]>mxx)mxx=p[0];if(p[1]<mny)mny=p[1];if(p[1]>mxy)mxy=p[1];});});
  return {minx:mnx,miny:mny,maxx:mxx,maxy:mxy};
}
function region(s){
  var subs=shapeSubpaths(s).filter(function(p){return p.closed&&p.pts.length>=3;});
  if(!subs.length)return [];
  var c=new ClipperLib.Clipper();
  c.AddPaths(subs.map(function(p){return toClip(p.pts);}),ClipperLib.PolyType.ptSubject,true);
  var sol=new ClipperLib.Paths();
  c.Execute(ClipperLib.ClipType.ctUnion,sol,ClipperLib.PolyFillType.pftEvenOdd,ClipperLib.PolyFillType.pftEvenOdd);
  return sol;
}
function offset(paths,d){
  if(!paths.length)return [];
  var co=new ClipperLib.ClipperOffset(2,0.01*SC),sol=new ClipperLib.Paths();
  co.AddPaths(paths,ClipperLib.JoinType.jtRound,ClipperLib.EndType.etClosedPolygon);
  co.Execute(sol,d*SC);
  return sol;
}
function segDist(p,a,b){
  var dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy;
  if(l2===0)return dist(p,a);
  var t=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l2,0,1);
  return Math.hypot(p[0]-(a[0]+t*dx),p[1]-(a[1]+t*dy));
}
function hit(s,pt,tol){
  var subs=shapeSubpaths(s),i,j;
  for(i=0;i<subs.length;i++){
    var p=subs[i].pts,n=p.length,lim=subs[i].closed?n:n-1;
    for(j=0;j<lim;j++)if(segDist(pt,p[j],p[(j+1)%n])<=tol)return true;
  }
  var cl=subs.filter(function(sp){return sp.closed&&sp.pts.length>=3;});
  if(cl.length){
    var c=0,P={X:Math.round(pt[0]*SC),Y:Math.round(pt[1]*SC)};
    cl.forEach(function(sp){if(ClipperLib.Clipper.PointInPolygon(P,toClip(sp.pts))!==0)c++;});
    return c%2===1;
  }
  return false;
}

/* Kapalı çizgiyi tutucu köprülere böl. pts: ilk=son nokta olan kapalı liste */
function tabSegments(pts,n,w,centers){
  var L=[0],i;for(i=1;i<pts.length;i++)L.push(L[i-1]+dist(pts[i-1],pts[i]));
  var tot=L[L.length-1];
  var cs=null;
  if(centers&&centers.length){
    cs=centers.map(function(q){
      var bs=0,bd=1e18,k;
      for(k=1;k<pts.length;k++){
        var a=pts[k-1],b=pts[k],dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy,t=l2?Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dy)/l2)):0,
          d=Math.hypot(q[0]-(a[0]+t*dx),q[1]-(a[1]+t*dy));
        if(d<bd){bd=d;bs=L[k-1]+t*(L[k]-L[k-1]);}
      }
      return bs;
    });
    n=cs.length;
  }
  var ww=Math.min(w,tot/n*0.8),iv=[];
  for(i=0;i<n;i++){var c=cs?cs[i]:(i+0.5)*tot/n;iv.push([Math.max(0,c-ww/2),Math.min(tot,c+ww/2)]);}
  var bp=L.slice();iv.forEach(function(v){bp.push(v[0],v[1]);});
  bp=bp.filter(function(x){return x>=0&&x<=tot;}).sort(function(a,b){return a-b;});
  function at(s){
    var k=1;while(k<L.length-1&&L[k]<s)k++;
    var a=pts[k-1],b=pts[k],seg=L[k]-L[k-1],t=seg>0?(s-L[k-1])/seg:0;
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  }
  function inTab(s){for(var q=0;q<iv.length;q++)if(s>=iv[q][0]&&s<=iv[q][1])return true;return false;}
  var out=[];
  for(i=1;i<bp.length;i++){
    if(bp[i]-bp[i-1]<1e-6)continue;
    out.push({a:at(bp[i-1]),b:at(bp[i]),tab:inTab((bp[i]+bp[i-1])/2)});
  }
  return out;
}

/* Yükseklik haritası: bilinear Z düzeltmesi */
function makeComp(hm){
  if(!hm||!hm.z||hm.nx<2||hm.ny<2||hm.z.length<hm.nx*hm.ny)return null;
  return function(x,y){
    var fx=clamp((x-hm.x0)/hm.dx,0,hm.nx-1),fy=clamp((y-hm.y0)/hm.dy,0,hm.ny-1);
    var i=Math.min(hm.nx-2,Math.floor(fx)),j=Math.min(hm.ny-2,Math.floor(fy)),tx=fx-i,ty=fy-j;
    var a=hm.z[j*hm.nx+i],b=hm.z[j*hm.nx+i+1],c=hm.z[(j+1)*hm.nx+i],d=hm.z[(j+1)*hm.nx+i+1];
    return a*(1-tx)*(1-ty)+b*tx*(1-ty)+c*(1-tx)*ty+d*tx*ty;
  };
}

/* Malzeme kaldırma simülasyonu: düz uçlu freze, yükseklik haritası (heightmap) */
function Sim(W,H,cell,dia){
  this.W=W;this.H=H;this.cell=cell;this.dia=dia;
  this.nx=Math.max(1,Math.ceil(W/cell));this.ny=Math.max(1,Math.ceil(H/cell));
  this.h=new Float32Array(this.nx*this.ny);this.applied=1;
}
Sim.prototype.stamp=function(x,y,z,d,ang,tip){
  var r=(d||this.dia)/2,tn=ang?Math.tan(ang*Math.PI/360):0,tr=(tip||0)/2,c=this.cell,nx=this.nx,ny=this.ny,h=this.h;
  var rl=r;if(tn){if(z>=0)return;rl=Math.min(r,tr-z*tn+c);}
  var i0=Math.max(0,Math.floor((x-rl-c)/c)),i1=Math.min(nx-1,Math.floor((x+rl+c)/c));
  var j0=Math.max(0,Math.floor((y-rl-c)/c)),j1=Math.min(ny-1,Math.floor((y+rl+c)/c)),r2e=(rl+c*0.5)*(rl+c*0.5);
  for(var j=j0;j<=j1;j++){
    var dy=(j+0.5)*c-y;
    for(var i=i0;i<=i1;i++){
      var dx=(i+0.5)*c-x;
      var dd=dx*dx+dy*dy;
      if(dd<=r2e){
        var dist=Math.sqrt(dd),cov=dist<=r-c*0.5?1:(r+c*0.5-dist)/c;
        if(cov>0){var k=j*nx+i,zz=tn?z+Math.max(0,dist-tr)/tn:z;if(zz<0){if(cov<1)zz*=cov;if(zz<h[k])h[k]=zz;}}
      }
    }
  }
};
Sim.prototype.apply=function(moves,N){
  if(N<this.applied){this.h.fill(0);this.applied=1;}
  N=Math.min(N,moves.length);
  for(var i=this.applied;i<N;i++){
    var a=moves[i-1],b=moves[i];
    if(b.k!=='c'||(a.z>0&&b.z>0))continue;
    var len=Math.hypot(b.x-a.x,b.y-a.y),n=Math.max(1,Math.ceil(len/(this.cell*0.5)));
    for(var s=len>0?0:1;s<=n;s++){
      var t=s/n;this.stamp(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t,b.d,b.a,b.t);
    }
  }
  this.applied=Math.max(this.applied,N);
};

function emitter(o){
  var u=o.unit==='in'?25.4:1,dec=o.unit==='in'?4:3;
  var comp=makeComp(o.hm),segMax=comp?Math.max(1,Math.min(o.hm.dx,o.hm.dy)/3):1e9;
  var st={x:NaN,y:NaN,z:NaN,f:NaN},lines=[],moves=[{x:0,y:0,z:o.safeZ,k:'r',l:-1}];
  var stat={cutLen:0,time:0};
  function fmt(v){var s=(v/u).toFixed(dec);if(s.indexOf('.')>=0)s=s.replace(/0+$/,'').replace(/\.$/,'');return s==='-0'?'0':s;}
  function ne(a,b){return !(Math.abs(a-b)<1e-9);}
  function axes(x,y,z){
    var s='';
    if(x!=null&&ne(x,st.x))s+=' X'+fmt(x);
    if(y!=null&&ne(y,st.y))s+=' Y'+fmt(y);
    if(z!=null&&ne(z,st.z))s+=' Z'+fmt(z);
    return s;
  }
  function d3(x,y,z){
    var nx=x==null?st.x:x,ny=y==null?st.y:y,nz=z==null?st.z:z;
    if(isNaN(st.x)||isNaN(st.y)||isNaN(st.z))return 0;
    return Math.sqrt(Math.pow(nx-st.x,2)+Math.pow(ny-st.y,2)+Math.pow(nz-st.z,2));
  }
  function upd(x,y,z){if(x!=null)st.x=x;if(y!=null)st.y=y;if(z!=null)st.z=z;}
  return {
    raw:function(s){lines.push(s);},
    rapid:function(x,y,z){
      var a=axes(x,y,z);if(!a)return;
      stat.time+=d3(x,y,z)/o.rapid;lines.push('G0'+a);upd(x,y,z);
      moves.push({x:st.x||0,y:st.y||0,z:st.z||0,k:'r',l:lines.length-1,d:o.curDia,a:o.curAng,t:o.curTip});
    },
    feed:function(x,y,z,f){
      var cx=x==null?st.x:x,cy=y==null?st.y:y,cz=z==null?st.z:z;
      if(comp&&!isNaN(st.x)&&!isNaN(st.z)&&(st.z<=1e-4||cz<=1e-4)){
        var len=Math.hypot(cx-st.x,cy-st.y),segs=Math.max(1,Math.ceil(len/segMax)),sx=st.x,sy=st.y,sz=st.z;
        for(var k=1;k<=segs;k++){
          var t=k/segs,px=sx+(cx-sx)*t,py=sy+(cy-sy)*t,pz=sz+(cz-sz)*t;
          var dd=Math.sqrt(Math.pow(px-st.x,2)+Math.pow(py-st.y,2)+Math.pow(pz-st.z,2));
          stat.cutLen+=dd;stat.time+=dd/f;
          lines.push('G1 X'+fmt(px)+' Y'+fmt(py)+' Z'+fmt(pz+comp(px,py))+(ne(f,st.f)?' F'+fmt(f):''));
          st.f=f;st.x=px;st.y=py;st.z=pz;
          moves.push({x:px,y:py,z:pz,k:'c',l:lines.length-1,d:o.curDia,a:o.curAng,t:o.curTip});
        }
        return;
      }
      var a=axes(x,y,z);if(!a)return;
      var d=d3(x,y,z);stat.cutLen+=d;stat.time+=d/f;
      lines.push('G1'+a+(ne(f,st.f)?' F'+fmt(f):''));st.f=f;upd(x,y,z);
      moves.push({x:st.x||0,y:st.y||0,z:st.z||0,k:'c',l:lines.length-1,d:o.curDia,a:o.curAng,t:o.curTip});
    },
    forget:function(){st.x=NaN;st.y=NaN;st.z=NaN;st.f=NaN;},
    arcify:function(tol){
      var nl=[],map=new Array(lines.length),sx=NaN,sy=NaN,run=null,before=lines.length,narc=0,i;
      function coord(l,ax){var m=new RegExp(ax+'(-?[\\d.]+)').exec(l);return m?parseFloat(m[1])*u:null;}
      function circ(a,b,c){
        var d=2*(a[0]*(b[1]-c[1])+b[0]*(c[1]-a[1])+c[0]*(a[1]-b[1]));
        if(Math.abs(d)<1e-9)return null;
        var a2=a[0]*a[0]+a[1]*a[1],b2=b[0]*b[0]+b[1]*b[1],c2=c[0]*c[0]+c[1]*c[1];
        var ux=(a2*(b[1]-c[1])+b2*(c[1]-a[1])+c2*(a[1]-b[1]))/d,uy=(a2*(c[0]-b[0])+b2*(a[0]-c[0])+c2*(b[0]-a[0]))/d;
        return {x:ux,y:uy,r:Math.hypot(a[0]-ux,a[1]-uy)};
      }
      function fit(P,i0,j0){
        var m=(i0+j0)>>1,c=circ(P[i0],P[m],P[j0]);
        if(!c||c.r<0.2||c.r>2000)return null;
        var k,sg=0,sweep=0,prevA=Math.atan2(P[i0][1]-c.y,P[i0][0]-c.x);
        for(k=i0;k<=j0;k++){
          if(Math.abs(Math.hypot(P[k][0]-c.x,P[k][1]-c.y)-c.r)>tol)return null;
          if(k>i0){
            /* kenar ile yay arasındaki sapma (sagitta): seyrek noktalar (dikdörtgenin 4, altıgenin 6 köşesi aynı çember üzerindedir) yay sayılmasın: adım açısı en fazla ~23°, sapma en fazla 0.03 mm */
            var hc=Math.hypot(P[k][0]-P[k-1][0],P[k][1]-P[k-1][1])/2;
            if(hc>c.r*0.999||c.r-Math.sqrt(c.r*c.r-hc*hc)>0.03||2*Math.asin(hc/c.r)>0.4)return null;
            var a=Math.atan2(P[k][1]-c.y,P[k][0]-c.x),da=a-prevA;
            while(da>Math.PI)da-=2*Math.PI;while(da<-Math.PI)da+=2*Math.PI;
            if(Math.abs(da)<1e-9)return null;
            var sgn=da>0?1:-1;if(sg&&sgn!==sg)return null;sg=sgn;sweep+=da;prevA=a;
          }
        }
        if(Math.abs(sweep)>1.5*Math.PI)return null;
        return {x:c.x,y:c.y,r:c.r,ccw:sg>0};
      }
      function flush(){
        if(!run)return;
        var P=run.pts,n=P.length-1,k=0,out=[];
        // out: list of {from,to,arc}
        while(k<n){
          var best=null,j;
          for(j=k+3;j<=n;j++){var f=fit(P,k,j);if(f)best={j:j,f:f};else break;}
          if(best){
            var f2=best.f,I=+(f2.x-P[k][0]).toFixed(4),J=+(f2.y-P[k][1]).toFixed(4),
              rs=Math.hypot(I,J),re=Math.hypot(P[best.j][0]-P[k][0]-I,P[best.j][1]-P[k][1]-J);
            if(Math.abs(rs-re)<0.003){out.push({from:k,to:best.j,I:I,J:J,ccw:f2.ccw});k=best.j;continue;}
          }
          out.push({from:k,to:k+1,arc:false});k++;
        }
        out.forEach(function(seg){
          if(seg.I===undefined){
            var ol=run.idx[seg.to-1];map[ol]=nl.length;nl.push(lines[ol]);
          }else{
            var first=seg.from===0,e=P[seg.to],txt=(seg.ccw?'G3':'G2')+' X'+fmt(e[0])+' Y'+fmt(e[1])+' I'+fmt(seg.I)+' J'+fmt(seg.J)+(first&&run.f?' F'+run.f:'');
            var ni=nl.length;nl.push(txt);narc++;
            for(var q=seg.from;q<seg.to;q++)map[run.idx[q]]=ni;
          }
        });
        run=null;
      }
      for(i=0;i<lines.length;i++){
        var l=lines[i],isG1=/^G1 /.test(l),x=isG1?coord(l,'X'):null,y=isG1?coord(l,'Y'):null,z=isG1?/Z/.test(l):false;
        if(isG1&&!z&&(x!==null||y!==null)&&!isNaN(sx)&&!isNaN(sy)){
          var fw=/ F([\d.]+)/.exec(l),nx=x!==null?x:sx,ny=y!==null?y:sy;
          if(run&&fw){flush();}
          if(!run)run={pts:[[sx,sy]],idx:[],f:fw?fw[1]:null};
          run.pts.push([nx,ny]);run.idx.push(i);sx=nx;sy=ny;
          continue;
        }
        flush();
        map[i]=nl.length;nl.push(l);
        var mx=/^G[01]\b/.test(l)||/^G[23]\b/.test(l);
        if(mx){var px=coord(l,'X'),py=coord(l,'Y');if(px!==null)sx=px;if(py!==null)sy=py;}
        else if(/^G(28|53)/.test(l)){sx=NaN;sy=NaN;}
      }
      flush();
      lines.length=0;nl.forEach(function(t){lines.push(t);});
      moves.forEach(function(m){if(m.l>=0&&map[m.l]!==undefined)m.l=map[m.l];});
      return {arcs:narc,saved:before-lines.length};
    },
    x:function(){return st.x;},y:function(){return st.y;},z:function(){return st.z;},
    lines:lines,moves:moves,stat:stat
  };
}

function generate(P){
  var bit=P.bit,r=bit.dia/2,step=Math.max(0.05,bit.dia*bit.stepover/100);P.curDia=bit.dia;P.curAng=bit.type==='v'?(bit.angle||60):0;P.curTip=bit.type==='v'?(bit.tip||0):0;
  var safe=P.safeZ,hop=Math.min(safe,1.5),warnings=[],em=emitter(P),W=P.work||{w:1e9,h:1e9,t:1e9};
  function clean(t){
    var tr={'ç':'c','Ç':'C','ğ':'g','Ğ':'G','ı':'i','İ':'I','ö':'o','Ö':'O','ş':'s','Ş':'S','ü':'u','Ü':'U'};
    return String(t).replace(/[çÇğĞıİöÖşŞüÜ]/g,function(c){return tr[c];}).replace(/[^\x20-\x7E]/g,'').replace(/[()]/g,'');
  }
  em.raw('('+clean('Talas CNC - '+(P.name||'proje'))+')');
  em.raw('(Bit D='+bit.dia+'mm F='+bit.feed+' plunge='+bit.plunge+' stepdown='+bit.stepdown+')');
  em.raw(P.unit==='in'?'G20':'G21');em.raw('G90');em.raw('G17');em.raw('G94');
  em.rapid(null,null,safe);
  if(P.hm&&makeComp(P.hm))em.raw('(Height map aktif: Z degerleri tabla egimine gore duzeltildi)');
  if(P.hm&&P.hm.demo)warnings.push('Yükseklik haritası örnek veridir, gerçek yüzeyi yansıtmaz. Gerçek kesim için taramayı yeniden yap.');
  if(P.spindle){em.raw('M3 S'+Math.round(bit.rpm));em.raw('G4 P2');}
  if(P.table&&P.wpos){
    var TB=P.table,WP=P.wpos;
    if(WP.x<-1e-6||WP.y<-1e-6||WP.x+W.w>TB.w+1e-6||WP.y+W.h>TB.h+1e-6)warnings.push('Malzeme tabla ölçüsünün ('+TB.w+' × '+TB.h+' mm) dışına taşıyor.');
    if(W.t+safe>TB.z+1e-6)warnings.push('Malzeme kalınlığı + güvenli Z ('+(W.t+safe)+' mm), Z kursunu ('+TB.z+' mm) aşıyor.');
  }

  function levels(depth){
    var n=Math.max(1,Math.ceil(depth/bit.stepdown-1e-9)),a=[];
    for(var i=1;i<=n;i++)a.push(-depth*i/n);
    return a;
  }
  function approach(x,y,h){
    if(isNaN(em.z())||em.z()<h)em.rapid(null,null,h);
    em.rapid(x,y,null);
    if(em.z()>0.5)em.rapid(null,null,0.5);
  }
  function rotateTo(ring,pos){
    var open=ring.slice(0,ring.length-1),bi=0,bd=1e18;
    open.forEach(function(p,i){var d=dist(p,pos);if(d<bd){bd=d;bi=i;}});
    var out=open.slice(bi).concat(open.slice(0,bi));out.push(out[0]);return out;
  }
  function closeRing(p){var q=p.slice();q.push(p[0]);return q;}
  function orderNN(rings,pos){
    var rest=rings.slice(),out=[],cur=pos;
    while(rest.length){
      var bi=0,bd=1e18;
      rest.forEach(function(rg,i){var d=dist(rg[0],cur);if(d<bd){bd=d;bi=i;}});
      var rg=rotateTo(rest.splice(bi,1)[0],cur);out.push(rg);cur=rg[0];
    }
    return out;
  }
  function ringLen(path){var L=0,i;for(i=1;i<path.length;i++)L+=dist(path[i-1],path[i]);return L;}
  function isClosed(path){return path.length>3&&dist(path[0],path[path.length-1])<1e-9;}
  function walkRamp(path,z0,z){
    var V0=path.slice(0,path.length-1),n=V0.length,per=ringLen(path),ang=Math.max(0.5,Math.min(45,P.rampAngle||3))*Math.PI/180;
    var L=Math.min((z0-z)/Math.tan(ang),per*8),d=0,k=0,endP=null,zz;
    while(!endP){
      var A=V0[k%n],B=V0[(k+1)%n],sl=dist(A,B);
      if(sl<1e-9){k++;continue;}
      if(d+sl<=L+1e-9){d+=sl;zz=z0-(z0-z)*Math.min(1,d/L);em.feed(B[0],B[1],zz,bit.feed);k++;if(d>=L-1e-9)endP=B;}
      else{var t=(L-d)/sl,pp=[A[0]+(B[0]-A[0])*t,A[1]+(B[1]-A[1])*t];em.feed(pp[0],pp[1],z,bit.feed);endP=pp;d=L;}
    }
    var kk=k%n,ring=[endP],j;
    if(Math.abs(endP[0]-V0[kk][0])+Math.abs(endP[1]-V0[kk][1])<1e-9){/* uç noktası köşe */}
    for(j=1;j<=n;j++){var v=V0[(kk+j)%n];ring.push(v);}
    ring=ring.filter(function(q,i2,ar){return i2===0||dist(q,ar[i2-1])>1e-9;});
    ring.push(endP);
    for(j=1;j<ring.length;j++)em.feed(ring[j][0],ring[j][1],z,bit.feed);
    return ring;
  }
  function unit2(a,b){var dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1;return [dx/L,dy/L];}
  function leadRing(path,z,side){
    var n=path.length,i=1;while(i<n-1&&dist(path[0],path[i])<1e-6)i++;
    var t=unit2(path[0],path[i]),j=n-2;while(j>0&&dist(path[n-1],path[j])<1e-6)j--;
    var t2=unit2(path[j],path[n-1]),per=ringLen(path),R=P.leadR>0?P.leadR:Math.max(1,bit.dia*0.5);
    R=Math.max(0.2,Math.min(R,per/12));
    function nrm(tt){return side==='R'?[tt[1],-tt[0]]:[-tt[1],tt[0]];}
    var w=nrm(t),w2=nrm(t2),c=[path[0][0]+w[0]*R,path[0][1]+w[1]*R],S0=[c[0]-t[0]*R,c[1]-t[1]*R],k,ph;
    var z0=em.z();
    if(isNaN(z0)||z0>0.2){em.rapid(S0[0],S0[1],null);}
    else em.feed(S0[0],S0[1],null,bit.feed);
    if(Math.abs(em.z()-z)>1e-9)em.feed(null,null,z,bit.plunge);
    for(k=1;k<=8;k++){ph=-Math.PI/2+Math.PI/2*k/8;em.feed(c[0]+R*(-w[0]*Math.cos(ph)+t[0]*Math.sin(ph)),c[1]+R*(-w[1]*Math.cos(ph)+t[1]*Math.sin(ph)),z,bit.feed);}
    for(k=1;k<n;k++)em.feed(path[k][0],path[k][1],z,bit.feed);
    var e=path[n-1],c2=[e[0]+w2[0]*R,e[1]+w2[1]*R];
    for(k=1;k<=8;k++){ph=Math.PI/2*k/8;em.feed(c2[0]+R*(-w2[0]*Math.cos(ph)+t2[0]*Math.sin(ph)),c2[1]+R*(-w2[1]*Math.cos(ph)+t2[1]*Math.sin(ph)),z,bit.feed);}
    return null;
  }
  function pathAt(path,z,tabInfo,side){
    var segs=null,i;
    if(tabInfo&&z<tabInfo.top-1e-9)segs=tabSegments(path,tabInfo.n,tabInfo.w,tabInfo.pts);
    if(!segs){
      var closed=isClosed(path),z0=em.z();
      if(side&&P.lead&&closed)return leadRing(path,z,side);
      if(P.entry==='ramp'&&closed&&(isNaN(z0)||z0>z+1e-6)){
        if(isNaN(z0)||z0>0.2)em.feed(null,null,0.2,bit.plunge);
        return walkRamp(path,Math.min(0.2,em.z()),z);
      }
      if(Math.abs(em.z()-z)>1e-9)em.feed(null,null,z,bit.plunge);
      for(i=1;i<path.length;i++)em.feed(path[i][0],path[i][1],z,bit.feed);
      return null;
    }
    segs.forEach(function(sg){
      var zt=sg.tab?Math.max(z,tabInfo.top):z;
      if(Math.abs(em.z()-zt)>1e-9)em.feed(null,null,zt,bit.plunge);
      em.feed(sg.b[0],sg.b[1],zt,bit.feed);
    });
    return null;
  }
  function contourJob(paths,depth,tabInfo,side){
    var lv=levels(depth),pos=[em.x()||0,em.y()||0];
    var closed=paths.filter(function(p){return p.closed;}).map(function(p){return p.pts;});
    var open=paths.filter(function(p){return !p.closed;}).map(function(p){return p.pts;});
    orderNN(closed,pos).forEach(function(ring){
      approach(ring[0][0],ring[0][1],hop>0?safe:safe);
      lv.forEach(function(z){ring=pathAt(ring,z,tabInfo,side)||ring;});
    });
    open.forEach(function(p){
      approach(p[0][0],p[0][1],safe);
      lv.forEach(function(z,i){pathAt(i%2===0?p:p.slice().reverse(),z,null);});
    });
  }
  function pocketJob(reg,depth){
    var groups=[],i,rings;
    for(i=0;i<3000;i++){
      var res=offset(reg,-(r+i*step));
      if(!res.length)break;
      groups.push(res.map(function(p){return closeRing(fromClip(p));}));
    }
    if(!groups.length)return false;
    var all=[],pos=[em.x()||0,em.y()||0];
    groups.forEach(function(g){var o=orderNN(g,pos);all=all.concat(o);pos=o[o.length-1][0];});
    levels(depth).forEach(function(z){
      all.forEach(function(ring,k){
        var near=k>0&&em.z()<-1e-9&&dist([em.x(),em.y()],ring[0])<=step*1.6;
        if(near){em.feed(ring[0][0],ring[0][1],z,bit.feed);}
        else{approach(ring[0][0],ring[0][1],hop);}
        all[k]=pathAt(ring,z,null,null)||ring;
      });
    });
    return true;
  }

  var order={drill:0,relief:1.1,pocket:1,inside:1,vcarve:1.5,iso:1.2,online:2,outside:3};
  var list=(P.shapes||[]).map(function(s,i){return {s:s,i:i};}).filter(function(o){
    return o.s.cut&&o.s.cut.type&&o.s.cut.type!=='none'&&o.s.cut.depth>0;
  });
  function bidx(s){var k=s.cut.bitIdx;return (k!=null&&P.bitsAll&&P.bitsAll[k])?k:(P.bitIdx||0);}
  function bkey(s){var k=bidx(s);return k===(P.bitIdx||0)?-1:k;}
  list.sort(function(a,b){return bkey(a.s)-bkey(b.s)||(a.s.face?-10:0)+order[a.s.cut.type]-((b.s.face?-10:0)+order[b.s.cut.type])||a.i-b.i;});
  (function(){
    var res=[],cur=[0,0],i=0;
    while(i<list.length){
      var j=i;while(j<list.length&&list[j].s.cut.type===list[i].s.cut.type&&!!list[j].s.face===!!list[i].s.face&&bidx(list[j].s)===bidx(list[i].s))j++;
      var rest=list.slice(i,j);
      while(rest.length){
        var bi=0,bd=1e18;
        rest.forEach(function(o,k){var b=shapeBBox(o.s),d=dist([(b.minx+b.maxx)/2,(b.miny+b.maxy)/2],cur);if(d<bd-1e-9){bd=d;bi=k;}});
        var pk=rest.splice(bi,1)[0],bb=shapeBBox(pk.s);cur=[(bb.minx+bb.maxx)/2,(bb.miny+bb.maxy)/2];res.push(pk);
      }
      i=j;
    }
    list=res;
  })();
  var kerfWarn={},curBit=P.bitIdx||0,changes=0;
  list.forEach(function(o){
    var bi=bidx(o.s);
    if(bi!==curBit){
      var nb=P.bitsAll[bi];changes++;
      em.rapid(null,null,safe);
      if(P.spindle)em.raw('M5');
      em.raw('M0 (Bit degistir: '+clean(nb.name||'bit')+' D='+nb.dia+'mm. Z0 yeniden ayarla, sonra devam)');
      em.forget();em.raw('G90');
      if(P.spindle){em.raw('M3 S'+Math.round(nb.rpm));em.raw('G4 P2');}
      em.raw('(Bit D='+nb.dia+'mm F='+nb.feed+' plunge='+nb.plunge+' stepdown='+nb.stepdown+')');
      em.rapid(null,null,safe);
      bit=nb;r=bit.dia/2;step=Math.max(0.05,bit.dia*bit.stepover/100);P.curDia=bit.dia;P.curAng=bit.type==='v'?(bit.angle||60):0;P.curTip=bit.type==='v'?(bit.tip||0):0;curBit=bi;
    }
    var s=o.s,c=s.cut,nm=s.name||s.type,bb=shapeBBox(s),pad=c.type==='outside'?r:0;
    if(!s.face&&(bb.minx-pad<-0.01||bb.miny-pad<-0.01||bb.maxx+pad>W.w+0.01||bb.maxy+pad>W.h+0.01))
      warnings.push('"'+nm+'" malzeme sınırının dışına taşıyor.');
    if(c.depth>W.t+1)warnings.push('"'+nm+'" derinliği malzeme kalınlığından fazla; altlığı keser.');
    var tabInfo=null;
    if(c.tabs&&(c.type==='outside'||c.type==='inside'||c.type==='online')&&(c.tabN>0||(c.tabPts&&c.tabPts.length))&&c.tabW>0&&c.depth>c.tabH)
      tabInfo={n:Math.round(c.tabN||(c.tabPts||[]).length),w:c.tabW,top:-c.depth+c.tabH,pts:c.tabPts||null};
    if(c.type==='drill'){
      var cx=s.x+s.w/2,cy=s.y+s.h/2;
      approach(cx,cy,safe);
      levels(c.depth).forEach(function(z,i,arr){
        em.feed(null,null,z,bit.plunge);
        if(i<arr.length-1)em.rapid(null,null,hop);
      });
    }else if(c.type==='relief'){
        var im=s.img;
        if(!im||!im.b64){warnings.push('"'+nm+'" için resim yok. "Resim → kabartma" ile içe aktar.');return;}
        var G=decodeGray(im),spc=Math.max(0.05,c.spacing||0.3),dpt=c.depth,inv=c.invert!==false,gam=c.gamma||1,xd=c.dir!=='y';
        var len1=xd?s.h:s.w,len2=xd?s.w:s.h,nL=Math.max(1,Math.round(len1/spc)),ds=Math.max(0.05,Math.min(spc,len2/Math.max(1,(xd?G.w:G.h)-1))),nP=Math.max(2,Math.ceil(len2/ds)+1);
        if(nL*nP>3e6){warnings.push('"'+nm+'" çok büyük: satır aralığını artır.');return;}
        var lastPt=null,lineNo,totPts=0;
        for(lineNo=0;lineNo<=nL;lineNo++){
          var t1=Math.min(len1,lineNo*len1/nL),prof=[],ip;
          for(ip=0;ip<nP;ip++){
            var t2=Math.min(len2,ip*len2/(nP-1)),u=xd?t2/len2:t1/len1,v=xd?t1/len1:t2/len2,gv=grayAt(G,Math.max(0,Math.min(1,u)),Math.max(0,Math.min(1,v)))/255;
            var lv=Math.pow(Math.max(0,inv?1-gv:gv),gam);if(lv<0.02)lv=0;
            prof.push([t2,-dpt*lv]);
          }
          prof=rdp(prof,0.02);
          if(lineNo%2===1)prof.reverse();
          var pts=prof.map(function(q){return xd?[s.x+q[0],s.y+t1,q[1]]:[s.x+t1,s.y+q[0],q[1]];});
          if(!lastPt){approach(pts[0][0],pts[0][1],hop);if(pts[0][2]<0)em.feed(null,null,pts[0][2],bit.plunge);else em.feed(null,null,0,bit.plunge);}
          else{em.feed(pts[0][0],pts[0][1],Math.max(lastPt[2],pts[0][2]),bit.feed);if(Math.abs(em.z()-pts[0][2])>1e-9)em.feed(null,null,pts[0][2],bit.plunge);}
          var k3;totPts+=pts.length;
          for(k3=1;k3<pts.length;k3++){
            var dxy=Math.hypot(pts[k3][0]-pts[k3-1][0],pts[k3][1]-pts[k3-1][1]),dzz=pts[k3-1][2]-pts[k3][2],fd=dzz>dxy*0.7?Math.min(bit.feed,bit.plunge*1.5):bit.feed;
            em.feed(pts[k3][0],pts[k3][1],pts[k3][2],fd);
          }
          lastPt=pts[pts.length-1];
        }
        if(totPts>60000)warnings.push('"'+nm+'": çok fazla satır ('+totPts+'). Satır aralığını artır veya resmi küçült, yoksa gönderim uzun sürer.');
    }else if(c.type==='online'){
      var subs=shapeSubpaths(s).filter(function(sp){return sp.pts.length>=2;}).map(function(sp){
        return {closed:sp.closed&&sp.pts.length>=3,pts:sp.closed?closeRing(sp.pts):sp.pts};
      });
      if(!subs.length){warnings.push('"'+nm+'" için yol bulunamadı.');return;}
      contourJob(subs,c.depth,tabInfo);
    }else{
      var reg=region(s);
      if(!reg.length){warnings.push('"'+nm+'" kapalı bir şekil değil. "Çizgi üstünde" kesimini kullan.');return;}
      if(c.type==='outside'||c.type==='inside'){
        var off=offset(reg,c.type==='outside'?r:-r);
        if(!off.length){warnings.push('"'+nm+'" için bit çok büyük (D='+bit.dia+' mm). Daha ince bit seç.');return;}
        contourJob(off.map(function(p){return {closed:true,pts:closeRing(fromClip(p))};}),c.depth,tabInfo,c.type==='outside'?'R':'L');
      }else if(c.type==='iso'){
        if(bit.type!=='v'){warnings.push('"'+nm+'" PCB izolasyonu için V-bit gerekir. Bit ayarlarında bit tipini "V-bit" yap.');return;}
        var ip=isoParams(bit,c),ik;
        if(ip.W/2>bit.dia/2+1e-6)warnings.push('"'+nm+'": '+c.depth+' mm derinlikte kesim genişliği ('+ip.W.toFixed(2)+' mm) bit çapından ('+bit.dia+' mm) büyük.');
        for(ik=0;ik<ip.N;ik++){
          var ioff=offset(reg,ip.o0+ik*ip.step);
          if(!ioff.length)break;
          contourJob(ioff.map(function(p){return {closed:true,pts:closeRing(fromClip(p))};}),c.depth,null);
        }
      }else if(c.type==='vcarve'){
        if(bit.type!=='v'){warnings.push('"'+nm+'" için V-gravür seçili ama aktif bit V-bit değil. Bit ayarlarında bit tipini "V-bit" yap.');return;}
        var tn=Math.tan((bit.angle||60)*Math.PI/360),vtip=(bit.tip||0)/2,dMax=Math.min(c.depth,Math.max(0,(r-vtip))/tn),dz=Math.max(0.05,Math.min(0.25,dMax/12)),vr=[],zi;
        if(dMax<c.depth-1e-6)warnings.push('"'+nm+'" derinliği bit çapı ile sınırlı: en fazla '+dMax.toFixed(2)+' mm gidilebilir.');
        for(zi=dz;zi<=dMax+1e-9;zi+=dz){
          var ring=offset(reg,-(vtip+zi*tn));
          if(!ring.length)break;
          vr.push({z:-zi,rings:ring.map(function(p){return closeRing(fromClip(p));})});
        }
        if(!vr.length){warnings.push('"'+nm+'" V-gravür için çok dar.');return;}
        var vpos=[em.x()||0,em.y()||0];
        vr.forEach(function(lv){
          orderNN(lv.rings,vpos).forEach(function(rg){
            approach(rg[0][0],rg[0][1],hop);
            pathAt(rg,lv.z,null);vpos=rg[0];
          });
        });
        var lastIn=offset(reg,-(vtip+dMax*tn));
        if(lastIn.length&&!c.inlay){
          var need=dMax,gi;
          for(gi=0;gi<200;gi++){need+=0.25;if(!offset(reg,-(vtip+need*tn)).length)break;}
          warnings.push('"'+nm+'" V-gravürde ortada işlenmeyen düz bölge kalır. Tam oyma için '+need.toFixed(1)+' mm derinlik gerekir'+(vtip+need*tn>r+1e-6?' (bit çapı yetmiyor, daha geniş V-bit seç veya içini düz bitle boşalt).':'.'));
        }
      }else if(c.type==='pocket'){
        if(!pocketJob(reg,c.depth))warnings.push('"'+nm+'" cebi için bit çok büyük (D='+bit.dia+' mm).');
      }
    }
    em.rapid(null,null,safe);
  });
  em.rapid(null,null,safe);
  em.rapid(0,0,null);
  if(P.spindle)em.raw('M5');
  em.raw('M30');
  var arcInfo={arcs:0,saved:0};
  if(P.arcs!==false&&!P.hm)arcInfo=em.arcify(0.01);
  if(!list.length)warnings.push('Kesilecek şekil yok. Bir şekil seçip kesim tipini ayarla.');
  return {gcode:em.lines.join('\n')+'\n',lines:em.lines,moves:em.moves,warnings:warnings,
    stats:{timeMin:em.stat.time,cutLen:em.stat.cutLen,lineCount:em.lines.length,toolChanges:changes,arcs:arcInfo.arcs,arcSaved:arcInfo.saved}};
}

/* Boole işlemleri: kapalı şekillerin bölgeleri (even-odd) Clipper ile birleştirilir/çıkarılır/kesiştirilir */
function boolOp(op,shapes){
  var regs=shapes.map(region).filter(function(r){return r.length>0;});
  if(regs.length<2)return [];
  var CT=ClipperLib.ClipType,PF=ClipperLib.PolyFillType,PT=ClipperLib.PolyType;
  function run(type,subj,clip){
    var c=new ClipperLib.Clipper();
    c.AddPaths(subj,PT.ptSubject,true);c.AddPaths(clip,PT.ptClip,true);
    var sol=new ClipperLib.Paths();c.Execute(type,sol,PF.pftNonZero,PF.pftNonZero);return sol;
  }
  var acc=regs[0],i,type=op==='union'?CT.ctUnion:op==='intersect'?CT.ctIntersection:CT.ctDifference;
  for(i=1;i<regs.length;i++){acc=run(type,acc,regs[i]);if(!acc.length&&op!=='union')break;}
  return acc;
}
/* ---------- PCB: Gerber (RS-274X) ve Excellon ---------- */
function pcbUnion(paths){
  if(!paths.length)return [];
  var c=new ClipperLib.Clipper(),sol=new ClipperLib.Paths();
  c.AddPaths(paths,ClipperLib.PolyType.ptSubject,true);
  c.Execute(ClipperLib.ClipType.ctUnion,sol,ClipperLib.PolyFillType.pftNonZero,ClipperLib.PolyFillType.pftNonZero);
  return sol;
}
function pcbDiff(a,b){
  if(!a.length||!b.length)return a;
  var c=new ClipperLib.Clipper(),sol=new ClipperLib.Paths();
  c.AddPaths(a,ClipperLib.PolyType.ptSubject,true);c.AddPaths(b,ClipperLib.PolyType.ptClip,true);
  c.Execute(ClipperLib.ClipType.ctDifference,sol,ClipperLib.PolyFillType.pftNonZero,ClipperLib.PolyFillType.pftNonZero);
  return sol;
}
function pcbCircle(cx,cy,d){
  var r=d/2,n=r<=0?12:Math.max(12,Math.min(96,Math.ceil(Math.PI/Math.acos(Math.max(0,1-0.005/Math.max(r,0.006)))))),pts=[],i;
  for(i=0;i<n;i++){var a=2*Math.PI*i/n;pts.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}
  return pts;
}
function pcbHull(pts){
  pts=pts.slice().sort(function(a,b){return a[0]-b[0]||a[1]-b[1];});
  if(pts.length<3)return pts;
  function cr(o,a,b){return (a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);}
  var lo=[],up=[],i;
  for(i=0;i<pts.length;i++){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],pts[i])<=0)lo.pop();lo.push(pts[i]);}
  for(i=pts.length-1;i>=0;i--){while(up.length>=2&&cr(up[up.length-2],up[up.length-1],pts[i])<=0)up.pop();up.push(pts[i]);}
  lo.pop();up.pop();return lo.concat(up);
}
function pcbStroke(pts,w){
  if(pts.length<2||w<=0)return [];
  var co=new ClipperLib.ClipperOffset(2,0.004*SC),sol=new ClipperLib.Paths();
  co.AddPath(toClip(pts),ClipperLib.JoinType.jtRound,ClipperLib.EndType.etOpenRound);
  co.Execute(sol,w/2*SC);return sol;
}
function pcbRot(p,deg){var a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return [p[0]*c-p[1]*s,p[0]*s+p[1]*c];}
function pcbExpr(e,vars){
  e=String(e).replace(/\$(\d+)/g,function(m,n){return '('+(vars[+n]||0)+')';}).replace(/x/gi,'*');
  if(!/^[0-9eE+\-*\/().\s]*$/.test(e))return 0;
  try{var v=Function('"use strict";return ('+e+')')();return isFinite(v)?v:0;}catch(_){return 0;}
}
/* makro açıklaması -> halka listesi (mm), yerel koordinat */
function pcbMacro(body,params,U){
  var vars={},i,acc=[];
  params.forEach(function(v,k){vars[k+1]=v;});
  body.forEach(function(st){
    st=st.trim();if(!st||/^0\s/.test(st))return;
    var m=/^\$(\d+)\s*=\s*(.+)$/.exec(st);
    if(m){vars[+m[1]]=pcbExpr(m[2],vars);return;}
    var a=st.split(',').map(function(x){return pcbExpr(x,vars);}),code=a[0],ex=a[1],pts=null,rot=0;
    if(code===1){rot=a[5]||0;var c0=pcbRot([a[3],a[4]],rot);pts=pcbCircle(c0[0],c0[1],a[2]);}
    else if(code===20){
      rot=a[7]||0;var w=a[2],x1=a[3],y1=a[4],x2=a[5],y2=a[6],dx=x2-x1,dy=y2-y1,L=Math.hypot(dx,dy)||1,nx=-dy/L*w/2,ny=dx/L*w/2;
      pts=[[x1+nx,y1+ny],[x2+nx,y2+ny],[x2-nx,y2-ny],[x1-nx,y1-ny]].map(function(p){return pcbRot(p,rot);});
    }else if(code===21){
      rot=a[6]||0;var w2=a[2]/2,h2=a[3]/2,cx=a[4],cy=a[5];
      pts=[[cx-w2,cy-h2],[cx+w2,cy-h2],[cx+w2,cy+h2],[cx-w2,cy+h2]].map(function(p){return pcbRot(p,rot);});
    }else if(code===22){
      rot=a[6]||0;var ww=a[2],hh=a[3],lx=a[4],ly=a[5];
      pts=[[lx,ly],[lx+ww,ly],[lx+ww,ly+hh],[lx,ly+hh]].map(function(p){return pcbRot(p,rot);});
    }else if(code===4){
      var n=a[2];rot=a[3+2*(n+1)]||0;pts=[];
      for(i=0;i<=n;i++)pts.push(pcbRot([a[3+2*i],a[4+2*i]],rot));
      pts.pop();
    }else if(code===5){
      var nv=Math.max(3,Math.round(a[2])),pcx=a[3],pcy=a[4],pd=a[5];rot=a[6]||0;pts=[];
      for(i=0;i<nv;i++){var an2=2*Math.PI*i/nv;pts.push(pcbRot([pcx+pd/2*Math.cos(an2),pcy+pd/2*Math.sin(an2)],rot));}
    }
    if(!pts||pts.length<3)return;
    var cp=toClip(pts.map(function(p){return [p[0]*U,p[1]*U];}));
    if(ex===0)acc=pcbDiff(acc,[cp]);else acc=pcbUnion(acc.concat([cp]));
  });
  return acc.map(function(p){return fromClip(p);});
}
function pcbNum(s,fmt,zero){
  var neg=s.charAt(0)==='-';if(neg||s.charAt(0)==='+')s=s.slice(1);
  var v;
  if(s.indexOf('.')>=0)v=parseFloat(s);
  else{
    var n=fmt.i+fmt.d;
    if(zero==='T'){while(s.length<n)s+='0';}else{while(s.length<n)s='0'+s;}
    v=parseInt(s.slice(0,s.length-fmt.d)||'0',10)+(fmt.d?parseInt(s.slice(s.length-fmt.d),10)/Math.pow(10,fmt.d):0);
  }
  return neg?-v:v;
}
function parseGerber(text){
  var U=1,fmt={i:2,d:4},zero='L',aps={},macros={},cur=null,x=0,y=0,mode='G01',multi=true,inRegion=false,pol='D';
  var dark=[],acc=[],lines=[],lineCur=null,strokeCur=null,regCur=null,regs=[],flashes=[],func='',notes={},
      segs=text.replace(/\r/g,'').replace(/\n/g,'').split('%');
  function flushPending(){
    if(!dark.length)return;
    if(pol==='D')acc=pcbUnion(acc.concat(dark));else acc=pcbDiff(acc,pcbUnion(dark));
    dark=[];
  }
  function flushStroke(){
    if(strokeCur&&strokeCur.pts.length>=2){
      var ap=strokeCur.ap;
      if(ap&&ap.t==='C'){pcbStroke(strokeCur.pts,ap.d*1).forEach(function(p){dark.push(p);});}
      else if(ap&&ap.poly){
        var P=strokeCur.pts,i2;
        for(i2=0;i2<P.length-1;i2++){
          var h=pcbHull(ap.poly.map(function(q){return [q[0]+P[i2][0],q[1]+P[i2][1]];}).concat(ap.poly.map(function(q){return [q[0]+P[i2+1][0],q[1]+P[i2+1][1]];})));
          if(h.length>=3)dark.push(toClip(h));
        }
      }
    }
    strokeCur=null;
  }
  function flushLine(){if(lineCur&&lineCur.length>=2)lines.push(lineCur);lineCur=null;}
  function flushRegion(){
    if(regCur&&regCur.length>=3)dark.push(toClip(regCur));
    regCur=null;
  }
  function tess(sx,sy,ex,ey,i,j,cw){
    var cx,cy,tol=0.005,pts=[];
    if(multi){cx=sx+i;cy=sy+j;}
    else{
      var best=null,sgn=[[1,1],[1,-1],[-1,1],[-1,-1]],k;
      for(k=0;k<4;k++){
        var tx=sx+sgn[k][0]*Math.abs(i),ty=sy+sgn[k][1]*Math.abs(j),e=Math.abs(Math.hypot(sx-tx,sy-ty)-Math.hypot(ex-tx,ey-ty));
        var a0=Math.atan2(sy-ty,sx-tx),a1=Math.atan2(ey-ty,ex-tx),sw=cw?(a1>a0?a1-a0-2*Math.PI:a1-a0):(a1<a0?a1-a0+2*Math.PI:a1-a0);
        if(Math.abs(sw)>Math.PI/2+1e-3&&!(sx===ex&&sy===ey))e+=1;
        if(!best||e<best.e)best={e:e,cx:tx,cy:ty};
      }
      cx=best.cx;cy=best.cy;
    }
    var r=Math.hypot(sx-cx,sy-cy),a0=Math.atan2(sy-cy,sx-cx),a1=Math.atan2(ey-cy,ex-cx),sw;
    if(Math.abs(sx-ex)<1e-9&&Math.abs(sy-ey)<1e-9)sw=cw?-2*Math.PI:2*Math.PI;
    else sw=cw?(a1>=a0?a1-a0-2*Math.PI:a1-a0):(a1<=a0?a1-a0+2*Math.PI:a1-a0);
    var step=r>tol?2*Math.acos(Math.max(-1,1-tol/r)):Math.PI/4,n=Math.max(3,Math.ceil(Math.abs(sw)/Math.max(step,0.02))),k2;
    for(k2=1;k2<=n;k2++){var a=a0+sw*k2/n;pts.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}
    pts[pts.length-1]=[ex,ey];
    return pts;
  }
  function apPolys(ap,fx,fy){
    if(ap.t==='C')return [toClip(pcbCircle(fx,fy,ap.d))];
    if(ap.rings)return ap.rings.map(function(r){return toClip(r.map(function(q){return [q[0]+fx,q[1]+fy];}));});
    if(ap.poly)return [toClip(ap.poly.map(function(q){return [q[0]+fx,q[1]+fy];}))];
    return [];
  }
  function cmd(w){
    w=w.trim();if(!w)return;
    var m,re=/([GDMXYIJ])([+-]?[\d.]+)/g,v={},g=[],d=null,mm;
    if(/^G04/.test(w))return;
    while((mm=re.exec(w))){
      if(mm[1]==='G')g.push(+mm[2]);
      else if(mm[1]==='D')d=+mm[2];
      else if(mm[1]==='M'){if(+mm[2]===2)return;}
      else v[mm[1]]=mm[2];
    }
    g.forEach(function(n){
      if(n===1)mode='G01';else if(n===2)mode='G02';else if(n===3)mode='G03';
      else if(n===74)multi=false;else if(n===75)multi=true;
      else if(n===70)U=25.4;else if(n===71)U=1;
      else if(n===36){flushStroke();flushLine();inRegion=true;regCur=null;}
      else if(n===37){flushRegion();inRegion=false;}
    });
    if(d!==null&&d>=10){flushStroke();flushLine();cur=aps[d]||null;if(!cur)notes.badAperture=1;return;}
    var hasXY=v.X!==undefined||v.Y!==undefined;
    var nx=v.X!==undefined?pcbNum(v.X,fmt,zero)*U:x,ny=v.Y!==undefined?pcbNum(v.Y,fmt,zero)*U:y;
    var ii=v.I!==undefined?pcbNum(v.I,fmt,zero)*U:0,jj=v.J!==undefined?pcbNum(v.J,fmt,zero)*U:0;
    if(d===null&&hasXY)d=1;
    if(d===2){
      flushStroke();flushLine();
      if(inRegion){flushRegion();regCur=[[nx,ny]];}
      x=nx;y=ny;
    }else if(d===3){
      flushStroke();flushLine();
      if(cur&&!inRegion){
        apPolys(cur,nx,ny).forEach(function(p){dark.push(p);});
        flashes.push({x:nx,y:ny,ap:cur.t,d:cur.d||cur.w||0});
      }
      x=nx;y=ny;
    }else if(d===1){
      var seg;
      if(mode==='G01')seg=[[nx,ny]];else seg=tess(x,y,nx,ny,ii,jj,mode==='G02');
      if(inRegion){
        if(!regCur)regCur=[[x,y]];
        seg.forEach(function(p){regCur.push(p);});
      }else{
        if(!strokeCur||strokeCur.ap!==cur){flushStroke();strokeCur={ap:cur,pts:[[x,y]]};}
        if(!lineCur)lineCur=[[x,y]];
        seg.forEach(function(p){strokeCur.pts.push(p);lineCur.push(p);});
      }
      x=nx;y=ny;
    }
  }
  segs.forEach(function(sg,idx){
    if(idx%2===0){sg.split('*').forEach(cmd);return;}
    var st=sg.split('*').map(function(s){return s.trim();}).filter(Boolean),head=st[0]||'',mm2;
    if(/^FS/.test(head)){
      zero=/^FS[LTD]/.test(head)?(head.charAt(2)==='T'?'T':'L'):'L';
      mm2=/X(\d)(\d)/.exec(head);if(mm2)fmt={i:+mm2[1],d:+mm2[2]};
    }else if(/^MO/.test(head))U=/IN/.test(head)?25.4:1;
    else if(/^TF\.FileFunction/.test(head))func=head;
    else if(/^LP/.test(head)){flushStroke();flushRegion();flushPending();pol=head.charAt(2)==='C'?'C':'D';}
    else if(/^AM/.test(head))macros[head.slice(2)]=st.slice(1);
    else if(/^ADD/.test(head)){
      mm2=/^ADD(\d+)([A-Za-z_.$][\w.$]*),?(.*)$/.exec(head);
      if(mm2){
        var num=+mm2[1],nm=mm2[2],pr=mm2[3]?mm2[3].split('X').map(parseFloat):[],ap=null;
        if(nm==='C')ap={t:'C',d:pr[0]*U};
        else if(nm==='R'||nm==='O'){
          var w=pr[0]*U,h=(pr[1]!==undefined?pr[1]:pr[0])*U,pts;
          if(nm==='R')pts=[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]];
          else{
            var rr=Math.min(w,h)/2,pp=[],q;
            if(w>=h){for(q=0;q<=12;q++){var a1=-Math.PI/2+Math.PI*q/12;pp.push([w/2-rr+rr*Math.cos(a1),rr*Math.sin(a1)]);}for(q=0;q<=12;q++){var a2=Math.PI/2+Math.PI*q/12;pp.push([-w/2+rr+rr*Math.cos(a2),rr*Math.sin(a2)]);}}
            else{for(q=0;q<=12;q++){var a3=Math.PI*q/12;pp.push([rr*Math.cos(a3),h/2-rr+rr*Math.sin(a3)]);}for(q=0;q<=12;q++){var a4=Math.PI+Math.PI*q/12;pp.push([rr*Math.cos(a4),-h/2+rr+rr*Math.sin(a4)]);}}
            pts=pp;
          }
          ap={t:nm,w:w,h:h,poly:pts};
        }else if(nm==='P'){
          var dd=pr[0]*U,nv=Math.max(3,Math.round(pr[1]||3)),rot=pr[2]||0,pp2=[],q2;
          for(q2=0;q2<nv;q2++){var an=rot*Math.PI/180+2*Math.PI*q2/nv;pp2.push([dd/2*Math.cos(an),dd/2*Math.sin(an)]);}
          ap={t:'P',d:dd,poly:pp2};
        }else if(macros[nm]){
          var rings=pcbMacro(macros[nm],pr,U);
          var all=[];rings.forEach(function(r){all=all.concat(r);});
          ap={t:'M',rings:rings,poly:all.length?pcbHull(all):null,d:0};
        }
        if(ap)aps[num]=ap;
      }
    }
  });
  flushStroke();flushLine();flushRegion();flushPending();
  var polys=pcbUnion(acc);
  return {polys:polys,lines:lines,flashes:flashes,func:func,notes:notes};
}
function parseExcellon(text){
  var unit=1,fmt={i:3,d:3},zero='T',tools={},cur=null,holes=[],slots=[],header=true,x=0,y=0,decl=false,lines=text.replace(/\r/g,'').split('\n'),i,m,slotStart=null;
  function num(s){
    if(s.indexOf('.')>=0)return parseFloat(s)*unit;
    var neg=s.charAt(0)==='-';if(neg||s.charAt(0)==='+')s=s.slice(1);
    var n=fmt.i+fmt.d;
    if(zero==='L'){while(s.length<n)s+='0';}else{while(s.length<n)s='0'+s;}
    var v=parseInt(s.slice(0,s.length-fmt.d)||'0',10)+(fmt.d?parseInt(s.slice(s.length-fmt.d),10)/Math.pow(10,fmt.d):0);
    return (neg?-v:v)*unit;
  }
  for(i=0;i<lines.length;i++){
    var l=lines[i].trim();if(!l)continue;
    if(l.charAt(0)===';'){
      if(/FORMAT=\{?(\d):(\d)/i.test(l)){m=/FORMAT=\{?(\d):(\d)/i.exec(l);fmt={i:+m[1],d:+m[2]};}
      continue;
    }
    if(l==='M48'){header=true;continue;}
    if(l==='%'||l==='M95'){header=false;continue;}
    if(header){
      if(/^(METRIC|INCH)/.test(l)){unit=/^INCH/.test(l)?25.4:1;fmt=unit===1?{i:3,d:3}:{i:2,d:4};if(/,LZ/.test(l))zero='L';else if(/,TZ/.test(l))zero='T';if(/000\.000/.test(l))fmt={i:3,d:3};if(/00\.0000/.test(l))fmt={i:2,d:4};if(/0\.00/.test(l)&&!/\.000/.test(l)&&unit===1)fmt={i:3,d:2};}
      else if(/^T\d+/.test(l)){m=/^T(\d+).*?C([\d.]+)/.exec(l);if(m)tools[+m[1]]=parseFloat(m[2])*unit;}
      continue;
    }
    if((m=/^T(\d+)(?:.*?C([\d.]+))?/.exec(l))&&!/^[XY]/.test(l)){
      var tn=+m[1];if(m[2]!==undefined&&!tools[tn])tools[tn]=parseFloat(m[2])*unit;
      cur=tn===0?null:tn;continue;
    }
    if(/^M30|^M00/.test(l))break;
    var mm=/^X([+-]?[\d.]+)?(?:Y([+-]?[\d.]+))?/.exec(l);
    if(!mm&&/^Y/.test(l))mm=/^()Y([+-]?[\d.]+)/.exec(l);
    if(mm&&cur!==null&&tools[cur]){
      if(/G85/.test(l)){
        var sm=/^X([+-]?[\d.]+)Y([+-]?[\d.]+)G85X([+-]?[\d.]+)Y([+-]?[\d.]+)/.exec(l);
        if(sm)slots.push({a:[num(sm[1]),num(sm[2])],b:[num(sm[3]),num(sm[4])],d:tools[cur]});
        continue;
      }
      if(mm[1]!==undefined&&mm[1]!=='')x=num(mm[1]);
      if(mm[2]!==undefined&&mm[2]!=='')y=num(mm[2]);
      holes.push({x:x,y:y,d:tools[cur]});
    }
  }
  return {holes:holes,slots:slots,tools:tools};
}
function pcbChain(lines,tol){
  var nodes=[],grid={},E=[],seen={},cs=Math.max(tol,1e-6)*2;
  function nid(p){
    var gx=Math.round(p[0]/cs),gy=Math.round(p[1]/cs),dx,dy,k,l;
    for(dx=-1;dx<=1;dx++)for(dy=-1;dy<=1;dy++){l=grid[(gx+dx)+','+(gy+dy)];if(l)for(k=0;k<l.length;k++){var q=nodes[l[k]];if(Math.hypot(q[0]-p[0],q[1]-p[1])<=tol)return l[k];}}
    nodes.push([p[0],p[1]]);(grid[gx+','+gy]=grid[gx+','+gy]||[]).push(nodes.length-1);return nodes.length-1;
  }
  lines.forEach(function(l){var pv=-1;l.forEach(function(p){var n=nid(p);if(pv>=0&&n!==pv){var key=pv<n?pv+'_'+n:n+'_'+pv;if(!seen[key]){seen[key]=1;E.push({a:pv,b:n,on:1,used:0});}}pv=n;});});
  var adj=nodes.map(function(){return [];});
  E.forEach(function(e,i){adj[e.a].push(i);adj[e.b].push(i);});
  function deg(n){var c=0;adj[n].forEach(function(i){if(E[i].on)c++;});return c;}
  var open=[],ch=true,n;
  while(ch){ch=false;for(n=0;n<nodes.length;n++)if(deg(n)===1)adj[n].forEach(function(i){var e=E[i];if(e.on){e.on=0;open.push([nodes[e.a],nodes[e.b]]);ch=true;}});}
  var loops=[];
  E.forEach(function(e0){
    if(!e0.on||e0.used)return;
    var path=[e0.a,e0.b],cur=e0.b,prv=e0.a,closed=false,g;e0.used=1;
    for(g=0;g<200000;g++){
      var best=-1,ba=1e9,hx=nodes[cur][0]-nodes[prv][0],hy=nodes[cur][1]-nodes[prv][1];
      adj[cur].forEach(function(i){var e=E[i];if(!e.on||e.used)return;var o=e.a===cur?e.b:e.a,tx=nodes[o][0]-nodes[cur][0],ty=nodes[o][1]-nodes[cur][1],ang=Math.abs(Math.atan2(hx*ty-hy*tx,hx*tx+hy*ty));if(ang<ba){ba=ang;best=i;}});
      if(best<0)break;
      var e=E[best];e.used=1;prv=cur;cur=e.a===cur?e.b:e.a;
      if(cur===e0.a){closed=true;break;}
      path.push(cur);
    }
    var pp=path.map(function(k){return nodes[k].slice();});
    if(closed&&path.length>=3)loops.push(pp);else open.push(pp);
  });
  return {loops:loops,open:open};
}
function ringArea(p){var a=0,i;for(i=0;i<p.length;i++){var q=p[(i+1)%p.length];a+=p[i][0]*q[1]-q[0]*p[i][1];}return a/2;}
/* dosyaları sınıflandır ve birleştir. files: [{name,text}] */
function pcbBuild(files){
  var out={top:null,bottom:null,outline:[],holes:[],slots:[],ignored:[],notes:[],layers:[],roles:[]},outlineLines=[];
  files.forEach(function(f){
    var nm=f.name||'',t=f.text||'',lo=nm.toLowerCase(),fo=f.force||null,forceK=/^(top|bottom|outline)$/.test(fo||'')?fo:null;
    if(fo==='skip'){out.ignored.push(nm);out.roles.push({name:nm,role:'other',info:'yok sayıldı',forced:1});return;}
    var isExc=fo?/^drill/.test(fo):(/^\s*M48/m.test(t)||/^\s*T\d+C[\d.]+/m.test(t)&&!/%FS/.test(t));
    if(isExc){
      var ex=parseExcellon(t),npth=fo?fo==='drillN':(/npth|non[-_ ]?plated/i.test(nm)||/NPTH/.test(t.slice(0,600)));
      var isViaFile=/via/i.test(nm);ex.holes.forEach(function(h){out.holes.push({x:h.x,y:h.y,d:h.d,plated:!npth,via:isViaFile});});
      ex.slots.forEach(function(s){var sl=Math.hypot(s.a[0]-s.b[0],s.a[1]-s.b[1]);if(sl<=Math.max(0.1,s.d*0.5)){out.holes.push({x:(s.a[0]+s.b[0])/2,y:(s.a[1]+s.b[1])/2,d:s.d+(sl>0.02?sl:0),plated:!npth,via:false});}else out.slots.push({a:s.a,b:s.b,d:s.d,plated:!npth});});
      out.layers.push(nm+': '+ex.holes.length+' delik'+(ex.slots.length?', '+ex.slots.length+' oluk':''));
      out.roles.push({name:nm,role:npth?'drillN':'drillP',forced:fo?1:0,info:ex.holes.length+' delik'+(ex.slots.length?', '+ex.slots.length+' oluk':'')});
      return;
    }
    if(!/%FS|%MO|G04|D0[123]/.test(t)){out.ignored.push(nm);out.roles.push({name:nm,role:'other',info:'tanınmadı'});return;}
    var fn=(/%TF\.FileFunction,([^*%]*)/.exec(t)||[])[1]||'',kind=null;
    if(forceK)kind=forceK;
    else if(/^Copper/i.test(fn))kind=/,Top/i.test(fn)?'top':/,Bot/i.test(fn)?'bottom':'inner';
    else if(/^Profile/i.test(fn))kind='outline';
    else if(/^(Other|Mechanical|Vcut|Keep)/i.test(fn)&&!/Drill|Mask|Legend|Paste/i.test(fn))kind='guess';
    else if(fn)kind='skip';
    var other=null;
    if(!kind){
      if(/\.gdl$|\.gd\d$|document|assembly|fabrication|\.gpt$|\.gpb$/.test(lo))other='doc';
      else if(/\.gtp$|\.gbp$|paste/.test(lo))other='paste';
      else if(/\.gts$|\.gbs$|mask/.test(lo))other='mask';
      else if(/\.gto$|\.gbo$|silk|legend|overlay/.test(lo))other='silk';
      else if(/\.g\d+$|\.gp\d$|in\d+[_.-]cu|inner/.test(lo))kind='inner';
      else if(/\.gtl$|f[_.-]cu|\.cmp$|top[_.-]?copper|copper[_.-]?top|toplayer|top[_.-]layer|\.top$/.test(lo))kind='top';
      else if(/\.gbl$|b[_.-]cu|\.sol$|bottom[_.-]?copper|copper[_.-]?bottom|bottomlayer|bottom[_.-]layer|\.bot$/.test(lo))kind='bottom';
      else if(/\.gko$|\.gm\d+$|\.gml$|\.gbr?o$|edge|profile|outline|board[_.-]?(cut|shape|edge)|contour|kontur|kenar|kesim|cutout|mechanical|\.oln$|\.mill$|\.dim$|\.out$|\.bo$|\.mec$|\.kicad_pcb/.test(lo))kind='outline';
      else kind='guess';
    }else if(kind==='skip'){
      if(/^Soldermask/i.test(fn))other='mask';else if(/^Legend/i.test(fn))other='silk';else if(/^Paste/i.test(fn))other='paste';
    }
    if(other){out.ignored.push(nm);out.roles.push({name:nm,role:other,info:'kullanılmaz'});return;}
    var g0=null;
    if(kind==='guess'){
      g0=parseGerber(t);
      if(g0.lines.length>0&&!g0.flashes.length&&(pcbChain(g0.lines,0.03).loops.length||pcbChain(g0.lines,0.15).loops.length)){kind='outline';out.notes.push(nm+': adından değil içeriğinden kart kenarı olarak tanındı.');}
      else kind='skip';
    }
    if(kind==='skip'||kind==='inner'){out.ignored.push(nm);out.roles.push({name:nm,role:kind==='inner'?'inner':'other',info:kind==='inner'?'iç katman, atlandı':'tanınmadı'});return;}
    var g=g0||parseGerber(t);
    if(kind==='outline'){
      var ol=g.lines;
      if(!ol.length&&g.polys.length){ol=g.polys.map(fromClip).map(function(r){return r.concat([r[0]]);});out.notes.push(nm+': kart kenarı çizgi yerine dolu bölge olarak çizilmiş, sınırı alındı.');}
      ol.forEach(function(l){outlineLines.push(l);});g={lines:ol,polys:[],notes:g.notes};out.layers.push(nm+': kart kenarı ('+g.lines.length+' çizgi)');out.roles.push({name:nm,role:'outline',forced:fo?1:0,info:g.lines.length+' çizgi'});}
    else{
      var rings=g.polys.map(fromClip);
      if(!rings.length){out.ignored.push(nm);out.roles.push({name:nm,role:'other',info:'boş'});return;}
      out.roles.push({name:nm,role:kind,forced:forceK?1:0,info:rings.length+' kontur'});
      if(out[kind])out[kind].rings=out[kind].rings.concat(rings);else out[kind]={rings:rings,name:nm};
      out[kind].nStroke=(out[kind].nStroke||0)+((g.lines&&g.lines.length)||0);
      out.layers.push(nm+': '+(kind==='top'?'üst':'alt')+' bakır ('+rings.length+' kontur)');
    }
    if(g.notes.badAperture)out.notes.push(nm+': tanımsız aperture kullanıldı.');
  });
  if(outlineLines.length){
    var ch=pcbChain(outlineLines,0.03),tols=[0.2,0.5],ti;
    for(ti=0;ti<tols.length&&!ch.loops.length;ti++){var ch2=pcbChain(outlineLines,tols[ti]);if(ch2.loops.length){ch=ch2;out.notes.push('Kart kenarı uçları tam birleşmiyordu; '+tols[ti]+' mm toleransla kapatıldı.');}}
    ch.loops.sort(function(a,b){return Math.abs(ringArea(b))-Math.abs(ringArea(a));});
    out.outline=ch.loops;
    if(!ch.loops.length&&ch.open.length)out.notes.push('Kart kenarı kapalı bir çevre oluşturmuyor ('+ch.open.length+' açık çizgi). Kenar çizgisinde boşluk olabilir.');
  }
  if(!out.outline||!out.outline.length)out.notes.push('Kart kenarı bulunamadı. Dosya listesinde kart kenarı dosyasının rolünü "Kart kenarı" olarak elle seçin (veya Kart ölçüsünü Kütük ayarından girin).');
  return out;
}
/* V-uç izolasyon geometrisi: derinlik -> kesim genişliği ve yan kayma */
function isoParams(bit,c){
  var tn=Math.tan((bit.angle||60)*Math.PI/360),tip=bit.tip||0,W=tip+2*c.depth*tn;
  var N=Math.max(1,Math.round(c.isoN||2)),ov=clamp((c.isoOv==null?30:c.isoOv)/100,0,0.9),stp=W*(1-ov),o0=W/2+(c.isoM||0);
  return {W:W,N:N,step:stp,o0:o0,last:o0+(N-1)*stp,tn:tn,tip:tip};
}

var grayCache={},grayKeys=[];
function decodeGray(im){
  var k=im.b64;if(grayCache[k])return grayCache[k];
  var bin=atob(k),g=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)g[i]=bin.charCodeAt(i);
  var o={w:im.w,h:im.h,g:g};grayCache[k]=o;grayKeys.push(k);
  while(grayKeys.length>4)delete grayCache[grayKeys.shift()];
  return o;
}
function grayAt(G,u,v){
  var x=u*(G.w-1),y=(1-v)*(G.h-1),x0=Math.max(0,Math.min(G.w-1,Math.floor(x))),y0=Math.max(0,Math.min(G.h-1,Math.floor(y))),
    x1=Math.min(G.w-1,x0+1),y1=Math.min(G.h-1,y0+1),fx=x-x0,fy=y-y0;
  var a=G.g[y0*G.w+x0],b=G.g[y0*G.w+x1],c=G.g[y1*G.w+x0],d=G.g[y1*G.w+x1];
  return (a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy;
}
function shapeOffset(s,d){return offset(region(s),d);}
function shapeRound(s,r){
  var rg=region(s);if(!rg.length)return [];
  var op=offset(offset(rg,-r),r);
  return offset(offset(op,r),-r);
}
function pathsToShapeData(paths){
  var rings=paths.map(fromClip).filter(function(r){return r.length>=3;});
  if(!rings.length)return null;
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  rings.forEach(function(r){r.forEach(function(p){
    if(p[0]<mnx)mnx=p[0];if(p[0]>mxx)mxx=p[0];if(p[1]<mny)mny=p[1];if(p[1]>mxy)mxy=p[1];});});
  var w=Math.max(1e-6,mxx-mnx),h=Math.max(1e-6,mxy-mny);
  return {x:mnx,y:mny,w:w,h:h,sub:rings.map(function(r){
    return {closed:true,pts:r.map(function(p){return [(p[0]-mnx)/w,(p[1]-mny)/h];})};})};
}
/* Metin: opentype.js yazı tipinden kontur çıkarır, eğrileri düzleştirir. Sonuç 0..1 aralığına normalize edilir. */
function textSub(font,text,size,opts){
  opts=opts||{};
  if(!font||!text||!String(text).trim())return null;
  var lines=String(text).split(/\r?\n/),lh=size*(opts.lineGap||1.2),al=opts.align||'left';
  var widths=lines.map(function(l){return l?font.getAdvanceWidth(l,size,{kerning:true}):0;}),maxW=Math.max.apply(null,widths);
  var cmds=[];
  lines.forEach(function(l,li){
    if(!l.trim())return;
    var xo=al==='center'?(maxW-widths[li])/2:al==='right'?maxW-widths[li]:0;
    cmds=cmds.concat(font.getPath(l,xo,li*lh,size,{kerning:true}).commands);
  });
  var subs=[],cur=null,x=0,y=0,i,t,mt;
  function flush(){
    if(cur&&cur.length>=3){
      var a0=cur[0],b0=cur[cur.length-1];
      if(Math.abs(a0[0]-b0[0])<1e-9&&Math.abs(a0[1]-b0[1])<1e-9)cur.pop();
      if(cur.length>=3)subs.push(cur);
    }
    cur=null;
  }
  cmds.forEach(function(c){
    if(c.type==='M'){flush();cur=[[c.x,-c.y]];x=c.x;y=c.y;}
    else if(c.type==='L'){if(cur)cur.push([c.x,-c.y]);x=c.x;y=c.y;}
    else if(c.type==='Q'&&cur){
      for(i=1;i<=10;i++){t=i/10;mt=1-t;cur.push([mt*mt*x+2*mt*t*c.x1+t*t*c.x,-(mt*mt*y+2*mt*t*c.y1+t*t*c.y)]);}
      x=c.x;y=c.y;
    }else if(c.type==='C'&&cur){
      for(i=1;i<=12;i++){t=i/12;mt=1-t;cur.push([mt*mt*mt*x+3*mt*mt*t*c.x1+3*mt*t*t*c.x2+t*t*t*c.x,-(mt*mt*mt*y+3*mt*mt*t*c.y1+3*mt*t*t*c.y2+t*t*t*c.y)]);}
      x=c.x;y=c.y;
    }else if(c.type==='Z')flush();
  });
  flush();
  var tol=Math.max(0.01,size*0.0006);
  subs=subs.map(function(pp){return rdp(pp.concat([pp[0]]),tol).slice(0,-1);}).filter(function(pp){return pp.length>=3;});
  if(!subs.length)return null;
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  subs.forEach(function(r){r.forEach(function(p){
    if(p[0]<mnx)mnx=p[0];if(p[0]>mxx)mxx=p[0];if(p[1]<mny)mny=p[1];if(p[1]>mxy)mxy=p[1];});});
  var w=Math.max(1e-6,mxx-mnx),h=Math.max(1e-6,mxy-mny);
  return {w:w,h:h,sub:subs.map(function(r){return {closed:true,pts:r.map(function(p){return [(p[0]-mnx)/w,(p[1]-mny)/h];})};})};
}

/* Tek çizgi (Hershey) metin: kapalı kontur yerine açık çizgiler üretir. Türkçe harfler vurgu çizerek türetilir. */
function hGlyph(F,ch){
  var base={'ç':'c','Ç':'C','ş':'s','Ş':'S','ğ':'g','Ğ':'G','ö':'o','Ö':'O','ü':'u','Ü':'U','İ':'I','ı':'i'}[ch];
  if(!base){var g0=F[ch]||F['?'];return g0?{l:g0[0],r:g0[1],st:g0[2].map(function(a){return a.slice();})}:{l:-8,r:8,st:[]};}
  var b=F[base];if(!b)return {l:-8,r:8,st:[]};
  var st=b[2].map(function(a){return a.slice();}),cx=(b[0]+b[1])/2,up=base===base.toUpperCase(),T=up?21:14,k,a;
  if(ch==='ı')st=st.filter(function(a){var mn=1e9,i;for(i=1;i<a.length;i+=2)mn=Math.min(mn,a[i]);return mn<12;});
  else if(ch==='ç'||ch==='Ç'||ch==='ş'||ch==='Ş')st.push([cx,0,cx,-2,cx+2,-3,cx+2,-5,cx-1,-6]);
  else if(ch==='ğ'||ch==='Ğ'){a=[];for(k=0;k<=6;k++){var t=(200+k*20)*Math.PI/180;a.push(cx+4*Math.cos(t),T+7+3*Math.sin(t));}st.push(a);}
  else if(ch==='ö'||ch==='ü'||ch==='Ö'||ch==='Ü'){st.push([cx-3,T+4,cx-3,T+5.2]);st.push([cx+3,T+4,cx+3,T+5.2]);}
  else if(ch==='İ')st.push([cx,T+4,cx,T+5.2]);
  return {l:b[0],r:b[1],st:st};
}
function hersheyText(F,text,size,opts){
  opts=opts||{};
  if(!F||!text||!String(text).trim())return null;
  var sc=size/21,lines=String(text).split(/\r?\n/),lp=26*(opts.lineGap||1.2),al=opts.align||'left';
  var rows=lines.map(function(l){
    var x=0,out=[],i,g;
    for(i=0;i<l.length;i++){
      g=hGlyph(F,l.charAt(i));
      var ox=x-g.l;
      g.st.forEach(function(a){var q=[],j;for(j=0;j<a.length;j+=2)q.push([(ox+a[j]),a[j+1]]);out.push(q);});
      x+=g.r-g.l;
    }
    return {w:x,st:out};
  });
  var maxW=Math.max.apply(null,rows.map(function(r){return r.w;})),subs=[];
  rows.forEach(function(r,li){
    var xo=al==='center'?(maxW-r.w)/2:al==='right'?maxW-r.w:0;
    r.st.forEach(function(q){
      var pts=q.map(function(p){return [(p[0]+xo)*sc,(p[1]-li*lp)*sc];});
      if(pts.length>=2)subs.push(pts);
    });
  });
  if(!subs.length)return null;
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  subs.forEach(function(r){r.forEach(function(p){if(p[0]<mnx)mnx=p[0];if(p[0]>mxx)mxx=p[0];if(p[1]<mny)mny=p[1];if(p[1]>mxy)mxy=p[1];});});
  var w=Math.max(1e-6,mxx-mnx),h=Math.max(1e-6,mxy-mny);
  return {w:w,h:h,sub:subs.map(function(r){return {closed:false,pts:r.map(function(p){return [(p[0]-mnx)/w,(p[1]-mny)/h];})};})};
}

/* Otomatik yerleştirme: MaxRects (en iyi kısa kenar) ile sınır kutuları dizilir. items:[{w,h}], gap: parçalar ve kenar arası boşluk. */
function nestPack(items,W,H,gap,allowRot){
  var EPS=1e-9;
  function run(order){
    var free=[{x:0,y:0,w:W,h:H}],pos=new Array(items.length),placed=0,maxY=0,maxX=0;
    order.forEach(function(idx){
      var it=items[idx],best=null,fi,rr;
      for(fi=0;fi<free.length;fi++){
        for(rr=0;rr<(allowRot?2:1);rr++){
          var iw=(rr?it.h:it.w)+gap,ih=(rr?it.w:it.h)+gap,f=free[fi];
          if(iw<=f.w+EPS&&ih<=f.h+EPS){
            var sh=Math.min(f.w-iw,f.h-ih),lg=Math.max(f.w-iw,f.h-ih);
            if(!best||sh<best.sh-EPS||(Math.abs(sh-best.sh)<=EPS&&lg<best.lg-EPS))best={x:f.x,y:f.y,w:iw,h:ih,r:rr,sh:sh,lg:lg};
          }
        }
      }
      if(!best){pos[idx]=null;return;}
      pos[idx]={x:best.x+gap/2,y:best.y+gap/2,r:best.r};placed++;
      maxY=Math.max(maxY,best.y+best.h);maxX=Math.max(maxX,best.x+best.w);
      var nf=[];
      free.forEach(function(f){
        if(best.x>=f.x+f.w-EPS||best.x+best.w<=f.x+EPS||best.y>=f.y+f.h-EPS||best.y+best.h<=f.y+EPS){nf.push(f);return;}
        if(best.x>f.x+EPS)nf.push({x:f.x,y:f.y,w:best.x-f.x,h:f.h});
        if(best.x+best.w<f.x+f.w-EPS)nf.push({x:best.x+best.w,y:f.y,w:f.x+f.w-best.x-best.w,h:f.h});
        if(best.y>f.y+EPS)nf.push({x:f.x,y:f.y,w:f.w,h:best.y-f.y});
        if(best.y+best.h<f.y+f.h-EPS)nf.push({x:f.x,y:best.y+best.h,w:f.w,h:f.y+f.h-best.y-best.h});
      });
      free=nf.filter(function(a,i){
        return !nf.some(function(b,j){return i!==j&&a.x>=b.x-EPS&&a.y>=b.y-EPS&&a.x+a.w<=b.x+b.w+EPS&&a.y+a.h<=b.y+b.h+EPS&&(i>j||a.w*a.h<b.w*b.h-EPS||b.x!==a.x||b.y!==a.y||b.w!==a.w||b.h!==a.h);});
      });
    });
    return {pos:pos,placed:placed,maxY:maxY,maxX:maxX};
  }
  var idxs=items.map(function(_,i){return i;}),keys=[
    function(a){return a.w*a.h;},function(a){return Math.max(a.w,a.h);},function(a){return a.h;},function(a){return a.w;}],best=null;
  keys.forEach(function(k){
    var o=idxs.slice().sort(function(a,b){return k(items[b])-k(items[a]);}),r=run(o);
    if(!best||r.placed>best.placed||(r.placed===best.placed&&r.maxY<best.maxY-1e-6))best=r;
  });
  return best;
}

return {parseGerber:parseGerber,parseExcellon:parseExcellon,pcbBuild:pcbBuild,isoParams:isoParams,pcbStroke:pcbStroke,shapeOffset:shapeOffset,shapeRound:shapeRound,generate:generate,Sim:Sim,makeComp:makeComp,boolOp:boolOp,pathsToShapeData:pathsToShapeData,textSub:textSub,hersheyText:hersheyText,nestPack:nestPack,shapeSubpaths:shapeSubpaths,shapeBBox:shapeBBox,region:region,offset:offset,hit:hit,rdp:rdp,dist:dist,rotPt:rotPt,tabSegments:tabSegments};
})();
