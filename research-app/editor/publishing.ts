import type { Catalog } from '../src/data/schema';
export type Session = {mode:'local'|'hosted';authenticated:boolean;login?:string;csrf?:string};
export type CatalogResponse = {head:string;catalog:Catalog;status:string;synchronized?:boolean};
export const hostedEditor = import.meta.env.VITE_NEXGEN_HOSTED_EDITOR as string | undefined;
export const serviceMode = import.meta.env.VITE_NEXGEN_AUTHORING_MODE==='hosted'?'hosted':location.hostname==='127.0.0.1'&&location.port==='4178'?'local':'static';
async function request<T>(action:string,method='GET',body?:unknown,csrf?:string):Promise<T>{
 const response=await fetch('/api/editor/'+action,{method,credentials:'same-origin',cache:'no-store',headers:{...(method==='POST'?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},...(method==='POST'?{body:JSON.stringify(body??{})}:{})});
 const value=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(typeof value.error==='string'?value.error:'Publishing service unavailable ('+response.status+').');
 return value as T;
}
export async function initializeSession():Promise<Session>{
 const launch=new URLSearchParams(location.hash.slice(1)).get('launch');
 if(serviceMode==='local'&&launch){
   history.replaceState(null,'',location.pathname+location.search);
   return request<Session>('login','POST',{token:launch});
 }
 return request<Session>('session');
}
export const fetchCatalog=()=>request<CatalogResponse>('catalog');
export const publishRecord=(session:Session,record:unknown)=>request<CatalogResponse>('publish','POST',record,session.csrf);
export const syncCatalog=(session:Session)=>request<CatalogResponse>('sync','POST',{},session.csrf);
export const logout=(session:Session)=>request('logout','POST',{},session.csrf);
