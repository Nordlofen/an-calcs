// A3 sheet in paper millimetres. Use the nominal pile layout for setting out.
function projectDrawing(m,meta,iso,checks){
  const {length:L,width:B,h,values:v,cage,nominal,steel,a,cover}=m;
  const {navy,teal,gray,light,red,green,blue}={
    navy:'#142f42',teal:'#00786f',gray:'#455f70',light:'#c2d1d9',red:'#b53526',green:'#008b57',blue:'#195790'
  };
  const sheet=document.createElement('section');
  sheet.className='drawing';
  document.body.append(sheet);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  sheet.append(svg);
  svg.setAttribute('viewBox','0 0 420 297');
  function shape(tag,attrs){
    const node=document.createElementNS(svg.namespaceURI,tag);
    for(const [k,val] of Object.entries(attrs))node.setAttribute(k,val);
    svg.append(node);
    return node;
  }
  function line(x1,y1,x2,y2,stroke=navy,width=.24,dash='none'){
    shape('line',{x1,y1,x2,y2,stroke,'stroke-width':width,'stroke-dasharray':dash});
  }
  function rect(x,y,width,height,fill='none',stroke=navy,w=.25,dash='none',rx=0){
    shape('rect',{x,y,width,height,rx,fill,stroke,'stroke-width':w,'stroke-dasharray':dash});
  }
  function txt(x,y,text,size=2.95,fill=navy,bold=false,anchor='start',max=0,rotation=0){
    const el=shape('text',{x,y,fill,'font-size':size,'font-weight':bold?700:400,
      'text-anchor':anchor,transform:'rotate('+rotation+' '+x+' '+y+')'});
    el.textContent=text;
    if(max&&el.getComputedTextLength()>max){
      el.setAttribute('textLength',max);
      el.setAttribute('lengthAdjust','spacingAndGlyphs');
    }
  }
  function dot(cx,cy,r,fill,stroke='none'){
    shape('circle',{cx,cy,r,fill,stroke,'stroke-width':.26});
  }
  function head(x,y,w,id,title,right=''){
    txt(x,y,id,3.55,teal,true);
    txt(x+8,y,title,3.55,navy,true);
    txt(x+w,y,right,2.7,gray,false,'end');
    line(x,y+2.6,x+w,y+2.6,light);
    line(x,y+2.6,x+5,y+2.6,teal,.65);
  }
  function flag(x,y,t,col=navy){
    dot(x,y,2.65,'white',col);
    txt(x,y+.95,t,2.7,col,true,'middle');
  }
  function pairs(y,data){
    data.forEach(([key,value],i)=>{
      const Y=y+i*6.2;
      txt(310,Y,key,2.9,gray);
      txt(406,Y,value,2.9,navy,true,'end',57);
      if(i+1<data.length)line(310,Y+1.85,406,Y+1.85,light,.16);
    });
  }
  const scale=ratio=>[5,10,15,20,25,30,40,50,75,100].find(s=>s>=ratio)||Math.ceil(ratio/10)*10;
  const plan=scale(Math.max(L/108,B/107)),cut=scale(Math.max(L/110,B/110,h/55));
  function dim(x,y,length,value,off,vertical=false){
    const p=(u,w)=>vertical?[x+w,y-u]:[x+u,y+w];
    line(...p(-1.5,0),...p(length+1.5,0),gray,.18);
    for(const t of [0,length]){
      line(...p(t,off),...p(t,off>0?-1.5:1.5),gray,.17);
      line(...p(t-1,1),...p(t+1,-1),navy,.32);
    }
    txt(...p(length/2,-1.15),num(value,2),2.85,navy,false,'middle',length-.5,vertical?-90:0);
  }
  function chain(x,y,size,k,vertical=false,single=vertical&&!m.four,off=5){
    const span=single?0:v.cc,edge=(size-span)/2;
    let t=0;
    for(const d of [edge,span,edge]){
      if(d/k>5)dim(x+(vertical?0:t),y-(vertical?t:0),d/k,d,off,vertical);
      t+=d/k;
    }
  }
  rect(7,7,406,283,'white',navy,.4);
  rect(7,7,3,18,teal,'none');
  txt(14,18.75,meta.titel,6.8,navy,true,'start',62);
  line(80,11,80,21,light,.35);
  txt(85,18.25,foundationTitle(m),5.9,navy,true);
  txt(301,17.4,'PROJEKTERINGSUNDERLAG',3.3,teal,true,'end');
  rect(305,7,108,18,navy,'none');
  txt(359,17.55,'UNDERLAG  /  EJ BYGGHANDLING',3.5,'white',true,'middle');
  line(7,25,413,25,navy,.36);
  line(305,25,305,290,navy,.35);
  head(13,34,136,'01','Plan · armering','1:'+plan);
  head(161,34,137,'02','Armeringskorg · 3D','Ej skalenlig');
  shape('image',{x:155,y:38,width:149,height:120,href:iso});
  const bars=reinforcementBars(m);
  const X=x=>85+x/plan,Y=y=>109.5-y/plan;
  const left=X(-L/2),right=X(L/2),top=Y(B/2),base=Y(-B/2);
  rect(left,top,L/plan,B/plan,'#f8fbfc',navy,.4);
  rect(X(-v.b_x/2),Y(m.by/2),v.b_x/plan,m.by/plan,'#e1ebee',gray,.24,'2 1');
  for(const [x,y] of nominal){
    rect(X(x-a/2),Y(y+a/2),a/plan,a/plan,'#dbe5eb','none');
    if(steel)dot(X(x),Y(y),m.spacing.dimension/2/plan,'white');
  }
  const color=bar=>bar.layer==='Korg'?green:red;
  const weight=(bar,k)=>Math.max(.32,Math.min(1.12,2*bar.r/k));
  for(const bar of bars){
    const {axis,depth,end}=bar;
    const point=t=>axis==='x'?[X(t),Y(-depth)]:[X(depth),Y(t)];
    line(...point(-end),...point(end),color(bar),weight(bar,plan));
  }
  if(cage?.levels.length){
    const e=cage.edge;
    rect(X(e-L/2),Y(B/2-e),(L-2*e)/plan,(B-2*e)/plan,'none',blue,.78,'none',2);
    for(const sign of [-1,1])line(X(-.22*(L/2-e)),Y(sign*(B/2-e-v.phi_h)),X(.22*(L/2-e)),Y(sign*(B/2-e-v.phi_h)),blue,.52);
  }
  chain(left,top-9,L,plan,false,false,8);
  dim(left,top-15.5,L/plan,L,6.5);
  chain(left-9,base,B,plan,true,!m.four,8);
  dim(left-16,base,B/plan,B,7,true);
  nominal.forEach(([x,y],i)=>{
    // Bar centres can coincide with the pile edges. Keep the true outline legible.
    const cx=X(x),cy=Y(y),r=a/(2*plan),D=steel?m.spacing.dimension/plan:0;
    for(const [stroke,w,dash] of [['white',.98,'none'],[gray,.37,'1.7 .72']]){
      rect(cx-r,cy-r,2*r,2*r,'none',stroke,w,dash);
      if(steel)shape('circle',{cx,cy,r:D/2,stroke,'stroke-width':w,'stroke-dasharray':dash,fill:'none'});
    }
    line(cx-r-2,cy,cx+r+2,cy,gray,.18,'4 1 1 1');
    line(cx,cy-r-2,cx,cy+r+2,gray,.18,'4 1 1 1');
    const label=(steel?D:2*r)<6?cy+(y>0?1:-1)*(r+3):cy;
    rect(cx-2.55,label-1.6,5.1,3.2,'white','none');
    txt(cx,label+.92,'P'+(i+1),2.52,navy,true,'middle');
  });
  for(const x of [left-4.5,right+4.5])flag(x,Y(nominal[0][1]),'A');
  for(const y of [top-4.5,base+4.5])flag(X(nominal[0][0]),y,'B');
  txt(145,48,'Y ↑',2.8,teal,true,'end');
  txt(145,53,'X →',2.8,teal,true,'end');
  const legend=[[red,'Bärarmering']];
  if(cage?.offsets.length)legend.push([green,'Korgbyglar']);
  if(cage?.levels.length)legend.push([blue,'Sammanhållning']);
  legend.forEach(([c,t],i)=>{
    const x=171+i*40;
    line(x,163,x+7,163,c,.94);
    txt(x+9,164,t);
  });
  line(13,171,298,171,light);
  function section(side){
    const mid=side?231:83,axis=side?'y':'x',span=side?B:L;
    const top=227-h/(2*cut),base=top+h/cut;
    const x=t=>mid+t/cut,y=t=>base-t/cut;
    const left=x(-span/2),right=x(span/2),width=side?m.by:v.b_x;
    head(mid-69,180,136,side?'04':'03',side?'Snitt B–B · Y':'Snitt A–A · X','1:'+cut);
    rect(left,top,span/cut,h/cut,'#f1f6f7',navy,.4);
    const behind=Math.abs(nominal[0][side?0:1])>(side?v.b_x:m.by)/2;
    rect(x(-width/2),top-9,width/cut,9,'#e1ebee',gray,.25,behind?'2 1':'none');
    dim(x(-width/2),top-12,width/cut,width,3);
    const piles=side?(m.four?[0,3]:[0]):[0,1];
    for(const i of piles){
      const center=nominal[i][side?1:0],X=x(center);
      const D=steel?m.spacing.dimension:a;
      const start=y(cover-(steel?v.t_pl:0));
      rect(x(center-D/2),start,D/cut,base+11-start,'#e4eaee',navy);
      if(steel){
        for(const sign of [-1,1]){
          const wall=x(center+sign*(D/2-v.t_p));
          line(wall,start,wall,base+11,gray,.2);
        }
        rect(x(center-a/2),y(cover),a/cut,v.t_pl/cut,'#8297a4');
      }
      line(X,top-1,X,base+12,gray,.16,'5 1 1 1');
      txt(X,base+14,'P'+(i+1),2.7,navy,true,'middle');
    }
    for(const bar of bars){
      const {end,height,depth,r}=bar,Y=y(bar.y),w=weight(bar,cut);
      if(axis!==bar.axis){
        dot(x(side?-depth:depth),Y,Math.max(.4,r/cut),color(bar));
        continue;
      }
      const l=x(-end),R=x(end),t=y(bar.y+height),bend=Math.min(6*r,end/2,height)/cut;
      if(bend<=0)continue;
      shape('path',{d:['M',l,t,'V',Y-bend,'Q',l,Y,l+bend,Y,'H',R-bend,'Q',R,Y,R,Y-bend,'V',t].join(' '),
        fill:'none',stroke:color(bar),'stroke-width':w,'stroke-linecap':'round'});
    }
    if(cage)for(const level of cage.levels){
      const l=left+cage.edge/cut,R=right-cage.edge/cut;
      if(side)line(l,y(level),R,y(level),blue,.72);
      else for(const X of [l,R])dot(X,y(level),.61,blue);
    }
    dim(left-6,base,h/cut,h,5,true);
    chain(left,272,span,cut,false,side&&!m.four,-4);
    dim(left,280,span/cut,span,-7);
    txt(mid,285,behind?'Överbyggnad i projektion':'',2.55,gray,false,'middle');
  }
  section(false);section(true);
  head(310,34,96,'05','Geometri och material','mm');
  const dims=(...values)=>values.map(t=>num(t,2)).join(' × ');
  pairs(42,[['Fundament L × B × h',dims(L,B,h)],[v.typ==='vagg'?'Vägg längs Y':'Pelare',dims(v.b_x,m.by)],
    ['Betong / armering',v.betong+' / '+v.stal],['Täckskikt sidor, TB',num(v.c_sida,2)],['Pålavstånd c/c',num(v.cc,2)]]);
  head(310,78,96,'06',steel?'Pålar och tryckplåtar':'Pålar','mm');
  pairs(86,steel?[['Stålrörspålar',v.n_p+' st '+v.profil],['Ytterdiameter × gods','Ø'+dims(m.spacing.dimension,v.t_p)],
    ['Tryckplåt per påle',dims(a,a,v.t_pl)],['Ingjutning till ÖK plåt',num(cover,2)]]:
    [['Betongpålar',v.n_p+' st '+dims(a,a)],['Ingjutning',num(cover,2)],['Pållängd',num(v.pallangd,2)+' m']]);
  rect(310,109,96,6.6,'#edf4f6','none');
  [['Påle','X₀ [mm]','Y₀ [mm]'],...nominal.map(([x,y],i)=>['P'+(i+1),num(x,3),num(y,3)])].forEach((row,i)=>{
    row.forEach((value,j)=>txt([312,366,404][j],113.5+i*6.2,value,2.88,navy,!i||!j,j?'end':'start'));
    line(310,115.5+i*6.2,406,115.5+i*6.2,light,.16);
  });
  txt(310,145,'Origo i fundamentets centrum. Teoretiska pållägen.',2.75,gray);
  if(m.four&&m.actual_cc!==v.cc)txt(310,149,'Armeringsremsor c/c '+num(m.actual_cc,2)+' enligt beräknad geometri.',2.65,gray);
  head(310,154,96,'07','Armeringsförteckning','mm');
  const list=[];
  for(const [axis,b] of Object.entries(m.bands||{x:v})){
    const order=m.bands?.y?(axis===v.underst?'Underst · ':'Överst · '):'';
    const info=order+b.lager+' lager per band, c/c '+num(b.s,2)+(b.lager>1?', fritt '+num(b.s_v,2)+' mellan lager':'');
    list.push([red,'Bärarmering '+axis.toUpperCase(),(m.four?'2 × ':'')+(b.lager*b.n)+' Ø'+num(b.phi),info]);
  }
  if(cage?.offsets.length)list.push([green,'Stående C-byglar '+cage.axis.toUpperCase(),cage.offsets.length+' Ø'+num(v.phi_k),
    'Korg på '+(steel?'tryckplåt':'påltopp')+', c/c ≈ '+num(cage.spacing,0)+' mm.']);
  if(cage?.levels.length)list.push([blue,'Sammanhållning',2*cage.levels.length+' Ø'+num(v.phi_h),
    cage.levels.length>4?'Par vid i · h / '+(cage.levels.length+1)+' från UK, i = 1 … '+cage.levels.length:'Par från UK: '+cage.levels.map(t=>num(t,1)).join(' / ')+' mm.']);
  list.forEach(([c,t,q,s],i)=>{
    const y=163+i*12;
    line(310,y-.9,316,y-.9,c,.85);
    txt(319,y,t,3.05,navy,true);
    txt(406,y,q,3.05,c,true,'end');
    txt(319,y+4.4,s,2.82,gray,false,'start',86);
    line(310,y+6.6,406,y+6.6,light,.18);
  });
  const review=checks.some(c=>!c.ok)||m.offsets.some(d=>d.outside)||m.node_warning;
  txt(310,214,review?'KONTROLLER ATT GRANSKA · SE BERÄKNING':'ANMÄRKNING',2.8,review?red:teal,true);
  txt(310,219.3,'Principiell armering. Bockning, skarvar och',2.9);
  txt(310,224,'förankring detaljprojekteras separat.',2.9);
  line(305,231,413,231,navy,.37);
  if(meta.kommentar){
    const comment=meta.kommentar.trim().replace(/\s+/g,' ');
    const split=comment.length>80?Math.max(60,comment.lastIndexOf(' ',90)):comment.length;
    txt(309,248,'KOMMENTAR',2.4,gray,true);
    txt(309,252,comment.slice(0,split),2.8,navy,false,'start',99);
    txt(309,256,comment.slice(split).trim(),2.8,navy,false,'start',99);
  }
  for(const [x,y,t,s,w] of [[309,236,'PROJEKT',meta.projekt,62],[378,236,'PROJEKTNR',meta.projektnr],
    ...(meta.kommentar?[]:[[309,249,'RITNING','Plan, snitt och armering · A3',94]]),
    [309,263,'DATUM',meta.datum],[344,263,'BERÄKNINGSANSVARIG',meta.berakningsansvarig,65],[309,277,'BETECKNING',meta.titel],[344,277,'REVISION',meta.revision],[378,277,'BLAD','01 / 01']]){
    txt(x,y,t,2.55,gray,true);
    txt(x,y+(y===277?8:5.2),s||'–',y===277?4.7:3.35,navy,true,'start',w||27);
  }
  for(const y of [244,258,272])line(305,y,413,y,navy,.23);
  line(374,231,374,244);
  line(340,258,340,290);
  line(374,272,374,290);
}
