import { describe, it, expect, vi, afterEach } from 'vitest';
import { readCatalog, prepareChange } from '../server/catalog-service';
import handler from '../netlify/functions/editor';
const files=Object.entries(import.meta.glob('../data/*/*.json',{eager:true,query:'?raw',import:'default'})).map(([p,text])=>['research-app/'+p.slice(3),String(text)] as [string,string]);
const snapshot=readCatalog(files);
const base=snapshot.catalog.sources[0];
const change={collection:'sources',baseId:base.id,base,record:{...base,notes:base.notes+' Reviewed.'}};
function mockSettings(){
  for(const [k,v] of Object.entries({NEXGEN_EDITOR_ORIGIN:'https://editor.example',NEXGEN_SESSION_KEY:Buffer.alloc(32,42).toString('base64url'),NEXGEN_GITHUB_INSTALLATION_ID:'1',NEXGEN_GITHUB_REPOSITORY_ID:'2',NEXGEN_GITHUB_CLIENT_ID:'test-client',NEXGEN_GITHUB_CLIENT_SECRET:'test-only',NEXGEN_ADMIN_LOGIN:'Flighter13'}))vi.stubEnv(k,v);
}
const origin='https://editor.example';
const req=(action:string,init?:RequestInit)=>new Request(origin+'/api/editor/'+action,init);
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('server catalog validation and concurrency guard',()=>{
  it('prepares only a validated single catalog file',()=>{
    const result=prepareChange(snapshot,change);
    expect(result.path).toMatch(/^research-app\/data\/sources\/.+\.json$/);
    expect(JSON.parse(result.content).notes).toContain('Reviewed.');
    expect(result.catalog.sources).toHaveLength(snapshot.catalog.sources.length);
  });
  it('rejects stale base records and renamed identities',()=>{
    expect(()=>prepareChange(snapshot,{...change,base:{...base,notes:'stale'}})).toThrow(/changed on GitHub/);
    expect(()=>prepareChange(snapshot,{...change,record:{...base,id:'different'}})).toThrow(/identifier changed/);
  });
  it('rejects path traversal, unsupported collections, duplicate creation and missing references',()=>{
    expect(()=>prepareChange(snapshot,{...change,collection:'../'})).toThrow(/Unknown collection/);
    expect(()=>prepareChange(snapshot,{collection:'sources',baseId:null,base:null,record:{...base,id:'../file'}})).toThrow(/Invalid record ID/);
    expect(()=>prepareChange(snapshot,{collection:'sources',baseId:null,base:null,record:base})).toThrow(/already published/);
    const entity=snapshot.catalog.entities[0];
    expect(()=>prepareChange(snapshot,{collection:'entities',baseId:entity.id,base:entity,record:{...entity,claims:[{text:'Test',evidence:'documented',citations:[{sourceId:'missing-source',locator:'test'}]}]}})).toThrow(/missing sources/);
  });
  it('recognizes a no-op and supports unique new records',()=>{
    expect(prepareChange(snapshot,{...change,record:base}).unchanged).toBe(true);
    expect(prepareChange(snapshot,{collection:'sources',baseId:null,base:null,record:{...base,id:'test-new-source'}}).path).toBe('research-app/data/sources/test-new-source.json');
  });
});
describe('hosted authentication boundary',()=>{
  it('fails closed when unconfigured',async()=>{
    vi.stubEnv('NEXGEN_EDITOR_ORIGIN','');
    expect((await handler(req('session'))).status).toBe(503);
  });
  it('requires authentication for any publish and rejects other origins',async()=>{
    mockSettings();
    expect((await handler(req('publish',{method:'POST',body:'{}'}))).status).toBe(401);
    expect((await handler(new Request('https://wrong.example/api/editor/session'))).status).toBe(403);
  });
  it('uses OAuth state, PKCE, encrypted HttpOnly cookie, account and CSRF checks; writes one fast-forward ref',async()=>{
    mockSettings();
    const calls:Array<{url:string;method:string;body:any}>=[];
    const json=(obj:unknown)=>new Response(JSON.stringify(obj),{headers:{'Content-Type':'application/json'}});
    const mock=vi.fn(async(url:string,init:RequestInit={})=>{
      const method=init.method??'GET';
      const body=typeof init.body==='string'?JSON.parse(init.body):init.body;
      calls.push({url,method,body});
      if(url.includes('/login/oauth/access_token'))return json({access_token:'mock-token',expires_in:3600});
      if(url.endsWith('/user'))return json({login:'Flighter13'});
      if(url.includes('/user/installations/1/repositories'))return json({repositories:[{id:2,full_name:'Flighter13/NexGen-Air-Battlespace',permissions:{push:true}}]});
      if(url.endsWith('/git/ref/heads/main'))return json({object:{sha:'old-head'}});
      if(url.endsWith('/git/commits/old-head'))return json({tree:{sha:'old-tree'}});
      if(url.includes('/git/trees/old-tree'))return json({truncated:false,tree:files.map(([path,text],i)=>({type:'blob',path,sha:String(i),size:text.length}))});
      if(method==='GET'&&url.includes('/git/blobs/'))return json({encoding:'base64',content:Buffer.from(files[Number(url.split('/').at(-1))][1]).toString('base64')});
      if(method==='POST'&&url.endsWith('/git/blobs'))return json({sha:'new-blob'});
      if(method==='POST'&&url.endsWith('/git/trees'))return json({sha:'new-tree'});
      if(method==='POST'&&url.endsWith('/git/commits'))return json({sha:'new-head'});
      if(method==='PATCH'&&url.endsWith('/git/refs/heads/main'))return json({object:{sha:'new-head'}});
      throw new Error('unexpected test request');
    });
    vi.stubGlobal('fetch',mock);
    const login=await handler(req('login'));
    expect(login.status).toBe(302);
    const redirect=new URL(login.headers.get('location')!);
    expect(redirect.searchParams.get('code_challenge_method')).toBe('S256');
    const authCookie=login.headers.getSetCookie()[0].split(';')[0];
    const state=redirect.searchParams.get('state')!;
    expect((await handler(req('callback?code=mock&state=wrong',{headers:{cookie:authCookie}}))).status).toBe(401);
    const callback=await handler(req('callback?code=mock&state='+state,{headers:{cookie:authCookie}}));
    expect(callback.status).toBe(302);
    const sessionCookie=callback.headers.getSetCookie().find(c=>c.startsWith('__Host-nexgen_session='))!;
    expect(sessionCookie).toContain('HttpOnly');expect(sessionCookie).toContain('Secure');
    expect(sessionCookie).not.toContain('mock-token');
    const cookie=sessionCookie.split(';')[0];
    const session=await (await handler(req('session',{headers:{cookie}}))).json();
    expect(session.authenticated).toBe(true);expect(session.login).toBe('Flighter13');expect(session.token).toBeUndefined();
    const bad=await handler(req('publish',{method:'POST',headers:{cookie,origin,'content-type':'application/json','x-csrf-token':'wrong'},body:JSON.stringify(change)}));
    expect(bad.status).toBe(403);
    const published=await handler(req('publish',{method:'POST',headers:{cookie,origin,'content-type':'application/json','x-csrf-token':session.csrf},body:JSON.stringify(change)}));
    expect(published.status).toBe(200);
    expect((await published.json()).head).toBe('new-head');
    expect(calls.find(c=>c.method==='PATCH')?.body).toEqual({sha:'new-head',force:false});
    const tree=calls.find(c=>c.method==='POST'&&c.url.endsWith('/git/trees'))?.body;
    expect(tree.tree).toHaveLength(1);expect(tree.tree[0].path).toMatch(/^research-app\/data\/sources\//);
  });
});
