function scene3d(host, highlight) {
  const T = PF, V = (x,y,z) => new T.Vector3(x,y,z);
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,1,10000000);
  const renderer = new T.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true});
  const canvas = renderer.domElement, overlay = document.createElement('canvas');
  host.append(canvas,overlay);
  const pen = overlay.getContext('2d');
  const controls = new T.OrbitControls(camera,canvas);
  controls.minZoom = .35;
  controls.maxZoom = 7;
  controls.enablePan = false;
  const sun = new T.DirectionalLight(0xfffaf4,2.1);
  sun.position.set(3,8,5);
  scene.add(sun,new T.AmbientLight(0xffffff,1.65));
  const red = '#d83623', blue = '#1162be', teal = '#007970';
  let data, v, group, parts, nodes, view='3D', selected='', W, H, layers={}, opacity=.2;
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
    for (const sign of [-1,1]){
      const key=sign<0?'P1':'P2';
      box(v.a_0,cover+.19*L,v.a_0,sign*cc/2,(cover-.19*L)/2,0,false,key);
    }
    nodes={};
    for (const [k,[x,y,z]] of Object.entries(data.nodes)){
      const p=V(x,z+h-v.t/2,-y);
      nodes[k]=p;
      mesh(new T.SphereGeometry(46*scale,32,20),{color:k==='N1'||k==='N2'?red:blue},
        p,'Fackverk',k);
    }
    for (const [i,m] of data.members.entries())
      rod(nodes[m.start],nodes[m.end],23*scale,i===3?blue:red,'M'+i);
    // Schematic U-bars, not an anchorage design.
    for(let i=0;i<v.n;i++) for(let j=0;j<v.lager;j++){
      const depth=(i-(v.n-1)/2)*v.s, y=cover+v.phi/2+j*(v.phi+v.s_v);
      const end=L/2-Math.min(60,v.kant_x/2)-v.phi/2-j*v.phi;
      const steel='#52677c';
      rod(V(-end,y,depth),V(end,y,depth),v.phi/2,steel);
      for(const x of [-end,end]){
        rod(V(x,y-v.phi/2,depth),V(x,Math.min(h-40,y+.32*h),depth),v.phi/2,steel);
        group.children.at(-1).userData.bend=true;
      }
    }
  }
  function fit(reset=true){
    if(!data||!W||!H) return;
    const {length:L,width:B,h}=data;
    const span=L+B+h, center=V(0,h/2-.01*L,0);
    if(reset){
      controls.target.copy(center);
      camera.up.set(0,view==='Plan'?0:1,view==='Plan'?-1:0);
      const direction={'3D':[.44,.36,1],Plan:[0,1,0],'Snitt X':[0,0,1],'Snitt Y':[1,0,0]}[view];
      camera.position.copy(V(...direction).normalize().multiplyScalar(3*span).add(center));
      camera.zoom=1;
      controls.enableRotate=view==='3D';
      controls.update();
    }
    camera.lookAt(center);
    camera.updateMatrixWorld();
    let dx=0,dy=0;
    for(const x of [-1,1]) for(const y of [-1,1]) for(const z of [-1,1]){
      const p=V(x*L/2,center.y+y*(h/2+.18*L),z*B/2).applyMatrix4(camera.matrixWorldInverse);
      dx=Math.max(dx,Math.abs(p.x)); dy=Math.max(dy,Math.abs(p.y));
    }
    const heightFraction = view==='3D' && W>530 ? .86 : .77;
    const unit=Math.max(2*dx/(W*.79),2*dy/(H*heightFraction));
    Object.assign(camera,{left:-W*unit/2,right:W*unit/2,top:H*unit/2,bottom:-H*unit/2,far:10*span});
    camera.updateProjectionMatrix();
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
  function dim(p,q,offset,text){
    let a=project(p),b=project(q);
    let angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
    if(Math.cos(angle)<-.001){[a,b]=[b,a];angle=Math.atan2(b[1]-a[1],b[0]-a[0]);}
    const len=Math.hypot(b[1]-a[1],b[0]-a[0]);
    if(len<text.length*6+12) return;
    pen.save();pen.translate(...a);pen.rotate(angle);
    const s=Math.sign(offset);
    for(const [x,sign] of [[0,1],[len,-1]]){
      line([x,0],[x,offset+4*s],teal,.8);
      for(const t of [-1,1]) line([x,offset],[x+6*sign,offset+2*t],teal);
    }
    line([0,offset],[len,offset],teal);
    label(len/2,offset-9*s,text);
    pen.restore();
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
      if(layers.Fackverk) for(const k of ['N1','N2']){
        const [x,y]=project(nodes[k]);
        pen.fillStyle=red;pen.beginPath();pen.arc(x,y,5,0,Math.PI*2);pen.fill();
        label(x,y-16,k,red);
      }
    }
    if(layers['Mått']){
      const edge=B/2, y=plan?0:-.19*L;
      if(!side) {
        dim(V(-L/2,y,edge),V(L/2,y,edge),plan?31:22,num(L)+' mm');
        const face=plan?-edge:edge;
        dim(V(-cc/2,0,face),V(cc/2,0,face),plan?-28:19,'c/c '+num(cc)+' mm');
      }
      if(plan||side) dim(V(-L/2,0,B/2),V(-L/2,0,-B/2),side? (W<530?20:30):-25,num(B)+' mm');
      if(!plan) dim(V(-L/2,0,B/2),V(-L/2,h,B/2),-22,num(h)+' mm');
    }
    if(!side) for(const [i,name] of ['N3','N4'].entries()){
      const [x,y]=project(nodes[name]), sign=i?1:-1;
      const p=[x+sign*(narrow?12:21),y-(plan?30:narrow?43:80)];
      line([x,y],p,'#283f54');
      label(...p,'P'+(i+1),'#132c42');
    }
    if(!plan && !side && layers.Vinklar && layers.Fackverk){
      const [x,y]=project(nodes.N3), [x1,y1]=project(nodes.N1), [x2,y2]=project(nodes.N4);
      const a=Math.atan2(y1-y,x1-x),b=Math.atan2(y2-y,x2-x);
      if(Math.abs(a-b)<Math.PI){
        pen.beginPath();pen.arc(x,y,narrow?22:34,Math.min(a,b),Math.max(a,b));
        pen.strokeStyle=teal;pen.stroke();
        label(x+Math.cos((a+b)/2)*56,y+Math.sin((a+b)/2)*56,num(data.angle,2)+'°');
      }
    }
    if(!side && !plan && layers.Fackverk) for(const [i,m] of data.members.entries()){
      if(selected!=='M'+i && (!layers.Krafter || (narrow && (i===1||i===2)))) continue;
      const [x,y]=project(nodes[m.start].clone().lerp(nodes[m.end],.5));
      label(x,y+(i===2?-16:i===3?16:-12),num(m.uls,1)+' kN',i===3?blue:red);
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
  function draw(){
    if(!data||!group||!W||!H) return;
    for(const o of group.children){
      const {layer,key}=o.userData;
      o.visible=layer==='grid'?view==='3D':!layer||layers[layer];
      if(view==='Snitt Y'&&o.userData.bend) o.visible=false;
      if(layer==='Betong'&&o.isMesh) o.material.opacity=opacity;
      if(key){
        const hot=key===selected||(key==='N3'&&selected==='P1')||(key==='N4'&&selected==='P2');
        o.material.emissive.setHex(hot?0x009b70:0);
        if(key==='column'&&view==='Plan') o.visible=false;
      }
    }
    renderer.render(scene,camera);
    pen.clearRect(0,0,W,H);
    annotate();
  }
  controls.addEventListener('change',draw);
  canvas.onpointermove=e=>{
    if(!data||e.buttons) return;
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((e.clientX-r.left)/W*2-1,1-(e.clientY-r.top)/H*2),camera);
    const hit=ray.intersectObjects(parts.filter(p=>p.visible),false)[0]?.object.userData.key;
    highlight(hit||'');
  };
  canvas.onpointerleave=()=>highlight('');
  const ro=new ResizeObserver(resize); ro.observe(host);
  return {
    update(next){
      const first=!data;
      data=next;v=data.values;
      geometry();fit(first||camera.position.lengthSq()===0);
    },
    show(name){view=name;fit()},
    layers(flags,alpha){layers=flags;opacity=alpha;draw()},
    highlight(key){if(selected!==key){selected=key;draw()}},
    dispose(){ro.disconnect();clear();grain.dispose();controls.dispose();renderer.dispose()}
  };
}
