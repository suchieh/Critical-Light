// The standalone edition contains no external assets or fetch calls.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
const base=dirname(fileURLToPath(import.meta.url));
const read=path=>readFileSync(join(base,path),'utf8').trim();
const html=read('index.html')
 .replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,p)=>'<style>\n'+read(p)+'\n</style>')
 .replace(/<script src="([^"]+)"><\/script>/g,(_,p)=>'<script>\n'+read(p)+'\n</script>');
mkdirSync(join(base,'dist'),{recursive:true});
writeFileSync(join(base,'dist','Gargantua.html'),html+'\n');
console.log('dist/Gargantua.html',Buffer.byteLength(html)+1,'bytes');
