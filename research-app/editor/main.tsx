import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { catalog } from '../src/data/catalog';
import { collectionSchemas, validateRecord, type Collection } from './validation';
import { RecordForm, newTemplate } from './RecordForm';
import { githubEditUrl, githubHistoryUrl } from './github';
import './style.css';

const collections = Object.keys(collectionSchemas) as Collection[];
type Draft = { key:string; collection:Collection; baseId:string; json:string };
const storageKey = 'nexgen-authoring-v2';
function restored(): Draft[] {
  try { const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); return Array.isArray(data) ? data.filter((d): d is Draft => !!d && collections.includes(d.collection) && typeof d.key==='string' && typeof d.baseId==='string' && typeof d.json==='string') : []; } catch { return []; }
}
const names: Record<Collection,string> = { scenarios:'Missions / scenarios', entities:'Platform profiles', sources:'Research sources', relationships:'Connections', networks:'Technology architecture', locations:'Display locations', packages:'Research packages', groups:'Display groups' };
const pretty=(json:string)=>JSON.stringify(JSON.parse(json),null,2)+'\n';
function Editor() {
  const [drafts,setDrafts]=useState<Draft[]>(restored);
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
  function open(d:Draft) {
    setDrafts(old=>old.some(x=>x.key===d.key)?old:[...old,d]);
    setCollection(d.collection);setActive(d.key);setReady(false);setMessage('Draft opened. Validate before publishing.');
  }
  function pick(id:string) {
    const key=collection+':'+id;
    const current=rows.find(r=>r.id===id);
    open({key,collection,baseId:id,json:JSON.stringify(current,null,2)});
  }
  function newRecord() {open({key:collection+':new:'+Date.now(),collection,baseId:'',json:newTemplate(collection)});}
  function changeDraft(json:string){setDrafts(old=>old.map(d=>d.key===active?{...d,json}:d));setReady(false);setMessage('Draft changed. Validate again before publishing.');}
  function validate() {
    if(!selected)return;
    try {
      const data=JSON.parse(selected.json);
      const result=validateRecord(collection,data,selected.baseId);
      setReady(result.ok);setMessage(result.ok?'Schema and catalog references validated. Review sources and publish through GitHub.':result.errors.join('\n'));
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
    try{const json=await file.text();const data=JSON.parse(json);const baseId=rows.some(r=>r.id===data?.id)?data.id:'';open({key:collection+':import:'+Date.now(),collection,baseId,json:pretty(json)});setMessage('Imported to a separate draft. Validate before publishing.');}catch(e){setMessage('Import failed: '+String(e));}
  }
  function discard(){if(!selected||!window.confirm('Discard this local draft? Published records are not affected.'))return;setDrafts(old=>old.filter(d=>d.key!==active));setActive('');setReady(false);setMessage('Local draft discarded.');}
  return <main>
    <header><a href="../">Return to research atlas</a><h1>NexGen Mission & Research Editor</h1><p>Manage research profiles and illustrative scenarios. Drafts are saved in this browser; permanent changes require authorized GitHub review and deployment.</p></header>
    <section className="layout"><aside>
      <label>Collection<select aria-label="Collection" value={collection} onChange={e=>{setCollection(e.target.value as Collection);setActive('');setReady(false);setMessage('');setFilter('');}}>{collections.map(k=><option key={k} value={k}>{names[k]}</option>)}</select></label>
      <button onClick={newRecord}>New {collection==='scenarios'?'mission':collection==='entities'?'profile':'record'}</button>
      <label>Find published record<input value={filter} onChange={e=>setFilter(e.target.value)}/></label>
      <div className="records">{rows.filter(r=>(r.id+' '+(r.title??r.name??'')).toLowerCase().includes(filter.toLowerCase())).map(r=><button key={r.id} aria-pressed={selected?.baseId===r.id} onClick={()=>pick(r.id)}>{r.title??r.name??r.id}<small>{r.id}</small></button>)}</div>
      <h2>Local drafts ({localDrafts.length})</h2><div className="records draft-list">{localDrafts.map(d=><button key={d.key} aria-pressed={active===d.key} onClick={()=>open(d)}>{(()=>{try{const x=JSON.parse(d.json);return x.title||x.name||x.id||'Untitled draft';}catch{return 'Invalid JSON draft';}})()}<small>{d.baseId?'Existing record':'New record'}</small></button>)}</div>
    </aside><article>
      <div className="editor-toolbar"><strong>{names[collection]}</strong><div><button aria-pressed={mode==='guided'} onClick={()=>setMode('guided')}>Guided</button><button aria-pressed={mode==='json'} onClick={()=>setMode('json')}>JSON</button></div></div>
      {selected ? <><p className="note">{selected.baseId?'Editing '+selected.baseId+'; retain its ID.':'New catalog record. Use a unique lowercase ID without spaces.'} Validate after edits, even when the form is temporarily incomplete.</p>
      {mode==='guided'?<RecordForm collection={collection} draft={selected.json} onChange={changeDraft}/>:<label>JSON research record<textarea className="json" id="json-editor" spellCheck={false} value={selected.json} onChange={e=>changeDraft(e.target.value)}/></label>}
      <div className="actions"><button onClick={validate}>Validate draft</button><button disabled={!ready} onClick={exportFile}>Export validated JSON</button><button disabled={!ready} onClick={async()=>{try{await navigator.clipboard.writeText(pretty(selected.json));setMessage('Copied. Use GitHub edit/new file, verify the current version, paste, and review your commit.');}catch{setMessage('Clipboard unavailable; export JSON instead.');}}}>Copy validated JSON</button><button onClick={discard}>Discard local draft</button></div>
      {ready&&<section className="publish-panel"><h2>Publish to GitHub</h2><p>Filename: <code>{filename()}</code>. Copy your validated draft, then open GitHub, sign in with a repository-authorized account, and paste into the file. Review or propose the commit. The main branch deploys the site after validation.</p><a className="action-link" href={githubEditUrl(collection,JSON.parse(selected.json).id)} target="_blank" rel="noopener noreferrer">Open GitHub edit / create file</a></section>}
      </>:<p>Choose a published record, resume a local draft, or create a new record.</p>}
      <div className="actions"><label className="import">Import JSON<input type="file" accept=".json,application/json" onChange={e=>{void importFile(e.target.files?.[0]);e.target.value='';}}/></label><a href="https://github.com/login" target="_blank" rel="noopener noreferrer">Sign in to GitHub</a><a href={githubHistoryUrl} target="_blank" rel="noopener noreferrer">Revision history</a></div>
      <pre role="status">{storageWarning||message||'Choose a record to begin.'}</pre>
      <p className="note">Validation checks the bundled catalog, not the truth of a claim. Publish new source records first, wait for the build and reload the editor before citing them. This static site does not retain GitHub credentials, write files to the SSD, or commit without GitHub review.</p>
    </article></section>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Editor/>);
