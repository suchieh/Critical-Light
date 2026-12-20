// Deterministic 30 fps capture of the actual shader. Requires ffmpeg on PATH.
// Render offscreen at 1080p, downsample to 720p. No synthetic in-between frames.
import {readFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
const chrome=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const token='/'+randomUUID();
const html=readFileSync(new URL('../dist/Gargantua.html',import.meta.url),'utf8');
const clips=[['01-disk',24*30],['02-crossing',29*30],['03-echo',Math.ceil(32.885*.15925*4*30)]];
mkdirSync('media',{recursive:true});
async function render(id,count,url){
  try{
    const targetCanvas=document.createElement('canvas');
    targetCanvas.width=1280;targetCanvas.height=720;
    const ctx=targetCanvas.getContext('2d',{alpha:false});
    ctx.imageSmoothingQuality='high';
    setQuality(2);
    choose(id===0?1:0,true);
    if(id===1)$('auto').click();
    if(id===2)enterLab();
    for(let i=0;i<count;i++){
      if(id===0)clockT=i/30;
      if(id===1){
        tour.t=clockT=52+i/30;
        advance(0);
      }
      if(id===2)seekLab(Echo.begin+i/(30*.15925*4));
      draw();
      ctx.drawImage(canvas,0,0,1280,720);
      const body=await new Promise(resolve=>targetCanvas.toBlob(resolve,'image/jpeg',.97));
      const reply=await fetch(url,{method:'POST',body});
      if(!reply.ok)throw Error(reply.statusText);
    }
  }catch(error){await fetch(url,{method:'POST',body:String(error)})}
}
async function run(id){
 const [name,count]=clips[id], folder=mkdtempSync(join(tmpdir(),'light-film-'));
 const page=html.replace('<body>','<body><script>window.requestAnimationFrame=()=>{};Object.defineProperties(window,{innerWidth:{value:1920},innerHeight:{value:1080}});</script>')
   .replace('requestAnimationFrame(frame);\n}', 'requestAnimationFrame(frame);\n('+render.toString()+')('+id+','+count+',"'+token+'");\n}');
 const encoder=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0',
   '-vcodec','libx264','-threads','4','-preset','fast','-crf','16','-vf','scale=in_range=full:out_range=tv,format=yuv420p',
   '-movflags','+faststart','media/'+name+'.mp4'],{stdio:['pipe','ignore','inherit'],windowsHide:true});
 let frames=0, browser;
 const server=createServer((req,res)=>{
   if(req.method==='GET'&&req.url==='/'){
     res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(page);return
   }
   if(req.url!==token||req.method!=='POST'){res.writeHead(404);res.end();return}
   const parts=[];
   req.on('data',c=>parts.push(c));
   req.on('end',()=>{
     const jpeg=Buffer.concat(parts);
     if(jpeg[0]!==255||jpeg[1]!==216){
       console.error(jpeg.toString().slice(0,400));res.end();encoder.stdin.end();return
     }
     encoder.stdin.write(jpeg,()=>{
       res.end('ok');
       frames++;
       if(frames===count)encoder.stdin.end()
     })
   })
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 browser=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--user-data-dir='+folder,
   '--window-size=1920,1080','--force-device-scale-factor=1','http://127.0.0.1:'+server.address().port+'/'],
   {windowsHide:true,stdio:'ignore'});
 const exited=once(browser,'exit');
 const timer=setTimeout(()=>encoder.stdin.end(),300000);
 try{
   const [code]=await once(encoder,'exit');
   if(code||frames!==count)throw Error(name+' stopped after '+frames);
   console.log(name,frames,'frames')
 }finally{
   clearTimeout(timer);browser.kill();server.close();server.closeAllConnections();
   await exited;rmSync(folder,{recursive:true,force:true,maxRetries:8,retryDelay:300})
 }
}
for(let i=0;i<clips.length;i++)if(!process.argv[2]||process.argv[2]===String(i+1))await run(i);
