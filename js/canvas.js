'use strict';

/* ---------- Çizim ---------- */
var svg=$('#cv'),world=$('#world');
function dFor(s){
  return CNC.shapeSubpaths(s).map(function(sp){
    var d='M'+sp.pts.map(function(p){return (+p[0].toFixed(3))+' '+(+p[1].toFixed(3));}).join('L');
    return d+(sp.closed?'Z':'');
  }).join('');
}
function render(){
  var W=S.work.w,Hh=S.work.h;
  world.setAttribute('transform','matrix('+V.z+' 0 0 '+(-V.z)+' '+V.tx+' '+V.ty+')');
  drawMTool();
  var wp=$('#wp');wp.setAttribute('x',0);wp.setAttribute('y',0);wp.setAttribute('width',W);wp.setAttribute('height',Hh);
  var tb=$('#tbl');tb.setAttribute('x',-S.wpos.x);tb.setAttribute('y',-S.wpos.y);tb.setAttribute('width',S.table.w);tb.setAttribute('height',S.table.h);
  var gs=Math.max(0.5,S.set.grid||10),k=0;while((W/gs+Hh/gs)>240&&k<8){gs*=2;k++;}
  var g='',x,y;
  for(x=gs;x<W-1e-6;x+=gs)g+='M'+(+x.toFixed(3))+' 0V'+Hh;
  for(y=gs;y<Hh-1e-6;y+=gs)g+='M0 '+(+y.toFixed(3))+'H'+W;
  $('#grid').setAttribute('d',g);
  var ol=Math.max(10,24/V.z);
  $('#origin').innerHTML='<path class="orig" style="stroke:var(--danger)" d="M0 0H'+ol+'"/><path class="orig" style="stroke:var(--ok)" d="M0 0V'+ol+'"/>';
  var h='';
  S.shapes.forEach(function(s){
    if(s.img)h+=imgTag(s);
    h+='<path class="shp c-'+s.cut.type+'" d="'+dFor(s)+'"/>';
  });
  $('#shapes').innerHTML=h;
  renderSel();
  $('#zoomInfo').textContent='%'+Math.round(V.z/ (fitZoom()||V.z) *100);
  var tw=V.temp;
  $('#tmp').innerHTML=(tw?'<path class="ghost" d="'+dFor(tw)+'"/>':'')+trimHtml(V.trimPrev);
  $('#bUndo').disabled=!H.u.length;$('#bRedo').disabled=!H.r.length;document.querySelectorAll('.ed-m[data-act=undo]').forEach(function(b){b.disabled=!H.u.length;});document.querySelectorAll('.ed-m[data-act=redo]').forEach(function(b){b.disabled=!H.r.length;});
  renderOvl();
  if(svw()==='mat')paintMatCanvas();
  sync();
}
function corners(s){
  var cx=s.x+s.w/2,cy=s.y+s.h/2,a=(s.rot||0)*Math.PI/180;
  return [[s.x,s.y],[s.x+s.w,s.y],[s.x+s.w,s.y+s.h],[s.x,s.y+s.h]].map(function(p){return a?CNC.rotPt(p,[cx,cy],a):p;});
}
function renderSel(){
  var h='',hs=9/V.z;
  selShapes().forEach(function(s){
    var c=corners(s);
    h+='<path class="selbox" d="M'+c.map(function(p){return p[0]+' '+p[1];}).join('L')+'Z"/>';
  });
  var one=selShapes();
  if(one.length===1&&V.page==='draw'&&V.tool==='node'){
    CNC.shapeSubpaths(one[0]).forEach(function(sp,si){
      var N=nodesOf(one[0],si);if(!N)return;
      N.nodes.forEach(function(nd,j){
        var cur=V.nodeSel&&V.nodeSel.id===one[0].id&&V.nodeSel.si===si&&V.nodeSel.pi===j;
        [nd.hi,nd.ho].forEach(function(hp){if(hp&&(cur||nd.sm||true))h+='<path class="hln" d="M'+nd.p[0]+' '+nd.p[1]+'L'+hp[0]+' '+hp[1]+'"/><circle class="hh" cx="'+hp[0]+'" cy="'+hp[1]+'" r="'+(hs*0.4)+'"/>';});
        if(nd.sm)h+='<circle class="hnd'+(cur?' cur':'')+'" cx="'+nd.p[0]+'" cy="'+nd.p[1]+'" r="'+(hs*0.6)+'"/>';
        else h+='<rect class="hnd'+(cur?' cur':'')+'" x="'+(nd.p[0]-hs*0.55)+'" y="'+(nd.p[1]-hs*0.55)+'" width="'+(hs*1.1)+'" height="'+(hs*1.1)+'"/>';
      });
    });
  }else if(one.length===1&&V.page==='draw'){
    corners(one[0]).forEach(function(p){
      h+='<rect class="hnd" x="'+(p[0]-hs/2)+'" y="'+(p[1]-hs/2)+'" width="'+hs+'" height="'+hs+'"/>';
    });
  }
  var mb=V.page==='draw'?multiBox():null;
  if(mb){
    h+='<path class="selbox" d="M'+mb.x0+' '+mb.y0+'H'+mb.x1+'V'+mb.y1+'H'+mb.x0+'Z"/>';
    if(mb.ok)[[mb.x0,mb.y0],[mb.x1,mb.y0],[mb.x1,mb.y1],[mb.x0,mb.y1]].forEach(function(q){
      h+='<rect class="hnd" x="'+(q[0]-hs/2)+'" y="'+(q[1]-hs/2)+'" width="'+hs+'" height="'+hs+'"/>';
    });
  }
  $('#sel').innerHTML=h;
}
function fitZoom(){
  var r=svg.getBoundingClientRect();if(!r.width)return 0;
  var B=bounds();
  return Math.min((r.width-90)/(B.x1-B.x0),(r.height-110)/(B.y1-B.y0));
}
function fit(){
  var r=svg.getBoundingClientRect();if(!r.width)return;
  var B=bounds(),bw=B.x1-B.x0,bh=B.y1-B.y0,z=Math.max(0.05,fitZoom());V.z=z;
  V.tx=r.width/2-(B.x0+bw/2)*z;V.ty=r.height/2+(B.y0+bh/2)*z-6;V.auto=true;render();
}
function evPt(e){
  var r=svg.getBoundingClientRect(),sx=e.clientX-r.left,sy=e.clientY-r.top;
  return [(sx-V.tx)/V.z,(V.ty-sy)/V.z];
}
function zoomAt(f,cx,cy){
  if(svw()==='3d'){dolly(f);return;}
  var r=svg.getBoundingClientRect();if(cx==null){cx=r.width/2;cy=r.height/2;}
  var nz=clamp(V.z*f,0.1,80),wx=(cx-V.tx)/V.z,wy=(V.ty-cy)/V.z;
  V.z=nz;V.tx=cx-wx*nz;V.ty=cy+wy*nz;V.auto=false;render();
}

