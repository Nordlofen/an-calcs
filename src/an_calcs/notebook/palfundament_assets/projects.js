function projectMenu({root,model,add,button,title,upload,receive}){
  const info=add(root,'div','project-info');
  const status=add(info,'span');
  status.setAttribute('role','status');
  const copy=button(info,'Kopiera projekt + key',async()=>{
    const args=model.get('storage').arguments;
    try{
      await navigator.clipboard.writeText(args);
      copy.title='Kopierat';
    }catch{
      fallback.hidden=false;fallback.value=args;fallback.select();
    }
  },PF.Copy,true);
  const fallback=add(info,'input');
  fallback.readOnly=true;
  fallback.setAttribute('aria-label','Argument för Palfundament');
  let dirty=false;
  function updateInfo(){
    const storage=model.get('storage');
    info.hidden=!storage;
    fallback.hidden=true;
    copy.title='Kopiera projekt + key';
    status.title=storage?.path||'';
    status.textContent=storage?'Projekt: '+storage.name+' · Fall: '+storage.key+(dirty?' · Osparat':''):'';
  }
  function edited(){dirty=true;updateInfo()}
  model.on('change:inputs',edited);
  model.on('change:projektuppgifter',edited);
  model.on('change:titel',edited);
  model.on('change:storage',updateInfo);
  updateInfo();

  const dialog=add(root,'dialog','project-dialog');
  const caption=add(dialog,'strong');
  const project=add(dialog,'label','','Projekt');
  const files=add(project,'select');
  const filename=add(project,'input');
  filename.placeholder='Ange projektnamn';
  const cases=add(dialog,'div','project-cases');
  add(cases,'span','','Fall (key)');
  const keys=add(cases,'select');
  const key=add(cases,'input');
  key.placeholder='Ange fallnamn';key.maxLength=200;
  const rename=button(cases,'Byt namn på sparat fall',()=>{
    key.value=keys.value;
    key.hidden=false;
    renaming=true;
    refresh();
    key.select();
  },PF.Pencil,true);
  const remove=button(cases,'Ta bort sparat fall',()=>{
    if(confirm('Ta bort det sparade fallet ”'+keys.value+'” från '+files.value+'? Arbetsvyn ligger kvar.'))
      command('delete_saved_case',{state_file:files.value,key:keys.value,confirmed:true});
  },PF.Trash2,true);
  for(const [field,name] of [[files,'Välj projekt'],[filename,'Projektfil'],[keys,'Välj sparat fall'],[key,'key']])
    field.setAttribute('aria-label',name);
  const error=add(dialog,'p','warning');
  error.setAttribute('role','alert');
  const actions=add(dialog,'div','project-actions');
  const browse=button(actions,'Importera JSON',()=>upload.click(),PF.FolderOpen);
  button(actions,'Avbryt',()=>{
    if(renaming){renaming=false;refresh()}
    else dialog.close();
  });
  const submit=button(actions,'Spara',()=>apply());
  let saving,renaming,choices,request;
  function refresh(){
    filename.hidden=!!files.value||!saving;
    keys.hidden=!files.value||renaming;
    key.hidden=!renaming&&(!saving||!!keys.value);
    rename.hidden=remove.hidden=renaming||!keys.value;
    files.disabled=renaming;
    submit.disabled=!saving&&!keys.value;
    submit.textContent=renaming?'Byt namn':saving?'Spara':'Öppna';
    submit.title=submit.textContent;
    submit.setAttribute('aria-label',submit.textContent);
    error.textContent='';
  }
  function showKeys(selected){
    const list=choices.find(c=>c.state_file===files.value)?.keys||[];
    keys.replaceChildren(...list.map(k=>new Option(k,k)));
    if(saving) keys.prepend(new Option('Nytt fall…',''));
    keys.value=list.includes(selected)?selected:saving?'':list[0]||'';
    key.value=selected||'';
    refresh();
  }
  files.onchange=()=>{
    const name=saving?(key.hidden?'':key.value.trim())||title.value:'';
    filename.value='';
    showKeys(name);
  };
  keys.onchange=()=>{key.value='';refresh();if(!key.hidden) key.focus()};
  dialog.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();submit.click()}
  };
  dialog.oncancel=e=>{if(request) e.preventDefault()};
  upload.onchange=async()=>{
    try{
      const document=JSON.parse(await upload.files[0].text());
      command('import_json',{document});
    }catch{error.textContent='Kunde inte läsa JSON-filen.'}
    upload.value='';
  };
  function command(action,params={}){
    if(request) return;
    if(dirty&&(action==='open_case'||action==='import_json')&&
       !confirm('Öppna ett annat fall och lämna osparade ändringar?')) return;
    request={action,project_request:crypto.randomUUID(),...params};
    error.textContent='';
    dialog.inert=true;
    for(const field of dialog.querySelectorAll('input,select,button')) field.disabled=true;
    model.send(request);
  }
  function apply(){
    const state_file=files.value||filename.value.trim();
    const name=keys.value||key.value.trim();
    if(!state_file||!name){error.textContent='Ange både projekt och fall.';return}
    if(renaming) command('rename_saved_case',{state_file,key:name,new_key:key.value.trim()});
    else command(saving?'save':'open_case',{state_file,key:name});
  }
  function open(save){
    saving=save;renaming=false;
    files.replaceChildren();
    keys.replaceChildren();
    filename.value=key.value='';
    refresh();
    caption.textContent=saving?'Spara projekt':'Öppna projekt';
    dialog.setAttribute('aria-label',caption.textContent);
    browse.hidden=saving;
    dialog.showModal();
    command('save_choices');
  }
  function reply(msg){
    if(request?.project_request!==msg.project_request) return;
    const {action,key:requested,state_file}=request;
    request=null;dialog.inert=false;
    for(const field of dialog.querySelectorAll('input,select,button')) field.disabled=false;
    refresh();
    if(msg.error){
      if(msg.conflict&&confirm(msg.error)) command('save',{key:requested,state_file,overwrite:true});
      else error.textContent=msg.error;
      return;
    }
    if(msg.choices){
      choices=saving?msg.choices:msg.choices.filter(c=>c.keys.length);
      const storage=model.get('storage');
      files.replaceChildren(...choices.map(c=>new Option(c.name,c.state_file)));
      if(saving) files.prepend(new Option('Nytt projekt…',''));
      else if(!choices.length) files.add(new Option('Inga sparade projekt',''));
      const known=choices.find(c=>c.path===storage?.path);
      files.value=known?.state_file||(saving?'':choices[0]?.state_file||'');
      filename.value=storage?.state_file||'';
      showKeys(storage?.key||(saving?title.value:''));
      (filename.hidden?files:filename).focus();
    }else if(msg.keys){
      choices.find(c=>c.state_file===files.value).keys=msg.keys;
      renaming=false;
      showKeys(msg.renamed_key||'');
    }else{
      dialog.close();
      if(action==='open_case'||action==='import_json') receive();
      dirty=false;
      updateInfo();
    }
  }
  return {open,reply,dispose(){
    model.off('change:storage',updateInfo);
    model.off('change:inputs',edited);
    model.off('change:projektuppgifter',edited);
    model.off('change:titel',edited);
    dialog.close();
  }};
}

