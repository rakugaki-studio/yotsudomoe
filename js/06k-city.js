'use strict';
// 外壁を、窓の開口と奥に引いたサッシ、四周の見込みで組む。
// 材質の順番とUVの基準を従来の壁に合わせ、棟ごとに1メッシュにする。
function cityShell(b,h){
  const geo=new THREE.BufferGeometry(),p=[],uv=[],idx=[],w=b.w,d=b.h;
  const corners=[ [1,0],[-1,0],[0,1],[0,-1] ];
  const face=(nx,nz,mat)=>{
    const len=nx?d:w,half=(nx?w:d)/2,first=idx.length;
    const house=b.kind==='house',balc=!house&&((w>=d)===!!nz);
    const at=(s,t,r)=>{
      const u=s-len*.5;
      p.push(nx*(half+r)+nz*u,t-h/2,nz*(half+r)-nx*u);
      uv.push(s/16,t/12.8);
    };
    const quad=(a,y,c,v,z=0)=>{
      const k=p.length/3;
      at(a,y,z);at(c,y,z);at(c,v,z);at(a,v,z);
      idx.push(k,k+1,k+2,k,k+2,k+3);
    };
    function recess(x0,y0,x1,y1,depth){
      quad(x0,y0,x1,y1,-depth);
      let coords=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
      for(let j=0;j<4;j++){
        const [a,y]=coords[j],[c,v]=coords[(j+1)%4],k=p.length/3;
        at(a,y,0);at(c,v,0);at(c,v,-depth);at(a,y,-depth);
        idx.push(k,k+1,k+2,k,k+2,k+3);
      }
    }
    const shop=b._showcase && b._showcase.nx===nx && b._showcase.nz===nz;
    for(let f=0;f<b.fl;f++){
      if(shop&&f===0)continue;
      const base=f*3.2;
      for(let s=0;s<len;s+=4){
        const col=(s/4)%4,row=3-f%4;
        const rnd=q=>hashf(row*9.1+col*3.7+q*17.3+(house?50:balc?0:20));
        let panel;
        if(balc)panel=[16,22,82,96];
        else if(!house)panel=rnd(7)<.3?[38,22,52,72]:[38,34,52,46];
        else {
          const k=rnd(10);
          if(f===0)panel=k<.4?[18,38,64,82]:k<.62?[40,40,36,80]:[30,46,52,40];
          else if(k<.3&&f===1)panel=[22,34,60,70];else if(k<.8)panel=[34,36,50,46];
        }
        if(!panel||IN.touch||V3.quality==='fast'){quad(s,base,s+4,base+3.2);continue;}
        const [x,y,a,t]=panel,x0=s+x/32,x1=s+(x+a)/32,y0=base+(128-y-t)/40,y1=base+(128-y)/40;
        quad(s,base,x0,base+3.2);quad(x1,base,s+4,base+3.2);
        quad(x0,base,x1,y0);quad(x0,y1,x1,base+3.2);
        recess(x0,y0,x1,y1,balc?.21:.16);
      }
    }
    geo.addGroup(first,idx.length-first,mat);
  };
  corners.forEach(([nx,nz],k)=>face(nx,nz,[0,1,4,5][k]));
  for(const s of [1,-1]){
    const k=p.length/3;
    p.push(-w/2,s*h/2,s*d/2,w/2,s*h/2,s*d/2,w/2,s*h/2,-s*d/2,-w/2,s*h/2,-s*d/2);
    uv.push(0,0,w/16,0,w/16,d/12.8,0,d/12.8);
    geo.addGroup(idx.length,6,s>0?2:3);idx.push(k,k+1,k+2,k,k+2,k+3);
  }
  geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
  return geo;
}
function cityDetails(b,h,parent){
  const L=b._street||(b._street=[]),m=M4(b.x+b.w*.5,0,b.y+b.h*.5);
  const w=b.w,d=b.h,house=b.kind==='house',shade=house?'#414d59':'#556673';
  if(!IN.touch && V3.quality!=='fast'){
    for(const s of [-1,1]){
      const x=s*(w/2-.3),z=s*(d/2+.091);
      stPart(L,m,new THREE.CylinderGeometry(.061,.063,h,7),x,h/2,z,shade);
      for(let f=0;f<b.fl;f++)stBox(L,m,.165,.063,.166,x,1.1+3.2*f,z,'#283443');
      if(house){
        if(w>=d)stBox(L,m,w+.82,.15,.23,0,h,s*(d/2+.31),shade);
        else stBox(L,m,.23,.15,d+.82,s*(w/2+.31),h,0,shade);
      }
    }
    if(house){
      const ry=w>=d?0:Math.PI/2;
      stBox(L,m,Math.max(w,d)+.85,.145,.26,0,h+Math.min(3.2,(Math.min(w,d)+.6)*.32),0,shade,ry);
    }else{
      stBox(L,m,w+.25,.16,d+.25,0,h+.91,0,shade);
    }
  }
  if(b._showcase){
    const {nx,nz,id}=b._showcase;
    arcadeShop(parent,b.x+w/2,0,b.y+d/2,w,d,3.2,id,b,true);
  }
}

