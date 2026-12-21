'use strict';
// 1つのスキンのまま素材境界を保つ。金属度・粗さ・表面の粒度・自己発光。
const FINISH = {
  cloth:[0,.87,1,0], leather:[.03,.59,.54,0], skin:[0,.74,.15,0],
  metal:[.83,.29,.13,0], shell:[.28,.43,.33,0], lens:[.36,.18,.02,.075],
  hair:[.025,.51,.21,0], light:[.08,.3,0,1.1], paint:[0,.78,0,0]
};
const CAST_SURFACE = {
  SK:'skin', SK2:'skin', HR:'hair', GLF:'metal', GOC:'metal', LENS:'lens',
  BUCK:'metal', PAD:'shell', KNEE:'shell', BT:'leather', BELT:'leather', GL:'leather',
  PACK:'leather', PACK2:'leather', GOG:'leather', HL:'light'
};
const castRig = { power:{value:1}, grain:{value:null} };
function fabricGrain(){
  if(castRig.grain.value)return;
  const data=new Uint8Array(128*128*4);
  let seed=2413;
  for(let i=0;i<128*128;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const x=i%128,y=i>>7;
    data[i*4]=seed>>>24; data[i*4+1]=(seed>>>16)&255;
    data[i*4+2]=128+((x+y)%4<2?46:-46)+((seed>>>9)&63)-32;data[i*4+3]=255;
  }
  const tex=new THREE.DataTexture(data,128,128,THREE.RGBAFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;castRig.grain.value=tex;
}
// 人物用の3灯を視点基準で評価。背景の太陽・室内灯はそのまま残し、停電には連動。
// 視点が回っても建物の影と反射は動かさない。
function castMaterial(kind, props={}, ci=0){
  fabricGrain();
  const perVertex=kind==='body'||kind==='head'||kind==='face';
  const surface=FINISH[perVertex?'cloth':kind];
  const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:surface[1],metalness:surface[0],...props});
  m.customProgramCacheKey=()=> 'cast-pbr-2-'+kind;
  if(kind==='skin')m.eyeBlink={value:0};
  m.onBeforeCompile=sh=>{
    if(kind==='skin'){
      sh.uniforms.portraitMap={value:facePaint(ci)};
      sh.uniforms.blink=m.eyeBlink;
    }
    sh.uniforms.rigPower=castRig.power;sh.uniforms.castGrain=castRig.grain;
    const common='varying vec3 restPoint; varying vec4 vFinish;\n';
    sh.vertexShader=common+(perVertex?'attribute vec4 finish;\n':'')+sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nrestPoint=position; vFinish='+(perVertex?'finish':'vec4('+surface.map(x=>x.toFixed(3)).join(',')+')')+';');
    sh.fragmentShader=common+(kind==='skin'?'uniform sampler2D portraitMap; uniform float blink;\n':'')+'uniform float rigPower; uniform sampler2D castGrain;\n'+sh.fragmentShader
      .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      // モデルの静止座標で布目を貼る。縮小時はミップマップで消す。
      vec2 clothUV = vec2(restPoint.z + restPoint.x*.83,restPoint.y + restPoint.x*.37);
      vec3 grains=texture2D(castGrain,clothUV*2.65).rgb-.5;
      float grainK=vFinish.z;
      roughnessFactor=clamp(vFinish.y+grainK*grains.r*.128,.14,1.);
      metalnessFactor=vFinish.x;
      normal=normalize(normal+vec3(grains.xy,grains.z)*grainK*.035);
      diffuseColor.rgb*=1.+grainK*(grains.z*.11 + grains.y*.048);
      diffuseColor.rgb=pow(max(diffuseColor.rgb,vec3(0.)),vec3(1.13));
      totalEmissiveRadiance+=diffuseColor.rgb*vFinish.w*rigPower;
      `)
      .replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      // 屋外光が背後からでも目元に弱い反射を残す。
      reflectedLight.directDiffuse*=.69;
      reflectedLight.indirectDiffuse*=.68;
      IncidentLight portrait;
      portrait.visible=true;
      portrait.direction=normalize(vec3(-.66,.72,.81));
      portrait.color=vec3(1.,.82,.65)*.58*rigPower;
      RE_Direct(portrait,geometry,material,reflectedLight);
      portrait.direction=normalize(vec3(.84,.12,.52));
      portrait.color=vec3(.53,.74,1.)*.32*rigPower;
      RE_Direct(portrait,geometry,material,reflectedLight);
      portrait.direction=normalize(vec3(.48,.64,-.74));
      portrait.color=vec3(.64,.84,1.)*.96*rigPower;
      RE_Direct(portrait,geometry,material,reflectedLight);
      float viewDot=clamp(dot(normal,geometry.viewDir),0.,1.);
      float rim=pow(1.-viewDot,3.)*smoothstep(-.42,.58,dot(normal,portrait.direction));
      totalEmissiveRadiance+=vec3(.17,.32,.52)*rim*rigPower;
      // 金具に空と地面の映りこみ、稜線に細い白の反射。
      vec3 refl=reflect(-geometry.viewDir,normal);
      vec3 sky=mix(vec3(.10,.105,.13),vec3(.52,.67,.87),smoothstep(-.14,.22,refl.y));
      sky+=.38*exp(-42.*abs(refl.y-.29));
      reflectedLight.indirectSpecular+=sky*diffuseColor.rgb*metalnessFactor*rigPower;
      ${kind==='skin'||kind==='face'?`
        reflectedLight.directDiffuse*=.67;
        reflectedLight.directSpecular*=.35;
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(.49,.399,.365)*rigPower;
      `:''}
      `);
    const finishColor=kind==='skin'?`
      // 線画だけを上から重ねる。まばたきは眉と頬を動かさず瞼の内側に限定。
      vec2 page=vec2(-restPoint.z,restPoint.y+.018)/.20;
      float lidZone=1.-smoothstep(.074,.087,abs(page.y));
      page.y=(page.y+.037*blink*lidZone)/max(.07,1.-.93*blink*lidZone);
      vec4 art=texture2D(portraitMap,page+vec2(.5));
      float cover=step(.038,restPoint.x)*step(abs(page.x),.499)*step(abs(page.y),.499);
      if(lidZone>.01 && blink>.01 && page.y>.096)cover=0.;
      if(lidZone>.01 && blink>.01 && page.y<-.124)cover=0.;
      float gloss=clamp(dot(normal,normalize(vec3(-.65,.75,.67))),0.,1.);
      float edge=1.-clamp(dot(geometry.viewDir,normal),0.,1.);
      vec3 peach=pow(diffuseColor.rgb,vec3(.70))*vec3(1.32,1.282,1.246);
      float shade=smoothstep(.018,.35,gloss);
      float centerPanel=1.-smoothstep(.011,.051,abs(restPoint.z));
      shade=mix(shade,.93,centerPanel*.82);
      float fringe=smoothstep(.002,.06,restPoint.y+.007*cos(82.*restPoint.z))*smoothstep(.07,.123,restPoint.x);
      shade*=1.-fringe*.92;
      float shadePower=clamp(.31+.68*rigPower,0.,1.);
      vec3 porcelain=peach*mix(vec3(.96,.907,.888),vec3(1.03,1.,.99),shade);
      porcelain+=vec3(.014,.033,.053)*pow(edge,3.);
      float sidePlane=smoothstep(.044,.069,restPoint.x+.29*restPoint.z);
      porcelain*=mix(vec3(.89,.79,.75),vec3(1.),sidePlane);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,porcelain*shadePower,.92);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,art.rgb*shadePower,art.a*cover);
`:kind==='head'?`
      // 毛束の法線に沿って細い帯が途切れる。縁は空の色、内側は髪色を残す。
      if (abs(vFinish.y-.51)<.005) {
        float az=atan(restPoint.z,restPoint.x);
        float h=restPoint.y-.062-.018*cos(2.*az+.9)-.004*sin(13.*az);
        float spread=.007+.004*sin(24.*az)+.002*cos(41.*az);
        float strand=smoothstep(-.33,.78,dot(normal,normalize(vec3(-.24,.64,.78))));
        float specBand=1.-smoothstep(spread*.6,spread+.005,abs(h));
        float glint=1.-smoothstep(.0004,.0029,abs(h-.012));
        float upper=smoothstep(-.115,.137,restPoint.y);
        vec3 localTint=pow(diffuseColor.rgb,vec3(.77))*vec3(.92,.92,1.06);
        float cell=.54+.26*smoothstep(.07,.135,strand)+.19*smoothstep(.67,.79,strand);
        vec3 tone=localTint*(.62+.43*upper)*cell;
        tone+=mix(vec3(.037,.019,.047),vec3(.09,.097,.14),upper)*strand;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,tone*(.34+.67*rigPower),.72);
        gl_FragColor.rgb+=vec3(1.,.93,.98)*strand*(.115*specBand+.072*glint)*rigPower;
      }
`:kind==='body'?`
      if(vFinish.y>.735&&vFinish.y<.75)gl_FragColor.rgb=mix(gl_FragColor.rgb,pow(diffuseColor.rgb,vec3(.67))*vec3(1.18,1.13,1.08)*(.39+.61*rigPower),.8);
      float paper=dot(normal,normalize(vec3(-.58,.73,.78)));
      float stepWidth=max(.041,fwidth(paper)*.6);
      float cel=.68+.30*smoothstep(.16-stepWidth,.16+stepWidth,paper)+.15*smoothstep(.72-stepWidth,.72+stepWidth,paper);
      if (vFinish.y>.55 && diffuseColor.r+diffuseColor.g+diffuseColor.b<.42){
        vec3 cloth=diffuseColor.rgb*vec3(1.22,1.18,1.14)*cel;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,cloth*(.25+.75*rigPower),.48);
      }
    `:'';
    if(finishColor)sh.fragmentShader=sh.fragmentShader.replace('#include <tonemapping_fragment>','#include <tonemapping_fragment>\n'+finishColor);
  };
  return m;
}
