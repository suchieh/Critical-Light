// Exercise the real capture button and toBlob. Capture its anchor in a
// temporary page to avoid changing the browser's Downloads folder.
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const profile=mkdtempSync(join(tmpdir(),'light-export-'));
const chrome=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const token='/'+randomUUID();
const html=readFileSync(new URL('../dist/Gargantua.html',import.meta.url),'utf8');
const probe=`<script>
const info={};
HTMLAnchorElement.prototype.click=async function(){
 const img=await (await fetch(this.href)).blob();
 const image=await createImageBitmap(img);
 const canvas=document.createElement('canvas');
 canvas.width=32;canvas.height=18;
 const ctx=canvas.getContext('2d');
 ctx.drawImage(image,0,0,32,18);
 const reds=Array.from(ctx.getImageData(0,0,32,18).data).filter((_,i)=>i%4===0);
 Object.assign(info,{name:this.download,type:img.type,bytes:img.size,width:image.width,height:image.height,
   min:Math.min(...reds),max:Math.max(...reds)});
 await fetch('${token}',{method:'POST',body:JSON.stringify(info)});
};
$('capture').click();
</script>`;
const page=html.replace('<body>','<body><script>Object.defineProperties(window,{innerWidth:{value:1920},innerHeight:{value:1080}});</script>').replace('</body>',probe+'</body>');
const {promise,resolve,reject}=Promise.withResolvers();
const server=createServer((req,res)=>{
 if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(page);return}
 if(req.method!=='POST'||req.url!==token){res.writeHead(404);res.end();return}
 let raw='';
 req.on('data',chunk=>{if(raw.length<2048)raw+=chunk});
 req.on('end',()=>{res.end('ok');resolve(raw)})
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const browser=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--user-data-dir='+join(profile,'temp'),
 '--window-size=1920,1080','--force-device-scale-factor=1','http://127.0.0.1:'+server.address().port+'/#quality=3&pause&view=2'],{windowsHide:true,stdio:'ignore'});
const exited=once(browser,'exit');
const timer=setTimeout(()=>reject(Error('Export timeout')),30000);
try{
 const result=JSON.parse(await promise);
 console.log(result);
 assert.equal(result.type,'image/png');assert.match(result.name,/\.png$/);
 assert.equal(result.width,2880);assert.equal(result.height,1620);
 assert.ok(result.min<30&&result.max>180)
}finally{
 clearTimeout(timer);browser.kill();server.close();server.closeAllConnections();await exited;
 rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:300})
}
