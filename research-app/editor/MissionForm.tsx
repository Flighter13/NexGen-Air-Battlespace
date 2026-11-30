import React from 'react';
import { catalog } from '../src/data/catalog';
import type { Scenario, Relationship } from '../src/data/schema';
import { collectionSchemas, type Collection } from './validation';

type Props = { collection: Collection; draft: string; onChange: (draft: string) => void };
const update = <T,>(value: T, onChange: (s: string) => void) => onChange(JSON.stringify(value, null, 2));
const number = (v: string) => Number(v);
const field = (title: string, value: string, onChange: (v: string) => void) =>
  <label>{title}<input value={value} onChange={e => onChange(e.target.value)} /></label>;
const numeric = (title: string, value: number, onChange: (v: number) => void) =>
  <label>{title}<input type="number" value={value} onChange={e => onChange(number(e.target.value))} /></label>;

function ScenarioFields({ value, onChange }: { value: Scenario; onChange: (v: Scenario) => void }) {
  const set = (patch: Partial<Scenario>) => onChange({ ...value, ...patch });
  const changeActor = (index: number, patch: Partial<Scenario['actors'][number]>) =>
    set({ actors: value.actors.map((a, i) => i === index ? { ...a, ...patch } : a) });
  const changePhase = (index: number, patch: Partial<Scenario['phases'][number]>) =>
    set({ phases: value.phases.map((p, i) => i === index ? { ...p, ...patch } : p) });
  return <div className="guided-form">
    <h2>Mission identity</h2>
    {field('Mission ID', value.id, v => set({ id: v }))}
    {field('Title', value.title, v => set({ title: v }))}
    {field('Subtitle', value.subtitle, v => set({ subtitle: v }))}
    <label>Description<textarea value={value.description} onChange={e => set({ description: e.target.value })} /></label>
    {numeric('Presentation duration (seconds)', value.duration, v => set({ duration: v }))}
    <label>Research evidence<select value={value.evidence} onChange={e => set({ evidence: e.target.value as Scenario['evidence'] })}>{['documented', 'analytical', 'illustrative'].map(x => <option key={x}>{x}</option>)}</select></label>
    <h2>Mission phases</h2><p>Phases must be contiguous and end at the mission duration.</p>
    {value.phases.map((phase, i) => <fieldset key={i}><legend>Phase {i + 1}</legend>
      {field('ID', phase.id, v => changePhase(i, { id: v }))}
      {field('Title', phase.title, v => changePhase(i, { title: v }))}
      <div className="form-grid">{numeric('Start', phase.start, v => changePhase(i, { start: v }))}{numeric('End', phase.end, v => changePhase(i, { end: v }))}</div>
      <label>Narrative<textarea value={phase.narrative} onChange={e => changePhase(i, { narrative: e.target.value })} /></label>
      <button onClick={() => set({ phases: value.phases.filter((_, j) => i !== j) })}>Remove phase</button>
    </fieldset>)}
    <button onClick={() => set({ phases: [...value.phases, { id: 'phase-' + (value.phases.length + 1), title: 'New phase', start: value.phases.at(-1)?.end ?? 0, end: value.duration, narrative: 'Draft narrative' }] })}>Add phase</button>
    <h2>Actors & geographic movement</h2><p>Waypoints reference the shared location catalog. Changes appear in both the geographic and network views after export and rebuild.</p>
    {value.actors.map((actor, i) => <fieldset key={i}><legend>{actor.label || actor.id}</legend>
      {field('Actor ID', actor.id, v => changeActor(i, { id: v }))}
      <label>Platform<select value={actor.entityId} onChange={e => changeActor(i, { entityId: e.target.value })}>{catalog.entities.map(e => <option value={e.id} key={e.id}>{e.shortName} — {e.name}</option>)}</select></label>
      {field('Map label', actor.label, v => changeActor(i, { label: v }))}
      {field('Mission role', actor.role, v => changeActor(i, { role: v }))}
      <label>Path interpolation<select value={actor.motion?.path ?? 'linear'} onChange={e => changeActor(i, { motion: { ...actor.motion, path: e.target.value as 'linear' | 'smooth' } })}><option>linear</option><option>smooth</option></select></label>
      <label>Heading mode<select value={actor.motion?.heading ?? 'path'} onChange={e => changeActor(i, { motion: { ...actor.motion, heading: e.target.value as 'path' | 'manual' | 'fixed', ...(e.target.value === 'fixed' ? { fixedHeading: actor.motion?.fixedHeading ?? 0 } : {}) } })}><option>path</option><option>manual</option><option>fixed</option></select></label>
      {actor.motion?.heading === 'fixed' && numeric('Fixed heading (degrees)', actor.motion.fixedHeading ?? 0, v => changeActor(i, { motion: { ...actor.motion, fixedHeading: v } }))}
      <h3>Waypoints</h3>
      {actor.keyframes.map((k, j) => <div className="waypoint" key={j}>
        {numeric('Time (seconds)', k.t, v => changeActor(i, { keyframes: actor.keyframes.map((w, n) => n === j ? { ...w, t: v } : w) }))}
        <label>Location<select value={k.locationId} onChange={e => changeActor(i, { keyframes: actor.keyframes.map((w, n) => n === j ? { ...w, locationId: e.target.value } : w) })}>{catalog.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        {actor.motion?.heading === 'manual' && numeric('Heading', k.heading ?? 0, v => changeActor(i, { keyframes: actor.keyframes.map((w, n) => n === j ? { ...w, heading: v } : w) }))}
        <button onClick={() => changeActor(i, { keyframes: actor.keyframes.filter((_, n) => n !== j) })}>Remove waypoint</button>
      </div>)}
      <button onClick={() => changeActor(i, { keyframes: [...actor.keyframes, { t: Math.min(value.duration, (actor.keyframes.at(-1)?.t ?? 0) + 10), locationId: actor.keyframes.at(-1)?.locationId ?? catalog.locations[0].id }] })}>Add waypoint</button>
      <button onClick={() => set({ actors: value.actors.filter((_, j) => j !== i) })}>Remove actor</button>
    </fieldset>)}
    <button onClick={() => set({ actors: [...value.actors, { id: 'actor-' + (value.actors.length + 1), entityId: catalog.entities[0].id, label: 'New actor', role: 'Draft role', keyframes: [{ t: 0, locationId: catalog.locations[0].id }] }] })}>Add actor</button>
    <h2>Research assumptions</h2>
    <label>Assumptions (one per line)<textarea value={value.assumptions.join('\n')} onChange={e => set({ assumptions: e.target.value.split('\n').filter(Boolean) })} /></label>
    <p>Source citations and advanced group/formation settings remain editable in JSON mode.</p>
  </div>;
}
function RelationshipFields({ value, onChange }: { value: Relationship; onChange: (v: Relationship) => void }) {
  const set = (patch: Partial<Relationship>) => onChange({ ...value, ...patch });
  const scenario = catalog.scenarios.find(s => s.id === value.scenarioId);
  const actors = [...(scenario?.actors ?? []), ...catalog.groups.filter(g => g.scenarioId === value.scenarioId).flatMap(g => g.members)];
  return <div className="guided-form">
    <h2>Network mission connection</h2>
    {field('Relationship ID', value.id, v => set({ id: v }))}
    <label>Scenario<select value={value.scenarioId} onChange={e => set({ scenarioId: e.target.value })}>{catalog.scenarios.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
    {(['from', 'to'] as const).map(key => <label key={key}>{key === 'from' ? 'Source actor' : 'Destination actor'}<select value={value[key]} onChange={e => set({ [key]: e.target.value })}><option value="">Choose actor</option>{actors.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}</select></label>)}
    <label>Relationship type<select value={value.type} onChange={e => set({ type: e.target.value as Relationship['type'] })}>{['coordination', 'support', 'logistics', 'data', 'command', 'sensor', 'refueling', 'electronic-warfare', 'autonomy'].map(t => <option key={t}>{t}</option>)}</select></label>
    {field('Displayed label', value.label, v => set({ label: v }))}
    {field('Function', value.function ?? '', v => set({ function: v }))}
    <label>Architecture or network<select value={value.networkId ?? ''} onChange={e => set({ networkId: e.target.value || undefined })}><option value="">Unspecified</option>{catalog.networks.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>
    <label>Direction<select value={value.direction} onChange={e => set({ direction: e.target.value as Relationship['direction'] })}><option value="one-way">One way</option><option value="bidirectional">Bidirectional</option></select></label>
    <div className="form-grid">{numeric('Start (seconds)', value.start, v => set({ start: v }))}{numeric('End (seconds)', value.end, v => set({ end: v }))}</div>
    <label>Evidence<select value={value.evidence} onChange={e => set({ evidence: e.target.value as Relationship['evidence'] })}>{['documented', 'analytical', 'illustrative'].map(t => <option key={t}>{t}</option>)}</select></label>
    <h3>Source references</h3>{value.citations.map((c, i) => <div className="waypoint" key={i}>
      <label>Source<select value={c.sourceId} onChange={e => set({ citations: value.citations.map((x, j) => i === j ? { ...x, sourceId: e.target.value } : x) })}>{catalog.sources.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
      {field('Locator / evidence note', c.locator, v => set({ citations: value.citations.map((x, j) => i === j ? { ...x, locator: v } : x) }))}
    </div>)}
    <button onClick={() => set({ citations: [...value.citations, { sourceId: catalog.sources[0].id, locator: 'Review needed' }] })}>Add citation</button>
  </div>;
}
export function MissionForm({ collection, draft, onChange }: Props) {
  let value: unknown;
  try { value = JSON.parse(draft); } catch { return <p>Draft is not valid JSON. Switch to JSON mode to repair it.</p>; }
  const parsed = collectionSchemas[collection].safeParse(value);
  if (!parsed.success) return <div><p>This record is incomplete for guided editing. Open JSON mode to finish its required fields.</p><pre>{parsed.error.issues.map(x => x.path.join('.') + ': ' + x.message).join('\n')}</pre></div>;
  if (collection === 'scenarios') return <ScenarioFields value={parsed.data as Scenario} onChange={v => update(v, onChange)} />;
  if (collection === 'relationships') return <RelationshipFields value={parsed.data as Relationship} onChange={v => update(v, onChange)} />;
  return null;
}
