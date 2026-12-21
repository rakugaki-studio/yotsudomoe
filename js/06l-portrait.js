'use strict';
// Iris colour, lower iris light, eye spacing, aperture, tilt, eyebrow pitch, smile, pupil size.
const CAST_PORTRAITS=[
 ['#395678','#81bbe6',97,.76,.078,15,0,.96],
 ['#385e5b','#91c4a5',96,.68,.063,19,-6,.88],
 ['#8c452b','#ffbd77',97,1.052,.023,4,11,1.09],
 ['#525675','#9abeee',98,.72,.136,18,-2,.91],
 ['#67492b','#e6af66',101,.80,.096,14,2,.95],
 ['#475668','#a9bfd9',103,.64,.168,23,-5,.86],
 ['#664431','#e4a96a',101,.80,.11,13,1,.97],
 ['#365173','#89c6f4',98,.96,.148,16,0,1.01],
 ['#464457','#b2a3c1',100,.94,.16,17,-1,.95],
 ['#785349','#ffba7b',100,.97,.09,11,3,.98],
 ['#714831','#ffc179',100,1.07,.034,3,8,1.08],
 ['#865630','#eebf72',99,.83,.065,7,9,1.02],
 ['#533f45','#e5a284',97,.89,.098,11,-3,.94],
 ['#455d69','#a3d8ec',100,.78,.136,16,2,.93],
 ['#614536','#f5ae63',101,.85,.067,9,7,1.01],
 ['#904b35','#ffbf78',100,1.04,.041,8,9,1.05]
];
function facePaint(ci){
  const cache=V3.portraits||(V3.portraits=[]);
  if(cache[ci])return cache[ci];
  let [iris,shine,space,open,tilt,brow,smile,pupil]=CAST_PORTRAITS[ci];
  const f=CAST[ci].sx==='f',heavy=!!CAST[ci].brow, size=IN.touch?512:1024;
  // 2026-12-21 ユーザー「朱1・2・4以外の目が釣り目すぎ・大きさと配置が不自然」：
  //  朱01（専用の頭）・朱02・朱04 はそのまま。ほかは目じりを下げ（形の傾きを回して戻す・上へのゆがみをなくす）、たてを低く、少し内へ。
  const calm=ci!==0&&ci!==1&&ci!==3;
  let turn=0,wide=1,drop=0;
  if(calm){
    turn=f?.13:heavy?.13:.18;           // 目の形そのものの釣り上がり（約8〜10°）を戻す。戻しすぎるとたれ目
    tilt=0;
    // 同じ日「目をもう少し大きく・配置を朱1みたいに」：朱01（専用の頭）の目にそろえる＝横長でひと回り大きく、左右の間を広く、少し下
    open*=f?.94:.97; wide=f?1.03:1.04;
    pupil*=f?.96:.98;                   // 黒目は目の大きさに合わせる（上下が切れて眠そうに見えないように）
    space+=f?7:6; drop=3;
  }
  const tex=canvasTex(size,size,c=>{
    c.scale(size/512,size/512);c.translate(256,256);
    const ink=f?'#311d26':heavy?'#39221d':'#1a1a25';
    const path=(str,color,w=0)=>{
      const p=new Path2D(str);
      if(w){c.lineWidth=w;c.strokeStyle=color;c.stroke(p)}
      else{c.fillStyle=color;c.fill(p)}
      return p
    };
    function spot(x,y,w,h,color){
      c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fill()
    }
    function ramp(y,end,...colors){
      const g=c.createLinearGradient(0,y,0,end);
      colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g
    }
    function blush(x,y,rx,ry,col){
      c.save();c.translate(x,y);c.scale(rx,ry);
      const g=c.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,col);g.addColorStop(1,'#de766000');
      spot(0,0,1,1,g);c.restore()
    }
    c.lineJoin=c.lineCap='round';
    for(const s of [-1,1]){
      c.save();c.scale(s,1);
      blush(135,57,78,36,f?'#ed785f28':'#cd6e5620');
      blush(105,-29,88,49,'#a9534934');
      c.translate(space,4+drop);
      c.transform(1,-tilt,0,1,0,0);
      if(turn)c.rotate(turn);   // +は外側（目じり）が下がる
      const ew=(heavy?.92:f?.963:.995)*wide;
      c.save();c.scale(ew,open);
      const shape=f?'M-61 15 C-54 -20 -29 -48 7 -48 Q42 -49 61 -17 Q59 17 35 33 Q-4 46 -44 32 Z':
        heavy?'M-60 12 Q-30 -31 51 -35 L63 -32 Q58 8 37 29 Q-6 40 -44 28 Z':
        'M-62 14 Q-34 -35 24 -38 L61 -32 Q58 8 36 29 Q4 42 -44 29 Z';
      c.save();
      c.clip(path(shape,ramp(-41,37,'#9a8892','#cac1ca','#fffefe','#fffbf1','#fff')));
      c.translate(-5,-3);c.transform(1,tilt/open,0,1,0,0);
      if(turn){c.scale(1/ew,1/open);c.rotate(-turn);c.scale(ew,open);}   // 黒目はまっすぐ立てたまま
      c.scale(pupil,(f?1.02:1.07)*pupil);
      const rw=f?39:32;
      spot(0,-3,rw,45,'#291c2a');
      spot(0,-5,rw-4,44,ramp(-44,39,'#100f1a','#211b2a',iris,iris,shine));
      spot(0,-2,rw*.42,28,'#1a1320');
      spot(0,-7,rw*.36,19,'#100e19');
      // Light catches a narrow crescent and the lower iris fibres.
      c.save();c.strokeStyle=shine;c.globalAlpha=.61;
      for(let j=0;j<17;j++){
        const a=.39+j*.146;
        c.lineWidth=.85+(j%3)*.28;
        c.beginPath();c.moveTo(Math.cos(a)*rw*.54,Math.sin(a)*(24+j%5));
        c.lineTo(Math.cos(a)*rw*.78,Math.sin(a)*34);c.stroke();
      }
      c.restore();
      path('M-24 17 Q-8 38 22 19 Q6 43 -24 17',shine);
      c.fillStyle=ramp(-34,4,'#1c1426dd','#17101e00');c.fillRect(-60,-52,120,59);
      const x=-s*rw*.5;
      spot(x,-17,f?9:6.4,f?10:7,'#fffdfa');spot(x+s*10,-23,3,3,'#fff');
      spot(-x*1.16,16,f?4.6:3,3.4,'#fff6db');
      spot(-x*1.67,8,2.1,1.8,'#fff');
      c.restore();
      if(f){
        path('M-62 17 C-53 -18 -30 -54 6 -55 Q41 -57 60 -34 L71 -39 L65 -27 L79 -29 L63 -9 Q41 -48 7 -43 C-26 -41 -44 -22 -62 17Z',ink);
        path('M27 -49 Q47 -49 55 -63 L51 -48 L68 -55 L54 -35Z',ink);
        path('M60 -14 Q61 12 36 33 L48 18 L47 24 Q58 8 60 -14','#583032');
        path('M-55 -17 Q-39 -54 4 -64 Q-37 -58 -55 -17','#a76358');
        path('M-29 35 Q-1 45 34 34','#9e544ca1',1.6);
        path('M39 30 L49 34 L43 25Z',ink);
      }else{
        path(heavy?'M-61 12 Q-38 -39 66 -42 L60 -30 Q-11 -30 -61 12':'M-64 17 Q-38 -45 24 -45 L71 -37 L59 -26 Q-20 -48 -64 17',ink);
        path('M60 -28 L59 -9 L46 20 L55 -13Z',ink);
        path('M-48 25 Q-19 43 35 30 Q-6 43 -48 25','#8a5145');
        path('M-50 -10 Q-25 -56 31 -54 Q-21 -55 -50 -10','#844639c2');
        if(heavy)path('M18 44 L42 36 L57 19 L44 40Z','#935946a6');
      }
      c.restore();
      c.translate(0,-open*44-(heavy?23:19));
      c.transform(1,-brow/116,0,1,0,0);
      path(heavy?'M-67 6 L-55 -8 L22 -16 L48 -15 L72 -6 L29 -4 L-51 11Z':
        f?'M-62 4 Q-27 -15 10 -12 Q40 -12 69 2 Q20 -10 3 -5 Q-37 -4 -62 4':
        'M-64 7 L-54 -3 Q4 -15 38 -10 L70 -2 Q30 -5 3 -1 L-55 10Z',heavy?'#462925':[2,6,11,15].includes(ci)?'#694032':'#302632');
      c.restore();
    }
    // Nose planes and philtrum. Preserve skin around the bridge.
    c.save();c.translate(0,8);c.scale(heavy?1.09:f?.64:.79,f?.94:1);
    path('M0 54 L-10 81 L8 90 L3 79 Z','#bc5a493e');
    path('M-2 65 L-7 80 L-1 84 L-4 79Z','#a14c40b5');
    path('M-6 76 L-2 70 L1 77 Z','#fff7dd');
    path('M4 84 L13 81 L9 85 Z','#a15748ad');
    if(heavy)path('M-17 81 L-12 85 L-7 85','#864d3ec2',2.2);
    c.restore();
    c.translate(0,f?152:161);c.scale(heavy?1.29:f?.94:1.09,1);
    const y=-smile;
    blush(0,4,46,10,'#ca64573a');
    path('M-50 '+y+' Q-24 2 -6 -1 L7 -1 Q31 1 49 '+(y-1)+' Q20 5 0 3 Q-27 5 -50 '+y,heavy?'#69342a':f?'#994945':'#7c413b');
    path('M-43 '+(y+1)+' Q-34 '+(y*.42)+' -15 1 M10 1 Q35 '+(y*.42)+' 43 '+y,heavy?'#632e27':'#793638',1.55);
    path('M-16 12 Q0 17 16 11 Q2 21 -16 12','#b656437a');
    path('M-11 9 Q-6 11 3 9','#fff3dfbd',2.1);
  });
  tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping;
  return cache[ci]=tex;
}
