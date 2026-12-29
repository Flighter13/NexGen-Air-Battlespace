import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { catalog as bundledCatalog } from '../src/data/catalog';
import type { Catalog } from '../src/data/schema';
import { collectionSchemas, validateRecord, type Collection } from './validation';
import { RecordForm, newTemplate } from './RecordForm';
import { githubEditUrl, githubHistoryUrl } from './github';
import { serviceMode, hostedEditor, initializeSession, fetchCatalog, publishRecord, syncCatalog, logout, type Session } from './publishing';
import './style.css';

const collections = Object.keys(collectionSchemas) as Collection[];
type Draft = { key:string; collection:Collection; baseId:string; json:string; baseJson?:string };
const storageKey = 'nexgen-authoring-v2';
function restored(): Draft[] {
  try { const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); return Array.isArray(data) ? data.filter((d): d is Draft => !!d && collections.includes(d.collection) && typeof d.key==='string' && typeof d.baseId==='string' && typeof d.json==='string') : []; } catch { return []; }
}
const names: Record<Collection,string> = { scenarios:'Missions / scenarios', entities:'Platform profiles', sources:'Research sources', relationships:'Connections', networks:'Technology architecture', locations:'Display locations', packages:'Research packages', groups:'Display groups' };
const pretty=(json:string)=>JSON.stringify(JSON.parse(json),null,2)+'\n';
function Editor() {
  const [drafts,setDrafts]=useState<Draft[]>(restored);
  const [catalog,setCatalog]=useState<Catalog>(bundledCatalog);
  const [session,setSession]=useState<Session|null>(null);
  const [head,setHead]=useState('');
  const [serviceMessage,setServiceMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [collection,setCollection]=useState<Collection>('scenarios');
  const [active,setActive]=useState('');
  const [message,setMessage]=useState('');
  const [storageWarning,setStorageWarning]=useState('');
  const [ready,setReady]=useState(false);
  const [mode,setMode]=useState<'guided'|'json'>('guided');
  const [filter,setFilter]=useState('');
  const selected=drafts.find(d=>d.key===active);
  const rows=catalog[collection] as Array<{id:string;name?:string;title?:string}>;
  const localDrafts=drafts.filter(d=>d.collection===collection);
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(drafts));setStorageWarning('');}catch{setStorageWarning('Browser storage unavailable. Export before closing this page.');}},[drafts]);
  useEffect(()=>{
    if(serviceMode==='static')return;
    let cancelled=false;
    (async()=>{
      try{
        const result=await initializeSession();
        if(cancelled)return;
        setSession(result);
        if(result.authenticated){
          const latest=await fetchCatalog();
          if(cancelled)return;
          setCatalog(latest.catalog);setHead(latest.head);setReady(false);
          setServiceMessage('Latest GitHub catalog loaded.');
        }
      }catch(e){if(!cancelled)setServiceMessage(String(e instanceof Error?e.message:e));}
    })();
    return()=>{cancelled=true;};
  },[]);
  function open(d:Draft) {
    setDrafts(old=>old.some(x=>x.key===d.key)?old:[...old,d]);
    setCollection(d.collection);setActive(d.key);setReady(false);setMessage('Draft opened. Validate before publishing.');
  }
  function pick(id:string) {
    const key=collection+':'+id;
    const current=rows.find(r=>r.id===id);
    const json=JSON.stringify(current,null,2);
    open({key,collection,baseId:id,baseJson:json,json});
  }
  function newRecord() {open({key:collection+':new:'+Date.now(),collection,baseId:'',json:newTemplate(collection)});}
  function changeDraft(json:string){setDrafts(old=>old.map(d=>d.key===active?{...d,json}:d));setReady(false);setMessage('Draft changed. Validate again before publishing.');}
  function validate() {
    if(!selected)return;
    try {
      const data=JSON.parse(selected.json);
      const result=validateRecord(collection,data,selected.baseId,catalog);
      setReady(result.ok);setMessage(result.ok?'Schema and catalog references validated. Review sources before publishing.':result.errors.join('\n'));
    }catch(e){setReady(false);setMessage('Invalid JSON: '+String(e));}
  }
  function filename(){return JSON.parse(selected!.json).id+'.json';}
  function exportFile() {
    if(!selected||!ready)return;
    const url=URL.createObjectURL(new Blob([pretty(selected.json)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=filename();a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function importFile(file:File|undefined){
    if(!file)return;
    try{
      const json=await file.text();const data=JSON.parse(json);const current=rows.find(r=>r.id===data?.id);const baseId=current?.id??'';
      if(current&&!window.confirm('Import into existing record '+baseId+'? Review this file against the current published record before committing.'))return;
      open({key:collection+':import:'+Date.now(),collection,baseId,baseJson:current?JSON.stringify(current):undefined,json:pretty(json)});setMessage('Imported to a separate draft. Validate before publishing.');
    }catch(e){setMessage('Import failed: '+String(e));}
  }
  function discard(){if(!selected||!window.confirm('Discard this local draft? Published records are not affected.'))return;setDrafts(old=>old.filter(d=>d.key!==active));setActive('');setReady(false);setMessage('Local draft discarded.');}
  async function refresh(){
    if(!session?.authenticated)return;
    setBusy(true);setServiceMessage('');
    try{const latest=await syncCatalog(session);setCatalog(latest.catalog);setHead(latest.head);setReady(false);setServiceMessage('GitHub catalog refreshed'+(session.mode==='local'?'; SSD synchronized.':'.'));}
    catch(e){setServiceMessage(e instanceof Error?e.message:String(e));}
    finally{setBusy(false);}
  }
  async function publish(){
    if(!selected||!ready||!session?.authenticated||busy||!head)return;
    if(selected.baseId&&!selected.baseJson){setMessage('This older draft has no recorded original version. Export it, discard the draft, reopen the current record and review before importing.');return;}
    if(!window.confirm('Publish '+filename()+' to GitHub main? This creates a permanent commit and triggers a website deployment.'))return;
    setBusy(true);setMessage('Publishing and validating the latest catalog...');
    try{
      const result=await publishRecord(session,{collection,baseId:selected.baseId||null,base:selected.baseJson?JSON.parse(selected.baseJson):null,record:JSON.parse(selected.json)});
      setCatalog(result.catalog);setHead(result.head);
      setDrafts(old=>old.filter(d=>d.key!==selected.key));setActive('');setReady(false);
      setMessage(result.status==='unchanged'?'No content changed. GitHub already has this version.':'Published to GitHub: '+result.head.slice(0,12)+(session.mode==='local'?(result.synchronized?' • SSD synchronized.':' • SSD sync pending; preserve local changes.'):' • The laptop will synchronize when online.'));
    }catch(e){setMessage(e instanceof Error?e.message:String(e));}
    finally{setBusy(false);}
  }
  return <main>
    <header><a href="https://flighter13.github.io/NexGen-Air-Battlespace/research/">Return to research atlas</a><h1>NexGen Mission & Research Editor</h1><p>Manage research profiles and illustrative scenarios. Drafts stay in your browser until you review and publish.</p></header>
    <section className="connection-panel" aria-label="Publishing connection">
      {serviceMode==='static'?<><strong>Public drafting workspace</strong><p>For direct authenticated publishing, use the connected authoring service. The public Pages site never stores credentials.</p><div className="actions">{hostedEditor&&<a className="action-link" href={hostedEditor}>Open hosted GitHub-authorized editor</a>}<a href="http://127.0.0.1:4178/" target="_blank" rel="noopener noreferrer">Open SSD editor (laptop only)</a><small>Start NexGen Editor from the laptop desktop first. Drafts are browser-origin specific; export/import to transfer them.</small></div></>:
        <><strong>{session?.authenticated?(session.mode==='local'?'Local Windows authoring session':'Authorized GitHub account: '+session.login):'Publishing sign-in required'}</strong><p>{session?.authenticated?'Publishing is restricted to validated catalog records. '+(head?'GitHub revision: '+head.slice(0,12):'Refresh the GitHub catalog before publishing.'):(serviceMode==='hosted'?'Sign in with the repository-authorized GitHub account.':'Launch the editor using the laptop desktop shortcut to authorize this browser session.')}</p><div className="actions">{!session?.authenticated&&serviceMode==='hosted'&&<a className="action-link" href="/api/editor/login">Sign in with GitHub</a>}{session?.authenticated&&<><button disabled={busy} onClick={()=>void refresh()}>{serviceMode==='local'?'Sync SSD and refresh':'Refresh GitHub catalog'}</button><button disabled={busy} onClick={async()=>{try{await logout(session);setSession(null);setHead('');setReady(false);setServiceMessage('Signed out.');}catch(e){setServiceMessage(String(e));}}}>Sign out</button></>}</div>{serviceMessage&&<p className="note" aria-live="polite">{serviceMessage}</p>}</>}
    </section>
    <section className="layout"><aside>
      <label>Collection<select aria-label="Collection" disabled={busy} value={collection} onChange={e=>{setCollection(e.target.value as Collection);setActive('');setReady(false);setMessage('');setFilter('');}}>{collections.map(k=><option key={k} value={k}>{names[k]}</option>)}</select></label>
      <button disabled={busy} onClick={newRecord}>New {collection==='scenarios'?'mission':collection==='entities'?'profile':'record'}</button>
      <label>Find published record<input value={filter} onChange={e=>setFilter(e.target.value)}/></label>
      <div className="records">{rows.filter(r=>(r.id+' '+(r.title??r.name??'')).toLowerCase().includes(filter.toLowerCase())).map(r=><button disabled={busy} key={r.id} aria-pressed={selected?.baseId===r.id} onClick={()=>pick(r.id)}>{r.title??r.name??r.id}<small>{r.id}</small></button>)}</div>
      <h2>Local drafts ({localDrafts.length})</h2><div className="records draft-list">{localDrafts.map(d=><button disabled={busy} key={d.key} aria-pressed={active===d.key} onClick={()=>open(d)}>{(()=>{try{const x=JSON.parse(d.json);return x.title||x.name||x.id||'Untitled draft';}catch{return 'Invalid JSON draft';}})()}<small>{d.baseId?'Existing record':'New record'}</small></button>)}</div>
    </aside><article>
      <div className="editor-toolbar"><strong>{names[collection]}</strong><div><button aria-pressed={mode==='guided'} onClick={()=>setMode('guided')}>Guided</button><button aria-pressed={mode==='json'} onClick={()=>setMode('json')}>JSON</button></div></div>
      {selected ? <><p className="note">{selected.baseId?'Editing '+selected.baseId+'; retain its ID.':'New catalog record. Use a unique lowercase ID without spaces.'} Validate after edits, even when the form is temporarily incomplete.</p>
      <fieldset className="editor-fields" disabled={busy}>{mode==='guided'?<RecordForm collection={collection} draft={selected.json} onChange={changeDraft} currentCatalog={catalog}/>:<label>JSON research record<textarea className="json" id="json-editor" spellCheck={false} value={selected.json} onChange={e=>changeDraft(e.target.value)}/></label>}</fieldset>
      <div className="actions"><button disabled={busy} onClick={validate}>Validate draft</button><button disabled={!ready||busy} onClick={exportFile}>Export validated JSON</button><button disabled={!ready||busy} onClick={async()=>{try{await navigator.clipboard.writeText(pretty(selected.json));setMessage('Copied. Use GitHub edit/new file, verify the current version, paste, and review your commit.');}catch{setMessage('Clipboard unavailable; export JSON instead.');}}}>Copy validated JSON</button><button disabled={busy} onClick={discard}>Discard local draft</button></div>
      {ready&&<section className="publish-panel"><h2>Publish to GitHub</h2><p>Filename: <code>{filename()}</code>. {session?.authenticated?'The service rechecks the latest GitHub catalog and rejects conflicting edits before committing.':'Use the authenticated service or the manual GitHub review workflow.'}</p>{session?.authenticated&&<button className="publish-button" disabled={busy||!head} onClick={()=>void publish()}>{busy?'Publishing...':'Publish directly to GitHub'}</button>}<a className="action-link" href={githubEditUrl(collection,JSON.parse(selected.json).id)} target="_blank" rel="noopener noreferrer">Open GitHub edit / create file</a></section>}
      </>:<p>Choose a published record, resume a local draft, or create a new record.</p>}
      <div className="actions"><label className="import">Import JSON<input disabled={busy} type="file" accept=".json,application/json" onChange={e=>{void importFile(e.target.files?.[0]);e.target.value='';}}/></label><a href={githubHistoryUrl} target="_blank" rel="noopener noreferrer">Revision history</a></div>
      <pre role="status">{storageWarning||message||'Choose a record to begin.'}</pre>
      <p className="note">Validation checks schema and references, not factual accuracy. Publish sources before dependent records. Credentials are never stored in drafts.</p>
    </article></section>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Editor/>);
