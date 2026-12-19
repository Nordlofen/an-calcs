function num(value, decimals=1){
  return value.toLocaleString('sv-SE',{maximumFractionDigits:decimals});
}

function reportState(next){
  const limits=next.angle_check;
  const formatAngle=x=>{
    const rounded=Number(x.toFixed(2));
    const precision=x!==rounded&&[limits.minimum,55,limits.maximum].includes(rounded)?10:2;
    return num(x,precision)+'°';
  };
  const angles=next.angles.map(pair=>({...pair,ok:pair.ok??(pair.alpha>=limits.minimum&&pair.alpha<=limits.maximum),slopeLabel:formatAngle(pair.theta),angleLabel:formatAngle(pair.alpha)}));
  return {...next,angles,angle_range:limits.minimum+'–'+limits.maximum+'°',angle_label:formatAngle(next.angle),
    max_label:next.angle_max==null?'':formatAngle(next.angle_max)};
}

// Use the same MathML template for the symbolic and numerical expressions.
function mathNode(tag,...children){
  const node=document.createElementNS('http://www.w3.org/1998/Math/MathML',tag);
  node.append(...children);
  return node;
}

function mathExpression(expr,values={}){
  if(Array.isArray(expr)) return mathNode('mrow',...expr.map(x=>mathExpression(x,values)));
  if(typeof expr==='object') return mathNode(expr.tag,...expr.args.map(x=>mathExpression(x,values)));
  const row=document.createDocumentFragment();
  for(const token of expr.match(/[\p{L}]+(?:_[\p{L}\d,]+)?′?|\d+(?:[ \u00a0]\d{3})*(?:,\d+)?|\S/gu)){
    if(Object.hasOwn(values,token)&&typeof values[token]==='number'){
      const x=values[token];
      row.append(mathNode('mn',num(x,Math.abs(x)<.1?9:4)+(/^(?:β$|[αθγ]_(target|\d+)$)/.test(token)?'°':'')));
    }else if(/^\d/.test(token)){
      row.append(mathNode('mn',token));
    }else if(token.includes('_')){
      const [base,index]=token.split('_');
      row.append(mathNode('msub',mathNode('mi',base),mathNode('mi',index)));
    }else if(/^\p{L}/u.test(token)){
      row.append(mathNode('mi',token));
    }else row.append(mathNode('mo',token));
  }
  return row;
}

function resultNumber(value,unit,id){
  const fixed={'MPa':2,'kN':1,'mm²':0,'°':2,'%':3};
  const digits=id?.startsWith('w_k')?3:fixed[unit];
  if(digits==null) return num(value,Math.abs(value)<.1?9:2);
  return value.toLocaleString('sv-SE',{minimumFractionDigits:digits,maximumFractionDigits:digits});
}

// Governing angle in each band direction: least margin to either limit.
function criticalAngles(state){
  const {minimum,maximum}=state.angle_check;
  const margin=p=>Math.min(p.alpha-minimum,maximum-p.alpha);
  const pairs=new Map();
  for(const p of state.angles){
    const key=p.axis||'x';
    if(!pairs.has(key)||margin(p)<margin(pairs.get(key)))pairs.set(key,p);
  }
  return [...pairs.values()];
}

