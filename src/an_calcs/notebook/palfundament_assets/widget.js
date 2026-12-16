function num(value, decimals=1){
  return value.toLocaleString('sv-SE',{maximumFractionDigits:decimals});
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
  let save,exporter, timer;
  if(model) {
    button(actions,'Öppna',()=>upload.click(),PF.FolderOpen);
    save=button(actions,'Spara',()=>download(JSON.stringify({
      format:'palfundament-1',titel:title.value,inputs:model.get('inputs')
    },null,2),'application/json','.json'),PF.Save);
    exporter=button(actions,'Exportera HTML',()=>model.send({action:'html'}),PF.Download);
  } else button(actions,'Spara projekt',()=>download(JSON.stringify({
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
  let view='3D', tab='Pålpositioner', scene, state;
  function tabs(parent,choices,action){
    for(const text of choices){
      const btn=button(parent,text,()=>{
        for(const b of parent.children) b.classList.toggle('active',b===btn);
        action(text);
      });
      if(parent.children.length===1) btn.classList.add('active');
    }
  }
  tabs(views,['3D','Plan','Snitt X','Snitt Y'],text=>{view=text;scene?.show(view)});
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
  const flags={Betong:true,Fackverk:true,Armering:true,Mått:true,Krafter:false,Vinklar:false};
  for(const name in flags){
    const lab=add(toolbar,'label'), cb=add(lab,'input');
    cb.type='checkbox';cb.checked=flags[name];
    lab.append(name);
    cb.onchange=()=>{flags[name]=cb.checked;layers()};
  }
  const op=add(toolbar,'label','opacity','Opacitet');
  const slider=add(op,'input'), value=add(op,'span');
  slider.type='range';slider.value=20;slider.oninput=layers;
  function layers(){
    value.textContent=slider.value+' %';
    legend.hidden=!flags.Fackverk;
    scene?.layers(flags,Number(slider.value)/100);
  }
  const nav=add(work,'div','tabs results');
  tabs(nav,['Pålpositioner','Nodkrafter','Stavkrafter','Vinklar','Kontroller'],text=>{tab=text;table()});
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
  const fields={}, metrics={};
  let nodeInfo;
  for(const [name,items] of Object.entries(initial.schema)){
    const section=add(aside,'details');
    section.open=name==='Grundgeometri';
    add(section,'summary','',name).prepend(PF.createElement(PF.ChevronDown));
    const content=add(section,'div','fields');
    if(section.open){
      const row=add(content,'div','field','Antal pålar');
      add(row,'span','fixed','2');
    }
    for(const [k,text,def,unit] of items){
      const row=add(content,'label','field');
      const caption=add(row,'span','',text);
      if(k==='alpha_target'){
        caption.append(' α');add(caption,'sub','','target');
      }
      const cell=add(row,'div','cell');
      const choice=typeof unit==='object';
      const input=add(cell,choice?'select':'input');
      fields[k]=input;
      if(choice) for(const [code,label] of Object.entries(unit)) input.add(new Option(label,code));
      else{
        input.type='number'; input.step=unit==='st'?1:'any';
        add(cell,'span','',unit);
      }
      input.value=initial.inputs[k]??def;
      input.disabled=!model;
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
      for(const [k,text] of Object.entries({length:'Längd',width:'Bredd',h:'Fundamenthöjd h',z:'Fackverkshöjd z',angle:'Nodvinkel α'})){
        const line=add(stats,'div','',text);
        metrics[k]=add(line,'b');
      }
    }
    if(name==='Pelare / vägg'){
      add(content,'p','','Centrerad last, jämnt tryck. Övre noder: x = ±bₓ/4, djup t/2.');
      nodeInfo=add(content,'p');
    }
    if(name==='Pålreaktioner') add(content,'p','','Samma vertikala reaktion på båda pålarna i respektive lastfall.');
    if(name==='Felslagning') add(content,'p','','Båda pålarna flyttas utåt efter höjdvalet.');
    if(name==='Fundament') add(content,'p','','Kantmått före felslagning. Avrundning 0 ger exakt höjd.');
    if(name==='Armering') add(content,'p','','Första lagret på påltopp, 100 mm över underkant. Böjar visas schematiskt.');
  }
  function conditions(){
    fields.b_y.closest('label').hidden=fields.typ.value==='vagg';
    fields.s_v.closest('label').hidden=Number(fields.lager.value)<=1;
    fields.b_x.closest('label').firstChild.textContent=fields.typ.value==='vagg'?'Väggtjocklek':'Mått i x-led';
  }
  function pending(busy){
    if(model) save.disabled=exporter.disabled=busy;
    work.classList.toggle('busy',busy);
  }
  function inputs(){
    return Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.type==='number'?f.valueAsNumber:f.value]));
  }
  function send(){
    const next=inputs();
    for(const [k,val] of Object.entries(next)){
      if(Number.isNaN(val)){
        if(fields[k].closest('label').hidden) next[k]=initial.inputs[k];
        else {show({error:'Fyll i '+fields[k].closest('label').firstChild.textContent.toLowerCase()+'.'});return}
      }
    }
    model.set('inputs',next);model.save_changes();
    if(Object.keys(next).every(k=>next[k]===last[k])) show(model.get('result'));
  }
  let last=initial.inputs;
  upload.onchange=async()=>{
    try{
      const data=JSON.parse(await upload.files[0].text());
      if(data.format!=='palfundament-1'||typeof data.titel!=='string'||
        !Object.keys(fields).every(k=>typeof data.inputs[k]===typeof initial.inputs[k])) throw Error();
      clearTimeout(timer);
      for(const k in fields) fields[k].value=data.inputs[k];
      title.value=data.titel;title.onchange();conditions();pending(true);send();
    }catch{window.alert('Kunde inte öppna projektet. Kontrollera JSON-filen.')}
    upload.value='';
  };
  function table(){
    output.replaceChildren();
    if(!state||state.error) return;
    const {values:v,actual_cc:cc,angle,members,checks,free}=state;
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
      headers=['Nod','Målvinkel','Mot dragband','Mot horisontalplan'];
      keys=['M0','M1'];
      rows=['N3','N4'].map(k=>[k,num(v.alpha_target,2)+'°',num(angle,2)+'°',num(angle,2)+'°']);
      note='Höjd före avrundning: '+num(state.h0)+' mm.';
    }else{
      headers=['Kontroll','Behov','Gräns / valt','Enhet','Utnyttjande','Status'];
      rows=checks.map(r=>r.slice());
      keys=['P1','M0','M2','column','M3','M3','M3'];
      const gaps=[['Fritt i sidled',v.s-v.phi]];
      if(v.lager>1) gaps.push(['Fritt mellan lager',v.s_v]);
      for(const [text,gap] of gaps) rows.push([text,num(free),num(gap),'mm','',gap>=free?'Uppfyller':'Uppfyller inte']);
      note='Symmetri: samma kontroll för P1 och P2. Minimiarmering, förankring och strävor i fält ingår inte.';
    }
    const tbl=add(output,'table'),head=add(add(tbl,'thead'),'tr');
    for(const t of headers) add(head,'th','',t);
    const body=add(tbl,'tbody');
    rows.forEach((r,i)=>{
      const row=add(body,'tr',r.at(-1)==='Uppfyller inte'?'fail':'');
      for(const cell of r) add(row,'td','',cell);
      if(keys[i]){
        row.dataset.key=keys[i];
        row.onmouseenter=()=>highlight(keys[i]);
        row.onmouseleave=()=>highlight('');
      }
    });
    if(note) add(output,'p','',note);
  }
  function show(next){
    state=next;
    pending(false);
    conditions();
    if(next.error){
      if(model) save.disabled=exporter.disabled=true;
      message.hidden=false;message.textContent=next.error;
      nodeInfo.textContent='';
      for(const b of Object.values(metrics)) b.textContent='–';
      host.style.visibility='hidden';table();return;
    }
    message.hidden=true;host.style.visibility='';
    nodeInfo.textContent='N1: x = '+num(next.nodes.N1[0])+' mm. N2: x = '+num(next.nodes.N2[0])+
      ' mm. Båda ligger '+num(next.values.t/2)+' mm under överkant.';
    for(const [k,b] of Object.entries(metrics)) b.textContent=k==='angle'?num(next.angle,2)+'°':num(next[k])+' mm';
    metrics.angle.classList.toggle('below',next.angle+1e-8<next.values.alpha_target);
    fields.s.classList.toggle('bad',next.values.s-next.values.phi<next.free);
    fields.s_v.classList.toggle('bad',next.values.s_v<next.free);
    scene?.update(next);table();
  }
  function receive(){
    last=model.get('inputs');
    for(const [k,f] of Object.entries(fields)) if(document.activeElement!==f) f.value=last[k];
    show(model.get('result'));
  }
  function custom(msg){if(msg.html) download(msg.html,'text/html','.html')}
  model?.on('change:response',receive);
  model?.on('msg:custom',custom);
  show(initial.result);
  return ()=>{
    clearTimeout(timer);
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