function projectFields(aside,model,initial,title,add,recordEdit){
  const section=add(aside,'details');
  add(section,'summary','','Projektuppgifter').prepend(PF.createElement(PF.ChevronDown));
  const box=add(section,'div','project-fields');
  const fields={};
  for(const [key,label] of Object.entries({projekt:'Projektnamn',projektnr:'Projektnummer',titel:'Fundamentbeteckning',
    projektskede:'Projektskede',berakningsansvarig:'Beräkningsansvarig',revision:'Revision',datum:'Datum',
    kommentar_projektering:'Kommentar projekteringsunderlag',kommentar_berakning:'Kommentar beräkningsunderlag'})){
    const row=add(box,'label','',label);
    const comment=key.startsWith('kommentar_');
    const stage=key==='projektskede';
    const input=fields[key]=add(row,stage?'select':comment?'textarea':'input');
    if(stage){
      input.setAttribute('aria-label',label);
      input.add(new Option('Ej angivet',''));
      for(const name of ['Programhandling','Systemhandling','Bygghandling'])input.add(new Option(name,name));
      input.disabled=!model;
    }else{
      input.maxLength=comment?160:key==='titel'?title.maxLength:80;
      input.readOnly=!model;
    }
    if(key==='datum')input.type='date';
    input.oninput=e=>{
      if(key==='titel'){
        title.value=input.value;
        recordEdit(input);
        return;
      }
      model.set('projektuppgifter',{...model.get('projektuppgifter'),[key]:input.value});
      recordEdit(e&&!stage?input:null);
      model.save_changes();
    };
  }
  const auto=add(box,'label','auto');
  const cb=add(auto,'input');
  cb.type='checkbox';cb.disabled=!model;
  auto.append('Automatiskt datum vid export');
  cb.onchange=()=>{
    const now=new Date();
    fields.datum.value=cb.checked?'':new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
    fields.datum.oninput();
    sync();
    if(!cb.checked)fields.datum.focus();
  };
  function sync(){
    const data=model?.get('projektuppgifter')||initial.projektuppgifter||{};
    title.value=fields.titel.value=model?.get('titel')??initial.titel;
    for(const [k,input] of Object.entries(fields)){
      if(k!=='titel'&&input.value!==(data[k]||''))input.value=data[k]||'';
    }
    cb.checked=fields.datum.disabled=!data.datum;
  }
  fields.titel.onchange=()=>{title.onchange();sync()};
  title.oninput=()=>{fields.titel.value=title.value;recordEdit(title)};
  fields.datum.onchange=sync;
  model?.on('change:projektuppgifter',sync);
  model?.on('change:titel',sync);
  sync();
  return {sync,dispose(){
    model?.off('change:projektuppgifter',sync);
    model?.off('change:titel',sync);
  }};
}

