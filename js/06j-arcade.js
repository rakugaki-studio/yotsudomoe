'use strict';
// +Z が店の外。窓面より奥に売場、商品、棚、照明を組む。
// 同じ商品の形は店をまたいで共有し、陳列部分だけを近景に描く。
function arcadeSignAtlas(){
  if(V3.signAtlas)return V3.signAtlas;
  V3.signAtlas=canvasTex(2048,1024,c=>{
    for(let i=0;i<8;i++){
      const [jp,en,tone,accent]=DISTRICT_SHOPS[i];
      c.save();c.translate(i%2*1024,Math.floor(i/2)*256);c.scale(1,1.78);
      c.fillStyle=tone;c.fillRect(0,0,1024,144);
      c.fillStyle=accent;c.fillRect(15,16,994,2);c.fillRect(15,126,994,2);
      c.translate(118,71);c.strokeStyle=accent;c.lineWidth=5;c.lineJoin='round';
      c.beginPath();c.arc(0,0,41,0,Math.PI*2);c.stroke();
      const mark=['M-23 -12H16V4Q16 21 -3 21Q-23 21 -23 3ZM17 -9Q42 -8 18 6M-3 -18L0 -29','M-21 20V0Q-39 -21 -17 -21Q0 -35 17 -21Q39 -21 21 0V20ZM-11 4L-5 -5M4 4L10 -5','M0 -11Q-13 -21 -26 -16V17Q-14 12 0 21Q14 12 26 17V-16Q13 -21 0 -11V21','M0 -25V25M-25 0H25','M-26 0Q0 45 26 0ZM-17 -10L15 -26M0 -10L24 -20','M-25 12L-12 -12H11L0 12H-25M-12 -12L0 12M11 -12L22 12','M-24 8L0 -20L24 8M-15 0V19H15V0','M-20 16L0 -20L20 16Z'];
      c.stroke(new Path2D(mark[i]));
      c.translate(-118,-71);c.textAlign='center';c.textBaseline='middle';
      c.fillStyle='#fff4da';c.font='bold 67px "Yu Gothic",sans-serif';c.fillText(jp,433,76,483);
      c.fillStyle=accent;c.font='bold 27px Arial';c.fillText(en,837,76,290);
      c.restore();
    }
  });
  V3.signAtlas.anisotropy=8;
  return V3.signAtlas;
}
function oakTone(id){return id%2?'#764837':'#423930';}
function arcadeInit(){
  const glass=new THREE.MeshPhongMaterial({color:0x8dc5d8,specular:0xaccdec,transparent:true,opacity:.12,depthWrite:false,shininess:62});
  glass.userData.noOcc=true;
  glass.onBeforeCompile=sh=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <tonemapping_fragment>',`
      vec3 v=normalize(vViewPosition);
      float f=pow(1.-abs(dot(v,normal)),3.);
      vec3 ray=inverseTransformDirection(reflect(-v,normal),viewMatrix);
      float light=smoothstep(.46,.5,ray.y)*(1.-smoothstep(.51,.54,ray.y));
      gl_FragColor.rgb+=vec3(.32,.43,.54)*(.22+f+light);
      gl_FragColor.a=min(.64,opacity+.33*f+.22*light);
      #include <tonemapping_fragment>`);
  };
  const map=arcadeSignAtlas();arcadeLightMaps();
  V3.arcade={glass,units:[],pods:new Map(),shades:[],inside:new THREE.MeshLambertMaterial({vertexColors:true}),
    pool:new THREE.MeshBasicMaterial({map:V3.displayPool,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}),
    menu:new THREE.MeshLambertMaterial({map:V3.menuArt}),
    signs:new THREE.MeshLambertMaterial({map,emissiveMap:map,emissive:0xffefd1}),
    lamps:new THREE.MeshBasicMaterial({vertexColors:true}),trim:new THREE.MeshLambertMaterial({vertexColors:true})};
  for(const k of ['inside','lamps','signs'])V3.arcade[k].userData.noOcc=true;
  arcadePower();
}
function arcadePower(){
  const a=V3.arcade;
  a.pool.opacity=S.dark?0:.74; a.pool.userData.nobloom=true; V3.mallLight.value=S.dark?0:1;
  a.lamps.color.setScalar(S.dark?.08:1);
  a.signs.emissiveIntensity=S.dark?0:.59;
  a.inside.emissive.set(S.dark?0x000000:0x100c09);
  a.glass.opacity=S.dark?.043:.115;
}
function arcadeBatch(parent,list,mat){
  if(!list.length)return;
  if(mat.map)list[0][0].userData.frontage=true;
  const obj=new THREE.Mesh(mergeGeo(list),mat);
  obj.receiveShadow=mat===V3.arcade.trim;parent.add(obj);return obj;
}
function arcadeFixture(id,side){
  const cache=V3.arcade.pods, key=id*2+side;
  if(cache.has(key))return cache.get(key);
  const L=[],B=M4(0,0,0),oak='#916041',top='#d09b66',iron='#252b36',ivory='#f8dc9e';
  const box=(x,y,z,w,h,d,c)=>stBox(L,B,w,h,d,x,y,z,c);
  const cyl=(x,y,z,r,r0,h,c)=>stPart(L,B,new THREE.CylinderGeometry(r,r0,h,12),x,y,z,c);
  const ball=(x,y,z,w,h,d,c)=>stPart(L,B,new THREE.SphereGeometry(1,10,6),x,y,z,c,0,0,0,w,h,d);
  const bar=(p,q,r,c)=>stBar(L,B,p,q,r,c);
  if(id===1){
    box(0,.36,-.03,2.56,.7,.73,oak);box(0,.68,0,2.66,.075,.83,top);
    for(const x of [-1.23,1.23])box(x,1.03,-.25,.058,1.32,.055,iron);
    for(let row=0;row<3;row++){
      const y=.73+row*.36,z=-row*.126;
      box(0,y,z,2.54,.046,.71,top);box(0,y+.03,z+.326,2.55,.06,.034,oak);
      for(let j=-2;j<=2;j++){
        const x=j*.47;
        box(x,y+.06,z,.412,.04,.49,'#744530');
        box(x,y+.087,z+.363,.137,.082,.012,'#f9e9b6');
        if((row+side)%2===0){
          ball(x,y+.18,z,.186,.115,.169,'#d98537');
          for(let k=-1;k<=1;k++)ball(x+k*.081,y+.279-Math.abs(k)*.016,z,.022,.013,.095,ivory);
        }else for(let k of [-1,1]){
          ball(x+k*.088,y+.154,z,.08,.083,.219,'#e39b47');
          for(let t of [-1,0,1])ball(x+k*.088,y+.233,z+t*.092,.058,.013,.015,ivory);
        }
      }
    }
  }else if(id===0||id===4){
    cyl(0,.42,0,.05,.065,.8,iron);cyl(0,.09,0,.31,.31,.08,iron);
    cyl(0,.85,0,.57,.57,.075,top);
    for(const s of [-1,1]){
      const x=s*.87;
      cyl(x,.48,0,.265,.265,.08,oak);
      for(let k of [-1,1])for(let j of [-1,1])bar([x+.18*k,.46,.16*j],[x+.24*k,.04,.22*j],.03,iron);
      box(x+s*.22,.79,0,.055,.5,.46,oak);
      cyl(s*.28,.91,.08,.132,.132,.022,ivory);
      cyl(s*.28,.99,.08,.087,.058,.14,'#f5ede3');cyl(s*.28,1.061,.08,.075,.075,.003,'#4d2e27');
    }
    cyl(0,1,0,.058,.078,.22,'#9cb9a1');
    for(let k=0;k<5;k++)ball(Math.sin(k*4)*.066,1.18+Math.cos(k)*.058,Math.cos(k*4)*.063,.06,.103,.055,'#59835b');
  }else if(id===5){
    for(const x of [-.75,.75]){
      for(const [r,t,c] of [[.37,.046,iron],[.323,.013,'#bfc6c7']])stPart(L,B,new THREE.TorusGeometry(r,t,5,24),x,.45,0,c);
      for(let i=0;i<6;i++)bar([x,.45,0],[x+.33*Math.sin(i*1.047),.45+.33*Math.cos(i*1.047),0],.007,'#b4bfc6');
    }
    for(const [x,y,u,v] of [[-.75,.45,-.38,1],[-.38,1,.4,1],[-.38,1,-.1,.41],[-.1,.41,-.75,.45],[-.1,.41,.4,1],[.75,.45,.28,1.26]])bar([x,y,0],[u,v,0],.038,side?'#a84438':'#e4aa47');
    box(-.42,1.08,0,.33,.07,.17,iron);box(.29,1.25,0,.06,.06,.56,iron);
  }else{
    box(0,1.12,-.23,2.48,2.18,.12,'#493a32');
    for(const x of [-1.25,0,1.25])box(x,1.13,0,.066,2.24,.5,oak);
    for(let j=0;j<5;j++){
      const y=.22+j*.43;
      box(0,y,0,2.56,.058,.51,top);
      for(let k=0;k<18;k++){
        const x=(k-8.5)*.13+(k<9?-.033:.033),h=.18+hashf(j*81+k+side)*.17;
        const c=['#ae5548','#ede2b8','#8fa992','#dfad64','#386075','#e2ceb4'][(k+j*j+side)%6];
        box(x,y+.03+h/2,.036,.115,h,.24,id===3?'#edece4':c);
        box(x,y+h*.75,.16,.108,.035,.01,id===3?c:ivory);
      }
    }
  }
  const g=mergeGeo(L),p=g.attributes.position,n=g.attributes.normal,c=g.attributes.color;
  for(let i=0;i<p.count;i++){
    const k=(.81+.16*n.getY(i)+.08*n.getZ(i))*(.78+.22*Math.min(1,p.getY(i)));
    c.setXYZ(i,c.getX(i)*k*1.18,c.getY(i)*k,c.getZ(i)*k*.88);
  }
  g.shared=true;cache.set(key,g);return g;
}

