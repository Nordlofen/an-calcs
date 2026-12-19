function foundationTitle(m){
  if(m.field)return 'Fältpålefundament';
  return (m.four?'Fyr':'Två')+'pålsfundament med '+(m.values.typ==='vagg'?'vägg':'pelare');
}

function illustration(m,reinforcement){
  const host=document.createElement('div');
  host.style.cssText='position:fixed;left:-2000px;width:1050px;height:'+(reinforcement?875:780)+'px';
  document.body.append(host);
  const scene=scene3d(host,null,null,()=>{});
  try{
    if(m.field||!reinforcement)return scene.illustration(m,reinforcement);
    const nodes={...m.nodes};
    m.nominal.forEach(([x,y],i)=>{
      const key='N'+(m.values.n_p+i+1);
      nodes[key]=[x,y,nodes[key][2]];
    });
    return scene.illustration({...m,nodes},true);
  }finally{
    scene.dispose();
    host.remove();
  }
}

async function renderPdf(result,meta,underlag){
  document.documentElement.lang='sv';
  document.title=meta.titel+' · '+({projektering:'Projekteringsunderlag',berakning:'Beräkningsunderlag',bada:'Underlag'})[underlag];
  const m=result.field?result:reportState(result);
  if(underlag!=='berakning')projectDrawing(m,meta,illustration(m,true));
  if(underlag!=='projektering')calculationReport(m,meta,illustration(m,false));
  await Promise.all([...document.images].map(img=>img.decode()));
  await document.fonts.ready;
  return reportBookmarks();
}

// Only the first sheet of a chapter has a title. Later sections keep that parent.
function reportBookmarks(){
  const entries=[];
  document.querySelectorAll('.drawing, section.report').forEach((sheet,index)=>{
    const page=index+1;
    if(sheet.classList.contains('drawing')){
      entries.push([1,'Projekteringsunderlag · A3',page,0]);
      return;
    }
    const title=sheet.id==='p1'?'Översikt':sheet.querySelector('h1')?.textContent;
    if(title)entries.push([1,title,page,0]);
    const top=sheet.getBoundingClientRect().top;
    for(const heading of sheet.querySelectorAll('h2')){
      const offset=(heading.getBoundingClientRect().top-top)*72/96;
      entries.push([2,heading.firstChild.textContent,page,Math.max(0,offset-8)]);
    }
  });
  return entries;
}

// Vector callouts use the same camera and displaced node positions as the rendered truss.
function trussOverview(m,{image,points,width,height}){
  const n=m.values.n_p;
  const leaders=[],labels=[];
  function callout(id,text,tx,ty,color){
    const [x,y]=points[id],dx=x-tx,dir=Math.sign(dx);
    // Horizontal tangent at the label, turning towards the node near the endpoint.
    leaders.push(`<path d="M${tx} ${ty} C${tx+.5*dx} ${ty} ${x-.22*dx} ${ty} ${x} ${y}"
      fill="none" stroke="#000" stroke-width="2.5" stroke-linecap="round"/>`);
    const w=text===id?67:163;
    labels.push(`<rect x="${tx+(dir>0?-w-4:4)}" y="${ty-21}" width="${w}" height="42" fill="white" fill-opacity=".92"/>
      <text x="${tx-dir*11}" y="${ty+15}" text-anchor="${dir>0?'end':'start'}" fill="${color}">${text}</text>`);
  }
  m.nominal.forEach((_,i)=>{
    const top='N'+(i+1),bottom='N'+(i+1+n);
    const side=i===0||i===3?-1:1, rear=i>=2;
    const [x,y]=points[top],py=points[bottom][1];
    const front=m.four&&!rear;
    const upperOffset=m.wall&&side>0?48:-32;
    const upperY=Math.max(32,y+(front?upperOffset:-86));
    const lowerY=Math.max(42,Math.min(height-35,py+(rear?-76:76)));
    const reach=front?(m.wall?262:155):118;
    callout(top,top,x+side*reach,upperY,'#ac3423');
    callout(bottom,'P'+(i+1)+' · '+bottom,side<0?35:width-35,lowerY,'#155799');
  });
  return `<svg viewBox="-200 0 ${width+400} ${height}" font-family="Arial" font-size="44" font-weight="bold">
    <image width="${width}" height="${height}" href="${image}"/>${leaders.join('')}${labels.join('')}</svg>`;
}

