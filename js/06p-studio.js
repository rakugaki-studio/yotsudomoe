'use strict';
function openCastStudio(){
  document.title='よつどもえ｜隊員モデル';
  document.body.className='studio';
  document.body.querySelectorAll('body > :not(canvas)').forEach(el=>el.style.display='none');
  document.body.insertAdjacentHTML('beforeend',`<style>
  .studio #cv{display:block!important;touch-action:none;cursor:grab}
  .studio #cv:active{cursor:grabbing}
  .sheetUI{position:fixed;z-index:9999;inset:0;pointer-events:none;color:#212938;font:600 14px system-ui;display:flex;flex-direction:column;justify-content:space-between;padding:clamp(12px,3vw,44px);text-align:left;}
  .sheetUI nav{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
  .sheetUI button,.sheetUI a{pointer-events:auto;display:inline-block;appearance:none;font:inherit;color:#293749;background:#fff;border-radius:6px;padding:10px 15px;border:1px solid #c9d2d8;text-decoration:none;box-shadow:0 1px 3px #263f4b13}
  .sheetUI button:hover{border-color:#456}.sheetUI button.on{color:#fff;background:#212938}
  .sheetUI h2{font:800 clamp(21px,2.6vw,40px)/1.2 system-ui;margin:8px 0}
  .sheetUI small{color:#536477;font-size:12px;letter-spacing:.06em}
  .sheetUI footer{align-self:center;text-align:center}.sheetUI footer nav{justify-content:center;margin:8px 0}
  @media(min-width:781px){.sheetUI footer{align-self:flex-start;text-align:left}.sheetUI footer nav{display:grid;grid-template-columns:repeat(3,1fr)}}
  @media(max-width:780px){.sheetUI button,.sheetUI a{padding:7px 9px}.sheetUI h2{font-size:19px}.sheetUI small{font-size:10px}.sheetUI nav{gap:5px}}
  </style><main class="sheetUI"><header><nav id="squads"></nav><h2 id="castName"></h2><nav id="numbers"></nav></header>
  <footer><small>ドラッグで回転　／　ホイールで拡大</small>
  <nav id="poseBar"><button>全身</button><button>上半身</button><button>顔</button><button>背面</button><button>走る</button><a href="index.html">ゲームへ</a></nav>
  </footer></main>`);
  S=matchState({tod:'day',weather:'clear',size:4,teams:4},'town');
  M.water=new Uint8Array(N*N);
  S.teams=TEAMS.map((_,i)=>teamState(i));
  const sc=V3.scene,cam=new THREE.OrthographicCamera(-1,1,1,-1,.01,80);
  sc.background=new THREE.Color('#e2e9ec');
  V3.hemi.color.setHex(0xfafaff);V3.hemi.groundColor.setHex(0x9299af);V3.hemi.intensity=.89;
  V3.sun.color.setHex(0xfff6ed);V3.sun.position.set(3,5,3);V3.sun.intensity=.72;
  V3.sun.castShadow=false;V3.r.setPixelRatio(Math.min(2,devicePixelRatio*1.3));resize();
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(.82,.096),new THREE.MeshBasicMaterial({map:V3.softTex,transparent:true,opacity:.58,color:'#354256'}));
  shadow.rotation.y=Math.PI/2;shadow.position.set(-.4,.012,0);sc.add(shadow);
  const instances=[],bar=document.querySelector('#poseBar'),squads=document.querySelector('#squads'),nums=document.querySelector('#numbers');
  let ci=0,mode=0,rot=-.18,lift=0,zoom=1,drag=null,last=0;
  function buttons(root,names,fn){
    root.replaceChildren();
    names.forEach((s,j)=>{let el=document.createElement('button');el.textContent=s;el.onclick=()=>fn(j);root.append(el)});
  }
  const select=(el,n)=>Array.from(el.children).forEach((b,j)=>b.classList.toggle('on',n===j));
  function choose(i){
    ci=i;const t=i>>2;
    instances.forEach(v=>v.o.g.visible=false);
    if(!instances[i]){
      const u=new Unit(t,'model','attacker',[],[],100);u.castIndex=i;
      const o=makeUnit(u);sc.add(o.g);instances[i]={u,o};
    }
    S.units=[instances[i].u];S.viewTeam=t;
    select(squads,t);
    buttons(nums,CAST.slice(t*4,t*4+4).map(a=>String(a.no).padStart(2,'0')),j=>choose(t*4+j));
    select(nums,i%4);
    document.getElementById('castName').textContent=CAST[i].label;
  }
  buttons(squads,TEAMS.map(t=>t.nm),j=>choose(j*4));
  function pose(i){mode=i;rot=i===3?Math.PI:i===4?1.16:0;lift=0;zoom=1;select(bar,i);}
  Array.from(bar.querySelectorAll('button')).forEach((b,i)=>b.onclick=()=>pose(i));
  R.cv.onpointerdown=e=>{R.cv.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,rot,lift]};
  R.cv.onpointermove=e=>{if(drag){rot=drag[2]+(e.clientX-drag[0])*.011;lift=clamp(drag[3]+(e.clientY-drag[1])*.004,-.42,.42)}};
  R.cv.onlostpointercapture=()=>drag=null;
  R.cv.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.72,2.3)};
  choose(0);pose(0);
  function show(now){
    const dt=Math.min(.06,(now-last)/1000);last=now;S.t+=dt;
    const {u,o}=instances[ci],run=mode===4;
    u.vx=run?7:0;u.ang=0;syncUnit(u,o,true,dt);
    o.g.rotation.y=rot;
    if(!run)for(const k of ['r','l']){
      const sign=k==='r'?1:-1;
      o.bones[k+'armR'].rotation.set(-.14*sign,0,.025);
      o.bones[k+'armU'].rotation.z=-.076;
      o.bones[k+'armF'].rotation.z=.158;
    }
    if(!run&&typeof skinHalf==='function')skinHalf(o.bones);   // 補助の骨も今の腕に合わせる
    const cy=mode===1?1.389:mode===2?1.76*CAST[ci].b[1]:1.02;
    const h=(mode===1?1.35:mode===2?.54:run?2.75:2.47)*(R.W>780?1:Math.max(1.46,Math.min(2.1,R.H/R.W*.9)))/zoom;
    const w=h*R.W/R.H,offset=R.W>780?-.132*w:0;
    cam.left=offset-w/2;cam.right=offset+w/2;const dy=R.W>780?0:h*.05;cam.top=h/2+dy;cam.bottom=-h/2+dy;
    cam.position.set(5,cy+lift*5,0);cam.lookAt(0,cy,0);cam.updateProjectionMatrix();
    V3.r.render(sc,cam);requestAnimationFrame(show);
  }
  requestAnimationFrame(show);
}
