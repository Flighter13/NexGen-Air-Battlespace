import { z } from 'zod';
import { createContext, useContext } from 'react';
import { catalog as bundledCatalog } from '../src/data/catalog';
import type { Catalog } from '../src/data/schema';
const CatalogContext = createContext<Catalog>(bundledCatalog);
import { collectionSchemas, type Collection } from './validation';

type Value = unknown;
type Shape = z.ZodTypeAny;
const labelFor = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, s => s.toUpperCase());
const refCollections = { sourceId: 'sources', entityId: 'entities', scenarioId: 'scenarios', networkId: 'networks', locationId: 'locations' } as const;
const asObject = (v: Value): Record<string, Value> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, Value> : {};
export function seed(schema: Shape): Value {
  if (schema instanceof z.ZodDefault) return schema.parse(undefined);
  if (schema instanceof z.ZodOptional) return undefined;
  if (schema instanceof z.ZodEffects) return seed(schema.innerType());
  if (schema instanceof z.ZodObject) return Object.fromEntries(Object.entries(schema.shape).map(([k, s]) => [k, seed(s as Shape)]).filter(([, v]) => v !== undefined));
  if (schema instanceof z.ZodArray) return Array.from({length: schema._def.minLength?.value ?? 0}, () => seed(schema.element));
  if (schema instanceof z.ZodTuple) return schema.items.map((s: Shape) => seed(s));
  if (schema instanceof z.ZodEnum) return schema.options[0];
  if (schema instanceof z.ZodNumber) return 0;
  if (schema instanceof z.ZodBoolean) return false;
  return '';
}
export function newTemplate(collection: Collection) {
  const value = seed(collectionSchemas[collection]);
  return JSON.stringify(value, null, 2);
}
function Field({schema, name, value, change, depth = 0}: {schema: Shape; name: string; value: Value; change: (v: Value) => void; depth?: number}) {
  const catalog=useContext(CatalogContext); const label = labelFor(name);
  if (schema instanceof z.ZodOptional) {
    const inner = schema.unwrap();
    return <div className="optional-field">{value === undefined ? <button type="button" onClick={() => change(seed(inner))}>Add {label}</button> : <><Field schema={inner} name={name} value={value} change={change} depth={depth}/><button type="button" className="secondary" onClick={() => change(undefined)}>Clear {label}</button></>}</div>;
  }
  if (schema instanceof z.ZodDefault) return <Field schema={schema.removeDefault()} name={name} value={value ?? schema.parse(undefined)} change={change} depth={depth}/>;
  if (schema instanceof z.ZodEffects) return <Field schema={schema.innerType()} name={name} value={value} change={change} depth={depth}/>;
  if (schema instanceof z.ZodObject) {
    const obj = asObject(value);
    const children = Object.entries(schema.shape).map(([key, child]) => <Field key={key} schema={child as Shape} name={key} value={obj[key]} depth={depth + 1} change={v => change({...obj, [key]: v})}/>);
    return depth === 0 ? <>{children}</> : <fieldset><legend>{label}</legend>{children}</fieldset>;
  }
  if (schema instanceof z.ZodArray) {
    const list: Value[] = Array.isArray(value) ? value : [];
    return <fieldset><legend>{label} ({list.length})</legend>{list.map((item, i) => <div className="array-row" key={i}><Field schema={schema.element} name={label + ' ' + (i+1)} value={item} depth={depth+1} change={v => change(list.map((old, j) => i === j ? v : old))}/><div className="row-actions"><button type="button" disabled={i===0} onClick={()=>{ const next=[...list]; [next[i-1],next[i]]=[next[i],next[i-1]]; change(next); }}>Move up</button><button type="button" disabled={i===list.length-1} onClick={()=>{ const next=[...list]; [next[i+1],next[i]]=[next[i],next[i+1]]; change(next); }}>Move down</button><button type="button" onClick={()=>change(list.filter((_,j)=>i!==j))}>Remove</button></div></div>)}<button type="button" onClick={()=>change([...list,seed(schema.element)])}>Add item to {label}</button></fieldset>;
  }
  if (schema instanceof z.ZodTuple) {
    const list = Array.isArray(value) ? value : [];
    return <fieldset><legend>{label}</legend>{schema.items.map((s: Shape, i: number) => <Field key={i} schema={s} name={String(i+1)} value={list[i]} depth={depth+1} change={v=>{const next=[...list]; next[i]=v; change(next);}}/>)}</fieldset>;
  }
  if (schema instanceof z.ZodEnum) return <label>{label}<select value={String(value ?? '')} onChange={e=>change(e.target.value)}><option value="">Choose...</option>{schema.options.map((option: string)=><option key={option}>{option}</option>)}</select></label>;
  if (schema instanceof z.ZodBoolean) return <label className="check"><input type="checkbox" checked={value===true} onChange={e=>change(e.target.checked)}/>{label}</label>;
  if (schema instanceof z.ZodNumber) return <label>{label}<input type="number" step="any" value={typeof value === 'number' ? value : ''} onChange={e=>change(e.target.value==='' ? null : Number(e.target.value))}/></label>;
  const ref = refCollections[name as keyof typeof refCollections];
  if (ref) {
    const records = catalog[ref] as Array<{id:string;name?:string;title?:string}>;
    return <label>{label}<select value={String(value ?? '')} onChange={e=>change(e.target.value)}><option value="">Choose...</option>{typeof value==='string' && value && !records.some(r=>r.id===value) && <option value={value}>{value} (not in catalog)</option>}{records.map(r=><option key={r.id} value={r.id}>{r.name ?? r.title ?? r.id} ({r.id})</option>)}</select></label>;
  }
  const long = /description|narrative|notes|text|rights|purpose|assumptions|functions/i.test(name);
  return <label>{label}{long ? <textarea value={String(value ?? '')} onChange={e=>change(e.target.value)}/> : <input value={String(value ?? '')} onChange={e=>change(e.target.value)}/>}</label>;
}
export function RecordForm({collection,draft,onChange,currentCatalog=bundledCatalog}:{collection: Collection;draft:string;onChange:(v:string)=>void;currentCatalog?:Catalog}) {
  let value: Value;
  try { value=JSON.parse(draft); } catch { return <p>Repair the invalid JSON in JSON mode to continue guided editing.</p>; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return <p>JSON must be an object. Repair it in JSON mode.</p>;
  return <CatalogContext.Provider value={currentCatalog}><div className="guided-form"><Field schema={collectionSchemas[collection]} name={collection} value={value} change={v=>onChange(JSON.stringify(v,null,2))}/></div></CatalogContext.Provider>;
}