// Schematic of the governing X band, with the actual connected members.
function trussSection(m){
  const n=m.values.n_p;
  const tie=m.members[m.loads.uls.x];
  const ends=[tie.start,tie.end].sort((a,b)=>m.nodes[a][0]-m.nodes[b][0]);
  const top=ends.map(id=>'N'+(+id[1]-n));
  const force=r=>num(Math.abs(r.uls),1)+' kN';
  const member=(a,b)=>m.members.find(r=>[r.start,r.end].includes(a)&&[r.start,r.end].includes(b));
  const [a,b]=ends.map(id=>+id[1]-n-1);
  const upper=member(...top);
  const label=(x,y,t,c='#17344a')=>'<text x="'+x+'" y="'+y+'" fill="'+c+'">'+t+'</text>';
  const red='#b23c2b',blue='#165ca9';
  function pile(i,x,side){
    const r=m.steel?20:34;
    const shaft=m.steel?'M-17 159v33M17 159v33':'';
    const plate=m.steel?'<rect x="-46" y="153" width="92" height="6" fill="#8096a3"/>':'';
    return `<g transform="translate(${x} 0)" stroke="#486273" stroke-width=".85">
      <path d="M${-r} 192V153H${r}V192" fill="#e1eaf0"/>${plate}
      <path d="${shaft}M${-r} 192h${r-6}l4 -3 4 6 4 -3h${r-6}" fill="none"/>
      <path d="M0 188V162m-5 7 5-7 5 7" fill="none" stroke="#143f54" stroke-width="2"/>
    </g>`+label(x+side*96,184,'P'+(i+1)+' · '+num(m.loads.uls.piles[i])+' kN');
  }
  return '<svg class="truss" viewBox="0 0 680 195" font-family="Arial" font-size="13" text-anchor="middle" font-weight="600">'+
    '<path d="M92 37H588V166H92Z" stroke="#7998a8" fill="#eff4f6"/>'+
    '<path d="M164 131h92v22h-92Zm260 0h92v22h-92ZM295 37h90v36h-90Z" fill="#ffdb9a" stroke="#c47015"/>'+
    '<g fill="none" stroke-width="3"><path d="M210 142L320 55H360L470 142" stroke="'+red+'"/>'+
    '<path d="M210 142H470" stroke="'+blue+'"/></g>'+
    '<path d="M340 0v34m-5-7 5 7 5-7" fill="none" stroke="#143f54" stroke-width="2"/>'+
    label(278,54,top[0])+label(404,54,top[1])+label(182,147,ends[0])+label(498,147,ends[1])+
    label(340,132,force(tie),blue)+label(340,91,force(upper),red)+
    label(195,89,force(m.members[a]),red)+label(485,89,force(m.members[b]),red)+
    pile(a,210,-1)+pile(b,470,1)+
    label(427,22,num(m.loads.uls.total*2/n)+' kN')+
    label(629,129,'z = '+num(m.z,2))+'</svg>';
}

