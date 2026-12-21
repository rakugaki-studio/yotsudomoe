'use strict';
// 朱隊01の専用頭部。Blenderからの座標は1単位=0.025 mm、頂点色は表示色。
function vanguardHead(group,parts,mats){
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
  for(const [name,geo] of Object.entries(V3.vanguardMeshes)){
    const detail=!!geo.attributes.closed,hair=name==='Hair';
    const mat=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:detail?THREE.DoubleSide:THREE.FrontSide});
    mats.push(mat);
    mat.customProgramCacheKey=()=> 'Vanguard01-'+name;
    mat.onBeforeCompile=sh=>{
      sh.uniforms.eyeClose=blink;
      sh.uniforms.vgPower=castRig.power;
      const vars='varying vec3 vgNorm; varying vec3 vgPoint;\n';
      sh.vertexShader=vars+(detail?'attribute vec3 closed; uniform float eyeClose;\n':'')+sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n'+(detail?'transformed=mix(position,closed,eyeClose);':'')+'vgPoint=position;vgNorm=normalMatrix*normal;');
      const toon=hair?`
        float az=atan(vgPoint.z,vgPoint.x);
        float t=vgPoint.y-.066-.013*sin(2.1*az+.6)-.0045*sin(17.*az);
        float catchLight=smoothstep(.46,.72,key);
        float spec=(1.-smoothstep(.003,.009,abs(t)))*catchLight;
        float edge=1.-smoothstep(.03,.24,N.z);
        pigment*=.73+.17*smoothstep(-.1,.04,key)+.14*catchLight;
        pigment+=vec3(.069,.081,.103)*spec+vec3(.09,.12,.16)*edge*max(0.,N.y);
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
