'use strict';
// 店先は建物と同じ区画でまとめる。入口の絵は共通のアトラスを使う。
const DISTRICT_SHOPS = [
  ['木漏れ日珈琲','COFFEE ROASTERS','#295650','#f4d19a'],
  ['パン工房 こむぎ','BAKERY','#993f31','#ffe2ae'],
  ['青葉書店','BOOKS & STATIONERY','#244568','#b8d8db'],
  ['ミナト薬局','PHARMACY','#287979','#edf1cf'],
  ['夕凪食堂','KITCHEN','#b35131','#fff0c8'],
  ['北町サイクル','CYCLE WORKS','#263949','#e7ad44'],
  ['桜通りハイツ','SAKURA RESIDENCE','#535357','#e0c49b'],
  ['朝霧荘','ASAGIRI','#493e36','#ebdabb']
];
function paintShop(c, i, mask=false) {
  const [name,caption,base,accent]=DISTRICT_SHOPS[i], home=i>=6;
  const rect=(x,y,w,h,color,lit='#000')=>{c.fillStyle=mask?lit:color;c.fillRect(x,y,w,h);};
  rect(0,0,512,256,base);
  rect(0,60,512,196,'#26303a');
  rect(0,54,512,5,accent,'#838383');
  c.textAlign='center';
  c.fillStyle=mask?'#fff':'#fff5dd';
  c.font='bold 29px "Yu Gothic",sans-serif';c.fillText(name,155,38,264);
  c.font='bold 13px Arial';c.fillStyle=mask?'#aaa':accent;c.fillText(caption,395,34,193);
  for(let pane=0;pane<4;pane++){
    const x=9+pane*125;
    const glass=c.createLinearGradient(0,69,0,229);
    glass.addColorStop(0,'#17273a');glass.addColorStop(.6,home?'#395065':'#7d6955');glass.addColorStop(1,'#263242');
    rect(x,69,118,165,glass,home?'#101010':'#38332c');
    if (!home) {
      rect(x+12,78,94,4,'#ffe1ac','#ffe5c1');
      if (pane!==1 && i!==2 && i!==3) {
        c.save();c.translate(x,0);
        const oval=(x,y,a,b,col)=>{c.fillStyle=mask?'#262119':col;c.beginPath();c.ellipse(x,y,a,b,0,0,7);c.fill();};
        if(i===1){
          for(let y=136;y<=208;y+=36) {
            rect(2,y,114,5,'#9d6a40');
            for(let k=0;k<4;k++){
              const xx=17+k*28;
              oval(xx,y-9,13,9,'#c97e39');oval(xx,y-12,11,5,'#e6b25c');
              for(let a=-5;a<=5;a+=5)rect(xx+a,y-16,2,6,'#ffdc90');
            }
          }
        }else if(i===5){
          c.lineWidth=4;c.strokeStyle=mask?'#111':'#151e28';
          for(let px of [28,90]){c.beginPath();c.arc(px,185,23,0,Math.PI*2);c.stroke();}
          c.strokeStyle=mask?'#555':accent;c.lineWidth=3;
          c.stroke(new Path2D('M28 185L45 154L76 154L56 185Z M56 185L40 144M34 144H48M90 185L72 138H82'));
        }else{
          rect(0,171,118,11,'#b88150');rect(0,182,118,40,'#483124');
          for(let px of [27,85]){
            rect(px,68,2,40,'#251921');oval(px,110,15,9,'#cd8946');
            rect(px-11,113,23,4,'#ffdf91','#ffdf91');
            if(i===0){rect(px-8,154,16,15,'#fff1ca');rect(px-11,168,23,3,'#f9ddbb');}
            else {oval(px,165,16,6,'#e7c191');rect(px-13,155,26,9,'#982c24');}
          }
          if(i===4){for(let k=0;k<5;k++)rect(3+k*23,70,21,38,'#8b3025');}
        }
        c.restore();
      }else if(pane!==1) for(let row=0;row<3;row++){
        const y=140+row*35;
        for(let k=0;k<12;k++){
          const seed=i*19+pane*17+row*12+k, h=7+hashf(seed)*18;
          rect(x+5+k*9,y-h,7,h,['#bd8965','#b3b9ac','#686e72','#b9ad70','#894338'][seed%5],'#27221b');
        }
        rect(x,y,118,6,'#31303a');
      }
    } else if (pane===0 || pane===3) {
      for(let k=0;k<12;k++)rect(x+k*10,69,5,165,'#54443b');
    }
    if (!mask) {
      c.fillStyle='rgba(147,210,243,.18)';
      c.beginPath();c.moveTo(x+58,69);c.lineTo(x+104,69);c.lineTo(x+44,233);c.lineTo(x,233);c.fill();
    }
    rect(x,119,118,3,'#a0a9a6');rect(x,219,118,14,base);
  }
  rect(234,137,5,44,accent);rect(268,137,5,44,accent);
  rect(0,245,512,11,'#9a9a91');
}
function frontageAtlas() {
  if(!V3.frontAtlas) V3.frontAtlas=canvasTex(1024,1024,c=>{
    for(let i=0;i<8;i++){c.save();c.translate(i%2*512,(i>>1)*256);paintShop(c,i);c.restore();}
  });
  return V3.frontAtlas;
}
function streetEntrance(b,s,L,G) {
  const house=b.kind==='house', shop=!house && hashf(b.seed+8)<.63;
  const id=house?7:shop?b.seed%6:6, [, ,base,accent]=DISTRICT_SHOPS[id];
  const w=Math.min(s.L-.5,house?2.5:shop?7.8:4), h=house?2.45:2.95;
  const at=s.L/2, m=M4(s.x+s.dx*at,0,s.z+s.dz*at,0,Math.atan2(s.nx,s.nz),0);
  const box=(x,y,z,a,d,e,col)=>stBox(L,m,a,d,e,x,y,z,col);
  if(shop && s.L>=8 && Math.min(b.w,b.h)>=8 && V3.quality!=='fast' && !IN.touch){
    b._showcase={nx:s.nx,nz:s.nz,id};
    box(0,.05,.21,s.L-.06,.1,.44,'#959994');
    return [at,s.L];
  }
  box(0,h/2,.04,w,h,.08,'#283341');
  const face=new THREE.PlaneGeometry(w-.14,h-.08), uv=face.attributes.uv;
  for(let j=0;j<uv.count;j++)uv.setXY(j, (id%2+.005+uv.getX(j)*.99)/2,(3-(id>>1)+.01+uv.getY(j)*.98)/4);
  face.userData.frontage=true;
  b._front=[[face,m.clone().multiply(M4(0,h/2,.085)),'#ffffff']];
  box(0,.055,.32,w+.16,.11,.72,'#848484');
  for(const sign of [-1,1])box(sign*(w/2-.05),h/2,.1,.11,h,.19,base);
  box(0,h,.33,w+.22,.11,.76,base);
  stBox(G,m,w*.88,.04,.055,0,h-.065,.59,'#ffdea2');
  if(shop && !IN.touch && V3.quality!=='fast'){
    for(const sign of [-1,1]){
      const x=sign*(w/2-.39);
      stPart(L,m,new THREE.CylinderGeometry(.252,.18,.42,8),x,.31,.4,'#9e6950');
      stFoliage(L,m,x,.73,.4,.34,'#48755a',b.seed+sign,1);
      stFoliage(L,m,x,1.01,.4,.235,'#80a65e',b.seed-sign);
    }
  }
  if(shop){
    // 小さく張り出す帆布と、折り返しの縁
    const n=id%2?11:1;
    for(let j=0;j<n;j++)stPart(L,m,new THREE.BoxGeometry(w/n,.055,.87),-w/2+(j+.5)*w/n,h-.67,.51,j%2?accent:base,.26);
    box(0,h-.84,.92,w,.115,.06,base);
    box(0,h-.898,.92,w,.025,.065,accent);
  }else{
    box(w*.36,1.25,.18,.26,.42,.16,'#57616b');
    box(w*.36,1.34,.27,.21,.035,.02,'#191f25');
  }
  return [at,w+.3];
}
function districtRoads(W) {
  if(!STREET_ON())return;
  const snow=S.weather==='snow', lamps=[], heads=[], marks=[], paint='#d6d4c4';
  const plane=new THREE.PlaneGeometry(1,1);
  const stripe=(x,z,w,d,col,turn=0)=>{
    if(snow)return;
    const t=M4(x,.012,z,-Math.PI/2,0,turn);t.scale(new THREE.Vector3(w,d,1));marks.push([plane,t,col]);
  };
  const clear=(x,z)=>{
    const cell=cidx(Math.floor(x/CS),Math.floor(z/CS));
    return !M.water?.[cell] && !M.zone?.[cell] && !inMall(x,z) && !M.lot[cell];
  };
  const gaps=a=>a.slice(1).map(([lo],j)=>[(lo+a[j][1])*CS/2,(lo-a[j][1])*CS]);
  const X=gaps(M.xs||[]), Z=gaps(M.ys||[]);
  // 中央線と外側線を実寸の板にする。交差点では線を切る。
  function lanes(roads,blocks,swap){
    for(const [mid,w] of roads)for(const [a,b] of blocks){
      const line=(off,s,l,width,col)=>swap?stripe(s,mid+off,l,width,col):stripe(mid+off,s,width,l,col);
      for(let p=a*CS+4.5;p<b*CS-4.5;p+=6){
        const len=Math.min(6,b*CS-4.5-p), s=p+len/2;
        if(!clear(swap?s:mid,swap?mid:s))continue;
        if(len>3)line(0,s,3,.15,w>=12?'#dd9b46':paint);
        for(const sign of [-1,1])line(sign*(w/2-1.05),s,len,.13,paint);
      }
    }
  }
  lanes(X,M.ys||[],false);lanes(Z,M.xs||[],true);
  for(const [x,w] of X)for(const [z,d] of Z){
    if(!clear(x,z)||hashf(x*7+z*17)<.32)continue;
    for(const s of [-1,1]){
      for(let k=-w/2+.9;k<w/2-.5;k++)if(clear(x+k,z+s*(d/2+2)))stripe(x+k,z+s*(d/2+2),.48,2.75,paint);
      for(let k=-d/2+.9;k<d/2-.5;k++)if(clear(x+s*(w/2+2),z+k))stripe(x+s*(w/2+2),z+k,2.75,.48,paint);
      if(clear(x+s*w/4,z+s*(d/2+4)))stripe(x+s*w/4,z+s*(d/2+4),w/2-1.3,.31,paint);
      if(clear(x+s*(w/2+4),z-s*d/4))stripe(x+s*(w/2+4),z-s*d/4,.31,d/2-1.3,paint);
      if(hashf(x-z*3)<.42 || IN.touch || V3.quality==='fast')continue;
      const px=x+s*(w/2-.4),pz=z+s*(d/2-.4);
      if(!clear(px,pz))continue;
      const pole=M4(px,0,pz,0,s===1?Math.PI:0,0);
      stPart(heads,pole,new THREE.CylinderGeometry(.085,.14,5.8,8),0,2.9,0,'#58606a');
      stBox(heads,pole,2.64,.105,.11,1.32,5.52,0,'#58606a');
      stBox(heads,pole,1.52,.54,.28,2.1,5.15,0,'#28333d');
      for(let j=0;j<3;j++){
        stPart(lamps,pole,new THREE.CylinderGeometry(.156,.156,.04,12),1.64+j*.46,5.15,.15,j===0?'#68f7c6':'#192832',Math.PI/2);
        stBox(heads,pole,.4,.044,.32,1.64+j*.46,5.36,.27,'#27343c');
      }
    }
  }
  if(marks.length)W.add(stChunks(marks,vtoon({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),false));
  if(heads.length)W.add(stChunks(heads,vtoon(),true));
  if(lamps.length)W.add(new THREE.Mesh(mergeGeo(lamps),new THREE.MeshBasicMaterial({vertexColors:true})));
}

// 外周の放送塔。独立した脚と対角材、展望階、アンテナ。
function districtSkyline(W){
  if(IN.touch || V3.quality==='fast')return;
  const steel=[],lights=[];
  for(const [x,z] of [[C.MAP*.38,-32],[C.MAP*.72,C.MAP+27]]){
    const m=M4(x,0,z,0,.21,0), red='#be5948', ivory='#e1ddd1';
    for(let h=0;h<90;h+=10){
      const r=1.6+12*(1-h/95)**2, t=1.6+12*(1-(h+10)/95)**2, c=h%30===10?ivory:red;
      for(let q=0;q<4;q++){
        const side=m.clone().multiply(M4(0,0,0,0,q*Math.PI/2,0));
        stBar(steel,side,[-r,h,r],[-t,h+10,t],.45,c);
        stBar(steel,side,[-r,h,r],[r,h,r],.32,c);
        for(let k of [-1,1])stBar(steel,side,[k*r,h,r],[-k*t,h+10,t],.16,c);
      }
    }
    for(const [y,r,h,c] of [[58,9,2,ivory],[61,8,4,'#394d66'],[63,9,1,red],[88,4,2,ivory],[100,.54,22,red]]){
      stPart(steel,m,new THREE.CylinderGeometry(r,r,h,12),0,y,0,c);
    }
    for(const y of [59,62,89,111])stPart(lights,m,new THREE.CylinderGeometry(y<70?8.3:y<100?4.2:.65,y<70?8.3:y<100?4.2:.65,.52,12),0,y,0,'#ff9254');
  }
  W.add(new THREE.Mesh(mergeGeo(steel),vtoon()));
  W.add(new THREE.Mesh(mergeGeo(lights),new THREE.MeshBasicMaterial({vertexColors:true})));
}
// 水面の浅い視線角ほど空色が映り、流れる波頭が光る

// 地面に落ちる接触影。建物の破壊で再描画される地面テクスチャに焼き込む。
function districtContact(c,k){
  c.save();
  c.fillStyle='#0b192f';
  for(const b of M.blds){
    if(!b.alive || !['house','tower','shop','container','pillar','mallwall'].includes(b.kind))continue;
    const inset=b.kind==='pillar'?1.2:b.kind==='container'?.15:0;
    for(let i=1;i<=8;i++){
      const margin=i*i*.029-inset;
      c.globalAlpha=.095-i*.009;
      c.fillRect((b.x-margin)*k,(b.y-margin)*k,(b.w+2*margin)*k,(b.h+2*margin)*k);
    }
  }
  c.restore();
}
function districtFeet(W){
  const geo=new THREE.PlaneGeometry(1.55,1.25);geo.rotateX(-Math.PI/2);
  const mat=new THREE.MeshBasicMaterial({map:V3.softTex,color:0x060e25,transparent:true,opacity:.65,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  mat.userData.noOcc=true;
  const shadows=V3.footShade=new THREE.InstancedMesh(geo,mat,64);
  shadows.frustumCulled=false;shadows.count=0;W.add(shadows);
}
function updateFeet(shown) {
  const mesh=V3.footShade;mesh.count=0;
  for(const u of shown){
    if(u.air||u.mon||u.has('toumei')||inWater(u.x,u.y)||mesh.count>=64||!V3.um.get(u.id)?.g.visible)continue;
    mesh.setMatrixAt(mesh.count++,M4(u.x,unitY(u)+.025,u.y,0,-u.ang,0));
  }
  mesh.instanceMatrix.needsUpdate=true;
}
// 商業施設の階と方角を示す柱帯。区画の色はフロアをまたいで共通。
function mallDress(b,h) {
  const m=M.mall,L=[],cx=b.x+b.w/2,cz=b.y+b.h/2,base=M4(cx,0,cz);
  const sector=(cx>(m.x0+m.x1)/2?1:0)+(cz>(m.y0+m.y1)/2?2:0);
  const tone=['#317888','#984838','#45649e','#b27a30'][sector];
  const band=(y,ht,col,pad)=>{
    const w=b.kind==='pillar'?1.6:b.w,d=b.kind==='pillar'?1.6:b.h;
    stBox(L,base,w+pad,ht,d+pad,0,y,0,col);
  };
  if(b.kind==='pillar'){
    for(const f of [0,m.f2]){
      band(f+.15,.3,'#414d5b',.08);band(f+2.74,.55,tone,.07);
      band(f+2.39,.048,tone,.05);band(f+3.08,.075,'#eee1bc',.09);
    }
    band(h-.25,.5,'#3f4a54',.38);
    for(const x of [-.8,.8])for(const z of [-.8,.8])stBox(L,base,.085,h,.085,x,h/2,z,'#606672');
  }else if(b.kind==='mallwall'){
    band(6,1.6,tone,.13);band(7,.18,'#e0ded8',.25);
    band(.34,.68,'#3a4754',.08);band(h-.24,.48,'#323b45',.16);
  }else{
    band(h-.1,.19,'#253647',.24);band(.11,.21,'#425266',.08);
    for(let i=0;i<4;i++){
      const len=i%2?b.h:b.w,depth=i%2?b.w:b.h,side=base.clone().multiply(M4(0,0,0,0,i*Math.PI/2,0));
      const n=Math.max(1,Math.round(len/8));
      for(let j=0;j<n;j++)stBox(L,side,.115,h,.18,-len/2+len*j/n,h/2,depth/2,'#514f4e');
      stBox(L,side,len,.085,.33,0,h*.77,depth/2,'#313b47');
    }
  }
  b._street=L;
}
function shopUV(g,w,d){
  const uv=g.attributes.uv;
  for(const f of [0,1,4,5])for(let j=f*4;j<f*4+4;j++)uv.setX(j,uv.getX(j)*Math.max(1,Math.round((f<2?d:w)/8)));
}

function districtWater(mat){
  if(V3.quality==='fast')return;
  const sky=new THREE.Color(SKY[S.tod].bg[1]);
  mat.onBeforeCompile=sh=>{
    sh.uniforms.waterSky={value:sky};
    sh.vertexShader='varying vec3 riverView;\n'+sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nriverView=cameraPosition-(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader='uniform vec3 waterSky; varying vec3 riverView;\n'+sh.fragmentShader
      .replace('#include <tonemapping_fragment>',`
        float glancing = pow(1.0-abs(normalize(riverView).y),3.0);
        vec2 flow=vUv*vec2(1.5,3.7);
        flow.y+=.036*sin(7.4*flow.x+flow.y)+.012*sin(23.*flow.x-flow.y);
        float waves = 1.0-texture2D(map,flow).r;
        float ripples = sin(flow.y*8.0+flow.x)*sin(flow.x*3.1-flow.y*4.7);
        gl_FragColor.rgb *= 1.0 + .095*ripples;
        gl_FragColor.rgb = mix(gl_FragColor.rgb,waterSky,0.13+glancing*0.48);
        gl_FragColor.rgb += waterSky*smoothstep(.025,.15,waves)*.38;
        #include <tonemapping_fragment>`);
  };
}

