import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { GitStore } from './git-store.ts';
import { PublishError } from './catalog-service.ts';

const port=Number(process.env.NEXGEN_LOCAL_PORT??4178);
const origin='http://127.0.0.1:'+port;
const assets=fileURLToPath(new URL('../editor-dist/',import.meta.url));
const store=new GitStore();
const token=()=>randomBytes(32).toString('base64url');
let launch=token(), session='', csrf='', expires=0;
const equal=(a:string,b:string)=>!!a&&!!b&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const auth=(req:IncomingMessage)=>Date.now()<expires&&equal((req.headers.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith('nexgen_session='))?.slice(15)??'',session);
function send(res:ServerResponse,status:number,value:unknown,headers:Record<string,string>={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(value));
}
async function body(req:IncomingMessage){
  if(!req.headers['content-type']?.startsWith('application/json'))throw new PublishError(415,'Expected JSON.');
  let size=0;const chunks:Buffer[]=[];
  for await(const chunk of req){size+=chunk.length;if(size>256*1024)throw new PublishError(413,'Draft exceeds the request limit.');chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new PublishError(400,'Invalid JSON.');}
}
const server=createServer(async(req,res)=>{
  try{
    if(req.headers.host!=='127.0.0.1:'+port)throw new PublishError(403,'Invalid local host.');
    const url=new URL(req.url??'/',origin);
    const p=url.pathname;
    if(p.startsWith('/api/editor/')){
      const action=p.slice('/api/editor/'.length);
      if(action==='session'&&req.method==='GET')return send(res,200,{mode:'local',authenticated:auth(req),login:auth(req)?'Local Windows session':undefined,csrf:auth(req)?csrf:undefined});
      if(req.method==='POST'&&req.headers.origin!==origin)throw new PublishError(403,'Invalid request origin.');
      if(action==='login'&&req.method==='POST'){
        const data=await body(req);
        if(!launch||typeof data?.token!=='string'||!equal(data.token,launch))throw new PublishError(401,'Launch authorization invalid or already used.');
        launch='';session=token();csrf=token();expires=Date.now()+8*60*60*1000;
        return send(res,200,{mode:'local',authenticated:true,login:'Local Windows session',csrf},{'Set-Cookie':'nexgen_session='+session+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'});
      }
      if(!auth(req))throw new PublishError(401,'Launch the local editor on the laptop to sign in.');
      if(req.method==='POST'&&!equal(String(req.headers['x-csrf-token']??''),csrf))throw new PublishError(403,'Invalid session request.');
      if(action==='catalog'&&req.method==='GET')return send(res,200,store.read());
      if(action==='publish'&&req.method==='POST')return send(res,200,store.publish(await body(req)));
      if(action==='sync'&&req.method==='POST')return send(res,200,store.read());
      if(action==='logout'&&req.method==='POST'){session='';csrf='';expires=0;return send(res,200,{authenticated:false},{'Set-Cookie':'nexgen_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});}
      throw new PublishError(404,'Unknown service route.');
    }
    if(req.method!=='GET'&&req.method!=='HEAD')throw new PublishError(405,'Method not allowed.');
    const file=resolve(assets,p==='/'?'index.html':'.'+decodeURIComponent(p));
    if(!file.startsWith(resolve(assets)+sep)||!existsSync(file)||!statSync(file).isFile())throw new PublishError(404,'File not found.');
    const type:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
    res.writeHead(200,{'Content-Type':type[extname(file)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'"});
    res.end(req.method==='HEAD'?undefined:readFileSync(file));
  }catch(e){send(res,e instanceof PublishError?e.status:500,{error:e instanceof PublishError?e.message:'Unexpected publishing service error.'});}
});
if(!existsSync(resolve(assets,'index.html'))){console.error('Build the editor first: npm run editor:build');process.exit(1);}
server.listen(port,'127.0.0.1',()=>{
  console.log('NexGen local authoring service listening on '+origin+'. Close this console to stop it.');
  if(process.argv.includes('--open')){
    const url=origin+'/#launch='+launch;
    if(process.platform==='win32')spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Start-Process '"+url+"'"],{windowsHide:true,stdio:'ignore'}).unref();
    else spawn(process.platform==='darwin'?'open':'xdg-open',[url],{stdio:'ignore'}).unref();
  } else if(process.env.NEXGEN_TEST_LAUNCH_FILE) {
    // Only a private test harness with an explicit path may request the one-time key.
    import('node:fs').then(fs=>fs.writeFileSync(process.env.NEXGEN_TEST_LAUNCH_FILE!,launch,{mode:0o600,flag:'wx'}));
  }
});
