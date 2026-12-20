// Run from V2. Reproduce the review's samples from both standalone files;
// V1 is only read. Browser shader, postprocessing and camera are unchanged.
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const chrome=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe';
function capture(version){
  try {
    const data={},images={},gl=canvas.getContext('webgl2');
    const debug=gl.getExtension('WEBGL_debug_renderer_info');
    data.renderer=debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
    const snap=name=>images[name]=canvas.toDataURL().split(',')[1];
    let now=100;
    function step(n=1,dt=16){while(n--)tick(now+=dt)}
    function pixels(x,y,w,h){
      const a=new Uint8Array(w*h*4);
      gl.readPixels(x,y,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a);
      return a;
    }
    step(126);pause(true);step(55);pause(false);step(12);
    data.resume=[canvas.width,canvas.height,$('fps').textContent];
    setQuality(2);pause(true);
    data.metrics=[];
    for(let v=0;v<3;v++){
      const series=[];
      choose(v,true);
      for(let i=0;i<72;i++){
        clockT=i*.75;draw();
        const p=pixels(360,100,1200,880);
        let sum=0,sq=0,clip=0;
        for(let j=0;j<p.length;j+=4){
          const green=p[j+1];
          sum+=green;
          if(j+4800<p.length)sq+=(green-p[j+4801])**2;
          if(p[j]===255&&green===255&&p[j+2]===255)clip++;
        }
        series.push([sum/1056000,Math.sqrt(sq/1056000),clip]);
      }
      const phase=Array.from({length:12},(_,i)=>series.filter((_,j)=>j%12===i).reduce((s,a)=>s+a[1],0)/6);
      const avg=phase.reduce((s,a)=>s+a,0)/12;
      data.metrics.push({phase,avg,drop:100*(1-phase[6]/phase[0]),maxWhite:Math.max(...series.map(x=>x[2])),series});
    }
    for(const [v,t,name] of [[0,0,'opening'],[1,14,'polar'],[2,3.2,'near'],[3,12,'below'],[4,90,'far']]){
      choose(v,true);clockT=t;draw();snap(name);
    }
    choose(0,true);camera.roll=0;clockT=5;
    data.grazing=[];
    for(let i=-50;i<=50;i++){
      camera.pitch=i/100;draw();
      if(i===0)snap('edge');
      const p=pixels(956,536,8,8);
      data.grazing.push(p.reduce((s,x,j)=>s+(j%4===1?x:0),0)/64)
    }
    // Extract three rings at near-normal incidence. Recover their angular
    // motion by a circular cross-correlation, without using the disk map.
    choose(1,true);camera.pitch=89.9;camera.roll=camera.yaw=0;
    const observer=camera.distanceM;
    const {orbit:table}=Orbits.make();
    const trace=[8,12,18].map(r=>{
      let lo=r,hi=r+3;
      for(let i=0;i<32;i++){
        const b=(lo+hi)*.5;
        const col=1024+1023*Math.log((b-Orbits.critical)/Orbits.epsilon)/Orbits.right;
        const row=(Orbits.offset(b,observer)+Math.PI/2)*128;
        const at=n=>table[n*2048+Math.round(col)];
        const x=at(Math.floor(row))*(1-row%1)+at(Math.ceil(row))*(row%1);
        if(b/x<r)lo=b;else hi=b;
      }
      const s=lo*Math.sqrt(1-2/observer)/observer;
      return {r,px:1080/.46*s/Math.sqrt(1-s*s),profiles:[]}
    });
    for(let t=0;t<=30;t++){
      clockT=t;draw();
      const a=pixels(440,20,1040,1040);
      for(const {px,profiles} of trace){
        let profile=Array.from({length:720},(_,j)=>{
          const phi=Math.PI*j/360;
          let value=0;
          for(let k=-2;k<=2;k++){
            const x=Math.floor(520+(px+k)*Math.sin(phi));
            const y=Math.floor(520-(px+k)*Math.cos(phi));
            value+=a[4*(y*1040+x)+1]
          }
          return value
        });
        const mean=profile.reduce((x,y)=>x+y)/720;
        const norm=Math.sqrt(profile.reduce((s,x)=>s+(x-mean)**2,0));
        profiles.push(profile.map(x=>(x-mean)/norm))
      }
    }
    data.shear=trace.map(({r,px,profiles})=>{
      const scores=Array.from({length:71},(_,i)=>{
        const offset=i-10;
        let score=0;
        for(let j=0;j<profiles.length-1;j++)
          score+=profiles[j].reduce((sum,p,k)=>sum+p*profiles[j+1][(k+offset+720)%720],0);
        return score/(profiles.length-1)
      });
      const peak=Math.max(...scores);
      return {r,px,expected:360*.068*(6/r)**1.5,observed:(scores.indexOf(peak)-10)/2,peak,static:scores[10]}
    });
    // Unobscured upper ring profile over three buffer sizes, then
    // quarter-turn star correlation on a field with the disk absent.
    choose(0,true);camera.roll=0;clockT=5;
    data.ring=[];
    for(const q of [0,2,3]){
      setQuality(q);draw();
      const h=canvas.height,w=canvas.width;
      const s=Orbits.critical*Math.sqrt(1-2/62)/62;
      const expected=h/.46*s/Math.sqrt(1-s*s);
      const y=Math.floor(h/2+expected)-4;
      const p=pixels(w/2-4,y,8,9);
      const levels=Array.from({length:9},(_,j)=>Array.from({length:8},(_,i)=>p[4*(8*j+i)+1]).reduce((a,b)=>a+b)/8);
      const measured=y+.5+levels.indexOf(Math.max(...levels))-h/2;
      data.ring.push({h,expected,measured,levels})
    }
    setQuality(2);setParam('density',0);draw();
    const sky0=pixels(0,0,1920,1080);camera.yaw=90;draw();
    const sky1=pixels(0,0,1920,1080);
    let total=0,matched=0;
    for(let i=1;i<sky0.length;i+=4)if(sky1[i]>90){
      total++;if(sky0[i]>90)matched++;
    }
    data.sky={total,matched};
    setParam('density',.76);
    if(version==='V2'){
      // Sample the Blue channel on the two independently predicted
      // center rays. Disable only the transient in a second render to
      // measure the excess, preserving the background and opacity.
      enterLab();
      data.rays=Echo.paths;data.curves=[];
      const centers=Echo.paths.map(p=>[Math.floor(960+1080*p.x),Math.floor(540-1080*p.y)]);
      for(let i=-50;i<=200;i++){
        const t=i/10;
        seekLab(Echo.paths[0].delay+t);
        draw();
        const lit=centers.map(([x,y])=>pixels(x,y,1,1)[2]);
        disablePulse=true;draw();disablePulse=false;
        const base=centers.map(([x,y])=>pixels(x,y,1,1)[2]);
        data.curves.push([t,lit[0]-base[0],lit[1]-base[1],...lit,...base])
      }
      data.peaks=centers.map((point,i)=>{
        const max=Math.max(...data.curves.map(a=>a[i+1]));
        const peak=data.curves.filter(a=>a[i+1]===max);
        const time=peak.reduce((s,a)=>s+a[0],0)/peak.length;
        return {point,max,time,first:peak[0][0],last:peak.at(-1)[0]}
      });
      $('second').click();draw();
      $('contrast').click();draw();$('contrast').click();
      $('replay').click();step(2);
      data.labControls=lab.running&&lab.contrast&&lab.time>Echo.begin;
      $('echo').click();
      choose(0,true);$('auto').click();step(100,100);
      const prev=camera.yaw;orbit(.25,0,0);step();
      data.takeover=!tour&&Math.abs(camera.yaw-prev)<.25;
      for(let j=0;j<120;j++){
        orbit(6.4,Math.sin(j*.26)*10,Math.sin(j*.11)*.15);step();
      }
      data.fast=[camera.pitch,camera.distanceM,gl.getError()];
      data.quality=[];
      for(const q of [0,1,2,3,0,2]){
        setQuality(q);step();data.quality.push([canvas.width,canvas.height])
      }
    }
    data.error=gl.getError();
    document.body.innerHTML='<pre id="audit">'+JSON.stringify({data,images})+'</pre>';
  }catch(e){document.body.textContent=e.stack}
}
const folder=mkdtempSync(join(tmpdir(),'light-audit-'));
const setup='<script>let tick;window.requestAnimationFrame=f=>tick=f;Object.defineProperties(window,{innerWidth:{value:1920},innerHeight:{value:1080}});</script>';
mkdirSync('comparison',{recursive:true});
try{
 for(const version of ['V1','V2']){
  const file=join(folder,'audit.html');
  const raw=readFileSync('../'+version+'/dist/Gargantua.html','utf8');
  const html=raw.replace('<body>','<body>'+setup)
   .replace('function start() {','let disablePulse=false; function start() {')
   .replace('echoMode:lab?(lab.contrast?2:1):0','echoMode:lab?(disablePulse?3:lab.contrast?2:1):0')
   .replace('emission+=vec3(.76','if(echoMode<2.5)emission+=vec3(.76')
   .replace('requestAnimationFrame(frame);\n}', 'requestAnimationFrame(frame);\n('+capture.toString()+')("'+version+'");\n}');
  writeFileSync(file,html);
  const out=spawnSync(chrome,['--headless=new','--no-first-run','--no-default-browser-check',
    '--user-data-dir='+join(folder,version),'--window-size=1920,1080','--force-device-scale-factor=1',
    '--dump-dom',pathToFileURL(file).href],{encoding:'utf8',windowsHide:true,timeout:180000,maxBuffer:96*1024*1024});
  const m=out.stdout?.match(/<pre id="audit">(.+?)<\/pre>/);
  if(!m)throw Error(out.error||out.stdout?.slice(-800)||out.stderr);
  const {data,images}=JSON.parse(m[1]);
  writeFileSync('comparison/'+version+'.json',JSON.stringify(data,null,2));
  for(const [k,img] of Object.entries(images))writeFileSync('comparison/'+version+'-'+k+'.png',Buffer.from(img,'base64'));
  const {metrics,grazing,curves,...rest}=data;
  console.log(version,rest,metrics.map(({avg,drop,maxWhite})=>({avg,drop,maxWhite})));
  assert.equal(data.error,0);
  if(version==='V2'){
    assert.equal(data.resume[0],1920);
    assert.ok(data.labControls&&data.takeover&&data.fast[2]===0);
    assert.deepEqual(data.quality.map(q=>q[0]),[1306,1920,1920,2880,1306,1920]);
    assert.ok(metrics.every(m=>Math.abs(m.drop)<3));
    assert.ok(data.shear.every(s=>s.peak>s.static&&Math.abs(s.expected-s.observed)<1.6));
    assert.ok(data.peaks.every(p=>p.max>35));
    assert.ok(Math.abs(data.peaks[0].time)<.8);
    assert.ok(Math.abs(data.peaks[1].time-(data.rays[1].delay-data.rays[0].delay))<.8)
  }
 }
}finally{
 rmSync(folder,{recursive:true,force:true,maxRetries:8,retryDelay:300})
}
