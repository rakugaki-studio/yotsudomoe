'use strict';
// 背景は横長の3段、役割は4列×2段のスプライト。CSSで必要な部分だけ表示する。
function roleArt(i) {
  return '<i aria-hidden="true" class="portrait" style="--col:'+i%4+';--row:'+Math.floor(i/4)+'"></i>';
}
function stageArt(stage,duel=false) {
  const stages = stage === 'rand' ? (duel ? ['town','mall'] : ['town','mall','river']) : [stage];
  return '<span class="panorama" aria-hidden="true">'+stages.map(s=>'<i class="'+s+'"></i>').join('')+'</span>';
}
function gearTint(id) {
  return ({'近接':'#91eaff','射撃':'#65ffba','銃':'#ffb961','狙撃':'#c4b0ff','防御':'#5df5eb','補助':'#a0c7ff'})[GEARS[id]?.cat] || '#90bdd3';
}

// どの大きさでも同じ輪郭で見える、透過ベクターの装備図。
const gearImages = new Map();
function gearIcon(id) {
  if (gearImages.has(id)) return gearImages.get(id);
  const a = gearTint(id), steel='url(#steel)', light='url(#light)', dark='#243b54', deep='#0c1b2f', white='#effaff';
  const p=(d,f=steel,s='none',w=1)=>'<path d="'+d+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';
  const line=(d,s=a,w=2)=>p(d,'none',s===steel?'#a5c5dc':s,w);
  const ring=(x,y,r,s=a,w=2,f='none')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';
  const group=(t,v)=>'<g transform="'+t+'">'+v+'</g>';
  const times=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const radial=(n,d,s=a,w=2)=>times(n,i=>group('rotate('+i*360/n+' 80 48)',line(d,s,w)));
  const cube=(x,y,r)=>group('translate('+x+' '+y+') scale('+r+')',p('M0 -18 17 -9 17 10 0 19 -17 10 -17 -9Z',dark,a,2)+p('M0 -18 17 -9 0 0 -17 -9Z',white)+p('M0 0 17 -9 17 10 0 19Z',a)+line('M-14 -6 0 1V18',a));
  const shank = p('M9 42H44V52H9Z',dark,white)+times(4,i=>line('M'+(14+i*6)+' 43l4 8',a,2))+p('M36 35H41L46 59H41Z',light);
  const sword = shank+p('M41 42L129 40 155 36 140 47 124 50 44 52Z',light)+line('M46 49L128 46 145 41',white,3);
  function gun() {
    const scoped=['chou','juu2','soku'].includes(id), heavy=id==='juu2', auto=id==='kikan', launcher=id==='tekidan', shot=id==='sandan';
    if(id==='kenjuu') return group('rotate(-15 80 48)', p('M35 28H131L135 34V46H86L80 54H62L53 79H30L40 45H30Z',steel,white)+p('M37 39H130V46H76L66 49H58L49 74H36L44 43Z',dark)+p('M45 31H95L88 36H43Z',white)+line('M100 32H126M45 51L39 70',a,4)+line('M59 57H78L85 46',white,3)+line('M36 26H43M117 26H122',a,4));
    const length=scoped?88:112;
    let v=p('M5 37H33L42 41H55V51H29L10 62H5Z',dark,white,1.6)+p('M7 38H32L40 42H8Z',steel)+
      p('M41 45H59L51 71H37L43 54H36Z',steel,deep)+p('M41 67L46 52H51L47 67Z',dark)+
      line('M51 58H65L68 47',white,2)+p('M65 49H81L87 70 73 74Z',dark,white,1.6)+line('M74 67L83 65',a,3);
    v+=p('M34 32H'+length+'V49H84L79 54H39Z',steel,deep,1.3)+p('M40 43H'+length+'V51H40Z',dark)+line('M39 33H'+length,white,2.4)+line('M42 39H60',a,3);
    v+=times(5,i=>line('M'+(length-27+i*5)+' 37l-2 5',deep,2.6));
    v+=line('M'+length+' 39H150',steel,heavy?9:5)+line('M143 39H155',white,heavy?13:8);
    if (scoped) v+=p('M42 16H56L61 20H78L86 15H98V29H86L78 25H61L57 29H42Z',steel,deep)+line('M59 32V25M77 25V32',dark,5)+line('M95 15V28',a,4)+line('M71 20V15',white,7);
    if (heavy || auto) v+=p('M29 26H107L119 33V52L107 60H62L50 55H29Z',dark,white,2)+p('M32 29H105L113 35H40Z',steel)+line('M51 41H92',a,4)+times(5,i=>line('M'+(81+i*6)+' 48v8',steel,3));
    if (auto) v+=times(3,i=>line('M118 '+(31+i*9)+'h34',white,4))+line('M139 28v26',dark,5);
    if (shot) v+=line('M78 51H140',steel,6)+line('M84 52H114',dark,11)+line('M85 52H108',a,3);
    if (launcher) v+=ring(83,53,21,white,2,dark)+ring(83,53,14,a,4)+line('M93 31H146',steel,18)+line('M112 31H143',dark,5);
    if(id==='soku') v+=line('M89 44H136',a,3);
    return group('rotate(-14 80 48)',v);
  }
  const mark = ring(80,48,29)+ring(80,48,17,white,2)+radial(4,'M80 9V26',white,3);
  const hood=p('M51 35L64 14 80 9 96 14 109 35 122 78 88 87 80 79 71 87 38 78Z',dark,a,2)+p('M58 36L80 18 102 36 94 49 66 49Z',deep)+p('M51 35L63 48 54 74 40 76ZM109 35L97 48 106 74 120 76Z',steel)+line('M43 75L72 82 80 70 88 82 117 75',a,3);
  const face = p('M67 30L75 13 89 13 96 30 89 46H73Z',steel)+p('M70 48H92L108 64 111 83H50L53 64Z',dark,white,2);
  const figures={
    tachi:()=>group('rotate(-28 80 48)',sword),
    nobiba:()=>group('translate(3 45) scale(.48) rotate(-30 80 48)',sword)+times(3,i=>p('M'+(28+i*26)+' 8q54 27 44 73q-3 -44 -44 -73Z',i===2?white:a)),
    hari:()=>p('M18 76L49 53 74 21 138 10 100 42 86 45 53 73 33 73Z',light,white,1.5)+p('M35 70L78 29 126 15 89 30Z',dark)+line('M28 70L14 82',steel,9),
    kaeba:()=>times(3,i=>group('translate('+(44+i*36)+' 87) rotate(-90) scale(.52) translate(0 -47)',i===0?sword:shank+line('M41 47H128',steel,7)+(i===1?p('M108 32L157 47 108 62 118 47Z',light):p('M114 47L132 20Q164 42 90 86Q130 43 114 47Z',light)))),
    tateken:()=>p('M41 24L80 8 119 24 113 63 80 87 47 63Z',steel,white,2)+p('M49 29L80 15 111 29 105 60 80 79 55 60Z',dark)+p('M80 15V79L105 60 111 29Z','#3983a2')+line('M80 22V71M63 40H97',white,4),
    choku:()=>times(3,i=>line('M51 '+(32+i*16)+'h'+(i===1?93:73),a,3))+times(4,i=>cube(27+i%2*25,36+Math.floor(i/2)*24,.6)),
    sakuretsu:()=>cube(32,48,1)+line('M50 48H83',a,4)+group('translate(27 0)',radial(12,'M80 12V30',a,3)+p('M80 20L86 41 108 48 86 55 80 76 74 55 52 48 74 41Z',white)),
    kyoku:()=>cube(30,48,.92)+line('M46 43Q85 -12 127 43M46 53Q85 108 127 53',a,4)+p('M116 37L141 48 116 59Z',white),
    tsuibi:()=>times(3,i=>line('M29 '+(25+i*22)+'C70 '+(12+i*37)+' 88 15 118 35',a,2.8)+cube(23,25+i*22,.5))+group('translate(66 10) scale(.73)',mark),
    shield:()=>p('M80 7L119 28V68L80 89 41 68V28Z','#144759',a,3)+times(6,i=>group('rotate('+i*60+' 80 48)',line('M80 7V26L99 37',a,2)))+p('M80 26L99 37V59L80 70 61 59V37Z',light),
    ryuheki:()=>times(3,i=>group('translate('+(28+35*i)+' '+(22-6*i)+')',p('M0 8L24 3V58L0 63Z',steel)+p('M24 3L32 7V61L24 58Z',dark)+line('M2 15L22 10',a,4))),
    gaitou:()=>hood+line('M70 36H90',a,3),
    toumei:()=>face+line('M28 43H127M52 56H141M32 69H90',a,4)+line('M42 81L118 10',white,5),
    tobiita:()=>p('M22 65L80 45 138 65 80 85Z',dark,a,3)+p('M38 65L80 50 122 65 80 77Z',light)+line('M80 58V12M61 31L80 12 99 31',white,6),
    ito:()=>times(3,i=>line(['M20 67L95 15 132 69 20 67','M41 18L66 82 116 36 41 18','M20 67L116 36 95 15 66 82'][i],i===1?white:a,2))+[[20,67],[95,15],[132,69],[41,18],[66,82],[116,36]].map(([x,y])=>ring(x,y,5,white,2,dark)).join(''),
    omori:()=>ring(80,23,12,white,6)+p('M54 30H106L124 79H36Z',steel,white,2)+p('M63 36H97L106 72H54Z',dark)+line('M80 40V64M68 53L80 65 92 53',a,4),
    shunii:()=>group('translate(25 0)',face)+times(3,i=>line('M'+(20+i*18)+' 27L'+(39+i*18)+' 48l-19 21',i===2?white:a,5)),
    hyoushiki:()=>mark+cube(80,48,.55),
    shikake:()=>p('M19 63L80 38 141 63 80 87Z',dark,a,3)+cube(80,39,1)+line('M41 65L80 78 120 65',white,3),
    radar:()=>mark+line('M80 48L117 17',a,4)+ring(61,57,4,white,2,white),
    hop:()=>times(3,i=>line('M52 '+(36+i*21)+'l28 -20 28 20',i===0?white:a,7)),
    bail:()=>face+line('M28 76V29L18 40M132 76V29L142 40',a,5)
  };
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 96" stroke-linejoin="round"><defs>'+
    '<linearGradient id="steel" x2="0" y2="1"><stop stop-color="white"/><stop offset=".48" stop-color="#c4daec"/><stop offset=".5" stop-color="#7797b2"/><stop offset="1" stop-color="#a4c7da"/></linearGradient>'+
    '<linearGradient id="light" x2=".8" y2="1"><stop stop-color="white"/><stop offset=".5" stop-color="'+a+'"/><stop offset="1" stop-color="white"/></linearGradient></defs>'+
    (figures[id] || gun)()+'</svg>';
  const src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  gearImages.set(id,src); return src;
}