function calculationRows(state,pdf=null){
  const {values:v,spacing:p,numbers:q,check}=state;
  const {uls,sls}=state.loads;
  const rows=[];
  let vals={...v,...q,'ϕ':v.phi,m:v.lager,'Δx':v.delta,'α_target':v.alpha_target,
    a_0:state.a,B:state.width,L:state.length,h:state.h,d:state.d,z:state.z,b_y:state.by,
    e_x:v.kant_x,e_y:v.kant_y,s_p:v.cc,s_f:state.actual_cc,'Δh':v.steg,'ϕ_k':v.phi_k,'Δ':v.delta,
    C_Ed:check.C_Ed,T_Ed:check.T_Ed,T_SLS:check.T_SLS,'γ_C':q?.gamma_c,'γ_S':q?.gamma_s,'α_cc':q?.alpha_cc};
  const frac=(a,b)=>({tag:'mfrac',args:[[a],[b]]});
  const pow=(a,b)=>({tag:'msup',args:[[a],[b]]});
  const root=a=>({tag:'msqrt',args:[a]});
  const stack=(...lines)=>({tag:'mtable',args:lines.map(line=>({
    tag:'mtr',args:[{tag:'mtd',args:[line]}]
  }))});
  let group, suffix='';
  function row(id,name,symbol,rhs,value,unit,source,substitution){
    const formula=rhs?[symbol+' = ',rhs]:symbol;
    const result=value==null?'–':id==='rho_eff'?resultNumber(value*100,'%')+' %':id==='angle'&&!state.individual?state.angle_label:resultNumber(value,unit,id)+(unit?' '+unit:'');
    rows.push({group,id:id+suffix,name,symbol,value,unit,formula,substitution,rhs,result,source,vals});
    vals[symbol]=value;
  }
  const memberName=i=>state.members[i].start+'–'+state.members[i].end;
  const diagonal=pdf?pdf.lower:memberName(uls.diagonal);
  const reaction=(load,key)=>key+(v.lika_laster==='ja'?'':','+load.governing);
  const R=reaction(uls,'R_Ed'), S=reaction(sls,'R_SLS');
  const slope=load=>'θ_'+state.angles.find(p=>p.strut[0]===String(load.governing)).strut;
  const diag=state.angles.find(p=>+p.strut[0]===uls.diagonal+1);
  const pileNo=pdf?pdf.pile:uls.governing;
  const pileReaction=reaction({governing:pileNo},'R_Ed');
  function individualGeometry(){
    const l='l_'+diag.strut;
    row('diag','Diagonallängd',l,null,state.members[uls.diagonal].length,'mm',diagonal,'Avstånd mellan noder');
    row('slope','Lutning mot horisontalplanet','θ_'+diag.strut,['arcsin(',frac('z',l),')'],diag.theta,'°',diagonal);
    for(const p of criticalAngles(state)){
      const [i,j,k]=p.joint;
      row(state.four?p.joint:'angle','Vinkel mot dragband '+(p.axis||'x').toUpperCase(),'α_'+p.joint,
        null,p.alpha,'°','Minsta marginal till '+state.angle_range,(pdf?'N'+j:'N'+i+'–N'+j+'–N'+k)+' · skalärprodukt');
    }
  }
  function individualTie(axis,key){
    const load=state.loads[key],member=state.members[load[axis]];
    const node=member[key+'_node'],i=+node[1]-v.n_p;
    const pairs=state.angles.filter(p=>+p.joint[0]===i);
    const p=pairs.find(p=>(p.axis||'x')===axis);
    const R=reaction({governing:i},key==='uls'?'R_Ed':'R_SLS');
    const cosine=p=>'cos(α_'+p.joint+')';
    let factor=cosine(p),den='sin(θ_'+p.strut+')';
    if(pairs.length===2){
      // In an oblique basis the two projections are coupled by cos(gamma).
      const other=pairs.find(o=>o!==p);
      const dir=j=>state.nodes['N'+j].map((x,k)=>x-state.nodes[node][k]);
      const a=dir(p.joint[2]),b=dir(other.joint[2]);
      const g='γ_'+node[1];
      vals[g]=Math.atan2(Math.abs(a[0]*b[1]-a[1]*b[0]),a[0]*b[0]+a[1]*b[1])*180/Math.PI;
      factor='('+factor+' − '+cosine(other)+' · cos('+g+'))';
      den=[den+' · ',pow('sin('+g+')','2')];
    }
    const label=key.toUpperCase(),sls=key==='sls',suffix=state.four?axis:'';
    row((sls?'Ts':'T')+suffix,'Dragkraft '+axis.toUpperCase()+' ('+label+')',
        state.four?(sls?'T_SLS,':'T_')+axis:sls?'T_SLS':'T_Ed',frac(R+' · '+factor,den),
        member[key],'kN',(pdf?node:memberName(load[axis]))+' · P'+i+(pairs.length===2?' · γ mellan banden':''));
  }
  function forces(){
    group='Fackverkskrafter';
    for(const pair of state.angles){
      vals['θ_'+pair.strut]=pair.theta;
      vals['α_'+pair.joint]=pair.alpha;
    }
    const names=uls.piles.map((r,i)=>{
      const name='R_Ed,'+(i+1);
      vals[name]=r;
      vals['R_SLS,'+(i+1)]=sls.piles[i];
      return name;
    });
    const sum=v.lika_laster==='ja'?v.n_p+' · R_Ed':names.join(' + ');
    const manual=v.N_Ed!=null;
    row('N',(v.typ==='vagg'?'Vägglast':'Pelarlast')+' (ULS)','N_Ed',manual?null:sum,uls.total,'kN',
      manual?'Föreskriven anliggningslast':'Summa pålreaktioner',manual?'Indata':undefined);
    if(state.wall)row('N_rad','Vägglast per fackverk (ULS)','N_rad',frac('N_Ed','2'),check.N_rad,'kN','Antagen lika anliggning');
    row('C','Diagonalens tryckkraft (ULS)','C_Ed',frac(reaction({governing:uls.diagonal+1},'R_Ed'),'sin(θ_'+diag.strut+')'),check.C_Ed,'kN',diagonal+' · Lokal nodjämvikt');
  }
  group='Pålavstånd';
  if(state.steel){
    vals.D_min=p.start;vals.D_max=p.end;
    row('D','Rörets ytterdiameter','D',null,p.dimension,'mm','Ruukki, tabell 2.13',v.profil);
    row('cc_min','Rekommenderat minsta c/c','s_min',['300 + 500 · ',frac('D − D_min','D_max − D_min')],p.minimum,'mm',p.source);
  }else{
    row('factor','Avståndsfaktor','k_p',null,p.factor,'',p.source,num(v.pallangd)+' m, '+({spets:'spetsburen',friktion:'friktion',kohesion:'kohesion'})[v.verkningssatt]);
    row('cc_min','Rekommenderat minsta c/c','s_min','k_p · a_0',p.minimum,'mm','Modellval: pålsidan');
  }
  row('cc','Projekterat pålavstånd','s_p',null,v.cc,'mm','Indata','c/c '+num(v.cc,4)+' mm');
  group='Fackverksgeometri';
  function nodeHeight(){
    const level=state.steel?'ÖK tryckplåt':'ÖK påle';
    row('u','Undre nodhöjd','u',state.auto_u?'2 · (y_s − h_ing)':null,v.u,'mm',
      state.auto_u?'Auto · antagen symmetri':'Från '+level,state.auto_u?undefined:'Valt mått');
  }
  const stackTerms=['h_ing'];
  if(v.a_p)stackTerms.push('a_p');
  if(v.korg==='ja')stackTerms.push('ϕ_k');
  vals.c=state.bands?.[v.underst].c??check.c;
  if(stackTerms.length>1)row('c_base','UK bärarmering','c',stackTerms.join(' + '),vals.c,'mm','Från underkant');
  if(v.L==null) row('L','Fundamentlängd','L','s_p + a_0 + 2 · e_x',state.length,'mm','Före felslagning');
  else row('ex','Kantavstånd till gavel','e_x',frac('L − s_p − a_0','2'),v.kant_x,'mm','Vald längd, före felslagning');
  if(state.four){
    if(v.B==null) row('B','Fundamentbredd','B','s_p + a_0 + 2 · e_y',state.width,'mm','Före felslagning');
    else row('ey','Kantavstånd i y-led','e_y',frac('B − s_p − a_0','2'),v.kant_y,'mm','Vald bredd');
    row('ac','Djup till övre nod','a_c',frac('t','2'),v.t/2,'mm','Från överkant');
    const axes=Object.keys(state.bands);
    if(state.wall){
      row('bottom','Dragbandets tyngdpunkt','y_s',['c + ',frac('m · ϕ + (m − 1) · s_v','2')],state.bottom,'mm','Från underkant');
    }else{
      const [X,Y]=[state.bands.x,state.bands.y];
      Object.assign(vals,{'y_s,x':X.center,'y_s,y':Y.center});
      row('bottom','Fackverksnod från underkant','y_s',v.y_s==null?frac('y_s,x + y_s,y','2'):null,
          state.bottom,'mm','Idealiserad nivå',v.y_s==null?undefined:'Eget mått');
    }
    const offset=(s,b)=>[frac(s,'2'),' − ',frac(b,'4')];
    if(v.h==null){
      if(state.wall){
        row('h0','Höjd vid målvinkeln','h_0',['(',offset('s_p','b_x'),') · tan(α_target) + y_s + a_c'],state.h0,'mm','Före avrundning');
      }else{
        const rx=v.cc/2-v.b_x/4,ry=v.cc/2-v.b_y/4;
        row('max','Längsta projektion','r_max',['max(',offset('s_p','b_x'),';',offset('s_p','b_y'),')'],Math.max(rx,ry),'mm','Före felslagning');
        row('min','Kortaste projektion','r_min',['min(',offset('s_p','b_x'),';',offset('s_p','b_y'),')'],Math.min(rx,ry),'mm','Före felslagning');
        row('h0','Höjd vid målvinkeln','h_0',[root([pow('(r_max · tan(α_target))','2'),' − ',pow('r_min','2')]),' + y_s + a_c'],state.h0,'mm','Minsta vinkel mot dragband');
      }
      row('h','Fundamenthöjd','h',v.steg?['⌈',frac('h_0','Δh'),'⌉ · Δh']:'h_0',state.h,'mm',v.steg?'Avrundad uppåt':'Utan avrundning');
    }else row('h','Fundamenthöjd','h',null,state.h,'mm','Indata','Eget mått');
    row('d','Djup till dragband','d','h − y_s',state.d,'mm','Från överkant');
    row('z','Fackverkshöjd','z','d − a_c',state.z,'mm','Mellan nodnivåerna');
    if(state.individual)individualGeometry();
    else{
      row('sf','Pålavstånd efter felslagning','s_f','s_p + 2 · Δ',state.actual_cc,'mm','I både x- och y-led');
      const projection=pdf?'Diagonal vid '+pdf.lower:'Diagonal N1–N5';
      row('rx','Projektion i x-led','r_x',offset('s_f','b_x'),state.actual_cc/2-v.b_x/4,'mm',projection);
      if(!state.wall) row('ry','Projektion i y-led','r_y',offset('s_f','b_y'),state.actual_cc/2-v.b_y/4,'mm',projection);
      row('diag','Diagonallängd','l_15',root([pow('r_x','2'),state.wall?[]:[' + ',pow('r_y','2')],' + ',pow('z','2')]),state.members[0].length,'mm','Lika för alla fyra');
      row('slope','Lutning mot horisontalplanet','θ_15',['arcsin(',frac('z','l_15'),')'],state.angles[0].theta,'°','Lika för alla fyra');
      for(const pair of state.angles.slice(0,axes.length)){
        row(pair.joint,'Vinkel mot dragband i '+pair.axis+'-led','α_'+pair.joint,
          ['arccos(',frac('r_'+pair.axis,'l_15'),')'],pair.alpha,'°','N5 · Symmetri');
      }
    }
    forces();
    for(const axis of axes){
      const cosAlpha=load=>'cos(α_'+state.angles.find(p=>p.axis===axis&&p.joint[0]===String(load.governing)).joint+')';
      const tie=load=>pdf?pdf.tie(axis,load):memberName(load[axis])+' · P'+load.governing;
      if(state.individual)individualTie(axis,'uls');
      else row('T'+axis,'Dragkraft i '+axis+'-led (ULS)','T_'+axis,'C_Ed · '+cosAlpha(uls),state.members[uls[axis]].uls,'kN',tie(uls));
      row('Ch'+axis,'Tryckkraft i '+axis+'-led (ULS)','C_'+axis,'T_'+axis,-state.members[uls['upper_'+axis]].uls,'kN',(pdf?pdf.upper(axis):memberName(uls['upper_'+axis]))+' · Antaget lika dragband');
      if(state.individual)individualTie(axis,'sls');
      else row('Ts'+axis,'Dragkraft i '+axis+'-led (SLS)','T_SLS,'+axis,frac(S+' · '+cosAlpha(sls),'sin('+slope(sls)+')'),state.members[sls[axis]].sls,'kN',tie(sls));
    }
    material();
    group=pdf?pdf.lowerTitle:'Undre nod ('+check.nodtyp+') · N5–N8';
    if(!state.wall&&state.individual)row('beta','Planvinkel mot X','β',null,q.beta,'°',diagonal,'Från nodkoordinater');
    else if(!state.wall) row('beta','Planvinkel mot X','β',['arctan(',frac('r_y','r_x'),')'],q.beta,'°',pdf?pdf.lower:'N1–N5');
    nodeHeight();
    if(state.individual)calc('theta_min','Minsta vinkel mot dragband','α_min',null,'°','Alla pålnoder',
      'α'+state.angles.find(p=>p.alpha===state.angle).joint);
    else calc('theta_min','Minsta vinkel mot dragband','α_min',state.wall?'α_156':'min(α_156; α_158)','°','N5 · Symmetri');
    if(state.wall) calc('k_i','Nodfaktor CCT','k_i',null,'','EC2 (6.61)','En riktning');
    else calc('k_i','Nodfaktor CTT','k_i',null,'','EC2 (6.62)','Två riktningar');
    calc('k_0','Vinkelfaktor','k_0',null,'','EC2 6.5.4(5)',q.k_0>1?'Alla α ≥ 55°':'Minst en α < 55°');
    calc('sigma_Rd','Gräns vid pålnod','σ_Rd,nod','k_0 · k_i · ν′ · f_cd','MPa','EC2 6.5.4(4–5)');
    calc('sigma_1','Tryck på påltoppen','σ_Ed,1',frac('1 000 · '+pileReaction,pow('a_0','2')),'MPa',check.nodtyp+' · P'+pileNo);
    for(const [key,item] of Object.entries(state.areas)){
      if(item.area==null||pdf&&key!==state.area_model)continue;
      const factor={romb:[' / ',root('2')],rektangel:[],sexhorning:[' · (cos(β) + sin(β))']}[key];
      const rhs=[pow('a_0','2'),' · sin(θ_'+diag.strut+') + a_0 · u · cos(θ_'+diag.strut+')',...factor];
      if(pdf)calc('A_2','Diagonalens tryckarea','A_2',rhs,'mm²','Vid pålnod');
      else row('area_'+key,areaNames[key],'A_'+key,rhs,item.area,'mm²',areaTips[key]);
    }
    if(q.A_2!=null){
      if(!pdf)calc('A_2','Vald modell','A_2','A_'+state.area_model,'mm²',areaNames[state.area_model]);
      calc('sigma_2','Diagonal '+diagonal,'σ_Ed,2',frac('1 000 · C_Ed','A_2'),'MPa','Vid pålnod');
    }else row('sigma_2','Diagonal '+diagonal,'σ_Ed,2',null,null,'','Romb kräver 45°','Ej beräknad');
    group=pdf?pdf.upperTitle:'Övre nod (CCC) · N1–N4';
    calc('sigma_Rd_CCC','Gräns vid övre nod','σ_Rd,CCC','ν′ · f_cd','MPa','EC2 (6.60)');
    if(state.wall){
      const pitch=state.individual?'s_p':'s_f';
      calc('b_eff','Tryckbredd per pålrad','b_eff','min('+pitch+'; B − '+pitch+')','mm','Antagen centrerad remsa utan överlapp');
      calc('A_0','Yta under vägg','A_0',frac('b_x · b_eff','2'),'mm²','Per övre nod');
    }else calc('A_0','Yta under pelare','A_0',frac('b_x · b_y','4'),'mm²','En fjärdedel per nod');
    calc('sigma_0',state.wall?'Tryck under vägg':'Tryck under pelare','σ_Ed,0',frac('1 000 · N_Ed','4 · A_0'),'MPa','Jämnt tryck över fyra nodytor');
    for(const axis of axes){
      if(state.wall) calc('A_hx','Tryckyta X','A_h,x','b_eff · t','mm²','Per fackverk');
      else calc('A_h'+axis,'Tryckyta '+axis.toUpperCase(),'A_h,'+axis,frac((axis==='x'?'b_y':'b_x')+' · t','2'),'mm²','Antagen halv bredd');
      calc('sigma_h'+axis,'Horisontellt tryck '+axis.toUpperCase(),'σ_Ed,h,'+axis,frac('1 000 · C_'+axis,'A_h,'+axis),'MPa',
        pdf?'CCC · '+pdf.upper(axis):'CCC · Per sträva');
    }
    const common=vals;
    for(const axis of axes){
      const b=state.bands[axis], transverse=axis==='x'?'B':'L';
      suffix='_'+axis;
      vals={...common,...b,'ϕ':b.phi,m:b.lager,T_Ed:common['T_'+axis],T_SLS:common['T_SLS,'+axis]};
      group=pdf?pdf.tieTitle(axis):'Dragband '+axis.toUpperCase()+' · '+(axis==='x'?'N5–N6, N7–N8':'N6–N7, N8–N5');
      const stackHeights=stackTerms.map(term=>common[term]);
      if(axis!==v.underst)stackHeights.push(state.bands[v.underst].height);
      row('c','Till understa stångens yta','c',null,b.c,'mm','Från underkant',
        stackHeights.map(x=>num(x,3)).join(' + ')+' mm');
      row('center','Stålcentrum från UK','y_s,'+axis,['c + ',frac('m · ϕ + (m − 1) · s_v','2')],b.center,'mm','Lika lager');
      row('depth','Effektiv höjd','d_'+axis,'h − y_s,'+axis,b.d,'mm','Till stålets tyngdpunkt');
      row('gap','Fritt mellan banden','a_band','s_p − (n − 1) · s − ϕ',b.gap,'mm','Parallella band');
      reinforcement(b,b,transverse,axis);
    }
    return rows;
  }
  if(v.B==null) row('B','Fundamentbredd','B','a_0 + 2 · e_y',state.width,'mm','Kantavstånd i y-led');
  else row('ey','Kantavstånd till långsida','e_y',frac('B − a_0','2'),v.kant_y,'mm','Vald bredd');
  row('ac','Djup till övre nod','a_c',frac('t','2'),v.t/2,'mm','Från överkant');
  row('bottom','Dragbandets tyngdpunkt','y_s',['c + ',frac('m · ϕ + (m − 1) · s_v','2')],state.bottom,'mm','Från underkant');
  nodeHeight();
  row('at','Undre nodens centrum','a_t',frac('u','2'),v.u/2,'mm',state.steel?'Från ÖK tryckplåt':'Från ÖK påle');
  if(v.h==null){
    row('h0','Höjd vid målvinkeln','h_0',['(',frac('s_p','2'),' − ',frac('b_x','4'),') · tan(α_target) + y_s + a_c'],state.h0,'mm','Före avrundning');
    row('h','Fundamenthöjd','h',v.steg?['⌈',frac('h_0','Δh'),'⌉ · Δh']:'h_0',state.h,'mm',v.steg?'Avrundad uppåt':'Utan avrundning');
  }else row('h','Fundamenthöjd','h',null,state.h,'mm','Indata','Eget mått');
  row('d','Effektiv höjd','d','h − y_s',state.d,'mm','Till dragbandets tyngdpunkt');
  row('z','Fackverkshöjd','z','d − a_c',state.z,'mm','Mellan nodnivåerna');
  if(state.individual)individualGeometry();
  else{
    row('sf','Pålavstånd efter felslagning','s_f','s_p + 2 · Δx',state.actual_cc,'mm','Symmetriskt utåt');
    const [left,right]=state.angles;
    row('slope','Trycksträvans lutning mot horisontalplanet','θ_13',
      ['arctan(',frac('z',[frac('s_f','2'),' − ',frac('b_x','4')]),')'],left.theta,'°',pdf?'Sträva vid N3':'Sträva N1–N3');
    row('slope24','Lutning mot horisontalplanet','θ_24','θ_13',right.theta,'°',pdf?'Sträva vid N4, symmetri':'Sträva N2–N4, symmetri');
    row('angle','Vinkel mellan trycksträva och dragband','α_134','θ_13',left.alpha,'°',
      'N3. Rekommenderat: '+state.angle_range);
    row('angle243','Vinkel mellan trycksträva och dragband','α_243','θ_24',right.alpha,'°',
      'N4. Rekommenderat: '+state.angle_range);
  }
  forces();
  if(state.individual)individualTie('x','uls');
  else row('T','Dragkraft (ULS)','T_Ed',frac(R,'tan('+slope(uls)+')'),check.T_Ed,'kN',pdf?pdf.tie('x',uls):'N3–N4 · P'+uls.governing);
  row('Ch','Horisontell tryckkraft (ULS)','C_h','T_Ed',check.C_h,'kN',(pdf?pdf.upper('x'):'N1–N2')+' · Antaget lika dragband');
  if(state.individual)individualTie('x','sls');
  else row('Ts','Dragkraft (SLS)','T_SLS',frac(S,'tan('+slope(sls)+')'),check.T_SLS,'kN',pdf?pdf.tie('x',sls):'N3–N4 · P'+sls.governing);
  group='Armeringsavstånd';
  spacing(v,state,'B');
  if(!q) return rows;
  function calc(key,name,symbol,rhs,unit,source,sub){row(key,name,symbol,rhs,q[key],unit,source,sub)}
  function material(){
    group='Materialegenskaper';
    calc('f_ck','Cylinderhållfasthet','f_ck',null,'MPa','EC2 tabell 3.1',v.betong);
    calc('f_ctm','Medeldraghållfasthet','f_ctm',q.f_ck<=50?['0,3 · ',pow('f_ck',frac('2','3'))]:['2,12 · ln(1 + ',frac('f_ck + 8','10'),')'],'MPa','EC2 tabell 3.1');
    calc('E_cm','Betongens elasticitetsmodul','E_cm',['22 000 · ',pow(['(',frac('f_ck + 8','10'),')'],'0,3')],'MPa','EC2 tabell 3.1');
    calc('f_cd','Dimensionerande tryckhållfasthet','f_cd',frac('α_cc · f_ck','γ_C'),'MPa','EC2 3.1.6');
    calc('f_yd','Dimensionerande sträckgräns','f_yd',frac('f_yk','γ_S'),'MPa','EC2 3.2.7');
    calc('nu_prim','Reduktionsfaktor','ν′',['1 − ',frac('f_ck','250')],'','EC2 (6.57N)');
  }
  material();
  group=pdf?pdf.lowerTitle:'Undre nod (CCT)';
  calc('a_2','Nodmått vinkelrätt mot diagonalen','a_2','a_0 · sin(θ_'+diag.strut+') + u · cos(θ_'+diag.strut+')','mm','EC2 figur 6.27');
  calc('A_2',pdf?'Diagonalens tryckarea':'Diagonalens tryckyta','A_2','a_0 · a_2','mm²','Vid pålnoden');
  calc('theta_min','Minsta vinkel mot dragband','α_min','min(α_134; α_243)','°','N3 och N4');
  calc('k_0','Vinkelfaktor','k_0',null,'','EC2 6.5.4(5)','αₘᵢₙ = '+num(q.theta_min,q.theta_min<55&&q.theta_min>=54.995?10:2)+(q.k_0>1?'° ≥ 55°':'° < 55°'));
  calc('sigma_Rd','Tillåten tryckspänning','σ_Rd,nod','k_0 · k_i · ν′ · f_cd','MPa','EC2 6.5.4(4–5)');
  calc('sigma_1','Tryck på påltoppen','σ_Ed,1',frac('1 000 · '+pileReaction,pow('a_0','2')),'MPa','EC2 6.5.4, CCT · P'+pileNo);
  calc('sigma_2','Tryck från diagonalen','σ_Ed,2',frac('1 000 · C_Ed','A_2'),'MPa','EC2 6.5.4, CCT');
  group=pdf?pdf.upperTitle:'Övre nod (CCC)';
  calc('A_0','Anliggningsarea','A_0','b_x · b_y','mm²',v.typ==='vagg'?'Vägg: bᵧ = B':'Pelare');
  calc('A_h','Tryckyta mot övre strävan','A_h','b_y · t','mm²','Tvärsnitt vid nod');
  calc('sigma_Rd_CCC','Tillåten tryckspänning','σ_Rd,CCC','ν′ · f_cd','MPa','EC2 (6.60)');
  calc('sigma_h','Horisontellt tryck','σ_Ed,h',frac('1 000 · C_h','A_h'),'MPa','EC2 6.5.4, CCC');
  calc('sigma_0',v.typ==='vagg'?'Tryck under vägg':'Tryck under pelare','σ_Ed,0',frac('1 000 · N_Ed','A_0'),'MPa','EC2 6.5.4, CCC');
  reinforcement(v,q,'B','');
  return rows;

  function spacing(v,state,width){
    row('free','Minsta fria avstånd','a_min','max(ϕ; d_g + 5; 20)',state.free,'mm','EC2 8.2(2)');
    row('a_h','Fritt i sidled','a_h','s − ϕ',v.s-v.phi,'mm','EC2 8.2(2)');
    if(v.lager>1) row('a_v','Fritt mellan lager','a_v','s_v',v.s_v,'mm','EC2 8.2(2)');
    row('c_sida','Täckskikt sidor','TB_sida',frac(width+' − (n − 1) · s − ϕ','2'),state.side_cover,'mm','Valt TB = '+num(vals.c_sida)+' mm');
  }
  function reinforcement(v,q,width,axis){
    const tag=axis?' · '+axis.toUpperCase():'';
    const calc=(key,name,symbol,rhs,unit,source,sub)=>row(key,name,symbol,rhs,q[key],unit,source,sub);
    if(axis) spacing(v,q,width+' − s_p');
    group='Dragbandsarmering (ULS)'+tag;
    calc('A_phi','Area per stång','A_ϕ',frac(['π · ',pow('ϕ','2')],'4'),'mm²','Cirkulärt tvärsnitt');
    calc('A_s','Vald armeringsarea','A_s','n · m · A_ϕ','mm²','Alla lager');
    calc('A_s_req','Erforderlig armeringsarea','A_s,ULS',frac('1 000 · T_Ed','f_yd'),'mm²','EC2 6.5.3');
    calc('n_ULS','Erforderligt antal stänger','n_ULS',['⌈',frac('A_s,ULS','A_ϕ'),'⌉'],'st','Totalt, avrundat uppåt');
    row('phi_min','Minsta stångdiameter','ϕ_min',null,8,'mm','EC2 9.8.1(3)','8 mm');
    group='Sprickbredd (SLS)'+tag;
    if(q.error){
      row('w_k','Sprickbredd','w_k',null,null,'',q.error,'Ej beräknad');
      return;
    }
    const settings=state.values;
    const manual=settings['b_sprick_'+(axis||'x')]!=null;
    const autoWidth=axis?'min(n · s; '+width+' − s_p; s_p)':'min(n · s; B)';
    calc('b_verksam','Böjsnittets bredd','b',manual?null:autoWidth,'mm',manual?'Egen snittbredd':'Automatisk remsbredd',manual?'Indata':undefined);
    calc('alpha_e','Modulkvot','α_e',frac('E_s','E_cm'),'','Utan krypning');
    calc('x','Neutralaxelns djup','x',frac('2 · d',['1 + ',root(['1 + ',frac('2 · b · d','α_e · A_s')])]),'mm','Från tryckkanten');
    calc('h_c_eff','Effektiv dragzonshöjd','h_c,eff',['min(2,5 · (h − d); ',frac('h − x','3'),'; ',frac('h','2'),')'],'mm','EC2 7.3.2(3)');
    calc('A_c_eff','Effektiv betongarea','A_c,eff','b · h_c,eff','mm²','EC2 (7.10)');
    calc('rho_eff','Effektivt armeringsinnehåll','ρ_p,eff',frac('A_s','A_c,eff'),'','EC2 (7.10)');
    calc('sigma_s','Stålspänning','σ_s',frac('1 000 · T_SLS','A_s'),'MPa','Sprucket snitt');
    calc('k_t','Lastvaraktighet','k_t',null,'','EC2 (7.9)',settings.varaktighet==='lang'?'Långtid':'Korttid');
    const strain=stack(['σ_s − k_t · f_ctm · (',frac('1','ρ_p,eff'),' + α_e)'],'0,6 · σ_s');
    calc('delta_eps','Töjningsskillnad','Δε',frac(['max{',strain,'}'],'E_s'),'','EC2 (7.9)');
    calc('s_grans','Gräns för stångavstånd','s_lim',['5 · (c + ',frac('ϕ','2'),')'],'mm','EC2 7.3.4(3)');
    if(q.k_3!=null){
      calc('k_1','Vidhäftning','k_1',null,'','EC2 (7.11)',settings.vidhaftning==='god'?'God':'Slät stång');
      if(settings.sprickregel==='EKS12')calc('k_3','Faktor för sprickavstånd','k_3',frac('7 · ϕ','c'),'','EKS 12 avd. D, 22 §');
      else calc('k_3','Faktor för sprickavstånd','k_3',null,'','EC2 (7.11)','EC2 · rekommenderat');
      calc('s_r_max','Största sprickavstånd','s_r,max',['k_3 · c + ',frac('k_1 · k_2 · k_4 · ϕ','ρ_p,eff')],'mm','EC2 (7.11)');
    }else calc('s_r_max','Största sprickavstånd','s_r,max','1,3 · (h − x)','mm','EC2 (7.14)');
    calc('w_k','Beräknad sprickbredd','w_k','s_r,max · Δε','mm','EC2 (7.8)');
  }
}

