import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const dirs=['.','services','providers','app','ui','scripts','extension','workers'];
const files=[];
for(const dir of dirs){
  const names=await readdir(dir,{withFileTypes:true});
  for(const file of names){
    if(file.isFile() && /\.(?:js|mjs)$/.test(file.name)) files.push(join(dir,file.name));
  }
}
for(const file of files){
  const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit'});
  if(result.status!==0)process.exit(1);
}
console.log('Sintaxe verificada em '+files.length+' módulos.');