// 建物の中心から外向きに各間口を作る。両端は袖壁を残し、隣の展示と交差させない。
function arcadeShop(parent,x,y,z,width,depth,height,id,bld,street=false){
  const a=V3.arcade,group=new THREE.Group();parent.add(group);
  group.position.set(x,y,z);
  const trim=[],inside=[],signs=[],glass=[],lamps=[],parts=[],pools=[],menus=[];
  const [name,caption,tone,accent]=DISTRICT_SHOPS[id], dark='#202934',brass='#d2aa6d';
  const box=(list,m,x,y,z,w,h,d,c)=>stBox(list,m,w,h,d,x,y,z,c);
  const origin=M4(0,0,0);
  if(!street)box(trim,origin,0,height-.11,0,width,.22,depth,dark);
  if(!street)box(trim,origin,0,.061,0,width,.12,depth,'#423e40');
  for(let q=0;q<4;q++){
    const len=q%2?depth:width, deep=q%2?width:depth, ry=q*Math.PI/2;
    const nx=Math.sin(ry),nz=Math.cos(ry),m=M4(nx*deep/2,0,nz*deep/2,0,ry,0);
    if(street && (Math.round(nx)!==bld._showcase.nx || Math.round(nz)!==bld._showcase.nz))continue;
    const front=(x,y,z,w,h,d,c)=>box(trim,m,x,y,z,w,h,d,c);
    const room=(x,y,z,w,h,d,c)=>box(inside,m,x,y,z,w,h,d,c);
    const lamp=(x,y,z,w,h,d,c)=>box(lamps,m,x,y,z,w,h,d,c);
    if(len<6 || deep<5 || (bld && cellAt(x+nx*(deep/2+.2),z+nz*(deep/2+.2))?.kind==='shop')){
      front(0,height/2,-.058,len,height,.11,'#686465');continue;
    }
    const recess=Math.min(2.65,len*.18,deep*.28),span=len-2*recess-.16;
    const wh=height-.99, fascia=wh+.425, bay=span/2;
    for(const s of [-1,1]){
      // 角の柱、縦ルーバー、見切り
      const col=s*(len/2-recess/2);
      front(col,height/2,-recess/2,recess+.17,height,recess,tone);
      front(col,.23,.024,recess,.42,.08,dark);
      front(col,wh+.01,.045,recess+.08,.1,.12,brass);
      for(let i=0;i<5;i++)front(col+s*((i-2)*.14),wh*.55,.05,.045,wh*.85,.12,id%2?'#ae7953':'#597876');
      front(s*bay,wh/2,-.035,.16,wh,.28,dark);
    }
    room(0,wh*.5,-recess,span,wh,.13,id%2?'#bc855e':'#617078');
    room(0,wh*.5,-recess+.085,span-.3,wh-.4,.06,id%2?'#78503b':'#364550');
    room(0,.13,-recess/2,span,.06,recess,'#97785d');
    room(0,wh,-recess/2,span,.12,recess,'#604844');
    // 招牌は一つの面につき一枚。奥行きのある箱文字看板。
    front(0,fascia,-.15,span+.18,.91,.52,tone);
    const sw=Math.min(5.3,span-.26),sh=Math.min(.805,sw*.165);
    const g=new THREE.PlaneGeometry(sw,sh),uv=g.attributes.uv;
    for(let j=0;j<4;j++)uv.setXY(j,(id%2+.003+uv.getX(j)*.994)*.5,(3-(id>>1)+.005+uv.getY(j)*.99)*.25);
    g.userData.frontage=true;signs.push([g,m.clone().multiply(M4(0,fascia,.115)),'#ffffff']);
    if(id===0 || id===1 || id===4)stPart(menus,m,new THREE.PlaneGeometry(1.18,1.18),0,1.68,-recess+.176,'#fff');
    for(let xi=-bay+.38;xi<bay;xi+=.43){
      room(xi,.57,-recess+.149,.044,.94,.065,oakTone(id));
    }
    room(0,1.04,-recess+.18,span,.05,.135,'#bc9466');
    front(0,wh+.02,.06,span+.23,.095,.35,dark);
    front(0,wh+.9,.07,span+.3,.12,.32,brass);
    lamp(0,wh-.033,.145,span,.025,.04,'#ffe9b7');
    const entrance=Math.min(1.9,span*.38),n=Math.max(1,Math.round((span-entrance)/4));
    const pane=(span-entrance)*.5/n;
    front(0,.19,0,span,.145,.16,dark);
    for(const s of [-1,1]){
      const jamb=entrance*s/2;
      front(jamb,wh/2,.004,.11,wh,.15,brass);
      front(s*.024,wh/2,-.01,.045,wh,.095,dark);
      front(s*.13,1.2,.099,.031,.6,.046,brass);
      for(const yy of [.93,1.47])front(s*.13,yy,.056,.026,.027,.105,brass);
      for(let k=0;k<n;k++){
        const xx=jamb+s*(k+.5)*pane;
        if(k>0)front(xx-s*pane/2,wh/2,0,.071,wh,.135,dark);
        front(xx,wh-.42,0,pane,.04,.073,dark);
        room(xx,1.26,-recess+.15,.06,2.28,.1,'#392f2a');
      }
      // 三次元のパン、書籍、自転車やテーブルは手前のガラスから離して置く。
      const count=Math.max(1,Math.floor((bay-entrance/2)/2.65)),unit=(bay-entrance/2)/count;
      for(let k=0;k<count;k++){
        const xx=s*(entrance/2+(k+.5)*unit);
        const pod=new THREE.Mesh(arcadeFixture(id,(k+(s===1?1:0))%2),a.inside);
        const mat=m.clone().multiply(M4(xx,.15,-recess*.51,0,0,0,Math.min(1,unit/2.77,recess*.58)));
        pod.applyMatrix4(mat);group.add(pod);parts.push({pod,nx,nz,offset:deep/2});
        stPart(pools,m,new THREE.PlaneGeometry(2.9,2.65),xx,1.48,-recess+.156,'#fff');
        stPart(pools,m,new THREE.PlaneGeometry(2.9,2.23),xx,.169,-recess*.49,'#fff',-Math.PI/2);
        const drop=.36+.16*hashf(xx+id);
        room(xx,wh-drop*.5,-recess*.46,.022,drop,.022,dark);
        stPart(inside,m,new THREE.CylinderGeometry(.07,.23,.17,12),xx,wh-drop,-recess*.46,dark);
        stPart(lamps,m,new THREE.CylinderGeometry(.207,.186,.045,12),xx,wh-drop-.093,-recess*.46,'#ffdb88');
        lamp(xx,wh-.23,-recess+.2,Math.min(1.9,unit*.72),.045,.09,'#ffe3ab');
      }
    }
    stPart(glass,m,new THREE.PlaneGeometry(span,wh-.17),0,wh/2+.085,.002,'#ffffff');
    front(0,.933,0,span,.022,.018,'#8f999b');
  }
  arcadeBatch(group,pools,a.pool);arcadeBatch(group,menus,a.menu);
  arcadeBatch(group,trim,a.trim);arcadeBatch(group,inside,a.inside);
  arcadeBatch(group,lamps,a.lamps);arcadeBatch(group,signs,a.signs);arcadeBatch(group,glass,a.glass);
  a.units.push({group,x,z,r:Math.hypot(width,depth)/2,bld,parts,details:group.children.filter(o=>[a.lamps,a.pool,a.menu,a.glass].includes(o.material))});
}
function arcadeTick(){
  const a=V3.arcade;if(!a)return;
  const cp=V3.cam.position,far=V3.quality==='fast'||IN.touch?25:V3.quality==='high'?72:45;
  for(const s of a.units){
    if(s.bld&&!s.bld.alive)continue;
    const x=cp.x-s.x,z=cp.z-s.z,d=Math.hypot(x,z)-s.r;
    for(const obj of s.details)obj.visible=d<far+16;
    for(const f of s.parts)f.pod.visible=d<far && x*f.nx+z*f.nz>f.offset-.2;
  }
}