/* ---------- Görünüm sınırları, ölçülendirme ---------- */
function bounds(){
  if(V.mode==='pcb')return {x0:0,y0:0,x1:S.work.w,y1:S.work.h};
  var tx=-S.wpos.x,ty=-S.wpos.y;
  return {x0:Math.min(0,tx),y0:Math.min(0,ty),x1:Math.max(S.work.w,tx+S.table.w),y1:Math.max(S.work.h,ty+S.table.h)};
}
function w2s(x,y){return [x*V.z+V.tx,V.ty-y*V.z];}
function r1(v){return Math.round(v*10)/10;}
function dtxt(v){return String(+D(v).toFixed(S.unit==='in'?3:2));}
function hdim(xa,xb,ys,off,txt,cls){
  if(xb-xa<18)return '';
  xa=r1(xa);xb=r1(xb);ys=r1(ys);var y=ys+off,sg=off>0?1:-1;
  return '<g class="'+(cls||'')+'"><path class="dl" d="M'+xa+' '+(ys+sg*3)+'V'+(y+sg*5)+'M'+xb+' '+(ys+sg*3)+'V'+(y+sg*5)+'M'+xa+' '+y+'H'+xb+'M'+(xa-3)+' '+(y+3)+'L'+(xa+3)+' '+(y-3)+'M'+(xb-3)+' '+(y+3)+'L'+(xb+3)+' '+(y-3)+'"/><text class="dt" x="'+r1((xa+xb)/2)+'" y="'+(y-5)+'" text-anchor="middle">'+txt+'</text></g>';
}
function vdim(ya,yb,xs,off,txt,cls){
  if(yb-ya<18)return '';
  ya=r1(ya);yb=r1(yb);xs=r1(xs);var x=xs+off,sg=off>0?1:-1,my=r1((ya+yb)/2);
  return '<g class="'+(cls||'')+'"><path class="dl" d="M'+(xs+sg*3)+' '+ya+'H'+(x+sg*5)+'M'+(xs+sg*3)+' '+yb+'H'+(x+sg*5)+'M'+x+' '+ya+'V'+yb+'M'+(x-3)+' '+(ya+3)+'L'+(x+3)+' '+(ya-3)+'M'+(x-3)+' '+(yb+3)+'L'+(x+3)+' '+(yb-3)+'"/><text class="dt" transform="translate('+(x-5)+' '+my+') rotate(-90)" text-anchor="middle">'+txt+'</text></g>';
}
/* Yükseklik haritası: kart/malzeme görünümünün üstünde yarı saydam ısı haritası (altındaki kart görünür kalır) */
function hmOverlay(){
  var hm=M.hmWork||S.hm;
  if(!hm||V.hmShow===false||!(V.page==='draw'||V.page==='mach'))return '';
  var nx=hm.nx,ny=hm.ny,mn=1e9,mx=-1e9,i,j,h='',n=0;
  hm.z.forEach(function(v){if(isFinite(v)){mn=Math.min(mn,v);mx=Math.max(mx,v);n++;}});
  if(!n)return '';
  var xa=hm.x0,xb=hm.x0+(nx-1)*hm.dx,ya=hm.y0,yb=hm.y0+(ny-1)*hm.dy;
  for(j=0;j<ny;j++)for(i=0;i<nx;i++){
    var v=hm.z[j*nx+i];if(!isFinite(v))continue;
    var cx=hm.x0+i*hm.dx,cy=hm.y0+j*hm.dy;
    var x0=Math.max(xa,cx-hm.dx/2),x1=Math.min(xb,cx+hm.dx/2),y0=Math.max(ya,cy-hm.dy/2),y1=Math.min(yb,cy+hm.dy/2);
    var a=w2s(x0,y1),b=w2s(x1,y0),q=mx>mn?(v-mn)/(mx-mn):0.5,w=b[0]-a[0],hh=b[1]-a[1];
    h+='<rect class="hmc" x="'+r1(a[0])+'" y="'+r1(a[1])+'" width="'+r1(w)+'" height="'+r1(hh)+'" fill="rgb('+Math.round(50+q*200)+','+Math.round(120+(1-Math.abs(q-0.5)*2)*30)+','+Math.round(225-q*185)+')"/>';
  }
  var tl=w2s(xa,ya);
  h+='<text class="hmlg" x="'+r1(tl[0]+4)+'" y="'+r1(tl[1]+16)+'">Yükseklik haritası '+(mn>=0?'+':'')+mn.toFixed(2)+' … '+(mx>=0?'+':'')+mx.toFixed(2)+' mm · '+n+' nokta'+(M.hmWork?' (taranıyor)':'')+'</text>';
  return '<g class="hmov">'+h+'</g>';
}
function renderOvl(){
  var o=$('#ovl');if(!o)return;
  var h=hmOverlay(),u=ul(),W=S.work.w,Hh=S.work.h;
  if(V.mode==='pcb'&&V.page==='sim'&&PM){
    var cs=pcbCur();
    if(cs&&cs.info&&cs.info.tabs&&cs.info.tabs.length){
      var tw=(S.pcb.mill.tabW||3)*V.z/2;
      cs.info.tabs.forEach(function(tp){var q=w2s(tp[0],tp[1]);h+='<g class="tabmk"><circle cx="'+r1(q[0])+'" cy="'+r1(q[1])+'" r="'+r1(Math.max(7,tw))+'"/><text x="'+r1(q[0])+'" y="'+r1(q[1]-Math.max(7,tw)-4)+'" text-anchor="middle">köprü</text></g>';});
    }
  }
  if(S.set.dims&&V.page==='draw'){
    var t0=w2s(-S.wpos.x,-S.wpos.y+S.table.h),t1=w2s(-S.wpos.x+S.table.w,-S.wpos.y);
    h+=hdim(t0[0],t1[0],t1[1],26,'Tabla '+dtxt(S.table.w)+' '+u,'dtt');
    h+=vdim(t0[1],t1[1],t0[0],-26,'Tabla '+dtxt(S.table.h)+' '+u,'dtt');
    var a0=w2s(0,Hh),a1=w2s(W,0);
    h+=hdim(a0[0],a1[0],a0[1],-22,dtxt(W)+' '+u);
    h+=vdim(a0[1],a1[1],a1[0],22,dtxt(Hh)+' '+u);
    var sel=selShapes();
    if(sel.length){
      (sel.length>1?[null]:sel).forEach(function(s){
        var b=s?CNC.shapeBBox(s):selUnion(),a=w2s(b.minx,b.maxy),c=w2s(b.maxx,b.miny),bw=b.maxx-b.minx,bh=b.maxy-b.miny;
        var round=!!s&&s.type==='ellipse'&&Math.abs(s.w-s.h)<1e-6&&!((s.rot||0)%90);
        h+=hdim(a[0],c[0],a[1],-16,(round?'Ø':'')+dtxt(bw));
        if(!round)h+=vdim(a[1],c[1],c[0],16,dtxt(bh));
        var cy=(a[1]+c[1])/2,cx=(a[0]+c[0])/2,o0=w2s(0,0);
        if(b.minx>0.01&&a[0]-o0[0]>24)h+='<g><path class="dl dash" d="M'+r1(o0[0])+' '+r1(cy)+'H'+r1(a[0])+'"/><text class="dt" x="'+r1((o0[0]+a[0])/2)+'" y="'+r1(cy-4)+'" text-anchor="middle">X '+dtxt(b.minx)+'</text></g>';
        if(b.miny>0.01&&o0[1]-c[1]>24)h+='<g><path class="dl dash" d="M'+r1(cx)+' '+r1(o0[1])+'V'+r1(c[1])+'"/><text class="dt" transform="translate('+r1(cx-5)+' '+r1((o0[1]+c[1])/2)+') rotate(-90)" text-anchor="middle">Y '+dtxt(b.miny)+'</text></g>';
      });
    }else{
      S.shapes.forEach(function(s){
        var b=CNC.shapeBBox(s),a=w2s(b.minx,b.maxy),c=w2s(b.maxx,b.miny);
        if(c[0]-a[0]<56||c[1]-a[1]<22)return;
        var round=s.type==='ellipse'&&Math.abs(s.w-s.h)<1e-6;
        h+='<text class="dt dtm" x="'+r1((a[0]+c[0])/2)+'" y="'+r1((a[1]+c[1])/2+4)+'" text-anchor="middle">'+(round?'Ø'+dtxt(b.maxx-b.minx):dtxt(b.maxx-b.minx)+' × '+dtxt(b.maxy-b.miny))+'</text>';
      });
    }
  }
  if(V.meas){
    var ma=w2s(V.meas.a[0],V.meas.a[1]),mb=w2s(V.meas.b[0],V.meas.b[1]),dx=V.meas.b[0]-V.meas.a[0],dy=V.meas.b[1]-V.meas.a[1],dd=Math.hypot(dx,dy);
    h+='<path class="ms" d="M'+r1(ma[0])+' '+r1(ma[1])+'L'+r1(mb[0])+' '+r1(mb[1])+'"/><circle class="mc" cx="'+r1(ma[0])+'" cy="'+r1(ma[1])+'" r="3.5"/><circle class="mc" cx="'+r1(mb[0])+'" cy="'+r1(mb[1])+'" r="3.5"/>';
    h+='<text class="mt" x="'+r1((ma[0]+mb[0])/2+8)+'" y="'+r1((ma[1]+mb[1])/2-8)+'">'+dtxt(dd)+' '+u+'  (ΔX '+dtxt(Math.abs(dx))+', ΔY '+dtxt(Math.abs(dy))+', '+(Math.atan2(dy,dx)*180/Math.PI).toFixed(1)+'°)</text>';
  }
  if(S.hm&&V.tab==='probe'){
    var hm=S.hm,lab=hm.nx*hm.ny<=60;
    for(var j=0;j<hm.ny;j++)for(var i=0;i<hm.nx;i++){
      var q=w2s(hm.x0+i*hm.dx,hm.y0+j*hm.dy),zv=hm.z[j*hm.nx+i];
      h+='<circle class="hp" cx="'+r1(q[0])+'" cy="'+r1(q[1])+'" r="4"/>';
      if(lab&&isFinite(zv))h+='<text class="dt dtm" x="'+r1(q[0]+7)+'" y="'+r1(q[1]-6)+'">'+zv.toFixed(2)+'</text>';
    }
  }
  o.innerHTML=h;
}
function snapV(p,skipId){
  var best=null,bd=12/V.z;
  function tryP(q){var d=CNC.dist(p,q);if(d<bd){bd=d;best=q;}}
  S.shapes.forEach(function(s){if(s.id===skipId)return;CNC.shapeSubpaths(s).forEach(function(sp){
    var pts=sp.pts,stp=pts.length>200?Math.ceil(pts.length/200):1;
    for(var i=0;i<pts.length;i+=stp)tryP(pts[i]);
  });});
  [[0,0],[S.work.w,0],[S.work.w,S.work.h],[0,S.work.h]].forEach(tryP);
  return best?best.slice():[sn(p[0]),sn(p[1])];
}