// Plan in model coordinates. Keep the arrow endpoints at the two pile centres.
function offsetPlan(m){
  const {length:L,width:B,values:v,nominal,offsets}=m;
  const tol=v.tolerans, max=Math.max(...offsets.map(d=>d.dr));
  const scale=Math.min(366/Math.max(L,v.cc+2*tol),218/Math.max(B,(m.four?v.cc:0)+2*tol));
  const X=x=>204+x*scale,Y=y=>128-y*scale;
  const ink='#143447',old='#755599',current='#00776b',move='#bd4927',limit='#517998';
  const rect=(x,y,w,h)=>`<rect x="${X(x-w/2)}" y="${Y(y+h/2)}" width="${w*scale}" height="${h*scale}"/>`;
  const circle=(x,y,r)=>`<circle cx="${X(x)}" cy="${Y(y)}" r="${r*scale}"/>`;
  const outline=(x,y)=>rect(x,y,m.a,m.a)+(m.steel?circle(x,y,m.spacing.dimension/2):'');
  const label=(x,y,t)=>`<text x="${x}" y="${y}" fill="${ink}">${t}</text>`;
  const key=(y,c,d,t)=>`<path d="M426 ${y}h33" stroke="${c}" stroke-dasharray="${d}" stroke-width="2"/>`+label(470,y+4,t);
  const piles=nominal.map(([x,y],i)=>{
    const {dx,dy,dr}=offsets[i];
    const a=dx*scale,b=-dy*scale,len=dr*scale,head=Math.min(6,len*.72);
    const angle=Math.atan2(b,a)*180/Math.PI;
    const arrow=dr?`<g transform="translate(${X(x)} ${Y(y)}) rotate(${angle})" fill="${move}">
      <path d="M0 0H${len-head}" stroke="${move}" stroke-width="2"/>
      <path d="M${len} 0l-${head} -${head*.6}v${head*1.2}Z"/></g>`:'';
    const dir=y>0?1:-1;
    const py=Y(y)-dir*(Math.max(m.a/2+Math.max(0,dir*dy),tol)*scale+10);
    return `<g fill="none" stroke-width="1.6">
      <g stroke="${current}" fill="#008978" fill-opacity=".08">${outline(x+dx,y+dy)}</g>
      <g stroke="${old}" stroke-dasharray="5 3">${outline(x,y)}</g>
      ${tol?`<g stroke="${limit}" stroke-dasharray="2 2">${circle(x,y,tol)}</g>`:''}</g>
      ${arrow}<g text-anchor="middle" font-weight="bold" stroke="white" stroke-width="3" paint-order="stroke">
      ${label(X(x),py+4,'P'+(i+1)+' · N'+(i+1+v.n_p))}</g>`;
  }).join('');
  return `<svg viewBox="0 0 680 256" style="display:block;width:100%" font-family="Arial" font-size="12">
    <g fill="#f5f9fa" stroke="${ink}">${rect(0,0,L,B)}</g>
    <g fill="#dae6ec" stroke="#90a6b0">${rect(0,0,v.b_x,m.by)}</g>
    ${piles}
    <g font-weight="bold">${label(426,34,m.individual?'Individuell felslagning':'Symmetrisk felslagning')}</g>
    ${key(60,old,'5 3','Teoretiskt läge')}${key(84,current,'none','Läge med felslagning')}
    <path d="M426 108h28" stroke="${move}" stroke-width="2"/><path d="M459 108l-7 -4v8Z" fill="${move}"/>
    ${label(470,112,'Förskjutning (Δx, Δy)')}
    ${tol?key(132,limit,'2 2','Toleransradie '+num(tol,3)+' mm'):''}
    ${label(426,166,'Största Δr: '+num(max,3)+' mm')}
    <path d="M435 192v42h42m-46 -36 4 -6 4 6m32 32 6 4 -6 4" stroke="${ink}" stroke-width="1.5" fill="none"/>
    ${label(445,203,'Y')}${label(485,238,'X')}</svg>`;
}

