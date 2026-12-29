import { GitStore } from './git-store.ts';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const logDir=join(process.env.LOCALAPPDATA??process.cwd(),'NexGenAirBattlespace');
mkdirSync(logDir,{recursive:true});
const log=(message:string)=>{console.log(message);appendFileSync(join(logDir,'sync.log'),new Date().toISOString()+' '+message+'\n');};
try{const result=new GitStore().sync(process.argv.includes('--publish-local'));log('SSD synchronization: '+result.status+' '+result.head.slice(0,12));}
catch(e){log('SSD synchronization paused: '+(e instanceof Error?e.message:String(e)));process.exitCode=1;}