/* ---------- Malzeme simülasyonu (2B ve 3B) ---------- */
function cssv(n){return getComputedStyle(document.documentElement).getPropertyValue(n).trim();}
function rgbOf(col){var c=document.createElement('canvas');c.width=c.height=1;var x=c.getContext('2d');x.fillStyle='#000';x.fillStyle=col;x.fillRect(0,0,1,1);var d=x.getImageData(0,0,1,1).data;return [d[0],d[1],d[2]];}
function simCell(){var m=Math.max(S.work.w,S.work.h),a=S.work.w*S.work.h;return V.mode==='pcb'?clamp(Math.sqrt(a/1.1e6),0.03,0.4):Math.max(0.2,m/900,Math.sqrt(a/1.2e6));}
function getSim(){if(!V.simObj)V.simObj=new CNC.Sim(S.work.w,S.work.h,simCell(),bits().dia);return V.simObj;}
var simOff=null;
function buildMatImage(sim){
  var nx=sim.nx,ny=sim.ny;
  if(!simOff||simOff.width!==nx||simOff.height!==ny){simOff=document.createElement('canvas');simOff.width=nx;simOff.height=ny;}
  var ctx=simOff.getContext('2d'),img=ctx.createImageData(nx,ny),d=img.data,h=sim.h,t=Math.max(0.1,S.work.t),wc=rgbOf(cssv('--wood')),pcb=V.mode==='pcb';
  for(var j=0;j<ny;j++){
    var r=ny-1-j;
    for(var i=0;i<nx;i++){
      var k=j*nx+i,v=h[k],dep=Math.min(1,-v/t),
          gx=h[j*nx+Math.min(nx-1,i+1)]-h[j*nx+Math.max(0,i-1)],
          gy=h[Math.min(ny-1,j+1)*nx+i]-h[Math.max(0,j-1)*nx+i],
          f=clamp(1-0.6*dep+(gx-gy)*0.1,0.15,1.3),o=(r*nx+i)*4;
      if(pcb){
        if(dep>=0.99){d[o]=52;d[o+1]=58;d[o+2]=66;}
        else{var bl=clamp(-v/0.05,0,1),q=clamp(0.75+(gx-gy)*0.1,0.5,1.1)*bl+(1-bl);d[o]=220+(92*q-220)*bl;d[o+1]=120+(112*q-120)*bl;d[o+2]=56+(66*q-56)*bl;}
        d[o+3]=255;continue;
      }
      d[o]=Math.min(255,wc[0]*f);d[o+1]=Math.min(255,wc[1]*f);d[o+2]=Math.min(255,wc[2]*f);d[o+3]=255;
    }
  }
  ctx.putImageData(img,0,0);
}
function paintMatCanvas(){
  var c=$('#simc'),st=$('#stage');if(!simOff||!c)return;
  var r=st.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),cw=Math.round(r.width*dpr),ch=Math.round(r.height*dpr);
  if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch;}
  var x=c.getContext('2d');x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,c.width,c.height);
  x.setTransform(dpr*V.z,0,0,-dpr*V.z,dpr*V.tx,dpr*V.ty);
  x.fillStyle=cssv('--tbl');x.fillRect(-S.wpos.x,-S.wpos.y,S.table.w,S.table.h);
  x.save();x.translate(0,S.work.h);x.scale(1,-1);x.imageSmoothingEnabled=true;x.drawImage(simOff,0,0,S.work.w,S.work.h);x.restore();
}
var T3={ren:null,scene:null,cam:null,grp:null,geo:null,key:null,ckey:null,tip:null,az:-2,el:0.75,dist:400,tgt:null,raf:0,ok:true,cw:[1,1,1],cf:[.3,.3,.3],sw:0,sh:0};
function ensure3d(){
  if(T3.ren)return true;
  if(!window.THREE||!T3.ok)return false;
  try{
    T3.ren=new THREE.WebGLRenderer({antialias:true,alpha:true});
    T3.ren.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
    $('#v3').appendChild(T3.ren.domElement);
    T3.scene=new THREE.Scene();
    T3.cam=new THREE.PerspectiveCamera(38,1,1,20000);T3.cam.up.set(0,0,1);
    T3.scene.add(new THREE.AmbientLight(0xffffff,0.62));
    var dl=new THREE.DirectionalLight(0xffffff,0.75);dl.position.set(-0.6,-0.8,1.4);T3.scene.add(dl);
    T3.tgt=new THREE.Vector3();reset3d();bindOrbit(T3.ren.domElement);return true;
  }catch(e){T3.ok=false;T3.ren=null;return false;}
}
function resize3d(){
  if(!T3.ren)return;
  var r=$('#stage').getBoundingClientRect();if(!r.width||!r.height)return;
  if(Math.round(r.width)!==T3.sw||Math.round(r.height)!==T3.sh){
    T3.sw=Math.round(r.width);T3.sh=Math.round(r.height);T3.ren.setSize(T3.sw,T3.sh,false);
    T3.cam.aspect=T3.sw/T3.sh;T3.cam.updateProjectionMatrix();requestRender();
  }
}
function requestRender(){
  if(!T3.ren||T3.raf)return;
  T3.raf=requestAnimationFrame(function(){
    T3.raf=0;if(!T3.ren)return;
    var o=Math.cos(T3.el)*T3.dist;
    T3.cam.position.set(T3.tgt.x+o*Math.cos(T3.az),T3.tgt.y+o*Math.sin(T3.az),T3.tgt.z+Math.sin(T3.el)*T3.dist);
    T3.cam.lookAt(T3.tgt);T3.ren.render(T3.scene,T3.cam);
  });
}
function reset3d(){
  if(!T3.tgt)return;
  T3.tgt.set(S.work.w/2,S.work.h/2,-S.work.t/2);T3.dist=Math.max(S.work.w,S.work.h)*1.55;T3.az=-Math.PI/2-0.5;T3.el=0.75;requestRender();
}
function dolly(f){T3.dist=clamp(T3.dist/f,20,6000);requestRender();}
function pan3d(dx,dy){
  var k=T3.dist*0.0016,rv=new THREE.Vector3().setFromMatrixColumn(T3.cam.matrixWorld,0),uv=new THREE.Vector3().setFromMatrixColumn(T3.cam.matrixWorld,1);
  T3.tgt.addScaledVector(rv,-dx*k).addScaledVector(uv,dy*k);requestRender();
}
function bindOrbit(el){
  var pts=new Map(),pd=0;el.style.touchAction='none';
  el.addEventListener('pointerdown',function(e){
    try{el.setPointerCapture(e.pointerId);}catch(_){}
    pts.set(e.pointerId,{x:e.clientX,y:e.clientY,b:e.button,sh:e.shiftKey});
    if(pts.size===2){var a=Array.from(pts.values());pd=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);}
  });
  el.addEventListener('pointermove',function(e){
    var p=pts.get(e.pointerId);if(!p)return;
    var dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
    if(pts.size===2){var a=Array.from(pts.values()),d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);if(pd>0)dolly(d/pd);pd=d;return;}
    if(p.b===1||p.b===2||p.sh||V.space)pan3d(dx,dy);
    else{T3.az-=dx*0.008;T3.el=clamp(T3.el+dy*0.008,0.05,1.55);requestRender();}
  });
  ['pointerup','pointercancel'].forEach(function(n){el.addEventListener(n,function(e){pts.delete(e.pointerId);pd=0;});});
  el.addEventListener('wheel',function(e){e.preventDefault();dolly(e.deltaY<0?1.12:1/1.12);},{passive:false});
  el.addEventListener('dblclick',reset3d);
  el.addEventListener('contextmenu',function(e){e.preventDefault();});
}
function build3d(sim){
  if(T3.grp){
    T3.scene.remove(T3.grp);
    T3.grp.traverse(function(o){if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});
  }
  var W=S.work.w,H=S.work.h,t=S.work.t,nx=sim.nx,ny=sim.ny,g=new THREE.Group();T3.grp=g;
  T3.cw=rgbOf(cssv('--wood')).map(function(v){return v/255;});T3.cf=rgbOf(cssv('--tbl')).map(function(v){return v/255*0.8;});
  var pos=new Float32Array(nx*ny*3),col=new Float32Array(nx*ny*3),idx=new Uint32Array(Math.max(0,(nx-1)*(ny-1))*6),i,j,q=0;
  for(j=0;j<ny;j++)for(i=0;i<nx;i++){var k=(j*nx+i)*3;pos[k]=nx>1?i/(nx-1)*W:0;pos[k+1]=ny>1?j/(ny-1)*H:0;}
  for(j=0;j<ny-1;j++)for(i=0;i<nx-1;i++){
    var a=j*nx+i,b=a+1,c=a+nx,d=c+1;
    idx[q++]=a;idx[q++]=b;idx[q++]=d;idx[q++]=a;idx[q++]=d;idx[q++]=c;
  }
  var geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.BufferAttribute(col,3));
  geo.setIndex(new THREE.BufferAttribute(idx,1));T3.geo=geo;
  g.add(new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})));
  var wm=new THREE.MeshLambertMaterial({color:new THREE.Color(V.mode==='pcb'?'#8a7a3c':cssv('--wood-edge')),side:THREE.DoubleSide});
  [[0,0,W,0],[W,0,W,H],[W,H,0,H],[0,H,0,0]].forEach(function(w){
    var gw=new THREE.BufferGeometry();
    gw.setAttribute('position',new THREE.BufferAttribute(new Float32Array([w[0],w[1],-t,w[2],w[3],-t,w[2],w[3],0,w[0],w[1],0]),3));
    gw.setIndex([0,1,2,0,2,3]);gw.computeVertexNormals();g.add(new THREE.Mesh(gw,wm));
  });
  var tp=new THREE.Mesh(new THREE.PlaneGeometry(S.table.w,S.table.h),new THREE.MeshLambertMaterial({color:new THREE.Color(cssv('--tbl'))}));
  tp.position.set(-S.wpos.x+S.table.w/2,-S.wpos.y+S.table.h/2,-t-0.5);g.add(tp);
  var tipm=new THREE.Mesh(new THREE.CylinderGeometry(bits().dia/2,bits().dia/2,14,20),new THREE.MeshBasicMaterial({color:new THREE.Color(cssv('--accent')),transparent:true,opacity:0.6}));
  tipm.rotation.x=Math.PI/2;T3.tip=tipm;g.add(tipm);
  T3.scene.add(g);
}
function update3d(sim,tip){
  if(!ensure3d())return false;
  resize3d();
  var key=cssv('--wood')+cssv('--tbl')+(V.mode==='pcb'?'P':'')+'|'+S.work.w+'|'+S.work.h+'|'+S.work.t+'|'+S.table.w+'|'+S.table.h+'|'+S.wpos.x+'|'+S.wpos.y+'|'+bits().dia;
  if(T3.key!==sim||T3.ckey!==key){build3d(sim);T3.key=sim;T3.ckey=key;reset3d();}
  var pcb=V.mode==='pcb',h=sim.h,n=sim.nx*sim.ny,t=S.work.t,pos=T3.geo.attributes.position.array,col=T3.geo.attributes.color.array,cw=T3.cw,cf=T3.cf;
  for(var k=0;k<n;k++){
    var v=h[k],z=v<-t?-t:v,f=1-0.5*Math.min(1,-z/t);
    pos[k*3+2]=z;
    if(z<=-t+0.01){col[k*3]=cf[0];col[k*3+1]=cf[1];col[k*3+2]=cf[2];}
    else if(pcb){
      /* PCB: dokunulmamış yüzey bakır, kazınan yer çıplak FR4 */
      var bl=Math.min(1,Math.max(0,-z/0.05)),d=Math.min(1,0.75+z*0.5);
      col[k*3]=0.86+(0.36*d-0.86)*bl;col[k*3+1]=0.47+(0.44*d-0.47)*bl;col[k*3+2]=0.22+(0.26*d-0.22)*bl;
    }
    else{col[k*3]=cw[0]*f;col[k*3+1]=cw[1]*f;col[k*3+2]=cw[2]*f;}
  }
  T3.geo.attributes.position.needsUpdate=true;T3.geo.attributes.color.needsUpdate=true;T3.geo.computeVertexNormals();
  if(tip){T3.tip.visible=true;T3.tip.position.set(tip.x,tip.y,tip.z+7);}else T3.tip.visible=false;
  requestRender();return true;
}
function sync(){
  var d=$('#bDims'),p=$('#bPv');
  if(d)d.setAttribute('aria-pressed',S.set.dims?'true':'false');
  if(p)p.setAttribute('aria-pressed',V.pv?'true':'false');
}


