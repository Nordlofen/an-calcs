// Schematic edge relief only. Keep the nominal band, spacing and checks unchanged.
function drawnOuterDepth(data,axis,b,depth){
  const {cage,values:v,length:L,width:B,bands}=data;
  if(!cage||b.n<2)return depth;
  const edge=(axis==='x'?B:L)/2-v.c_sida;
  const tie=cage.levels.length?v.phi_h:0;
  const r=b.phi/2;
  // The drawn bend radius is three diameters, measured to the centre line.
  let limit=edge-tie-r;
  if(tie)limit=Math.min(limit,edge-tie/2-3*tie);
  if(cage.offsets.length&&axis!==cage.axis){
    // The bottom bar crosses the upright cage at its rounded heel.
    limit=Math.min(limit,cage.end-3*v.phi_k);
  }
  if(bands?.y&&axis!==v.underst){
    // The crossing upper bar must clear the lower bar's upturn as well.
    const lower=bands[v.underst].phi;
    limit=Math.min(limit,edge-tie-lower/2-3*lower);
  }
  const outer=Math.abs(depth);
  const available=Math.min(b.s-b.phi,outer-r);
  // Do not conceal a cover violation or crowd the neighbouring bar.
  if(outer>edge-r+1e-6||outer<=limit||available<=0)return depth;
  return Math.sign(depth)*Math.max(limit,outer-available);
}

// Shared centre lines for the interactive model and the dimensioned drawing.
function reinforcementBars(data,nominalOnly=false){
  if(data.field)return data.cages.flatMap(g=>g.offsets.map(depth=>({
    axis:g.axis,depth,y:g.y,end:g.end,height:g.top-g.y,r:data.values.phi_k/2,layer:'Korg'
  })));
  const {length:L,width:B,h,cover,values:v,bottom}=data;
  const bars=[];
  const cage=data.cage, bands=data.bands||{x:{...v,c:data.check.c}};
  const inset=cage?.levels.length?v.phi_h:0;
  for(const [axis,b] of Object.entries(bands)){
    const offsets=data.four?[-v.cc/2,v.cc/2]:[0];
    const half=(axis==='x'?L:B)/2;
    const top=cage?h-v.c_sida:h-.03*(h-(2*(b.center??bottom)-b.c));
    for(const offset of offsets) for(let j=0;j<b.lager;j++) for(let i=0;i<b.n;i++){
      const nominal=offset+(i-(b.n-1)/2)*b.s, y=b.c+b.phi/2+j*(b.phi+b.s_v);
      const outer=(offset<=0&&i===0)||(offset>=0&&i===b.n-1);
      const depth=outer&&!nominalOnly?drawnOuterDepth(data,axis,b,nominal):nominal;
      const r=b.phi/2,end=half-v.c_sida-inset-r-j*(b.phi+b.s_v);
      if(Math.abs(depth)>(axis==='x'?B:L)/2+r) continue;
      bars.push({axis,depth,y,end,height:top-y,r,layer:'Armering'});
    }
  }
  if(!cage)return bars;
  const r=v.phi_k/2, base=cover+v.a_p+r;
  for(const offset of cage.offsets){
    bars.push({axis:cage.axis,depth:offset,y:base,end:cage.end,height:h-v.c_sida-base,r,layer:'Korg'});
  }

  return bars;
}

function barBend(end,height,r){
  return Math.min(6*r,end/2,height);
}

// Two opposing C-bars per level, including the modelled lap at both ends.
function horizontalTie(data){
  const {length:L,width:B,cage,values:v}=data;
  const half=L/2-cage.edge;
  return {half,end:B/2-cage.edge,height:half*1.22,r:v.phi_h/2};
}

