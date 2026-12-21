'use strict';
// 隊服の追加装備。既存の骨番号を使い、手足の動きと損傷に追従する。
// 上着・脚・前腕を一つのスキンに収め、描画回数を増やさない。
function jointShoulder(model,ci){return model.sho-.022}
// Scale the sleeve and its accessories together about the shoulder. Keep wrists at the grip.
function tailorSuit(geo,model,ci){
  const a=geo.attributes,p=a.position,def=CAST[ci],center=model.sho+.005;
  for(let i=0;i<p.count;i++){
    let x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    let arm=0;
    for(let j=0;j<4;j++){
      const b=a.skinIndex.array[4*i+j];
      if(b>=1&&b<=4)arm+=a.skinWeight.array[4*i+j];
    }
    const side=z<0?-1:1, dz=Math.abs(z);
    const inArm=arm*CW_SS(.905,1.025,y);
    const slot=i<model.nv?model.slots[model.slot[i]]:'kit';
    if(ci===1&&x>.06&&y>1.29&&y<1.566&&dz<.177){
      if(slot==='STRAP'||slot==='BUCK'||slot==='BELT'||slot==='ZIP') x+=.016*CW_SS(1.304,1.395,y)*CW_SS(1.566,1.533,y);
    }
    if(slot==='TEAM'&&dz>.14&&y>1.489&&x<.056) y-=.003*CW_SS(1.498,1.541,y);
    if(arm>.8 && (slot==='JK'||slot==='JK2') && y>1.01 && y<1.45){
      const s=side*(center-.005-.027*CW_SS(1.05,1.52,y));
      const d=Math.hypot(x,z-s),rad=.056+.011*CW_SS(1.15,1.4,y);
      const factor=1-.55*CW_SS(.002,.016,d-rad)*(1-rad/Math.max(.001,d));
      x*=factor; z=s+(z-s)*factor;
    }
    const amount=(def.brow?.037:.071)*inArm;
    x*=1-amount;
    z-=side*(amount*(dz-center)+.005*inArm);
    y-=CW_SS(1.375,1.58,y)*CW_SS(.14,.264,dz)*.009;
    if(y<.91&&arm<.1&&def.sx==='f')z*=1-.071*CW_SS(.91,.78,y);
    p.setXYZ(i,x,y,z);
  }
}
function fitUniform(geo,model,team,ci) {
  const no=ci+1, heavy=[2,6,7].includes(no);
  const metal='#535861', shell='#33353b', cuff='#16181c', lit='#97b5c6', color=SQUAD_COLORS[team]||TEAMS[team].col;
  const parts=[], joints=[], finishes=[];
  function add(bone,g,x,y,z,col,rot=0) {
    parts.push([g,M4(x,y,z,0,0,rot),col,.48]);
    const joint=CHAR_MODEL.bones.indexOf(bone);
    const finish=col===metal?FINISH.metal:col===lit?FINISH.light:col===shell?FINISH.shell:FINISH.leather;
    for(let i=0;i<(g.index||g.attributes.position).count;i++){
      joints.push(joint); finishes.push(...finish);
    }
  }
  // 面取りしたハードケース。断面を広げ、縁に狭い反射面を作る。
  function plate(bone,x,y,z,depth,height,width,c,cut=.012) {
    const s=new THREE.Shape(),w=width/2,h=height/2,r=Math.min(cut,w*.52,h*.52);
    s.moveTo(-w+r,-h);s.lineTo(w-r,-h);s.lineTo(w,-h+r);s.lineTo(w,h-r);
    s.lineTo(w-r,h);s.lineTo(-w+r,h);s.lineTo(-w,h-r);s.lineTo(-w,-h+r);s.closePath();
    const g=new THREE.ExtrudeGeometry(s,{depth,bevelSegments:3,bevelThickness:.0028,bevelSize:.0028});
    g.translate(0,0,-depth/2);g.rotateY(Math.PI/2);add(bone,g,x,y,z,c);
  }
  // 隊服の背面には布に沿う薄い識別帯を配置する。
  for(const mirror of [-1,1]){
    const strap=(y0,y1,z0,z1)=>{
      const dy=y1-y0,dz=(z1-z0)*mirror;
      const g=new THREE.BoxGeometry(.018,Math.hypot(dy,dz),.038).rotateX(Math.atan2(dz,dy));
      add('torso',g,-.116,(y1+y0)*.5,mirror*(z0+z1)*.5,cuff);
    };
    strap(1.36,1.515,.077,.13);
    strap(1.14,1.36,.134,.078);
    plate('torso',-.127,1.439,.104*mirror,.009,.029,.05,metal);
  }
  plate('torso',-.13,1.36,0,.037,.096,.206,cuff,.016);
  plate('torso',-.153,1.36,0,.007,.038,.174,color,.006);
  for(let i=0;i<(no-1)%4+1;i++)plate('torso',-.16,1.36,(i-(no-1)%4*.5)*.032,.005,.006,.018,lit);
  // 肩の外側に沿う曲面。上下の縁を内側に巻き込み、厚みを出す。
  function shoulder(bone,s,z,lo,hi,radius,col,arc){
    const pos=[],idx=[],N=18;
    const rows=[[lo,-.006],[lo+.001,-.002],[lo+.004,0],[hi-.004,0],[hi-.001,-.002],[hi,-.006]];
    rows.forEach(([y,offset],j)=>{
      for(let i=0;i<=N;i++){
        const t=i/N*2-1, a=t*arc;
        const rad=radius+offset-.014*t*t-.008*((y-1.46)/.08)**2;
        pos.push(Math.sin(a)*rad,y-.022*t*t,z+s*Math.cos(a)*rad);
        if(j&&i){
          const d=j*(N+1)+i,c=d-1,b=d-N-1,l=b-1;
          if(s>0)idx.push(l,b,c,b,d,c); else idx.push(l,c,b,b,c,d);
        }
      }
    });
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
    add(bone,g,0,0,0,col);
  }
  for(const side of ['r','l']){
    const s=side==='r'?1:-1, arm=side+'armF',leg=side+'legS',z=s*(model.sho+.004);
    const upper=side+'armU', armZ=z-s*.018;
    if(no===2||no===4)plate(arm,.069,1.068,z,.005,.009,.032,color,.003);
    if(heavy){
      shoulder(upper,s,armZ,1.396,1.525,.098,cuff,1.39);
      shoulder(upper,s,armZ,1.432,1.513,.105,no===6?metal:shell,1.28);
      shoulder(upper,s,armZ,1.407,1.422,.103,color,1.18);
      for(const x of [-.063,.063])add(upper,new THREE.CylinderGeometry(.006,.006,.008,12).rotateX(Math.PI/2),x,1.475,armZ+s*.079,metal);
    }
    if(side==='l'||heavy){
      add(upper,new THREE.CylinderGeometry(.078,.073,.064,40),0,1.321,armZ,color);
      add(upper,new THREE.CylinderGeometry(.023,.023,.007,20).rotateX(Math.PI/2),0,1.321,armZ+s*.075,cuff);
      add(upper,new THREE.CylinderGeometry(.013,.013,.008,team+3).rotateX(Math.PI/2),0,1.321,armZ+s*.079,color);
    }
    add(arm,new THREE.CylinderGeometry(.058,.051,.042,20),0,.981,z,cuff);
    add(arm,new THREE.CylinderGeometry(.056,.055,.009,20),0,.97,z,color);
    if(heavy||[4,10,13,14].includes(no)){
      plate(arm,.057,1.039,z,.017,.122,.068,shell);
      plate(arm,.07,1.087,z,.004,.009,.047,color);
    }
    if(no===6||no===7){
      for(let j=0;j<3;j++){
        plate('torso',.212,1.351+.037*j,.063*s,.006,.028,.117,j===1?shell:color,.003);
        plate('torso',.216,1.351+.037*j,.072*s,.003,.029,.007,cuff,.001);
      }
      plate('torso',.196,1.189,.089*s,.015,.103,.067,cuff,.006);
      plate('torso',.209,1.222,.089*s,.01,.041,.065,shell,.005);
      plate('torso',.217,1.212,.089*s,.005,.009,.011,metal,.002);
    }
    if(no===16){
      const coil=new THREE.TorusGeometry(.047,.007,8,24).rotateY(Math.PI/2);
      const cable=new THREE.CatmullRomCurve3([new THREE.Vector3(.0,.969,-.02*s),new THREE.Vector3(.004,.79,.008*s),new THREE.Vector3(-.032,.72,.046*s),new THREE.Vector3(-.074,.753,.075*s),new THREE.Vector3(-.119,.858,.068*s),new THREE.Vector3(-.124,.94,.032*s)]);
      add('torso',new THREE.TubeGeometry(cable,40,.005,8,false),0,0,.209*s,cuff);
      add('torso',coil,-.124,.932,.202*s,metal);
    }
    plate(leg,.068,.432,s*.10,.061,.125,.119,shell,.032);
    plate(leg,.102,.435,s*.10,.012,.073,.075,heavy?metal:'#282a30');
    plate(leg,.11,.445,s*.10,.006,.012,.064,cuff);
    add(leg,new THREE.CylinderGeometry(.081,.074,.046,12),0,.344,s*.10,cuff);
    plate('torso',-.107,.946,s*.142,.1,.115,.087,cuff);
    plate('torso',-.159,.97,s*.142,.012,.053,.087,shell);
    plate('torso',-.17,.96,s*.142,.008,.023,.025,metal);
  }
  const kit=inkNormals(mergeGeo(parts)),n=joints.length,base=geo.attributes.position.count;
  kit.setAttribute("finish",new THREE.Float32BufferAttribute(finishes,4));
  const skinIndex=new Uint16Array(n*4),skinWeight=new Float32Array(n*4);
  for(let i=0;i<n;i++){skinIndex[i*4]=joints[i];skinWeight[i*4]=1;}
  kit.setAttribute('skinIndex',new THREE.BufferAttribute(skinIndex,4));
  kit.setAttribute('skinWeight',new THREE.BufferAttribute(skinWeight,4));
  for(const [name,a] of Object.entries(geo.attributes)){
    const extra=kit.attributes[name].array, data=new a.array.constructor(a.array.length+extra.length);
    data.set(a.array);data.set(extra,a.array.length);geo.setAttribute(name,new THREE.BufferAttribute(data,a.itemSize));
  }
  const idx=new Uint32Array(geo.index.count+n);
  idx.set(geo.index.array);for(let i=0;i<n;i++)idx[geo.index.count+i]=base+i;
  geo.setIndex(new THREE.BufferAttribute(idx,1));
}