/* ---------- Budama ---------- */
function segProj(p,a,b){
  var dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy,t=l2?clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l2,0,1):0;
  return {t:t,d:Math.hypot(p[0]-(a[0]+t*dx),p[1]-(a[1]+t*dy))};
}
function segInt(a,b,c,d){
  var rx=b[0]-a[0],ry=b[1]-a[1],sx=d[0]-c[0],sy=d[1]-c[1],den=rx*sy-ry*sx;
  if(Math.abs(den)<1e-12)return null;
  var qx=c[0]-a[0],qy=c[1]-a[1],t=(qx*sy-qy*sx)/den,u=(qx*ry-qy*rx)/den;
  if(t<-1e-9||t>1+1e-9||u<-1e-9||u>1+1e-9)return null;
  return [t,u];
}
function posPt(pts,closed,v){
  var n=pts.length,i=Math.floor(v+1e-12),t=v-i;
  if(!closed&&i>=n-1)return pts[n-1].slice();
  var a=pts[((i%n)+n)%n],b=pts[(((i+1)%n)+n)%n];
  return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
}
function slicePath(pts,closed,a,b){
  var n=pts.length,out=[posPt(pts,closed,a)];
  for(var i=Math.floor(a+1e-9)+1;i<b-1e-9;i++)out.push(pts[((i%n)+n)%n]);
  out.push(posPt(pts,closed,b));
  return out;
}
function polyLen(pts){var l=0;for(var i=1;i<pts.length;i++)l+=CNC.dist(pts[i-1],pts[i]);return l;}
function bbPts(pts){
  var a=1e18,b=1e18,c=-1e18,d=-1e18;
  pts.forEach(function(q){if(q[0]<a)a=q[0];if(q[0]>c)c=q[0];if(q[1]<b)b=q[1];if(q[1]>d)d=q[1];});
  return [a,b,c,d];
}
function computeTrim(p){
  var tol=10/V.z,best=null;
  S.shapes.forEach(function(s,si){
    CNC.shapeSubpaths(s).forEach(function(sp,k){
      var pts=sp.pts,n=pts.length,lim=sp.closed&&n>=3?n:n-1;
      for(var j=0;j<lim;j++){
        var pr=segProj(p,pts[j],pts[(j+1)%n]);
        if(pr.d<=tol&&(!best||pr.d<best.d))best={d:pr.d,si:si,k:k,j:j,t:pr.t};
      }
    });
  });
  if(!best)return null;
  var s=S.shapes[best.si],subs=CNC.shapeSubpaths(s),sp=subs[best.k],pts=sp.pts,n=pts.length,closed=sp.closed&&n>=3,nseg=closed?n:n-1,cpos=best.j+best.t,xs=[],bb=bbPts(pts);
  S.shapes.forEach(function(s2,si2){
    CNC.shapeSubpaths(s2).forEach(function(sp2,k2){
      var q=sp2.pts,m=q.length,lim2=sp2.closed&&m>=3?m:m-1,self=(si2===best.si&&k2===best.k),b2=bbPts(q);
      if(b2[0]>bb[2]+1e-9||b2[2]<bb[0]-1e-9||b2[1]>bb[3]+1e-9||b2[3]<bb[1]-1e-9)return;
      for(var j=0;j<nseg;j++){
        var a=pts[j],b=pts[(j+1)%n];
        for(var i=0;i<lim2;i++){
          if(self){
            if(i<=j)continue;
            if(i===j+1||(closed&&j===0&&i===nseg-1))continue;
          }
          var r=segInt(a,b,q[i],q[(i+1)%m]);
          if(r){xs.push(j+r[0]);if(self)xs.push(i+r[1]);}
        }
      }
    });
  });
  xs=xs.map(function(v){return closed?((v%nseg)+nseg)%nseg:v;}).sort(function(a,b){return a-b;}).filter(function(v,i,arr){return i===0||v-arr[i-1]>1e-7;});
  var out={si:best.si,k:best.k,s:s,subs:subs,pieces:[],removed:null},lo,hi;
  if(closed){
    if(xs.length<2){out.fail='Bu şekil başka bir çizgiyle en az iki yerde kesişmiyor, budanamaz.';return out;}
    var prev=null,next=null;
    xs.forEach(function(v){if(v<cpos-1e-9)prev=v;else if(v>cpos+1e-9&&next===null)next=v;});
    lo=prev!==null?prev:xs[xs.length-1]-nseg;hi=next!==null?next:xs[0]+nseg;
    out.removed=slicePath(pts,true,lo,hi);
    out.pieces=[slicePath(pts,true,hi,lo+nseg)];
  }else{
    var pv=null,nx=null;
    xs.forEach(function(v){if(v<cpos-1e-9)pv=v;else if(v>cpos+1e-9&&nx===null)nx=v;});
    lo=pv!==null?pv:0;hi=nx!==null?nx:nseg;
    out.removed=slicePath(pts,false,lo,hi);
    if(pv!==null&&pv>1e-7)out.pieces.push(slicePath(pts,false,0,pv));
    if(nx!==null&&nx<nseg-1e-7)out.pieces.push(slicePath(pts,false,nx,nseg));
  }
  return out;
}
function trimHtml(pts){
  if(!pts||pts.length<2)return '';
  return '<path class="trimp" d="M'+pts.map(function(q){return (+q[0].toFixed(3))+' '+(+q[1].toFixed(3));}).join('L')+'"/>';
}
function trimHover(p){
  var r=computeTrim(p);
  V.trimPrev=(r&&!r.fail)?r.removed:null;
  $('#tmp').innerHTML=trimHtml(V.trimPrev);
}
function bakeShape(s,subs){
  var mnx=1e18,mny=1e18,mxx=-1e18,mxy=-1e18;
  subs.forEach(function(sp){sp.pts.forEach(function(q){
    if(q[0]<mnx)mnx=q[0];if(q[0]>mxx)mxx=q[0];if(q[1]<mny)mny=q[1];if(q[1]>mxy)mxy=q[1];});});
  var w=mxx-mnx,h=mxy-mny;
  s.type='path';delete s.sides;delete s.text;delete s.size;delete s.font;
  s.x=mnx;s.y=mny;s.w=w;s.h=h;s.rot=0;
  function nz(q){return q?[w>1e-9?(q[0]-mnx)/w:0,h>1e-9?(q[1]-mny)/h:0]:null;}
  s.sub=subs.map(function(sp){var o={closed:sp.closed,pts:sp.pts.map(nz)};
    if(sp.nodes)o.nodes=sp.nodes.map(function(n){return {p:nz(n.p),hi:nz(n.hi),ho:nz(n.ho),sm:!!n.sm};});
    return o;});
  if(subs.some(function(sp){return !sp.closed;})&&(s.cut.type==='outside'||s.cut.type==='inside'||s.cut.type==='pocket'||s.cut.type==='vcarve'))s.cut.type='online';
}
function doTrim(p){
  var r=computeTrim(p);
  V.trimPrev=null;
  if(!r){toast('Budamak için bir çizgiye tıkla.');return;}
  if(r.fail){toast(r.fail);return;}
  checkpoint();
  var ns=[];
  r.subs.forEach(function(sp,k){if(k!==r.k)ns.push({closed:sp.closed,pts:sp.pts});});
  r.pieces.forEach(function(pc){if(pc.length>=2&&polyLen(pc)>1e-6)ns.push({closed:false,pts:pc});});
  if(!ns.length){S.shapes.splice(r.si,1);V.sel=V.sel.filter(function(id){return id!==r.s.id;});}
  else bakeShape(r.s,ns);
  changed(true);
}


