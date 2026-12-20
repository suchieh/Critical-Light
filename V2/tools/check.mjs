// Builds an instrumented copy in the OS temp directory. No remote debugging,
// persistent profile or browser control service is needed.
import '../build.mjs';
import {readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const html=readFileSync(new URL('../dist/Gargantua.html',import.meta.url),'utf8');
const folder=mkdtempSync(join(tmpdir(),'Gargantua-test-'));
const chrome=process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const file=join(folder,'check.html');
const setup='<script>Object.defineProperties(window,{innerWidth:{value:1920},innerHeight:{value:1080}});let tick;window.requestAnimationFrame=fn=>{tick=fn};</script>';
const checks=String.raw`
const log=[];
function check(v,msg) {if(!v)throw Error(msg);log.push(msg)}
try {
  const cv=$('space'), gl=cv.getContext('webgl2');
  check($('loading').hidden && !!tick,'WebGL2 initialization');
  const debug=gl.getExtension('WEBGL_debug_renderer_info');
  if(debug)log.push(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  const key=k=>window.dispatchEvent(new KeyboardEvent('keydown',{key:k}));
  let now=100;
  const step=(dt=16.67)=>tick(now+=dt);
  const stats=()=>{
    const buf=new Uint8Array(cv.width*cv.height*4);
    gl.readPixels(0,0,cv.width,cv.height,gl.RGBA,gl.UNSIGNED_BYTE,buf);
    let sum=0,bright=0,black=0;
    for(let i=0;i<buf.length;i+=4){
      sum+=buf[i];if(buf[i]>240)bright++;if(buf[i]<35)black++;
    }
    check(black>buf.length*.02 && bright>100,'shadow and bright pixels');
    return sum;
  };
  step(); const first=stats();step(100);
  check(first!==stats(),'disc evolves');
  key(' ');step();const freeze=stats();step(100);
  check(freeze===stats() && $('pause').ariaLabel==='继续时间','pause');
  $('next').click();step(120);
  check(+$('altitude').textContent.slice(0,-1)>5,'preset transition');
  cv.dispatchEvent(new WheelEvent('wheel',{deltaY:-300}));step(120);
  check($('views').textContent==='自由视角','wheel');
  key('a');step(150);const d=$('rangeM').textContent;for(let i=0;i<15;i++)step(150);
  check($('auto').ariaPressed==='true' && d!==$('rangeM').textContent,'automatic camera');
  key('ArrowUp');step();
  check($('auto').ariaPressed==='false','manual takeover');
  key('p');check(!$('panel').hidden,'settings');
  $('density').value=0;$('density').dispatchEvent(new Event('input'));step();
  check($('densityValue').value==='0.00','opacity input');
  key('h');check($('hud').hidden,'hide controls');key('h');
  key('r');step();
  check($('density').value==='0.76' && $('pause').ariaLabel==='暂停时间','reset');
  $('quality').children[2].click();
  for(let i=0;i<12;i++)step(120);
  const render=()=>{
    step();
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  };
  render();
  check(cv.width===1920 && cv.height===1080,'1080p render target');
  log.push('preset  buffer  median/p95/max ms (45 frames with sync read)');
  for(let view=1;view<=6;view++){
    if(view===6){
      $('quality').children[3].click();
      key('1');
    } else key(String(view));
    for(let i=0;i<15;i++)step(120);
    render();
    check(gl.drawingBufferWidth===cv.width && gl.drawingBufferHeight===cv.height,'size verified');
    const times=[];
    for(let i=0;i<45;i++){
      const t=performance.now();render();times.push(performance.now()-t);
    }
    times.sort((a,b)=>a-b);
    log.push([view===6?'1 SSAA':view,cv.width+'x'+cv.height,...[22,42,44].map(i=>times[i].toFixed(2))].join(' '));
  }
  $('quality').children[0].click();step();
  check(cv.width===1306,'low resolution');
  const saved=cv.toDataURL();
  check(saved.startsWith('data:image/png;base64,') && saved.length>10000,'PNG encoding');
  check(gl.getError()===0,'no GL error');
  log.push('PASS');
} catch(e){log.push(e.stack)}
document.body.innerHTML='<pre id="result">'+log.join('\n')+'</pre>';
`;
try {
  writeFileSync(file,html.replace('<body>','<body>'+setup).replace('</body>','<script>'+checks+'</script></body>'));
  const out=spawnSync(chrome,['--headless=new','--no-first-run','--no-default-browser-check',
    '--user-data-dir='+join(folder,'profile'),'--window-size=1920,1080','--force-device-scale-factor=1',
    '--dump-dom',pathToFileURL(file).href],{windowsHide:true,encoding:'utf8',timeout:120000});
  if(out.error)throw out.error;
  const result=out.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
  console.log(result||out.stderr);
  if(!result?.endsWith('PASS'))process.exitCode=1;
} finally {
  rmSync(folder,{recursive:true,force:true,maxRetries:5,retryDelay:300});
}

