import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { catalog } from '../src/data/catalog';
import { collectionSchemas, validateRecord, type Collection } from './validation';
import { MissionForm } from './MissionForm';
import './style.css';
import { githubEditUrl, githubHistoryUrl } from './github';

const collections = Object.keys(collectionSchemas) as Collection[];
function Editor() {
  const [collection, setCollection] = useState<Collection>('scenarios');
  const [record, setRecord] = useState('');
  const [draft, setDraft] = useState('{}');
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const [filename, setFilename] = useState('');
  const [mode, setMode] = useState<'guided' | 'json'>('guided');
  const rows = catalog[collection] as Array<{ id: string }>;
  const pick = (id: string) => {
    const item = rows.find(r => r.id === id);
    setRecord(id);
    setDraft(JSON.stringify(item ?? {}, null, 2));
    setMessage('');
    setReady(false);
    setFilename(id + '.json');
  };
  const changeDraft = (next: string) => { setDraft(next); setReady(false); setMessage('Draft changed. Validate before exporting.'); };
  const validate = () => {
    try {
      const data = JSON.parse(draft);
      const result = validateRecord(collection, data);
      setReady(result.ok);
      setFilename((typeof data.id === 'string' ? data.id : 'untitled') + '.json');
      setMessage(result.ok ? 'Schema and catalog references validated. Export the draft for review.' : result.errors.join('\n'));
    } catch (e) { setReady(false); setMessage('Invalid JSON: ' + String(e)); }
  };
  const exportFile = () => {
    if (!ready) return;
    const data = JSON.stringify(JSON.parse(draft), null, 2) + '\n';
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const loadFile = (file: File | undefined) => {
    if (!file) return;
    file.text().then(t => { setDraft(t); setRecord(''); setReady(false); setFilename(file.name); setMessage('Imported. Validate before exporting.'); });
  };
  const newRecord = () => {
    setRecord('');
    const template = collection === 'scenarios' ? {
      id: 'new-mission', title: 'New research mission', subtitle: 'Concept study',
      description: 'Draft mission study; all arrangements illustrative until individually supported.',
      evidence: 'illustrative', citations: [{ sourceId: 'editorial', locator: 'Draft assumptions' }],
      assumptions: ['Fictional presentation geography and timing.'], duration: 60,
      phases: [{ id: 'stage', title: 'Stage', start: 0, end: 60, narrative: 'Initial conceptual phase.' }],
      actors: [{ id: 'actor-1', entityId: catalog.entities[0].id, label: 'Research actor', role: 'Illustrative role', keyframes: [{ t: 0, locationId: catalog.locations[0].id }] }]
    } : { id: 'new-record' };
    changeDraft(JSON.stringify(template, null, 2));
  };
  return <main>
    <header><a href="../" style={{color:'#79e2cf'}}>Return to research atlas</a><h1>NexGen · Mission & Research Editor</h1><p>Local drafting workspace for platform records, mission phases, actor paths, and network relationships. GitHub authorizes permanent changes through its own commit interface.</p></header>
    <section className="layout"><aside>
      <label>Collection<select aria-label="Collection" value={collection} onChange={e => { setCollection(e.target.value as Collection); setRecord(''); setDraft('{}'); setMessage(''); setReady(false); }}>{collections.map(k => <option key={k}>{k}</option>)}</select></label>
      <button onClick={newRecord}>New {collection === 'scenarios' ? 'mission' : 'record'}</button>
      <div className="records">{rows.map(row => <button key={row.id} aria-pressed={record === row.id} onClick={() => pick(row.id)}>{row.id}</button>)}</div>
    </aside>
    <article>
      <div className="editor-toolbar"><strong>{collection === 'scenarios' ? 'Mission configuration' : collection + ' record'}</strong><div><button aria-pressed={mode === 'guided'} onClick={() => setMode('guided')}>Guided</button><button aria-pressed={mode === 'json'} onClick={() => setMode('json')}>JSON</button></div></div>
      {mode === 'guided' && (collection === 'scenarios' || collection === 'relationships')
        ? <MissionForm collection={collection} draft={draft} onChange={changeDraft} />
        : <><label htmlFor="json-editor">JSON research record</label><textarea id="json-editor" spellCheck={false} value={draft} onChange={e => changeDraft(e.target.value)} /></>}
      {mode === 'guided' && collection !== 'scenarios' && collection !== 'relationships' && <p>For this collection, use JSON mode. Guided editing is currently available for scenarios and relationships.</p>}
      <div className="actions"><a href="https://github.com/login" target="_blank" rel="noopener noreferrer">Sign in to GitHub</a><a href={githubHistoryUrl} target="_blank" rel="noopener noreferrer">Revision history</a><button onClick={validate}>Validate draft</button><button disabled={!ready} onClick={exportFile}>Export validated JSON</button><button disabled={!ready} onClick={async () => { try { await navigator.clipboard.writeText(JSON.stringify(JSON.parse(draft), null, 2)); setMessage("Copied validated JSON. Open GitHub edit, check the current record for concurrent changes, paste and propose a commit."); } catch { setMessage("Clipboard unavailable; export JSON instead."); } }}>Copy validated JSON</button>{ready && <a href={githubEditUrl(collection, JSON.parse(draft).id)} target="_blank" rel="noopener noreferrer">Open GitHub edit / commit</a>}<label className="import">Import JSON<input type="file" accept=".json,application/json" onChange={e => loadFile(e.target.files?.[0])} /></label></div>
      <pre role="status">{message || 'Choose a record or create a new draft.'}</pre>
      <p className="note">Export reviewed records to <code>research-app/data/{collection}/</code>. The public app and editor use the same schemas, entity IDs, locations and relationship definitions. Run tests and build before committing.</p>
    </article></section>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Editor />);