/* ---------- Gruplama ---------- */
function newGid(){var g;do{g='g'+(uidN++);}while(S.shapes.some(function(q){return q.grp===g;}));return g;}
function grpIds(id){var q=byId(id);if(!q)return [];if(!q.grp)return [id];return S.shapes.filter(function(r){return r.grp===q.grp;}).map(function(r){return r.id;});}
function toggleSel(id){
  var ids=grpIds(id),has=ids.every(function(x){return V.sel.indexOf(x)>=0;});
  if(has)V.sel=V.sel.filter(function(x){return ids.indexOf(x)<0;});
  else ids.forEach(function(x){if(V.sel.indexOf(x)<0)V.sel.push(x);});
}
function groupSel(){
  var sel=selShapes();
  if(sel.length<2){toast('Gruplamak için en az iki şekil seç.');return;}
  checkpoint();var g=newGid();sel.forEach(function(q){q.grp=g;});changed(true);toast(sel.length+' şekil gruplandı.');
}
function ungroupSel(){
  var sel=selShapes().filter(function(q){return q.grp;});
  if(!sel.length){toast('Seçili şekil bir grupta değil.');return;}
  checkpoint();var gs={};sel.forEach(function(q){gs[q.grp]=1;});
  S.shapes.forEach(function(q){if(q.grp&&gs[q.grp])delete q.grp;});changed(true);toast('Grup çözüldü.');
}
function selUnion(){
  var b={minx:1e18,miny:1e18,maxx:-1e18,maxy:-1e18};
  selShapes().forEach(function(q){var r=CNC.shapeBBox(q);if(r.minx<b.minx)b.minx=r.minx;if(r.miny<b.miny)b.miny=r.miny;if(r.maxx>b.maxx)b.maxx=r.maxx;if(r.maxy>b.maxy)b.maxy=r.maxy;});
  return b;
}
function multiBox(){
  var sel=selShapes();if(sel.length<2)return null;
  var u=selUnion();
  return {x0:u.minx,y0:u.miny,x1:u.maxx,y1:u.maxy,ok:sel.every(function(q){return !((q.rot||0)%360);})};
}
function sameGroup(sel){return sel.length>1&&!!sel[0].grp&&sel.every(function(q){return q.grp===sel[0].grp;});}
function rotSel90(){
  var sel=selShapes(),unit=sameGroup(sel),gc=null;
  if(unit){var u=selUnion();gc=[(u.minx+u.maxx)/2,(u.miny+u.maxy)/2];}
  sel.forEach(function(q){
    if(unit){var n=CNC.rotPt([q.x+q.w/2,q.y+q.h/2],gc,Math.PI/2);q.x=n[0]-q.w/2;q.y=n[1]-q.h/2;}
    q.rot=((q.rot||0)+90)%360;
  });
}
/* ---------- Otomatik yerleştirme ---------- */
function nestSection(){
  var sel=selShapes(),n=sel.length>1?sel.length:S.shapes.length,gap=+(((bits()||{}).dia||3)+1).toFixed(2);
  return '<div><h3>Otomatik yerleştir</h3><div class="grid2"><label class="f"><span>Parça arası boşluk <em>mm</em></span><input id="nsGap" type="number" min="0" step="0.5" value="'+gap+'"></label>'+
    '<div class="f"><span>&nbsp;</span><label class="chk"><input type="checkbox" id="nsRot" checked> <span>90° döndürebilir</span></label></div></div>'+
    '<div class="actions" style="margin-top:6px"><button class="btn sm" data-act="nest">'+(sel.length>1?'Seçilenleri':'Hepsini')+' yerleştir ('+n+')</button></div>'+
    '<div class="note" style="margin-top:6px">Parçalar malzeme alanına sığacak şekilde sınır kutularıyla dizilir. Gruplar tek parça sayılır. Başka bir parçanın kutusu içinde kalan şekiller (delikler) o parçayla birlikte taşınır. Boşluk varsayılanı bit çapı + 1 mm.</div></div>';
}
function nestAction(){
  var all=S.shapes.filter(function(q){return !q.face;}),sel=selShapes().filter(function(q){return !q.face;}),pool=sel.length>1?sel:all.slice();
  if(pool.length<2){toast('Yerleştirmek için en az 2 şekil gerekli.');return false;}
  var gap=Math.max(0,parseFloat(($('#nsGap')||{}).value)),rot=$('#nsRot')?$('#nsRot').checked:true;
  if(isNaN(gap))gap=Math.max(0,(bits().dia||3)+1);
  var units=[],byG={};
  pool.forEach(function(q){
    if(q.grp){if(!byG[q.grp]){byG[q.grp]={m:[]};units.push(byG[q.grp]);}byG[q.grp].m.push(q);}
    else units.push({m:[q]});
  });
  function ub(u){var b={minx:1e18,miny:1e18,maxx:-1e18,maxy:-1e18};u.m.forEach(function(q){var r=CNC.shapeBBox(q);b.minx=Math.min(b.minx,r.minx);b.miny=Math.min(b.miny,r.miny);b.maxx=Math.max(b.maxx,r.maxx);b.maxy=Math.max(b.maxy,r.maxy);});return b;}
  // kutusu başka bir birimin kutusu içinde kalan tekil şekilleri o birime kat
  var boxes=units.map(ub),area=function(b){return (b.maxx-b.minx)*(b.maxy-b.miny);},merged={};
  units.forEach(function(u,i){
    var host=-1,ha=1e18,j;
    for(j=0;j<units.length;j++){
      if(j===i||merged[j])continue;
      var a=boxes[i],b=boxes[j];
      if(a.minx>=b.minx-1e-6&&a.miny>=b.miny-1e-6&&a.maxx<=b.maxx+1e-6&&a.maxy<=b.maxy+1e-6&&area(b)>area(a)+1e-6&&area(b)<ha){host=j;ha=area(b);}
    }
    if(host>=0){merged[i]=host;}
  });
  function root(i){while(merged[i]!=null)i=merged[i];return i;}
  var top=[];
  units.forEach(function(u,i){var r=root(i);if(r===i)top.push(u);else{units[r].m=units[r].m.concat(u.m);}});
  var items=top.map(function(u){var b=ub(u);return {w:b.maxx-b.minx,h:b.maxy-b.miny};});
  var res=CNC.nestPack(items,S.work.w,S.work.h,gap,rot);
  var miss=0;
  top.forEach(function(u,i){
    var ps=res.pos[i];if(!ps){miss++;return;}
    if(ps.r){
      var b0=ub(u),gc=[(b0.minx+b0.maxx)/2,(b0.miny+b0.maxy)/2];
      u.m.forEach(function(q){var nn=CNC.rotPt([q.x+q.w/2,q.y+q.h/2],gc,Math.PI/2);q.x=nn[0]-q.w/2;q.y=nn[1]-q.h/2;q.rot=((q.rot||0)+90)%360;});
    }
    var b=ub(u),dx=ps.x-b.minx,dy=ps.y-b.miny;
    u.m.forEach(function(q){q.x+=dx;q.y+=dy;});
  });
  toast(miss?miss+' parça sığmadı ve yerinde bırakıldı. Boşluğu azalt veya malzemeyi büyüt.':top.length+' parça yerleştirildi.');
  return true;
}
function offsetAction(kind){
  var sel=closedSel(),v=parseFloat(($('#ofVal')||{}).value);
  if(!sel.length){toast('Kapalı bir şekil seç.');return;}
  if(!(v>0)){toast('Değer 0\'dan büyük olmalı.');return;}
  var ns=[],mode=$('#ofMode')?$('#ofMode').value:'out';
  checkpoint();
  sel.forEach(function(q){
    var paths=kind==='round'?CNC.shapeRound(q,v):CNC.shapeOffset(q,mode==='in'?-v:v);
    var d=CNC.pathsToShapeData(paths);
    if(!d)return;
    var n=newShape('path',d.x,d.y,d.w,d.h,{sub:d.sub,name:(kind==='round'?'Yuvarlak ':'Ofset ')+(q.name||q.type)});
    n.cut=JSON.parse(JSON.stringify(q.cut));
    if(kind==='round'){S.shapes.splice(S.shapes.indexOf(q),1,n);}else S.shapes.push(n);
    ns.push(n.id);
  });
  if(!ns.length){toast('Sonuç boş: değer şekle göre çok büyük.');return;}
  V.sel=ns;changed(true);toast(kind==='round'?'Köşeler yuvarlatıldı.':'Ofset şekil oluşturuldu.');
}
function offsetSection(){
  return '<div><h3>Ofset ve köşe</h3><div class="grid2"><label class="f"><span>Değer <em>mm</em></span><input id="ofVal" type="number" min="0.1" step="0.5" value="3"></label><label class="f"><span>Ofset yönü</span><select id="ofMode"><option value="out">Dışa</option><option value="in">İçe</option></select></label></div>'+
    '<div class="actions" style="margin-top:6px"><button class="btn sm" data-act="ofs">Ofset kopya</button><button class="btn sm" data-act="round">Köşeleri yuvarla</button></div>'+
    '<div class="note" style="margin-top:6px">Ofset: seçili kapalı şeklin dışına veya içine paralel yeni bir şekil üretir. Köşeleri yuvarla: değeri yarıçap olarak kullanır ve şekli yerinde değiştirir. Sonuç serbest çizime dönüşür.</div></div>';
}
function groupSection(sel){
  var has=sel.some(function(q){return q.grp;});
  return '<div><h3>Grup</h3><div class="actions"><button class="btn" data-act="group">Grupla</button><button class="btn"'+(has?'':' disabled')+' data-act="ungroup">Grubu çöz</button></div>'+
    '<div class="note" style="margin-top:6px">Gruptaki şekiller birlikte seçilir, taşınır, boyutlanır ve döner. Kısayol: Ctrl+G ve Ctrl+Shift+G. Boş alanda sürükleyerek çerçeveyle de seçebilirsin.</div></div>';
}

/* ---------- Metin ve boole işlemleri ---------- */
var fontCache={};
function getFont(key){
  if(fontCache[key])return fontCache[key];
  if(!window.opentype||!window.TALAS_FONTS||!window.TALAS_FONTS[key])return null;
  try{
    var b=atob(window.TALAS_FONTS[key]),u=new Uint8Array(b.length);
    for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);
    return (fontCache[key]=window.opentype.parse(u.buffer));
  }catch(e){return null;}
}
function buildText(s){
  if(/^h:/.test(s.font||'')){
    var HF=window.TALAS_HERSHEY&&window.TALAS_HERSHEY[s.font.slice(2)];
    if(!HF){toast('Tek çizgi yazı tipi bulunamadı.');return false;}
    var hr=CNC.hersheyText(HF,s.text,s.size||20,{align:s.align||'left',lineGap:s.lineGap||1.2});
    if(!hr)return false;
    s.sub=hr.sub;s.w=hr.w;s.h=hr.h;return true;
  }
  var f=getFont(s.font||'sansb');
  if(!f){toast('Yazı tipi yüklenemedi. Sayfa internete bağlıyken yeniden aç.');return false;}
  var r=CNC.textSub(f,s.text,s.size||20,{align:s.align||'left',lineGap:s.lineGap||1.2});
  if(!r)return false;
  s.sub=r.sub;s.w=r.w;s.h=r.h;return true;
}
function addText(p){
  var s=newShape('text',sn(p[0]),sn(p[1]),10,10,{text:'Metin',size:20,font:'sansb',rot:0});
  s.name='Metin';
  if(!buildText(s))return;
  s.cut=cut('pocket',Math.min(1,S.work.t),false);
  checkpoint();S.shapes.push(s);V.sel=[s.id];setTool('select');V.tab='shape';changed(true);
}
function textSection(s){
  var al=s.align||'left';
  return '<div><h3>Metin</h3><div class="grid2"><label class="f full"><span>Yazı <em>Enter = yeni satır</em></span><textarea data-s="sh" data-p="text" data-t="txt" rows="3" spellcheck="false">'+esc(s.text||'')+'</textarea></label>'+
    fld('Yazı boyutu','sh','tsize',D(s.size||20),{unit:ul()})+fld('Satır aralığı','sh','tline',+(s.lineGap||1.2).toFixed(2),{unit:'×'})+
    '<label class="f"><span>Yazı tipi</span><select data-s="sh" data-p="font" data-t="sel">'+opt('sansb',s.font||'sansb','Sans kalın')+opt('sans',s.font||'sansb','Sans ince')+opt('serifb',s.font||'sansb','Serif kalın')+opt('h:futural',s.font||'sansb','Tek çizgi: sade')+opt('h:rowmans',s.font||'sansb','Tek çizgi: roman')+opt('h:scripts',s.font||'sansb','Tek çizgi: el yazısı')+opt('h:timesr',s.font||'sansb','Tek çizgi: serif')+opt('h:timesrb',s.font||'sansb','Tek çizgi: serif kalın')+opt('h:timesi',s.font||'sansb','Tek çizgi: serif italik')+opt('h:gothiceng',s.font||'sansb','Tek çizgi: gotik')+opt('h:cursive',s.font||'sansb','Tek çizgi: eğik el yazısı')+opt('h:scriptc',s.font||'sansb','Tek çizgi: kaligrafi')+opt('h:futuram',s.font||'sansb','Tek çizgi: sade kalın')+'</select></label>'+
    '<label class="f"><span>Hizalama</span><select data-s="sh" data-p="talign" data-t="sel">'+opt('left',al,'Sola')+opt('center',al,'Ortala')+opt('right',al,'Sağa')+'</select></label></div>'+
    '<div class="note" style="margin-top:6px">'+(/^h:/.test(s.font||'')?'Tek çizgi yazıda harfler tek geçişle çizilir, çizgi üstü kesim kullanılır. Yazı boyutu büyük harf yüksekliğidir. V-bit veya ince uçla 0,3–1 mm derinlik yeterli.':'Harf konturları gerçek yazı tipinden çıkarılır.')+'  Harf boşlukları bit çapından darsa cep kesimi uyarı verir. Bu durumda "Çizgi üstü" ile gravür yap veya yazıyı büyüt.</div></div>';
}
function closedSel(){return S.shapes.filter(function(s){return V.sel.indexOf(s.id)>=0&&CNC.region(s).length>0;});}
function boolSection(sel){
  var ok=closedSel().length>=2,d=ok?'':' disabled';
  return '<div><h3>Boole işlemleri</h3><div class="actions"><button class="btn" data-act="bool:union"'+d+'>Birleştir</button><button class="btn" data-act="bool:diff"'+d+'>Çıkar</button><button class="btn" data-act="bool:intersect"'+d+'>Kesiştir</button></div>'+
    '<div class="note" style="margin-top:6px">Çıkar: şekiller listedeki sıraya göre işlenir, en üstteki şekilden diğerleri çıkarılır. Sonuç tek bir şekil olur ve ilk şeklin kesim ayarını alır. Açık çizgiler katılmaz.'+(ok?'':' En az iki kapalı şekil seç.')+'</div></div>';
}
function boolAction(op){
  var sel=closedSel();
  if(sel.length<2){toast('En az iki kapalı şekil seç.');return;}
  var d=CNC.pathsToShapeData(CNC.boolOp(op,sel));
  if(!d){toast(op==='intersect'?'Sonuç boş: şekiller kesişmiyor.':'Sonuç boş: şekil tamamen kapandı.');return;}
  checkpoint();
  var first=sel[0],names={union:'Birleşim',diff:'Fark',intersect:'Kesişim'};
  var ns=newShape('path',d.x,d.y,d.w,d.h,{sub:d.sub,name:names[op]});
  ns.cut=JSON.parse(JSON.stringify(first.cut));
  var ids=sel.map(function(q){return q.id;}),at=S.shapes.indexOf(first);
  S.shapes=S.shapes.filter(function(q){return ids.indexOf(q.id)<0;});
  S.shapes.splice(Math.min(at,S.shapes.length),0,ns);
  V.sel=[ns.id];changed(true);
  toast(names[op]+' oluşturuldu ('+sel.length+' şekilden).');
}

