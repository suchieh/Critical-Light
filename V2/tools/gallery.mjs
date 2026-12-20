import '../build.mjs';
import {mkdtempSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const chrome=process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile=mkdtempSync(join(tmpdir(),'Gargantua-images-'));
const dest=fileURLToPath(new URL('../screenshots/',import.meta.url));
const app=new URL('../dist/Gargantua.html',import.meta.url);
mkdirSync(dest,{recursive:true});
const gallery=[
  ['01-observatory',1,0,false],
  ['02-grazing',1,5,true],
  ['03-polar',2,14,true],
  ['04-photon-ring',3,3.2,true],
  ['05-southern',4,12,true],
  ['06-deep-space',5,90,true],
  ['07-direct',1,0,false,'&echo&peak=1&paths'],
  ['08-delayed',1,0,false,'&echo&peak=2&paths']
];
try{
  for(const [file,view,t,clean,extra=""] of gallery){
    if(process.argv.length>2 && !process.argv.slice(2).includes(file))continue;
    const out=join(dest,file+'.png');
    const url=app.href+'#pause&quality=3&view='+view+'&t='+t+(clean?'&clean':'')+extra;
    const result=spawnSync(chrome,['--headless=new','--no-first-run','--no-default-browser-check',
      '--user-data-dir='+profile,'--window-size=1920,1080','--force-device-scale-factor=1',
      '--screenshot='+out,'--virtual-time-budget=1800',url],
      {windowsHide:true,encoding:'utf8',timeout:60000});
    if(result.error)throw result.error;
    if(result.status!==0)throw Error(result.stderr);
    const image=readFileSync(out);
    if(image.readUInt32BE(16)!==1920 || image.readUInt32BE(20)!==1080 || image.length<300000)
      throw Error('Unexpected screenshot: '+file);
    console.log(file,image.length);
  }
}finally{
  rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:300});
}

