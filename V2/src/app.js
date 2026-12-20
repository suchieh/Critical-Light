'use strict';

const icons={
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.4 9a2.65 2.65 0 1 1 4 2.3Q12 12 12 13.5M12 16.8h.01"/>',
  capture:'<path d="M5 6.5h2L9 4h6l2 2.5h2A2.5 2.5 0 0 1 21.5 9v8a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 17V9A2.5 2.5 0 0 1 5 6.5Z"/><circle cx="12" cy="12.6" r="4"/>',
  hide:'<path d="M2 12Q12-3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3.3"/>',
  full:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  exit:'<path d="M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4"/>',
  pause:'<path d="M8.6 6v12m6.8 0V6" stroke-width="3.6"/>',
  play:'<path d="M7 5v14l12-7Z" fill="currentColor"/>',
  auto:'<g transform="rotate(-33 12 12)"><ellipse cx="12" cy="12" rx="11" ry="5.3"/><circle fill="currentColor" cx="12" cy="12" r="1.8"/><circle fill="currentColor" cx="19" cy="8" r="1.45"/></g>',
  prev:'<path d="m14.5 6-6 6 6 6"/>',next:'<path d="m9.5 6 6 6-6 6"/>',
  views:'<path d="m6 15 6-6 6 6"/>',
  reset:'<path d="M4 10a8.5 8.5 0 1 1 .7 6M4 4v6h6"/>',
  options:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>'
};
const presets=[
  ['临界掠影',62,3.3,0,-6.4],
  ['高轨俯瞰',96,58,57,18],
  ['光环特写',36,9,115,-14],
  ['盘下回望',72,-17,202,12],
  ['深空远眺',143,24,303,-24]
];
const controls=[
  ['时间倍率','speed',.05,3,.05,1,'×'],
  ['多普勒效应','doppler',0,1,.01,.82],
  ['盘面光学厚度','density',0,2,.01,.76],
  ['湍流强度','turbulence',0,1.6,.01,1.16],
  ['色温倍率','heat',.6,1.5,.01,1.08,'×'],
  ['曝光','exposure',.1,1.6,.01,.52],
  ['辉光','bloom',0,1.5,.01,.64],
  ['星空亮度','starLight',0,3,.01,1],
  ['镜头倾斜','roll',-90,90,.1,-6.4,'°']
];
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const rad=Math.PI/180;
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[k]+'</svg>';