/* ---------- Şekil oluşturma ---------- */
function newShape(type,x,y,w,h,extra){
  var t=S.work.t,n=S.shapes.filter(function(s){return s.type===type;}).length+1;
  var s={id:nid(),type:type,name:TNAME[type]+' '+n,x:x,y:y,w:w,h:h,rot:0,
    cut:type==='path'?cut('online',Math.min(2,t),false):cut('outside',+(t+0.2).toFixed(3),true)};
  if(type==='poly')s.sides=6;
  return Object.assign(s,extra||{});
}
function lineShape(p0,p1){
  var mnx=Math.min(p0[0],p1[0]),mny=Math.min(p0[1],p1[1]),w=Math.abs(p1[0]-p0[0]),h=Math.abs(p1[1]-p0[1]);
  function u(p){return [w?(p[0]-mnx)/w:0,h?(p[1]-mny)/h:0];}
  return newShape('path',mnx,mny,w,h,{sub:[{closed:false,pts:[u(p0),u(p1)]}]});
}
function tempShape(tool,p0,p1,shift){
  var dx=p1[0]-p0[0],dy=p1[1]-p0[1];
  if(tool==='line'){
    if(shift){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0;}
    var s=lineShape(p0,[p0[0]+dx,p0[1]+dy]);return s;
  }
  if(shift){var m=Math.max(Math.abs(dx),Math.abs(dy));dx=Math.sign(dx||1)*m;dy=Math.sign(dy||1)*m;}
  var x=Math.min(p0[0],p0[0]+dx),y=Math.min(p0[1],p0[1]+dy);
  return newShape(tool,x,y,Math.abs(dx),Math.abs(dy));
}

/* ---------- Ölçek tutamaçları ---------- */
function handleAt(p){
  var one=selShapes(),c,tol=11/V.z;
  if(one.length>1){var mb=multiBox();if(!mb||!mb.ok)return -1;c=[[mb.x0,mb.y0],[mb.x1,mb.y0],[mb.x1,mb.y1],[mb.x0,mb.y1]];}
  else if(one.length===1)c=corners(one[0]);
  else return -1;
  for(var i=0;i<4;i++)if(Math.hypot(p[0]-c[i][0],p[1]-c[i][1])<=tol)return i;
  return -1;
}
function pick(p){
  var tol=6/V.z;
  for(var i=S.shapes.length-1;i>=0;i--)if(CNC.hit(S.shapes[i],p,tol))return S.shapes[i];
  return null;
}


/* ---------- Düğüm düzenleme ---------- */
/* Bezier düğümleri: sp.nodes = [{p,hi,ho,sm}] (normalize koordinat), sp.pts düzleştirilmiş çokgen */
function nodeW(sh,u){
  if(!u)return null;
  var p=[sh.x+u[0]*sh.w,sh.y+u[1]*sh.h],a=(sh.rot||0)*Math.PI/180;
  return a?CNC.rotPt(p,[sh.x+sh.w/2,sh.y+sh.h/2],a):p;
}
function nodesOf(sh,si){
  var sp=CNC.shapeSubpaths(sh)[si];if(!sp)return null;
  var raw=sh.type==='path'&&sh.sub&&sh.sub[si]&&sh.sub[si].nodes;
  if(raw)return {closed:sp.closed,nodes:raw.map(function(n){return {p:nodeW(sh,n.p),hi:nodeW(sh,n.hi),ho:nodeW(sh,n.ho),sm:!!n.sm};})};
  return {closed:sp.closed,nodes:sp.pts.map(function(q){return {p:q.slice(),hi:null,ho:null,sm:false};})};
}
function bezPt(a,b,c,d,t){var m=1-t,w0=m*m*m,w1=3*m*m*t,w2=3*m*t*t,w3=t*t*t;return [w0*a[0]+w1*b[0]+w2*c[0]+w3*d[0],w0*a[1]+w1*b[1]+w2*c[1]+w3*d[1]];}
function segCtrl(A,B){return [A.p,A.ho||A.p,B.hi||B.p,B.p];}
function flattenNodes(N){
  var n=N.nodes.length,lim=N.closed?n:n-1,out=[],j,k;
  for(j=0;j<lim;j++){
    var A=N.nodes[j],B=N.nodes[(j+1)%n];
    out.push(A.p.slice());
    if(A.ho||B.hi){
      var c=segCtrl(A,B),L=CNC.dist(c[0],c[1])+CNC.dist(c[1],c[2])+CNC.dist(c[2],c[3]),m=Math.max(6,Math.min(80,Math.ceil(L/1.2)));
      for(k=1;k<m;k++)out.push(bezPt(c[0],c[1],c[2],c[3],k/m));
    }
  }
  if(!N.closed)out.push(N.nodes[n-1].p.slice());
  return out;
}
function nodeSubs(sh){
  return CNC.shapeSubpaths(sh).map(function(sp,i){var N=nodesOf(sh,i);return {closed:sp.closed,pts:sp.pts,nodes:N.nodes};});
}
function nodeCommit(sh,subs){
  subs.forEach(function(sp){
    var any=sp.nodes.some(function(n){return n.hi||n.ho;});
    sp.pts=flattenNodes({closed:sp.closed,nodes:sp.nodes});
    if(!any)delete sp.nodes;
  });
  bakeShape(sh,subs);
}
function nodeSmooth(sp,j,on){
  var N=sp.nodes,n=N.length,nd=N[j],pv=sp.closed||j>0?N[(j-1+n)%n]:null,nx=sp.closed||j<n-1?N[(j+1)%n]:null;
  if(!on){nd.hi=null;nd.ho=null;nd.sm=false;return;}
  var a=pv?pv.p:nd.p,b=nx?nx.p:nd.p,tx=b[0]-a[0],ty=b[1]-a[1],tl=Math.hypot(tx,ty);
  if(tl<1e-9)return;tx/=tl;ty/=tl;
  var dp=pv?CNC.dist(nd.p,pv.p)/3:0,dn=nx?CNC.dist(nd.p,nx.p)/3:0;
  nd.hi=pv?[nd.p[0]-tx*dp,nd.p[1]-ty*dp]:null;nd.ho=nx?[nd.p[0]+tx*dn,nd.p[1]+ty*dn]:null;nd.sm=true;
}
function nodeTarget(p){
  var sel=selShapes();if(sel.length!==1)return null;
  var sh=sel[0],tolN=10/V.z,tolS=7/V.z,best=null,bd=1e18,i,j,subs=nodeSubs(sh);
  for(i=0;i<subs.length;i++)for(j=0;j<subs[i].nodes.length;j++){
    var nd=subs[i].nodes[j];
    if(nd.hi){var d1=CNC.dist(p,nd.hi);if(d1<=tolN&&d1<bd){bd=d1;best={kind:'hnd',si:i,pi:j,w:'hi'};}}
    if(nd.ho){var d2=CNC.dist(p,nd.ho);if(d2<=tolN&&d2<bd){bd=d2;best={kind:'hnd',si:i,pi:j,w:'ho'};}}
  }
  for(i=0;i<subs.length;i++)for(j=0;j<subs[i].nodes.length;j++){
    var d=CNC.dist(p,subs[i].nodes[j].p);if(d<=tolN&&d<=bd){bd=d;best={kind:'node',si:i,pi:j};}
  }
  if(best)return best;
  for(i=0;i<subs.length;i++){
    var N=subs[i].nodes,n=N.length,lim=subs[i].closed?n:n-1;
    for(j=0;j<lim;j++){
      var A=N[j],B=N[(j+1)%n],c=segCtrl(A,B),curved=!!(A.ho||B.hi),m=curved?40:1,k;
      for(k=0;k<m;k++){
        var t0=k/m,t1=(k+1)/m,a=curved?bezPt(c[0],c[1],c[2],c[3],t0):A.p,b=curved?bezPt(c[0],c[1],c[2],c[3],t1):B.p;
        var dx=b[0]-a[0],dy=b[1]-a[1],L2=dx*dx+dy*dy;if(L2<1e-12)continue;
        var tt=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L2)),q=[a[0]+dx*tt,a[1]+dy*tt],d3=CNC.dist(p,q);
        if(d3<=tolS&&d3<bd){bd=d3;best={kind:'seg',si:i,pi:j,pt:q,t:t0+(t1-t0)*tt};}
      }
    }
  }
  return best;
}
function lerp2(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];}
function nodeSplit(sp,j,t){
  var N=sp.nodes,n=N.length,A=N[j],B=N[(j+1)%n],nn;
  if(A.ho||B.hi){
    var c=segCtrl(A,B),q0=lerp2(c[0],c[1],t),q1=lerp2(c[1],c[2],t),q2=lerp2(c[2],c[3],t),r0=lerp2(q0,q1,t),r1=lerp2(q1,q2,t),m=lerp2(r0,r1,t);
    A.ho=q0;B.hi=q2;nn={p:m,hi:r0,ho:r1,sm:true};
  }else nn={p:lerp2(A.p,B.p,t),hi:null,ho:null,sm:false};
  N.splice(j+1,0,nn);return j+1;
}
function nodeDown(p,e){
  var tg=nodeTarget(p);
  if(!tg){
    var hit=pick(p);V.nodeSel=null;
    if(hit){V.sel=[hit.id];render();renderPanel();}else{V.sel=[];render();renderPanel();}
    return;
  }
  var sh=selShapes()[0];checkpoint();
  var subs=nodeSubs(sh);
  if(tg.kind==='node'&&e.shiftKey){
    var sp=subs[tg.si],minN=sp.closed?3:2;
    if(sp.nodes.length<=minN){toast('Daha fazla düğüm silinemez.');return;}
    sp.nodes.splice(tg.pi,1);nodeCommit(sh,subs);V.nodeSel=null;changed(true);return;
  }
  if(tg.kind==='seg'){tg={kind:'node',si:tg.si,pi:nodeSplit(subs[tg.si],tg.pi,tg.t)};nodeCommit(sh,subs);subs=nodeSubs(sh);}
  var now=Date.now(),lc=V.lastNodeClk;
  V.lastNodeClk=tg.kind==='node'?{t:now,id:sh.id,si:tg.si,pi:tg.pi}:null;
  if(lc&&tg.kind==='node'&&now-lc.t<400&&lc.id===sh.id&&lc.si===tg.si&&lc.pi===tg.pi){
    V.lastNodeClk=null;V.nodeSel={id:sh.id,si:tg.si,pi:tg.pi};H.u.pop();nodeAct('toggle');return;
  }
  V.nodeSel={id:sh.id,si:tg.si,pi:tg.pi};
  V.drag={kind:'node',sub:tg.kind==='hnd'?tg.w:null,id:sh.id,si:tg.si,pi:tg.pi,alt:!!e.altKey};
  render();renderPanel();
}
function nodeMove(dr,p){
  var sh=byId(dr.id);if(!sh)return;
  var subs=nodeSubs(sh),sp=subs[dr.si];if(!sp||!sp.nodes[dr.pi])return;
  var nd=sp.nodes[dr.pi],q=snapV(p,dr.id);
  if(dr.sub){
    nd[dr.sub]=q;
    var o=dr.sub==='hi'?'ho':'hi';
    if(nd.sm&&!dr.alt&&nd[o]){var L=CNC.dist(nd.p,nd[o]),d=CNC.dist(nd.p,q);if(d>1e-9)nd[o]=[nd.p[0]-(q[0]-nd.p[0])/d*L,nd.p[1]-(q[1]-nd.p[1])/d*L];}
  }else{
    var dx=q[0]-nd.p[0],dy=q[1]-nd.p[1];
    nd.p=q;if(nd.hi)nd.hi=[nd.hi[0]+dx,nd.hi[1]+dy];if(nd.ho)nd.ho=[nd.ho[0]+dx,nd.ho[1]+dy];
  }
  nodeCommit(sh,subs);render();invalidate();
}
function nodeSelected(){
  var ns=V.nodeSel,sh=ns&&byId(ns.id);if(!sh||selShapes()[0]!==sh)return null;
  var N=nodesOf(sh,ns.si);return N&&N.nodes[ns.pi]?{sh:sh,ns:ns,N:N}:null;
}
function nodeAct(a){
  var sh=selShapes()[0];if(!sh)return;
  var subs=nodeSubs(sh);
  if(a==='all'||a==='none'){
    checkpoint();
    subs.forEach(function(sp){sp.nodes.forEach(function(n,j){nodeSmooth(sp,j,a==='all');});});
  }else{
    var ns=V.nodeSel;if(!ns||ns.id!==sh.id||!subs[ns.si]){toast('Önce bir düğüme tıkla.');return;}
    checkpoint();var nd=subs[ns.si].nodes[ns.pi];
    nodeSmooth(subs[ns.si],ns.pi,a==='smooth'?true:a==='corner'?false:!nd.sm);
  }
  nodeCommit(sh,subs);changed(true);
}

