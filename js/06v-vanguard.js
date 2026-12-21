'use strict';
// 朱隊01の専用頭部。Blenderからの座標は1単位=0.025 mm、頂点色は表示色。
// 2026-12-21 ユーザー「顔が気持ち悪い」→ 案2「全員の顔を朱1と同じ作りに」：ほかの人もこの顔・耳・目・表情を使い（opt={ci,skin}）、
//  肌の色・黒目の色・眉の色だけその人に塗りかえる（vanguardTint）。髪とめがね・ゴーグルはその人のもの（06-render.js charHead の 'hair'）。
const VG_SKIN0=new THREE.Color('#f7d6bd'), VG_IRIS0=new THREE.Color('#395678');
// 一人ずつの顔の形。CAST の eye（0 ふつう・1 つり目・2 丸い目）・brow（太まゆ＝がっしり）・sx と、番号から決まるゆらぎ（-1〜1）
function vgShape(ci){
  const L=CAST[ci], f=L.sx==='f', r=k=>{const s=Math.sin(ci*12.9898+k*78.233)*43758.5453;return (s-Math.floor(s))*2-1;};
  return { f,
    ey:(f?1.24:1.04)*(L.eye===2?1.12:L.eye===1?.94:1)*(1+.06*r(1)),   // 目のたて
    ex:(f?1.05:1)*(L.eye===2?.96:1)*(1+.06*r(2)),                     // 目の横
    tilt:L.eye===1?.02*r(3):L.eye===2?.13:.07+.03*r(3),               // 目じりを下げる角度（つり目はそのまま）
    es:.003*r(4), eh:.0018*r(5),                                       // 目の間・高さ
    bl:(f?.006:.0015)+.0015*r(6), bh:(f?.003:0)+.0022*r(7),            // 眉：目がしら側・全体の高さ
    ba:(L.eye===1?0:-.04)+.03*r(8),                                    // 眉の角度（目じり側を下げる）
    jw:1+(f?-.05:L.brow?.08:0)+.045*r(9),                              // あごのはば
    cl:1+(f?-.05:L.brow?.06:0)+.07*r(10),                              // あごの長さ
    mw:1+(L.brow?.1:0)+.13*r(11) };                                     // 口のはば
}
function vgJaw(o,i,F){   // 顔の下半分：口のはば・あごのはばと長さ（顔の形と口の線に同じ式をかける）
  const y=o[i+1], t=Math.min(1,Math.max(0,(-.04-y)/.08)), tt=t*t*(3-2*t);
  if(y<-.068&&y>-.095)o[i+2]*=1+(F.mw-1)*Math.max(0,1-Math.abs(o[i+2])/.03);
  o[i+2]*=1+(F.jw-1)*tt;
  if(y<-.075)o[i+1]=-.075+(y+.075)*F.cl;
}
function vanguardTint(name,base,ci,skin){
  const cache=V3.vgTint||(V3.vgTint={}), key=name+'|'+ci+'|'+skin;
  if(cache[key])return cache[key];
  const geo=new THREE.BufferGeometry();
  for(const [k,a] of Object.entries(base.attributes))if(k!=='color')geo.setAttribute(k,a);
  geo.setIndex(base.index);
  const src=base.attributes.color.array, P=base.attributes.position.array, out=new Uint8Array(src.length);
  // 一人ずつ顔の形を変える（2026-12-21「顔が全員一緒」）：vgShape の目・眉・あご・口。女の人は目をたてに大きく、眉は目がしら側を上げてやわらかく
  const F=vgShape(ci);
  if(name==='Face'){
    const o=Float32Array.from(base.attributes.position.array);
    for(let i=0;i<o.length;i+=3)vgJaw(o,i,F);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(o,3));
  }
  if(name==='Eyes'||name==='Expression'){
    // 線はつながった部品ごとに分ける（点ごとに分けると二重まぶたの線が眉と目の境で割れる）：眉・眉間のしわ・目のまわり・鼻と口
    const P0=base.attributes.position.array, n=P0.length/3, par=Int32Array.from({length:n},(_,i)=>i), ix=base.index.array;
    const root=i=>{while(par[i]!==i)i=par[i]=par[par[i]];return i;};
    for(let t=0;t<ix.length;t+=3){const a=root(ix[t]);par[root(ix[t+1])]=a;par[root(ix[t+2])]=a;}
    const top={},front={};
    for(let i=0;i<n;i++){const r=root(i);top[r]=Math.max(top[r]??-9,P0[i*3+1]);front[r]=Math.min(front[r]??9,P0[i*3]);}
    const kind=i=>{const r=root(i);return name==='Eyes'?'eye':top[r]>.008?'brow':front[r]>.114&&top[r]>.002?'knit':top[r]>-.04?'eye':'mouth';};
    const fem=a=>{
      const o=Float32Array.from(a);
      for(let i=0;i<o.length;i+=3){
        const y=o[i+1],z=o[i+2],az=Math.abs(z),sz=Math.sign(z)||1,k=kind(i/3);
        if(k==='eye'){   // 目とそのまわりの線：大きさ → 傾き（目じりを下げる）→ 間と高さ
          let dy=(y+.0185)*F.ey, dz=(az-.043)*F.ex;
          const c=Math.cos(F.tilt),s=Math.sin(F.tilt); [dy,dz]=[dy*c-dz*s,dz*c+dy*s];
          o[i+1]=-.0185+dy+F.eh; o[i+2]=sz*(.043+dz+F.es);
        }
        else if(k==='brow'||(k==='knit'&&!F.f)){ o[i+1]=y+F.bl*Math.max(0,1-(az-.014)/.06)+F.bh+F.ba*(az-.04); o[i+2]=sz*(az+F.es*.8); }   // 眉（と男の人の眉間のしわ）：高さ・目がしら側・角度
        else if(k==='knit')o[i]-=.02;                                                         // 眉間のしわ：女の人は顔の中へしまう
        else vgJaw(o,i,F);                                                                    // 鼻と口：口のはば・あご
      }
      return new THREE.Float32BufferAttribute(o,3);
    };
    geo.setAttribute('position',fem(base.attributes.position.array));
    if(base.attributes.closed)geo.setAttribute('closed',fem(base.attributes.closed.array));
  }
  const sk=new THREE.Color(skin), ir=new THREE.Color(CAST_PORTRAITS[ci][0]), br=new THREE.Color(CHAR_MODEL.m['c'+ci].h.c.BR||'#121215');
  const kS=[sk.r/VG_SKIN0.r,sk.g/VG_SKIN0.g,sk.b/VG_SKIN0.b], kI=[ir.r/VG_IRIS0.r,ir.g/VG_IRIS0.g,ir.b/VG_IRIS0.b];
  for(let i=0;i<src.length;i+=3){
    let c=[src[i]/255,src[i+1]/255,src[i+2]/255];
    const mx=Math.max(...c),mn=Math.min(...c),sat=mx>0?(mx-mn)/mx:0;
    if(name==='Face'&&P[i+1]>-.05&&c[0]<.969){   // 眉間・目のまわりの影（朱01の前髪の影）を消す。赤みは残す（赤の暗さで割る）
      const k=Math.min(1,(P[i+1]+.05)/.015), s=Math.max(.62,c[0]/.969);
      c=c.map(v=>v*((1-k)+k/s));
    }
    if(name==='Face'&&P[i+1]>-.004){   // 額とこめかみ：朱01の前髪の影が色にぬりこんであるので、明るい肌に（ほかの人の前髪と合わない）
      const k=Math.min(1,(P[i+1]+.004)/.014);
      c=c.map((v,j)=>((1-k)*v+k*Math.max(v,[.996,.93,.8][j]))*kS[j]);
    }
    else if(name==='Face'||name==='Ears')c=c.map((v,j)=>v*kS[j]);
    else if(name==='Eyes'&&sat>.3&&c[2]>c[0]+.02)c=c.map((v,j)=>v*kI[j]);                 // 黒目（青い所）だけ
    else if(name==='Expression'&&mx<.3&&P[i+1]>-.004&&P[i]<.118)c=[br.r*(.6+mx*1.6),br.g*(.6+mx*1.6),br.b*(.6+mx*1.6)];   // 眉（目より上の暗い線）は眉の色に
    for(let j=0;j<3;j++)out[i+j]=Math.max(0,Math.min(255,Math.round(c[j]*255)));
  }
  geo.setAttribute('color',new THREE.Uint8BufferAttribute(out,3,true));
  geo.shared=true;
  return cache[key]=geo;
}
function vanguardHead(group,parts,mats,opt){
  if(!V3.vanguardMeshes){
    const data=V3.vanguardMeshes={};
    for(const [name,d] of Object.entries(VANGUARD_SCULPT)){
      const geo=new THREE.BufferGeometry();
      const attr=(s,k)=>geo.setAttribute(s,new THREE.Float32BufferAttribute(Float32Array.from(new Int16Array(castRaw(k).buffer),v=>v/40000),3));
      attr('position',d.p);
      if(d.shut)attr('closed',d.shut);
      geo.setAttribute('normal',new THREE.Float32BufferAttribute(Float32Array.from(new Int8Array(castRaw(d.n).buffer),v=>v/127),3));
      geo.setAttribute('color',new THREE.Uint8BufferAttribute(castRaw(d.c),3,true));
      geo.setIndex(new THREE.Uint16BufferAttribute(new Uint16Array(castRaw(d.i).buffer),1));
      if(!d.shut){
        const k=name==='Hair'?.58:.79;
        geo.setAttribute('inkk',new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(k),1));
        inkNormals(geo);
      }
      geo.shared=true;data[name]=geo;
    }
  }
  const blink=parts.eyelids={value:0};
  const ci=opt?opt.ci:0;
  for(const [name,base] of Object.entries(V3.vanguardMeshes)){
    if(ci&&name==='Hair')continue;   // ほかの人は、その人の髪を 06-render.js がのせる
    if(ci&&name==='Ears'&&CAST[ci].sx==='f')continue;   // 女の人は髪で耳がかくれる（出すと髪をつきぬける）
    const geo=ci?vanguardTint(name,base,ci,opt.skin):base;
    const detail=!!geo.attributes.closed,hair=name==='Hair';
    const mat=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:detail?THREE.DoubleSide:THREE.FrontSide});
    mats.push(mat);
    mat.customProgramCacheKey=()=> 'Vanguard01-'+name;
    mat.onBeforeCompile=sh=>{
      sh.uniforms.eyeClose=blink;
      sh.uniforms.vgPower=castRig.power;
      const vars='varying vec3 vgNorm; varying vec3 vgPoint;\n'+(hair?'varying vec3 vgT; varying vec3 vgView;\n':'');
      // 髪：毛の流れ（つむじから面に沿って外へ下へ）と、見る向き（06l-surface.js の髪と同じ考え）
      const hairV=hair?'vec3 hd=position-vec3(-.022,.128,0.);vec3 hn=normalize(normal);vgT=normalize(normalMatrix*(hd-hn*dot(hd,hn)+vec3(0.,-.0004,0.)));vgView=-(modelViewMatrix*vec4(position,1.)).xyz;':'';
      sh.vertexShader=vars+(detail?'attribute vec3 closed; uniform float eyeClose;\n':'')+sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n'+(detail?'transformed=mix(position,closed,eyeClose);':'')+'vgPoint=position;vgNorm=normalMatrix*normal;'+hairV);
      // 2026-12-21「髪の品質を上げて実際に生えているみたいに」：つむじから放射する毛すじ・根もとの暗さ・毛に直角に出て1本ずつ途切れるつや
      const toon=hair?`
        vec3 hd=vgPoint-vec3(-.022,.128,0.);
        float len=length(hd);
        float az=atan(hd.z,hd.x)+.018*sin(len*41.);
        float hfa=fract(sin(floor(az*57.)*91.7)*4375.85), hfb=fract(sin((floor(az*57.)+1.)*91.7)*4375.85);
        float hfc=fract(sin(floor(az*171.+5.)*47.3)*2917.1), hfd=fract(sin((floor(az*171.+5.)+1.)*47.3)*2917.1);
        float lock=mix(hfa,hfb,smoothstep(0.,1.,fract(az*57.)));
        float fine=mix(hfc,hfd,smoothstep(0.,1.,fract(az*171.+5.)));
        fine=mix(.5,fine,1.-smoothstep(.55,1.3,fwidth(az*171.)));lock=mix(.5,lock,1.-smoothstep(.45,1.1,fwidth(az*57.)));   // 小さく見えるときは細い毛から消す（ざらつき・ちらつき止め）
        float st=.58*lock+.42*fine;
        float nearCrown=smoothstep(.012,.06,len);
        float catchLight=smoothstep(.46,.72,key);
        float edge=1.-smoothstep(.03,.24,N.z);
        pigment*=.73+.17*smoothstep(-.1,.04,key)+.14*catchLight;
        pigment*=mix(.84,1.,smoothstep(.02,.11,len))*mix(1.,.87+.22*st+.06*fine,nearCrown);
        vec3 Lk=normalize(vec3(-.47,.76,.62)), Hh=normalize(Lk+normalize(vgView));
        vec3 T1=normalize(vgT+N*((st-.5)*.42+.06)), T2=normalize(vgT+N*((st-.5)*.36-.2));
        float s1=sqrt(max(0.,1.-pow(dot(T1,Hh),2.))), s2=sqrt(max(0.,1.-pow(dot(T2,Hh),2.)));
        float lit=smoothstep(-.2,.5,key);
        pigment+=(vec3(.2,.2,.22)*smoothstep(.9,.98,s1)*(.35+.9*fine)+pigment*.5*smoothstep(.86,.97,s2)*(.25+.6*lock))*nearCrown*lit;
        pigment+=vec3(.09,.12,.16)*edge*max(0.,N.y);
      `:detail?'':`
        float plane=smoothstep(-.13,.28,key);
        float edge=1.-smoothstep(.09,.38,N.z);
        float center=1.-smoothstep(.009,.034,abs(vgPoint.z));
        float shade=(1.-plane)*(.54-.39*center);
        pigment=mix(pigment,pigment*vec3(.94,.795,.786),shade);
        pigment+=vec3(.017,.025,.044)*edge;
      `;
      sh.fragmentShader=vars+'uniform float vgPower;\n'+sh.fragmentShader.replace('#include <tonemapping_fragment>',`
        vec3 N=normalize(vgNorm);
        float key=dot(N,normalize(vec3(-.47,.76,.62)));
        vec3 pigment=gl_FragColor.rgb;
        `+toon+`
        gl_FragColor.rgb=pigment*clamp(.32+.68*vgPower,.28,1.07);
      `);
    };
    const mesh=new THREE.Mesh(geo,mat);mesh.name='Vanguard.'+name;
    if(!detail){mesh.castShadow=true;mesh.add(new THREE.Mesh(geo,V3.ink2));}
    group.add(mesh);
  }
}
