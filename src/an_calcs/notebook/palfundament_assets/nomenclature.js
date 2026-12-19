// The interactive register and the A4 appendix share symbols and rounded results.
function nomenclature(m,rows,pdf=false){
  const {values:v,numbers:q,cage}=m;
  const groups=new Map(),seen=new Set();
  function put(group,symbol,name,value,unit='',key=''){
    if(value==null||seen.has(symbol))return;
    if(!groups.has(group))groups.set(group,[]);
    seen.add(symbol);
    groups.get(group).push({symbol,name,value:typeof value==='number'?num(value,4):value,unit,key});
  }
  const geo='Fundament och pålar',angles='Noder och vinklar',loads='Laster och fackverkskrafter';
  const mat='Materialegenskaper',bars='Armering';
  const dimension=(s,name,value,key=s)=>put(geo,s,name,value,'mm','dim:'+key);
  dimension('L','Fundamentlängd',m.length);
  dimension('B','Fundamentbredd',m.width);
  dimension('h','Fundamenthöjd',m.h);
  dimension('e_x','Kantavstånd till gavel',v.kant_x,'kant_x');
  dimension('e_y','Kantavstånd till långsida',v.kant_y,'kant_y');
  dimension('b_x',v.typ==='vagg'?'Väggtjocklek':'Pelarmått i X',v.b_x);
  dimension('b_y',v.typ==='vagg'?'Vägglängd över fundament':'Pelarmått i Y',m.by);
  put(geo,'n_p','Antal pålar',v.n_p,'st');
  dimension('a_0',m.steel?'Tryckplåtens sida':'Pålsida',m.a);
  if(m.steel){
    dimension('D_min','Nedre diametergräns för interpolering',m.spacing.start);
    dimension('D_max','Övre diametergräns för interpolering',m.spacing.end);
    dimension('t_p','Rörets godstjocklek',v.t_p);
    dimension('t_pl','Tryckplåtens tjocklek',v.t_pl);
  }else put(geo,'L_p','Pållängd',v.pallangd,'m');
  dimension('h_ing',m.steel?'Ingjutning till överkant tryckplåt':'Ingjutning till påltopp',m.cover);
  dimension('a_p',m.steel?'Fritt över tryckplåt':'Fritt över påltopp',v.a_p);
  dimension('s_p',m.four?'Projekterat c/c för pålar och armeringsremsor':'Projekterat pålavstånd c/c',v.cc,'cc');
  if(m.individual){
    if(v.tolerans)dimension('r','Tolerans för radiell förskjutning',v.tolerans);
    m.offsets.forEach((d,i)=>{
      for(const axis of ['x','y','r'])put(geo,'Δ'+axis+'_'+(i+1),
        'Förskjutning P'+(i+1)+(axis==='r'?' radiellt':' i '+axis.toUpperCase()),d['d'+axis],'mm','P'+(i+1));
    });
  }else dimension(m.four?'Δ':'Δx','Symmetrisk felslagning utåt per riktning',v.delta,'delta');
  if(v.h==null){
    dimension('Δh','Avrundningssteg för höjd',v.steg);
    put(angles,'α_target','Målvinkel mot dragband',v.alpha_target,'°');
  }
  put(angles,'t','Övre nodhöjd',v.t,'mm','dim:t');
  put(angles,'u','Undre nodhöjd',v.u,'mm','dim:u');
  for(const p of m.angles){
    const [i,j,k]=p.joint;
    const strut=pdf?'Sträva vid N'+j:'Sträva N'+i+'–N'+j;
    const angle=pdf?'Sträva mot dragband '+(p.axis||'x').toUpperCase()+' vid N'+j:strut+' mot dragband N'+j+'–N'+k+' vid N'+j;
    put(angles,'θ_'+p.strut,strut+' mot horisontalplanet',p.slopeLabel.slice(0,-1),'°','M'+(i-1));
    put(angles,'α_'+p.joint,angle,
      p.angleLabel.slice(0,-1),'°',m.four?'joint:'+p.joint:'M'+(i-1));
  }
  for(const [key,index] of [['uls','Ed'],['sls','SLS']]){
    const piles=m.loads[key].piles;
    const label='Pålreaktion ('+key.toUpperCase()+')';
    if(v.lika_laster==='ja')put(loads,'R_'+index,label+' per påle',piles[0],'kN');
    else piles.forEach((force,i)=>put(loads,'R_'+index+','+(i+1),label+' P'+(i+1),force,'kN','P'+(i+1)));
  }
  if(!m.four)put(angles,'k_i','Nodfaktor CCT',q?.k_i);
  put(mat,'f_yk','Armeringens karakteristiska sträckgräns',q?.f_yk,'MPa');
  put(mat,'γ_C','Partialkoefficient för betong',q?.gamma_c);
  put(mat,'γ_S','Partialkoefficient för armering',q?.gamma_s);
  put(mat,'α_cc','Koefficient för betongens tryckhållfasthet',q?.alpha_cc);
  put(mat,'d_g','Största ballaststorlek',v.d_g,'mm');
  put(bars,'TB','Föreskrivet täckskikt på sidorna',v.c_sida,'mm');
  if(cage?.offsets.length){
    put(bars,'ϕ_k','Diameter för korgbyglar',v.phi_k,'mm');
    put(bars,'s_k','Största c/c för korgbyglar',v.s_k,'mm');
  }
  if(cage?.levels.length){
    put(bars,'ϕ_h','Diameter för sammanhållningsarmering',v.phi_h,'mm');
    put(bars,'n_k','Antal nivåer för sammanhållning',v.n_k,'st');
  }
  const indexed=(symbol,axis)=>axis?symbol+(symbol.includes('_')?',':'_')+axis:symbol;
  for(const [axis,b] of Object.entries(m.bands||{x:v})){
    const band=(s,name,value,unit='mm')=>put(bars,indexed(s,m.four?axis:''),name,value,unit);
    band('ϕ','Stångdiameter',b.phi);
    band('n','Stänger per lager och band',b.n,'st');
    band('m','Lager per band',b.lager,'st');
    band('s','Centrumavstånd mellan stänger',b.s);
    if(b.lager>1)band('s_v','Fritt avstånd mellan lager',b.s_v);
  }
  const crack='Sprickbredd (SLS)';
  put(bars,'c','Från underkant till bärarmering',m.bands?.[v.underst].c??m.check.c,'mm');
  put(crack,'w_max','Tillåten sprickbredd',v.w_max,'mm');
  const constants=m.bands?.x||q;
  put(mat,'E_s','Armeringens elasticitetsmodul',constants?.E_s,'MPa');
  for(const [s,name] of [['k_t','Lastvaraktighet'],['k_1','Vidhäftning'],['k_2','Töjningsfördelning'],['k_4','Sprickavstånd']])
    put(crack,s,'Faktor för '+name.toLowerCase(),constants?.[s]);
  const keys=new Map(reportChecks(m).map(c=>[c.ref,c.key]));
  for(const r of rows){
    if(m.individual&&m.four&&!m.wall&&r.group==='Fackverkskrafter'){
      for(const [key,val] of Object.entries(r.vals)){
        if(/^γ_\d+$/.test(key))put(angles,key,'Vinkel mellan dragband vid N'+key.slice(2),val,'°');
      }
    }
    const band=m.four&&/^(Dragband|Sprickbredd)/.test(r.group);
    if(['k_1','k_t'].includes(r.symbol)&&seen.has(r.symbol))continue;
    const base=band&&r.symbol==='b'?'b_s':r.symbol;
    const symbol=band&&!/^(center|depth)_/.test(r.id)?indexed(base,r.id.slice(-1)):base;
    const group=({'Pålavstånd':geo,'Fackverkskrafter':loads,'Armeringsavstånd':bars})[r.group]||r.group;
    const unit=r.id.startsWith('rho_eff')?'%':r.unit;
    const value=unit&&r.result.endsWith(' '+unit)?r.result.slice(0,-unit.length-1):r.result;
    put(group,symbol,r.id==='A_2'?'Diagonalens tryckarea':r.name,value,unit,keys.get(r.id));
  }
  return groups;
}