/* ---------- İşaretçi olayları ---------- */
var ptrs=new Map(),pinch=null;
svg.addEventListener('pointerdown',function(e){
  try{svg.setPointerCapture(e.pointerId);}catch(_){}
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size===2){
    V.drag=null;V.temp=null;
    var a=Array.from(ptrs.values());
    pinch={d:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y),cx:(a[0].x+a[1].x)/2,cy:(a[0].y+a[1].y)/2};return;
  }
  if(e.button===1||V.tool==='hand'||V.space||V.page==='sim'||V.page==='mach'){
    V.drag={kind:'pan',sx:e.clientX,sy:e.clientY,tx:V.tx,ty:V.ty};return;
  }
  var p=evPt(e);
  if(V.tool==='measure'){var mp=snapV(p);V.meas={a:mp,b:mp};V.drag={kind:'meas'};render();return;}
  if(V.tool==='text'){addText(p);return;}
  if(V.tool==='node'&&V.page==='draw'){nodeDown(p,e);return;}
  if(V.tool==='trim'){doTrim(p);return;}
  if(V.tool==='select'){
    var hh=V.page==='draw'?handleAt(p):-1;
    if(hh>=0&&selShapes().length>1){
      var mb0=multiBox(),cc=[[mb0.x0,mb0.y0],[mb0.x1,mb0.y0],[mb0.x1,mb0.y1],[mb0.x0,mb0.y1]];
      checkpoint();
      V.drag={kind:'mresize',o:cc[(hh+2)%4],c0:cc[hh],orig:selShapes().map(function(q){return {id:q.id,x:q.x,y:q.y,w:q.w,h:q.h};})};
      return;
    }
    if(hh>=0){
      var s=selShapes()[0],c=corners(s),opp=c[(hh+2)%4];
      checkpoint();
      V.drag={kind:'resize',id:s.id,h:hh,o:opp,w0:s.w,h0:s.h,
        dx:(hh===1||hh===2)?1:-1,dy:(hh===2||hh===3)?1:-1};
      return;
    }
    var s2=pick(p);
    if(s2){
      if(e.shiftKey)toggleSel(s2.id);
      else if(V.sel.indexOf(s2.id)<0)V.sel=grpIds(s2.id);
      if(V.page==='draw'&&V.mode!=='pcb'&&V.sel.length&&V.tab!=='shape'){V.tab='shape';V.tabs.draw='shape';}
      if(V.sel.length&&V.page==='draw'){
        checkpoint();
        V.drag={kind:'move',start:p,orig:selShapes().map(function(q){return {id:q.id,x:q.x,y:q.y};}),moved:false};
      }
    }else{V.drag={kind:'band',a:p,b:p,base:e.shiftKey?V.sel.slice():[]};if(!e.shiftKey)V.sel=[];}
    renderSel();renderPanel();
  }else{
    var p0=[sn(p[0]),sn(p[1])];
    V.drag={kind:'draw',p0:p0};V.temp=tempShape(V.tool,p0,p0,false);
  }
});
svg.addEventListener('pointermove',function(e){
  if(ptrs.has(e.pointerId))ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  var p=evPt(e);
  $('#coord').textContent='X '+D(p[0]).toFixed(1)+'  Y '+D(p[1]).toFixed(1)+' '+ul();
  if(V.tool==='trim'&&V.page==='draw'&&!V.drag&&ptrs.size<2)trimHover(p);
  if(pinch&&ptrs.size===2){
    var a=Array.from(ptrs.values()),d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y),cx=(a[0].x+a[1].x)/2,cy=(a[0].y+a[1].y)/2,r=svg.getBoundingClientRect();
    V.tx+=cx-pinch.cx;V.ty+=cy-pinch.cy;
    zoomAt(d/pinch.d,cx-r.left,cy-r.top);pinch.d=d;pinch.cx=cx;pinch.cy=cy;return;
  }
  var dr=V.drag;if(!dr)return;
  if(dr.kind==='meas'){V.meas.b=snapV(p);render();return;}
  if(dr.kind==='node'){nodeMove(dr,p);return;}
  if(dr.kind==='band'){
    dr.b=p;var bx=Math.min(dr.a[0],p[0]),by=Math.min(dr.a[1],p[1]);
    $('#tmp').innerHTML='<rect class="selbox" x="'+bx+'" y="'+by+'" width="'+Math.abs(p[0]-dr.a[0])+'" height="'+Math.abs(p[1]-dr.a[1])+'"/>';
    return;
  }
  if(dr.kind==='mresize'){
    var dxo=dr.c0[0]-dr.o[0],dyo=dr.c0[1]-dr.o[1],sx=dxo?(p[0]-dr.o[0])/dxo:1,sy=dyo?(p[1]-dr.o[1])/dyo:1;
    sx=Math.max(0.02,sx);sy=Math.max(0.02,sy);
    if(V.lock||e.shiftKey){var kk=Math.max(sx,sy);sx=sy=kk;}
    dr.orig.forEach(function(o){var q=byId(o.id);if(!q)return;q.x=dr.o[0]+(o.x-dr.o[0])*sx;q.y=dr.o[1]+(o.y-dr.o[1])*sy;q.w=o.w*sx;q.h=o.h*sy;});
    render();invalidate();return;
  }
  if(dr.kind==='pan'){V.tx=dr.tx+e.clientX-dr.sx;V.ty=dr.ty+e.clientY-dr.sy;V.auto=false;render();return;}
  if(dr.kind==='move'){
    var dx=p[0]-dr.start[0],dy=p[1]-dr.start[1],o0=dr.orig[0];
    if(S.set.snap){dx=sn(o0.x+dx)-o0.x;dy=sn(o0.y+dy)-o0.y;}
    dr.orig.forEach(function(o){var s=byId(o.id);if(s){s.x=o.x+dx;s.y=o.y+dy;}});
    dr.moved=true;render();invalidate();return;
  }
  if(dr.kind==='resize'){
    var s=byId(dr.id);if(!s)return;
    var a=(s.rot||0)*Math.PI/180,u=CNC.rotPt([p[0]-dr.o[0],p[1]-dr.o[1]],[0,0],-a);
    var w=Math.max(0.1,u[0]*dr.dx),h=Math.max(0.1,u[1]*dr.dy);
    if(V.lock||e.shiftKey){var k=Math.max(w/dr.w0,h/dr.h0);w=dr.w0*k;h=dr.h0*k;}
    var c=CNC.rotPt([dr.dx*w/2,dr.dy*h/2],[0,0],a),cx=dr.o[0]+c[0],cy=dr.o[1]+c[1];
    s.w=w;s.h=h;s.x=cx-w/2;s.y=cy-h/2;render();invalidate();return;
  }
  if(dr.kind==='draw'){
    var p1=[sn(p[0]),sn(p[1])];V.temp=tempShape(V.tool,dr.p0,p1,e.shiftKey);render();
  }
});
function endPtr(e){
  ptrs.delete(e.pointerId);if(ptrs.size<2)pinch=null;
  var dr=V.drag;V.drag=null;if(!dr)return;
  if(dr.kind==='meas'){if(V.meas&&CNC.dist(V.meas.a,V.meas.b)<0.05)V.meas=null;render();return;}
  if(dr.kind==='band'){
    $('#tmp').innerHTML='';
    var x0=Math.min(dr.a[0],dr.b[0]),x1=Math.max(dr.a[0],dr.b[0]),y0=Math.min(dr.a[1],dr.b[1]),y1=Math.max(dr.a[1],dr.b[1]);
    if(x1-x0>3/V.z||y1-y0>3/V.z){
      var ids=dr.base.slice();
      S.shapes.forEach(function(q){
        var r=CNC.shapeBBox(q);
        if(r.minx>=x0&&r.maxx<=x1&&r.miny>=y0&&r.maxy<=y1)grpIds(q.id).forEach(function(id){if(ids.indexOf(id)<0)ids.push(id);});
      });
      V.sel=ids;
    }
    render();renderPanel();return;
  }
  if(dr.kind==='draw'){
    var t=V.temp;V.temp=null;
    var tiny=t.type==='path'?Math.hypot(t.w,t.h)<0.5:(t.w<0.5&&t.h<0.5);
    var p0=dr.p0,s;
    if(tiny){
      if(V.tool==='line')s=lineShape(p0,[p0[0]+20,p0[1]]);else s=newShape(V.tool,p0[0]-10,p0[1]-10,20,20);
    }else s=t;
    checkpoint();S.shapes.push(s);V.sel=[s.id];setTool('select');changed(true);return;
  }
  if(dr.kind==='move'&&!dr.moved)H.u.pop();
  if(dr.kind==='move'||dr.kind==='resize'||dr.kind==='mresize'||dr.kind==='node'){changed(true);}
}
svg.addEventListener('pointerup',endPtr);
svg.addEventListener('pointercancel',endPtr);
svg.addEventListener('wheel',function(e){
  e.preventDefault();var r=svg.getBoundingClientRect();
  zoomAt(e.deltaY<0?1.15:1/1.15,e.clientX-r.left,e.clientY-r.top);
},{passive:false});

