function scene3d(host, highlight) {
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
  function geometry(){
    clear();
    group=new T.Group();
    scene.add(group);
    parts=[];
    const {length:L,width:B,h,by,bottom,actual_cc:cc,cover}=data;
    const scale=Math.min(L/2300,h/900,B/640);
    const mesh=(geo,mat,p,layer,key)=>{
      const obj=new T.Mesh(geo,new T.MeshStandardMaterial(mat));
      obj.position.copy(p);
      obj.userData={layer,key};
      if(layer==='Fackverk'){
        obj.material.transparent=true;
        obj.material.depthTest=false;
        obj.material.depthWrite=false;
        obj.renderOrder=key.startsWith('N')?4:3;
      }
      group.add(obj);
      if(key) parts.push(obj);
      return obj;
    };
    function box(l,h,b,x,y,z,concrete=false,key=''){
      const geo=new T.BoxGeometry(l,h,b);
      const mat=concrete?{color:0x9cc4da,transparent:true,opacity,depthWrite:false}:{map:grain};
      const obj=mesh(geo,mat,V(x,y,z),concrete?'Betong':'',key);
      const lines=new T.LineSegments(new T.EdgesGeometry(geo),new T.LineBasicMaterial({
        color:concrete?0x537b91:0x76828b,transparent:true,opacity:.8}));
      lines.position.copy(obj.position);
      lines.userData.layer=concrete?'Betong':'';
      group.add(lines);
      return obj;
    }
    function rod(p,q,r,color,key=''){
      const geo=new T.CylinderGeometry(r,r,p.distanceTo(q),key?28:10);
      const obj=mesh(geo,{color,roughness:.48},p.clone().lerp(q,.5),key?'Fackverk':'Armering',key);
      obj.quaternion.setFromUnitVectors(V(0,1,0),q.clone().sub(p).normalize());
    }
    const grid=new T.GridHelper(8*L,80,0xe0e7eb,0xe0e7eb);
    grid.position.y=-.19*L-1;
    grid.material.transparent=true;
    grid.material.opacity=.7;
    grid.renderOrder=-2;
    grid.userData.layer='grid';
    group.add(grid);
    box(L,h,B,0,h/2,0,true);
    const col=.17*L;
    box(v.b_x,col,by,0,h+col/2,0,false,'column');
    piles=Array.from({length:v.n_p},(_,i)=>{
      const node='N'+(i+1+v.n_p), [x,y]=data.nodes[node];
      return {node,key:'P'+(i+1),x,z:-y};
    });
    for (const {key,x,z} of piles){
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
    for (const [k,[x,y,z]] of Object.entries(data.nodes)){
      const p=V(x,z+h-v.t/2,-y);
      nodes[k]=p;
      mesh(new T.SphereGeometry(28*scale,24,16),{color:z===0?red:blue},
        p,'Fackverk',k);
    }
    for (const [i,m] of data.members.entries())
      rod(nodes[m.start],nodes[m.end],11*scale,m.uls>0?blue:red,'M'+i);
    if(data.four) return;
    // Schematic legs end just below the top, with a common tip level for all layers.
    const top=h-.03*(h-(2*bottom-cover));
    for(let i=0;i<v.n;i++) for(let j=0;j<v.lager;j++){
      const depth=(i-(v.n-1)/2)*v.s, y=cover+v.phi/2+j*(v.phi+v.s_v);
      const r=v.phi/2, end=L/2-v.c_sida-r-j*(v.phi+v.s_v);
      const bend=Math.min(3*v.phi,end/2,top-y);
      const steel='#52677c';
      if(bend<=r) continue;
      rod(V(-end+bend,y,depth),V(end-bend,y,depth),r,steel);
      for(const sign of [-1,1]){
        const arc=mesh(new T.TorusGeometry(bend,r,10,14,Math.PI/2),{color:steel},
          V(sign*(end-bend),y+bend,depth),'Armering','');
        arc.rotation.z=sign>0?-Math.PI/2:Math.PI;
        arc.userData.bend=true;
        if(top>y+bend){
          rod(V(sign*end,y+bend,depth),V(sign*end,top,depth),r,steel);
          group.children.at(-1).userData.bend=true;
        }
      }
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
      const direction={'3D':data.four?[.6,.68,1]:[.44,.36,1],Plan:[0,1,0],'Snitt X':[0,0,1],'Snitt Y':[1,0,0]}[view];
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
      const p=V(x*L/2,y*(h/2+.18*L),z*B/2).applyQuaternion(camera.quaternion.clone().invert());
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
    const foot=V(sign*cc/2,plan?data.cover:-.19*L,(plan?a/2:0)+(data.four?near*cc/2:0));
    const [x,y]=project(foot);
    const dir=x<W/2?-1:1;
    const lines=steel?['Ø'+num(spacing.dimension)+' × '+num(v.t_p),
      'Plåt '+num(a)+' × '+num(a)+' × '+num(v.t_pl)]:['a₀ '+num(a)+' mm'];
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
  function externalLoads(plan,side){
    const {length:L,h,actual_cc:cc,check}=data;
    const color='#184760', narrow=W<530;
    const values=[{x:0,z:0,load:check.N_Ed,down:true}];
    const grouped=side||(data.four&&view==='Snitt X');
    for(const {x,z} of piles){
      if((side&&x<0)||(view==='Snitt X'&&z<0)) continue;
      values.push({x,z,load:check.R_Ed,down:false});
    }
    for(const {x,z,load,down} of values){
      const [cx,cy]=project(V(x,down?h+.17*L:-.19*L,z));
      const text=(grouped&&!down?'2 × ':'')+num(load,1)+' kN';
      const compact=data.four&&!down&&view==='3D';
      if(plan){
        if(data.four&&!down){
          label(cx,cy+17,'⊙',color);
          continue;
        }
        label(cx,data.four?cy:cy+(down?-1:1)*(narrow?39:45),(down?'⊗ ':'⊙ ')+text,color);
        continue;
      }
      const [px,py]=project(V(x,down?h:0,z));
      const len=Math.min(narrow?23:36,Math.hypot(py-cy,px-cx)*(compact ? .52 : .84));
      if(len<10){
        label(cx,cy+(down?-1:1)*24,(down?'⊗ ':'⊙ ')+(compact?'':text),color);
        continue;
      }
      const angle=Math.atan2(py-cy,px-cx);
      pen.save();pen.translate(cx,cy);pen.rotate(angle);
      for(const [ink,width] of [['white',4.5],[color,2]]){
        line([0,0],[len,0],ink,width);
        for(const s of [-1,1]) line([len-7,4*s],[len,0],ink,width);
      }
      pen.restore();
      if(compact) continue;
      const dir=down||(side&&!data.four)?1:cx<W/2?-1:1;
      const space=(narrow?3.4:4.2)*text.length+9;
      const tx=cx+dir*space;
      const offset=tx<space||tx>W-space?-dir:dir;
      label(cx+offset*space,cy+Math.sin(angle)*len*.4,text,color);
    }
  }
  function fourLabels(plan,front,side,narrow){
    const section=front||side;
    const {length:L,members,angles}=data;
    const pair=angles.find(a=>'joint:'+a.joint===selected);
    if(layers.Beteckningar){
      for(const [i,p] of piles.entries()){
        if((front&&p.z<0)||(side&&p.x<0)) continue;
        const twin=section?piles.find(t=>t!==p&&(front?t.x===p.x:t.z===p.z)):null;
        const [x,y]=project(V(p.x,plan?0:-.095*L,p.z));
        const shift=layers.Krafter&&!plan&&!section?(x<W/2?-14:14):0;
        label(x+shift+(plan&&layers.Krafter?15:0),y+(plan?16:0),p.key+(twin?'/'+twin.key:''),'#132c42');
        if(!layers.Fackverk) continue;
        for(const upper of [true,false]){
          const node=upper?'N'+(i+1):p.node;
          const [sx,sy]=project(nodes[node]);
          const tx=sx+(sx<W/2?-1:1)*(narrow?14:22);
          const ty=sy+(upper&&!section&&sy>project(V(0,data.h-v.t/2,0))[1]?1:-1)*(narrow?15:22);
          const other=twin?(upper?'N'+(piles.indexOf(twin)+1):twin.node):'';
          if(!narrow||!upper||plan||section){
            line([sx,sy],[tx,ty],'#526574',.9);
            label(tx,ty,node+(other?'/'+other:''),upper?red:blue);
          }
        }
      }
    }
    if(!layers.Fackverk) return;
    if(layers.Krafter||selected.startsWith('M')){
      // Repeated forces are labelled once per direction. Hover identifies an individual member.
      const active=members.findIndex((_,i)=>selected==='M'+i);
      const indices=active>=0?[active]:side?[1,5,9]:front?[0,4,8]:[];
      if(!section&&layers.Krafter){
        const forces=['Påle  '+num(v.R_Ed)+' kN','Diagonal  '+num(members[0].uls)+' kN',
          'Drag x  '+num(members[4].uls)+' kN','Drag y  '+num(members[5].uls)+' kN'];
        const inks=['#184760',red,blue,blue];
        forces.forEach((text,i)=>{
          if(!narrow) label(93,52+19*i,text,inks[i]);
          else label(73,39+15*i,text,inks[i]);
        });
      }
      for(const i of indices){
        const m=members[i];
        const [x,y]=project(nodes[m.start].clone().lerp(nodes[m.end],.5));
        if(active<0&&i>=8&&(narrow||!section)) continue;
        const dx=i===5&&!side?38:0;
        label(x+dx,y+(i>=8?-12:14),num(m.uls,1)+' kN',m.uls>0?blue:red);
      }
    }
    if(!layers.Vinklar&&!pair&&!['dim:slope','dim:angle'].includes(selected)) return;
    const a=pair||angles.find(a=>!a.ok)||angles.find(a=>a.alpha===data.angle);
    const indexed=s=>[...s].map(d=>'₀₁₂₃₄₅₆₇₈₉'[d]).join('');
    const x=W-(narrow?48:64), y=narrow?(plan?14:52):24;
    label(x,y,'θ'+indexed(a.strut)+' = '+a.slopeLabel,teal);
    label(x,y+18,'α'+indexed(a.joint)+' = '+a.angleLabel,a.ok?teal:'#ae2614');
    const [top,at,end]=[...a.joint].map(i=>nodes['N'+i]);
    const u=top.clone().sub(at).normalize();
    const t=end.clone().sub(at).normalize();
    if(selected==='dim:slope'){
      t.copy(u).setY(0).normalize();
      line(project(at),project(at.clone().addScaledVector(t,.26*at.distanceTo(top))),teal);
    }
    const normal=u.clone().cross(t).normalize();
    if(Math.abs(normal.dot(camera.position.clone().sub(controls.target).normalize()))<.14) return;
    const radius=.19*Math.min(at.distanceTo(top),at.distanceTo(end));
    const radians=t.angleTo(u);
    pen.beginPath();
    for(let i=0;i<=32;i++) pen.lineTo(...project(at.clone().addScaledVector(t.clone().applyAxisAngle(normal,-radians*i/32),radius)));
    pen.strokeStyle=a.ok?teal:'#ae2614';pen.lineWidth=2;pen.stroke();
  }
  function annotate(){
    const {length:L,width:B,h,actual_cc:cc,by}=data;
    const side=view==='Snitt Y', plan=view==='Plan', front=view==='Snitt X';
    const narrow=W<530;
    if(plan){
      const [x0,y0]=project(V(-v.b_x/2,h,-by/2)),[x1,y1]=project(V(v.b_x/2,h,by/2));
      pen.fillStyle='rgba(219,61,24,0.12)';
      pen.strokeStyle=red;
      pen.fillRect(x0,y0,x1-x0,y1-y0);pen.strokeRect(x0,y0,x1-x0,y1-y0);
      const a=project(V(0,h,-by/2)), b=project(V(0,h,by/2));
      pen.setLineDash([4,3]);line(a,b,red);pen.setLineDash([]);
      if(data.four){
        pen.setLineDash([4,3]);line(project(V(-v.b_x/2,h,0)),project(V(v.b_x/2,h,0)),red);pen.setLineDash([]);
      }
      if(layers.Fackverk) for(const k of Object.keys(nodes).slice(0,v.n_p)){
        const [x,y]=project(nodes[k]);
        pen.fillStyle=red;pen.beginPath();pen.arc(x,y,5,0,Math.PI*2);pen.fill();
      }
    }
    const right=camera.position.x>=controls.target.x?1:-1;
    const near=camera.position.z>=controls.target.z?1:-1;
    const edge=near*B/2, end=right*L/2, base=-.19*L;
    const x=-right*v.cc/2, px=-right*cc/2, a=data.a/2, pz=data.four?near*cc/2:0;
    const local={
      kant_x:[V(-end,0,edge),V(x-right*a,0,edge),'eₓ',v.kant_x],
      kant_y:[V(end,0,edge),V(end,0,near*(a+(data.four?v.cc/2:0))),'eᵧ',v.kant_y],
      b_x:[V(-v.b_x/2,h+.17*L,0),V(v.b_x/2,h+.17*L,0),'bₓ',v.b_x],
      b_y:[V(v.b_x/2,h+.17*L,-by/2),V(v.b_x/2,h+.17*L,by/2),'bᵧ',by],
      a_0:[V(px-a,data.cover,pz),V(px+a,data.cover,pz),'a₀',data.a],
      h_ing:[V(px,0,pz),V(px,data.cover,pz),'hᵢₙg',data.cover],
      t:[V(0,h,0),V(0,h-v.t,0),'t',v.t],
      u:[V(px,data.cover,0),V(px,data.cover+v.u,0),'u',v.u],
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
          'c/c '+num(distance)+' mm',plan?null:lengthLine);
      }
      if(!front){
        const widthLine=measure('width',V(end,0,B/2),V(end,0,-B/2),0,'B '+num(B)+' mm');
        if(data.four){
          const x=plan?-end:right*cc/2;
          const distance=selected==='dim:cc'?v.cc:cc;
          measure('cc',V(x,base,-distance/2),V(x,base,distance/2),plan?-24:0,'c/c '+num(distance)+' mm',plan?null:widthLine);
        }
      }
      if(!plan) measure('h',V(-end,0,edge),V(-end,h,edge),0,'h '+num(h)+' mm');
      if(layers.Mått){
        if(layers.Överbyggnad) columnDimensions(plan,front,side,near,right);
        if(layers.Påltvärsnitt) pileDimensions(plan,front,side,near);
        if(chain) nodeChain(v.b_x,by);
      }
    }
    if(data.four) fourLabels(plan,front,side,narrow);
    else if(layers.Beteckningar){
      for(const [i,sign] of [-1,1].entries()){
        if(side&&i===0) continue;
        const [x,y]=project(V(sign*cc/2,plan?0:base*.52,0));
        const shift=layers.Krafter&&!plan?(side?-26:15*(x<W/2?1:-1)):0;
        const lift=narrow&&view==='3D'&&layers.Mått&&layers.Fundament?10:0;
        label(x+shift,y+(plan?19:0)-lift,side?'P1/P2':'P'+(i+1),'#132c42');
        if(!layers.Fackverk) continue;
        for(const j of [1,3]){
          const name='N'+(i+j), [nx,ny]=project(nodes[name]);
          const dx=side?0:sign*near*(narrow?15:23);
          const anchor=[nx+dx,ny-(narrow?18:27)];
          line([nx,ny],anchor,'#526574',.9);
          label(...anchor,side?'N'+j+'/N'+(j+1):name,j===1?red:blue);
        }
      }
    }
    let angleLabel;
    if(!data.four && !plan && !side && (layers.Vinklar||selected==='dim:angle'||selected==='dim:slope') && layers.Fackverk){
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
    if(layers.Krafter) externalLoads(plan,side);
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
  function draw(){
    if(!data||!group||!W||!H) return;
    for(const o of group.children){
      const {layer,key}=o.userData;
      o.visible=layer==='grid'?view==='3D':!layer||layers[layer];
      if(view==='Snitt Y'&&o.userData.bend) o.visible=false;
      if(layer==='Betong'&&o.isMesh) o.material.opacity=opacity;
      if(key){
        const hit=selected.startsWith('joint:')?selected.slice(6):'';
        const member=hit&&key.startsWith('M')?data.members[Number(key.slice(1))]:null;
        const hot=key===selected||piles.some(p=>p.node===key&&p.key===selected)
          ||(hit&&key==='N'+hit[1])||(member&&[hit.slice(0,2),hit.slice(1),hit[2]+hit[1]].includes(member.start[1]+member.end[1]))
          ||(selected==='dim:cc'&&key.startsWith('P'));
        o.material.emissive.setHex(hot?0x009b70:0);
        if(key==='column'&&view==='Plan') o.visible=false;
      }
    }
    renderer.render(scene,camera);
    pen.clearRect(0,0,W,H);
    annotate();
  }
  function pointerRay(e){
    const r=canvas.getBoundingClientRect();
    const ndc=new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);
    ray.setFromCamera(ndc,camera);
    return ndc;
  }
  let pivot=null;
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
    if(!data||e.buttons) return;
    pointerRay(e);
    const hit=ray.intersectObjects(parts.filter(p=>p.visible),false)[0]?.object.userData.key;
    highlight(hit||'');
  };
  canvas.onpointerleave=()=>highlight('');
  const ro=new ResizeObserver(resize); ro.observe(host);
  return {
    update(next){
      const first=!data||data.four!==next.four;
      if(first) selected='';
      data=next;v=data.values;
      geometry();fit(first||camera.position.lengthSq()===0);
    },
    show(name){view=name;setCamera();fit()},
    perspective(enabled){usePerspective=enabled;setCamera();draw()},
    layers(flags,alpha){layers=flags;opacity=alpha;draw()},
    highlight(key){if(selected!==key){selected=key;draw()}},
    dispose(){
      canvas.removeEventListener('pointerdown',startOrbit);
      ro.disconnect();clear();grain.dispose();controls.dispose();renderer.dispose();
    }
  };
}