// 垂れたフードは縁から底へすぼめ、開口部に内布を張る。
function foldedHood(){
  const rings=[[.025,.16,.125,.09],[.012,.177,.134,.099],[-.025,.19,.115,.068],
    [-.09,.164,.089,.047],[-.142,.119,.055,.032],[-.178,.046,.023,.014],[-.18,.001,.001,.001]];
  const pos=[],idx=[],N=32;
  rings.forEach(([y,w,d,lip],j)=>{
    for(let i=0;i<N;i++){
      const a=i*Math.PI*2/N, c=Math.cos(a),s=Math.sin(a);
      pos.push(-.191-d*c,y+.07-lip*c,w*s);
      const u=j*N+i,v=j*N+(i+1)%N;
      if(j)idx.push(u-N,v-N,u,v-N,v,u);
    }
  });
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);
  g.computeVertexNormals();return g;
}

function clothPattern(team) {
  const cache=V3.patterns||(V3.patterns=[]);
  if(cache[team])return cache[team];
  const t=TEAMS[team],ink='#202c40';
  cache[team]=canvasTex(1024,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#161f30');g.addColorStop(.42,'#394960');g.addColorStop(1,'#20293c');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let i=0;i<2;i++){
      c.save();if(i){c.translate(w,0);c.scale(-1,1);}
      const seam=(d,col,width)=>{c.strokeStyle=col;c.lineWidth=width;c.stroke(new Path2D(d));};
      seam('M36 0L80 385L304 524',ink,149);
      seam('M154 0L197 370L344 516','#526075',3);
      seam('M86 0L127 378L300 514',t.col,13);
      seam('M322 0L358 412L505 455','#152235',5);
      seam('M328 0L363 409L505 452','#627186',1.5);
      seam('M0 414L297 414L512 475',t.col,6);
      c.setLineDash([4,4]);seam('M0 421L297 421L512 482','#99a3ae',1);
      c.restore();
    }
    c.fillStyle=ink;c.fillRect(0,478,w,34);c.fillStyle=t.col;c.fillRect(0,496,w,11);
    c.save();c.translate(512,189);c.scale(1.12,1);
    c.fillStyle=ink;c.strokeStyle=t.col;c.lineWidth=4;
    const shield=new Path2D('M-65 -49L0 -65L65 -49L57 29L0 79L-57 29Z');
    c.fill(shield);c.stroke(shield);
    c.translate(-56,-57);c.strokeStyle=c.fillStyle='#f5f1e3';c.lineWidth=9;
    EMBLEM[team](c,112);c.restore();
    for(let i=0;i<3;i++){c.fillStyle=t.col;c.fillRect(489+17*i,283,11,5);}
  });
  return cache[team];
}
// 室内や逆光でも輪郭の内側に薄い空の反射を残す。