// A force belongs to a member, but the local equilibrium that governs it belongs to one end.
function reportNodes(m){
  const {members,values:{n_p:n},loads:{uls,sls}}=m;
  const lower=members[uls.diagonal].end;
  const pile=uls.piles[uls.diagonal]===uls.piles[uls.governing-1]?uls.diagonal+1:uls.governing;
  const lowerTitle='Undre nod ('+m.check.nodtyp+') · '+lower+
    (pile===uls.diagonal+1?'':' (diagonal) · N'+(n+pile)+' (påltopp)');
  const tie=(axis,load)=>members[load[axis]][load===uls?'uls_node':'sls_node'];
  const upper=axis=>'N'+(Number(tie(axis,uls).slice(1))-n);
  const upperTitle='Övre nod (CCC) · '+(uls.y!=null&&upper('x')!==upper('y')?
    'X: '+upper('x')+' · Y: '+upper('y'):upper('x'));
  function tieTitle(axis){
    const u=tie(axis,uls),s=tie(axis,sls);
    return 'Dragband '+axis.toUpperCase()+' · '+(u===s?u:'ULS '+u+' · SLS '+s);
  }
  return {lower,pile,lowerTitle,upper,upperTitle,tie,tieTitle};
}

function calculationReport(m,meta,iso){
  const {values:v,loads:{uls,sls},numbers:q,cage}=m;
  const nodes=reportNodes(m),checks=reportChecks(m,nodes);
  const rows=calculationRows(m,nodes),pages=[],refs=new Map();
  const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const dims=(...values)=>values.map(t=>num(t,3)).join(' × ');
  const bands=Object.entries(m.bands||{x:v});
  const memberName=i=>m.members[i].start+'–'+m.members[i].end;
  const bars=b=>b.lager+' × '+b.n+' Ø'+num(b.phi,2)+' c/c '+num(b.s,2)+(b.lager>1?' · fritt '+num(b.s_v,2):'');
  const model=m.wall?'Två parallella fackverk i X, ett per pålrad.':m.four?'Rumsligt fackverk med dragband i X och Y.':'Plant fackverk med ett dragband i X.';
  const desc=foundationTitle(m);
  const block=(title,sub='')=>'<h2>'+esc(title)+'<small>'+esc(sub)+'</small></h2>';
  const note=(title,text,cls='')=>'<div class="note '+cls+'"><strong>'+esc(title)+'</strong> '+esc(text)+'</div>';
  const facts=pairs=>'<div class="facts">'+pairs.map(([label,value])=>'<div><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>').join('')+'</div>';
  const table=(headers,body,cls)=>'<table class="'+cls+'"><thead><tr>'+headers.split('|').map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>';
  const tr=(cells,cls='')=>'<tr class="'+cls+'">'+cells.map(s=>'<td>'+s+'</td>').join('')+'</tr>';
  const link=i=>'<a href="#p'+i+'">s. '+i+'</a>';
  function page(title,sub){
    const sheet=document.createElement('section');
    sheet.id='p'+(pages.length+1);
    sheet.className='report';
    const heading=title?'<h1>'+esc(title)+'</h1><p class="sub">'+esc(sub)+'</p>':'';
    sheet.innerHTML='<header><b>'+esc(meta.titel)+'</b><span>Beräkningsunderlag</span><em>'+esc(meta.projektskede?.toUpperCase()||'')+'</em></header>'+
      '<div class="body">'+heading+'<div class="contents"></div></div>'+
      '<footer><b>'+esc([meta.projektnr,meta.projekt].filter(Boolean).join(' · ')||desc)+'</b><span>'+
      esc([meta.berakningsansvarig&&'Beräkningsansvarig: '+meta.berakningsansvarig,meta.datum,meta.revision&&'Rev. '+meta.revision].filter(Boolean).join(' · '))+
      '</span><a href="#p1">Översikt</a> &nbsp; / &nbsp; <strong></strong></footer>';
    document.body.append(sheet);
    pages.push(sheet);
    return sheet;
  }
  const content=sheet=>sheet.querySelector('.contents');
  const fits=sheet=>sheet.querySelector('.body').getBoundingClientRect().bottom+9<sheet.querySelector('footer').getBoundingClientRect().top;
  function fit(sheet){
    sheet.classList.remove('compact');
    if(fits(sheet))return true;
    sheet.classList.add('compact');
    return fits(sheet);
  }
  function math(expr,vals){
    return mathNode('math',mathExpression(expr,vals)).outerHTML;
  }
  function equation(row){
    const form=math(row.formula),sub=row.substitution!=null?esc(row.substitution):math(row.rhs,row.vals);
    const name=esc(row.name),source=esc(row.source||'');
    return '<tr data-row="'+row.id+'"><td>'+name+'<small>'+source+'</small></td><td>'+form+'</td><td>'+sub+'</td><td>'+esc(row.result)+'</td></tr>';
  }
  // MathML fractions do not wrap like text. Give long expressions their own line.
  function layout(sheet){
    for(const row of sheet.querySelectorAll('tr[data-row]')){
      const [,formula,sub]=row.cells;
      if([formula,sub].some(td=>td.scrollWidth>td.clientWidth+1)){
        formula.colSpan=2;
        formula.innerHTML+='<span class="formula">'+sub.innerHTML+'</span>';
        sub.remove();
      }
      if(formula.scrollWidth>formula.clientWidth+1){
        const wide=document.createElement('tr');
        wide.className='wide';
        row.after(wide);
        row.cells[0].colSpan=3;
        formula.colSpan=4;
        wide.append(formula);
      }
    }
  }
  const equations=items=>table('Storhet / referens|Ekvation|Insatta värden|Resultat',items.map(equation).join(''),'eq');
  // Number logical sections before splitting their tables across sheets.
  let chapterNumber=0;
  function chapter(title,sub,sections,render=equations){
    const number=++chapterNumber;
    let sheet=page(number+' '+title,sub);
    for(const [index,[name,items,before='',after='',legend='']] of sections.entries()){
      const section=number+'.'+(index+1);
      let left=items.slice(),first=true;
      do{
        const part=document.createElement('div');
        content(sheet).append(part);
        let count=left.length;
        function write(){
          part.innerHTML=(first?block(section+' '+name,legend)+before:'<p class="caption">'+section+' · forts.</p>')+
            (count?render(left.slice(0,count)):'')+(count===left.length?after:'');
          layout(part);
        }
        write();
        if(!fit(sheet)){
          if(part.previousElementSibling&&part.getBoundingClientRect().height<820){
            part.remove();
            sheet=page();
            content(sheet).append(part);
            write();
          }
          while(!fit(sheet)&&count>1){count--;write()}
          if(!fit(sheet)){
            part.remove();
            sheet=page();
            content(sheet).append(part);
            write();
            if(!fit(sheet))throw Error('Avsnittet '+name+' ryms inte på A4.');
          }
        }
        for(const row of left.splice(0,count))if(row.id)refs.set(row.id,pages.length);
        first=false;
        if(left.length)sheet=page();
      }while(left.length);
    }
  }
  const overview=page(desc,'Sammanfattning  /  '+model);
  const piles=m.nominal.map(([x,y],i)=>{
    const d=m.offsets[i],node='N'+(v.n_p+i+1),[X,Y]=m.nodes[node];
    return tr(['P'+(i+1)+' · '+node,...[x,y,d.dx,d.dy,d.dr,X,Y,uls.piles[i],sls.piles[i]].map(t=>num(t,3))],d.outside?'fail':'');
  }).join('');
  const geometry=[['L × B × h',dims(m.length,m.width,m.h)],[v.typ==='vagg'?'Vägg längs Y':'Pelare',dims(v.b_x,m.by)],
    ['Pålavstånd c/c',num(v.cc,3)],m.steel?['Stålrör '+v.profil,'Ø'+dims(m.spacing.dimension,v.t_p)]:['Betongpåle',dims(m.a,m.a)],
    m.steel?['Tryckplåt',dims(m.a,m.a,v.t_pl)]:['Pållängd',num(v.pallangd,2)+' m'],['Ingjutning',num(m.cover,2)],
    [m.steel?'Fritt över tryckplåt':'Fritt över påltopp',num(v.a_p,2)],
    ['Nodhöjder t / u',num(v.t)+' / '+num(v.u,2)+(m.auto_u?' (Auto)':'')]];
  const materials=[['Betong / armering',v.betong+' / '+v.stal],['γC / γS / αcc',[q.gamma_c,q.gamma_s,q.alpha_cc].map(x=>num(x,3)).join(' / ')],
    ...bands.map(([axis,b])=>['Per band '+axis.toUpperCase(),bars(b)]),
    ['Korg / sammanhållning',(cage?.offsets.length?cage.offsets.length+' Ø'+v.phi_k:'–')+' / '+(cage?.levels.length?2*cage.levels.length+' Ø'+v.phi_h:'–')],
    ['TB / ballast',num(v.c_sida,2)+' / '+num(v.d_g,2)],['Sprickbreddsgräns',num(v.w_max,6)]];
  const comment=meta.kommentar_berakning.trim();
  const inputs=(comment?note('Kommentar.',comment):'')+'<div class="cols"><div>'+facts(geometry)+'</div><div>'+facts(materials)+'</div></div>';
  const shifted=m.offsets.some(d=>d.dr>0);
  const loadNote=Math.abs(uls.difference)>1e-9?
    '<p>Pålreaktionerna kan även innefatta laster från anslutande bottenplatta och behöver därför inte summera till den dimensionerande '+
    (v.typ==='vagg'?'vägglasten':'pelarlasten')+'.</p>':'';
  const positions=(shifted?offsetPlan(m):'')+
    '<p>X₀, Y₀ teoretiska · X, Y med felslagning · Δr radiell förskjutning</p>'+
    table('Påle|X₀|Y₀|Δx|Δy|Δr|X|Y|ULS|SLS',piles+tr([v.typ==='vagg'?'Vägg':'Pelare','','','','','','','',num(uls.total,3),'–']),'loads')+
    loadNote+
    '<p>Origo i fundamentets centrum.'+(v.tolerans?' Tolerans: Δr ≤ '+num(v.tolerans,2)+' mm.':'')+
    (m.offsets.some(d=>d.outside)?' Pålläge utanför tolerans.':'')+
    (m.wall?' Halva vägglasten per pålrad. Lastöverföring längs väggen och tvärarmering i Y kontrolleras inte.':'')+'</p>';
  const group=name=>rows.filter(r=>r.group.startsWith(name));
  chapter('Indata och laster','Längder i mm och krafter i kN om inget annat anges.',[
    ['Geometri, material och armering',[],inputs],
    [shifted?'Felslagning i plan och pålreaktioner':'Pålreaktioner och anliggningslast',[],positions],
    ['Pålavstånd',group('Pålavstånd')],
    ['Materialvärden',group('Materialegenskaper')]
  ]);
  const transverse=m.transverse?'<p>'+esc(m.transverse)+'</p>'+Object.entries(m.loads).map(([key,l])=>
    '<p><b>'+key.toUpperCase()+'</b> · Tvärkraft per påle: '+l.transverse.map(t=>num(t,3)).join(' / ')+' kN.</p>'
  ).join(''):'';
  const forceNote=transverse+note('Lokal nodjämvikt.',
    'Dragband och diagonala trycksträvor dimensioneras utifrån lokal jämvikt vid respektive pålnod. '+
    'För varje dragband är det största erforderliga kraftbeloppet vid dess ändnoder dimensionerande. '+
    'Övre horisontella trycksträvor antas ha samma kraftbelopp som motsvarande dragband.');
  // SLS uses the governing tie in each direction, not the compression members.
  const governingULS=new Set([uls.diagonal]),governingSLS=new Set();
  for(const [axis] of bands){
    governingULS.add(uls[axis]).add(uls['upper_'+axis]);
    governingSLS.add(sls[axis]);
  }
  const members=m.members.map((r,i)=>{
    const type=r.uls_ends?'Dragband':r.angle?'Diagonal trycksträva':'Horisontell trycksträva';
    const force=(value,indices)=>indices.has(i)?'<mark>'+num(value,2)+'</mark>':num(value,2);
    return tr([memberName(i),type,num(r.length,2),force(r.uls,governingULS),force(r.sls,governingSLS)]);
  }).join('');
  const forces=table('Stav|Typ|Längd [mm]|ULS [kN]|SLS [kN]',members,'members compact');
  const {minimum,maximum}=m.angle_check;
  const angleRule=minimum+'° ≤ α ≤ '+maximum+'°';
  const angles=[...m.angles].sort((a,b)=>a.joint[1]-b.joint[1]||(a.axis||'x').localeCompare(b.axis||'x'));
  const within=angles.filter(p=>p.ok).length;
  const allWithin=within===angles.length;
  const angleCount=within+' av '+angles.length+' inom intervallet';
  const angleTable=table('Påle · nod|Trycksträva|Dragband|Riktning|Vinkel|Värde|Status',angles.map(p=>{
    const [i,j,k]=p.joint;
    return tr(['P'+(Number(j)-v.n_p)+' · N'+j,'N'+i+'–N'+j,'N'+j+'–N'+k,(p.axis||'x').toUpperCase(),
      math('α_'+p.joint),p.angleLabel,p.ok?'Inom intervallet':p.alpha<minimum?'Under '+minimum+'°':'Över '+maximum+'°'],
      p.ok?'':'fail');
  }).join(''),'angles compact');
  chapter('Fackverksmodell och krafter',model+' θ avser horisontalplanet, α avser dragbandet.',[
    ['Fackverksgeometri',group('Fackverksgeometri'),'',
      (m.four&&!m.wall)?'':trussSection(m)+'<p>Principfigur · Kraftbelopp i ULS, ej skalenlig.'+(m.four?' Halva vägglasten visas.':'')+'</p>'],
    ['Vinkelkontroll mellan trycksträva och dragband',[],
      '<p>Rekommenderat intervall: '+angleRule+' · <b>'+angleCount+'</b></p>'+angleTable],
    ['Krafter per stav',group('Fackverkskrafter'),'',forceNote],
    ['Dimensionerande stavkrafter · drag positivt',[],forces,'','Dimensionerande värde']
  ]);
  const detail=document.createElement('div');
  detail.className='nodes';
  const info=document.createElement('div'),plan=document.createElement('figure');
  nodeDetail(plan,m,Number(nodes.lower.slice(1)),true,'x',(parent,tag,cls,t)=>{
    const el=document.createElement(tag);el.textContent=t;info.append(el);return el;
  },{pdf:true});
  info.insertAdjacentHTML('beforeend','<p class="caption">3D-vy ej skalenlig.</p>');
  const caption=document.createElement('figcaption');
  caption.textContent='Projektion av pålnod '+nodes.lower+' · '+areaNames[m.area_model||'rektangel'];
  plan.append(caption);
  const view=document.createElement('figure');
  view.innerHTML='<img src="'+iso.nodeImage+'" alt="Fackverk med markerad diagonal">';
  view.append(caption.cloneNode(true));
  detail.append(plan,info,view);
  const nodals=group('Undre nod'),upper=group('Övre nod');
  chapter('Tryck i nodzonerna','Lokala kontroller med antagna tryckytor. Hela nodens spänningstillstånd verifieras inte.',[
    [nodals[0].group,nodals,detail.outerHTML,m.node_warning?note('Nodzon.',m.node_warning,'review'):''],
    [upper[0].group,upper]
  ]);
  for(const [axis,b] of bands){
    const tag=m.four?' · '+axis.toUpperCase():'';
    const layers=group(m.four?'Dragband '+axis.toUpperCase()+' ·':'Armeringsavstånd');
    const steel=group('Dragbandsarmering (ULS)'+tag);
    const crack=group('Sprickbredd (SLS)'+tag);
    const alert=b.error?note('Ej beräknad.',b.error,'review'):'';
    chapter('Dragband och sprickbredd'+tag,'Per dragband: '+bars(b)+' mm.',[
      [nodes.tieTitle(axis),layers],
      ['Bärarmering · ULS · '+nodes.tie(axis,uls),steel],
      ['Sprucket böjsnitt · SLS · '+nodes.tie(axis,sls),crack,'',alert]
    ]);
  }
  // The widget shows governing angles per direction. The PDF links one overall result to every joint.
  refs.set('angles',pages.findIndex(sheet=>sheet.querySelector('table.angles'))+1);
  const angleCheck={ref:'angles',name:'Vinkel mot dragband',comparison:angleRule,
    status:angleCount,ok:allWithin};
  const overviewChecks=checks.filter(c=>c.unit!=='°').concat(angleCheck);
  const main=overviewChecks.filter(c=>c.eta!=null||c.ok===null||c===angleCheck);
  const other=overviewChecks.filter(c=>!main.includes(c));
  const worst=main.filter(c=>c.ok!==null&&Number.isFinite(c.eta)).sort((a,b)=>b.eta-a.eta)[0];
  const status=c=>c.ok===false?'fail':c.ok===null?'review':c===worst?'peak':'';
  const label=c=>c.name+(c.group?.startsWith('Dragband')?' · '+c.group.slice(0,10):'');
  function checksTable(items){
    return table('Kontroll|Jämförelse|Utnyttjande|Status|Sida',items.map(c=>{
      const bar=c.eta!=null?'<i><s style="width:'+Math.min(100,c.eta*100)+'%"></s></i>':'';
      return tr([esc(label(c)),esc(c.comparison),bar+esc(c.percent||'–'),esc(c.status),link(refs.get(c.ref))],status(c));
    }).join(''),'checks');
  }
  const headline=worst?'<h3>HÖGST UTNYTTJANDE</h3><div class="big '+(worst.ok?'':'exceeded')+'">'+esc(worst.percent)+'</div><b>'+esc(label(worst))+
    '</b><p class="math">'+esc(worst.comparison)+'</p><a href="#p'+refs.get(worst.ref)+'">Se beräkning på sidan '+refs.get(worst.ref)+' →</a>':
    '<h3>OFULLSTÄNDIG KONTROLL</h3><p>Se enskilda kontroller nedan.</p>';
  const hero='<div class="hero"><div>'+headline+'</div><figure>'+trussOverview(m,iso)+'<figcaption><u></u>Trycksträva <u class="blue"></u>Dragband</figcaption></figure></div>';
  const lead=hero+block('Kontroller','Styrande fall per kontrolltyp')+checksTable(main);
  const summary=content(overview);
  const extra=block('Mått och avstånd','Pålavstånd och vinkelintervall är rekommendationer')+checksTable(other);
  summary.innerHTML=lead+extra;
  if(!fit(overview)){
    const sheet=page('Mått och avstånd','Pålavståndet är en rekommendation.');
    content(sheet).innerHTML=checksTable(other);
    summary.innerHTML=lead+'<p>Mått och avstånd: '+link(pages.length)+'</p>';
  }
  if(meta.nomenklatur){
    const groups=Array.from(nomenclature(m,rows,true),([name,items])=>[name,items,name==='Noder och vinklar'?indexSketch(m):'']);
    const register=items=>table('Beteckning|Beskrivning|Värde|Enhet',
      items.map(r=>tr([math(r.symbol),esc(r.name),esc(r.value),esc(r.unit)])).join(''),'register');
    chapter('Bilaga · Nomenklatur','Beteckningar och värden för '+meta.titel,groups,register);
  }
  for(const [index,sheet] of pages.entries()){
    sheet.querySelector('footer strong').textContent=(index+1)+' av '+pages.length;
    if(!fit(sheet))throw Error('Sida '+(index+1)+' ryms inte på A4.');
  }
}