function setTool(t){
  V.tool=t;V.trimPrev=null;
  $$('#tools [data-tool]').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.tool===t?'true':'false');});
  svg.className.baseVal=(t==='hand'?'t-hand':(t==='select'?'':'t-draw'));
  var tips={node:'Şekil seç. Düğümü sürükle. Çizgiye tıkla = düğüm ekle. Çift tık = düğümü yumuşat/köşeli yap, mavi tutamaçlarla eğriyi ayarla (Alt = tutamacı bağımsız çek). Shift + tıkla = düğümü sil. Dikdörtgen, daire gibi şekiller serbest çizime dönüşür.',select:'Şekle tıkla, sürükleyerek taşı. Köşe tutamacıyla boyutlandır.',rect:'Sürükleyerek dikdörtgen çiz. Shift = kare.',ellipse:'Sürükleyerek daire veya elips çiz. Shift = daire.',poly:'Sürükleyerek çokgen çiz. Kenar sayısını panelden değiştir.',line:'Sürükleyerek çizgi çiz. Shift = yatay/dikey.',hand:'Sürükleyerek çalışma alanını kaydır.',measure:'İki nokta arasını ölçmek için sürükle. Köşelere yapışır. Esc ile temizle.',text:'Yazı eklemek istediğin yere tıkla. Metni panelden düzenle.',trim:'Budamak istediğin çizgi parçasına tıkla. Kırmızı kısım silinir.'};
  hint(tips[t]||'');
}
$('#tools').addEventListener('click',function(e){
  var b=e.target.closest('[data-tool]');if(b)setTool(b.dataset.tool);
});

/* ---------- Değişiklik akışı ---------- */
var genT=null;
function invalidate(){
  V.gen=null;save();
  if(V.pv||V.tab==='gcode'){
    clearTimeout(genT);genT=setTimeout(function(){ensureGen();renderPv();if(V.tab==='gcode')refreshGcodeTab();},220);
  }
}
function changed(panel){
  if(V.mode==='pcb'&&typeof PM!=='undefined'&&PM&&PM.r&&PCBG){var cs=pcbCur();if(cs&&cs.def.iso&&PHMS[cs.def.side]!==S.hm){PHMS[cs.def.side]=S.hm;PCBG=null;pcbApply();}}
  render();invalidate();if(panel)renderPanel();
}
function ensureGen(){
  if(V.gen)return V.gen;
  try{
    V.gen=CNC.generate({entry:S.set.entry||'plunge',rampAngle:S.set.rampAngle||3,lead:!!S.set.lead,leadR:S.set.leadR||0,arcs:S.set.arcs!==false,shapes:genShapes(),bit:bits(),bitsAll:S.bits,bitIdx:clamp(S.bit,0,S.bits.length-1),work:S.work,safeZ:S.set.safeZ,unit:S.unit,spindle:S.set.spindle,rapid:S.set.rapid,name:S.name,table:S.table,wpos:S.wpos,hm:S.set.useHm?S.hm:null});
  }catch(err){V.gen={gcode:'',lines:[],moves:[],warnings:['Takım yolu hesaplanamadı: '+err.message],stats:{timeMin:0,cutLen:0,lineCount:0}};}
  V.simN=null;V.simObj=null;
  return V.gen;
}

/* ---------- Önizleme (takım yolu) ---------- */
function renderPv(){
  var g=$('#pv'),st=$('#stage'),vw=svw(),simPage=V.page==='sim';
  st.dataset.view=vw;
  sync();
  if(!V.pv){g.innerHTML='';$('#simbar').classList.remove('on');return;}
  if(V.page==='mach'&&V.src&&V.src.indexOf('pcb:')===0&&!PW.run&&!V.pcbShow){g.innerHTML='';$('#simbar').classList.remove('on');return;}
  var gen=ensureGen(),m=gen.moves,N=V.simN==null?m.length:Math.round(V.simN);
  $('#simbar').classList.toggle('on',simPage);
  $$('#simbar [data-view]').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.view===V.view?'true':'false');});
  var tip=N>0?m[Math.min(N,m.length)-1]:null,tc=tip&&simPage?'<circle class="tipc" cx="'+tip.x+'" cy="'+tip.y+'" r="'+bits().dia/2+'"/>':'';
  if(vw==='path'){
    var kerf='',ctr='',rap='',pen=null,i,a,b;
    for(i=1;i<N;i++){
      a=m[i-1];b=m[i];
      if(b.k==='r'){
        if(Math.abs(a.x-b.x)>1e-6||Math.abs(a.y-b.y)>1e-6)rap+='M'+a.x+' '+a.y+'L'+b.x+' '+b.y;
        pen=null;
      }else if(b.z<-1e-9||a.z<-1e-9){
        if(!pen||pen.x!==a.x||pen.y!==a.y||pen.z!==a.z){kerf+='M'+a.x+' '+a.y;ctr+='M'+a.x+' '+a.y;}
        kerf+='L'+b.x+' '+b.y;ctr+='L'+b.x+' '+b.y;pen=b;
      }else pen=null;
    }
    var bt0=bits(),kw=bt0.dia;
    if(bt0.type==='v'){var zm=0,qi;for(qi=0;qi<m.length;qi++)if(m[qi].z<zm)zm=m[qi].z;kw=Math.max(0.05,(bt0.tip||0)+2*Math.min(-zm,bt0.dia/2)*Math.tan((bt0.angle||60)*Math.PI/360));}
    g.innerHTML='<path class="rap" d="'+rap+'"/><path class="kerf" style="stroke-width:'+kw+'" d="'+kerf+'"/><path class="ctr" d="'+ctr+'"/>'+tc+'<circle id="jobtip" class="tipc" r="'+bits().dia/2+'" style="display:none"/>';
  }else{
    g.innerHTML=tc;
    var sim=getSim();sim.apply(m,N);
    if(vw==='mat'){buildMatImage(sim);paintMatCanvas();}
    else if(!update3d(sim,tip)){V.view='mat';V.simView='mat';toast('3B görünüm için WebGL gerekiyor, bu tarayıcıda açılamadı. 2B malzeme görünümüne geçildi.');renderPv();return;}
  }
  $('#simInfo').textContent='%'+Math.round(N/Math.max(1,m.length)*100)+' · '+fmtTime(gen.stats.timeMin);
  updateSimPanel(N);
}
$('#simRange').addEventListener('input',function(){
  var gen=ensureGen();V.simN=Math.round(this.value/1000*gen.moves.length);stopPlay();renderPv();
});
function setPlayUI(){$$('[data-act="play"]').forEach(function(b){b.textContent=V.play?'Duraklat':'Oynat';});}
function stopPlay(){if(V.play){cancelAnimationFrame(V.play);V.play=null;}setPlayUI();}
function startPlay(){
  var gen=ensureGen(),total=gen.moves.length;if(total<2)return;
  if(V.simN==null||V.simN>=total)V.simN=1;
  var pos=V.simN;V.play=1;setPlayUI();
  (function tick(){
    var per=Math.max(1,total/1200*(V.speed||1));
    pos=Math.min(total,pos+per);V.simN=Math.round(pos);
    var r=$('#simRange');if(r)r.value=Math.round(V.simN/total*1000);
    renderPv();
    if(V.simN>=total){stopPlay();return;}
    V.play=requestAnimationFrame(tick);
  })();
}