// 首は照準へ先行し、背中は振り向きに遅れてついていく。肩から裾へ4段の減衰ばね。
// 旋回・横移動・浮上の力を布の局所座標で積分し、肩の付け根は固定する。
function coatDynamics(o,u,speed,dt){
  const c=o.cloth;
  if(!c.springs)c.springs=Array.from({length:5},()=>({x:0,vx:0,z:0,vz:0}));
  const turn=c.yaw===undefined?0:clamp(angDiff(u.ang,c.yaw)/Math.max(dt,.008),-6,6);
  c.yaw=u.ang;
  const lateral=(u.vy||0)*Math.cos(u.ang)-(u.vx||0)*Math.sin(u.ang);
  const longitudinal=(u.vx||0)*Math.cos(u.ang)+(u.vy||0)*Math.sin(u.ang);
  const wind=clamp(.038*speed+.017*longitudinal+(u.air?.32:0),0,.86);
  const drift=clamp(-lateral*.034-turn*.044,-.36,.36);
  const sub=Math.max(1,Math.ceil(Math.min(.08,dt)*90)),step=Math.min(.08,dt)/sub;
  for(let t=0;t<sub;t++)for(let i=1;i<=4;i++){
    const v=i/4,s=c.springs[i],prev=c.springs[i-1],freq=23-9*v;
    const targetX=wind*(.3+.7*v)+.04*v*Math.sin(o.phase*1.27-2*v);
    const targetZ=drift*v+.025*v*Math.sin(o.phase*1.7-3*v);
    s.vx+=step*(freq*freq*(targetX*.72+prev.x*.28-s.x)-1.41*freq*s.vx);
    s.vz+=step*(freq*freq*(targetZ*.7+prev.z*.3-s.z)-1.17*freq*s.vz);
    s.x+=s.vx*step;s.z+=s.vz*step;
  }
}

function squadLight(mat){
  mat.onBeforeCompile=sh=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <tonemapping_fragment>',`
      float edgeLight = pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      gl_FragColor.rgb += vec3(.115,.169,.22)*edgeLight*(.48+.5*normal.y);
      #include <tonemapping_fragment>`);
  };
  return mat;
}

