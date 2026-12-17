// Nominal steel volume in mm³, measured along the centre line of each C-bar.
function reinforcementKg(m,bars){
  function volume({end,height,r}){
    const bend=barBend(end,height,r);
    if(bend<=r)return NaN;
    const length=2*(end-bend)+2*(height-bend)+Math.PI*bend;
    return Math.PI*r*r*length;
  }
  // The drawing omits bars outside the concrete. Never quote a partial total.
  const count=Object.values(m.bands||{x:m.values}).reduce((n,b)=>n+b.n*b.lager,0);
  if(bars.length!==count*(m.four?2:1)+(m.cage?.offsets.length||0))return NaN;
  let total=bars.reduce((sum,bar)=>sum+volume(bar),0);
  if(m.cage?.levels.length)total+=2*m.cage.levels.length*volume(horizontalTie(m));
  return total*7850/1e9;
}

// A3 sheet in paper millimetres. Use the nominal pile layout for setting out.
function projectDrawing(m,meta,iso){
  const {length:L,width:B,h,values:v,cage,nominal,steel,a,cover,field}=m;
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
    return el;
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
    dot(x,y,3,'white',col);
    txt(x,y+.95,t,2.7,col,true,'middle');
  }
  function pairs(y,data,step=6.2){
    data.forEach(([key,value],i)=>{
      const Y=y+i*step;
      txt(310,Y,key,2.9,gray);
      txt(406,Y,value,2.9,navy,true,'end',57);
      if(i+1<data.length)line(310,Y+1.85,406,Y+1.85,light,.16);
    });
  }
  const scale=ratio=>[5,10,15,20,25,30,40,50,75,100].find(s=>s>=ratio)||Math.ceil(ratio/10)*10;
  const plan=scale(Math.max(L/108,B/107)),cut=scale(Math.max(L/(field?93:110),B/(field?93:110),h/(field?59:55)));
  function dim(x,y,length,value,off,vertical=false){
    const p=(u,w)=>vertical?[x+w,y-u]:[x+u,y+w];
    line(...p(-1.5,0),...p(length+1.5,0),gray,.18);
    for(const t of [0,length]){
      line(...p(t,off),...p(t,off>0?-1.5:1.5),gray,.17);
      line(...p(t-1,1),...p(t+1,-1),navy,.32);
    }
    const label=typeof value==='string'?value:num(value,2);
    txt(...p(length/2,-1.15),label,2.85,navy,false,'middle',length-.5,vertical?-90:0);
  }
  function chain(x,y,size,k,vertical=false,single=vertical&&!m.four,off=5){
    const span=single||field?0:v.cc,edge=(size-span)/2;
    let t=0;
    for(const d of [edge,span,edge]){
      if(d/k>5)dim(x+(vertical?0:t),y-(vertical?t:0),d/k,d,off,vertical);
      t+=d/k;
    }
  }
  rect(7,7,406,283,'white',navy,.4);
  rect(7,7,3,18,teal,'none');
  const id=txt(14,18.75,meta.titel,7.4,navy,true,'start',62);
  const divider=Math.min(81,Math.max(38,19+id.getComputedTextLength()));
  line(divider,11,divider,21,light,.35);
  txt(divider+5,18.25,foundationTitle(m),6.25,navy,true,'start',232-divider);
  if(meta.projektskede)txt(301,17.4,'PROJEKTERINGSUNDERLAG',3.3,teal,true,'end');
  rect(305,7,108,18,navy,'none');
  txt(359,17.55,meta.projektskede?.toUpperCase()||'PROJEKTERINGSUNDERLAG',3.5,'white',true,'middle');
  line(7,25,413,25,navy,.36);
  line(305,25,305,290,navy,.35);
  head(13,34,136,'01',field?'Plan · korgarmering':'Plan · armering','1:'+plan);
  head(161,34,137,'02','Armeringskorg · 3D','Ej skalenlig');
  shape('image',{x:155,y:39,width:149,height:122,href:iso});
  const wall=!field&&v.typ==='vagg';
  const bars=reinforcementBars(m);
  // One position per schedule row, even when both directions have the same colour.
  const list=[];
  for(const [axis,b] of Object.entries(field?{}:m.bands||{x:v})){
    const order=m.bands?.y?(axis===v.underst?'Underst · ':'Överst · '):'';
    const info=order+(b.lager===1?'Ett':b.lager)+' lager'+(m.four?' per pålrad':'')+', c/c '+num(b.s,2)+(b.lager>1?', fritt '+num(b.s_v,2)+' mellan lager':'');
    list.push([axis,red,'Bärarmering '+axis.toUpperCase(),(m.four?'2 × ':'')+(b.lager*b.n)+' Ø'+num(b.phi),info]);
  }
  if(field)for(const g of m.cages){
    list.push([g.axis,green,'Stående C-byglar '+g.axis.toUpperCase(),g.offsets.length+' Ø'+num(v.phi_k),
      'UK bygel '+num(g.y-v.phi_k/2,2)+' mm från UK fundament, c/c '+num(g.spacing,2)+' mm.']);
  }
  else if(cage?.offsets.length)list.push(['cage',green,'Stående C-byglar '+cage.axis.toUpperCase(),cage.offsets.length+' Ø'+num(v.phi_k),
    'UK korg '+num(cover+v.a_p,2)+' mm från UK fundament, c/c '+num(cage.spacing,1)+' mm.']);
  if(cage?.levels.length)list.push(['tie',blue,'Sammanhållning',2*cage.levels.length+' Ø'+num(v.phi_h),
    cage.levels.length===1?'Liggande C-byglar i par vid halva höjden.':cage.levels.length>4?'Par vid i · h / '+(cage.levels.length+1)+' från UK, i = 1 … '+cage.levels.length:'Par från UK: '+cage.levels.map(t=>num(t,1)).join(' / ')+' mm.']);
  const position=bar=>!field&&bar.layer==='Korg'?'cage':bar.axis;
  function pointer(key,x,y,X,Y){
    const i=list.findIndex(row=>row[0]===key),c=list[i][1];
    line(x,y,X,Y,c,.28);
    dot(X,Y,.62,c);
    flag(x,y,i+1,c);
  }
  const X=x=>85+x/plan,Y=y=>109.5-y/plan;
  const left=X(-L/2),right=X(L/2),top=Y(B/2),base=Y(-B/2);
  rect(left,top,L/plan,B/plan,'#f8fbfc',navy,.4);
  if(!field)rect(X(-v.b_x/2),Y(m.by/2),v.b_x/plan,m.by/plan,'#e1ebee',gray,.24,'2 1');
  for(const [x,y] of nominal){
    rect(X(x-a/2),Y(y+a/2),a/plan,a/plan,'#dbe5eb','none');
    if(steel)dot(X(x),Y(y),m.spacing.dimension/2/plan,'white');
  }
  const color=bar=>bar.layer==='Korg'?green:red;
  // Paper line weights only. Centres, diameters and the 3D model stay at their design values.
  const pen=(diameter,k,factor,max)=>Math.max(.32,Math.min(max,factor*diameter/k));
  const weight=(bar,k,section=false)=>bar.layer==='Korg'
    ?pen(2*bar.r,k,.9,.78):pen(2*bar.r,k,section ? .74 : .65,section ? 1.22 : 1.08);
  const planPoints=new Map();
  for(const bar of [...bars].sort((a,b)=>a.y-b.y)){
    const {axis,depth,end}=bar;
    const point=t=>axis==='x'?[X(t),Y(-depth)]:[X(depth),Y(t)];
    const w=weight(bar,plan);
    line(...point(-end),...point(end),color(bar),w);
    if(bar.layer==='Armering')for(const sign of [-1,1])dot(...point(sign*end),w*.67,red);
    const key=position(bar);
    if(!planPoints.has(key))planPoints.set(key,[]);
    planPoints.get(key).push(bar);
  }
  if(cage?.levels.length){
    const e=cage.edge,w=pen(v.phi_h,plan,1,.82);
    rect(X(e-L/2),Y(B/2-e),(L-2*e)/plan,(B-2*e)/plan,'none',blue,w,'none',2);
    for(const sign of [-1,1])line(X(-.22*(L/2-e)),Y(sign*(B/2-e-v.phi_h)),X(.22*(L/2-e)),Y(sign*(B/2-e-v.phi_h)),blue,w*.68);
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
  const occupied=[Y(nominal[0][1])];
  // Reserve the right margin for leaders, clear of the section marker.
  function planPointer(key,preferred,X,Y){
    let y=preferred;
    for(let d=0;d<120;d++){
      const free=[preferred-d,preferred+d].find(t=>t>=48&&t<=150&&occupied.every(u=>Math.abs(t-u)>=8));
      if(free!=null){y=free;break}
    }
    occupied.push(y);
    pointer(key,right+8,y,X,Y);
  }
  for(const [key,group] of planPoints){
    if(group[0].axis==='x'){
      const bar=key==='cage'?group[Math.floor(group.length/2)]:group[Math.min(1,group.length-1)];
      planPointer(key,Y(-bar.depth),X(bar.end),Y(-bar.depth));
    }else{
      const bar=group.reduce((a,b)=>a.depth>b.depth?a:b);
      const y=key==='cage'?Y(0)-3:top+(base-top)*.34;
      planPointer(key,y-4,X(bar.depth),Math.max(Y(bar.end),y));
    }
  }
  if(cage?.levels.length){
    const y=base-cage.edge/plan-5;
    planPointer('tie',y+3,right-cage.edge/plan,y);
  }
  if(wall){
    const half=v.b_x/(2*plan),cy=Y(0);
    line(X(0),top-2,X(0),base+2,gray,.18,'6 1 1 1');
    if(half>5&&bars.every(b=>b.axis!=='x'||Math.abs(b.depth)>plan*2.5)){
      line(X(0)-half,cy,X(0)+half,cy,navy,.22);
      for(const x of [X(0)-half,X(0)+half])line(x-1,cy+1,x+1,cy-1);
      const w=Math.min(half*2-2,12);
      rect(X(0)-w/2,cy-1.9,w,3.8,'#e1ebee','none');
      txt(X(0),cy+1,num(v.b_x,2),3,navy,true,'middle',w-.7);
    }
  }
  shape('path',{d:'M141 165v-7m-1 2 1-2 1 2M141 165h7m-2 -1 2 1-2 1',stroke:teal,'stroke-width':.38,fill:'none'});
  txt(141,156.5,'Y',2.7,teal,true,'middle');
  txt(149,166,'X',2.7,teal,true);
  const legend=field?[[gray,'Basnät ÖK']]:[[red,'Bärarmering']];
  if(field&&v.extra_ok!=='nej')legend.push([red,'Extra ÖK']);
  if(cage?.offsets.length)legend.push([green,'Korgbyglar']);
  if(cage?.levels.length)legend.push([blue,'Sammanhållning']);
  legend.forEach(([c,t],i)=>{
    const x=230+(i-legend.length/2)*(field?35:40)+3;
    line(x,163,x+7,163,c,.94);
    txt(x+9,164,t);
  });
  line(13,171,298,171,light);
  function section(side){
    const mid=side?231:83,axis=side?'y':'x',span=side?B:L;
    const top=227-h/(2*cut),base=top+h/cut,stub=Math.min(15,265-base);
    const x=t=>mid+t/cut,y=t=>base-t/cut;
    const left=x(-span/2),right=x(span/2),width=side?m.by:v.b_x;
    const direction=wall?(side?'längs väggen':'tvärs väggen'):(side?'Y-led':'X-led');
    head(mid-69,180,136,side?'04':'03',(side?'Snitt B–B · ':'Snitt A–A · ')+direction,'1:'+cut);
    const behind=!field&&Math.abs(nominal[0][side?0:1])>(side?v.b_x:m.by)/2;
    if(field){
      const step=top+v.t_bot/cut,wing=m.wing/cut;
      shape('path',{d:['M',left-wing,step,'V',top,'H',right+wing,'V',step,'H',right,'V',base,'H',left,'V',step,'Z'].join(' '),
        fill:'#f1f6f7',stroke:navy,'stroke-width':.4});
      for(const g of m.mesh){
        const col=g.extra?red:gray,Y=y(g.y);
        if(g.axis===axis)line(x(-g.end),Y,x(g.end),Y,col,pen(g.phi,cut,.7,.85));
        else for(let j=0;j<g.n;j++)dot(x((j-(g.n-1)/2)*g.step),Y,Math.max(.32,g.phi/2/cut),col);
      }
      const d=left-wing-5;
      dim(d,step,v.t_bot/cut,v.t_bot,4,true);
      dim(d,base,(h-v.t_bot)/cut,h-v.t_bot,4,true);
      dim(d-7,base,h/cut,'h = '+num(h,2)+'¹',7,true);
      txt(mid,top-4,'ÖK bottenplatta',2.7,gray,false,'middle');
    }else{
      rect(left,top,span/cut,h/cut,'#f1f6f7',navy,.4);
      const rise=Math.min(13,top-191);
      rect(x(-width/2),top-rise,width/cut,rise,'#e1ebee',behind?gray:navy,.28,behind?'2 1':'none');
      if(wall&&side){
        if(behind)txt(mid,top-rise/2+1,'Vägg i bakgrunden',2.8,gray,false,'middle',width/cut-2);
      }else dim(x(-width/2),top-rise-3.5,width/cut,width,3.5);
    }
    const piles=field?[0]:side?(m.four?[0,3]:[0]):[0,1];
    for(const i of piles){
      const center=nominal[i][side?1:0],X=x(center);
      const D=steel?m.spacing.dimension:a;
      const start=y(cover-(steel?v.t_pl:0));
      rect(x(center-D/2),start,D/cut,base+stub-start,'#e4eaee',navy);
      if(steel){
        for(const sign of [-1,1]){
          const wall=x(center+sign*(D/2-v.t_p));
          line(wall,start,wall,base+stub,gray,.2);
        }
        rect(x(center-a/2),y(cover),a/cut,v.t_pl/cut,'#8297a4');
      }
      line(X,top-2,X,base+stub+1,gray,.16,'5 1 1 1');
      txt(X,base+stub+4.4,'P'+(i+1),2.7,navy,true,'middle');
    }
    const legs=new Map(),cuts=new Map();
    const cutBars=[];
    for(const bar of bars){
      const key=position(bar);
      const {end,height,depth,r}=bar,Y=y(bar.y),w=weight(bar,cut,true);
      if(axis!==bar.axis){
        const X=x(side?-depth:depth);
        cutBars.push([X,Y,Math.max(.4,r/cut),color(bar)]);
        if(!cuts.has(key)||Math.abs(X-mid-9)<Math.abs(cuts.get(key)[0]-mid-9))cuts.set(key,[X,Y]);
        continue;
      }
      const l=x(-end),R=x(end),t=y(bar.y+height),bend=barBend(end,height,r)/cut;
      if(bend<=0)continue;
      if(!legs.has(key)){
        // Coincident projected legs: point to the cage base, not to the hidden leg.
        const shared=key==='cage'&&legs.has(axis);
        legs.set(key,shared?[R-bend-1,Y]:[R,t+(Y-bend-t)*.34]);
      }
      shape('path',{d:['M',l,t,'V',Y-bend,'Q',l,Y,l+bend,Y,'H',R-bend,'Q',R,Y,R,Y-bend,'V',t].join(' '),
        fill:'none',stroke:color(bar),'stroke-width':w,'stroke-linecap':'round'});
    }
    for(const point of cutBars)dot(...point);
    if(cage)for(const level of cage.levels){
      const l=left+cage.edge/cut,R=right-cage.edge/cut;
      if(side)line(l,y(level),R,y(level),blue,pen(v.phi_h,cut,1,.8));
      else for(const X of [l,R])dot(X,y(level),.61,blue);
    }
    if(cage?.levels.length)legs.set('tie',[right-cage.edge/cut,y(cage.levels[0])]);
    let last=top-8;
    for(const [key,[X,Y]] of [...legs].sort((a,b)=>a[1][1]-b[1][1])){
      last=Math.max(last+8,Y);
      pointer(key,right+7+(field?m.wing/cut:0),last,X,Y);
    }
    let i=0;
    for(const [key,[X,Y]] of cuts){
      let cy=Y-7;
      while(cage?.levels.some(level=>Math.abs(cy-y(level))<4))cy-=4;
      if(cy<top+4)cy=base+5;
      pointer(key,mid-12*i++,cy,X,Y);
    }
    if(!field)dim(left-7,base,h/cut,'h = '+num(h,2)+'¹',6,true);
    chain(left,274,span,cut,false,side&&!m.four,-5);
    dim(left,281,span/cut,span,-7);
    if(behind&&!wall)txt(mid,286,'Pelare i bakgrunden',2.55,gray,false,'middle');
  }
  section(false);section(true);
  txt(157,286,'¹ Fundamenthöjden inkluderar bottenplattans tjocklek.',2.75,gray,false,'middle');
  head(310,34,96,'05','Geometri och material','Mått i mm');
  const dims=(...values)=>values.map(t=>num(t,2)).join(' × ');
  pairs(40.5,[['Fundament L × B × h',dims(L,B,h)]]);
  txt(310,44,'h avser total höjd inklusive bottenplattans tjocklek.',2.65,gray).setAttribute('font-style','italic');
  line(310,45.4,406,45.4,light,.16);
  pairs(48.7,[field?['Bottenplatta / förtjockning',num(v.t_bot)+' / '+num(h-v.t_bot)]:
    [wall?'Väggtjocklek · vägg längs Y':'Pelare',wall?num(v.b_x,2):dims(v.b_x,m.by)],
    ['Betong',v.betong],['Armeringsstål',v.stal],['Täckskikt sidor, TB',num(v.c_sida,2)],
    [steel?'Fritt över tryckplåt':'Fritt över påltopp',num(v.a_p,2)]],4.7);
  rect(310,69.5,96,7,'#edf4f6','none');
  if(field){
    pairs(74,[['Täckskikt ÖK bottenplatta',num(v.c_ok,2)]]);
  }else{
    const kg=reinforcementKg(m,bars);
    line(359,70.5,359,75.5,light,.2);
    txt(312,74,'Betong, brutto',2.85,gray);
    txt(357,74,num(L*B*h/1e9,3)+' m³',3,navy,true,'end',22);
    txt(361,74,'Armering totalt',2.85,gray);
    txt(404,74,Number.isFinite(kg)?'≈ '+num(kg,1)+' kg':'Ej beräknad',3,navy,true,'end',21);
  }
  head(310,81,96,'06',steel?'Pålar och tryckplåtar':'Pålar','mm');
  pairs(88,steel?[['Stålrörspålar',v.n_p+' st '+v.profil],['Ytterdiameter × gods','Ø'+dims(m.spacing.dimension,v.t_p)],
    ['Tryckplåt per påle',dims(a,a,v.t_pl)],['Ingjutning till ÖK plåt',num(cover,2)]]:
    [['Betongpålar',v.n_p+' st '+dims(a,a)],['Ingjutning',num(cover,2)],['Pållängd',num(v.pallangd,2)+' m']],5.6);
  rect(310,109,96,6.6,'#edf4f6','none');
  const coord=t=>(t>0?'+':'')+num(t,3);
  const individual=!field&&v.lika_laster==='nej',uls=m.loads?.uls.piles;
  const columns=individual?[312,348,375,404]:[312,366,404];
  [['Påle','X₀ [mm]','Y₀ [mm]','ULS [kN]'],...nominal.map(([x,y],i)=>['P'+(i+1),coord(x),coord(y),individual?num(uls[i],3):''])].forEach((row,i)=>{
    columns.forEach((x,j)=>txt(x,113.5+i*6.2,row[j],2.88,navy,!i||!j,j?'end':'start',25));
    line(310,115.5+i*6.2,406,115.5+i*6.2,light,.16);
  });
  if(field)txt(310,127,'P1 centrerad i fundamentet.',2.75,gray);
  else txt(310,145,'Teoretiska lägen från centrum · c/c '+num(v.cc,2)+' mm.',2.75,gray);
  head(310,field?137:154,96,'07',field?'Korgarmering':'Armeringsförteckning','mm');
  if(!list.length)txt(310,148,'Ingen korgarmering föreskriven.');
  list.forEach(([,c,t,q,s],i)=>{
    const y=field?147+i*14:list.length>3?162+i*11.5:166+i*14;
    flag(314,y+1.6,i+1,c);
    txt(320,y,t,3.2,navy,true);
    txt(406,y,q,3.2,c,true,'end',41);
    txt(320,y+4.7,s,2.85,gray,false,'start',86);
    line(310,y+7,406,y+7,light,.18);
  });
  if(field){
    head(310,191,96,'08','ÖK bottenplatta','mm');
    const mesh=[['Basnät X och Y','Ø'+num(v.phi_nat)+' c/c '+num(v.s_nat)]];
    for(const g of m.mesh.filter(g=>g.extra))mesh.push(['Förstärkning '+g.axis.toUpperCase(),
      'Ø'+num(g.phi)+' c/c '+num(g.step)]);
    if(mesh.length===1)mesh.push(['Förstärkning','Ej föreskriven']);
    pairs(199,mesh);
    if(v.extra_ok!=='nej')txt(310,218,'Extra stänger centrerade kring P1, utbredning principiell.',2.8,gray);
    txt(310,226,'Principskiss · dimensionering utförs separat i FEM-Design.',2.7,gray);
  }else{
    const dr=Math.max(...m.offsets.map(d=>d.dr));
    head(310,209,96,'08','Dimensioneringsförutsättningar');
    pairs(216,[
      ['Dimensionerande pållast, ULS',individual?'Se tabell 06':num(uls[0],3)+' kN/påle'],
      ['Största beaktade felslagning, Δr',num(dr,3)+' mm']
    ],5.5);
    txt(310,227,dr?'Fundamentet är dimensionerat med hänsyn till redovisad felslagning.':
      'Ingen felslagning beaktad.',2.65,gray,false,'start',96);
  }
  line(305,231,413,231,navy,.37);
  const comment=meta.kommentar_projektering.trim().replace(/\s+/g,' ');
  if(comment){
    const split=comment.length>80?Math.max(60,comment.lastIndexOf(' ',90)):comment.length;
    txt(309,248,'KOMMENTAR',2.4,gray,true);
    txt(309,252,comment.slice(0,split),2.8,navy,false,'start',99);
    txt(309,256,comment.slice(split).trim(),2.8,navy,false,'start',99);
  }
  for(const [x,y,t,s,w] of [[309,236,'PROJEKT',meta.projekt,62],[378,236,'PROJEKTNR',meta.projektnr],
    ...(comment?[]:[[309,249,'RITNING','Plan, snitt och armering',94]]),
    [309,263,'DATUM',meta.datum],[344,263,'BERÄKNINGSANSVARIG',meta.berakningsansvarig,39],[387,263,'FORMAT','A3'],[309,277,'BETECKNING',meta.titel],[344,277,'REVISION',meta.revision],[378,277,'BLAD','01 / 01']]){
    txt(x,y,t,2.55,gray,true);
    txt(x,y+(y===277?8:5.2),s||'–',y===277?4.7:3.35,navy,true,'start',w||27);
  }
  for(const y of [244,258,272])line(305,y,413,y,navy,.23);
  line(374,231,374,244);
  line(340,258,340,290);
  line(374,272,374,290);
  line(383,258,383,272);
}