function start() {
  const canvas=$('space'), renderer=makeRenderer(canvas);
  const params={},camera={},target={},meter=Motion.meter();
  const initial=new URLSearchParams(location.hash.slice(1));
  let selected=0,manual=false,paused=false,tour=null,clockT=0;
  let lab=null;
  let quality=1,scale=1,dirty=true,notifyTimer,idleTimer;
  const qualityNames=['流畅','自适应','原生','超采样'];
  function announce(msg) {
    clearTimeout(notifyTimer);
    $('notice').textContent=msg; $('notice').hidden=false;
    notifyTimer=setTimeout(()=>$('notice').hidden=true,2100);
  }
  function fatal(msg){$('loading').textContent=msg; $('loading').hidden=false}
  canvas.addEventListener('webglcontextlost',ev=>{
    ev.preventDefault(); fatal('图形上下文丢失，等待浏览器恢复…');
  });
  canvas.addEventListener('webglcontextrestored',()=>location.reload());

  for(const key of Object.keys(icons)) {
    if($(key)) $(key).insertAdjacentHTML(key==='views'?'beforeend':'afterbegin',icon(key));
  }
  const popups={options:'panel',help:'guide',views:'presets'};
  function popup(id){
    for(const [button,panel] of Object.entries(popups)){
      const open=button===id && $(panel).hidden;
      $(panel).hidden=!open;
      $(button).setAttribute('aria-expanded',open);
    }
  }
  for(const key of Object.keys(popups)) $(key).onclick=()=>popup(key);
  for(const el of document.querySelectorAll('.close')) {
    el.innerHTML=icon('close'); el.onclick=()=>popup();
  }
  function hide(silent=false) {
    popup(); $('hud').hidden=!$('hud').hidden;
    if(!silent && $('hud').hidden) announce('按 H 或双击画面恢复界面');
    else $('notice').hidden=true;
    wake();
  }
  function wake(){
    clearTimeout(idleTimer);document.body.classList.remove('idle');
    if($('hud').hidden) idleTimer=setTimeout(()=>document.body.classList.add('idle'),2000);
  }
  window.addEventListener('pointermove',wake);
  $('hide').onclick=()=>hide();
  canvas.ondblclick=()=>hide();
  $('full').onclick=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {announce('当前环境无法进入全屏，请使用 F11')}
  };
  document.onfullscreenchange=()=>{
    const full=!!document.fullscreenElement;
    $('full').innerHTML=icon(full?'exit':'full');
    $('full').dataset.tip=(full?'退出全屏':'全屏')+'  F';
    $('full').setAttribute('aria-label',full?'退出全屏':'全屏');
  };
  $('capture').onclick=()=>{
    draw();
    canvas.toBlob(blob=>{
      if(!blob) return announce('图像导出失败');
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);link.download='临界光-'+Date.now()+'.png';
      link.click(); setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    },'image/png');
  };

  function setParam(key,value) {
    const slider=$(key);
    if(key==='roll' && tour)target.roll=value;
    slider.value=value;
    params[key]=Number(slider.value);
    slider.style.setProperty('--value',100*(params[key]-slider.min)/(slider.max-slider.min)+'%');
    $(key+'Value').value=params[key].toFixed(key==='roll'?1:2)+slider.dataset.unit;
    if(key==='roll' && !tour)target.roll=params.roll;
    dirty=true;
  }
  for(const [label,key,min,max,step,,unit=''] of controls){
    if(key==='speed'||key==='heat')
      $('sliders').insertAdjacentHTML('beforeend','<h3>'+(key==='speed'?'吸积盘':'光影与镜头')+'</h3>');
    $('sliders').insertAdjacentHTML('beforeend',
      '<label for="'+key+'">'+label+'<output id="'+key+'Value"></output></label>'+
      '<input type="range" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" data-unit="'+unit+'">');
    $(key).oninput=()=>{
      if(key==='roll') manualCamera();
      setParam(key,+$(key).value);
    };
  }
  function setQuality(i){
    meter.reset();$('fps').textContent='采样中';quality=i;scale=[.68,1,1,1.5][i];dirty=true;
    [...$('quality').children].forEach((el,n)=>el.setAttribute('aria-pressed',n===i));
  }
  qualityNames.forEach((name,i)=>{
    const b=document.createElement('button');b.textContent=name;b.onclick=()=>setQuality(i);
    $('quality').append(b);
  });
  function pause(value) {
    meter.reset();paused=value;
    if(!paused)$('fps').textContent='采样中';
    const label=paused?'继续时间':'暂停时间';
    $('pause').setAttribute('aria-label',label);
    $('pause').dataset.tip=label+'  空格';
    $('pause').innerHTML=icon(paused?'play':'pause');
  }
  $('pause').onclick=()=>lab?playLab(!lab.running):pause(!paused);

  function showView(){
    $('views').querySelector('span').textContent=manual?'自由视角':presets[selected][0];
    [...$('presets').children].forEach((b,i)=>b.setAttribute('aria-pressed',!manual && i===selected));
  }
  function manualCamera(){
    if(tour)Object.assign(target,camera);
    if(lab)exitLab(false);
    tour=null; $('auto').setAttribute('aria-pressed',false);
    if(!manual){manual=true;showView()}
  }
  function choose(i,instant=false){
    manualCamera();
    selected=(i+presets.length)%presets.length; manual=false;
    const [,distanceM,pitch,yaw,roll]=presets[selected];
    const nearest=yaw+360*Math.round(((camera.yaw||0)-yaw)/360);
    Object.assign(target,{distanceM,pitch,yaw:nearest,roll});
    if(instant) Object.assign(camera,target);
    setParam('roll',roll); showView(); popup();dirty=true;
  }
  presets.forEach(([name,d,p,y,r],i)=>{
    const b=document.createElement('button');
    const rx=Math.min(21,1140/d);
    b.innerHTML='<svg viewBox="-25 -21 50 42" aria-hidden="true"><g transform="rotate('+r+')">'+
      '<circle r="'+rx*.57+'"/><ellipse rx="'+rx+'" ry="'+Math.max(1.4,rx*Math.sin(Math.abs(p)*rad))+'"/>'+
      '<path d="M-'+rx+' 0H'+rx+'" opacity=".55"/></g></svg>'+name+'<kbd>'+(i+1)+'</kbd>';
    b.onclick=()=>choose(i);$('presets').append(b);
  });
  $('next').onclick=()=>choose(selected+1);
  $('prev').onclick=()=>choose(selected-1);
  $('auto').onclick=()=>{
    if(tour) return manualCamera();
    manualCamera();tour={...camera,t:0};
    $('auto').setAttribute('aria-pressed',true);
    popup();
  };
  function playLab(running){
    if(lab.time>=Echo.end && running)lab.time=Echo.begin;
    lab.running=running;
    $('playEcho').innerHTML=icon(running?'pause':'play');
    meter.reset();dirty=true;
  }
  function seekLab(t){
    lab.time=clamp(t,Echo.begin,Echo.end);
    playLab(false)
  }
  function updateLab(){
    const size=Math.min(innerHeight,innerWidth*1.12);
    Echo.paths.forEach((ray,i)=>{
      const marker=$('ray'+i);
      marker.style.left=innerWidth/2+ray.x*size+'px';
      marker.style.top=innerHeight/2+ray.y*size+'px';
    });
    $('seek').value=lab.time;
    const f=(lab.time-Echo.begin)/(Echo.end-Echo.begin);
    $('seek').style.setProperty('--value',100*f+'%');
    const t=lab.time-Echo.paths[0].delay;
    $('labClock').value=(t>0?'+':'')+t.toFixed(2);
  }
  function exitLab(restore=true){
    const saved=lab;
    lab=null;
    $('lab').hidden=true;
    $('hud').classList.remove('testing');
    $('echo').setAttribute('aria-pressed',false);
    if(restore){
      Object.assign(camera,saved.camera);Object.assign(target,saved.target);
      tour=saved.tour;manual=saved.manual;
      $('auto').setAttribute('aria-pressed',!!tour);
      showView();
    }
    setParam('roll',target.roll);meter.reset();dirty=true;
  }
  $('routes').onclick=()=>{
    const map=$('routeMap');
    map.hidden=!map.hidden;
    $('routes').setAttribute('aria-expanded',!map.hidden);
    $('routes').textContent=map.hidden?'展开光路　＋':'收起光路　−';
    if(map.hidden)return;
    Echo.paths.forEach((ray,i)=>{
      const pts=Echo.trace(ray).map(([x,y])=>[80+4*x,74-4*y]);
      $('path'+i).setAttribute('d','M'+pts.map(([x,y])=>x.toFixed(2)+' '+y.toFixed(2)).join('L'));
      $('leg'+i).textContent=(i?'Ⅱ　绕行　':'Ⅰ　直接　')+ray.travel.toFixed(2);
      $('origin').setAttribute('cx',pts.at(-1)[0]);
      $('origin').setAttribute('cy',pts.at(-1)[1])
    })
  };
  function enterLab(){
    popup();
    lab={camera:{...camera},target:{...target},tour,manual,
      time:Echo.begin,contrast:true,rate:.25};
    tour=null;
    Object.assign(camera,{distanceM:Echo.R,pitch:Echo.pitch,yaw:0,roll:0});
    Object.assign(target,camera);
    $('lab').hidden=false;
    $('hud').classList.add('testing');
    $('echo').setAttribute('aria-pressed',true);
    $('contrast').setAttribute('aria-pressed',true);
    $('rate').textContent='慢放 ¼×';
    $('gap').textContent=Echo.gap.toFixed(2);
    $('seek').min=Echo.begin;$('seek').max=Echo.end;
    Echo.paths.forEach((ray,i)=>{
      $('mark'+i).style.left=100*(ray.delay-Echo.begin)/(Echo.end-Echo.begin)+'%';
    });
    playLab(true);updateLab()
  }
  $('echo').onclick=()=>lab?exitLab():enterLab();
  $('seek').oninput=()=>seekLab(+$('seek').value);
  $('first').onclick=()=>seekLab(Echo.paths[0].delay);
  $('second').onclick=()=>seekLab(Echo.paths[1].delay);
  $('playEcho').onclick=()=>playLab(!lab.running);
  $('replay').innerHTML=icon('reset');
  $('replay').onclick=()=>{lab.time=Echo.begin;playLab(true)};
  $('contrast').onclick=()=>{
    lab.contrast=!lab.contrast;
    $('contrast').setAttribute('aria-pressed',lab.contrast);dirty=true
  };
  $('rate').onclick=()=>{
    lab.rate=lab.rate===.25?1:.25;
    $('rate').textContent=lab.rate===1?'原速 1×':'慢放 ¼×'
  };
  function reset(){
    if(lab)exitLab();
    for(const [,key,,,,value] of controls)setParam(key,value);
    setQuality(1);pause(false);clockT=0;choose(0);
  }
  $('reset').onclick=reset;
  reset();
  choose(clamp(Math.trunc(+initial.get('view')||1),1,5)-1,true);
  const initialNumber=(k,lo,hi,fallback)=>initial.has(k)&&Number.isFinite(+initial.get(k))?
    clamp(+initial.get(k),lo,hi):fallback;
  clockT=initialNumber('t',0,3600,0);
  if(initial.has('pitch')){
    target.pitch=camera.pitch=initialNumber('pitch',-89.9,89.9,camera.pitch);
    manualCamera();
  }
  if(initial.has('panel')) popup('options');
  if(initial.has('quality')) setQuality(Math.trunc(initialNumber('quality',0,3,1)));
  pause(initial.has('pause'));
  $('hud').hidden=false;
  if(initial.has('echo')){
    enterLab();
    if(initial.has('paths'))$('routes').click();
    if(initial.has('peak'))seekLab(Echo.paths[initial.get('peak')==='2'?1:0].delay);
    else if(initial.has('pause'))playLab(false);
  }
  if(initial.has('clean')) hide(true);

  function orbit(dx,dy,z){
    manualCamera();
    target.yaw+=dx;target.pitch=clamp(target.pitch+dy,-89.9,89.9);
    target.distanceM=clamp(target.distanceM*Math.exp(z),30,180);
  }
  let drag=null;
  canvas.onpointerdown=e=>{
    if(e.button!==0)return;
    popup();canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  };
  canvas.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    orbit((drag.x-e.clientX)*.24,(e.clientY-drag.y)*.16,0);
    drag.x=e.clientX;drag.y=e.clientY;
  };
  canvas.onlostpointercapture=()=>drag=null;
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();orbit(0,0,clamp(e.deltaY*(e.deltaMode ? .034 : .0011),-.32,.32));
  },{passive:false});
  const shortcuts={e:'echo',a:'auto',p:'options',f:'full',s:'capture',r:'reset',h:'hide',' ':'pause','?':'help'};
  const directions={arrowleft:[-5,0,0],arrowright:[5,0,0],arrowup:[0,3,0],arrowdown:[0,-3,0],
    '+':[0,0,-.09],'=':[0,0,-.09],'-':[0,0,.09]};
  window.onkeydown=e=>{
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    const key=e.key.toLowerCase();
    if(e.target.tagName==='INPUT' && key.startsWith('arrow'))return;
    if(directions[key])orbit(...directions[key]);
    else if(e.repeat)return;
    else if(key==='escape'){if($('hud').hidden)hide();else if(!$('guide').hidden)popup();else if(lab)exitLab();else popup()}
    else if(/^[1-5]$/.test(key))choose(+key-1);
    else if(shortcuts[key]){
      if(lab&&key==='p')exitLab();
      if((key==='p'||key==='?'||key==='e')&&$('hud').hidden)hide();
      $(shortcuts[key]).click();
    }else return;
    e.preventDefault();
  };

  function advance(dt){
    if(lab){
      if(lab.running){
        lab.time=Math.min(Echo.end,lab.time+dt*lab.rate/.15925);
        if(lab.time>=Echo.end)playLab(false);
        dirty=true
      }
      return
    }
    if(!paused){clockT+=dt*params.speed;dirty=true}
    if(tour) {
      const [d,p,y,r]=Motion.pose(tour,tour.t+=dt);
      target.distanceM=d;target.pitch=p;target.yaw=y;
      if(+$('roll').value!==Math.round(r*10)/10)setParam('roll',r);
      target.roll=r;
    }
    const gain=tour?1:1-Math.exp(-dt*(drag?19:9));
    for(const k of Object.keys(target)){
      const delta=target[k]-camera[k];
      if(delta!==0){
        camera[k]=Math.abs(delta)<.0001?target[k]:camera[k]+gain*delta;
        dirty=true;
      }
    }
  }
  function draw(){
    const factor=Math.min(devicePixelRatio*scale,4096/Math.max(innerWidth,innerHeight),
      Math.sqrt(9e6/(innerWidth*innerHeight)));
    const w=Math.max(1,Math.round(innerWidth*factor)),h=Math.max(1,Math.round(innerHeight*factor));
    renderer.resize(w,h);
    const {speed,roll,...visual}=params;
    if(lab){
      updateLab();
      Object.assign(visual,{density:.76,heat:1.08,starLight:.48,exposure:.52,bloom:.64,doppler:1,turbulence:1.16})
    }
    renderer.draw({...visual,echoMode:lab?(lab.contrast?2:1):0,arrival:lab?.time||0,clockT,distanceM:camera.distanceM,pitch:camera.pitch*rad,
      yaw:camera.yaw*rad,roll:camera.roll*rad});
    function update(el,s){if(el.textContent!==s)el.textContent=s}
    update($('rangeM'),camera.distanceM.toFixed(1));
    update($('altitude'),camera.pitch.toFixed(1)+'°');
    update($('resolution'),w+' × '+h);
    dirty=false;
  }
  let last=0, readyAt=0;
  window.addEventListener('resize',()=>{meter.reset();dirty=true});
  document.addEventListener('visibilitychange',()=>{last=readyAt=0;meter.reset();dirty=true});
  function frame(now){
    if(!document.hidden){
      const dt=last?Math.min(.15,(now-last)/1000):0;
      last=now; advance(dt);
      const active=dirty;
      if(active)draw();
      if(!readyAt)readyAt=now+1000;
      if(now>=readyAt){
        const sample=meter.tick(now,active,quality===1,scale);
        if(sample){
          if($('fps').textContent!==sample.text)$('fps').textContent=sample.text;
          scale=sample.scale;
        }else if(active&&$('fps').textContent==='静止'){
          $('fps').textContent='采样中';
        }
      }
    }
    requestAnimationFrame(frame);
  }
  draw(); $('loading').hidden=true;
  requestAnimationFrame(frame);
}
try { start() } catch(error) { $('loading').textContent=error.message; console.error(error) }