// 施設の天窓、桁、廊下に沿う光の帯。
function arcadeRoof(W,m){
  const frame=[],lit=[],base=M4(0,0,0);
  const y=C.CEIL-.12, w=m.x1-m.x0-8,d=m.y1-m.y0-8;
  for(let x=m.x0+4;x<=m.x1-4;x+=8){
    stBox(frame,base,.17,.25,d,x,y,(m.y0+m.y1)/2,'#314258');
    if(x<m.x1-4)stBox(lit,base,.09,.022,d,x+.35,y+.03,(m.y0+m.y1)/2,'#bbebff');
  }
  for(let z=m.y0+4;z<=m.y1-4;z+=8)stBox(frame,base,w,.27,.18,(m.x0+m.x1)/2,y,z,'#314258');
  arcadeBatch(W,frame,V3.arcade.trim);arcadeBatch(W,lit,V3.arcade.lamps);
}
function arcadeLightMaps(){
  if(V3.displayPool)return;
  V3.displayPool=canvasTex(128,128,c=>{
    const v=c.createRadialGradient(64,73,0,64,73,65);
    v.addColorStop(0,'rgba(255,208,125,.72)');v.addColorStop(.48,'rgba(255,193,97,.32)');v.addColorStop(1,'rgba(236,157,93,0)');
    c.fillStyle=v;c.fillRect(0,0,128,128);
  });
  V3.menuArt=canvasTex(512,512,c=>{
    c.fillStyle='#453228';c.fillRect(0,0,512,512);c.fillStyle='#172527';c.fillRect(15,15,482,482);
    c.strokeStyle='#bcab7b';c.lineWidth=2;c.strokeRect(27,27,458,458);
    c.fillStyle='#f2e6c7';c.font='bold 43px Georgia';c.textAlign='center';c.fillText('TODAY',256,105);
    c.fillStyle='#d5b16f';c.fillRect(87,135,338,3);c.font='italic 28px Georgia';
    for(let i=0;i<5;i++){
      c.fillText(['House Blend','Café au lait','Milk Tea','Fresh Orange','Lemon Soda'][i],200,198+i*54);
      c.fillText([380,420,450,400,380][i],391,198+i*54);
    }
  });
}
function mallFloorShader(sh,m){
  sh.uniforms.park={value:m?new THREE.Vector4(m.x0+4,m.y0+4,m.x1-4,m.y1-4):new THREE.Vector4()};
  sh.uniforms.salesLight=V3.mallLight;
  sh.fragmentShader='uniform vec4 park; uniform float salesLight;\n'+sh.fragmentShader.replace('#include <tonemapping_fragment>',`
    if(all(greaterThan(vGW,park.xy)) && all(lessThan(vGW,park.zw))){
      vec2 edge=abs(fract(vGW/1.2)-.5);
      float line=smoothstep(.487,.499,max(edge.x,edge.y));
      vec2 delta=abs(fract((vGW-park.xy)/8.)-.5);
      float pool=exp(-12.*dot(delta,delta));
      float bands=pow(max(.0,1.-abs(sin(vGW.x*1.57))*.66),6.);
      gl_FragColor.rgb*=.79-.18*line;
      gl_FragColor.rgb+=salesLight*(vec3(.092,.144,.172)*pool+vec3(.036,.062,.078)*bands);
    }else{
      float grit = texture2D(gDet,vGW*.85).r;
      gl_FragColor.rgb*=1.+.31*(grit-.5);
    }
    #include <tonemapping_fragment>`);
}

function arcadeRails(W,L){
  const frame=[],glass=[];
  for(const [x,z,len,ry] of L){
    const m=M4(x,MALL_F2,z,0,ry,0);
    stBox(frame,m,len,.07,.103,0,1.005,0,'#8a5738');
    stBox(frame,m,len,.04,.07,0,.94,0,'#334854');
    for(let j=-1;j<=1;j++)stBox(frame,m,.041,.94,.06,j*(len/2-.03),.51,0,'#40525e');
    stPart(glass,m,new THREE.PlaneGeometry(len-.06,.82),0,.52,0,'#ffffff');
  }
  arcadeBatch(W,frame,V3.arcade.trim);
  const pane=V3.arcade.glass.clone();pane.side=THREE.DoubleSide;pane.opacity=.23;pane.onBeforeCompile=V3.arcade.glass.onBeforeCompile;
  arcadeBatch(W,glass,pane);
}

