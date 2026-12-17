function num(value, decimals=1){
  return value.toLocaleString('sv-SE',{maximumFractionDigits:decimals});
}

function notation(node,expr){
  node.classList.add('math');
  for(const part of expr.split(/(_[\p{L}\d,]+)/u)){
    if(!part.startsWith('_')) node.append(part);
    else{
      const sub=document.createElement('sub');
      sub.textContent=part.slice(1);
      node.append(sub);
    }
  }
}

// Substitute display values only. Results and comparisons come from the Python model.
function calculationRows(state){
  const {values:v,spacing:p,numbers:q,check}=state;
  const groups=[], vals={...v,...q,'ϕ':v.phi,m:v.lager,'Δx':v.delta,'α_target':v.alpha_target,
    a_0:state.a,B:state.width,L:state.length,h:state.h,d:state.d,z:state.z,b_y:state.by,
    'α':state.angle,'s_p':v.cc,'s_f':state.actual_cc,'Δh':v.steg,c:v.h_ing,
    'R_SLS':v.R_SLS,'C_Ed':check.C_Ed,'T_Ed':check.T_Ed,'T_SLS':check.T_SLS};
  let group;
  function row(id,symbol,rhs,value,unit,source,substitution){
    const format=x=>num(x,Math.abs(x)<.1?9:4);
    const numbers=substitution??rhs.replace(/[\p{L}]+(?:_[\p{L}\d,]+)?/gu,
      key=>typeof vals[key]==='number'?format(vals[key]):key);
    groups.push({group,id,formula:symbol+' = '+rhs,numbers,
      result:format(value)+(unit?' '+unit:''),source});
    vals[symbol]=value;
  }
  group='Pålavstånd';
  if(state.steel){
    vals.D=p.dimension;vals.D_min=p.start;vals.D_max=p.end;
    row('D','D',v.profil,p.dimension,'mm','Ruukki, tabell 2.13');
    row('cc_min','s_min','300 + 500 · (D − D_min) / (D_max − D_min)',p.minimum,'mm',p.source);
  }else{
    row('factor','k_p','tabellvärde',p.factor,'',p.source,num(v.pallangd)+' m, '+({spets:'spetsburen',friktion:'friktion',kohesion:'kohesion'})[v.verkningssatt]);
    row('cc_min','s_min','k_p · a_0',p.minimum,'mm','Modellval: pålsidan');
  }
  row('cc','s_p','c/c',v.cc,'mm','Projekterat avstånd',num(v.cc,4));
  group='Fackverksgeometri';
  if(v.L==null) row('L','L','s_p + a_0 + 2 · e_x',state.length,'mm','Före felslagning',num(v.cc)+' + '+num(state.a)+' + 2 · '+num(v.kant_x));
  else row('ex','e_x','(L − s_p − a_0) / 2',v.kant_x,'mm','Vald längd, före felslagning');
  if(v.B==null) row('B','B','a_0 + 2 · e_y',state.width,'mm','Fundamentbredd',num(state.a)+' + 2 · '+num(v.kant_y));
  else row('ey','e_y','(B − a_0) / 2',v.kant_y,'mm','Vald bredd');
  row('ac','a_c','t / 2',v.t/2,'mm','Övre nodcentrum');
  row('at','a_t','u / 2',v.u/2,'mm','Halva undre nodhöjden');
  row('bottom','y_s','c + (m · ϕ + (m − 1) · s_v) / 2',state.bottom,'mm','Stålcentrum från underkant');
  if(v.h==null){
    row('h0','h_0','(s_p / 2 − b_x / 4) · tan(α_target°) + y_s + a_c',state.h0,'mm','Före avrundning');
    row('h','h',v.steg?'⌈h_0 / Δh⌉ · Δh':'h_0',state.h,'mm','Vald höjd');
  }
  row('d','d','h − y_s',state.d,'mm','Effektiv höjd');
  row('z','z','d − a_c',state.z,'mm','Fackverkshöjd');
  row('sf','s_f','s_p + 2 · Δx',state.actual_cc,'mm','Efter felslagning');
  row('angle','α','atan(z / (s_f / 2 − b_x / 4))',state.angle,'°',
    'Sträva mot dragband vid N3 och N4. Rekommenderat: '+state.angle_range);
  group='Fackverkskrafter';
  row('N','N_Ed','2 · R_Ed',check.N_Ed,'kN','Vertikal jämvikt');
  row('C','C_Ed','R_Ed / sin(α°)',check.C_Ed,'kN','Diagonal, belopp');
  row('T','T_Ed','R_Ed / tan(α°)',check.T_Ed,'kN','Dragband');
  row('Ch','C_h','T_Ed',check.C_h,'kN','Övre sträva, belopp');
  row('Ts','T_SLS','R_SLS / tan(α°)',check.T_SLS,'kN','Dragband i bruk');
  group='Armeringsavstånd';
  row('free','a_min','max(ϕ; d_g + 5; 20)',state.free,'mm','EC2 8.2(2)');
  row('a_h','a_h','s − ϕ',v.s-v.phi,'mm','EC2 8.2(2)');
  if(v.lager>1) row('a_v','a_v','s_v',v.s_v,'mm','EC2 8.2(2)');
  row('c_sida','TB_sida','(B − (n − 1) · s − ϕ) / 2',state.side_cover,'mm','Täckskikt sidor · TB = '+num(v.c_sida)+' mm');
  if(!q) return groups;
  function calc(key,symbol,rhs,unit,source,sub){row(key,symbol,rhs,q[key],unit,source,sub)}
  group='Materialegenskaper';
  calc('f_ck','f_ck',v.betong,'MPa','EC2 tabell 3.1',v.betong);
  calc('f_ctm','f_ctm',q.f_ck<=50?'0,3 · f_ck^(2/3)':'2,12 · ln(1 + (f_ck + 8) / 10)','MPa','EC2 tabell 3.1');
  calc('E_cm','E_cm','22 000 · ((f_ck + 8) / 10)^(0,3)','MPa','EC2 tabell 3.1');
  calc('f_cd','f_cd','α_cc · f_ck / γ_C','MPa','EC2 3.1.6',num(q.alpha_cc)+' · '+num(q.f_ck)+' / '+num(q.gamma_c));
  calc('f_yd','f_yd','f_yk / γ_S','MPa','EC2 3.2.7',num(q.f_yk)+' / '+num(q.gamma_s,2));
  calc('nu_prim','ν′','1 − f_ck / 250','','EC2 (6.57N)');
  group='Undre nod (CCT)';
  calc('a_2','a_2','a_0 · sin(α°) + u · cos(α°)','mm','EC2 figur 6.27');
  calc('A_2','A_2','a_0 · a_2','mm²','Diagonal vid nod');
  calc('k_0','k_0','vinkelfaktor','','EC2 6.5.4(5)',num(state.angle,4)+(q.k_0>1?'° ≥ 55°':'° < 55°'));
  calc('sigma_Rd','σ_Rd,nod','k_0 · k_i · ν′ · f_cd','MPa','EC2 6.5.4(4–5)',
    [q.k_0,q.k_i,q.nu_prim,q.f_cd].map(x=>num(x,4)).join(' · '));
  calc('sigma_1','σ_Ed,1','1 000 · R_Ed / a_0²','MPa','EC2 6.5.4, CCT');
  calc('sigma_2','σ_Ed,2','1 000 · C_Ed / A_2','MPa','EC2 6.5.4, CCT');
  group='Övre nod (CCC)';
  calc('A_0','A_0','b_x · b_y','mm²',v.typ==='vagg'?'Vägg: bᵧ = B':'Pelare');
  calc('A_h','A_h','b_y · t','mm²','Horisontell tryckyta');
  calc('sigma_Rd_CCC','σ_Rd,CCC','ν′ · f_cd','MPa','EC2 (6.60)',num(q.nu_prim,4)+' · '+num(q.f_cd,4));
  calc('sigma_h','σ_Ed,h','1 000 · C_h / A_h','MPa','EC2 6.5.4, CCC');
  calc('sigma_0','σ_Ed,0','1 000 · N_Ed / A_0','MPa','EC2 6.5.4, CCC');
  group='Dragbandsarmering (ULS)';
  calc('A_phi','A_ϕ','π · ϕ² / 4','mm²','En stång');
  calc('A_s','A_s','n · m · A_ϕ','mm²','Vald armering');
  calc('A_s_req','A_s,ULS','1 000 · T_Ed / f_yd','mm²','EC2 6.5.3');
  calc('n_ULS','n_ULS','⌈A_s,ULS / A_ϕ⌉','st','Erforderligt antal');
  row('phi_min','ϕ_min','8',8,'mm','EC2 9.8.1(3)');
  group='Sprickbredd (SLS)';
  calc('b_verksam','b','min(n · s; B)','mm','Antagen remsbredd');
  calc('alpha_e','α_e','E_s / E_cm','','Utan krypning');
  calc('x','x','2 · d / (1 + √(1 + 2 · b · d / (α_e · A_s)))','mm','Sprucket böjsnitt');
  calc('h_c_eff','h_c,eff','min(2,5 · (h − d); (h − x) / 3; h / 2)','mm','EC2 7.3.2(3)');
  calc('A_c_eff','A_c,eff','b · h_c,eff','mm²','EC2 (7.10)');
  calc('rho_eff','ρ_p,eff','A_s / A_c,eff','','EC2 (7.10)');
  calc('sigma_s','σ_s','1 000 · T_SLS / A_s','MPa','Sprucket snitt');
  calc('delta_eps','Δε','max(σ_s − k_t · f_ctm · (1 / ρ_p,eff + α_e); 0,6 · σ_s) / E_s','','EC2 (7.9)');
  calc('s_grans','s_lim','5 · (c + ϕ / 2)','mm','EC2 7.3.4(3)');
  if(q.k_3!=null){
    calc('k_3','k_3','7 · ϕ / c','','EKS 12 avd. D, 22 §');
    calc('s_r_max','s_r,max','k_3 · c + k_1 · k_2 · k_4 · ϕ / ρ_p,eff','mm','EC2 (7.11)');
  }else calc('s_r_max','s_r,max','1,3 · (h − x)','mm','EC2 (7.14)');
  calc('w_k','w_k','s_r,max · Δε','mm','EC2 (7.8)');
  return groups;
}

