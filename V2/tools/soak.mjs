// Local headed timing is possible with --visible. Headless by default.
// Only the rAF timestamp is recorded. No per-frame readback.
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const duration=Math.max(5,Number(process.argv[2])||320);
const secret='/'+randomUUID();
const visible=process.argv.includes('--visible');
const folder=mkdtempSync(join(tmpdir(),'light-soak-'));
const page=readFileSync(new URL('../dist/Gargantua.html',import.meta.url),'utf8')
 .replace('<body>','<body><script>const init=performance.now();Object.defineProperties(window,{innerWidth:{value:1920},innerHeight:{value:1080}});</script>')
 .replace('</body>',`<script>
 const bootMs=performance.now()-init, cv=$('space'),gl=cv.getContext('webgl2');
 const ext=gl.getExtension('WEBGL_debug_renderer_info');
 const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown';
 let first=0,previous=0,peak=0,chunk=[],startSec=0,minimum=90,maximum=-90,wrong=0;
 $('auto').click();
 function collect(t){
   if(!first)first=t;
   const sec=(t-first)/1000;
   if(previous)chunk.push(Math.round((t-previous)*100)/100);
   previous=t;
   const angle=parseFloat($('altitude').textContent);
   minimum=Math.min(angle,minimum);maximum=Math.max(angle,maximum);
   if(cv.width!==1920||cv.height!==1080)wrong++;
   if(sec>=startSec+30 || sec>=${duration}){
     const done=sec>=${duration};
     fetch('${secret}',{method:'POST',body:JSON.stringify({gpu,bootMs,startSec,sec,minimum,maximum,wrong,done,chunk})});
     startSec=sec;chunk=[];
     if(done)return;
   }
   requestAnimationFrame(collect)
 }
 requestAnimationFrame(collect)
 </script></body>`);
const chrome=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const report={duration,visible,windows:[]}, samples=[];
const save=()=>writeFileSync(process.argv.includes('--final')?'soak-final.json':'soak.json',JSON.stringify(report,null,2));
function stats(series){
 const a=series.slice().sort((x,y)=>x-y);
 const p=q=>a[Math.floor(q*(a.length-1))];
 return {n:a.length,p50:p(.5),p95:p(.95),p99:p(.99),max:a.at(-1),over17:a.filter(x=>x>17).length,over33:a.filter(x=>x>33).length}
}
let child,timer;
const server=createServer((req,res)=>{
 if(req.url==='/'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(page);return}
 if(req.url!==secret||req.method!=='POST'){res.writeHead(404);res.end();return}
 let raw='';
 req.on('data',d=>{if(raw.length<500000)raw+=d});
 req.on('end',()=>{
   res.end('ok');
   const {gpu,bootMs,startSec,sec,minimum,maximum,wrong,done,chunk}=JSON.parse(raw);
   samples.push(...chunk);
   Object.assign(report,{gpu,bootMs,minimum,maximum,wrong,elapsed:sec});
   report.windows.push({startSec,sec,...stats(chunk)});
   console.log(sec.toFixed(1),JSON.stringify(stats(chunk)));
   if(done){
     let ms=0,k=0;
     while(ms<1000&&k<samples.length)ms+=samples[k++];
     report.firstSecond=stats(samples.slice(0,k));
     report.steady=stats(samples.slice(k));report.complete=true;
     console.log(report.steady);
     setTimeout(stop,300)
   }
   save()
 })
});
function stop(){
 if(child&&child.exitCode===null&&!child.killed)child.kill();
 server.close();server.closeAllConnections();clearTimeout(timer)
}
server.listen(0,'127.0.0.1',()=>{
 child=spawn(chrome,[...(visible?[]:['--headless=new']),'--no-first-run','--no-default-browser-check',
  '--user-data-dir='+folder,'--window-size=1920,1080','--force-device-scale-factor=1',
  'http://127.0.0.1:'+server.address().port+'/#quality=2'],{windowsHide:!visible,stdio:'ignore'});
 timer=setTimeout(stop,(duration+60)*1000);
 child.on('exit',()=>{
   stop();
   if(!report.complete)process.exitCode=1;
   rmSync(folder,{recursive:true,force:true,maxRetries:8,retryDelay:400})
 })
});