function indexSketch(m){
  const j=m.four?5:3,k=j+1;
  return '<svg class="sketch" viewBox="0 0 480 88" role="img" aria-label="Index för sträva och dragband" font-family="Arial" font-size="14" fill="#143447">'+
    '<path d="M25 67L91 15" stroke="#b53b29" stroke-width="3"/><path d="M25 67H152" stroke="#195ca4" stroke-width="3"/>'+
    '<text x="99" y="19">N1</text><text x="5" y="83">N'+j+'</text><text x="141" y="83">N'+k+'</text>'+
    '<text x="184" y="23">θ<tspan dy="4" font-size="11">1'+j+'</tspan><tspan x="228" dy="-4">Sträva mot horisontalplanet</tspan></text>'+
    '<text x="184" y="49">α<tspan dy="4" font-size="11">1'+j+k+'</tspan><tspan x="228" dy="-4">Sträva mot dragband vid N'+j+'</tspan></text>'+
    '<text x="184" y="76" font-size="12" fill="#476171">Principfigur i projektion, ej skalenlig</text></svg>';
}

function showNomenclature(output,state,report,{add,linked,notation}){
  const box=add(output,'div','glossary');
  const search=add(box,'input');
  search.type='search';
  search.placeholder='Sök beteckning eller beskrivning';
  search.setAttribute('aria-label',search.placeholder);
  box.insertAdjacentHTML('beforeend',indexSketch(state));
  const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[_ ,]/g,'').replaceAll('ϕ','φ').replaceAll('alpha','α').replaceAll('theta','θ');
  const parts=[];
  for(const [name,items] of nomenclature(state,report)){
    const section=add(box,'details');
    section.open=!parts.length;
    add(section,'summary','',name).prepend(PF.createElement(PF.ChevronDown));
    const table=add(section,'table'),head=add(add(table,'thead'),'tr');
    for(const label of ['Beteckning','Beskrivning','Värde','Enhet'])add(head,'th','',label);
    const body=add(table,'tbody');
    const entries=items.map(({symbol,name,value,unit,key})=>{
      const row=add(body,'tr');
      notation(add(row,'td'),symbol);
      for(const t of [name,value,unit])add(row,'td','',t);
      if(key){row.dataset.key=key;linked(row,key)}
      return {row,term:normalize(symbol+' '+name)};
    });
    parts.push({section,entries});
  }
  const empty=add(box,'p','','Inga träffar.');
  empty.hidden=true;
  let filtering=false;
  search.oninput=()=>{
    const query=normalize(search.value);
    for(const part of parts){
      const {section,entries}=part;
      if(!filtering)part.open=section.open;
      for(const e of entries)e.row.hidden=!e.term.includes(query);
      section.hidden=entries.every(e=>e.row.hidden);
      section.open=query?!section.hidden:part.open;
    }
    filtering=!!query;
    empty.hidden=parts.some(p=>!p.section.hidden);
  };
}