function pdfDialog({root,actions,model,add,button,download}){
  const dialog=add(root,'dialog','project-dialog pdf-dialog');
  const open=button(actions,'Exportera PDF',()=>{
    const field=model.get('inputs').n_p===1;
    for(const item of select.options)item.hidden=item.disabled=field&&item.value!=='projektering';
    if(field)select.value='projektering';
    select.onchange();
    dialog.showModal();
  },PF.FileDown);
  add(dialog,'strong','','Exportera PDF');
  const select=add(add(dialog,'label','','Underlag'),'select');
  const options={bada:'Båda i samma PDF',projektering:'Projekteringsunderlag · A3',berakning:'Beräkningsunderlag · A4'};
  for(const [key,label] of Object.entries(options)) add(select,'option','',label).value=key;
  const option=add(dialog,'label','appendix');
  const appendix=add(option,'input');
  appendix.type='checkbox';appendix.checked=true;
  option.append('Inkludera nomenklatur');
  select.onchange=()=>{option.hidden=select.value==='projektering'};
  const status=add(dialog,'output');
  const buttons=add(dialog,'div','project-actions');
  const close=button(buttons,'Avbryt',()=>dialog.close());
  let pending=false,request,filename;
  dialog.oncancel=e=>{if(request)e.preventDefault()};
  function disable(busy){
    pending=busy;
    open.disabled=submit.disabled=busy||!!request;
    close.disabled=select.disabled=!!request;
    appendix.disabled=!!request;
  }
  const submit=button(buttons,'Ladda ner',()=>{
    const meta={nomenklatur:appendix.checked};
    const underlag=select.value,titel=model.get('titel');
    filename=titel+'-'+({bada:'Underlag',projektering:'Projekteringsunderlag',berakning:'Beräkningsunderlag'})[underlag];
    request=crypto.randomUUID();
    disable(pending);
    status.className='';status.textContent='Skapar PDF…';
    model.send({action:'pdf',pdf_request:request,inputs:model.get('inputs'),titel,underlag,meta});
  },PF.Download);
  function reply(msg,buffers){
    if(msg.pdf_request!==request)return;
    request=null;
    disable(pending);
    if(msg.error||!buffers?.length){
      status.className='warning';status.textContent=msg.error||'Ingen PDF mottogs.';
      return;
    }
    status.textContent='';
    download(buffers[0],'application/pdf','.pdf',filename);
    dialog.close();
  }
  return {disable,reply};
}
