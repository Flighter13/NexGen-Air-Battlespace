import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { branch, repo, pathPattern, readCatalog, prepareChange, PublishError } from '../../server/catalog-service.ts';

type Session = { token:string; login:string; csrf:string; expires:number };
type OAuth = { state:string; verifier:string; expires:number };
const random=()=>randomBytes(32).toString('base64url');
const equal=(a:string,b:string)=>!!a&&!!b&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const prefix='/api/editor/';
const sessionCookie='__Host-nexgen_session';
const oauthCookie='__Host-nexgen_oauth';
const env=(name:string)=>{const value=process.env[name];if(!value)throw new PublishError(503,'Hosted publishing has not been configured.');return value;};
function settings(){
  const origin=env('NEXGEN_EDITOR_ORIGIN');
  const parsed=new URL(origin);
  if(parsed.protocol!=='https:'||parsed.origin!==origin)throw new PublishError(503,'Invalid authoring origin configuration.');
  const key=Buffer.from(env('NEXGEN_SESSION_KEY'),'base64url');
  if(key.length!==32)throw new PublishError(503,'Invalid session key configuration.');
  const installation=env('NEXGEN_GITHUB_INSTALLATION_ID');
  const repositoryId=env('NEXGEN_GITHUB_REPOSITORY_ID');
  if(!/^\d+$/.test(installation)||!/^\d+$/.test(repositoryId))throw new PublishError(503,'Invalid repository installation configuration.');
  return {origin,key,installation,repositoryId,clientId:env('NEXGEN_GITHUB_CLIENT_ID'),clientSecret:env('NEXGEN_GITHUB_CLIENT_SECRET'),admin:process.env.NEXGEN_ADMIN_LOGIN??'Flighter13'};
}
function seal(value:unknown,key:Buffer,purpose:string){
  const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(purpose));
  const data=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url');
}
function unseal<T extends {expires:number}>(value:string|undefined,key:Buffer,purpose:string):T|null{
  if(!value||value.length>4096)return null;
  try{
    const bytes=Buffer.from(value,'base64url');const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    decipher.setAAD(Buffer.from(purpose));decipher.setAuthTag(bytes.subarray(12,28));
    const content=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8')) as T;
    return Number.isFinite(content.expires)&&content.expires>Date.now()?content:null;
  }catch{return null;}
}
function cookies(req:Request){return Object.fromEntries((req.headers.get('cookie')??'').split(';').map(x=>x.trim()).filter(x=>x.includes('=')).map(x=>{const n=x.indexOf('=');return [x.slice(0,n),x.slice(n+1)];}));}
const cookie=(name:string,value:string,age:number)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
function response(status:number,value:unknown,extra:Record<string,string>={}){
  return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra}});
}
function redirect(to:string,values:string[]){
  const headers=new Headers({Location:to,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  for(const value of values)headers.append('Set-Cookie',value);
  return new Response(null,{status:302,headers});
}
async function gh<T=any>(token:string,path:string,method='GET',body?:unknown):Promise<T>{
  const result=await fetch('https://api.github.com'+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'NexGen-Air-Battlespace-Editor',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!result.ok){
    const status=result.status===401?401:result.status===403?403:result.status===409||result.status===422?409:502;
    throw new PublishError(status,status===409?'GitHub changed or rejected the commit. Refresh and review before retrying.':status===401?'GitHub authorization expired. Sign in again.':status===403?'GitHub rejected repository access. Check app permissions or rate limits.':'GitHub service unavailable.');
  }
  return result.json();
}
const repoPath='/repos/'+repo;
async function verifyAccess(token:string,s:ReturnType<typeof settings>){
  const user=await gh<{login:string}>(token,'/user');
  if(user.login.toLowerCase()!==s.admin.toLowerCase())throw new PublishError(403,'This GitHub account is not an authorized NexGen editor.');
  const repositories=await gh<{repositories:Array<{id:number;full_name:string;permissions?:{push?:boolean;admin?:boolean}}>}>(token,'/user/installations/'+s.installation+'/repositories?per_page=100');
  const record=repositories.repositories.find(r=>String(r.id)===s.repositoryId&&r.full_name.toLowerCase()===repo.toLowerCase());
  if(!record||!(record.permissions?.admin||record.permissions?.push))throw new PublishError(403,'GitHub App installation or repository write access is missing.');
  return user.login;
}
async function snapshot(token:string){
  const ref=await gh<{object:{sha:string}}>(token,repoPath+'/git/ref/heads/'+branch);
  const head=ref.object.sha;
  const commit=await gh<{tree:{sha:string}}>(token,repoPath+'/git/commits/'+head);
  const tree=await gh<{truncated:boolean;tree:Array<{path:string;type:string;sha:string;size?:number}>}>(token,repoPath+'/git/trees/'+commit.tree.sha+'?recursive=1');
  if(tree.truncated)throw new PublishError(503,'GitHub tree is incomplete; refusing to publish.');
  const items=tree.tree.filter(x=>x.type==='blob'&&pathPattern.test(x.path));
  if(!items.length||items.length>1000||items.some(x=>(x.size??0)>1024*1024))throw new PublishError(422,'Catalog exceeds service limits.');
  const files:Array<[string,string]>=new Array(items.length);
  let current=0;
  await Promise.all(Array.from({length:Math.min(10,items.length)},async()=>{
    while(current<items.length){
      const i=current++;const item=items[i];const blob=await gh<{encoding:string;content:string}>(token,repoPath+'/git/blobs/'+item.sha);
      if(blob.encoding!=='base64')throw new PublishError(502,'Unexpected catalog blob encoding.');
      files[i]=[item.path,Buffer.from(blob.content,'base64').toString('utf8')];
    }
  }));
  return {head,tree:commit.tree.sha,snapshot:readCatalog(files)};
}
async function readBody(req:Request){
  if(!req.headers.get('content-type')?.startsWith('application/json'))throw new PublishError(415,'Expected JSON.');
  if(Number(req.headers.get('content-length')??0)>256*1024)throw new PublishError(413,'Draft exceeds size limit.');
  const reader=req.body?.getReader();if(!reader)throw new PublishError(400,'Request body required.');
  let size=0;const chunks:Uint8Array[]=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>256*1024){await reader.cancel();throw new PublishError(413,'Draft exceeds size limit.');}chunks.push(value);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new PublishError(400,'Invalid JSON.');}
}
export const config={path:'/api/editor/:action'};
export default async function handler(req:Request):Promise<Response>{
  try{
    const s=settings();
    const url=new URL(req.url);
    if(url.origin!==s.origin)throw new PublishError(403,'This is not the authorized editor origin.');
    const action=url.pathname.slice(prefix.length);
    const jar=cookies(req);
    const active=unseal<Session>(jar[sessionCookie],s.key,'session');
    if(action==='session'&&req.method==='GET')return response(200,{mode:'hosted',authenticated:!!active,login:active?.login,csrf:active?.csrf});
    if(action==='login'&&req.method==='GET'){
      const state=random(),verifier=random();
      const codeChallenge=createHash('sha256').update(verifier).digest('base64url');
      const params=new URLSearchParams({client_id:s.clientId,redirect_uri:s.origin+prefix+'callback',state,code_challenge:codeChallenge,code_challenge_method:'S256',allow_signup:'false',prompt:'select_account'});
      return redirect('https://github.com/login/oauth/authorize?'+params,[cookie(oauthCookie,seal({state,verifier,expires:Date.now()+600000},s.key,'oauth'),600)]);
    }
    if(action==='callback'&&req.method==='GET'){
      const saved=unseal<OAuth>(jar[oauthCookie],s.key,'oauth');
      const code=url.searchParams.get('code');const state=url.searchParams.get('state')??'';
      if(!saved||!code||!equal(state,saved.state))throw new PublishError(401,'GitHub sign-in state expired or did not match. Restart sign-in.');
      const tokenResponse=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:s.clientId,client_secret:s.clientSecret,code,redirect_uri:s.origin+prefix+'callback',code_verifier:saved.verifier,repository_id:s.repositoryId}),redirect:'error',signal:AbortSignal.timeout(10000)});
      const data=await tokenResponse.json() as {access_token?:string;expires_in?:number;error?:string};
      if(!tokenResponse.ok||!data.access_token||data.error)throw new PublishError(401,'GitHub sign-in could not be completed.');
      const login=await verifyAccess(data.access_token,s);
      const seconds=Math.min(900,typeof data.expires_in==='number'?data.expires_in:900);
      const session:Session={token:data.access_token,login,csrf:random(),expires:Date.now()+seconds*1000};
      return redirect(s.origin+'/',[cookie(sessionCookie,seal(session,s.key,'session'),seconds),cookie(oauthCookie,'',0)]);
    }
    if(!active)throw new PublishError(401,'Sign in with GitHub first.');
    if(req.method==='POST'&&(req.headers.get('origin')!==s.origin||!equal(req.headers.get('x-csrf-token')??'',active.csrf)))throw new PublishError(403,'Invalid request origin or session token.');
    if(action==='logout'&&req.method==='POST')return response(200,{authenticated:false},{'Set-Cookie':cookie(sessionCookie,'',0)});
    // Re-check the account and installation before every privileged operation.
    await verifyAccess(active.token,s);
    if((action==='catalog'&&req.method==='GET')||(action==='sync'&&req.method==='POST')){
      const current=await snapshot(active.token);return response(200,{head:current.head,catalog:current.snapshot.catalog,status:'current'});
    }
    if(action==='publish'&&req.method==='POST'){
      const input=await readBody(req);
      const current=await snapshot(active.token);
      const change=prepareChange(current.snapshot,input);
      if(change.unchanged)return response(200,{head:current.head,catalog:change.catalog,status:'unchanged'});
      const blob=await gh<{sha:string}>(active.token,repoPath+'/git/blobs','POST',{content:Buffer.from(change.content).toString('base64'),encoding:'base64'});
      const tree=await gh<{sha:string}>(active.token,repoPath+'/git/trees','POST',{base_tree:current.tree,tree:[{path:change.path,mode:'100644',type:'blob',sha:blob.sha}]});
      const commit=await gh<{sha:string}>(active.token,repoPath+'/git/commits','POST',{message:change.message,tree:tree.sha,parents:[current.head]});
      await gh(active.token,repoPath+'/git/refs/heads/'+branch,'PATCH',{sha:commit.sha,force:false});
      return response(200,{head:commit.sha,catalog:change.catalog,status:'published'});
    }
    throw new PublishError(404,'Unknown editor endpoint.');
  }catch(e){return response(e instanceof PublishError?e.status:500,{error:e instanceof PublishError?e.message:'Unexpected publishing service error.'});}
}
