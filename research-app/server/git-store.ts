import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { branch, repo, pathPattern, readCatalog, prepareChange, PublishError } from './catalog-service.ts';

const defaultRoot = fileURLToPath(new URL('../../',import.meta.url));
export class GitStore {
  root: string;
  constructor(root=defaultRoot){this.root=resolve(root);}
  git(args:string[], input?:string, extraEnv:Record<string,string>={}):Buffer {
    const result=spawnSync('git',['-c','safe.directory='+this.root.replaceAll('\\','/'),'-C',this.root,...args],{input:input===undefined?undefined:Buffer.from(input),timeout:60000,maxBuffer:32*1024*1024,windowsHide:true,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never',...extraEnv}});
    if(result.status!==0||result.error)throw new PublishError(503,'Git operation failed ('+args[0]+'). Check repository access, SSD connection, or conflicts.');
    return result.stdout;
  }
  text(args:string[], input?:string, env?:Record<string,string>){return this.git(args,input,env).toString('utf8').trim();}
  verifyRepo(){
    const remote=this.text(['remote','get-url','origin']).toLowerCase().replace(/\.git$/,'');
    if(remote!=='https://github.com/'+repo.toLowerCase()&&remote!=='git@github.com:'+repo.toLowerCase())throw new PublishError(403,'Origin is not the authorized NexGen repository.');
    const branchName=this.text(['branch','--show-current']);
    if(!branchName||!['main','feature/mission-network-mapping'].includes(branchName))throw new PublishError(409,'Check out the primary NexGen branch before synchronizing.');
  }
  clean(){return this.text(['status','--porcelain','--untracked-files=all'])==='';}
  locked<T>(run:()=>T):T{
    this.verifyRepo();
    const gitDir=this.text(['rev-parse','--absolute-git-dir']);
    const lock=join(gitDir,'nexgen-authoring.lock');
    try{mkdirSync(lock);writeFileSync(join(lock,'pid'),String(process.pid));}catch{throw new PublishError(409,'Another synchronization or publish operation is running.');}
    try{return run();}finally{rmSync(lock,{recursive:true,force:true});}
  }
  fetchHead(){
    this.git(['fetch','--no-tags','origin','refs/heads/'+branch+':refs/remotes/origin/'+branch]);
    return this.text(['rev-parse','refs/remotes/origin/'+branch]);
  }
  synchronizeUnlocked(publishLocal=false){
    if(!this.clean())throw new PublishError(409,'SSD has uncommitted changes. Nothing was overwritten; commit or stash intentionally first.');
    const remote=this.fetchHead();
    const local=this.text(['rev-parse','HEAD']);
    const [ahead,behind]=this.text(['rev-list','--left-right','--count',local+'...'+remote]).split(/\s+/).map(Number);
    if(ahead&&behind)throw new PublishError(409,'SSD and GitHub have diverged. Manual review is required; no merge or force push performed.');
    if(ahead){
      if(!publishLocal)throw new PublishError(409,'SSD has unpublished commits. Review and explicitly push those commits before synchronization.');
      this.git(['push','origin','HEAD:refs/heads/'+branch]);
      return {head:local,status:'pushed'};
    }
    if(behind)this.git(['merge','--ff-only',remote]);
    return {head:remote,status:behind?'pulled':'current'};
  }
  sync(publishLocal=false){return this.locked(()=>this.synchronizeUnlocked(publishLocal));}
  snapshot(head:string){
    const paths=this.text(['ls-tree','-r','--name-only',head,'--','research-app/data']).split(/\r?\n/).filter(p=>pathPattern.test(p));
    const bytes=this.git(['cat-file','--batch'],paths.map(p=>head+':'+p).join('\n')+'\n');
    let offset=0;const entries:Array<[string,string]>=[];
    for(const path of paths){
      const end=bytes.indexOf(10,offset);
      if(end<0)throw new PublishError(502,'Unable to read Git catalog.');
      const header=bytes.subarray(offset,end).toString('utf8').match(/^[a-f0-9]+ blob (\d+)$/);
      if(!header)throw new PublishError(502,'Unable to read catalog blob: '+path);
      const len=Number(header[1]);const start=end+1;
      if(len>1024*1024||start+len>=bytes.length)throw new PublishError(422,'Catalog record exceeds limits.');
      entries.push([path,bytes.subarray(start,start+len).toString('utf8')]);offset=start+len+1;
    }
    return readCatalog(entries);
  }
  read(){return this.locked(()=>{const {head,status}=this.synchronizeUnlocked();return {head,status,catalog:this.snapshot(head).catalog};});}
  publish(input:unknown){
    return this.locked(()=>{
      const {head}=this.synchronizeUnlocked();
      const change=prepareChange(this.snapshot(head),input);
      if(change.unchanged)return {head,catalog:change.catalog,status:'unchanged',synchronized:true};
      const dir=mkdtempSync(join(tmpdir(),'nexgen-index-'));
      try{
        const env={GIT_INDEX_FILE:join(dir,'index')};
        const blob=this.text(['hash-object','-w','--stdin'],change.content);
        this.git(['read-tree',head],undefined,env);
        this.git(['update-index','--add','--cacheinfo','100644,'+blob+','+change.path],undefined,env);
        const tree=this.text(['write-tree'],undefined,env);
        const commit=this.text(['commit-tree',tree,'-p',head,'-m',change.message]);
        // Push an isolated commit, not the current working tree. A concurrent remote change is rejected.
        this.git(['push','origin',commit+':refs/heads/'+branch]);
        let synchronized=false;
        try{
          if(this.clean()&&this.text(['rev-parse','HEAD'])===head){this.git(['merge','--ff-only',commit]);synchronized=true;}
        }catch{/* GitHub commit remains successful; sync will retry safely. */}
        return {head:commit,catalog:change.catalog,status:'published',synchronized};
      }finally{rmSync(dir,{recursive:true,force:true});}
    });
  }
}