function mount(el, initial, model){
  const root=document.createElement('div');
  root.className='apf';
  el.replaceChildren(root);
  function add(parent,tag,cls='',text=''){
    const node=document.createElement(tag);
    if(cls) node.className=cls;
    node.textContent=text;
    parent.append(node);
    return node;
  }
  function button(parent,text,action,icon,small=false){
    const btn=add(parent,'button',small?'icon':'',small?'':text);
    btn.type='button';btn.title=text;btn.setAttribute('aria-label',text);
    if(icon) btn.prepend(PF.createElement(icon));
    btn.onclick=action;
    return btn;
  }
  const header=add(root,'header');
  const brand=add(header,'strong','','Pålfundament');
  brand.prepend(PF.createElement(PF.Triangle));
  const title=add(header,'input','title');
  title.value=initial.titel;
  title.maxLength=50;title.readOnly=!model;
  title.setAttribute('aria-label','Projektnamn');
  title.onchange=()=>{
    title.value=title.value.trim()||'PF01';
    model.set('titel',title.value);model.save_changes();
  };
  function download(content,type,ext){
    const url=URL.createObjectURL(new Blob([content],{type}));
    const a=add(root,'a');
    a.download=title.value+ext;a.href=url;a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  const actions=add(header,'div','tools');
  const upload=add(actions,'input');
  upload.hidden=true;upload.type='file';upload.accept='.json';
  let save,exporter,jsonExport,projects,timer;
  if(model) {
    button(actions,'Öppna',()=>projects.open(false),PF.FolderOpen);
    save=button(actions,'Spara projekt',()=>projects.open(true),PF.Save);
    jsonExport=button(actions,'Exportera JSON',()=>download(JSON.stringify({
      format:'palfundament-1',titel:title.value,inputs:model.get('inputs')
    },null,2),'application/json','.json'),PF.FileDown);
    exporter=button(actions,'Exportera HTML',()=>model.send({action:'html'}),PF.Download);
    projects=projectMenu({root,model,add,button,title,upload,receive});
  } else button(actions,'Exportera JSON',()=>download(JSON.stringify({
    format:initial.format,titel:title.value,inputs:initial.inputs
  },null,2),'application/json','.json'),PF.Save);

  const main=add(root,'div','main');
  const aside=add(main,'aside');
  const asideTitle=add(aside,'div','aside-title');
  add(asideTitle,'strong','','Indata');
  add(asideTitle,'span','','Projektering');
  const work=add(main,'div','work');
  const bar=add(work,'div','bar');
  button(bar,'Visa eller dölj indata',()=>root.classList.toggle('collapsed'),PF.PanelLeft,true);
  const views=add(bar,'div','tabs');
  const tools=add(bar,'div','tools');
  let view='3D', tab='Pålpositioner', scene, state, report=[], focus='';
  const expanded=new Set(['Pålavstånd']);
  function openCalculation(id){
    focus=id;
    expanded.add(report.find(row=>row.id===id).group);
    nav.lastChild.click();
    output.querySelector('tr.mark')?.scrollIntoView({block:'nearest'});
    highlight('');
  }
  function calculations(){
    let current,body;
    for(const row of report){
      if(row.group!==current){
        current=row.group;
        const section=add(output,'details','calcs');
        section.open=expanded.has(current);
        section.ontoggle=()=>{
          if(!section.isConnected)return;
          if(section.open) expanded.add(row.group);else expanded.delete(row.group);
        };
        add(section,'summary','',current).prepend(PF.createElement(PF.ChevronDown));
        const tbl=add(add(section,'div','scroll'),'table'),head=add(add(tbl,'thead'),'tr');
        for(const t of ['Ekvation','Insatta värden','Resultat','Källa / kommentar']) add(head,'th','',t);
        body=add(tbl,'tbody');
      }
      const tr=add(body,'tr',focus===row.id?'mark':'');
      notation(add(tr,'td'),row.formula);
      for(const value of [row.numbers,row.result,row.source]) add(tr,'td','',value);
    }
    focus='';
  }
  function tabs(parent,choices,action){
    for(const text of choices){
      const btn=button(parent,text,()=>{
        for(const b of parent.children) b.classList.toggle('active',b===btn);
        action(text);
      });
      if(parent.children.length===1) btn.classList.add('active');
    }
  }
  const projection=add(tools,'div','projection');
  projection.setAttribute('role','group');
  projection.setAttribute('aria-label','Projektion i 3D');
  for(const name of ['Ortogonal','Perspektiv']){
    const option=button(projection,name,()=>{
      for(const b of projection.children) b.setAttribute('aria-pressed',String(b===option));
      scene?.perspective(name==='Perspektiv');
    });
    option.setAttribute('aria-pressed',String(name==='Ortogonal'));
  }
  tabs(views,['3D','Plan','Snitt X','Snitt Y'],text=>{
    view=text;projection.hidden=view!=='3D';scene?.show(view);
  });
  button(tools,'Återställ vy',()=>scene?.show(view),PF.Scan,true);
  button(tools,'Helskärm',()=>document.fullscreenElement?document.exitFullscreen():root.requestFullscreen(),PF.Maximize,true);
  const area=add(work,'div','area');
  const legend=add(area,'div','legend');
  add(legend,'span','','Trycksträva');add(legend,'span','','Dragband');
  const host=add(area,'div','host');
  const message=add(area,'div','message');
  message.setAttribute('role','alert');
  const toolbar=add(work,'div','layers');
  add(toolbar,'b','','Visa');
  const flags={Betong:true,Fackverk:true,Armering:true,Mått:true,Beteckningar:true,Krafter:false,Vinklar:false};
  const measures={Fundament:true,Pålavstånd:true,Påltvärsnitt:true,Överbyggnad:true,Nodavstånd:true};
  for(const name in flags){
    const wrap=name==='Mått'?add(toolbar,'div','measure-tools'):toolbar;
    const lab=add(wrap,'label'), cb=add(lab,'input');
    cb.type='checkbox';cb.checked=flags[name];
    lab.append(name);
    if(name==='Krafter') lab.title='Brottgränstillstånd (ULS): pelar- eller vägglast, pålreaktioner och stavkrafter';
    cb.onchange=()=>{flags[name]=cb.checked;layers()};
    if(name==='Mått'){
      const toggle=button(wrap,'Välj mått',()=>expand(menu.hidden),PF.ChevronDown,true);
      const menu=add(wrap,'div','measure-menu');
      function expand(open){
        menu.hidden=!open;
        toggle.setAttribute('aria-expanded',String(open));
      }
      expand(false);
      wrap.onfocusout=e=>{if(!wrap.contains(e.relatedTarget)) expand(false)};
      menu.onmousedown=e=>{if(e.target.tagName==='LABEL') e.preventDefault()};
      toggle.onmousedown=e=>{e.preventDefault();toggle.focus()};
      wrap.onkeydown=e=>{
        if(e.key==='Escape'){expand(false);toggle.focus();e.stopPropagation()}
      };
      for(const key in measures){
        const label=add(menu,'label'), item=add(label,'input');
        item.type='checkbox';item.checked=measures[key];
        label.append(key==='Nodavstånd'?'Nodavstånd (plan)':key);
        item.onchange=()=>{
          measures[key]=item.checked;
          cb.checked=Object.values(measures).some(Boolean);
          cb.onchange();
        };
      }
      cb.onchange=()=>{
        flags.Mått=cb.checked;
        if(cb.checked&&!Object.values(measures).some(Boolean)){
          for(const key in measures) measures[key]=true;
          for(const item of menu.querySelectorAll('input')) item.checked=true;
        }
        layers();
      };
    }
  }
  const op=add(toolbar,'label','opacity','Opacitet');
  const slider=add(op,'input'), value=add(op,'span');
  slider.type='range';slider.value=20;slider.oninput=layers;
  function layers(){
    value.textContent=slider.value+' %';
    legend.hidden=!flags.Fackverk;
    scene?.layers({...flags,...measures},Number(slider.value)/100);
  }
  const nav=add(work,'div','tabs results');
  tabs(nav,['Pålpositioner','Nodkrafter','Stavkrafter','Vinklar','Kontroller','Beräkningar'],text=>{tab=text;table()});
  const output=add(work,'div','output');
  function highlight(key){
    scene?.highlight(key);
    for(const row of output.querySelectorAll('tr[data-key]'))
      row.classList.toggle('mark',!!key&&row.dataset.key===key);
  }
  try{
    scene=scene3d(host,highlight);
    layers();
  }catch(err){
    add(host,'div','message','3D-vyn kräver WebGL 2.');
    console.error(err);
  }
  const fields={}, metrics={}, defaults={}, automatic={};
  const dimensions={L:'length',B:'width',h:'h'};
  const symbols={cc:'c/c',alpha_target:'α_target',a_0:'a_0',pallangd:'L_p',t_p:'t_p',a_pl:'a_0',
    t_pl:'t_pl',h_ing:'h_ing',kant_x:'e_x',kant_y:'e_y',steg:'Δh',t:'t',u:'u',b_x:'b_x',b_y:'b_y',
    R_Ed:'R_Ed',R_SLS:'R_SLS',delta:'Δx',phi:'ϕ',n:'n',s:'s',lager:'m',s_v:'s_v',
    L:'L',B:'B',h:'h',c_sida:'TB',d_g:'d_g',w_max:'w_max'};
  const tips={cc:'Projekterat centrumavstånd före felslagning. Rekommendationen beror på påltyp.',
    alpha_target:'Önskad vinkel mellan dragband och diagonal före höjdavrundning och felslagning.',
    a_pl:'Hela plattan antas fördela lasten jämnt. Plåtens bärförmåga kontrolleras inte.',
    h_ing:'Från fundamentets underkant till överkant påle eller tryckplatta. Första lagret ligger direkt ovanpå.',
    kant_x:'Från pålens eller plattans kant till gaveln före felslagning.',
    kant_y:'Från pålens eller plattans kant till fundamentets långsida.',
    s:'Centrum till centrum i samma lager. Fritt avstånd är c/c minus stångdiametern.',
    s_v:'Fritt mått mellan stångytorna, inte c/c.',
    u:'Antagen höjd för undre noden. Styr diagonalens tryckyta.',
    t:'Övre nodcentrum ligger på halva tryckzonens höjd från överkant.',
    c_sida:'Ange projektets nominella täckskikt på långsidan. Måttet styr även skänklarnas placering vid gavlarna.'};
  const targets={cc:'dim:cc',alpha_target:'dim:angle',kant_x:'dim:kant_x',kant_y:'dim:kant_y',
    a_0:'dim:a_0',a_pl:'dim:a_0',h_ing:'dim:h_ing',steg:'dim:h',t:'dim:t',u:'dim:u',
    b_x:'dim:b_x',b_y:'dim:b_y',delta:'P1',R_Ed:'P1',R_SLS:'P1'};
  let nodeInfo, diameter, spacingInfo, steelInfo, coverInfo, edgeInfo, angleInfo;
  let suggest, preview, request;
  function showSuggestion(result){
    suggest.disabled=false;
    preview.replaceChildren();
    if(result.error){
      add(preview,'p','warning',result.error);
      return;
    }
    const v=state.values;
    add(preview,'strong','',num(v.lager)+' × '+result.n+' Ø'+num(v.phi)+' c/c '+num(v.s)+' mm');
    add(preview,'p','',result.total+' st totalt · '+num(result.area,1)+' mm² · ULS '+num(result.eta*100,1)+' %');
    add(preview,'p','','Sprickbredd '+num(result.wk,5)+' mm · Sidotäckskikt '+num(result.side_cover)+' mm');
    if(result.n===v.n) add(preview,'p','','Redan valt.');
    else button(preview,'Välj förslag',()=>{
      fields.n.value=result.n;
      fields.n.oninput();
    });
  }
  function linked(row,key){
    row.onmouseenter=()=>highlight(key);
    row.onmouseleave=()=>highlight('');
  }
  for(const [name,items] of Object.entries(initial.schema)){
    const section=add(aside,'details');
    section.open=name==='Grundgeometri';
    add(section,'summary','',name).prepend(PF.createElement(PF.ChevronDown));
    const content=add(section,'div','fields');
    if(section.open){
      const row=add(content,'div','field','Antal pålar');
      notation(add(row,'span'),'n_p');
      add(row,'span','apf-fixed','2 st');
    }
    for(const [k,text,def,unit] of items){
      const adjustable=Object.hasOwn(dimensions,k);
      const row=add(content,adjustable?'div':'label','field');
      defaults[k]=def;
      const caption=add(row,'span','',text);
      if(tips[k]){caption.title=tips[k];caption.className='hint'}
      if(adjustable){
        row.classList.add('dimension');
        const auto=add(row,'label','auto');
        const cb=automatic[k]=add(auto,'input');
        cb.type='checkbox';cb.checked=initial.inputs[k]==null;cb.disabled=!model;
        cb.setAttribute('aria-label','Automatisk '+text.toLowerCase());
        auto.append('Auto');
        cb.onchange=()=>{
          fields[k].disabled=cb.checked;
          if(!cb.checked){
            fields[k].value=state?.[dimensions[k]]??fields[k].value;
            fields[k].focus();
            fields[k].select();
          }
          fields[k].oninput();
        };
      }
      if(symbols[k]) notation(add(row,'span','symbol'),symbols[k]);
      const target=adjustable?'dim:'+dimensions[k]:targets[k]||(name==='Pålar'?'P1':name==='Armering'?'M3':'');
      if(target) linked(row,target);
      const cell=add(row,'div','cell');
      const choice=typeof unit==='object';
      row.classList.toggle('choice',choice);
      const input=add(cell,choice?'select':'input');
      input.setAttribute('aria-label',text);
      input.name=k;
      if(tips[k]) input.title=tips[k];
      fields[k]=input;
      if(choice) for(const [code,label] of Object.entries(unit)) input.add(new Option(label,code));
      else{
        input.type='number'; input.step=unit==='st'?1:'any';
        add(cell,'span','',unit);
      }
      input.value=initial.inputs[k]??def??'';
      if(k==='cc'){
        spacingInfo=add(content,'div','advice');
        spacingInfo.setAttribute('aria-live','polite');
      }
      if(k==='profil'){
        diameter=add(content,'div','field','Ytterdiameter');
        notation(add(diameter,'span'),'D');
        add(diameter,'span','apf-fixed');
      }
      input.disabled=!model||!!automatic[k]?.checked;
      input.oninput=()=>{
        clearTimeout(timer);
        conditions();
        pending(true);
        timer=setTimeout(send,120);
      };
    }
    if(section.open){
      const stats=add(content,'div','stats');
      add(stats,'strong','','Beräknade mått');
      for(const [k,text] of Object.entries({kant_x:'Till gavel',kant_y:'Till långsida',d:'Effektiv höjd',z:'Fackverkshöjd',angle:'Vinkel mellan trycksträva och dragband'})){
        const line=add(stats,'div','',text);
        notation(add(line,'span'),({kant_x:'e_x',kant_y:'e_y',angle:'α'})[k]||k);
        linked(line,'dim:'+k);
        metrics[k]=add(line,'b');
      }
      angleInfo=add(content,'div','advice');
      angleInfo.setAttribute('aria-live','polite');
    }
    if(name==='Pelare / vägg'){
      add(content,'p','','Centrerad last, jämnt tryck. Övre noder: x = ±bₓ/4, djup t/2.');
      nodeInfo=add(content,'p');
    }
    if(name==='Pålreaktioner') add(content,'p','','Samma vertikala reaktion på båda pålarna i respektive lastfall.');
    if(name==='Felslagning') add(content,'p','','Båda pålarna flyttas utåt efter höjdvalet.');
    if(name==='Fundament') edgeInfo=add(content,'p');
    if(name==='Pålar') steelInfo=add(content,'p','','Hela plattan antas verksam. Röret och plattan dimensioneras separat.');
    if(name==='Armering'){
      coverInfo=add(content,'div','advice');
      if(model){
        const tools=add(content,'div','bar-choice');
        suggest=button(tools,'Föreslå antal järn',()=>{
          request=crypto.randomUUID();
          suggest.disabled=true;
          preview.textContent='Beräknar…';
          model.send({action:'foresla',request});
        });
        suggest.title='Minsta antal per lager för dragbandets ULS och SLS med vald diameter, c/c, lager och sidotäckskikt.';
        preview=add(tools,'div','preview');
        preview.setAttribute('aria-live','polite');
      }
    }
  }
  function conditions(){
    fields.kant_x.closest('label').hidden=!automatic.L.checked;
    fields.kant_y.closest('label').hidden=!automatic.B.checked;
    fields.steg.closest('label').hidden=fields.alpha_target.closest('label').hidden=!automatic.h.checked;
    metrics.kant_x.parentElement.hidden=automatic.L.checked;
    metrics.kant_y.parentElement.hidden=automatic.B.checked;
    edgeInfo.textContent='Kantmått före felslagning.'+(automatic.h.checked?' Avrundning 0 ger exakt höjd.':'');
    const steel=fields.paltyp.value==='stal';
    for(const k of ['a_0','pallangd','verkningssatt']) fields[k].closest('label').hidden=steel;
    for(const k of ['profil','t_p','a_pl','t_pl']) fields[k].closest('label').hidden=!steel;
    diameter.hidden=steelInfo.hidden=!steel;
    fields.b_y.closest('label').hidden=fields.typ.value==='vagg';
    fields.s_v.closest('label').hidden=Number(fields.lager.value)<=1;
    fields.b_x.closest('label').firstChild.textContent=fields.typ.value==='vagg'?'Väggtjocklek':'Mått i x-led';
    fields.b_x.setAttribute('aria-label',fields.b_x.closest('label').firstChild.textContent);
  }
  function pending(busy){
    if(model){
      request=null;
      preview.replaceChildren();
      suggest.disabled=busy||!!state?.error;
      save.disabled=jsonExport.disabled=exporter.disabled=busy;
    }
    work.classList.toggle('busy',busy);
  }
  function inputs(){
    return Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,
      automatic[k]?.checked?null:f.type==='number'?f.valueAsNumber:f.value]));
  }
  function restore(values){
    for(const [k,f] of Object.entries(fields)){
      if(automatic[k]){
        automatic[k].checked=values[k]==null;
        f.disabled=automatic[k].checked;
      }
      if(document.activeElement!==f) f.value=values[k]??defaults[k]??'';
    }
  }
  function send(){
    const next=inputs();
    for(const [k,val] of Object.entries(next)){
      if(Number.isNaN(val)){
        if(fields[k].closest('.field').hidden) next[k]=defaults[k];
        else {show({error:'Fyll i '+fields[k].getAttribute('aria-label').toLowerCase()+'.'});return}
      }
    }
    model.set('inputs',next);model.save_changes();
    if(Object.keys(next).every(k=>next[k]===last[k])) show(model.get('result'));
  }
  let last=initial.inputs;
  function table(){
    output.replaceChildren();
    if(!state||state.error) return;
    if(state.warning) add(output,'p','warning','Lokala kontroller saknas: '+state.warning);
    const {values:v,actual_cc:cc,angle_check:limits,members,checks,free,spacing}=state;
    const angleStatus=limits.ok?'Inom intervallet':'Utanför intervallet';
    if(tab==='Beräkningar'){calculations();return}
    let headers,rows,keys=[],note='';
    if(tab==='Pålpositioner'){
      headers=['Påle','X [mm]','Y [mm]','ULS [kN]','SLS [kN]'];
      keys=['P1','P2'];
      rows=keys.map((p,i)=>[p,num((i?1:-1)*cc/2),0,num(v.R_Ed),num(v.R_SLS)]);
      if(v.delta) note='Efter felslagning: c/c '+num(cc)+' mm.';
    }else if(tab==='Nodkrafter'){
      headers=['Nod','X [mm]','Djup [mm]','Fz ULS [kN]','Fz SLS [kN]'];
      keys=Object.keys(state.nodes);
      rows=keys.map((key,i)=>[key,num(state.nodes[key][0]),num(i<2?v.t/2:state.d),
        num((i<2?-1:1)*v.R_Ed),num((i<2?-1:1)*v.R_SLS)]);
      note='Y = 0. Djup från överkant. Yttre krafter, positivt uppåt.';
    }else if(tab==='Stavkrafter'){
      headers=['Stav','Typ','Längd [mm]','ULS [kN]','SLS [kN]'];
      rows=members.map((m,i)=>[m.start+'–'+m.end,i===3?'Dragband':'Trycksträva',num(m.length),num(m.uls),num(m.sls)]);
      keys=members.map((_,i)=>'M'+i);
      note='Positivt värde för drag, negativt för tryck.';
    }else if(tab==='Vinklar'){
      headers=['Nod','Målvinkel','Mot dragband','Mot horisontalplan','Rekommenderat','Status'];
      keys=['M0','M1'];
      rows=['N3','N4'].map(k=>[k,v.h==null?num(v.alpha_target,2)+'°':'–',
        state.angle_label,state.angle_label,state.angle_range,angleStatus]);
      note=v.h==null?'Höjd före avrundning: '+num(state.h0)+' mm.':'Vald höjd: '+num(state.h)+' mm.';
    }else{
      headers=['Kontroll','Villkor','Behov','Gräns / valt','Enhet','Utnyttjande','Status'];
      // Geometry checks are shown even when the local section check is unavailable.
      rows=(checks||[]).filter(r=>r[3]!=='°').map((r,i)=>[r[0],['σ_Ed,1 ≤ σ_Rd,nod','σ_Ed,2 ≤ σ_Rd,nod',
        'σ_Ed,h ≤ σ_Rd,CCC','σ_Ed,0 ≤ σ_Rd,CCC','A_s,ULS ≤ A_s','ϕ_min ≤ ϕ','w_k ≤ w_max'][i],...r.slice(1)]);
      keys=checks?['P1','M0','M2','column','M3','M3','M3']:[];
      const refs=checks?['sigma_1','sigma_2','sigma_h','sigma_0','A_s_req','phi_min','w_k']:[];
      const gap=(name,expr,min,val,ref,key='M3')=>{
        rows.push([name,expr,num(min,3),num(val,3),'mm','',val>=min?'Uppfyller':'Uppfyller inte']);
        refs.push(ref);keys.push(key);
      };
      gap('Fritt i sidled','a_min ≤ a_h',free,v.s-v.phi,'a_h');
      if(v.lager>1) gap('Fritt mellan lager','a_min ≤ a_v',free,v.s_v,'a_v');
      gap('Täckskikt sidor','TB ≤ TB_sida',v.c_sida,state.side_cover,'c_sida');
      gap('Pålavstånd, råd','s_min ≤ c/c',spacing.minimum,v.cc,'cc_min','dim:cc');
      rows.push(['Vinkel mellan trycksträva och dragband (N3, N4)',limits.minimum+'° ≤ α ≤ '+limits.maximum+'°',
        state.angle_label.slice(0,-1),limits.minimum+'–'+limits.maximum,'°','',angleStatus]);
      refs.push('angle');keys.push('dim:angle');
      rows.forEach((r,i)=>{r.ref=refs[i]});
      note='P1 och P2 är symmetriska. Pålavstånd och vinkelintervall är rekommendationer. Minimiarmering, förankring och strävor i fält ingår inte.';
      if(state.steel) note+=' Hela tryckplattan antas verksam. Rör och platta kontrolleras inte.';
    }
    const tbl=add(output,'table'),head=add(add(tbl,'thead'),'tr');
    for(const t of headers) add(head,'th','',t);
    const body=add(tbl,'tbody');
    rows.forEach((r,i)=>{
      const row=add(body,'tr',['Uppfyller inte','Utanför intervallet'].includes(r.at(-1))?'fail':'');
      r.forEach((cell,j)=>{
        const td=add(row,'td');
        if(j!==1||!r.ref){td.textContent=cell;return}
        const info=report.find(item=>item.id===r.ref);
        const btn=button(td,cell,()=>openCalculation(r.ref));
        btn.replaceChildren();notation(btn,cell);
        btn.title=info.formula.replaceAll('_','')+' · '+info.source;
        row.onclick=e=>{if(!btn.contains(e.target)) openCalculation(r.ref)};
      });
      if(keys[i]){
        row.dataset.key=keys[i];
        linked(row,keys[i]);
      }
    });
    if(note) add(output,'p','',note);
  }
  function show(next){
    state=next;
    pending(false);
    conditions();
    for(const [k,key] of Object.entries(dimensions)){
      if(automatic[k].checked) fields[k].value=next.error?'':Number(next[key].toFixed(4));
    }
    if(next.error){
      if(model) save.disabled=jsonExport.disabled=exporter.disabled=true;
      message.hidden=false;message.textContent=next.error;
      nodeInfo.textContent=angleInfo.textContent='';
      spacingInfo.textContent=coverInfo.textContent=diameter.lastChild.textContent='';
      fields.cc.classList.remove('bad','good');
      for(const b of Object.values(metrics)) b.textContent='–';
      host.style.visibility='hidden';table();return;
    }
    message.hidden=!next.warning;message.classList.toggle('banner',!!next.warning);
    message.textContent=next.warning||'';host.style.visibility='';
    if(next.warning&&model) save.disabled=jsonExport.disabled=exporter.disabled=true;
    const {spacing,values:v,angle_check:limits}=next;
    const rounded=Number(next.angle.toFixed(2));
    const precision=!limits.ok&&[limits.minimum,limits.maximum].includes(rounded)?10:2;
    state={...next,angle_range:limits.minimum+'–'+limits.maximum+'°',angle_label:num(next.angle,precision)+'°'};
    angleInfo.textContent=(limits.ok?'Inom':'Utanför')+' rekommenderat intervall '+state.angle_range+'.';
    angleInfo.classList.toggle('bad',!limits.ok);
    report=calculationRows(state);
    diameter.lastChild.textContent=num(spacing.dimension)+' mm';
    const basis=next.steel?v.profil:spacing.factor+' × '+num(spacing.dimension,3)+' mm';
    spacingInfo.textContent=(spacing.ok?'Minst ':'Under riktvärdet ')+num(spacing.minimum,3)+' mm ('+basis+')';
    spacingInfo.title=next.steel?spacing.source:'Faktor: '+spacing.source+'. Modellval: pålsidan.';
    spacingInfo.classList.toggle('bad',!spacing.ok);
    fields.cc.classList.toggle('bad',!spacing.ok);
    fields.cc.classList.toggle('good',spacing.ok);
    coverInfo.textContent='Täckskikt sidor: '+num(next.side_cover)+' mm. Böjsnitt: '+num(next.strip)+' mm.';
    coverInfo.classList.toggle('bad',next.side_cover<v.c_sida);
    fields.c_sida.classList.toggle('bad',next.side_cover<v.c_sida);
    nodeInfo.textContent='N1: x = '+num(next.nodes.N1[0])+' mm. N2: x = '+num(next.nodes.N2[0])+
      ' mm. Båda ligger '+num(next.values.t/2)+' mm under överkant.';
    for(const [k,b] of Object.entries(metrics)) b.textContent=k==='angle'?state.angle_label:num(next[k]??v[k])+' mm';
    metrics.angle.classList.toggle('bad',!limits.ok);
    metrics.angle.classList.toggle('below',v.h==null&&next.angle+1e-8<v.alpha_target);
    fields.s.classList.toggle('bad',next.values.s-next.values.phi<next.free);
    fields.s_v.classList.toggle('bad',next.values.s_v<next.free);
    scene?.update(state);table();
  }
  function receive(){
    clearTimeout(timer);
    title.value=model.get('titel');
    last=model.get('inputs');
    restore(last);
    show(model.get('result'));
  }
  function custom(msg){
    if(msg.project_request) projects.reply(msg);
    if(msg.html) download(msg.html,'text/html','.html');
    if(msg.suggestion && request && msg.request===request) showSuggestion(msg.suggestion);
  }
  model?.on('change:response',receive);
  model?.on('msg:custom',custom);
  show(initial.result);
  return ()=>{
    clearTimeout(timer);
    projects?.dispose();
    model?.off('change:response',receive);
    model?.off('msg:custom',custom);
    scene?.dispose();root.remove();
  };
}

export default {
  render({el,model}){
    return mount(el,Object.fromEntries(['schema','inputs','result','titel'].map(k=>[k,model.get(k)])),model);
  }
};
