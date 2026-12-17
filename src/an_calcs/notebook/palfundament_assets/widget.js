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
  title.setAttribute('aria-label','Fundamentbeteckning i sidhuvudet');
  title.onchange=()=>{
    title.value=title.value.trim()||'PF01';
    model.set('titel',title.value);model.save_changes();
  };
  function download(content,type,ext,filename=title.value){
    const url=URL.createObjectURL(new Blob([content],{type}));
    const a=add(root,'a');
    a.download=filename+ext;a.href=url;a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  const actions=add(header,'div','tools');
  const historyTools=model?add(actions,'div','history'):null;
  const upload=add(actions,'input');
  upload.hidden=true;upload.type='file';upload.accept='.json';
  let save,exporter,jsonExport,projects,timer,submitted;
  let pdf;
  if(model) {
    button(actions,'Öppna',()=>projects.open(false),PF.FolderOpen);
    save=button(actions,'Spara projekt',()=>projects.open(true),PF.Save);
    jsonExport=button(actions,'Exportera JSON',()=>download(JSON.stringify({
      format:'palfundament-1',titel:title.value,inputs:model.get('inputs'),projektuppgifter:model.get('projektuppgifter')
    },null,2),'application/json','.json'),PF.FileDown);
    exporter=button(actions,'Exportera HTML',()=>model.send({action:'html'}),PF.Download);
    pdf=pdfDialog({root,actions,model,add,button,download});
    projects=projectMenu({root,model,add,button,title,upload,receive:loadProject});
  } else button(actions,'Exportera JSON',()=>download(JSON.stringify({
    format:initial.format,titel:title.value,inputs:initial.inputs,projektuppgifter:initial.projektuppgifter
  },null,2),'application/json','.json'),PF.Save);

  const main=add(root,'div','main');
  const aside=add(main,'aside');
  const asideTitle=add(aside,'div','aside-title');
  add(asideTitle,'strong','','Indata');
  add(asideTitle,'span','','Projektering');
  const projectInfo=projectFields(aside,model,initial,title,add,recordEdit);
  const work=add(main,'div','work');
  const bar=add(work,'div','bar');
  button(bar,'Visa eller dölj indata',()=>root.classList.toggle('collapsed'),PF.PanelLeft,true);
  const views=add(bar,'div','tabs');
  const tools=add(bar,'div','tools');
  // Keep display preferences out of project inputs, undo history and PDF exports.
  const viewKey='an-calcs:palfundament:view:v1:'+(model?'notebook':'html');
  let saved={};
  try{saved=JSON.parse(localStorage.getItem(viewKey))||{}}catch{} // Storage may be blocked.
  const viewNames=['3D','Plan','Snitt X','Snitt Y'];
  let view=viewNames.includes(saved.view)?saved.view:'3D', perspective=saved.perspective===true;
  let tab='Pålpositioner', scene, state, report=[], focus='';
  function saveView(){
    try{
      localStorage.setItem(viewKey,JSON.stringify({view,perspective,flags,measures,opacity:slider.valueAsNumber}));
    }catch{} // The widget also works without persistent storage.
  }
  const expanded=new Set(['Pålavstånd']);
  function openCalculation(id){
    focus=id;
    expanded.add(report.find(row=>row.id===id).group);
    nav.querySelector('[aria-label="Beräkningar"]').click();
    output.querySelector('tr.mark')?.scrollIntoView({block:'nearest'});
    highlight('');
  }
  const openFigures=new Set();
  function disclosure(parent,cls,name,label,opened){
    const section=add(parent,'details',cls);
    section.open=opened.has(name);
    section.ontoggle=()=>{
      if(!section.isConnected)return;
      if(section.open) opened.add(name);else opened.delete(name);
    };
    add(section,'summary','',label).prepend(PF.createElement(PF.ChevronDown));
    return section;
  }
  function reportTable(parent,cls,columns){
    const tbl=add(add(parent,'div','scroll'),'table',cls);
    const head=add(add(tbl,'thead'),'tr');
    for(const t of columns) add(head,'th','',t);
    return add(tbl,'tbody');
  }
  function calculations(){
    const checks=reportChecks(state);
    const groups=new Map();
    for(const row of report){
      if(!groups.has(row.group)) groups.set(row.group,[]);
      groups.get(row.group).push(row);
    }
    for(const [name,rows] of groups){
      const section=disclosure(output,'calcs',name,name,expanded);
      const relevant=checks.filter(c=>rows.some(row=>row.id===c.ref));
      if(relevant.length){
        add(section.firstChild,'span',relevant.every(c=>c.ok)?'passed':'failed',checkSummary(relevant));
      }
      const figure=state.figures?.[name];
      if(figure){
        const detail=disclosure(section,'diagram',name,'Principskiss',openFigures);
        const img=add(detail,'img');
        img.alt=name+' (ej skalenlig)';
        img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(figure);
      }
      const body=reportTable(section,'equations',['Storhet','Ekvation','Insatta värden','Resultat','Referens']);
      for(const row of rows){
        const tr=add(body,'tr',focus===row.id?'mark':'');
        tr.dataset.id=row.id;
        add(tr,'td','',row.name);
        add(tr,'td').append(mathNode('math',mathExpression(row.formula)));
        const sub=add(tr,'td');
        if(row.substitution!=null) sub.textContent=row.substitution;
        else sub.append(mathNode('math',mathExpression(row.rhs,row.vals)));
        add(tr,'td','',row.result);
        add(tr,'td','',row.source);
      }
      if(name==='Fackverkskrafter'){
        add(section,'p','','Lokal nodjämvikt styr. Varje dragband dimensioneras för största ändbehovet. Krafterna utgör inte nödvändigtvis ett gemensamt jämviktssystem.');
        for(const [key,load] of Object.entries(state.loads)){
          const label=key.toUpperCase();
          if(state.transverse)add(section,'p','',label+' · Kvarstående tvärkraft: '+
            load.transverse.map((q,i)=>'P'+(i+1)+' '+num(q,2)+' kN').join(' · '));
          if(key==='uls'&&load.difference!==0)add(section,'p','',label+': ΣR − N = '+num(load.difference,3)+
            ' kN. Skillnaden kan t.ex. bero på anslutande platta. Den lastöverföringen modelleras inte separat.');
          const relative=load.relative==null?'ej definierad':num(100*load.relative,3)+' %';
          add(section,'p','',label+' · Global jämförelse, minsta kvadratmetoden: rang '+load.rank+
            ' · ‖Ax − b‖₂ = '+num(load.residual,3)+' kN · relativt ‖b‖₂: '+relative+'.');
        }
        add(section,'p','','Jämförelsen använder pålreaktioner och fria reaktionskomponenter i övre noder. Residualen avser detta system, inte anliggningslasten eller de dimensionerande ändkrafterna.');
      }
      if(relevant.length){
        const summary=reportTable(section,'comparisons',['Kontroll','Villkor','Utnyttjande','Status']);
        for(const c of relevant){
          const tr=add(summary,'tr',c.ok===null?'review':c.ok?'':'fail');
          for(const cell of [c.name,c.comparison,c.percent||'–',c.status]) add(tr,'td','',cell);
        }
      }
    }
    focus='';
  }
  function tabs(parent,choices,action,active=choices[0]){
    for(const text of choices){
      const btn=button(parent,text,()=>{
        for(const b of parent.children) b.classList.toggle('active',b===btn);
        action(text);
      });
      if(text===active) btn.classList.add('active');
    }
  }
  const projection=add(tools,'div','projection');
  projection.setAttribute('role','group');
  projection.setAttribute('aria-label','Projektion i 3D');
  projection.hidden=view!=='3D';
  for(const name of ['Ortogonal','Perspektiv']){
    const option=button(projection,name,()=>{
      for(const b of projection.children) b.setAttribute('aria-pressed',String(b===option));
      perspective=name==='Perspektiv';
      scene?.perspective(perspective);
      saveView();
    });
    option.setAttribute('aria-pressed',String((name==='Perspektiv')===perspective));
  }
  tabs(views,viewNames,text=>{
    view=text;projection.hidden=view!=='3D';scene?.show(view);layers();saveView();
  },view);
  const ruler=button(tools,'Mät',()=>setMeasuring(measureBar.hidden),PF.Ruler,true);
  ruler.setAttribute('aria-pressed','false');
  ruler.title='Mät mellan två punkter i mm';
  const measureBar=add(work,'div','ruler-bar');
  measureBar.hidden=true;
  const mode=add(measureBar,'select');
  mode.setAttribute('aria-label','Mätstorhet');
  mode.add(new Option('Längd','length'));mode.add(new Option('Area','area'));
  mode.onchange=()=>{
    snapLabel.hidden=mode.value==='area';
    if(snapLabel.hidden&&!flags.Nodzoner&&!flags.Yta){
      layerBoxes.Nodzoner.checked=flags.Nodzoner=true;layers();
    }
    setMeasuring(true);
  };
  const snapLabel=add(measureBar,'label');
  const snap=add(snapLabel,'input');
  snap.type='checkbox';snap.checked=true;
  snapLabel.append('Snäpp');
  snapLabel.title='Fäst genom betongen. Tab växlar mellan träffar, Skift + Tab går bakåt.';
  const location=add(measureBar,'span');
  location.title=snapLabel.title;
  const measurement=add(measureBar,'output');
  measurement.setAttribute('aria-label','Mätresultat');
  const erase=button(measureBar,'Rensa mått',()=>{scene.clearMeasure();ruler.focus()},PF.Trash2,true);
  button(measureBar,'Avsluta mätning',()=>{setMeasuring(false);ruler.focus()},PF.X,true);
  function showDistance(length,count,names){
    location.textContent=names||(mode.value==='area'?'Nodzon eller projicerad yta':view==='3D'?'Rumsmått':view+' · projicerat');
    measurement.textContent=length==null?'':num(length,1)+(mode.value==='area'?' mm²':' mm');
    erase.disabled=!count;
  }
  function setMeasuring(enabled){
    measureBar.hidden=!enabled;
    ruler.setAttribute('aria-pressed',String(enabled));
    scene?.measure(enabled,snap.checked,mode.value==='area');
  }
  snap.onchange=()=>scene.measure(true,snap.checked);
  root.addEventListener('keydown',e=>{
    if(measureBar.hidden||!work.contains(e.target))return;
    if(e.key==='Escape'){
      if(!erase.disabled)scene.clearMeasure();
      else setMeasuring(false);
    }else if(e.key!=='Tab'||!scene.cycleMeasure(e.shiftKey?-1:1))return;
    e.preventDefault();e.stopPropagation();
  });
  button(tools,'Återställ vy',()=>scene?.show(view),PF.Scan,true);
  button(tools,'Helskärm',()=>document.fullscreenElement?document.exitFullscreen():root.requestFullscreen(),PF.Maximize,true);
  const area=add(work,'div','area');
  const legend=add(area,'div','legend');
  add(legend,'span','','Trycksträva');add(legend,'span','','Dragband');
  const cageLegend=add(legend,'span','cage','Stående C');
  const tieLegend=add(legend,'span','ties','Liggande C');
  const meshLegend=add(legend,'span','mesh','Basnät ÖK');
  const extraLegend=add(legend,'span','extra','Förstärkning ÖK');
  const zoneLegend=add(legend,'span','zone','Nodzon');
  const nominalLegend=add(legend,'span','nominal','Teoretiskt läge');
  const stripX=add(legend,'span','strip-x','Snittbredd X');
  const stripY=add(legend,'span','strip-y','Snittbredd Y');
  const neutral=add(legend,'span','neutral','Neutralaxel');
  const centroid=add(legend,'span','centroid','Stålcentrum');
  const host=add(area,'div','host');
  const detail=add(work,'div','node-detail');
  detail.hidden=true;
  const detailBar=add(detail,'div','node-bar'), nodeSelect=add(detailBar,'select');
  nodeSelect.setAttribute('aria-label','Välj nod');
  nodeSelect.onchange=()=>selectNode(+nodeSelect.value);
  const detailView=add(detailBar,'select');
  detailView.setAttribute('aria-label','Detaljvy');
  for(const t of ['Snitt X','Snitt Y','Projektion'])detailView.add(new Option(t,t));
  detailView.onchange=()=>{
    layerBoxes.Yta.checked=flags.Yta=detailView.value==='Projektion';
    layers();showNode();saveView();
  };
  button(detailBar,'Stäng',()=>{detail.hidden=true;area.classList.remove('split')});
  const diagram=add(detail,'div','node-diagram');
  let chosen=0;
  function selectNode(n){
    chosen=n;
    if(n<=state.values.n_p&&flags.Yta){
      layerBoxes.Yta.checked=flags.Yta=false;layers();saveView();
    }
    detail.hidden=false;area.classList.add('split');
    showNode();
  }
  function showNode(){
    if(!state||state.error||detail.hidden)return;
    const count=state.values.n_p;
    if(!chosen||chosen>2*count)chosen=count+1;
    nodeSelect.replaceChildren();
    for(let i=1;i<=count*2;i++)nodeSelect.add(new Option('N'+i,i));
    nodeSelect.value=chosen;
    detailView.options[2].disabled=chosen<=count;
    if(flags.Yta&&chosen>count)detailView.value='Projektion';
    else if(detailView.value==='Projektion')detailView.value='Snitt X';
    diagram.replaceChildren();
    nodeDetail(diagram,state,chosen,detailView.value==='Projektion',detailView.value==='Snitt Y'?'y':'x',add);
    scene?.node(chosen>count?chosen-count:chosen);
  }
  const message=add(area,'div','message');
  message.setAttribute('role','alert');
  const toolbar=add(work,'div','layers');
  add(toolbar,'b','','Visa');
  const flags={Betong:true,Fackverk:true,Armering:true,Korg:true,Sammanhållning:true,Mått:true,Beteckningar:true,Krafter:false,Vinklar:false};
  Object.assign(flags,{Spricktvärsnitt:false,Nodzoner:false,Yta:false,Teoretiska:true,Basnät:true,Förstärkning:true});
  const layerBoxes={};
  const measures={Fundament:true,Pålavstånd:true,Påltvärsnitt:true,Överbyggnad:true,Nodavstånd:true};
  for(const [options,stored] of [[flags,saved.flags],[measures,saved.measures]]){
    for(const key of Object.keys(options)){
      if(typeof stored?.[key]==='boolean')options[key]=stored[key];
    }
  }
  if(!Object.values(measures).some(Boolean))flags.Mått=false;
  toolbar.addEventListener('change',saveView);
  for(const name in flags){
    const wrap=name==='Mått'?add(toolbar,'div','measure-tools'):toolbar;
    const lab=add(wrap,'label'), cb=add(lab,'input');
    cb.type='checkbox';cb.checked=flags[name];
    layerBoxes[name]=cb;
    if(name==='Korg')lab.title='Stående C-byglar';
    if(name==='Spricktvärsnitt')lab.title='Snittbredd i plan, effektiv dragzon och neutralaxel i snitt';
    if(name==='Sammanhållning')lab.title='Liggande C-byglar';
    lab.append(({Armering:'Bärarmering',Yta:'Projicerad yta',Teoretiska:'Teoretiska lägen'})[name]||name);
    if(name==='Krafter') lab.title='Brottgränstillstånd (ULS): pelar- eller vägglast, pålreaktioner och stavkrafter';
    cb.onchange=()=>{
      flags[name]=cb.checked;
      if(name==='Yta'&&state&&!state.error){
        if(cb.checked)selectNode(chosen>state.values.n_p?chosen:state.values.n_p+1);
        else showNode();
      }
      layers();
    };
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
        item.type='checkbox';item.checked=measures[key];label.dataset.measure=key;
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
  slider.type='range';
  slider.value=Number.isInteger(saved.opacity)&&saved.opacity>=0&&saved.opacity<=100?saved.opacity:20;
  slider.oninput=()=>{layers();saveView()};
  function layers(){
    value.textContent=slider.value+' %';
    const field=!!state?.field;
    for(const key of ['Fackverk','Armering','Krafter','Vinklar','Spricktvärsnitt','Nodzoner','Yta'])
      layerBoxes[key].parentElement.hidden=field;
    for(const label of toolbar.querySelectorAll('[data-measure]'))
      label.hidden=field&&!['Fundament','Påltvärsnitt'].includes(label.dataset.measure);
    layerBoxes.Basnät.parentElement.hidden=!field;
    layerBoxes.Förstärkning.parentElement.hidden=!field||state.values.extra_ok==='nej';
    meshLegend.hidden=!field||!flags.Basnät;
    extraLegend.hidden=layerBoxes.Förstärkning.parentElement.hidden||!flags.Förstärkning;
    for(const n of [...legend.children].slice(0,2))n.hidden=field||!flags.Fackverk;
    const cage=state?.cage;
    layerBoxes.Korg.parentElement.hidden=!cage?.offsets.length;
    layerBoxes.Sammanhållning.parentElement.hidden=!cage?.levels.length;
    cageLegend.hidden=!cage?.offsets.length||!flags.Korg;
    tieLegend.hidden=!cage?.levels.length||!flags.Sammanhållning;
    zoneLegend.hidden=field||!flags.Nodzoner;
    const section=view.startsWith('Snitt');
    const transverseY=view==='Snitt X'&&state?.bands?.y;
    const cracks=!field&&flags.Spricktvärsnitt;
    stripX.hidden=!cracks||!!transverseY;
    stripY.hidden=!cracks||!state?.bands?.y||view==='Snitt Y';
    for(const [axis,item] of [['x',stripX],['y',stripY]]){
      const b=state?.bands?.[axis]??state?.numbers;
      const width=b?.b_verksam;
      item.textContent=(section?'Dragzon ':'Remsa ')+axis.toUpperCase()+
        (width==null?' · ej beräknad':' · '+num(section?b.h_c_eff:width,1)+' mm');
    }
    neutral.hidden=centroid.hidden=!cracks||!section||
      !(transverseY||state?.bands?.x||state?.numbers)?.h_c_eff;
    const showNominal=!field&&(state?.values?.delta||state?.individual||state?.values?.tolerans);
    nominalLegend.hidden=!flags.Teoretiska||!showNominal;
    layerBoxes.Teoretiska.parentElement.hidden=!showNominal;
    scene?.layers({...flags,...measures},Number(slider.value)/100);
  }
  const nav=add(work,'div','tabs results');
  tabs(nav,['Pålpositioner','Nodkrafter','Stavkrafter','Vinklar','Kontroller','Beräkningar','Beteckningar'],text=>{tab=text;table()});
  const output=add(work,'div','output');
  function highlight(key){
    scene?.highlight(key);
    for(const row of output.querySelectorAll('tr[data-key]'))
      row.classList.toggle('mark',!!key&&row.dataset.key===key);
  }
  try{
    scene=scene3d(host,highlight,selectNode,showDistance,model?(i,x,y)=>{
      fields['dx_'+i].value=x;fields['dy_'+i].value=y;
      fields['dx_'+i].oninput();
    }:null);
    if(view!=='3D')scene.show(view);
    if(perspective)scene.perspective(true);
    layers();
  }catch(err){
    add(host,'div','message','3D-vyn kräver WebGL 2.');
    console.error(err);
  }
  const fields={}, metrics={}, defaults={}, automatic={},sections={};
  const dimensions={L:'length',B:'width',h:'h',y_s:'bottom'};
  function autoValue(s,k){
    if(k==='n_k_x'||k==='n_k_y')return s?.cages?.find(g=>g.axis===k.at(-1))?.offsets.length;
    if(k==='u')return s?.values?.u;
    if(k==='N_Ed')return s?.loads?.uls.total;
    if(k.startsWith('b_sprick_'))return s?.bands?.[k.at(-1)]?.strip??s?.strip;
    return s?.[dimensions[k]];
  }
  const symbols={N_Ed:'N_Ed',phi_h:'ϕ_h',y_s:'y_s',cc:'c/c',alpha_target:'α_target',a_0:'a_0',pallangd:'L_p',t_p:'t_p',a_pl:'a_0',
    t_bot:'t_b',c_ok:'c_ÖK',phi_nat:'ϕ',s_nat:'s',phi_extra:'ϕ',s_extra:'s',n_k_x:'n_x',n_k_y:'n_y',
    t_pl:'t_pl',h_ing:'h_ing',a_p:'a_p',kant_x:'e_x',kant_y:'e_y',steg:'Δh',t:'t',u:'u',b_x:'b_x',b_y:'b_y',
    R_Ed:'R_Ed',R_SLS:'R_SLS',delta:'Δx',tolerans:'r',phi:'ϕ',n:'n',s:'s',lager:'m',s_v:'s_v',
    L:'L',B:'B',h:'h',c_sida:'TB',d_g:'d_g',w_max:'w_max',b_sprick_x:'b_s,x',b_sprick_y:'b_s,y'};
  Object.assign(symbols,{phi_k:'ϕ_k',s_k:'s_k',n_k:'n_k',phi_y:'ϕ_y',n_y:'n_y',s_y:'s_y',lager_y:'m_y',s_v_y:'s_v,y'});
  const tips={tolerans:'Radie från teoretiskt pålcentrum i plan. 0 stänger av jämförelsen.',cc:'Projekterat centrumavstånd före felslagning. Rekommendationen beror på påltyp.',
    alpha_target:'Önskad vinkel mellan dragband och diagonal före höjdavrundning och felslagning.',
    y_s:'Gemensam nivå från underkant. Auto: medelvärde av stålcentrum i X och Y, ett modellantagande.',
    b_sprick_x:'Böjsnittets bredd tvärs dragband X. Auto: n × s, begränsat av fundamentkanten och nästa remsa.',
    b_sprick_y:'Böjsnittets bredd tvärs dragband Y. Auto: n × s, begränsat av fundamentkanten och nästa remsa.',
    varaktighet:'Lastens varaktighet styr faktorn kₜ i töjningsskillnaden.',
    vidhaftning:'Styr faktorn k₁ i sprickavståndet enligt (7.11).',
    sprickregel:'Första termen i sprickavståndet enligt (7.11). Vid stora stångavstånd används (7.14).',
    a_pl:'Hela plattan antas fördela lasten jämnt. Plåtens bärförmåga kontrolleras inte.',
    h_ing:'Från fundamentets underkant till överkant påle eller tryckplatta.',
    a_p:'Från ÖK påle eller tryckplåt till UK stående korgbygel, utan korg till UK nedersta bärlager.',
    phi_k:'Diameter för stående C-byglar.',
    s_k:'Jämn fördelning med högst angivet c/c vid automatiskt antal.',
    n_k_x:'Byglar med bottenstång i X-led, fördelade längs Y.',
    n_k_y:'Byglar med bottenstång i Y-led, fördelade längs X.',
    t_bot:'Ingår i fundamentets totalhöjd.',
    n_k:'Två motstående liggande C-byglar per nivå. 0 ger inga liggande byglar.',
    kant_x:'Från pålens eller plattans kant till gaveln före felslagning.',
    kant_y:'Från pålens eller plattans kant till fundamentets långsida.',
    s:'Centrum till centrum i samma lager. Fritt avstånd är c/c minus stångdiametern.',
    s_v:'Fritt mått mellan stångytorna, inte c/c.',
    u:'Auto: dubbla avståndet från ÖK påle eller tryckplåt till fackverksnoden. Symmetrisk nodzon är ett modellantagande.',
    t:'Övre nodcentrum ligger på halva tryckzonens höjd från överkant.',
    c_sida:'Ange projektets nominella täckskikt på långsidan. Måttet styr även skänklarnas placering vid gavlarna.'};
  const targets={cc:'dim:cc',alpha_target:'dim:angle',kant_x:'dim:kant_x',kant_y:'dim:kant_y',
    a_0:'dim:a_0',a_pl:'dim:a_0',h_ing:'dim:h_ing',a_p:'dim:a_p',steg:'dim:h',t:'dim:t',u:'dim:u',
    b_x:'dim:b_x',b_y:'dim:b_y',delta:'P1',R_Ed:'P1',R_SLS:'P1'};
  for(let i=1;i<=4;i++)for(const key of ['R_Ed','R_SLS']){
    symbols[key+'_'+i]=key+','+i;
    targets[key+'_'+i]='P'+i;
  }
  let offsets, resetOffsets;
  let loadInfo, nodeInfo, diameter, spacingInfo, steelInfo, coverInfo, edgeInfo, angleInfo, topInfo, deltaInfo;
  let cageInfo, ySection, areaTable, areaNote, barTitle;

  function showAreas(){
    areaTable.replaceChildren();areaNote.replaceChildren();
    if(!state.four||state.wall)return;
    const v=state.values;
    for(const [key,item] of Object.entries(state.areas)){
      const row=add(areaTable,'label',state.area_model===key?'current':'');
      row.title=areaTips[key];
      const radio=add(row,'input');
      radio.type='radio';radio.name='area-'+radioId;radio.value=key;
      radio.disabled=!model||item.area==null||(key==='romb'&&state.projections.some(p=>!p.areas.romb.area));
      radio.checked=state.area_model===key;
      radio.onchange=()=>{fields.nodarea.value=key;fields.nodarea.oninput()};
      add(row,'span','hint',areaNames[key]);
      for(const value of item.area==null?['–','–','–']:[num(item.area,0),num(item.stress,2),num(item.eta*100,1)+' %'])add(row,'span','',value);
    }
    areaNote.textContent=(state.individual?'Vid P'+(state.loads.uls.diagonal+1)+' för vald modell. ':'')+areaTips[state.area_model]+(state.node_warning?' '+state.node_warning:'');
    areaNote.classList.toggle('warning',!!state.node_warning);
  }
  const radioId='apf-'+Math.random().toString(36).slice(2);
  let suggest, preview, request;
  function showSuggestion(result){
    suggest.disabled=false;
    preview.replaceChildren();
    if(result.error){
      add(preview,'p','warning',result.error);
      return;
    }
    const v=state.values;
    if(result.bands){
      for(const [key,b] of Object.entries(result.bands)){
        const band=state.bands[key];
        add(preview,'strong','',key.toUpperCase()+': '+band.lager+' × '+b.n+' Ø'+num(band.phi)+' c/c '+num(band.s));
        add(preview,'p','',num(b.area,0)+' mm² · ULS '+num(b.eta*100)+' % · '+num(b.wk,4)+' mm');
      }
      const {x,y}=result.bands;
      if(x.n===v.n&&(!y||y.n===state.bands.y.n))add(preview,'p','','Redan valt.');
      else button(preview,'Välj förslag',()=>{
        fields.n.value=x.n;
        if(y&&v.lika==='nej')fields.n_y.value=y.n;
        fields.n.oninput();
      });
      return;
    }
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
    const section=sections[name]=add(aside,'details');
    section.open=name==='Grundgeometri';
    add(section,'summary','',name).prepend(PF.createElement(PF.ChevronDown));
    const content=add(section,'div','fields');
    if(name==='Armering Y')ySection=section;
    if(name==='Armering')barTitle=section.firstChild.lastChild;
    for(const [k,text,def,unit] of items){
      if(/^d[xy]_/.test(k)){
        defaults[k]=def;
        if(!offsets){
          offsets=add(content,'div','offsets');
          for(const t of ['Påle','Δx','Δy','Δr [mm]'])add(offsets,'strong','',t);
        }
        const i=k.at(-1);
        if(k.startsWith('dx')){
          const line=add(offsets,'div');
          add(line,'span','','P'+i);linked(line,'P'+i);
        }
        const input=fields[k]=add(offsets.lastChild,'input');
        input.type='number';input.step='any';input.name=k;input.disabled=!model;
        input.value=initial.inputs[k]??0;input.setAttribute('aria-label',text);
        input.oninput=e=>fields.delta.oninput(e);
        if(k.startsWith('dy'))add(offsets.lastChild,'output');
        continue;
      }
      const adjustable=Object.hasOwn(dimensions,k)||k==='u'||k==='N_Ed'||k.startsWith('b_sprick_')||k.startsWith('n_k_');
      const row=add(content,adjustable?'div':'label','field');
      defaults[k]=def;
      const caption=add(row,'span','',text);
      if(tips[k]){caption.title=tips[k];caption.className='hint'}
      if(adjustable){
        row.classList.add('dimension');
        const auto=add(row,'label','auto');
        const cb=automatic[k]=add(auto,'input');
        cb.type='checkbox';cb.checked=initial.inputs[k]==null;cb.disabled=!model;
        cb.setAttribute('aria-label',(k.startsWith('n_k_')?'Automatiskt ':'Automatisk ')+text.toLowerCase());
        auto.append('Auto');
        cb.onchange=()=>{
          fields[k].disabled=cb.checked;
          if(!cb.checked){
            fields[k].value=autoValue(state,k)??fields[k].value;
            fields[k].focus();
            fields[k].select();
          }
          fields[k].oninput();
        };
      }
      if(symbols[k]) notation(add(row,'span','symbol'),symbols[k]);
      const target=k==='N_Ed'?'column':dimensions[k]?'dim:'+dimensions[k]:targets[k]||(name==='Pålar'?'P1':name==='Armering Y'?'M5':'');
      if(target) linked(row,target);
      const cell=add(row,'div','cell');
      const choice=typeof unit==='object';
      row.classList.toggle('choice',choice);
      const input=add(cell,choice?'select':'input');
      input.setAttribute('aria-label',text);
      input.name=k;
      if(k.startsWith('n_k_')){input.min=2;input.max=100}
      if(k==='a_p')input.min=0;
      if(tips[k]) input.title=tips[k];
      fields[k]=input;
      if(choice) for(const [code,label] of Object.entries(unit)) input.add(new Option(label,code));
      else{
        input.type='number'; input.step=unit==='st'?1:'any';
        add(cell,'span','',unit);
      }
      input.value=initial.inputs[k]??def??'';
      if(k==='nodarea'){
        row.hidden=true;
        const group=add(content,'div','area-choice');
        add(group,'strong','','Nodzoner · Tryckyta vid påle');
        const head=add(group,'div','area-head');
        for(const t of ['Modell','mm²','MPa','η'])add(head,'span','',t);
        areaTable=add(group,'div');
        areaNote=add(group,'p');
        if(model)button(group,'Automatiskt val',()=>{input.value='auto';input.oninput()});
      }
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
      input.oninput=e=>{
        clearTimeout(timer);
        if(k==='n_p'&&input.value==='1'&&automatic.h.checked){
          automatic.h.checked=false;
          fields.h.disabled=false;
          fields.h.value=570;
        }
        if(k==='lika_laster'&&input.value==='nej'&&last.lika_laster==='ja'){
          for(const key of ['R_Ed','R_SLS']){
            const individual=[1,2,3,4].map(i=>key+'_'+i);
            if(individual.every(id=>fields[id].valueAsNumber===defaults[id]))
              for(const id of individual)fields[id].value=fields[key].value;
          }
        }
        if(k==='lika'&&input.value==='nej'&&state?.values?.lika==='ja')
          for(const key of ['n','phi','lager','s','s_v'])fields[key+'_y'].value=fields[key].value;
        recordEdit(e?.target.type==='number'?e.target:null);
        conditions();
        pending(true);
        timer=setTimeout(send,choice?0:400);
      };
    }
    if(section.open){
      const stats=add(content,'div','stats');
      add(stats,'strong','','Beräknade mått');
      for(const [k,text] of Object.entries({kant_x:'Till gavel',kant_y:'Till långsida',d:'Effektiv höjd',z:'Fackverkshöjd',
        slope:'Sträva mot horisontalplan',angle:'Vinkel mellan trycksträva och dragband'})){
        const line=add(stats,'div','',text);
        notation(add(line,'span'),({kant_x:'e_x',kant_y:'e_y',slope:'θ_13',angle:'α_134'})[k]||k);
        linked(line,'dim:'+k);
        metrics[k]=add(line,'b');
      }
      angleInfo=add(content,'div','advice');
      angleInfo.setAttribute('aria-live','polite');
    }
    if(name==='Pelare / vägg'){
      topInfo=add(content,'p');
      nodeInfo=add(content,'p');
    }
    if(name==='Korgarmering'){
      cageInfo=add(content,'div','advice');
      cageInfo.setAttribute('aria-live','polite');
      add(content,'p','cage-note','Montagearmering. Ingår inte i dragbandens area.');
    }
    if(name==='Laster')loadInfo=add(content,'p');
    if(name==='Felslagning'){
      deltaInfo=add(content,'p');
      if(model)resetOffsets=button(content,'Nollställ felslagning',()=>{
        fields.delta.value=0;
        for(const field of offsets.querySelectorAll('input'))field.value=0;
        fields.delta.oninput();
      });
    }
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
    const field=fields.n_p.value==='1';
    asideTitle.lastChild.textContent=field?'Endast ritning':'Projektering';
    for(const name of ['Laster','Pelare / vägg','Felslagning','Sprickvidd (SLS)'])sections[name].hidden=field;
    sections.Bottenplatta.hidden=!field;
    for(const key of ['cc','u','t','d_g','lika','underst','phi','n','s','lager'])fields[key].closest('.field').hidden=field;
    for(const key of ['n_k_x','n_k_y'])fields[key].closest('.field').hidden=!field||fields.korg.value==='nej';
    for(const key of ['phi_extra','s_extra'])fields[key].closest('.field').hidden=fields.extra_ok.value==='nej';
    sections.Armering.querySelector('.bar-choice')?.toggleAttribute('hidden',field);
    sections.Korgarmering.querySelector('.cage-note').hidden=field;
    automatic.h.parentElement.hidden=field;
    fields.h.closest('.field').classList.toggle('dimension',!field);
    coverInfo.hidden=spacingInfo.hidden=angleInfo.hidden=edgeInfo.hidden=metrics.d.closest('.stats').hidden=field;
    nav.hidden=field;
    mode.hidden=field;
    if(field&&mode.value==='area'){
      mode.value='length';snapLabel.hidden=false;setMeasuring(false);
    }
    const four=fields.n_p.value==='4';
    const gapLabel=fields.paltyp.value==='stal'?'Fritt över tryckplåt':'Fritt över påltopp';
    fields.a_p.closest('.field').firstChild.textContent=gapLabel;
    fields.a_p.setAttribute('aria-label',gapLabel);
    const wall=four&&fields.typ.value==='vagg', spatial=four&&!wall;
    area.classList.toggle('four',four);
    for(const key of ['phi_k','s_k'])
      fields[key].closest('.field').hidden=fields.korg.value==='nej';
    if(field&&!automatic.n_k_x.checked&&!automatic.n_k_y.checked)fields.s_k.closest('.field').hidden=true;
    for(const key of ['phi_h','n_k'])
      fields[key].closest('.field').hidden=fields.sammanhallning.value==='nej';
    const common=fields.lika_laster.value==='ja';
    for(const key of ['R_Ed','R_SLS']){
      fields[key].closest('.field').hidden=!common;
      for(let i=1;i<=4;i++)fields[key+'_'+i].closest('.field').hidden=common||i>Number(fields.n_p.value);
    }
    const loadLabel=fields.typ.value==='vagg'?'Vägg ULS':'Pelare ULS';
    fields.N_Ed.closest('.field').firstChild.textContent=loadLabel;
    fields.N_Ed.setAttribute('aria-label',loadLabel);
    automatic.N_Ed.setAttribute('aria-label','Auto '+loadLabel);
    loadInfo.textContent=automatic.N_Ed.checked?
      'Auto: summan av pålreaktionerna i ULS.':
      'Egen last avser anliggningen. Övrig last, t.ex. från anslutande platta, fördelas inte i modellen. Stavkrafterna utgår från pålreaktionerna.';
    const linkedBars=fields.lika.value==='ja';
    fields.y_s.closest('.field').hidden=areaTable.parentElement.hidden=!spatial;
    fields.lika.closest('.field').hidden=fields.underst.closest('.field').hidden=!spatial;
    ySection.hidden=!spatial||linkedBars;
    fields.b_sprick_y.closest('.field').hidden=!spatial;
    fields.s_v_y.closest('.field').hidden=+fields.lager_y.value<=1;
    barTitle.textContent=field?'Täckskikt':wall?'Armering X per dragband':four?(linkedBars?'Armering X och Y':'Armering X'):'Armering';
    fields.c_sida.closest('.field').firstChild.textContent=spatial?'Täckskikt sidor X/Y':'Täckskikt sidor';
    fields.typ.disabled=!model;
    const individual=fields.felslagning.value==='individuell';
    offsets.hidden=!individual;
    if(resetOffsets)resetOffsets.hidden=fields.felslagning.value==='ingen';
    fields.delta.closest('label').hidden=fields.felslagning.value!=='symmetrisk';
    for(const [i,out] of [...offsets.querySelectorAll('output')].entries()){
      out.parentElement.hidden=!four&&i>=2;
      const d=state?.offsets?.[i];
      out.textContent=d?num(d.dr,1):'–';
      out.classList.toggle('bad',!!d?.outside);
    }
    fields.delta.closest('label').firstChild.textContent=four?'Utåt i x- och y-led':'Utåt per påle i x-led';
    fields.delta.setAttribute('aria-label',fields.delta.closest('label').firstChild.textContent);
    const deltaSymbol=fields.delta.closest('label').querySelector('.symbol');
    deltaSymbol.replaceChildren();notation(deltaSymbol,four?'Δ':'Δx');
    deltaInfo.hidden=fields.felslagning.value==='ingen';
    deltaInfo.textContent=individual?'Förskjutning i mm från teoretiskt läge. Övre noder, fundament och armering ligger kvar.':four?'Varje påle flyttas lika långt utåt i x och y efter höjdvalet.':'Båda pålarna flyttas utåt efter höjdvalet.';
    topInfo.textContent=wall?'Centrerad vägg längs Y, bᵧ = B. Två plana fackverk i X, ett per pålrad.':four?'Centrerad pelare. Övre noder: x = ±bₓ/4, y = ±bᵧ/4, djup t/2.':'Centrerad last, jämnt tryck. Övre noder: x = ±bₓ/4, djup t/2.';
    for(const [key,symbol] of Object.entries(four?{slope:'θ_15',angle:wall&&!individual?'α_156':'α_min'}:{slope:'θ_13',angle:individual?'α_min':'α_134'})){
      const span=metrics[key].previousElementSibling;
      span.replaceChildren();notation(span,symbol);
    }
    metrics.angle.parentElement.firstChild.textContent=spatial||individual?'Minsta vinkel mot dragband':'Vinkel mellan trycksträva och dragband';
    metrics.d.parentElement.firstChild.textContent=four?'Djup till dragband':'Effektiv höjd';
    fields.alpha_target.title=fields.alpha_target.closest('label').firstChild.title=spatial?
      'Önskad minsta vinkel mot dragbanden i x- och y-led före höjdavrundning och felslagning.':tips.alpha_target;
    fields.kant_x.closest('label').hidden=!automatic.L.checked;
    fields.kant_y.closest('label').hidden=!automatic.B.checked;
    fields.steg.closest('label').hidden=fields.alpha_target.closest('label').hidden=field||!automatic.h.checked;
    metrics.kant_x.parentElement.hidden=automatic.L.checked;
    metrics.kant_y.parentElement.hidden=automatic.B.checked;
    edgeInfo.textContent='Kantmått före felslagning.'+(automatic.h.checked?' Avrundning 0 ger exakt höjd.':'');
    const steel=fields.paltyp.value==='stal';
    for(const k of ['a_0','pallangd','verkningssatt']) fields[k].closest('label').hidden=steel;
    for(const k of ['profil','t_p','a_pl','t_pl']) fields[k].closest('label').hidden=!steel;
    diameter.hidden=!steel;
    steelInfo.hidden=!steel||field;
    fields.verkningssatt.closest('label').hidden=steel||field;
    fields.b_y.closest('label').hidden=fields.typ.value==='vagg';
    fields.s_v.closest('label').hidden=field||Number(fields.lager.value)<=1;
    fields.b_x.closest('label').firstChild.textContent=fields.typ.value==='vagg'?'Väggtjocklek':'Mått i x-led';
    fields.b_x.setAttribute('aria-label',fields.b_x.closest('label').firstChild.textContent);
  }
  function pending(busy){
    if(model){
      request=null;
      preview.replaceChildren();
      suggest.disabled=busy||!!state?.error||!!state?.transverse;
      save.disabled=jsonExport.disabled=exporter.disabled=busy;
      pdf.disable(busy||!!state?.warning||!!state?.error);
    }
    work.classList.toggle('busy',busy);
  }
  function inputs(){
    return Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,
      automatic[k]?.checked?null:k==='n_p'?Number(f.value):f.type==='number'?f.valueAsNumber:f.value]));
  }
  function restore(values,force=false){
    for(const [k,f] of Object.entries(fields)){
      if(automatic[k]){
        automatic[k].checked=values[k]==null;
        f.disabled=automatic[k].checked;
      }
      if(force||document.activeElement!==f) f.value=Number.isNaN(values[k])?'':values[k]??defaults[k]??'';
    }
  }
  const sameInputs=(a,b)=>Object.keys(a).every(k=>Object.is(a[k],b[k]));
  // Keep drafts local: a drag, reset or linked change may update several fields at once.
  const past=[],future=[];
  let current,editing,undo,redo;
  function snapshot(){
    return {inputs:inputs(),titel:title.value,projektuppgifter:model.get('projektuppgifter')};
  }
  function historyButtons(){
    undo.disabled=!past.length;
    redo.disabled=!future.length;
  }
  function resetHistory(){
    past.length=future.length=0;
    editing=null;
    current=snapshot();
    historyButtons();
  }
  function recordEdit(field){
    if(!model)return;
    const next=snapshot();
    if(sameInputs(current.inputs,next.inputs)&&current.titel===next.titel&&
       sameInputs(current.projektuppgifter,next.projektuppgifter))return;
    if(!field||editing!==field){
      past.push(current);
      if(past.length>100)past.shift();
    }
    editing=field;
    current=next;
    future.length=0;
    historyButtons();
  }
  function travel(back){
    const from=back?past:future,to=back?future:past;
    if(!from.length)return;
    clearTimeout(timer);
    submitted=null;
    editing=null;
    to.push(current);
    current=from.pop();
    restore(current.inputs,true);
    model.set('titel',current.titel);
    model.set('projektuppgifter',current.projektuppgifter);
    model.save_changes();
    projectInfo.sync();
    conditions();
    pending(true);
    send();
    historyButtons();
  }
  if(model){
    root.tabIndex=-1;
    undo=button(historyTools,'Ångra',()=>travel(true),PF.Undo2,true);
    redo=button(historyTools,'Gör om',()=>travel(false),PF.Redo2,true);
    historyTools.addEventListener('click',()=>root.focus({preventScroll:true}));
    undo.setAttribute('aria-keyshortcuts','Meta+Z Control+Z');
    redo.setAttribute('aria-keyshortcuts','Meta+Shift+Z Control+Shift+Z Control+Y');
    undo.title='Ångra (⌘Z / Ctrl+Z)';
    redo.title='Gör om (⇧⌘Z / Ctrl+Skift+Z)';
    resetHistory();
    root.addEventListener('focusout',()=>{editing=null});
    root.addEventListener('keydown',e=>{
      if(e.isComposing||e.altKey||!(e.metaKey||e.ctrlKey))return;
      const key=e.key.toLowerCase(),y=key==='y'&&e.ctrlKey&&!e.metaKey;
      if(key!=='z'&&!y)return;
      e.stopPropagation();
      if(e.target.closest('dialog,.glossary input,.project-info input')||e.target.isContentEditable)return;
      e.preventDefault();
      travel(!y&&!e.shiftKey);
    });
  }
  aside.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.target.type==='number'){
      editing=null;
      if(!timer)return;
      e.preventDefault();e.stopPropagation();
      clearTimeout(timer);
      send();
    }
  });
  function send(){
    timer=null;
    const next=inputs();
    for(const [k,val] of Object.entries(next)){
      if(Number.isNaN(val)){
        if(fields[k].closest('[hidden]')) next[k]=defaults[k];
        else {show({error:'Fyll i '+fields[k].getAttribute('aria-label').toLowerCase()+'.'});return}
      }
    }
    submitted=next;
    if(sameInputs(next,model.get('inputs'))){
      receive();
      return;
    }
    model.set('inputs',next);model.save_changes();
  }
  let last=initial.inputs;
  function table(){
    output.replaceChildren();
    if(!state||state.error) return;
    if(state.field){
      const body=reportTable(output,'',['Armering','Riktning','Antal','Ø [mm]','c/c [mm]']);
      function item(...cells){
        const row=add(body,'tr');
        for(const cell of cells)add(row,'td','',cell);
      }
      const v=state.values;
      for(const g of state.cages)item('Stående C-byglar',g.axis.toUpperCase(),g.offsets.length,num(v.phi_k),num(g.spacing,2));
      if(state.cage?.levels.length)item('Sammanhållning','Liggande',2*state.cage.levels.length,num(v.phi_h),'–');
      for(const g of state.mesh)item(g.extra?'Förstärkning ÖK':'Basnät ÖK',g.axis.toUpperCase(),'–',num(g.phi),num(g.step));
      return;
    }
    if(tab==='Beteckningar'){showNomenclature(output,state,report,{add,linked,notation});return}
    if((state.individual||state.four&&state.values.delta)&&['Kontroller','Beräkningar'].includes(tab))
      add(output,'p','','Bandkrafter avser de flyttade noderna. Armeringen ligger kvar i projekterade remsor. Överföring till dessa och eventuell excentricitet kontrolleras inte.');
    if(state.transverse)add(output,'p','warning',state.transverse);
    if(state.node_warning)add(output,'p','warning',state.node_warning);
    for(const b of Object.values(state.bands||{}))if(b.error)add(output,'p','warning',b.error);
    if(state.warning) add(output,'p','warning','Lokala kontroller saknas: '+state.warning);
    const {values:v,actual_cc:cc,angle_check:limits,members}=state;
    const {uls,sls}=state.loads;
    const angleStatus=limits.ok?'Inom intervallet':'Utanför intervallet';
    if(state.wall&&['Kontroller','Beräkningar'].includes(tab))
      add(output,'p','','Anliggningstrycket beräknas med halva vägglasten per pålrad. Lastöverföring längs väggen och tvärarmering i Y kontrolleras inte.');
    if(tab==='Beräkningar'){calculations();return}
    let headers,rows,keys=[],note='';
    if(tab==='Pålpositioner'){
      headers=['Påle','X [mm]','Y [mm]','ULS [kN]','SLS [kN]'];
      keys=Array.from({length:v.n_p},(_,i)=>'P'+(i+1));
      rows=keys.map((p,i)=>{
        const [x,y]=state.nodes['N'+(v.n_p+i+1)];
        return [p,num(x),num(y),num(uls.piles[i]),num(sls.piles[i])];
      });
      if(state.individual||v.tolerans){
        headers=['Påle','X₀','Y₀','Δx','Δy','Δr','X','Y','ULS [kN]','SLS [kN]'];
        rows.forEach((row,i)=>{
          const d=state.offsets[i];
          row.splice(1,0,...[...state.nominal[i],d.dx,d.dy,d.dr].map(x=>num(x,2)));
          if(d.outside){row.review=true;row[5]+=' > '+num(v.tolerans)}
        });
        note='Koordinater och förskjutningar i mm. X₀, Y₀ avser teoretiskt pålcentrum.';
        if(v.tolerans)note+=' Tolerans: Δr ≤ '+num(v.tolerans)+' mm.';
      }else if(v.delta){
        headers=['Påle','X₀ [mm]','Y₀ [mm]','X [mm]','Y [mm]','ULS [kN]','SLS [kN]'];
        rows.forEach((row,i)=>row.splice(1,0,...state.nominal[i].map(x=>num(x,3))));
        note='X₀, Y₀: teoretiskt läge. X, Y: med föreskriven felslagning. c/c '+num(v.cc)+' → '+num(cc)+' mm.';
      }
    }else if(tab==='Nodkrafter'){
      headers=['Nod','X [mm]','Y [mm]','Djup [mm]','Fz ULS [kN]','Fz SLS [kN]'];
      keys=Object.keys(state.nodes);
      rows=keys.map((key,i)=>[key,num(state.nodes[key][0]),num(state.nodes[key][1]),num(i<v.n_p?v.t/2:state.d),
        num(i<v.n_p?-uls.total/v.n_p:uls.piles[i-v.n_p]),i<v.n_p?'–':num(sls.piles[i-v.n_p])]);
      note='Djup från överkant. Positivt uppåt. Anliggningslasten i ULS antas jämnt fördelad på övre noder. I SLS visas endast pålreaktioner.';
    }else if(tab==='Stavkrafter'){
      headers=['Stav','Typ','Längd [mm]','Dim. ULS [kN]','Dim. SLS [kN]','Global ULS [kN]','Global SLS [kN]'];
      rows=members.map(m=>[m.start+'–'+m.end,m.uls>0?'Dragband':'Trycksträva',num(m.length),num(m.uls),num(m.sls),...[m.uls_global,m.sls_global].map(x=>x==null?'–':num(x))]);
      keys=members.map((_,i)=>'M'+i);
      note='Drag positivt, tryck negativt. Dim.: lokal nodjämvikt, största ändbehov per band. Global: minsta kvadratmetoden med reaktioner i övre noder i stället för övre strävor.';
    }else if(tab==='Vinklar'){
      headers=['Nod','Mot horisontalplanet','Mot dragbandet','Målvinkel α','Råd för α','Status'];
      keys=state.angles.map((pair,i)=>state.four?'joint:'+pair.joint:'M'+i);
      rows=state.angles.map(pair=>['N'+pair.joint[1],'θ_'+pair.strut+' = '+pair.slopeLabel,
        'α_'+pair.joint+' = '+pair.angleLabel,v.h==null?num(v.alpha_target,2)+'°':'–',state.angle_range,
        state.four||state.individual?(pair.ok?'Inom intervallet':'Utanför intervallet'):angleStatus]);
      note=state.individual?'θ mäts mot horisontalplanet, α mot dragbandet vid respektive pålnod.':state.wall?'θ₁₅ = α₁₅₆ eftersom sträva och dragband ligger i samma vertikalplan.':state.four?'θ₁₅: lutning för N1–N5. α₁₅₆: vinkeln N1–N5–N6 vid N5. Målvinkeln avser den minsta vinkeln mot dragbanden.':'θ₁₃: lutning för N1–N3. α₁₃₄: vinkeln N1–N3–N4, mätt vid N3. Här ligger sträva och dragband i samma vertikalplan.';
      note+=v.h==null?' Höjd före avrundning: '+num(state.h0)+' mm.':' Vald höjd: '+num(state.h)+' mm.';
    }else{
      headers=['Kontroll','Villkor','Behov','Gräns / valt','Enhet','Utnyttjande','Status'];
      const controls=reportChecks(state);
      rows=controls.map(c=>Object.assign([c.name,c.expr,c.a,c.b,c.unit,c.percent,c.status],{ref:c.ref,group:c.group||'Geometri',review:c.ok===null}));
      keys=controls.map(c=>c.key);
      note='Lokal nodjämvikt. Pålavstånd och vinkelintervall är rekommendationer. Minimiarmering, förankring och strävor i fält ingår inte.';
      if(state.four)note='Lokala kontroller med antagna tryckytor, inte hela nodens spänningstillstånd. Minimiarmering, förankring och strävor i fält ingår inte. '+areaTips[state.area_model];
      if(state.steel) note+=' Hela tryckplattan antas verksam. Rör och platta kontrolleras inte.';
    }
    const tbl=add(output,'table'),head=add(add(tbl,'thead'),'tr');
    for(const t of headers) add(head,'th','',t);
    const body=add(tbl,'tbody');
    rows.forEach((r,i)=>{
      if(state.four&&r.group&&r.group!==rows[i-1]?.group)
        add(add(body,'tr'),'th','group',r.group).colSpan=headers.length;
      const row=add(body,'tr',r.review?'review':['Uppfyller inte','Utanför intervallet'].includes(r.at(-1))?'fail':'');
      r.forEach((cell,j)=>{
        const td=add(row,'td');
        if(tab==='Vinklar'&&(j===1||j===2)){notation(td,cell);return}
        if(j!==1||!r.ref){td.textContent=cell;return}
        const info=report.find(item=>item.id===r.ref);
        const btn=button(td,cell,()=>openCalculation(r.ref));
        btn.replaceChildren();notation(btn,cell);
        btn.title=info.name+' · '+info.source;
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
    if(state?.field!==next.field||state?.four!==next.four||state?.wall!==next.wall){chosen=0;detail.hidden=true;area.classList.remove('split')}
    state=next;
    pending(false);
    cageInfo.replaceChildren();
    if(next.field){
      for(const g of next.cages)add(cageInfo,'div','',g.axis.toUpperCase()+': '+g.offsets.length+' st · c/c '+num(g.spacing,2)+' mm');
      if(next.cage?.levels.length)add(cageInfo,'div','','Liggande par från UK: '+next.cage.levels.map(y=>num(y,1)).join(' / ')+' mm');
    }else if(next.cage){
      const {axis,offsets,spacing,levels}=next.cage;
      if(offsets.length)add(cageInfo,'div','',offsets.length+' stående i '+axis.toUpperCase()+' · c/c '+num(spacing,2)+' mm');
      if(levels.length)add(cageInfo,'div','',2*levels.length+' liggande · '+levels.map(z=>num(z,1)).join(' / ')+' mm från UK');
      add(cageInfo,'div','','UK bärarmering: '+num(next.bands?.[next.values.underst].c??next.check.c,2)+' mm');
    }
    showAreas();
    conditions();
    for(const k of Object.keys(automatic)){
      const value=autoValue(next,k);
      if(automatic[k].checked) fields[k].value=value==null?'':Number(value.toFixed(4));
    }
    ruler.disabled=!scene||!!next.error;
    if(next.error){
      setMeasuring(false);
      detail.hidden=true;area.classList.remove('split');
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
    if(next.field){
      diameter.lastChild.textContent=num(spacing.dimension)+' mm';
      scene?.update(next);layers();table();return;
    }
    state=reportState(next);
    const {angles}=state;
    angleInfo.textContent=(limits.ok?'Inom':'Utanför')+' rekommenderat intervall '+state.angle_range+'.';
    if(next.individual||next.four&&!next.wall) angleInfo.textContent='Största vinkel: '+state.max_label+' · '+angleInfo.textContent;
    angleInfo.classList.toggle('bad',!limits.ok);
    report=calculationRows(state);
    diameter.lastChild.textContent=num(spacing.dimension)+' mm';
    const basis=next.steel?v.profil:spacing.factor+' × '+num(spacing.dimension,3)+' mm';
    spacingInfo.textContent=(spacing.ok?'Minst ':'Under riktvärdet ')+num(spacing.minimum,3)+' mm ('+basis+')';
    spacingInfo.title=next.steel?spacing.source:'Faktor: '+spacing.source+'. Modellval: pålsidan.';
    spacingInfo.classList.toggle('bad',!spacing.ok);
    fields.cc.classList.toggle('bad',!spacing.ok);
    fields.cc.classList.toggle('good',spacing.ok);
    if(next.four){
      coverInfo.replaceChildren();
      for(const [axis,b] of Object.entries(next.bands)){
        add(coverInfo,'div','',axis.toUpperCase()+': d = '+num(b.d,2)+' · TB = '+num(b.side_cover,2)+' · b = '+num(b.strip,2)+' mm');
        if(b.error)add(coverInfo,'p','warning',b.error);
      }
      coverInfo.classList.toggle('bad',Object.values(next.bands).some(b=>!b.fits));
      fields.c_sida.classList.toggle('bad',Object.values(next.bands).some(b=>b.side_cover<v.c_sida));
      const y=next.bands.y;
      fields.s_y.classList.toggle('bad',!!y&&y.a_h<y.free);
      fields.s_v_y.classList.toggle('bad',!!y&&y.s_v<y.free);
    }else{
      coverInfo.textContent='Täckskikt sidor: '+num(next.side_cover)+' mm. Böjsnitt: '+num(next.strip)+' mm.';
      coverInfo.classList.toggle('bad',next.side_cover<v.c_sida);
      fields.c_sida.classList.toggle('bad',next.side_cover<v.c_sida);
    }
    nodeInfo.textContent=next.four?'N1–N4: (±'+num(v.b_x/4)+'; ±'+num(next.nodes.N3[1])+') mm, '+num(v.t/2)+' mm under överkant.':
      'N1: x = '+num(next.nodes.N1[0])+' mm. N2: x = '+num(next.nodes.N2[0])+
      ' mm. Båda ligger '+num(next.values.t/2)+' mm under överkant.';
    for(const [k,b] of Object.entries(metrics)){
      b.textContent=k==='angle'?state.angle_label:k==='slope'?angles[0].slopeLabel:num(next[k]??v[k])+' mm';
    }
    metrics.angle.classList.toggle('bad',next.angle<limits.minimum||next.angle>limits.maximum);
    metrics.angle.classList.toggle('below',v.h==null&&next.angle+1e-8<v.alpha_target);
    fields.s.classList.toggle('bad',next.values.s-next.values.phi<(next.free??next.bands.x.free));
    fields.s_v.classList.toggle('bad',next.values.s_v<(next.free??next.bands.x.free));
    scene?.update(state);layers();showNode();table();
  }
  function loadProject(){
    clearTimeout(timer);
    timer=submitted=null;
    projectInfo.sync();
    receive();
    resetHistory();
  }
  function receive(){
    // A previous response may arrive while typing or after the next send.
    const calculated=model.get('calculated_inputs');
    if(timer||!sameInputs(submitted||model.get('inputs'),calculated))return;
    const external=!submitted&&!sameInputs(current.inputs,calculated);
    submitted=null;
    if(!editing||editing.type==='number')title.value=model.get('titel');
    last=calculated;
    restore(last,external);
    if(external)resetHistory();
    show(model.get('result'));
  }
  function custom(msg,buffers){
    if(msg.pdf_request) pdf.reply(msg,buffers);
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
    projectInfo.dispose();
    model?.off('change:response',receive);
    model?.off('msg:custom',custom);
    scene?.dispose();root.remove();
  };
}

export default {
  render({el,model}){
    return mount(el,Object.fromEntries(['schema','inputs','result','titel','projektuppgifter'].map(k=>[k,model.get(k)])),model);
  }
};