function scene3d(host, highlight, pickNode, showDistance, movePile) {
  const T = PF, V = (x,y,z) => new T.Vector3(x,y,z);
  const scene = new T.Scene(), ortho = new T.OrthographicCamera(-1,1,1,-1,1,10000000);
  const perspective = new T.PerspectiveCamera();
  let camera=ortho, usePerspective=false, distance=1;
  const renderer = new T.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true});
  const canvas = renderer.domElement, overlay = document.createElement('canvas');
  host.append(canvas,overlay);
  const pen = overlay.getContext('2d');
  const controls = new T.OrbitControls(camera,canvas);
  controls.minZoom = .35;
  controls.maxZoom = 7;
  controls.screenSpacePanning = true;
  controls.mouseButtons.MIDDLE = T.MOUSE.PAN;
  canvas.onmousedown=e=>{if(e.button===1) e.preventDefault()};
  const sun = new T.DirectionalLight(0xfffaf4,2.1);
  sun.position.set(3,8,5);
  scene.add(sun,new T.AmbientLight(0xffffff,1.65));
  const red = '#d83623', blue = '#1162be', teal = '#007970';
  let data, v, group, parts, nodes, piles, view='3D', selected='', W, H, layers={}, opacity=.2;
  const ray = new T.Raycaster();
  let measuring=false, snap=true, anchors=[], segments=[], points=[], cursor=null, alternatives=[];
  let areaMode=false,faces=[],projected=[],drag=null;
  function boxAnchors(geo,center,name,layer){
    const {width:w,height:h,depth:d}=geo.parameters;
    const corners=[];
    for(const x of [-w/2,w/2])for(const y of [-h/2,h/2])for(const z of [-d/2,d/2]){
      const p=center.clone().add(V(x,y,z));
      corners.push(p);
      anchors.push({p,name:name+' · hörn',layer});
    }
    if(layer==='Nodzoner'){
      anchors.push({p:center,name:name+' · centrum',layer});
      for(const [side,ids] of [['UK',[0,1,5,4]],['ÖK',[2,3,7,6]],['−X',[0,1,3,2]],
                              ['+X',[4,5,7,6]],['+Y',[0,2,6,4]],['−Y',[1,3,7,5]]]){
        const vertices=ids.map(i=>corners[i]);
        const p=vertices[0].clone().lerp(vertices[2],.5);
        faces.push({name:name+' · '+side,layer,vertices,p});
        anchors.push({p,name:name+' · '+side+' mitt',layer});
      }
    }
    for(const [i,p] of corners.entries())for(const bit of [1,2,4]){
      if(i&bit)continue;
      segments.push({p,q:corners[i+bit],name:name+' · kant',layer});
    }
  }
  function resetMeasure(){
    points=[];cursor=null;alternatives=[];
    showDistance(null,0,'');
  }
  // Seeded grain gives the opaque pile heads a consistent concrete finish.
  const tile = document.createElement('canvas');
  tile.width=tile.height=256;
  const ctx=tile.getContext('2d'), pixels=ctx.createImageData(256,256);
  let seed=5;
  for(let i=0;i<pixels.data.length;i+=4){
    seed=seed*16807%2147483647;
    const c=200+35*seed/2147483647;
    pixels.data.set([c,c+3,c+6,255],i);
  }
  ctx.putImageData(pixels,0,0);
  const grain=new T.CanvasTexture(tile);
  grain.colorSpace=T.SRGBColorSpace;
  grain.wrapS=grain.wrapT=T.RepeatWrapping;
  function clear(){
    if(!group) return;
    scene.remove(group);
    group.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});
    group=null;
  }
  function geometry(drawing=false){
    clear();
    group=new T.Group();
    scene.add(group);
    parts=[];
    anchors=[];segments=[];faces=[];projected=[];drag=null;
    const {length:L,width:B,h,by,bottom,actual_cc:cc,cover}=data;
    const scale=Math.min(L/2300,h/900,B/640);
    const mesh=(geo,mat,p,layer,key)=>{
      const obj=new T.Mesh(geo,new T.MeshStandardMaterial(mat));
      obj.position.copy(p);
      obj.userData={layer,key};
      if(layer==='Fackverk'){
        obj.userData.ink=obj.material.color.clone();
        obj.material.transparent=true;
        obj.material.depthTest=false;
        obj.material.depthWrite=false;
        obj.renderOrder=key.startsWith('N')?4:3;
      }
      if(geo.type==='BoxGeometry')boxAnchors(geo,p,key==='column'?(v.typ==='vagg'?'Vägg':'Pelare'):key||'Fundament',layer);
      group.add(obj);
      if(key) parts.push(obj);
      return obj;
    };
    function box(l,h,b,x,y,z,concrete=false,key=''){
      const geo=new T.BoxGeometry(l,h,b);
      const mat=concrete?{color:0x9cc4da,transparent:true,opacity,depthWrite:false}:
        drawing&&key==='column'?{map:grain,transparent:true,opacity:.58,depthWrite:false}:{map:grain};
      const obj=mesh(geo,mat,V(x,y,z),concrete?'Betong':'',key);
      const lines=new T.LineSegments(new T.EdgesGeometry(geo),new T.LineBasicMaterial({
        color:concrete?0x537b91:0x76828b,transparent:true,opacity:.8}));
      lines.position.copy(obj.position);
      lines.userData.layer=concrete?'Betong':'';
      group.add(lines);
      return obj;
    }
    function rod(p,q,r,color,key='',layer='Armering'){
      const geo=new T.CylinderGeometry(r,r,p.distanceTo(q),key?28:10);
      const obj=mesh(geo,{color,roughness:.48},p.clone().lerp(q,.5),key?'Fackverk':layer,key);
      const name=key?'Stav '+key.slice(1):layer==='Armering'?'Stångcentrum':layer;
      const axis={name,layer:obj.userData.layer,object:obj};
      if(!key)for(const end of [p,q])anchors.push({...axis,p:end});
      else{
        const m=data.members[Number(key.slice(1))];
        axis.name=m.start+'–'+m.end;
      }
      segments.push({...axis,p,q});
      obj.quaternion.setFromUnitVectors(V(0,1,0),q.clone().sub(p).normalize());
      return obj;
    }
    const grid=new T.GridHelper(8*L,80,0xe0e7eb,0xe0e7eb);
    grid.position.y=-.19*L-1;
    grid.material.transparent=true;
    grid.material.opacity=.7;
    grid.renderOrder=-2;
    grid.userData.layer='grid';
    group.add(grid);
    if(data.field){
      box(L,h-v.t_bot,B,0,(h-v.t_bot)/2,0,true);
      box(L+2*data.wing,v.t_bot,B+2*data.wing,0,h-v.t_bot/2,0,true,'Bottenplatta');
      for(const {axis,extra,n,step,end,y,phi} of data.mesh){
        for(let i=0;i<n;i++){
          const d=(i-(n-1)/2)*step;
          const at=t=>axis==='x'?V(t,y,d):V(d,y,t);
          const bar=rod(at(-end),at(end),phi/2,extra?'#b53526':'#536779','',extra?'Förstärkning':'Basnät');
          if(!extra)Object.assign(bar.material,{transparent:true,opacity:.20,depthWrite:false});
        }
      }
    }else{
      box(L,h,B,0,h/2,0,true);
      const col=(drawing ? .20 : .17)*L;
      box(v.b_x,col,by,0,h+col/2,0,false,'column');
    }
    piles=data.field?[{key:'P1',x:0,z:0}]:Array.from({length:v.n_p},(_,i)=>{
      const node='N'+(i+1+v.n_p), [x,y]=data.nodes[node];
      return {node,key:'P'+(i+1),x,z:-y};
    });
    for (const {key,x,z} of piles){
      anchors.push({p:V(x,cover,z),name:key});
      if(!data.field&&(v.delta||data.individual||v.tolerans)){
        const [nx,ny]=data.nominal[Number(key.slice(1))-1];
        anchors.push({p:V(nx,cover,-ny),name:key+' · teoretisk',layer:'Teoretiska'});
      }
      if(!data.steel){
        box(data.a,cover+.19*L,data.a,x,(cover-.19*L)/2,z,false,key);
        continue;
      }
      const top=cover-v.t_pl, base=-.19*L, radius=data.spacing.dimension/2;
      const metal={color:0x788b9d,metalness:.25,roughness:.48};
      mesh(new T.BoxGeometry(data.a,v.t_pl,data.a),metal,V(x,top+v.t_pl/2,z),'',key);
      for(const r of [radius,radius-v.t_p]){
        const geo=new T.CylinderGeometry(r,r,top-base,48,1,true);
        mesh(geo,r===radius?metal:{color:0x394857,side:T.BackSide},V(x,(base+top)/2,z),'',key);
      }
      mesh(new T.RingGeometry(radius-v.t_p,radius,48),metal,V(x,base,z),'',key).rotation.x=Math.PI/2;
    }
    nodes={};
    for (const [k,[x,y,z]] of Object.entries(data.nodes||{})){
      const p=V(x,z+h-v.t/2,-y);
      nodes[k]=p;
      anchors.push({p,name:k,layer:'Fackverk'});
      mesh(new T.SphereGeometry(28*scale,24,16),{color:z===0?red:blue},
        p,'Fackverk',k);
    }
    for (const [i,m] of (data.members||[]).entries())
      rod(nodes[m.start],nodes[m.end],11*scale,m.uls>0?blue:red,'M'+i);
    for(const [key,p] of Object.entries(nodes)){
      const upper=Number(key.slice(1))<=v.n_p;
      const center=upper?p:V(p.x,cover+v.u/2,p.z);
      const geo=new T.BoxGeometry(upper?v.b_x/2:data.a,upper?v.t:v.u,upper?(data.wall?data.numbers.b_eff:by/(data.four?2:1)):data.a);
      boxAnchors(geo,center,'Nodzon '+key,'Nodzoner');
      const solid=new T.Mesh(geo,new T.MeshBasicMaterial({color:0xff9a22,transparent:true,
        opacity:.42,depthTest:false,depthWrite:false}));
      const outline=new T.LineSegments(new T.EdgesGeometry(geo),new T.LineBasicMaterial({
        color:0xca5b00,transparent:true,opacity:.94,depthTest:false,depthWrite:false}));
      for(const obj of [solid,outline]){
        obj.position.copy(center);
        obj.userData={layer:'Nodzoner',node:key};
        obj.renderOrder=obj===solid?1:2;
        group.add(obj);
      }
      parts.push(solid);
    }
    // C-bygel i lokala koordinater: botten längs x, skänklar i positiv y.
    function cBar(vec,end,height,r,axis,color,layer,side=0){
      const bend=barBend(end,height,r);
      if(bend<=r)return;
      rod(vec(-end+bend,0),vec(end-bend,0),r,color,'',layer);
      for(const sign of [-1,1]){
        const arc=mesh(new T.TorusGeometry(bend,r,10,14,Math.PI/2),{color},
          vec(sign*(end-bend),bend),layer,'');
        arc.rotation.z=sign>0?-Math.PI/2:Math.PI;
        if(axis==='y')arc.rotateOnWorldAxis(V(0,1,0),-Math.PI/2);
        if(side)arc.rotateOnWorldAxis(V(0,0,1),side*Math.PI/2);
        if(layer==='Armering')arc.userData.bend=axis;
        if(height>bend){
          const leg=rod(vec(sign*end,bend),vec(sign*end,height),r,color,'',layer);
          if(layer==='Armering')leg.userData.bend=axis;
        }
      }
    }
    for(const {axis,depth,y,end,height,r,layer} of reinforcementBars(data,measuring)){
      const vec=(a,b)=>axis==='x'?V(a,y+b,depth):V(depth,y+b,a);
      cBar(vec,end,height,r,axis,layer==='Armering'?'#52677c':'#0caa68',layer);
    }
    const cage=data.cage;
    if(!cage)return;
    // Två motstående C per nivå. Förskjut en radie åt var sitt håll vid omlottläggningen.
    const {half,end,height,r:rh}=horizontalTie(data);
    for(const level of cage.levels)for(const side of [-1,1]){
      const vec=(a,b)=>V(side*(half-b),level+side*rh,a);
      cBar(vec,end,height,rh,'y','#006252','Sammanhållning',side);
    }
  }

  function setCamera(){
    const next=view==='3D'&&usePerspective?perspective:ortho;
    if(next===camera) return;
    // Keep the orbit target, direction and apparent scale at the target plane.
    const axis=camera.position.clone().sub(controls.target).normalize();
    const zoom=camera===ortho?ortho.zoom:distance/controls.getDistance();
    next.up.copy(camera.up);
    next.zoom=next===ortho?Math.min(controls.maxZoom,Math.max(controls.minZoom,zoom)):1;
    const radius=next===ortho?3*distance:Math.max(controls.minDistance,distance/zoom);
    next.position.copy(controls.target).addScaledVector(axis,radius);
    camera=controls.object=next;
    controls.update();
  }
  function fit(reset=true){
    if(!data||!W||!H) return;
    const {length:L,width:B,h}=data;
    const span=L+B+h, center=V(0,h/2-.01*L,0);
    const zoom=distance/controls.getDistance();
    distance=span;
    controls.maxDistance=4*span;
    controls.minDistance=.54*Math.hypot(L,h+.36*L,B);
    if(reset){
      controls.target.copy(center);
      camera.up.set(0,view==='Plan'?0:1,view==='Plan'?-1:0);
      const direction={'3D':data.four||data.field?[.6,.68,1]:[.44,.36,1],Plan:[0,1,0],'Snitt X':[0,0,1],'Snitt Y':[1,0,0]}[view];
      camera.position.copy(V(...direction).normalize().multiplyScalar(camera===ortho?3*span:distance).add(center));
      camera.zoom=1;
      controls.enableRotate=view==='3D';
      controls.update();
    }else if(camera===perspective){
      camera.position.sub(controls.target).setLength(distance/zoom).add(controls.target);
      controls.update();
    }
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    let dx=0,dy=0;
    for(const x of [-1,1]) for(const y of [-1,1]) for(const z of [-1,1]){
      const wing=data.wing||0;
      const p=V(x*(L/2+wing),y*(h/2+.18*L),z*(B/2+wing)).applyQuaternion(camera.quaternion.clone().invert());
      dx=Math.max(dx,Math.abs(p.x)); dy=Math.max(dy,Math.abs(p.y));
    }
    const heightFraction = data.four&&W<530 ? .57 : view==='3D' && W>530 ? .78 : .72;
    const height=view==='Plan'?Math.min(H*heightFraction,Math.max(1,H-(data.four?132:182))):H*heightFraction;
    const unit=Math.max(2*dx/(W*.79),2*dy/height);
    Object.assign(ortho,{left:-W*unit/2,right:W*unit/2,top:H*unit/2,bottom:-H*unit/2,far:10*span});
    Object.assign(perspective,{aspect:W/H,fov:360/Math.PI*Math.atan(H*unit/(2*distance)),
      near:span/1000,far:10*span});
    ortho.updateProjectionMatrix();
    perspective.updateProjectionMatrix();
    draw();
  }
  function resize(){
    W=host.clientWidth;H=host.clientHeight;
    if(!W||!H) return;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    renderer.setPixelRatio(ratio);
    renderer.setSize(W,H,false);
    overlay.width=W*ratio; overlay.height=H*ratio;
    pen.setTransform(ratio,0,0,ratio,0,0);
    fit(camera.position.lengthSq()===0);
  }
  function project(p){
    const q=p.clone().project(camera);
    return [(1+q.x)*W/2,(1-q.y)*H/2];
  }
  function line(a,b,color,width=1.2){
    pen.beginPath();pen.moveTo(...a);pen.lineTo(...b);
    pen.strokeStyle=color;pen.lineWidth=width;pen.stroke();
  }
  function label(x,y,text,color=teal,rotation=0){
    pen.save();pen.translate(x,y);pen.rotate(rotation);
    pen.font='600 '+(W<530?11:13)+'px system-ui';
    pen.textAlign='center';pen.textBaseline='middle';
    pen.lineWidth=4;pen.lineJoin='round';pen.strokeStyle='white';pen.strokeText(text,0,0);
    pen.fillStyle=color;pen.fillText(text,0,0);pen.restore();
  }
  function dim(p,q,offset,text,hot=false,inner=null){
    let a=project(p),b=project(q);
    let angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
    if(Math.cos(angle)<-.001){[a,b]=[b,a];angle=Math.atan2(b[1]-a[1],b[0]-a[0]);}
    const len=Math.hypot(b[1]-a[1],b[0]-a[0]);
    if(len<text.length*(W<530?5:6)+5 && !hot){
      if(len<25) return;
      text=text.replace(' mm','');
    }
    const color=hot?'#bf4800':teal;
    if(!offset){
      const center=project(V(0,data.h/2,0));
      const dist=(a[0]-center[0])*(-Math.sin(angle))+(a[1]-center[1])*Math.cos(angle);
      offset=(dist<0?-1:1)*(W<530?17:24);
    }
    if(inner){
      // Separate c/c and L even when foreshortening puts their baselines together.
      const gap=([x,y])=>Math.sign(inner.offset)*(
        (y-inner.a[1])*Math.cos(inner.angle)-(x-inner.a[0])*Math.sin(inner.angle));
      const minOffset=Math.abs(inner.offset)+(W<530?24:31)-Math.min(gap(a),gap(b));
      offset=Math.sign(inner.offset)*Math.max(Math.abs(offset),minOffset);
    }
    pen.save();pen.translate(...a);pen.rotate(angle);
    const s=Math.sign(offset);
    for(const [x,sign] of [[0,1],[len,-1]]){
      line([x,0],[x,offset+4*s],color,.8);
      for(const t of [-1,1]) line([x,offset],[x+6*sign,offset+2*t],color);
    }
    line([0,offset],[len,offset],color,hot?2.3:1.2);
    label(len/2,offset+(len<text.length*6+5?10:-9)*s,text,color);
    pen.restore();
    return {a,angle,offset};
  }
  function nodeChain(bx,by){
    const points=[V(-bx/2,data.h,-by/2),nodes.N1,nodes.N2,V(bx/2,data.h,-by/2)];
    const ends=points.map(project);
    const y=project(V(0,data.h,-data.width/2))[1]-20;
    const lengths=points.slice(1).map((p,i)=>num(p.x-points[i].x,3));
    const compact=lengths.some((t,i)=>ends[i+1][0]-ends[i][0]<t.length*(W<530?7:9)+8);
    for(const [x,origin] of ends){
      line([x,origin-5],[x,y-4],teal,.8);
      line([x-3,y+3],[x+3,y-3],teal);
    }
    line([ends[0][0],y],[ends[3][0],y],teal);
    if(compact) label((ends[0][0]+ends[3][0])/2,y-10,lengths.join(' + ')+' mm');
    else lengths.forEach((text,i)=>label((ends[i][0]+ends[i+1][0])/2,y-10,text));
  }
  function columnDimensions(plan,front,side,near,right){
    const {length:L,width:B,h,by}=data;
    const bx=v.b_x, top=h+.17*L, narrow=W<530;
    const mm=narrow?'':' mm';
    const dx=plan?by/2:-near*by/2;
    const p=V(-right*bx/2,top,dx), q=V(right*bx/2,top,dx), r=V(p.x,top,-dx);
    const [x0,y0]=project(p), [x1,y1]=project(q), [x2,y2]=project(r);
    const short=Math.min(Math.hypot(x1-x0,y1-y0),Math.hypot(x2-x0,y2-y0))<40;
    if(view==='3D'&&(short||narrow)){
      const [cx,cy]=project(V(0,top,0));
      const ty=Math.max(43,Math.min(y0,y1,y2)-16);
      line([cx,cy],[cx,ty],teal,.9);
      label(cx,ty,'bₓ × bᵧ  '+num(bx)+' × '+num(by)+mm);
    }else{
      const gap=plan?project(V(0,top,B/2))[1]-y0+21:0;
      if(!side) dim(p,q,gap,'bₓ '+num(bx)+mm);
      if(!front){
        const x=plan?bx/2:p.x;
        dim(V(x,top,-by/2),V(x,top,by/2),plan?-25:0,'bᵧ '+num(by)+mm);
      }
    }
  }
  function pileDimensions(plan,front,side,near){
    const {length:L,width:B,h,actual_cc:cc,a,steel,spacing}=data;
    const narrow=W<530;
    // Both piles have the same section. Point to one, not the schematic shaft length.
    const sign=side?1:plan||front?-1:-near;
    const pile=piles.find(p=>Math.sign(p.x)===sign&&(!data.four||Math.sign(p.z)===near))||piles[0];
    const foot=V(pile.x,plan?data.cover:-.19*L,pile.z+(plan?a/2:0));
    const [x,y]=project(foot);
    const dir=x<W/2?-1:1;
    const lines=steel?['Ø'+num(spacing.dimension)+' × '+num(v.t_p),
      'Plåt '+num(a)+' × '+num(a)+' × '+num(v.t_pl)]:['a₀ '+num(a)+' mm'];
    if(data.field){
      label(W/2,H-15,'P1 · '+lines.join(' · '));
      return;
    }
    if(narrow&&view==='3D'&&layers.Krafter){
      label(W/2,H-(data.four?15:12),lines.join(' · '));
      return;
    }
    const pad=narrow?14:22, row=narrow?14:17;
    const textWidth=Math.max(...lines.map(s=>s.length))*(narrow?6:7.5);
    const tx=Math.max(textWidth/2+6,Math.min(W-textWidth/2-6,x+dir*(pad+textWidth/2)));
    const ty=plan?project(V(0,h,B/2))[1]+18:
      Math.min(H-lines.length*row-(view==='3D'&&tx-textWidth/2<60?50:4),y+pad);
    line([x,y],[tx,ty],teal,1);
    lines.forEach((text,i)=>label(tx,ty+i*row,text));
  }
  // Keep the labels attached to the model when the camera rotates.
  const occupied=[];
  function note(x,y,text,color){
    pen.font='600 '+(W<530?11:13)+'px system-ui';
    const half=pen.measureText(text).width/2+5;
    const tx=Math.max(half,Math.min(W-half,x));
    let ty=y;
    for(let i=0;i<=18;i++){
      const dy=Math.ceil(i/2)*(i%2?18:-18);
      ty=Math.max(11,Math.min(H-11,y+dy));
      if(!occupied.some(([a,b,w])=>Math.abs(a-tx)<half+w&&Math.abs(b-ty)<17))break;
    }
    if(Math.hypot(tx-x,ty-y)>19)line([x,y],[tx,ty],color,.9);
    occupied.push([tx,ty,half]);
    label(tx,ty,text,color);
  }
  function externalLoads(plan,side){
    const {length:L,h,actual_cc:cc,check}=data;
    const color='#184760', narrow=W<530;
    const values=data.wall&&view!=='Snitt X'
      ? [-cc/2,cc/2].map(z=>({x:0,z,load:check.N_rad,down:true}))
      : [{x:0,z:0,load:check.N_Ed,down:true}];
    const grouped=side||(data.four&&view==='Snitt X');
    const loads=data.loads.uls.piles;
    for(const [i,{x,z}] of piles.entries()){
      const twin=grouped?piles.findIndex((p,j)=>i!==j&&(side?p.z===z:p.x===x)):-1;
      if(twin>=0&&twin<i)continue;
      const load=twin<0?num(loads[i],1):loads[i]===loads[twin]?'2 × '+num(loads[i],1):
        num(loads[i],1)+' + '+num(loads[twin],1);
      values.push({x,z,load,down:false});
    }
    for(const {x,z,load,down} of values){
      const [cx,cy]=project(V(x,down?h+.17*L:-.19*L,z));
      const text=(down?num(load,1):load)+' kN';
      const compact=data.four&&!down&&view==='3D';
      if(plan){
        if(data.four&&!down){
          note(cx,cy+(layers.Beteckningar?34:18),'⊙ '+text,color);
          continue;
        }
        if(data.wall){
          note(cx,cy-24,'⊗ '+text,color);
          continue;
        }
        label(cx,data.four?cy:cy+(down?-1:1)*(narrow?39:45),(down?'⊗ ':'⊙ ')+text,color);
        continue;
      }
      const [px,py]=project(V(x,down?h:0,z));
      const len=Math.min(narrow?23:36,Math.hypot(py-cy,px-cx)*(compact ? .52 : .84));
      if(len<10){
        note(cx,cy+(down?-1:1)*24,(down?'⊗ ':'⊙ ')+text,color);
        continue;
      }
      const angle=Math.atan2(py-cy,px-cx);
      if(data.four&&down)for(const d of [0,len/2,len])
        occupied.push([cx+d*Math.cos(angle),cy+d*Math.sin(angle),4]);
      pen.save();pen.translate(cx,cy);pen.rotate(angle);
      for(const [ink,width] of [['white',4.5],[color,2]]){
        line([0,0],[len,0],ink,width);
        for(const s of [-1,1]) line([len-7,4*s],[len,0],ink,width);
      }
      pen.restore();
      if(compact){note(cx,cy+14,text,color);continue;}
      const dir=down||(side&&!data.four)?1:cx<W/2?-1:1;
      pen.font='600 '+(narrow?11:13)+'px system-ui';
      const space=pen.measureText(text).width/2+12;
      const tx=cx+dir*space;
      const offset=tx<space||tx>W-space?-dir:dir;
      note(cx+offset*space,cy+Math.sin(angle)*len*.4,text,color);
    }
  }
  function fourLabels(plan,front,side,narrow){
    const section=front||side;
    const {length:L,members,angles}=data;
    const pair=angles.find(a=>'joint:'+a.joint===selected);
    if(layers.Beteckningar){
      for(const [i,p] of piles.entries()){
        const twin=section?piles.find(t=>t!==p&&(front?t.x===p.x:t.z===p.z)):null;
        if(twin&&piles.indexOf(twin)<i)continue;
        const [x,y]=project(V(p.x,plan?0:-.095*L,p.z));
        const shift=layers.Krafter&&!plan&&!section?(x<W/2?-1:1)*(data.wall?23:14):0;
        note(x+shift,y+(plan?16:0),p.key+(twin?'/'+twin.key:''),'#132c42');
        if(!layers.Fackverk) continue;
        for(const upper of [true,false]){
          const node=upper?'N'+(i+1):p.node;
          const [sx,sy]=project(nodes[node]);
          const tx=sx+(sx<W/2?-1:1)*(narrow?14:22);
          const ty=sy+(upper&&!section&&sy>project(V(0,data.h-v.t/2,0))[1]?1:-1)*(narrow?15:22);
          const other=twin?(upper?'N'+(piles.indexOf(twin)+1):twin.node):'';
          if(!narrow||!upper||plan||section){
            line([sx,sy],[tx,ty],'#526574',.9);
            note(tx,ty,node+(other?'/'+other:''),upper?red:blue);
          }
        }
      }
    }
    if(!layers.Fackverk) return;
    const active=members.findIndex((_,i)=>selected==='M'+i);
    const firstUpper=data.wall?6:8;
    if(layers.Krafter||active>=0){
      const uls=data.loads.uls;
      const varied=data.individual||uls.piles.some(r=>r!==uls.piles[0]);
      const governing=[uls.diagonal,uls.x,uls.y].filter(i=>i!=null);
      if(section&&!data.wall)governing.splice(1,2,...(side?[uls.y,uls.upper_y]:[uls.x,uls.upper_x]));
      if(data.wall&&front)governing.push(uls.upper_x);
      if(data.wall&&side)governing.length=1;
      const indices=active>=0?[active]:varied?governing:data.wall?(side?[1]:front?[0,4,6]:[0,4]):side?[1,5,9]:front?[0,4,8]:[0,4,5];
      for(const i of indices){
        if(active<0&&i>=firstUpper&&narrow)continue;
        const m=members[i];
        const [x,y]=project(nodes[m.start].clone().lerp(nodes[m.end],i<4?.38:.5));
        note(x,y+(i>=firstUpper?-12:14),num(m.uls,1)+' kN',m.uls>0?blue:red);
      }
    }
    jointAngle(pair,active,firstUpper,narrow);
  }
  function jointAngle(pair,active,firstUpper,narrow){
    const {angles,members}=data;
    const slope=selected==='dim:slope'||(!pair&&active>=0&&active<v.n_p);
    if(!layers.Vinklar&&!pair&&!slope&&selected!=='dim:angle') return;
    const member=members[active];
    const a=pair||(selected==='dim:slope'&&angles[0])||angles.find(a=>{
      if(slope&&member)return a.strut[0]===member.start[1];
      if(active>=v.n_p&&active<firstUpper)return a.joint.slice(1)===member.start[1]+member.end[1];
      return selected==='N'+a.joint[1]||selected==='P'+a.joint[0]||selected==='N'+a.joint[0];
    })||angles.find(a=>!a.ok)||angles.find(a=>a.alpha===data.angle);
    if(!a)return;
    const indexed=s=>[...s].map(d=>'₀₁₂₃₄₅₆₇₈₉'[d]).join('');
    const text=slope?'θ'+indexed(a.strut)+' = '+a.slopeLabel:'α'+indexed(a.joint)+' = '+a.angleLabel;
    const ink=slope||a.ok?teal:'#ae2614';
    const [top,at,end]=[...a.joint].map(i=>nodes['N'+i]);
    const u=top.clone().sub(at).normalize();
    const t=end.clone().sub(at).normalize();
    if(slope)t.copy(u).setY(0).normalize();
    const normal=u.clone().cross(t).normalize();
    const radius=.19*Math.min(at.distanceTo(top),at.distanceTo(end));
    const radians=t.angleTo(u);
    const point=f=>project(at.clone().addScaledVector(t.clone().applyAxisAngle(normal,-radians*f),radius));
    const [x,y]=project(at);
    if(Math.abs(normal.dot(camera.position.clone().sub(controls.target).normalize()))<.14){
      note(x,y-26,text,ink);
      return;
    }
    if(slope){
      pen.setLineDash([4,3]);
      line([x,y],project(at.clone().addScaledVector(t,1.3*radius)),teal);
      pen.setLineDash([]);
    }
    pen.beginPath();
    for(let i=0;i<=32;i++)pen.lineTo(...point(i/32));
    pen.strokeStyle=ink;pen.lineWidth=2;pen.stroke();
    const [mx,my]=point(.5);
    const dir=Math.atan2(my-y,mx-x);
    note(mx+Math.cos(dir)*(narrow?39:51),my+Math.sin(dir)*17,text,ink);
  }
  function annotate(){
    const {length:L,width:B,h,actual_cc:cc,by}=data;
    const side=view==='Snitt Y', plan=view==='Plan', front=view==='Snitt X';
    const narrow=W<530;
    if(plan&&!data.field){
      const [x0,y0]=project(V(-v.b_x/2,h,-by/2)),[x1,y1]=project(V(v.b_x/2,h,by/2));
      pen.fillStyle='rgba(219,61,24,0.12)';
      pen.strokeStyle=red;
      pen.fillRect(x0,y0,x1-x0,y1-y0);pen.strokeRect(x0,y0,x1-x0,y1-y0);
      const a=project(V(0,h,-by/2)), b=project(V(0,h,by/2));
      pen.setLineDash([4,3]);line(a,b,red);pen.setLineDash([]);
      if(data.four){
        pen.setLineDash([4,3]);line(project(V(-v.b_x/2,h,0)),project(V(v.b_x/2,h,0)),red);pen.setLineDash([]);
      }
    }
    const right=camera.position.x>=controls.target.x?1:-1;
    const near=camera.position.z>=controls.target.z?1:-1;
    const edge=near*B/2, end=right*L/2, base=-.19*L;
    if(data.field){
      if(layers.Mått&&layers.Fundament){
        if(!side)dim(V(-L/2,0,edge),V(L/2,0,edge),plan?20:0,'L '+num(L)+' mm');
        if(!front)dim(V(end,0,B/2),V(end,0,-B/2),0,'B '+num(B)+' mm');
        if(!plan){
          const x=side?end:-end,z=side?-edge:edge;
          dim(V(x,0,z),V(x,h,z),0,'h '+num(h)+' mm');
          if(front||side)dim(V(-x,h-v.t_bot,-z),V(-x,h,-z),0,num(v.t_bot)+' mm');
        }
      }
      if(layers.Mått&&layers.Påltvärsnitt)pileDimensions(plan,front,side,near);
      if(layers.Beteckningar)label(...project(V(0,plan?0:base*.52,0)),'P1','#132c42');
      return;
    }
    const x=-right*v.cc/2,a=data.a/2;
    const {x:px,z:pz}=piles.find(p=>Math.sign(p.x)===-right&&(!data.four||Math.sign(p.z)===near))||piles[0];
    const local={
      kant_x:[V(-end,0,edge),V(x-right*a,0,edge),'eₓ',v.kant_x],
      kant_y:[V(end,0,edge),V(end,0,near*(a+(data.four?v.cc/2:0))),'eᵧ',v.kant_y],
      b_x:[V(-v.b_x/2,h+.17*L,0),V(v.b_x/2,h+.17*L,0),'bₓ',v.b_x],
      b_y:[V(v.b_x/2,h+.17*L,-by/2),V(v.b_x/2,h+.17*L,by/2),'bᵧ',by],
      a_0:[V(px-a,data.cover,pz),V(px+a,data.cover,pz),'a₀',data.a],
      h_ing:[V(px,0,pz),V(px,data.cover,pz),'hᵢₙg',data.cover],
      a_p:v.a_p>0&&!plan?[V(px,data.cover,pz),V(px,data.cover+v.a_p,pz),'aₚ',v.a_p]:null,
      t:[V(0,h,0),V(0,h-v.t,0),'t',v.t],
      u:[V(px,data.cover,pz),V(px,data.cover+v.u,pz),'u',v.u],
      d:[V(-end,h,edge),V(-end,data.bottom,edge),'d',data.d],
      z:[V(-end,h-v.t/2,edge),V(-end,data.bottom,edge),'z',data.z],
    }[selected.slice(4)];
    if(selected.startsWith('dim:')&&local){
      const [p,q,name,val]=local;
      dim(p,q,-36,name+' '+num(val)+' mm',true);
    }else
    if(layers['Mått'] || selected.startsWith('dim:')){
      const measure=(key,p,q,offset,text,inner)=>{
        const hot=selected==='dim:'+key;
        const enabled=key==='cc'?layers.Pålavstånd:layers.Fundament;
        if((layers.Mått&&enabled)||hot) return dim(p,q,offset,text,hot,inner);
      };
      const chain=plan&&layers.Fackverk&&layers.Nodavstånd;
      if(!side) {
        const gap=layers.Överbyggnad||layers.Påltvärsnitt?58:31;
        const lengthLine=measure('length',V(-L/2,0,edge),V(L/2,0,edge),plan?gap:0,'L '+num(L)+' mm');
        const face=data.four?(plan?-cc/2:near*cc/2):plan?-edge:0;
        const distance=selected==='dim:cc'?v.cc:cc;
        measure('cc',V(-distance/2,base,face),V(distance/2,base,face),plan?(data.four?-22:chain?-56:-28):0,
          (data.individual?'c/c₀ ':'c/c ')+num(distance)+' mm',plan?null:lengthLine);
      }
      if(!front){
        const widthLine=measure('width',V(end,0,B/2),V(end,0,-B/2),0,'B '+num(B)+' mm');
        if(data.four){
          const x=plan?-end:right*cc/2;
          const distance=selected==='dim:cc'?v.cc:cc;
          measure('cc',V(x,base,-distance/2),V(x,base,distance/2),plan?-24:0,(data.individual?'c/c₀ ':'c/c ')+num(distance)+' mm',plan?null:widthLine);
        }
      }
      if(!plan) measure('h',V(-end,0,edge),V(-end,h,edge),0,'h '+num(h)+' mm');
      if(layers.Mått){
        if(layers.Överbyggnad) columnDimensions(plan,front,side,near,right);
        if(layers.Påltvärsnitt) pileDimensions(plan,front,side,near);
        if(chain) nodeChain(v.b_x,by);
      }
    }
    occupied.length=0;
    if(layers.Krafter) externalLoads(plan,side);
    if(data.four) fourLabels(plan,front,side,narrow);
    else if(layers.Beteckningar){
      for(const [i,sign] of [-1,1].entries()){
        const combined=side&&piles[0].z===piles[1].z;
        if(combined&&i===0) continue;
        const [x,y]=project(V(piles[i].x,plan?0:base*.52,piles[i].z));
        const shift=layers.Krafter&&!plan?(side?-26:15*(x<W/2?1:-1)):0;
        const lift=narrow&&view==='3D'&&layers.Mått&&layers.Fundament?10:0;
        label(x+shift,y+(plan?19:0)-lift,combined?'P1/P2':'P'+(i+1),'#132c42');
        if(!layers.Fackverk) continue;
        for(const j of [1,3]){
          const name='N'+(i+j), [nx,ny]=project(nodes[name]);
          const dx=side?0:sign*near*(narrow?15:23);
          const anchor=[nx+dx,ny-(narrow?18:27)];
          line([nx,ny],anchor,'#526574',.9);
          label(...anchor,combined?'N'+j+'/N'+(j+1):name,j===1?red:blue);
        }
      }
    }
    let angleLabel;
    if(!data.four&&data.individual&&layers.Fackverk){
      const pair=data.angles.find((p,i)=>selected==='M'+i);
      jointAngle(pair,-1,0,narrow);
    }
    if(!data.four && !data.individual && !plan && !side && (layers.Vinklar||selected==='dim:angle'||selected==='dim:slope') && layers.Fackverk){
      const normal=camera.position.clone().sub(controls.target).normalize();
      if(Math.abs(normal.z)>.28){
        // The two arcs coincide in this vertical plane. Label the selected joint only.
        const second=['M1','N4','P2'].includes(selected);
        const pair=data.angles[second?1:0], sign=second?-1:1;
        const radius=Math.min(cc*.22,data.members[second?1:0].length*.34);
        const point=(i,r)=>{
          const a=pair.alpha*Math.PI/180*i/32;
          return project(nodes['N'+pair.joint[1]].clone().add(V(sign*r*Math.cos(a),r*Math.sin(a),0)));
        };
        pen.beginPath();
        for(let i=0;i<=32;i++) pen.lineTo(...point(i,radius));
        const color=data.angle_check.ok?teal:'#ae2614';
        pen.strokeStyle=color;pen.lineWidth=1.6;pen.stroke();
        const [x,y]=point(16,radius);
        const indexed=(symbol,digits)=>symbol+[...digits].map(d=>'₀₁₂₃₄₅₆₇₈₉'[d]).join('');
        const slope=indexed('θ',pair.strut), joint=indexed('α',pair.joint);
        const text=selected==='dim:slope'?slope:narrow||selected==='dim:angle'?joint:slope+' = '+joint;
        const value=selected==='dim:slope'?pair.slopeLabel:pair.angleLabel;
        const tx=x+near*sign*(narrow?32:52);
        const ty=y-(narrow?7:3);
        label(tx,ty,text+' = '+value,color);
        angleLabel=[tx,ty];
      }
    }
    if(!data.four && !side && !plan && layers.Fackverk) for(const [i,m] of data.members.entries()){
      if(selected!=='M'+i && (!layers.Krafter || (narrow && (i===1||i===2)))) continue;
      const [x,y]=project(nodes[m.start].clone().lerp(nodes[m.end],.5));
      const overlaps=angleLabel&&Math.abs(x-angleLabel[0])<100&&Math.abs(y-16-angleLabel[1])<20;
      const below=i===3&&(overlaps||!(layers.Mått&&layers.Fundament));
      label(x,y+(below?16:i<2?-12:-16),num(m.uls,1)+' kN',i===3?blue:red);
    }
    if(!front && !side && !plan){
      const origin=[30,H-30];
      for(const [axis,vec,color] of [['X',V(1,0,0),red],['Y',V(0,0,-1),teal],['Z',V(0,1,0),blue]]){
        const q=vec.applyQuaternion(camera.quaternion.clone().invert());
        if(Math.hypot(q.x,q.y)<.3) continue;
        line(origin,[30+q.x*18,H-30-q.y*18],color,2);
        label(30+q.x*26,H-30-q.y*26,axis,color);
      }
    }
  }
  // Draw the report plane and its edges against the truss depth buffer. The
  // near half of the diagonal must remain visible through the intersection.
  function reportProjection(hull,face,base,world,unit){
    function draw(geometry,color,order,opacity=1){
      const material=new T.MeshBasicMaterial({color,side:T.DoubleSide,transparent:true,
        opacity,depthTest:true,depthWrite:false,forceSinglePass:true});
      const mesh=new T.Mesh(geometry,material);
      mesh.renderOrder=order;
      group.add(mesh);
    }
    // Camera-facing strips preserve line weights and dash lengths on paper.
    const normal=camera.getWorldDirection(V());
    function stroke(points,color,width,order,dashed=false){
      const vertices=[];
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],side=V().subVectors(b,a).cross(normal);
        const length=side.length()/unit;
        if(!length)continue;
        side.normalize().multiplyScalar(width*unit/2);
        for(let d=0;d<length;d+=dashed?20:length){
          const p=a.clone().lerp(b,d/length),q=dashed?a.clone().lerp(b,Math.min(1,(d+11)/length)):b;
          const left=p.clone().sub(side),right=q.clone().add(side);
          vertices.push(left,p.clone().add(side),right,left,right,q.clone().sub(side));
        }
      }
      if(vertices.length)draw(new T.BufferGeometry().setFromPoints(vertices),color,order);
    }
    const corners=hull.map(world);
    hull.forEach((point,i)=>stroke([base(point),corners[i]],'#809fa4',2.45,7,true));
    const plane=new T.BufferGeometry().setFromPoints(corners);
    plane.setIndex(corners.slice(2).flatMap((_,i)=>[0,i+1,i+2]));
    draw(plane,'#07b69b',8,.30);
    stroke([...corners,corners[0]],teal,3,9);
    if(face)stroke([...face,face[0]].map(world),'#375862',3,10,true);
  }

  function projections(locator=null){
    const print=locator!==null;
    const {hull,face,s,c,sin,cos}=nodeProjection(data,active-1,locator?.height);
    if(print&&!face.length)return;
    const scale=locator?.scale??1;
    const pile=piles[active-1], base=print?nodes[data.members[active-1].end]:V(pile.x,data.cover+v.u/2,pile.z);
    const top=nodes['N'+active];
    const sx=Math.sign(top.x-pile.x)||1,sz=Math.sign(top.z-pile.z)||1;
    const axis=V(sx*c*cos,sin,sz*s*cos),across=V(-sx*s,0,sz*c),up=V(-sx*c*sin,cos,-sz*s*sin);
    const center=print?base.clone().lerp(top,.46):base.clone().addScaledVector(axis,data.members[active-1].length*.39);
    const world=([x,y])=>center.clone().addScaledVector(across,scale*x).addScaledVector(up,scale*y);
    const corner=([,,x,y,z])=>base.clone().addScaledVector(V(sx*x,z,sz*y),scale);
    const showFace=(data.four&&!data.wall||data.individual)&&data.area_model!=='sexhorning';
    if(print)return reportProjection(hull,showFace?face:null,corner,world,locator.unit);
    const map=xy=>project(world(xy));
    pen.save();
    const dash=[5,4];
    pen.setLineDash(dash);
    for(const point of hull)line(project(corner(point)),map(point),'#426c75',1);
    function polygon(points,color,fill,dashed){
      if(!points.length) return;
      const name=(dashed?'Vald tryckyta':'Projektion')+' · '+pile.key;
      projected.push({vertices:points.map(world),p:center,name,layer:'Yta'});
      pen.setLineDash(dashed?dash:[]);
      pen.beginPath();
      for(const p of points) pen.lineTo(...map(p));
      pen.closePath();pen.fillStyle=fill;pen.fill();
      pen.strokeStyle=color;pen.lineWidth=2;pen.stroke();
    }
    polygon(hull,teal,'#14b69e55',false);
    if(showFace)polygon(face,'#133752','#ffffff55',true);
    pen.restore();
  }

  // Reuse the export scene after capturing the overview, with the governing pile in front.
  function nodeIllustration(){
    const index=data.loads.uls.diagonal;
    active=index+1;
    const {start,end}=data.members[index],pile=nodes[end];
    const spatial=data.four&&!data.wall;
    const direction=V(Math.sign(pile.x)*(spatial ? .22 : -.58),
      spatial ? .14 : .30,data.four?Math.sign(pile.z)||1:1);
    camera.position.copy(direction.normalize().multiplyScalar(distance*3).add(controls.target));
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    // Size the locator in the camera plane, independently of the actual bearing plate.
    const inView=p=>p.clone().applyMatrix4(camera.matrixWorldInverse);
    const bounds=Object.values(nodes).map(inView);
    const xs=bounds.map(p=>p.x),ys=bounds.map(p=>p.y);
    const width=Math.max(...xs)-Math.min(...xs),height=Math.max(...ys)-Math.min(...ys);
    const a=inView(nodes[start]),b=inView(pile);
    H=Math.round(W/1.9);
    const unit=1.14*Math.max(width/W,height/H);
    const sheetWidth=W*unit,hotDiameter=.020*sheetWidth;
    const marker=Math.max(2.6*hotDiameter,Math.min(.105*sheetWidth,.32*Math.hypot(a.x-b.x,a.y-b.y)));
    // The schematic box must enclose the node symbol, even for shallow bearing zones.
    const scale=marker/(Math.SQRT2*data.a);
    const zoneHeight=Math.max(1.7*hotDiameter/scale,Math.min(v.u,data.a));
    for(const obj of group.children){
      const {key,layer,node}=obj.userData;
      obj.visible=layer==='Fackverk'||node===end;
      if(node===end){
        obj.position.copy(pile);
        obj.scale.set(scale,scale*zoneHeight/v.u,scale);
        obj.renderOrder=obj.isMesh ? 5 : 6;
        obj.material.depthTest=true;
        obj.material.opacity=obj.isMesh ? .24 : .67;
      }
      if(layer!=='Fackverk')continue;
      const hot=key===start||key===end||key==='M'+index,dot=key.startsWith('N');
      const color=hot?red:dot?'#617e93':data.members[+key.slice(1)].uls_ends?'#86a9c5':'#c4b8b6';
      obj.material.color.set(color).multiplyScalar(.47);
      obj.material.emissive.set(color).multiplyScalar(.53);
      // Keep line weights and node diameters proportional to the printed figure.
      obj.material.depthTest=obj.material.depthWrite=true;
      const diameter=dot ? (hot ? hotDiameter : .014*sheetWidth) : (hot ? .007 : .0045)*sheetWidth;
      const geometry=obj.geometry.parameters;
      const r=diameter/(2*(dot?geometry.radius:geometry.radiusTop));
      obj.scale.set(r,dot?r:1,r);
    }
    renderer.setSize(W,H,false);
    const x=(Math.min(...xs)+Math.max(...xs))/2,y=(Math.min(...ys)+Math.max(...ys))/2;
    Object.assign(camera,{left:x-W*unit/2,right:x+W*unit/2,top:y+H*unit/2,bottom:y-H*unit/2,zoom:1});
    camera.updateProjectionMatrix();
    projections({scale,height:zoneHeight,unit});
    renderer.render(scene,camera);
    return canvas.toDataURL();
  }

  function theoretical(){
    const color='#71459c',a=data.a/2;
    pen.save();
    pen.setLineDash([5,3]);
    const drawn=new Set();
    for(const [i,p] of piles.entries()){
      const [x,y]=data.nominal[i],z=-y;
      const key=view==='Snitt X'?x:view==='Snitt Y'?z:i;
      if(drawn.has(key)&&!data.individual)continue;
      drawn.add(key);
      const loop=level=>[[-a,-a],[a,-a],[a,a],[-a,a]].map(([dx,dz])=>project(V(x+dx,level,z+dz)));
      const base=-.19*data.length,plate=data.cover-v.t_pl;
      const top=loop(data.cover),bottom=loop(data.steel?plate:base);
      const dash=(a,b)=>{line(a,b,'#ffffffcd',3);line(a,b,color,1.5)};
      for(let j=0;j<4;j++){
        dash(top[j],top[(j+1)%4]);
        if(view!=='Plan'){
          dash(top[j],bottom[j]);
          dash(bottom[j],bottom[(j+1)%4]);
        }
      }
      if(data.steel&&view!=='Plan'){
        const r=data.spacing.dimension/2;
        const ring=(level,t)=>project(V(x+r*Math.cos(t),level,z+r*Math.sin(t)));
        for(const level of [plate,base]){
          pen.beginPath();
          for(let i=0;i<=48;i++)pen.lineTo(...ring(level,i*Math.PI/24));
          pen.strokeStyle=color;pen.lineWidth=1.5;pen.stroke();
        }
        const t=Math.atan2(camera.position.z-controls.target.z,camera.position.x-controls.target.x);
        for(const d of [t-Math.PI/2,t+Math.PI/2])dash(ring(plate,d),ring(base,d));
      }
      const [cx,cy]=project(V(x,data.cover,z));
      pen.setLineDash([]);
      line([cx-5,cy],[cx+5,cy],color,1.6);line([cx,cy-5],[cx,cy+5],color,1.6);
      const [tx,ty]=project(V(p.x,data.cover,p.z));
      const ink=data.offsets[i].outside?'#b62917':color;
      const len=Math.hypot(tx-cx,ty-cy);
      if(len>.5){
        line([cx,cy],[tx,ty],ink,2);
        const dir=Math.atan2(ty-cy,tx-cx),size=Math.min(8,len*.6);
        for(const a of [dir-.45,dir+.45])line([tx,ty],[tx-size*Math.cos(a),ty-size*Math.sin(a)],ink,2);
      }
      if(v.tolerans&&(view==='Plan'||view==='3D')){
        pen.setLineDash([2,3]);pen.strokeStyle=ink;pen.lineWidth=1.5;pen.beginPath();
        for(let j=0;j<=64;j++){
          const t=j*Math.PI/32;
          pen.lineTo(...project(V(x+v.tolerans*Math.cos(t),data.cover,z+v.tolerans*Math.sin(t))));
        }
        pen.stroke();
      }
      pen.setLineDash([5,3]);
    }
    pen.restore();
  }
  // Only scale the symbol and the cylinder cross-section, never the member length.
  function styleTruss(obj,detail){
    const {key,ink}=obj.userData;
    const node=key.startsWith('N');
    const radius=obj.geometry.parameters[node?'radius':'radiusTop'];
    const zone=node?(Number(key.slice(1))<=v.n_p?v.t:v.u):Math.min(v.t,v.u);
    const limit=layers.Nodzoner?zone*(node ? .15:.075):Infinity;
    const target=Math.min(radius*(node ? .4:.5),limit);
    const scale=1+detail*(target/radius-1);
    obj.scale.set(scale,node?scale:1,scale);
    // Fade from shaded solids to flat drawing colours in detail views.
    obj.material.color.copy(ink).multiplyScalar(1-detail);
    obj.material.emissive.copy(ink).multiplyScalar(detail);
    obj.material.roughness=node?1:.48+.52*detail;
  }
  let active=1;
  function draw(){
    if(!data||!group||!W||!H) return;
    const zoom=camera===ortho?camera.zoom:distance/controls.getDistance();
    // The perspective camera can reach its near limit before 2.5x.
    const fullDetail=Math.min(2.5,distance/controls.minDistance);
    const t=Math.max(0,Math.min(1,(zoom-1)/(fullDetail-1)));
    const close=t*t*(3-2*t);
    const detail=view==='3D' ? close : view==='Plan' ? .5+.5*close : 1;
    for(const o of group.children){
      const {layer,key}=o.userData;
      o.visible=layer==='grid'?view==='3D':!layer||layers[layer];
      if(o.userData.bend===(view==='Snitt Y'?'x':view==='Snitt X'?'y':null)) o.visible=false;
      if(layer==='Fackverk')styleTruss(o,detail);
      if(o.userData.node&&o.isMesh)o.material.opacity=o.userData.node===selected ? .7-.3*detail : .42-.24*detail;
      if(layer==='Betong'&&o.isMesh) o.material.opacity=opacity;
      if(key){
        const hit=selected.startsWith('joint:')?selected.slice(6):'';
        const member=hit&&key.startsWith('M')?data.members[Number(key.slice(1))]:null;
        const hot=key===selected||piles.some(p=>p.node===key&&p.key===selected)
          ||(hit&&key==='N'+hit[1])||(member&&[hit.slice(0,2),hit.slice(1),hit[2]+hit[1]].includes(member.start[1]+member.end[1]))
          ||(selected==='dim:cc'&&key.startsWith('P'));
        if(hot)o.material.emissive.setHex(0x009b70);
        else if(layer!=='Fackverk')o.material.emissive.setHex(0);
        if(key==='column'&&view==='Plan') o.visible=false;
      }
    }
    renderer.render(scene,camera);
    drawOverlay();
  }
  function crackSections(){
    const section=view.startsWith('Snitt');
    const {length:L,width:B,h}=data;
    for(const [axis,b] of Object.entries(data.bands||{x:data.numbers})){
      if(!b?.h_c_eff)continue;
      const x=axis==='x';
      // In a transverse section show the strip cut across its bars. For a
      // single reinforcement direction also show its longitudinal section.
      const longitudinal=section&&view==='Snitt X'&&x;
      if(section&&data.bands?.y&&x===(view==='Snitt X'))continue;
      const ink=x?'#00796f':'#216dab';
      const offsets=data.four&&!longitudinal?[-v.cc/2,v.cc/2]:[0];
      for(const mid of offsets){
        const half=b.b_verksam/2;
        const point=(u,y,t)=>project(x?V(u,y,t):V(t,y,u));
        const corners=section?
          [0,b.h_c_eff].flatMap((y,i)=>[-1,1].map(sign=>{
            const s=i?-sign:sign;
            return longitudinal?point(s*L/2,y,0):point(0,y,mid+s*half);
          })):
          [[-1,-1],[1,-1],[1,1],[-1,1]].map(([s,t])=>point(s*(x?L:B)/2,b.h_c_eff,mid+t*half));
        pen.save();
        pen.beginPath();
        corners.forEach(([a,c],i)=>i?pen.lineTo(a,c):pen.moveTo(a,c));
        pen.closePath();
        pen.fillStyle=ink+(section?'38':'24');pen.fill();
        pen.strokeStyle=ink;pen.lineWidth=1.5;pen.stroke();
        if(section){
          const across=(y,color,dash)=>{
            const p=s=>longitudinal?point(s*L/2,y,0):point(0,y,mid+s*half);
            pen.setLineDash(dash);line(p(-1),p(1),color,2);
          };
          across(h-b.x,'#833491',[8,4]);
          across(b.center??data.bottom,'#b84909',[]);
        }
        pen.restore();
      }
    }
  }
  function drawOverlay(){
    pen.clearRect(0,0,W,H);
    projected=[];
    if(!data.field){
      if(layers.Spricktvärsnitt)crackSections();
      if((v.delta||data.individual||v.tolerans)&&layers.Teoretiska)theoretical();
      if(layers.Yta)projections();
    }
    if(!measuring||!areaMode)annotate();
    if(measuring)drawMeasure();
    else if(drag?.moved)drawDrag();
  }

  // Plan and sections measure in the drawing plane. In 3D retain the true depth.
  function measurementPoint(e){
    const ndc=pointerRay(e);
    const x=(1+ndc.x)*W/2,y=(1-ndc.y)*H/2;
    const limit=e.pointerType==='touch'?16:9;
    if(areaMode){
      alternatives=[];
      for(const face of [...projected,...faces]){
        if(!layers[face.layer])continue;
        const {vertices}=face;
        const path=new Path2D();
        for(const p of vertices)path.lineTo(...project(p));
        path.closePath();
        pen.save();pen.resetTransform();
        const inside=pen.isPointInPath(path,x,y);
        pen.restore();
        if(!inside)continue;
        const area=V(0,0,0);
        for(const [i,p] of vertices.entries())area.add(p.clone().cross(vertices[(i+1)%vertices.length]));
        alternatives.push({...face,area:area.length()/2,depth:face.p.clone().project(camera).z});
      }
      alternatives.sort((a,b)=>a.layer===b.layer?a.depth-b.depth:a.layer==='Yta'?-1:1);
      return alternatives[0];
    }
    const hits=[];
    function candidate(item,p,d,penalty){
      if(d>limit)return;
      const point=p.clone();
      if(view==='Plan')point.y=0;
      if(view==='Snitt X')point.z=0;
      if(view==='Snitt Y')point.x=0;
      const score=d+penalty+(item.layer==='Betong'?3:0);
      hits.push({p:point,name:item.name,score});
    }
    const visible=a=>(!a.layer||layers[a.layer])&&(!a.object||a.object.visible);
    if(snap){
      const corners=[],edges=[];
      for(const {vertices,name,layer,p} of projected){
        corners.push({p,name:name+' · centrum',layer});
        vertices.forEach((v,i)=>{
          corners.push({p:v,name:name+' · hörn',layer});
          edges.push({p:v,q:vertices[(i+1)%vertices.length],name:name+' · kant',layer});
        });
      }
      // Search all visible layers in screen space, independent of concrete depth.
      for(const a of corners.concat(anchors)){
        if(!visible(a))continue;
        const [u,w]=project(a.p);
        candidate(a,a.p,Math.hypot(u-x,w-y),a.layer==='Fackverk'?0:1);
      }
      for(const edge of edges.concat(segments)){
        if(!visible(edge))continue;
        const a=edge.p.clone().project(camera), b=edge.q.clone().project(camera);
        const dx=(b.x-a.x)*W/2,dy=(a.y-b.y)*H/2;
        const px=x-(a.x+1)*W/2, py=y-(1-a.y)*H/2;
        const size=dx*dx+dy*dy;
        if(size<.01)continue;
        const t=Math.max(0,Math.min(1,(px*dx+py*dy)/size));
        const d=Math.hypot(px-t*dx,py-t*dy);
        if(d>limit)continue;
        // Interpolate depth AFTER projection, then unproject (also for perspective).
        const p=a.lerp(b,t).unproject(camera);
        candidate(edge,p,d,6);
        if(Math.abs(t-.5)*Math.sqrt(size)<limit){
          const mid=edge.p.clone().lerp(edge.q,.5),[mx,my]=project(mid);
          candidate({...edge,name:edge.name+' · mitt'},mid,Math.hypot(mx-x,my-y),2);
        }
      }
    }
    if(view==='3D'){
      if(!hits.length){
        const surfaces=ray.intersectObjects(group.children.filter(o=>o.isMesh&&o.visible&&o.material.opacity>0&&o.userData.layer!=='Fackverk'),false);
        for(const hit of surfaces){
          const {layer,key}=hit.object.userData;
          candidate({name:(layer||key||'Modell')+' · yta',layer},hit.point,0,0);
        }
      }
    }else if(!hits.length)candidate({name:'Fri punkt'},V(ndc.x,ndc.y,0).unproject(camera),0,0);
    alternatives=[];
    for(const hit of hits.sort((a,b)=>a.score-b.score)){
      if(!alternatives.some(other=>other.p.distanceTo(hit.p)<.01))alternatives.push(hit);
    }
    return alternatives[0];
  }
  function drawMeasure(){
    const a=points[0], b=points[1]||cursor;
    const count=cursor&&alternatives.length>1?' ('+(alternatives.indexOf(cursor)+1)+'/'+alternatives.length+')':'';
    if(areaMode){
      const item=a||cursor;
      if(item){
        pen.save();pen.beginPath();
        for(const p of item.vertices)pen.lineTo(...project(p));
        pen.closePath();pen.fillStyle='#00797044';pen.fill();
        pen.strokeStyle=teal;pen.lineWidth=2.5;pen.stroke();pen.restore();
        label(...project(item.p),num(item.area,1)+' mm²');
      }
      showDistance(item?.area,points.length,item?item.name+count:'');
      return;
    }
    const length=a&&b?a.p.distanceTo(b.p):null;
    const color='#ab4035';
    pen.save();
    if(length!=null){
      const start=project(a.p),end=project(b.p);
      if(points.length<2)pen.setLineDash([5,4]);
      line(start,end,color,2);
      pen.setLineDash([]);
      const caption=num(length,1)+' mm';
      const x=Math.min(W-55,Math.max(55,(start[0]+end[0])/2));
      const y=Math.min(H-14,Math.max(14,(start[1]+end[1])/2-17));
      label(x,y,caption,color);
    }
    for(const point of [a,b]){
      if(!point)continue;
      const [x,y]=project(point.p);
      if(point===cursor){
        pen.beginPath();pen.arc(x,y,9,0,Math.PI*2);
        pen.strokeStyle='white';pen.lineWidth=4;pen.stroke();
        pen.strokeStyle=teal;pen.lineWidth=2;pen.stroke();
        line([x-13,y],[x+13,y],teal);line([x,y-13],[x,y+13],teal);
      }
      pen.beginPath();pen.arc(x,y,4,0,Math.PI*2);
      pen.fillStyle='white';pen.fill();
      pen.strokeStyle=color;pen.lineWidth=2;pen.stroke();
    }
    pen.restore();
    const names=[a,b].filter(Boolean).map(pt=>pt.name).join(' → ');
    showDistance(length,points.length,names+count);
  }
  function pointerRay(e){
    const r=canvas.getBoundingClientRect();
    const ndc=new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);
    ray.setFromCamera(ndc,camera);
    return ndc;
  }
  let pivot=null,down=null;
  function pick(e){
    pointerRay(e);
    const hits=ray.intersectObjects(parts.filter(p=>p.visible),false);
    const obj=hits.find(h=>h.object.userData.key?.startsWith('N'))||
      hits.find(h=>h.object.userData.node)||hits[0];
    return obj?.object.userData.node||obj?.object.userData.key||'';
  }
  function planPoint(e){
    const p=pointerRay(e);
    return V(p.x,p.y,0).unproject(camera);
  }
  function draggable(e){
    if(!movePile||!data?.individual||view!=='Plan'||measuring)return null;
    const pos=planPoint(e);
    return piles.find(p=>Math.max(Math.abs(p.x-pos.x),Math.abs(p.z-pos.z))<=data.a/2);
  }
  function drawDrag(){
    const {x,y,pile}=drag, a=data.a/2, [cx,cy]=project(V(x,0,-y));
    pen.save();pen.beginPath();
    for(const [i,j] of [[-1,-1],[1,-1],[1,1],[-1,1]])pen.lineTo(...project(V(x+i*a,0,-y+j*a)));
    pen.closePath();pen.strokeStyle=teal;pen.lineWidth=2;pen.stroke();
    pen.fillStyle='#00aa8840';pen.fill();pen.restore();
    line(project(V(pile.x,0,pile.z)),[cx,cy],teal,2);
    label(Math.max(84,Math.min(W-84,cx)),Math.max(14,cy-20),pile.key+' · Δx '+drag.dx+' · Δy '+drag.dy);
  }
  function stopDrag(){
    if(!drag)return;
    const {id}=drag;drag=null;
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    canvas.style.cursor='grab';drawOverlay();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||e.shiftKey||e.ctrlKey)return;
    const pile=draggable(e);
    if(!pile)return;
    e.stopImmediatePropagation();down=null;
    drag={pile,id:e.pointerId,start:planPoint(e),u:e.clientX,w:e.clientY};
    canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});
    canvas.style.cursor='grabbing';
  },true);
  canvas.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const {pile,dx,dy,moved}=drag;stopDrag();
    if(moved)movePile(piles.indexOf(pile)+1,dx,dy);
    else pickNode(+pile.node.slice(1));
  };
  canvas.onpointercancel=canvas.onlostpointercapture=stopDrag;
  canvas.onkeydown=e=>{
    if(e.key==='Escape'&&drag){e.stopPropagation();e.preventDefault();stopDrag()}
  };
  canvas.tabIndex=-1;
  canvas.onpointerdown=e=>{
    down=e.button===0?[e.clientX,e.clientY]:null;
    if(measuring){
      if(e.pointerType==='touch'||e.button!==0)cursor=null;
      canvas.focus({preventScroll:true});
    }
  };
  canvas.onclick=e=>{
    if(!data||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
    if(measuring){
      const point=cursor||measurementPoint(e);
      if(!point)return;
      if(areaMode){points=[point];cursor=null;draw();return}
      if(points.length===2)points=[];
      if(!points.length||points[0].p.distanceTo(point.p)>1e-6)points.push(point);
      cursor=null;draw();return;
    }
    const key=pick(e);
    if(!data.field&&/^[NP]/.test(key))pickNode(+key.slice(1)+(key[0]==='P'?v.n_p:0));
  };
  function startOrbit(e){
    pivot=null;
    if(!group||view!=='3D'||!e.isPrimary||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey) return;
    const ndc=pointerRay(e);
    const hits=ray.intersectObjects(group.children.filter(o=>o.isMesh&&o.visible),false);
    // The truss is drawn on top, and the transparent cap lets us pick the steel inside.
    const hit=hits.find(h=>h.object.userData.layer==='Fackverk')
      ??hits.find(h=>h.object.userData.layer!=='Betong')
      ??hits.find(h=>h.object.material.opacity>0);
    // On empty space, use the plane through the current orbit target.
    const point=hit?.point??V(ndc.x,ndc.y,controls.target.clone().project(camera).z).unproject(camera);
    const offset=point.clone().sub(controls.target).applyQuaternion(camera.quaternion.clone().invert());
    pivot={point,offset};
  }
  canvas.addEventListener('pointerdown',startOrbit);
  controls.addEventListener('end',()=>{pivot=null});
  controls.addEventListener('change',()=>{
    cursor=null;
    if(pivot){
      // Move camera and target together so the pivot stays at its original screen position.
      const shift=pivot.point.clone().sub(pivot.offset.clone().applyQuaternion(camera.quaternion))
        .sub(controls.target);
      camera.position.add(shift);
      controls.target.add(shift);
    }
    draw();
  });
  canvas.onpointermove=e=>{
    if(drag&&drag.id===e.pointerId){
      if(!drag.moved&&Math.hypot(e.clientX-drag.u,e.clientY-drag.w)<3)return;
      const shift=planPoint(e).sub(drag.start),pile=drag.pile;
      const [x,y]=data.nominal[piles.indexOf(pile)];
      const bound=(d,span,origin)=>{
        const limit=(span-data.a)/2;
        return Math.max(Math.floor(-limit-origin)+1,Math.min(Math.ceil(limit-origin)-1,Math.round(d)));
      };
      const dx=bound(pile.x+shift.x-x,data.length,x),dy=bound(-pile.z-shift.z-y,data.width,y);
      Object.assign(drag,{dx,dy,x:x+dx,y:y+dy,moved:true});
      drawOverlay();return;
    }
    if(!data||e.buttons) return;
    if(measuring){
      if(points.length<(areaMode?1:2)){
        cursor=measurementPoint(e);
        drawOverlay();
      }
      return;
    }
    const hit=pick(e);
    canvas.style.cursor=draggable(e)?'move':/^[NP]/.test(hit)?'pointer':'grab';
    highlight(hit);
  };
  canvas.onpointerleave=()=>{
    if(measuring){cursor=null;draw()}
    else highlight('');
  };
  const ro=new ResizeObserver(resize); ro.observe(host);
  return {
    illustration(next,reinforcement){
      data=next;v=data.values;
      layers={Betong:true,Nodzoner:false,Fackverk:!reinforcement,Armering:reinforcement,Korg:reinforcement,Sammanhållning:reinforcement,Basnät:true,Förstärkning:true};
      opacity=reinforcement ? .11 : .12;
      geometry(reinforcement);resize();fit();
      for(const obj of group.children){
        const {key,layer}=obj.userData;
        if(layer==='grid')obj.visible=false;
        if(!reinforcement&&key==='column')Object.assign(obj.material,{transparent:true,opacity:.48,depthWrite:false});
        if(layer==='Armering')obj.material.color.set('#b13121');
        if(layer==='Korg')obj.material.color.set('#009860');
        if(layer==='Sammanhållning')obj.material.color.set('#195790');
      }
      if(reinforcement){
        // Fit the printed view to the projected extents, including pile stubs and superstructure.
        renderer.setClearColor(0xffffff,1);
        camera.position.copy(V(.74,.94,1).normalize().multiplyScalar(distance*3).add(controls.target));
        camera.lookAt(controls.target);
        camera.updateMatrixWorld();
        group.updateMatrixWorld();
        const lo=V(Infinity,Infinity,Infinity),hi=lo.clone().negate();
        for(const obj of group.children){
          if(!obj.visible||!obj.isMesh)continue;
          obj.geometry.computeBoundingBox();
          const {min,max}=obj.geometry.boundingBox;
          for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
            const p=V(x,y,z).applyMatrix4(obj.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
            lo.min(p);hi.max(p);
          }
        }
        const mid=lo.clone().add(hi).multiplyScalar(.5);
        const unit=1.015*Math.max((hi.x-lo.x)/W,(hi.y-lo.y)/H);
        Object.assign(camera,{left:mid.x-W*unit/2,right:mid.x+W*unit/2,
          top:mid.y+H*unit/2,bottom:mid.y-H*unit/2,zoom:1});
      }else{
        // Keep the rear pile nodes clear of the front truss in the report.
        if(data.four){
          const direction=data.wall?V(.44,.92,1):V(.20,.58,1);
          camera.position.copy(direction.normalize().multiplyScalar(distance*3).add(controls.target));
          camera.lookAt(controls.target);
          camera.updateMatrixWorld();
        }
        camera.zoom=1.18;
      }
      camera.updateProjectionMatrix();
      renderer.render(scene,camera);
      const image=canvas.toDataURL();
      if(reinforcement)return image;
      const points=Object.fromEntries(Object.entries(nodes).map(([id,p])=>[id,project(p)]));
      return {image,points,width:W,height:H,nodeImage:nodeIllustration()};
    },
    measure(enabled,magnet,area=false){
      stopDrag();
      if(areaMode!==area)resetMeasure();
      const restorePositions=enabled!==measuring&&data?.cage;
      areaMode=area;
      measuring=enabled;snap=magnet;
      // Snap points and displayed bars must agree when measuring nominal spacing.
      if(restorePositions)geometry();
      controls.mouseButtons.LEFT=enabled&&view!=='3D'?T.MOUSE.PAN:T.MOUSE.ROTATE;
      canvas.style.cursor=enabled?'crosshair':'grab';
      if(!enabled)resetMeasure();
      cursor=null;draw();
    },
    clearMeasure(){resetMeasure();draw()},
    cycleMeasure(step){
      if(!cursor||alternatives.length<2)return false;
      cursor=alternatives[(alternatives.indexOf(cursor)+step+alternatives.length)%alternatives.length];
      draw();return true;
    },
    update(next){
      resetMeasure();
      const first=!data||data.field!==next.field||data.four!==next.four||data.wall!==next.wall;
      if(first){selected='';active=1}
      data=next;v=data.values;
      geometry();fit(first||camera.position.lengthSq()===0);
    },
    node(i){if(i!==active)resetMeasure();active=i;draw()},
    show(name){
      stopDrag();if(name!==view)resetMeasure();
      view=name;
      controls.mouseButtons.LEFT=measuring&&view!=='3D'?T.MOUSE.PAN:T.MOUSE.ROTATE;
      setCamera();fit();
    },
    perspective(enabled){usePerspective=enabled;setCamera();draw()},
    layers(flags,alpha){
      if(areaMode&&points.some(p=>!flags[p.layer]))resetMeasure();
      cursor=null;layers=flags;opacity=alpha;draw()},
    highlight(key){if(selected!==key){selected=key;draw()}},
    dispose(){
      canvas.removeEventListener('pointerdown',startOrbit);
      ro.disconnect();clear();grain.dispose();controls.dispose();renderer.dispose();
    }
  };
}