// Both tabs use the same checks. Keep the unrounded comparison from the model.
function reportChecks(state,pdf=null){
  const {values:v,spacing,free,angle_check:limits,numbers:q}=state;
  const checks=[];
  function append(ref,key,name,expr,left,right,unit,ok,eta=null,percent=''){
    const fmt=(x,digits)=>digits==null?resultNumber(x,unit,ref):num(x,digits);
    let a=fmt(left),b=fmt(right);
    for(let d=3;!ok&&a===b&&d<=16;d++){
      a=fmt(left,d);b=fmt(right,d);
    }
    const status=ok?'Uppfyller':'Uppfyller inte';
    const comparison=a+(ok?' ≤ ':' > ')+b+' '+unit;
    if(v.lika_laster==='nej'||state.individual){
      const {uls,sls}=state.loads;
      const axis=ref.endsWith('y')?'y':'x';
      const load=ref.startsWith('w_k')?sls:uls;
      if(ref==='sigma_1'){
        key='P'+(pdf?pdf.pile:uls.governing);
        name+=' · '+key;
      }else if(ref==='sigma_2'||ref.startsWith('sigma_h')||/^(A_s_req|w_k)/.test(ref)){
        const index=ref==='sigma_2'?uls.diagonal:ref.startsWith('sigma_h')?uls['upper_'+axis]:load[axis];
        key='M'+index;
        const member=state.members[index];
        const node=pdf&&(ref==='sigma_2'?pdf.lower:ref.startsWith('sigma_h')?pdf.upper(axis):pdf.tie(axis,load));
        name+=' · '+(node||member.start+'–'+member.end);
        if(member.uls_ends)name+=' (P'+(+member[load===uls?'uls_node':'sls_node'][1]-v.n_p)+')';
      }
    }
    const review=(state.transverse&&eta!=null)||(ref==='sigma_2'&&state.node_warning);
    checks.push({ref,key,name,expr,a,b,unit,ok:review?null:ok,eta,percent,status:review?'Endast jämförelse':status,comparison});
  }
  if(q&&!state.four){
    const definitions=[
      ['sigma_1','P1','σ_Ed,1 ≤ σ_Rd,nod','sigma_Rd','eta_1'],
      ['sigma_2','M0','σ_Ed,2 ≤ σ_Rd,nod','sigma_Rd','eta_2'],
      ['sigma_h','M2','σ_Ed,h ≤ σ_Rd,CCC','sigma_Rd_CCC','eta_h'],
      ['sigma_0','column','σ_Ed,0 ≤ σ_Rd,CCC','sigma_Rd_CCC','eta_0'],
      ['A_s_req','M3','A_s,ULS ≤ A_s','A_s','eta_ULS'],
      ['phi_min','M3','ϕ_min ≤ ϕ','phi','eta_phi'],
      ['w_k','M3','w_k ≤ w_max','w_max','eta_w'],
    ];
    state.checks.filter(r=>r[3]!=='°').forEach(([name,,,unit,percent,status],i)=>{
      const [ref,key,expr,limit,eta]=definitions[i];
      append(ref,key,name,expr,ref==='phi_min'?8:q[ref],q[limit],unit,status==='Uppfyller',q[eta],percent);
    });
  }
  if(state.four){
    let group='Undre nod ('+state.check.nodtyp+') · N5–N8';
    function check(ref,key,name,expr,left,right,unit,eta,unverified=false){
      append(ref,key,name,expr,left??0,right,unit,left!=null&&left<=right,eta,
             eta!=null?num(100*eta,1)+' %':'');
      const c=checks.at(-1);
      c.group=group;
      if(unverified){
        if(left==null) c.a='–';
        c.ok=null;
        c.status=left==null?'Ej beräknad':'Endast jämförelse';
        c.comparison=left==null?'–':c.a+' / '+c.b+' '+unit;
      }
    }
    const node=(i,key,name,index)=>{
      const lower=i==='1'||i==='2', lim=lower?'nod':'CCC', result=state.checks[i];
      check('sigma_'+i,key,name,'σ_Ed,'+index+' ≤ σ_Rd,'+lim,q['sigma_'+i],
            lower?q.sigma_Rd:q.sigma_Rd_CCC,'MPa',result.eta,result.ok===null);
    };
    node('1','P1','Påltopp','1');
    node('2','M0','Diagonal · '+areaNames[state.area_model],'2');
    group='Övre nod (CCC) · N1–N4';
    node('0','column',state.wall?'Under vägg':'Under pelare','0');
    node('hx',state.wall?'M6':'M8','Horisontellt tryck X','h,x');
    if(!state.wall) node('hy','M9','Horisontellt tryck Y','h,y');
    for(const axis of Object.keys(state.bands)){
      const b=state.bands[axis], key=axis==='x'?'M4':'M5';
      group=axis==='x'?'Dragband X · N5–N6, N7–N8':'Dragband Y · N6–N7, N8–N5';
      const band=(ref,...args)=>check(ref+'_'+axis,key,...args);
      band('A_s_req','Armering ULS','A_s,ULS,'+axis+' ≤ A_s,'+axis,b.A_s_req,b.A_s,'mm²',b.eta_ULS);
      band('phi_min','Stångdiameter','ϕ_min ≤ ϕ_'+axis,8,b.phi,'mm',b.eta_phi);
      band('w_k','Sprickbredd SLS','w_k,'+axis+' ≤ w_max',b.w_k,v.w_max,'mm',b.eta_w,!!b.error);
      band('a_h','Fritt i sidled','a_min ≤ a_h',b.free,b.a_h,'mm');
      if(b.lager>1) band('a_v','Fritt mellan lager','a_min ≤ a_v',b.free,b.s_v,'mm');
      band('gap','Fritt mellan banden','a_min ≤ a_band',b.free,b.gap,'mm');
      band('c_sida','Täckskikt sidor','TB ≤ TB_sida',v.c_sida,b.side_cover,'mm');
    }
    append('cc_min','dim:cc','Pålavstånd, råd','s_min ≤ c/c',spacing.minimum,v.cc,'mm',spacing.ok);
    for(const pair of criticalAngles(state)){
      const {minimum,maximum}=limits;
      const comparison=pair.ok?minimum+'° ≤ '+pair.angleLabel+' ≤ '+maximum+'°':
        pair.angleLabel+(pair.alpha<minimum?' < '+minimum:' > '+maximum)+'°';
      checks.push({ref:pair.joint,key:'joint:'+pair.joint,name:'Vinkel mot dragband i '+pair.axis+'-led',
        expr:minimum+'° ≤ α_'+pair.joint+' ≤ '+maximum+'°',a:pair.angleLabel.slice(0,-1),
        b:minimum+'–'+maximum,unit:'°',ok:pair.ok,percent:'',status:pair.ok?'Inom intervallet':'Utanför intervallet',comparison});
    }
    return checks;
  }
  append('a_h','M3','Fritt i sidled','a_min ≤ a_h',free,v.s-v.phi,'mm',v.s-v.phi>=free);
  if(v.lager>1) append('a_v','M3','Fritt mellan lager','a_min ≤ a_v',free,v.s_v,'mm',v.s_v>=free);
  append('c_sida','M3','Täckskikt sidor','TB ≤ TB_sida',v.c_sida,state.side_cover,'mm',state.side_cover>=v.c_sida);
  append('cc_min','dim:cc','Pålavstånd, råd','s_min ≤ c/c',spacing.minimum,v.cc,'mm',spacing.ok);
  const {minimum,maximum,ok}=limits;
  if(state.individual){
    const [p]=criticalAngles(state);
    checks.push({ref:'angle',key:'joint:'+p.joint,name:'Vinkel mot dragband vid N'+p.joint[1],
      expr:minimum+'° ≤ α_'+p.joint+' ≤ '+maximum+'°',a:p.angleLabel.slice(0,-1),b:minimum+'–'+maximum,unit:'°',
      ok,percent:'',status:ok?'Inom intervallet':'Utanför intervallet',comparison:p.angleLabel+' · '+state.angle_range});
    return checks;
  }
  const comparison=state.angle<minimum?state.angle_label+' < '+minimum+'°':state.angle>maximum?
    state.angle_label+' > '+maximum+'°':minimum+'° ≤ '+state.angle_label+' ≤ '+maximum+'°';
  checks.push({ref:'angle',key:'dim:angle',name:'Vinkel mellan trycksträva och dragband (N3, N4)',
    expr:minimum+'° ≤ α_134 = α_243 ≤ '+maximum+'°',a:state.angle_label.slice(0,-1),b:minimum+'–'+maximum,unit:'°',
    ok,percent:'',status:ok?'Inom intervallet':'Utanför intervallet',comparison});
  return checks;
}

function checkSummary(checks){
  if(checks.some(c=>c.ok===null)) return checks.some(c=>c.ok===false)?'Uppfyller inte · Ofullständig':'Ej verifierad';
  const worst=checks.reduce((a,b)=>b.eta>a.eta?b:a);
  const ok=checks.every(c=>c.ok);
  if(worst.key.startsWith('joint:')) return checks.map(c=>'α'+[...c.key.slice(6)].map(d=>'₀₁₂₃₄₅₆₇₈₉'[d]).join('')+' = '+c.a+'°').join(' · ')+' · '+(ok?'Inom intervallet':'Utanför intervallet');
  if(worst.ref==='angle') return 'α₁₃₄ = α₂₄₃ = '+worst.a+'° · '+worst.status;
  if(worst.ref==='cc_min') return worst.b+(ok?' ≥ ':' < ')+worst.a+' mm';
  const prefix=checks.length>1?'Max ':'';
  return (worst.percent?prefix+worst.percent+' · ':'')+(ok?'Uppfyller':'Uppfyller inte');
}
