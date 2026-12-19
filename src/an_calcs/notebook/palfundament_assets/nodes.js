const areaNames={romb:'Romb',rektangel:'Rektangel',sexhorning:'Sexhörning'};
const areaTips={
  romb:'45° i plan. Analogi med övre nod i fib Bulletin 100 (7-17), inte en regel för påltoppen.',
  rektangel:'Tvådimensionell modell med pålsidan som bredd.',
  sexhorning:'Hela nodblockets projektion. Endast jämförelse, inte verifierad verksam tryckarea.'
};

// Local coordinates: transverse to the diagonal in plan, then up in the projection plane.
function nodeProjection(m,index=0,height=m.values.u){
  const a=m.a/2, u=height/2;
  const [x,y]=m.nodes['N'+(index+1)], [px,py]=m.nodes['N'+(m.values.n_p+index+1)];
  const beta=Math.atan2(Math.abs(y-py),Math.abs(x-px)),theta=m.members[index].angle*Math.PI/180;
  const c=Math.cos(beta),s=Math.sin(beta),sin=Math.sin(theta),cos=Math.cos(theta);
  const pts=[];
  for(const x of [-a,a]) for(const y of [-a,a]) for(const z of [-u,u])
    pts.push([y*c-x*s,z*cos-(x*c+y*s)*sin,x,y,z]);
  // The convex hull also handles coincident projected corners in the two-pile case.
  pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  function chain(ps){
    const out=[];
    for(const p of ps){
      while(out.length>=2){
        const [x,y]=out.at(-2),[i,j]=out.at(-1);
        if((i-x)*(p[1]-y)-(j-y)*(p[0]-x)>1e-8) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0,-1);
  }
  const hull=chain(pts).concat(chain(pts.reverse()));
  const r=a*Math.SQRT2,h=r*sin+u*cos,k=a*sin+u*cos;
  const model=m.area_model||'rektangel';
  const face=model==='romb'?(m.projections[index].areas.romb.area?[[0,h],[r,0],[0,-h],[-r,0]]:[]):
    model==='rektangel'?[[-a,k],[a,k],[a,-k],[-a,-k]]:hull;
  return {hull,face,model,s,c,sin,cos};
}

function nodeDetail(parent,m,id,projection,axis,add,{pdf=false}={}){
  const v=m.values, upper=id<=v.n_p;
  const title=upper?'Övre nod':'Pålnod';
  add(parent,'strong','',title+' N'+id+' · '+(upper?'CCC':m.check.nodtyp));
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 320 258');
  svg.setAttribute('role','img');
  function shape(tag,attrs,text){
    const n=document.createElementNS(svg.namespaceURI,tag);
    for(const [key,val] of Object.entries(attrs)) n.setAttribute(key,val);
    if(text!=null)n.textContent=text;
    svg.append(n);
  }
  const box=(x,y,width,height,fill,stroke)=>shape('rect',{x,y,width,height,fill,stroke});
  const label=(x,y,text,fill='#30485b')=>shape('text',{x,y,fill,'text-anchor':'middle','font-size':13},text);
  const zone='#ffd595', rim='#bd5a00',blue='#1162be',red='#d83623';
  if(projection&&!upper){
    const {hull,face,model,cos}=nodeProjection(m,id-v.n_p-1);
    const dy=(m.bottom-m.cover-v.u/2)*cos;
    const scale=Math.min(...hull.concat(face,[[0,dy]]).map(([x,y])=>Math.min(147/Math.abs(x),108/Math.abs(y))));
    function polygon(ps,fill,stroke,dash){
      const points=ps.map(([x,y])=>[160+x*scale,112-y*scale].join(',')).join(' ');
      shape('polygon',{points,fill,stroke,'stroke-width':2,'stroke-dasharray':dash});
    }
    polygon(hull,pdf&&!face.length?'none':'#ceefe8','#007970','none');
    if(face.length&&model!=='sexhorning')polygon(face,'#ffffff60','#243c55','6 4');
    shape('circle',{cx:160,cy:112-dy*scale,r:4,fill:red});
    if(pdf)svg.setAttribute('viewBox','0 0 320 226');
    else label(160,245,'Vy längs N'+(id-v.n_p)+'–N'+id+' · '+areaNames[model]);
    parent.append(svg);
    if(pdf){
      const area=m.numbers.A_2;
      add(parent,'p','',area==null?'Tryckarea ej beräknad':'Verksam tryckarea: '+num(area,0)+' mm²');
      if(area!=null)add(parent,'p','',model==='romb'?'45° i plan.':areaTips[model]);
      return;
    }
    const areaOf=pts=>Math.abs(pts.reduce((sum,[x,y],i)=>{
      const [a,b]=pts[(i+1)%pts.length];
      return sum+x*b-y*a;
    },0))/2;
    const area=areaOf(face);
    add(parent,'p','',area?'Vald yta: '+num(area,0)+' mm²':'Yta ej beräknad');
    if(model!=='sexhorning')add(parent,'p','','Hela blocket: '+num(areaOf(hull),0)+' mm²');
    add(parent,'p','',m.four?areaTips[model]:'Rektangulär projektion vid pålnoden.');
  }else if(upper){
    const size=axis==='x'?v.b_x/2:m.wall?m.numbers.b_eff:m.by/(m.four?2:1);
    const scale=Math.min(245/size,130/v.t), w=size*scale,h=v.t*scale;
    box(160-w/2,20,w,56,'#dbe3e7','#879dac');
    box(160-w/2,76,w,h,zone,rim);
    shape('circle',{cx:160,cy:76+h/2,r:6,fill:red});
    label(160,52,num(size)+' mm');
    label(160,229,'t = '+num(v.t)+' mm');
    parent.append(svg);
    add(parent,'p','','Nodcentrum: '+num(v.t/2)+' mm från överkant.');
    add(parent,'p','','Anliggningsyta per nod: '+num(m.four?m.numbers.A_0:v.b_x*m.by/v.n_p,0)+' mm²');
  }else{
    const bands=m.bands||{x:{...v,center:m.bottom,c:m.check.c}};
    const height=Math.max(v.u,m.bottom-m.cover,...Object.values(bands).map(b=>2*b.center-b.c-m.cover));
    const scale=Math.min(200/m.a,150/height),w=m.a*scale;
    const y=h=>185-(h-m.cover)*scale;
    box(160-w/2,185,w,52,'#dbe3e7','#879dac');
    box(160-w/2,185-v.u*scale,w,v.u*scale,zone,rim);
    label(160,215,m.steel?'Tryckplåt':'Påltopp');
    label(160,20,'u = '+num(v.u)+' mm',rim);
    if(m.cage?.offsets.length){
      const radius=v.phi_k*scale/2;
      const cy=y(m.cover+v.a_p+v.phi_k/2);
      if(axis===m.cage.axis)box(4,cy-radius,312,2*radius,'#0caa68','#008559');
      else for(const offset of m.cage.offsets){
        const x=160+(offset-m.nodes['N'+id][axis==='x'?0:1])*scale;
        if(x>0&&x<320)shape('circle',{cx:x,cy,r:radius,fill:'#0caa68'});
      }
    }
    for(const [key,b] of Object.entries(bands)){
      for(let j=0;j<b.lager;j++){
        const cy=y(b.c+b.phi/2+j*(b.phi+b.s_v)),r=b.phi*scale/2;
        if(axis===key) box(4,cy-r,312,2*r,'#607689','#4b6175');
        else for(let i=0;i<b.n;i++){
          const shift=m.individual?m.offsets[id-v.n_p-1]['d'+axis]:0;
          const cx=160+((i-(b.n-1)/2)*b.s-shift)*scale;
          shape('circle',{cx,cy,r,fill:'#344d60'});
        }
      }
    }
    const sign=m.nodes['N'+id][axis==='x'?0:1]>0?-1:1;
    const cy=y(m.bottom);
    if(axis==='x'||(m.four&&!m.wall)){
      shape('line',{x1:160,y1:cy,x2:160+sign*148,y2:cy,stroke:blue,'stroke-width':3});
      const run=Math.abs(m.nodes['N'+id][axis==='x'?0:1]-m.nodes['N'+(id-v.n_p)][axis==='x'?0:1]);
      const dz=Math.min(cy-24,146*m.z/run);
      shape('line',{x1:160,y1:cy,x2:160+sign*dz*run/m.z,y2:cy-dz,stroke:red,'stroke-width':4});
    }
    shape('circle',{cx:160,cy,r:5,fill:blue});
    parent.append(svg);
    add(parent,'p','','Nivåer från fundamentets underkant');
    for(const [key,b] of Object.entries(bands))
      add(parent,'p','','Stålcentrum '+key.toUpperCase()+' · Ø'+num(b.phi)+': '+num(b.center,2)+' mm');
    add(parent,'p','','Fackverksnod: '+num(m.bottom,2)+' mm');
    if(m.cage?.offsets.length)add(parent,'p','','Korg Ø'+num(v.phi_k)+' · centrum: '+num(m.cover+v.a_p+v.phi_k/2,2)+' mm');
    add(parent,'p','',(m.steel?'ÖK tryckplåt':'Påltopp')+': '+num(m.cover)+' mm · fritt: '+num(v.a_p,2)+' mm');
  }
  svg.setAttribute('aria-label',parent.firstChild.textContent+' · '+(projection?'Projektion':'Snitt '+axis.toUpperCase()));
}
